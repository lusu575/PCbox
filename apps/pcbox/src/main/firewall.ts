import { execFile, spawn } from "node:child_process";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const TCP_RULE_NAME = "PCbox LAN Transfer";
const UDP_RULE_NAME = "PCbox LAN Discovery";

export async function ensureLanFirewall(dataRoot: string, executable: string): Promise<boolean> {
  if (process.platform !== "win32") return true;
  const exists = await execFileAsync("powershell.exe", [
    "-NoProfile",
    "-Command",
    `$tcp=Get-NetFirewallRule -DisplayName '${TCP_RULE_NAME}' -ErrorAction SilentlyContinue;$udp=Get-NetFirewallRule -DisplayName '${UDP_RULE_NAME}' -ErrorAction SilentlyContinue;if($tcp -and $udp){exit 0}else{exit 1}`,
  ])
    .then(() => true)
    .catch(() => false);
  if (exists) return true;

  const script = join(dataRoot, "install-lan-firewall.ps1");
  const escapedExecutable = executable.replaceAll("'", "''");
  await writeFile(
    script,
    `$ErrorActionPreference='Stop'\nGet-NetFirewallRule -DisplayName '${TCP_RULE_NAME}','${UDP_RULE_NAME}' -ErrorAction SilentlyContinue | Remove-NetFirewallRule\nNew-NetFirewallRule -DisplayName '${TCP_RULE_NAME}' -Direction Inbound -Action Allow -Profile Private -Protocol TCP -LocalPort 47632 -RemoteAddress LocalSubnet -Program '${escapedExecutable}' | Out-Null\nNew-NetFirewallRule -DisplayName '${UDP_RULE_NAME}' -Direction Inbound -Action Allow -Profile Private -Protocol UDP -LocalPort 47631 -RemoteAddress LocalSubnet -Program '${escapedExecutable}' | Out-Null\n`,
    "utf8",
  );
  const escapedScript = script.replaceAll("'", "''");
  const command = `$p=Start-Process powershell.exe -Verb RunAs -Wait -PassThru -ArgumentList @('-NoProfile','-ExecutionPolicy','Bypass','-File','${escapedScript}'); exit $p.ExitCode`;
  const encoded = Buffer.from(command, "utf16le").toString("base64");
  return await new Promise<boolean>((resolve) => {
    const child = spawn("powershell.exe", ["-NoProfile", "-EncodedCommand", encoded], {
      windowsHide: true,
      stdio: "ignore",
    });
    child.once("error", () => resolve(false));
    child.once("exit", (code) => resolve(code === 0));
  });
}
