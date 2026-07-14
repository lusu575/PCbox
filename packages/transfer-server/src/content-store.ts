import { createHash, randomUUID } from "node:crypto";
import { mkdir, open, readdir, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import { TransferError } from "./errors.js";

export interface StoredContent {
  readonly id: string;
  readonly path: string;
  readonly size: number;
  readonly sha256: string;
}

export class ContentStore {
  readonly contentDir: string;
  readonly stagingDir: string;
  #initialization: Promise<void> | null = null;

  constructor(storageDir: string) {
    this.contentDir = join(storageDir, "content");
    this.stagingDir = join(storageDir, "staging");
  }

  initialize(): Promise<void> {
    this.#initialization ??= this.#initialize();
    return this.#initialization;
  }

  async #initialize(): Promise<void> {
    await Promise.all([
      mkdir(this.contentDir, { recursive: true }),
      mkdir(this.stagingDir, { recursive: true }),
    ]);
    const entries = await readdir(this.stagingDir, { withFileTypes: true });
    await Promise.all(
      entries
        .filter(
          (entry) =>
            entry.isFile() &&
            /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.part$/u.test(
              entry.name,
            ),
        )
        .map(async (entry) => await rm(join(this.stagingDir, entry.name), { force: true })),
    );
  }

  pathFor(id: string): string {
    return join(this.contentDir, id);
  }

  async ingest(
    source: AsyncIterable<unknown>,
    maxBytes: number,
    tooLargeCode: string,
  ): Promise<StoredContent> {
    await this.initialize();
    const id = randomUUID();
    const temporary = join(this.stagingDir, `${id}.part`);
    const destination = this.pathFor(id);
    const handle = await open(temporary, "wx", 0o600);
    const hash = createHash("sha256");
    let size = 0;
    try {
      for await (const value of source) {
        const chunk = Buffer.isBuffer(value) ? value : Buffer.from(value as Uint8Array);
        size += chunk.length;
        if (size > maxBytes) {
          throw new TransferError(413, tooLargeCode, `Content exceeds the ${maxBytes} byte limit`);
        }
        hash.update(chunk);
        let offset = 0;
        while (offset < chunk.length) {
          const result = await handle.write(chunk, offset, chunk.length - offset, null);
          offset += result.bytesWritten;
        }
      }
      await handle.sync();
    } catch (error) {
      await handle.close();
      await rm(temporary, { force: true });
      throw error;
    }
    await handle.close();
    try {
      await rename(temporary, destination);
    } catch (error) {
      await rm(temporary, { force: true });
      throw error;
    }
    return { id, path: destination, size, sha256: hash.digest("hex") };
  }

  async remove(id: string): Promise<void> {
    await rm(this.pathFor(id), { force: true });
  }
}
