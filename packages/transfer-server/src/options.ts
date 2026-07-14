import { resolve } from "node:path";
import { assertPrivateHost, defaultPrivateHost } from "./network.js";
import { TRANSFER_SERVER_VERSION } from "./version.js";

export interface TransferServerOptions {
  readonly storageDir: string;
  readonly deviceName: string;
  readonly host?: string;
  readonly port?: number;
  readonly allowedOrigins?: readonly string[];
  readonly maxFileBytes?: number;
  readonly maxTextBytes?: number;
  readonly pairingCodeTtlMs?: number;
  readonly previewTicketTtlMs?: number;
}

export interface NormalizedOptions {
  readonly storageDir: string;
  readonly deviceName: string;
  readonly version: string;
  readonly host: string;
  readonly port: number;
  readonly allowedOrigins: ReadonlySet<string>;
  readonly maxFileBytes: number;
  readonly maxTextBytes: number;
  readonly pairingCodeTtlMs: number;
  readonly previewTicketTtlMs: number;
}

function positiveInteger(value: number | undefined, fallback: number, name: string): number {
  const resolved = value ?? fallback;
  if (!Number.isSafeInteger(resolved) || resolved <= 0) {
    throw new TypeError(`${name} must be a positive safe integer`);
  }
  return resolved;
}

function hasAsciiControl(value: string, includeSpace = false): boolean {
  return Array.from(value).some((character) => {
    const code = character.codePointAt(0) ?? 0;
    return code < (includeSpace ? 33 : 32) || code === 127;
  });
}

function normalizedDeviceName(value: string): string {
  const name = value.trim();
  if (!name || name.length > 120 || hasAsciiControl(name)) {
    throw new TypeError("deviceName must be 1-120 visible characters");
  }
  return name;
}

function normalizedOrigins(origins: readonly string[] | undefined): ReadonlySet<string> {
  const result = new Set<string>();
  for (const value of origins ?? []) {
    const origin = value.trim();
    if (
      !origin ||
      origin === "*" ||
      hasAsciiControl(origin, true) ||
      (origin !== "null" && !/^[a-z][a-z0-9+.-]*:\/\/[^/]+$/iu.test(origin))
    ) {
      throw new TypeError(`allowedOrigins contains an invalid exact origin: ${value}`);
    }
    result.add(origin);
  }
  return result;
}

export function normalizeOptions(options: TransferServerOptions): NormalizedOptions {
  if (!options.storageDir.trim()) throw new TypeError("storageDir is required");
  const host = options.host ?? defaultPrivateHost();
  assertPrivateHost(host);
  const port = options.port ?? 0;
  if (!Number.isInteger(port) || port < 0 || port > 65_535) {
    throw new TypeError("port must be an integer between 0 and 65535");
  }
  return {
    storageDir: resolve(options.storageDir),
    deviceName: normalizedDeviceName(options.deviceName),
    version: TRANSFER_SERVER_VERSION,
    host,
    port,
    allowedOrigins: normalizedOrigins(options.allowedOrigins),
    maxFileBytes: positiveInteger(options.maxFileBytes, 2 * 1024 ** 3, "maxFileBytes"),
    maxTextBytes: positiveInteger(options.maxTextBytes, 1024 ** 2, "maxTextBytes"),
    pairingCodeTtlMs: positiveInteger(options.pairingCodeTtlMs, 5 * 60_000, "pairingCodeTtlMs"),
    previewTicketTtlMs: positiveInteger(
      options.previewTicketTtlMs,
      2 * 60_000,
      "previewTicketTtlMs",
    ),
  };
}
