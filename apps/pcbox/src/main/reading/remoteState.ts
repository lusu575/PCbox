export interface ReadingRemoteView {
  mode: "temporary" | "fixed";
  baseUrl: string;
  verified: boolean;
  audioVerified: boolean;
}

export interface ReadingRemoteInspection {
  remote?: ReadingRemoteView | undefined;
  issue?: string | undefined;
}

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function positivePid(value: unknown): number | undefined {
  return Number.isSafeInteger(value) && Number(value) > 0 ? Number(value) : undefined;
}

export function isProcessAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

export function inspectReadingRemoteState(
  remoteValue: unknown,
  ownershipValue: unknown,
  pidIsAlive: (pid: number) => boolean = isProcessAlive,
): ReadingRemoteInspection {
  if (remoteValue === undefined && ownershipValue === undefined) return {};
  if (!isRecord(remoteValue) || !isRecord(ownershipValue)) {
    return { issue: "外网通道状态不完整，请重新启动临时外网。" };
  }

  const mode = remoteValue.mode;
  const remotePid = positivePid(remoteValue.pid);
  const ownerPid = positivePid(ownershipValue.pid);
  if ((mode !== "temporary" && mode !== "fixed") || !remotePid || remotePid !== ownerPid) {
    return { issue: "外网通道状态已失效，请重新启动临时外网。" };
  }

  let baseUrl: URL;
  try {
    baseUrl = new URL(String(remoteValue.baseUrl ?? ""));
  } catch {
    return { issue: "外网地址无效，请重新启动临时外网。" };
  }
  if (
    baseUrl.protocol !== "https:" ||
    baseUrl.username ||
    baseUrl.password ||
    baseUrl.pathname !== "/" ||
    baseUrl.search ||
    baseUrl.hash ||
    (mode === "temporary" && !baseUrl.hostname.endsWith(".trycloudflare.com"))
  ) {
    return { issue: "外网地址未通过安全校验，请重新启动临时外网。" };
  }

  if (!pidIsAlive(remotePid)) {
    return {
      issue: "临时外网进程已经结束，旧链接已失效。请点击“重新生成临时外网”。",
    };
  }

  const audioVerified = remoteValue.audioVerified === true;
  const verified = remoteValue.verified === true && audioVerified;
  return {
    remote: {
      mode,
      baseUrl: baseUrl.origin,
      verified,
      audioVerified,
    },
    ...(verified ? {} : { issue: "当前链接尚未通过真实音频验证，请重新生成临时外网。" }),
  };
}
