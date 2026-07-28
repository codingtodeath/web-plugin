const assert = require("node:assert/strict");
const test = require("node:test");
const { selectAXNodesWithRefPriority } = require("./ax-node-selection.js");

test("all actionable refs survive a soft node cap", () => {
  const nodes = [
    { role: "heading", name: "before" },
    { role: "button", name: "one", ref: "ax-1" },
    { role: "paragraph", name: "middle" },
    { role: "button", name: "two", ref: "ax-2" },
    { role: "button", name: "three", ref: "ax-3" },
  ];
  const selected = selectAXNodesWithRefPriority(nodes, 2);
  assert.deepEqual(selected.map((node) => node.ref), ["ax-1", "ax-2", "ax-3"]);
});

test("remaining capacity prefers context next to actions", () => {
  const nodes = [
    { role: "paragraph", name: "far" },
    { role: "heading", name: "near" },
    { role: "button", name: "act", ref: "ax-1" },
    { role: "paragraph", name: "after" },
    { role: "paragraph", name: "tail" },
  ];
  const selected = selectAXNodesWithRefPriority(nodes, 3);
  assert.deepEqual(selected.map((node) => node.name), ["near", "act", "after"]);
});
