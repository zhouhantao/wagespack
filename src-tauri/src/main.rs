#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod frames;
mod native;

mod desktop;
mod layout;
use desktop::{Desktop, Event, Options};
use std::{
    path::PathBuf,
    sync::mpsc::{self, Sender},
};
use tauri::menu::{Menu, MenuItem};
use tauri::tray::TrayIconBuilder;
use tauri::{AppHandle, Manager, WebviewWindow, Window, WindowBuilder, WindowEvent};
use tauri_plugin_autostart::ManagerExt;

fn send(app: &AppHandle, event: Event) {
    if let Some(tx) = app.try_state::<Sender<Event>>() {
        let _ = tx.send(event);
    }
}

#[tauri::command]
fn toggle_panel(app: AppHandle, close: bool) {
    send(&app, if close { Event::Close } else { Event::Toggle });
}

#[tauri::command]
fn desktop_ready(window: WebviewWindow, options: Options) {
    send(
        window.app_handle(),
        Event::Ready(window.label().into(), options.checked()),
    );
}

#[tauri::command]
fn sync_pet(window: WebviewWindow, options: Options) {
    if window.label() == "panel" {
        send(window.app_handle(), Event::Apply(options.checked()));
    }
}

#[tauri::command]
fn editor_open(app: AppHandle, editing: bool) {
    send(&app, Event::Editing(editing));
}

#[tauri::command]
fn begin_drag(app: AppHandle) {
    send(&app, Event::BeginDrag);
}

#[tauri::command]
fn open_pet_menu(app: AppHandle) {
    send(&app, Event::Menu);
}

#[tauri::command]
fn set_startup(app: AppHandle, enabled: bool) -> Result<(), String> {
    let startup = app.autolaunch();
    (if enabled {
        startup.enable()
    } else {
        startup.disable()
    })
    .map_err(|error| error.to_string())
}

// Use the same root as WebView2, including Windows' documented override for
// test profiles. No browser database inspection and no new financial store.
fn data_dir(app: &AppHandle) -> tauri::Result<PathBuf> {
    if let Some(dir) = std::env::var_os("WEBVIEW2_USER_DATA_FOLDER")
        .map(PathBuf::from)
        .filter(|p| p.is_absolute())
    {
        return Ok(dir);
    }
    app.path().app_local_data_dir()
}

fn pet_menu(pet: &Window) -> tauri::Result<()> {
    let app = pet.app_handle();
    let play = MenuItem::with_id(app, "play", "来个动作 / Play", true, None::<&str>)?;
    let settings = MenuItem::with_id(
        app,
        "settings",
        "设置与角色 / Settings & characters",
        true,
        None::<&str>,
    )?;
    let hide = MenuItem::with_id(app, "hide", "隐藏 / Hide", true, None::<&str>)?;
    let exit = MenuItem::with_id(app, "exit", "退出 / Quit", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&play, &settings, &hide, &exit])?;
    pet.popup_menu(&menu)
}

fn install_tray(app: &mut tauri::App) -> tauri::Result<()> {
    let show = MenuItem::with_id(app, "show", "找回桌宠 / Show pet", true, None::<&str>)?;
    let info = MenuItem::with_id(app, "info", "信息与设置 / Dashboard", true, None::<&str>)?;
    let hide = MenuItem::with_id(app, "hide", "隐藏桌宠 / Hide pet", true, None::<&str>)?;
    let exit = MenuItem::with_id(app, "exit", "退出 / Quit", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&show, &info, &hide, &exit])?;
    let mut tray = TrayIconBuilder::new()
        .menu(&menu)
        .tooltip("wagespack")
        .show_menu_on_left_click(true);
    if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon.clone());
    }
    tray.build(app)?;
    Ok(())
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_autostart::Builder::new().build())
        .setup(|app| {
            let (tx, rx) = mpsc::channel();
            app.manage(tx.clone());
            let host = WindowBuilder::new(app, "resident")
                .title("wagespack Anchor")
                .decorations(false)
                .shadow(false)
                .resizable(false)
                .visible(false)
                .focused(false)
                .skip_taskbar(true)
                .inner_size(152., 218.)
                .build()?;
            let surface = native::attach(&host, tx);
            let root = data_dir(app.handle())?;
            install_tray(app)?;
            let desktop = Desktop::new(app.handle().clone(), host, surface, root);
            std::thread::Builder::new()
                .name("companion".into())
                .spawn(move || desktop.run(rx))?;
            Ok(())
        })
        .on_menu_event(|app, item| match item.id.as_ref() {
            "settings" => send(app, Event::Settings),
            "play" => send(app, Event::Play),
            "show" => send(app, Event::Show),
            "info" => send(app, Event::Dashboard),
            "hide" => send(app, Event::Hide),
            "exit" => send(app, Event::Quit),
            _ => {}
        })
        .on_window_event(|window, event| {
            let app = window.app_handle();
            match event {
                WindowEvent::CloseRequested { api, .. } => {
                    api.prevent_close();
                    send(
                        app,
                        if window.label() == "panel" {
                            Event::Close
                        } else {
                            Event::Hide
                        },
                    );
                }
                WindowEvent::Moved(_) if window.label() != "panel" => send(app, Event::Moved),
                WindowEvent::ScaleFactorChanged { .. } if window.label() == "resident" => {
                    send(app, Event::Repaint)
                }
                WindowEvent::Destroyed if window.label() == "panel" => send(app, Event::PanelGone),
                WindowEvent::Destroyed if window.label() == "pet" => send(app, Event::LiveGone),
                _ => {}
            }
        })
        .invoke_handler(tauri::generate_handler![
            toggle_panel,
            desktop_ready,
            sync_pet,
            editor_open,
            begin_drag,
            set_startup,
            open_pet_menu
        ])
        .run(tauri::generate_context!())
        .expect("Unable to start wagespack");
}
