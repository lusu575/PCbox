import type { TransferItem } from "@pcbox/protocol";
import { EmptyState, FileBadge, formatBytes } from "@pcbox/ui";
import { useEffect, useRef, useState } from "react";

interface TransferListProps {
  items: TransferItem[];
  selectedId?: string | undefined;
  onSelect: (item: TransferItem) => void;
}

export function TransferList({ items, selectedId, onSelect }: TransferListProps) {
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
  if (items.length === 0) {
    return (
      <EmptyState icon="⇄" title="还没有互传记录" detail="像聊天一样发送文字、图片、视频和文档。" />
    );
  }
  return (
    <div className="transfer-list chat-thread" role="log" aria-label="互传聊天记录" ref={scrollRef}>
      {items.map((item) => {
        const outgoing = item.sender === "PCbox";
        return (
          <article
            className={`chat-message ${outgoing ? "is-outgoing" : "is-incoming"}`}
            key={item.id}
          >
            <span className="chat-sender">{outgoing ? "PCbox" : item.sender}</span>
            <button
              className={`chat-bubble ${selectedId === item.id ? "is-selected" : ""}`}
              type="button"
              onClick={() => onSelect(item)}
              aria-label={`查看 ${item.name}`}
            >
              {item.kind === "text" ? (
                <span className="chat-text">{item.textPreview || "文字消息"}</span>
              ) : (
                <ChatFile item={item} />
              )}
            </button>
            <span className="chat-meta">
              <time dateTime={item.createdAt}>
                {new Date(item.createdAt).toLocaleTimeString("zh-CN", {
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </time>
              {item.kind === "file" ? ` · ${formatBytes(item.size)}` : ""}
            </span>
          </article>
        );
      })}
    </div>
  );
}

function ChatFile({ item }: { item: TransferItem }) {
  const [imageUrl, setImageUrl] = useState<string>();
  useEffect(() => {
    if (!item.contentType.startsWith("image/")) return;
    let currentUrl: string | undefined;
    let active = true;
    void window.pcbox.transfer.load(item.id).then((bytes) => {
      if (!active) return;
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      currentUrl = URL.createObjectURL(new Blob([copy.buffer], { type: item.contentType }));
      setImageUrl(currentUrl);
    });
    return () => {
      active = false;
      if (currentUrl) URL.revokeObjectURL(currentUrl);
    };
  }, [item.contentType, item.id]);

  return (
    <span className="chat-file">
      {imageUrl ? (
        <img src={imageUrl} alt={item.name} />
      ) : (
        <FileBadge name={item.name} mimeType={item.contentType} />
      )}
      <span>
        <strong>{item.name}</strong>
        <small>{item.contentType.startsWith("image/") ? "图片" : "文件"}</small>
      </span>
    </span>
  );
}
