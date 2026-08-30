const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "background.js"), "utf8");

function extractClickPreparationFunction() {
  const actionStart = source.indexOf(
    'if (action.name === "click") {',
    source.indexOf("async function executeAccessibilityAction"),
  );
  assert.ok(actionStart >= 0, "click action branch must exist");
  const declarationMarker = "functionDeclaration: `";
  const declarationStart = source.indexOf(declarationMarker, actionStart);
  assert.ok(declarationStart >= 0, "click preparation function must exist");
  const bodyStart = declarationStart + declarationMarker.length;
  const bodyEnd = source.indexOf("`,\n          returnByValue: true", bodyStart);
  assert.ok(bodyEnd > bodyStart, "click preparation function must have a stable boundary");
  return source.slice(bodyStart, bodyEnd);
}

function runClickPreparation({ rects, hitTest }) {
  class FakeElement {}
  class FakeOption extends FakeElement {}
  class FakeSelect extends FakeElement {}
  const target = new FakeElement();
  const child = new FakeElement();
  const blocker = new FakeElement();
  child.tagName = "SPAN";
  blocker.tagName = "DIV";
  blocker.id = "blocking-layer";
  blocker.className = "overlay";
  blocker.getAttribute = (name) => (name === "role" ? "dialog" : null);
  target.tagName = "A";
  target.isConnected = true;
  target.getAttribute = () => null;
  target.matches = () => false;
  target.scrollIntoView = () => {};
  target.getClientRects = () => rects;
  target.contains = (node) => node === child;

  const context = {
    Element: FakeElement,
    HTMLOptionElement: FakeOption,
    HTMLSelectElement: FakeSelect,
    getComputedStyle: () => ({
      display: "block",
      visibility: "visible",
      opacity: "1",
      pointerEvents: "auto",
    }),
    document: {
      elementFromPoint(x, y) {
        return hitTest({ x, y, target, child, blocker });
      },
    },
    innerWidth: 1200,
    innerHeight: 800,
  };
  const prepare = vm.runInNewContext(`(${extractClickPreparationFunction()})`, context);
  return prepare.call(target);
}

test("fragmented multi-line links choose a point inside a real client rect", () => {
  const rects = [
    { left: 230, right: 826.75, top: 223.59, bottom: 238.59 },
    { left: 230, right: 420.73, top: 194.21, bottom: 209.21 },
  ];
  const result = runClickPreparation({
    rects,
    hitTest: ({ y, child, blocker }) => (
      rects.some((rect) => y >= rect.top && y <= rect.bottom) ? child : blocker
    ),
  });

  assert.equal(result.ok, true);
  assert.equal(result.click_diagnostics.strategy, "client_rect_candidates");
  assert.ok(rects.some((rect) => result.y >= rect.top && result.y <= rect.bottom));
  assert.notEqual(Math.round(result.y), 216, "must not use the bounding-box gap");
});

test("a real overlay blocks every candidate and returns bounded diagnostics", () => {
  const result = runClickPreparation({
    rects: [{ left: 100, right: 300, top: 100, bottom: 140 }],
    hitTest: ({ blocker }) => blocker,
  });

  assert.equal(result.ok, false);
  assert.match(result.message, /遮挡/);
  assert.equal(result.click_diagnostics.tested_count, 5);
  assert.equal(result.click_diagnostics.blockers.length, 5);
  assert.equal(result.click_diagnostics.blockers[0].role, "dialog");
});

test("an element without a visible client rect is rejected without dispatching a click", () => {
  const result = runClickPreparation({
    rects: [{ left: 0, right: 0, top: 0, bottom: 0 }],
    hitTest: () => {
      throw new Error("hit testing must not run");
    },
  });

  assert.equal(result.ok, false);
  assert.match(result.message, /没有可点击区域/);
  assert.equal(result.click_diagnostics.candidate_count, 0);
});

test("mouse dispatch maps the validated fragment through content quads before box-model fallback", () => {
  const preparedBranch = source.slice(
    source.indexOf("const preparedValue ="),
    source.indexOf('const fallback = await send("Runtime.callFunctionOn"', source.indexOf("const preparedValue =")),
  );
  assert.match(preparedBranch, /let x = preparedValue\.x/);
  assert.match(preparedBranch, /let y = preparedValue\.y/);
  assert.match(preparedBranch, /send\("DOM\.getContentQuads"/);
  assert.match(preparedBranch, /contentQuads\?\.quads\?\.\[selectedRectIndex\]/);
  assert.ok(
    preparedBranch.indexOf('send("Input.dispatchMouseEvent"') < preparedBranch.indexOf('send("DOM.getBoxModel"'),
    "validated coordinates must be preferred over the box-model center",
  );
});
