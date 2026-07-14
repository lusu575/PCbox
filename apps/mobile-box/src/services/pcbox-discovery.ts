import { registerPlugin } from "@capacitor/core";
import { type DiscoveryAdvertisement, DiscoveryAdvertisementSchema } from "@pcbox/protocol";

interface DiscoveryPlugin {
  scan(options: { timeoutMs: number }): Promise<{ devices: unknown[] }>;
}

const plugin = registerPlugin<DiscoveryPlugin>("PcboxDiscovery");

export async function discoverPcboxes(timeoutMs = 3_500): Promise<DiscoveryAdvertisement[]> {
  try {
    const result = await plugin.scan({ timeoutMs });
    const devices = new Map<string, DiscoveryAdvertisement>();
    for (const value of result.devices ?? []) {
      const parsed = DiscoveryAdvertisementSchema.safeParse(value);
      if (parsed.success) devices.set(parsed.data.serverId, parsed.data);
    }
    return [...devices.values()];
  } catch {
    return [];
  }
}
