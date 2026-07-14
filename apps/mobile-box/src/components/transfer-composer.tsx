import { useRef, useState } from "react";
import { FileIcon, SendIcon } from "./icons";

interface Props {
  disabled: boolean;
  onSendFiles: (files: File[]) => Promise<void>;
  onSendText: (text: string) => Promise<boolean>;
}

export function TransferComposer({ disabled, onSendFiles, onSendText }: Props) {
  const [text, setText] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  async function sendText() {
    const value = text.trim();
    if (!value || disabled) return;
    if (await onSendText(value)) setText("");
  }

  return (
    <section className="composer" aria-labelledby="send-title">
      <div className="section-heading">
        <div>
          <p className="eyebrow">SEND TO PCBOX</p>
          <h2 id="send-title">现在发送</h2>
        </div>
        <span className="secure-chip">本地直连</span>
      </div>
      <label className="field composer-field">
        <span>文字内容</span>
        <textarea
          disabled={disabled}
          maxLength={1_000_000}
          placeholder="粘贴链接、验证码或一段文字…"
          rows={4}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
      </label>
      <div className="action-row quick-actions">
        <button
          className="quick-action quick-action--file"
          disabled={disabled}
          onClick={() => inputRef.current?.click()}
          type="button"
        >
          <span>
            <FileIcon />
          </span>
          <strong>选择文件</strong>
          <small>图片、视频与文档</small>
        </button>
        <button
          className="quick-action quick-action--text"
          disabled={disabled || !text.trim()}
          onClick={() => void sendText()}
          type="button"
        >
          <span>
            <SendIcon />
          </span>
          <strong>发送文字</strong>
          <small>链接、验证码或片段</small>
        </button>
      </div>
      <input
        ref={inputRef}
        className="visually-hidden"
        disabled={disabled}
        multiple
        onChange={(event) => {
          const files = Array.from(event.target.files || []);
          if (files.length) void onSendFiles(files);
          event.target.value = "";
        }}
        type="file"
      />
    </section>
  );
}
