const assert = require("node:assert/strict");
const {
  normalizeWindowIds,
  isWindowSynced,
  joinWindow,
  removeWindow,
  clickTransition,
  isPanelOpenInWindow,
  attachTransition,
} = require("./window-sync.js");

function testNewWindowStaysHiddenUntilExplicitlyJoined() {
  const state = { open: true, syncedWindowIds: [1], windowSyncInitialized: true };
  assert.equal(isPanelOpenInWindow(state, 1), true);
  assert.equal(isPanelOpenInWindow(state, 2), false);
}

function testFirstClickJoinsWithoutClosingExistingWindows() {
  const next = clickTransition({ open: true, syncedWindowIds: [1] }, 2);
  assert.equal(next.open, true);
  assert.deepEqual(next.syncedWindowIds, [1, 2]);
}

function testJoinedWindowsShareTheGlobalToggle() {
  const closed = clickTransition({ open: true, syncedWindowIds: [1, 2] }, 2);
  assert.equal(closed.open, false);
  assert.equal(isPanelOpenInWindow(closed, 1), false);
  assert.equal(isPanelOpenInWindow(closed, 2), false);
  const opened = clickTransition(closed, 1);
  assert.equal(isPanelOpenInWindow(opened, 1), true);
  assert.equal(isPanelOpenInWindow(opened, 2), true);
}

function testClosedWindowLeavesTheSyncSet() {
  const next = removeWindow({ open: true, syncedWindowIds: [1, 2] }, 2);
  assert.deepEqual(next.syncedWindowIds, [1]);
  assert.equal(isWindowSynced(next, 2), false);
}

function testDetachedTabCarriesSyncMembershipIntoTargetWindow() {
  const inherited = attachTransition({ open: true, syncedWindowIds: [1] }, true, 2);
  assert.deepEqual(inherited.syncedWindowIds, [1, 2]);
  const unchanged = attachTransition({ open: true, syncedWindowIds: [1] }, false, 2);
  assert.deepEqual(unchanged.syncedWindowIds, [1]);
}

function testIdsAreNormalized() {
  assert.deepEqual(normalizeWindowIds([1, "1", 2, null, "bad"]), [1, 2]);
  const joined = joinWindow({ syncedWindowIds: [1] }, 1);
  assert.deepEqual(joined.syncedWindowIds, [1]);
}

testNewWindowStaysHiddenUntilExplicitlyJoined();
testFirstClickJoinsWithoutClosingExistingWindows();
testJoinedWindowsShareTheGlobalToggle();
testClosedWindowLeavesTheSyncSet();
testDetachedTabCarriesSyncMembershipIntoTargetWindow();
testIdsAreNormalized();
console.log("window sync tests passed");
