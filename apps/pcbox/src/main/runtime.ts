import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { createTransferServer, type TransferServer } from "@pcbox/transfer-server";
import type { App } from "electron";
import { ReadingService } from "./reading/ReadingService";

interface RuntimeConfig {
  readingRoot?: string;
}

export class AppRuntime {
  readonly transfer: TransferServer;
  readonly reading: ReadingService;
  readonly #configPath: string;

  private constructor(transfer: TransferServer, reading: ReadingService, configPath: string) {
    this.transfer = transfer;
    this.reading = reading;
    this.#configPath = configPath;
  }

  static async create(app: App) {
    const dataRoot = app.getPath("userData");
    await mkdir(dataRoot, { recursive: true });
    const configPath = join(dataRoot, "config.json");
    const config = await readFile(configPath, "utf8")
      .then((value) => JSON.parse(value) as RuntimeConfig)
      .catch((): RuntimeConfig => ({}));
    const transfer = createTransferServer({
      storageDir: join(dataRoot, "transfer-inbox"),
      deviceName: "PCbox",
      port: 47_632,
      allowedOrigins: [
        "https://localhost",
        "http://localhost",
        "capacitor://localhost",
        "http://localhost:5173",
        "null",
      ],
    });
    await transfer.start();
    const templateRoot = app.isPackaged
      ? join(process.resourcesPath, "reading-ai-tts")
      : resolve(app.getAppPath(), "../../tools/reading-ai-tts/engine");
    const reading = new ReadingService({
      ...(config.readingRoot ? { configuredRoot: config.readingRoot } : {}),
      templateRoot,
      fallbackManagedRoot: join(dataRoot, "ai-reader-runtime"),
    });
    await reading.syncManagedSource();
    return new AppRuntime(transfer, reading, configPath);
  }

  async setReadingRoot(root: string) {
    this.reading.setRoot(root);
    const config: RuntimeConfig = { readingRoot: root };
    await writeFile(this.#configPath, `${JSON.stringify(config, null, 2)}\n`, "utf8");
  }

  async installManagedReading() {
    const snapshot = await this.reading.installManaged();
    await this.setReadingRoot(snapshot.root);
    return snapshot;
  }

  close() {
    return this.transfer.close();
  }
}
