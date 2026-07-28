const assert = require("node:assert/strict");
const { createRunRegistry } = require("./run-registry.js");

function run(sessionId, tabId, state = {}) {
  return { sessionId, tabId, done: false, paused: false, pauseRequested: false, ...state };
}

function testIndexesSessionsAndTabsIndependently() {
  const registry = createRunRegistry();
  const first = registry.register(run("session-a", 10));
  const second = registry.register(run("session-b", 20));
  assert.deepEqual(registry.all(), [first, second]);
  assert.deepEqual(registry.forTab(10), [first]);
  assert.equal(registry.getSession("session-b"), second);
}

function testSessionSwitchDoesNotMutateRun() {
  const registry = createRunRegistry();
  const backgroundRun = registry.register(run("session-a", 10));
  assert.equal(registry.getSession("session-a"), backgroundRun);
  assert.equal(backgroundRun.paused, false);
  assert.equal(backgroundRun.done, false);
}

function testOnlyOneActiveRunOccupiesATab() {
  const registry = createRunRegistry();
  registry.register(run("running", 10));
  registry.register(run("paused", 10, { paused: true }));
  assert.equal(registry.activeForTab(10, "new-session").sessionId, "running");
  assert.equal(registry.activeForTab(10, "running"), null);
}

function testPauseRequestKeepsTabOccupiedUntilPauseCompletes() {
  const registry = createRunRegistry();
  registry.register(run("pausing", 10, { pauseRequested: true }));
  assert.equal(registry.activeForTab(10, "new-session").sessionId, "pausing");
}

function testMoveKeepsSessionIdentityAndUpdatesTabIndex() {
  const registry = createRunRegistry();
  const task = registry.register(run("session-a", 10));
  registry.move(task, 20);
  assert.deepEqual(registry.forTab(10), []);
  assert.deepEqual(registry.forTab(20), [task]);
  assert.equal(registry.getSession("session-a"), task);
}

function testClosedTabCanTerminateRunningAndPausedRuns() {
  const registry = createRunRegistry();
  const running = registry.register(run("running", 10));
  const paused = registry.register(run("paused", 10, { paused: true }));
  assert.deepEqual(registry.forTab(10), [running, paused]);
  for (const task of registry.forTab(10)) registry.unregister(task);
  assert.deepEqual(registry.forTab(10), []);
  assert.equal(registry.getSession("running"), null);
  assert.equal(registry.getSession("paused"), null);
}

function testReplacingSessionRemovesStaleTabIndex() {
  const registry = createRunRegistry();
  registry.register(run("same-session", 10, { paused: true }));
  const replacement = registry.register(run("same-session", 20));
  assert.deepEqual(registry.forTab(10), []);
  assert.deepEqual(registry.forTab(20), [replacement]);
}

testIndexesSessionsAndTabsIndependently();
testSessionSwitchDoesNotMutateRun();
testOnlyOneActiveRunOccupiesATab();
testPauseRequestKeepsTabOccupiedUntilPauseCompletes();
testMoveKeepsSessionIdentityAndUpdatesTabIndex();
testClosedTabCanTerminateRunningAndPausedRuns();
testReplacingSessionRemovesStaleTabIndex();
console.log("run registry tests passed");
