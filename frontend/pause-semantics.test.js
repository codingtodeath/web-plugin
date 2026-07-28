const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const panel = fs.readFileSync(path.join(__dirname, "src", "controllers", "panel-controller.js"), "utf8");
const background = fs.readFileSync(path.join(__dirname, "background.js"), "utf8");
const store = fs.readFileSync(path.join(__dirname, "..", "backend", "app", "session_store.py"), "utf8");

assert.match(panel, /type:\s*"PANEL_STREAM_PAUSE"/, "the running control should request a pause");
assert.doesNotMatch(panel, /PANEL_STREAM_CANCEL|终止当前任务|正在终止任务/, "the product UI must not expose termination");
assert.doesNotMatch(background, /PANEL_STREAM_CANCEL/, "the retired cancellation message should be removed");
assert.match(panel, /重新规划/);
assert.match(panel, /继续计划/);
assert.match(background, /pauseRun\(run,\s*"user"[\s\S]*?preserveExecutionWindow:\s*false/);
assert.match(background, /pauseRun\(run,\s*"environment"[\s\S]*?preserveExecutionWindow:\s*true/);
assert.match(background, /executionState:\s*run\.executionState/);
assert.match(store, /status IN \('draft', 'accepted', 'paused'\)/);

console.log("pause semantics tests passed");
