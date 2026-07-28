const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const css = fs.readFileSync(path.join(__dirname, "src", "styles", "panel-runtime.css"), "utf8");

assert.match(
  css,
  /\.messages\s*>\s*\*\s*\{[^}]*flex-shrink\s*:\s*0\s*;/s,
  "message children must not shrink; the messages container should scroll instead",
);

assert.match(
  css,
  /\.task-notice\s*\{[^}]*width\s*:\s*100%[^}]*font-size\s*:\s*12px[^}]*text-align\s*:\s*center/s,
  "paused task notices should be small, full-width, centered status text",
);

console.log("message layout tests passed");
