import { beforeEach, describe, expect, it, vi } from "vitest";

const storage = new Map<string, string>();

vi.mock("@capacitor/preferences", () => ({
  Preferences: {
    get: vi.fn(async ({ key }: { key: string }) => ({ value: storage.get(key) ?? null })),
    set: vi.fn(async ({ key, value }: { key: string; value: string }) => {
      storage.set(key, value);
    }),
    remove: vi.fn(async ({ key }: { key: string }) => {
      storage.delete(key);
    }),
  },
}));

import { clearCredential, loadCredential, saveCredential } from "./credential-store";

describe("credential store", () => {
  beforeEach(() => storage.clear());

  it("round-trips and removes pairing credentials", async () => {
    const credential = { baseUrl: "http://192.168.1.8:47632", token: "secret", pcName: "书房电脑" };
    await saveCredential(credential);
    await expect(loadCredential()).resolves.toEqual(credential);
    await clearCredential();
    await expect(loadCredential()).resolves.toBeNull();
  });

  it("ignores malformed stored values", async () => {
    storage.set("pcbox.mobilebox.pairing.v1", "{broken");
    await expect(loadCredential()).resolves.toBeNull();
  });
});
