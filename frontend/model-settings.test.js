const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const html = fs.readFileSync(path.join(__dirname, "src", "settings", "SettingsApp.tsx"), "utf8");
const script = fs.readFileSync(path.join(__dirname, "src", "controllers", "settings-controller.js"), "utf8");
const css = fs.readFileSync(path.join(__dirname, "src", "styles", "settings-runtime.css"), "utf8");

assert.match(html, /<select id="model"[^>]*\/>/);
assert.match(html, /<button id="fetch-models"[^>]*type="button">获取模型<\/button>/);
assert.doesNotMatch(html, /安全提示：|<aside>/);
assert.match(script, /securityRequest\(backendUrl, "\/api\/models"/);
assert.match(script, /JSON\.stringify\(\{ base_url: baseUrl \}\)/);
assert.match(script, /availableModels: \[\]/);
assert.match(script, /modelsBaseUrl: ""/);
assert.match(script, /fetchModelsButton\.disabled = !\(paired && configured\)/);
assert.doesNotMatch(css, /\baside\s*\{/);

console.log("model settings tests passed");
