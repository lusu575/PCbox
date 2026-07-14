import appPackage from "../package.json";
import { DevicesIcon } from "./components/icons";
import { PairingPanel } from "./components/pairing-panel";
import { PreviewPane } from "./components/preview-pane";
import { TransferComposer } from "./components/transfer-composer";
import { TransferList } from "./components/transfer-list";
import { useTransferAssistant } from "./hooks/use-transfer-assistant";

export default function App() {
  const transfer = useTransferAssistant();
  const isOnline = transfer.connection === "online";

  return (
    <div className="app-shell">
      <header className="top-app-bar">
        <img className="brand-mark" src="./icon.png" alt="" />
        <div>
          <h1>手机box</h1>
          <p>PCbox 的随身工具盒</p>
        </div>
        <span className="version">v{appPackage.version}</span>
      </header>

      <main className="screen-content">
        <section className="mobile-hero" aria-labelledby="mobile-tool-title">
          <div>
            <p className="eyebrow">LOCAL HANDOFF</p>
            <h2 id="mobile-tool-title">PC互传助手</h2>
            <p>同一 Wi-Fi 内直连，不绕云端。</p>
          </div>
          <span className={isOnline ? "hero-signal is-online" : "hero-signal"}>
            <i /> {isOnline ? "已连接" : "待连接"}
          </span>
        </section>
        {!transfer.initialized ? (
          <div className="loading-screen">
            <span className="spinner" />
            正在读取本机配置…
          </div>
        ) : !transfer.credential ? (
          <PairingPanel
            busy={Boolean(transfer.busy)}
            devices={transfer.discovered}
            onConnect={transfer.connectDiscovered}
            onPair={transfer.pair}
            onSearch={() => transfer.search(false)}
          />
        ) : (
          <>
            <section className="connection-banner" aria-label="电脑连接状态">
              <span className={`connection-orb ${transfer.connection}`}>
                <DevicesIcon />
              </span>
              <span className="connection-copy">
                <small>
                  {isOnline
                    ? "设备在线"
                    : transfer.connection === "connecting"
                      ? "正在连接"
                      : "暂时离线"}
                </small>
                <strong>{transfer.credential.pcName}</strong>
                <span>同一 Wi-Fi · 端到端局域网传输</span>
              </span>
              <button className="text-button" onClick={() => void transfer.unpair()} type="button">
                忘记设备
              </button>
            </section>

            <div className="workspace-grid">
              <section className="chat-panel surface-card" aria-label="与 PCbox 互传">
                <TransferList
                  items={transfer.items}
                  onSelect={transfer.select}
                  selectedId={transfer.selected?.id}
                  getMediaUrl={transfer.getPreviewUrl}
                />
                <TransferComposer
                  disabled={!isOnline || Boolean(transfer.busy)}
                  onSendFiles={transfer.sendFiles}
                  onSendText={transfer.sendText}
                />
              </section>
              {transfer.selected ? (
                <PreviewPane
                  busy={Boolean(transfer.busy)}
                  item={transfer.selected}
                  getMediaUrl={transfer.getPreviewUrl}
                  loadBlob={transfer.loadPreviewBlob}
                  onDownload={transfer.download}
                />
              ) : null}
            </div>
          </>
        )}
      </main>

      <div className="live-region" aria-live="polite">
        {transfer.busy ? (
          <div className="snackbar info">
            <span className="spinner small" />
            {transfer.busy}
          </div>
        ) : null}
        {!transfer.busy && transfer.notice ? (
          <div className={`snackbar ${transfer.notice.tone}`}>{transfer.notice.text}</div>
        ) : null}
      </div>
      <nav className="bottom-navigation" aria-label="主要工具">
        <button aria-current="page" type="button">
          <DevicesIcon />
          <span>PC互传助手</span>
        </button>
        <span className="nav-future" aria-hidden="true">
          更多工具将从这里加入
        </span>
      </nav>
    </div>
  );
}
