import { clipboard, ipcMain } from "electron";
import type { AppRuntime } from "../runtime";

export function registerAppIpc(runtime: AppRuntime, version: string) {
  ipcMain.handle("app:version", () => version);
  ipcMain.handle("reading:snapshot", () => runtime.reading.snapshot());
  ipcMain.handle("reading:install-managed", () => runtime.installManagedReading());
  ipcMain.handle("reading:start", () => runtime.reading.start());
  ipcMain.handle("reading:stop", () => runtime.reading.stop());
  ipcMain.handle("reading:set-speed", (_event, speed: number) => runtime.reading.setSpeed(speed));
  ipcMain.handle("reading:select-voice", (_event, voice) => runtime.reading.selectVoice(voice));
  ipcMain.handle("reading:clear-cache", () => runtime.reading.clearCache());
  ipcMain.handle("reading:start-remote", (_event, mode: "temporary" | "fixed") => {
    if (mode !== "temporary" && mode !== "fixed") throw new Error("外网模式无效。");
    return runtime.reading.startRemote(mode);
  });
  ipcMain.handle("reading:stop-remote", () => runtime.reading.stopRemote());
  ipcMain.handle("reading:configure-fixed-remote", (_event, hostname: string, token: string) =>
    runtime.reading.configureFixedRemote(hostname, token),
  );
  ipcMain.handle("reading:legado-url", () => runtime.reading.legadoUrl());
  ipcMain.handle("reading:copy-legado-url", async () => {
    clipboard.writeText(await runtime.reading.legadoUrl());
  });
}
