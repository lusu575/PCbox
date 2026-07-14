import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("AI reading remote import UI", () => {
  it("shows and copies one URL for the phone URL field and hides the raw tunnel URL", async () => {
    const source = await readFile(
      resolve(import.meta.dirname, "../src/renderer/src/components/ReadingRemote.tsx"),
      "utf8",
    );
    expect(source).toContain("复制唯一外网朗读链接");
    expect(source).toContain("直接粘贴到手机朗读引擎的“url”输入框");
    expect(source).toContain("await window.pcbox.reading.copyLegadoUrl()");
    expect(source).toContain("window.pcbox.reading");
    expect(source).toContain(".legadoUrl()");
    expect(source).toContain("开源阅读 URL");
    expect(source).toContain("其他输入框保持为空");
    expect(source).toContain("readOnly");
    expect(source).toContain("技术信息（这里的域名不需要复制）");
  });
});
