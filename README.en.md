# wagespack

wagespack is a local-first pixel desktop pet for Windows and the web. Click the pet to open the earnings estimate, countdown, work progress, and wish list. Click the close button or press Escape to collapse the dashboard. The Windows app supports dragging and tray recovery.

[Download for Windows 11 x64](https://github.com/zhouhantao/wagespack/releases/latest/download/wagespack.exe) · [Release notes and checksums](https://github.com/zhouhantao/wagespack/releases/latest)

## What changed in 0.2

The built-in Windows pet is a native layered window. It plays ten short reactions, with no continuous drawing between actions. Right-click and select **Play** or click the portrait in the dashboard. The eye button masks displayed amounts. Editing fields still show their original values.

The app creates the dashboard on demand. Closing it releases the web view after a 1.6 second grace period. An editor, a backup preview or a pending wish can keep the panel in memory to preserve drafts. Save before quitting. Mini amounts, imported characters, shift reminders and optional idle pay bubbles require live mode. Enable idle pay bubbles in settings to bring back pay-related speech. The defaults avoid exposing earnings on an unattended desktop.

Exit the previous instance before replacing the executable. Existing local data and the launch identifier are retained. Keep the same file path for Windows sign-in startup.

## Development

Run `npm ci`, then `npm run dev` for the web app. Run `npm test`, `npm run e2e`, and `npm run build` to verify it. With the Rust MSVC toolchain, C++ Build Tools, and Windows SDK installed, run `cargo build --locked --release --manifest-path src-tauri/Cargo.toml`. The local Windows executable requires WebView2. Browser tests use Microsoft Edge.

## Local display settings

Open the pet dashboard and choose **Backup and restore → Export settings** to download `wagespack-settings-v1.json`. To restore, choose a local v1 JSON file (up to 4,096 bytes), compare the current and saved values, then confirm or cancel. An invalid file or a failed read or write leaves the settings unchanged.

Only language, theme, decimal places, animation, idle interactions and mini mode transfer. Pay and its history, currency, shifts, leave, goals, characters and images, amount masking, reminders and Windows preferences stay on the current device. Backups are manual and local.

## End-of-shift reminder

Enable **Settings → Work hours → End-of-shift reminder** and save. This option is off by default. While the pet window or web page is visible, a short message without amounts appears for about 10 seconds at shift end. Overnight shifts use the start date for scheduling and leave, and the actual end time for the reminder. Days off and leave are skipped.

The app uses its own clock, with no OS notification permission or new background service. Missed reminders are skipped after closing or hiding the app, or when clock checks are more than 60 seconds apart. Only the last notified shift end is stored locally for duplicate suppression.

## Current limits

Fully transparent pixels in native mode pass clicks through. The live mode web view still uses a rectangular hit area. The public source build uses the web-based fallback, since the authorized art only ships inside the executable. Earnings are estimates. The Windows executable is unsigned. See the [Chinese README](README.md) for the character format and current limits.
