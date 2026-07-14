import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TransferRecord } from "../models";

const mocks = vi.hoisted(() => ({
  downloadFile: vi.fn(),
  getUri: vi.fn(),
  mkdir: vi.fn(),
}));

vi.mock("@capacitor/file-transfer", () => ({ FileTransfer: { downloadFile: mocks.downloadFile } }));
vi.mock("@capacitor/filesystem", () => ({
  Directory: { Data: "DATA" },
  Filesystem: { getUri: mocks.getUri, mkdir: mocks.mkdir },
}));

import type { HttpTransferClient } from "./http-transfer-client";
import { downloadTransfer } from "./native-download";

const item: TransferRecord = {
  id: "item-1",
  name: "报告?.pdf",
  kind: "file",
  direction: "incoming",
  status: "completed",
  size: 1024,
  mimeType: "application/pdf",
  createdAt: "2026-07-12T00:00:00Z",
};

describe("downloadTransfer", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.mkdir.mockResolvedValue(undefined);
    mocks.getUri.mockResolvedValue({ uri: "file:///documents/PCbox/报告_.pdf" });
    mocks.downloadFile.mockResolvedValue({ path: "file:///documents/PCbox/报告_.pdf" });
  });

  it("creates a safe app-data target and downloads with authorization", async () => {
    const client = {
      contentUrl: () => "http://192.168.1.8:47632/v1/items/item-1/content",
      authorizedHeaders: () => ({ Authorization: "Bearer token" }),
    } as unknown as HttpTransferClient;

    await expect(downloadTransfer(client, item)).resolves.toBe("file:///documents/PCbox/报告_.pdf");
    expect(mocks.getUri).toHaveBeenCalledWith(expect.objectContaining({ path: "PCbox/报告_.pdf" }));
    expect(mocks.downloadFile).toHaveBeenCalledWith(
      expect.objectContaining({
        headers: { Authorization: "Bearer token" },
        path: "file:///documents/PCbox/报告_.pdf",
      }),
    );
  });
});
