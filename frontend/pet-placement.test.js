const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const read = (name) => fs.readFileSync(path.join(__dirname, name), "utf8");
const host = read("pet-host.js");
const styles = read("pet-host.css");
const content = read("content.js");
const background = read("background.js");
const settings = read(path.join("src", "settings", "SettingsApp.tsx"));
const controller = read(path.join("src", "controllers", "settings-controller.js"));

test("pet keeps a free two-dimensional placement without edge snapping", () => {
  assert.match(host, /function normalizedPlacement\(value\)/);
  assert.match(host, /xRatio:/);
  assert.match(host, /yRatio:/);
  assert.match(host, /xRatio: \(left - EDGE_GAP\) \/ availableX/);
  assert.match(host, /yRatio: \(top - EDGE_GAP\) \/ availableY/);
  assert.match(host, /options\.onPlacementChange\?\.\(placement\)/);
  assert.doesNotMatch(host, /placement\.side/);
  assert.doesNotMatch(host, /dataset\.side/);
  assert.doesNotMatch(host, /applyPlacement\(\{ animate: true \}\)/);
});

test("new and legacy placements resolve to a bottom-right compatible default", () => {
  assert.match(host, /const legacyXRatio = value\?\.side === "left" \? 0 : 1/);
  assert.match(host, /Number\.isFinite\(Number\(value\?\.yRatio\)\) \? Number\(value\.yRatio\) : 1/);
  assert.match(background, /saved\.petPlacement\?\.side === "left" \? 0 : 1/);
  assert.match(background, /Number\(saved\.petPlacement\.yRatio\)\s*: 1/);
});

test("pet scale and visibility are adjustable both inline and in settings", () => {
  assert.match(host, /const DEFAULT_SCALE = 1\.25/);
  assert.match(host, /data-pet-control="smaller"/);
  assert.match(host, /data-pet-control="larger"/);
  assert.match(host, /data-pet-control="hide"/);
  assert.match(host, /setScale,/);
  assert.match(host, /setVisible,/);
  assert.match(styles, /\.pet:hover \.pet__controls/);

  assert.match(settings, /id="petScale"/);
  assert.match(settings, /min="0\.75" max="1\.75"/);
  assert.match(settings, /id="petVisible"/);
  assert.match(controller, /petScale: 1\.25/);
  assert.match(controller, /petVisible: true/);
  assert.match(controller, /petScaleOutput\.value = `\$\{Math\.round\(scale \* 100\)\}%`/);
});

test("scale and visibility changes synchronize through trusted extension state", () => {
  for (const type of ["SET_PET_SCALE", "SET_PET_VISIBILITY"]) {
    assert.match(background, new RegExp(`type: "${type}"`));
  }
  assert.match(content, /type: "PET_SCALE_CHANGED"/);
  assert.match(content, /type: "PET_VISIBILITY_CHANGED"/);
  assert.match(content, /ensurePet\(\)\?\.setScale\(petScale\)/);
  assert.match(content, /ensurePet\(\)\?\.setVisible\(petVisible\)/);
  assert.match(background, /petScale: normalizePetScale\(settings\.petScale\)/);
  assert.match(background, /petVisible: settings\.petVisible !== false/);
});

test("hands and action marks have stronger visual weight than before", () => {
  assert.match(styles, /\.pet__hand\s*\{\s*stroke-width: 2\.05/);
  assert.match(styles, /\.pet__action-symbol\s*\{[\s\S]*stroke-width: 1\.65/);
  assert.match(host, /M15 41 Q6 39 4 30/);
});
