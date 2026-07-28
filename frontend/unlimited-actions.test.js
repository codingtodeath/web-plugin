const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const panelHtml = fs.readFileSync(path.join(__dirname, "panel.html"), "utf8");
const panelJs = fs.readFileSync(path.join(__dirname, "panel.js"), "utf8");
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
