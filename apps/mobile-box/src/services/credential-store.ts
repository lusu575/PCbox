import { Preferences } from "@capacitor/preferences";
import type { PairCredential } from "../models";

const CREDENTIAL_KEY = "pcbox.mobilebox.pairing.v1";

export async function loadCredential(): Promise<PairCredential | null> {
  const { value } = await Preferences.get({ key: CREDENTIAL_KEY });
  if (!value) return null;

  try {
    const parsed = JSON.parse(value) as Partial<PairCredential>;
    if (!parsed.baseUrl || !parsed.token) return null;
    return {
      baseUrl: parsed.baseUrl,
      token: parsed.token,
      deviceId: parsed.deviceId,
      serverId: parsed.serverId,
      pcName: parsed.pcName || "我的 PCbox",
    };
  } catch {
    return null;
  }
}

export async function saveCredential(credential: PairCredential): Promise<void> {
  await Preferences.set({ key: CREDENTIAL_KEY, value: JSON.stringify(credential) });
}

export async function clearCredential(): Promise<void> {
  await Preferences.remove({ key: CREDENTIAL_KEY });
}
