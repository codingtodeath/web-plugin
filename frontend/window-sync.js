(function exposeWindowSync(scope) {
  function normalizeWindowIds(value) {
    return [...new Set((Array.isArray(value) ? value : [])
      .filter((candidate) => candidate !== null && candidate !== "")
      .map(Number)
      .filter((candidate) => Number.isInteger(candidate) && candidate > 0))];
  }

  function isWindowSynced(state, windowId) {
    return Number.isInteger(Number(windowId)) && Number(windowId) > 0
      && normalizeWindowIds(state?.syncedWindowIds).includes(Number(windowId));
  }

  function joinWindow(state, windowId) {
    const id = Number(windowId);
    if (!Number.isInteger(id) || id <= 0) return state;
    return {
      ...state,
      windowSyncInitialized: true,
      syncedWindowIds: normalizeWindowIds([...(state?.syncedWindowIds || []), id]),
    };
  }

  function removeWindow(state, windowId) {
    const id = Number(windowId);
    return {
      ...state,
      windowSyncInitialized: true,
      syncedWindowIds: normalizeWindowIds(state?.syncedWindowIds).filter((candidate) => candidate !== id),
    };
  }

  function clickTransition(state, windowId) {
    if (!isWindowSynced(state, windowId)) return { ...joinWindow(state, windowId), open: true };
    return { ...state, open: !Boolean(state?.open) };
  }

  function isPanelOpenInWindow(state, windowId) {
    return Boolean(state?.open) && isWindowSynced(state, windowId);
  }

  function attachTransition(state, sourceWasSynced, targetWindowId) {
    return sourceWasSynced ? joinWindow(state, targetWindowId) : state;
  }

  const api = {
    normalizeWindowIds,
    isWindowSynced,
    joinWindow,
    removeWindow,
    clickTransition,
    isPanelOpenInWindow,
    attachTransition,
  };
  scope.SuperWebWindowSync = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
}(typeof self !== "undefined" ? self : globalThis));
