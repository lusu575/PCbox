import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("desktop transfer chat UI", () => {
  it("renders chronological message bubbles with a bottom message composer", async () => {
    const [list, composer, page] = await Promise.all([
      readFile(
        resolve(import.meta.dirname, "../src/renderer/src/components/TransferList.tsx"),
        "utf8",
      ),
      readFile(
        resolve(import.meta.dirname, "../src/renderer/src/components/TransferComposer.tsx"),
        "utf8",
      ),
      readFile(resolve(import.meta.dirname, "../src/renderer/src/pages/TransferTool.tsx"), "utf8"),
    ]);

    expect(list).toContain('role="log"');
    expect(list).toContain("className={`chat-message");
    expect(list).toContain("item.textPreview");
    expect(list).toContain("<img");
    expect(composer).toContain("发消息到手机box");
    expect(composer).toContain('event.key === "Enter"');
    expect(composer).toContain("onFiles");
    expect(page.indexOf("<TransferList")).toBeLessThan(page.indexOf("<TransferComposer"));
  });
});
