const { cpSync, existsSync, mkdirSync } = require("node:fs");
const { join, resolve } = require("node:path");

exports.default = async function afterPack(context) {
  const source = resolve(__dirname, "../../../tools/reading-ai-tts/engine");
  const destination = join(context.appOutDir, "resources", "reading-ai-tts");
  const required = join(source, "scripts", "setup-managed.ps1");
  if (!existsSync(required)) throw new Error(`AI reading template is incomplete: ${required}`);
  mkdirSync(destination, { recursive: true });
  cpSync(source, destination, { recursive: true, force: true });
  const copied = join(destination, "scripts", "setup-managed.ps1");
  if (!existsSync(copied)) throw new Error(`AI reading template copy failed: ${copied}`);
};
