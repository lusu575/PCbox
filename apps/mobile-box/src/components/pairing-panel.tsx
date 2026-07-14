import type { DiscoveryAdvertisement } from "@pcbox/protocol";
import { type FormEvent, useState } from "react";
import { LinkIcon } from "./icons";

interface Props {
  busy: boolean;
  devices: DiscoveryAdvertisement[];
  onConnect: (device: DiscoveryAdvertisement) => Promise<void>;
  onPair: (address: string, code: string) => Promise<void>;
  onSearch: () => Promise<void>;
}

export function PairingPanel({ busy, devices, onConnect, onPair, onSearch }: Props) {
  const [address, setAddress] = useState("");
  const [code, setCode] = useState("");
  function submit(event: FormEvent) {
    event.preventDefault();
    if (address.trim() && /^\d{6}$/u.test(code)) void onPair(address, code);
  }
  return (
    <section className="pair-card surface-card" aria-labelledby="pair-title">
      <div className="feature-icon">
        <LinkIcon />
      </div>
      <p className="eyebrow">自动发现</p>
      <h2 id="pair-title">连接你的 PCbox</h2>
      <p className="supporting-text">
        电脑可插网线、手机使用
        Wi-Fi，只要连接同一个路由器就会自动搜索并连接。以后打开应用会直接重连。
      </p>
      <button
        className="filled-button full-width"
        disabled={busy}
        onClick={() => void onSearch()}
        type="button"
      >
        <LinkIcon /> {busy ? "正在搜索…" : "重新搜索"}
      </button>
      {devices.map((device) => (
        <button
          className="device-result"
          key={device.serverId}
          onClick={() => void onConnect(device)}
          type="button"
        >
          <strong>{device.deviceName}</strong>
          <span>{device.baseUrl}</span>
        </button>
      ))}
      <details className="advanced-pairing">
        <summary>高级：手动连接</summary>
        <form onSubmit={submit}>
          <input
            placeholder="192.168.1.10:47632"
            value={address}
            onChange={(event) => setAddress(event.target.value)}
          />
          <input
            inputMode="numeric"
            maxLength={6}
            placeholder="6 位码"
            value={code}
            onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
          />
          <button className="text-button" type="submit">
            连接
          </button>
        </form>
      </details>
    </section>
  );
}
