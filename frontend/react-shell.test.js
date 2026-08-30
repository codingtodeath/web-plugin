const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const panel = [
  fs.readFileSync(path.join(__dirname, "src", "panel", "PanelApp.tsx"), "utf8"),
  ...fs.readdirSync(path.join(__dirname, "src", "panel", "components"))
    .filter((name) => name.endsWith(".tsx"))
    .map((name) => fs.readFileSync(path.join(__dirname, "src", "panel", "components", name), "utf8")),
].join("\n");
const settings = fs.readFileSync(path.join(__dirname, "src", "settings", "SettingsApp.tsx"), "utf8");
const config = fs.readFileSync(path.join(__dirname, "wxt.config.ts"), "utf8");

for (const id of [
  "global-token-usage",
  "new-session",
  "session-count",
  "session-select-toggle",
  "session-batch-actions",
  "session-select-all",
  "session-batch-delete",
  "session-select-cancel",
  "session-list",
  "sidebar-resizer",
  "current-session-title",
  "current-session-url",
  "token-usage",
  "independent-position",
  "settings",
  "close",
  "messages",
  "chat-form",
  "plan-progress-host",
  "quote-list",
  "prompt",
  "advanced-toggle",
  "advanced-popover",
  "cross-tab-execution",
  "send",
  "confirm-overlay",
  "rename-overlay",
]) {
  assert.match(panel, new RegExp(`id="${id}"`), `React panel must retain #${id}`);
}

for (const id of [
  "settings-form",
  "backendUrl",
  "pairing-field",
  "pairingCode",
  "apiKey",
  "baseUrl",
  "model",
  "fetch-models",
  "outputDirectory",
  "backgroundExecution",
  "status",
]) {
  assert.match(settings, new RegExp(`id="${id}"`), `React settings must retain #${id}`);
}

assert.match(panel, /panel-controller\.js/);
assert.match(settings, /settings-controller\.js/);
assert.match(config, /service_worker:\s*"background\.js"/);
assert.match(
  config,
  /js:\s*\["pet-state\.js", "pet-behavior\.js", "pet-host\.js", "content\.js"\]/,
);
assert.doesNotMatch(config, /side_panel|notifications|webRequest/);

console.log("React shell compatibility tests passed");
