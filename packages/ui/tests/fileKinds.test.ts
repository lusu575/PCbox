import { describe, expect, it } from "vitest";
import { classifyPreview, formatBytes } from "../src/preview/fileKinds";

describe("preview file classification", () => {
  it("prefers trusted MIME families and falls back to extensions", () => {
    expect(classifyPreview("photo.bin", "image/png")).toBe("image");
    expect(classifyPreview("report.docx", "application/octet-stream")).toBe("document");
    expect(classifyPreview("budget.xlsx", "application/octet-stream")).toBe("sheet");
    expect(classifyPreview("archive.zip", "application/zip")).toBe("unknown");
  });

  it("formats byte quantities for transfer history", () => {
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(1_048_576)).toBe("1.00 MB");
  });
});
