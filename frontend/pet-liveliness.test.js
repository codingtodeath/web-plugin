const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const read = (name) => fs.readFileSync(path.join(__dirname, name), "utf8");
const host = read("pet-host.js");
const styles = read("pet-host.css");
const background = read("background.js");
const behavior = read("pet-behavior.js");

test("micro gestures have independent blink, gaze and idle schedulers", () => {
  assert.match(host, /let blinkTimer = null/);
  assert.match(host, /let gazeTimer = null/);
  assert.match(host, /roll < 0\.3 \? "double-blink"/);
  assert.match(host, /roll < 0\.4 \? "stagger-blink"/);
  assert.match(host, /PetBehavior\?\.pickIdleGesture/);
  assert.match(behavior, /function idleTier/);
  assert.match(behavior, /function pickStateGesture/);
  assert.match(behavior, /"proud-bob"/);
  assert.match(behavior, /"comfort"/);
});

test("the pet follows pointer gaze without changing semantic expressions", () => {
  assert.match(host, /document\.addEventListener\("pointermove", onDocumentPointerMove/);
  assert.match(host, /PetBehavior\?\.gazeFromPointer/);
  assert.match(styles, /\.pet__gaze/);
  assert.match(styles, /will-change: transform/);
});

test("new composable expressions are supported by frontend and delivery", () => {
  for (const expression of [
    "relieved", "startled", "mischievous", "drowsy", "dizzy", "grateful",
  ]) {
    assert.match(host, new RegExp(`"${expression}"`));
    assert.match(background, new RegExp(`${expression}:`));
    assert.match(styles, new RegExp(`data-expression="${expression}"`));
  }
});

test("caption bubbles are anchored and adapt to the pet position", () => {
  assert.match(host, /host\.dataset\.captionAlign = placement\.xRatio < 0\.24/);
  assert.match(styles, /\.pet__caption::after/);
  assert.match(styles, /:host\(\[data-caption-align="start"\]\) \.pet__caption/);
  assert.match(styles, /:host\(\[data-caption-align="end"\]\) \.pet__caption/);
  assert.doesNotMatch(styles, /\.pet\[data-side="left"\] \.pet__caption/);
});

test("agent captions rotate with fixed short phrases", () => {
  assert.match(background, /const PET_EXPRESSION_CAPTIONS =/);
  assert.match(background, /function petCaption\(cue\)/);
  assert.match(background, /generated && Math\.random\(\) < 0\.62/);
  assert.match(background, /label: petCaption\(normalized\)/);
  assert.match(host, /const IDLE_CAPTIONS =/);
  assert.match(host, /function randomIdleCaption\(\)/);
});

test("mechanical eyes use a larger but still wide rectangular silhouette", () => {
  assert.match(host, /width="19" height="6\.5" rx="3\.25"/);
  assert.equal(
    (host.match(/width="19" height="6\.5" rx="3\.25"/g) || []).length,
    2,
  );
  assert.match(host, /r="5\.2"/);
});
