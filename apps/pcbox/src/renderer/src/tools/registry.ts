import type { ToolGlyphName } from "../shell/ToolGlyph";

export type ToolId = "reading" | "transfer";
export type ToolTab = "dashboard" | ToolId;
export type ToolCapability =
  | "reading-sidecar"
  | "reading-lan"
  | "local-network"
  | "open-file-dialog"
  | "save-file-dialog";

export interface ToolRegistration {
  id: ToolId;
  label: string;
  detail: string;
  route: `tool:${ToolId}`;
  glyph: ToolGlyphName;
  capabilities: readonly ToolCapability[];
}

export const toolRegistry: readonly ToolRegistration[] = [
  {
    id: "reading",
    label: "AI朗读",
    detail: "本地语音引擎",
    route: "tool:reading",
    glyph: "voice",
    capabilities: ["reading-sidecar", "reading-lan", "open-file-dialog"],
  },
  {
    id: "transfer",
    label: "手机互传助手",
    detail: "同 Wi-Fi 直连",
    route: "tool:transfer",
    glyph: "transfer",
    capabilities: ["local-network", "open-file-dialog", "save-file-dialog"],
  },
];

export const navigationRegistry = [
  {
    id: "dashboard" as const,
    label: "工具总览",
    detail: "你的本地工作台",
    glyph: "grid" as const,
  },
  ...toolRegistry,
];
