import { join } from "node:path";
import { type TransferItem, TransferItemSchema } from "@pcbox/protocol";
import { z } from "zod";
import { cleanupAtomicJsonTemps, readJsonFile, writeAtomicJson } from "./atomic-json.js";
import { TransferError } from "./errors.js";

export interface DeviceRecord {
  readonly id: string;
  readonly name: string;
  readonly tokenHash: string;
  readonly createdAt: string;
}

const DeviceRecordSchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1).max(120),
  tokenHash: z.string().regex(/^[a-f0-9]{64}$/u),
  createdAt: z.string().datetime(),
});

const ItemsSchema = z.array(TransferItemSchema);
const DevicesSchema = z.array(DeviceRecordSchema);

export class MetadataStore {
  readonly #itemsPath: string;
  readonly #devicesPath: string;
  readonly #items = new Map<string, TransferItem>();
  readonly #devices = new Map<string, DeviceRecord>();
  #initialization: Promise<void> | null = null;
  #writes: Promise<void> = Promise.resolve();

  constructor(storageDir: string) {
    this.#itemsPath = join(storageDir, "metadata", "items.json");
    this.#devicesPath = join(storageDir, "metadata", "devices.json");
  }

  initialize(): Promise<void> {
    this.#initialization ??= this.#load();
    return this.#initialization;
  }

  async #load(): Promise<void> {
    try {
      await Promise.all([
        cleanupAtomicJsonTemps(this.#itemsPath),
        cleanupAtomicJsonTemps(this.#devicesPath),
      ]);
      const [items, devices] = await Promise.all([
        readJsonFile(this.#itemsPath),
        readJsonFile(this.#devicesPath),
      ]);
      for (const item of ItemsSchema.parse(items ?? [])) {
        const normalized: TransferItem = {
          id: item.id,
          kind: item.kind,
          name: item.name,
          contentType: item.contentType,
          sender: item.sender,
          ...(item.textPreview === undefined ? {} : { textPreview: item.textPreview }),
          size: item.size,
          sha256: item.sha256,
          createdAt: item.createdAt,
        };
        this.#items.set(normalized.id, normalized);
      }
      for (const device of DevicesSchema.parse(devices ?? [])) this.#devices.set(device.id, device);
    } catch {
      throw new TransferError(500, "storage_corrupt", "Transfer metadata is invalid or unreadable");
    }
  }

  listItems(): TransferItem[] {
    return [...this.#items.values()].reverse();
  }

  getItem(id: string): TransferItem | undefined {
    return this.#items.get(id);
  }

  findDeviceByHash(tokenHash: string): DeviceRecord | undefined {
    return [...this.#devices.values()].find((device) => device.tokenHash === tokenHash);
  }

  addItem(item: TransferItem): Promise<void> {
    return this.#mutate(async () => {
      this.#items.set(item.id, item);
      try {
        await writeAtomicJson(this.#itemsPath, [...this.#items.values()]);
      } catch (error) {
        this.#items.delete(item.id);
        throw error;
      }
    });
  }

  deleteItem(id: string): Promise<void> {
    return this.#mutate(async () => {
      const item = this.#items.get(id);
      this.#items.delete(id);
      try {
        await writeAtomicJson(this.#itemsPath, [...this.#items.values()]);
      } catch (error) {
        if (item !== undefined) this.#items.set(id, item);
        throw error;
      }
    });
  }

  addDevice(device: DeviceRecord): Promise<void> {
    return this.#mutate(async () => {
      this.#devices.set(device.id, device);
      try {
        await writeAtomicJson(this.#devicesPath, [...this.#devices.values()]);
      } catch (error) {
        this.#devices.delete(device.id);
        throw error;
      }
    });
  }

  #mutate(operation: () => Promise<void>): Promise<void> {
    const result = this.#writes.then(operation, operation);
    this.#writes = result.catch(() => undefined);
    return result;
  }
}
