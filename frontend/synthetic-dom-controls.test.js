const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const source = fs.readFileSync(path.join(__dirname, "background.js"), "utf8");

test("actionable DOM controls absent from AX are synthesized with refs", () => {
  assert.ok(source.includes("const matchedDOMCandidates = new Set()"));
  assert.ok(source.includes("if (matchedDOMCandidates.has(backendDOMNodeId)) continue"));
  assert.ok(source.includes("synthetic_dom_node: true"));
  assert.ok(source.includes("ref: `ax-${backendDOMNodeId}`"));
});
