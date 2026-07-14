import type { IncomingMessage } from "node:http";
import { TransferError } from "./errors.js";

function contentLength(request: IncomingMessage): number | undefined {
  const raw = request.headers["content-length"];
  if (raw === undefined) return undefined;
  const value = Number(raw);
  return Number.isSafeInteger(value) && value >= 0 ? value : undefined;
}

export function assertContentLength(
  request: IncomingMessage,
  maxBytes: number,
  code: string,
): void {
  const declared = contentLength(request);
  if (declared !== undefined && declared > maxBytes) {
    throw new TransferError(413, code, `Request exceeds the ${maxBytes} byte limit`);
  }
}

export async function readJsonBody(request: IncomingMessage, maxBytes: number): Promise<unknown> {
  const contentType = request.headers["content-type"]?.split(";", 1)[0]?.trim().toLowerCase();
  if (contentType !== "application/json") {
    throw new TransferError(
      415,
      "json_content_type_required",
      "Content-Type must be application/json",
    );
  }
  assertContentLength(request, maxBytes, "request_body_too_large");
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const value of request) {
    const chunk = Buffer.isBuffer(value) ? value : Buffer.from(value as Uint8Array);
    size += chunk.length;
    if (size > maxBytes) {
      throw new TransferError(413, "request_body_too_large", `JSON body exceeds ${maxBytes} bytes`);
    }
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
  } catch {
    throw new TransferError(400, "malformed_json", "Request body contains malformed JSON");
  }
}

export function jsonEnvelopeLimit(decodedContentBytes: number): number {
  const overhead = 65_536;
  if (decodedContentBytes > (Number.MAX_SAFE_INTEGER - overhead) / 6) {
    return Number.MAX_SAFE_INTEGER;
  }
  return decodedContentBytes * 6 + overhead;
}
