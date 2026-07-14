#!/usr/bin/env node

import { writeFile } from "node:fs/promises";
import {
  changelogPath,
  discoverVersionMirrors,
  formatVersion,
  nextPatch,
  parseVersion,
  readJsonMirror,
  readUtf8,
  updateJsonMirror,
  versionPath,
} from "./version-lib.mjs";

function parseArguments(argv) {
  let summary = null;
  let dryRun = false;
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === "--summary") {
      summary = argv[index + 1];
      if (!summary) {
        throw new Error("--summary 后必须提供本次交付摘要");
      }
      index += 1;
    } else if (argument === "--dry-run") {
      dryRun = true;
    } else if (argument === "--help" || argument === "-h") {
      console.log('用法：node scripts/version-bump.mjs --summary "本次交付摘要" [--dry-run]');
      process.exit(0);
    } else {
      throw new Error(`未知参数：${argument}`);
    }
  }

  const normalizedSummary = summary?.replace(/\s+/g, " ").trim();
  if (!normalizedSummary) {
    throw new Error("必须使用 --summary 提供非空交付摘要");
  }
  if (normalizedSummary.length > 200) {
    throw new Error("交付摘要不能超过 200 个字符；详细内容应补充到 CHANGELOG 条目中");
  }
  return { dryRun, summary: normalizedSummary };
}

function localDate() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function updateChangelog(source, nextVersion, summary) {
  const normalized = source.replace(/\r\n/g, "\n");
  const unreleased = /^## \[未发布\]\s*$/m.exec(normalized);
  if (!unreleased) {
    throw new Error("CHANGELOG.md 缺少“## [未发布]”部分");
  }

  const bodyStart = unreleased.index + unreleased[0].length;
  const nextReleasePattern = /^## \[\d+\.\d+\.\d+\] - \d{4}-\d{2}-\d{2}\s*$/gm;
  nextReleasePattern.lastIndex = bodyStart;
  const nextRelease = nextReleasePattern.exec(normalized);
  if (!nextRelease) {
    throw new Error("CHANGELOG.md 缺少已有正式版本，不能确定插入位置");
  }

  const pending = normalized
    .slice(bodyStart, nextRelease.index)
    .replace(/<!--[\s\S]*?-->/g, "")
    .trim();
  const prefix = normalized.slice(0, unreleased.index);
  const history = normalized.slice(nextRelease.index).trimStart();
  const pendingSection = pending ? `\n${pending}\n` : "";

  return (
    `${prefix}## [未发布]\n\n` +
    "<!-- 在此记录尚未发布的变化；发布脚本会保留本节并新增正式版本条目。 -->\n\n" +
    `## [${nextVersion}] - ${localDate()}\n\n` +
    `### 变更\n\n- ${summary}\n` +
    pendingSection +
    `\n${history.replace(/\s+$/, "")}\n`
  );
}

async function main() {
  const { dryRun, summary } = parseArguments(process.argv.slice(2));
  const currentValue = (await readUtf8(versionPath)).trim();
  const changelog = await readUtf8(changelogPath);
  const latestRelease = /^## \[(\d+\.\d+\.\d+)\] - \d{4}-\d{2}-\d{2}\s*$/m.exec(changelog)?.[1];
  if (latestRelease !== currentValue) {
    throw new Error(
      `当前 CHANGELOG 最新版本 ${latestRelease ?? "不存在"} 与 VERSION ${currentValue} 不一致，请先运行 version-check 修复`,
    );
  }
  const nextValue = formatVersion(nextPatch(parseVersion(currentValue, "VERSION")));
  const nextChangelog = updateChangelog(changelog, nextValue, summary);

  const mirrorWrites = [];
  for (const discovered of await discoverVersionMirrors()) {
    const mirror = await readJsonMirror(discovered);
    if (mirror.version !== null) {
      if (mirror.version !== currentValue) {
        throw new Error(
          `${mirror.relative} 的版本 ${mirror.version} 与 VERSION ${currentValue} 不一致，请先修复漂移`,
        );
      }
      mirrorWrites.push({
        filePath: mirror.filePath,
        relative: mirror.relative,
        content: updateJsonMirror(mirror, nextValue),
      });
    }
  }

  console.log(`${dryRun ? "将" : "正在"}把应用版本从 ${currentValue} 严格递增到 ${nextValue}`);
  console.log(`CHANGELOG 摘要：${summary}`);
  for (const mirror of mirrorWrites) {
    console.log(`${dryRun ? "将同步" : "同步"}版本镜像：${mirror.relative}`);
  }

  if (dryRun) {
    console.log("dry-run 完成，未修改文件。");
    return;
  }

  await writeFile(versionPath, `${nextValue}\n`, "utf8");
  await writeFile(changelogPath, nextChangelog, "utf8");
  for (const mirror of mirrorWrites) {
    await writeFile(mirror.filePath, mirror.content, "utf8");
  }

  console.log(
    `版本已更新为 ${nextValue}。请检查变更、补充 CHANGELOG，并运行 node scripts/version-check.mjs。`,
  );
}

main().catch((error) => {
  console.error(`版本递增失败：${error.message}`);
  process.exitCode = 1;
});
