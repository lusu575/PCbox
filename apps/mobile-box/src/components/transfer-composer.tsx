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
    <section className="composer chat-composer" aria-label="发送消息">
      <button
        className="chat-attach-button"
        disabled={disabled}
        onClick={() => inputRef.current?.click()}
        type="button"
        aria-label="发送文件、图片或视频"
      >
        <FileIcon />
      </button>
      <label className="chat-input">
        <textarea
          disabled={disabled}
          maxLength={1_000_000}
          placeholder="发消息到 PCbox…"
          rows={1}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              void sendText();
            }
          }}
        />
      </label>
      <button
        className="chat-send-button"
        disabled={disabled || !text.trim()}
        onClick={() => void sendText()}
        type="button"
        aria-label="发送文字"
      >
        <SendIcon />
      </button>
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
