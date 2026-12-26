# 本地验证记录 · 2026-11-03

环境为 Windows 11 x64、WebView2、MSVC、Windows SDK 10.0.26100、Node 24。开发期间补装 Rust MSVC 1.99.1。桌面实际测试在单显示器 144 DPI（150%）进行。

| 阶段 | 运行与证据 | 验收边界 |
|---|---|---|
| M0 | `cargo build --locked --release --manifest-path spikes/tauri-transparent/Cargo.toml`、`pwsh -File spikes/tauri-transparent/smoke.ps1`。真实窗口验证透明角落、置顶、单击、Esc、拖动 | Alpha 为零的角落仍命中 WebView2 窗口，保留紧贴画布的小窗和独立面板。采样截图在 artifacts/m0-panel.png |
| M1 | `npm test`、`npm run e2e`。覆盖排班收入、选择角色、展开、关闭和保存恢复 | 按任务书作为当前规范。补充设计文件尚未收到 |
| M2 | `pwsh -File spikes/tauri-transparent/smoke.ps1 -Desktop -Executable artifacts/WageSpark-0.1.0-win-x64.exe`。150% 下验证实际桌宠、菜单、面板、拖拽和重启恢复 | 混合 DPI、不同任务栏方位、登录自启和托盘实际找回仍需人工验证 |
| M3 | `npm test`、`npm run e2e`。导入正常 PNG，拒绝损坏文件并保留已有角色。测试月历、休假、愿望、中英文和金额遮挡 | 单自定义角色槽，独立图像与 JSON，无压缩包。内置角色为原创占位素材 |
| M4 | `npm run build`、`cargo test --locked --release --manifest-path src-tauri/Cargo.toml`、`cargo build --locked --release --manifest-path src-tauri/Cargo.toml`。EXE 和 Web ZIP 见 artifacts/，配套 SHA256SUMS.txt | 未签名本地开发版。Windows 10、100%/200% 和多屏混合缩放、睡眠唤醒及冷启动闪帧专项测试待补 |

测试截图只使用合成薪资、原创占位角色或中性桌面背景。桌面位置恢复会把位于屏幕边缘之外的旧坐标夹到可用工作区内。

最终验证通过 10 项 Vitest、3 项 Playwright（生产预览）、2 项 Rust 单测。Windows 便携产物在本机以 150% 缩放启动并通过真实窗口冒烟测试。Web ZIP 含 index.html 和两个构建资源，Windows 文件的 PE Machine 为 x64，Authenticode 状态为 NotSigned。

## 发布前事项

确认项目名和美术分发权，补齐兼容性验证、签名决定和依赖许可文本。CI 已写入本地仓库，等待用户授权后的远程运行。发布前保留签名状态说明、校验文件、安装／启动说明和已知问题。

## 视觉修订

私人开发版采用直接提取的参考图帧，透明裁切后对齐到统一脚底基线。新增像素对话气泡，随工作状态变化，并用浏览器 E2E 验证单击后显示。UI 采用石灰色物品栏边框、草绿色按钮和格状进度条。含参考图衍生素材的构建单独存放在 artifacts/private-visual-preview/。

## 2026-12-20 · 设置备份、下班提醒与计薪舍入

在 Windows 11 x64 上使用 Node 24、Edge、WebView2 和 Rust MSVC 1.99.1 验证。只使用合成排班、测试金额和仓库占位角色。基线为 `9d76a60`。

- `npm test` 通过 5 个文件的 46 项测试。4 个舍入用例在基线均失败，修复后全部通过。另覆盖备份字段、版本和大小限制，跨夜、休假、夏令时、长暂停和时间回拨。
- `npm run e2e` 通过 12 项。执行 `npm run build` 后，在 PowerShell 设置 `$env:WAGESPARK_PREVIEW='1'` 并执行 `npm run e2e -- --workers=1`，生产预览同样通过 12 项。额外检查四种语言的 360 像素宽恢复预览，均无横向溢出。
- `cargo test --locked --manifest-path src-tauri/Cargo.toml` 通过 2 项。`cargo build --locked --release --manifest-path src-tauri/Cargo.toml` 成功生成未签名的 x64 程序。
- 在隔离的 Windows 桌面和临时 WebView2 配置中启动实际程序。验证桌宠置顶、面板开合、导出并重新选取 JSON、预览取消、确认恢复和双窗同步。用模拟时钟检查默认关闭、开启后到点显示和随后消失。隐藏桌宠后，即使 WebView2 仍报告页面可见，下一班次也没有显示气泡或写入新时间戳。

本轮文件选择和下载由自动化工具驱动，未人工操作系统对话框。未测试真实睡眠唤醒、混合 DPI 多屏和登录自启，未运行远程 CI。

## 2026-12-26 · 恢复与提醒的边界验证

主分支为 `9d76a60`，维护分支 `maintenance/local-backup-shift-reminders` 的 `a30edf0` 已包含备份、下班提醒和计薪舍入修正，领先主分支 4 个提交。以该维护分支为基线，在独立工作树运行，使用合成排班、合成金额和源码占位角色。改动前 46 项单测、12 项 Edge 端到端测试通过。

| 重点 | 复现与复测 |
|---|---|
| 备份恢复 | 预览后修改本机隐私选项，旧实现会在确认时覆盖新值。现在只把六项显示偏好写回最新记录。双窗口测试还验证本机记录损坏时保留遮挡、阻止覆盖，修复后可在原预览重试。含 UTF-8 BOM 的文件按实际字节计，4096 字节可预览，4097 字节拒绝。 |
| 下班提醒 | 持有跨窗口锁，在下班后隐藏并恢复页面、补记休假或隐藏桌宠，旧实现会写入过期提醒。复测均不显示、不占用时间戳，下一班正常提醒。另测旧设置中的字符串开关、存储读写失败、坏时间戳、跨年夜班和班末休息。暂停 60 秒允许提醒，60 秒加 1 毫秒跳过。 |
| 舍入 | 午夜休息后的 2.5 个计薪小时，按两位和四位小数分别检查临界点前后 1 毫秒。两个日薪 100.005 的班次合计显示 200.01。沿用现有计薪公式。 |

本地使用 Node 24、Edge、Rust 1.99.1 MSVC，按顺序运行。

- `npm test -- --maxWorkers=1` 通过 5 个文件共 55 项。
- `npm run e2e -- --workers=1` 通过 20 项。`npm run build` 类型检查和构建通过。设置进程变量 `WAGESPARK_PREVIEW=1` 后重跑，生产预览通过相同的 20 项。
- `cargo test --locked --manifest-path src-tauri/Cargo.toml` 通过 2 项窗口定位测试。加 `--release` 重跑，两项同样通过。
- `cargo build --locked --release --manifest-path src-tauri/Cargo.toml` 生成 Windows x64 图形程序。检查 EXE 的 PE 头和嵌入资源，入口 HTML 引用本轮构建的脚本与样式，解压出的 JavaScript、CSS、WebP 和 SVG 均与 `dist/assets/` 文件逐字节一致。

在 Edge 中模拟时钟和 Tauri 窗口的可见状态。未在日常桌面执行会移动鼠标和改写位置记录的冒烟脚本，真实托盘隐藏、系统休眠唤醒与多屏操作仍待实机验证。
