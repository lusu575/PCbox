import { describe, expect, it } from "vitest";
import { toolRegistry } from "../src/renderer/src/tools/registry";

describe("PCbox tool registry", () => {
  it("keeps tool ids and routes unique", () => {
    expect(new Set(toolRegistry.map((tool) => tool.id)).size).toBe(toolRegistry.length);
    expect(new Set(toolRegistry.map((tool) => tool.route)).size).toBe(toolRegistry.length);
  });

  it("declares a narrow capability list for every tool", () => {
    expect(toolRegistry.every((tool) => tool.capabilities.length > 0)).toBe(true);
    expect(toolRegistry.find((tool) => tool.id === "reading")?.capabilities).not.toContain(
      "local-network",
    );
  });
});
