import type { ReactNode } from "react";
import type { ToolTab } from "../shell/AppShell";
import { ToolGlyph } from "../shell/ToolGlyph";

interface ToolCardProps {
  tab: Exclude<ToolTab, "dashboard">;
  title: string;
  label: string;
  detail: string;
  status: ReactNode;
  onOpen: (tab: ToolTab) => void;
}

export function ToolCard({ tab, title, label, detail, status, onOpen }: ToolCardProps) {
  return (
    <article className="tool-card">
      <div className="tool-card__top">
        <ToolGlyph type={tab === "reading" ? "voice" : "transfer"} />
        <span className="tool-card__label">{label}</span>
      </div>
      <h2>{title}</h2>
      <p>{detail}</p>
      <div className="tool-card__footer">
        {status}
        <button
          className="icon-button"
          type="button"
          onClick={() => onOpen(tab)}
          aria-label={`打开${title}`}
        >
          ↗
        </button>
      </div>
    </article>
  );
}
