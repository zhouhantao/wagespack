use tauri::{PhysicalPosition, PhysicalSize, WebviewWindow, Window};

fn panel_origin(
    pet: PhysicalPosition<i32>,
    pet_width: i32,
    panel: (i32, i32),
    area: (i32, i32, i32, i32),
    gap: i32,
) -> PhysicalPosition<i32> {
    let (left, top, width, height) = area;
    let max_x = left + (width - panel.0).max(0);
    let max_y = top + (height - panel.1).max(0);
    let right = pet.x + pet_width + gap;
    let x = if right <= max_x {
        right
    } else {
        pet.x - panel.0 - gap
    };
    PhysicalPosition::new(x.clamp(left, max_x), pet.y.clamp(top, max_y))
}

pub(super) fn place_panel(pet: &Window, panel: &WebviewWindow) -> tauri::Result<()> {
    let pet_pos = pet.outer_position()?;
    let pet_size = pet.outer_size()?;
    let panel_size = panel.outer_size()?;
    if let Some(monitor) = pet.current_monitor()? {
        let area = monitor.work_area();
        let size = PhysicalSize::new(
            panel_size.width.min(area.size.width),
            panel_size.height.min(area.size.height),
        );
        if size != panel_size {
            panel.set_size(size)?;
        }
        let gap = (8.0 * monitor.scale_factor()).round() as i32;
        panel.set_position(panel_origin(
            pet_pos,
            pet_size.width as i32,
            (size.width as i32, size.height as i32),
            (
                area.position.x,
                area.position.y,
                area.size.width as i32,
                area.size.height as i32,
            ),
            gap,
        ))?;
    }
    Ok(())
}

pub(super) fn saved_point(text: &str) -> Option<PhysicalPosition<i32>> {
    let (x, y) = text.trim().split_once(',')?;
    Some(PhysicalPosition::new(x.parse().ok()?, y.parse().ok()?))
}

pub(super) fn place_pet(pet: &Window, saved: Option<PhysicalPosition<i32>>) -> tauri::Result<()> {
    let monitors = pet.available_monitors()?;
    let on_monitor = saved.and_then(|point| {
        monitors.iter().find(|monitor| {
            let area = monitor.work_area();
            point.x >= area.position.x
                && point.y >= area.position.y
                && i64::from(point.x) < i64::from(area.position.x) + i64::from(area.size.width)
                && i64::from(point.y) < i64::from(area.position.y) + i64::from(area.size.height)
        })
    });
    let primary = pet.primary_monitor()?;
    if let Some(monitor) = on_monitor.or(primary.as_ref()) {
        let area = monitor.work_area();
        let size = pet.outer_size()?;
        let max_x = area.position.x + (area.size.width as i32 - size.width as i32).max(0);
        let max_y = area.position.y + (area.size.height as i32 - size.height as i32).max(0);
        let point = if on_monitor.is_some() {
            saved.unwrap()
        } else {
            PhysicalPosition::new(max_x - 24, max_y - 24)
        };
        pet.set_position(PhysicalPosition::new(
            point.x.clamp(area.position.x, max_x),
            point.y.clamp(area.position.y, max_y),
        ))?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::{panel_origin, saved_point};
    #[test]
    fn old_positions_accept_line_endings_and_ignore_invalid_coordinates() {
        assert_eq!(
            saved_point("-10,35\r\n"),
            Some(PhysicalPosition::new(-10, 35))
        );
        for text in ["", "34", "234,1,3", "2147483648,0"] {
            assert!(saved_point(text).is_none());
        }
    }
    use tauri::PhysicalPosition;

    #[test]
    fn prefers_right_and_switches_left_at_the_edge() {
        let area = (0, 0, 1000, 600);
        assert_eq!(
            panel_origin(PhysicalPosition::new(100, 60), 100, (300, 200), area, 8),
            PhysicalPosition::new(208, 60)
        );
        assert_eq!(
            panel_origin(PhysicalPosition::new(850, 500), 100, (300, 200), area, 8),
            PhysicalPosition::new(542, 400)
        );
    }

    #[test]
    fn handles_negative_monitor_coordinates() {
        let area = (-1600, -300, 1600, 900);
        assert_eq!(
            panel_origin(
                PhysicalPosition::new(-1100, -320),
                174,
                (612, 840),
                area,
                12
            ),
            PhysicalPosition::new(-914, -300)
        );
    }
}
