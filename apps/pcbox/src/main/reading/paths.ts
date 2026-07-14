import { networkInterfaces } from "node:os";
import { basename, isAbsolute, join, normalize } from "node:path";

export const LEGACY_READING_ROOT = "F:\\AI\\reading-ai-tts";
export const MANAGED_READING_ROOT = "F:\\PCboxRuntime\\AIReader";

export function validateReadingRoot(candidate: string): string {
  if (!isAbsolute(candidate)) throw new Error("AI 朗读运行目录必须使用绝对路径。");
  const normalized = normalize(candidate).replace(/[\\/]$/, "");
  if (!normalized || basename(normalized).length === 0) throw new Error("AI 朗读运行目录无效。");
  return normalized;
}

export function requiredReadingPaths(root: string) {
  return {
    version: join(root, "VERSION"),
    marker: join(root, "managed-runtime.json"),
    python: join(root, ".venv", "Scripts", "python.exe"),
    model: join(root, "models", "IndexTTS-2", "config.yaml"),
    start: join(root, "start.ps1"),
    stop: join(root, "stop.ps1"),
    token: join(root, "runtime", "remote-token.txt"),
    remoteState: join(root, "runtime", "remote-state.json"),
    tunnelState: join(root, "runtime", "cloudflared-state.json"),
    startRemote: join(root, "start-remote.ps1"),
    startFixedRemote: join(root, "start-fixed-remote.ps1"),
    stopRemote: join(root, "stop-remote.ps1"),
    configureFixedRemote: join(root, "scripts", "configure-fixed-remote.ps1"),
    fixedHostname: join(root, "runtime", "fixed-tunnel-hostname.txt"),
  };
}

export function firstPrivateIpv4(): string | undefined {
  for (const entries of Object.values(networkInterfaces())) {
    for (const item of entries ?? []) {
      if (item.family !== "IPv4" || item.internal) continue;
      const [a, b] = item.address.split(".").map(Number);
      if (
        a === 10 ||
        (a === 172 && b !== undefined && b >= 16 && b <= 31) ||
        (a === 192 && b === 168)
      )
        return item.address;
    }
  }
  return undefined;
}
