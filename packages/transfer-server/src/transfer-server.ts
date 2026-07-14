import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import {
  API_PATHS,
  type PairingSnapshot,
  type PreviewTicket,
  type TransferItem,
  type TransferServerAddress,
} from "@pcbox/protocol";
import { DiscoveryBroadcaster, loadOrCreateServerId } from "./discovery.js";
import { TransferError } from "./errors.js";
import { baseUrl } from "./network.js";
import { type NormalizedOptions, normalizeOptions, type TransferServerOptions } from "./options.js";
import { PairingManager } from "./pairing.js";
import { PreviewTicketStore } from "./preview-tickets.js";
import { handleRequest } from "./router.js";
import { TransferRepository } from "./transfer-repository.js";

export class TransferServer {
  readonly options: NormalizedOptions;
  readonly #repository: TransferRepository;
  readonly #pairing: PairingManager;
  readonly #tickets: PreviewTicketStore;
  #server: Server | null = null;
  #address: TransferServerAddress | null = null;
  #starting: Promise<TransferServerAddress> | null = null;
  #discovery: DiscoveryBroadcaster | null = null;

  constructor(options: TransferServerOptions) {
    this.options = normalizeOptions(options);
    this.#repository = new TransferRepository(
      this.options.storageDir,
      this.options.maxTextBytes,
      this.options.maxFileBytes,
    );
    this.#pairing = new PairingManager(
      this.#repository.metadata,
      this.options.deviceName,
      this.options.pairingCodeTtlMs,
    );
    this.#tickets = new PreviewTicketStore(this.options.previewTicketTtlMs);
  }

  get localToken(): string {
    return this.#pairing.localToken;
  }

  get addressInfo(): TransferServerAddress | null {
    return this.#address;
  }

  start(): Promise<TransferServerAddress> {
    if (this.#address !== null) return Promise.resolve(this.#address);
    this.#starting ??= this.#start().finally(() => {
      this.#starting = null;
    });
    return this.#starting;
  }

  async #start(): Promise<TransferServerAddress> {
    await this.#repository.initialize();
    const server = createServer((request, response) => {
      void handleRequest(request, response, {
        options: this.options,
        repository: this.#repository,
        pairing: this.#pairing,
        tickets: this.#tickets,
        createPreviewTicket: async (itemId) => await this.createPreviewTicket(itemId),
        discoveryAdvertisement: () => {
          if (!this.#discovery) throw new Error("Discovery service is not ready");
          return this.#discovery.advertisement();
        },
      });
    });
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(this.options.port, this.options.host, resolve);
    });
    const bound = server.address() as AddressInfo;
    const url = baseUrl(this.options.host, bound.port);
    this.#server = server;
    this.#address = {
      host: this.options.host,
      port: bound.port,
      baseUrl: url,
      lanUrls: [url],
    };
    const serverId = await loadOrCreateServerId(this.options.storageDir);
    this.#discovery = new DiscoveryBroadcaster(serverId, this.options.deviceName, url, () =>
      this.#pairing.snapshot(),
    );
    this.#discovery.start();
    return this.#address;
  }

  async close(): Promise<void> {
    if (this.#starting !== null) await this.#starting.catch(() => undefined);
    const server = this.#server;
    this.#server = null;
    this.#address = null;
    this.#discovery?.close();
    this.#discovery = null;
    if (server === null) return;
    await new Promise<void>((resolve, reject) => {
      const forceTimer = setTimeout(() => server.closeAllConnections(), 1_500);
      server.close((error) => {
        clearTimeout(forceTimer);
        if (error === undefined) resolve();
        else reject(error);
      });
      server.closeIdleConnections();
    });
  }

  getPairingSnapshot(): PairingSnapshot {
    return this.#pairing.snapshot();
  }

  async listItems(): Promise<TransferItem[]> {
    return await this.#repository.listItems();
  }

  async addText(text: string, sender = this.options.deviceName): Promise<TransferItem> {
    return await this.#repository.addText(text, sender);
  }

  async ingestFilePath(filePath: string, sender = this.options.deviceName): Promise<TransferItem> {
    return await this.#repository.ingestFilePath(filePath, sender);
  }

  async deleteItem(itemId: string): Promise<void> {
    await this.#repository.deleteItem(itemId);
  }

  async getContentPath(itemId: string): Promise<string> {
    return await this.#repository.getContentPath(itemId);
  }

  async createPreviewTicket(itemId: string): Promise<PreviewTicket> {
    await this.#repository.getItem(itemId);
    const address = this.#address;
    if (address === null) {
      throw new TransferError(
        409,
        "server_not_started",
        "TransferServer must be started before creating a preview ticket",
      );
    }
    const created = this.#tickets.create(itemId);
    return {
      itemId,
      ticket: created.ticket,
      expiresAt: created.expiresAt,
      url: `${address.baseUrl}${API_PATHS.preview}/${encodeURIComponent(created.ticket)}`,
    };
  }
}

export function createTransferServer(options: TransferServerOptions): TransferServer {
  return new TransferServer(options);
}

export type { TransferServerOptions } from "./options.js";
