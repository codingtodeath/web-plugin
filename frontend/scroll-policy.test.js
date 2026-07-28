const assert = require("node:assert/strict");
const test = require("node:test");
const {
  SCROLL_ALLOWANCE,
  createScrollPolicyState,
  checkpointScrollPolicy,
  rejectScrollIfNeeded,
  recordScrollOutcome,
} = require("./scroll-policy.js");

function page(names, scrollY = 0, overrides = {}) {
  return {
    viewport: { scroll_y: scrollY, height: 600, scroll_height: 5000 },
    nodes: names.map((name) => ({ role: "text", name, ...overrides })),
  };
}

test("four scrolls without new semantics exhaust the recoverable allowance", () => {
  const state = createScrollPolicyState();
  const action = { name: "scroll", direction: "down" };
  for (let attempt = 0; attempt < SCROLL_ALLOWANCE; attempt += 1) {
    const before = page(["same content"], attempt * 500);
    const after = page(["same content"], (attempt + 1) * 500);
    assert.equal(rejectScrollIfNeeded(state, action, before), null);
    const result = recordScrollOutcome(state, before, after, { ok: true, message: "scrolled" });
    assert.equal(result.scroll_remaining, SCROLL_ALLOWANCE - attempt - 1);
    assert.equal(result.scroll_disabled, attempt === SCROLL_ALLOWANCE - 1);
  }
  assert.equal(rejectScrollIfNeeded(state, action, page(["same content"], 2500)).scroll_disabled, true);
});

test("enough never-before-seen semantic nodes restore the allowance", () => {
  const state = createScrollPolicyState();
  const action = { name: "scroll", direction: "down" };
  const before = page(["old result"], 0);
  assert.equal(rejectScrollIfNeeded(state, action, before), null);
  assert.equal(state.remaining, 3);

  const after = page(["old result", "new result", "another result", "third result"], 500);
  const result = recordScrollOutcome(state, before, after, { ok: true });

  assert.equal(result.new_semantic_nodes, 3);
  assert.equal(result.scroll_remaining, SCROLL_ALLOWANCE);
  assert.equal(result.scroll_disabled, false);
});

test("ordinary AX state changes and rebuilt refs do not restore allowance", () => {
  const state = createScrollPolicyState();
  const action = { name: "scroll", direction: "down" };
  const before = {
    viewport: { scroll_y: 0, height: 600, scroll_height: 5000 },
    nodes: [{ role: "button", name: "load more", ref: "ax-1", selected: false }],
  };
  assert.equal(rejectScrollIfNeeded(state, action, before), null);
  const after = {
    viewport: { scroll_y: 500, height: 600, scroll_height: 8000 },
    nodes: [{ role: "button", name: "load more", ref: "ax-999", selected: true }],
  };
  const result = recordScrollOutcome(state, before, after, { ok: true });

  assert.equal(result.new_semantic_nodes, 0);
  assert.equal(result.scroll_remaining, 3);
});

test("pure counters and clocks are not effective new semantic content", () => {
  const state = createScrollPolicyState();
  const action = { name: "scroll", direction: "down" };
  const before = page(["article"], 0);
  assert.equal(rejectScrollIfNeeded(state, action, before), null);
  const after = {
    viewport: { scroll_y: 500, height: 600, scroll_height: 5000 },
    nodes: [
      { role: "text", name: "article" },
      { role: "time", name: "12:31" },
      { role: "text", name: "99%" },
      { role: "progressbar", name: "80" },
    ],
  };
  const result = recordScrollOutcome(state, before, after, { ok: true });
  assert.equal(result.new_semantic_nodes, 0);
  assert.equal(result.scroll_remaining, 3);
});

test("an old bottom flag does not disable scroll after lazy content increases page height", () => {
  const state = createScrollPolicyState();
  const action = { name: "scroll", direction: "down" };
  const before = page(["old result"], 0);
  assert.equal(rejectScrollIfNeeded(state, action, before), null);
  const after = {
    viewport: { scroll_y: 4400, height: 600, scroll_height: 9000 },
    nodes: [
      { role: "text", name: "old result" },
      { role: "text", name: "new one" },
      { role: "text", name: "new two" },
      { role: "text", name: "new three" },
    ],
  };
  const result = recordScrollOutcome(
    state,
    before,
    after,
    { ok: true, at_boundary: true, scroll_direction: "down" },
  );
  assert.equal(result.scroll_remaining, SCROLL_ALLOWANCE);
  assert.equal(result.scroll_disabled, false);
});

test("checkpoint restores the remaining scroll allowance", () => {
  const action = { name: "scroll", direction: "down" };
  const state = createScrollPolicyState();
  const before = page(["same content"], 0);
  rejectScrollIfNeeded(state, action, before);
  recordScrollOutcome(state, before, page(["same content"], 500), { ok: true });
  rejectScrollIfNeeded(state, action, page(["same content"], 500));
  const restored = createScrollPolicyState(checkpointScrollPolicy(state));
  assert.equal(restored.remaining, 2);
  assert.equal(restored.seenSemanticKeys.size, 1);
});
