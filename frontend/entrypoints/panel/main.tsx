import React from "react";
import { createRoot } from "react-dom/client";
import "../../src/styles/tokens.css";
import "../../src/styles/panel-runtime.css";
import "../../src/styles/panel-theme.css";
import { PanelApp } from "../../src/panel/PanelApp";

const root = document.getElementById("root");
if (!root) throw new Error("Panel root is missing");

createRoot(root).render(
  <React.StrictMode>
    <PanelApp />
  </React.StrictMode>,
);
