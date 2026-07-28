const assert = require("node:assert/strict");
const test = require("node:test");
const { collectDOMActionableCandidates } = require("./dom-actionability.js");

test("onclick and pointer controls are detected without duplicating inherited pointer children", () => {
  const strings = ["DIV", "SPAN", "onclick", "", "pointer", "auto", "block", "visible", "title", "Open"];
  const snapshot = {
    strings,
    documents: [{
      nodes: {
        backendNodeId: [10, 11, 12],
        nodeName: [0, 1, 0],
        parentIndex: [-1, 0, -1],
        attributes: [[2, 3, 8, 9], [], []],
      },
      layout: {
        nodeIndex: [0, 1, 2],
        styles: [[4, 5, 6, 7], [4, 5, 6, 7], [4, 5, 6, 7]],
      },
    }],
  };
  const candidates = collectDOMActionableCandidates(snapshot);
  assert.equal(candidates.get(10).name, "Open");
  assert.equal(candidates.has(11), false);
  assert.equal(candidates.has(12), true);
});

test("semantic DOM hints are retained for glyph-only delegated controls", () => {
  const strings = [
    "BUTTON", "data-testid", "email-important-17", "data-action", "toggle-important",
    "pointer", "auto", "block", "visible",
  ];
  const snapshot = {
    strings,
    documents: [{
      nodes: {
        backendNodeId: [17],
        nodeName: [0],
        parentIndex: [-1],
        attributes: [[1, 2, 3, 4]],
      },
      layout: {
        nodeIndex: [0],
        styles: [[5, 6, 7, 8]],
      },
    }],
  };
  const candidate = collectDOMActionableCandidates(snapshot).get(17);
  assert.deepEqual(candidate.semanticHints, {
    testid: "email-important-17",
    action: "toggle-important",
  });
});

test("text is recovered for a pointer control missing from the accessibility tree", () => {
  const strings = [
    "A", "#text", "edit", "style", "cursor:pointer", "pointer", "auto", "block", "visible",
  ];
  const snapshot = {
    strings,
    documents: [{
      nodes: {
        backendNodeId: [31, 32],
        nodeName: [0, 1],
        nodeValue: [0, 2],
        parentIndex: [-1, 0],
        attributes: [[3, 4], []],
      },
      layout: {
        nodeIndex: [0, 1],
        styles: [[5, 6, 7, 8], [5, 6, 7, 8]],
      },
    }],
  };
  const candidates = collectDOMActionableCandidates(snapshot);
  assert.equal(candidates.get(31).name, "edit");
  assert.equal(candidates.has(32), false);
});
