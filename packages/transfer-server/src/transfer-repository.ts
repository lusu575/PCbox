import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { basename } from "node:path";
import { Readable } from "node:stream";
import type { TransferItem } from "@pcbox/protocol";
import { ContentStore } from "./content-store.js";
import { itemNotFound, TransferError } from "./errors.js";
import {
  contentTypeForFilename,
  normalizedContentType,
  sanitizeFilename,
  sanitizeSender,
  validateUploadFilename,
} from "./filenames.js";
import { MetadataStore } from "./metadata-store.js";

export class TransferRepository {
  readonly metadata: MetadataStore;
  readonly content: ContentStore;

  constructor(
    storageDir: string,
    readonly maxTextBytes: number,
    readonly maxFileBytes: number,
  ) {
    this.metadata = new MetadataStore(storageDir);
    this.content = new ContentStore(storageDir);
  }

  async initialize(): Promise<void> {
    await Promise.all([this.metadata.initialize(), this.content.initialize()]);
  }

  async listItems(): Promise<TransferItem[]> {
    await this.initialize();
    return this.metadata.listItems();
  }

  async addText(text: string, sender: string): Promise<TransferItem> {
    if (!text) throw new TransferError(422, "text_empty", "text must not be empty");
    const bytes = Buffer.from(text, "utf8");
    if (bytes.length > this.maxTextBytes) {
      throw new TransferError(
        413,
        "text_too_large",
        `Text exceeds the ${this.maxTextBytes} byte limit`,
      );
    }
    const timestamp = new Date().toISOString().replace(/[:.]/gu, "-");
    return await this.#ingest(
      Readable.from([bytes]),
      `text-${timestamp}.txt`,
      "text/plain; charset=utf-8",
      sender,
      "text",
      this.maxTextBytes,
      "text_too_large",
      text.slice(0, 500),
    );
  }

  async ingestFilePath(filePath: string, sender: string): Promise<TransferItem> {
    let info: Awaited<ReturnType<typeof stat>>;
    try {
      info = await stat(filePath);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        throw new TransferError(404, "source_file_not_found", "Selected source file was not found");
      }
      throw new TransferError(
        422,
        "source_file_unreadable",
        "Selected source file is not readable",
      );
    }
    if (!info.isFile()) throw new TransferError(422, "file_required", "filePath must be a file");
    if (info.size > this.maxFileBytes) {
      throw new TransferError(
        413,
        "file_too_large",
        `File exceeds the ${this.maxFileBytes} byte limit`,
      );
    }
    const name = sanitizeFilename(basename(filePath));
    return await this.#ingest(
      createReadStream(filePath),
      name,
      contentTypeForFilename(name),
      sender,
      "file",
      this.maxFileBytes,
      "file_too_large",
    );
  }

  async ingestStream(
    source: AsyncIterable<unknown>,
    name: string,
    contentType: string | undefined,
    sender: string,
  ): Promise<TransferItem> {
    const validatedName = validateUploadFilename(name);
    return await this.#ingest(
      source,
      validatedName,
      normalizedContentType(contentType),
      sender,
      "file",
      this.maxFileBytes,
      "file_too_large",
    );
  }

  async getItem(itemId: string): Promise<TransferItem> {
    await this.initialize();
    const item = this.metadata.getItem(itemId);
    if (item === undefined) throw itemNotFound(itemId);
    return item;
  }

  async getContentPath(itemId: string): Promise<string> {
    await this.getItem(itemId);
    const path = this.content.pathFor(itemId);
    try {
      const info = await stat(path);
      if (!info.isFile()) throw new Error("not a file");
    } catch {
      throw new TransferError(500, "storage_corrupt", "Stored transfer content is missing");
    }
    return path;
  }

  async deleteItem(itemId: string): Promise<void> {
    await this.getItem(itemId);
    await this.metadata.deleteItem(itemId);
    await this.content.remove(itemId);
  }

  async #ingest(
    source: AsyncIterable<unknown>,
    name: string,
    contentType: string,
    sender: string,
    kind: "text" | "file",
    maxBytes: number,
    tooLargeCode: string,
    textPreview?: string,
  ): Promise<TransferItem> {
    await this.initialize();
    const stored = await this.content.ingest(source, maxBytes, tooLargeCode);
    const item: TransferItem = {
      id: stored.id,
      kind,
      name: sanitizeFilename(name),
      contentType,
      sender: sanitizeSender(sender),
      ...(textPreview === undefined ? {} : { textPreview }),
      size: stored.size,
      sha256: stored.sha256,
      createdAt: new Date().toISOString(),
    };
    try {
      await this.metadata.addItem(item);
      return item;
    } catch (error) {
      await this.content.remove(stored.id);
      throw error;
    }
  }
}
