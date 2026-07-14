import { useState } from "react";

interface TransferComposerProps {
  busy: boolean;
  onText: (text: string) => Promise<void>;
  onFiles: () => Promise<void>;
}

export function TransferComposer({ busy, onText, onFiles }: TransferComposerProps) {
  const [text, setText] = useState("");
  const submit = async () => {
    const value = text.trim();
    if (!value) return;
    await onText(value);
    setText("");
  };
  return (
    <section className="transfer-composer" aria-label="发送消息">
      <button
        className="chat-attach-button"
        type="button"
        disabled={busy}
        onClick={onFiles}
        aria-label="发送文件、图片或视频"
        title="发送文件、图片或视频"
      >
        ＋
      </button>
      <textarea
        id="handoff-text"
        aria-label="消息内容"
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && !event.shiftKey) {
            event.preventDefault();
            void submit();
          }
        }}
        placeholder="发消息到手机box…"
        rows={1}
        maxLength={1_048_576}
      />
      <button
        className="chat-send-button"
        type="button"
        disabled={busy || !text.trim()}
        onClick={() => void submit()}
        aria-label="发送文字"
      >
        ↑
      </button>
    </section>
  );
}
