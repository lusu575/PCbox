import { randomUUID } from "node:crypto";
import { createSocket, type RemoteInfo, type Socket } from "node:dgram";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { networkInterfaces } from "node:os";
import { dirname, join } from "node:path";
import {
  DISCOVERY_REQUEST_MAGIC,
  type DiscoveryAdvertisement,
  type PairingSnapshot,
} from "@pcbox/protocol";

export const DISCOVERY_PORT = 47_631;

export async function loadOrCreateServerId(storageDir: string): Promise<string> {
  const path = join(storageDir, "metadata", "server-id.txt");
  const existing = await readFile(path, "utf8")
    .then((value) => value.trim())
    .catch(() => "");
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu.test(existing))
    return existing;
  await mkdir(dirname(path), { recursive: true });
  const created = randomUUID();
  await writeFile(path, `${created}\n`, { encoding: "utf8", flag: "wx" }).catch(async () => {
    const raced = (await readFile(path, "utf8")).trim();
    if (!/^[0-9a-f-]{36}$/iu.test(raced)) throw new Error("PCbox server identity is invalid");
  });
  return readFile(path, "utf8").then((value) => value.trim());
}

function directedBroadcasts(): string[] {
  const result = new Set(["255.255.255.255"]);
  for (const entries of Object.values(networkInterfaces())) {
    for (const entry of entries ?? []) {
      if (entry.family !== "IPv4" || entry.internal) continue;
      const ip = entry.address.split(".").map(Number);
      const mask = entry.netmask.split(".").map(Number);
      if (ip.length !== 4 || mask.length !== 4) continue;
      result.add(
        ip.map((part, index) => ((part ?? 0) | (~(mask[index] ?? 0) & 255)) & 255).join("."),
      );
    }
  }
  return [...result];
}

export class DiscoveryBroadcaster {
  #socket: Socket | null = null;
  #timer: NodeJS.Timeout | null = null;
  #bound = false;

  constructor(
    private readonly serverId: string,
    private readonly deviceName: string,
    private readonly baseUrl: string,
    private readonly pairing: () => PairingSnapshot,
  ) {}

  start(): void {
    if (this.#socket) return;
    const socket = createSocket({ type: "udp4", reuseAddr: true });
    socket.on("message", (message, remote) => this.#replyToProbe(message, remote));
    socket.bind(DISCOVERY_PORT, "0.0.0.0", () => {
      this.#bound = true;
      socket.setBroadcast(true);
      this.#announce();
    });
    socket.on("error", () => undefined);
    this.#socket = socket;
    this.#timer = setInterval(() => this.#announce(), 2_000);
    this.#timer.unref();
  }

  close(): void {
    if (this.#timer) clearInterval(this.#timer);
    this.#timer = null;
    this.#bound = false;
    this.#socket?.close();
    this.#socket = null;
  }

  #announce(): void {
    const socket = this.#socket;
    if (!socket || !this.#bound) return;
    const payload = Buffer.from(JSON.stringify(this.advertisement()), "utf8");
    for (const address of directedBroadcasts()) socket.send(payload, DISCOVERY_PORT, address);
  }

  advertisement(): DiscoveryAdvertisement {
    const pairing = this.pairing();
    return {
      magic: "PCBOX_DISCOVERY_V1",
      protocolVersion: 1,
      serverId: this.serverId,
      deviceName: this.deviceName,
      baseUrl: this.baseUrl,
      pairingCode: pairing.code,
      pairingExpiresAt: pairing.expiresAt,
    };
  }

  #replyToProbe(message: Buffer, remote: RemoteInfo): void {
    const socket = this.#socket;
    if (!socket || !this.#bound || message.toString("utf8").trim() !== DISCOVERY_REQUEST_MAGIC)
      return;
    const payload = Buffer.from(JSON.stringify(this.advertisement()), "utf8");
    socket.send(payload, remote.port, remote.address);
  }
}
