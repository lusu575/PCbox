import { StatusPill } from "@pcbox/ui";
import { useState } from "react";
import { PageHeader } from "../components/PageHeader";
import { ReadingConnections } from "../components/ReadingConnections";
import { ReadingControls } from "../components/ReadingControls";
import { ReadingRemote } from "../components/ReadingRemote";
import { ReadingStatus } from "../components/ReadingStatus";
import { VoicePicker } from "../components/VoicePicker";
import { useReadingSnapshot } from "../hooks/useReadingSnapshot";

export function ReadingTool() {
  const { snapshot, setSnapshot, error, refresh } = useReadingSnapshot();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string>();
  const run = async (task: () => Promise<unknown>, success: string) => {
    setBusy(true);
    setNotice(undefined);
    try {
      await task();
      setNotice(success);
      window.setTimeout(() => void refresh(), 900);
    } catch (reason) {
      setNotice(reason instanceof Error ? reason.message : "操作失败");
    } finally {
      setBusy(false);
    }
  };
  const ready = Boolean(snapshot?.health?.ready);
  return (
    <div className="page reading-page">
      <PageHeader
        eyebrow={`AI READER / ENGINE ${snapshot?.sourceVersion ?? "1.3.4"}`}
        title="AI朗读"
        detail="旧应用入口已经被原生 PCbox 工作台替代。IndexTTS2 引擎继续独立运行，日常控制、音色和手机连接都在这里完成。"
        actions={
          <>
            <StatusPill
              label={ready ? "模型就绪" : snapshot?.health?.ok ? "正在预热" : "服务未启动"}
              tone={ready ? "good" : "neutral"}
            />
            <button
              className="button button--secondary"
              type="button"
              disabled={busy || snapshot?.managed}
              onClick={() =>
                void run(
                  () => window.pcbox.reading.installManaged().then(setSnapshot),
                  "AI 朗读已迁移到 PCbox，旧应用不再是运行依赖。",
                )
              }
            >
              {snapshot?.managed
                ? "PCbox 已接管"
                : snapshot?.migrating
                  ? "正在迁移…"
                  : "迁移到 PCbox"}
            </button>
          </>
        }
      />
      {notice || error || snapshot?.error ? (
        <div className="notice-bar" role="status">
          {notice ?? error ?? snapshot?.error}
        </div>
      ) : null}
      <div className="reading-workspace">
        <section className={ready ? "reader-launch is-ready" : "reader-launch"}>
          <div className="launch-copy">
            <span className="panel-kicker">
              <i className="pulse-dot" /> ENGINE CONTROL
            </span>
            <h2>{ready ? "引擎已就绪" : snapshot?.health?.ok ? "正在加载模型" : "启动朗读服务"}</h2>
            <p>
              {ready
                ? "手机端现在可以连接并开始朗读。"
                : "模型只在需要时运行，启动过程不会阻塞其他工具。"}
            </p>
          </div>
          <button
            className="reader-power"
            type="button"
            aria-label={snapshot?.health?.ok ? "停止朗读服务" : "启动朗读服务"}
            disabled={busy || !snapshot?.configured}
            onClick={() =>
              void run(
                snapshot?.health?.ok ? window.pcbox.reading.stop : window.pcbox.reading.start,
                snapshot?.health?.ok ? "朗读服务已停止。" : "朗读服务正在后台启动。",
              )
            }
          >
            <span>{snapshot?.health?.ok ? "■" : "▶"}</span>
            <strong>{snapshot?.health?.ok ? "停止服务" : "启动服务"}</strong>
          </button>
          <div className="launch-path">
            <small>运行目录</small>
            <strong title={snapshot?.root}>
              {snapshot?.configured ? snapshot.root : "等待迁移到 PCbox"}
            </strong>
          </div>
        </section>
        <VoicePicker
          voices={snapshot?.voices ?? []}
          busy={busy}
          onSelect={(voice) =>
            void run(() => window.pcbox.reading.selectVoice(voice), `已切换到音色“${voice.name}”。`)
          }
        />
        <section className="reading-status-shell">
          <header>
            <span className="panel-number">01</span>
            <strong>引擎状态</strong>
          </header>
          <ReadingStatus snapshot={snapshot} />
        </section>
        <ReadingControls
          snapshot={snapshot}
          busy={busy}
          onSpeed={(speed) =>
            void run(
              () => window.pcbox.reading.setSpeed(speed),
              `语速已调整为 ${speed.toFixed(2)}x。`,
            )
          }
          onClearCache={() => {
            if (window.confirm("确定清理朗读音频缓存？模型与音色不会删除。"))
              void run(window.pcbox.reading.clearCache, "朗读缓存已清理。");
          }}
        />
        <ReadingConnections snapshot={snapshot} />
        <ReadingRemote snapshot={snapshot} onChanged={refresh} />
      </div>
      {snapshot?.recentLogs.length ? (
        <details className="diagnostics">
          <summary>运行诊断（{snapshot.recentLogs.length}）</summary>
          <pre>{snapshot.recentLogs.join("\n")}</pre>
        </details>
      ) : null}
    </div>
  );
}
