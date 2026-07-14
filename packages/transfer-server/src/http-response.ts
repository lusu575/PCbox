import type { ServerResponse } from "node:http";
import { ZodError } from "zod";
import { problemDetails, TransferError } from "./errors.js";

export function sendJson(
  response: ServerResponse,
  status: number,
  value: unknown,
  headers: Readonly<Record<string, string>> = {},
): void {
  response.writeHead(status, {
    "cache-control": "no-store",
    "content-type": "application/json; charset=utf-8",
    ...headers,
  });
  response.end(JSON.stringify(value));
}

export function sendNoContent(response: ServerResponse): void {
  response.writeHead(204, { "cache-control": "no-store" });
  response.end();
}

export function sendError(response: ServerResponse, error: unknown, instance: string): void {
  let transferError: TransferError;
  if (error instanceof TransferError) {
    transferError = error;
  } else if (error instanceof ZodError) {
    transferError = new TransferError(
      422,
      "validation_failed",
      error.issues[0]?.message ?? "Invalid input",
    );
  } else {
    transferError = new TransferError(
      500,
      "internal_error",
      "The transfer request failed unexpectedly",
    );
  }
  if (response.headersSent) {
    response.destroy(error instanceof Error ? error : undefined);
    return;
  }
  response.writeHead(transferError.status, {
    "cache-control": "no-store",
    "content-type": "application/problem+json; charset=utf-8",
    ...transferError.headers,
  });
  response.end(JSON.stringify(problemDetails(transferError, instance)));
}
