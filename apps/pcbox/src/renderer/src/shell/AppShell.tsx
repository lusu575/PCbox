import type { ReactNode } from "react";
import { navigationRegistry, type ToolTab } from "../tools/registry";
import { ToolGlyph } from "./ToolGlyph";

export type { ToolTab } from "../tools/registry";

interface AppShellProps {
  activeTab: ToolTab;
  onTabChange: (tab: ToolTab) => void;
  version: string;
  children: ReactNode;
}

export function AppShell({ activeTab, onTabChange, version, children }: AppShellProps) {
  return (
    <div className="app-shell">
      <aside className="tool-rail">
        <div className="brand-lockup">
          <span className="brand-mark">
            <img src="./icon.png" alt="" />
          </span>
          <div>
            <strong>PCbox</strong>
            <small>LOCAL UTILITY CABINET</small>
          </div>
        </div>
        <nav className="tool-tabs" aria-label="PCbox 工具 Tab">
          {navigationRegistry.map((tab) => (
            <button
              className={activeTab === tab.id ? "tool-tab is-active" : "tool-tab"}
              key={tab.id}
              type="button"
              onClick={() => onTabChange(tab.id)}
              aria-current={activeTab === tab.id ? "page" : undefined}
            >
              <ToolGlyph type={tab.glyph} />
              <span>
                <strong>{tab.label}</strong>
                <small>{tab.detail}</small>
              </span>
            </button>
          ))}
        </nav>
        <footer className="rail-footer">
          <span className="pulse-dot" />
          <span>本地工具柜在线</span>
          <small>BUILD v{version}</small>
        </footer>
      </aside>
      <main className="app-stage">{children}</main>
    </div>
  );
}
