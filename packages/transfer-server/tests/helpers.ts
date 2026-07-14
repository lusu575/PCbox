import { mkdtemp, rm } from "node:fs/promises";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { PairingResult, TransferServerAddress } from "@pcbox/protocol";
import { TransferServer, type TransferServerOptions } from "../src/index.js";

export interface TestServer {
  readonly server: TransferServer;
  readonly storageDir: string;
  readonly address: TransferServerAddress;
  close(): Promise<void>;
}

export async function startTestServer(
  overrides: Partial<TransferServerOptions> = {},
): Promise<TestServer> {
  const storageDir = overrides.storageDir ?? (await mkdtemp(join(tmpdir(), "pcbox-transfer-")));
  const server = new TransferServer({
    storageDir,
    deviceName: "Test PC",
    host: "127.0.0.1",
    port: 0,
    ...overrides,
  });
  const address = await server.start();
  return {
    server,
    storageDir,
    address,
    async close() {
      await server.close();
      if (overrides.storageDir === undefined) {
        await rm(storageDir, { recursive: true, force: true });
      }
    },
  };
}

export async function pairDevice(
  testServer: TestServer,
  deviceName = "Test Phone",
): Promise<PairingResult> {
  const snapshot = testServer.server.getPairingSnapshot();
  const response = await fetch(`${testServer.address.baseUrl}/v1/pairings`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ code: snapshot.code, deviceName }),
  });
  if (response.status !== 201) throw new Error(`pairing failed: ${await response.text()}`);
  return (await response.json()) as PairingResult;
}

export function bearer(token: string): Record<string, string> {
  return { authorization: `Bearer ${token}` };
}

export async function uploadChunks(
  url: string,
  token: string,
  chunks: readonly Buffer[],
  contentType = "application/octet-stream",
): Promise<{ status: number; body: string; headers: Record<string, string | string[]> }> {
  return await new Promise((resolve, reject) => {
    const outgoing = request(url, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": contentType },
    });
    outgoing.on("error", reject);
    outgoing.on("response", (incoming) => {
      const received: Buffer[] = [];
      incoming.on("data", (chunk: Buffer) => received.push(chunk));
      incoming.on("end", () =>
        resolve({
          status: incoming.statusCode ?? 0,
          body: Buffer.concat(received).toString("utf8"),
          headers: incoming.headers as Record<string, string | string[]>,
        }),
      );
    });
    for (const chunk of chunks) outgoing.write(chunk);
    outgoing.end();
  });
}
