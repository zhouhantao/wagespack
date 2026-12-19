# wagespack

wagespack is a local-first pixel desktop pet for Windows and the web. Click the pet to open the earnings estimate, countdown, work progress, and wish list. Click the close button or press Escape to collapse the dashboard. The Windows app supports dragging and tray recovery.

Run `npm ci`, then `npm run dev` for the web app. Run `npm test`, `npm run e2e`, and `npm run build` to verify it. With the Rust MSVC toolchain, C++ Build Tools, and Windows SDK installed, run `cargo build --locked --release --manifest-path src-tauri/Cargo.toml`. The local Windows executable requires WebView2. Browser tests use Microsoft Edge.

## Local display settings

Open the pet dashboard and choose **Backup and restore → Export settings** to download `wagespack-settings-v1.json`. To restore, choose a local v1 JSON file (up to 4,096 bytes), compare the current and saved values, then confirm or cancel. An invalid file or a failed read or write leaves the settings unchanged.

Only language, theme, decimal places, animation, idle interactions and mini mode transfer. Pay and its history, currency, shifts, leave, goals, characters and images, amount masking, reminders and Windows preferences stay on the current device. Backups are manual and local.

## End-of-shift reminder

Enable **Settings → Work hours → End-of-shift reminder** and save. This option is off by default. While the pet window or web page is visible, a short message without amounts appears for about 10 seconds at shift end. Overnight shifts use the start date for scheduling and leave, and the actual end time for the reminder. Days off and leave are skipped.

The app uses its own clock, with no OS notification permission or new background service. Missed reminders are skipped after closing or hiding the app, or when clock checks are more than 60 seconds apart. Only the last notified shift end is stored locally for duplicate suppression.

## Current limits

The compact transparent window still intercepts pointer input within its bounds. Earnings are estimates. This is an unsigned development build. See the [Chinese README](README.md) for the character format and current limits.
