import type { ReadingSnapshot } from "../../../shared/readingTypes";

function CopyRow({ label, value }: { label: string; value?: string | undefined }) {
  return (
    <button
      className="connection-row"
      type="button"
      disabled={!value}
      onClick={() => value && void navigator.clipboard.writeText(value)}
    >
      <span>
        <small>{label}</small>
        <strong>{value ?? "暂不可用"}</strong>
      </span>
      <b>复制</b>
    </button>
  );
}

export function ReadingConnections({ snapshot }: { snapshot?: ReadingSnapshot | undefined }) {
  return (
    <section className="reading-panel connection-panel">
      <header>
        <div>
          <span className="panel-number">04</span>
          <strong>手机连接</strong>
        </div>
        <small>点击地址即可复制</small>
      </header>
      <CopyRow label="同一 Wi-Fi · Legado TTS 地址" value={snapshot?.legadoUrl} />
      <p>同一 Wi-Fi 使用上面的局域网地址；外网请在下方只复制一条外网朗读链接。</p>
    </section>
  );
}
