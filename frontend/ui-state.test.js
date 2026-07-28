const assert = require("node:assert/strict");
const {
  clearSessionFocus,
  visibleUserMessageText,
  sessionTaskStatus,
  tabHasOtherRunningSession,
  shouldRenderRunEvent,
} = require("./ui-state.js");

function testDeletingActiveSessionClearsGlobalFocus() {
  const state = clearSessionFocus({ activeSessionId: "remove-me" }, "remove-me");
  assert.equal(state.activeSessionId, null);
}

function testDeletingAnotherSessionKeepsGlobalFocus() {
  const original = { activeSessionId: "keep-me" };
  assert.equal(clearSessionFocus(original, "remove-me"), original);
}

function testInternalContinuationPromptStaysHidden() {
  assert.equal(visibleUserMessageText({
    content: "继续刚才暂停的任务。请结合内部状态继续。",
    metadata: { resumed: true, user_text: "" },
  }), "继续任务");
}

function testPerSessionTaskStatus() {
  const runs = new Map([
    ["running", { sessionId: "running", tabId: 10, status: "running" }],
    ["paused", { sessionId: "paused", tabId: 10, status: "paused" }],
  ]);
  assert.equal(sessionTaskStatus("running", runs, new Map()), "running");
  assert.equal(sessionTaskStatus("paused", runs, new Map()), "paused");
  assert.equal(sessionTaskStatus("stored-pause", runs, new Map([["stored-pause", {}]])), "paused");
  assert.equal(sessionTaskStatus("idle", runs, new Map()), null);
}

function testOtherSessionCanOccupyCurrentTab() {
  const runs = new Map([
    ["background", { sessionId: "background", tabId: 10, status: "running" }],
    ["elsewhere", { sessionId: "elsewhere", tabId: 20, status: "running" }],
  ]);
  assert.equal(tabHasOtherRunningSession(runs, 10, "selected"), true);
  assert.equal(tabHasOtherRunningSession(runs, 10, "background"), false);
  assert.equal(tabHasOtherRunningSession(runs, 20, "selected"), true);
}

function testOffscreenRunEventsDoNotRenderIntoSelectedConversation() {
  assert.equal(shouldRenderRunEvent("session-a", "session-b"), false);
  assert.equal(shouldRenderRunEvent("session-a", "session-a"), true);
  assert.equal(shouldRenderRunEvent(null, "session-a"), true);
}

testDeletingActiveSessionClearsGlobalFocus();
testDeletingAnotherSessionKeepsGlobalFocus();
testInternalContinuationPromptStaysHidden();
testPerSessionTaskStatus();
testOtherSessionCanOccupyCurrentTab();
testOffscreenRunEventsDoNotRenderIntoSelectedConversation();
console.log("ui-state tests passed");
