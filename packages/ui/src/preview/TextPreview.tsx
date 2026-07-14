import { useEffect, useState } from "react";
import type { PreviewSource } from "./types";

const MAX_TEXT_BYTES = 5 * 1024 * 1024;

export function TextPreview({ source }: { source: PreviewSource }) {
  const [text, setText] = useState("正在读取…");

  useEffect(() => {
    let active = true;
    if (source.size > MAX_TEXT_BYTES) {
      setText("文本超过 5 MB。为避免卡顿，请保存后使用编辑器打开。");
      return;
    }
    void source
      .loadBlob()
      .then((blob) => blob.text())
      .then((value) => {
        if (active) setText(value);
      })
      .catch((error: unknown) => {
        if (active) setText(error instanceof Error ? error.message : "文本读取失败");
      });
    return () => {
      active = false;
    };
  }, [source]);

  return <pre className="preview-text">{text}</pre>;
}
