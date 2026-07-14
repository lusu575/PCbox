import { createHmac } from "node:crypto";

const LEGADO_LINK_CONTEXT = "pcbox-legado-link-v1";

export function deriveLegadoLinkToken(accessToken: string): string {
  const normalized = accessToken.trim();
  if (!normalized) throw new Error("AI 朗读访问密钥不存在，请重新启动朗读服务。");
  return createHmac("sha256", normalized).update(LEGADO_LINK_CONTEXT).digest("base64url");
}

export function buildLegadoLink(baseUrl: string, accessToken: string): string {
  const base = new URL(baseUrl);
  if (base.protocol !== "https:" || base.pathname !== "/" || base.search || base.hash) {
    throw new Error("外网地址无效，请重新生成临时链接。");
  }
  const key = deriveLegadoLinkToken(accessToken);
  return `${base.origin}/legado/tts?stream=1&key=${key}&text={{java.encodeURI(speakText)}}`;
}
