import { readdir } from "node:fs/promises";
import { join } from "node:path";
import type { ProblemDetails } from "@pcbox/protocol";
import { describe, expect, it } from "vitest";
import { TransferServer } from "../src/index.js";
import { bearer, pairDevice, startTestServer, uploadChunks } from "./helpers.js";

describe("explicit transfer failures", () => {
  it.each(["0.0.0.0", "8.8.8.8", "example.com"])("rejects non-private bind host %s", (host) => {
    expect(() => new TransferServer({ storageDir: "unused", deviceName: "PC", host })).toThrow(
      /private|loopback|RFC1918/u,
    );
  });

  it("returns problem details for malformed and oversized text", async () => {
    const testServer = await startTestServer({ maxTextBytes: 5 });
    try {
      const paired = await pairDevice(testServer);
      const malformed = await fetch(`${testServer.address.baseUrl}/v1/items/text`, {
        method: "POST",
        headers: { ...bearer(paired.token), "content-type": "application/json" },
        body: "{broken",
      });
      expect(malformed.status).toBe(400);
      expect((await malformed.json()).code).toBe("malformed_json");

      const oversized = await fetch(`${testServer.address.baseUrl}/v1/items/text`, {
        method: "POST",
        headers: { ...bearer(paired.token), "content-type": "application/json" },
        body: JSON.stringify({ text: "123456" }),
      });
      const problem = (await oversized.json()) as ProblemDetails;
      expect(problem.status).toBe(413);
      expect(problem.code).toBe("text_too_large");
      expect(problem.instance).toBe("/v1/items/text");
    } finally {
      await testServer.close();
    }
  });

  it("accepts valid text whose JSON escapes expand beyond its decoded byte limit", async () => {
    const testServer = await startTestServer({ maxTextBytes: 65_000 });
    try {
      const paired = await pairDevice(testServer);
      const text = "\u0001".repeat(60_000);
      const response = await fetch(`${testServer.address.baseUrl}/v1/items/text`, {
        method: "POST",
        headers: { ...bearer(paired.token), "content-type": "application/json" },
        body: JSON.stringify({ text }),
      });
      expect(response.status).toBe(201);
      expect((await response.json()).size).toBe(60_000);
    } finally {
      await testServer.close();
    }
  });

  it("aborts an oversized stream without committing content or metadata", async () => {
    const testServer = await startTestServer({ maxFileBytes: 4 });
    try {
      const paired = await pairDevice(testServer);
      const upload = await uploadChunks(
        `${testServer.address.baseUrl}/v1/items/file?name=large.bin`,
        paired.token,
        [Buffer.from("123"), Buffer.from("456")],
      );
      expect(upload.status).toBe(413);
      expect(JSON.parse(upload.body).code).toBe("file_too_large");
      expect(await testServer.server.listItems()).toEqual([]);
      expect(await readdir(join(testServer.storageDir, "content"))).toEqual([]);
    } finally {
      await testServer.close();
    }
  });

  it("returns 416 for invalid byte ranges", async () => {
    const testServer = await startTestServer();
    try {
      const paired = await pairDevice(testServer);
      const item = await testServer.server.addText("short");
      const response = await fetch(`${testServer.address.baseUrl}/v1/items/${item.id}/content`, {
        headers: { ...bearer(paired.token), range: "bytes=99-100" },
      });
      expect(response.status).toBe(416);
      expect(response.headers.get("content-range")).toBe("bytes */5");
    } finally {
      await testServer.close();
    }
  });
});
