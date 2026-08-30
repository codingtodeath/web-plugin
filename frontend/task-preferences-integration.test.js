const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const panelPath = fs.existsSync(path.join(__dirname, "src", "controllers", "panel-controller.js"))
  ? path.join(__dirname, "src", "controllers", "panel-controller.js")
  : path.join(__dirname, "panel.js");
const panel = fs.readFileSync(panelPath, "utf8");
const background = fs.readFileSync(path.join(__dirname, "background.js"), "utf8");
const uiState = fs.readFileSync(path.join(__dirname, "ui-state.js"), "utf8");

assert.match(uiState, /function normalizeTaskPreferences\(/);
assert.match(uiState, /function taskPreferencesForWindow\(/);
assert.match(uiState, /function updateTaskPreferencesForWindow\(/);
assert.match(background, /message\.type === "UPDATE_TASK_PREFERENCES"/);
assert.match(background, /chrome\.tabs\.query\(\{ windowId \}\)/);
assert.match(background, /type: "UI_TASK_PREFERENCES_CHANGED"/);
assert.match(background, /taskPreferences: SuperWebUIState\.taskPreferencesForWindow/);
assert.match(panel, /type: "UPDATE_TASK_PREFERENCES"/);
assert.match(panel, /message\.type === "UI_TASK_PREFERENCES_CHANGED"/);
assert.match(panel, /message\.tabIds[\s\S]*includes\(currentTabId\)/);
assert.match(panel, /crossTabExecutionInput\.addEventListener\("change", publishTaskPreferences\)/);
assert.match(uiState, /configuredCrossTab[\s\S]*?: true/);
assert.match(panel, /sharedTaskPreferences\.actionMode === "ask"[\s\S]*crossTabExecutionInput\.checked = true/);

console.log("task preferences integration tests passed");
