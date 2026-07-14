import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { PreviewTicket, TransferItem, TransferItemList } from "@pcbox/protocol";
import { describe, expect, it } from "vitest";
import { bearer, pairDevice, startTestServer, uploadChunks } from "./helpers.js";

describe("transfer items", () => {
  it("stores local text and files with hashes and atomic metadata", async () => {
    const testServer = await startTestServer();
    try {
      const text = await testServer.server.addText("电脑上的文字");
      expect(text.sender).toBe("Test PC");
      expect(text.textPreview).toBe("电脑上的文字");
      expect(text.sha256).toBe(createHash("sha256").update("电脑上的文字").digest("hex"));

      const source = join(testServer.storageDir, "source.pdf");
      await writeFile(source, Buffer.from("real-pdf-bytes"));
      const file = await testServer.server.ingestFilePath(source, "PC User");
      expect(file.name).toBe("source.pdf");
      expect(file.sender).toBe("PC User");
      expect(await readFile(await testServer.server.getContentPath(file.id), "utf8")).toBe(
        "real-pdf-bytes",
      );

      const restarted = await startTestServer({ storageDir: testServer.storageDir });
      try {
        expect((await restarted.server.listItems()).map((item) => item.id)).toEqual([
          file.id,
          text.id,
        ]);
      } finally {
        await restarted.server.close();
      }
    } finally {
      await testServer.close();
    }
  });

  it("rejects unsafe names and supports chunked upload, list, and Range download", async () => {
    const testServer = await startTestServer();
    try {
      const paired = await pairDevice(testServer, "Phone Sender");
      const payload = Buffer.from("0123456789");
      const rejected = await uploadChunks(
        `${testServer.address.baseUrl}/v1/items/file?name=${encodeURIComponent("../CON?.png")}`,
        paired.token,
        [payload],
        "image/png",
      );
      expect(rejected.status).toBe(422);
      expect(JSON.parse(rejected.body).code).toBe("filename_invalid");

      const upload = await uploadChunks(
        `${testServer.address.baseUrl}/v1/items/file?name=${encodeURIComponent("phone photo.png")}`,
        paired.token,
        [payload.subarray(0, 3), payload.subarray(3, 7), payload.subarray(7)],
        "image/png",
      );
      expect(upload.status).toBe(201);
      const item = JSON.parse(upload.body) as TransferItem;
      expect(item.sender).toBe("Phone Sender");
      expect(item.name).toBe("phone photo.png");
      expect(item.sha256).toBe(createHash("sha256").update(payload).digest("hex"));

      const textResponse = await fetch(`${testServer.address.baseUrl}/v1/items/text`, {
        method: "POST",
        headers: { ...bearer(paired.token), "content-type": "application/json" },
        body: JSON.stringify({ text: "phone text" }),
      });
      expect(textResponse.status).toBe(201);
      expect(await textResponse.json()).toMatchObject({
        sender: "Phone Sender",
        textPreview: "phone text",
      });

      const listingResponse = await fetch(`${testServer.address.baseUrl}/v1/items`, {
        headers: bearer(paired.token),
      });
      const listing = (await listingResponse.json()) as TransferItemList;
      expect(listing.items.map((entry) => entry.id)).toContain(item.id);

      const range = await fetch(`${testServer.address.baseUrl}/v1/items/${item.id}/content`, {
        headers: { ...bearer(paired.token), range: "bytes=2-5" },
      });
      expect(range.status).toBe(206);
      expect(range.headers.get("content-range")).toBe("bytes 2-5/10");
      expect(await range.text()).toBe("2345");

      const deleted = await fetch(`${testServer.address.baseUrl}/v1/items/${item.id}`, {
        method: "DELETE",
        headers: bearer(paired.token),
      });
      expect(deleted.status).toBe(204);
    } finally {
      await testServer.close();
    }
  });

  it("issues item-bound preview URLs and deletes metadata plus content", async () => {
    const testServer = await startTestServer({ previewTicketTtlMs: 50 });
    try {
      const item = await testServer.server.addText("preview me");
      const paired = await pairDevice(testServer);
      const httpTicket = await fetch(
        `${testServer.address.baseUrl}/v1/items/${item.id}/preview-tickets`,
        { method: "POST", headers: bearer(paired.token) },
      );
      expect(httpTicket.status).toBe(201);
      const ticket: PreviewTicket = await testServer.server.createPreviewTicket(item.id);
      const preview = await fetch(ticket.url, { headers: { range: "bytes=0-6" } });
      expect(preview.status).toBe(206);
      expect(await preview.text()).toBe("preview");

      await new Promise((resolve) => setTimeout(resolve, 70));
      expect((await fetch(ticket.url)).status).toBe(410);

      const contentPath = await testServer.server.getContentPath(item.id);
      await testServer.server.deleteItem(item.id);
      await expect(readFile(contentPath)).rejects.toMatchObject({ code: "ENOENT" });
      await expect(testServer.server.getContentPath(item.id)).rejects.toMatchObject({
        code: "item_not_found",
      });
    } finally {
      await testServer.close();
    }
  });
});
