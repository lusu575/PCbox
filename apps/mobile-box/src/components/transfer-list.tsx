import type { TransferRecord } from "../models";
import { formatBytes, formatTime } from "../utils/format";
import { FileIcon } from "./icons";

interface Props {
  items: TransferRecord[];
  onSelect: (id: string) => void;
  selectedId?: string;
}

const STATUS_LABEL: Record<TransferRecord["status"], string> = {
  completed: "已完成",
  failed: "失败",
  pending: "等待中",
  transferring: "传输中",
};

export function TransferList({ items, onSelect, selectedId }: Props) {
  return (
    <section className="history surface-card" aria-labelledby="history-title">
      <div className="section-heading">
        <div>
          <p className="eyebrow">RECENT HANDOFFS</p>
          <h2 id="history-title">最近互传</h2>
        </div>
        <span className="count-badge">{items.length}</span>
      </div>
      {items.length === 0 ? (
        <div className="empty-state">
          <FileIcon />
          <strong>还没有传输记录</strong>
          <span>从上方发送文字或文件开始吧。</span>
        </div>
      ) : (
        <div className="transfer-items">
          {items.map((item) => (
            <button
              aria-current={selectedId === item.id ? "true" : undefined}
              className={`transfer-item ${selectedId === item.id ? "selected" : ""}`}
              key={item.id}
              onClick={() => onSelect(item.id)}
              type="button"
            >
              <span className="file-tile">
                <FileIcon />
              </span>
              <span className="item-copy">
                <strong>{item.name}</strong>
                <small>
                  {item.direction === "incoming" ? "来自电脑" : "发往电脑"} ·{" "}
                  {formatBytes(item.size)} · {formatTime(item.createdAt)}
                </small>
              </span>
              <span className={`status-dot ${item.status}`}>{STATUS_LABEL[item.status]}</span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
