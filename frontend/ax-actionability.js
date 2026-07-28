(function exposeAxActionability(scope) {
  const INTERACTIVE_AX_ROLES = new Set([
    "button", "link", "textbox", "searchbox", "checkbox", "radio", "combobox", "listbox", "option",
    "menuitem", "menuitemcheckbox", "menuitemradio", "tab", "switch", "slider", "spinbutton", "treeitem",
  ]);
  const FOCUSABLE_FALLBACK_EXCLUDED_ROLES = new Set([
    "rootwebarea", "webarea", "page", "iframe",
  ]);

  function isActionableAXNode(role, properties, backendDOMNodeId) {
    if (!backendDOMNodeId) return false;
    const normalizedRole = String(role || "").toLowerCase();
    if (INTERACTIVE_AX_ROLES.has(normalizedRole)) return true;
    return properties?.focusable === true
      && !FOCUSABLE_FALLBACK_EXCLUDED_ROLES.has(normalizedRole);
  }

  const api = { INTERACTIVE_AX_ROLES, isActionableAXNode };
  scope.SuperWebAXActionability = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
}(typeof self !== "undefined" ? self : globalThis));
