import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@pcbox/ui/tokens.css";
import "@pcbox/ui/components.css";
import "./styles/base.css";
import "./styles/components.css";
import "./styles/responsive.css";
import App from "./App";

const root = document.getElementById("root");
if (!root) throw new Error("手机box 缺少根挂载节点。");

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
