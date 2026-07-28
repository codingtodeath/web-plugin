import React from "react";
import { createRoot } from "react-dom/client";
import "../../src/styles/tokens.css";
import "../../src/styles/settings-runtime.css";
import "../../src/styles/settings-theme.css";
import { SettingsApp } from "../../src/settings/SettingsApp";

const root = document.getElementById("root");
if (!root) throw new Error("Settings root is missing");

createRoot(root).render(
  <React.StrictMode>
    <SettingsApp />
  </React.StrictMode>,
);
