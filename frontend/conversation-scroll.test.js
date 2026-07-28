const assert = require("node:assert/strict");
const {
  captureScrollState,
  normalizeScrollState,
  resolveScrollTop,
} = require("./conversation-scroll.js");

const middle = captureScrollState(
  { scrollTop: 420, scrollHeight: 1200, clientHeight: 400 },
  "session-1",
  { updatedAt: 10, sourceId: "panel-a" },
);
assert.equal(middle.atBottom, false);
assert.equal(resolveScrollTop(middle, { scrollHeight: 1200, clientHeight: 400 }), 420);
assert.equal(resolveScrollTop(middle, { scrollHeight: 600, clientHeight: 400 }), 200);

const bottom = captureScrollState(
  { scrollTop: 794, scrollHeight: 1200, clientHeight: 400 },
  "session-1",
);
assert.equal(bottom.atBottom, true);
assert.equal(resolveScrollTop(bottom, { scrollHeight: 1500, clientHeight: 400 }), 1100);
assert.equal(normalizeScrollState({}), null);

console.log("conversation scroll tests passed");
