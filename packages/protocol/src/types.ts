export type TransferItemKind = "text" | "file";

export interface TransferItem {
  readonly id: string;
  readonly kind: TransferItemKind;
  readonly name: string;
  readonly contentType: string;
  readonly sender: string;
  readonly textPreview?: string;
  readonly size: number;
  readonly sha256: string;
  readonly createdAt: string;
}

export interface PairingSnapshot {
  readonly code: string;
  readonly deviceName: string;
  readonly expiresAt: string;
}

export interface PairingResult {
  readonly deviceId: string;
  readonly token: string;
  readonly tokenType: "Bearer";
}

export interface PreviewTicket {
  readonly itemId: string;
  readonly ticket: string;
  readonly expiresAt: string;
  readonly url: string;
}

export interface TransferServerAddress {
  readonly host: string;
  readonly port: number;
  readonly baseUrl: string;
  readonly lanUrls: readonly string[];
}

export interface ProblemDetails {
  readonly type: string;
  readonly title: string;
  readonly status: number;
  readonly detail: string;
  readonly instance: string;
  readonly code: string;
}

export interface TransferItemList {
  readonly items: readonly TransferItem[];
}

export interface HealthResponse {
  readonly ok: true;
  readonly version: string;
  readonly deviceName: string;
}

export interface DiscoveryAdvertisement {
  readonly magic: "PCBOX_DISCOVERY_V1";
  readonly protocolVersion: 1;
  readonly serverId: string;
  readonly deviceName: string;
  readonly baseUrl: string;
  readonly pairingCode: string;
  readonly pairingExpiresAt: string;
}

export const DISCOVERY_REQUEST_MAGIC = "PCBOX_DISCOVER_V1" as const;
