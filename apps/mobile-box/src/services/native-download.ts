import { FileTransfer } from "@capacitor/file-transfer";
import { Directory, Filesystem } from "@capacitor/filesystem";
import type { TransferRecord } from "../models";
import type { HttpTransferClient } from "./http-transfer-client";

export async function downloadTransfer(
  client: HttpTransferClient,
  item: TransferRecord,
): Promise<string> {
  const safeName = sanitizeFileName(item.name);
  await Filesystem.mkdir({
    path: "PCbox",
    directory: Directory.Data,
    recursive: true,
  }).catch(() => undefined);
  const target = await Filesystem.getUri({
    path: `PCbox/${safeName}`,
    directory: Directory.Data,
  });
  const result = await FileTransfer.downloadFile({
    url: client.contentUrl(item),
    path: target.uri,
    headers: client.authorizedHeaders(),
    progress: true,
    connectTimeout: 15_000,
    readTimeout: 60_000,
    disableRedirects: true,
  });
  return result.path || target.uri;
}

function sanitizeFileName(value: string): string {
  const withoutControls = Array.from(value, (character) => {
    const code = character.codePointAt(0) ?? 0;
    return code <= 31 || code === 127 ? "_" : character;
  }).join("");
  const cleaned = withoutControls
    .replace(/[<>:"/\\|?*]/g, "_")
    .replace(/[. ]+$/g, "")
    .slice(0, 180);
  return cleaned || `PCbox-${Date.now()}`;
}
