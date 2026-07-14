export interface ReadingVoice {
  id: string;
  name: string;
  gender?: string | undefined;
  style?: string | undefined;
  description?: string | undefined;
  selected: boolean;
  exists: boolean;
}

export interface ReadingHealth {
  ok: boolean;
  ready: boolean;
  state: string;
  version: string;
  modelLoaded: boolean;
  selectedVoiceId?: string | undefined;
  selectedVoiceName?: string | undefined;
  speed: number;
  warmupError?: string | null | undefined;
  lastError?: string | null | undefined;
  cache?: { files: number; gigabytes: number; limitGigabytes: number } | undefined;
  performance?:
    | {
        active: boolean;
        waiting: number;
        lastGenerationSeconds?: number | null | undefined;
        lastFirstAudioSeconds?: number | null | undefined;
      }
    | undefined;
}

export interface ReadingSnapshot {
  root: string;
  managed: boolean;
  migrating: boolean;
  legacyDetected: boolean;
  configured: boolean;
  sourceVersion?: string | undefined;
  health?: ReadingHealth | undefined;
  voices: ReadingVoice[];
  legadoUrl?: string | undefined;
  remote?:
    | {
        mode: "temporary" | "fixed";
        baseUrl: string;
        verified: boolean;
        audioVerified: boolean;
      }
    | undefined;
  remoteIssue?: string | undefined;
  fixedRemoteConfigured: boolean;
  recentLogs: string[];
  error?: string | undefined;
}
