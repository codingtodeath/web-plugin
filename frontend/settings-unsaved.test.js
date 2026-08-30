const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const controller = fs.readFileSync(
  path.join(__dirname, "src", "controllers", "settings-controller.js"),
  "utf8",
);

test("settings warn before leaving only when tracked values differ from the saved snapshot", () => {
  assert.match(controller, /let savedFormSnapshot = null/);
  assert.match(controller, /function serializeFormSnapshot\(settings, pairingCode, apiKey\)/);
  assert.match(controller, /function currentFormSnapshot\(\)/);
  assert.match(controller, /Object\.fromEntries\(formKeys\.map/);
  assert.match(controller, /pairingCodeInput\.value\.trim\(\)/);
  assert.match(controller, /apiKeyInput\.value\.trim\(\)/);
  assert.match(controller, /function hasUnsavedChanges\(\)/);
  assert.match(controller, /currentFormSnapshot\(\) !== savedFormSnapshot/);
  assert.match(controller, /window\.addEventListener\("beforeunload"/);
  assert.match(controller, /if \(!hasUnsavedChanges\(\)\) return/);
  assert.match(controller, /event\.preventDefault\(\)/);
  assert.match(controller, /event\.returnValue = ""/);
});

test("successful load and save paths refresh the clean snapshot", () => {
  assert.match(controller, /renderSecurityState\(values\);\s*markSettingsSaved\(\);\s*}/);
  assert.equal(
    (controller.match(/markSettingsSaved\(savedValuesSnapshot\);/g) || []).length,
    2,
    "pairing and ordinary save should both record the submitted values",
  );
  assert.match(controller, /form\.addEventListener\("input", updateUnsavedState\)/);
  assert.match(controller, /form\.addEventListener\("change", updateUnsavedState\)/);
  assert.match(controller, /const savedValuesSnapshot = serializeFormSnapshot\(formValues, "", ""\)/);
});
