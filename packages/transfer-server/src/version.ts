import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

interface PackageManifest {
  readonly version?: unknown;
}

function readVersionAt(path: string): string | undefined {
  if (!existsSync(path)) return undefined;
  const manifest = JSON.parse(readFileSync(path, "utf8")) as PackageManifest;
  return typeof manifest.version === "string" && /^\d+\.\d+\.\d+$/u.test(manifest.version)
    ? manifest.version
    : undefined;
}

function readPackageVersion(): string {
  let directory = dirname(fileURLToPath(import.meta.url));
  for (let depth = 0; depth < 6; depth += 1) {
    const version = readVersionAt(join(directory, "package.json"));
    if (version) return version;
    const parent = dirname(directory);
    if (parent === directory) break;
    directory = parent;
  }
  throw new Error("Unable to find a versioned package.json for @pcbox/transfer-server");
}

export const TRANSFER_SERVER_VERSION = readPackageVersion();
