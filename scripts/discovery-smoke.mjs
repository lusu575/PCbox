import { createSocket } from "node:dgram";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DiscoveryAdvertisementSchema } from "../packages/protocol/dist/index.js";
import { TransferServer } from "../packages/transfer-server/dist/index.js";

const storageDir = await mkdtemp(join(tmpdir(), "pcbox-discovery-smoke-"));
const listenOnly = process.argv.includes("--listen-only");
const listener = createSocket({ type: "udp4", reuseAddr: true });
await new Promise((resolve) => listener.bind(47_631, "0.0.0.0", resolve));
const server = listenOnly
  ? null
  : new TransferServer({ storageDir, deviceName: "PCbox Smoke", port: 47_632 });
try {
  const advertisement = new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error("Timed out waiting for PCbox discovery")),
      8_000,
    );
    listener.on("message", (message) => {
      const parsed = DiscoveryAdvertisementSchema.safeParse(JSON.parse(message.toString("utf8")));
      if (!parsed.success) return;
      clearTimeout(timer);
      resolve(parsed.data);
    });
  });
  const address = server ? await server.start() : null;
  const discovered = await advertisement;
  if (address && discovered.baseUrl !== address.baseUrl)
    throw new Error("Discovery base URL mismatch");
  console.log(JSON.stringify(discovered));
} finally {
  listener.close();
  await server?.close();
  await rm(storageDir, { recursive: true, force: true });
}
