const form = document.getElementById("chat-form");
const prompt = document.getElementById("prompt");
const messages = document.getElementById("messages");
const sendButton = document.getElementById("send");
const sendIcon = document.getElementById("send-icon");
const sendLabel = document.getElementById("send-label");
const advancedToggle = document.getElementById("advanced-toggle");
const advancedPopover = document.getElementById("advanced-popover");
const actionModeInputs = [...document.querySelectorAll('input[name="action-mode"]')];
const crossTabExecutionInput = document.getElementById("cross-tab-execution");
const quoteList = document.getElementById("quote-list");
const planProgressHost = document.getElementById("plan-progress-host");
const newSessionButton = document.getElementById("new-session");
const sessionList = document.getElementById("session-list");
const sessionCount = document.getElementById("session-count");
const sessionSelectToggle = document.getElementById("session-select-toggle");
const sessionBatchActions = document.getElementById("session-batch-actions");
const sessionSelectAll = document.getElementById("session-select-all");
const sessionBatchDelete = document.getElementById("session-batch-delete");
const sessionSelectCancel = document.getElementById("session-select-cancel");
const sidebarResizer = document.getElementById("sidebar-resizer");
const currentSessionTitle = document.getElementById("current-session-title");
const currentSessionUrl = document.getElementById("current-session-url");
const tokenUsage = document.getElementById("token-usage");
const globalTokenUsage = document.getElementById("global-token-usage");
const confirmOverlay = document.getElementById("confirm-overlay");
const confirmTitle = document.getElementById("confirm-title");
const confirmMessage = document.getElementById("confirm-message");
const confirmCancel = document.getElementById("confirm-cancel");
const confirmDelete = document.getElementById("confirm-delete");
const renameOverlay = document.getElementById("rename-overlay");
const renameForm = document.getElementById("rename-form");
const renameInput = document.getElementById("rename-input");
const renameCancel = document.getElementById("rename-cancel");
const independentPositionButton = document.getElementById("independent-position");
let confirmResolver = null;
let renameResolver = null;
let agentPort = null;
let activeStream = null;
let resumingStream = false;
let queuedStreamEvents = [];
let selectedQuotes = [];
let applyingSharedSession = false;
const initialTabIdValue = new URLSearchParams(location.search).get("tabId");
const initialTabId = initialTabIdValue == null ? null : Number(initialTabIdValue);
let currentTabId = Number.isInteger(initialTabId) ? initialTabId : null;
let pendingConversationRefresh = false;
let pendingSessionSummaryRefresh = false;
let synchronizedRefreshRunning = false;
let renderedSessionSignature = null;
let welcomeAnimationTimer = null;
let welcomeTypedNode = null;
const pausedTasks = new Map();
const runStates = new Map();
const PROMPT_EXAMPLES_KEY = "superweb-prompt-examples";
const SIDEBAR_WIDTH_KEY = "superweb-sidebar-width";
const DEFAULT_PROMPT_EXAMPLES = ["总结当前页面", "找出页面中的重点", "帮我填写这个表单"];
const DEFAULT_SIDEBAR_WIDTH = 202;
const MIN_SIDEBAR_WIDTH = 132;
const MAX_SIDEBAR_WIDTH = 260;
const CONVERSATION_SCROLL_THROTTLE_MS = 40;
const PROMPT_MAX_VISIBLE_LINES = 7;
const panelInstanceId = crypto.randomUUID();
const conversationScrolls = new Map();
let conversationScrollTimer = null;
let pendingConversationScroll = null;
let lastConversationScrollSentAt = 0;
let lastConversationScrollTimestamp = 0;
let lastAppliedConversationScroll = null;
let independentGeometry = false;
let sharedTaskPreferences = SuperWebUIState.normalizeTaskPreferences(null);

function applyIndependentGeometry(enabled) {
  independentGeometry = Boolean(enabled);
  independentPositionButton.classList.toggle("active", independentGeometry);
  independentPositionButton.setAttribute("aria-pressed", String(independentGeometry));
  const label = independentGeometry ? "恢复同步位置" : "使用独立位置";
  independentPositionButton.title = label;
  independentPositionButton.setAttribute("aria-label", label);
}

const state = {
  sessions: [],
  activeSessionId: null,
  busy: false,
  sessionOperation: false,
  sessionSelectionMode: false,
  selectedSessionIds: new Set(),
  lifetimeUsage: {
    input_tokens: 0,
    output_tokens: 0,
    total_tokens: 0,
    usage_estimated: false,
  },
  promptExamples: [...DEFAULT_PROMPT_EXAMPLES],
  sidebarWidth: DEFAULT_SIDEBAR_WIDTH,
  activePlan: null,
  planResumeChoice: null,
};

function selectedActionMode() {
  return actionModeInputs.find((input) => input.checked)?.value || "action";
}

function selectedCrossTabExecution() {
  return selectedActionMode() !== "ask" && Boolean(crossTabExecutionInput?.checked);
}

function applySharedTaskPreferences(preferences, refreshControls = true) {
  sharedTaskPreferences = SuperWebUIState.normalizeTaskPreferences(preferences);
  const modeInput = actionModeInputs.find((input) => input.value === sharedTaskPreferences.actionMode);
  if (modeInput) modeInput.checked = true;
  crossTabExecutionInput.checked = sharedTaskPreferences.crossTabExecution;
  if (refreshControls) updateTaskControls();
}

function publishTaskPreferences() {
  const preferences = SuperWebUIState.normalizeTaskPreferences({
    actionMode: selectedActionMode(),
    crossTabExecution: selectedCrossTabExecution(),
  });
  applySharedTaskPreferences(preferences);
  void sendRuntime({
    type: "UPDATE_TASK_PREFERENCES",
    tabId: currentTabId,
    preferences,
  }).catch(() => {});
}

function closeAdvancedPopover() {
  advancedPopover.hidden = true;
  advancedToggle.setAttribute("aria-expanded", "false");
}

function resizePrompt() {
  prompt.style.height = "auto";
  const computed = getComputedStyle(prompt);
  const lineHeight = Number.parseFloat(computed.lineHeight) || 21;
  const verticalPadding = (Number.parseFloat(computed.paddingTop) || 0)
    + (Number.parseFloat(computed.paddingBottom) || 0);
  const minHeight = lineHeight + verticalPadding;
  const maxHeight = lineHeight * PROMPT_MAX_VISIBLE_LINES + verticalPadding;
  const nextHeight = Math.min(maxHeight, Math.max(minHeight, prompt.scrollHeight));
  prompt.style.height = `${Math.ceil(nextHeight)}px`;
  prompt.style.overflowY = prompt.scrollHeight > maxHeight + 1 ? "auto" : "hidden";
}

function setPromptValue(value) {
  prompt.value = value;
  resizePrompt();
}

function renderSendButton(label, icon, stateName) {
  sendLabel.textContent = label;
  sendIcon.textContent = icon;
  sendButton.dataset.state = stateName;
  sendButton.title = label;
  sendButton.setAttribute("aria-label", label);
}

function updateTaskControls() {
  const canPause = state.busy && Boolean(activeStream);
  const pausedTask = pausedTasks.get(state.activeSessionId);
  const canResume = !state.busy && pausedTask && pausedTask.tabId === currentTabId;
  const pausedElsewhere = !state.busy && pausedTask && pausedTask.tabId !== currentTabId;
  const manuallyPaused = Boolean(canResume && pausedTask.pauseReason === "user");
  const reviewingPlan = !state.busy && state.activePlan?.status === "draft";
  const occupiedByBackgroundRun = SuperWebUIState.tabHasOtherRunningSession(
    runStates,
    currentTabId,
    state.activeSessionId,
  );
  const choosingPlanResume = Boolean(state.planResumeChoice);
  sendButton.classList.toggle("pause-button", canPause);
  sendButton.classList.toggle("continue-button", Boolean(canResume && !manuallyPaused));
  sendButton.classList.toggle("return-button", Boolean(pausedElsewhere));
  if (canPause) {
    renderSendButton(
      activeStream.pausing ? "正在暂停任务" : "暂停当前任务",
      "■",
      "pause",
    );
    sendButton.disabled = Boolean(activeStream.pausing);
  } else {
    let label = state.busy
      ? "准备中…"
      : canResume
        ? manuallyPaused ? "发送" : "继续"
        : pausedElsewhere
          ? "返回原页继续"
          : reviewingPlan
            ? "修改计划"
            : "发送";
    if (choosingPlanResume) label = "请选择计划处理方式";
    const buttonState = choosingPlanResume
      ? "choice"
      : state.busy
        ? "busy"
        : pausedElsewhere
          ? "return"
          : canResume && !manuallyPaused
            ? "continue"
            : "send";
    const icon = buttonState === "busy" || buttonState === "choice"
      ? "·"
      : buttonState === "return"
        ? "↗"
        : buttonState === "continue"
          ? "↻"
          : "↑";
    renderSendButton(label, icon, buttonState);
    sendButton.disabled = state.busy || occupiedByBackgroundRun || choosingPlanResume;
  }
  prompt.disabled = choosingPlanResume;
  advancedToggle.disabled = state.busy || choosingPlanResume;
  for (const input of actionModeInputs) input.disabled = state.busy || choosingPlanResume;
  const crossTabDisabled = state.busy || choosingPlanResume || selectedActionMode() === "ask";
  crossTabExecutionInput.disabled = crossTabDisabled;
  crossTabExecutionInput.closest(".cross-tab-option")?.classList.toggle("disabled", crossTabDisabled);
  if (state.busy) closeAdvancedPopover();
  prompt.placeholder = canResume
    ? manuallyPaused
      ? "补充或修正要求，发送后开启新的行动窗口…"
      : "可补充要求，留空则直接继续…"
    : pausedElsewhere
      ? "该任务已在原标签页暂停，请返回后继续…"
      : reviewingPlan
        ? "输入修改意见并发送，或在计划卡片中接收/拒绝…"
        : occupiedByBackgroundRun
          ? "当前标签页有其他会话在后台运行，可切回查看或暂停…"
        : "告诉我你想在当前页面做什么…";
}

function formatTokenM(value) {
  const millions = Math.max(0, Number(value) || 0) / 1_000_000;
  if (millions === 0) return "0M";
  if (millions >= 100) return `${millions.toFixed(0)}M`;
  if (millions >= 1) return `${millions.toFixed(2).replace(/\.00$/, "")}M`;
  if (millions >= 0.01) return `${millions.toFixed(3).replace(/0+$/, "").replace(/\.$/, "")}M`;
  return `${millions.toFixed(6).replace(/0+$/, "").replace(/\.$/, "")}M`;
}

function applyPausedTaskState(tasks) {
  pausedTasks.clear();
  for (const task of Array.isArray(tasks) ? tasks : []) {
    const sessionId = String(task.sessionId || "");
    const tabId = Number(task.tabId);
    if (sessionId && Number.isInteger(tabId)) pausedTasks.set(sessionId, { ...task, sessionId, tabId });
  }
  renderSessions();
  updateTaskControls();
}

function normalizeRunState(run) {
  const sessionId = String(run?.sessionId || "");
  const tabId = Number(run?.tabId ?? run?.ownerTabId);
  if (!sessionId || !Number.isInteger(tabId)) return null;
  return {
    sessionId,
    requestId: String(run.requestId || ""),
    tabId,
    status: run.status === "paused" ? "paused" : "running",
    actionMode: run.actionMode || "action",
    runKind: run.runKind || "chat",
    pauseReason: run.pauseReason || "environment",
    preserveExecutionWindow: Boolean(run.preserveExecutionWindow),
    crossTabExecution: Boolean(run.crossTabExecution),
    scopeWindowId: run.scopeWindowId != null && Number.isInteger(Number(run.scopeWindowId))
      ? Number(run.scopeWindowId)
      : null,
  };
}

function sessionTaskStatus(sessionId) {
  return SuperWebUIState.sessionTaskStatus(sessionId, runStates, pausedTasks);
}

function syncActiveBusyState() {
  const running = sessionTaskStatus(state.activeSessionId) === "running";
  state.busy = Boolean(activeStream && activeStream.sessionId === state.activeSessionId) || running;
}

function applyRunStates(runs) {
  runStates.clear();
  for (const candidate of Array.isArray(runs) ? runs : []) {
    const run = normalizeRunState(candidate);
    if (run) runStates.set(run.sessionId, run);
  }
  syncActiveBusyState();
  renderSessions();
  updateTaskControls();
}

function detachActiveStreamUi() {
  activeStream = null;
  resumingStream = false;
  queuedStreamEvents = [];
  state.busy = false;
}

function quoteSourceLabel(quote) {
  if (quote.title) return quote.title;
  try {
    return new URL(quote.url).hostname;
  } catch {
    return "网页引用";
  }
}

function applyQuoteState(quotes) {
  selectedQuotes = Array.isArray(quotes) ? quotes.slice(0, 20) : [];
  quoteList.replaceChildren();
  quoteList.hidden = selectedQuotes.length === 0;
  for (const quote of selectedQuotes) {
    const chip = document.createElement("div");
    chip.className = "quote-chip";
    const copy = document.createElement("span");
    copy.className = "quote-chip-copy";
    const source = document.createElement("span");
    source.className = "quote-chip-source";
    source.textContent = `引用自 ${quoteSourceLabel(quote)}`;
    const text = document.createElement("span");
    text.className = "quote-chip-text";
    text.textContent = quote.text;
    text.title = quote.text;
    copy.append(source, text);
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "quote-chip-remove";
    remove.textContent = "×";
    remove.title = "移除引用";
    remove.addEventListener("click", async () => {
      try {
        const response = await sendRuntime({ type: "REMOVE_SELECTION_QUOTE", quoteId: quote.id });
        applyQuoteState(response.quotes || []);
      } catch (error) {
        addMessage(`无法移除引用：${error.message}`, "assistant error");
      }
    });
    chip.append(copy, remove);
    quoteList.appendChild(chip);
  }
}

function syncActiveSession(sessionId) {
  if (applyingSharedSession) return;
  chrome.runtime.sendMessage({ type: "PANEL_SESSION_CHANGED", sessionId }).catch(() => {});
}

function nextConversationScrollTimestamp() {
  lastConversationScrollTimestamp = Math.max(Date.now(), lastConversationScrollTimestamp + 1);
  return lastConversationScrollTimestamp;
}

function rememberConversationScroll(value) {
  const scroll = SuperWebConversationScroll.normalizeScrollState(value);
  if (!scroll) return null;
  const existing = conversationScrolls.get(scroll.sessionId);
  if (!existing || scroll.updatedAt >= existing.updatedAt) conversationScrolls.set(scroll.sessionId, scroll);
  return conversationScrolls.get(scroll.sessionId);
}

function applyConversationScroll(value) {
  const scroll = rememberConversationScroll(value);
  if (!scroll || scroll.sessionId !== state.activeSessionId) return;
  const scrollTop = SuperWebConversationScroll.resolveScrollTop(scroll, messages);
  lastAppliedConversationScroll = {
    sessionId: scroll.sessionId,
    scrollTop,
    expiresAt: performance.now() + 120,
  };
  messages.scrollTop = scrollTop;
}

function restoreActiveConversationScroll() {
  if (!state.activeSessionId) return;
  applyConversationScroll(conversationScrolls.get(state.activeSessionId));
}

function sendPendingConversationScroll() {
  if (conversationScrollTimer != null) {
    clearTimeout(conversationScrollTimer);
    conversationScrollTimer = null;
  }
  const scroll = pendingConversationScroll;
  pendingConversationScroll = null;
  if (!scroll) return;
  lastConversationScrollSentAt = performance.now();
  rememberConversationScroll(scroll);
  chrome.runtime.sendMessage({ type: "PANEL_CONVERSATION_SCROLL_CHANGED", scroll }).catch(() => {});
}

function scheduleConversationScrollSync() {
  if (document.hidden || state.sessionOperation || !state.activeSessionId) return;
  const scroll = SuperWebConversationScroll.captureScrollState(messages, state.activeSessionId, {
    updatedAt: nextConversationScrollTimestamp(),
    sourceId: panelInstanceId,
  });
  if (!scroll) return;
  if (
    lastAppliedConversationScroll
    && lastAppliedConversationScroll.sessionId === scroll.sessionId
    && performance.now() < lastAppliedConversationScroll.expiresAt
    && Math.abs(lastAppliedConversationScroll.scrollTop - scroll.scrollTop) <= 1
  ) return;
  lastAppliedConversationScroll = null;
  pendingConversationScroll = scroll;
  const elapsed = performance.now() - lastConversationScrollSentAt;
  if (elapsed >= CONVERSATION_SCROLL_THROTTLE_MS) {
    sendPendingConversationScroll();
    return;
  }
  if (conversationScrollTimer == null) {
    conversationScrollTimer = setTimeout(sendPendingConversationScroll, CONVERSATION_SCROLL_THROTTLE_MS - elapsed);
  }
}

async function sendRuntime(message) {
  const response = await chrome.runtime.sendMessage(message);
  if (!response?.ok) throw new Error(response?.error || "未知错误");
  return response;
}

function renderTokenUsage(session) {
  if (!session) {
    tokenUsage.textContent = "";
    tokenUsage.title = "";
    return;
  }
  const input = Number(session.input_tokens || 0);
  const output = Number(session.output_tokens || 0);
  const total = Number(session.total_tokens || 0);
  const prefix = session.usage_estimated ? "≈ " : "";
  tokenUsage.textContent = `${prefix}${formatTokenM(total)}`;
  tokenUsage.title = `${session.usage_estimated ? "兼容服务未返回完整 usage，以下为近似值；" : ""}输入 ${formatTokenM(input)} · 输出 ${formatTokenM(output)} · 总计 ${formatTokenM(total)}`;
}

function renderGlobalTokenUsage() {
  const usage = state.lifetimeUsage || {};
  const input = Number(usage.input_tokens || 0);
  const output = Number(usage.output_tokens || 0);
  const total = Number(usage.total_tokens || 0);
  const estimated = Boolean(usage.usage_estimated);
  const prefix = estimated ? "≈ " : "";
  globalTokenUsage.textContent = `token消耗 ${prefix}${formatTokenM(total)}`;
  globalTokenUsage.title = `${estimated ? "历史用量中包含估算值；" : ""}累计用量：输入 ${formatTokenM(input)} · 输出 ${formatTokenM(output)} · 总计 ${formatTokenM(total)}；删除会话不会清零`;
}

function resolvedSidebarWidth(value = state.sidebarWidth) {
  const viewportMaximum = Math.max(MIN_SIDEBAR_WIDTH, innerWidth - 280);
  return Math.round(Math.min(MAX_SIDEBAR_WIDTH, viewportMaximum, Math.max(MIN_SIDEBAR_WIDTH, Number(value) || DEFAULT_SIDEBAR_WIDTH)));
}

function applySidebarWidth(value, persist = false) {
  const resolved = resolvedSidebarWidth(value);
  if (persist) state.sidebarWidth = resolved;
  document.documentElement.style.setProperty("--sidebar-width", `${resolved}px`);
  sidebarResizer.setAttribute("aria-valuemin", String(MIN_SIDEBAR_WIDTH));
  sidebarResizer.setAttribute("aria-valuemax", String(Math.min(MAX_SIDEBAR_WIDTH, Math.max(MIN_SIDEBAR_WIDTH, innerWidth - 280))));
  sidebarResizer.setAttribute("aria-valuenow", String(resolved));
  parent.postMessage({ type: "SUPERWEB_SIDEBAR_WIDTH", width: resolved }, "*");
  if (persist) chrome.storage.local.set({ [SIDEBAR_WIDTH_KEY]: resolved }).catch(() => {});
  return resolved;
}

async function loadPanelPreferences() {
  const stored = await chrome.storage.local.get([PROMPT_EXAMPLES_KEY, SIDEBAR_WIDTH_KEY]);
  if (Object.prototype.hasOwnProperty.call(stored, PROMPT_EXAMPLES_KEY)) {
    state.promptExamples = normalizedPromptExamples(stored[PROMPT_EXAMPLES_KEY]);
  }
  state.sidebarWidth = Number(stored[SIDEBAR_WIDTH_KEY]) || DEFAULT_SIDEBAR_WIDTH;
  applySidebarWidth(state.sidebarWidth);
}

function closeDeleteConfirmation(confirmed) {
  confirmOverlay.hidden = true;
  const resolver = confirmResolver;
  confirmResolver = null;
  resolver?.(confirmed);
}

function askDeleteConfirmation(target) {
  const sessions = Array.isArray(target) ? target : [target];
  const pausedCount = sessions.filter((session) => sessionTaskStatus(session.id) === "paused").length;
  const pausedNotice = pausedCount
    ? ` 其中 ${pausedCount} 个会话含有暂停任务，删除后将无法继续。`
    : "";
  if (sessions.length > 1) {
    confirmTitle.textContent = `删除 ${sessions.length} 个会话？`;
    confirmMessage.textContent = `选中的 ${sessions.length} 个会话及其全部对话记录将被永久删除，此操作无法撤销。${pausedNotice}`;
    confirmDelete.textContent = `删除 ${sessions.length} 个`;
  } else {
    const [session] = sessions;
    confirmTitle.textContent = "删除会话？";
    confirmMessage.textContent = `会话“${session.title}”及其全部对话记录将被永久删除，此操作无法撤销。${pausedNotice}`;
    confirmDelete.textContent = "删除";
  }
  confirmOverlay.hidden = false;
  confirmDelete.focus();
  return new Promise((resolve) => {
    confirmResolver = resolve;
  });
}

function closeRenameDialog(value = null) {
  renameOverlay.hidden = true;
  const resolver = renameResolver;
  renameResolver = null;
  resolver?.(value);
}

function askSessionRename(session) {
  renameInput.value = session.title;
  renameOverlay.hidden = false;
  requestAnimationFrame(() => {
    renameInput.focus();
    renameInput.select();
  });
  return new Promise((resolve) => {
    renameResolver = resolve;
  });
}

function renderInlineMarkdown(parent, text) {
  const tokenPattern = /(\*\*[^*\n]+\*\*|`[^`\n]+`|\*[^*\n]+\*)/g;
  let cursor = 0;
  for (const match of text.matchAll(tokenPattern)) {
    if (match.index > cursor) parent.appendChild(document.createTextNode(text.slice(cursor, match.index)));
    const token = match[0];
    let element;
    if (token.startsWith("**")) {
      element = document.createElement("strong");
      element.textContent = token.slice(2, -2);
    } else if (token.startsWith("`")) {
      element = document.createElement("code");
      element.textContent = token.slice(1, -1);
    } else {
      element = document.createElement("em");
      element.textContent = token.slice(1, -1);
    }
    parent.appendChild(element);
    cursor = match.index + token.length;
  }
  if (cursor < text.length) parent.appendChild(document.createTextNode(text.slice(cursor)));
}

function isMarkdownBlockStart(line, nextLine = "") {
  return /^(#{1,3})\s+/.test(line)
    || /^>\s?/.test(line)
    || /^\s*[-*]\s+/.test(line)
    || /^\s*\d+\.\s+/.test(line)
    || /^```/.test(line)
    || Boolean(SuperWebMarkdownTable.parseTableAt([line, nextLine], 0));
}

function renderMarkdownTable(parent, block) {
  const scroll = document.createElement("div");
  scroll.className = "markdown-table-scroll";
  scroll.tabIndex = 0;
  scroll.setAttribute("role", "region");
  scroll.setAttribute("aria-label", "回答中的表格，可横向滚动");

  const table = document.createElement("table");
  const head = document.createElement("thead");
  const headRow = document.createElement("tr");
  for (let index = 0; index < block.header.length; index += 1) {
    const cell = document.createElement("th");
    cell.scope = "col";
    cell.style.textAlign = block.alignments[index];
    renderInlineMarkdown(cell, block.header[index]);
    headRow.appendChild(cell);
  }
  head.appendChild(headRow);
  table.appendChild(head);

  if (block.rows.length) {
    const body = document.createElement("tbody");
    for (const row of block.rows) {
      const rowNode = document.createElement("tr");
      for (let index = 0; index < block.header.length; index += 1) {
        const cell = document.createElement("td");
        cell.style.textAlign = block.alignments[index];
        renderInlineMarkdown(cell, row[index] || "");
        rowNode.appendChild(cell);
      }
      body.appendChild(rowNode);
    }
    table.appendChild(body);
  }

  scroll.appendChild(table);
  parent.appendChild(scroll);
}

function renderMarkdown(parent, source) {
  const lines = String(source).replace(/\r\n?/g, "\n").split("\n");
  let index = 0;

  while (index < lines.length) {
    const line = lines[index];
    if (!line.trim()) {
      index += 1;
      continue;
    }

    const tableBlock = SuperWebMarkdownTable.parseTableAt(lines, index);
    if (tableBlock) {
      renderMarkdownTable(parent, tableBlock);
      index = tableBlock.nextIndex;
      continue;
    }

    if (line.startsWith("```")) {
      const language = line.slice(3).trim();
      const codeLines = [];
      index += 1;
      while (index < lines.length && !lines[index].startsWith("```")) {
        codeLines.push(lines[index]);
        index += 1;
      }
      if (index < lines.length) index += 1;
      const pre = document.createElement("pre");
      const code = document.createElement("code");
      if (language) code.dataset.language = language;
      code.textContent = codeLines.join("\n");
      pre.appendChild(code);
      parent.appendChild(pre);
      continue;
    }

    const heading = line.match(/^(#{1,3})\s+(.+)$/);
    if (heading) {
      const node = document.createElement(`h${heading[1].length}`);
      renderInlineMarkdown(node, heading[2]);
      parent.appendChild(node);
      index += 1;
      continue;
    }

    if (/^>\s?/.test(line)) {
      const quote = document.createElement("blockquote");
      const quoteLines = [];
      while (index < lines.length && /^>\s?/.test(lines[index])) {
        quoteLines.push(lines[index].replace(/^>\s?/, ""));
        index += 1;
      }
      renderInlineMarkdown(quote, quoteLines.join(" "));
      parent.appendChild(quote);
      continue;
    }

    const listBlock = SuperWebMarkdownList.parseListAt(lines, index);
    if (listBlock) {
      const list = document.createElement(listBlock.ordered ? "ol" : "ul");
      if (listBlock.ordered && Number.isInteger(listBlock.start) && listBlock.start !== 1) {
        list.start = listBlock.start;
      }
      for (let itemIndex = 0; itemIndex < listBlock.items.length; itemIndex += 1) {
        const parsed = listBlock.items[itemIndex];
        const item = document.createElement("li");
        if (
          listBlock.ordered
          && Number.isInteger(parsed.number)
          && parsed.number !== listBlock.start + itemIndex
        ) {
          item.value = parsed.number;
        }
        renderInlineMarkdown(item, parsed.content);
        list.appendChild(item);
      }
      parent.appendChild(list);
      index = listBlock.nextIndex;
      continue;
    }

    const paragraphLines = [line.trim()];
    index += 1;
    while (
      index < lines.length
      && lines[index].trim()
      && !isMarkdownBlockStart(lines[index], lines[index + 1] || "")
    ) {
      paragraphLines.push(lines[index].trim());
      index += 1;
    }
    const paragraph = document.createElement("p");
    renderInlineMarkdown(paragraph, paragraphLines.join(" "));
    parent.appendChild(paragraph);
  }
}

function addMessage(text, kind, extra = "") {
  const node = document.createElement("div");
  node.className = `message ${kind}`;
  const kindNames = new Set(kind.split(/\s+/));
  if (kindNames.has("assistant") && !kindNames.has("pending") && !kindNames.has("error")) {
    node.classList.add("markdown");
    renderMarkdown(node, text);
  } else {
    node.textContent = text;
  }
  if (extra) {
    const detail = document.createElement("div");
    detail.className = "steps";
    detail.textContent = extra;
    node.appendChild(detail);
  }
  messages.appendChild(node);
  messages.scrollTop = messages.scrollHeight;
  return node;
}

function addTaskNotice(text) {
  const node = document.createElement("div");
  node.className = "task-notice";
  node.textContent = text;
  node.setAttribute("role", "status");
  messages.appendChild(node);
  messages.scrollTop = messages.scrollHeight;
  return node;
}

function isStoredPauseNotice(item) {
  if (!item?.metadata?.paused || item.role !== "assistant") return false;
  const content = String(item.content || "").trim();
  return content === "任务已暂停。" || content === "Plan 任务已暂停，阶段进度已保存。";
}

function addUserMessage(text, quotes = []) {
  const node = document.createElement("div");
  node.className = "message user";
  for (const quote of quotes) {
    const preview = document.createElement("div");
    preview.className = "user-quote-preview";
    const source = document.createElement("strong");
    source.textContent = `引用 · ${quoteSourceLabel(quote)}`;
    const excerpt = document.createElement("span");
    excerpt.textContent = quote.text;
    preview.append(source, excerpt);
    node.appendChild(preview);
  }
  const copy = document.createElement("div");
  copy.textContent = text;
  node.appendChild(copy);
  messages.appendChild(node);
  messages.scrollTop = messages.scrollHeight;
  return node;
}

function createStreamingMessage(onFirstPaint = null) {
  const node = document.createElement("div");
  node.className = "message assistant markdown streaming";
  messages.appendChild(node);
  let text = "";
  let frameId = null;
  let firstPaintReported = false;

  function render() {
    frameId = null;
    node.replaceChildren();
    renderMarkdown(node, text);
    messages.scrollTop = messages.scrollHeight;
    if (!firstPaintReported && text) {
      firstPaintReported = true;
      onFirstPaint?.({ at: Date.now(), chars: text.length });
    }
  }

  return {
    node,
    append(delta) {
      text += delta;
      if (frameId === null) frameId = requestAnimationFrame(render);
    },
    finish(interrupted = false) {
      if (frameId !== null) cancelAnimationFrame(frameId);
      render();
      node.classList.remove("streaming");
      if (interrupted) {
        const detail = document.createElement("div");
        detail.className = "steps";
        detail.textContent = "输出已中断，已保留当前内容";
        node.appendChild(detail);
      }
    },
    discard() {
      if (frameId !== null) cancelAnimationFrame(frameId);
      frameId = null;
      text = "";
      node.remove();
    },
    getText() {
      return text;
    },
  };
}

function createStreamMetrics() {
  return {
    receivedBatches: 0,
    receivedChars: 0,
    firstDeltaAt: null,
    firstPaintAt: null,
    finishedAt: null,
  };
}

function reportPanelStreamMetric(stream, phase) {
  if (!stream) return;
  const metrics = stream.metrics || createStreamMetrics();
  connectAgentPort().postMessage({
    type: "PANEL_STREAM_METRIC",
    requestId: stream.requestId,
    sessionId: stream.sessionId,
    tabId: currentTabId,
    phase,
    ...metrics,
  });
}

function createThinkingActivity(text = "正在思考…") {
  const node = document.createElement("section");
  node.className = "thinking-activity running";
  node.setAttribute("role", "status");
  node.setAttribute("aria-live", "polite");

  const marker = document.createElement("span");
  marker.className = "thinking-marker";
  marker.textContent = "›";
  const copy = document.createElement("span");
  copy.className = "thinking-text";
  copy.textContent = text;
  node.append(marker, copy);
  node.update = (nextText) => {
    copy.textContent = nextText || "正在思考…";
    messages.scrollTop = messages.scrollHeight;
  };

  messages.appendChild(node);
  messages.scrollTop = messages.scrollHeight;
  return node;
}

function createContextCompactionActivity(text = "正在压缩上下文…") {
  const node = createThinkingActivity(text);
  node.classList.add("context-compaction-activity");
  const marker = node.querySelector(".thinking-marker");
  if (marker) {
    marker.textContent = "";
    marker.classList.add("context-compaction-spinner");
    marker.setAttribute("aria-hidden", "true");
  }
  return node;
}

function createPlanningActivity(text = "规划中…") {
  const node = createThinkingActivity(text);
  node.classList.add("planning-activity");
  const marker = node.querySelector(".thinking-marker");
  if (marker) {
    marker.textContent = "";
    marker.classList.add("planning-spinner");
    marker.setAttribute("aria-hidden", "true");
  }
  return node;
}

function actionLabel(action) {
  const labels = {
    click: "点击页面元素", type: "输入文本", scroll: "滚动页面", go_back: "返回上一页", navigate: "跳转页面",
    switch_tab: "切换执行标签页",
    note_write: "记录任务笔记", note_delete: "删除任务笔记",
    file_create: "创建文件", file_update: "修改文件", file_delete: "删除文件",
    pet_expression: "展示机器人表情",
  };
  return labels[action?.name] || "执行页面动作";
}

function actionDescription(action) {
  if (action?.name === "click") return `点击页面元素 ${action.ref || ""}`.trim();
  if (action?.name === "type") return `在页面元素 ${action.ref || ""} 中输入文本`.trim();
  if (action?.name === "scroll") {
    return `${action.direction === "up" ? "向上" : "向下"}滚动页面`;
  }
  if (action?.name === "go_back") return "返回浏览器上一页";
  if (action?.name === "switch_tab") return `切换到标签页 ${action.tab_id ?? ""}`.trim();
  if (action?.name === "note_write") return `记录任务笔记「${action.key || "未命名"}」`;
  if (action?.name === "note_delete") return `删除任务笔记「${action.key || "未命名"}」`;
  if (action?.name === "file_create") return `创建文件 ${action.path || ""}`.trim();
  if (action?.name === "file_update") return `${action.file_mode === "append" ? "追加" : "修改"}文件 ${action.file_id || ""}`.trim();
  if (action?.name === "file_delete") return `删除文件 ${action.file_id || ""}`.trim();
  if (action?.name === "pet_expression") {
    const labels = {
      neutral: "平静", happy: "开心", shy: "害羞", blink: "眨眼", wink: "Wink",
      curious: "好奇", excited: "兴奋", surprised: "惊讶", sad: "难过",
      sleepy: "困倦", determined: "认真",
      love: "喜欢", cheer: "加油", wave: "挥手", hug: "拥抱",
      pout: "撅嘴", angry: "生气", cry: "哭哭", panic: "慌张",
      smug: "得意", confused: "困惑", proud: "骄傲", sparkly: "闪亮",
      laugh: "大笑", nervous: "紧张", celebrate: "庆祝", peek: "探头",
      dance: "跳舞", apologize: "道歉", thinking: "思考",
      cat: "猫猫", kiss: "亲亲", relieved: "松了一口气",
      startled: "吓一跳", mischievous: "调皮", drowsy: "打瞌睡",
      dizzy: "晕乎乎", grateful: "谢谢你",
    };
    return `机器人做出${labels[action.expression] || "互动"}表情`;
  }
  if (action?.name === "navigate") {
    try {
      return `跳转到 ${new URL(action.url).hostname}`;
    } catch {
      return "跳转到指定页面";
    }
  }
  return actionLabel(action);
}

function createActionActivity(storedSteps = []) {
  const node = document.createElement("section");
  node.className = "action-activity";

  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "action-summary";
  toggle.setAttribute("aria-expanded", "false");

  const caret = document.createElement("span");
  caret.className = "action-caret";
  caret.textContent = "›";
  const summaryText = document.createElement("span");
  summaryText.className = "action-summary-text";
  toggle.append(caret, summaryText);

  const details = document.createElement("div");
  details.className = "action-details";
  details.hidden = true;
  node.append(toggle, details);
  messages.appendChild(node);

  const steps = storedSteps.map((step) => ({
    action: step.action || {},
    result: step.result || null,
    state: step.result?.ok === false ? "failed" : "completed",
  }));

  function render() {
    const runningIndex = steps.findIndex((step) => step.state === "running");
    const failedCount = steps.filter((step) => step.state === "failed").length;
    node.classList.toggle("running", runningIndex >= 0);
    if (runningIndex >= 0) {
      summaryText.textContent = `正在行动 · ${actionLabel(steps[runningIndex].action)}`;
    } else if (failedCount) {
      summaryText.textContent = `已尝试 ${steps.length} 个动作，其中 ${failedCount} 个未完成`;
    } else {
      summaryText.textContent = `已执行 ${steps.length} 个动作`;
    }

    details.replaceChildren();
    steps.forEach((step, index) => {
      const row = document.createElement("div");
      row.className = `action-step ${step.state}`;

      const marker = document.createElement("span");
      marker.className = "action-step-marker";
      marker.textContent = step.state === "completed" ? "✓" : step.state === "failed" ? "!" : "●";

      const copy = document.createElement("span");
      copy.className = "action-step-copy";
      const title = document.createElement("span");
      title.className = "action-step-title";
      title.textContent = `${index + 1}. ${actionDescription(step.action)}`;
      const reason = document.createElement("span");
      reason.className = "action-step-reason";
      reason.textContent = step.action?.reason || "完成当前页面任务所需的操作";
      copy.append(title, reason);
      row.append(marker, copy);
      details.appendChild(row);
    });
    messages.scrollTop = messages.scrollHeight;
  }

  toggle.addEventListener("click", () => {
    const expanded = toggle.getAttribute("aria-expanded") !== "true";
    toggle.setAttribute("aria-expanded", String(expanded));
    details.hidden = !expanded;
    node.classList.toggle("expanded", expanded);
    if (expanded) messages.scrollTop = messages.scrollHeight;
  });

  render();
  return {
    node,
    start(action) {
      steps.push({ action, result: null, state: "running" });
      render();
    },
    complete(action, result) {
      const step = [...steps].reverse().find((item) => item.state === "running") || { action };
      step.action = action || step.action;
      step.result = result;
      step.state = result?.ok === false ? "failed" : "completed";
      render();
    },
    finish(interrupted = false) {
      for (const step of steps) {
        if (step.state === "running") step.state = interrupted ? "failed" : "completed";
      }
      render();
    },
    count() {
      return steps.length;
    },
  };
}

function planStatusLabel(plan) {
  const labels = {
    draft: "等待确认",
    accepted: "已接收",
    running: "执行中",
    paused: "已暂停",
    completed: "已完成",
    rejected: "已拒绝",
    cancelled: "已结束",
    revised: "已修订",
  };
  return labels[plan?.status] || "计划";
}

function createPlanReviewCard(plan, interactive = false) {
  const card = document.createElement("section");
  card.className = "plan-review-card";
  card.dataset.planId = plan.id || "";
  card.dataset.planVersion = String(plan.version || 1);

  const header = document.createElement("div");
  header.className = "plan-review-header";
  const eyebrow = document.createElement("span");
  eyebrow.textContent = `PLAN / V${plan.version || 1}`;
  const status = document.createElement("span");
  status.className = `plan-review-status ${plan.status || "draft"}`;
  status.textContent = planStatusLabel(plan);
  header.append(eyebrow, status);

  const summary = document.createElement("p");
  summary.className = "plan-review-summary";
  summary.textContent = plan.summary || "任务计划";

  const list = document.createElement("ol");
  list.className = "plan-review-list";
  for (const step of plan.steps || []) {
    const row = document.createElement("li");
    const title = document.createElement("strong");
    title.textContent = step.title;
    const outcome = document.createElement("span");
    outcome.textContent = `阶段成果 · ${step.outcome}`;
    row.append(title, outcome);
    list.appendChild(row);
  }
  card.append(header, summary, list);

  if (interactive) {
    const instruction = document.createElement("p");
    instruction.className = "plan-review-instruction";
    instruction.textContent = "需要调整时，请在下方输入意见并发送。";
    const actions = document.createElement("div");
    actions.className = "plan-review-actions";
    const reject = document.createElement("button");
    reject.type = "button";
    reject.className = "plan-reject";
    reject.textContent = "拒绝";
    reject.addEventListener("click", () => rejectPlan(plan));
    const accept = document.createElement("button");
    accept.type = "button";
    accept.className = "plan-accept";
    accept.textContent = "接收并执行";
    accept.addEventListener("click", () => acceptPlan(plan));
    actions.append(reject, accept);
    card.append(instruction, actions);
  }

  messages.appendChild(card);
  messages.scrollTop = messages.scrollHeight;
  return card;
}

function clearPlanProgress() {
  planProgressHost.replaceChildren();
  planProgressHost.hidden = true;
}

function renderPlanProgress(plan, expanded = null) {
  if (!plan || !["accepted", "running", "paused"].includes(plan.status)) {
    clearPlanProgress();
    return;
  }
  const wasExpanded = expanded ?? planProgressHost.querySelector(".plan-progress")?.classList.contains("expanded") ?? false;
  planProgressHost.replaceChildren();
  planProgressHost.hidden = false;

  const shell = document.createElement("section");
  shell.className = `plan-progress ${plan.status}`;
  shell.classList.toggle("expanded", wasExpanded);
  const currentIndex = Math.min(Math.max(0, Number(plan.current_step) || 0), Math.max(0, plan.steps.length - 1));
  const current = plan.steps[currentIndex] || plan.steps.at(-1);
  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "plan-progress-toggle";
  toggle.setAttribute("aria-expanded", String(wasExpanded));
  const pulse = document.createElement("span");
  pulse.className = "plan-progress-pulse";
  pulse.setAttribute("aria-hidden", "true");
  const text = document.createElement("span");
  text.className = "plan-progress-current";
  text.textContent = plan.status === "paused"
    ? `已暂停 · ${currentIndex + 1}/${plan.steps.length} ${current?.title || "计划任务"}`
    : `${currentIndex + 1}/${plan.steps.length} ${current?.title || "计划任务"}`;
  const caret = document.createElement("span");
  caret.className = "plan-progress-caret";
  caret.textContent = "⌄";
  toggle.append(pulse, text, caret);

  const details = document.createElement("div");
  details.className = "plan-progress-details";
  details.hidden = !wasExpanded;
  (plan.steps || []).forEach((step, index) => {
    const row = document.createElement("div");
    const statusName = step.status === "completed"
      ? "completed"
      : index === currentIndex && plan.status !== "paused"
        ? "running"
        : "pending";
    row.className = `plan-progress-step ${statusName}`;
    const box = document.createElement("span");
    box.className = "plan-progress-box";
    box.textContent = statusName === "completed" ? "✓" : "";
    const copy = document.createElement("span");
    copy.textContent = `${index + 1}. ${step.title}`;
    row.append(box, copy);
    details.appendChild(row);
  });
  toggle.addEventListener("click", () => {
    const next = toggle.getAttribute("aria-expanded") !== "true";
    toggle.setAttribute("aria-expanded", String(next));
    shell.classList.toggle("expanded", next);
    details.hidden = !next;
  });
  shell.append(toggle, details);
  planProgressHost.appendChild(shell);
}

function applyActivePlan(plan) {
  state.activePlan = plan || null;
  if (plan && ["draft", "accepted", "running", "paused"].includes(plan.status)) {
    const planMode = actionModeInputs.find((input) => input.value === "plan");
    if (planMode) planMode.checked = true;
    if (typeof plan.cross_tab_execution === "boolean") {
      crossTabExecutionInput.checked = plan.cross_tab_execution;
    }
  }
  renderPlanProgress(plan);
  updateTaskControls();
}

function showEmptyState() {
  const node = document.createElement("div");
  node.className = "empty-state";
  node.textContent = "这是一个新会话。我能读取当前页面、回答问题，并执行点击、输入和返回操作。试试说：“总结这个页面”。";
  messages.appendChild(node);
}

function normalizedPromptExamples(examples) {
  return (Array.isArray(examples) ? examples : [])
    .map((item) => String(item || "").replace(/\s+/g, " ").trim().slice(0, 80))
    .filter((item, index, items) => item && items.indexOf(item) === index)
    .slice(0, 8);
}

async function persistPromptExamples() {
  await chrome.storage.local.set({ [PROMPT_EXAMPLES_KEY]: state.promptExamples });
}

function stopWelcomeAnimation() {
  if (welcomeAnimationTimer !== null) clearTimeout(welcomeAnimationTimer);
  welcomeAnimationTimer = null;
}

function leaveWelcomeHome() {
  document.body.classList.remove("welcome-mode");
  stopWelcomeAnimation();
  welcomeTypedNode = null;
}

function startWelcomeTypewriter(node) {
  stopWelcomeAnimation();
  welcomeTypedNode = node;
  const caret = node.nextElementSibling;
  if (caret?.classList.contains("welcome-caret")) {
    caret.style.setProperty("--welcome-caret-delay", `${-(Date.now() % 1_000)}ms`);
  }
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
    node.textContent = "......";
    return;
  }

  const emptyPause = 750;
  const stepDuration = 430;
  const fullPause = 1_100;
  const rampDuration = 6 * stepDuration;
  const cycleDuration = emptyPause + rampDuration + fullPause + rampDuration;

  function tick() {
    if (!node.isConnected || state.activeSessionId !== null) {
      stopWelcomeAnimation();
      return;
    }

    let phase = Date.now() % cycleDuration;
    let dotCount;
    let nextChange;
    if (phase < emptyPause) {
      dotCount = 0;
      nextChange = emptyPause - phase;
    } else if ((phase -= emptyPause) < rampDuration) {
      dotCount = Math.floor(phase / stepDuration) + 1;
      nextChange = stepDuration - (phase % stepDuration);
    } else if ((phase -= rampDuration) < fullPause) {
      dotCount = 6;
      nextChange = fullPause - phase;
    } else {
      phase -= fullPause;
      dotCount = 5 - Math.floor(phase / stepDuration);
      nextChange = stepDuration - (phase % stepDuration);
    }
    node.textContent = ".".repeat(Math.max(0, dotCount));
    welcomeAnimationTimer = setTimeout(tick, Math.max(30, nextChange));
  }

  tick();
}

function renderPromptExampleEditor(container, addButton) {
  if (container.querySelector(".prompt-example-editor")) return;
  addButton.hidden = true;
  const editor = document.createElement("form");
  editor.className = "prompt-example-editor";
  const editorInput = document.createElement("input");
  editorInput.type = "text";
  editorInput.maxLength = 80;
  editorInput.placeholder = "例如：提取页面里的所有日期";
  editorInput.setAttribute("aria-label", "新的常用提示词");
  const save = document.createElement("button");
  save.type = "submit";
  save.textContent = "保存";
  const cancel = document.createElement("button");
  cancel.type = "button";
  cancel.textContent = "取消";
  cancel.addEventListener("click", () => {
    editor.remove();
    addButton.hidden = false;
    addButton.focus();
  });
  editor.addEventListener("submit", async (event) => {
    event.preventDefault();
    const value = normalizedPromptExamples([editorInput.value])[0];
    if (!value || state.promptExamples.includes(value)) {
      editorInput.focus();
      return;
    }
    state.promptExamples = normalizedPromptExamples([...state.promptExamples, value]);
    await persistPromptExamples();
    showWelcomeHome(false);
  });
  editor.append(editorInput, save, cancel);
  container.appendChild(editor);
  editorInput.focus();
}

function renderPromptExamples(container) {
  const heading = document.createElement("div");
  heading.className = "prompt-examples-heading";
  const label = document.createElement("span");
  label.textContent = "常用提示";
  const add = document.createElement("button");
  add.type = "button";
  add.className = "prompt-example-add";
  add.textContent = "＋ 添加";
  add.disabled = state.promptExamples.length >= 8;
  add.addEventListener("click", () => renderPromptExampleEditor(container, add));
  heading.append(label, add);
  container.appendChild(heading);

  const list = document.createElement("div");
  list.className = "prompt-example-list";
  list.classList.toggle("scrollable", state.promptExamples.length > 7);
  if (!state.promptExamples.length) {
    const empty = document.createElement("p");
    empty.className = "prompt-example-empty";
    empty.textContent = "还没有常用提示，添加一条后会显示在这里。";
    list.appendChild(empty);
  }
  for (const example of state.promptExamples) {
    const row = document.createElement("div");
    row.className = "prompt-example-row";
    const use = document.createElement("button");
    use.type = "button";
    use.className = "prompt-example-use";
    use.textContent = example;
    use.title = `发送提示：${example}`;
    use.addEventListener("click", async () => {
      setPromptValue(example);
      await submit();
    });
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "prompt-example-remove";
    remove.textContent = "×";
    remove.title = `删除提示：${example}`;
    remove.setAttribute("aria-label", remove.title);
    remove.addEventListener("click", async () => {
      state.promptExamples = state.promptExamples.filter((item) => item !== example);
      await persistPromptExamples();
      showWelcomeHome(false);
    });
    row.append(use, remove);
    list.appendChild(row);
  }
  container.appendChild(list);
}

function showWelcomeHome(sync = true) {
  if (state.sessionOperation) return;
  if (activeStream) detachActiveStreamUi();
  state.activeSessionId = null;
  state.activePlan = null;
  state.planResumeChoice = null;
  applySharedTaskPreferences(sharedTaskPreferences, false);
  clearPlanProgress();
  document.body.classList.add("welcome-mode");
  currentSessionTitle.textContent = "首页";
  currentSessionUrl.textContent = "";
  renderTokenUsage(null);
  renderedSessionSignature = null;
  messages.replaceChildren();

  const card = document.createElement("div");
  card.className = "welcome-card";
  const eyebrow = document.createElement("span");
  eyebrow.className = "welcome-eyebrow";
  eyebrow.textContent = "CURRENT PAGE / 当前页面";
  const hero = document.createElement("h2");
  hero.className = "welcome-hero";
  hero.setAttribute("aria-hidden", "true");
  const lead = document.createElement("span");
  lead.textContent = "我想要";
  const typed = document.createElement("span");
  typed.className = "welcome-typed";
  const caret = document.createElement("span");
  caret.className = "welcome-caret";
  caret.textContent = "";
  caret.setAttribute("aria-hidden", "true");
  hero.append(lead, typed, caret);
  const accessibleHero = document.createElement("span");
  accessibleHero.className = "sr-only";
  accessibleHero.textContent = "我想要完成一项任务";
  const examples = document.createElement("div");
  examples.className = "welcome-examples";
  renderPromptExamples(examples);
  card.append(eyebrow, hero, accessibleHero, examples);
  messages.appendChild(card);
  startWelcomeTypewriter(typed);
  renderSessions();
  updateTaskControls();
  prompt.focus();
  if (sync) syncActiveSession(null);
}

function closeSessionMenus() {
  document.querySelectorAll(".session-menu").forEach((node) => node.remove());
}

function selectedSessions() {
  return state.sessions.filter((session) => state.selectedSessionIds.has(session.id));
}

function renderSessionToolbar() {
  const availableIds = new Set(state.sessions.map((session) => session.id));
  for (const sessionId of state.selectedSessionIds) {
    if (!availableIds.has(sessionId)) state.selectedSessionIds.delete(sessionId);
  }
  if (!state.sessions.length) {
    state.sessionSelectionMode = false;
    state.selectedSessionIds.clear();
  }

  const selectedCount = state.selectedSessionIds.size;
  const locked = state.sessionOperation;
  const selectableCount = state.sessions.filter((session) => sessionTaskStatus(session.id) !== "running").length;
  const allSelected = selectableCount > 0 && selectedCount === selectableCount;
  const selectedHasTask = selectedSessions().some((session) => sessionTaskStatus(session.id) === "running");
  document.body.classList.toggle("session-selection-mode", state.sessionSelectionMode);
  sessionCount.textContent = `会话 ${state.sessions.length}`;
  sessionSelectToggle.hidden = state.sessionSelectionMode;
  sessionSelectToggle.disabled = locked || state.sessions.length === 0;
  sessionBatchActions.hidden = !state.sessionSelectionMode;
  sessionSelectAll.textContent = allSelected ? "清空" : "全选";
  sessionSelectAll.disabled = locked || selectableCount === 0;
  sessionBatchDelete.textContent = selectedCount ? `删除 ${selectedCount}` : "删除";
  sessionBatchDelete.disabled = locked || selectedCount === 0 || selectedHasTask;
  sessionBatchDelete.title = selectedHasTask ? "请先暂停运行中的会话" : "";
  sessionSelectCancel.disabled = state.sessionOperation;
}

function setSessionSelectionMode(enabled) {
  if (enabled && (state.sessionOperation || state.sessions.length === 0)) return;
  state.sessionSelectionMode = Boolean(enabled);
  state.selectedSessionIds.clear();
  closeSessionMenus();
  renderSessions();
}

function renderSessions() {
  const previousScrollTop = sessionList.scrollTop;
  renderSessionToolbar();
  sessionList.replaceChildren();
  newSessionButton.disabled = state.sessionOperation || state.sessionSelectionMode;

  for (const session of state.sessions) {
    const row = document.createElement("div");
    const isSelected = state.selectedSessionIds.has(session.id);
    row.className = `session-row${session.id === state.activeSessionId ? " active" : ""}${state.sessionSelectionMode ? " selection-mode" : ""}${isSelected ? " selected" : ""}`;

    const select = document.createElement("button");
    select.type = "button";
    select.className = "session-select";
    select.disabled = state.sessionOperation;
    select.title = session.start_url;

    const title = document.createElement("span");
    title.className = "session-title";
    title.textContent = session.title;
    if (session.pinned) {
      const pinnedIcon = document.createElement("span");
      pinnedIcon.className = "session-pinned";
      pinnedIcon.textContent = "↑";
      pinnedIcon.title = "已置顶";
      title.prepend(pinnedIcon);
    }
    const taskStatus = sessionTaskStatus(session.id);
    if (taskStatus) {
      const taskIcon = document.createElement("span");
      taskIcon.className = taskStatus === "paused" ? "session-paused" : "session-running";
      taskIcon.title = taskStatus === "paused" ? "该会话的任务已暂停" : "该会话的任务正在后台运行";
      taskIcon.setAttribute("aria-label", taskIcon.title);
      title.prepend(taskIcon);
    }
    select.append(title);

    if (state.sessionSelectionMode) {
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.className = "session-checkbox";
      checkbox.checked = isSelected;
      checkbox.disabled = state.sessionOperation || taskStatus === "running";
      select.disabled = state.sessionOperation || taskStatus === "running";
      checkbox.setAttribute("aria-label", `选择会话 ${session.title}`);
      const applySelection = (selected) => {
        if (selected) state.selectedSessionIds.add(session.id);
        else state.selectedSessionIds.delete(session.id);
        checkbox.checked = selected;
        row.classList.toggle("selected", selected);
        renderSessionToolbar();
      };
      checkbox.addEventListener("click", (event) => event.stopPropagation());
      checkbox.addEventListener("change", () => applySelection(checkbox.checked));
      select.title = `选择会话：${session.title}`;
      select.addEventListener("click", () => applySelection(!state.selectedSessionIds.has(session.id)));
      row.append(checkbox, select);
      sessionList.appendChild(row);
      continue;
    }

    select.addEventListener("click", () => loadSession(session.id));

    const more = document.createElement("button");
    more.type = "button";
    more.className = "session-more";
    more.textContent = "⋯";
    more.title = "会话操作";
    more.setAttribute("aria-label", `打开 ${session.title} 的操作菜单`);
    more.disabled = state.sessionOperation;
    more.addEventListener("click", (event) => {
      event.stopPropagation();
      const wasOpen = Boolean(row.querySelector(".session-menu"));
      closeSessionMenus();
      if (wasOpen) return;

      const menu = document.createElement("div");
      menu.className = "session-menu";
      const pin = document.createElement("button");
      pin.type = "button";
      pin.textContent = session.pinned ? "取消置顶" : "置顶会话";
      pin.addEventListener("click", (menuEvent) => {
        menuEvent.stopPropagation();
        toggleSessionPin(session);
      });
      const rename = document.createElement("button");
      rename.type = "button";
      rename.textContent = "重命名";
      rename.addEventListener("click", (menuEvent) => {
        menuEvent.stopPropagation();
        renameSession(session);
      });
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "danger";
      remove.textContent = "删除会话";
      remove.disabled = taskStatus === "running";
      remove.title = taskStatus === "running" ? "请先暂停该会话的任务" : "";
      remove.addEventListener("click", (menuEvent) => {
        menuEvent.stopPropagation();
        deleteSession(session);
      });
      menu.append(pin, rename, remove);
      row.appendChild(menu);
      requestAnimationFrame(() => {
        menu.classList.toggle("above", menu.getBoundingClientRect().bottom > innerHeight - 10);
      });
    });

    row.append(select, more);
    sessionList.appendChild(row);
  }
  sessionList.scrollTop = previousScrollTop;
}

function renderStoredMessages(storedMessages, currentPlan = null) {
  renderedSessionSignature = storedMessageSignature(storedMessages, currentPlan);
  messages.replaceChildren();
  if (!storedMessages.length) {
    showEmptyState();
    return;
  }
  for (const item of storedMessages) {
    if (item.role === "assistant" && item.metadata?.message_type === "plan_review" && item.metadata?.plan) {
      const snapshot = item.metadata.plan;
      const isCurrent = currentPlan?.id === snapshot.id && Number(currentPlan.version) === Number(snapshot.version);
      const displayPlan = isCurrent ? currentPlan : { ...snapshot, status: "revised" };
      createPlanReviewCard(displayPlan, Boolean(isCurrent && currentPlan.status === "draft"));
      continue;
    }
    const storedSteps = Array.isArray(item.metadata?.steps) ? item.metadata.steps : [];
    if (item.role === "assistant" && storedSteps.length) createActionActivity(storedSteps);
    if (item.role === "user") {
      const visibleText = SuperWebUIState.visibleUserMessageText(item);
      if (Array.isArray(item.metadata?.quotes) && item.metadata.quotes.length) {
        addUserMessage(visibleText, item.metadata.quotes);
      } else {
        addMessage(visibleText, "user");
      }
    } else if (isStoredPauseNotice(item)) {
      addTaskNotice(item.content);
    } else {
      addMessage(item.content, item.role, item.metadata?.interrupted ? "输出已中断，已保留当前内容" : "");
    }
  }
  restoreActiveConversationScroll();
}

function storedMessageSignature(storedMessages, plan = null) {
  const items = Array.isArray(storedMessages) ? storedMessages : [];
  const last = items.at(-1);
  return `${items.length}:${last?.id || ""}:${last?.created_at || ""}:${String(last?.content || "").length}:${plan?.id || ""}:${plan?.version || 0}:${plan?.status || ""}:${plan?.current_step || 0}:${JSON.stringify(plan?.steps || []).length}`;
}

async function refreshSessions() {
  const [sessionsResponse, usageResponse] = await Promise.all([
    sendRuntime({ type: "GET_SESSIONS" }),
    sendRuntime({ type: "GET_USAGE_TOTALS" }),
  ]);
  state.sessions = [...(sessionsResponse.sessions || [])].sort((left, right) => {
    const pinnedDifference = Number(Boolean(right.pinned)) - Number(Boolean(left.pinned));
    if (pinnedDifference !== 0) return pinnedDifference;
    const updatedDifference = Date.parse(right.updated_at || 0) - Date.parse(left.updated_at || 0);
    if (Number.isFinite(updatedDifference) && updatedDifference !== 0) return updatedDifference;
    return String(right.id || "").localeCompare(String(left.id || ""));
  });
  state.lifetimeUsage = usageResponse.usage || state.lifetimeUsage;
  renderGlobalTokenUsage();
  const activeSession = state.sessions.find((session) => session.id === state.activeSessionId);
  if (activeSession) renderTokenUsage(activeSession);
  renderSessions();
}

function requestConversationRefresh() {
  if (!state.activeSessionId) return;
  pendingSessionSummaryRefresh = true;
  pendingConversationRefresh = true;
  void flushPendingConversationRefresh();
}

function requestSessionDataRefresh(sessionId, includeConversation = true) {
  pendingSessionSummaryRefresh = true;
  if (includeConversation && sessionId && sessionId === state.activeSessionId) {
    pendingConversationRefresh = true;
  }
  void flushPendingConversationRefresh();
}

async function flushPendingConversationRefresh() {
  if (synchronizedRefreshRunning || state.busy || state.sessionOperation) return;
  if (!pendingSessionSummaryRefresh && !pendingConversationRefresh) return;

  const refreshConversation = pendingConversationRefresh && Boolean(state.activeSessionId);
  const activeSessionId = state.activeSessionId;
  pendingSessionSummaryRefresh = false;
  pendingConversationRefresh = false;
  synchronizedRefreshRunning = true;
  try {
    await refreshSessions();
    if (refreshConversation && activeSessionId === state.activeSessionId) {
      await loadSession(activeSessionId, false, true);
    }
  } catch {
    // 保留当前已渲染内容；下一次会话广播或标签页激活时会再次同步。
  } finally {
    synchronizedRefreshRunning = false;
    if (pendingSessionSummaryRefresh || pendingConversationRefresh) {
      queueMicrotask(() => void flushPendingConversationRefresh());
    }
  }
}

async function loadSession(sessionId, sync = true, silent = false) {
  if (state.sessionOperation) return;
  const switchingSession = sessionId !== state.activeSessionId;
  if (!switchingSession && state.busy && !silent) return;
  if (switchingSession && activeStream) detachActiveStreamUi();
  if (switchingSession) {
    state.planResumeChoice = null;
    crossTabExecutionInput.checked = false;
  }
  leaveWelcomeHome();
  state.sessionOperation = true;
  state.activeSessionId = sessionId;
  state.busy = sessionTaskStatus(sessionId) === "running";
  if (!silent) {
    state.activePlan = null;
    clearPlanProgress();
    renderSessions();
    messages.replaceChildren();
    tokenUsage.textContent = "加载中…";
    tokenUsage.title = "正在读取会话 Token 用量";
    addMessage("正在加载会话…", "assistant pending");
  }

  try {
    const response = await sendRuntime({ type: "GET_SESSION", sessionId });
    const session = response.session;
    currentSessionTitle.textContent = session.title;
    currentSessionUrl.textContent = session.start_url;
    renderTokenUsage(session);
    applyActivePlan(session.plan || null);
    if (!silent || storedMessageSignature(session.messages, session.plan) !== renderedSessionSignature) {
      renderStoredMessages(session.messages, session.plan);
    }
    if (sync) syncActiveSession(session.id);
  } catch (error) {
    if (!silent) {
      messages.replaceChildren();
      addMessage(error.message, "assistant error");
    }
  } finally {
    state.sessionOperation = false;
    const pausedTask = pausedTasks.get(sessionId);
    const pausedMode = pausedTask && actionModeInputs.find((input) => input.value === pausedTask.actionMode);
    if (pausedMode) {
      pausedMode.checked = true;
      crossTabExecutionInput.checked = Boolean(pausedTask.crossTabExecution);
    } else if (!state.activePlan) {
      applySharedTaskPreferences(sharedTaskPreferences, false);
    }
    syncActiveBusyState();
    renderSessions();
    updateTaskControls();
    if (switchingSession && sessionTaskStatus(sessionId)) requestRunSnapshot(sessionId);
    if (!silent) prompt.focus();
    flushPendingConversationRefresh();
  }
}

async function createSessionForFirstMessage() {
  leaveWelcomeHome();
  state.sessionOperation = true;
  renderSessions();
  try {
    const response = await sendRuntime({ type: "CREATE_SESSION", tabId: currentTabId });
    state.activeSessionId = response.session.id;
    currentSessionTitle.textContent = response.session.title;
    currentSessionUrl.textContent = response.session.start_url;
    renderTokenUsage(response.session);
    await refreshSessions();
    syncActiveSession(response.session.id);
    return response.session.id;
  } catch (error) {
    throw new Error(`无法创建会话：${error.message}`);
  } finally {
    state.sessionOperation = false;
    renderSessions();
  }
}

async function deleteSession(session) {
  if (sessionTaskStatus(session.id) === "running") return;
  closeSessionMenus();
  if (!(await askDeleteConfirmation(session))) return;
  state.sessionOperation = true;
  renderSessions();
  const wasActive = state.activeSessionId === session.id;
  try {
    await sendRuntime({ type: "DELETE_SESSION", sessionId: session.id });
    if (wasActive) state.activeSessionId = null;
    await refreshSessions();
    state.sessionOperation = false;
    if (wasActive) showWelcomeHome(true);
    else renderSessions();
  } catch (error) {
    state.sessionOperation = false;
    renderSessions();
    addMessage(error.message, "assistant error");
  }
}

async function deleteSelectedSessions() {
  closeSessionMenus();
  const targets = selectedSessions();
  if (!targets.length || targets.some((session) => sessionTaskStatus(session.id) === "running") || state.sessionOperation) return;
  if (!(await askDeleteConfirmation(targets))) return;

  state.sessionOperation = true;
  renderSessions();
  const failed = [];
  let activeDeleted = false;
  let refreshError = null;

  for (const session of targets) {
    try {
      await sendRuntime({ type: "DELETE_SESSION", sessionId: session.id });
      state.selectedSessionIds.delete(session.id);
      if (state.activeSessionId === session.id) {
        state.activeSessionId = null;
        activeDeleted = true;
      }
    } catch (error) {
      failed.push({ session, error });
    }
  }

  state.selectedSessionIds = new Set(failed.map(({ session }) => session.id));
  state.sessionSelectionMode = failed.length > 0;
  try {
    await refreshSessions();
  } catch (error) {
    refreshError = error;
  } finally {
    state.sessionOperation = false;
  }

  if (activeDeleted) showWelcomeHome(true);
  else renderSessions();

  if (failed.length) {
    addMessage(`已删除 ${targets.length - failed.length} 个会话，${failed.length} 个删除失败：${failed[0].error.message}。失败项已保留选中，可重试。`, "assistant error");
  } else if (refreshError) {
    addMessage(`会话已删除，但列表刷新失败：${refreshError.message}`, "assistant error");
  }
  flushPendingConversationRefresh();
}

async function toggleSessionPin(session) {
  closeSessionMenus();
  state.sessionOperation = true;
  renderSessions();
  try {
    await sendRuntime({ type: "UPDATE_SESSION", sessionId: session.id, pinned: !session.pinned });
    await refreshSessions();
  } catch (error) {
    addMessage(error.message, "assistant error");
  } finally {
    state.sessionOperation = false;
    renderSessions();
  }
}

async function renameSession(session) {
  closeSessionMenus();
  const title = await askSessionRename(session);
  if (!title || title === session.title) return;
  state.sessionOperation = true;
  renderSessions();
  try {
    const response = await sendRuntime({ type: "UPDATE_SESSION", sessionId: session.id, title });
    if (state.activeSessionId === session.id) currentSessionTitle.textContent = response.session.title;
    await refreshSessions();
  } catch (error) {
    addMessage(error.message, "assistant error");
  } finally {
    state.sessionOperation = false;
    renderSessions();
  }
}

function connectAgentPort() {
  if (agentPort) return agentPort;
  const port = chrome.runtime.connect({ name: "superweb-agent-stream" });
  agentPort = port;
  port.onMessage.addListener((event) => {
    if (event.type === "panel_context") {
      currentTabId = event.tabId;
      renderSessions();
      updateTaskControls();
      return;
    }
    if (event.type === "run_states") {
      applyRunStates(event.runs || []);
      return;
    }
    if (event.type === "stream_snapshot") {
      if (event.done) runStates.delete(event.sessionId);
      else {
        const run = normalizeRunState(event);
        if (run) runStates.set(run.sessionId, run);
      }
      renderSessions();
      if (event.sessionId === state.activeSessionId) void restoreStreamSnapshot(event);
      return;
    }
    if (!SuperWebUIState.shouldRenderRunEvent(event.sessionId, state.activeSessionId)) {
      if (event.type === "paused") {
        const run = normalizeRunState({ ...event, tabId: event.tab_id, status: "paused" });
        if (run) runStates.set(run.sessionId, run);
        requestSessionDataRefresh(event.sessionId, false);
        renderSessions();
      }
      if (["completed", "plan_ready", "error", "cancelled"].includes(event.type)) {
        runStates.delete(event.sessionId);
        requestSessionDataRefresh(event.sessionId, false);
        renderSessions();
      }
      return;
    }
    if (resumingStream) {
      queuedStreamEvents.push(event);
      return;
    }
    void handleStreamEvent(event);
  });
  port.onDisconnect.addListener(() => {
    if (agentPort === port) agentPort = null;
    if (activeStream) {
      void handleStreamEvent({
        requestId: activeStream.requestId,
        type: "error",
        message: "与扩展后台的流式连接已断开，请重新加载扩展后重试",
      });
    }
  });
  port.postMessage({ type: "PANEL_STREAM_RESUME", tabId: currentTabId });
  return port;
}

function requestRunSnapshot(sessionId) {
  if (!sessionId) return;
  connectAgentPort().postMessage({ type: "PANEL_STREAM_RESUME", sessionId, tabId: currentTabId });
}

window.addEventListener("message", (event) => {
  if (event.source !== parent || event.data?.type !== "SUPERWEB_TAB_CONTEXT") return;
  const tabId = Number(event.data.tabId);
  if (!Number.isInteger(tabId)) return;
  currentTabId = tabId;
  if (agentPort) agentPort.postMessage({ type: "PANEL_KEEPALIVE", tabId });
  renderSessions();
  updateTaskControls();
});

async function restoreStreamSnapshot(snapshot) {
  if (!snapshot.sessionId || snapshot.sessionId !== state.activeSessionId) return;
  if (activeStream?.requestId === snapshot.requestId || resumingStream) return;
  if (activeStream) detachActiveStreamUi();
  leaveWelcomeHome();
  resumingStream = true;
  queuedStreamEvents = [];
  state.busy = !snapshot.paused && !snapshot.done;
  const snapshotMode = actionModeInputs.find((input) => input.value === snapshot.actionMode);
  if (snapshotMode) snapshotMode.checked = true;
  crossTabExecutionInput.checked = Boolean(snapshot.crossTabExecution);
  updateTaskControls();
  if (snapshot.paused) {
    pausedTasks.set(snapshot.sessionId, {
      sessionId: snapshot.sessionId,
      tabId: snapshot.ownerTabId,
      actionMode: snapshot.actionMode || "action",
      pauseReason: snapshot.pauseReason || "environment",
      preserveExecutionWindow: Boolean(snapshot.preserveExecutionWindow),
      crossTabExecution: Boolean(snapshot.crossTabExecution),
      scopeWindowId: snapshot.scopeWindowId != null && Number.isInteger(Number(snapshot.scopeWindowId))
        ? Number(snapshot.scopeWindowId)
        : null,
    });
  }
  renderSessions();

  try {
    const response = await sendRuntime({ type: "GET_SESSION", sessionId: snapshot.sessionId });
    const session = response.session;
    currentSessionTitle.textContent = session.title;
    currentSessionUrl.textContent = session.start_url;
    renderTokenUsage(session);
    applyActivePlan(session.plan || null);
    renderStoredMessages(session.messages, session.plan);

    if (snapshot.done) {
      const finalEvent = snapshot.events?.at(-1);
      if (finalEvent?.type === "cancelled") addMessage(finalEvent.message || "任务已结束", "assistant pending");
      if (finalEvent?.type === "error") addMessage(finalEvent.message || "任务执行失败", "assistant error");
      state.busy = false;
      updateTaskControls();
      await refreshSessions();
      renderSessions();
      return;
    }

    const statusNode = snapshot.runKind === "plan_execution"
      ? null
      : snapshot.runKind === "planning"
        ? createPlanningActivity("正在恢复规划…")
        : createThinkingActivity("正在恢复并思考…");
    activeStream = {
      requestId: snapshot.requestId,
      sessionId: snapshot.sessionId,
      statusNode,
      renderer: null,
      activity: null,
      stepCount: 0,
      pausing: false,
      actionMode: snapshot.actionMode || "action",
      phase: snapshot.runKind || "chat",
      planId: snapshot.planId || null,
      crossTabExecution: Boolean(snapshot.crossTabExecution),
      metrics: createStreamMetrics(),
    };
    updateTaskControls();
    for (const event of snapshot.events || []) {
      await handleStreamEvent({ requestId: snapshot.requestId, ...event });
    }
    if (snapshot.paused && activeStream) {
      await handleStreamEvent({
        requestId: snapshot.requestId,
        type: "paused",
        message: "任务已暂停，返回原标签页后可以补充要求并继续",
        session_id: snapshot.sessionId,
        tab_id: snapshot.ownerTabId,
      });
    }
  } catch (error) {
    activeStream = null;
    state.busy = false;
    updateTaskControls();
    addMessage(`无法恢复导航前的任务：${error.message}`, "assistant error");
    renderSessions();
  } finally {
    resumingStream = false;
    const queued = queuedStreamEvents;
    queuedStreamEvents = [];
    for (const event of queued) await handleStreamEvent(event);
  }
}

async function finishStreamUi(errorMessage = null, noticeMessage = null, paused = false) {
  const stream = activeStream;
  if (!stream) return;
  activeStream = null;
  stream.statusNode?.remove();
  const interrupted = !paused && Boolean(errorMessage || noticeMessage);
  stream.activity?.finish(interrupted);
  if (stream.renderer) stream.renderer.finish(interrupted);
  stream.metrics.finishedAt = Date.now();
  reportPanelStreamMetric(stream, paused ? "paused" : errorMessage ? "error" : noticeMessage ? "cancelled" : "completed");
  if (errorMessage) addMessage(errorMessage, "assistant error");
  if (noticeMessage) {
    if (paused) addTaskNotice(noticeMessage);
    else addMessage(noticeMessage, "assistant pending");
  }

  try {
    await refreshSessions();
  } catch (error) {
    if (!errorMessage) addMessage(`会话用量刷新失败：${error.message}`, "assistant error");
  } finally {
    state.busy = false;
    updateTaskControls();
    renderSessions();
    prompt.focus();
    flushPendingConversationRefresh();
  }
}

async function handleStreamEvent(event) {
  const stream = activeStream;
  if (!stream || event.requestId !== stream.requestId) return;

  if (event.type === "stream_started") {
    pausedTasks.delete(stream.sessionId);
    runStates.set(stream.sessionId, {
      sessionId: stream.sessionId,
      requestId: stream.requestId,
      tabId: currentTabId,
      status: "running",
      actionMode: stream.actionMode,
      runKind: stream.phase,
      crossTabExecution: Boolean(stream.crossTabExecution),
    });
    renderSessions();
    updateTaskControls();
    return;
  }
  if (event.type === "planning_started") {
    if (!stream.statusNode) stream.statusNode = createPlanningActivity(event.message || "规划中…");
    else stream.statusNode.update?.(event.message || "规划中…");
    return;
  }
  if (event.type === "plan_ready") {
    stream.statusNode?.remove();
    stream.statusNode = null;
    state.activePlan = { ...event.plan, cross_tab_execution: Boolean(event.crossTabExecution) };
    crossTabExecutionInput.checked = Boolean(event.crossTabExecution);
    runStates.delete(stream.sessionId);
    activeStream = null;
    state.busy = false;
    clearPlanProgress();
    updateTaskControls();
    renderSessions();
    await refreshSessions().catch(() => {});
    await loadSession(stream.sessionId, false, true).catch(() => {});
    prompt.focus();
    return;
  }
  if (event.type === "plan_execution_started" || event.type === "plan_step_started" || event.type === "plan_step_completed") {
    state.activePlan = event.plan || state.activePlan;
    renderPlanProgress(state.activePlan);
    updateTaskControls();
    return;
  }
  if (event.type === "plan_synthesis_started") {
    stream.statusNode?.remove();
    stream.statusNode = createPlanningActivity(event.message || "正在整理最终结果…");
    return;
  }
  if (event.type === "plan_completed") {
    state.activePlan = event.plan || { ...state.activePlan, status: "completed" };
    clearPlanProgress();
    return;
  }
  if (event.type === "status") {
    if (!stream.renderer) {
      if (!stream.statusNode) stream.statusNode = createThinkingActivity(event.message);
      else stream.statusNode.update?.(event.message);
    }
    return;
  }
  if (event.type === "context_compaction_started") {
    stream.statusNode?.remove();
    stream.statusNode = createContextCompactionActivity(event.message || "正在压缩上下文…");
    return;
  }
  if (event.type === "context_compaction_completed") {
    stream.statusNode?.remove();
    stream.statusNode = null;
    return;
  }
  if (event.type === "answer_delta") {
    const delta = String(event.delta || "");
    if (!delta) return;
    stream.metrics.receivedBatches += 1;
    stream.metrics.receivedChars += delta.length;
    if (!stream.metrics.firstDeltaAt) stream.metrics.firstDeltaAt = Date.now();
    if (!stream.renderer) {
      stream.statusNode?.remove();
      stream.statusNode = null;
      stream.renderer = createStreamingMessage(({ at }) => {
        stream.metrics.firstPaintAt = at;
        reportPanelStreamMetric(stream, "first_paint");
      });
    }
    stream.renderer.append(delta);
    return;
  }
  if (event.type === "answer_reset") {
    stream.renderer?.discard();
    stream.renderer = null;
    stream.statusNode?.remove();
    stream.statusNode = createThinkingActivity(event.message || "正在重新检查尚未完成的任务…");
    return;
  }
  if (event.type === "action_started") {
    stream.statusNode?.remove();
    stream.statusNode = null;
    if (!stream.activity) stream.activity = createActionActivity();
    stream.activity.start(event.action);
    return;
  }
  if (event.type === "action_completed") {
    stream.stepCount += 1;
    stream.activity?.complete(event.action, event.result);
    return;
  }
  if (event.type === "completed") {
    pausedTasks.delete(stream.sessionId);
    runStates.delete(stream.sessionId);
    if (!stream.renderer && event.answer) {
      stream.statusNode?.remove();
      stream.statusNode = null;
      const answer = String(event.answer);
      stream.metrics.receivedBatches += 1;
      stream.metrics.receivedChars += answer.length;
      stream.metrics.firstDeltaAt ||= Date.now();
      stream.renderer = createStreamingMessage(({ at }) => {
        stream.metrics.firstPaintAt = at;
        reportPanelStreamMetric(stream, "first_paint");
      });
      stream.renderer.append(answer);
    }
    stream.stepCount = event.steps?.length || stream.stepCount;
    await finishStreamUi();
    return;
  }
  if (event.type === "error") {
    pausedTasks.delete(stream.sessionId);
    runStates.delete(stream.sessionId);
    if (stream.actionMode === "plan" && stream.phase === "plan_execution" && state.activePlan) {
      state.activePlan = { ...state.activePlan, status: "cancelled" };
      clearPlanProgress();
    }
    await finishStreamUi(event.message || "流式 Agent 发生错误");
    return;
  }
  if (event.type === "cancelled") {
    pausedTasks.delete(stream.sessionId);
    runStates.delete(stream.sessionId);
    if (stream.actionMode === "plan" && state.activePlan) {
      state.activePlan = { ...state.activePlan, status: "cancelled" };
      clearPlanProgress();
    }
    await finishStreamUi(null, event.message || "任务已结束");
    return;
  }
  if (event.type === "paused") {
    pausedTasks.set(stream.sessionId, {
      sessionId: stream.sessionId,
      tabId: event.tab_id ?? currentTabId,
      actionMode: stream.actionMode || selectedActionMode(),
      pauseReason: event.pause_reason || "environment",
      preserveExecutionWindow: Boolean(event.preserve_execution_window),
      crossTabExecution: Boolean(stream.crossTabExecution),
      scopeWindowId: stream.scopeWindowId != null && Number.isInteger(Number(stream.scopeWindowId))
        ? Number(stream.scopeWindowId)
        : null,
    });
    runStates.set(stream.sessionId, {
      sessionId: stream.sessionId,
      requestId: stream.requestId,
      tabId: event.tab_id ?? currentTabId,
      status: "paused",
      actionMode: stream.actionMode || selectedActionMode(),
      runKind: stream.phase || "chat",
      crossTabExecution: Boolean(stream.crossTabExecution),
      scopeWindowId: stream.scopeWindowId != null && Number.isInteger(Number(stream.scopeWindowId))
        ? Number(stream.scopeWindowId)
        : null,
    });
    if (stream.actionMode === "plan" && state.activePlan) {
      state.activePlan = { ...state.activePlan, status: "paused" };
      renderPlanProgress(state.activePlan);
    }
    renderSessions();
    await finishStreamUi(null, event.message || "任务已暂停", true);
  }
}

function pauseActiveTask() {
  if (!activeStream || activeStream.pausing) return;
  activeStream.pausing = true;
  activeStream.statusNode?.update?.("正在暂停任务…");
  connectAgentPort().postMessage({
    type: "PANEL_STREAM_PAUSE",
    requestId: activeStream.requestId,
    sessionId: activeStream.sessionId,
    tabId: currentTabId,
  });
  updateTaskControls();
}

function beginPlanStream(plan, {
  text = "",
  quotes = [],
  resumeTask = false,
  resumeStrategy = "continue",
  crossTabExecution = plan?.cross_tab_execution ?? selectedCrossTabExecution(),
} = {}) {
  const requestId = crypto.randomUUID();
  state.busy = true;
  state.activePlan = { ...plan, status: "accepted" };
  document.querySelectorAll(`.plan-review-card[data-plan-id="${CSS.escape(String(plan.id || ""))}"] .plan-review-actions button`)
    .forEach((button) => { button.disabled = true; });
  renderPlanProgress(state.activePlan);
  activeStream = {
    requestId,
    sessionId: state.activeSessionId,
    statusNode: null,
    renderer: null,
    activity: null,
    stepCount: 0,
    pausing: false,
    actionMode: "plan",
    quotes,
    phase: "plan_execution",
    planId: plan.id,
    crossTabExecution: Boolean(crossTabExecution),
    metrics: createStreamMetrics(),
  };
  runStates.set(state.activeSessionId, {
    sessionId: state.activeSessionId,
    requestId,
    tabId: currentTabId,
    status: "running",
    actionMode: "plan",
    runKind: "plan_execution",
    crossTabExecution: Boolean(crossTabExecution),
  });
  updateTaskControls();
  renderSessions();
  connectAgentPort().postMessage({
    type: "PANEL_PLAN_EXECUTE",
    requestId,
    text,
    sessionId: state.activeSessionId,
    planId: plan.id,
    actionMode: "plan",
    resumeTask,
    resumeStrategy,
    quotes,
    tabId: currentTabId,
    crossTabExecution: Boolean(crossTabExecution),
  });
}

function beginPlanRevisionStream(plan, {
  text = "",
  quotes = [],
  crossTabExecution = plan?.cross_tab_execution ?? selectedCrossTabExecution(),
} = {}) {
  const requestId = crypto.randomUUID();
  state.busy = true;
  activeStream = {
    requestId,
    sessionId: state.activeSessionId,
    statusNode: createPlanningActivity("正在根据意见重新规划…"),
    renderer: null,
    activity: null,
    stepCount: 0,
    pausing: false,
    actionMode: "plan",
    phase: "planning",
    planId: plan.id,
    crossTabExecution: Boolean(crossTabExecution),
    metrics: createStreamMetrics(),
  };
  runStates.set(state.activeSessionId, {
    sessionId: state.activeSessionId,
    requestId,
    tabId: currentTabId,
    status: "running",
    actionMode: "plan",
    runKind: "planning",
    crossTabExecution: Boolean(crossTabExecution),
  });
  updateTaskControls();
  renderSessions();
  connectAgentPort().postMessage({
    type: "PANEL_PLAN_GENERATE",
    requestId,
    text,
    sessionId: state.activeSessionId,
    actionMode: "plan",
    planId: plan.id,
    quotes,
    resumeTask: false,
    resumeStrategy: "replan",
    tabId: currentTabId,
    crossTabExecution: Boolean(crossTabExecution),
  });
}

function createPlanResumeChoice(plan, pausedTask, text, quotes) {
  const node = document.createElement("section");
  node.className = "plan-resume-choice";
  node.setAttribute("role", "group");
  node.setAttribute("aria-label", "选择计划恢复方式");

  const copy = document.createElement("p");
  copy.textContent = pausedTask?.pauseReason === "user"
    ? "你暂停了当前计划。这条补充用于重新规划，还是继续现有计划？"
    : "任务暂停期间收到了补充要求。要重新规划，还是继续现有计划？";
  const actions = document.createElement("div");
  actions.className = "plan-resume-choice-actions";
  const replan = document.createElement("button");
  replan.type = "button";
  replan.className = "plan-resume-replan";
  replan.textContent = "重新规划";
  const continuePlan = document.createElement("button");
  continuePlan.type = "button";
  continuePlan.className = "plan-resume-continue";
  continuePlan.textContent = "继续计划";
  actions.append(replan, continuePlan);
  node.append(copy, actions);
  messages.appendChild(node);
  messages.scrollTop = messages.scrollHeight;

  state.planResumeChoice = { sessionId: state.activeSessionId, planId: plan.id };
  const resolve = (strategy) => {
    if (!state.planResumeChoice || state.planResumeChoice.planId !== plan.id) return;
    state.planResumeChoice = null;
    replan.disabled = true;
    continuePlan.disabled = true;
    node.classList.add("resolved");
    node.dataset.choice = strategy;
    copy.textContent = strategy === "replan" ? "已选择重新规划" : "已选择继续当前计划";
    if (strategy === "replan") beginPlanRevisionStream(plan, {
      text,
      quotes,
      crossTabExecution: Boolean(pausedTask?.crossTabExecution),
    });
    else beginPlanStream(plan, {
      text,
      quotes,
      resumeTask: true,
      resumeStrategy: "continue",
      crossTabExecution: Boolean(pausedTask?.crossTabExecution),
    });
  };
  replan.addEventListener("click", () => resolve("replan"));
  continuePlan.addEventListener("click", () => resolve("continue"));
  updateTaskControls();
}

async function acceptPlan(plan) {
  if (
    state.busy
    || state.activeSessionId == null
    || state.activePlan?.id !== plan.id
    || Number(state.activePlan?.version) !== Number(plan.version)
    || state.activePlan?.status !== "draft"
  ) return;
  beginPlanStream(plan);
}

async function rejectPlan(plan) {
  if (
    state.busy
    || state.activeSessionId == null
    || state.activePlan?.id !== plan.id
    || Number(state.activePlan?.version) !== Number(plan.version)
    || state.activePlan?.status !== "draft"
  ) return;
  state.sessionOperation = true;
  updateTaskControls();
  try {
    const response = await sendRuntime({
      type: "UPDATE_PLAN",
      sessionId: state.activeSessionId,
      planId: plan.id,
      changes: { status: "rejected", current_step: plan.current_step || 0 },
    });
    state.activePlan = response.plan;
    clearPlanProgress();
    state.sessionOperation = false;
    await loadSession(state.activeSessionId, false, true);
  } catch (error) {
    addMessage(error.message, "assistant error");
  } finally {
    state.sessionOperation = false;
    updateTaskControls();
    renderSessions();
  }
}

async function submit() {
  if (state.planResumeChoice) return;
  const occupiedByBackgroundRun = SuperWebUIState.tabHasOtherRunningSession(
    runStates,
    currentTabId,
    state.activeSessionId,
  );
  if (occupiedByBackgroundRun) return;
  const pausedElsewhere = pausedTasks.get(state.activeSessionId);
  if (!state.busy && pausedElsewhere && pausedElsewhere.tabId !== currentTabId) {
    try {
      await sendRuntime({ type: "ACTIVATE_TAB", tabId: pausedElsewhere.tabId });
    } catch (error) {
      addMessage(error.message, "assistant error");
    }
    return;
  }
  const text = prompt.value.trim();
  const pausedTask = pausedTasks.get(state.activeSessionId);
  const resumeTask = Boolean(pausedTask && pausedTask.tabId === currentTabId);
  const reviewingPlan = state.activePlan?.status === "draft";
  const actionMode = reviewingPlan ? "plan" : (resumeTask ? pausedTask.actionMode : selectedActionMode());
  const crossTabExecution = actionMode !== "ask" && Boolean(
    resumeTask ? pausedTask.crossTabExecution : selectedCrossTabExecution(),
  );
  const hasSupplement = Boolean(text || selectedQuotes.length);
  const manualResumeNeedsSupplement = Boolean(resumeTask && pausedTask.pauseReason === "user");
  if (
    (!hasSupplement && !resumeTask)
    || (!hasSupplement && reviewingPlan)
    || (!hasSupplement && manualResumeNeedsSupplement)
    || state.busy
  ) return;
  const startedFromHome = state.activeSessionId === null;
  const quotesForMessage = selectedQuotes.map((quote) => ({ ...quote }));

  if (
    actionMode === "plan"
    && resumeTask
    && hasSupplement
    && state.activePlan
    && ["paused", "running", "accepted"].includes(state.activePlan.status)
  ) {
    setPromptValue("");
    messages.querySelector(".empty-state")?.remove();
    addUserMessage(text || "补充网页引用", quotesForMessage);
    createPlanResumeChoice(state.activePlan, pausedTask, text, quotesForMessage);
    applyQuoteState([]);
    void sendRuntime({ type: "CLEAR_SELECTION_QUOTES" })
      .then((response) => applyQuoteState(response.quotes || []))
      .catch(() => {});
    return;
  }

  state.busy = true;
  updateTaskControls();
  renderSessions();
  let targetSessionId = state.activeSessionId;

  try {
    if (!targetSessionId) targetSessionId = await createSessionForFirstMessage();
    setPromptValue("");
    if (startedFromHome) messages.replaceChildren();
    else messages.querySelector(".empty-state")?.remove();

    if (actionMode === "plan" && resumeTask && state.activePlan && ["paused", "running", "accepted"].includes(state.activePlan.status)) {
      beginPlanStream(state.activePlan, {
        text,
        quotes: quotesForMessage,
        resumeTask: true,
        resumeStrategy: "continue",
        crossTabExecution,
      });
      applyQuoteState([]);
      void sendRuntime({ type: "CLEAR_SELECTION_QUOTES" }).then((response) => applyQuoteState(response.quotes || [])).catch(() => {});
      return;
    }

    addUserMessage(text || (quotesForMessage.length ? "补充网页引用" : "继续任务"), quotesForMessage);
    const planning = actionMode === "plan";
    const statusNode = planning
      ? createPlanningActivity(reviewingPlan ? "正在根据意见重新规划…" : "规划中…")
      : createThinkingActivity(resumeTask ? "正在继续并思考…" : "正在思考…");
    const requestId = crypto.randomUUID();
    activeStream = {
      requestId,
      sessionId: targetSessionId,
      statusNode,
      renderer: null,
      activity: null,
      stepCount: 0,
      pausing: false,
      actionMode,
      phase: planning ? "planning" : "chat",
      planId: reviewingPlan ? state.activePlan.id : null,
      crossTabExecution,
      metrics: createStreamMetrics(),
    };
    runStates.set(targetSessionId, {
      sessionId: targetSessionId,
      requestId,
      tabId: currentTabId,
      status: "running",
      actionMode,
      runKind: planning ? "planning" : "chat",
      crossTabExecution,
    });
    updateTaskControls();
    connectAgentPort().postMessage({
      type: planning ? "PANEL_PLAN_GENERATE" : "PANEL_CHAT_STREAM",
      requestId,
      text,
      sessionId: targetSessionId,
      actionMode,
      planId: reviewingPlan ? state.activePlan.id : null,
      quotes: quotesForMessage,
      resumeTask,
      tabId: currentTabId,
      crossTabExecution,
    });
    applyQuoteState([]);
    void sendRuntime({ type: "CLEAR_SELECTION_QUOTES" }).then((response) => {
      applyQuoteState(response.quotes || []);
    }).catch(() => {});
  } catch (error) {
    activeStream?.statusNode?.remove();
    activeStream = null;
    if (!targetSessionId || state.activeSessionId === targetSessionId) addMessage(error.message, "assistant error");
    state.busy = false;
    updateTaskControls();
    renderSessions();
    prompt.focus();
  }
}

async function initialize() {
  try {
    await loadPanelPreferences();
    await refreshSessions();
    const response = await sendRuntime({ type: "GET_UI_STATE", tabId: currentTabId });
    const uiState = response.uiState || {};
    sharedTaskPreferences = SuperWebUIState.normalizeTaskPreferences(uiState.taskPreferences);
    applyIndependentGeometry(uiState.independentGeometry);
    for (const scroll of Object.values(uiState.conversationScrolls || {})) rememberConversationScroll(scroll);
    applyQuoteState(uiState.quotes || []);
    applyPausedTaskState(uiState.pausedTasks || []);
    const activeSession = state.sessions.find((session) => session.id === uiState.activeSessionId);
    if (activeSession) await loadSession(activeSession.id, false);
    else showWelcomeHome(false);
  } catch (error) {
    leaveWelcomeHome();
    currentSessionTitle.textContent = "连接失败";
    currentSessionUrl.textContent = "请确认 Python 后端已启动";
    tokenUsage.textContent = "不可用";
    globalTokenUsage.textContent = "token消耗不可用";
    addMessage(error.message, "assistant error");
  }
  connectAgentPort();
}

chrome.runtime.onMessage.addListener((message) => {
  if (message.type === "UI_ACTIVE_TAB_CHANGED") {
    if (Number(message.tabId) === currentTabId) {
      restoreActiveConversationScroll();
      requestConversationRefresh();
    }
    return;
  }
  if (message.type === "UI_PAUSED_TASKS_CHANGED") {
    applyPausedTaskState(message.pausedTasks || []);
    return;
  }
  if (message.type === "UI_RUN_STATES_CHANGED") {
    applyRunStates(message.runs || []);
    return;
  }
  if (message.type === "UI_TASK_PREFERENCES_CHANGED") {
    if ((message.tabIds || []).map(Number).includes(currentTabId)) {
      applySharedTaskPreferences(message.preferences);
    }
    return;
  }
  if (message.type === "UI_QUOTES_CHANGED") {
    applyQuoteState(message.quotes || []);
    prompt.focus();
    return;
  }
  if (message.type === "UI_CONVERSATION_SCROLL_CHANGED") {
    if (message.scroll?.sourceId === panelInstanceId) return;
    applyConversationScroll(message.scroll);
    return;
  }
  if (message.type === "UI_SESSION_DATA_CHANGED") {
    if (message.deleted) conversationScrolls.delete(message.sessionId);
    if (message.deleted && message.sessionId === state.activeSessionId && !state.busy && !state.sessionOperation) {
      showWelcomeHome(false);
    }
    requestSessionDataRefresh(message.sessionId, !message.deleted);
    return;
  }
  if (message.type !== "UI_SESSION_CHANGED" || state.sessionOperation) return;
  if ((message.sessionId || null) === state.activeSessionId) return;
  applyingSharedSession = true;
  const update = message.sessionId ? loadSession(message.sessionId, false) : Promise.resolve(showWelcomeHome(false));
  Promise.resolve(update).finally(() => {
    applyingSharedSession = false;
  });
});

form.addEventListener("submit", (event) => {
  event.preventDefault();
  if (state.busy) pauseActiveTask();
  else submit();
});

prompt.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    submit();
  }
});
prompt.addEventListener("input", resizePrompt);
requestAnimationFrame(resizePrompt);

document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    sendPendingConversationScroll();
    return;
  }
  restoreActiveConversationScroll();
  if (welcomeTypedNode?.isConnected && state.activeSessionId === null) startWelcomeTypewriter(welcomeTypedNode);
});

messages.addEventListener("scroll", scheduleConversationScrollSync, { passive: true });

newSessionButton.addEventListener("click", () => {
  setPromptValue("");
  showWelcomeHome(true);
});
sessionSelectToggle.addEventListener("click", () => setSessionSelectionMode(true));
sessionSelectCancel.addEventListener("click", () => setSessionSelectionMode(false));
sessionSelectAll.addEventListener("click", () => {
  const selectableSessions = state.sessions.filter((session) => sessionTaskStatus(session.id) !== "running");
  const allSelected = selectableSessions.length > 0 && state.selectedSessionIds.size === selectableSessions.length;
  state.selectedSessionIds = allSelected
    ? new Set()
    : new Set(selectableSessions.map((session) => session.id));
  renderSessions();
});
sessionBatchDelete.addEventListener("click", () => deleteSelectedSessions());
advancedToggle.addEventListener("click", () => {
  const opening = advancedPopover.hidden;
  advancedPopover.hidden = !opening;
  advancedToggle.setAttribute("aria-expanded", String(opening));
  if (opening) {
    actionModeInputs.find((input) => input.checked && !input.disabled)?.focus();
  }
});
for (const input of actionModeInputs) {
  input.addEventListener("change", () => {
    if (selectedActionMode() === "ask") crossTabExecutionInput.checked = false;
    else if (sharedTaskPreferences.actionMode === "ask") crossTabExecutionInput.checked = true;
    publishTaskPreferences();
  });
}
crossTabExecutionInput.addEventListener("change", publishTaskPreferences);

let sidebarResizeState = null;
sidebarResizer.title = "拖动调整会话目录宽度，双击恢复默认";
sidebarResizer.addEventListener("pointerdown", (event) => {
  if (event.button !== 0) return;
  sidebarResizeState = {
    pointerId: event.pointerId,
    startX: event.clientX,
    startWidth: resolvedSidebarWidth(),
  };
  sidebarResizer.classList.add("dragging");
  sidebarResizer.setPointerCapture(event.pointerId);
  event.preventDefault();
});
sidebarResizer.addEventListener("pointermove", (event) => {
  if (!sidebarResizeState || sidebarResizeState.pointerId !== event.pointerId) return;
  state.sidebarWidth = applySidebarWidth(sidebarResizeState.startWidth + event.clientX - sidebarResizeState.startX);
});
function stopSidebarResize(event) {
  if (!sidebarResizeState || sidebarResizeState.pointerId !== event.pointerId) return;
  sidebarResizeState = null;
  sidebarResizer.classList.remove("dragging");
  if (sidebarResizer.hasPointerCapture(event.pointerId)) sidebarResizer.releasePointerCapture(event.pointerId);
  applySidebarWidth(state.sidebarWidth, true);
}
sidebarResizer.addEventListener("pointerup", stopSidebarResize);
sidebarResizer.addEventListener("pointercancel", stopSidebarResize);
sidebarResizer.addEventListener("dblclick", () => applySidebarWidth(DEFAULT_SIDEBAR_WIDTH, true));
sidebarResizer.addEventListener("keydown", (event) => {
  if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
  const direction = event.key === "ArrowLeft" ? -1 : 1;
  applySidebarWidth(resolvedSidebarWidth() + direction * (event.shiftKey ? 32 : 12), true);
  event.preventDefault();
});
window.addEventListener("resize", () => {
  applySidebarWidth(state.sidebarWidth);
  resizePrompt();
});
chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== "local") return;
  if (changes[PROMPT_EXAMPLES_KEY]) {
    const nextExamples = normalizedPromptExamples(changes[PROMPT_EXAMPLES_KEY].newValue);
    const examplesChanged = JSON.stringify(nextExamples) !== JSON.stringify(state.promptExamples);
    state.promptExamples = nextExamples;
    if (examplesChanged && state.activeSessionId === null && !state.busy) showWelcomeHome(false);
  }
  if (changes[SIDEBAR_WIDTH_KEY]) {
    state.sidebarWidth = Number(changes[SIDEBAR_WIDTH_KEY].newValue) || DEFAULT_SIDEBAR_WIDTH;
    applySidebarWidth(state.sidebarWidth);
  }
});
document.addEventListener("click", closeSessionMenus);
document.addEventListener("click", (event) => {
  if (!advancedPopover.hidden && !event.composedPath().includes(document.querySelector(".advanced-control"))) {
    closeAdvancedPopover();
  }
});
confirmCancel.addEventListener("click", () => closeDeleteConfirmation(false));
confirmDelete.addEventListener("click", () => closeDeleteConfirmation(true));
confirmOverlay.addEventListener("click", (event) => {
  if (event.target === confirmOverlay) closeDeleteConfirmation(false);
});
renameCancel.addEventListener("click", () => closeRenameDialog(null));
renameForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const value = renameInput.value.replace(/\s+/g, " ").trim();
  if (!value) {
    renameInput.focus();
    return;
  }
  closeRenameDialog(value);
});
renameOverlay.addEventListener("click", (event) => {
  if (event.target === renameOverlay) closeRenameDialog(null);
});
document.addEventListener("keydown", (event) => {
  const confirmationWasOpen = !confirmOverlay.hidden;
  const renameWasOpen = !renameOverlay.hidden;
  if (event.key === "Escape" && !confirmOverlay.hidden) closeDeleteConfirmation(false);
  if (event.key === "Escape" && !renameOverlay.hidden) closeRenameDialog(null);
  if (event.key === "Escape" && state.sessionSelectionMode && !confirmationWasOpen && !renameWasOpen && advancedPopover.hidden) {
    setSessionSelectionMode(false);
    sessionSelectToggle.focus();
  }
  if (event.key === "Escape" && !advancedPopover.hidden) {
    closeAdvancedPopover();
    advancedToggle.focus();
  }
});

document.getElementById("close").addEventListener("click", () => {
  parent.postMessage({ type: "SUPERWEB_CLOSE_PANEL_REQUEST" }, "*");
  try {
    chrome.runtime.sendMessage({
      type: "CLOSE_PANEL",
      tabId: currentTabId,
    }).catch(() => {});
  } catch {
    // The content script closes the panel locally when the runtime is unavailable.
  }
});

document.getElementById("settings").addEventListener("click", () => {
  chrome.runtime.sendMessage({ type: "OPEN_SETTINGS" });
});

independentPositionButton.addEventListener("click", async () => {
  independentPositionButton.disabled = true;
  try {
    const response = await sendRuntime({
      type: "TOGGLE_INDEPENDENT_GEOMETRY",
      tabId: currentTabId,
    });
    applyIndependentGeometry(response.independent);
  } catch (error) {
    addMessage(`无法切换独立位置：${error.message}`, "assistant error");
  } finally {
    independentPositionButton.disabled = false;
    applyIndependentGeometry(independentGeometry);
  }
});

initialize();
