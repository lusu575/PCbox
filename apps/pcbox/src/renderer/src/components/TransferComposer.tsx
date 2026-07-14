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
    <section className="transfer-composer">
      <label htmlFor="handoff-text">发送文字到手机box</label>
      <textarea
        id="handoff-text"
        value={text}
        onChange={(event) => setText(event.target.value)}
        placeholder="粘贴网址、代码片段、备忘文字…"
        maxLength={1_048_576}
      />
      <div>
        <button
          className="button button--secondary"
          type="button"
          disabled={busy}
          onClick={onFiles}
        >
          ＋ 选择文件
        </button>
        <button
          className="button button--primary"
          type="button"
          disabled={busy || !text.trim()}
          onClick={() => void submit()}
        >
          发送文字 →
        </button>
      </div>
    </section>
  );
}
