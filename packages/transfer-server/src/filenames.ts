import { extname } from "node:path";
import { TransferError } from "./errors.js";

const MIME_BY_EXTENSION: Readonly<Record<string, string>> = {
  ".avif": "image/avif",
  ".bmp": "image/bmp",
  ".csv": "text/csv; charset=utf-8",
  ".doc": "application/msword",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".gif": "image/gif",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".json": "application/json",
  ".mkv": "video/x-matroska",
  ".mov": "video/quicktime",
  ".mp4": "video/mp4",
  ".pdf": "application/pdf",
  ".png": "image/png",
  ".ppt": "application/vnd.ms-powerpoint",
  ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ".txt": "text/plain; charset=utf-8",
  ".webm": "video/webm",
  ".webp": "image/webp",
  ".xls": "application/vnd.ms-excel",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/iu;
const WINDOWS_INVALID_PUNCTUATION = '<>:"/\\|?*';

function replaceControls(value: string, replacement: string): string {
  return Array.from(value, (character) => {
    const code = character.codePointAt(0) ?? 0;
    return code <= 31 || code === 127 ? replacement : character;
  }).join("");
}

function hasWindowsInvalidCharacter(value: string): boolean {
  return Array.from(value).some((character) => {
    const code = character.codePointAt(0) ?? 0;
    return code <= 31 || code === 127 || WINDOWS_INVALID_PUNCTUATION.includes(character);
  });
}

export function sanitizeFilename(input: string): string {
  const leaf = (input.split(/[\\/]/u).pop() ?? "").normalize("NFC");
  let name = replaceControls(leaf, "_")
    .replace(/[<>:"/\\|?*]/gu, "_")
    .replace(/[. ]+$/gu, "")
    .trim();
  if (!name) name = "file";
  if (WINDOWS_RESERVED.test(name)) name = `_${name}`;
  name = truncateUtf16(name, 120).replace(/[. ]+$/gu, "");
  return name || "file";
}

function truncateUtf16(value: string, maxLength: number): string {
  let result = "";
  for (const character of value) {
    if (result.length + character.length > maxLength) break;
    result += character;
  }
  return result;
}

export function validateUploadFilename(input: string): string {
  const name = input.normalize("NFC");
  if (
    !name.trim() ||
    name === "." ||
    name === ".." ||
    name.length > 120 ||
    hasWindowsInvalidCharacter(name) ||
    /[. ]$/u.test(name) ||
    WINDOWS_RESERVED.test(name)
  ) {
    throw new TransferError(422, "filename_invalid", "name must be a safe Windows filename");
  }
  return name;
}

export function sanitizeSender(input: string): string {
  const sender = replaceControls(input, " ").trim();
  if (!sender) throw new TypeError("sender must not be blank");
  return truncateUtf16(sender, 120);
}

export function normalizedContentType(value: string | undefined): string {
  const contentType = value?.trim() ?? "";
  if (!contentType || contentType.length > 255 || /[^\u0020-\u007e]/u.test(contentType)) {
    return "application/octet-stream";
  }
  return /^[!#$%&'*+.^_`|~0-9A-Za-z-]+\/[!#$%&'*+.^_`|~0-9A-Za-z-]+(?:\s*;.*)?$/u.test(contentType)
    ? contentType
    : "application/octet-stream";
}

export function contentTypeForFilename(name: string): string {
  return MIME_BY_EXTENSION[extname(name).toLowerCase()] ?? "application/octet-stream";
}
