const assert = require("node:assert/strict");
const {
  normalizeTabDirectory,
  validateSwitchTarget,
  keepsRunningForActivation,
} = require("./cross-tab.js");

const tabs = [
  { id: 11, windowId: 7, index: 1, title: "结果", url: "https://example.com/result", active: false },
  { id: 10, windowId: 7, index: 0, title: "搜索", url: "https://example.com", active: true },
  { id: 12, windowId: 7, index: 2, title: "设置", url: "chrome://settings/" },
  { id: 20, windowId: 8, index: 0, title: "另一个窗口", url: "https://other.example/" },
];

const directory = normalizeTabDirectory(tabs, 7, 10, [11]);
assert.deepEqual(directory.map((tab) => tab.tab_id), [10, 11, 12]);
assert.equal(directory[0].current, true);
assert.equal(directory[0].available, false, "the current tab is observable already and is not a switch target");
assert.equal(directory[1].available, false, "a tab occupied by another run must be unavailable");
assert.equal(directory[2].available, false, "browser-internal pages must remain visible but unavailable");

assert.deepEqual(
  validateSwitchTarget(tabs[0], { scopeWindowId: 7, currentTabId: 10 }),
  { ok: true, reason: "available" },
);
assert.equal(
  validateSwitchTarget(tabs[3], { scopeWindowId: 7, currentTabId: 10 }).reason,
  "outside_window",
);
assert.equal(
  validateSwitchTarget(tabs[1], { scopeWindowId: 7, currentTabId: 10 }).reason,
  "already_current",
);

assert.equal(keepsRunningForActivation({
  crossTabExecution: true,
  scopeWindowId: 7,
  activeWindowId: 7,
  activeTabId: 11,
}), true);
assert.equal(keepsRunningForActivation({
  crossTabExecution: true,
  scopeWindowId: 7,
  activeWindowId: 8,
  activeTabId: 20,
}), false);
assert.equal(keepsRunningForActivation({
  crossTabExecution: true,
  scopeWindowId: 7,
  activeWindowId: 7,
  activeTabId: null,
}), false, "minimization/focus loss must still pause without background execution");

console.log("cross-tab tests passed");
