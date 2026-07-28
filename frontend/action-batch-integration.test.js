const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const background = fs.readFileSync(path.join(__dirname, "background.js"), "utf8");
const agent = fs.readFileSync(path.join(__dirname, "..", "backend", "app", "agent.py"), "utf8");

assert.match(background, /"action-batch\.js"/);
assert.match(background, /event\.type === "action_batch"/);
assert.match(background, /SuperWebActionBatch\.prepareBatch\(batchOriginPage, actions\)/);
assert.match(background, /evaluatePendingBatch\(/);
assert.match(background, /agent_action_batch_interrupted/);
assert.match(background, /batch_remaining/);
assert.match(agent, /actions 只包含浏览器与工作区动作，必须包含 1 到 5 个/);
assert.match(agent, /pet 不占 actions 的 1–5 个限额/);
assert.match(agent, /"type": "action_batch"/);

console.log("action batch integration tests passed");
