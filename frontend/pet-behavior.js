((root, factory) => {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.SuperWebPetBehavior = api;
})(typeof globalThis !== "undefined" ? globalThis : this, () => {
  const MICRO_GESTURES = new Set([
    "blink",
    "double-blink",
    "stagger-blink",
    "slow-blink",
    "glance-left",
    "glance-right",
    "glance-up",
    "glance-down",
    "scan",
    "nod",
    "tilt-left",
    "tilt-right",
    "breathe",
    "squish",
    "peek",
    "drowse",
    "startle",
    "sigh",
    "proud-bob",
    "comfort",
  ]);

  const BASE_IDLE_WEIGHTS = {
    engaged: [
      ["nod", 2.2],
      ["tilt-left", 1.4],
      ["tilt-right", 1.4],
      ["peek", 1.2],
      ["breathe", 1.8],
      ["scan", 1],
    ],
    settled: [
      ["scan", 2],
      ["slow-blink", 1.6],
      ["sigh", 1.2],
      ["peek", 1.4],
      ["tilt-left", 1],
      ["tilt-right", 1],
      ["breathe", 1.8],
    ],
    long: [
      ["drowse", 2.2],
      ["sigh", 1.8],
      ["scan", 1.4],
      ["startle", 1],
      ["slow-blink", 1.6],
      ["breathe", 1.2],
    ],
  };

  const STATE_GESTURES = {
    thinking: ["scan", "glance-up", "slow-blink", "tilt-right"],
    planning: ["scan", "nod", "glance-left", "glance-right"],
    compacting: ["slow-blink", "breathe", "glance-down"],
    waiting_user: ["peek", "tilt-left", "tilt-right", "slow-blink"],
    paused: ["drowse", "slow-blink", "sigh"],
    sleeping: ["drowse", "slow-blink", "breathe"],
    success: ["proud-bob", "nod"],
    error: ["comfort", "sigh", "glance-down"],
  };

  const ACTION_GESTURES = {
    click: ["squish", "nod"],
    type: ["glance-down", "nod"],
    scroll: ["scan", "glance-down"],
    navigate: ["glance-right", "startle"],
    switch_tab: ["glance-left", "glance-right"],
    note: ["glance-down", "slow-blink"],
    file: ["glance-down", "nod"],
    expression: ["proud-bob", "tilt-right"],
    observe: ["scan", "glance-left", "glance-right"],
  };

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function timeBand(hour = new Date().getHours()) {
    const normalized = ((Number(hour) % 24) + 24) % 24;
    if (normalized < 6) return "late-night";
    if (normalized < 11) return "morning";
    if (normalized < 18) return "day";
    if (normalized < 23) return "evening";
    return "late-night";
  }

  function idleTier(idleMs = 0) {
    const duration = Math.max(0, Number(idleMs) || 0);
    if (duration < 45_000) return "engaged";
    if (duration < 180_000) return "settled";
    return "long";
  }

  function weightedPick(entries, random = Math.random) {
    const usable = (Array.isArray(entries) ? entries : [])
      .filter(([name, weight]) => MICRO_GESTURES.has(name) && Number(weight) > 0);
    if (!usable.length) return "breathe";
    const total = usable.reduce((sum, [, weight]) => sum + Number(weight), 0);
    let cursor = clamp(Number(random()) || 0, 0, 0.999999) * total;
    for (const [name, weight] of usable) {
      cursor -= Number(weight);
      if (cursor < 0) return name;
    }
    return usable[usable.length - 1][0];
  }

  function pickIdleGesture(context = {}, random = Math.random) {
    const tier = idleTier(context.idleMs);
    const entries = BASE_IDLE_WEIGHTS[tier].map(([name, weight]) => [name, weight]);
    const band = timeBand(context.hour);
    if (band === "late-night") {
      entries.push(["drowse", 2.4], ["slow-blink", 1.4], ["sigh", 1]);
    } else if (band === "morning") {
      entries.push(["startle", 1], ["breathe", 1.2]);
    } else if (band === "day") {
      entries.push(["nod", 1.2], ["peek", 1]);
    } else {
      entries.push(["slow-blink", 1], ["tilt-left", 0.8]);
    }
    if (Number(context.successStreak) >= 2) entries.push(["proud-bob", 3]);
    if (Number(context.errorStreak) >= 2) entries.push(["comfort", 3]);

    const recent = new Set((Array.isArray(context.recent) ? context.recent : []).slice(-2));
    const fresh = entries.filter(([name]) => !recent.has(name));
    return weightedPick(fresh.length ? fresh : entries, random);
  }

  function pickStateGesture(state, action, random = Math.random) {
    const pool = state === "acting"
      ? ACTION_GESTURES[action] || ACTION_GESTURES.observe
      : STATE_GESTURES[state] || ["breathe"];
    const index = Math.floor(clamp(Number(random()) || 0, 0, 0.999999) * pool.length);
    return pool[index] || "breathe";
  }

  function nextDelay(kind, random = Math.random) {
    const value = clamp(Number(random()) || 0, 0, 1);
    if (kind === "blink") return Math.round(2200 + value * 3300);
    if (kind === "gaze") return Math.round(2600 + value * 3000);
    if (kind === "active") return Math.round(5200 + value * 3600);
    return Math.round(6500 + value * 6500);
  }

  function gazeFromPointer(rect, point, maxX = 2.6, maxY = 1.6) {
    const width = Math.max(1, Number(rect?.width) || 1);
    const height = Math.max(1, Number(rect?.height) || 1);
    const centerX = (Number(rect?.left) || 0) + width / 2;
    const centerY = (Number(rect?.top) || 0) + height / 2;
    return {
      x: clamp(((Number(point?.clientX) || centerX) - centerX) / (width * 2.2), -1, 1) * maxX,
      y: clamp(((Number(point?.clientY) || centerY) - centerY) / (height * 2.6), -1, 1) * maxY,
    };
  }

  return {
    MICRO_GESTURES,
    timeBand,
    idleTier,
    weightedPick,
    pickIdleGesture,
    pickStateGesture,
    nextDelay,
    gazeFromPointer,
  };
});
