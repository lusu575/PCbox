import { describe, expect, it } from "vitest";
import {
  buildLegadoLink,
  buildLocalLegadoLink,
  deriveLegadoLinkToken,
} from "../src/main/reading/legadoLink";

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

  it("adds the scoped key to a private LAN link", () => {
    expect(buildLocalLegadoLink("http://192.168.6.239:7865", "test-secret")).toBe(
      "http://192.168.6.239:7865/legado/tts?stream=1&key=WmMQUkJKqd266DxoShEm-jRTH79aYNK9yx3q_mUFJlM&text={{java.encodeURI(speakText)}}",
    );
  });

  it.each([
    "http://203.0.113.5:7865",
    "https://192.168.6.239:7865",
    "http://192.168.6.239:8080",
    "http://192.168.6.239:7865/path",
  ])("rejects an unsafe LAN base URL: %s", (baseUrl) => {
    expect(() => buildLocalLegadoLink(baseUrl, "test-secret")).toThrow(/局域网朗读地址/u);
  });
});
