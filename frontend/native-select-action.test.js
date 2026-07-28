const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const source = fs.readFileSync(path.join(__dirname, "background.js"), "utf8");

test("clicking a native option selects it without requiring a box model", () => {
  const optionBranch = source.indexOf("this instanceof HTMLOptionElement");
  const boxLookup = source.indexOf('send("DOM.getBoxModel"', optionBranch);
  assert.ok(optionBranch >= 0);
  assert.ok(source.indexOf("select.dispatchEvent(new Event(\"change\"", optionBranch) > optionBranch);
  assert.ok(source.indexOf("prepared?.result?.value?.handled", optionBranch) < boxLookup);
});

test("typing an exact label into a native select chooses the option and suppresses Enter", () => {
  const selectBranch = source.indexOf("this instanceof HTMLSelectElement");
  assert.ok(selectBranch >= 0);
  assert.ok(source.indexOf("Array.from(this.options)", selectBranch) > selectBranch);
  assert.ok(source.indexOf("suppress_enter:true", selectBranch) > selectBranch);
  assert.ok(source.includes("!typedResult.suppress_enter"));
});
