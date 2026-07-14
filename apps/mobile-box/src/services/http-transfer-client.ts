import {
  API_PATHS,
  type DiscoveryAdvertisement,
  itemContentPath,
  itemPreviewTicketsPath,
  type PairingRequest,
  type PairingResult,
  type PreviewTicket,
  type TransferItem,
  type TransferItemList,
} from "@pcbox/protocol";
import type { PairCredential, TransferRecord } from "../models";

type JsonRecord = Record<string, unknown>;

export class HttpTransferClient {
  constructor(private readonly credential: PairCredential) {}

  static async pair(address: string, code: string): Promise<PairCredential> {
    const baseUrl = normalizeBaseUrl(address);
    const body = {
      code,
      deviceName: "手机box",
    } satisfies PairingRequest;
    const response = await pcboxFetch(`${baseUrl}${API_PATHS.pairings}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const payload = (await parseJson(response)) as PairingResult;
    const token = payload.token;
    if (!token) throw new Error("PCbox 未返回配对凭证，请确认两端版本一致。");
    return {
      baseUrl,
      token,
      deviceId: payload.deviceId,
      pcName: "我的 PCbox",
    };
  }

  static async connectDiscovered(device: DiscoveryAdvertisement): Promise<PairCredential> {
    const credential = await HttpTransferClient.pair(device.baseUrl, device.pairingCode);
    return { ...credential, serverId: device.serverId, pcName: device.deviceName };
  }

  async listTransfers(signal?: AbortSignal): Promise<TransferRecord[]> {
    const response = await pcboxFetch(this.url(API_PATHS.items), {
      headers: this.headers(),
      signal,
    });
    const payload = (await parseJson(response)) as TransferItemList;
    return payload.items.map(normalizeTransfer);
  }

  async sendText(text: string): Promise<void> {
    await this.sendJson(API_PATHS.textItems, { text: text.trim() });
  }

  async uploadFiles(files: File[]): Promise<void> {
    for (const file of files) {
      const uploadPath = `${API_PATHS.fileItems}?name=${encodeURIComponent(file.name)}`;
      const response = await pcboxFetch(this.url(uploadPath), {
        method: "POST",
        headers: { ...this.headers(), "Content-Type": file.type || "application/octet-stream" },
        body: file,
      });
      await ensureOk(response);
    }
  }

  async loadPreviewBlob(item: TransferRecord): Promise<Blob> {
    const ticket = await this.createPreviewTicket(item);
    const response = await pcboxFetch(this.url(ticket.url));
    await ensureOk(response);
    return response.blob();
  }

  async getPreviewUrl(item: TransferRecord): Promise<string> {
    return (await this.createPreviewTicket(item)).url;
  }

  private async createPreviewTicket(item: TransferRecord): Promise<PreviewTicket> {
    const ticketResponse = await pcboxFetch(this.url(itemPreviewTicketsPath(item.id)), {
      method: "POST",
      headers: this.headers(),
    });
    return (await parseJson(ticketResponse)) as PreviewTicket;
  }

  contentUrl(item: TransferRecord): string {
    const path = item.contentUrl || itemContentPath(item.id);
    return this.url(path);
  }

  authorizedHeaders(): Record<string, string> {
    return this.headers();
  }

  private async sendJson(path: string, body: unknown): Promise<void> {
    const response = await pcboxFetch(this.url(path), {
      method: "POST",
      headers: { ...this.headers(), "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    await ensureOk(response);
  }

  private headers(): Record<string, string> {
    return { Authorization: `Bearer ${this.credential.token}` };
  }

  private url(path: string): string {
    if (/^https?:\/\//i.test(path)) return path;
    return `${this.credential.baseUrl}${path.startsWith("/") ? path : `/${path}`}`;
  }
}

export function normalizeBaseUrl(value: string): string {
  const trimmed = value.trim();
  if (/^[a-z][a-z\d+.-]*:\/\//i.test(trimmed) && !/^https?:\/\//i.test(trimmed)) {
    throw new Error("PC 地址只支持 HTTP 或 HTTPS。");
  }
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
  const url = new URL(withScheme);
  if (!url.hostname) throw new Error("请输入有效的 PC 地址。");
  if (url.protocol === "http:" && !isPrivateLanHost(url.hostname)) {
    throw new Error("明文 HTTP 只允许同一局域网内的私有地址。");
  }
  return url.origin;
}

function isPrivateLanHost(value: string): boolean {
  const host =
    value
      .replace(/^\[|\]$/g, "")
      .split("%", 1)[0]
      ?.toLowerCase() || "";
  if (host === "localhost" || host.endsWith(".local") || host === "::1") return true;
  if (host.startsWith("fc") || host.startsWith("fd") || /^fe[89ab]/.test(host)) return true;
  const parts = host.split(".").map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255))
    return false;
  const [first, second] = parts;
  return (
    first === 127 ||
    first === 10 ||
    (first === 192 && second === 168) ||
    (first === 172 && second !== undefined && second >= 16 && second <= 31) ||
    (first === 169 && second === 254)
  );
}

function normalizeTransfer(item: TransferItem): TransferRecord {
  const raw = item as unknown as JsonRecord;
  const id = stringValue(raw.id) || crypto.randomUUID();
  const isOwnItem = raw.sender === "手机box";
  return {
    id,
    name: stringValue(raw.name) || (raw.kind === "text" ? "文字消息" : "未命名文件"),
    kind: raw.kind === "text" ? "text" : "file",
    direction: isOwnItem ? "outgoing" : "incoming",
    status: "completed",
    size: typeof raw.size === "number" ? raw.size : 0,
    mimeType: stringValue(raw.contentType) || "application/octet-stream",
    createdAt: stringValue(raw.createdAt) || new Date().toISOString(),
    text: raw.kind === "text" ? stringValue(raw.textPreview) : undefined,
  };
}

function stringValue(...values: unknown[]): string {
  return (
    values.find((value): value is string => typeof value === "string" && value.length > 0) || ""
  );
}

async function parseJson(response: Response): Promise<unknown> {
  await ensureOk(response);
  return response.json();
}

async function ensureOk(response: Response): Promise<void> {
  if (response.ok) return;
  const detail = await response.text().catch(() => "");
  throw new Error(detail || `请求失败（${response.status}）`);
}

async function pcboxFetch(input: string, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(input, init);
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") throw error;
    if (error instanceof TypeError) {
      throw new Error(
        "无法连接 PCbox。请确认电脑端正在运行、手机和电脑位于同一局域网，并允许 Windows 的专用网络访问。",
        { cause: error },
      );
    }
    throw error;
  }
}
