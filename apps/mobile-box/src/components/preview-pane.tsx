import { type PreviewSource, PreviewPane as SharedPreviewPane } from "@pcbox/ui";
import { useMemo } from "react";
import type { TransferRecord } from "../models";
import { DownloadIcon } from "./icons";

interface Props {
  busy: boolean;
  item: TransferRecord | null;
  loadBlob: (item: TransferRecord) => Promise<Blob>;
  getMediaUrl: (item: TransferRecord) => Promise<string>;
  onDownload: (item: TransferRecord) => Promise<void>;
}

export function PreviewPane({ busy, item, loadBlob, getMediaUrl, onDownload }: Props) {
  const source = useMemo<PreviewSource | undefined>(
    () =>
      item
        ? {
            id: item.id,
            name: item.name,
            mimeType: item.mimeType,
            size: item.size,
            loadBlob: () => loadBlob(item),
            getMediaUrl: () => getMediaUrl(item),
          }
        : undefined,
    [getMediaUrl, item, loadBlob],
  );

  return (
    <section className="preview surface-card" aria-labelledby="preview-title">
      <div className="section-heading">
        <div>
          <p className="eyebrow">IN-APP PREVIEW</p>
          <h2 id="preview-title">文件预览</h2>
        </div>
        {item ? (
          <button
            aria-label={`下载 ${item.name}`}
            className="icon-button"
            disabled={busy || item.status !== "completed"}
            onClick={() => void onDownload(item)}
            type="button"
          >
            <DownloadIcon />
          </button>
        ) : null}
      </div>
      <div className="preview-stage">
        <SharedPreviewPane source={source} />
      </div>
    </section>
  );
}
