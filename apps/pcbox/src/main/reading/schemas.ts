import { z } from "zod";

export const healthSchema = z
  .object({
    ok: z.boolean(),
    ready: z.boolean(),
    state: z.string(),
    version: z.string(),
    modelLoaded: z.boolean(),
    selectedVoiceId: z.string().optional(),
    selectedVoiceName: z.string().optional(),
    speed: z.number(),
    warmupError: z.string().nullable().optional(),
    lastError: z.string().nullable().optional(),
    cache: z
      .object({ files: z.number(), gigabytes: z.number(), limitGigabytes: z.number() })
      .optional(),
    performance: z
      .object({
        active: z.boolean(),
        waiting: z.number().default(0),
        lastGenerationSeconds: z.number().nullable().optional(),
        lastFirstAudioSeconds: z.number().nullable().optional(),
      })
      .optional(),
  })
  .passthrough();

export const voicesSchema = z.object({
  selected: z.string(),
  voices: z.array(
    z
      .object({
        id: z.string(),
        name: z.string(),
        gender: z.string().optional(),
        style: z.string().optional(),
        description: z.string().optional(),
        selected: z.boolean(),
        exists: z.boolean(),
      })
      .passthrough(),
  ),
});
