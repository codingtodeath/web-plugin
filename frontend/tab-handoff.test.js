const assert = require("node:assert/strict");
const { pauseDecision, selectOpenedTab, shouldFollowOpenedTab } = require("./tab-handoff.js");

function testOpenerCandidateDoesNotRequireVisibleUrl() {
  const selected = selectOpenedTab([
    { id: 20, openerTabId: 10, url: "" },
    { id: 21, active: true, url: "https://unrelated.example/" },
  ], 10);
  assert.equal(selected.id, 20);
}

function testFallbackUsesSingleVisibleWebTab() {
  const selected = selectOpenedTab([
    { id: 20, url: "about:blank" },
    { id: 21, url: "https://target.example/" },
  ], 10);
  assert.equal(selected.id, 21);
}

function testNoopenerTargetCanBeClaimedWithoutVisibleUrl() {
  const selected = selectOpenedTab([
    { id: 20, active: true, url: "" },
  ], 10);
  assert.equal(selected.id, 20);
}

function testExpectedTargetActivationDefersPause() {
  assert.equal(pauseDecision({
    runTabId: 10,
    activeTabId: 20,
    pendingTargetTabId: 20,
    actionInProgress: false,
    navigationGuardUntil: 2_000,
    now: 1_000,
  }), "defer");
}

function testActivationDuringClickDefersUntilCandidateIsKnown() {
  assert.equal(pauseDecision({
    runTabId: 10,
    activeTabId: 20,
    pendingTargetTabId: null,
    actionInProgress: true,
    navigationGuardUntil: 0,
    now: 1_000,
  }), "defer");
}

function testUnrelatedTabEventuallyPauses() {
  assert.equal(pauseDecision({
    runTabId: 10,
    activeTabId: 30,
    pendingTargetTabId: 20,
    actionInProgress: false,
    navigationGuardUntil: 2_000,
    now: 1_000,
  }), "pause");
  assert.equal(pauseDecision({
    runTabId: 10,
    activeTabId: 20,
    pendingTargetTabId: 20,
    actionInProgress: false,
    navigationGuardUntil: 2_000,
    now: 2_001,
  }), "pause");
}

function testClickNavigationFollowsOnlyForegroundWork() {
  assert.equal(shouldFollowOpenedTab({ sourceWasActive: true, targetIsActive: false }), true);
  assert.equal(shouldFollowOpenedTab({ sourceWasActive: false, targetIsActive: true }), true);
  assert.equal(shouldFollowOpenedTab({ sourceWasActive: false, targetIsActive: false }), false);
}

testOpenerCandidateDoesNotRequireVisibleUrl();
testFallbackUsesSingleVisibleWebTab();
testNoopenerTargetCanBeClaimedWithoutVisibleUrl();
testExpectedTargetActivationDefersPause();
testActivationDuringClickDefersUntilCandidateIsKnown();
testUnrelatedTabEventuallyPauses();
testClickNavigationFollowsOnlyForegroundWork();
console.log("tab handoff tests passed");
