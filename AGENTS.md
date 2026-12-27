# wagespack
- Windows 11 x64 与 Web，本地优先，代码 MIT。
- 先按 docs/plan.md 的阶段验收。计算 core 禁止依赖 Vue、DOM 和 Tauri。
- 测试先行，构建与实际桌面效果分别记录。
- 原图、私有派生素材和用户工资数据留在版本控制外。禁止未经确认的远程推送及发布。
- 本地 Tauri 构建需要 Node、Rust MSVC、Windows SDK 和 WebView2。
- 版本号在 package.json、package-lock.json、src-tauri/Cargo.toml 与 Cargo.lock 保持一致。Tauri 的 local.wagespark.desktop 和 Web 的 wagespark.* 存储键保持兼容。
- 先跑 npm test、npm run build、npm run e2e，再执行 cargo test --locked --release --manifest-path src-tauri/Cargo.toml 和 cargo build --locked --release --manifest-path src-tauri/Cargo.toml。CI 验收无原画的源码构建。
- Windows 发布文件单独用 .\scripts\check-resident.ps1 -Executable <打包好的 wagespack.exe> -Cycles 10 验证，要求两套已授权的内置原画。测试使用 artifacts 下的隔离配置，不通过全局键鼠输入驱动其他窗口。历史 spikes 脚本仅适用于 0.1 的常驻双窗口。
- Windows 原生绘制见 src-tauri/src/native.rs 和 frames.rs。desktop.rs 串行处理窗口与空闲计时，layout.rs 管理定位。动作与徽章由 src/pet 下的 JSON 共享。添加新动作时同时验证桌面版、Web、关闭动画和无素材回退。
