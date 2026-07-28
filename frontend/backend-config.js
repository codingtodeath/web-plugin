(function initBackendConfig(root) {
  const DEFAULT_BACKEND_URL = "http://127.0.0.1:17861";
  const LEGACY_DEFAULT_BACKEND_URLS = new Set([
    "http://127.0.0.1:8000",
    "http://127.0.0.1:8000/",
  ]);

  function shouldMigrateBackendUrl(value) {
    return LEGACY_DEFAULT_BACKEND_URLS.has(String(value || "").trim());
  }

  async function migrateStoredBackendUrl(storageArea) {
    const stored = await storageArea.get("backendUrl");
    if (!shouldMigrateBackendUrl(stored.backendUrl)) return false;
    await storageArea.set({ backendUrl: DEFAULT_BACKEND_URL });
    return true;
  }

  const api = {
    DEFAULT_BACKEND_URL,
    shouldMigrateBackendUrl,
    migrateStoredBackendUrl,
  };
  root.SuperWebBackendConfig = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
