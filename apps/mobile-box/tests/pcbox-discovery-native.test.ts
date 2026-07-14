import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("Android PCbox discovery fallback", () => {
  it("uses active UDP discovery and bounded HTTP subnet probing", async () => {
    const source = await readFile(
      resolve(
        import.meta.dirname,
        "../android/app/src/main/java/com/pcbox/mobilebox/PcboxDiscoveryPlugin.java",
      ),
      "utf8",
    );
    expect(source).toContain('REQUEST_MAGIC = "PCBOX_DISCOVER_V1"');
    expect(source).toContain("HTTP_PORT = 47632");
    expect(source).toContain("/v1/discovery");
    expect(source).toContain("Executors.newFixedThreadPool(32)");
    expect(source).toContain("setConnectTimeout(220)");
    expect(source).not.toContain('item.put("sourceAddress"');
  });
});
