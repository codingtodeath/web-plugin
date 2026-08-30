const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const background = fs.readFileSync(path.join(__dirname, "background.js"), "utf8");

function functionBody(name) {
  const start = background.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, `${name} must exist`);
  const next = background.indexOf("\nfunction ", start + 1);
  return background.slice(start, next === -1 ? background.length : next);
}

test("workspace execution payload preserves note and file content", () => {
  const executionHelper = functionBody("actionForExecution");
  assert.match(executionHelper, /const executable = \{ \.\.\.\(action \|\| \{\}\) \}/);
  assert.match(executionHelper, /delete executable\.pet/);
  assert.doesNotMatch(executionHelper, /delete executable\.content/);
  assert.doesNotMatch(executionHelper, /content_chars/);
});

test("history redaction is never reused as an execution payload", () => {
  const historyHelper = functionBody("actionForHistory");
  assert.match(historyHelper, /delete recorded\.content/);
  assert.equal(
    (background.match(/const executionAction = actionForExecution\(action\);/g) || []).length,
    2,
    "streaming and non-streaming loops must both use the execution copy",
  );
  assert.doesNotMatch(background, /const executionAction = actionForHistory\(action\)/);
  assert.equal(
    (background.match(/executeWorkspaceAction\(message\.sessionPath, executionAction, message\.settings\)/g) || []).length,
    2,
  );
});
