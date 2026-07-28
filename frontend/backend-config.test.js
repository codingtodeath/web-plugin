const assert = require("node:assert/strict");
const {
  DEFAULT_BACKEND_URL,
  shouldMigrateBackendUrl,
  migrateStoredBackendUrl,
} = require("./backend-config.js");

assert.equal(DEFAULT_BACKEND_URL, "http://127.0.0.1:17861");
assert.equal(shouldMigrateBackendUrl("http://127.0.0.1:8000"), true);
assert.equal(shouldMigrateBackendUrl("http://127.0.0.1:8000/"), true);
assert.equal(shouldMigrateBackendUrl("http://localhost:8000"), false);
assert.equal(shouldMigrateBackendUrl("http://127.0.0.1:19000"), false);

async function testMigration() {
  const values = { backendUrl: "http://127.0.0.1:8000" };
  const storage = {
    async get(key) { return { [key]: values[key] }; },
    async set(update) { Object.assign(values, update); },
  };
  assert.equal(await migrateStoredBackendUrl(storage), true);
  assert.equal(values.backendUrl, DEFAULT_BACKEND_URL);

  values.backendUrl = "http://127.0.0.1:19000";
  assert.equal(await migrateStoredBackendUrl(storage), false);
  assert.equal(values.backendUrl, "http://127.0.0.1:19000");
}

testMigration()
  .then(() => console.log("backend config tests passed"))
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
