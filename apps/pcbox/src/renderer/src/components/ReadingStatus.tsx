import type { ReadingSnapshot } from "../../../shared/readingTypes";

export function ReadingStatus({ snapshot }: { snapshot?: ReadingSnapshot | undefined }) {
  const health = snapshot?.health;
  const entries = [
    { label: "本地服务", value: health?.ok ? "运行中" : "未启动", good: Boolean(health?.ok) },
    {
      label: "AI 模型",
      value: health?.ready ? "已就绪" : (health?.state ?? "等待中"),
      good: Boolean(health?.ready),
    },
    {
      label: "当前音色",
      value: health?.selectedVoiceName ?? "—",
      good: Boolean(health?.selectedVoiceName),
    },
    {
      label: "缓存",
      value: health?.cache
        ? `${health.cache.files} 个 / ${health.cache.gigabytes.toFixed(2)} GB`
        : "—",
      good: true,
    },
  ];
  return (
    <section className="reading-status-grid" aria-label="朗读服务状态">
      {entries.map((entry) => (
        <div key={entry.label}>
          <span className={entry.good ? "status-light is-good" : "status-light"} />
          <small>{entry.label}</small>
          <strong>{entry.value}</strong>
        </div>
      ))}
    </section>
  );
}
