import { existsSync } from "node:fs";
import { cp, readFile } from "node:fs/promises";
import { join } from "node:path";
import type { ReadingSnapshot, ReadingVoice } from "../../shared/readingTypes";
import {
  firstPrivateIpv4,
  LEGACY_READING_ROOT,
  MANAGED_READING_ROOT,
  requiredReadingPaths,
  validateReadingRoot,
} from "./paths";
import { runPowerShellScript } from "./processRunner";
import { inspectReadingRemoteState } from "./remoteState";
import { healthSchema, voicesSchema } from "./schemas";

interface ReadingServiceOptions {
  configuredRoot?: string;
  templateRoot: string;
  fallbackManagedRoot: string;
}

export class ReadingService {
  readonly #logs: string[] = [];
  readonly #templateRoot: string;
  readonly #managedRoot: string;
  #root: string;
  #migrating = false;

  constructor(options: ReadingServiceOptions) {
    this.#templateRoot = validateReadingRoot(options.templateRoot);
    this.#managedRoot = validateReadingRoot(
      existsSync("F:\\") ? MANAGED_READING_ROOT : options.fallbackManagedRoot,
    );
    const configured = options.configuredRoot
      ? validateReadingRoot(options.configuredRoot)
      : undefined;
    this.#root = existsSync(requiredReadingPaths(this.#managedRoot).marker)
      ? this.#managedRoot
      : (configured ?? this.#managedRoot);
  }

  get root() {
    return this.#root;
  }

  setRoot(root: string) {
    this.#root = validateReadingRoot(root);
  }

  async syncManagedSource(): Promise<void> {
    if (!existsSync(requiredReadingPaths(this.#managedRoot).marker)) return;
    await cp(this.#templateRoot, this.#managedRoot, { recursive: true, force: true });
    this.#root = this.#managedRoot;
  }

  async installManaged(): Promise<ReadingSnapshot> {
    if (this.#migrating) throw new Error("AI 朗读正在迁移，请稍候。");
    this.#migrating = true;
    this.#log("开始迁移 reading-ai-tts 1.3.4 到 PCbox 专属运行目录。");
    try {
      const script = join(this.#templateRoot, "scripts", "setup-managed.ps1");
      if (!existsSync(script)) throw new Error("安装包缺少 AI 朗读迁移脚本。");
      await runPowerShellScript(script, {
        cwd: this.#templateRoot,
        waitForExit: true,
        args: [
          "-TemplateRoot",
          this.#templateRoot,
          "-LegacyRoot",
          LEGACY_READING_ROOT,
          "-TargetRoot",
          this.#managedRoot,
        ],
        onLine: (line) => this.#log(line),
      });
      this.#root = this.#managedRoot;
      this.#log("PCbox 已完成 AI 朗读接管。");
      return this.snapshot();
    } finally {
      this.#migrating = false;
    }
  }

  async snapshot(): Promise<ReadingSnapshot> {
    const paths = requiredReadingPaths(this.#root);
    const managed = existsSync(paths.marker);
    const configured =
      managed &&
      [paths.start, paths.stop, paths.version, paths.python, paths.model].every(existsSync);
    const base: ReadingSnapshot = {
      root: this.#root,
      managed,
      migrating: this.#migrating,
      legacyDetected: existsSync(join(LEGACY_READING_ROOT, "VERSION")),
      configured,
      voices: [],
      recentLogs: [...this.#logs],
      fixedRemoteConfigured: existsSync(paths.fixedHostname),
    };
    if (!configured)
      return {
        ...base,
        error: this.#migrating
          ? undefined
          : "尚未迁移。请点击“迁移到 PCbox”，完成后旧应用将不再是运行依赖。",
      };
    try {
      const [sourceVersion, health, voices, remoteInspection] = await Promise.all([
        readFile(paths.version, "utf8").then((value) => value.trim()),
        this.#request("/health").then((value) => healthSchema.parse(value)),
        this.#request("/api/voices").then((value) => voicesSchema.parse(value)),
        this.#readRemoteState(),
      ]);
      const ip = firstPrivateIpv4();
      const legadoUrl = ip
        ? `http://${ip}:7865/legado/tts?stream=1&text={{java.encodeURI(speakText)}}`
        : undefined;
      return {
        ...base,
        sourceVersion,
        health,
        voices: voices.voices,
        legadoUrl,
        remote: remoteInspection.remote,
        remoteIssue: remoteInspection.issue,
      };
    } catch (error) {
      const sourceVersion = await readFile(paths.version, "utf8").then((value) => value.trim());
      return {
        ...base,
        sourceVersion,
        error: error instanceof Error ? error.message : "朗读服务不可用。",
      };
    }
  }

  async start() {
    const path = requiredReadingPaths(this.#root).start;
    this.#assertManagedScript(path);
    this.#log("正在启动 PCbox AI 朗读服务…");
    await runPowerShellScript(path, {
      cwd: this.#root,
      waitForExit: false,
      onLine: (line) => this.#log(line),
    });
  }

  async stop() {
    const path = requiredReadingPaths(this.#root).stop;
    this.#assertManagedScript(path);
    this.#log("正在停止 PCbox AI 朗读服务…");
    await runPowerShellScript(path, {
      cwd: this.#root,
      waitForExit: true,
      onLine: (line) => this.#log(line),
    });
  }

  setSpeed(speed: number) {
    if (speed < 0.75 || speed > 1.35) throw new Error("语速必须在 0.75x 到 1.35x 之间。");
    return this.#request("/api/settings", "POST", { speed });
  }
  selectVoice(voice: ReadingVoice) {
    return this.#request("/api/voices/select", "POST", { id: voice.id });
  }
  clearCache() {
    return this.#request("/api/cache/clear", "POST", {});
  }

  async startRemote(mode: "temporary" | "fixed") {
    const paths = requiredReadingPaths(this.#root);
    const script = mode === "fixed" ? paths.startFixedRemote : paths.startRemote;
    this.#assertManagedScript(script);
    await runPowerShellScript(script, {
      cwd: this.#root,
      waitForExit: true,
      onLine: (line) => this.#log(line),
    });
  }

  async stopRemote() {
    const script = requiredReadingPaths(this.#root).stopRemote;
    this.#assertManagedScript(script);
    await runPowerShellScript(script, {
      cwd: this.#root,
      waitForExit: true,
      onLine: (line) => this.#log(line),
    });
  }

  async configureFixedRemote(hostname: string, token: string) {
    const script = requiredReadingPaths(this.#root).configureFixedRemote;
    this.#assertManagedScript(script);
    await runPowerShellScript(script, {
      cwd: this.#root,
      waitForExit: true,
      args: ["-Hostname", hostname],
      env: { PCBOX_TUNNEL_TOKEN: token },
      onLine: (line) => this.#log(line),
    });
  }

  async legadoConfig(): Promise<string> {
    const inspection = await this.#readRemoteState();
    const state = inspection.remote;
    if (!state?.verified) throw new Error(inspection.issue ?? "请先启动并验证外网通道。");
    const token = await readFile(requiredReadingPaths(this.#root).token, "utf8").then((value) =>
      value.trim(),
    );
    const now = Date.now();
    return JSON.stringify({
      concurrentRate: "0",
      contentType: "audio/wav",
      enabledCookieJar: false,
      header: JSON.stringify({ Authorization: `Bearer ${token}` }),
      id: now,
      lastUpdateTime: now,
      loginCheckJs: "",
      loginUi: "",
      loginUrl: "",
      name: `PCbox-AI朗读-${state.mode === "fixed" ? "固定外网" : "临时外网"}`,
      url: `${state.baseUrl}/legado/tts?stream=1&text={{java.encodeURI(speakText)}}`,
    });
  }

  async #request(path: string, method = "GET", body?: object): Promise<unknown> {
    const token = await readFile(requiredReadingPaths(this.#root).token, "utf8")
      .then((v) => v.trim())
      .catch(() => "");
    const response = await fetch(`http://127.0.0.1:7865${path}`, {
      method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(path === "/health" ? 3_000 : 180_000),
    });
    if (!response.ok) throw new Error(`朗读服务返回 ${response.status}。`);
    return response.json();
  }

  async #readRemoteState() {
    const paths = requiredReadingPaths(this.#root);
    const [remoteValue, ownershipValue] = await Promise.all([
      readFile(paths.remoteState, "utf8")
        .then(JSON.parse)
        .catch(() => undefined),
      readFile(paths.tunnelState, "utf8")
        .then(JSON.parse)
        .catch(() => undefined),
    ]);
    return inspectReadingRemoteState(remoteValue, ownershipValue);
  }

  #assertManagedScript(path: string) {
    if (!existsSync(requiredReadingPaths(this.#root).marker))
      throw new Error("必须先把 AI 朗读迁移到 PCbox。 ");
    if (!existsSync(path) || !path.startsWith(join(this.#root, "")))
      throw new Error("朗读运行脚本不存在。");
  }

  #log(line: string) {
    this.#logs.unshift(`[${new Date().toLocaleTimeString("zh-CN")}] ${line}`);
    this.#logs.splice(80);
  }
}
