import { createReadStream } from "node:fs";
import type { ServerResponse } from "node:http";
import type { TransferItem } from "@pcbox/protocol";
import { TransferError } from "./errors.js";

interface ByteRange {
  readonly start: number;
  readonly end: number;
}

function parseRange(value: string, size: number): ByteRange {
  const match = /^bytes=(\d*)-(\d*)$/u.exec(value.trim());
  if (match === null || size === 0 || (match[1] === "" && match[2] === "")) {
    throw new TransferError(
      416,
      "range_not_satisfiable",
      "Only one satisfiable byte range is supported",
      {
        "Content-Range": `bytes */${size}`,
      },
    );
  }
  let start: number;
  let end: number;
  if (match[1] === "") {
    const suffix = Number(match[2]);
    if (!Number.isSafeInteger(suffix) || suffix <= 0) return invalidRange(size);
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(match[1]);
    end = match[2] === "" ? size - 1 : Number(match[2]);
  }
  if (
    !Number.isSafeInteger(start) ||
    !Number.isSafeInteger(end) ||
    start < 0 ||
    start >= size ||
    end < start
  ) {
    return invalidRange(size);
  }
  return { start, end: Math.min(end, size - 1) };
}

function invalidRange(size: number): never {
  throw new TransferError(416, "range_not_satisfiable", "Requested byte range is not satisfiable", {
    "Content-Range": `bytes */${size}`,
  });
}

function disposition(kind: "inline" | "attachment", name: string): string {
  const fallback = name.replace(/[^\x20-\x7e]|["\\]/gu, "_");
  const encoded = encodeURIComponent(name).replace(
    /['()]/gu,
    (value) => `%${value.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `${kind}; filename="${fallback}"; filename*=UTF-8''${encoded}`;
}

export async function sendContent(
  response: ServerResponse,
  item: TransferItem,
  path: string,
  rangeHeader: string | undefined,
  kind: "inline" | "attachment",
): Promise<void> {
  const range = rangeHeader === undefined ? undefined : parseRange(rangeHeader, item.size);
  const status = range === undefined ? 200 : 206;
  const length = range === undefined ? item.size : range.end - range.start + 1;
  const headers: Record<string, string | number> = {
    "accept-ranges": "bytes",
    "cache-control": "no-store",
    "content-disposition": disposition(kind, item.name),
    "content-length": length,
    "content-type": item.contentType,
    "x-content-type-options": "nosniff",
  };
  if (range !== undefined)
    headers["content-range"] = `bytes ${range.start}-${range.end}/${item.size}`;
  response.writeHead(status, headers);
  if (length === 0) {
    response.end();
    return;
  }
  await new Promise<void>((resolve, reject) => {
    const stream = createReadStream(path, range);
    stream.once("error", reject);
    response.once("finish", resolve);
    response.once("close", resolve);
    stream.pipe(response);
  });
}
