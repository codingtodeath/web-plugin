import { copyFile, mkdir, readdir, rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const frontendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const runtimeDir = path.join(frontendRoot, ".wxt-runtime");

await rm(runtimeDir, { recursive: true, force: true });
await mkdir(runtimeDir, { recursive: true });

const entries = await readdir(frontendRoot, { withFileTypes: true });
const runtimeFiles = entries
  .filter((entry) => entry.isFile())
  .map((entry) => entry.name)
  .filter((name) => name.endsWith(".js") && !name.endsWith(".test.js"));
const runtimeStyles = entries
  .filter((entry) => entry.isFile())
  .map((entry) => entry.name)
  .filter((name) => name === "pet-host.css");

await Promise.all([...runtimeFiles, ...runtimeStyles].map((name) => (
  copyFile(path.join(frontendRoot, name), path.join(runtimeDir, name))
)));

const controllers = [
  ["src/controllers/panel-controller.js", "panel-controller.js"],
  ["src/controllers/settings-controller.js", "settings-controller.js"],
];
await Promise.all(controllers.map(([source, target]) => (
  copyFile(path.join(frontendRoot, source), path.join(runtimeDir, target))
)));

console.log(`Prepared ${runtimeFiles.length + runtimeStyles.length + controllers.length} stable runtime modules for WXT.`);
