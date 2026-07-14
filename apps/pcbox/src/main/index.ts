import { app, BrowserWindow } from "electron";
import { ensureLanFirewall } from "./firewall";
import { registerIpc } from "./ipc";
import { AppRuntime } from "./runtime";
import { createMainWindow } from "./window";

let runtime: AppRuntime | undefined;

function isSmokeTest() {
  return (
    app.commandLine.hasSwitch("smoke-test") ||
    process.env.PCBOX_SMOKE_TEST === "1" ||
    process.argv.includes("--smoke-test")
  );
}

app.setAppUserModelId("com.pcbox.desktop");
app
  .whenReady()
  .then(async () => {
    runtime = await AppRuntime.create(app);
    registerIpc(runtime, app.getVersion());
    if (isSmokeTest()) {
      const address = runtime.transfer.addressInfo;
      if (!address) throw new Error("Transfer server did not publish an address.");
      const response = await fetch(`${address.baseUrl}/v1/health`, {
        signal: AbortSignal.timeout(5_000),
      });
      if (!response.ok) throw new Error(`Transfer health check failed with ${response.status}.`);
      const smokeWindow = createMainWindow(false);
      await new Promise<void>((resolve, reject) => {
        smokeWindow.webContents.once("did-finish-load", () => resolve());
        smokeWindow.webContents.once("did-fail-load", (_event, code, description) =>
          reject(new Error(`Renderer failed to load (${code}): ${description}`)),
        );
      });
      const renderer = (await smokeWindow.webContents.executeJavaScript(`(() => {
        const image = document.querySelector('.brand-mark img');
        return {
          bodyText: document.body.innerText,
          brandLoaded: image instanceof HTMLImageElement && image.complete && image.naturalWidth > 0,
          apiReady: typeof window.pcbox?.reading?.copyLegadoConfig === 'function'
        };
      })()`)) as { bodyText: string; brandLoaded: boolean; apiReady: boolean };
      if (!renderer.brandLoaded) throw new Error("Packaged brand icon did not load.");
      if (!renderer.apiReady) throw new Error("Packaged preload API is unavailable.");
      if (!renderer.bodyText.includes("打开盒子"))
        throw new Error("Packaged dashboard content is missing.");
      smokeWindow.destroy();
      await runtime.close();
      app.exit(0);
      return;
    }
    createMainWindow();
    if (app.isPackaged) {
      void ensureLanFirewall(app.getPath("userData"), process.execPath).then((ready) => {
        if (!ready) console.warn("PCbox LAN firewall rule was not installed.");
      });
    }
    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
    });
  })
  .catch((error: unknown) => {
    console.error("PCbox startup failed", error);
    if (isSmokeTest()) process.exit(1);
    else app.exit(1);
  });

app.on("window-all-closed", () => app.quit());
app.on("before-quit", () => {
  if (runtime) void runtime.close();
});
