import { describe, expect, it } from "vitest";
import {
  firstPrivateIpv4,
  requiredReadingPaths,
  validateReadingRoot,
} from "../src/main/reading/paths";

describe("reading runtime paths", () => {
  it("accepts an absolute tool root and derives managed scripts", () => {
    const candidate =
      process.platform === "win32" ? "F:\\PCboxRuntime\\AIReader\\" : "/opt/pcbox/reader/";
    const expectedRoot =
      process.platform === "win32" ? "F:\\PCboxRuntime\\AIReader" : "/opt/pcbox/reader";
    const root = validateReadingRoot(candidate);
    const paths = requiredReadingPaths(root);
    expect(root).toBe(expectedRoot);
    expect(paths.start.endsWith("start.ps1")).toBe(true);
    expect(paths.stop.endsWith("stop.ps1")).toBe(true);
  });

  it("rejects relative roots", () => {
    expect(() => validateReadingRoot("../reading-ai-tts")).toThrow(/绝对路径/u);
  });

  it("derives the takeover marker, fresh venv and model checks", () => {
    const root = process.platform === "win32" ? "F:\\PCboxRuntime\\AIReader" : "/opt/pcbox/reader";
    const paths = requiredReadingPaths(root);
    expect(paths.marker.endsWith("managed-runtime.json")).toBe(true);
    expect(paths.python).toContain(".venv");
    expect(paths.model.endsWith("config.yaml")).toBe(true);
  });

  it("returns either a private IPv4 address or no candidate", () => {
    const value = firstPrivateIpv4();
    expect(value === undefined || /^(10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.)/u.test(value)).toBe(
      true,
    );
  });
});
