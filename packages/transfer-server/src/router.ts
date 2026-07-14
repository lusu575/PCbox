import type { IncomingMessage, ServerResponse } from "node:http";
import { API_PATHS, PairingRequestSchema, TextUploadSchema } from "@pcbox/protocol";
import { assertContentLength, jsonEnvelopeLimit, readJsonBody } from "./body.js";
import { applyCors } from "./cors.js";
import { TransferError } from "./errors.js";
import { sendError, sendJson, sendNoContent } from "./http-response.js";
import type { NormalizedOptions } from "./options.js";
import type { PairingManager } from "./pairing.js";
import type { PreviewTicketStore } from "./preview-tickets.js";
import { sendContent } from "./range.js";
import type { TransferRepository } from "./transfer-repository.js";

export interface RouterContext {
  readonly options: NormalizedOptions;
  readonly repository: TransferRepository;
  readonly pairing: PairingManager;
  readonly tickets: PreviewTicketStore;
  createPreviewTicket(itemId: string): Promise<unknown>;
  discoveryAdvertisement(): unknown;
}

function bearerHeader(request: IncomingMessage): string | undefined {
  const value = request.headers.authorization;
  return Array.isArray(value) ? undefined : value;
}

function itemRoute(pathname: string): { id: string; action: string } | undefined {
  const suffix = pathname.startsWith(`${API_PATHS.items}/`)
    ? pathname.slice(API_PATHS.items.length + 1)
    : "";
  const match = /^([^/]+)(?:\/(content|preview-tickets))?$/u.exec(suffix);
  if (match?.[1] === undefined) return undefined;
  try {
    const id = decodeURIComponent(match[1]);
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu.test(id)) {
      throw new TransferError(422, "item_id_invalid", "itemId must be a UUID");
    }
    return { id, action: match[2] ?? "item" };
  } catch (error) {
    if (error instanceof TransferError) throw error;
    throw new TransferError(400, "path_invalid", "Request path is not valid UTF-8");
  }
}

export async function handleRequest(
  request: IncomingMessage,
  response: ServerResponse,
  context: RouterContext,
): Promise<void> {
  const instance = request.url ?? "/";
  try {
    applyCors(request, response, context.options.allowedOrigins);
    if (request.method === "OPTIONS") return sendNoContent(response);
    const url = new URL(instance, "http://pcbox.local");
    if (request.method === "GET" && url.pathname === API_PATHS.health) {
      return sendJson(response, 200, {
        ok: true,
        version: context.options.version,
        deviceName: context.options.deviceName,
      });
    }
    if (request.method === "GET" && url.pathname === API_PATHS.discovery) {
      return sendJson(response, 200, context.discoveryAdvertisement());
    }
    if (request.method === "POST" && url.pathname === API_PATHS.pairings) {
      const body = PairingRequestSchema.parse(await readJsonBody(request, 16_384));
      const result = await context.pairing.pair(
        body.code,
        body.deviceName,
        request.socket.remoteAddress ?? "unknown",
      );
      return sendJson(response, 201, result);
    }
    if (request.method === "GET" && url.pathname.startsWith(`${API_PATHS.preview}/`)) {
      const ticket = decodeURIComponent(url.pathname.slice(API_PATHS.preview.length + 1));
      const itemId = context.tickets.resolve(ticket);
      const item = await context.repository.getItem(itemId);
      return await sendContent(
        response,
        item,
        await context.repository.getContentPath(itemId),
        request.headers.range,
        "inline",
      );
    }
    if (!url.pathname.startsWith(API_PATHS.items)) {
      throw new TransferError(404, "route_not_found", "API route was not found");
    }
    const principal = await context.pairing.authenticate(bearerHeader(request));
    if (request.method === "GET" && url.pathname === API_PATHS.items) {
      return sendJson(response, 200, { items: await context.repository.listItems() });
    }
    if (request.method === "POST" && url.pathname === API_PATHS.textItems) {
      const body = TextUploadSchema.parse(
        await readJsonBody(request, jsonEnvelopeLimit(context.options.maxTextBytes)),
      );
      return sendJson(response, 201, await context.repository.addText(body.text, principal.name));
    }
    if (request.method === "POST" && url.pathname === API_PATHS.fileItems) {
      const name = url.searchParams.get("name");
      if (!name?.trim())
        throw new TransferError(422, "filename_required", "name query is required");
      assertContentLength(request, context.options.maxFileBytes, "file_too_large");
      const item = await context.repository.ingestStream(
        request,
        name,
        request.headers["content-type"],
        principal.name,
      );
      return sendJson(response, 201, item, { Location: `/v1/items/${item.id}` });
    }
    const route = itemRoute(url.pathname);
    if (route === undefined)
      throw new TransferError(404, "route_not_found", "API route was not found");
    if (request.method === "DELETE" && route.action === "item") {
      await context.repository.deleteItem(route.id);
      return sendNoContent(response);
    }
    if (request.method === "GET" && route.action === "content") {
      const item = await context.repository.getItem(route.id);
      return await sendContent(
        response,
        item,
        await context.repository.getContentPath(route.id),
        request.headers.range,
        "attachment",
      );
    }
    if (request.method === "POST" && route.action === "preview-tickets") {
      return sendJson(response, 201, await context.createPreviewTicket(route.id));
    }
    throw new TransferError(404, "route_not_found", "API route was not found");
  } catch (error) {
    sendError(response, error, instance);
  }
}
