const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const content = fs.readFileSync(path.join(__dirname, "content.js"), "utf8");
const panel = fs.readFileSync(path.join(__dirname, "src", "controllers", "panel-controller.js"), "utf8");
const background = fs.readFileSync(path.join(__dirname, "background.js"), "utf8");

const closeHandler = panel.match(/document\.getElementById\("close"\)\.addEventListener\("click",[\s\S]*?\n\}\);/)?.[0] || "";
assert.match(closeHandler, /parent\.postMessage\(\{ type: "SUPERWEB_CLOSE_PANEL_REQUEST" \}/);
assert.match(closeHandler, /chrome\.runtime\.sendMessage\([\s\S]*?\.catch\(\(\) => \{\}\)/);

const localCloseHandler = content.match(/if \(event\.data\?\.type === "SUPERWEB_CLOSE_PANEL_REQUEST"\)[\s\S]*?\n\s*return;/)?.[0] || "";
assert.match(localCloseHandler, /removePanel\(\)/);
assert.match(localCloseHandler, /chrome\.runtime\.sendMessage/);
assert.ok(
  localCloseHandler.indexOf("removePanel()") < localCloseHandler.indexOf("chrome.runtime.sendMessage"),
  "the panel must close locally before global state persistence",
);
assert.match(content, /event\.source !== panelFrame\?\.contentWindow/);

const backgroundCloseHandler = background.match(/if \(message\.type === "CLOSE_PANEL"\)[\s\S]*?return true;/)?.[0] || "";
assert.match(backgroundCloseHandler, /Number\(message\.tabId\)/);
assert.match(backgroundCloseHandler, /setGlobalPanelOpen\(false, sourceTabId\)/);

console.log("panel close tests passed");
