import { contextBridge, ipcRenderer } from "electron";
import type { DesktopApi } from "../shared/desktopApi";

const api: DesktopApi = {
  app: {
    getVersion: () => ipcRenderer.invoke("app:version"),
  },
  transfer: {
    bootstrap: () => ipcRenderer.invoke("transfer:bootstrap"),
    refreshPairing: () => ipcRenderer.invoke("transfer:pairing"),
    list: () => ipcRenderer.invoke("transfer:list"),
    addText: (text) => ipcRenderer.invoke("transfer:add-text", text),
    chooseFiles: () => ipcRenderer.invoke("transfer:choose-files"),
    remove: (id) => ipcRenderer.invoke("transfer:remove", id),
    save: (id) => ipcRenderer.invoke("transfer:save", id),
    load: (id) => ipcRenderer.invoke("transfer:load", id),
    previewUrl: (id) => ipcRenderer.invoke("transfer:preview-url", id),
  },
  reading: {
    snapshot: () => ipcRenderer.invoke("reading:snapshot"),
    installManaged: () => ipcRenderer.invoke("reading:install-managed"),
    start: () => ipcRenderer.invoke("reading:start"),
    stop: () => ipcRenderer.invoke("reading:stop"),
    setSpeed: (speed) => ipcRenderer.invoke("reading:set-speed", speed),
    selectVoice: (voice) => ipcRenderer.invoke("reading:select-voice", voice),
    clearCache: () => ipcRenderer.invoke("reading:clear-cache"),
    startRemote: (mode) => ipcRenderer.invoke("reading:start-remote", mode),
    stopRemote: () => ipcRenderer.invoke("reading:stop-remote"),
    configureFixedRemote: (hostname, token) =>
      ipcRenderer.invoke("reading:configure-fixed-remote", hostname, token),
    legadoUrl: () => ipcRenderer.invoke("reading:legado-url"),
    copyLegadoUrl: () => ipcRenderer.invoke("reading:copy-legado-url"),
  },
};

contextBridge.exposeInMainWorld("pcbox", api);
