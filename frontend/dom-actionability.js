(function exposeDomActionability(scope) {
  const INTERACTIVE_ROLES = new Set([
    "button", "link", "textbox", "searchbox", "checkbox", "radio", "combobox", "listbox",
    "option", "menuitem", "menuitemcheckbox", "menuitemradio", "tab", "switch", "slider",
    "spinbutton", "treeitem",
  ]);
  const EXCLUDED_TAGS = new Set(["html", "body", "head", "script", "style", "meta", "link"]);
  const NATIVE_INTERACTIVE_TAGS = new Set(["button", "input", "select", "textarea", "option", "summary"]);

  function decodeAttributes(raw, strings) {
    const attributes = {};
    for (let index = 0; index < (raw || []).length; index += 2) {
      attributes[String(strings[raw[index]] || "").toLowerCase()] = String(strings[raw[index + 1]] || "");
    }
    return attributes;
  }

  function collectDOMActionableCandidates(snapshot) {
    const candidates = new Map();
    if (!snapshot?.documents?.length || !Array.isArray(snapshot.strings)) return candidates;
    const strings = snapshot.strings;

    for (const document of snapshot.documents) {
      const nodes = document.nodes || {};
      const layouts = document.layout || {};
      const stylesByNode = new Map();
      for (let index = 0; index < (layouts.nodeIndex || []).length; index += 1) {
        stylesByNode.set(layouts.nodeIndex[index], (layouts.styles?.[index] || []).map((item) => strings[item] || ""));
      }

      const preliminary = [];
      const childrenByParent = new Map();
      for (let index = 0; index < (nodes.parentIndex || []).length; index += 1) {
        const parentIndex = Number(nodes.parentIndex[index] ?? -1);
        if (!childrenByParent.has(parentIndex)) childrenByParent.set(parentIndex, []);
        childrenByParent.get(parentIndex).push(index);
      }
      for (let index = 0; index < (nodes.backendNodeId || []).length; index += 1) {
        const backendNodeId = Number(nodes.backendNodeId[index]);
        const tag = String(strings[nodes.nodeName?.[index]] || "").toLowerCase();
        if (!backendNodeId || EXCLUDED_TAGS.has(tag) || tag.startsWith("#")) continue;
        const attributes = decodeAttributes(nodes.attributes?.[index], strings);
        const [cursor = "", pointerEvents = "", display = "", visibility = ""] = stylesByNode.get(index) || [];
        if (pointerEvents === "none" || display === "none" || ["hidden", "collapse"].includes(visibility)) continue;

        const role = String(attributes.role || "").toLowerCase();
        const tabIndex = attributes.tabindex == null ? null : Number(attributes.tabindex);
        const explicit = Object.hasOwn(attributes, "onclick")
          || NATIVE_INTERACTIVE_TAGS.has(tag)
          || (tag === "a" && Boolean(attributes.href))
          || INTERACTIVE_ROLES.has(role)
          || (Number.isFinite(tabIndex) && tabIndex >= 0)
          || (Object.hasOwn(attributes, "contenteditable") && attributes.contenteditable !== "false");
        const pointer = cursor === "pointer";
        if (!explicit && !pointer) continue;
        preliminary[index] = {
          backendNodeId,
          parentIndex: Number(nodes.parentIndex?.[index] ?? -1),
          explicit,
          pointer,
          tag,
          role,
          domDepth: 0,
          name: attributes["aria-label"] || attributes.title || attributes.alt || attributes["data-tooltip"] || "",
          semanticHints: {
            testid: attributes["data-testid"] || "",
            action: attributes["data-action"] || "",
          },
        };
      }

      function descendantText(rootIndex) {
        const parts = [];
        const queue = [...(childrenByParent.get(rootIndex) || [])];
        let visited = 0;
        while (queue.length && visited < 80 && parts.join(" ").length < 240) {
          const index = queue.shift();
          visited += 1;
          const tag = String(strings[nodes.nodeName?.[index]] || "").toLowerCase();
          if (tag === "#text") {
            const value = String(strings[nodes.nodeValue?.[index]] || "").replace(/\s+/g, " ").trim();
            if (value) parts.push(value);
            continue;
          }
          if (preliminary[index]?.explicit) continue;
          queue.push(...(childrenByParent.get(index) || []));
        }
        return parts.join(" ").replace(/\s+/g, " ").trim().slice(0, 240);
      }

      for (let index = 0; index < preliminary.length; index += 1) {
        const candidate = preliminary[index];
        if (!candidate) continue;
        let depth = 0;
        let ancestorIndex = candidate.parentIndex;
        while (ancestorIndex >= 0 && depth < 12) {
          depth += 1;
          ancestorIndex = Number(nodes.parentIndex?.[ancestorIndex] ?? -1);
        }
        candidate.domDepth = depth;
        if (!candidate.name) candidate.name = descendantText(index);
        // cursor:pointer is inherited. Keep the outer candidate so a clickable
        // card does not manufacture refs for every nested span/icon.
        if (!candidate.explicit) {
          let parentIndex = candidate.parentIndex;
          let inheritedFromCandidate = false;
          while (parentIndex >= 0) {
            if (preliminary[parentIndex]) {
              inheritedFromCandidate = true;
              break;
            }
            parentIndex = Number(nodes.parentIndex?.[parentIndex] ?? -1);
          }
          if (inheritedFromCandidate) continue;
        }
        candidates.set(candidate.backendNodeId, candidate);
      }
    }
    return candidates;
  }

  const api = { collectDOMActionableCandidates };
  scope.SuperWebDOMActionability = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
}(typeof self !== "undefined" ? self : globalThis));
