import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("AI reading remote import UI", () => {
  it("presents one unambiguous import action and hides the raw tunnel URL", async () => {
    const source = await readFile(
      resolve(import.meta.dirname, "../src/renderer/src/components/ReadingRemote.tsx"),
      "utf8",
    );
    expect(source).toContain("一键复制外网导入配置（点这个）");
    expect(source).toContain("开源阅读 → 朗读引擎 → 导入");
    expect(source).toContain("await window.pcbox.reading.copyLegadoConfig()");
    expect(source).toContain("技术信息（这里的域名不需要复制）");
  });
});
