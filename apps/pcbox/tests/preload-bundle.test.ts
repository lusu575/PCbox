import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("packaged preload contract", () => {
  it("loads a CommonJS preload from the sandboxed BrowserWindow", async () => {
    const projectRoot = resolve(import.meta.dirname, "..");
    const [viteConfig, windowSource] = await Promise.all([
      readFile(resolve(projectRoot, "electron.vite.config.ts"), "utf8"),
      readFile(resolve(projectRoot, "src/main/window.ts"), "utf8"),
    ]);

    expect(viteConfig).toContain('format: "cjs"');
    expect(viteConfig).toContain('entryFileNames: "[name].cjs"');
    expect(windowSource).toContain("../preload/index.cjs");
    expect(windowSource).not.toContain("../preload/index.js");
    expect(windowSource).toContain("showWhenReady = true");
    expect(windowSource).toContain("if (showWhenReady)");
  });

  it("uses a packaged-file-safe relative brand icon path", async () => {
    const projectRoot = resolve(import.meta.dirname, "..");
    const [shellSource, htmlSource] = await Promise.all([
      readFile(resolve(projectRoot, "src/renderer/src/shell/AppShell.tsx"), "utf8"),
      readFile(resolve(projectRoot, "src/renderer/index.html"), "utf8"),
    ]);
    expect(shellSource).toContain('src="./icon.png"');
    expect(htmlSource).toContain('href="./icon.png"');
    expect(shellSource).not.toContain('src="/icon.png"');
  });
});
