import { describe, expect, it } from "vitest";
import {
  DISCOVERY_REQUEST_MAGIC,
  DiscoveryAdvertisementSchema,
  HealthResponseSchema,
  PairingRequestSchema,
  PRIVATE_NETWORK_ACCESS_HEADERS,
  TextUploadSchema,
  TransferItemSchema,
} from "../src/index.js";

describe("v1 protocol schemas", () => {
  it("publishes the private-LAN preflight header contract", () => {
    expect(PRIVATE_NETWORK_ACCESS_HEADERS).toEqual({
      request: "access-control-request-private-network",
      response: "Access-Control-Allow-Private-Network",
    });
  });

  it("accepts only six-digit pairing codes and named devices", () => {
    expect(PairingRequestSchema.parse({ code: "012345", deviceName: "Phone Box" })).toEqual({
      code: "012345",
      deviceName: "Phone Box",
    });
    expect(() => PairingRequestSchema.parse({ code: "12345", deviceName: "Phone" })).toThrow();
    expect(() => PairingRequestSchema.parse({ code: "abcdef", deviceName: "Phone" })).toThrow();
    expect(() => PairingRequestSchema.parse({ code: "123456", deviceName: " " })).toThrow();
  });

  it("validates text uploads and transfer metadata", () => {
    expect(TextUploadSchema.parse({ text: "hello" })).toEqual({ text: "hello" });
    expect(() => TextUploadSchema.parse({ text: "" })).toThrow();
    expect(
      TransferItemSchema.safeParse({
        id: "46e4533e-8e65-490a-9c54-d3e15d35834a",
        kind: "text",
        name: "message.txt",
        contentType: "text/plain; charset=utf-8",
        sender: "Phone",
        textPreview: "hello",
        size: 5,
        sha256: "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824",
        createdAt: "2026-07-12T00:00:00.000Z",
      }).success,
    ).toBe(true);
    expect(
      TransferItemSchema.safeParse({
        id: "46e4533e-8e65-490a-9c54-d3e15d35834a",
        kind: "text",
        name: "message.txt",
        contentType: "text/plain; charset=utf-8",
        sender: "Phone",
        textPreview: "x".repeat(501),
        size: 501,
        sha256: "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824",
        createdAt: "2026-07-12T00:00:00.000Z",
      }).success,
    ).toBe(false);
  });

  it("accepts semantic application versions without coupling the protocol to one release", () => {
    expect(
      HealthResponseSchema.parse({ ok: true, version: "0.0.2", deviceName: "PCbox" }).version,
    ).toBe("0.0.2");
    expect(
      HealthResponseSchema.safeParse({ ok: true, version: "next", deviceName: "PCbox" }).success,
    ).toBe(false);
  });

  it("validates trusted-LAN discovery advertisements", () => {
    expect(
      DiscoveryAdvertisementSchema.parse({
        magic: "PCBOX_DISCOVERY_V1",
        protocolVersion: 1,
        serverId: "46e4533e-8e65-490a-9c54-d3e15d35834a",
        deviceName: "PCbox",
        baseUrl: "http://192.168.6.239:47632",
        pairingCode: "012345",
        pairingExpiresAt: "2026-07-13T00:00:00.000Z",
      }).pairingCode,
    ).toBe("012345");
    expect(DISCOVERY_REQUEST_MAGIC).toBe("PCBOX_DISCOVER_V1");
    expect(
      DiscoveryAdvertisementSchema.safeParse({
        magic: "PCBOX_DISCOVERY_V1",
        protocolVersion: 1,
        serverId: "46e4533e-8e65-490a-9c54-d3e15d35834a",
        deviceName: "PCbox",
        baseUrl: "http://192.168.6.239:47632",
        pairingCode: "012345",
        pairingExpiresAt: "2026-07-13T00:00:00.000Z",
        sourceAddress: "192.168.6.239",
      }).success,
    ).toBe(false);
  });
});
