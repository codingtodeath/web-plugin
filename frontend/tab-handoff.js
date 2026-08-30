(function exposeTabHandoff(scope) {
  function isHttpTab(tab) {
    return /^https?:/i.test(String(tab?.url || ""));
  }

  function selectOpenedTab(candidates, sourceTabId) {
    const tabs = (Array.isArray(candidates) ? candidates : []).filter((tab) => Number.isInteger(tab?.id));
    const openedBySource = tabs.find((tab) => tab.openerTabId === sourceTabId);
    if (openedBySource) return openedBySource;
    const webTabs = tabs.filter(isHttpTab);
    return webTabs.find((tab) => tab.active)
      || tabs.find((tab) => tab.active)
      || (webTabs.length === 1 ? webTabs[0] : null)
      || (tabs.length === 1 ? tabs[0] : null);
  }

  function pauseDecision({
    runTabId,
    activeTabId,
    pendingTargetTabId,
    actionInProgress,
    navigationGuardUntil,
    now = Date.now(),
  }) {
    if (activeTabId === runTabId) return "ignore";
    if (
      activeTabId === pendingTargetTabId
      && Number(navigationGuardUntil || 0) > now
    ) return "defer";
    if (actionInProgress) return "defer";
    return "pause";
  }

  function shouldFollowOpenedTab({ sourceWasActive, targetIsActive }) {
    return Boolean(sourceWasActive || targetIsActive);
  }

  const api = { pauseDecision, selectOpenedTab, shouldFollowOpenedTab };
  scope.SuperWebTabHandoff = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
}(typeof self !== "undefined" ? self : globalThis));
