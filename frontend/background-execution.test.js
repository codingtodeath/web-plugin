const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const html = fs.readFileSync(path.join(__dirname, "src", "settings", "SettingsApp.tsx"), "utf8");
const settings = fs.readFileSync(path.join(__dirname, "src", "controllers", "settings-controller.js"), "utf8");
const background = fs.readFileSync(path.join(__dirname, "background.js"), "utf8");

assert.match(html, /id="backgroundExecution"[^>]*type="checkbox"[^>]*role="switch"/);
assert.match(html, /仍有小概率因浏览器资源调度、页面冻结或标签页回收而停止/);
assert.match(settings, /backgroundExecution:\s*false/);
assert.match(settings, /input\.type === "checkbox" \? input\.checked : input\.value\.trim\(\)/);
assert.match(background, /backgroundExecution:\s*false/);
assert.match(background, /backgroundExecution:\s*Boolean\(runtimeSettings\.backgroundExecution\)/);
assert.match(background, /if \(!run \|\| run\.done \|\| run\.paused \|\| run\.backgroundExecution\) return;/);
assert.match(background, /storage\.onChanged[\s\S]*?applyBackgroundExecutionSetting\(changes\.backgroundExecution\.newValue\)/);
assert.match(background, /if \(!run\.done\) run\.backgroundExecution = backgroundExecution/);
assert.match(background, /onFocusChanged[\s\S]*?WINDOW_ID_NONE[\s\S]*?pauseForActiveTab\(null\)/);
assert.match(background, /onBoundsChanged[\s\S]*?window\.state !== "minimized"[\s\S]*?pauseRunForActiveTab\(run, null, window\.id\)/);
assert.match(background, /changeInfo\.discarded === true[\s\S]*?changeInfo\.frozen === true/);
assert.match(background, /run\.clickStartedInActiveTab = Boolean\(actionTab\?\.active\)/);
assert.match(background, /const activateTarget = SuperWebTabHandoff\.shouldFollowOpenedTab/);

console.log("background execution tests passed");
