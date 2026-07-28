const assert = require("node:assert/strict");
const { isActionableAXNode } = require("./ax-actionability.js");

function testKnownInteractiveRoleGetsReference() {
  assert.equal(isActionableAXNode("link", {}, 12), true);
}

function testFocusableRoleOverrideGetsReference() {
  // WebTactix 的 Code <a> 被 role="listitem" 覆盖，但 Chrome 仍暴露 focusable=true。
  assert.equal(isActionableAXNode("listitem", { focusable: true, level: 1 }, 2), true);
}

function testNonFocusableStructureDoesNotBecomeActionable() {
  assert.equal(isActionableAXNode("listitem", { level: 1 }, 2), false);
  assert.equal(isActionableAXNode("heading", { focusable: false }, 3), false);
}

function testDocumentRootIsNotExposedAsClickTarget() {
  assert.equal(isActionableAXNode("rootwebarea", { focusable: true }, 1), false);
  assert.equal(isActionableAXNode("iframe", { focusable: true }, 4), false);
}

function testBackendDomNodeIsRequired() {
  assert.equal(isActionableAXNode("button", { focusable: true }, null), false);
}

testKnownInteractiveRoleGetsReference();
testFocusableRoleOverrideGetsReference();
testNonFocusableStructureDoesNotBecomeActionable();
testDocumentRootIsNotExposedAsClickTarget();
testBackendDomNodeIsRequired();
console.log("AX actionability tests passed");
