import type { ProblemDetails } from "@pcbox/protocol";

const TITLES: Readonly<Record<number, string>> = {
  400: "Bad Request",
  401: "Unauthorized",
  403: "Forbidden",
  404: "Not Found",
  409: "Conflict",
  410: "Gone",
  413: "Content Too Large",
  415: "Unsupported Media Type",
  416: "Range Not Satisfiable",
  422: "Unprocessable Content",
  429: "Too Many Requests",
  500: "Internal Server Error",
};

export class TransferError extends Error {
  readonly headers: Readonly<Record<string, string>>;

  constructor(
    readonly status: number,
    readonly code: string,
    detail: string,
    headers: Readonly<Record<string, string>> = {},
  ) {
    super(detail);
    this.name = "TransferError";
    this.headers = headers;
  }
}

export function problemDetails(error: TransferError, instance: string): ProblemDetails {
  return {
    type: `urn:pcbox:error:${error.code}`,
    title: TITLES[error.status] ?? "Request Failed",
    status: error.status,
    detail: error.message,
    instance,
    code: error.code,
  };
}

export function itemNotFound(itemId: string): TransferError {
  return new TransferError(404, "item_not_found", `Transfer item was not found: ${itemId}`);
}
