(function initSemanticHistory(root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.SuperWebSemanticHistory = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function semanticHistoryFactory() {
  const DEFAULT_MAX_HIGHLIGHT_NODES = 120;
  const DEFAULT_MAX_HIGHLIGHT_CHARS = 20_000;

  function meaningful(node) {
    return Boolean(node?.ref || String(node?.name || "").trim() || String(node?.description || "").trim());
  }

  function compactNode(node) {
    const compact = {
      role: String(node?.role || "group"),
      depth: Math.max(0, Number(node?.depth || 0)),
    };
    for (const key of ["ref", "name", "description", "value"]) {
      if (node?.[key] !== undefined && node[key] !== "") compact[key] = node[key];
    }
    for (const key of ["required", "disabled", "checked", "selected", "focusable", "valuemin", "valuemax", "valuetext"]) {
      if (node?.[key] !== undefined && node[key] !== "") compact[key] = node[key];
    }
    return compact;
  }

  function parentIndexes(nodes) {
    const parents = new Array(nodes.length).fill(-1);
    const stack = [];
    for (let index = 0; index < nodes.length; index += 1) {
      const depth = Math.max(0, Number(nodes[index]?.depth || 0));
      while (stack.length && stack.at(-1).depth >= depth) stack.pop();
      if (stack.length) parents[index] = stack.at(-1).index;
      stack.push({ index, depth });
    }
    return parents;
  }

  function relatedNodeIndexes(nodes, highlightRefs) {
    const wanted = new Set(highlightRefs || []);
    const parents = parentIndexes(nodes);
    const selected = new Set();
    const highlighted = [];
    nodes.forEach((node, index) => {
      if (node?.ref && wanted.has(String(node.ref))) highlighted.push(index);
    });

    for (const index of highlighted) {
      selected.add(index);
      const baseDepth = Math.max(0, Number(nodes[index]?.depth || 0));
      for (let cursor = index + 1; cursor < nodes.length; cursor += 1) {
        const depth = Math.max(0, Number(nodes[cursor]?.depth || 0));
        if (depth <= baseDepth) break;
        selected.add(cursor);
      }

      let ancestor = parents[index];
      while (ancestor >= 0) {
        selected.add(ancestor);
        ancestor = parents[ancestor];
      }

      const parent = parents[index];
      if (parent >= 0) {
        for (let cursor = parent + 1; cursor < nodes.length; cursor += 1) {
          if (parents[cursor] === parent && meaningful(nodes[cursor])) selected.add(cursor);
          if (Number(nodes[cursor]?.depth || 0) <= Number(nodes[parent]?.depth || 0)) break;
        }
      }
    }
    return [...selected].sort((left, right) => left - right);
  }

  function buildObservationMemory(page, decision, options = {}) {
    const nodes = Array.isArray(page?.nodes) ? page.nodes : [];
    const availableRefs = new Set(nodes.map((node) => String(node?.ref || "")).filter(Boolean));
    const requestedRefs = Array.isArray(decision?.highlight) ? decision.highlight : [];
    const highlightRefs = [...new Set(requestedRefs.map(String).filter((ref) => availableRefs.has(ref)))];
    const indexes = relatedNodeIndexes(nodes, highlightRefs);
    const highlight = indexes.map((index) => compactNode(nodes[index]));
    const maxNodes = Number(options.maxNodes || DEFAULT_MAX_HIGHLIGHT_NODES);
    const maxChars = Number(options.maxChars || DEFAULT_MAX_HIGHLIGHT_CHARS);
    const serializedChars = JSON.stringify(highlight).length;
    const highlightOmitted = highlight.length > maxNodes || serializedChars > maxChars;

    return {
      page_summary: String(decision?.page_summary || "").trim(),
      page_url: String(page?.url || ""),
      page_title: String(page?.title || ""),
      page_tab_id: page?.tab_id != null && Number.isInteger(Number(page.tab_id)) ? Number(page.tab_id) : null,
      highlight_refs: highlightRefs,
      highlight: highlightOmitted ? [] : highlight,
      highlight_omitted: highlightOmitted,
    };
  }

  return {
    DEFAULT_MAX_HIGHLIGHT_NODES,
    DEFAULT_MAX_HIGHLIGHT_CHARS,
    relatedNodeIndexes,
    buildObservationMemory,
  };
});
