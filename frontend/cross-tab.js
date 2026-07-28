(function exposeCrossTab(scope) {
  function isSupportedUrl(url) {
    return /^https?:\/\//i.test(String(url || ""));
  }

  function normalizeTabDirectory(tabs, scopeWindowId, currentTabId, occupiedTabIds = []) {
    const occupied = new Set((Array.isArray(occupiedTabIds) ? occupiedTabIds : []).map(Number));
    return (Array.isArray(tabs) ? tabs : [])
      .filter((tab) => Number.isInteger(tab?.id) && tab.windowId === scopeWindowId)
      .sort((left, right) => Number(left.index || 0) - Number(right.index || 0))
      .slice(0, 500)
      .map((tab) => {
        const supported = isSupportedUrl(tab.url);
        return {
          tab_id: tab.id,
          title: String(tab.title || "").slice(0, 2_000),
          url: String(tab.url || "").slice(0, 8_000),
          index: Math.max(0, Number(tab.index) || 0),
          active: Boolean(tab.active),
          current: tab.id === currentTabId,
          pinned: Boolean(tab.pinned),
          available: tab.id !== currentTabId && supported && !tab.discarded && !tab.frozen && !occupied.has(tab.id),
        };
      });
  }

  function validateSwitchTarget(tab, { scopeWindowId, currentTabId, occupied = false } = {}) {
    if (!tab || !Number.isInteger(tab.id)) return { ok: false, reason: "missing" };
    if (tab.windowId !== scopeWindowId) return { ok: false, reason: "outside_window" };
    if (tab.id === currentTabId) return { ok: false, reason: "already_current" };
    if (!isSupportedUrl(tab.url)) return { ok: false, reason: "unsupported" };
    if (tab.discarded || tab.frozen) return { ok: false, reason: "unavailable" };
    if (occupied) return { ok: false, reason: "occupied" };
    return { ok: true, reason: "available" };
  }

  function keepsRunningForActivation({
    crossTabExecution,
    scopeWindowId,
    activeWindowId,
    activeTabId,
  } = {}) {
    return Boolean(
      crossTabExecution
      && Number.isInteger(scopeWindowId)
      && activeWindowId === scopeWindowId
      && Number.isInteger(activeTabId),
    );
  }

  const api = {
    isSupportedUrl,
    normalizeTabDirectory,
    validateSwitchTarget,
    keepsRunningForActivation,
  };
  scope.SuperWebCrossTab = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
}(typeof self !== "undefined" ? self : globalThis));
