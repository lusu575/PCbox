import { useEffect, useRef, useState } from "react";
import type { TransferRecord } from "../models";
import { formatBytes, formatTime } from "../utils/format";
import { FileIcon } from "./icons";

interface Props {
  items: TransferRecord[];
  onSelect: (id: string) => void;
  selectedId?: string;
  getMediaUrl: (item: TransferRecord) => Promise<string>;
}

const STATUS_LABEL: Record<TransferRecord["status"], string> = {
  completed: "已完成",
  failed: "失败",
  pending: "等待中",
  transferring: "传输中",
};

export function TransferList({ items, onSelect, selectedId, getMediaUrl }: Props) {
  const scrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (items.length === 0) return;
    const thread = scrollRef.current;
    if (!thread) return;
    if (typeof thread.scrollTo === "function") {
      thread.scrollTo({ top: thread.scrollHeight, behavior: "smooth" });
    } else {
      thread.scrollTop = thread.scrollHeight;
    }
  }, [items]);

  return (
    <section className="history chat-history" aria-labelledby="history-title">
      <div className="section-heading">
        <div>
          <p className="eyebrow">PCBOX CHAT</p>
          <h2 id="history-title">PCbox ↔ 手机box</h2>
        </div>
        <span className="count-badge">{items.length}</span>
      </div>
      {items.length === 0 ? (
        <div className="empty-state">
          <FileIcon />
          <strong>还没有聊天记录</strong>
          <span>在下方发送文字、图片、视频或文档。</span>
        </div>
      ) : (
        <div className="transfer-items chat-thread" role="log" ref={scrollRef}>
          {items.map((item) => {
            const outgoing = item.direction === "outgoing";
            return (
              <article
                className={`chat-message ${outgoing ? "outgoing" : "incoming"}`}
                key={item.id}
              >
                <span className="chat-author">{outgoing ? "手机box" : "PCbox"}</span>
                <button
                  aria-current={selectedId === item.id ? "true" : undefined}
                  className={`chat-bubble ${selectedId === item.id ? "selected" : ""}`}
                  onClick={() => onSelect(item.id)}
                  type="button"
                >
                  {item.kind === "text" ? (
                    <span className="chat-text">{item.text || "文字消息"}</span>
                  ) : (
                    <ChatFile item={item} getMediaUrl={getMediaUrl} />
                  )}
                </button>
                <span className="chat-meta">
                  {formatTime(item.createdAt)}
                  {item.kind === "file" ? ` · ${formatBytes(item.size)}` : ""} ·{" "}
                  {STATUS_LABEL[item.status]}
                </span>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}

function ChatFile({
  item,
  getMediaUrl,
}: {
  item: TransferRecord;
  getMediaUrl: (item: TransferRecord) => Promise<string>;
}) {
  const [imageUrl, setImageUrl] = useState<string>();
  useEffect(() => {
    if (!item.mimeType.startsWith("image/")) return;
    let active = true;
    void getMediaUrl(item).then((url) => {
      if (active) setImageUrl(url);
    });
    return () => {
      active = false;
    };
  }, [getMediaUrl, item]);
  return (
    <span className="chat-file">
      {imageUrl ? (
        <img src={imageUrl} alt={item.name} />
      ) : (
        <span className="file-tile">
          <FileIcon />
        </span>
      )}
      <span className="item-copy">
        <strong>{item.name}</strong>
        <small>{item.mimeType.startsWith("image/") ? "图片" : "文件"}</small>
      </span>
    </span>
  );
}
