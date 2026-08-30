const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const panelHtml = fs.readFileSync(path.join(__dirname, "src", "panel", "components", "AdvancedPopover.tsx"), "utf8");
const panelJs = fs.readFileSync(path.join(__dirname, "src", "controllers", "panel-controller.js"), "utf8");
const background = fs.readFileSync(path.join(__dirname, "background.js"), "utf8");
const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, "manifest.baseline.json"), "utf8"));
const agent = fs.readFileSync(path.join(__dirname, "..", "backend", "app", "agent.py"), "utf8");

assert.match(panelHtml, /id="cross-tab-execution"[^>]*type="checkbox"[^>]*role="switch"/);
assert.match(panelHtml, /跨标签页/);
assert.match(panelHtml, /仅限当前浏览器窗口/);
assert.match(panelJs, /crossTabExecution:\s*Boolean\(crossTabExecution\)/);
assert.match(panelJs, /crossTabExecution,/);
assert.match(background, /getBrowserTabMetadata\([\s\S]*?chrome\.tabs\.query\(\{ windowId: scopeWindowId \}\)/);
assert.match(background, /agent_switch:\s*Boolean\(result\.agent_tab_switch\)/);
assert.match(background, /if \(event\.agent_switch\) await switchRunExecutionTab/);
assert.doesNotMatch(
  background.match(/async function switchRunExecutionTab[\s\S]*?\n\}/)?.[0] || "",
  /chrome\.tabs\.update/,
  "logical Agent tab switches must not steal browser focus",
);
const navigationHandoff = background.match(/async function transferRunToTab[\s\S]*?\n\}/)?.[0] || "";
assert.match(navigationHandoff, /shouldFollowOpenedTab/);
assert.match(navigationHandoff, /chrome\.tabs\.update\(newTabId, \{ active: true \}\)/);
assert.match(navigationHandoff, /moveRegisteredRun\(run, newTabId\)/);
assert.doesNotMatch(navigationHandoff, /if \(run\.crossTabExecution\)/);
assert.match(background, /selectOpenedTab\(candidates, sourceTab\.id\)/);
assert.match(background, /crossTabExecution:\s*Boolean\(task\.crossTabExecution\)/);
assert.match(background, /run\.scopeWindowId = newWindowId/);
assert.ok(manifest.permissions.includes("tabs"));
assert.match(agent, /switch_tab/);
assert.match(agent, /item\.tab_id for item in request\.browser_tabs if item\.available/);

console.log("cross-tab integration tests passed");
