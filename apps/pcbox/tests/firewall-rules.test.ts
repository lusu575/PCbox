import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("Windows LAN firewall rules", () => {
  it("allows transfer TCP and active discovery UDP only from the private subnet", async () => {
    const source = await readFile(resolve(import.meta.dirname, "../src/main/firewall.ts"), "utf8");
    expect(source).toContain('TCP_RULE_NAME = "PCbox LAN Transfer"');
    expect(source).toContain('UDP_RULE_NAME = "PCbox LAN Discovery"');
    expect(source).toContain("-Protocol TCP -LocalPort 47632 -RemoteAddress LocalSubnet");
    expect(source).toContain("-Protocol UDP -LocalPort 47631 -RemoteAddress LocalSubnet");
  });
});
