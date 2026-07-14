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
      <p>
        外网不能只复制隧道地址；请在下方点击“复制完整开源阅读配置”，它会同时带上朗读接口和
        Authorization 请求头。
      </p>
    </section>
  );
}
