const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const read = (relativePath) => fs.readFileSync(path.join(__dirname, relativePath), "utf8");
const composer = read("src/panel/components/Composer.tsx");
const advanced = read("src/panel/components/AdvancedPopover.tsx");
const controller = read("src/controllers/panel-controller.js");
const runtimeStyles = read("src/styles/panel-runtime.css");

test("composer reserves a toolbar below a one-line expanding prompt", () => {
  assert.match(composer, /className="composer-surface"/);
  assert.match(composer, /<textarea id="prompt" rows=\{1\}/);
  assert.match(composer, /className="composer-toolbar"/);
  assert.match(composer, /className="composer-actions"/);
  assert.ok(
    composer.indexOf("<textarea") < composer.indexOf('className="composer-toolbar"'),
    "the toolbar should remain below the text entry area",
  );
  assert.match(runtimeStyles, /\.composer-surface:focus-within/);
  assert.match(runtimeStyles, /#prompt\s*\{[\s\S]*max-height:\s*147px/);
});

test("prompt auto-resizes from one through seven visible lines", () => {
  assert.match(controller, /const PROMPT_MAX_VISIBLE_LINES = 7/);
  assert.match(controller, /function resizePrompt\(\)/);
  assert.match(controller, /prompt\.scrollHeight/);
  assert.match(controller, /prompt\.addEventListener\("input", resizePrompt\)/);
  assert.match(controller, /window\.addEventListener\("resize"[\s\S]*resizePrompt\(\)/);
});

test("composer actions are compact circular icon controls with accessible labels", () => {
  assert.match(composer, /id="send-icon"/);
  assert.match(composer, /id="send-label" className="visually-hidden"/);
  assert.match(advanced, /<svg viewBox="0 0 20 20"/);
  assert.match(advanced, /<span className="visually-hidden">高级设置<\/span>/);
  assert.match(runtimeStyles, /\.advanced-toggle\s*\{[\s\S]*border-radius:\s*50%/);
  assert.match(runtimeStyles, /#send\s*\{[\s\S]*border-radius:\s*50%/);
  assert.match(controller, /function renderSendButton\(label, icon, stateName\)/);
});
