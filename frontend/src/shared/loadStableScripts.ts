const loadedScripts = new Map<string, Promise<void>>();

function loadScript(path: string): Promise<void> {
  const existing = loadedScripts.get(path);
  if (existing) return existing;

  const promise = new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = chrome.runtime.getURL(path);
    script.async = false;
    script.addEventListener("load", () => resolve(), { once: true });
    script.addEventListener("error", () => reject(new Error(`无法加载扩展模块：${path}`)), { once: true });
    document.head.append(script);
  });
  loadedScripts.set(path, promise);
  return promise;
}

export async function loadStableScripts(paths: string[]): Promise<void> {
  for (const path of paths) {
    await loadScript(path);
  }
}
