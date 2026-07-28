const assert = require("node:assert/strict");
const { collectPlanResumeText } = require("./plan-resume.js");

function user(content, metadata) {
  return { role: "user", content, metadata: { action_mode: "plan", ...metadata } };
}

function testInitialPlanningResumeKeepsOriginalAndRealSupplements() {
  const messages = [
    user("调研三个方案", { plan_feedback: false }),
    user("继续规划任务", { plan_resume: true, resumed: true, user_text: "", quotes: [] }),
    user("优先比较成本", { plan_resume: true, resumed: true, user_text: "优先比较成本", quotes: [] }),
  ];
  assert.equal(collectPlanResumeText(messages), "调研三个方案\n\n优先比较成本");
}

function testRevisionResumeIsScopedToPlan() {
  const messages = [
    user("旧计划意见", { plan_feedback: true, plan_id: "old" }),
    user("把第二步拆开", { plan_feedback: true, plan_id: "plan-1" }),
    user("并补充验收条件", {
      plan_feedback: true,
      plan_resume: true,
      plan_id: "plan-1",
      user_text: "并补充验收条件",
    }),
  ];
  assert.equal(
    collectPlanResumeText(messages, "plan-1"),
    "把第二步拆开\n\n并补充验收条件",
  );
}

function testMissingBaseReturnsEmpty() {
  assert.equal(collectPlanResumeText([], "missing"), "");
}

testInitialPlanningResumeKeepsOriginalAndRealSupplements();
testRevisionResumeIsScopedToPlan();
testMissingBaseReturnsEmpty();
console.log("plan resume tests passed");
