import { z } from "zod";

const nonBlankName = z.string().trim().min(1).max(120);

export const PairingRequestSchema = z
  .object({
    code: z.string().regex(/^\d{6}$/u),
    deviceName: nonBlankName,
  })
  .strict();

export const TextUploadSchema = z
  .object({
    text: z.string().min(1),
  })
  .strict();

export const TransferItemSchema = z
  .object({
    id: z.string().uuid(),
    kind: z.enum(["text", "file"]),
    name: nonBlankName,
    contentType: z.string().trim().min(1).max(255),
    sender: nonBlankName,
    textPreview: z.string().max(500).optional(),
    size: z.number().int().nonnegative().safe(),
    sha256: z.string().regex(/^[a-f0-9]{64}$/u),
    createdAt: z.string().datetime(),
  })
  .strict();

export const TransferItemListSchema = z
  .object({
    items: z.array(TransferItemSchema),
  })
  .strict();

export const PairingSnapshotSchema = z
  .object({
    code: z.string().regex(/^\d{6}$/u),
    deviceName: nonBlankName,
    expiresAt: z.string().datetime(),
  })
  .strict();

export const PairingResultSchema = z
  .object({
    deviceId: z.string().uuid(),
    token: z.string().regex(/^[A-Za-z0-9_-]{40,}$/u),
    tokenType: z.literal("Bearer"),
  })
  .strict();

export const PreviewTicketSchema = z
  .object({
    itemId: z.string().uuid(),
    ticket: z.string().regex(/^[A-Za-z0-9_-]{32}$/u),
    expiresAt: z.string().datetime(),
    url: z.string().url(),
  })
  .strict();

export const TransferServerAddressSchema = z
  .object({
    host: z.string().min(1),
    port: z.number().int().min(1).max(65_535),
    baseUrl: z.string().url(),
    lanUrls: z.array(z.string().url()).min(1),
  })
  .strict();

export const ProblemDetailsSchema = z
  .object({
    type: z.string().min(1),
    title: z.string().min(1),
    status: z.number().int().min(400).max(599),
    detail: z.string().min(1),
    instance: z.string().min(1),
    code: z.string().regex(/^[a-z][a-z0-9_]*$/u),
  })
  .strict();

export const HealthResponseSchema = z
  .object({
    ok: z.literal(true),
    version: z.string().regex(/^\d+\.\d+\.\d+$/u),
    deviceName: nonBlankName,
  })
  .strict();

export const DiscoveryAdvertisementSchema = z
  .object({
    magic: z.literal("PCBOX_DISCOVERY_V1"),
    protocolVersion: z.literal(1),
    serverId: z.string().uuid(),
    deviceName: nonBlankName,
    baseUrl: z.string().url(),
    pairingCode: z.string().regex(/^\d{6}$/u),
    pairingExpiresAt: z.string().datetime(),
  })
  .strict();

export type PairingRequest = z.infer<typeof PairingRequestSchema>;
export type TextUpload = z.infer<typeof TextUploadSchema>;
