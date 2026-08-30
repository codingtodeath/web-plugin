import { defineConfig } from "wxt";

export default defineConfig({
  modules: ["@wxt-dev/module-react"],
  manifestVersion: 3,
  publicDir: ".wxt-runtime",
  manifest: {
    name: "SuperWeb 网页助手",
    version: "0.1.0",
    description: "A floating, page-aware web agent.",
    permissions: ["activeTab", "debugger", "scripting", "storage", "tabs"],
    host_permissions: [
      "http://127.0.0.1/*",
      "http://localhost/*",
    ],
    background: {
      service_worker: "background.js",
    },
    action: {
      default_title: "打开 SuperWeb 网页助手",
    },
    options_page: "settings.html",
    content_scripts: [
      {
        matches: ["http://*/*", "https://*/*"],
        js: ["pet-state.js", "pet-behavior.js", "pet-host.js", "content.js"],
        run_at: "document_idle",
      },
    ],
    web_accessible_resources: [
      {
        resources: [
          "panel.html",
          "assets/*",
          "panel-controller.js",
          "markdown-table.js",
          "markdown-list.js",
          "ui-state.js",
          "conversation-scroll.js",
          "pet-host.css",
        ],
        matches: ["http://*/*", "https://*/*"],
      },
    ],
  },
});
