(function exposePanelGeometry(scope) {
  function normalizeTabIds(value) {
    return [...new Set((Array.isArray(value) ? value : [])
      .filter((candidate) => candidate !== null && candidate !== "")
      .map(Number)
      .filter((candidate) => Number.isInteger(candidate) && candidate > 0))];
  }

  function normalizeTabGeometries(value) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    return Object.fromEntries(Object.entries(value)
      .filter(([tabId, geometry]) => Number.isInteger(Number(tabId)) && Number(tabId) > 0 && geometry && typeof geometry === "object")
      .map(([tabId, geometry]) => [String(Number(tabId)), {
        position: geometry.position || null,
        size: geometry.size || null,
      }]));
  }

  function isIndependent(state, tabId) {
    const id = Number(tabId);
    return Number.isInteger(id) && normalizeTabIds(state?.independentGeometryTabIds).includes(id);
  }

  function geometryForTab(state, tabId) {
    const id = Number(tabId);
    const local = isIndependent(state, id)
      ? normalizeTabGeometries(state?.tabGeometries)[String(id)]
      : null;
    return {
      position: local ? local.position : (state?.position || null),
      size: local ? local.size : (state?.size || null),
    };
  }

  function toggleIndependence(state, tabId) {
    const id = Number(tabId);
    if (!Number.isInteger(id) || id <= 0) return state;
    const ids = normalizeTabIds(state?.independentGeometryTabIds);
    const geometries = normalizeTabGeometries(state?.tabGeometries);
    if (ids.includes(id)) {
      delete geometries[String(id)];
      return {
        ...state,
        independentGeometryTabIds: ids.filter((candidate) => candidate !== id),
        tabGeometries: geometries,
      };
    }
    geometries[String(id)] = {
      position: state?.position || null,
      size: state?.size || null,
    };
    return {
      ...state,
      independentGeometryTabIds: [...ids, id],
      tabGeometries: geometries,
    };
  }

  function updateGeometry(state, tabId, geometry) {
    const changes = {};
    if (Object.hasOwn(geometry || {}, "position")) changes.position = geometry.position || null;
    if (Object.hasOwn(geometry || {}, "size")) changes.size = geometry.size || null;
    if (!isIndependent(state, tabId)) return { ...state, ...changes };
    const id = Number(tabId);
    const geometries = normalizeTabGeometries(state?.tabGeometries);
    geometries[String(id)] = { ...geometryForTab(state, id), ...changes };
    return { ...state, tabGeometries: geometries };
  }

  function removeTab(state, tabId) {
    const id = Number(tabId);
    const geometries = normalizeTabGeometries(state?.tabGeometries);
    delete geometries[String(id)];
    return {
      ...state,
      independentGeometryTabIds: normalizeTabIds(state?.independentGeometryTabIds)
        .filter((candidate) => candidate !== id),
      tabGeometries: geometries,
    };
  }

  const api = {
    normalizeTabIds,
    normalizeTabGeometries,
    isIndependent,
    geometryForTab,
    toggleIndependence,
    updateGeometry,
    removeTab,
  };
  scope.SuperWebPanelGeometry = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
}(typeof self !== "undefined" ? self : globalThis));
