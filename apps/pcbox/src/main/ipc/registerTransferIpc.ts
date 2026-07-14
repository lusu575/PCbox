import { copyFile, readFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { dialog, ipcMain } from "electron";
import type { AppRuntime } from "../runtime";

export function registerTransferIpc(runtime: AppRuntime) {
  ipcMain.handle("transfer:bootstrap", () => ({
    address: runtime.transfer.addressInfo,
    pairing: runtime.transfer.getPairingSnapshot(),
  }));
  ipcMain.handle("transfer:pairing", () => runtime.transfer.getPairingSnapshot());
  ipcMain.handle("transfer:list", () => runtime.transfer.listItems());
  ipcMain.handle("transfer:add-text", (_event, text: string) => runtime.transfer.addText(text));
  ipcMain.handle("transfer:remove", (_event, id: string) => runtime.transfer.deleteItem(id));
  ipcMain.handle("transfer:load", async (_event, id: string) => {
    const path = await runtime.transfer.getContentPath(id);
    return readFile(path);
  });
  ipcMain.handle("transfer:preview-url", async (_event, id: string) => {
    const ticket = await runtime.transfer.createPreviewTicket(id);
    return ticket.url;
  });
  ipcMain.handle("transfer:choose-files", async () => {
    const result = await dialog.showOpenDialog({
      title: "选择要发送到手机box的文件",
      properties: ["openFile", "multiSelections", "dontAddToRecent"],
    });
    if (result.canceled) return [];
    return Promise.all(result.filePaths.map((path) => runtime.transfer.ingestFilePath(path)));
  });
  ipcMain.handle("transfer:save", async (_event, id: string) => {
    const item = (await runtime.transfer.listItems()).find((candidate) => candidate.id === id);
    if (!item) throw new Error("互传记录不存在。");
    const source = await runtime.transfer.getContentPath(id);
    const result = await dialog.showSaveDialog({
      title: "保存收到的文件",
      defaultPath: join(process.env.USERPROFILE ?? "", basename(item.name)),
    });
    if (result.canceled || !result.filePath) return false;
    await copyFile(source, result.filePath);
    return true;
  });
}
