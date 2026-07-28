const assert = require("node:assert/strict");
const test = require("node:test");
const PetState = require("./pet-state.js");

test("normalizes backend actions into a bounded visual vocabulary", () => {
  assert.equal(PetState.normalizeAction("fill"), "type");
  assert.equal(PetState.normalizeAction("press_enter"), "type");
  assert.equal(PetState.normalizeAction("go_back"), "navigate");
  assert.equal(PetState.normalizeAction("file_update"), "file");
  assert.equal(PetState.normalizeAction("pet_expression"), "expression");
  assert.equal(PetState.normalizeAction("future_action"), "observe");
});

test("derives the highest-priority state for one browser window", () => {
  const state = PetState.deriveWindowState([
    { sessionId: "other-window", scopeWindowId: 2, runKind: "planning" },
    { sessionId: "paused", scopeWindowId: 1, status: "paused", paused: true },
    { sessionId: "thinking", scopeWindowId: 1, status: "running" },
    {
      sessionId: "acting",
      scopeWindowId: 1,
      status: "running",
      tabId: 14,
      actionInProgress: true,
      activeActionName: "select_option",
    },
  ], 1);

  assert.deepEqual(state, {
    state: "acting",
    action: "type",
    sessionId: "acting",
    tabId: 14,
  });
});

test("compaction outranks ordinary thinking and planning is retained", () => {
  assert.equal(PetState.deriveWindowState([
    { sessionId: "chat", scopeWindowId: 4 },
    { sessionId: "compact", scopeWindowId: 4, compacting: true },
  ], 4).state, "compacting");
  assert.equal(PetState.deriveWindowState([
    { sessionId: "plan", scopeWindowId: 4, runKind: "planning" },
  ], 4).state, "planning");
});

test("revision guard rejects only stale messages from the same worker epoch", () => {
  assert.equal(PetState.acceptsRevision({ epoch: "a", revision: 8 }, { epoch: "a", revision: 7 }), false);
  assert.equal(PetState.acceptsRevision({ epoch: "a", revision: 8 }, { epoch: "a", revision: 8 }), true);
  assert.equal(PetState.acceptsRevision({ epoch: "a", revision: 8 }, { epoch: "b", revision: 1 }), true);
});

test("state labels never expose unbounded action names", () => {
  assert.equal(PetState.stateLabel("acting", "unknown_tool"), "正在观察页面");
  assert.equal(PetState.stateLabel("error"), "遇到问题");
});
