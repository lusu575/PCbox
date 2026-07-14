import { FileBadge } from "../primitives/FileBadge";
import { classifyPreview, formatBytes } from "./fileKinds";
import { MediaPreview } from "./MediaPreview";
import { OfficePreview } from "./OfficePreview";
import { PdfPreview } from "./PdfPreview";
import { TextPreview } from "./TextPreview";
import type { PreviewSource } from "./types";

export function PreviewPane({ source }: { source?: PreviewSource | undefined }) {
  if (!source) {
    return (
      <div className="preview-placeholder">
        <span aria-hidden="true">⌁</span>
        <p>选中一条记录，在这里直接预览</p>
      </div>
    );
  }
  const kind = classifyPreview(source.name, source.mimeType);
  return (
    <section className="preview-pane" aria-label={`${source.name} 预览`}>
      <header className="preview-pane__header">
        <FileBadge name={source.name} mimeType={source.mimeType} />
        <div>
          <strong>{source.name}</strong>
          <small>{formatBytes(source.size)}</small>
        </div>
      </header>
      <div className="preview-pane__body">
        {kind === "text" ? <TextPreview source={source} /> : null}
        {kind === "image" || kind === "video" || kind === "audio" ? (
          <MediaPreview source={source} kind={kind} />
        ) : null}
        {kind === "pdf" ? <PdfPreview source={source} /> : null}
        {kind === "document" || kind === "sheet" ? (
          <OfficePreview source={source} kind={kind} />
        ) : null}
        {kind === "unknown" ? (
          <p className="preview-unsupported">此格式暂不支持内置预览，但仍可正常保存和互传。</p>
        ) : null}
      </div>
    </section>
  );
}
