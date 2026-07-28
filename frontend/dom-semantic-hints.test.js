const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const source = fs.readFileSync(path.join(__dirname, "background.js"), "utf8");

test("DOM action hints enrich only controls whose accessible name is non-semantic", () => {
  assert.ok(source.includes('const lowSemanticName = !name || !/[\\p{L}\\p{N}]/u.test(name)'));
  assert.ok(source.includes("lowSemanticName && semanticHints.action"));
  assert.ok(source.includes("lowSemanticName && semanticHints.testid"));
  assert.ok(source.includes('hintParts.join("; ")'));
});
