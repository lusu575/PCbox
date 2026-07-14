import type { TransferItem } from "@pcbox/protocol";
import { EmptyState, FileBadge, formatBytes } from "@pcbox/ui";

interface TransferListProps {
  items: TransferItem[];
  selectedId?: string | undefined;
  onSelect: (item: TransferItem) => void;
}

export function TransferList({ items, selectedId, onSelect }: TransferListProps) {
  if (items.length === 0) {
    return (
      <EmptyState
        icon="⇄"
        title="还没有互传记录"
        detail="发一段文字或选择文件，手机box 配对后就能马上看到。"
      />
    );
  }
  return (
    <div className="transfer-list" role="listbox" aria-label="互传记录">
      {items.map((item) => (
        <button
          className={selectedId === item.id ? "transfer-row is-selected" : "transfer-row"}
          type="button"
          key={item.id}
          onClick={() => onSelect(item)}
          role="option"
          aria-selected={selectedId === item.id}
        >
          <FileBadge name={item.name} mimeType={item.contentType} />
          <span className="transfer-row__body">
            <strong>{item.name}</strong>
            <small>
              {item.sender} · {formatBytes(item.size)}
            </small>
          </span>
          <time dateTime={item.createdAt}>
            {new Date(item.createdAt).toLocaleTimeString("zh-CN", {
              hour: "2-digit",
              minute: "2-digit",
            })}
          </time>
        </button>
      ))}
    </div>
  );
}
