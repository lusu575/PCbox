# PCbox 局域网互传 API v1

## 自动发现与长期重连（0.0.5）

- PCbox HTTP 固定监听 TCP `47632`，并每 2 秒向 UDP `47631` 广播 `PCBOX_DISCOVERY_V1`。
- 手机box 同时发送 `PCBOX_DISCOVER_V1` 主动查询；PCbox 通过 UDP 单播响应。
- 若路由器不转发网线与 Wi-Fi 间广播，手机box扫描本机 `/24` 网段的 `GET /v1/discovery` 作为兜底。
- 广播包含稳定 `serverId`、设备名、当前地址和自动连接码；不包含互传内容。
- 手机box 首次发现后自动换取长期 Bearer token 并保存；地址失效时按 `serverId` 重新发现。
- 用户只有执行“忘记设备”才清除凭证。旧地址/6 位码入口保留为高级回退。
- 按用户要求面向个人可信局域网，不增加 TLS；数据接口仍使用后台凭证。

完整合同见 [LAN_DISCOVERY_AND_TRUST.md](LAN_DISCOVERY_AND_TRUST.md)。

**状态**：0.0.1 实施契约  
**实现**：`@pcbox/protocol`、`@pcbox/transfer-server`、手机box `HttpTransferClient`  
**最后更新**：2026-07-15

## 1. 范围与安全声明

API v1 支持 PCbox 与手机box 在同一局域网内配对，双向共享文字和文件，列出历史内容、Range 下载、删除条目，并通过短期票据在应用内预览图片、音视频、PDF、文本、表格和文档。

0.0.8 起双端把同一条目流呈现为聊天记录：本机发送靠右、对端发送靠左，文字直接显示在
气泡内，图片显示受限缩略图，其他文件点击后进入原有受限预览。聊天只是 UI 表达，仍使用
原有 `/v1/items` 持久化、鉴权、哈希和预览票据，不引入另一套消息通道。

0.0.1 使用 PC 端 HTTP 服务和随机 Bearer 令牌。它只适用于用户信任的 Windows“专用网络”；令牌能阻止未配对调用，但明文 HTTP 不能阻止同网段窃听。进入公共/不受信任网络前，必须增加 HTTPS、证书指纹固定和重新配对流程，同时关闭 Android cleartext。

首版不承诺自动发现、云中转、互联网穿透、后台接收、任务队列或断点续传。PCbox 与手机box 都需保持运行；手机通过 PC 显示的地址和 6 位码配对。

## 2. 组件与数据流

```mermaid
flowchart LR
    PCUI["PCbox 互传 Tab"] -->|"Electron IPC"| SERVER["Node.js TransferServer"]
    PHONE["手机box HttpTransferClient"] -->|"HTTP API v1 + Bearer"| SERVER
    SERVER --> META["metadata/items.json + devices.json"]
    SERVER --> CONTENT["content/ 与临时文件"]
    SERVER --> TICKET["内存短期预览票据"]
    PCUI --> PREVIEW["@pcbox/ui 预览"]
    PHONE --> PREVIEW
```

PC 只绑定回环、RFC1918、链路本地或 IPv6 ULA 地址，默认使用系统找到的私有 IPv4 和动态端口。禁止绑定公网 IP、域名或 `0.0.0.0`。

## 3. 配对与鉴权

```mermaid
sequenceDiagram
    participant P as PCbox
    participant U as 用户
    participant M as 手机box
    P->>P: 生成 6 位配对码（默认 5 分钟）
    P-->>U: 显示私有地址和配对码
    U->>M: 输入地址和配对码
    M->>P: POST /v1/pairings
    P->>P: 限速、校验码、生成随机令牌
    P-->>M: 201 deviceId + Bearer token
    P->>P: 只持久化 SHA-256(token)
    M->>M: 保存配对凭据
    M->>P: Authorization: Bearer token
```

- 配对请求体：`{ "code": "123456", "deviceName": "手机box" }`。
- `deviceName` 去首尾空白后为 1–120 个可见字符。
- 配对码成功使用或过期后立即轮换；失败尝试按来源限速。
- 服务返回 `{ deviceId, token, tokenType: "Bearer" }`，令牌只返回一次。
- PC 元数据只保存令牌哈希；重启后令牌仍有效，用户撤销设备时必须删除对应哈希。
- 手机 0.0.1 使用 Capacitor Preferences 保存凭据；加入原生安全存储前，设备备份/调试环境不视为高安全场景。
- 除健康、配对和持票据预览外，所有数据端点必须有有效 Bearer 令牌。
- Origin 使用精确白名单，禁止 `*`；未列出的 Origin 返回 403 且不发送 CORS 许可头。
- Android WebView 发出带 `Access-Control-Request-Private-Network: true` 的局域网预检时，
  仅已命中精确 Origin 白名单的预检响应返回 `Access-Control-Allow-Private-Network: true`；
  该兼容响应不替代 Bearer 鉴权，也不得放宽 Origin。

## 4. HTTP 契约

共享路径只在 `@pcbox/protocol` 定义，客户端和服务端不得各自硬编码另一套。

| 方法与路径 | 鉴权 | 行为 |
| --- | --- | --- |
| `GET /v1/health` | 无 | 返回服务状态、应用版本和设备名 |
| `GET /v1/discovery` | 无 | 返回与 UDP 广播相同的设备标识、地址和当前自动配对码，仅供可信 LAN 自动发现 |
| `POST /v1/pairings` | 6 位码 | 配对并签发设备令牌 |
| `GET /v1/items` | Bearer | 按创建时间列出文字/文件元数据 |
| `POST /v1/items/text` | Bearer | JSON `{ text }`，保存 UTF-8 文字 |
| `POST /v1/items/file?name=...` | Bearer | 请求体直接流式上传，Content-Type 为探测提示 |
| `GET /v1/items/{id}/content` | Bearer | 下载；支持单段 HTTP Range |
| `DELETE /v1/items/{id}` | Bearer | 删除元数据与内容，204 |
| `POST /v1/items/{id}/preview-tickets` | Bearer | 生成绑定条目的短期预览票据 |
| `GET /v1/preview/{ticket}` | 票据 | inline 读取，支持 Range；默认 2 分钟失效 |

`TransferItem` 固定字段：

```json
{
  "id": "01900000-0000-7000-8000-000000000001",
  "kind": "file",
  "name": "示例.pdf",
  "contentType": "application/pdf",
  "sender": "手机box",
  "textPreview": "仅文字条目可选，最多 500 字符",
  "size": 12345,
  "sha256": "64 位小写十六进制",
  "createdAt": "2026-07-12T12:00:00.000Z"
}
```

服务端生成 ID、时间、大小和哈希；不能信任客户端提交这些元数据。扩展名与 Content-Type 只用于展示和预览选择，不作为安全判断。
`textPreview` 是 v1 的可选响应字段，只在文字条目写入，最多保存前 500 个字符，用于聊天
气泡无需再次下载即可显示正文。完整 UTF-8 内容仍在 content 存储中并受原有鉴权约束；旧
客户端可忽略该字段，因此不提升协议大版本。

## 5. 写入、下载与一致性

- 默认单文件上限 2 GiB，单条文字上限 1 MiB UTF-8；配置只能使用正安全整数。
- 上传按流读取并在写入时累计大小与 SHA-256，禁止整文件载入内存。
- 文件先写临时路径；流异常、超限或元数据提交失败时删除临时/内容文件。
- 内容完成后再原子更新元数据，因此 `GET /v1/items` 不能出现半成品。
- 文件名清洗路径分隔符、控制字符、Windows 保留名、尾随点/空格并限制长度；永远不将用户文件名拼接为任意磁盘路径。
- 下载返回 `X-Content-Type-Options: nosniff` 和安全的 `Content-Disposition`。
- 无效或越界 Range 返回 416 和 `Content-Range: bytes */总长度`。
- 删除顺序与失败恢复必须避免“元数据声称存在但内容永久丢失”；需要在测试中覆盖部分失败。

0.0.1 只有整请求重试，没有分片续传。未来加入分片时必须引入幂等分片 ID、已完成范围和整文件校验，不能改变现有端点语义后仍冒充同一行为。

## 6. 错误模型

失败响应使用 `application/problem+json`，至少包含：

```json
{
  "type": "urn:pcbox:error:file_too_large",
  "title": "请求无法完成",
  "status": 413,
  "detail": "File exceeds the configured byte limit",
  "instance": "/v1/items/file",
  "code": "file_too_large"
}
```

稳定错误码至少覆盖：

- `malformed_json`、`json_content_type_required`、`validation_failed`
- `pairing_code_invalid`、`pairing_rate_limited`
- `authentication_required`、`authentication_invalid`
- `origin_not_allowed`、`route_not_found`、`item_not_found`
- `filename_required`、`filename_invalid`、`item_id_invalid`
- `text_too_large`、`file_too_large`、`range_not_satisfiable`
- `preview_ticket_invalid`、`preview_ticket_expired`
- `storage_corrupt`、`internal_error`

错误 detail 不得包含令牌、完整本地路径、用户文字正文或服务器堆栈。

## 7. 预览规则

预览票据是高熵、单条目绑定、默认 2 分钟有效的能力 URL。日志不得记录完整票据。票据过期返回 410；无效票据返回 401。应用 UI 获取内容后按下表只读展示：

| 类型 | 首版预览 | 安全规则 |
| --- | --- | --- |
| PNG/JPEG/WebP/GIF/BMP | 图片 | 限制像素和解码内存 |
| 常见音频/视频 | WebView 媒体控件 | 不加载文档内外部 URL |
| TXT/JSON/Markdown/日志 | 只读文本 | HTML 转义；Markdown 经 DOMPurify；限制大小 |
| PDF | 本地 `pdfjs-dist` | 不访问 CDN；限制复杂对象 |
| CSV/XLS/XLSX | `xlsx` 解析后的只读表格 | 不执行公式、宏或外链 |
| DOCX | `mammoth` 转换后清洗 | DOMPurify；禁活动内容和外部资源 |
| 其他/加密/损坏格式 | 明确“不支持预览” | 仍允许保存或外部打开，不自动执行 |

PC renderer 不接收任意磁盘路径，只获得 IPC 返回的数据或短期 URL。手机端对象 URL 使用结束后必须 revoke。

## 8. 应用内保存

- PC 保存通过 Electron 原生选择框由用户指定目标，不自动覆盖。
- Android 通过 Capacitor File Transfer 下载到应用选择/管理的 Documents 子目录，文件名再次清洗。
- 0.0.1 对同名文件的最终策略必须在 UI 提示；任何覆盖都需用户确认。
- EXE、脚本、快捷方式和压缩包只可保存，绝不自动打开或解压。

## 9. 兼容策略

`/v1` 是 HTTP API 大版本，与应用 `0.0.x` 无关。向响应增加可选字段可保持 v1；删除字段、改义、放宽鉴权或改变持久化可见语义属于破坏性变化，需要新 API 版本或兼容层。所有变更必须同步更新协议包、服务、手机客户端、golden fixture 和本文。

HTTPS 可以在不改变资源语义的情况下加入，但客户端凭据必须绑定证书指纹；从 HTTP 升级时需要重新配对，不能静默接受任意证书。

## 10. 方案比较

| 方案 | 优点 | 缺点 | 决策 |
| --- | --- | --- | --- |
| PC Node HTTP 服务 + Android 主动客户端 | 与 Electron/Capacitor 栈一致；实现简单；流式上传/Range 下载足够首版 | 0.0.1 无传输加密；PC 必须运行 | **受信任专用 LAN 的 0.0.1 采用** |
| PC HTTPS + 自签证书固定 | 防止同网段窃听和中间人 | 证书生命周期、二维码和重配对更复杂 | 下一安全里程碑；公共网络支持前必须完成 |
| 两端各自监听服务 | 对等直观 | Android 后台、端口和权限攻击面更大 | 不采用 |
| 云中转/WebRTC | 可跨网络 | 引入账号、信令、成本和隐私问题 | 不在首版范围 |

## 11. 验收指标与风险

| 指标 | 0.0.1 目标 |
| --- | --- |
| 配对 | 成功后码轮换；错误/过期码和暴力尝试拒绝 |
| 鉴权 | 未认证、错 Bearer、错 Origin 的数据请求全部拒绝 |
| 流式传输 | 1 GiB 双向 SHA-256 一致；内存不随文件线性增长 |
| 原子性 | 中断/超限上传不产生内容或元数据残留 |
| Range | 正常、开区间、尾段和越界用例符合 HTTP 语义 |
| 预览 | 每种承诺格式都有正常、损坏和超限安全失败测试 |

| 风险 | 缓解 |
| --- | --- |
| HTTP 内容/令牌被同网段窃听 | 仅可信专用 LAN；显著 UI 提示；尽快实现 HTTPS 固定指纹 |
| 6 位码被暴力尝试 | 短 TTL、成功轮换、按来源限速、仅私有绑定 |
| JSON 元数据损坏或并发写 | 单进程串行化、临时文件原子替换、启动校验和恢复测试 |
| 大文件占满磁盘 | 预检查可用空间、流式大小上限、失败清理；后续配额策略 |
| 预览解析漏洞 | 短期票据、内容清洗、资源上限、依赖锁定和恶意 fixture |
| Capacitor Preferences 不是强安全存储 | 首版明确限制；后续迁 Android Keystore 并使旧令牌失效 |
