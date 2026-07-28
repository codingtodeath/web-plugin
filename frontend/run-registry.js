(function exposeRunRegistry(scope) {
  function createRunRegistry() {
    const bySession = new Map();
    const byTab = new Map();

    function all() {
      return [...new Set(bySession.values())];
    }

    function forTab(tabId) {
      return [...(byTab.get(tabId) || [])];
    }

    function getSession(sessionId) {
      return bySession.get(sessionId) || null;
    }

    function register(run) {
      const previous = bySession.get(run.sessionId);
      if (previous && previous !== run) unregister(previous);
      bySession.set(run.sessionId, run);
      const tabRuns = byTab.get(run.tabId) || new Set();
      tabRuns.add(run);
      byTab.set(run.tabId, tabRuns);
      return run;
    }

    function unregister(run) {
      if (!run) return;
      if (bySession.get(run.sessionId) === run) bySession.delete(run.sessionId);
      const tabRuns = byTab.get(run.tabId);
      if (!tabRuns) return;
      tabRuns.delete(run);
      if (!tabRuns.size) byTab.delete(run.tabId);
    }

    function move(run, newTabId) {
      if (!run || run.tabId === newTabId) return;
      const oldTabRuns = byTab.get(run.tabId);
      oldTabRuns?.delete(run);
      if (oldTabRuns && !oldTabRuns.size) byTab.delete(run.tabId);
      run.tabId = newTabId;
      const newTabRuns = byTab.get(newTabId) || new Set();
      newTabRuns.add(run);
      byTab.set(newTabId, newTabRuns);
    }

    function activeForTab(tabId, excludedSessionId = null) {
      return forTab(tabId).find((run) => (
        !run.done
        && !run.paused
        && run.sessionId !== excludedSessionId
      )) || null;
    }

    return { all, forTab, getSession, register, unregister, move, activeForTab };
  }

  const api = { createRunRegistry };
  scope.SuperWebRunRegistry = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
}(typeof self !== "undefined" ? self : globalThis));
