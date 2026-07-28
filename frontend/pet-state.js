((root, factory) => {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.SuperWebPetState = api;
})(typeof globalThis !== "undefined" ? globalThis : this, () => {
  const STATES = new Set([
    "idle",
    "thinking",
    "planning",
    "acting",
    "compacting",
    "waiting_user",
    "paused",
    "success",
    "error",
    "sleeping",
  ]);

  const ACTIONS = new Set([
    "click",
    "type",
    "scroll",
    "navigate",
    "switch_tab",
    "note",
    "file",
    "expression",
    "observe",
  ]);

  const STATE_PRIORITY = {
    idle: 0,
    sleeping: 0,
    paused: 1,
    thinking: 2,
    planning: 3,
    compacting: 4,
    acting: 5,
    success: 6,
    waiting_user: 7,
    error: 8,
  };

  const ACTION_ALIASES = {
    click: "click",
    type: "type",
    fill: "type",
    press_enter: "type",
    select_option: "type",
    scroll: "scroll",
    navigate: "navigate",
    go_back: "navigate",
    switch_tab: "switch_tab",
    note_write: "note",
    note_delete: "note",
    file_create: "file",
    file_update: "file",
    file_delete: "file",
    pet_expression: "expression",
  };

  const LABELS = {
    idle: "随时可以开始",
    thinking: "正在思考",
    planning: "正在规划",
    compacting: "正在整理记忆",
    waiting_user: "等你确认",
    paused: "任务已暂停",
    success: "完成了",
    error: "遇到问题",
    sleeping: "休息中",
  };

  const ACTION_LABELS = {
    click: "正在点击",
    type: "正在填写",
    scroll: "正在浏览页面",
    navigate: "正在前往新页面",
    switch_tab: "正在切换标签页",
    note: "正在记录",
    file: "正在整理文件",
    expression: "正在回应你",
    observe: "正在观察页面",
  };

  function normalizeAction(value) {
    const normalized = ACTION_ALIASES[String(value || "").trim()] || "observe";
    return ACTIONS.has(normalized) ? normalized : "observe";
  }

  function normalizeState(value) {
    const normalized = String(value || "").trim();
    return STATES.has(normalized) ? normalized : "idle";
  }

  function stateLabel(state, action = null, message = "") {
    const normalizedState = normalizeState(state);
    const trimmedMessage = String(message || "").replace(/\s+/g, " ").trim().slice(0, 40);
    if (trimmedMessage) return trimmedMessage;
    if (normalizedState === "acting") return ACTION_LABELS[normalizeAction(action)];
    return LABELS[normalizedState];
  }

  function stateForRun(run) {
    if (!run || run.done) return { state: "idle", action: null };
    if (run.paused || run.status === "paused") return { state: "paused", action: null };
    if (run.activeActionName || run.actionInProgress) {
      return { state: "acting", action: normalizeAction(run.activeActionName) };
    }
    if (run.compacting) return { state: "compacting", action: null };
    if (run.kind === "planning" || run.runKind === "planning") return { state: "planning", action: null };
    return { state: "thinking", action: null };
  }

  function deriveWindowState(runs, windowId = null) {
    const candidates = (Array.isArray(runs) ? runs : [])
      .filter((run) => !run?.done)
      .filter((run) => windowId == null || Number(run.scopeWindowId) === Number(windowId))
      .map((run) => ({ ...stateForRun(run), run }))
      .sort((left, right) => STATE_PRIORITY[right.state] - STATE_PRIORITY[left.state]);
    const selected = candidates[0];
    if (!selected) return { state: "idle", action: null, sessionId: null, tabId: null };
    return {
      state: selected.state,
      action: selected.action,
      sessionId: selected.run.sessionId || null,
      tabId: Number.isInteger(Number(selected.run.tabId)) ? Number(selected.run.tabId) : null,
    };
  }

  function acceptsRevision(current, incoming) {
    if (!incoming?.epoch) return true;
    if (!current?.epoch || current.epoch !== incoming.epoch) return true;
    return Number(incoming.revision || 0) >= Number(current.revision || 0);
  }

  return {
    STATES,
    ACTIONS,
    normalizeAction,
    normalizeState,
    stateLabel,
    stateForRun,
    deriveWindowState,
    acceptsRevision,
  };
});
