const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const content = fs.readFileSync(path.join(__dirname, "content.js"), "utf8");
const background = fs.readFileSync(path.join(__dirname, "background.js"), "utf8");

assert.match(content, /let panelInputPassthrough = false/);
assert.match(content, /message\.type === "SET_PANEL_INPUT_PASSTHROUGH"/);
assert.match(content, /host\.style\.pointerEvents = panelInputPassthrough \? "none" : "auto"/);

const wrapper = background.match(/async function executePageAction[\s\S]*?\n\}/)?.[0] || "";
assert.match(wrapper, /action\?\.name === "click" \|\| action\?\.name === "type"/);
assert.match(wrapper, /setPanelInputPassthrough\(tabId, true\)/);
assert.match(wrapper, /finally/);
assert.match(wrapper, /setPanelInputPassthrough\(tabId, false\)/);
assert.equal(
  (background.match(/scrollRejection \|\| await executePageAction/g) || []).length,
  2,
  "both streaming and non-streaming action loops must use panel passthrough",
);
assert.match(background, /function watchForTabOpenedByClick/);
assert.match(background, /NEW_TAB_DETECTION_TIMEOUT_MS = 900/);
assert.doesNotMatch(
  background.match(/async function executeAccessibilityAction[\s\S]*?\n\}/)?.[0] || "",
  /attempt < 30/,
  "ordinary clicks must not poll for a new tab for three seconds",
);

console.log("panel action passthrough tests passed");
