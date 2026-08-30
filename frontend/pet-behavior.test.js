const assert = require("node:assert/strict");
const test = require("node:test");

const behavior = require("./pet-behavior.js");

test("idle tiers become calmer and sleepier over time", () => {
  assert.equal(behavior.idleTier(1_000), "engaged");
  assert.equal(behavior.idleTier(60_000), "settled");
  assert.equal(behavior.idleTier(240_000), "long");
});

test("time bands cover a full day", () => {
  assert.equal(behavior.timeBand(2), "late-night");
  assert.equal(behavior.timeBand(8), "morning");
  assert.equal(behavior.timeBand(14), "day");
  assert.equal(behavior.timeBand(20), "evening");
  assert.equal(behavior.timeBand(23), "late-night");
});

test("idle selection avoids the two most recent gestures", () => {
  const selected = behavior.pickIdleGesture({
    idleMs: 10_000,
    hour: 14,
    recent: ["nod", "tilt-left"],
  }, () => 0);
  assert.notEqual(selected, "nod");
  assert.notEqual(selected, "tilt-left");
  assert.ok(behavior.MICRO_GESTURES.has(selected));
});

test("success and failure streaks influence independent micro gestures", () => {
  assert.equal(behavior.pickIdleGesture({
    idleMs: 10_000,
    hour: 14,
    successStreak: 3,
    recent: ["nod", "tilt-left"],
  }, () => 0.999), "proud-bob");
  assert.equal(behavior.pickIdleGesture({
    idleMs: 10_000,
    hour: 14,
    errorStreak: 3,
    recent: ["nod", "tilt-left"],
  }, () => 0.999), "comfort");
});

test("pointer gaze is bounded and centered", () => {
  const rect = { left: 100, top: 100, width: 100, height: 50 };
  assert.deepEqual(
    behavior.gazeFromPointer(rect, { clientX: 150, clientY: 125 }),
    { x: 0, y: 0 },
  );
  const far = behavior.gazeFromPointer(rect, { clientX: 10_000, clientY: -10_000 });
  assert.equal(far.x, 2.6);
  assert.equal(far.y, -1.6);
});
