import DOMPurify from "dompurify";
import { useEffect, useState } from "react";
import type { PreviewKind, PreviewSource } from "./types";

interface OfficePreviewProps {
  source: PreviewSource;
  kind: Extract<PreviewKind, "document" | "sheet">;
}

async function renderDocument(source: PreviewSource) {
  const [{ default: mammoth }, blob] = await Promise.all([import("mammoth"), source.loadBlob()]);
  const result = await mammoth.convertToHtml({ arrayBuffer: await blob.arrayBuffer() });
  return DOMPurify.sanitize(result.value, { USE_PROFILES: { html: true } });
}

async function renderSheet(source: PreviewSource) {
  const [xlsx, blob] = await Promise.all([import("xlsx"), source.loadBlob()]);
  const book = xlsx.read(await blob.arrayBuffer(), { type: "array", cellFormula: false });
  const name = book.SheetNames[0];
  if (!name) return "<p>工作簿中没有可预览的工作表。</p>";
  const sheet = book.Sheets[name];
  if (!sheet) return "<p>工作表读取失败。</p>";
  const html = xlsx.utils.sheet_to_html(sheet, { id: "pcbox-sheet" });
  return DOMPurify.sanitize(html, { USE_PROFILES: { html: true } });
}

export function OfficePreview({ source, kind }: OfficePreviewProps) {
  const [html, setHtml] = useState<string>();
  const [error, setError] = useState<string>();

  useEffect(() => {
    let active = true;
    const renderer = kind === "document" ? renderDocument : renderSheet;
    void renderer(source)
      .then((value) => {
        if (active) setHtml(value);
      })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : "文档预览失败");
      });
    return () => {
      active = false;
    };
  }, [kind, source]);

  if (error) return <p className="preview-error">{error}</p>;
  if (!html) return <div className="preview-loading">正在解析文档…</div>;
  // biome-ignore lint/security/noDangerouslySetInnerHtml: both DOCX and workbook output is sanitized by DOMPurify immediately before render.
  return <article className="preview-office" dangerouslySetInnerHTML={{ __html: html }} />;
}
