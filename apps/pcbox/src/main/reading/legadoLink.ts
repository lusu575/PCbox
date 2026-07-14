import { createHmac } from "node:crypto";

const LEGADO_LINK_CONTEXT = "pcbox-legado-link-v1";

function isPrivateIpv4(hostname: string): boolean {
  const octets = hostname.split(".").map(Number);
  if (
    octets.length !== 4 ||
    octets.some((octet) => !Number.isInteger(octet) || octet < 0 || octet > 255)
  )
    return false;
  const [a, b] = octets;
  return (
    a === 10 || (a === 172 && b !== undefined && b >= 16 && b <= 31) || (a === 192 && b === 168)
  );
}

function buildScopedLegadoLink(origin: string, accessToken: string): string {
  const key = deriveLegadoLinkToken(accessToken);
  return `${origin}/legado/tts?stream=1&key=${key}&text={{java.encodeURI(speakText)}}`;
}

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
  return buildScopedLegadoLink(base.origin, accessToken);
}

export function buildLocalLegadoLink(baseUrl: string, accessToken: string): string {
  const base = new URL(baseUrl);
  if (
    base.protocol !== "http:" ||
    base.port !== "7865" ||
    base.pathname !== "/" ||
    base.search ||
    base.hash ||
    !isPrivateIpv4(base.hostname)
  ) {
    throw new Error("局域网朗读地址必须使用私有 IPv4 地址和 7865 端口。");
  }
  return buildScopedLegadoLink(base.origin, accessToken);
}
