import { access, readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const versionPath = path.join(repoRoot, "VERSION");
export const changelogPath = path.join(repoRoot, "CHANGELOG.md");

const VERSION_PATTERN = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const SKIPPED_DIRECTORIES = new Set([
  ".git",
  ".gradle",
  ".turbo",
  ".venv",
  "build",
  "dist",
  "node_modules",
  "out",
  "target",
]);

export function parseVersion(value, label = "版本") {
  const match = VERSION_PATTERN.exec(value);
  if (!match) {
    throw new Error(
      `${label} 必须是无前缀的 SemVer（例如 0.0.1），实际为：${JSON.stringify(value)}`,
    );
  }

  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
  };
}

export function formatVersion(version) {
  return `${version.major}.${version.minor}.${version.patch}`;
}

export function nextPatch(version) {
  return { ...version, patch: version.patch + 1 };
}

export function androidVersionCode(version) {
  return version.major * 1_000_000 + version.minor * 1_000 + version.patch;
}

export function isStrictNextPatch(previous, current) {
  return (
    current.major === previous.major &&
    current.minor === previous.minor &&
    current.patch === previous.patch + 1
  );
}

export async function exists(filePath) {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

export async function readUtf8(filePath) {
  return readFile(filePath, "utf8");
}

async function walk(directory) {
  if (!(await exists(directory))) {
    return [];
  }

  const result = [];
  const entries = await readdir(directory, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isDirectory() && SKIPPED_DIRECTORIES.has(entry.name)) {
      continue;
    }

    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      result.push(...(await walk(entryPath)));
    } else if (entry.isFile()) {
      result.push(entryPath);
    }
  }
  return result;
}

export function relativePath(filePath) {
  return path.relative(repoRoot, filePath).split(path.sep).join("/");
}

export async function discoverVersionMirrors() {
  const candidates = [];
  const rootPackage = path.join(repoRoot, "package.json");
  if (await exists(rootPackage)) {
    candidates.push(rootPackage);
  }

  const workspaceFiles = [
    ...(await walk(path.join(repoRoot, "apps"))),
    ...(await walk(path.join(repoRoot, "packages"))),
  ];
  for (const filePath of workspaceFiles) {
    const baseName = path.basename(filePath);
    if (baseName === "package.json" || baseName === "tauri.conf.json") {
      candidates.push(filePath);
    }
  }

  const androidGradle = path.join(repoRoot, "apps", "mobile-box", "android", "app", "build.gradle");
  if (await exists(androidGradle)) {
    candidates.push(androidGradle);
  }

  return [...new Set(candidates)].sort().map((filePath) => ({
    filePath,
    relative: relativePath(filePath),
    kind: path.basename(filePath) === "build.gradle" ? "android-gradle" : "json",
  }));
}

export async function readJsonMirror(mirror) {
  const source = await readUtf8(mirror.filePath);
  if (mirror.kind === "android-gradle") {
    const version = /^\s*versionName\s+["'](\d+\.\d+\.\d+)["']\s*$/m.exec(source)?.[1];
    const codeRaw = /^\s*versionCode\s+(\d+)\s*$/m.exec(source)?.[1];
    if (!version || !codeRaw) {
      throw new Error(`${mirror.relative} 缺少可识别的 versionName/versionCode`);
    }
    const expectedCode = androidVersionCode(
      parseVersion(version, `${mirror.relative} versionName`),
    );
    if (Number(codeRaw) !== expectedCode) {
      throw new Error(`${mirror.relative} 的 versionCode ${codeRaw} 应为 ${expectedCode}`);
    }
    return { ...mirror, source, version };
  }
  let parsed;
  try {
    parsed = JSON.parse(source);
  } catch (error) {
    throw new Error(`${mirror.relative} 不是有效 JSON：${error.message}`);
  }

  if (parsed.version === undefined) {
    return { ...mirror, source, version: null };
  }
  if (typeof parsed.version !== "string") {
    throw new Error(`${mirror.relative} 的 version 必须是字符串`);
  }
  parseVersion(parsed.version, `${mirror.relative} version`);
  return { ...mirror, source, version: parsed.version };
}

export function updateJsonMirror(mirror, nextVersion) {
  if (mirror.version === null) {
    return mirror.source;
  }

  if (mirror.kind === "android-gradle") {
    const nextCode = androidVersionCode(parseVersion(nextVersion));
    return mirror.source
      .replace(/^(\s*versionName\s+)["']\d+\.\d+\.\d+["']\s*$/m, `$1"${nextVersion}"`)
      .replace(/^(\s*versionCode\s+)\d+\s*$/m, `$1${nextCode}`);
  }

  const escaped = mirror.version.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`("version"\\s*:\\s*")${escaped}(")`);
  if (!pattern.test(mirror.source)) {
    throw new Error(`无法在 ${mirror.relative} 中定位 version 字段`);
  }
  return mirror.source.replace(pattern, `$1${nextVersion}$2`);
}
