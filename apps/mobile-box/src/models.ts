export interface PairCredential {
  baseUrl: string;
  token: string;
  deviceId?: string;
  serverId?: string;
  pcName: string;
}

export type TransferDirection = "incoming" | "outgoing";
export type TransferStatus = "pending" | "transferring" | "completed" | "failed";

export interface TransferRecord {
  id: string;
  name: string;
  kind: "text" | "file";
  direction: TransferDirection;
  status: TransferStatus;
  size: number;
  mimeType: string;
  createdAt: string;
  text?: string;
  contentUrl?: string;
  previewUrl?: string;
}

export interface ActionNotice {
  tone: "info" | "success" | "error";
  text: string;
}
