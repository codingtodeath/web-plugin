const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const read = (name) => fs.readFileSync(path.join(__dirname, name), "utf8");
const host = read("pet-host.js");
const styles = read("pet-host.css");
const content = read("content.js");
const background = read("background.js");
const config = read("wxt.config.ts");

test("pet runs in an AX-hidden closed shadow host", () => {
  assert.match(host, /const HOST_ID = "superweb-pet-host"/);
  assert.match(host, /host\.setAttribute\("aria-hidden", "true"\)/);
  assert.match(host, /host\.attachShadow\(\{ mode: "closed" \}\)/);
  assert.match(host, /stylesheet\.addEventListener\("load", revealHost/);
  assert.match(host, /data-superweb-ui/);
  assert.doesNotMatch(host, /tabIndex\s*=/);
  assert.doesNotMatch(host, /setAttribute\("role",\s*"button"\)/);
});

test("pet uses a shell-free mechanical SVG face with high-refresh motion", () => {
  assert.match(host, /<svg class="pet__figure"/);
  assert.match(host, /STATE_EXPRESSIONS/);
  assert.match(host, /class="pet__eye-cluster/);
  assert.match(host, /class="pet__mouth/);
  assert.match(host, /class="pet__frame pet__frame--left"/);
  assert.match(host, /class="pet__frame pet__frame--right"/);
  assert.match(host, /class="pet__hands"/);
  assert.match(host, /class="pet__action-symbols"/);
  assert.match(host, /"celebrate"/);
  assert.match(host, /"apologize"/);
  assert.match(host, /playExpressionMotion/);
  assert.match(host, /scheduleIdleGesture/);
  assert.match(host, /"shy"/);
  assert.match(host, /"wink"/);
  assert.match(host, /\.animate\(/);
  assert.match(styles, /\[data-state="thinking"\]/);
  assert.match(styles, /\[data-state="acting"\]/);
  assert.match(styles, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(styles, /@keyframes pet-idle-float/);
  assert.match(styles, /@keyframes pet-eye-left-drift/);
  assert.match(styles, /@keyframes pet-wave/);
  assert.match(styles, /\[data-action="type"\]/);
  assert.match(styles, /\[data-action="scroll"\]/);
  assert.match(styles, /\[data-expression="shy"\]/);
  assert.match(styles, /\[data-expression="wink"\]/);
  assert.doesNotMatch(host, /class="pet__shell|class="pet__spark(?:\s|")|class="pet__orbit/);
  assert.match(styles, /:host\(\[data-capture-hidden="true"\]\)/);
});

test("pet scripts load before content and stylesheet is web-accessible", () => {
  assert.match(
    config,
    /js:\s*\["pet-state\.js", "pet-behavior\.js", "pet-host\.js", "content\.js"\]/,
  );
  assert.match(config, /"pet-host\.css"/);
});

test("content mounts only after the current window is enrolled", () => {
  assert.match(content, /petEnabled = Boolean\(response\?\.petEnabled\)/);
  assert.match(content, /if \(!petEnabled \|\| petController/);
  assert.match(content, /type: "PET_TOGGLE_PANEL"/);
  assert.match(content, /type: "PET_PLACEMENT_CHANGED"/);
  assert.match(content, /SUPERWEB_SET_PET_CAPTURE_VISIBILITY/);
  assert.match(content, /petController\?\.setPageZoom\(pageZoom\)/);
  assert.match(content, /petController\?\.setInputPassthrough\(panelInputPassthrough\)/);
});

test("background derives state from the run registry and keeps window isolation", () => {
  assert.match(background, /"pet-state\.js"/);
  assert.match(background, /SuperWebPetState\.deriveWindowState\(runs, windowId\)/);
  assert.match(background, /chrome\.tabs\.query\(\{ windowId \}\)/);
  assert.match(background, /SuperWebWindowSync\.isWindowSynced\(state, windowId\)/);
  assert.match(background, /activeActionName: run\.activeActionName/);
  assert.match(background, /compacting: Boolean\(run\.compacting\)/);
});

test("agent expressions use an independent affect channel", () => {
  assert.match(background, /function isPetExpressionAction/);
  assert.match(background, /function executePetExpressionAction/);
  assert.match(background, /function waitForPetExpression/);
  assert.match(background, /function deliverPetExpression/);
  assert.match(background, /function playPetCueForAction/);
  assert.match(background, /function executeDecisionPetCues/);
  assert.match(background, /function executeExplicitDecisionPetCues/);
  assert.match(background, /const cues = explicitDecisionPetCues\(decision, fallback\)/);
  assert.match(background, /DEFAULT_ACTION_PET_EXPRESSIONS/);
  assert.match(background, /delete recorded\.pet/);
  assert.match(background, /executePageAction\(currentTabId, executionAction/);
  assert.match(background, /type: "PET_PLAY_EXPRESSION"/);
  assert.match(background, /\.filter\(\(action\) => !isPetExpressionAction\(action\)\)/);
  assert.match(background, /const delivery = playPetCue\(windowId, normalized, tabId,/);
  assert.match(background, /await waitForPetExpression\(normalized\.duration_ms, signal\)/);
  assert.equal(
    (background.match(/await executeExplicitDecisionPetCues\(/g) || []).length,
    2,
    "both non-streaming and streaming action loops should play prelude cues",
  );
  assert.match(background, /petCueCount: Array\.isArray\(decisionMetadata\?\.pet\)/);
  assert.match(background, /pet_expression_delivery_completed/);
  assert.match(background, /deliveryRecipients: delivery\.delivered/);
  assert.match(background, /phase: "action_prelude"/);
  assert.match(background, /phase: "action_companion"/);
  assert.match(background, /phase: "answer_sequence"/);
  assert.match(background, /return \{ attempted: 0, delivered: 0 \}/);
  assert.doesNotMatch(
    background,
    /executePetExpressionAction[\s\S]{0,1800}queuePetBroadcast\(\(\) => sendPetMessageToWindow/,
  );
  assert.match(background, /void playPetCueForAction\(message\.scopeWindowId, action, currentTabId,/);
  assert.match(content, /ensurePet\(\)\?\.playExpression/);
  assert.match(host, /playExpression,/);
});
