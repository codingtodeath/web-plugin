(function exposeUiState(scope) {
  function normalizeSessionId(value) {
    return typeof value === "string" && value ? value : null;
  }

  function clearSessionFocus(state, sessionId) {
    const target = normalizeSessionId(sessionId);
    if (!target || normalizeSessionId(state.activeSessionId) !== target) return state;
    return { ...state, activeSessionId: null };
  }

  function visibleUserMessageText(message) {
    const metadata = message?.metadata || {};
    if (typeof metadata.user_text === "string") {
      return metadata.user_text.trim() || (metadata.resumed ? "继续任务" : "");
    }
    if (metadata.resumed) return "继续任务";
    return String(message?.content || "");
  }

  function mapHas(collection, key) {
    if (collection instanceof Map || collection instanceof Set) return collection.has(key);
    return Array.isArray(collection) && collection.some((item) => (
      typeof item === "string" ? item === key : item?.sessionId === key
    ));
  }

  function mapGet(collection, key) {
    if (collection instanceof Map) return collection.get(key);
    if (!Array.isArray(collection)) return null;
    return collection.find((item) => item?.sessionId === key) || null;
  }

  function sessionTaskStatus(sessionId, runStates, pausedTasks) {
    const target = normalizeSessionId(sessionId);
    if (!target) return null;
    const run = mapGet(runStates, target);
    if (mapHas(pausedTasks, target) || run?.status === "paused") return "paused";
    return run?.status === "running" ? "running" : null;
  }

  function tabHasOtherRunningSession(runStates, tabId, activeSessionId) {
    if (!Number.isInteger(tabId)) return false;
    const runs = runStates instanceof Map ? [...runStates.values()] : (Array.isArray(runStates) ? runStates : []);
    return runs.some((run) => (
      run?.status === "running"
      && Number(run.tabId) === tabId
      && run.sessionId !== activeSessionId
    ));
  }

  function shouldRenderRunEvent(eventSessionId, activeSessionId) {
    const target = normalizeSessionId(eventSessionId);
    return !target || target === normalizeSessionId(activeSessionId);
  }

  function normalizeTaskPreferences(value) {
    const actionMode = ["ask", "action", "plan"].includes(value?.actionMode)
      ? value.actionMode
      : "action";
    const configuredCrossTab = typeof value?.crossTabExecution === "boolean"
      ? value.crossTabExecution
      : true;
    return {
      actionMode,
      crossTabExecution: actionMode !== "ask" && configuredCrossTab,
    };
  }

  function normalizeTaskPreferencesByWindow(value) {
    const entries = Object.entries(value && typeof value === "object" ? value : {})
      .filter(([windowId]) => Number.isInteger(Number(windowId)))
      .slice(-32)
      .map(([windowId, preferences]) => [String(Number(windowId)), normalizeTaskPreferences(preferences)]);
    return Object.fromEntries(entries);
  }

  function taskPreferencesForWindow(state, windowId) {
    const normalizedWindowId = Number(windowId);
    if (!Number.isInteger(normalizedWindowId)) return normalizeTaskPreferences(null);
    const byWindow = normalizeTaskPreferencesByWindow(state?.taskPreferencesByWindow);
    return normalizeTaskPreferences(byWindow[String(normalizedWindowId)]);
  }

  function updateTaskPreferencesForWindow(state, windowId, preferences) {
    const normalizedWindowId = Number(windowId);
    if (!Number.isInteger(normalizedWindowId)) return state;
    return {
      ...state,
      taskPreferencesByWindow: {
        ...normalizeTaskPreferencesByWindow(state?.taskPreferencesByWindow),
        [String(normalizedWindowId)]: normalizeTaskPreferences(preferences),
      },
    };
  }

  function removeTaskPreferencesForWindow(state, windowId) {
    const byWindow = normalizeTaskPreferencesByWindow(state?.taskPreferencesByWindow);
    delete byWindow[String(Number(windowId))];
    return { ...state, taskPreferencesByWindow: byWindow };
  }

  const api = {
    clearSessionFocus,
    visibleUserMessageText,
    sessionTaskStatus,
    tabHasOtherRunningSession,
    shouldRenderRunEvent,
    normalizeTaskPreferences,
    normalizeTaskPreferencesByWindow,
    taskPreferencesForWindow,
    updateTaskPreferencesForWindow,
    removeTaskPreferencesForWindow,
  };
  scope.SuperWebUIState = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
}(typeof window !== "undefined" ? window : globalThis));
