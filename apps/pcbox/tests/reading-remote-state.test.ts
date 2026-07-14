import { describe, expect, it } from "vitest";
import { inspectReadingRemoteState } from "../src/main/reading/remoteState";

const ownership = { pid: 4321 };

describe("reading remote state", () => {
  it("rejects a dead tunnel instead of displaying its stale URL", () => {
    const result = inspectReadingRemoteState(
      {
        mode: "temporary",
        baseUrl: "https://example-test.trycloudflare.com",
        pid: 4321,
        verified: true,
        audioVerified: true,
      },
      ownership,
      () => false,
    );
    expect(result.remote).toBeUndefined();
    expect(result.issue).toMatch(/旧链接已失效/u);
  });

  it("does not trust the old health-only verification state", () => {
    const result = inspectReadingRemoteState(
      {
        mode: "temporary",
        baseUrl: "https://example-test.trycloudflare.com",
        pid: 4321,
        verified: true,
      },
      ownership,
      () => true,
    );
    expect(result.remote?.verified).toBe(false);
    expect(result.issue).toMatch(/真实音频/u);
  });

  it("accepts an active HTTPS tunnel only after real audio verification", () => {
    const result = inspectReadingRemoteState(
      {
        mode: "temporary",
        baseUrl: "https://example-test.trycloudflare.com",
        pid: 4321,
        verified: true,
        audioVerified: true,
      },
      ownership,
      () => true,
    );
    expect(result).toEqual({
      remote: {
        mode: "temporary",
        baseUrl: "https://example-test.trycloudflare.com",
        verified: true,
        audioVerified: true,
      },
    });
  });

  it("rejects a temporary URL outside trycloudflare.com", () => {
    const result = inspectReadingRemoteState(
      {
        mode: "temporary",
        baseUrl: "https://trycloudflare.com.attacker.example",
        pid: 4321,
        verified: true,
        audioVerified: true,
      },
      ownership,
      () => true,
    );
    expect(result.remote).toBeUndefined();
  });
});
