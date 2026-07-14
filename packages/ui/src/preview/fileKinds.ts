import type { PreviewKind } from "./types";

const extensions: Record<string, PreviewKind> = {
  png: "image",
  jpg: "image",
  jpeg: "image",
  webp: "image",
  gif: "image",
  bmp: "image",
  mp4: "video",
  webm: "video",
  mov: "video",
  m4v: "video",
  mp3: "audio",
  wav: "audio",
  m4a: "audio",
  ogg: "audio",
  pdf: "pdf",
  docx: "document",
  xlsx: "sheet",
  xls: "sheet",
  csv: "sheet",
  txt: "text",
  md: "text",
  json: "text",
  log: "text",
  xml: "text",
  yaml: "text",
  yml: "text",
};

export function classifyPreview(name: string, mimeType: string): PreviewKind {
  const topLevel = mimeType.split("/", 1)[0];
  if (topLevel === "image" || topLevel === "video" || topLevel === "audio") return topLevel;
  if (mimeType === "application/pdf") return "pdf";
  if (mimeType.startsWith("text/")) return "text";
  const extension = name.toLowerCase().split(".").pop() ?? "";
  return extensions[extension] ?? "unknown";
}

export function formatBytes(value: number): string {
  if (value < 1024) return `${value} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let amount = value / 1024;
  let index = 0;
  while (amount >= 1024 && index < units.length - 1) {
    amount /= 1024;
    index += 1;
  }
  return `${amount.toFixed(amount >= 10 ? 1 : 2)} ${units[index]}`;
}
