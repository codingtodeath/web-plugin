const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const read = (relativePath) => fs.readFileSync(path.join(__dirname, relativePath), "utf8");
const background = read("background.js");
const panel = read("src/controllers/panel-controller.js");

test("premature terminal answers are retracted before the regenerated action continues", () => {
  assert.match(background, /event\.type === "answer_reset"/);
  assert.match(background, /progress\.answer = progress\.answer\.slice\(0, roundAnswerStart\)/);
  assert.match(background, /premature_terminal_answer_retracted/);
  assert.match(background, /run\.answerPacer\.cancel\(\)/);
  assert.match(panel, /discard\(\)\s*\{/);
  assert.match(panel, /stream\.renderer\?\.discard\(\)/);
  assert.match(panel, /createThinkingActivity\(event\.message/);
});
