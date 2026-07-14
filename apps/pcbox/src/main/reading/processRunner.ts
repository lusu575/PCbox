import { spawn } from "node:child_process";

interface RunOptions {
  cwd: string;
  waitForExit: boolean;
  onLine: (line: string) => void;
  args?: string[];
  env?: NodeJS.ProcessEnv;
}

export function runPowerShellScript(script: string, options: RunOptions): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(
      "powershell.exe",
      [
        "-NoLogo",
        "-NoProfile",
        "-ExecutionPolicy",
        "Bypass",
        "-File",
        script,
        ...(options.args ?? []),
      ],
      {
        cwd: options.cwd,
        windowsHide: true,
        stdio: ["ignore", "pipe", "pipe"],
        env: { ...process.env, ...options.env },
      },
    );
    const listen = (chunk: Buffer) => {
      for (const line of chunk.toString("utf8").split(/\r?\n/))
        if (line.trim()) options.onLine(line.trim());
    };
    child.stdout.on("data", listen);
    child.stderr.on("data", listen);
    child.once("error", reject);
    child.once("spawn", () => {
      if (!options.waitForExit) resolve();
    });
    child.once("exit", (code) => {
      if (!options.waitForExit) return;
      if (code === 0) resolve();
      else reject(new Error(`脚本执行失败（退出码 ${code ?? "未知"}）。`));
    });
  });
}
