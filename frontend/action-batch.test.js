const assert = require("node:assert/strict");
const {
  MAX_BATCH_ACTIONS,
  evaluateContinuation,
  prepareBatch,
  significantGlobalChange,
} = require("./action-batch.js");

function formPage(nodes, url = "https://example.test/form") {
  return {
    url,
    nodes: [
      { role: "form", name: "注册", depth: 0 },
      ...nodes.map((node) => ({ depth: 1, ...node })),
    ],
  };
}

const original = formPage([
  { role: "textbox", name: "姓名", ref: "ax-1" },
  { role: "textbox", name: "邮箱", ref: "ax-2" },
  { role: "button", name: "提交", ref: "ax-3" },
]);
const actions = [
  { name: "type", ref: "ax-1", text: "张三", press_enter: false },
  { name: "type", ref: "ax-2", text: "a@example.test", press_enter: false },
  { name: "click", ref: "ax-3" },
];

assert.equal(MAX_BATCH_ACTIONS, 5);
const prepared = prepareBatch(original, actions);
assert.equal(prepared.length, 3);

const localUpdate = {
  ...original,
  nodes: [...original.nodes, { role: "status", name: "姓名可用", depth: 1 }],
};
assert.equal(evaluateContinuation(original, localUpdate, actions[1], prepared[1].target).continue, true);

const missingTarget = formPage([
  { role: "textbox", name: "姓名", ref: "ax-1" },
  { role: "button", name: "提交", ref: "ax-3" },
]);
assert.equal(evaluateContinuation(original, missingTarget, actions[1], prepared[1].target).reason, "target_missing");

const changedIdentity = formPage([
  { role: "textbox", name: "姓名", ref: "ax-1" },
  { role: "textbox", name: "联系电话", ref: "ax-2" },
  { role: "button", name: "提交", ref: "ax-3" },
]);
assert.equal(
  evaluateContinuation(original, changedIdentity, actions[1], prepared[1].target).reason,
  "target_identity_changed",
);

const dialogOpened = {
  ...original,
  nodes: [...original.nodes, { role: "dialog", name: "确认", depth: 0 }],
};
assert.equal(
  evaluateContinuation(original, dialogOpened, actions[1], prepared[1].target).reason,
  "blocking_layer_appeared",
);

assert.equal(
  evaluateContinuation(original, { ...original, url: "https://example.test/done" }, actions[1], prepared[1].target).reason,
  "url_changed",
);

const largeStable = formPage(Array.from({ length: 100 }, (_, index) => ({
  role: "button", name: `操作 ${index}`, ref: `ax-${index}`,
})));
const smallMutation = formPage(Array.from({ length: 100 }, (_, index) => ({
  role: "button", name: index < 10 ? `新操作 ${index}` : `操作 ${index}`, ref: `ax-${index}`,
})));
assert.equal(significantGlobalChange(largeStable, smallMutation).significant, false);

const largeMutation = formPage(Array.from({ length: 100 }, (_, index) => ({
  role: "button", name: index < 50 ? `新操作 ${index}` : `操作 ${index}`, ref: `ax-${index}`,
})));
assert.equal(significantGlobalChange(largeStable, largeMutation).significant, true);

const tinyBefore = formPage([
  { role: "button", name: "A", ref: "ax-a" },
  { role: "button", name: "B", ref: "ax-b" },
]);
const tinyAfter = formPage([
  { role: "button", name: "C", ref: "ax-c" },
  { role: "button", name: "D", ref: "ax-d" },
]);
assert.equal(significantGlobalChange(tinyBefore, tinyAfter).significant, true);

const singleBefore = formPage([{ role: "button", name: "登录", ref: "ax-login" }]);
const singleAfter = formPage([{ role: "button", name: "退出", ref: "ax-logout" }]);
const singleReplacement = significantGlobalChange(singleBefore, singleAfter);
assert.equal(singleReplacement.completeReplacement, true);
assert.equal(singleReplacement.significant, true);

console.log("action batch tests passed");
