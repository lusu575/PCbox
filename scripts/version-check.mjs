#!/usr/bin/env node

import { spawnSync } from "node:child_process";
import {
  changelogPath,
  discoverVersionMirrors,
  formatVersion,
  isStrictNextPatch,
  parseVersion,
  readJsonMirror,
  readUtf8,
  relativePath,
  repoRoot,
  versionPath,
} from "./version-lib.mjs";

function fail(message) {
  console.error(`版本校验失败：${message}`);
  process.exitCode = 1;
}

function parseArguments(argv) {
  let base = null;
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === "--base") {
      base = argv[index + 1];
      if (!base) {
        throw new Error("--base 后必须提供 Git 引用");
      }
      index += 1;
    } else if (argument === "--help" || argument === "-h") {
      console.log("用法：node scripts/version-check.mjs [--base <git-ref>]");
      process.exit(0);
    } else {
      throw new Error(`未知参数：${argument}`);
    }
  }
  return { base };
}

function git(args, label) {
  const result = spawnSync("git", args, {
    cwd: repoRoot,
    encoding: "utf8",
    windowsHide: true,
  });
  if (result.status !== 0) {
    const detail = (result.stderr || result.stdout || "未知 Git 错误").trim();
    throw new Error(`${label}：${detail}`);
  }
  return result.stdout;
}

function parseReleaseHeadings(changelog) {
  const releases = [];
  const headingPattern = /^## \[(\d+\.\d+\.\d+)\] - (\d{4}-\d{2}-\d{2})\s*$/gm;
  for (const match of changelog.matchAll(headingPattern)) {
    releases.push({
      value: match[1],
      parsed: parseVersion(match[1], `CHANGELOG 版本 ${match[1]}`),
      date: match[2],
      index: match.index,
      end: match.index + match[0].length,
    });
  }
  return releases;
}

function validCalendarDate(value) {
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

function releaseRelevant(file) {
  return (
    /^(apps|crates|packages|tools)\//.test(file) ||
    new Set([
      "Cargo.lock",
      "Cargo.toml",
      "package.json",
      "pnpm-lock.yaml",
      "pnpm-workspace.yaml",
    ]).has(file)
  );
}

async function main() {
  const { base } = parseArguments(process.argv.slice(2));
  const versionRaw = await readUtf8(versionPath);
  const normalizedVersionRaw = versionRaw.replace(/\r\n/g, "\n");
  const currentValue = normalizedVersionRaw.trim();
  const current = parseVersion(currentValue, "VERSION");

  if (normalizedVersionRaw !== `${currentValue}\n`) {
    fail("VERSION 必须只包含一行版本号并以换行结束，不能有 BOM、空行或注释");
  }

  const changelog = (await readUtf8(changelogPath)).replace(/\r\n/g, "\n");
  if (!/^## \[未发布\]\s*$/m.test(changelog)) {
    fail("CHANGELOG.md 缺少“## [未发布]”部分");
  }

  const releases = parseReleaseHeadings(changelog);
  if (releases.length === 0) {
    fail("CHANGELOG.md 至少要有一个正式版本条目");
  } else {
    if (releases[0].value !== currentValue) {
      fail(`CHANGELOG 最新版本 ${releases[0].value} 与 VERSION ${currentValue} 不一致`);
    }

    const seen = new Set();
    for (let index = 0; index < releases.length; index += 1) {
      const release = releases[index];
      if (seen.has(release.value)) {
        fail(`CHANGELOG 存在重复版本 ${release.value}`);
      }
      seen.add(release.value);
      if (!validCalendarDate(release.date)) {
        fail(`CHANGELOG 版本 ${release.value} 的日期无效：${release.date}`);
      }

      const next = releases[index + 1];
      if (next && !isStrictNextPatch(next.parsed, release.parsed)) {
        fail(
          `CHANGELOG 版本必须严格按补丁号连续：${next.value} 后应为 ${formatVersion({ ...next.parsed, patch: next.parsed.patch + 1 })}，实际为 ${release.value}`,
        );
      }
    }

    if (releases.at(-1).value !== "0.0.1") {
      fail("CHANGELOG 历史必须保留初始版本 0.0.1，不能裁剪或改写版本起点");
    }

    const currentStart = releases[0].end;
    const currentEnd = releases[1]?.index ?? changelog.length;
    const currentBody = changelog.slice(currentStart, currentEnd).replace(/<!--[\s\S]*?-->/g, "");
    if (!/^\s*[-*] .+/m.test(currentBody)) {
      fail(`CHANGELOG 的 ${currentValue} 条目必须至少包含一个实际变更列表项`);
    }
  }

  for (const discovered of await discoverVersionMirrors()) {
    const mirror = await readJsonMirror(discovered);
    if (mirror.version !== null && mirror.version !== currentValue) {
      fail(`${mirror.relative} 的版本 ${mirror.version} 与 VERSION ${currentValue} 不一致`);
    }
  }

  if (base) {
    git(["rev-parse", "--verify", `${base}^{commit}`], `无法解析基线 ${base}`);
    const baseVersionRaw = git(
      ["show", `${base}:VERSION`],
      `基线 ${base} 没有可读取的 VERSION`,
    ).trim();
    const baseVersion = parseVersion(baseVersionRaw, `${base}:VERSION`);
    const changedFiles = git(["diff", "--name-only", base, "--"], `无法比较基线 ${base}`)
      .split(/\r?\n/)
      .filter(Boolean)
      .map((file) => file.replaceAll("\\", "/"));
    const changed = new Set(changedFiles);
    const productChanged = changedFiles.some(releaseRelevant);
    const versionChanged = currentValue !== baseVersionRaw;
    const changelogChanged = changed.has(relativePath(changelogPath));

    if (versionChanged && !isStrictNextPatch(baseVersion, current)) {
      fail(
        `相对 ${base}，VERSION 只能严格增加 0.0.1：${baseVersionRaw} 后应为 ${formatVersion({ ...baseVersion, patch: baseVersion.patch + 1 })}，实际为 ${currentValue}`,
      );
    }
    if (versionChanged && !changelogChanged) {
      fail("VERSION 已变化，但 CHANGELOG.md 没有随本次变更更新");
    }
    if (productChanged && !versionChanged) {
      fail("产品代码/清单已变化，但 VERSION 未严格增加 0.0.1");
    }
    if (productChanged && !changelogChanged) {
      fail("产品代码/清单已变化，但 CHANGELOG.md 未更新");
    }
  }

  if (process.exitCode) {
    return;
  }
  console.log(`版本校验通过：${currentValue}${base ? `（基线 ${base}）` : ""}`);
}

main().catch((error) => {
  fail(error.message);
});
