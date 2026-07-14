import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { TransferServer } from "../src/index.js";

describe("TransferServer", () => {
  it("starts on an explicit private address and closes cleanly", async () => {
    const storageDir = await mkdtemp(join(tmpdir(), "pcbox-transfer-"));
    const server = new TransferServer({
      storageDir,
      deviceName: "Test PC",
      host: "127.0.0.1",
      port: 0,
    });

    try {
      expect(server.addressInfo).toBeNull();
      const address = await server.start();
      expect(address.host).toBe("127.0.0.1");
      expect(address.port).toBeGreaterThan(0);
      expect(server.addressInfo).toEqual(address);

      const response = await fetch(`${address.baseUrl}/v1/health`);
      expect(response.status).toBe(200);
      const discoveryResponse = await fetch(`${address.baseUrl}/v1/discovery`);
      expect(discoveryResponse.status).toBe(200);
      expect(await discoveryResponse.json()).toMatchObject({
        magic: "PCBOX_DISCOVERY_V1",
        baseUrl: address.baseUrl,
        deviceName: "Test PC",
      });
    } finally {
      await server.close();
      await rm(storageDir, { recursive: true, force: true });
    }

    expect(server.addressInfo).toBeNull();
  });

  it("cleans only its own crash leftovers during startup", async () => {
    const storageDir = await mkdtemp(join(tmpdir(), "pcbox-transfer-"));
    const uuid = "11111111-1111-4111-8111-111111111111";
    const staging = join(storageDir, "staging");
    const metadata = join(storageDir, "metadata");
    await Promise.all([mkdir(staging), mkdir(metadata)]);
    await Promise.all([
      writeFile(join(staging, `${uuid}.part`), "stale"),
      writeFile(join(staging, "keep.part"), "keep"),
      writeFile(join(metadata, `items.json.${uuid}.tmp`), "stale"),
      writeFile(join(metadata, "items.json.keep.tmp"), "keep"),
    ]);
    const server = new TransferServer({ storageDir, deviceName: "PC", host: "127.0.0.1" });
    try {
      await server.start();
      expect(await readdir(staging)).toEqual(["keep.part"]);
      expect((await readdir(metadata)).sort()).toEqual(["items.json.keep.tmp", "server-id.txt"]);
      expect(await readFile(join(staging, "keep.part"), "utf8")).toBe("keep");
    } finally {
      await server.close();
      await rm(storageDir, { recursive: true, force: true });
    }
  });

  it("persists a stable PC identity across restarts", async () => {
    const storageDir = await mkdtemp(join(tmpdir(), "pcbox-transfer-"));
    const first = new TransferServer({ storageDir, deviceName: "PC", host: "127.0.0.1" });
    await first.start();
    const firstId = (await readFile(join(storageDir, "metadata", "server-id.txt"), "utf8")).trim();
    await first.close();
    const second = new TransferServer({ storageDir, deviceName: "PC", host: "127.0.0.1" });
    try {
      await second.start();
      expect((await readFile(join(storageDir, "metadata", "server-id.txt"), "utf8")).trim()).toBe(
        firstId,
      );
    } finally {
      await second.close();
      await rm(storageDir, { recursive: true, force: true });
    }
  });
});
