const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const read = (name) => fs.readFileSync(path.join(__dirname, name), "utf8");
const settings = read(path.join("src", "settings", "SettingsApp.tsx"));
const controller = read(path.join("src", "controllers", "settings-controller.js"));
const settingsCss = read(path.join("src", "styles", "settings-runtime.css"));
const background = read("background.js");
const content = read("content.js");
const host = read("pet-host.js");
const petCss = read("pet-host.css");

test("settings expose three intentional pet palettes", () => {
  for (const theme of ["cream", "cotton", "warm-gray"]) {
    assert.match(settings, new RegExp(`value: "${theme}"`));
  }
  assert.match(settings, /name="petTheme"/);
  assert.match(controller, /petTheme: "cream"/);
  assert.match(controller, /input\[name="petTheme"\]:checked/);
  assert.match(settingsCss, /\.pet-theme-swatches/);
});

test("pet theme is distributed by trusted extension contexts", () => {
  assert.match(background, /petTheme: "cream"/);
  assert.match(background, /type: "SET_PET_THEME"/);
  assert.match(background, /petTheme: normalizePetTheme\(settings\.petTheme\)/);
  assert.match(content, /petTheme = response\?\.petTheme \|\| "cream"/);
  assert.match(content, /ensurePet\(\)\?\.setTheme\(petTheme\)/);
  assert.match(host, /function setTheme/);
});

test("palettes use a restrained base glow and localized emotion colors", () => {
  assert.match(petCss, /:host\(\[data-pet-theme="cotton"\]\)/);
  assert.match(petCss, /:host\(\[data-pet-theme="warm-gray"\]\)/);
  assert.match(petCss, /--pet-line: #f7f2ea/);
  assert.match(petCss, /--pet-outline: rgba\(54, 48, 45, \.62\)/);
  assert.match(petCss, /--pet-glow: rgba\(255, 224, 192, \.28\)/);
  assert.match(petCss, /drop-shadow\(0 0 \.65px var\(--pet-outline\)\)/);
  assert.match(petCss, /drop-shadow\(0 0 3\.2px var\(--pet-glow\)\)/);
  assert.match(petCss, /\.pet\[data-expression="cry"\] \.pet__tears/);
  assert.match(petCss, /\.pet\[data-expression="love"\] \.pet__heart/);
  assert.doesNotMatch(petCss, /--pet-glow: rgba\([^;]+,\s*\.(?:6|7|8|9)\d*\)/);
});
