import { useEffect, useRef, useState } from "react";
import type { PreviewSource } from "./types";

export function PdfPreview({ source }: { source: PreviewSource }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [pageCount, setPageCount] = useState(0);
  const [error, setError] = useState<string>();

  useEffect(() => {
    let cancelled = false;
    void Promise.all([import("pdfjs-dist"), source.loadBlob()])
      .then(async ([pdfjs, blob]) => {
        pdfjs.GlobalWorkerOptions.workerSrc = new URL(
          "pdfjs-dist/build/pdf.worker.min.mjs",
          import.meta.url,
        ).toString();
        const pdf = await pdfjs.getDocument({ data: await blob.arrayBuffer() }).promise;
        if (cancelled) return;
        setPageCount(pdf.numPages);
        const page = await pdf.getPage(1);
        const viewport = page.getViewport({ scale: 1.45 });
        const canvas = canvasRef.current;
        const context = canvas?.getContext("2d");
        if (!canvas || !context || cancelled) return;
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        await page.render({ canvas, canvasContext: context, viewport }).promise;
      })
      .catch((reason: unknown) => {
        if (!cancelled) setError(reason instanceof Error ? reason.message : "PDF 预览失败");
      });
    return () => {
      cancelled = true;
    };
  }, [source]);

  if (error) return <p className="preview-error">{error}</p>;
  return (
    <div className="preview-pdf">
      <canvas ref={canvasRef} aria-label={`${source.name} 第 1 页`} />
      {pageCount > 1 ? <p>当前展示第 1 页，共 {pageCount} 页。保存后可查看完整文档。</p> : null}
    </div>
  );
}
