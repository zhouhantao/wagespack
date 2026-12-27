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

## 0.2.0 · Windows 轻量模式

在 Windows 11 x64、单显示器 150% 缩放下验证。通过 GitHub 获取并核对 0.1.0 的 SHA-256。两版均使用新的 WebView2 配置目录，默认内置角色，不填个人信息。预热 10 秒后约每 2 秒读一次，空闲采样覆盖第一次自动互动。统计主程序和其 WebView2 子树，不计无关应用的同名进程。以下是同一台机器分时进行的实测，硬件、WebView2 版本、窗口可见性和系统负载都会影响结果。

| 场景 | 时长 | 进程数峰值 | 平均私有提交量 | 工作集相加均值 | 进程树 CPU 时间 |
|---|---:|---:|---:|---:|---:|
| 0.1.0 初始空闲 | 48.4 秒 | 8 | 207.5 MiB | 460.5 MiB | 22.906 秒 |
| 0.2.0 初始空闲 | 48.2 秒 | 1 | 4.0 MiB | 21.1 MiB | 0.047 秒 |
| 0.2.0 已选角色后空闲 | 48.4 秒 | 1 | 4.2 MiB | 21.1 MiB | 0.016 秒 |
| 0.2.0 展开收入面板 | 15.3 秒 | 7 | 212.8 MiB | 403.9 MiB | 0.234 秒 |
| 0.2.0 收起 10 秒后 | 48.3 秒 | 1 | 7.2 MiB | 32.3 MiB | 低于本次计时分辨率 |

初始空闲私有提交量在这组样本中下降约 98%。工作集可能重复包含共享页。CPU 时间为相邻采样都存在的进程的累计时间差，使用不同进程的时间总和，不能直接当作整机占用百分比。保留编辑草稿和使用实时模式时，WebView2 仍然运行。

- 单元测试 62 项、Edge 交互测试 26 项、Rust 测试 8 项通过。分别验证了带原画的生产预览和公共源码导出的网页。运行 `npm run build` 进行类型检查和构建。
- 在暂存的 EXE 上运行 `./scripts/check-resident.ps1 -Executable <exe> -Cycles 10`。启动、透明边角穿透、角色中心命中、置顶、改动位置、重启恢复、快速收起重开、Esc、关闭请求均通过。十轮结束后每轮网页子进程数都为 0，最后一次私有提交量 9.27 MiB，GDI 对象数保持 17。脚本在指定进程内发送测试事件，真实触摸屏和多屏拖动需另测。
- 使用独立的测试目录和合成设置验证两张初始原画均为 420 × 510，20 张打包 PNG 逐个比对本机授权帧。临时移除测试目录的外观缓存，验证仅通过原 Web 存储恢复小祖、125% 缩放、遮挡和测试排班。未保存的输入在收起后保留，取消后还原。切换迷你金额和下班提醒再关回轻量模式，确认只剩桌宠。
- 发布文件为未签名 Windows x64 GUI 程序。完整休眠唤醒、混合 DPI、多显示器和长期运行未覆盖。
