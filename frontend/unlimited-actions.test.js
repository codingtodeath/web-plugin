const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const panelHtml = [
  fs.readFileSync(path.join(__dirname, "src", "panel", "PanelApp.tsx"), "utf8"),
  ...fs.readdirSync(path.join(__dirname, "src", "panel", "components"))
    .filter((name) => name.endsWith(".tsx"))
    .map((name) => fs.readFileSync(path.join(__dirname, "src", "panel", "components", name), "utf8")),
].join("\n");
const panelJs = fs.readFileSync(path.join(__dirname, "src", "controllers", "panel-controller.js"), "utf8");
const background = fs.readFileSync(path.join(__dirname, "background.js"), "utf8");

assert.doesNotMatch(panelHtml, /max-steps|unlimited-steps|限制步数/);
assert.doesNotMatch(panelJs, /selectedMaxSteps|maxStepsInput|unlimitedStepsInput/);
assert.doesNotMatch(background, /SuperWebStepLimit|action_limit|达到动作步数限制/);
assert.equal(
  [...background.matchAll(/for \(let index = 0; ; index \+= 1\)/g)].length,
  2,
  "both action loops should continue until the model answers or the run is interrupted",
);

console.log("unlimited action tests passed");
