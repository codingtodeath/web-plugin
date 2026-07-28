const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const background = fs.readFileSync(path.join(__dirname, "background.js"), "utf8");

assert.match(background, /CLIENT_LOG_BUFFER_KEY = "superweb-client-log-buffer"/);
assert.match(background, /MAX_BUFFERED_CLIENT_LOGS = 300/);
assert.match(background, /sanitizeClientLogValue/);
assert.match(background, /"apiKey", "api_key", "pairingToken", "pairing_token"/);
assert.match(background, /if \(!response\.ok\) throw new Error/);
assert.match(background, /clientLogRetryAfter = Date\.now\(\) \+ CLIENT_LOG_RETRY_DELAY_MS/);
assert.match(background, /"agent_run_started"/);
assert.match(background, /"agent_run_terminal"/);
assert.match(background, /"agent_observation_ready"/);
assert.match(background, /"agent_observation_stability_timeout"/);
assert.match(background, /"agent_decision_received"/);
assert.match(background, /"agent_action_started"/);
assert.match(background, /"agent_action_completed"/);
assert.doesNotMatch(
  background.match(/function actionLogSummary[\s\S]*?\n\}/)?.[0] || "",
  /text:\s*action/,
  "action logs must not persist typed text",
);

console.log("client logging tests passed");
