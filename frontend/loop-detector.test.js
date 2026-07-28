const assert = require("node:assert/strict");
const {
  HISTORY_WINDOW,
  actionSignature,
  pageSimilarity,
  createLoopDetector,
} = require("./loop-detector.js");

function page(label = "same", count = 200) {
  return {
    url: "https://example.test/results",
    title: "Results",
    nodes: Array.from({ length: count }, (_, index) => ({ role: "link", name: `${label}-${index}` })),
  };
}

function recordCandidate(detector, currentPage, action, metadata = {}) {
  const candidate = detector.inspect(currentPage, action, metadata);
  detector.record(candidate, { executed: true });
  return candidate;
}

function testThirdOccurrenceTriggersReview() {
  const detector = createLoopDetector();
  const action = { name: "click", ref: "ax-1" };
  assert.equal(recordCandidate(detector, page(), action).suspicious, false);
  assert.equal(recordCandidate(detector, page(), action).suspicious, false);
  const third = detector.inspect(page(), action, { pageSummary: "相同结果页", reason: "继续点击" });
  assert.equal(third.suspicious, true);
  assert.equal(third.occurrence, 3);
  assert.equal(third.previous.similarity, 1);
}

function testActionReasonDoesNotChangeSignature() {
  assert.equal(
    actionSignature({ name: "click", ref: "ax-1", reason: "第一次" }),
    actionSignature({ reason: "第二次", ref: "ax-1", name: "click" }),
  );
}

function testPetCueDoesNotChangeBrowserActionSignature() {
  assert.equal(
    actionSignature({
      name: "click",
      ref: "ax-1",
      pet: { expression: "curious", duration_ms: 900 },
    }),
    actionSignature({
      name: "click",
      ref: "ax-1",
      pet: { expression: "wink", duration_ms: 1800 },
    }),
  );
}

function testFileContentsUseDistinctCompactSignatures() {
  const first = actionSignature({ name: "file_update", file_id: "f1", content: "alpha" });
  const second = actionSignature({ name: "file_update", file_id: "f1", content: "bravo" });
  assert.notEqual(first, second);
  assert.doesNotMatch(first, /alpha/);
}

function testDifferentPageDoesNotMatch() {
  const detector = createLoopDetector();
  const action = { name: "click", ref: "ax-1" };
  recordCandidate(detector, page("first"), action);
  recordCandidate(detector, page("first"), action);
  assert.equal(detector.inspect(page("different"), action).suspicious, false);
  assert.ok(pageSimilarity(page("first"), page("different")) < 0.985);
}

function testFifthSuspicionForcesStop() {
  const detector = createLoopDetector();
  const action = { name: "click", ref: "ax-1" };
  let candidate;
  for (let index = 0; index < 7; index += 1) {
    candidate = detector.inspect(page(), action);
    if (index < 6) detector.record(candidate, { executed: true });
  }
  assert.equal(candidate.suspicious, true);
  assert.equal(candidate.recentMatches, 5);
  assert.equal(candidate.forceStop, true);
}

function testOnlyRecentFifteenStepsAreKept() {
  const detector = createLoopDetector();
  for (let index = 0; index < HISTORY_WINDOW + 4; index += 1) {
    recordCandidate(detector, page(), { name: "click", ref: `ax-${index}` });
  }
  assert.equal(detector.snapshot().length, HISTORY_WINDOW);
  assert.equal(detector.inspect(page(), { name: "click", ref: "ax-0" }).occurrence, 1);
}

function testCurrentStepPlusOnlyFourteenHistoricalStepsAreCompared() {
  const detector = createLoopDetector();
  recordCandidate(detector, page(), { name: "click", ref: "old-target" });
  for (let index = 0; index < HISTORY_WINDOW - 1; index += 1) {
    recordCandidate(detector, page(), { name: "click", ref: `other-${index}` });
  }
  assert.equal(detector.inspect(page(), { name: "click", ref: "old-target" }).occurrence, 1);
}

function testCheckpointRestoresTheSameActionWindow() {
  const detector = createLoopDetector();
  const action = { name: "click", ref: "ax-1" };
  recordCandidate(detector, page(), action);
  recordCandidate(detector, page(), action);
  const restored = createLoopDetector(detector.checkpoint());
  const candidate = restored.inspect(page(), action);
  assert.equal(candidate.occurrence, 3);
  assert.equal(candidate.suspicious, true);
}

testThirdOccurrenceTriggersReview();
testActionReasonDoesNotChangeSignature();
testPetCueDoesNotChangeBrowserActionSignature();
testFileContentsUseDistinctCompactSignatures();
testDifferentPageDoesNotMatch();
testFifthSuspicionForcesStop();
testOnlyRecentFifteenStepsAreKept();
testCurrentStepPlusOnlyFourteenHistoricalStepsAreCompared();
testCheckpointRestoresTheSameActionWindow();
console.log("loop detector tests passed");
