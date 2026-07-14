# PCbox / 手机box 总体架构

> 局域网自动发现、长期设备记忆与恢复合同见
> [LAN_DISCOVERY_AND_TRUST.md](LAN_DISCOVERY_AND_TRUST.md)。

## 0.0.7：跨网线/Wi-Fi 的分层自动发现

同一路由器内的自动发现采用三层恢复链：PCbox 周期 UDP 定向广播；手机box 主动发送 UDP
查询并接收 PCbox 单播响应；仍无结果时，Android 原生插件并发探测手机所在 `/24` 网段的
固定 TCP `47632` 与 `GET /v1/discovery`。发现响应继续只用于换取长期 Bearer 凭证，数据
接口鉴权不变。Windows 专用网络防火墙分别放行本地子网 TCP 47632 和 UDP 47631。

只使用被动广播的方案实现最少，但家庭路由器可能过滤有线到无线广播，因此不再作为唯一
路径。mDNS/NSD 可提供标准服务发现，但不同 Android 厂商和路由器的组播过滤差异仍大，
本版保留为未来补充；固定端口的受限 `/24` HTTP 探测更容易诊断和回归。若路由器开启 AP
隔离导致无线设备不能单播访问有线设备，应用不能绕过该网络策略，必须关闭隔离或使用手动
地址连接。

## 0.0.3：AI 朗读由 PCbox 完全接管

Windows 端唯一产品入口是 PCbox。Electron 主进程通过窄 IPC 管理独立 Python
sidecar；安装包携带来源为 reading-ai-tts 1.3.4 的源码模板，运行资产位于
`F:\PCboxRuntime\AIReader`。旧 WinForms EXE 和 `F:\AI\reading-ai-tts` 不再是启动链
的一部分。模型与音色因体积和隐私不进入 Git/NSIS，首次接管时执行可重试复制；环境
始终在目标路径重新创建。替代方案“继续引用旧目录”和“把 18GB 运行资产塞入安装包”
分别因无法真正替换旧应用、安装维护与隐私风险而拒绝。

**状态**：已接受，持续实施  
**应用版本**：以根 `VERSION` 为准  
**互传 API 版本**：v1  
**最后更新**：2026-07-12

## 1. 目标与当前边界

PCbox 是 Windows 工具集合，每项工具以独立 Tab 接入。手机box 是 Android 配套端，首版提供 PC 互传助手。现有 `reading-ai-tts 1.3.4` 继续承担 GPU 推理，PCbox 用新的 Tab 和进程适配器替代旧 WinForms 控制体验。

0.0.2 起，PCbox 和手机box 采用 [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md) 定义的统一品牌与交互系统。旧朗读应用窗口不再作为产品入口，PCbox 的“AI朗读”页面是唯一日常控制 UI；Python/IndexTTS2 仍按 sidecar 边界复用。

0.0.1 的实现边界：

- Windows：Electron + electron-vite + React/TypeScript。
- Android：Capacitor 8 + React/TypeScript。
- 共享：协议 schema、预览/UI 与 PC 端传输服务均为 TypeScript workspace 包。
- 互传：PC 监听私有/回环 IP 上的 HTTP 服务，手机主动连接；6 位码配对后使用 Bearer 令牌。
- 朗读：PCbox 调用外部 `reading-ai-tts` 的 PowerShell/Python sidecar，不把 Python/CUDA 装入 Electron 主进程。
- 模型约 10.6 GiB、旧虚拟环境约 7.8 GiB，均不进入 Git 或普通安装包。

明文 HTTP 只允许用户明确知情的受信任专用局域网。公共/不受信任网络支持必须先实现 HTTPS 与证书固定，不能把“同 Wi-Fi”当作安全保证。

## 2. 系统上下文

```mermaid
flowchart LR
    U["用户"] --> PC["PCbox（Electron / Windows）"]
    U --> MB["手机box（Capacitor / Android）"]
    MB <-->|"互传 API v1；配对令牌"| PC
    READER["手机阅读应用"] -->|"用户显式启用的 TTS 接口"| TTS
    PC -->|"启动、停止、健康与设置"| TTS["reading-ai-tts Python sidecar"]
    TTS --> GPU["IndexTTS2 / PyTorch / NVIDIA GPU"]
    PC --> DATA["应用 dataRoot：元数据、content、预览票据"]
    MB --> CAP["Capacitor：Preferences / Filesystem / File Transfer"]
```

## 3. 容器与职责

```mermaid
flowchart TB
    subgraph Desktop["apps/pcbox"]
        RENDERER["React renderer：Tab 与页面"]
        PRELOAD["preload：窄 desktopApi"]
        MAIN["Electron main：窗口、IPC、生命周期"]
        READING["ReadingService：旧朗读适配"]
        RENDERER --> PRELOAD --> MAIN
        MAIN --> READING
    end

    subgraph Shared["packages"]
        PROTOCOL["@pcbox/protocol\n路径、Zod schema、类型"]
        SERVER["@pcbox/transfer-server\n配对、鉴权、流式文件与元数据"]
        UI["@pcbox/ui\n图片/媒体/PDF/Office/文本预览"]
    end

    subgraph Mobile["apps/mobile-box"]
        MOBILEUI["React UI"]
        CLIENT["HttpTransferClient"]
        PLUGINS["Capacitor 插件"]
        MOBILEUI --> CLIENT
        MOBILEUI --> PLUGINS
    end

    MAIN --> SERVER
    RENDERER --> UI
    MOBILEUI --> UI
    SERVER --> PROTOCOL
    CLIENT --> PROTOCOL
    CLIENT <-->|"HTTP v1"| SERVER
```

### Electron 边界

Renderer 不使用 Node 集成，不直接启动进程或访问任意文件。所有系统能力经 preload 暴露的最小 API 进入 Electron IPC；主进程负责路径选择、读取、保存、传输服务和朗读 sidecar 生命周期。新增 Tab 必须使用自己的路由、状态命名空间和 IPC 前缀。

### 共享包边界

- `@pcbox/protocol`：唯一 API 路径、Zod 输入 schema 和跨端 TypeScript 类型。
- `@pcbox/transfer-server`：只在 PC 主进程运行，使用有界流处理上传/Range 下载、鉴权和持久化。
- `@pcbox/ui`：无主进程权限的只读预览与通用组件；Office/Markdown 内容必须清洗。
- 手机端客户端只调用协议包公开路径，不复制字符串常量或服务端规则。

## 4. 关键数据流与存储

### 互传

PC 启动服务并展示地址与轮换的 6 位配对码。手机输入地址/配对码，服务签发仅展示一次的随机令牌，PC 只保存令牌哈希。之后手机用 Bearer 令牌发送文字/流式文件、读取条目、Range 下载和申请短期预览票据。完整契约见 [TRANSFER_PROTOCOL.md](TRANSFER_PROTOCOL.md)。

PC 与 Android 使用同一条目流渲染聊天式交互，不新增聊天服务器或复制数据模型。可选的
`textPreview` 只承载最多 500 字符的文字气泡摘要；文件内容和完整文字继续存放在受限
content 目录，图片缩略图也必须经本地 IPC 或短期预览票据读取。

0.0.1 使用应用 dataRoot 下的 JSON 元数据和独立 content 目录。写入先进入临时文件，大小与 SHA-256 校验成功后才提交内容和元数据；崩溃或超限不能产生完成记录。若未来迁至 SQLite，必须提供一次性、可重试的数据迁移和回滚备份。

### 朗读

PCbox 的 ReadingService 接收用户选择的旧应用根目录，调用其受控启动/停止入口并轮询健康端点。目标迁移会把 tool/data/model/voice/cache root 与端口改为显式注入；细节见 [READING_AI_TTS_MIGRATION.md](READING_AI_TTS_MIGRATION.md)。

局域网与外网开源阅读链接都使用一条完整 URL。URL 中的 `key` 是从本机管理令牌派生的
朗读专用能力，服务端只在 `/legado/tts` 验证它；管理 API 仍要求原始 Bearer 令牌。
局域网链接生成器只接受 RFC1918 IPv4 和固定的 `7865` 端口，即使手机代理或网络层添加了
转发标记，也不必回退到复制管理凭据或额外配置请求头。

## 5. 技术方案与替代方案

| 方案 | 优点 | 缺点 | 决策 |
| --- | --- | --- | --- |
| Electron Windows + Capacitor Android + TypeScript workspace | 与现有实现一致；React/UI/协议复用高；Node 流式服务开发快 | Electron 体积较大；Android 原生能力需插件；局域网 TLS 需额外实现 | **0.0.1 采用** |
| Tauri 2 + 共享 Rust 核心 | 包体小；有界 IO 与跨端核心强 | 当前机器缺 Rust/Android 工具链；会推翻已完成源码并增加首版风险 | 不采用，性能证据出现后再评估 |
| Flutter 双端 | 单 UI 栈、移动生态成熟 | 引入 Dart；不能复用现有 React/TypeScript 代码 | 不采用 |

朗读另比较：保留 Python sidecar 并重做 Tab（采用）、重写推理栈（风险过高）、嵌入 WinForms 窗口（不是真正统一工具 Tab）。

## 6. 成功指标

| 指标 | 0.0.1 目标 | 测量 |
| --- | --- | --- |
| PCbox 冷启动 | P95 小于 3 秒，不等待模型加载 | Windows 打包构建 30 次 |
| 配对 | 正确码成功；错误/过期码拒绝；成功后立即轮换 | 服务集成测试 + Android 真机 |
| 1 GiB 双向文件 | SHA-256 一致，服务内存不随文件大小线性增长 | Windows/Android 真机 |
| 权限边界 | 未配对数据请求、错误 Bearer、错误 Origin 全部拒绝 | 自动负面测试 |
| 预览 | 每种承诺格式均有正常、损坏和超限用例 | 组件测试 + 真机 |
| 朗读适配 | 健康、启动/停止、设置、音色、短文本朗读主路径通过 | `reading-ai-tts 1.3.4` 验收矩阵 |
| 工具隔离 | 朗读服务失败不阻止互传 Tab 与应用外壳使用 | 故障注入 |

## 7. 风险与缓解

| 风险 | 严重度 | 可能性 | 缓解 |
| --- | --- | --- | --- |
| 明文 HTTP 在共享 Wi-Fi 被窃听令牌/内容 | 高 | 中 | 仅允许专用可信 LAN 并明确提示；公共场景发布前实现 HTTPS + 指纹固定和重新配对 |
| Electron 主进程权限过大 | 高 | 中 | 关闭 renderer Node 能力；preload 白名单；IPC 参数校验；禁任意 Shell/路径 |
| Android cleartext/存储策略随系统变化 | 中 | 中 | Capacitor 真机矩阵；最小插件权限；迁移到 HTTPS 后关闭 cleartext |
| Office/PDF/图片解析恶意内容 | 高 | 中 | DOMPurify、禁宏/公式执行、资源上限、短期预览票据、恶意样本回归 |
| JSON 元数据在大量条目下性能/原子性不足 | 中 | 中 | 临时文件 + 原子替换；容量监控；达到阈值后带测试迁移 SQLite |
| Python venv 硬编码旧路径或本地补丁丢失 | 高 | 高 | 重建 venv；注入路径；固定来源和六类补丁 fixture |
| `latest` 依赖造成不可重复构建 | 高 | 高 | 首版完成前锁定依赖并提交统一 pnpm lockfile，禁止嵌套 npm lockfile |

## 8. 演进规则

- 架构变更先更新本文，至少比较两个替代方案并说明迁移、兼容和回滚。
- 协议路径或 schema 先改 `@pcbox/protocol`，服务、手机客户端、测试与协议文档必须同一提交更新。
- 首版不承诺云中转、互联网穿透、后台持续接收或断点续传；加入时必须补状态机和资源测试。
- Android 签名与 SDK 路径属于本地配置，不得成为跨机器唯一真源；共享工具链放在项目外的 F 盘环境目录，原生工程源码保留在仓库。
- 后续工具只能通过注册和最小 IPC 能力进入外壳，不能直接复用互传令牌或朗读管理令牌。
