# 开发指南

## 1. 支持平台与工具链

建议固定版本写入后续工具链配置，不依赖开发者机器的全局最新版。

| 用途 | 基线 |
| --- | --- |
| Node.js | `>=22` 的受支持 LTS；CI 使用 24.x，不要依赖未经验证的 Current 版本 |
| 包管理器 | pnpm 11.7.0，以根 `packageManager` 为准 |
| Windows | Windows 10/11 x64；Electron/electron-builder 所需系统能力 |
| Android | JDK 21、Android SDK API 36、Build Tools 35.0.0/36.0.0、真实设备；最低 SDK 由应用清单统一定义 |
| 朗读 sidecar | Python 3.10、兼容版本 CUDA/NVIDIA 驱动、IndexTTS2 模型 |

首次配置前先运行工具链诊断。缺少 JDK、Android SDK 或 Python 3.10 时，不要用系统中的其他大版本悄悄代替。

Android 通用环境安装在项目外的 `F:\DevEnvironments\Android`，并把 Gradle 缓存一并留在 F 盘。使用 [ANDROID_BUILD_ENVIRONMENT.md](ANDROID_BUILD_ENVIRONMENT.md) 与 `scripts/setup-android-env.ps1` 配置；环境根目录内必须保留中文 `环境说明.txt`。

## 2. 目标目录约定

```text
apps/pcbox/            Electron 主进程、preload 与 React renderer
apps/mobile-box/       Capacitor Android 壳与 React UI
packages/protocol/     共享 API 路径、Zod schema 与类型
packages/transfer-server/ PC 端 Node.js 流式传输服务
packages/ui/           共享预览与 UI 组件
tools/reading-ai-tts/  朗读适配与受控来源代码；不含模型/venv/运行状态
docs/                  设计与操作规范
scripts/               仓库治理脚本
```

新增工具应放入独立模块并通过工具注册表接入，不要在应用根组件堆叠特例。跨端协议字段先在共享模型定义，再生成或同步绑定，禁止 Windows 与 Android 各写一份近似结构。

## 3. 本地数据与配置

开发、测试和生产数据目录必须分开。所有路径通过平台目录解析或显式参数注入，不以当前工作目录推导。

- `tool_root`：只读代码/资源根目录。
- `data_root`：设置、数据库、证书与设备信息。
- `inbox_root`：已验证的接收文件。
- `temp_root`：分片和预览临时文件。
- `tts_asset_root`：模型、音色与可复用缓存。

密钥、令牌、私人音色和真实用户文件只放本地受控目录。提供示例配置时使用无效占位值，不提交实际地址或凭据。

## 4. 日常开发流程

1. 阅读根 `AGENTS.md` 和受影响设计文档。
2. 保持修改范围集中；先为协议状态机、解析器或修复问题编写失败测试。
3. 实现后依次运行格式化、静态检查、单元测试和受影响集成测试。
4. 涉及双端协议时，运行 Windows/Android 跨端 fixture 与真机互通测试。
5. 涉及朗读时，至少验证 sidecar 健康、启动/停止、一个短文本推理和错误提示。
6. 更新相关文档，最后运行：

   ```powershell
   node scripts/version-check.mjs
   ```

7. 若构成产品交付，按 [VERSIONING.md](VERSIONING.md) 严格增加补丁版本。

常用命令：

```powershell
pnpm install
pnpm dev             # PCbox Electron 开发
pnpm dev:mobile      # 手机box Web 开发预览
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm check           # 版本、类型、测试和构建总检查
pnpm package:windows
```

重新生成图标：

```powershell
python scripts/generate-app-icons.py
```

生成 Android 工程前必须先确认根 `android:sync` 对应的应用脚本已经存在且 CI 可运行；不要把本机生成的 SDK 路径或签名材料提交到仓库。

## 5. 测试分层

### 单元测试

- 工具注册、能力校验和单工具故障隔离。
- 互传状态机、重复/乱序事件、哈希、文件名清洗和冲突命名。
- 协议序列化、RFC 7807 错误、旧 fixture 兼容。
- 预览格式探测、资源上限和恶意输入安全失败。
- 朗读适配器参数生成、健康状态与进程退出分类。

### 集成测试

- 回环环境完成首次配对、撤销、重配对和双向文字/文件。
- 0.0.1 验证上传中断不会提交元数据且不会残留 staging 文件；加入分片续传后，再增加 30%/70% 断线只补缺失分片的测试。
- 低磁盘、源文件中途变化、同名冲突、1000 项批量和 20 GiB 边界。
- sidecar 动态端口、路径含空格/中文、GPU 不可用、模型缺失和端口占用。

### 真机与系统测试

- Windows 专用/公用网络、防火墙、睡眠唤醒、IPv4/IPv6 和 IP 切换。
- Android Capacitor 文件/下载插件、权限拒绝、后台/前台切换、低电量和存储不足。
- 每个承诺预览格式均包含正常、损坏、超限和潜在恶意样本。
- 1 GiB 双向文件最终哈希一致，内存有界。

测试样本必须是自建或可再分发素材，不能包含用户小说、私人音色或真实文档。

## 6. 日志与诊断

- 结构化日志至少包含时间、模块、事件、任务/传输 ID 的短标识和错误码。
- 不记录令牌、二维码内容、证书私钥、朗读文本正文、完整私人文件名或文档内容。
- 用户可导出的诊断包必须再次脱敏，并让用户预览包含的文件列表。
- sidecar 标准输出按大小和时间滚动；异常退出保留退出码与最后的脱敏事件。

## 7. Windows 浏览器自动化守则

- Playwright 和 Chrome 自动化默认使用 headless、截图和一次性检查；除非用户明确要求，不使用 `--headed`。
- 任务结束或暂停前关闭 Playwright CLI 会话，例如 `pwcli close`。
- 若桌面出现左上角白色矩形，运行：

  ```powershell
  powershell -ExecutionPolicy Bypass -File F:\AI\tools\Clear-CodexPlaywrightWhiteBoxes.ps1 -WatchSeconds 20
  ```

## 8. 代码审查清单

- [ ] UI 没有直接取得超出所需范围的文件、Shell 或网络能力。
- [ ] 文件 IO 使用流式/有界缓冲，没有整文件载入内存。
- [ ] 失败、取消、重试和程序重启后的状态有定义。
- [ ] 协议或配置变化具备兼容读取和迁移测试。
- [ ] 新预览器不会执行宏、公式、脚本或活动内容。
- [ ] 朗读上游补丁没有被覆盖，来源版本仍可追溯。
- [ ] 文档、测试、VERSION 和 CHANGELOG 符合本次任务性质。
