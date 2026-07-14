import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { bearer, pairDevice, startTestServer } from "./helpers.js";

describe("pairing and authorization", () => {
  it("rotates a six-digit code on schedule", async () => {
    const testServer = await startTestServer({ pairingCodeTtlMs: 40 });
    try {
      const first = testServer.server.getPairingSnapshot();
      expect(first.code).toMatch(/^\d{6}$/u);
      expect(first.deviceName).toBe("Test PC");
      await new Promise((resolve) => setTimeout(resolve, 60));
      const timed = testServer.server.getPairingSnapshot();
      expect(timed.code).not.toBe(first.code);
    } finally {
      await testServer.close();
    }
  });

  it("rotates the code immediately after successful pairing", async () => {
    const testServer = await startTestServer();
    try {
      const first = testServer.server.getPairingSnapshot();
      const paired = await pairDevice(testServer);
      expect(paired.token).toMatch(/^[A-Za-z0-9_-]{40,}$/u);
      expect(testServer.server.getPairingSnapshot().code).not.toBe(first.code);
    } finally {
      await testServer.close();
    }
  });

  it("persists only device token hashes and accepts the token after restart", async () => {
    const first = await startTestServer();
    const paired = await pairDevice(first, "Android Phone");
    const oldLocalToken = first.server.localToken;
    const storageDir = first.storageDir;
    await first.server.close();

    const metadata = await readFile(join(storageDir, "metadata", "devices.json"), "utf8");
    expect(metadata).not.toContain(paired.token);
    expect(metadata).toMatch(/"tokenHash":"[a-f0-9]{64}"/u);

    const second = await startTestServer({ storageDir });
    try {
      expect(
        (await fetch(`${second.address.baseUrl}/v1/items`, { headers: bearer(paired.token) }))
          .status,
      ).toBe(200);
      expect(
        (await fetch(`${second.address.baseUrl}/v1/items`, { headers: bearer(oldLocalToken) }))
          .status,
      ).toBe(401);
    } finally {
      await second.close();
      await first.close();
    }
  });

  it("requires authentication for data and enforces an exact CORS whitelist", async () => {
    const testServer = await startTestServer({ allowedOrigins: ["app://pcbox"] });
    try {
      const unauthenticated = await fetch(`${testServer.address.baseUrl}/v1/items`);
      expect(unauthenticated.status).toBe(401);
      expect((await unauthenticated.json()).code).toBe("authentication_required");
      expect(
        (
          await fetch(`${testServer.address.baseUrl}/v1/items`, {
            headers: bearer(testServer.server.localToken),
          })
        ).status,
      ).toBe(200);

      const denied = await fetch(`${testServer.address.baseUrl}/v1/health`, {
        headers: { origin: "https://evil.example" },
      });
      expect(denied.status).toBe(403);
      expect(denied.headers.has("access-control-allow-origin")).toBe(false);

      const preflight = await fetch(`${testServer.address.baseUrl}/v1/pairings`, {
        method: "OPTIONS",
        headers: {
          origin: "app://pcbox",
          "access-control-request-method": "POST",
          "access-control-request-headers": "content-type",
          "access-control-request-private-network": "true",
        },
      });
      expect(preflight.status).toBe(204);
      expect(preflight.headers.get("access-control-allow-origin")).toBe("app://pcbox");
      expect(preflight.headers.get("access-control-allow-private-network")).toBe("true");
      expect(preflight.headers.get("vary")).toContain("Access-Control-Request-Private-Network");
    } finally {
      await testServer.close();
    }
  });
});
