import { access, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const frontendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outputRoot = path.join(frontendRoot, ".output", "chrome-mv3");
const baseline = JSON.parse(await readFile(path.join(frontendRoot, "manifest.baseline.json"), "utf8"));
const built = JSON.parse(await readFile(path.join(outputRoot, "manifest.json"), "utf8"));

const sorted = (values = []) => [...values].sort();
const assertSame = (label, left, right) => {
  if (JSON.stringify(sorted(left)) !== JSON.stringify(sorted(right))) {
    throw new Error(`${label} changed: ${JSON.stringify(left)} -> ${JSON.stringify(right)}`);
  }
};

assertSame("permissions", baseline.permissions, built.permissions);
assertSame("host_permissions", baseline.host_permissions, built.host_permissions);

for (const relativePath of [
  "manifest.json",
  "background.js",
  "content.js",
  "pet-state.js",
  "pet-behavior.js",
  "pet-host.js",
  "pet-host.css",
  "panel.html",
  "settings.html",
  "panel-controller.js",
  "settings-controller.js",
]) {
  await access(path.join(outputRoot, relativePath));
}

if (built.background?.service_worker !== "background.js") {
  throw new Error(`Unexpected background entry: ${built.background?.service_worker}`);
}
if (built.options_page !== "settings.html") {
  throw new Error(`Unexpected options page: ${built.options_page}`);
}
if (!built.content_scripts?.some((entry) => entry.js?.includes("content.js"))) {
  throw new Error("Stable content script is missing from the built manifest");
}

console.log("Build manifest and stable runtime entrypoints verified.");
