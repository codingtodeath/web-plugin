(function exposeLoopDetector(scope) {
  const HISTORY_WINDOW = 15;
  const PAGE_SIMILARITY_THRESHOLD = 0.985;
  const REVIEW_OCCURRENCE = 3;
  const FORCE_MATCHES = 5;

  function normalizeText(value) {
    return String(value || "").replace(/\s+/g, " ").trim().toLowerCase();
  }

  function hashText(value) {
    const text = String(value || "");
    let hash = 2166136261;
    for (let index = 0; index < text.length; index += 1) {
      hash ^= text.charCodeAt(index);
      hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(16).padStart(8, "0");
  }

  function stableValue(value, key = "") {
    if (key === "reason" || key === "pet") return undefined;
    if (key === "content" && typeof value === "string") {
      return { content_chars: value.length, content_hash: hashText(value) };
    }
    if (Array.isArray(value)) return value.map((item) => stableValue(item)).filter((item) => item !== undefined);
    if (value && typeof value === "object") {
      return Object.fromEntries(Object.keys(value).sort().flatMap((childKey) => {
        const child = stableValue(value[childKey], childKey);
        return child === undefined ? [] : [[childKey, child]];
      }));
    }
    return typeof value === "string" ? value.trim() : value;
  }

  function actionSignature(action) {
    return JSON.stringify(stableValue(action || {}));
  }

  function pageSemanticTokens(page) {
    const tokens = new Set();
    const url = normalizeText(String(page?.url || "").split("#", 1)[0]);
    const title = normalizeText(page?.title);
    if (url) tokens.add(`url\u0000${hashText(url)}`);
    if (title) tokens.add(`title\u0000${hashText(title)}`);
    for (const node of page?.nodes || []) {
      const role = normalizeText(node?.role);
      const name = normalizeText(node?.name);
      const description = normalizeText(node?.description);
      const value = normalizeText(node?.value);
      const states = ["disabled", "checked", "selected", "expanded", "required"]
        .flatMap((state) => node?.[state] === undefined ? [] : [`${state}=${String(node[state])}`])
        .join("|");
      const meaning = [role, name, description, value, states].join("\u0000");
      if (meaning.replace(/\u0000/g, "")) tokens.add(`node\u0000${hashText(meaning)}`);
    }
    return tokens;
  }

  function pageSimilarity(left, right) {
    const leftTokens = left instanceof Set ? left : pageSemanticTokens(left);
    const rightTokens = right instanceof Set ? right : pageSemanticTokens(right);
    if (!leftTokens.size && !rightTokens.size) return 1;
    let intersection = 0;
    for (const token of leftTokens) if (rightTokens.has(token)) intersection += 1;
    const union = leftTokens.size + rightTokens.size - intersection;
    return union ? intersection / union : 1;
  }

  function normalizeCheckpointRecords(checkpoint) {
    const source = Array.isArray(checkpoint) ? checkpoint : checkpoint?.records;
    return (Array.isArray(source) ? source : []).slice(-HISTORY_WINDOW).map((record) => ({
      signature: String(record?.signature || ""),
      action: stableValue(record?.action || {}),
      reason: String(record?.reason || ""),
      pageSummary: String(record?.pageSummary || ""),
      pageTokens: new Set(Array.isArray(record?.pageTokens) ? record.pageTokens.map(String) : []),
      suspicious: Boolean(record?.suspicious),
      loopDetected: Boolean(record?.loopDetected),
      executed: Boolean(record?.executed),
    })).filter((record) => record.signature);
  }

  function createLoopDetector(checkpoint = null) {
    const records = normalizeCheckpointRecords(checkpoint);

    function inspect(page, action, metadata = {}) {
      const signature = actionSignature(action);
      const pageTokens = pageSemanticTokens(page);
      const recentRecords = records.slice(-(HISTORY_WINDOW - 1));
      const matches = recentRecords.filter((record) => (
        record.signature === signature
        && pageSimilarity(record.pageTokens, pageTokens) >= PAGE_SIMILARITY_THRESHOLD
      ));
      const previous = matches.at(-1) || null;
      const occurrence = matches.length + 1;
      const suspicious = occurrence >= REVIEW_OCCURRENCE;
      const recentMatches = recentRecords.filter((record) => record.suspicious).length + Number(suspicious);
      return {
        signature,
        action: stableValue(action || {}),
        reason: String(metadata.reason || action?.reason || "").trim(),
        pageSummary: String(metadata.pageSummary || "").trim(),
        pageTokens,
        occurrence,
        suspicious,
        recentMatches,
        forceStop: suspicious && recentMatches >= FORCE_MATCHES,
        previous: previous ? {
          action: previous.action,
          reason: previous.reason,
          pageSummary: previous.pageSummary,
          similarity: pageSimilarity(previous.pageTokens, pageTokens),
        } : null,
      };
    }

    function record(candidate, outcome = {}) {
      records.push({
        signature: candidate.signature,
        action: candidate.action,
        reason: candidate.reason,
        pageSummary: candidate.pageSummary,
        pageTokens: candidate.pageTokens,
        suspicious: Boolean(candidate.suspicious),
        loopDetected: Boolean(outcome.loopDetected),
        executed: Boolean(outcome.executed),
      });
      if (records.length > HISTORY_WINDOW) records.splice(0, records.length - HISTORY_WINDOW);
    }

    function snapshot() {
      return records.map(({ pageTokens: _pageTokens, ...record }) => ({ ...record }));
    }

    function createCheckpoint() {
      return {
        records: records.map((record) => ({
          ...record,
          pageTokens: [...record.pageTokens],
        })),
      };
    }

    return { inspect, record, snapshot, checkpoint: createCheckpoint };
  }

  const api = {
    HISTORY_WINDOW,
    PAGE_SIMILARITY_THRESHOLD,
    REVIEW_OCCURRENCE,
    FORCE_MATCHES,
    hashText,
    actionSignature,
    pageSemanticTokens,
    pageSimilarity,
    normalizeCheckpointRecords,
    createLoopDetector,
  };
  scope.SuperWebLoopDetector = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
}(typeof self !== "undefined" ? self : globalThis));
