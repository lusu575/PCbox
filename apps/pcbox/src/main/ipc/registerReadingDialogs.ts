import { dialog, ipcMain } from "electron";
import type { AppRuntime } from "../runtime";

export function registerReadingDialogs(runtime: AppRuntime) {
  ipcMain.handle("reading:choose-root", async () => {
    const result = await dialog.showOpenDialog({
      title: "选择 AI朗读引擎运行目录",
      defaultPath: runtime.reading.root,
      properties: ["openDirectory", "dontAddToRecent"],
    });
    const root = result.filePaths[0];
    if (!result.canceled && root) await runtime.setReadingRoot(root);
    return runtime.reading.snapshot();
  });
}
