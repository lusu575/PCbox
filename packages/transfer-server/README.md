# @pcbox/transfer-server

PCbox 的局域网互传协调端。服务只允许绑定回环、RFC1918、链路本地或 IPv6 ULA 地址；拒绝 `0.0.0.0`、公网 IP 和主机名。

## Electron 宿主 API

```ts
const server = createTransferServer({
  storageDir: "...",
  deviceName: "My PC",
  host: "192.168.1.20", // 可省略，自动选择私网 IPv4
  port: 0,
  allowedOrigins: ["app://pcbox"],
});

const address = await server.start();
server.addressInfo;
server.localToken;
server.getPairingSnapshot();
await server.listItems();
await server.addText("hello", "PCbox");
await server.ingestFilePath("D:\\example.pdf", "PCbox");
await server.getContentPath(itemId);
await server.createPreviewTicket(itemId);
await server.deleteItem(itemId);
await server.close();
```

`start()` 与 `addressInfo` 返回 `{ host, port, baseUrl, lanUrls }`。`localToken` 只存在于当前进程内，供 Electron 主进程或受信渲染进程调用本地 HTTP API。

## HTTP v1

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/v1/health` | 无 | 服务发现与版本 |
| POST | `/v1/pairings` | 6 位配对码 | 配对并一次性返回设备 Bearer token |
| GET | `/v1/items` | Bearer | 列表 |
| POST | `/v1/items/text` | Bearer | JSON `{ "text": "..." }` |
| POST | `/v1/items/file?name=...` | Bearer | 请求体即原始文件流 |
| GET | `/v1/items/:id/content` | Bearer | 下载，支持单个 HTTP Range |
| DELETE | `/v1/items/:id` | Bearer | 删除元数据和内容 |
| POST | `/v1/items/:id/preview-tickets` | Bearer | 创建短期单文件预览 URL |
| GET | `/v1/preview/:ticket` | 短期票据 | 内联预览，支持 Range |

配对码默认每 5 分钟轮换，成功配对后立即轮换。配对码只通过宿主方法 `getPairingSnapshot()` 展示，不提供未鉴权读取接口。设备 token 仅以 SHA-256 哈希持久化。

所有错误均为 `application/problem+json`，包含稳定的 `code`、HTTP `status`、`detail` 与 `instance`。CORS 只精确回显 `allowedOrigins` 中的来源；原生客户端不带 `Origin` 时不受 CORS 限制。

## 存储

- `metadata/items.json`：原子替换的 item 元数据
- `metadata/devices.json`：设备及 token 哈希
- `content/<uuid>`：传输内容
- `staging/`：上传暂存，失败不会提交 item

```powershell
npm install
npm test
npm run typecheck
npm run build
```
