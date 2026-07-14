import { describe, expect, it } from "vitest";
import { buildLegadoLink, deriveLegadoLinkToken } from "../src/main/reading/legadoLink";

describe("single-field Legado external link", () => {
  it("derives the same scoped 43-character token as the Python sidecar", () => {
    expect(deriveLegadoLinkToken("test-secret")).toBe(
      "WmMQUkJKqd266DxoShEm-jRTH79aYNK9yx3q_mUFJlM",
    );
  });

  it("returns only the URL template required by the phone URL field", () => {
    const link = buildLegadoLink("https://example.trycloudflare.com", "test-secret");
    expect(link).toBe(
      "https://example.trycloudflare.com/legado/tts?stream=1&key=WmMQUkJKqd266DxoShEm-jRTH79aYNK9yx3q_mUFJlM&text={{java.encodeURI(speakText)}}",
    );
    expect(link).not.toContain("Authorization");
    expect(link).not.toContain('"url"');
  });

  it("rejects a base URL that already contains path or query data", () => {
    expect(() => buildLegadoLink("https://example.test/path", "test-secret")).toThrow(
      /外网地址无效/u,
    );
  });
});
