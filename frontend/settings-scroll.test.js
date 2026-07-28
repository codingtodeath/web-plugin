const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const tokens = fs.readFileSync(path.join(__dirname, "src", "styles", "tokens.css"), "utf8");
const settingsTheme = fs.readFileSync(path.join(__dirname, "src", "styles", "settings-theme.css"), "utf8");
const entrypoint = fs.readFileSync(path.join(__dirname, "entrypoints", "settings", "main.tsx"), "utf8");

test("settings overrides the fixed panel viewport with document scrolling", () => {
  assert.match(tokens, /html,[\s\S]*?#root[\s\S]*?overflow:\s*hidden/);
  assert.match(entrypoint, /tokens\.css[\s\S]*?settings-theme\.css/);
  assert.match(settingsTheme, /html\s*\{[\s\S]*?height:\s*auto[\s\S]*?overflow-y:\s*auto/);
  assert.match(settingsTheme, /body,\s*#root\s*\{[\s\S]*?height:\s*auto[\s\S]*?overflow:\s*visible/);
});
