import { useEffect, useState } from "react";
import type { ReadingSnapshot } from "../../../shared/readingTypes";

export function ReadingRemote({
  snapshot,
  onChanged,
}: {
  snapshot: ReadingSnapshot | undefined;
  onChanged: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [hostname, setHostname] = useState("");
  const [token, setToken] = useState("");
  const [notice, setNotice] = useState("");
  const [legadoUrl, setLegadoUrl] = useState("");
  const run = async (task: () => Promise<unknown>, message: string) => {
    setBusy(true);
    setNotice("");
    try {
      await task();
      setNotice(message);
      await onChanged();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "操作失败");
    } finally {
      setBusy(false);
    }
  };
  const remoteReady = snapshot?.remote?.verified === true;
  const remoteBaseUrl = snapshot?.remote?.baseUrl;
  useEffect(() => {
    let active = true;
    if (!remoteReady) {
      setLegadoUrl("");
      return () => {
        active = false;
      };
    }
    void window.pcbox.reading
      .legadoUrl()
      .then((value) => {
        if (active) setLegadoUrl(value);
      })
      .catch((error) => {
        if (!active) return;
        setLegadoUrl("");
        setNotice(error instanceof Error ? error.message : "外网朗读链接读取失败。");
      });
    return () => {
      active = false;
    };
  }, [remoteReady, remoteBaseUrl]);
  const startAndCopy = async () => {
    await window.pcbox.reading.startRemote("temporary");
    await window.pcbox.reading.copyLegadoUrl();
  };
  return (
    <section className="reading-remote surface-card">
      <header>
        <span className="panel-number">04</span>
        <strong>手机外网朗读</strong>
      </header>
      <p>这里只复制一条链接。点击按钮后，直接粘贴到手机朗读引擎的“url”输入框。</p>
      {snapshot?.remoteIssue ? (
        <p className="remote-warning" role="alert">
          {snapshot.remoteIssue}
        </p>
      ) : null}
      <div className="remote-actions">
        <button
          className="button button--primary"
          type="button"
          disabled={busy || (!remoteReady && !snapshot?.health?.ready)}
          onClick={() =>
            void run(
              remoteReady ? window.pcbox.reading.copyLegadoUrl : startAndCopy,
              "外网朗读链接已复制。只粘贴到手机朗读引擎的 url 输入框即可。",
            )
          }
        >
          {remoteReady ? "复制唯一外网朗读链接" : "生成并复制唯一外网朗读链接"}
        </button>
        {remoteReady ? (
          <button
            className="button button--secondary"
            type="button"
            disabled={busy}
            onClick={() => void run(startAndCopy, "新的外网朗读链接已验证并复制。")}
          >
            重新生成临时链接
          </button>
        ) : null}
        <button
          className="button button--secondary"
          type="button"
          disabled={busy || !snapshot?.remote}
          onClick={() => void run(window.pcbox.reading.stopRemote, "外网通道已停止。")}
        >
          停止外网
        </button>
      </div>
      {remoteReady ? (
        <div className="remote-legado-link">
          <label htmlFor="reading-legado-url">
            <strong>开源阅读 URL</strong>
            <small>整条复制到“朗读引擎 → url”，其他输入框保持为空。</small>
          </label>
          <textarea
            id="reading-legado-url"
            aria-label="开源阅读外网朗读 URL"
            readOnly
            rows={3}
            value={legadoUrl || "正在读取已验证链接…"}
            onFocus={(event) => event.currentTarget.select()}
          />
        </div>
      ) : null}
      {snapshot?.remote ? (
        <details className="remote-technical">
          <summary>技术信息（这里的域名不需要复制）</summary>
          <div className="remote-url">
            <strong>{snapshot.remote.mode === "fixed" ? "固定隧道" : "临时隧道"}</strong>
            <span>{snapshot.remote.baseUrl}</span>
            <small>{snapshot.remote.verified ? "DNS 与真实 WAV 已验证" : "等待验证"}</small>
          </div>
        </details>
      ) : null}
      <details>
        <summary>设置固定外网</summary>
        <div className="fixed-tunnel-form">
          <input
            placeholder="tts.example.com"
            value={hostname}
            onChange={(event) => setHostname(event.target.value)}
          />
          <input
            type="password"
            placeholder={
              snapshot?.fixedRemoteConfigured
                ? "令牌已保存；填写新令牌可替换"
                : "Cloudflare Tunnel 令牌"
            }
            value={token}
            onChange={(event) => setToken(event.target.value)}
          />
          <button
            className="button button--secondary"
            type="button"
            disabled={busy || !hostname || !token}
            onClick={() =>
              void run(async () => {
                await window.pcbox.reading.configureFixedRemote(hostname, token);
                setToken("");
                await window.pcbox.reading.startRemote("fixed");
              }, "固定外网已保存并连接。")
            }
          >
            保存并启动
          </button>
        </div>
      </details>
      {notice ? <p className="remote-notice">{notice}</p> : null}
    </section>
  );
}
