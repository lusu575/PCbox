import { useEffect, useState } from "react";
import type { ReadingSnapshot } from "../../../shared/readingTypes";

interface ReadingControlsProps {
  snapshot?: ReadingSnapshot | undefined;
  busy: boolean;
  onSpeed: (speed: number) => void;
  onClearCache: () => void;
}

export function ReadingControls({ snapshot, busy, onSpeed, onClearCache }: ReadingControlsProps) {
  const [speed, setSpeed] = useState(snapshot?.health?.speed ?? 1);
  useEffect(() => setSpeed(snapshot?.health?.speed ?? 1), [snapshot?.health?.speed]);
  return (
    <section className="reading-panel settings-panel">
      <header>
        <div>
          <span className="panel-number">03</span>
          <strong>朗读参数</strong>
        </div>
        <small>即时生效，不清空缓存</small>
      </header>
      <label className="speed-control" htmlFor="reading-speed">
        <span>
          <strong>语速</strong>
          <small>0.75x — 1.35x</small>
        </span>
        <output>{speed.toFixed(2)}x</output>
      </label>
      <input
        id="reading-speed"
        type="range"
        min="0.75"
        max="1.35"
        step="0.05"
        value={speed}
        disabled={busy || !snapshot?.health}
        onChange={(event) => setSpeed(Number(event.target.value))}
        onPointerUp={() => onSpeed(speed)}
        onKeyUp={() => onSpeed(speed)}
      />
      <div className="metrics-strip">
        <div>
          <small>队列</small>
          <strong>{snapshot?.health?.performance?.waiting ?? 0}</strong>
        </div>
        <div>
          <small>上次生成</small>
          <strong>
            {snapshot?.health?.performance?.lastGenerationSeconds?.toFixed(1) ?? "—"}s
          </strong>
        </div>
        <div>
          <small>首段音频</small>
          <strong>
            {snapshot?.health?.performance?.lastFirstAudioSeconds?.toFixed(1) ?? "—"}s
          </strong>
        </div>
      </div>
      <button
        className="button button--danger-ghost"
        type="button"
        disabled={busy || !snapshot?.health}
        onClick={onClearCache}
      >
        清理朗读缓存
      </button>
    </section>
  );
}
