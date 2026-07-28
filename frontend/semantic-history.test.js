const test = require("node:test");
const assert = require("node:assert/strict");
const history = require("./semantic-history.js");

test("highlight memory retains target, ancestors, descendants and named siblings", () => {
  const page = {
    url: "https://example.com",
    nodes: [
      { role: "page", depth: 0, name: "Example" },
      { role: "navigation", depth: 1, name: "Main" },
      { role: "link", depth: 2, ref: "ax-1", name: "Code" },
      { role: "text", depth: 3, name: "GitHub" },
      { role: "link", depth: 2, ref: "ax-2", name: "Paper" },
      { role: "main", depth: 1, name: "Content" },
    ],
  };
  const memory = history.buildObservationMemory(page, {
    page_summary: "项目主页",
    highlight: ["ax-1"],
  });
  assert.deepEqual(memory.highlight.map((node) => node.name), ["Example", "Main", "Code", "GitHub", "Paper"]);
  assert.equal(memory.highlight_omitted, false);
});

test("oversized highlight falls back to summary only", () => {
  const page = {
    nodes: [
      { role: "page", depth: 0, name: "Root" },
      ...Array.from({ length: 8 }, (_, index) => ({
        role: "button", depth: 1, ref: `ax-${index}`, name: `Button ${index}`,
      })),
    ],
  };
  const memory = history.buildObservationMemory(page, {
    page_summary: "很多按钮",
    highlight: ["ax-0"],
  }, { maxNodes: 3 });
  assert.equal(memory.highlight_omitted, true);
  assert.deepEqual(memory.highlight, []);
  assert.equal(memory.page_summary, "很多按钮");
});
