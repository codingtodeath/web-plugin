(function exposeAxNodeSelection(scope) {
  const CONTEXT_ROLES = new Set([
    "page", "rootwebarea", "dialog", "alert", "status", "heading", "form", "navigation",
    "main", "table", "layouttable", "table_markdown", "caption", "list", "listbox",
  ]);

  function selectAXNodesWithRefPriority(nodes, maxNodes) {
    const source = Array.isArray(nodes) ? nodes : [];
    const limit = Math.max(0, Number(maxNodes) || 0);
    if (!limit || source.length <= limit) return source.slice();

    // The limit is deliberately soft: every actionable ref is mandatory, even
    // when the actionable set itself is larger than the normal observation cap.
    const mandatory = new Set();
    source.forEach((node, index) => {
      if (node?.ref) mandatory.add(index);
    });

    const selected = new Set(mandatory);
    let remaining = Math.max(0, limit - selected.size);
    if (!remaining) {
      return source.filter((_node, index) => selected.has(index));
    }

    const nearActions = new Set();
    for (const actionIndex of mandatory) {
      for (let index = Math.max(0, actionIndex - 1); index <= Math.min(source.length - 1, actionIndex + 1); index += 1) {
        nearActions.add(index);
      }
    }
    const priorities = [[], [], []];
    source.forEach((node, index) => {
      if (selected.has(index)) return;
      if (nearActions.has(index)) priorities[0].push(index);
      else if (CONTEXT_ROLES.has(String(node?.role || "").toLowerCase())) priorities[1].push(index);
      else priorities[2].push(index);
    });

    for (const bucket of priorities) {
      for (const index of bucket) {
        if (!remaining) break;
        selected.add(index);
        remaining -= 1;
      }
      if (!remaining) break;
    }
    return source.filter((_node, index) => selected.has(index));
  }

  const api = { selectAXNodesWithRefPriority };
  scope.SuperWebAXNodeSelection = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
}(typeof self !== "undefined" ? self : globalThis));
