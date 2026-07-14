export const API_VERSION = "v1" as const;
export const API_PREFIX = `/${API_VERSION}` as const;

export const PRIVATE_NETWORK_ACCESS_HEADERS = {
  request: "access-control-request-private-network",
  response: "Access-Control-Allow-Private-Network",
} as const;

export const API_PATHS = {
  health: `${API_PREFIX}/health`,
  discovery: `${API_PREFIX}/discovery`,
  pairings: `${API_PREFIX}/pairings`,
  items: `${API_PREFIX}/items`,
  textItems: `${API_PREFIX}/items/text`,
  fileItems: `${API_PREFIX}/items/file`,
  preview: `${API_PREFIX}/preview`,
} as const;

export function itemPath(itemId: string): string {
  return `${API_PATHS.items}/${encodeURIComponent(itemId)}`;
}

export function itemContentPath(itemId: string): string {
  return `${itemPath(itemId)}/content`;
}

export function itemPreviewTicketsPath(itemId: string): string {
  return `${itemPath(itemId)}/preview-tickets`;
}
