import { createHash, randomBytes } from "node:crypto";
import { TransferError } from "./errors.js";

interface TicketRecord {
  readonly itemId: string;
  readonly expiresAt: number;
}

function hashTicket(ticket: string): string {
  return createHash("sha256").update(ticket, "utf8").digest("hex");
}

export class PreviewTicketStore {
  readonly #tickets = new Map<string, TicketRecord>();
  readonly #ttlMs: number;

  constructor(ttlMs: number) {
    this.#ttlMs = ttlMs;
  }

  create(itemId: string): { ticket: string; expiresAt: string } {
    this.#prune();
    const ticket = randomBytes(24).toString("base64url");
    const expiresAt = Date.now() + this.#ttlMs;
    this.#tickets.set(hashTicket(ticket), { itemId, expiresAt });
    return { ticket, expiresAt: new Date(expiresAt).toISOString() };
  }

  resolve(ticket: string): string {
    if (!/^[A-Za-z0-9_-]{32}$/u.test(ticket)) {
      throw new TransferError(401, "preview_ticket_invalid", "Preview ticket is invalid");
    }
    const key = hashTicket(ticket);
    const record = this.#tickets.get(key);
    if (record === undefined) {
      throw new TransferError(401, "preview_ticket_invalid", "Preview ticket is invalid");
    }
    if (Date.now() >= record.expiresAt) {
      this.#tickets.delete(key);
      throw new TransferError(410, "preview_ticket_expired", "Preview ticket has expired");
    }
    return record.itemId;
  }

  #prune(): void {
    const now = Date.now();
    for (const [key, record] of this.#tickets) {
      if (now >= record.expiresAt) this.#tickets.delete(key);
    }
  }
}
