import { createHash, randomBytes, randomInt, randomUUID, timingSafeEqual } from "node:crypto";
import type { PairingResult, PairingSnapshot } from "@pcbox/protocol";
import { TransferError } from "./errors.js";
import type { DeviceRecord, MetadataStore } from "./metadata-store.js";

export interface AuthPrincipal {
  readonly deviceId: string;
  readonly name: string;
  readonly local: boolean;
}

interface AttemptWindow {
  failures: number;
  resetAt: number;
}

function hashToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

function fixedEqual(left: string, right: string): boolean {
  const leftBytes = Buffer.from(left, "utf8");
  const rightBytes = Buffer.from(right, "utf8");
  return leftBytes.length === rightBytes.length && timingSafeEqual(leftBytes, rightBytes);
}

export class PairingManager {
  readonly localToken = randomBytes(32).toString("base64url");
  readonly #localTokenHash = hashToken(this.localToken);
  readonly #attempts = new Map<string, AttemptWindow>();
  readonly #metadata: MetadataStore;
  readonly #deviceName: string;
  readonly #ttlMs: number;
  #code = "";
  #expiresAt = 0;

  constructor(metadata: MetadataStore, deviceName: string, ttlMs: number) {
    this.#metadata = metadata;
    this.#deviceName = deviceName;
    this.#ttlMs = ttlMs;
    this.#rotate();
  }

  snapshot(): PairingSnapshot {
    if (Date.now() >= this.#expiresAt) this.#rotate();
    return {
      code: this.#code,
      deviceName: this.#deviceName,
      expiresAt: new Date(this.#expiresAt).toISOString(),
    };
  }

  async pair(code: string, deviceName: string, clientKey: string): Promise<PairingResult> {
    this.#assertAttemptAllowed(clientKey);
    const snapshot = this.snapshot();
    if (!fixedEqual(code, snapshot.code)) {
      this.#recordFailure(clientKey);
      throw new TransferError(401, "pairing_code_invalid", "Pairing code is invalid or expired");
    }
    this.#attempts.delete(clientKey);
    this.#rotate();
    const token = randomBytes(32).toString("base64url");
    const device: DeviceRecord = {
      id: randomUUID(),
      name: deviceName,
      tokenHash: hashToken(token),
      createdAt: new Date().toISOString(),
    };
    await this.#metadata.initialize();
    await this.#metadata.addDevice(device);
    return { deviceId: device.id, token, tokenType: "Bearer" };
  }

  async authenticate(authorization: string | undefined): Promise<AuthPrincipal> {
    const match = /^Bearer ([A-Za-z0-9_-]{20,})$/u.exec(authorization ?? "");
    if (match?.[1] === undefined) {
      throw new TransferError(401, "authentication_required", "A valid Bearer token is required", {
        "WWW-Authenticate": "Bearer",
      });
    }
    const tokenHash = hashToken(match[1]);
    if (fixedEqual(tokenHash, this.#localTokenHash)) {
      return { deviceId: "local", name: this.#deviceName, local: true };
    }
    await this.#metadata.initialize();
    const device = this.#metadata.findDeviceByHash(tokenHash);
    if (device === undefined) {
      throw new TransferError(401, "authentication_invalid", "Bearer token is invalid", {
        "WWW-Authenticate": "Bearer",
      });
    }
    return { deviceId: device.id, name: device.name, local: false };
  }

  #rotate(): void {
    const previous = this.#code;
    do {
      this.#code = randomInt(0, 1_000_000).toString().padStart(6, "0");
    } while (this.#code === previous);
    this.#expiresAt = Date.now() + this.#ttlMs;
  }

  #assertAttemptAllowed(clientKey: string): void {
    const now = Date.now();
    for (const [key, candidate] of this.#attempts) {
      if (now >= candidate.resetAt) this.#attempts.delete(key);
    }
    const window = this.#attempts.get(clientKey);
    if (window === undefined || now >= window.resetAt) return;
    if (window.failures >= 10) {
      const retryAfter = Math.max(1, Math.ceil((window.resetAt - now) / 1000));
      throw new TransferError(429, "pairing_rate_limited", "Too many pairing attempts", {
        "Retry-After": String(retryAfter),
      });
    }
  }

  #recordFailure(clientKey: string): void {
    const now = Date.now();
    const existing = this.#attempts.get(clientKey);
    if (existing === undefined || now >= existing.resetAt) {
      this.#attempts.set(clientKey, { failures: 1, resetAt: now + 60_000 });
      return;
    }
    existing.failures += 1;
  }
}
