(function exposeConversationScroll(scope) {
  const BOTTOM_THRESHOLD_PX = 12;

  function finiteNonNegative(value, fallback = 0) {
    const number = Number(value);
    return Number.isFinite(number) ? Math.max(0, number) : fallback;
  }

  function normalizeScrollState(value) {
    if (!value || typeof value !== "object") return null;
    const sessionId = typeof value.sessionId === "string" ? value.sessionId : "";
    if (!sessionId) return null;
    return {
      sessionId,
      scrollTop: finiteNonNegative(value.scrollTop),
      scrollHeight: finiteNonNegative(value.scrollHeight),
      clientHeight: finiteNonNegative(value.clientHeight),
      atBottom: Boolean(value.atBottom),
      updatedAt: finiteNonNegative(value.updatedAt),
      sourceId: typeof value.sourceId === "string" ? value.sourceId.slice(0, 100) : "",
    };
  }

  function captureScrollState(element, sessionId, options = {}) {
    if (!element || !sessionId) return null;
    const scrollTop = finiteNonNegative(element.scrollTop);
    const scrollHeight = finiteNonNegative(element.scrollHeight);
    const clientHeight = finiteNonNegative(element.clientHeight);
    const maximum = Math.max(0, scrollHeight - clientHeight);
    return normalizeScrollState({
      sessionId,
      scrollTop,
      scrollHeight,
      clientHeight,
      atBottom: maximum - scrollTop <= BOTTOM_THRESHOLD_PX,
      updatedAt: options.updatedAt ?? Date.now(),
      sourceId: options.sourceId || "",
    });
  }

  function resolveScrollTop(value, element) {
    const state = normalizeScrollState(value);
    if (!state || !element) return 0;
    const maximum = Math.max(0, finiteNonNegative(element.scrollHeight) - finiteNonNegative(element.clientHeight));
    return state.atBottom ? maximum : Math.min(maximum, state.scrollTop);
  }

  const api = { BOTTOM_THRESHOLD_PX, normalizeScrollState, captureScrollState, resolveScrollTop };
  scope.SuperWebConversationScroll = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
}(typeof self !== "undefined" ? self : globalThis));
