const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const background = fs.readFileSync(path.join(__dirname, "background.js"), "utf8");
const settings = fs.readFileSync(path.join(__dirname, "src", "controllers", "settings-controller.js"), "utf8");
const html = fs.readFileSync(path.join(__dirname, "src", "settings", "SettingsApp.tsx"), "utf8");

assert.doesNotMatch(background, /\bapiKey\s*:/, "the extension runtime must not store a plaintext API key");
assert.doesNotMatch(background, /\bapi_key\s*:/, "agent requests must not transmit the API key");
assert.match(background, /"X-SuperWeb-Pairing-Token": stored\.pairingToken/);
assert.match(background, /setAccessLevel\(\{ accessLevel: "TRUSTED_CONTEXTS" \}\)/);
assert.doesNotMatch(background, /stored\.apiKey\b/);

assert.match(settings, /pairingToken:\s*""/);
assert.match(settings, /chrome\.storage\.local\.remove\("apiKey"\)/);
assert.doesNotMatch(settings, /chrome\.storage\.local\.set\(\{[^}]*\bapiKey\s*:/s);
assert.match(settings, /JSON\.stringify\(\{ api_key: newApiKey \}\)/);
assert.match(settings, /apiKeyInput\.disabled = !paired/);
assert.match(settings, /const newApiKey = apiKeyInput\.value\.trim\(\)/);
assert.doesNotMatch(settings, /legacyApiKey/);
assert.doesNotMatch(settings, /留空以保留现有密钥|留空保持不变/);
assert.match(settings, /values\.apiKeyConfigured[\s\S]*?配对完成，已连接后端凭据/);
assert.match(html, /Windows Credential Manager/);
assert.doesNotMatch(html, /留空不会修改后端已经保存的密钥/);
assert.doesNotMatch(html, /id="apiKey"[^>]*required/);

console.log("credential security tests passed");
