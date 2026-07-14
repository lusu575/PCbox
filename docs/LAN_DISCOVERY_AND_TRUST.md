# 局域网自动发现与可信设备恢复

## Objective

手机box 打开后自动找到同一局域网内的 PCbox；首次发现自动建立长期连接，以后默认
重连，IP 变化时按稳定设备 ID 恢复。用户只需要看到“正在搜索 / 已连接 / 忘记设备”。

## Current evidence

| Area | Evidence | Implication |
| --- | --- | --- |
| PC 监听 | 0.0.4 使用随机端口，本机为 `192.168.6.239:60031` | 端口不可预测，防火墙规则难稳定 |
| 防火墙 | 没有 PCbox 入站规则 | 手机即使输入正确地址也可能超时 |
| Android | 已持久化 Bearer 凭证并轮询恢复 | 长期重连基础已存在，不应删除 |
| 发现 | 没有 UDP/mDNS/NSD | 用户必须手抄地址和 6 位码 |

## Chosen shape

```text
PCbox TransferServer
  HTTP TCP 47632
  UDP 广播与主动查询 47631（PCBOX_DISCOVERY_V1 / PCBOX_DISCOVER_V1）
  HTTP /v1/discovery（手机同 /24 网段扫描兜底）
  稳定 serverId + 当前自动配对码

手机box PcboxDiscoveryPlugin
  监听 UDP 47631，并主动发送查询
  广播不可达时扫描手机所在 /24 网段的固定 TCP 47632
  首次发现 -> 后台自动换取长期 Bearer token
  已保存设备 -> 直接重连；失败则按 serverId 重新发现并更新 baseUrl
```

## Boundary contracts

| Contract | Owner | Rule | Validation |
| --- | --- | --- | --- |
| HTTP 数据接口 | `@pcbox/transfer-server` | 仍要求长期 Bearer，UI 不展示配对码 | 鉴权集成测试 |
| 自动发现 | UDP 适配器 + Android 原生插件 | 只广播设备元数据、当前自动配对码，不广播用户内容 | 数据包 schema 测试 |
| 设备身份 | PC dataRoot 中稳定 `serverId` | IP/端口不是身份；重连按 serverId | 重启/换 IP 测试 |
| 手机状态 | Capacitor Preferences | 保存 serverId/baseUrl/token；“忘记设备”原子清除 | 存储测试 |
| 防火墙 | Windows OS 适配器 | TCP 47632 与 UDP 47631 仅允许专用网络本地子网；缺规则时请求一次 UAC | 规则检查 + 真机连接 |
| 错误 | 手机连接状态机 | 直连失败 -> 自动发现恢复 -> 离线提示，不清凭证 | 恢复路径测试 |

## Compatibility and deletion

- 6 位码接口保留一个版本作为高级手动回退，但主界面不再要求输入。
- 旧凭证没有 `serverId` 时先尝试原地址，成功后通过发现补齐；失败则自动重新连接。
- 用户选择“忘记设备”才清除手机凭证；应用重启、PC 重启和网络切换都不清除。

## Non-goals

- 0.0.x 不提供公网互传、中继或云端设备目录。
- 用户已明确此为个人可信局域网；不增加 TLS 证书流程，但保留不可见 Bearer 以阻止
  普通网页直接操作互传数据。
