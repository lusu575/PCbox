import React from "react";
import ReactDOM from "react-dom/client";
import "@pcbox/ui/tokens.css";
import "@pcbox/ui/components.css";
import "./styles/index.css";
import { App } from "./App";

const root = document.getElementById("root");
if (!root) throw new Error("PCbox 缺少根挂载节点。");

ReactDOM.createRoot(root).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
