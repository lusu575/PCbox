# PCbox / 手机box

PCbox 是面向 Windows 的本地工具集合；每个工具以独立 Tab 接入。手机box 是配套 Android 应用。首版包含：

- PCbox「AI朗读」Tab：用新的原生 UI/UX 替换旧应用入口，复用并管理现有 `reading-ai-tts` 引擎。
- PCbox「手机互传助手」Tab 与手机box「PC 互传助手」Tab：用聊天窗口在同一 Wi-Fi 下双向发送文字、图片、音视频、文件、表格和文档，并在应用内安全预览支持的格式。

两个应用从 **0.0.1** 起保持同步版本。根目录 [VERSION](VERSION) 是唯一版本真源。

## 当前阶段

项目处于首版建设期。架构、协议和迁移边界已经形成文档；实现状态以源码、测试和 [CHANGELOG.md](CHANGELOG.md) 为准，不以路线图描述代替已完成功能。

## 文档导航

| 文档 | 用途 |
| --- | --- |
| [AGENTS.md](AGENTS.md) | AI 与新贡献者的首要索引、硬性规则和完成定义 |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | 系统边界、容器关系、技术决策与质量指标 |
| [docs/DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md) | 双端视觉方向、UX、设计令牌与 imagegen 资产来源 |
| [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) | 环境、开发流程、测试和安全约束 |
| [docs/ANDROID_BUILD_ENVIRONMENT.md](docs/ANDROID_BUILD_ENVIRONMENT.md) | F 盘共享 JDK/Android SDK 的安装与构建方法 |
| [docs/TRANSFER_PROTOCOL.md](docs/TRANSFER_PROTOCOL.md) | 局域网发现、配对、鉴权、传输与预览协议 |
| [docs/READING_AI_TTS_MIGRATION.md](docs/READING_AI_TTS_MIGRATION.md) | 旧朗读应用迁入 PCbox 的分阶段方案 |
| [docs/VERSIONING.md](docs/VERSIONING.md) | 版本真源、严格补丁递增与发布流程 |
| [UPDATE.md](UPDATE.md) | 面向维护者的升级步骤与兼容检查清单 |
| [CHANGELOG.md](CHANGELOG.md) | 每个已发布版本的用户可见变化 |

## 版本治理

```powershell
# 静态校验 VERSION、CHANGELOG 和已存在的版本镜像
node scripts/version-check.mjs

# 生成下一个严格补丁版本并写入 CHANGELOG
node scripts/version-bump.mjs --summary "本次交付摘要"
```

规则摘要：

1. 只允许按 `0.0.1` 的步长递增补丁号，例如 `0.0.1 -> 0.0.2`。
2. 禁止直接编辑应用清单中的版本；它们只是 `VERSION` 的镜像。
3. 每次产品交付必须同时更新 `VERSION` 和 `CHANGELOG.md`。
4. 互传协议版本独立于应用版本；首版协议为 `1`。

详见 [docs/VERSIONING.md](docs/VERSIONING.md)。

## 仓库边界

推荐的目标布局如下，实际目录以实现提交为准：

```text
apps/pcbox/           Electron Windows 应用
apps/mobile-box/      Capacitor Android 应用
packages/protocol/    共享 API 路径、Zod schema 与 TypeScript 类型
packages/transfer-server/ PC 端局域网 HTTP 服务
packages/ui/          双端复用的预览与 UI 组件
tools/reading-ai-tts/ 朗读来源/适配层的目标位置；模型和运行数据不入库
docs/                 架构、协议和维护文档
scripts/              治理与自动化脚本
```

## 安全基线

- “同一 Wi-Fi”只代表可达，不代表可信；互传数据接口必须先配对并使用 Bearer 令牌。当前明文 HTTP 只允许受信任专用局域网，HTTPS/证书固定是进入不受信任网络前的发布门槛。
- 禁止把令牌、证书私钥、朗读文本正文、私人音色或传输文件提交到 Git。
- 接收文件必须经过大小限制、文件名清洗、有界流式写入及整文件 SHA-256 校验后才能预览。
- PCbox 不得把旧朗读服务的未鉴权局域网接口复用于互传功能。

## 名称与版本

- Windows 产品名：`PCbox`
- Android 产品名：`手机box`
- 初始应用版本：`0.0.1`
- 初始互传协议版本：`1`
- 被迁移朗读模块来源版本：`reading-ai-tts 1.3.4`，其来源版本必须保留，不改变 PCbox 的应用版本。
