import type { IncomingMessage, ServerResponse } from "node:http";
import { PRIVATE_NETWORK_ACCESS_HEADERS } from "@pcbox/protocol";
import { TransferError } from "./errors.js";

export function applyCors(
  request: IncomingMessage,
  response: ServerResponse,
  allowedOrigins: ReadonlySet<string>,
): void {
  const value = request.headers.origin;
  if (value === undefined) return;
  const origin = Array.isArray(value) ? value.join(",") : value;
  if (!allowedOrigins.has(origin)) {
    throw new TransferError(403, "origin_not_allowed", "Request origin is not allowed");
  }
  response.setHeader("Access-Control-Allow-Origin", origin);
  response.setHeader("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
  response.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type, Range");
  response.setHeader(
    "Access-Control-Expose-Headers",
    "Content-Length, Content-Range, Accept-Ranges",
  );
  if (request.headers[PRIVATE_NETWORK_ACCESS_HEADERS.request] === "true") {
    response.setHeader(PRIVATE_NETWORK_ACCESS_HEADERS.response, "true");
  }
  response.setHeader("Vary", "Origin, Access-Control-Request-Private-Network");
}
