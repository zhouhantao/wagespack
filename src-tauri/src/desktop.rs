use super::{
    frames,
    layout::{place_panel, place_pet, saved_point},
    native, pet_menu,
};
use serde::{Deserialize, Serialize};
use std::{
    path::PathBuf,
    sync::mpsc::{self, Receiver},
    time::{Duration, Instant},
};
use tauri::{
    AppHandle, Emitter, LogicalSize, Manager, PhysicalPosition, WebviewWindow,
    WebviewWindowBuilder, Window,
};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Options {
    girl: bool,
    scale: u32,
    topmost: bool,
    reduced: bool,
    idle: bool,
    live: bool,
}

impl Default for Options {
    fn default() -> Self {
        Self {
            girl: false,
            scale: 100,
            topmost: true,
            reduced: false,
            idle: true,
            live: false,
        }
    }
}

impl Options {
    pub(super) fn checked(mut self) -> Self {
        if !matches!(self.scale, 75 | 100 | 125 | 150) {
            self.scale = 100;
        }
        self
    }
}

pub(super) enum Event {
    Click,
    Toggle,
    Close,
    Show,
    Hide,
    Dashboard,
    Settings,
    Play,
    Menu,
    Repaint,
    Place(PhysicalPosition<i32>, bool),
    Moved,
    BeginDrag,
    PanelGone,
    LiveGone,
    Ready(String, Options),
    Apply(Options),
    Editing(bool),
    Quit,
}

fn create_webview(app: &AppHandle, label: &str) -> tauri::Result<WebviewWindow> {
    let config = app
        .config()
        .app
        .windows
        .iter()
        .find(|w| w.label == label)
        .ok_or(tauri::Error::WindowNotFound)?;
    WebviewWindowBuilder::from_config(app, config)?.build()
}

// One serial worker owns transitions. It sleeps on the channel when there
// is nothing to draw. No WebView construction inside a Win32 callback.
pub(super) struct Desktop {
    app: AppHandle,
    root: PathBuf,
    host: Window,
    surface: Option<native::Surface>,
    native_ok: bool,
    painter: frames::Painter,
    prefs: Options,
    migrating: bool,
    hidden: bool,
    position: Option<PhysicalPosition<i32>>,
    panel_open: bool,
    panel_ready: bool,
    panel_closing: bool,
    show_settings: bool,
    editing: bool,
    live_ready: bool,
    live_closing: bool,
    drag: bool,
    save_at: Option<Instant>,
    release_at: Option<Instant>,
    next_frame: Option<Instant>,
    motion: Option<(usize, usize)>,
    turn: usize,
}

impl Desktop {
    pub(super) fn new(
        app: AppHandle,
        host: Window,
        surface: Option<native::Surface>,
        root: PathBuf,
    ) -> Self {
        let prefs = std::fs::read(root.join("appearance-v1.json"))
            .ok()
            .and_then(|json| serde_json::from_slice::<Options>(&json).ok())
            .map(Options::checked);
        let position = std::fs::read_to_string(root.join("position.txt"))
            .ok()
            .and_then(|s| saved_point(&s));
        let migrating = prefs.is_none() && root.join("EBWebView").exists();
        Self {
            app,
            root,
            host,
            surface,
            native_ok: surface.is_some(),
            painter: frames::Painter::default(),
            prefs: prefs.unwrap_or_default(),
            migrating,
            hidden: false,
            position,
            panel_open: false,
            panel_ready: false,
            panel_closing: false,
            show_settings: false,
            editing: false,
            live_ready: false,
            live_closing: false,
            drag: false,
            save_at: None,
            release_at: None,
            next_frame: None,
            motion: None,
            turn: 0,
        }
    }

    fn live(&self) -> bool {
        self.prefs.live || !self.native_ok || self.migrating
    }

    fn pet(&self) -> Window {
        if self.live() && self.live_ready {
            if let Some(pet) = self.app.get_window("pet") {
                return pet;
            }
        }
        self.host.clone()
    }

    fn panel(&self) -> Option<WebviewWindow> {
        self.app.get_webview_window("panel")
    }

    fn remember(&self) {
        let path = self.root.join("appearance-v1.json");
        if let Ok(json) = serde_json::to_vec(&self.prefs) {
            if std::fs::read(&path).ok().as_ref() != Some(&json) {
                let _ = std::fs::create_dir_all(&self.root);
                let _ = std::fs::write(path, json);
            }
        }
    }

    fn persist(&mut self) -> tauri::Result<()> {
        self.save_at = None;
        self.drag = false;
        let point = self.pet().outer_position()?;
        if self.position != Some(point) {
            self.position = Some(point);
            let _ = std::fs::create_dir_all(&self.root);
            let _ = std::fs::write(
                self.root.join("position.txt"),
                format!("{},{}", point.x, point.y),
            );
        }
        Ok(())
    }

    fn draw(&mut self) -> tauri::Result<bool> {
        let size = self.host.outer_size()?;
        let wh = (size.width as usize, size.height as usize);
        let Some(surface) = self.surface else {
            return Ok(false);
        };
        Ok(self
            .painter
            .draw(&self.app, self.prefs.girl, wh, self.motion)
            .is_some_and(|pixels| native::paint(surface, wh, &pixels)))
    }

    fn can_play(&self) -> bool {
        !self.hidden && !self.live() && !self.prefs.reduced && native::animations_allowed()
    }

    fn rest(&mut self, seconds: u64) {
        self.motion = None;
        self.next_frame = (self.prefs.idle && !self.panel_open && self.can_play())
            .then(|| Instant::now() + Duration::from_secs(seconds));
    }

    fn animate(&mut self) -> tauri::Result<()> {
        if !self.can_play() {
            self.rest(44);
        } else {
            let (turn, index) = self.motion.map(|(m, i)| (m, i + 1)).unwrap_or_else(|| {
                let current = self.turn;
                self.turn = (current + 1) % frames::count();
                (current, 0)
            });
            if let Some(ms) = frames::duration(turn, index) {
                self.motion = Some((turn, index));
                self.next_frame = Some(Instant::now() + Duration::from_millis(ms));
            } else {
                self.rest(44);
            }
        }
        if !self.hidden && !self.live() && !self.draw()? {
            self.native_ok = false;
            self.refresh()?;
        }
        Ok(())
    }

    fn refresh(&mut self) -> tauri::Result<()> {
        self.rest(28);
        if self.hidden {
            return Ok(());
        }
        let factor = f64::from(self.prefs.scale) / 100.;
        let size = LogicalSize::new(152. * factor, 218. * factor);
        if !self.live() {
            self.host.set_size(size)?;
            place_pet(&self.host, self.position)?;
            let point = self.host.outer_position()?;
            if self.draw()?
                && self
                    .surface
                    .is_some_and(|s| s.present(point.x, point.y, self.prefs.topmost))
            {
                self.remove_live()?;
            } else {
                // Public source builds ship without the private frames. They
                // keep the existing Vue fallback, never an invisible HWND.
                self.native_ok = false;
                self.rest(44);
            }
        }
        if self.live() {
            self.painter.clear();
            if self.live_closing {
                return Ok(());
            }
            if let Some(pet) = self.app.get_window("pet") {
                if self.live_ready {
                    pet.set_size(size)?;
                    pet.set_always_on_top(self.prefs.topmost)?;
                    place_pet(&pet, self.position)?;
                    pet.show()?;
                    if let Some(surface) = self.surface {
                        surface.hide();
                    }
                    pet.emit_to("pet", "panel-visible", self.panel_open)?;
                }
            } else {
                self.live_ready = false;
                create_webview(&self.app, "pet")?;
            }
        }
        if let Some(panel) = self.panel().filter(|_| !self.panel_closing) {
            panel.set_always_on_top(self.prefs.topmost)?;
            if self.panel_open {
                place_panel(&self.pet(), &panel)?;
            }
        }
        Ok(())
    }

    fn remove_live(&mut self) -> tauri::Result<()> {
        if let Some(pet) = self
            .app
            .get_webview_window("pet")
            .filter(|_| !self.live_closing)
        {
            pet.hide()?;
            pet.destroy()?;
            self.live_closing = true;
            self.live_ready = false;
        }
        Ok(())
    }

    fn show_panel(&mut self, settings: bool) -> tauri::Result<()> {
        self.release_at = None;
        self.panel_open = true;
        self.show_settings |= settings;
        if self.motion.is_none() {
            self.next_frame = None;
        }
        if self.hidden {
            self.hidden = false;
            self.refresh()?;
        }
        if self.panel_closing {
            return Ok(());
        }
        let Some(panel) = self.panel() else {
            self.panel_ready = false;
            if let Err(e) = create_webview(&self.app, "panel") {
                self.panel_open = false;
                self.rest(28);
                return Err(e);
            }
            return Ok(());
        };
        if !self.panel_ready {
            return Ok(());
        }
        panel.set_always_on_top(self.prefs.topmost)?;
        place_panel(&self.pet(), &panel)?;
        if self.show_settings && !self.editing {
            panel.emit_to("panel", "show-settings", ())?;
        }
        self.show_settings = false;
        panel.emit_to("panel", "panel-visible", true)?;
        if self.live_ready {
            self.pet().emit_to("pet", "panel-visible", true)?;
        }
        panel.show()?;
        panel.set_focus()
    }

    fn close(&mut self) -> tauri::Result<()> {
        self.panel_open = false;
        self.show_settings = false;
        if let Some(panel) = self.panel().filter(|_| !self.panel_closing) {
            panel.hide()?;
            if self.panel_ready {
                panel.emit_to("panel", "panel-visible", false)?;
            }
            // A short grace period makes a second click instant. If a draft
            // is open keep it in memory without writing it to the profile.
            self.release_at = Some(Instant::now() + Duration::from_millis(1600));
        }
        if self.live_ready {
            self.pet().emit_to("pet", "panel-visible", false)?;
        }
        if self.motion.is_none() {
            self.rest(28);
        }
        Ok(())
    }

    fn apply(&mut self, options: Options) -> tauri::Result<()> {
        let change = self.migrating || options != self.prefs;
        self.migrating = false;
        self.prefs = options;
        self.remember();
        if change {
            self.refresh()?;
        }
        Ok(())
    }

    fn process(&mut self, event: Event) -> tauri::Result<()> {
        match event {
            Event::Click | Event::Toggle => {
                if matches!(event, Event::Click) {
                    self.motion = None;
                    self.animate()?;
                }
                if self.panel_open {
                    self.close()?;
                } else {
                    self.show_panel(false)?;
                }
            }
            Event::Play => {
                if self.live_ready {
                    self.pet().emit_to("pet", "play-motion", ())?;
                } else {
                    self.motion = None;
                    self.animate()?;
                }
            }
            Event::Repaint => {
                if !self.live() && !self.hidden {
                    self.rest(28);
                    if !self.draw()? {
                        self.native_ok = false;
                        self.refresh()?;
                    }
                }
            }
            Event::Show => {
                self.hidden = false;
                self.refresh()?;
            }
            Event::Dashboard => self.show_panel(false)?,
            Event::Settings => self.show_panel(true)?,
            Event::Close => self.close()?,
            Event::Hide => {
                self.hidden = true;
                self.close()?;
                if let Some(surface) = self.surface {
                    surface.hide();
                }
                self.rest(28);
                self.remove_live()?;
                self.painter.clear();
            }
            Event::Menu => pet_menu(&self.pet())?,
            Event::Apply(opts) => self.apply(opts)?,
            Event::Ready(label, opts) if label == "pet" && !self.live_closing => {
                self.live_ready = true;
                if self.migrating || (!self.panel_open && self.prefs != opts) {
                    self.apply(opts)?;
                } else {
                    self.refresh()?;
                }
            }
            Event::Ready(label, opts) if label == "panel" && !self.panel_closing => {
                self.panel_ready = true;
                self.apply(opts)?;
                if self.panel_open {
                    self.show_panel(false)?;
                }
            }
            Event::Ready(_, _) => {}
            Event::PanelGone => {
                self.panel_closing = false;
                self.panel_ready = false;
                self.editing = false;
                if self.panel_open {
                    self.show_panel(false)?;
                }
            }
            Event::LiveGone => {
                self.live_closing = false;
                self.live_ready = false;
                if self.live() && !self.hidden {
                    self.refresh()?;
                }
            }
            Event::Editing(active) => {
                self.editing = active;
                if !active && !self.panel_open {
                    self.release_at = Some(Instant::now() + Duration::from_millis(1600));
                }
            }
            Event::BeginDrag => {
                self.drag = true;
                self.save_at = Some(Instant::now() + Duration::from_secs(2));
            }
            Event::Place(point, save) => {
                if !self.live() && !self.hidden {
                    self.host.set_position(point)?;
                    if save {
                        self.persist()?;
                    }
                }
            }
            Event::Moved => {
                if self.drag {
                    self.save_at = Some(Instant::now() + Duration::from_millis(350));
                }
                if self.panel_open && self.panel_ready {
                    if let Some(panel) = self.panel() {
                        place_panel(&self.pet(), &panel)?;
                    }
                }
            }
            Event::Quit => {
                if self.drag {
                    let _ = self.persist();
                }
                self.app.exit(0);
            }
        }
        Ok(())
    }

    pub(super) fn run(mut self, rx: Receiver<Event>) {
        if let Err(error) = self.refresh() {
            eprintln!("Unable to show pet: {error}");
        }
        loop {
            let next = [self.next_frame, self.save_at, self.release_at]
                .into_iter()
                .flatten()
                .min();
            let event = if let Some(time) = next {
                match rx.recv_timeout(time.saturating_duration_since(Instant::now())) {
                    Ok(event) => Some(event),
                    Err(mpsc::RecvTimeoutError::Timeout) => None,
                    Err(_) => break,
                }
            } else if let Ok(event) = rx.recv() {
                Some(event)
            } else {
                break;
            };
            if let Some(event) = event {
                if let Err(error) = self.process(event) {
                    eprintln!("Desktop action: {error}");
                }
            }
            let now = Instant::now();
            if self.save_at.is_some_and(|t| t <= now) {
                let _ = self.persist();
            }
            if self.release_at.is_some_and(|t| t <= now) {
                self.release_at = None;
                if !self.panel_open && !self.editing && !self.panel_closing {
                    if let Some(panel) = self.panel() {
                        self.panel_closing = panel.destroy().is_ok();
                        if self.panel_closing {
                            self.panel_ready = false;
                        }
                    }
                }
            }
            if self.next_frame.is_some_and(|t| t <= now) {
                self.next_frame = None;
                if let Err(e) = self.animate() {
                    eprintln!("Pet frame: {e}");
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn native_options_are_strictly_nonfinancial() {
        let mut value = serde_json::to_value(Options::default()).unwrap();
        assert_eq!(value.as_object().unwrap().len(), 6);
        value["rate"] = serde_json::json!("7");
        assert!(serde_json::from_value::<Options>(value).is_err());
    }
    #[test]
    fn invalid_cached_scale_is_replaced() {
        let invalid = Options {
            scale: u32::MAX,
            ..Options::default()
        };
        assert_eq!(invalid.checked().scale, 100);
        assert_eq!(
            Options {
                scale: 150,
                ..invalid
            }
            .checked()
            .scale,
            150
        );
    }
}
