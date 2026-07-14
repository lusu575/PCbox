import { isIP } from "node:net";
import { networkInterfaces } from "node:os";

function isPrivateIpv4(host: string): boolean {
  const parts = host.split(".").map(Number);
  const [first, second] = parts;
  if (parts.length !== 4 || first === undefined || second === undefined) return false;
  return (
    first === 127 ||
    first === 10 ||
    (first === 172 && second >= 16 && second <= 31) ||
    (first === 192 && second === 168) ||
    (first === 169 && second === 254)
  );
}

function isPrivateIpv6(host: string): boolean {
  const normalized = host.toLowerCase().split("%", 1)[0] ?? "";
  return (
    normalized === "::1" ||
    normalized.startsWith("fc") ||
    normalized.startsWith("fd") ||
    /^fe[89ab]/u.test(normalized)
  );
}

export function assertPrivateHost(host: string): void {
  const family = isIP(host.split("%", 1)[0] ?? host);
  const allowed = family === 4 ? isPrivateIpv4(host) : family === 6 && isPrivateIpv6(host);
  if (!allowed) {
    throw new TypeError("host must be a loopback, RFC1918, link-local, or ULA IP literal");
  }
}

export function defaultPrivateHost(): string {
  const candidates: Array<{ address: string; score: number }> = [];
  for (const [name, entries] of Object.entries(networkInterfaces())) {
    for (const entry of entries ?? []) {
      if (entry.family === "IPv4" && !entry.internal && isPrivateIpv4(entry.address)) {
        const virtual =
          /virtual|vethernet|hyper-v|wsl|vmware|virtualbox|docker|tailscale|zerotier|vpn|tap|tun/iu.test(
            name,
          );
        const physical = /wi-?fi|wlan|ethernet|以太网|无线/iu.test(name);
        const linkLocal = entry.address.startsWith("169.254.");
        candidates.push({
          address: entry.address,
          score: (virtual ? 100 : 0) + (linkLocal ? 50 : 0) - (physical ? 10 : 0),
        });
      }
    }
  }
  candidates.sort(
    (left, right) => left.score - right.score || left.address.localeCompare(right.address),
  );
  return candidates[0]?.address ?? "127.0.0.1";
}

export function baseUrl(host: string, port: number): string {
  const urlHost = host.replace("%", "%25");
  return `http://${isIP(host.split("%", 1)[0] ?? host) === 6 ? `[${urlHost}]` : urlHost}:${port}`;
}
