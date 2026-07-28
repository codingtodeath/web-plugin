(function exposePlanResume(scope) {
  function hasVisibleSupplement(message) {
    const metadata = message?.metadata || {};
    return Boolean(String(metadata.user_text || "").trim() || metadata.quotes?.length);
  }

  function collectPlanResumeText(messages, planId = null) {
    const items = Array.isArray(messages) ? messages : [];
    const targetPlanId = planId == null ? null : String(planId);
    const matchesBase = (message) => {
      const metadata = message?.metadata || {};
      if (message?.role !== "user" || metadata.action_mode !== "plan" || metadata.plan_resume) return false;
      if (targetPlanId) {
        return Boolean(metadata.plan_feedback) && String(metadata.plan_id || "") === targetPlanId;
      }
      return !metadata.plan_feedback && !metadata.plan_execution_feedback;
    };

    let baseIndex = -1;
    for (let index = items.length - 1; index >= 0; index -= 1) {
      if (matchesBase(items[index])) {
        baseIndex = index;
        break;
      }
    }
    if (baseIndex < 0) return "";

    const parts = [String(items[baseIndex].content || "").trim()].filter(Boolean);
    for (const message of items.slice(baseIndex + 1)) {
      const metadata = message?.metadata || {};
      if (message?.role !== "user" || !metadata.plan_resume || !hasVisibleSupplement(message)) continue;
      const samePlan = targetPlanId
        ? Boolean(metadata.plan_feedback) && String(metadata.plan_id || "") === targetPlanId
        : !metadata.plan_feedback && !metadata.plan_execution_feedback && !metadata.plan_id;
      if (samePlan) parts.push(String(message.content || "").trim());
    }
    return parts.filter(Boolean).join("\n\n");
  }

  const api = { collectPlanResumeText };
  scope.SuperWebPlanResume = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
}(typeof self !== "undefined" ? self : globalThis));
