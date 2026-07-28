(function exposeScrollPolicy(scope) {
  const SCROLL_ALLOWANCE = 4;
  const MIN_NEW_SEMANTIC_NODES = 3;
  const IGNORED_DYNAMIC_ROLES = new Set(["time", "timer", "progressbar", "scrollbar"]);

  function normalizeSemanticText(value) {
    return String(value || "").replace(/\s+/g, " ").trim().toLowerCase();
  }

  function hashText(value) {
    const text = String(value || "");
    let hash = 2166136261;
    for (let index = 0; index < text.length; index += 1) {
      hash ^= text.charCodeAt(index);
      hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(16).padStart(8, "0");
  }

  function semanticNodeKey(node) {
    const role = normalizeSemanticText(node?.role);
    if (!role || IGNORED_DYNAMIC_ROLES.has(role)) return "";
    const name = normalizeSemanticText(node?.name);
    const description = normalizeSemanticText(node?.description);
    const value = normalizeSemanticText(node?.value);
    const text = [name, description, value].filter(Boolean).join("\u0000");
    if (!text) return "";
    // Pure counters, clocks and percentages frequently change without loading
    // any new page meaning, so they must not replenish the scroll allowance.
    if (/^[\d\s:.,+\-/%]+$/.test(text)) return "";
    return `${role}\u0000${hashText(text)}`;
  }

  function semanticKeys(page) {
    const keys = new Set();
    for (const node of page?.nodes || []) {
      const key = semanticNodeKey(node);
      if (key) keys.add(key);
    }
    return keys;
  }

  function createScrollPolicyState(checkpoint = null) {
    const remaining = Number(checkpoint?.remaining);
    return {
      remaining: Number.isFinite(remaining)
        ? Math.min(SCROLL_ALLOWANCE, Math.max(0, Math.floor(remaining)))
        : SCROLL_ALLOWANCE,
      disabled: Boolean(checkpoint?.disabled),
      initialized: Boolean(checkpoint?.initialized),
      seenSemanticKeys: new Set(Array.isArray(checkpoint?.seenSemanticKeys)
        ? checkpoint.seenSemanticKeys.map(String)
        : []),
    };
  }

  function checkpointScrollPolicy(state) {
    return {
      remaining: Number(state?.remaining ?? SCROLL_ALLOWANCE),
      disabled: Boolean(state?.disabled),
      initialized: Boolean(state?.initialized),
      seenSemanticKeys: [...(state?.seenSemanticKeys || [])],
    };
  }

  function rememberCurrentSemantics(state, page) {
    for (const key of semanticKeys(page)) state.seenSemanticKeys.add(key);
    state.initialized = true;
  }

  function rejectScrollIfNeeded(state, action, page) {
    if (action?.name !== "scroll") return null;
    rememberCurrentSemantics(state, page);
    if (state.disabled || state.remaining <= 0) {
      state.disabled = true;
      return {
        ok: false,
        message: "本轮滚动额度已耗尽且没有发现足够的新语义内容。滚动已禁用，请根据现有页面信息继续。",
        scroll_disabled: true,
        scroll_remaining: 0,
      };
    }
    const viewport = page?.viewport || {};
    const scrollY = Number(viewport.scroll_y || 0);
    const height = Number(viewport.height || 0);
    const scrollHeight = Number(viewport.scroll_height || 0);
    const atTop = scrollY <= 1;
    const atBottom = scrollHeight > 0 && scrollY + height >= scrollHeight - 2;
    if ((action.direction === "up" && atTop) || (action.direction === "down" && atBottom)) {
      state.disabled = true;
      return {
        ok: false,
        message: "页面已经到达该方向的边界，滚动已禁用；当前快照就是已挂载的全部信息。",
        scroll_disabled: true,
        scroll_remaining: state.remaining,
      };
    }
    state.remaining -= 1;
    return null;
  }

  function recordScrollOutcome(state, _beforePage, afterPage, result) {
    const afterKeys = semanticKeys(afterPage);
    const newKeys = [...afterKeys].filter((key) => !state.seenSemanticKeys.has(key));
    for (const key of afterKeys) state.seenSemanticKeys.add(key);

    const meaningful = newKeys.length >= MIN_NEW_SEMANTIC_NODES;
    if (meaningful) state.remaining = SCROLL_ALLOWANCE;
    const viewport = afterPage?.viewport || {};
    const scrollY = Number(viewport.scroll_y || 0);
    const height = Number(viewport.height || 0);
    const scrollHeight = Number(viewport.scroll_height || 0);
    const atCurrentBoundary = result?.scroll_direction === "up"
      ? scrollY <= 1
      : result?.scroll_direction === "down" && scrollHeight > 0 && scrollY + height >= scrollHeight - 2;
    // Use the settled page dimensions instead of the immediate scroll result:
    // lazy loading may append content after the scroll initially reached bottom.
    if (atCurrentBoundary || (!meaningful && state.remaining <= 0)) state.disabled = true;

    const status = meaningful
      ? `发现 ${newKeys.length} 个此前未出现的有效语义节点，滚动额度已恢复为 ${SCROLL_ALLOWANCE} 次`
      : `没有发现足够的新语义节点，剩余滚动额度 ${state.remaining}/${SCROLL_ALLOWANCE}`;
    const disabled = state.disabled ? "；后续滚动已禁用" : "";
    return {
      ...result,
      message: `${result?.message || "页面已滚动"}；${status}${disabled}`,
      new_semantic_nodes: newKeys.length,
      scroll_remaining: state.remaining,
      scroll_disabled: state.disabled,
    };
  }

  const api = {
    SCROLL_ALLOWANCE,
    MIN_NEW_SEMANTIC_NODES,
    createScrollPolicyState,
    checkpointScrollPolicy,
    hashText,
    semanticNodeKey,
    semanticKeys,
    rejectScrollIfNeeded,
    recordScrollOutcome,
  };
  scope.SuperWebScrollPolicy = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
}(typeof self !== "undefined" ? self : globalThis));
