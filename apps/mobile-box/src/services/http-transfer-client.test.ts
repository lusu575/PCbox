import { HttpTransferClient, normalizeBaseUrl } from "./http-transfer-client";

describe("HttpTransferClient", () => {
  afterEach(() => vi.restoreAllMocks());

  it("normalizes a local address and pairs with a six digit code", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          token: "device-token",
          deviceId: "phone-1",
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );

    const credential = await HttpTransferClient.pair("192.168.1.9:47632/", "654321");

    expect(credential).toEqual({
      baseUrl: "http://192.168.1.9:47632",
      token: "device-token",
      deviceId: "phone-1",
      pcName: "我的 PCbox",
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "http://192.168.1.9:47632/v1/pairings",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("adds credentials and adapts transfer records", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          items: [
            {
              id: "t-1",
              kind: "file",
              name: "照片.jpg",
              contentType: "image/jpeg",
              sender: "客厅 PCbox",
              size: 2048,
              sha256: "a".repeat(64),
              createdAt: "2026-07-12T00:00:00Z",
            },
            {
              id: "t-2",
              kind: "text",
              name: "message.txt",
              contentType: "text/plain; charset=utf-8",
              sender: "手机box",
              textPreview: "聊天正文",
              size: 12,
              sha256: "b".repeat(64),
              createdAt: "2026-07-12T00:01:00Z",
            },
          ],
        }),
        { status: 200 },
      ),
    );
    const client = new HttpTransferClient({
      baseUrl: "http://pcbox.local:47632",
      token: "token",
      pcName: "PCbox",
    });

    await expect(client.listTransfers()).resolves.toEqual([
      expect.objectContaining({
        id: "t-1",
        name: "照片.jpg",
        direction: "incoming",
        status: "completed",
      }),
      expect.objectContaining({
        id: "t-2",
        direction: "outgoing",
        text: "聊天正文",
      }),
    ]);
    expect(fetchMock).toHaveBeenCalledWith(
      "http://pcbox.local:47632/v1/items",
      expect.objectContaining({
        headers: { Authorization: "Bearer token" },
      }),
    );
  });

  it("turns a discovered PCbox into a remembered credential", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ token: "device-token", deviceId: "phone-1" }), { status: 201 }),
    );
    await expect(
      HttpTransferClient.connectDiscovered({
        magic: "PCBOX_DISCOVERY_V1",
        protocolVersion: 1,
        serverId: "46e4533e-8e65-490a-9c54-d3e15d35834a",
        deviceName: "书房 PCbox",
        baseUrl: "http://192.168.1.9:47632",
        pairingCode: "654321",
        pairingExpiresAt: "2026-07-13T00:00:00.000Z",
      }),
    ).resolves.toEqual(
      expect.objectContaining({
        serverId: "46e4533e-8e65-490a-9c54-d3e15d35834a",
        pcName: "书房 PCbox",
      }),
    );
  });

  it("rejects non-http protocols", () => {
    expect(() => normalizeBaseUrl("file:///etc/passwd")).toThrow();
  });

  it("limits cleartext HTTP to private LAN addresses", () => {
    expect(normalizeBaseUrl("http://10.0.0.8:47632")).toBe("http://10.0.0.8:47632");
    expect(normalizeBaseUrl("http://pcbox.local:47632")).toBe("http://pcbox.local:47632");
    expect(() => normalizeBaseUrl("http://example.com")).toThrow("同一局域网");
  });

  it("explains a blocked LAN request and succeeds when the user retries", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ token: "device-token", deviceId: "phone-1" }), {
          status: 201,
        }),
      );

    await expect(HttpTransferClient.pair("192.168.1.9:47632", "654321")).rejects.toThrow(
      "无法连接 PCbox",
    );
    await expect(HttpTransferClient.pair("192.168.1.9:47632", "654321")).resolves.toMatchObject({
      token: "device-token",
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
