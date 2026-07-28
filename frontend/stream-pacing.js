(function exposeStreamPacing(scope) {
  function takeTextChunk(value, maxChars) {
    const text = String(value || "");
    if (!text) return { chunk: "", rest: "" };
    let end = Math.min(text.length, Math.max(1, Number(maxChars) || 1));
    if (
      end < text.length
      && end > 0
      && /[\uD800-\uDBFF]/.test(text[end - 1])
      && /[\uDC00-\uDFFF]/.test(text[end])
    ) {
      end -= 1;
    }
    if (end <= 0) end = Math.min(2, text.length);
    return { chunk: text.slice(0, end), rest: text.slice(end) };
  }

  function createTextPacer(options = {}) {
    const intervalMs = Math.max(1, Number(options.intervalMs) || 48);
    const maxChars = Math.max(1, Number(options.maxChars) || 12);
    const schedule = options.schedule || ((callback, delay) => setTimeout(callback, delay));
    const cancel = options.cancel || ((timer) => clearTimeout(timer));
    const onChunk = typeof options.onChunk === "function" ? options.onChunk : () => {};
    const onIdle = typeof options.onIdle === "function" ? options.onIdle : () => {};
    let pending = "";
    let timer = null;

    function requestDrain(delay = intervalMs) {
      if (timer !== null || !pending) return;
      timer = schedule(drain, delay);
    }

    function drain() {
      timer = null;
      if (!pending) {
        onIdle();
        return;
      }
      const next = takeTextChunk(pending, maxChars);
      pending = next.rest;
      if (next.chunk) onChunk(next.chunk, pending.length);
      if (pending) requestDrain();
      else onIdle();
    }

    return {
      push(value) {
        const text = String(value || "");
        if (!text) return;
        const wasIdle = !pending && timer === null;
        pending += text;
        requestDrain(wasIdle ? 0 : intervalMs);
      },
      hasPending() {
        return Boolean(pending || timer !== null);
      },
      pendingChars() {
        return pending.length;
      },
      cancel() {
        if (timer !== null) cancel(timer);
        timer = null;
        pending = "";
      },
    };
  }

  const api = { createTextPacer, takeTextChunk };
  scope.SuperWebStreamPacing = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
}(typeof self !== "undefined" ? self : globalThis));
