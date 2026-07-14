# @pcbox/protocol

PCbox 与手机 Box 局域网互传协议 v1 的共享 TypeScript 契约。

主要导出：

- `TransferItem`、`TransferItemList`
- `PairingSnapshot`、`PairingResult`
- `PreviewTicket`
- `TransferServerAddress`、`HealthResponse`、`ProblemDetails`
- 对应的 Zod 运行时 schema
- `API_PREFIX`、`API_PATHS` 及 item 路径构造函数
- `PRIVATE_NETWORK_ACCESS_HEADERS` 局域网 WebView 预检请求/响应头

协议使用 `/v1` URL 版本前缀。调用方应使用 schema 校验所有跨进程或网络边界数据。

```powershell
npm install
npm test
npm run typecheck
npm run build
```
