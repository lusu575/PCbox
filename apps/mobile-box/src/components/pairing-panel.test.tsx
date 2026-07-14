import { fireEvent, render, screen } from "@testing-library/react";
import { PairingPanel } from "./pairing-panel";

const device = {
  magic: "PCBOX_DISCOVERY_V1" as const,
  protocolVersion: 1 as const,
  serverId: "46e4533e-8e65-490a-9c54-d3e15d35834a",
  deviceName: "书房 PCbox",
  baseUrl: "http://192.168.1.8:47632",
  pairingCode: "123456",
  pairingExpiresAt: "2026-07-13T00:00:00.000Z",
};

describe("PairingPanel", () => {
  it("offers one-tap discovery instead of requiring manual pairing", () => {
    const onSearch = vi.fn().mockResolvedValue(undefined);
    render(
      <PairingPanel
        busy={false}
        devices={[]}
        onConnect={vi.fn()}
        onPair={vi.fn()}
        onSearch={onSearch}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /重新搜索/u }));
    expect(onSearch).toHaveBeenCalledOnce();
  });

  it("connects a discovered PCbox with one tap", () => {
    const onConnect = vi.fn().mockResolvedValue(undefined);
    render(
      <PairingPanel
        busy={false}
        devices={[device]}
        onConnect={onConnect}
        onPair={vi.fn()}
        onSearch={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /书房 PCbox/u }));
    expect(onConnect).toHaveBeenCalledWith(device);
  });
});
