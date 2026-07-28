(function exposeActionBatch(scope) {
  const MAX_BATCH_ACTIONS = 5;
  const STRUCTURAL_ROLES = new Set([
    "form", "dialog", "alertdialog", "menu", "listbox", "main", "navigation",
    "region", "table", "list",
  ]);
  const BLOCKING_ROLES = new Set(["dialog", "alertdialog", "menu", "listbox"]);
  const GLOBAL_CHANGE_RATIO = 0.40;
  const SMALL_PAGE_CHANGE_RATIO = 0.75;
  const MIN_GLOBAL_CHANGED_CONTROLS = 8;
  const MIN_SMALL_PAGE_CHANGED_CONTROLS = 4;

  function normalizeText(value) {
    return String(value || "").replace(/\s+/g, " ").trim().toLowerCase();
  }

  function nodeRole(node) {
    return normalizeText(node?.role);
  }

  function containerKeys(nodes) {
    const keys = new Array(nodes.length).fill("");
    const stack = [];
    for (let index = 0; index < nodes.length; index += 1) {
      const node = nodes[index] || {};
      const depth = Math.max(0, Number(node.depth || 0));
      while (stack.length && stack.at(-1).depth >= depth) stack.pop();
      const container = [...stack].reverse().find((entry) => STRUCTURAL_ROLES.has(entry.role));
      keys[index] = container?.key || "";
      const role = nodeRole(node);
      stack.push({
        depth,
        role,
        key: STRUCTURAL_ROLES.has(role) ? `${role}\u0000${normalizeText(node.name)}` : "",
      });
    }
    return keys;
  }

  function targetFingerprint(page, ref) {
    const nodes = Array.isArray(page?.nodes) ? page.nodes : [];
    const index = nodes.findIndex((node) => String(node?.ref || "") === String(ref || ""));
    if (index < 0) return null;
    const node = nodes[index];
    return {
      ref: String(node.ref),
      role: nodeRole(node),
      name: normalizeText(node.name),
      container: containerKeys(nodes)[index],
    };
  }

  function countKeys(keys) {
    const counts = new Map();
    for (const key of keys) counts.set(key, (counts.get(key) || 0) + 1);
    return counts;
  }

  function blockerCounts(page) {
    return countKeys((page?.nodes || []).flatMap((node) => {
      const role = nodeRole(node);
      return BLOCKING_ROLES.has(role) ? [`${role}\u0000${normalizeText(node.name)}`] : [];
    }));
  }

  function actionableCounts(page) {
    const nodes = Array.isArray(page?.nodes) ? page.nodes : [];
    const containers = containerKeys(nodes);
    return countKeys(nodes.flatMap((node, index) => {
      if (!node?.ref) return [];
      return [`${nodeRole(node)}\u0000${normalizeText(node.name)}\u0000${containers[index]}`];
    }));
  }

  function multisetDelta(beforeCounts, afterCounts) {
    let beforeTotal = 0;
    let afterTotal = 0;
    let overlap = 0;
    for (const count of beforeCounts.values()) beforeTotal += count;
    for (const count of afterCounts.values()) afterTotal += count;
    for (const [key, count] of beforeCounts) overlap += Math.min(count, afterCounts.get(key) || 0);
    const largestTotal = Math.max(beforeTotal, afterTotal);
    return {
      beforeTotal,
      afterTotal,
      overlap,
      changedCount: beforeTotal + afterTotal - (2 * overlap),
      changeRatio: largestTotal ? 1 - (overlap / largestTotal) : 0,
    };
  }

  function newBlockingLayer(beforePage, afterPage) {
    const before = blockerCounts(beforePage);
    const after = blockerCounts(afterPage);
    for (const [key, count] of after) {
      if (count > (before.get(key) || 0)) return key;
    }
    return "";
  }

  function significantGlobalChange(beforePage, afterPage) {
    const delta = multisetDelta(actionableCounts(beforePage), actionableCounts(afterPage));
    const adaptiveMinimum = Math.max(
      MIN_GLOBAL_CHANGED_CONTROLS,
      Math.ceil(Math.max(delta.beforeTotal, delta.afterTotal) * 0.20),
    );
    const completeReplacement = (
      delta.overlap === 0 && Math.min(delta.beforeTotal, delta.afterTotal) > 0
    );
    const significant = completeReplacement || (
      delta.changeRatio >= GLOBAL_CHANGE_RATIO && delta.changedCount >= adaptiveMinimum
    ) || (
      delta.changeRatio >= SMALL_PAGE_CHANGE_RATIO
      && delta.changedCount >= MIN_SMALL_PAGE_CHANGED_CONTROLS
    );
    return { ...delta, adaptiveMinimum, completeReplacement, significant };
  }

  function stop(reason, details = {}) {
    return { continue: false, reason, ...details };
  }

  function evaluateContinuation(originPage, currentPage, nextAction, expectedTarget = null) {
    if (String(originPage?.url || "") !== String(currentPage?.url || "")) {
      return stop("url_changed");
    }

    if (nextAction?.name === "click" || nextAction?.name === "type") {
      const currentTarget = targetFingerprint(currentPage, nextAction.ref);
      if (!expectedTarget || !currentTarget) return stop("target_missing");
      if (currentTarget.role !== expectedTarget.role || currentTarget.name !== expectedTarget.name) {
        return stop("target_identity_changed", { expectedTarget, currentTarget });
      }
      const currentNode = (currentPage?.nodes || []).find((node) => String(node?.ref || "") === expectedTarget.ref);
      if (!currentNode?.ref || currentNode.disabled === true || currentNode.hidden === true) {
        return stop("target_not_actionable");
      }
      if (currentTarget.container !== expectedTarget.container) {
        return stop("target_container_changed", { expectedTarget, currentTarget });
      }
    }

    const blockingLayer = newBlockingLayer(originPage, currentPage);
    if (blockingLayer) return stop("blocking_layer_appeared", { blockingLayer });

    const globalChange = significantGlobalChange(originPage, currentPage);
    if (globalChange.significant) return stop("global_actionable_structure_changed", { globalChange });
    return { continue: true, reason: "stable", globalChange };
  }

  function prepareBatch(page, actions) {
    return (Array.isArray(actions) ? actions : []).slice(0, MAX_BATCH_ACTIONS).map((action) => ({
      action,
      target: action?.ref ? targetFingerprint(page, action.ref) : null,
    }));
  }

  const api = {
    MAX_BATCH_ACTIONS,
    GLOBAL_CHANGE_RATIO,
    SMALL_PAGE_CHANGE_RATIO,
    targetFingerprint,
    actionableCounts,
    multisetDelta,
    significantGlobalChange,
    evaluateContinuation,
    prepareBatch,
  };
  scope.SuperWebActionBatch = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
}(typeof self !== "undefined" ? self : globalThis));
