export type ToolGlyphName = "grid" | "voice" | "transfer";

interface ToolGlyphProps {
  type: ToolGlyphName;
}

export function ToolGlyph({ type }: ToolGlyphProps) {
  if (type === "voice") {
    return (
      <span className="tool-glyph tool-glyph--voice" aria-hidden="true">
        ◖))
      </span>
    );
  }
  if (type === "transfer") {
    return (
      <span className="tool-glyph tool-glyph--transfer" aria-hidden="true">
        ⇄
      </span>
    );
  }
  return (
    <span className="tool-glyph tool-glyph--grid" aria-hidden="true">
      ▦
    </span>
  );
}
