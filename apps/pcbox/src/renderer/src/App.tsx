import { useEffect, useState } from "react";
import { Dashboard } from "./pages/Dashboard";
import { ReadingTool } from "./pages/ReadingTool";
import { TransferTool } from "./pages/TransferTool";
import { AppShell, type ToolTab } from "./shell/AppShell";

export function App() {
  const [tab, setTab] = useState<ToolTab>("dashboard");
  const [version, setVersion] = useState("…");

  useEffect(() => {
    void window.pcbox.app.getVersion().then(setVersion);
  }, []);

  return (
    <AppShell activeTab={tab} onTabChange={setTab} version={version}>
      {tab === "dashboard" ? <Dashboard onOpen={setTab} /> : null}
      {tab === "reading" ? <ReadingTool /> : null}
      {tab === "transfer" ? <TransferTool /> : null}
    </AppShell>
  );
}
