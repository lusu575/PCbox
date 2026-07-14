# AGENTS.md — PCbox 项目索引

本文件是 AI 代理和新贡献者进入仓库后的第一入口。开始任何任务前，先读本文件，再按“文档索引”读取与任务相关的规范。

## 1. 项目目标

PCbox 是 Windows 工具集合，工具通过 Tab 接入；手机box 是 Android 配套端。

首版必须交付：

1. PCbox「AI朗读」Tab：用 PCbox 原生 UI/UX 替换旧应用入口，复用 `reading-ai-tts 1.3.4` 的 Python/IndexTTS2 引擎能力，不嵌入或拉起旧 WinForms 主窗口。
2. PCbox「手机互传助手」Tab 与手机box「PC 互传助手」Tab：同一局域网内安全配对、双向发送、历史记录与受限预览。0.0.1 只支持整请求重试，不宣称断点续传。
3. 可扩展的 Tab/工具注册边界，后续工具不能把自己的依赖、状态和权限扩散到应用全局。

Windows 产品名固定为 `PCbox`，Android 产品名固定为 `手机box`。两个应用首版版本均为 `0.0.1`。

## 2. 当前架构决策

- Windows 应用壳：Electron + electron-vite + React + TypeScript；主进程能力只通过 preload 暴露的窄 IPC 接口进入 renderer。
- Android 应用壳：Capacitor + React + TypeScript；文件下载、文件系统和偏好存储通过 Capacitor 插件访问。
- 共享模块：`@pcbox/protocol` 维护 API 路径、Zod schema 与类型；`@pcbox/ui` 维护双端预览/UI；`@pcbox/transfer-server` 维护 PC 端流式 HTTP 服务。
- 互传：PC 作为局域网协调端并监听私有/回环 IP；Android 主动连接，使用 6 位配对码换取 Bearer 令牌，传输方向双向。
- 朗读：Python 3.10 FastAPI/IndexTTS2/PyTorch CUDA 继续作为受控 sidecar；PCbox 负责生命周期、设置和 Tab UI。
- 本地持久化：0.0.1 使用原子写入的 JSON 元数据与独立 content 目录；若规模要求迁至 SQLite，必须带迁移与回滚测试。
- 应用版本与互传协议版本分离：应用从 `0.0.1` 开始，协议从 `1` 开始。

变更以上决策前，必须更新 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)，记录替代方案、风险、迁移影响和兼容策略。

## 3. 版本硬规则

[VERSION](VERSION) 是 PCbox 与手机box 的唯一版本真源。

- 每次产品交付只允许严格增加 `0.0.1`：`x.y.z -> x.y.(z+1)`；当前阶段不得跳号。
- 每次版本递增必须同时新增 `CHANGELOG.md` 对应条目。
- 不得只改任一 `package.json`、Android `versionName` 或安装包配置中的版本。
- 文档、协议或来源模块的版本不能冒充应用版本。
- 提交前运行 `node scripts/version-check.mjs`。
- 发布使用 `node scripts/version-bump.mjs --summary "摘要"`，不要手工拼接版本条目。

完整流程见 [docs/VERSIONING.md](docs/VERSIONING.md) 与 [UPDATE.md](UPDATE.md)。

## 4. 实现边界

### 工具 Tab

- 工具通过稳定的注册接口声明 `id`、名称、图标、路由、能力和生命周期钩子。
- Tab UI 不直接启动进程、访问任意路径或打开网络端口；必须调用受限的后端命令。
- 工具私有设置、缓存和日志使用自己的命名空间。
- 删除或禁用工具时，不得破坏其他 Tab 的启动和设置。

### 互传

- 同 Wi-Fi、IP 和主机名都不是身份凭据。
- 所有数据接口必须要求已配对设备 Bearer 令牌并执行严格 Origin 白名单；明文 HTTP 仅限用户明确知情的受信任专用 LAN，加入 TLS 时必须固定证书或重新配对。
- 接收文件使用有界流写入临时文件，完成 SHA-256 校验后再提交内容与元数据；超限或失败不得留下完成记录。
- 文件名必须拒绝绝对路径、`..`、Windows 保留名、NTFS ADS 和控制字符。
- 预览只能读取应用 Inbox 内已验证完成的文件；不能给 WebView 暴露整个用户目录。
- 协议行为、错误码或消息结构变化时同步更新 `@pcbox/protocol`、[docs/TRANSFER_PROTOCOL.md](docs/TRANSFER_PROTOCOL.md) 和跨版本 fixtures。

### 朗读迁移

- 来源目录：`F:\AI\reading-ai-tts`；来源版本：`1.3.4`。
- 不提交 `runtime/models`、`.venv`、私人音色、PID、锁、日志、令牌和隧道状态。
- 迁移后必须重建 Python 虚拟环境；旧环境包含硬编码路径，不能原样搬运。
- 必须保留并验证 `vendor/index-tts` 的本地补丁，升级上游前先做补丁清单对照。
- sidecar 的 tool root、data root、监听地址和端口必须可注入；PCbox 使用仅本机受控连接。
- 迁移细节见 [docs/READING_AI_TTS_MIGRATION.md](docs/READING_AI_TTS_MIGRATION.md)。

## 5. 开发与验证

任何实现任务至少完成：

1. 先确认相关文档和现有测试，不凭空发明接口。
2. 保持 `@pcbox/protocol`、传输服务和双端调用方同步。
3. 为正常路径、错误路径和恢复路径补测试。
4. 运行 `pnpm lint`、`pnpm typecheck`、`pnpm test` 和 `pnpm build`，或覆盖本次范围的等价命令。
5. 运行 `node scripts/version-check.mjs`。
6. 若构成产品交付，严格补丁加一并更新 CHANGELOG。
7. 更新受影响的架构、协议、迁移或操作文档。

禁止提交生成物、模型、运行数据、凭据或包含用户内容的测试样本。

## 6. 文档索引

- 总览与技术决策：[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- 本地环境与开发流程：[docs/DEVELOPMENT.md](docs/DEVELOPMENT.md)
- 双端 UI/UX 与图标：[docs/DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md)
- Android 共享环境：[docs/ANDROID_BUILD_ENVIRONMENT.md](docs/ANDROID_BUILD_ENVIRONMENT.md)
- 互传协议与安全模型：[docs/TRANSFER_PROTOCOL.md](docs/TRANSFER_PROTOCOL.md)
- 朗读应用迁移：[docs/READING_AI_TTS_MIGRATION.md](docs/READING_AI_TTS_MIGRATION.md)
- 版本与发布：[docs/VERSIONING.md](docs/VERSIONING.md)
- 升级操作清单：[UPDATE.md](UPDATE.md)
- 用户可见更新：[CHANGELOG.md](CHANGELOG.md)

## 7. 完成定义

任务只有在以下条件全部满足时才算完成：

- 行为与验收条件一致，未引入未授权的范围扩张。
- 测试通过，并覆盖新增的失败和恢复路径。
- 安全边界没有降级；敏感数据未写入日志或仓库。
- 相关文档与实现同步。
- 版本校验通过；若为交付版本，VERSION 严格加 `0.0.1` 且 CHANGELOG 有对应条目。
- 没有遗留调试进程、开发服务器或浏览器自动化会话。

## 8. 本机浏览器自动化守则

- Playwright/Chrome 默认 headless；除非用户明确要求，不使用 `--headed`。
- 任务暂停或结束前执行对应 close 命令，例如 `pwcli close`。
- 若桌面出现左上角白色矩形，运行 `powershell -ExecutionPolicy Bypass -File F:\AI\tools\Clear-CodexPlaywrightWhiteBoxes.ps1 -WatchSeconds 20`。
