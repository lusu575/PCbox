import { useEffect, useState } from "react";
import type { PreviewKind, PreviewSource } from "./types";

interface MediaPreviewProps {
  source: PreviewSource;
  kind: Extract<PreviewKind, "image" | "video" | "audio">;
}

export function MediaPreview({ source, kind }: MediaPreviewProps) {
  const [url, setUrl] = useState<string>();
  const [error, setError] = useState<string>();
  useEffect(() => {
    let active = true;
    let objectUrl: string | undefined;
    const load = async () => {
      if (source.getMediaUrl) return source.getMediaUrl();
      objectUrl = URL.createObjectURL(await source.loadBlob());
      return objectUrl;
    };
    void load()
      .then((value) => active && setUrl(value))
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : "媒体读取失败");
      });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [source]);

  if (error) return <p className="preview-error">{error}</p>;
  if (!url) return <div className="preview-loading">正在准备预览…</div>;
  if (kind === "image") return <img className="preview-image" src={url} alt={source.name} />;
  if (kind === "video") {
    // biome-ignore lint/a11y/useMediaCaption: transferred user media does not include a guaranteed caption track.
    return <video className="preview-video" src={url} controls playsInline />;
  }
  // biome-ignore lint/a11y/useMediaCaption: transferred user media does not include a guaranteed caption track.
  return <audio className="preview-audio" src={url} controls />;
}
