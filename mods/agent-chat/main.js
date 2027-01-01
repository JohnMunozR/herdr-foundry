// Native GPUI Agent Chat View for Herdr Goddard (Claude Code & Antigravity CLI first-class, generic fallback).
import { View, div, svg, image, PathBuilder } from "gpui-kit";
import {
  v_flex,
  h_flex,
  TextareaState,
  Textarea,
  InputState,
  Input,
  Scrollbar,
  ScrollHandle,
  TextView,
} from "gpui-base";
import {
  spaces,
  panes,
  terminals,
  agents,
  terminalRows,
  exec,
  hc,
  run,
  nextCommand,
  watchFolder,
  shared,
  setShared,
  props,
  theme,
  settings,
  layout,
  layoutOptions,
  home,
  appHome,
  pickFiles,
  notify,
  openOverlay,
  window,
  checking,
} from "herdr";
import * as fs from "fs/promises";
import {
  CHAT_BODY_LINE_HEIGHT_MULT,
  CHAT_COLUMN_MAX_WIDTH,
  CHAT_COLUMN_MIN_PAD,
  CHAT_VIEW_KEY,
  DEFAULT_INITIAL_WINDOW,
  DEFAULT_SEND_ACTIONS,
  EFFORT_OPTIONS,
  LOADING_INDICATOR_DELAY_MS,
  MODEL_POPOVER_MAIN_WIDTH,
  MODEL_SUBMENU_CLOSE_DELAY_MS,
  MODEL_SUBMENU_WIDTHS,
  MODE_OPTIONS,
  basenameOf,
  buildChatDraftKey,
  buildEffortSwitchCommand,
  buildFencedCodeMarkdown,
  buildModeSwitchCommand,
  buildModelDropdownEntries,
  buildModelSwitchCommand,
  buildPieWedgePoints,
  buildScopedTextViewId,
  canArmMascotEmptyReady,
  canAutoFlushQueuedMessage,
  clampSelectionRange,
  composeActionMessage,
  computeBreathingDotFrame,
  computeCheckpointPopoverTop,
  computeComposerHeight,
  computeEffectiveColumnWidth,
  computeIsNearBottom,
  computeModelPopoverLayout,
  computePasteCaretTarget,
  computePromptCheckpoints,
  computeQuotaSeverity,
  computeRowEnterMotion,
  computeStableVisibleWindowStart,
  computeTableColumnLayout,
  computeTextShimmerColors,
  createChatActivityStore,
  createChatDraftStore,
  createChatTranscriptCache,
  createMessageQueueStore,
  createOptimisticUserMessage,
  createSeenMarkerTracker,
  createTranscriptRefreshGate,
  describeWorkingActivity,
  ROW_ENTER_DURATION_MS,
  detectAgentKind,
  detectModelProviderKind,
  detectModelSwitchRejection,
  detectUnexpectedScrollTopReset,
  escapePlainTextForMarkdown,
  extractAddressFromChatKey,
  extractFirstPromptFromTranscriptHead,
  extractMarkdownLinks,
  extractModelFromTerminalLines,
  extractSlashCommandTerminalOutput,
  filterSlashCommands,
  findMatchingCatalogModel,
  formatMessageWithAttachments,
  formatEffortLabel,
  formatQueuedMessagePreview,
  formatQuotaBucketShortLabel,
  formatRelativeAge,
  formatSubagentUsage,
  formatTokenCount,
  getModeOption,
  getModelPresetsForAgent,
  groupChatItems,
  groupModelsByFamily,
  groupQuotaBuckets,
  isSlashCommandMessage,
  isToggleChatViewCommand,
  mergeModelCatalog,
  normalizeAttachedPaths,
  normalizeSendActions,
  summarizeQuotaButton,
  parseAgyModelsOutput,
  parseAgyUsageJson,
  parseAgyUsageOutput,
  parseClaudeAdditionalModels,
  parseClaudeModelCatalog,
  parseClaudeUsageOutput,
  parseClipboardFileUris,
  parseCodexModelsCache,
  parseCodexUsageOutput,
  parseMcpServersFromConfig,
  parseNonNegativeInt,
  parseOpenCodeModelsOutput,
  parsePiModelsOutput,
  parseProviderQuotaOutput,
  parseTomlStringValue,
  planSeenLabelUpdate,
  reconcileOptimisticMessages,
  removeAttachedPath,
  resolveActiveModelState,
  resolveEmptyViewportState,
  resolveMainStackTarget,
  resolveModelTriggerAnchor,
  segmentChatMarkdown,
  shouldAutoFocusComposer,
  shouldAutoScrollOnTranscriptUpdate,
  shouldCloseModelSubmenu,
  shouldDeferQueueAutoFlush,
  shouldFollowDispatchedReply,
  shouldIgnoreTransientEmptyTranscriptRead,
  shouldMarkAgentSeen,
  shouldQueueComposerMessage,
  shouldShowJumpToLatest,
  splitModelAndEffort,
  stripSubmitNewline,
  summarizeContextWindow,
  summarizeSessionUsage,
  toggleTabChatMode,
} from "./chat-logic.js";
import {
  encodeClaudeProjectDir,
  extractProcessPidsFromHcGet,
  planSessionLocateTransition,
  resolveAgySessionFile,
  resolveClaudeSessionFile,
} from "./session-locator.js";
import {
  MAX_FULL_READ_FALLBACK_BYTES,
  MAX_TRANSCRIPT_READ_BYTES,
  buildWindowsTailReadScript,
  createParserState,
  feedTranscriptChunk,
  parseFallbackTerminalText,
  planTranscriptRead,
} from "./transcript-parser.js";
import { parseBlockedCard } from "./card-parser.js";
import { classifyMarkdownLink } from "./markdown-view-logic.js";
import { computeDropdownMetrics } from "./dropdown-logic.js";
import { createModLogger, renderErrorFallbackCard } from "./diagnostics.js";
import {
  RADIUS_XS,
  RADIUS_SM,
  RADIUS_MD,
  resolveEditorialPalette,
  resolveEditorialFonts,
  renderHardwareLed,
  renderEditorialSectionLabel,
  renderSourceCard,
  renderCitationPill,
  MASCOT_FRAME_MS,
  MASCOT_CELEBRATE_MS,
  MASCOT_DOCK_DURATION_MS,
  createGoddardMascotRig,
  stepGoddardMascotRig,
  computeMascotDockFlight,
  stepMascotDockPresence,
  computeMascotDockPresenceStyle,
  renderEditorialEmptyState,
  renderGoddardMascot,
  resolveNewSessionMascotState,
  resolveDockedMascotState,
  extractSourceCardsFromTools,
  withHexAlpha,
} from "./editorial-ui.js";

const ICON = {
  chat: "mods/agent-chat/icons/chat.svg",
  terminal: "mods/agent-chat/icons/terminal.svg",
  send: "mods/agent-chat/icons/send.svg",
  stop: "mods/agent-chat/icons/stop.svg",
  chevDown: "mods/agent-chat/icons/chevron-down.svg",
  chevRight: "mods/agent-chat/icons/chevron-right.svg",
  file: "mods/agent-chat/icons/file.svg",
  edit: "mods/agent-chat/icons/edit.svg",
  search: "mods/agent-chat/icons/search.svg",
  tool: "mods/agent-chat/icons/tool.svg",
  arrowDown: "mods/agent-chat/icons/arrow-down.svg",
  copy: "mods/agent-chat/icons/copy.svg",
  spinner: "mods/agent-chat/icons/spinner.svg",
  plus: "mods/agent-chat/icons/plus.svg",
  paperclip: "mods/agent-chat/icons/paperclip.svg",
  close: "mods/agent-chat/icons/close.svg",
  usage: "mods/agent-chat/icons/usage.svg",
  pieChart: "mods/agent-chat/icons/pie-chart.svg",
  settings: "mods/agent-chat/icons/settings.svg",
  refresh: "mods/agent-chat/icons/refresh.svg",
  providerClaude: "mods/agent-chat/icons/provider-claude.svg",
  providerAgy: "mods/agent-chat/icons/provider-agy.svg",
  providerGemini: "mods/agent-chat/icons/provider-gemini.svg",
  providerOpenai: "mods/agent-chat/icons/provider-openai.svg",
  providerGeneric: "mods/agent-chat/icons/provider-generic.svg",
};

function providerIconForKind(kind) {
  switch (kind) {
    case "claude":
      return ICON.providerClaude;
    case "agy":
      return ICON.providerAgy;
    case "gemini":
      return ICON.providerGemini;
    case "codex":
      return ICON.providerOpenai;
    default:
      return ICON.providerGeneric;
  }
}

function renderProviderIcon(agent, terminal, providerKind, size, color) {
  const program = agent?.program?.icon
    ? agent.program
    : (terminal?.program?.icon ? terminal.program : null);
  if (program?.icon) {
    return program.tint
      ? svg(program.icon).size(size).flex_none().text_color(color)
      : image(program.icon).w(size).h(size).flex_none();
  }
  return svg(providerIconForKind(providerKind)).size(size).flex_none().text_color(color);
}

const CONTEXT_PIE_PATH_CACHE = new Map();
const MAX_CONTEXT_PIE_CACHE = 96;

function getContextPiePath(pct) {
  const key = Math.max(4, Math.min(99, Math.round(Number(pct) || 0)));
  if (CONTEXT_PIE_PATH_CACHE.has(key)) {
    return CONTEXT_PIE_PATH_CACHE.get(key);
  }
  const pts = buildPieWedgePoints(key, 12, 6);
  if (pts.length < 3) return null;
  const built = PathBuilder.fill().add_polygon(pts, true).build();
  if (CONTEXT_PIE_PATH_CACHE.size >= MAX_CONTEXT_PIE_CACHE) {
    const oldest = CONTEXT_PIE_PATH_CACHE.keys().next().value;
    if (oldest !== undefined) CONTEXT_PIE_PATH_CACHE.delete(oldest);
  }
  CONTEXT_PIE_PATH_CACHE.set(key, built);
  return built;
}

function renderContextPie(usedPct, hasData, p) {
  const numPct = Math.max(0, Math.min(100, Math.round(Number(usedPct) || 0)));
  const fillColor = numPct >= 85
    ? p.faultRed
    : numPct >= 65
      ? p.faultRedInk
      : p.instrumentGreen;

  if (!hasData || numPct <= 0) {
    return div()
      .w(12)
      .h(12)
      .flex_none()
      .rounded_full()
      .bg(p.recessed)
      .border_1()
      .border_color(p.lineStrong);
  }
  if (numPct >= 100) {
    return div()
      .w(12)
      .h(12)
      .flex_none()
      .rounded_full()
      .bg(fillColor);
  }
  const paintPath = globalThis.window?.paint_path;
  if (typeof paintPath === "function") {
    const piePath = getContextPiePath(numPct);
    if (piePath) {
      return div()
        .w(12)
        .h(12)
        .flex_none()
        .relative()
        .rounded_full()
        .bg(p.recessed)
        .overflow_hidden()
        .child(paintPath(piePath, fillColor).absolute().inset_0());
    }
  }
  return svg(ICON.pieChart).size(12).flex_none().text_color(fillColor);
}

const WATCH_DEBOUNCE_MS = 120;
const WORKING_POLL_MS = 750;
const IDLE_POLL_MS = 2500;
const RELOCATE_COOLDOWN_MS = 12000;

function findLayoutNode(node, id) {
  if (!node || typeof node !== "object") return null;
  if (node.id === id) return node;
  for (const c of node.children ?? []) {
    const hit = findLayoutNode(c, id);
    if (hit) return hit;
  }
  return null;
}

function isMainChatVisible() {
  try {
    const stack = findLayoutNode(layout(), "main-stack");
    if (!stack) return true;
    return stack.active === "main-chat";
  } catch {
    return true;
  }
}

function safeSharedObj(key) {
  try {
    const v = shared(key);
    return v && typeof v === "object" && !Array.isArray(v) ? v : {};
  } catch {
    return {};
  }
}

function safeWindowState() {
  try {
    return typeof window === "function" ? window() : null;
  } catch {
    return null;
  }
}

function safeIsChecking() {
  try {
    return typeof checking === "function" ? Boolean(checking()) : false;
  } catch {
    return false;
  }
}

const MAX_SHARED_AGENT_SESSIONS = 24;

function publishAgentSessionPath(address, sessionPath, sessionId = "", cwd = "") {
  if (!address || !sessionPath) return;
  try {
    const prev = safeSharedObj("goddard.agentSessions");
    const existing = prev[address];
    if (existing && existing.path === sessionPath && (!cwd || existing.cwd === cwd)) return;
    const next = { ...prev };
    next[address] = {
      path: String(sessionPath),
      ...(sessionId ? { sessionId: String(sessionId) } : {}),
      ...(cwd ? { cwd: String(cwd) } : {}),
      ts: Date.now(),
    };
    const keys = Object.keys(next);
    if (keys.length > MAX_SHARED_AGENT_SESSIONS) {
      keys
        .sort((a, b) => (Number(next[a]?.ts) || 0) - (Number(next[b]?.ts) || 0))
        .slice(0, keys.length - MAX_SHARED_AGENT_SESSIONS)
        .forEach((k) => { delete next[k]; });
    }
    setShared("goddard.agentSessions", next);
  } catch {
    // ignore shared bus errors
  }
}

function clearAgentSessionPath(address) {
  if (!address) return;
  try {
    const prev = safeSharedObj("goddard.agentSessions");
    if (!(address in prev)) return;
    const next = { ...prev };
    delete next[address];
    setShared("goddard.agentSessions", next);
  } catch {
    // ignore shared bus errors
  }
}

function dirnameOf(p) {
  const s = String(p || "").replace(/\\/g, "/");
  const idx = s.lastIndexOf("/");
  return idx > 0 ? s.slice(0, idx) : "";
}

function toolCategoryIcon(category) {
  if (category === "edit") return ICON.edit;
  if (category === "file") return ICON.file;
  if (category === "terminal") return ICON.terminal;
  if (category === "search") return ICON.search;
  return ICON.tool;
}

export default class AgentChat extends View {
  init(_props, cx) {
    this.logger = createModLogger("agent-chat");
    this.scrollHandle = ScrollHandle.new();
    this.composer = TextareaState.new({
      placeholder: "Type a prompt...",
      rows: 1,
    });
    this.composer.set_soft_wrap?.(true);
    this.composer.set_auto_grow?.(1, 3);
    this.typed = ["", ""];
    this.composerHasText = false;
    this.draftStore = createChatDraftStore();
    this.composerDraftKey = null;
    this.restoringComposer = false;
    this.lastComposerCaret = 0;
    this.pasteCaretTask = null;
    this.lastComposerPasteKeyAt = 0;
    this.lastComposerUndoRedoAt = 0;
    this.composer.on("change", (_e, cx) => {
      if (this.restoringComposer) return;
      if (!this.composerDraftKey && this.activeAgentKey) {
        this.composerDraftKey = this.activeAgentKey;
      }
      const v = this.composer?.value?.() ?? "";
      // Fast-path file:// URI check without splitting on every keystroke
      if (v.includes("file://")) {
        const lines = v.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
        if (lines.length > 0 && lines.every((l) => /^file:\/\//i.test(l))) {
          try { this.pasteCaretTask?.cancel(); } catch {}
          this.pasteCaretTask = null;
          const uris = parseClipboardFileUris(v);
          if (uris.length > 0) {
            this.addAttachedFiles(uris, cx);
            const preserved = this.typed[1] || "";
            this.setComposerValueSilently(preserved);
            this.lastComposerCaret = preserved.length;
            this.composerHasText = Boolean(preserved.trim());
            this.syncSlashState();
            this.saveCurrentComposerDraft();
            cx.notify();
            return;
          }
        }
      }
      const prevVal = this.typed[1] || "";
      const curRange = this.readComposerSelection(v.length);
      const now = Date.now();
      const isPasteShortcut = (now - (this.lastComposerPasteKeyAt || 0)) <= 500;
      const isUndoRedo = (now - (this.lastComposerUndoRedoAt || 0)) <= 500;
      const pasteCaret = computePasteCaretTarget({
        prevText: prevVal,
        nextText: v,
        selectedRange: curRange,
        prevCaret: this.lastComposerCaret,
        isPasteShortcut,
        isUndoRedo,
      });

      if (v !== this.typed[1]) this.typed = [this.typed[1], v];
      try { this.pasteCaretTask?.cancel(); } catch {}
      this.pasteCaretTask = null;

      let caretAdjusted = false;
      if (pasteCaret) {
        try {
          this.composer?.set_selected_range?.({
            start: pasteCaret.targetOffset,
            end: pasteCaret.targetOffset,
          });
        } catch {}
        this.lastComposerCaret = pasteCaret.targetOffset;
        this.lastComposerPasteKeyAt = 0;
        caretAdjusted = true;
        if (typeof cx?.timer?.after === "function") {
          const expectedValue = v;
          const { targetOffset, stuckOffset } = pasteCaret;
          this.pasteCaretTask = cx.timer.after(0, (c) => {
            this.pasteCaretTask = null;
            if (this.closed || this.restoringComposer) return;
            const liveVal = this.composer?.value?.() ?? "";
            if (liveVal !== expectedValue) return;
            const liveRange = this.readComposerSelection(liveVal.length);
            if (liveRange && liveRange.start === stuckOffset && liveRange.end === stuckOffset) {
              try {
                this.composer?.set_selected_range?.({ start: targetOffset, end: targetOffset });
              } catch {}
              this.lastComposerCaret = targetOffset;
              this.saveCurrentComposerDraft();
              c.notify();
            }
          });
        }
      } else if (curRange) {
        this.lastComposerCaret = curRange.end;
      }

      const prevSlashOpen = this.slashOpen;
      const prevSlashQuery = this.slashQuery;
      const prevHasText = this.composerHasText;
      this.composerHasText = Boolean(v.trim());
      this.syncSlashState();
      this.saveCurrentComposerDraft();
      // Textarea renders typing/Backspace natively in Rust; only re-render the parent
      // AgentChat view when Send-button state, slash-command menu, or adjusted caret changes.
      if (
        caretAdjusted ||
        this.composerHasText !== prevHasText ||
        this.slashOpen !== prevSlashOpen ||
        this.slashQuery !== prevSlashQuery
      ) {
        cx.notify();
      }
    });
    this.composer.on("submit", (e, cx) => {
      if (e?.shift) return;
      cx.spawn((cx) => this.sendComposerMessage(cx, { fromSubmit: true }));
    });
    this.composer.on("paste_other", (_e, cx) => {
      cx.spawn((spawnCx) => this.handleComposerPasteOther(spawnCx));
    });

    this.attachedFiles = [];

    this.activeAgentKey = null;
    this.activeAgent = null;
    this.activeTabId = null;
    this.activeSpaceFolder = "";
    this.activeSpaceMachine = null;

    this.sessionPath = null;
    this.sessionId = null;
    this.sessionPid = null;
    this.activeAgentApp = null;
    this.sessionSource = null;
    this.lastLocateAt = 0;
    this.parserState = null;
    this.groupedItems = [];
    this.visibleRows = [];
    this.preparedRowCache = new WeakMap();
    this.activeSelectionText = "";
    this._onTextViewLinkClick = (url, linkCx) => this.handleMarkdownLinkClick(url, linkCx);
    this._onTextViewSelectionChange = (sel) => {
      this.activeSelectionText = sel?.text || "";
    };
    this.visibleLimit = DEFAULT_INITIAL_WINDOW;
    this.contentWidth = 720;
    this.scrollCheckTask = null;
    this.lastWheelUpAt = 0;
    this.isWindows = false;
    try {
      this.isWindows = typeof window === "function" && window()?.platform === "windows";
    } catch {}

    this.expandedIds = new Set();
    this.allToolsExpanded = false;
    this.blockedCard = null;
    this.submittingOptionIndex = null;
    this.slashOutputs = [];
    this.slashCaptureTasks = [];
    this.activeQuickMenu = null; // null | "model" | "usage" | "resume" | "send-actions"
    this.sendActionsScrollHandle = ScrollHandle.new();
    this.composerShellHeight = 108;
    if (!this.isCheckMode && cx?.spawn) {
      cx.spawn(async (spawnCx) => {
        try {
          const cur = safeSharedObj("goddard.layoutSettings");
          if (Array.isArray(cur.sendActions)) return;
          const raw = await fs.readFile(`${appHome()}/goddard/layout-settings.json`, "utf8").catch(() => null);
          if (!raw) return;
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
            setShared("goddard.layoutSettings", { ...parsed, ...safeSharedObj("goddard.layoutSettings") });
            spawnCx.notify();
          }
        } catch {}
      });
    }
    this.recentSessions = [];
    this.loadingSessions = false;
    this.modelScrollHandle = ScrollHandle.new();
    this.modelFilterQuery = "";
    this.modelFilterInput = InputState.new({ placeholder: "Filter models…" });
    this.modelFilterInput.on("change", (_e, c) => {
      this.modelFilterQuery = this.modelFilterInput?.value?.() ?? "";
      c.notify();
    });
    this.modelFilterInput.on("focus", () => {
      this.modelFilterFocused = true;
      this.cancelModelSubmenuCloseTask();
    });
    this.modelFilterInput.on("blur", (_e, c) => {
      this.modelFilterFocused = false;
      if (
        shouldCloseModelSubmenu({
          activeQuickMenu: this.activeQuickMenu,
          modelSubmenu: this.modelSubmenu,
          hoveredRow: this.modelHoveredRow,
          submenuHovered: this.modelSubmenuHovered,
          filterFocused: false,
        })
      ) {
        this.scheduleModelSubmenuClose(c);
      }
    });
    this.modelCatalogCache = new Map();
    this.modelCatalogInFlight = new Set();
    this.selectedModelByChat = new Map();
    this.terminalModelByChat = new Map();
    this.terminalModelProbeAt = new Map();
    this.modelConfirmTasks = [];
    this.loadingModels = false;
    this.modelSubmenu = null; // null | "model" | "effort" | "mode" | "mcp"
    this.modelHoveredRow = null;
    this.modelSubmenuHovered = false;
    this.modelFilterFocused = false;
    this.modelSubmenuCloseTask = null;
    this.rootBounds = null;
    this.composerShellBounds = null;
    this.modelTriggerBounds = null;
    this.modelTriggerAnchor = null;
    this.selectedEffortByChat = new Map();
    this.selectedModeByChat = new Map();
    this.mcpServersCache = new Map();
    this.loadingMcp = false;
    this.mcpScrollHandle = ScrollHandle.new();
    this.accountQuota = [];
    this.accountQuotaCache = new Map();
    this.accountQuotaInFlight = new Set();
    this.loadingQuota = false;
    this.slashOpen = false;
    this.slashQuery = "";
    this.slashIndex = 0;
    this.chatActivity = createChatActivityStore({ maxChats: 24 });
    this.workingPulse = 0;
    this.breathPhase = 0;
    this.mascotRig = createGoddardMascotRig("idle", Date.now());
    this.wasAgentWorking = false;
    this.mascotCelebrateUntil = 0;
    this.rootWidth = 0;
    this.rootHeight = 0;
    this.mascotEmptyReadyChatKey = null;
    this.mascotDockFlight = null;
    this.mascotDockFlightPlayedChatKey = null;
    this.mascotDockPresence = 0;
    this.mascotDockLastNow = 0;
    this.lastWorkingActivity = null;
    this.shimmerNow = Date.now();
    this.seenRowIds = new Set();
    this.rowEnterTimes = new Map();
    this.hasLoadedInitialRows = false;
    this.copiedId = null;
    this.userScrolledUp = false;
    this.hasUnreadBelow = false;
    this.hasCompletedInitialScroll = false;
    this.lastSliceStart = null;
    this.pendingScrollToBottom = false;
    this.autoScrollUntil = 0;
    this.lastRowMeasuredH = 0;
    this.viewportHeight = 0;
    this.hoveredCheckpointId = null;
    this.transientEmptyReadCount = 0;
    this.lastKnownScrollOffsetY = 0;
    this.lastKnownNearBottom = false;
    this.lastSettleActivityAt = 0;
    this.lastUserScrollInputAt = 0;
    this.followNextReplyChatKey = null;
    this.cancelDispatchRefreshTasks();
    this.breathTickCounter = 0;
    this.lastFallbackRaw = "";
    this.lastTranscriptFileSig = "";

    this.refreshGate = createTranscriptRefreshGate();
    this.watcher = null;
    this.watchToken = null;
    this.watchedDir = null;
    this.watchDebounceTask = null;
    this.pendingSwitchTask = null;
    this.composerFocusTask = null;
    this.loadingRevealTask = null;
    this.resizeTask = null;
    this.scrollFollowUpTask = null;
    this.refreshFollowUpTask = null;
    this.locateRetryTask = null;
    this.locateRetryCount = 0;
    this.hiddenClearSharedTask = null;
    this.pendingClearSharedAddresses = new Set();
    this.dispatchRefreshTasks = [];
    this.copiedResetTask = null;
    this.pollCounter = 0;
    this.wasVisible = false;
    this.closed = false;
    this.seenMarkerTracker = createSeenMarkerTracker();
    this.pendingSeenTask = null;
    this.pendingSeenKey = null;
    this.pendingUserMessages = new Map();
    this.messageQueue = createMessageQueueStore({ maxChats: 24, maxPerChat: 12 });
    this.flushingQueueByChat = new Set();
    this.followNextReplyChatKey = null;
    this.optimisticMsgSeq = 0;
    this.transcriptCache = createChatTranscriptCache({ maxEntries: 8 });
    this.loadingTranscript = false;
    this.loadingStartedAt = 0;

    this.pollTask = cx.timer.every(WORKING_POLL_MS, (cx) => this.onPollTick(cx));
    this.breathTask = cx.timer.every(MASCOT_FRAME_MS, (cx) => this.onBreathTick(cx));
    this.pendingCommandPromise = null;
    if (!safeIsChecking() && typeof nextCommand === "function") {
      cx.spawn(async (loopCx) => {
        while (!this.closed) {
          let cmd;
          try {
            const p = nextCommand();
            this.pendingCommandPromise = p;
            cmd = await p;
          } catch {
            break;
          } finally {
            this.pendingCommandPromise = null;
          }
          if (this.closed || !cmd) break;
          if (isToggleChatViewCommand(cmd)) {
            this.toggleChatTerminalView(loopCx);
          }
        }
      });
    }
  }

  close() {
    this.closed = true;
    try { this.pendingCommandPromise?.cancel?.(); } catch {}
    this.pendingCommandPromise = null;
    try { this.logger?.dispose?.(); } catch {}
    try { this.pollTask?.cancel(); } catch {}
    try { this.breathTask?.cancel(); } catch {}
    try { this.watchDebounceTask?.cancel(); } catch {}
    try { this.pendingSwitchTask?.cancel(); } catch {}
    try { this.composerFocusTask?.cancel(); } catch {}
    try { this.loadingRevealTask?.cancel(); } catch {}
    try { this.pendingSeenTask?.cancel(); } catch {}
    try { this.resizeTask?.cancel(); } catch {}
    try { this.scrollCheckTask?.cancel(); } catch {}
    try { this.scrollFollowUpTask?.cancel(); } catch {}
    try { this.refreshFollowUpTask?.cancel(); } catch {}
    try { this.modelSubmenuCloseTask?.cancel(); } catch {}
    this.modelSubmenuCloseTask = null;
    try { this.locateRetryTask?.cancel?.(); } catch {}
    try { this.hiddenClearSharedTask?.cancel?.(); } catch {}
    this.locateRetryTask = null;
    this.locateRetryCount = 0;
    this.hiddenClearSharedTask = null;
    this.pendingClearSharedAddresses?.clear?.();
    try { this.copiedResetTask?.cancel(); } catch {}
    try { this.pasteCaretTask?.cancel(); } catch {}
    this.scrollFollowUpTask = null;
    this.hoveredCheckpointId = null;
    this.mascotEmptyReadyChatKey = null;
    this.mascotDockFlight = null;
    this.mascotDockFlightPlayedChatKey = null;
    this.mascotDockPresence = 0;
    this.mascotDockLastNow = 0;
    this.lastWorkingActivity = null;
    this.composerFocusTask = null;
    this.loadingRevealTask = null;
    this.loadingTranscript = false;
    this.loadingStartedAt = 0;
    this.transcriptCache?.clear?.();
    this.pasteCaretTask = null;
    this.pendingSeenTask = null;
    this.pendingSeenKey = null;
    this.seenMarkerTracker?.clear?.();
    this.pendingUserMessages?.clear?.();
    this.messageQueue?.clearAll?.();
    this.chatActivity?.clearAll?.();
    this.flushingQueueByChat?.clear?.();
    this.followNextReplyChatKey = null;
    this.cancelDispatchRefreshTasks();
    this.draftStore?.clear?.();
    this.composerDraftKey = null;
    this.restoringComposer = false;
    this.lastTranscriptFileSig = "";
    this.cancelModelConfirmTasks();
    this.modelCatalogCache?.clear?.();
    this.modelCatalogInFlight?.clear?.();
    this.selectedModelByChat?.clear?.();
    this.terminalModelByChat?.clear?.();
    this.terminalModelProbeAt?.clear?.();
    this.cancelSlashCaptureTasks();
    this.stopWatcher();
    try { this.composer?.release(); } catch {}
    try { this.modelFilterInput?.release?.(); } catch {}
    try { this.modelScrollHandle?.release?.(); } catch {}
    try { this.scrollHandle?.release(); } catch {}
  }

  get sending() {
    return this.chatActivity?.isSending?.(this.activeAgentKey) || false;
  }

  get awaitingReplyUntil() {
    return this.chatActivity?.getAwaitingReplyUntil?.(this.activeAgentKey) || 0;
  }

  set awaitingReplyUntil(val) {
    if (!this.activeAgentKey) return;
    this.chatActivity?.setAwaitingReplyUntil?.(this.activeAgentKey, val);
  }

  get workingStartedAt() {
    return this.chatActivity?.getWorkingStartedAt?.(this.activeAgentKey) || 0;
  }

  set workingStartedAt(val) {
    if (!this.activeAgentKey) return;
    this.chatActivity?.setWorkingStartedAt?.(this.activeAgentKey, val);
  }

  get queueFlushAwaitingWorkUntil() {
    return this.chatActivity?.getQueueFlushAwaitingWorkUntil?.(this.activeAgentKey) || 0;
  }

  set queueFlushAwaitingWorkUntil(val) {
    if (!this.activeAgentKey) return;
    this.chatActivity?.setQueueFlushAwaitingWorkUntil?.(this.activeAgentKey, val);
  }

  cancelDispatchRefreshTasks() {
    for (const task of this.dispatchRefreshTasks || []) {
      try { task?.cancel?.(); } catch {}
    }
    this.dispatchRefreshTasks = [];
  }

  cancelLocateRetryTask() {
    try { this.locateRetryTask?.cancel?.(); } catch {}
    this.locateRetryTask = null;
    this.locateRetryCount = 0;
  }

  scheduleDeferredClearAgentSessionPath(address, cx) {
    if (!address) return;
    if (!this.pendingClearSharedAddresses) this.pendingClearSharedAddresses = new Set();
    this.pendingClearSharedAddresses.add(address);
    if (!this.hiddenClearSharedTask && cx?.timer?.after) {
      this.hiddenClearSharedTask = cx.timer.after(0, () => {
        this.hiddenClearSharedTask = null;
        const addrs = Array.from(this.pendingClearSharedAddresses);
        this.pendingClearSharedAddresses.clear();
        for (const a of addrs) clearAgentSessionPath(a);
      });
    }
  }

  pruneExitedSessions({ includeActive = false } = {}) {
    if (
      (!includeActive || !this.activeAgentKey) &&
      (!this.transcriptCache || this.transcriptCache.size() === 0) &&
      (!this.chatActivity || this.chatActivity.size() === 0)
    ) {
      return;
    }
    const liveAgents = agents() ?? [];
    const liveByAddress = new Map();
    for (const a of liveAgents) {
      if (a?.address) liveByAddress.set(a.address, a);
    }
    if (includeActive && this.activeAgent?.address) {
      const live = liveByAddress.get(this.activeAgent.address) || null;
      if (!live || (this.activeAgentApp && live.app && live.app !== this.activeAgentApp)) {
        const prevKey = this.activeAgentKey;
        const prevAddr = this.activeAgent.address;
        const prevKind = detectAgentKind(this.activeAgent);
        this.activeAgentKey = null;
        this.activeAgent = null;
        this.activeAgentApp = null;
        this.activeTabId = null;
        this.refreshGate.bumpEpoch();
        this.resetActiveSessionToEmpty(prevKey, prevAddr, prevKind);
      }
    }
    if (this.transcriptCache && typeof this.transcriptCache.entries === "function") {
      for (const [key, snap] of this.transcriptCache.entries()) {
        if (!includeActive && key === this.activeAgentKey) continue;
        const snapAddr = snap?.address || extractAddressFromChatKey(key);
        const live = snapAddr ? liveByAddress.get(snapAddr) : null;
        if (!live || (snap?.agentApp && live.app && live.app !== snap.agentApp)) {
          this.transcriptCache.delete(key);
          this.pendingUserMessages?.delete?.(key);
          this.chatActivity?.delete?.(key);
          this.flushingQueueByChat?.delete?.(key);
          if (snapAddr) clearAgentSessionPath(snapAddr);
        }
      }
    }
    if (this.chatActivity && typeof this.chatActivity.keys === "function") {
      for (const key of this.chatActivity.keys()) {
        if (!includeActive && key === this.activeAgentKey) continue;
        const addr = extractAddressFromChatKey(key);
        if (!addr || !liveByAddress.has(addr)) {
          this.chatActivity.delete(key);
          this.flushingQueueByChat?.delete?.(key);
        }
      }
    }
  }

  stopWatcher() {
    this.watchToken = null;
    if (this.watcher) {
      try { this.watcher.cancel?.(); } catch {}
      try { this.watcher.stop?.(); } catch {}
      try { this.watcher.close?.(); } catch {}
      this.watcher = null;
    }
    try { this.watchDebounceTask?.cancel(); } catch {}
    this.watchDebounceTask = null;
    this.watchedDir = null;
  }

  ensureWatcher(dirPath, cx) {
    if (!dirPath || this.closed || safeIsChecking()) return;
    if (this.watchedDir === dirPath && this.watchToken) return;
    this.stopWatcher();
    if (typeof watchFolder !== "function" || !cx || typeof cx.spawn !== "function") return;
    this.watchedDir = dirPath;
    const token = Symbol(dirPath);
    this.watchToken = token;
    cx.spawn(async (watchCx) => {
      while (!this.closed && this.watchToken === token) {
        let handle = null;
        try {
          handle = watchFolder(dirPath);
          if (!handle || typeof handle.then !== "function") {
            this.watcher = handle || null;
            break;
          }
          this.watcher = handle;
          const changed = await handle;
          if (this.watcher === handle) this.watcher = null;
          if (this.closed || this.watchToken !== token) break;
          if (!isMainChatVisible()) continue;
          if (Array.isArray(changed) && changed.length === 0) continue;
          try { this.watchDebounceTask?.cancel(); } catch {}
          this.watchDebounceTask = watchCx.timer.after(WATCH_DEBOUNCE_MS, (c) => {
            this.watchDebounceTask = null;
            if (!this.closed && isMainChatVisible()) {
              c.spawn((sCx) => this.refreshTranscript(sCx, { forceLocate: false }));
            }
          });
        } catch {
          if (this.watcher === handle) this.watcher = null;
          if (this.closed || this.watchToken !== token) break;
          try {
            if (typeof watchCx.sleep === "function") await watchCx.sleep(1000);
            else break;
          } catch {
            break;
          }
        }
      }
      if (this.watchToken === token) {
        this.watchToken = null;
        this.watchedDir = null;
      }
    });
  }

  syncSlashState() {
    const val = this.composer?.value?.() ?? "";
    if (val.startsWith("/") && !val.includes("\n") && !val.includes(" ")) {
      this.slashOpen = true;
      this.slashQuery = val;
      this.slashIndex = 0;
    } else {
      this.slashOpen = false;
      this.slashQuery = "";
    }
  }

  resolveCurrentContext() {
    const allSpaces = spaces() ?? [];
    const space = allSpaces.find((s) => s.active) || allSpaces[0] || null;
    const activeTab = space?.tabs?.find((t) => t.active) || null;
    const allPanes = panes() ?? [];
    const allAgents = agents() ?? [];
    const allTerminals = terminals() ?? [];
    const overrides = safeSharedObj(CHAT_VIEW_KEY);
    const openFileTabs = safeSharedObj("goddard.openFileTabs");
    const resolved = resolveMainStackTarget({
      activeTab,
      panes: allPanes,
      agents: allAgents,
      terminals: allTerminals,
      chatViewOverrides: overrides,
      openFileEntry: activeTab ? openFileTabs[activeTab.id] ?? null : null,
    });
    const pane = resolved.agent
      ? allPanes.find((p) => p.terminal === resolved.agent.address || p.pane === resolved.agent.pane)
      : null;
    const terminal = resolved.agent
      ? allTerminals.find((t) => t?.address === resolved.agent.address) || null
      : null;
    return {
      space,
      activeTab,
      agent: resolved.agent,
      pane,
      terminal,
      resolved,
    };
  }

  onBreathTick(cx) {
    if (!isMainChatVisible()) return;
    const now = Date.now();
    let hasEnteringRows = false;
    if (this.rowEnterTimes && this.rowEnterTimes.size > 0) {
      for (const [id, enteredAt] of this.rowEnterTimes.entries()) {
        if (now - enteredAt >= ROW_ENTER_DURATION_MS) {
          this.rowEnterTimes.delete(id);
        } else {
          hasEnteringRows = true;
        }
      }
    }
    const isLoadingShimmer =
      this.loadingTranscript &&
      (this.visibleRows?.length || 0) === 0 &&
      this.loadingStartedAt > 0 &&
      (now - this.loadingStartedAt) >= LOADING_INDICATOR_DELAY_MS;
    const resolvedCtx = this.resolveCurrentContext();
    if (this.syncPendingContextSwitch(resolvedCtx, cx)) return;
    const activeAgent = resolvedCtx.agent || this.activeAgent;
    const resolvedKey = buildChatDraftKey(resolvedCtx.activeTab?.id, activeAgent?.address);
    const activeChatKey = resolvedKey || this.activeAgentKey;
    if (activeChatKey && activeAgent) {
      this.chatActivity?.syncAgentStatus?.(activeChatKey, {
        status: activeAgent.status,
        since: activeAgent.since || resolvedCtx.activeTab?.working_since,
        now,
      });
    }
    const chatSending = Boolean(activeChatKey && this.chatActivity?.isSending?.(activeChatKey));
    const chatAwaitingReply = Boolean(activeChatKey && this.chatActivity?.isAwaitingReply?.(activeChatKey, now));
    const chatWorkingStartedAt = activeChatKey ? (this.chatActivity?.getWorkingStartedAt?.(activeChatKey) || 0) : 0;
    const isThinking =
      activeAgent?.status === "working" ||
      chatSending ||
      chatAwaitingReply;
    const isAgentWorking = isThinking;
    if (
      this.wasAgentWorking &&
      !isAgentWorking &&
      activeAgent?.status === "done" &&
      (this.visibleRows?.length || 0) > 0
    ) {
      this.mascotCelebrateUntil = now + MASCOT_CELEBRATE_MS;
    }
    this.wasAgentWorking = Boolean(isAgentWorking);

    let isMascotActive = false;
    if ((this.visibleRows?.length || 0) === 0 && activeAgent) {
      if (
        this.mascotDockFlight &&
        (now - this.mascotDockFlight.startedAt) >= this.mascotDockFlight.durationMs
      ) {
        this.mascotDockFlight = null;
      }
      if (!this.mascotDockFlight) {
        this.mascotDockPresence = 0;
        this.mascotDockLastNow = 0;
        this.lastWorkingActivity = null;
      }
      const emptyState = resolveEmptyViewportState({
        visibleRowCount: 0,
        loadingTranscript: this.loadingTranscript,
        loadingStartedAt: this.loadingStartedAt,
        now,
      });
      if (emptyState === "ready" || emptyState === "loading_indicator") {
        const targetState = resolveNewSessionMascotState({
          emptyState,
          composerHasText: this.composerHasText,
          isWorking: activeAgent?.status === "working",
          isSending: chatSending,
        });
        stepGoddardMascotRig(this.mascotRig, targetState, now);
        isMascotActive = true;
      }
    } else if ((this.visibleRows?.length || 0) > 0 && activeAgent) {
      if (
        this.mascotDockFlight &&
        (now - this.mascotDockFlight.startedAt) >= this.mascotDockFlight.durationMs
      ) {
        this.mascotDockFlight = null;
      }
      if (
        this.mascotEmptyReadyChatKey === this.activeAgentKey &&
        !this.mascotDockFlight &&
        this.mascotDockFlightPlayedChatKey !== this.activeAgentKey
      ) {
        this.startMascotDockFlight(now);
      }
      const activity = describeWorkingActivity({
        agent: activeAgent,
        tab: resolvedCtx.activeTab || null,
        groupedItems: this.groupedItems,
        sending: chatSending,
        awaitingReply: chatAwaitingReply,
        startedAt: chatWorkingStartedAt,
        now,
      });
      if (activity) {
        this.lastWorkingActivity = {
          shimmerText: activity.shimmerText,
          detail: activity.detail,
          elapsedText: activity.elapsedText,
        };
      }
      const wantDockVisible = Boolean(activity || this.mascotDockFlight);
      const dockDt = this.mascotDockLastNow > 0
        ? Math.max(0, Math.min(64, now - this.mascotDockLastNow))
        : MASCOT_FRAME_MS;
      if (wantDockVisible || this.mascotDockPresence > 0) {
        this.mascotDockLastNow = now;
        this.mascotDockPresence = stepMascotDockPresence(
          this.mascotDockPresence,
          wantDockVisible,
          dockDt,
        );
        const targetState = resolveDockedMascotState({
          activity,
          composerHasText: this.composerHasText,
          celebratingUntil: this.mascotCelebrateUntil,
          now,
        });
        stepGoddardMascotRig(this.mascotRig, targetState, now);
        isMascotActive = true;
      } else {
        this.mascotDockLastNow = 0;
        this.lastWorkingActivity = null;
      }
    }
    if (!isThinking && !isLoadingShimmer && !hasEnteringRows && !isMascotActive) return;
    if (isThinking || isLoadingShimmer) {
      // Smooth ~31 FPS tick for left-to-right text shimmer wave (zero work when idle)
      this.shimmerNow = now;
      const CYCLE_MS = 1800;
      this.breathPhase = ((now % CYCLE_MS) / CYCLE_MS) * Math.PI * 2;
    }
    cx.notify();
  }

  onPollTick(cx) {
    if (!isMainChatVisible()) {
      this.cancelPendingSeenTask();
      this.pruneExitedSessions({ includeActive: true });
      return;
    }
    this.pruneExitedSessions({ includeActive: false });
    const resolvedCtx = this.resolveCurrentContext();
    if (this.syncPendingContextSwitch(resolvedCtx, cx)) return;
    const { activeTab, agent, terminal } = resolvedCtx;
    if (!agent) {
      this.cancelPendingSeenTask();
      return;
    }
    this.scheduleMarkAgentSeen(agent, terminal, cx);
    this.pollCounter += 1;
    const now = Date.now();
    const activeChatKey = buildChatDraftKey(activeTab?.id, agent.address);
    this.chatActivity?.syncAgentStatus?.(activeChatKey, {
      status: agent.status,
      since: agent.since || activeTab?.working_since,
      now,
    });
    const chatSending = Boolean(activeChatKey && this.chatActivity?.isSending?.(activeChatKey));
    const chatAwaitingReply = Boolean(activeChatKey && this.chatActivity?.isAwaitingReply?.(activeChatKey, now));
    if (this.sessionPath && !this.watchToken && !safeIsChecking()) {
      this.ensureWatcher(dirnameOf(this.sessionPath), cx);
    }
    const awaitingDispatchedReply = Boolean(
      shouldFollowDispatchedReply({
        followChatKey: this.followNextReplyChatKey,
        activeChatKey,
        userScrolledUp: this.userScrolledUp,
      }) &&
      (chatAwaitingReply || this.getActivePendingUserMessages(activeChatKey).length > 0),
    );
    const isActive =
      agent.status === "working" ||
      agent.status === "blocked" ||
      chatSending ||
      chatAwaitingReply ||
      this.getActivePendingUserMessages(activeChatKey).length > 0 ||
      this.messageQueue.count(activeChatKey) > 0;
    if (isActive) {
      this.workingPulse = (this.workingPulse + 1) % 3;
    }
    const scrollMetrics = this.readScrollMetrics();
    const nearBottom = scrollMetrics.nearBottom;
    const isAutoScrolling = Boolean(
      this.pendingScrollToBottom ||
      awaitingDispatchedReply ||
      (this.scrollFollowUpTask && now < (this.autoScrollUntil || 0)),
    );
    if (nearBottom === true) {
      if ((this.userScrolledUp || this.hasUnreadBelow) && now - (this.lastWheelUpAt || 0) > 250) {
        this.userScrolledUp = false;
        this.hasUnreadBelow = false;
        cx.notify();
      }
      this.recordScrollObservation(scrollMetrics);
    } else if (nearBottom === false && !this.userScrolledUp && !isAutoScrolling) {
      if (!this.detectAndRecoverUnexpectedTopReset(cx, scrollMetrics, now)) {
        this.autoScrollUntil = 0;
        this.pendingScrollToBottom = false;
        this.userScrolledUp = true;
        this.recordScrollObservation(scrollMetrics);
        cx.notify();
      }
    } else {
      this.recordScrollObservation(scrollMetrics);
    }
    if (!isActive && this.pollCounter % Math.max(1, Math.round(IDLE_POLL_MS / WORKING_POLL_MS)) !== 0) {
      this.maybeFlushQueuedMessage(activeTab, agent, cx);
      return;
    }
    this.maybeFlushQueuedMessage(activeTab, agent, cx);
    cx.spawn((sCx) => this.refreshTranscript(sCx, { forceLocate: !this.sessionPath }));
  }

  cancelPendingSeenTask() {
    try { this.pendingSeenTask?.cancel?.(); } catch {}
    this.pendingSeenTask = null;
    this.pendingSeenKey = null;
  }

  scheduleMarkAgentSeen(agent, terminal, cx) {
    if (this.closed) return;
    if (agent?.address && agent.status === "working") {
      this.seenMarkerTracker.noteWorking(agent.address);
    }
    const eligible = shouldMarkAgentSeen({
      isChatVisible: true,
      windowState: safeWindowState(),
      agent,
      isChecking: safeIsChecking(),
    });
    if (!eligible) {
      if (!agent?.address || agent.status !== "done") {
        this.cancelPendingSeenTask();
      }
      return;
    }
    const observedTurn = parseNonNegativeInt(terminal?.turn);
    if (!this.seenMarkerTracker.canAttempt(agent.address, observedTurn, Date.now())) {
      return;
    }
    const targetAddress = agent.address;
    const seenKey = `${targetAddress}::${observedTurn ?? "unknown"}`;
    if (this.pendingSeenTask) {
      if (this.pendingSeenKey === seenKey) return;
      this.cancelPendingSeenTask();
    }
    this.pendingSeenKey = seenKey;
    this.pendingSeenTask = cx.timer.after(0, (taskCx) => {
      this.pendingSeenTask = null;
      this.pendingSeenKey = null;
      if (this.closed) return;
      taskCx.spawn(() => this.markAgentSeen(targetAddress, observedTurn));
    });
  }

  async markAgentSeen(address, initialTurn) {
    if (this.closed || !address || !isMainChatVisible()) return;
    const ctx = this.resolveCurrentContext();
    if (
      !ctx.agent ||
      ctx.agent.address !== address ||
      !shouldMarkAgentSeen({
        isChatVisible: true,
        windowState: safeWindowState(),
        agent: ctx.agent,
        isChecking: safeIsChecking(),
      })
    ) {
      return;
    }
    const observedTurn = parseNonNegativeInt(ctx.terminal?.turn) ?? parseNonNegativeInt(initialTurn);
    if (!this.seenMarkerTracker.canAttempt(address, observedTurn, Date.now())) {
      return;
    }

    this.seenMarkerTracker.begin(address, observedTurn, Date.now());
    let finalized = false;
    try {
      let plan = planSeenLabelUpdate(ctx.terminal, { afterFetch: false });
      if (plan.action === "fetch") {
        const res = await hc(["get", address, "--json"]);
        if (this.closed) return;
        if (!res || (typeof res === "object" && typeof res.code === "number" && res.code !== 0)) {
          finalized = true;
          this.seenMarkerTracker.finish(address, {
            turn: observedTurn,
            status: "failed",
            now: Date.now(),
          });
          return;
        }
        let parsed = null;
        try {
          const raw = typeof res === "string" ? res : res?.stdout || "";
          parsed = raw ? JSON.parse(raw) : (typeof res === "object" && !("stdout" in res) ? res : null);
        } catch {
          parsed = null;
        }
        plan = planSeenLabelUpdate(parsed, { afterFetch: true });

        if (!isMainChatVisible()) return;
        const freshCtx = this.resolveCurrentContext();
        if (
          !freshCtx.agent ||
          freshCtx.agent.address !== address ||
          !shouldMarkAgentSeen({
            isChatVisible: true,
            windowState: safeWindowState(),
            agent: freshCtx.agent,
            isChecking: safeIsChecking(),
          })
        ) {
          return;
        }
      }

      if (plan.action === "already_seen") {
        finalized = true;
        this.seenMarkerTracker.finish(address, {
          turn: plan.turn,
          status: "already_seen",
          now: Date.now(),
        });
        return;
      }

      if (plan.action !== "label" || !plan.labelArg) {
        finalized = true;
        this.seenMarkerTracker.finish(address, {
          turn: plan.turn ?? observedTurn,
          status: "failed",
          now: Date.now(),
        });
        return;
      }

      const labelRes = await hc(["label", address, plan.labelArg]);
      if (this.closed) return;
      const ok = !labelRes || labelRes.code === 0 || labelRes.code === undefined;
      finalized = true;
      this.seenMarkerTracker.finish(address, {
        turn: plan.turn,
        status: ok ? "marked" : "failed",
        now: Date.now(),
      });
    } catch (err) {
      this.logger?.error?.("mark-agent-seen", err);
      finalized = true;
      this.seenMarkerTracker.finish(address, {
        turn: observedTurn,
        status: "failed",
        now: Date.now(),
      });
    } finally {
      if (!finalized) {
        this.seenMarkerTracker.abort(address);
      }
    }
  }

  setComposerValueSilently(value) {
    this.restoringComposer = true;
    try {
      this.composer?.set_value?.(typeof value === "string" ? value : "");
    } finally {
      this.restoringComposer = false;
    }
  }

  readComposerSelection(textLength) {
    try {
      const range = this.composer?.selected_range?.();
      return range && typeof range === "object"
        ? clampSelectionRange(range, textLength)
        : null;
    } catch {
      return null;
    }
  }

  saveCurrentComposerDraft() {
    const key = this.composerDraftKey || this.activeAgentKey;
    if (!key) return;
    const text = this.composer?.value?.() ?? "";
    const selectedRange = this.readComposerSelection(text.length);
    this.draftStore.save(key, {
      text,
      attachedFiles: this.attachedFiles,
      selectedRange,
    });
  }

  restoreComposerDraft(targetKey) {
    if (this.composerDraftKey && this.composerDraftKey !== targetKey) {
      this.saveCurrentComposerDraft();
    }
    if (this.composerDraftKey === targetKey && targetKey !== null) {
      return;
    }
    const draft = this.draftStore.get(targetKey);
    try { this.pasteCaretTask?.cancel(); } catch {}
    this.pasteCaretTask = null;
    this.composerDraftKey = targetKey;
    this.attachedFiles = draft.attachedFiles;
    this.typed = [draft.text, draft.text];
    this.composerHasText = Boolean(draft.text.trim());
    this.setComposerValueSilently(draft.text);
    try {
      this.composer?.set_selected_range?.(draft.selectedRange);
    } catch {}
    this.lastComposerCaret = draft.selectedRange?.end ?? draft.text.length;
    this.syncSlashState();
  }

  cancelPendingComposerFocus() {
    try { this.composerFocusTask?.cancel?.(); } catch {}
    this.composerFocusTask = null;
  }

  tryFocusComposer(expectedKey = null) {
    if (expectedKey !== null && expectedKey !== this.activeAgentKey) return false;
    const ok = shouldAutoFocusComposer({
      closed: this.closed,
      isChatVisible: isMainChatVisible(),
      hasAgent: Boolean(this.activeAgent),
      windowState: safeWindowState(),
      isChecking: safeIsChecking(),
      hasQuickMenu: Boolean(this.activeQuickMenu),
    });
    if (!ok) return false;
    try {
      this.composer?.focus?.();
      return true;
    } catch {
      return false;
    }
  }

  focusComposerOnSwitch(expectedKey, cx) {
    this.cancelPendingComposerFocus();
    if (!this.tryFocusComposer(expectedKey)) return;
    if (!cx?.timer?.after) return;
    // Follow-up beat so a freshly mounted Textarea or async native pane.focus
    // from keyboard tab/agent shortcuts cannot leave focus stranded on the
    // hidden terminal behind #main-chat.
    this.composerFocusTask = cx.timer.after(48, (retryCx) => {
      this.composerFocusTask = null;
      if (expectedKey !== null && expectedKey !== this.activeAgentKey) return;
      if (this.composer?.is_focused?.()) return;
      if (this.tryFocusComposer(expectedKey)) {
        retryCx.notify();
      }
    });
  }

  cancelLoadingRevealTask() {
    try { this.loadingRevealTask?.cancel?.(); } catch {}
    this.loadingRevealTask = null;
  }

  saveTranscriptSnapshot(chatKey = this.activeAgentKey) {
    if (!chatKey || this.loadingTranscript) return;
    const hasContent = Boolean(
      this.sessionPath ||
      this.lastFallbackRaw ||
      (this.groupedItems && this.groupedItems.length > 0),
    );
    if (!hasContent) return;
    this.transcriptCache?.set?.(chatKey, {
      address: this.activeAgent?.address || null,
      sessionPath: this.sessionPath,
      sessionId: this.sessionId,
      sessionPid: this.sessionPid,
      agentApp: this.activeAgentApp,
      sessionSource: this.sessionSource,
      lastLocateAt: this.lastLocateAt,
      lastTranscriptFileSig: this.lastTranscriptFileSig,
      lastFallbackRaw: this.lastFallbackRaw,
      parserState: this.parserState,
      groupedItems: this.groupedItems,
      visibleLimit: this.visibleLimit,
      hasLoadedInitialRows: this.hasLoadedInitialRows,
      seenRowIds: this.seenRowIds,
    });
  }

  clearActiveSessionInMemory(chatKey, kind, { sessionId = null, source = null, pid = null } = {}) {
    this.stopWatcher();
    this.cancelLocateRetryTask();
    this.sessionPath = null;
    this.sessionId = sessionId;
    this.sessionSource = source;
    this.sessionPid = pid;
    this.lastTranscriptFileSig = "";
    this.transientEmptyReadCount = 0;
    this.lastSliceStart = null;
    this.lastFallbackRaw = "";
    this.parserState = createParserState(kind);
    this.groupedItems = [];
    this.visibleRows = [];
    this.seenRowIds = new Set();
    this.hasLoadedInitialRows = false;
    this.blockedCard = null;
    this.slashOutputs = [];
    this.wasAgentWorking = false;
    this.mascotCelebrateUntil = 0;
    this.mascotDockPresence = 0;
    this.mascotDockLastNow = 0;
    this.lastWorkingActivity = null;
    this.mascotDockFlight = null;
    this.mascotEmptyReadyChatKey = null;
    this.mascotDockFlightPlayedChatKey = null;
    if (chatKey) {
      this.transcriptCache?.delete?.(chatKey);
      this.pendingUserMessages?.delete?.(chatKey);
      this.chatActivity?.delete?.(chatKey);
      this.flushingQueueByChat?.delete?.(chatKey);
    }
    this.refreshGate.markTranscriptMutated();
    this.rebuildVisibleRows();
    this.refreshGate.markVisibleSynced();
  }

  resetActiveSessionToEmpty(chatKey, address, kind, meta = {}) {
    this.clearActiveSessionInMemory(chatKey, kind, meta);
    if (address) {
      clearAgentSessionPath(address);
    }
  }

  scheduleAgentSwitch(agent, tabId, spaceFolder, cx, spaceMachine = null) {
    const nextKey = buildChatDraftKey(tabId, agent?.address);
    if (nextKey === this.activeAgentKey) return;
    const prevKey = this.activeAgentKey;
    const prevAddress = this.activeAgent?.address || null;
    const agentExitedOnSameTab = Boolean(prevKey && !nextKey && tabId && tabId === this.activeTabId);
    if (agentExitedOnSameTab) {
      this.transcriptCache?.delete?.(prevKey);
      this.chatActivity?.delete?.(prevKey);
      this.flushingQueueByChat?.delete?.(prevKey);
      if (prevAddress) this.scheduleDeferredClearAgentSessionPath(prevAddress, cx);
    } else if (prevKey) {
      this.saveTranscriptSnapshot(prevKey);
    }
    if (this.composerDraftKey) {
      this.saveCurrentComposerDraft();
    }
    this.activeAgentKey = nextKey;
    this.activeAgent = agent;
    this.activeAgentApp = agent?.app || null;
    this.activeTabId = tabId;
    this.activeSpaceFolder = spaceFolder || "";
    this.activeSpaceMachine = spaceMachine || null;
    this.mascotEmptyReadyChatKey = null;
    this.mascotDockFlight = null;
    this.mascotDockFlightPlayedChatKey = null;
    this.mascotDockPresence = 0;
    this.mascotDockLastNow = 0;
    this.lastWorkingActivity = null;
    this.wasAgentWorking = false;
    this.mascotCelebrateUntil = 0;
    this.refreshGate.bumpEpoch();
    this.cancelPendingComposerFocus();
    this.cancelLoadingRevealTask();
    this.cancelLocateRetryTask();
    try { this.pendingSwitchTask?.cancel(); } catch {}
    try { this.scrollFollowUpTask?.cancel(); } catch {}
    try { this.refreshFollowUpTask?.cancel(); } catch {}
    this.scrollFollowUpTask = null;
    this.refreshFollowUpTask = null;

    // Synchronously swap pure in-memory transcript state so frame 0 either
    // paints the cached chat immediately (zero flash) or enters clean cold-load
    // state without showing stale messages from the previous chat or "is ready".
    let cached = nextKey ? this.transcriptCache?.get?.(nextKey) : null;
    if (cached && cached.agentApp && agent?.app && cached.agentApp !== agent.app) {
      this.transcriptCache?.delete?.(nextKey);
      cached = null;
    }
    this.activeSelectionText = "";
    this.autoScrollUntil = 0;
    this.lastRowMeasuredH = 0;
    this.blockedCard = null;
    this.slashOutputs = [];
    this.activeQuickMenu = null;
    this.resetModelMenuState();
    this.modelTriggerAnchor = null;
    this.modelFilterQuery = "";
    this.recentSessions = [];
    this.rowEnterTimes = new Map();
    this.userScrolledUp = false;
    this.hasUnreadBelow = false;
    this.hasCompletedInitialScroll = false;
    this.lastSliceStart = null;
    this.pendingScrollToBottom = true;
    this.hoveredCheckpointId = null;
    this.transientEmptyReadCount = 0;
    this.lastKnownScrollOffsetY = 0;
    this.lastKnownNearBottom = false;
    this.lastSettleActivityAt = 0;
    this.lastUserScrollInputAt = 0;
    this.followNextReplyChatKey = null;
    this.cancelDispatchRefreshTasks();
    if (nextKey && agent) {
      this.chatActivity?.syncAgentStatus?.(nextKey, {
        status: agent.status,
        since: agent.since,
        now: Date.now(),
      });
    }

    if (cached) {
      this.sessionPath = cached.sessionPath;
      this.sessionId = cached.sessionId || null;
      this.sessionPid = cached.sessionPid || null;
      this.sessionSource = cached.sessionSource;
      this.lastLocateAt = cached.lastLocateAt;
      this.lastTranscriptFileSig = cached.lastTranscriptFileSig;
      this.lastFallbackRaw = cached.lastFallbackRaw;
      this.parserState = cached.parserState;
      this.groupedItems = cached.groupedItems;
      this.visibleLimit = cached.visibleLimit || DEFAULT_INITIAL_WINDOW;
      this.hasLoadedInitialRows = cached.hasLoadedInitialRows;
      this.seenRowIds = new Set(cached.seenRowIds || []);
      this.loadingTranscript = false;
      this.loadingStartedAt = 0;
      this.rebuildVisibleRows();
    } else {
      this.sessionPath = null;
      this.sessionId = null;
      this.sessionPid = null;
      this.sessionSource = null;
      this.lastLocateAt = 0;
      this.lastTranscriptFileSig = "";
      this.lastFallbackRaw = "";
      this.parserState = null;
      this.groupedItems = [];
      this.visibleRows = [];
      this.seenRowIds = new Set();
      this.hasLoadedInitialRows = false;
      this.visibleLimit = DEFAULT_INITIAL_WINDOW;
      this.loadingTranscript = Boolean(agent);
      this.loadingStartedAt = agent ? Date.now() : 0;
      if (this.getActivePendingUserMessages().length > 0) {
        this.rebuildVisibleRows();
      }
    }

    const expectedKey = nextKey;
    const hadCachedSession = Boolean(cached?.sessionPath);
    this.pendingSwitchTask = cx.timer.after(0, (cx) => {
      this.pendingSwitchTask = null;
      if (this.activeAgentKey !== expectedKey) return;
      this.restoreComposerDraft(this.activeAgentKey);
      this.cancelSlashCaptureTasks();
      if (this.sessionPath) {
        this.ensureWatcher(dirnameOf(this.sessionPath), cx);
      } else {
        this.stopWatcher();
      }
      if (this.loadingTranscript && this.visibleRows.length === 0 && cx?.timer?.after) {
        this.cancelLoadingRevealTask();
        this.loadingRevealTask = cx.timer.after(LOADING_INDICATOR_DELAY_MS + 10, (revealCx) => {
          this.loadingRevealTask = null;
          if (this.activeAgentKey === expectedKey && this.loadingTranscript && this.visibleRows.length === 0) {
            revealCx.notify();
          }
        });
      }
      if (this.pendingScrollToBottom && !this.userScrolledUp && this.visibleRows.length > 0) {
        this.pendingScrollToBottom = false;
        this.scrollToBottom(cx);
      }
      this.focusComposerOnSwitch(this.activeAgentKey, cx);
      cx.notify();
      if (this.activeAgent) {
        cx.spawn((sCx) =>
          this.loadModelCatalog(this.activeAgent, this.activeSpaceFolder, sCx, {
            machine: this.activeSpaceMachine,
          }),
        );
        cx.spawn((sCx) =>
          this.loadAccountQuota(this.activeAgent, sCx, {
            force: false,
            allowTerminalProbe: false,
          }),
        );
        cx.spawn((sCx) =>
          this.loadMcpServers(this.activeAgent, this.activeSpaceFolder, sCx, {
            machine: this.activeSpaceMachine,
          }),
        );
        cx.spawn((sCx) =>
          this.refreshTranscript(sCx, { forceLocate: true, retryOnUnconfirmed: hadCachedSession }),
        );
      }
    });
  }

  syncPendingContextSwitch(resolvedCtx, cx) {
    if (!this.activeAgentKey) return false;
    const resolvedKey = buildChatDraftKey(resolvedCtx?.activeTab?.id, resolvedCtx?.agent?.address);
    const switchedToDifferentAgent = Boolean(resolvedCtx?.agent && resolvedKey && resolvedKey !== this.activeAgentKey);
    const switchedToEmptyTab = Boolean(
      !resolvedCtx?.agent &&
      resolvedCtx?.activeTab?.id &&
      this.activeTabId &&
      resolvedCtx.activeTab.id !== this.activeTabId,
    );
    if (!switchedToDifferentAgent && !switchedToEmptyTab) return false;
    this.scheduleAgentSwitch(
      resolvedCtx.agent || null,
      resolvedCtx.activeTab?.id || null,
      resolvedCtx.space?.folder || "",
      cx,
      resolvedCtx.space?.machine || null,
    );
    cx?.notify?.();
    return true;
  }

  async refreshTranscript(cx, { forceLocate = false, retryOnUnconfirmed = false } = {}) {
    if (!isMainChatVisible()) return;
    const runToken = this.refreshGate.tryStart(forceLocate);
    if (!runToken) return;
    const { epoch, forceLocate: effectiveForceLocate } = runToken;

    try {
      const resolvedCtx = this.resolveCurrentContext();
      if (this.syncPendingContextSwitch(resolvedCtx, cx)) return;
      const { activeTab, agent, pane, space } = resolvedCtx;
      if (!agent?.address) return;
      const prevStatus = this.activeAgent?.status || null;
      const finishedWorking = prevStatus === "working" && agent.status !== "working";
      this.activeAgent = agent;
      const chatKey = buildChatDraftKey(activeTab?.id, agent.address);
      this.chatActivity?.syncAgentStatus?.(chatKey, {
        status: agent.status,
        since: agent.since || activeTab?.working_since,
        now: Date.now(),
      });
      if (finishedWorking) {
        this.lastSettleActivityAt = Date.now();
        if (this.getActivePendingUserMessages(chatKey).length === 0) {
          this.chatActivity?.clearAwaitingReply?.(chatKey);
        }
      }
      const kind = detectAgentKind(agent);
      const cwd = pane?.cwd || space?.folder || "";
      let needsRender = prevStatus !== (agent.status || null);

      // 1. Update blocked approval/question card when agent is waiting
      const prevCardSig = this.blockedCard ? JSON.stringify(this.blockedCard) : "";
      if (agent.status === "blocked") {
        const card = await this.inspectBlockedCard(agent.address, kind);
        if (!this.refreshGate.isCurrentEpoch(epoch)) return;
        this.blockedCard = card;
      } else {
        this.blockedCard = null;
      }
      const nextCardSig = this.blockedCard ? JSON.stringify(this.blockedCard) : "";
      if (nextCardSig !== prevCardSig) needsRender = true;

      // 2. Locate session JSONL transcript if needed (or periodically for agy & claude session switches)
      const now = Date.now();
      const shouldRelocate =
        effectiveForceLocate ||
        !this.sessionPath ||
        ((kind === "agy" || kind === "claude") && now - this.lastLocateAt > RELOCATE_COOLDOWN_MS);

      if (shouldRelocate && (kind === "claude" || kind === "agy")) {
        this.lastLocateAt = now;
        const {
          located,
          livePids,
          liveAgentPid = null,
          foregroundIsShell = false,
        } = await this.locateSession(agent.address, kind, cwd);
        if (!this.refreshGate.isCurrentEpoch(epoch)) return;
        const decision = planSessionLocateTransition({
          currentPath: this.sessionPath,
          currentSessionId: this.sessionId,
          currentPid: this.sessionPid,
          located,
          livePids,
          liveAgentPid,
          foregroundIsShell,
        });
        if (decision.action === "clear") {
          this.resetActiveSessionToEmpty(chatKey, agent.address, kind, {
            sessionId: decision.sessionId,
            source: decision.source,
            pid: decision.pid,
          });
          needsRender = true;
        } else if (decision.action === "switch") {
          this.cancelLocateRetryTask();
          const prevPath = this.sessionPath;
          this.groupedItems = [];
          this.blockedCard = null;
          if (prevPath) {
            this.visibleRows = [];
            this.seenRowIds = new Set();
            this.hasLoadedInitialRows = false;
            this.slashOutputs = [];
            this.mascotDockFlight = null;
            this.mascotEmptyReadyChatKey = null;
            this.mascotDockFlightPlayedChatKey = null;
            this.loadingTranscript = true;
            this.loadingStartedAt = Date.now();
            if (chatKey) {
              this.transcriptCache?.delete?.(chatKey);
              this.pendingUserMessages?.delete?.(chatKey);
            }
          } else {
            if (chatKey) {
              this.transcriptCache?.delete?.(chatKey);
            }
            this.rebuildVisibleRows();
            if (this.visibleRows.length === 0) {
              this.seenRowIds = new Set();
              this.hasLoadedInitialRows = false;
            }
          }
          this.sessionPath = decision.path;
          this.sessionId = decision.sessionId;
          this.sessionSource = decision.source;
          this.sessionPid = decision.pid;
          this.lastTranscriptFileSig = "";
          this.transientEmptyReadCount = 0;
          this.lastSliceStart = null;
          this.parserState = createParserState(kind);
          publishAgentSessionPath(agent.address, decision.path, decision.sessionId || "", cwd);
          this.refreshGate.markTranscriptMutated();
          this.ensureWatcher(dirnameOf(decision.path), cx);
          if (!this.userScrolledUp) {
            this.pendingScrollToBottom = true;
            this.lastSettleActivityAt = Date.now();
          }
          needsRender = true;
        } else {
          if (located?.path) this.cancelLocateRetryTask();
          if (decision.pid) this.sessionPid = decision.pid;
          if (decision.sessionId && !this.sessionId) this.sessionId = decision.sessionId;
          if (decision.source && !this.sessionSource) this.sessionSource = decision.source;
          if (decision.path) {
            publishAgentSessionPath(agent.address, decision.path, decision.sessionId || "", cwd);
          }
          if (
            retryOnUnconfirmed &&
            this.sessionPath &&
            !located &&
            this.locateRetryCount < 2 &&
            cx?.timer?.after
          ) {
            const delayMs = [400, 1200][this.locateRetryCount];
            this.locateRetryCount += 1;
            const expectedKey = chatKey;
            const expectedPath = this.sessionPath;
            try { this.locateRetryTask?.cancel?.(); } catch {}
            this.locateRetryTask = cx.timer.after(delayMs, (retryCx) => {
              this.locateRetryTask = null;
              if (
                this.closed ||
                !isMainChatVisible() ||
                this.activeAgentKey !== expectedKey ||
                this.sessionPath !== expectedPath
              ) {
                return;
              }
              retryCx.spawn((sCx) =>
                this.refreshTranscript(sCx, { forceLocate: true, retryOnUnconfirmed: true }),
              );
            });
          }
        }
      }

      // 3. Incrementally read transcript file if located
      if (this.sessionPath) {
        publishAgentSessionPath(agent.address, this.sessionPath, "", cwd);
        const changed = await this.readIncrementalTranscript(this.sessionPath, kind, epoch, chatKey);
        if (!this.refreshGate.isCurrentEpoch(epoch)) return;
        const reconciledChanged = this.reconcileActivePendingMessages(chatKey);
        const hasRemainingPending = this.getActivePendingUserMessages(chatKey).length > 0;
        const latestItem = this.groupedItems?.[this.groupedItems.length - 1] || null;
        if (changed && !hasRemainingPending && latestItem?.kind === "assistant") {
          this.chatActivity?.clearAwaitingReply?.(chatKey);
          if (this.followNextReplyChatKey === chatKey) {
            this.followNextReplyChatKey = null;
          }
        }
        const needsSync = this.refreshGate.needsVisibleSync();
        if (changed || needsSync || reconciledChanged || this.groupedItems.length === 0) {
          this.rebuildVisibleRows();
          this.refreshGate.markVisibleSynced();
          if (changed || needsSync || reconciledChanged) needsRender = true;
        }
      } else if (kind === "claude" || kind === "agy") {
        // Brand-new Claude Code or Antigravity session with no transcript written yet:
        // show the clean empty ready state (plus any optimistic sent message) rather than terminal banner noise.
        const reconciledChanged = this.reconcileActivePendingMessages(chatKey);
        const hasPending = this.getActivePendingUserMessages(chatKey).length > 0;
        if (this.groupedItems.length > 0 || reconciledChanged || (hasPending && this.visibleRows.length === 0)) {
          if (this.groupedItems.length > 0) {
            this.groupedItems = [];
            this.refreshGate.markTranscriptMutated();
          }
          this.rebuildVisibleRows();
          this.refreshGate.markVisibleSynced();
          needsRender = true;
        }
      } else {
        // Fallback for non-JSONL agents only: read terminal scrollback snapshot via hc read
        const res = await hc(["read", "--lines", "160", agent.address]);
        if (!this.refreshGate.isCurrentEpoch(epoch)) return;
        const raw = typeof res === "string" ? res : res?.stdout || "";
        const rawChanged = raw !== this.lastFallbackRaw || this.groupedItems.length === 0;
        if (rawChanged) {
          this.lastFallbackRaw = raw;
          const items = parseFallbackTerminalText(raw);
          this.groupedItems = items;
          this.refreshGate.markTranscriptMutated();
        }
        const reconciledChanged = this.reconcileActivePendingMessages(chatKey, raw);
        if (rawChanged || reconciledChanged) {
          const nowTs = Date.now();
          this.lastSettleActivityAt = nowTs;
          const metrics = this.readScrollMetrics();
          const nearBottom = metrics.nearBottom;
          const isAutoScrollActive = Boolean(
            this.pendingScrollToBottom ||
            (this.scrollFollowUpTask && nowTs < (this.autoScrollUntil || 0)),
          );
          const unexpectedTopReset = this.isUnexpectedTopReset(metrics, nowTs);
          this.rebuildVisibleRows();
          this.refreshGate.markVisibleSynced();
          if (
            unexpectedTopReset ||
            shouldAutoScrollOnTranscriptUpdate({
              hasCompletedInitialScroll: this.hasCompletedInitialScroll,
              userScrolledUp: this.userScrolledUp,
              nearBottom,
            })
          ) {
            this.pendingScrollToBottom = true;
            this.hasUnreadBelow = false;
          } else if (rawChanged) {
            if (!isAutoScrollActive) {
              this.autoScrollUntil = 0;
              if (nearBottom === false) this.userScrolledUp = true;
            }
            if (nearBottom !== true) this.hasUnreadBelow = true;
          }
          if (!unexpectedTopReset) {
            this.recordScrollObservation(metrics);
          }
          needsRender = true;
        }
      }

      if (this.loadingTranscript && this.refreshGate.isCurrentEpoch(epoch)) {
        this.loadingTranscript = false;
        this.loadingStartedAt = 0;
        this.cancelLoadingRevealTask();
        needsRender = true;
      }
      if (chatKey && this.refreshGate.isCurrentEpoch(epoch)) {
        this.saveTranscriptSnapshot(chatKey);
      }

      if (finishedWorking && !this.userScrolledUp && this.visibleRows.length > 0) {
        const finishMetrics = this.readScrollMetrics();
        const nowFinish = Date.now();
        if (
          finishMetrics.nearBottom === true ||
          this.isUnexpectedTopReset(finishMetrics, nowFinish)
        ) {
          this.pendingScrollToBottom = true;
        }
      }

      if (this.pendingScrollToBottom && !this.userScrolledUp && this.visibleRows.length > 0) {
        this.pendingScrollToBottom = false;
        needsRender = true;
        this.scrollToBottom(cx);
      }
      if (!this.parserState?.usage?.model && chatKey) {
        const lastProbe = this.terminalModelProbeAt?.get(chatKey) || 0;
        if (Date.now() - lastProbe > 4000) {
          const { catalogModels } = this.getActiveModelInfo(agent, pane, space);
          await this.probeTerminalModel(agent, chatKey, catalogModels, cx);
        }
      }
      if (needsRender) {
        cx.notify();
      }
    } catch (err) {
      this.logger?.error?.("refresh-transcript", err);
      if (this.loadingTranscript && this.refreshGate.isCurrentEpoch(epoch)) {
        this.loadingTranscript = false;
        this.loadingStartedAt = 0;
        this.cancelLoadingRevealTask();
        cx.notify();
      }
    } finally {
      const next = this.refreshGate.finish(epoch);
      if (next.rerun && isMainChatVisible()) {
        try { this.refreshFollowUpTask?.cancel(); } catch {}
        this.refreshFollowUpTask = cx.timer.after(16, (c) => {
          this.refreshFollowUpTask = null;
          c.spawn((sCx) => this.refreshTranscript(sCx, { forceLocate: next.forceLocate }));
        });
      }
    }
  }

  async locateSession(address, kind, cwd) {
    let pids = [];
    let liveAgentPid = null;
    let foregroundIsShell = false;
    let resolvedCwd = cwd;
    try {
      const info = await hc(["get", address, "--json"]);
      const raw = typeof info === "string" ? info : info?.stdout || "";
      const parsed = raw ? JSON.parse(raw) : info;
      const procInfo = extractProcessPidsFromHcGet(parsed);
      pids = procInfo.pids;
      liveAgentPid = procInfo.agentPid;
      foregroundIsShell = procInfo.foregroundIsShell;
      if (parsed?.foreground?.cwd) resolvedCwd = parsed.foreground.cwd;
      else if (parsed?.cwd) resolvedCwd = parsed.cwd;
    } catch {
      // ignore hc get failures
    }

    const userHome = typeof home === "function" ? home() : "";
    if (!userHome) return { located: null, livePids: pids, liveAgentPid, foregroundIsShell };

    if (kind === "claude") {
      const located = await resolveClaudeSessionFile({
        pids,
        cwd: resolvedCwd,
        claudeSessionsDir: `${userHome}/.claude/sessions`,
        claudeProjectsDir: `${userHome}/.claude/projects`,
        exists: (p) => fs.exists(p),
        readFile: (p, enc) => fs.readFile(p, enc),
        readdir: (p) => fs.readdir(p),
        listNewestJsonl: async (dirPath) => {
          try {
            const r = await exec("sh", ["-c", 'ls -t "$1"/*.jsonl 2>/dev/null | head -n 5', "sh", dirPath], { timeout: 2500 });
            return String(r?.stdout || "").split("\n").map((s) => s.trim()).filter(Boolean);
          } catch {
            return [];
          }
        },
      });
      return { located, livePids: pids, liveAgentPid, foregroundIsShell };
    }

    if (kind === "agy") {
      const located = await resolveAgySessionFile({
        pids,
        agyDir: `${userHome}/.gemini/antigravity-cli`,
        exists: (p) => fs.exists(p),
        readdir: (p) => fs.readdir(p),
        listOpenFiles: async (pid) => {
          try {
            const r = await exec(
              "sh",
              ["-c", 'for f in /proc/"$1"/fd/*; do readlink "$f" 2>/dev/null; done', "sh", String(pid)],
              { timeout: 2500 },
            );
            return String(r?.stdout || "").split("\n").map((s) => s.trim()).filter(Boolean);
          } catch {
            return [];
          }
        },
      });
      return { located, livePids: pids, liveAgentPid, foregroundIsShell };
    }

    return { located: null, livePids: pids, liveAgentPid, foregroundIsShell };
  }

  async readFileByteSlice(filePath, startByte, length, fileSize, mode = "tail") {
    const safeStart = Math.max(0, Math.trunc(Number(startByte) || 0));
    const safeLen = Math.max(1, Math.trunc(Number(length) || MAX_TRANSCRIPT_READ_BYTES));
    if (typeof fs.open === "function") {
      let fh = null;
      try {
        fh = await fs.open(filePath, "r");
        const buf = new Uint8Array(safeLen);
        let totalRead = 0;
        while (totalRead < safeLen) {
          const res = await fh.read(buf, totalRead, safeLen - totalRead, safeStart + totalRead);
          const bytesRead = Number(res?.bytesRead || 0);
          if (bytesRead <= 0) break;
          totalRead += bytesRead;
        }
        if (totalRead === 0) return { text: "", bytesRead: 0, fullFileFallback: false };
        const slice = totalRead === buf.length ? buf : buf.subarray(0, totalRead);
        if (typeof TextDecoder === "function") {
          return {
            text: new TextDecoder("utf-8").decode(slice),
            bytesRead: totalRead,
            fullFileFallback: false,
          };
        }
        if (typeof Buffer !== "undefined") {
          return {
            text: Buffer.from(slice).toString("utf8"),
            bytesRead: totalRead,
            fullFileFallback: false,
          };
        }
      } catch {
        // fall through to platform CLI tailer
      } finally {
        try { await fh?.close?.(); } catch {}
      }
    }

    const isWin = safeWindowState()?.platform === "windows";
    if (!isWin) {
      const useOffsetTail = mode === "delta" && safeStart > 0;
      const tailArg = useOffsetTail ? `+${safeStart + 1}` : String(safeLen);
      const res = await exec("tail", ["-c", tailArg, filePath], { timeout: 3000 }).catch(() => null);
      if (res?.code === 0 && typeof res.stdout === "string") {
        let bytesRead = safeLen;
        if (useOffsetTail) {
          if (typeof TextEncoder === "function") {
            bytesRead = new TextEncoder().encode(res.stdout).length;
          } else if (typeof Buffer !== "undefined") {
            bytesRead = Buffer.byteLength(res.stdout, "utf8");
          }
        }
        return { text: res.stdout, bytesRead, fullFileFallback: false };
      }
    } else {
      const script = buildWindowsTailReadScript(filePath, safeStart, safeLen);
      const res = await exec("powershell", ["-NoProfile", "-Command", script], { timeout: 4000 }).catch(() => null);
      if (res?.code === 0 && typeof res.stdout === "string") {
        return { text: res.stdout, bytesRead: safeLen, fullFileFallback: false };
      }
    }

    if (Number(fileSize || 0) <= MAX_FULL_READ_FALLBACK_BYTES) {
      const full = await fs.readFile(filePath, "utf8").catch(() => null);
      if (typeof full === "string") {
        return { text: full, bytesRead: Number(fileSize || full.length), fullFileFallback: true };
      }
    }
    return null;
  }

  async readIncrementalTranscript(filePath, kind, epoch, chatKey = null) {
    const st = typeof fs.stat === "function"
      ? await fs.stat(filePath).catch(() => null)
      : null;
    if (!this.refreshGate.isCurrentEpoch(epoch)) return false;

    const fileSize = Number(st?.size);
    const hasStatSize = Boolean(st) && Number.isFinite(fileSize) && fileSize >= 0;
    const fileSig = st
      ? `${filePath}|${hasStatSize ? fileSize : 0}:${Math.trunc(Number(st?.mtimeMs || 0))}`
      : "";
    if (fileSig && fileSig === this.lastTranscriptFileSig && this.parserState) {
      return false;
    }

    const preReadMetrics = this.readScrollMetrics();
    const prevHadItems = (this.parserState?.items?.length || 0) > 0;
    let didResetParser = false;
    let chunk = "";
    if (hasStatSize) {
      const prevByteOffset = this.parserState?.byteOffset || 0;
      const plan = planTranscriptRead({
        fileSize,
        prevByteOffset,
        hasState: Boolean(this.parserState),
        maxTailBytes: MAX_TRANSCRIPT_READ_BYTES,
      });

      if (plan.mode === "noop") {
        if (plan.resetState) {
          this.transientEmptyReadCount += 1;
          if (
            shouldIgnoreTransientEmptyTranscriptRead({
              prevByteOffset,
              prevItemCount: this.parserState?.items?.length || 0,
              nextLength: fileSize,
              consecutiveEmptyReads: this.transientEmptyReadCount,
            })
          ) {
            return false;
          }
          this.transientEmptyReadCount = 0;
          this.parserState = createParserState(kind);
          this.groupedItems = [];
          this.refreshGate.markTranscriptMutated();
          this.lastTranscriptFileSig = fileSig;
          return true;
        }
        this.lastTranscriptFileSig = fileSig;
        return false;
      }
      this.transientEmptyReadCount = 0;

      if (plan.mode === "full") {
        let full = "";
        try {
          full = await fs.readFile(filePath, "utf8");
        } catch {
          return false;
        }
        if (!this.refreshGate.isCurrentEpoch(epoch)) return false;
        if (typeof full !== "string") return false;
        if (full.length === 0 && prevHadItems && prevByteOffset > 0) {
          this.transientEmptyReadCount += 1;
          if (
            shouldIgnoreTransientEmptyTranscriptRead({
              prevByteOffset,
              prevItemCount: this.parserState?.items?.length || 0,
              nextLength: 0,
              consecutiveEmptyReads: this.transientEmptyReadCount,
            })
          ) {
            return false;
          }
        }
        const prevCharOffset = this.parserState?.charOffset || 0;
        if (!this.parserState || plan.resetState || full.length < prevCharOffset) {
          if (prevHadItems) didResetParser = true;
          this.parserState = createParserState(kind);
        }
        chunk = full.slice(this.parserState.charOffset || 0);
        this.parserState.charOffset = full.length;
        this.parserState.byteOffset = fileSize;
      } else {
        const sliceRes = await this.readFileByteSlice(
          filePath,
          plan.startByte,
          plan.length,
          fileSize,
          plan.mode,
        );
        if (!this.refreshGate.isCurrentEpoch(epoch)) return false;
        if (!sliceRes || typeof sliceRes.text !== "string") return false;
        if (sliceRes.fullFileFallback) {
          const fullText = sliceRes.text;
          const prevCharOffset = this.parserState?.charOffset || 0;
          if (plan.mode === "delta" && !plan.resetState && this.parserState && fullText.length >= prevCharOffset) {
            chunk = fullText.slice(prevCharOffset);
          } else {
            if (prevHadItems) didResetParser = true;
            this.parserState = createParserState(kind);
            if (fullText.length > MAX_TRANSCRIPT_READ_BYTES) {
              const tailed = fullText.slice(-MAX_TRANSCRIPT_READ_BYTES);
              const nlIdx = tailed.indexOf("\n");
              chunk = nlIdx >= 0 ? tailed.slice(nlIdx + 1) : "";
            } else {
              chunk = fullText;
            }
          }
          this.parserState.charOffset = fullText.length;
          this.parserState.byteOffset = fileSize;
        } else {
          if (!this.parserState || plan.resetState) {
            if (prevHadItems) didResetParser = true;
            this.parserState = createParserState(kind);
          }
          if (plan.dropLeadingPartial) {
            const nlIdx = sliceRes.text.indexOf("\n");
            chunk = nlIdx >= 0 ? sliceRes.text.slice(nlIdx + 1) : "";
          } else {
            chunk = sliceRes.text;
          }
          const readBytes = Number(sliceRes.bytesRead) || 0;
          const nextOffset = readBytes > 0 ? plan.startByte + readBytes : fileSize;
          this.parserState.byteOffset = nextOffset;
          this.parserState.charOffset = nextOffset;
        }
      }
    } else {
      let full = "";
      try {
        full = await fs.readFile(filePath, "utf8");
      } catch {
        return false;
      }
      if (!this.refreshGate.isCurrentEpoch(epoch)) return false;
      if (typeof full !== "string") return false;
      const prevByteOffset = this.parserState?.byteOffset || 0;
      if (full.length === 0 && prevHadItems && prevByteOffset > 0) {
        this.transientEmptyReadCount += 1;
        if (
          shouldIgnoreTransientEmptyTranscriptRead({
            prevByteOffset,
            prevItemCount: this.parserState?.items?.length || 0,
            nextLength: 0,
            consecutiveEmptyReads: this.transientEmptyReadCount,
          })
        ) {
          return false;
        }
      } else if (full.length > 0) {
        this.transientEmptyReadCount = 0;
      }
      if (!this.parserState || full.length < this.parserState.byteOffset) {
        if (prevHadItems) didResetParser = true;
        this.parserState = createParserState(kind);
      }
      if (full.length === this.parserState.byteOffset) return false;
      chunk = full.slice(this.parserState.byteOffset);
      this.parserState.byteOffset = full.length;
      this.parserState.charOffset = full.length;
    }

    if (fileSig) this.lastTranscriptFileSig = fileSig;
    if (!chunk) return false;

    const prevCount = this.parserState.items.length;
    const prevLast = prevCount > 0 ? this.parserState.items[prevCount - 1] : null;
    const prevLastSig = prevLast
      ? `${prevLast.id || ""}:${String(prevLast.markdown || "").length}:${String(prevLast.text || "").length}`
      : "";
    feedTranscriptChunk(this.parserState, chunk);
    this.groupedItems = groupChatItems(this.parserState.items);
    this.refreshGate.markTranscriptMutated();

    const nextCount = this.parserState.items.length;
    const nextLast = nextCount > 0 ? this.parserState.items[nextCount - 1] : null;
    const nextLastSig = nextLast
      ? `${nextLast.id || ""}:${String(nextLast.markdown || "").length}:${String(nextLast.text || "").length}`
      : "";
    if (nextCount > prevCount || nextLastSig !== prevLastSig || didResetParser) {
      const resolvedChatKey = chatKey || this.activeAgentKey || this.composerDraftKey;
      const hasPendingUser = this.getActivePendingUserMessages(resolvedChatKey).length > 0;
      if (nextLast?.kind === "assistant" && !hasPendingUser) {
        this.chatActivity?.clearAwaitingReply?.(resolvedChatKey);
      }
      const nowTs = Date.now();
      this.lastSettleActivityAt = nowTs;
      const metrics = this.readScrollMetrics();
      const nearBottom = metrics.nearBottom;
      const isAutoScrollActive = Boolean(
        this.pendingScrollToBottom ||
        (this.scrollFollowUpTask && nowTs < (this.autoScrollUntil || 0)),
      );
      const followDispatchedReply = shouldFollowDispatchedReply({
        followChatKey: this.followNextReplyChatKey,
        activeChatKey: resolvedChatKey,
        userScrolledUp: this.userScrolledUp,
      });
      const wasAtBottomBeforeReset = Boolean(
        didResetParser &&
        !this.userScrolledUp &&
        (preReadMetrics.nearBottom === true || this.lastKnownNearBottom),
      );
      const unexpectedTopReset = this.isUnexpectedTopReset(metrics, nowTs);
      if (wasAtBottomBeforeReset) {
        this.lastSliceStart = null;
      }
      if (
        wasAtBottomBeforeReset ||
        unexpectedTopReset ||
        followDispatchedReply ||
        shouldAutoScrollOnTranscriptUpdate({
          hasCompletedInitialScroll: this.hasCompletedInitialScroll,
          userScrolledUp: this.userScrolledUp,
          nearBottom,
        })
      ) {
        this.pendingScrollToBottom = true;
        this.hasUnreadBelow = false;
      } else {
        // Keep the user's reading viewport anchored when they are not at the bottom.
        if (!isAutoScrollActive) {
          this.autoScrollUntil = 0;
          if (nearBottom === false) {
            this.userScrolledUp = true;
          }
        }
        if (nearBottom !== true) {
          this.hasUnreadBelow = true;
        }
      }
      if (!unexpectedTopReset) {
        this.recordScrollObservation(metrics);
      }
    }
    return true;
  }

  async inspectBlockedCard(address, kind) {
    try {
      if (typeof terminalRows === "function") {
        const snap = terminalRows(address, 0, 120);
        if (snap && Array.isArray(snap.rows) && snap.rows.length > 0) {
          const lines = snap.rows.map((r) => (r.cells || []).map((c) => c.text || "").join(""));
          const card = parseBlockedCard(lines, kind);
          if (card) return card;
        }
      }
    } catch {
      // fall through to hc read
    }
    try {
      const res = await hc(["read", "--lines", "0", address]);
      const raw = typeof res === "string" ? res : res?.stdout || "";
      return parseBlockedCard(raw, kind);
    } catch {
      return null;
    }
  }

  cancelSlashCaptureTasks() {
    for (const task of this.slashCaptureTasks || []) {
      try { task?.cancel?.(); } catch {}
    }
    this.slashCaptureTasks = [];
  }

  async readTerminalScreenLines(address) {
    if (!address) return [];
    try {
      if (typeof terminalRows === "function") {
        // `terminalRows` indexes from row 0 (oldest scrollback) through the active screen at `total - 1`.
        // Probe `total` first so long sessions always read the trailing active screen, not stale row 0.
        const probe = terminalRows(address, 0, 1);
        const total = Number(probe?.total) || 0;
        const from = Math.max(0, total - 120);
        const snap = from > 0 ? terminalRows(address, from, 120) : terminalRows(address, 0, 120);
        if (snap && Array.isArray(snap.rows) && snap.rows.length > 0) {
          return snap.rows.map((r) => (r.cells || []).map((c) => c.text || "").join(""));
        }
      }
    } catch {
      // fall through to hc read
    }
    try {
      const res = await hc(["read", "--lines", "120", address]);
      const raw = typeof res === "string" ? res : res?.stdout || "";
      return raw ? raw.split(/\r?\n/) : [];
    } catch {
      return [];
    }
  }

  async sendSlashTerminalKeys(address, keysList, entryId, beforeLines, command, cx) {
    if (!address || !Array.isArray(keysList) || keysList.length === 0) return;
    try {
      for (const k of keysList) {
        await hc(["keys", address, k]);
      }
      cx.timer.after(220, (c) => c.spawn((sCx) => this.captureSlashCommandOutput(address, entryId, beforeLines, command, sCx)));
      cx.timer.after(700, (c) => c.spawn((sCx) => this.captureSlashCommandOutput(address, entryId, beforeLines, command, sCx)));
    } catch (err) {
      this.logger?.error?.("slash-keys", err);
    }
  }

  async captureSlashCommandOutput(address, entryId, beforeLines, command, cx) {
    if (!address || !this.activeAgent || this.activeAgent.address !== address) return;
    const afterLines = await this.readTerminalScreenLines(address);
    const parsed = extractSlashCommandTerminalOutput(beforeLines, afterLines, command);
    const entry = (this.slashOutputs || []).find((o) => o.id === entryId);
    if (!entry) return;
    const changed =
      entry.pending ||
      entry.output !== parsed.output ||
      entry.isInteractiveMenu !== parsed.isInteractiveMenu;
    entry.pending = false;
    entry.output = parsed.output;
    entry.isInteractiveMenu = parsed.isInteractiveMenu;
    entry.menuOptions = parsed.menuOptions;
    entry.beforeLines = beforeLines;
    if (changed) {
      this.rebuildVisibleRows();
      if (!this.userScrolledUp && !this.hasUnreadBelow && this.visibleRows.length > 0 && this.checkNearBottom() === true) {
        this.scrollToBottom(cx);
      }
      cx.notify();
    }
  }

  readScrollMetrics(thresholdPx = 44) {
    try {
      const offset = this.scrollHandle?.offset?.() || null;
      const viewport = this.scrollHandle?.viewport_size?.() || null;
      const content = this.scrollHandle?.content_size?.() || null;
      const nearBottom = computeIsNearBottom(offset, viewport, content, thresholdPx);
      const offsetY = Math.abs(Number(offset?.y) || 0);
      return { offset, viewport, content, offsetY, nearBottom };
    } catch {
      return { offset: null, viewport: null, content: null, offsetY: 0, nearBottom: null };
    }
  }

  recordScrollObservation(metrics = null) {
    const m = metrics || this.readScrollMetrics();
    if (m.nearBottom === null) return;
    this.lastKnownScrollOffsetY = m.offsetY;
    this.lastKnownNearBottom = m.nearBottom === true;
  }

  isUnexpectedTopReset(metrics = null, now = Date.now()) {
    const m = metrics || this.readScrollMetrics();
    return detectUnexpectedScrollTopReset({
      hasCompletedInitialScroll: this.hasCompletedInitialScroll,
      userScrolledUp: this.userScrolledUp,
      prevNearBottom: this.lastKnownNearBottom,
      prevOffsetY: this.lastKnownScrollOffsetY,
      curOffset: m.offset,
      viewportSize: m.viewport,
      contentSize: m.content,
      now,
      lastSettleActivityAt: this.lastSettleActivityAt,
      lastUserScrollInputAt: this.lastUserScrollInputAt,
    });
  }

  detectAndRecoverUnexpectedTopReset(cx, metrics = null, now = Date.now()) {
    if (!this.isUnexpectedTopReset(metrics, now)) return false;
    if (this.visibleRows.length === 0) return false;
    this.hasUnreadBelow = false;
    this.scrollToBottom(cx);
    cx?.notify?.();
    return true;
  }

  checkNearBottom() {
    return this.readScrollMetrics().nearBottom;
  }

  isNearBottom() {
    return this.checkNearBottom() === true;
  }

  scrollToBottom(cx = null) {
    if (!this.scrollHandle || this.visibleRows.length === 0) return;
    const now = Date.now();
    this.hasCompletedInitialScroll = true;
    this.hasUnreadBelow = false;
    this.lastSettleActivityAt = now;
    this.autoScrollUntil = now + 400;
    try {
      // Reveal the 1px trailing bottom anchor (direct child index === visibleRows.length)
      // so GPUI scrolls to the exact bottom edge after native layout.
      this.scrollHandle.scroll_to_item(this.visibleRows.length);
    } catch {}
    if (cx && typeof cx.timer?.after === "function") {
      try { this.scrollFollowUpTask?.cancel(); } catch {}
      this.scrollFollowUpTask = cx.timer.after(60, (c) => {
        this.scrollFollowUpTask = null;
        if (!this.userScrolledUp && Date.now() <= this.autoScrollUntil && this.visibleRows.length > 0) {
          this.lastSettleActivityAt = Date.now();
          try {
            this.scrollHandle.scroll_to_item(this.visibleRows.length);
          } catch {}
          c.notify();
          if (typeof c.timer?.after === "function") {
            this.scrollFollowUpTask = c.timer.after(120, (c2) => {
              this.scrollFollowUpTask = null;
              if (!this.userScrolledUp && this.visibleRows.length > 0) {
                const m = this.readScrollMetrics();
                if (m.nearBottom === false && Date.now() <= this.autoScrollUntil) {
                  this.lastSettleActivityAt = Date.now();
                  try {
                    this.scrollHandle.scroll_to_item(this.visibleRows.length);
                  } catch {}
                  c2.notify();
                } else {
                  this.recordScrollObservation(m);
                }
              }
              this.autoScrollUntil = 0;
            });
          } else {
            this.autoScrollUntil = 0;
          }
        } else {
          this.autoScrollUntil = 0;
        }
      });
    }
  }

  jumpToCheckpoint(rowIndex, cx) {
    if (!this.scrollHandle || !Array.isArray(this.visibleRows)) return;
    const clampedIdx = Math.max(0, Math.min(this.visibleRows.length - 1, Math.floor(Number(rowIndex) || 0)));
    this.lastUserScrollInputAt = Date.now();
    this.followNextReplyChatKey = null;
    this.autoScrollUntil = 0;
    this.pendingScrollToBottom = false;
    try { this.scrollFollowUpTask?.cancel(); } catch {}
    this.scrollFollowUpTask = null;
    this.userScrolledUp = clampedIdx < this.visibleRows.length - 1;
    try {
      this.scrollHandle.scroll_to_item(clampedIdx);
    } catch {}
    cx?.notify?.();
  }

  readChatScrollOverlayState(renderCtx) {
    const zoom = Math.max(0.25, Number(settings?.()?.zoom) || 1);
    let vp = null;
    try {
      vp = this.scrollHandle?.viewport_size?.() || null;
    } catch {}
    const logicalVpH =
      this.viewportHeight > 0
        ? this.viewportHeight
        : Math.max(120, Math.round((Number(vp?.height) || 480) / zoom));
    const trackHeight = Math.max(48, logicalVpH - 16);
    const checkpoints = computePromptCheckpoints(this.visibleRows, {
      contentWidth: this.contentWidth,
      trackHeight,
      expandedIds: this.expandedIds,
      allToolsExpanded: this.allToolsExpanded,
      fontSize: renderCtx?.chatFontSize || 13.5,
      isWindows: this.isWindows,
    });
    const hoveredCp = this.hoveredCheckpointId
      ? checkpoints.find((c) => c.id === this.hoveredCheckpointId) || null
      : null;
    return { trackHeight, checkpoints, hoveredCp };
  }

  getPreparedRow(item, rowId, scopeKey, widthBucket, fontSize) {
    if (!item || typeof item !== "object") return null;
    const isWindows = this.isWindows;
    if (item.kind === "assistant" || item.kind === "subagent_result") {
      const md = String(item.markdown || "");
      const cached = this.preparedRowCache?.get(item);
      if (
        cached
        && cached.kind === item.kind
        && cached.md === md
        && cached.rowId === rowId
        && cached.scopeKey === scopeKey
        && cached.widthBucket === widthBucket
        && cached.fontSize === fontSize
        && cached.isWindows === isWindows
      ) {
        return cached;
      }
      const rawSegments = segmentChatMarkdown(md);
      const segments = rawSegments.map((seg, segIdx) => {
        if (seg.kind === "code") {
          const codeText = String(seg.code || "");
          const fencedMd = codeText.length > 0 ? buildFencedCodeMarkdown(codeText, seg.lang) : "";
          const scopedId = fencedMd
            ? buildScopedTextViewId(`chat-tv-code-${rowId}-${segIdx}`, scopeKey, fencedMd)
            : "";
          return { ...seg, codeText, fencedMd, scopedId };
        }
        if (seg.kind === "table") {
          const headers = Array.isArray(seg.headers) ? seg.headers : [];
          const rows = Array.isArray(seg.rows) ? seg.rows : [];
          const alignments = Array.isArray(seg.alignments) ? seg.alignments : [];
          const { weights: colWeights } = computeTableColumnLayout(
            headers,
            rows,
            widthBucket,
            fontSize,
            { isWindows },
          );
          const colCount = colWeights.length;
          const headerIds = new Array(colCount);
          for (let c = 0; c < colCount; c += 1) {
            const raw = String(headers[c] || "");
            headerIds[c] = raw.trim()
              ? buildScopedTextViewId(`chat-tv-cell-${rowId}-${segIdx}-h-${c}`, scopeKey, raw)
              : "";
          }
          const rowCellIds = rows.map((row, rIdx) => {
            const ids = new Array(colCount);
            for (let c = 0; c < colCount; c += 1) {
              const raw = Array.isArray(row) ? String(row[c] || "") : "";
              ids[c] = raw.trim()
                ? buildScopedTextViewId(`chat-tv-cell-${rowId}-${segIdx}-${rIdx}-${c}`, scopeKey, raw)
                : "";
            }
            return ids;
          });
          return { ...seg, headers, rows, alignments, colWeights, colCount, headerIds, rowCellIds };
        }
        const mdText = String(seg.markdown || "");
        const scopedId = mdText.trim()
          ? buildScopedTextViewId(`chat-tv-md-${rowId}-${segIdx}`, scopeKey, mdText)
          : "";
        return { ...seg, mdText, scopedId };
      });
      const entry = { kind: item.kind, md, rowId, scopeKey, widthBucket, fontSize, isWindows, segments };
      this.preparedRowCache?.set(item, entry);
      return entry;
    }

    if (item.kind === "user" || item.kind === "thinking") {
      const rawText = String(item.text || "");
      const cached = this.preparedRowCache?.get(item);
      if (
        cached
        && cached.kind === item.kind
        && cached.rawText === rawText
        && cached.rowId === rowId
        && cached.scopeKey === scopeKey
      ) {
        return cached;
      }
      const escaped = rawText.trim().length > 0 ? escapePlainTextForMarkdown(rawText) : "";
      const prefix = item.kind === "user" ? `chat-tv-user-${rowId}` : `chat-tv-think-${rowId}`;
      const scopedId = escaped ? buildScopedTextViewId(prefix, scopeKey, escaped) : "";
      const entry = { kind: item.kind, rawText, rowId, scopeKey, escaped, scopedId };
      this.preparedRowCache?.set(item, entry);
      return entry;
    }

    return null;
  }

  renderSelectableMarkdown(scopedId, markdown, {
    font = "",
    fontSize = 13.5,
    lineHeight = CHAT_BODY_LINE_HEIGHT_MULT,
    textColor,
    align = "left",
    bold = false,
  } = {}) {
    return div()
      .w_full()
      .min_w(0)
      .when(Boolean(font), (el) => el.font_family(font))
      .text_size(fontSize)
      .line_height(lineHeight)
      .when(Boolean(textColor), (el) => el.text_color(textColor))
      .when(bold, (el) => el.font_semibold())
      .when(align === "center", (el) => el.text_center())
      .when(align === "right", (el) => el.text_right())
      .child(
        TextView.markdown(scopedId, String(markdown || ""))
          .selectable(true)
          .scrollable(false)
          .raw_html(false)
          .w_full()
          .on_link_click(this._onTextViewLinkClick)
          .on_selection_change(this._onTextViewSelectionChange)
      );
  }

  getActivePendingUserMessages(chatKey = null) {
    const key = chatKey || this.activeAgentKey || this.composerDraftKey;
    if (!key || !this.pendingUserMessages) return [];
    const list = this.pendingUserMessages.get(key);
    return Array.isArray(list) && list.length > 0 ? list : [];
  }

  addPendingUserMessage(chatKey, msg) {
    if (!chatKey || !msg || !this.pendingUserMessages) return;
    const prev = this.pendingUserMessages.get(chatKey) || [];
    const next = [...prev.slice(-7), msg];
    this.pendingUserMessages.delete(chatKey);
    this.pendingUserMessages.set(chatKey, next);
    while (this.pendingUserMessages.size > 32) {
      const oldest = this.pendingUserMessages.keys().next().value;
      if (oldest === undefined) break;
      this.pendingUserMessages.delete(oldest);
    }
  }

  removePendingUserMessage(chatKey, msgId) {
    if (!chatKey || !msgId || !this.pendingUserMessages) return false;
    const prev = this.pendingUserMessages.get(chatKey);
    if (!Array.isArray(prev) || prev.length === 0) return false;
    const next = prev.filter((m) => m && m.id !== msgId);
    if (next.length === prev.length) return false;
    if (next.length === 0) this.pendingUserMessages.delete(chatKey);
    else this.pendingUserMessages.set(chatKey, next);
    return true;
  }

  reconcileActivePendingMessages(chatKey = null, fallbackText = "") {
    const key = chatKey || this.activeAgentKey || this.composerDraftKey;
    if (!key || !this.pendingUserMessages) return false;
    const prev = this.pendingUserMessages.get(key);
    if (!Array.isArray(prev) || prev.length === 0) return false;
    const { remaining, reconciledRealIds } = reconcileOptimisticMessages(this.groupedItems, prev, {
      now: Date.now(),
      fallbackText,
    });
    for (const realId of reconciledRealIds) {
      if (realId) this.seenRowIds.add(realId);
    }
    if (remaining.length === prev.length) return false;
    if (remaining.length === 0) this.pendingUserMessages.delete(key);
    else this.pendingUserMessages.set(key, remaining);
    return true;
  }

  rebuildVisibleRows() {
    const allBase = this.groupedItems || [];
    const pending = this.getActivePendingUserMessages();
    const extras = this.slashOutputs || [];
    const all =
      pending.length > 0 || extras.length > 0
        ? [...allBase, ...pending, ...extras]
        : allBase;
    const preserveTopAnchor = Boolean(
      this.hasCompletedInitialScroll &&
      (this.userScrolledUp || this.checkNearBottom() === false),
    );
    const sliceStart = computeStableVisibleWindowStart(all.length, this.visibleLimit, {
      prevSliceStart: this.lastSliceStart,
      preserveTopAnchor,
    });
    this.lastSliceStart = all.length > 0 ? sliceStart : null;
    this.visibleRows = sliceStart > 0 ? all.slice(sliceStart) : all;

    // Track newly arriving rows for subtle upward glide + fade-in (skip initial history load)
    const now = Date.now();
    if (!this.hasLoadedInitialRows) {
      if (this.visibleRows.length > 0) {
        for (const r of this.visibleRows) {
          if (r?.id) this.seenRowIds.add(r.id);
        }
        this.hasLoadedInitialRows = true;
      }
    } else {
      for (const r of this.visibleRows) {
        if (!r?.id || this.seenRowIds.has(r.id)) continue;
        this.seenRowIds.add(r.id);
        this.rowEnterTimes.set(r.id, now);
      }
    }
    let latestToolGroupId = null;
    for (let i = this.visibleRows.length - 1; i >= 0; i -= 1) {
      if (this.visibleRows[i]?.kind === "tool_group") {
        latestToolGroupId = this.visibleRows[i].id;
        break;
      }
    }
    this.latestToolGroupId = latestToolGroupId;
  }

  isItemExpanded(item) {
    if (!item?.id) return false;
    if (item.kind === "tool_group" && this.allToolsExpanded) return true;
    return this.expandedIds.has(item.id);
  }

  toggleItemExpanded(id, cx) {
    if (!id) return;
    if (this.expandedIds.has(id)) {
      this.expandedIds.delete(id);
    } else {
      this.expandedIds.add(id);
    }
    this.rebuildVisibleRows();
    cx.notify();
  }

  switchToTerminal(cx) {
    const { activeTab, agent, pane } = this.resolveCurrentContext();
    if (!activeTab?.id) return;
    this.cancelPendingComposerFocus();
    const next = toggleTabChatMode(safeSharedObj(CHAT_VIEW_KEY), activeTab.id, "main-chat");
    setShared(CHAT_VIEW_KEY, next);
    run("layout.select", { stack: "main-stack", child: "main-terminal" });
    if (pane?.pane) run("pane.focus", { pane: pane.pane });
    else if (agent?.address) run("pane.focus", { terminal: agent.address });
    cx?.notify?.();
  }

  toggleChatTerminalView(cx) {
    const { activeTab, agent, pane, resolved } = this.resolveCurrentContext();
    if (!activeTab?.id || !resolved?.eligible) return false;
    const currentTarget = isMainChatVisible() ? "main-chat" : "main-terminal";
    const nextTarget = currentTarget === "main-chat" ? "main-terminal" : "main-chat";
    const nextOverrides = toggleTabChatMode(
      safeSharedObj(CHAT_VIEW_KEY),
      activeTab.id,
      currentTarget,
    );
    if (nextTarget === "main-terminal") {
      this.cancelPendingComposerFocus();
    }
    setShared(CHAT_VIEW_KEY, nextOverrides);
    run("layout.select", { stack: "main-stack", child: nextTarget });
    if (nextTarget === "main-terminal") {
      if (pane?.pane) run("pane.focus", { pane: pane.pane });
      else if (agent?.address) run("pane.focus", { terminal: agent.address });
    }
    cx?.notify?.();
    return true;
  }

  addAttachedFiles(paths, cx) {
    const next = normalizeAttachedPaths(this.attachedFiles, paths);
    if (next.length !== this.attachedFiles.length) {
      if (!this.composerDraftKey && this.activeAgentKey) {
        this.composerDraftKey = this.activeAgentKey;
      }
      this.attachedFiles = next;
      this.saveCurrentComposerDraft();
      cx?.notify?.();
    }
  }

  removeAttachedFile(targetPath, cx) {
    if (!this.composerDraftKey && this.activeAgentKey) {
      this.composerDraftKey = this.activeAgentKey;
    }
    this.attachedFiles = removeAttachedPath(this.attachedFiles, targetPath);
    this.saveCurrentComposerDraft();
    cx?.notify?.();
  }

  async pickFilesToAttach(cx) {
    try {
      if (typeof pickFiles === "function") {
        const picked = await pickFiles({ prompt: "Attach files", multiple: true });
        if (Array.isArray(picked) && picked.length > 0) {
          this.addAttachedFiles(picked, cx);
          return;
        }
        return;
      }
      const plat = typeof window === "function" ? window()?.platform : "linux";
      let paths = [];
      if (plat === "macos") {
        const r = await exec(
          "osascript",
          ["-e", 'set fs to choose file with multiple selections allowed\nset out to ""\nrepeat with f in fs\nset out to out & POSIX path of f & linefeed\nend repeat\nreturn out'],
          { timeout: 60000 },
        );
        if (r?.code === 0 && r.stdout) {
          paths = r.stdout.split("\n").map((s) => s.trim()).filter(Boolean);
        }
      } else if (plat !== "windows") {
        const r = await exec(
          "sh",
          [
            "-c",
            'if command -v zenity >/dev/null 2>&1; then zenity --file-selection --multiple --separator="\n" 2>/dev/null; elif command -v kdialog >/dev/null 2>&1; then kdialog --getopenfilename --multiple --separate-output 2>/dev/null; fi',
          ],
          { timeout: 60000 },
        );
        if (r?.code === 0 && r.stdout) {
          paths = r.stdout.split("\n").map((s) => s.trim()).filter(Boolean);
        }
      }
      if (paths.length > 0) {
        this.addAttachedFiles(paths, cx);
      }
    } catch {}
  }

  /**
   * Handle non-text clipboard pastes (`TextareaState` fires `paste_other` when
   * Ctrl+V / Cmd+V finds an image or file list instead of plain text).
   * Plain text paste is handled natively by `Textarea` across Windows/macOS/Linux.
   */
  async handleComposerPasteOther(cx) {
    const plat = typeof window === "function" ? window()?.platform : (this.isWindows ? "windows" : "linux");
    const dir = `${appHome()}/goddard/attachments`;

    if (plat === "windows" || this.isWindows) {
      // 1. Copied files from Windows Explorer (Clipboard FileDropList)
      try {
        const fileRes = await exec(
          "powershell.exe",
          [
            "-NoProfile",
            "-NonInteractive",
            "-STA",
            "-Command",
            "Add-Type -AssemblyName System.Windows.Forms; if ([System.Windows.Forms.Clipboard]::ContainsFileDropList()) { [System.Windows.Forms.Clipboard]::GetFileDropList() | ForEach-Object { Write-Output $_ } }",
          ],
          { timeout: 4000 },
        );
        if (fileRes?.code === 0 && fileRes.stdout?.trim()) {
          const paths = fileRes.stdout.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
          if (paths.length > 0) {
            this.addAttachedFiles(paths, cx);
            return true;
          }
        }
      } catch {}

      // 2. Copied screenshot / bitmap image from Windows Clipboard
      try {
        await fs.mkdir(dir, { recursive: true });
        const outPath = `${dir}/paste-${Date.now()}.png`;
        const winOutPath = outPath.replace(/\//g, "\\").replace(/'/g, "''");
        const imgRes = await exec(
          "powershell.exe",
          [
            "-NoProfile",
            "-NonInteractive",
            "-STA",
            "-Command",
            `Add-Type -AssemblyName System.Windows.Forms; Add-Type -AssemblyName System.Drawing; $img = [System.Windows.Forms.Clipboard]::GetImage(); if ($null -ne $img) { $img.Save('${winOutPath}', [System.Drawing.Imaging.ImageFormat]::Png); $img.Dispose(); exit 0 } else { exit 1 }`,
          ],
          { timeout: 5000 },
        );
        if (imgRes?.code === 0 && (await fs.exists(outPath))) {
          this.addAttachedFiles([outPath], cx);
          return true;
        }
      } catch {}
      return false;
    }

    if (plat === "macos") {
      try {
        await fs.mkdir(dir, { recursive: true });
        const outPath = `${dir}/paste-${Date.now()}.png`;
        const imgRes = await exec(
          "osascript",
          [
            "-e",
            `try\nset imgData to the clipboard as «class PNGf»\nset outFile to open for access (POSIX file "${outPath}") with write permission\nset eof outFile to 0\nwrite imgData to outFile\nclose access outFile\nreturn "ok"\non error\nreturn ""\nend try`,
          ],
          { timeout: 4000 },
        );
        if (imgRes?.code === 0 && imgRes.stdout?.trim() === "ok" && (await fs.exists(outPath))) {
          this.addAttachedFiles([outPath], cx);
          return true;
        }
      } catch {}
      return false;
    }

    // Linux (Wayland wl-paste / X11 xclip)
    try {
      const uriRes = await exec(
        "sh",
        [
          "-c",
          'if command -v wl-paste >/dev/null 2>&1; then ' +
            'types=$(wl-paste --list-types 2>/dev/null); ' +
            'if printf "%s" "$types" | grep -q "^text/uri-list"; then wl-paste --type text/uri-list 2>/dev/null; ' +
            'elif printf "%s" "$types" | grep -q "^x-special/gnome-copied-files"; then wl-paste --type x-special/gnome-copied-files 2>/dev/null; fi; ' +
          'elif command -v xclip >/dev/null 2>&1; then ' +
            'targets=$(xclip -selection clipboard -t TARGETS -o 2>/dev/null); ' +
            'if printf "%s" "$targets" | grep -q "^text/uri-list"; then xclip -selection clipboard -t text/uri-list -o 2>/dev/null; ' +
            'elif printf "%s" "$targets" | grep -q "^x-special/gnome-copied-files"; then xclip -selection clipboard -t x-special/gnome-copied-files -o 2>/dev/null; fi; ' +
          'fi',
        ],
        { timeout: 3000 },
      );
      if (uriRes?.code === 0 && uriRes.stdout?.trim()) {
        const filePaths = parseClipboardFileUris(uriRes.stdout);
        if (filePaths.length > 0) {
          this.addAttachedFiles(filePaths, cx);
          return true;
        }
      }
    } catch {}

    try {
      await fs.mkdir(dir, { recursive: true });
      const outPath = `${dir}/paste-${Date.now()}.png`;
      const imgRes = await exec(
        "sh",
        [
          "-c",
          'if command -v wl-paste >/dev/null 2>&1 && wl-paste --list-types 2>/dev/null | grep -q "^image/png"; then wl-paste --type image/png > "$1"; ' +
          'elif command -v xclip >/dev/null 2>&1 && xclip -selection clipboard -t TARGETS -o 2>/dev/null | grep -q "^image/png"; then xclip -selection clipboard -t image/png -o > "$1" 2>/dev/null; ' +
          'else exit 1; fi',
          "sh",
          outPath,
        ],
        { timeout: 4000 },
      );
      if (imgRes?.code === 0 && (await fs.exists(outPath))) {
        this.addAttachedFiles([outPath], cx);
        return true;
      }
    } catch {}
    return false;
  }

  getSendActions() {
    const custom = safeSharedObj("goddard.layoutSettings");
    if (Array.isArray(custom.sendActions)) {
      return normalizeSendActions(custom.sendActions);
    }
    return DEFAULT_SEND_ACTIONS.map((a) => ({ ...a }));
  }

  async sendActionMessage(action, cx) {
    if (!action) return;
    const { activeTab, agent } = this.resolveCurrentContext();
    if (!agent?.address) return;
    const raw = this.composer?.value?.() ?? "";
    const combined = composeActionMessage(action.prompt, raw);
    const text = formatMessageWithAttachments(combined, this.attachedFiles);
    if (!text) return;

    const sendDraftKey = buildChatDraftKey(activeTab?.id, agent.address);
    const savedAttachments = [...this.attachedFiles];
    this.activeQuickMenu = null;
    this.resetModelMenuState();
    this.modelTriggerAnchor = null;

    if (shouldQueueComposerMessage({ agentStatus: agent.status, isSending: this.chatActivity?.isSending?.(sendDraftKey), isSlash: false })) {
      if (sendDraftKey) {
        this.messageQueue.enqueue(sendDraftKey, {
          rawText: combined,
          attachments: savedAttachments,
          text,
          now: Date.now(),
        });
        this.draftStore.delete(sendDraftKey);
      }
      if (!this.composerDraftKey || this.composerDraftKey === sendDraftKey) {
        try { this.pasteCaretTask?.cancel(); } catch {}
        this.pasteCaretTask = null;
        this.slashOpen = false;
        this.attachedFiles = [];
        this.typed = ["", ""];
        this.composerHasText = false;
        this.setComposerValueSilently("");
        this.lastComposerCaret = 0;
      }
      cx.notify();
      return;
    }

    if (this.chatActivity?.isSending?.(sendDraftKey)) return;

    if (sendDraftKey) {
      this.draftStore.delete(sendDraftKey);
    }
    if (!this.composerDraftKey || this.composerDraftKey === sendDraftKey) {
      try { this.pasteCaretTask?.cancel(); } catch {}
      this.pasteCaretTask = null;
      this.slashOpen = false;
      this.attachedFiles = [];
      this.typed = ["", ""];
      this.composerHasText = false;
      this.setComposerValueSilently("");
      this.lastComposerCaret = 0;
    }

    await this.dispatchMessageToAgent({
      agentAddress: agent.address,
      chatKey: sendDraftKey,
      text,
      rawText: combined,
      attachments: savedAttachments,
      isSlash: false,
      beforeSlashLines: null,
      fromQueueItem: null,
      cx,
    });
  }

  async sendComposerMessage(cx, { fromSubmit = false } = {}) {
    const raw = this.composer?.value?.() ?? "";
    const cleaned = fromSubmit ? stripSubmitNewline(raw, this.typed?.[0]) : raw;
    const text = formatMessageWithAttachments(cleaned, this.attachedFiles);
    if (!text) {
      if (fromSubmit && raw) {
        try { this.pasteCaretTask?.cancel(); } catch {}
        this.pasteCaretTask = null;
        this.setComposerValueSilently("");
        this.lastComposerCaret = 0;
        this.typed = ["", ""];
        this.composerHasText = false;
        if (this.composerDraftKey) {
          this.draftStore.delete(this.composerDraftKey);
        }
        cx.notify();
      }
      return;
    }
    const { activeTab, agent } = this.resolveCurrentContext();
    if (!agent?.address) return;
    const sendDraftKey = buildChatDraftKey(activeTab?.id, agent.address);

    const isSlash = isSlashCommandMessage(text);
    const savedDraftText = cleaned;
    const savedAttachments = [...this.attachedFiles];

    // Queue non-slash messages submitted while the agent is still working so the user
    // can inspect, send now, edit, or delete them without disrupting the active turn.
    if (shouldQueueComposerMessage({ agentStatus: agent.status, isSending: this.chatActivity?.isSending?.(sendDraftKey), isSlash })) {
      if (sendDraftKey) {
        this.messageQueue.enqueue(sendDraftKey, {
          rawText: savedDraftText,
          attachments: savedAttachments,
          text,
          now: Date.now(),
        });
        this.draftStore.delete(sendDraftKey);
      }
      if (!this.composerDraftKey || this.composerDraftKey === sendDraftKey) {
        try { this.pasteCaretTask?.cancel(); } catch {}
        this.pasteCaretTask = null;
        this.slashOpen = false;
        this.attachedFiles = [];
        this.typed = ["", ""];
        this.composerHasText = false;
        this.setComposerValueSilently("");
        this.lastComposerCaret = 0;
      }
      cx.notify();
      return;
    }

    if (this.chatActivity?.isSending?.(sendDraftKey)) return;

    const beforeSlashLines = isSlash ? await this.readTerminalScreenLines(agent.address) : null;
    if (sendDraftKey) {
      this.draftStore.delete(sendDraftKey);
      if (isSlash && /^\/(?:clear|new)(?:\s|$)/i.test(text)) {
        this.messageQueue.clearChat(sendDraftKey);
      }
    }
    if (!this.composerDraftKey || this.composerDraftKey === sendDraftKey) {
      try { this.pasteCaretTask?.cancel(); } catch {}
      this.pasteCaretTask = null;
      this.slashOpen = false;
      this.attachedFiles = [];
      this.typed = ["", ""];
      this.composerHasText = false;
      this.setComposerValueSilently("");
      this.lastComposerCaret = 0;
    }

    await this.dispatchMessageToAgent({
      agentAddress: agent.address,
      chatKey: sendDraftKey,
      text,
      rawText: savedDraftText,
      attachments: savedAttachments,
      isSlash,
      beforeSlashLines,
      fromQueueItem: null,
      cx,
    });
  }

  async dispatchMessageToAgent({
    agentAddress,
    chatKey,
    text,
    rawText = "",
    attachments = [],
    isSlash = false,
    beforeSlashLines = null,
    fromQueueItem = null,
    cx,
  }) {
    if (!agentAddress || !text) return;
    let slashEntryId = null;
    const isStillActive = () => !this.closed && (!chatKey || !this.activeAgentKey || this.activeAgentKey === chatKey);
    const startNow = Date.now();
    this.chatActivity?.beginSend?.(chatKey, {
      now: startNow,
      awaitingMs: isSlash ? 2200 : 12000,
    });
    if (isStillActive()) {
      this.userScrolledUp = false;
      this.hasUnreadBelow = false;
      this.lastSliceStart = null;
      this.pendingScrollToBottom = true;
      this.followNextReplyChatKey = !isSlash && chatKey ? chatKey : null;
    }
    let sendSucceeded = false;

    let optimisticMsg = null;
    if (isSlash) {
      if (chatKey && /^\/(?:clear|new)(?:\s|$)/i.test(text)) {
        this.pendingUserMessages?.delete?.(chatKey);
      }
      if (isStillActive()) {
        slashEntryId = `slash-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const entry = {
          id: slashEntryId,
          kind: "slash_output",
          command: text,
          output: "",
          pending: true,
          isInteractiveMenu: false,
          menuOptions: [],
          beforeLines: beforeSlashLines || [],
          ts: Date.now(),
        };
        this.slashOutputs = [...(this.slashOutputs || []).slice(-11), entry];
        this.rebuildVisibleRows();
      }
    } else if (chatKey) {
      let baseUserCount = 0;
      for (const it of this.groupedItems || []) {
        if (it?.kind === "user") baseUserCount += 1;
      }
      this.optimisticMsgSeq = (this.optimisticMsgSeq || 0) + 1;
      optimisticMsg = createOptimisticUserMessage({
        text,
        chatKey,
        baseItemCount: (this.groupedItems || []).length,
        baseUserCount,
        now: startNow,
        seq: this.optimisticMsgSeq,
      });
      if (optimisticMsg) {
        if (isStillActive()) {
          const shouldLaunchFlight =
            (this.visibleRows?.length || 0) === 0 &&
            this.mascotEmptyReadyChatKey === chatKey &&
            !this.mascotDockFlight &&
            this.mascotDockFlightPlayedChatKey !== chatKey;
          if (shouldLaunchFlight) {
            this.startMascotDockFlight(startNow);
          }
        }
        this.addPendingUserMessage(chatKey, optimisticMsg);
        if (isStillActive()) {
          this.rebuildVisibleRows();
          this.scrollToBottom(cx);
        }
      }
    }
    cx.notify();

    try {
      await hc(["send", "--force", "--json", agentAddress, text]);
      sendSucceeded = true;
    } catch (err) {
      this.logger?.error?.("send-message", err);
      this.chatActivity?.failSend?.(chatKey);
      if (this.followNextReplyChatKey === chatKey) {
        this.followNextReplyChatKey = null;
      }
      if (optimisticMsg && chatKey) {
        this.removePendingUserMessage(chatKey, optimisticMsg.id);
        if (isStillActive()) {
          this.rebuildVisibleRows();
          if ((this.visibleRows?.length || 0) === 0) {
            this.mascotDockFlight = null;
            this.mascotDockPresence = 0;
            this.mascotDockLastNow = 0;
            if (this.mascotDockFlightPlayedChatKey === chatKey) {
              this.mascotDockFlightPlayedChatKey = null;
            }
          }
        }
      }
      if (fromQueueItem && chatKey) {
        this.messageQueue.unshift(chatKey, fromQueueItem);
      } else if (chatKey) {
        const curText = this.composer?.value?.() ?? "";
        const canRestoreComposer = !this.closed && (!this.composerDraftKey || this.composerDraftKey === chatKey) && !curText;
        if (canRestoreComposer) {
          try { this.pasteCaretTask?.cancel(); } catch {}
          this.pasteCaretTask = null;
          this.attachedFiles = [...attachments];
          this.typed = [rawText, rawText];
          this.composerHasText = Boolean(rawText.trim());
          this.setComposerValueSilently(rawText);
          try {
            this.composer?.set_selected_range?.({
              start: rawText.length,
              end: rawText.length,
            });
          } catch {}
          this.lastComposerCaret = rawText.length;
          this.saveCurrentComposerDraft();
        } else {
          this.draftStore.save(chatKey, {
            text: rawText,
            attachedFiles: [...attachments],
            selectedRange: { start: rawText.length, end: rawText.length },
          });
        }
      }
      try {
        notify({
          title: "Could not send message",
          body: String(err?.message || err || "Terminal command timed out"),
          level: "error",
        });
      } catch {}
    } finally {
      this.chatActivity?.finishSend?.(chatKey, {
        succeeded: sendSucceeded,
        isSlash,
        now: Date.now(),
        awaitingMs: 12000,
      });
      if (isStillActive()) {
        if (sendSucceeded && !isSlash && !this.userScrolledUp && this.visibleRows.length > 0) {
          this.scrollToBottom(cx);
        }
        const forceLocateSession =
          !this.sessionPath || /^\/(?:clear|new|resume)(?:\s|$)/i.test(text);
        this.cancelDispatchRefreshTasks();
        const refreshDelays = forceLocateSession ? [150, 600, 1400, 2600] : [150, 600, 1500];
        for (const delay of refreshDelays) {
          const task = cx.timer.after(delay, (c) => {
            if (this.closed || (chatKey && this.activeAgentKey && this.activeAgentKey !== chatKey)) return;
            c.spawn((sCx) => this.refreshTranscript(sCx, { forceLocate: forceLocateSession || !this.sessionPath }));
          });
          this.dispatchRefreshTasks.push(task);
        }
        if (isSlash && slashEntryId) {
          this.cancelSlashCaptureTasks();
          for (const delay of [260, 650, 1300, 2200]) {
            const tHandle = cx.timer.after(delay, (c) => {
              if (this.closed || (chatKey && this.activeAgentKey && this.activeAgentKey !== chatKey)) return;
              c.spawn((sCx) => this.captureSlashCommandOutput(agentAddress, slashEntryId, beforeSlashLines || [], text, sCx));
            });
            this.slashCaptureTasks.push(tHandle);
          }
        }
      }
      cx.notify();
    }
  }

  async sendQueuedMessageNow(chatKey, itemId, cx) {
    if (!chatKey || !itemId || this.chatActivity?.isSending?.(chatKey)) return;
    const { activeTab, agent } = this.resolveCurrentContext();
    const activeKey = buildChatDraftKey(activeTab?.id, agent?.address);
    if (!agent?.address || activeKey !== chatKey) return;
    const item = this.messageQueue.remove(chatKey, itemId);
    if (!item) return;
    await this.dispatchMessageToAgent({
      agentAddress: agent.address,
      chatKey,
      text: item.text,
      rawText: item.rawText,
      attachments: item.attachments,
      isSlash: false,
      beforeSlashLines: null,
      fromQueueItem: item,
      cx,
    });
  }

  editQueuedMessage(chatKey, itemId, cx) {
    if (!chatKey || !itemId) return;
    const item = this.messageQueue.remove(chatKey, itemId);
    if (!item) return;
    const curText = this.composer?.value?.() ?? "";
    const mergedText = curText.trim()
      ? (item.rawText.trim() ? `${item.rawText}\n${curText}` : curText)
      : item.rawText;
    const mergedAttachments = Array.from(new Set([...(item.attachments || []), ...(this.attachedFiles || [])]));
    try { this.pasteCaretTask?.cancel(); } catch {}
    this.pasteCaretTask = null;
    this.attachedFiles = mergedAttachments;
    this.typed = [mergedText, mergedText];
    this.composerHasText = Boolean(mergedText.trim());
    this.setComposerValueSilently(mergedText);
    try {
      this.composer?.set_selected_range?.({
        start: mergedText.length,
        end: mergedText.length,
      });
    } catch {}
    this.lastComposerCaret = mergedText.length;
    this.saveCurrentComposerDraft();
    try { this.composer?.focus?.(); } catch {}
    cx?.notify?.();
  }

  deleteQueuedMessage(chatKey, itemId, cx) {
    if (!chatKey || !itemId) return;
    const removed = this.messageQueue.remove(chatKey, itemId);
    if (removed) cx?.notify?.();
  }

  maybeFlushQueuedMessage(activeTab, agent, cx) {
    if (this.closed || !agent?.address) return;
    const chatKey = buildChatDraftKey(activeTab?.id, agent.address);
    if (!chatKey) return;
    const hasQueued = this.messageQueue.count(chatKey) > 0;
    const isSending = Boolean(this.chatActivity?.isSending?.(chatKey));
    const isFlushing = Boolean(this.flushingQueueByChat?.has?.(chatKey));
    const canFlush = canAutoFlushQueuedMessage({
      agentStatus: agent.status,
      isSending,
      isFlushing,
      hasBlockedCard: Boolean(this.blockedCard),
      hasQueued,
    });
    if (!canFlush) return;
    if (
      shouldDeferQueueAutoFlush({
        now: Date.now(),
        queueFlushAwaitingWorkUntil: this.chatActivity?.getQueueFlushAwaitingWorkUntil?.(chatKey) || 0,
        agentStatus: agent.status,
        awaitingReplyUntil: this.chatActivity?.getAwaitingReplyUntil?.(chatKey) || 0,
      })
    ) {
      return;
    }

    const nextItem = this.messageQueue.shift(chatKey);
    if (!nextItem) return;
    if (!this.flushingQueueByChat) this.flushingQueueByChat = new Set();
    this.flushingQueueByChat.add(chatKey);
    this.chatActivity?.setQueueFlushAwaitingWorkUntil?.(chatKey, Date.now() + 4000);
    cx.spawn(async (sCx) => {
      try {
        await this.dispatchMessageToAgent({
          agentAddress: agent.address,
          chatKey,
          text: nextItem.text,
          rawText: nextItem.rawText,
          attachments: nextItem.attachments,
          isSlash: false,
          beforeSlashLines: null,
          fromQueueItem: nextItem,
          cx: sCx,
        });
      } finally {
        this.flushingQueueByChat?.delete?.(chatKey);
      }
    });
  }

  async interruptAgent(cx) {
    const { agent } = this.resolveCurrentContext();
    if (!agent?.address) return;
    try {
      await hc(["keys", agent.address, "Ctrl+c"]);
    } catch (err) {
      this.logger?.error?.("interrupt-agent", err);
    }
    cx.notify();
  }

  async submitCardOption(option, cx) {
    const { agent } = this.resolveCurrentContext();
    const card = this.blockedCard;
    if (!agent?.address || !option) return;

    if (card?.multiSelect) {
      const keys = option.toggleKeys || option.submitKeys || [];
      if (keys.length === 0) return;
      try {
        // Optimistic toggle & cursor update so visual state reflects the click immediately
        option.checked = !option.checked;
        for (const o of card.options || []) {
          o.selected = o.index === option.index;
        }
        cx.notify();
        for (const k of keys) {
          await hc(["keys", agent.address, k]);
        }
        cx.timer.after(140, (c) => c.spawn((sCx) => this.refreshTranscript(sCx, { forceLocate: false })));
      } catch (err) {
        this.logger?.error?.("toggle-card-option", err);
      }
      cx.notify();
      return;
    }

    if (!option?.submitKeys?.length) return;
    this.submittingOptionIndex = option.index;
    cx.notify();
    try {
      for (const k of option.submitKeys) {
        await hc(["keys", agent.address, k]);
      }
      this.blockedCard = null;
      this.submittingOptionIndex = null;
      cx.timer.after(200, (c) => c.spawn((sCx) => this.refreshTranscript(sCx, { forceLocate: false })));
    } catch (err) {
      this.submittingOptionIndex = null;
      this.logger?.error?.("submit-card-option", err);
    }
    cx.notify();
  }

  async confirmBlockedCard(cx) {
    const { agent } = this.resolveCurrentContext();
    const card = this.blockedCard;
    if (!agent?.address || !card) return;
    const keys = Array.isArray(card.confirmKeys) && card.confirmKeys.length > 0 ? card.confirmKeys : ["Enter"];
    try {
      for (const k of keys) {
        await hc(["keys", agent.address, k]);
      }
      this.blockedCard = null;
      this.submittingOptionIndex = null;
      cx.timer.after(200, (c) => c.spawn((sCx) => this.refreshTranscript(sCx, { forceLocate: false })));
    } catch (err) {
      this.logger?.error?.("confirm-blocked-card", err);
    }
    cx.notify();
  }

  handleMarkdownLinkClick(rawUrl, cx) {
    const url = String(rawUrl || "").trim();
    if (!url) return;
    if (/^file:\/\//i.test(url)) {
      let decoded = url.replace(/^file:\/\//i, "");
      let line = null;
      const hashIdx = decoded.indexOf("#");
      if (hashIdx >= 0) {
        const frag = decoded.slice(hashIdx + 1);
        decoded = decoded.slice(0, hashIdx);
        const lineMatch = /^L(\d+)/i.exec(frag);
        if (lineMatch) line = Number(lineMatch[1]);
      }
      try {
        decoded = decodeURIComponent(decoded);
      } catch {}
      if (decoded) {
        setShared("files-search.select", {
          root: this.activeSpaceFolder || "",
          path: decoded,
          line,
          ts: Date.now(),
        });
        run("layout.select", { stack: "panel-body", child: "files" });
        run("layout.show", { id: "panel" });
        cx?.notify?.();
      }
      return;
    }
    const classified = classifyMarkdownLink(url);
    if (classified.kind === "external") {
      try {
        cx?.open_url?.(classified.url);
      } catch {}
      return;
    }
    if (classified.kind === "relative" && this.activeSpaceFolder) {
      const cleanRel = classified.url.split("#")[0].split("?")[0];
      if (cleanRel) {
        const base = this.activeSpaceFolder.replace(/\/+$/, "");
        setShared("files-search.select", {
          root: this.activeSpaceFolder,
          path: `${base}/${cleanRel.replace(/^\/+/, "")}`,
          line: null,
          ts: Date.now(),
        });
        run("layout.select", { stack: "panel-body", child: "files" });
        run("layout.show", { id: "panel" });
        cx?.notify?.();
      }
    }
  }

  openToolFile(call, cx) {
    if (!call?.filePath) return;
    const root = this.activeSpaceFolder || "";
    if (call.category === "edit") {
      setShared("changes-review.focus", { path: call.filePath, ts: Date.now() });
      run("layout.select", { stack: "panel-body", child: "changes" });
      run("layout.show", { id: "panel" });
    } else {
      setShared("files-search.select", {
        root,
        path: call.filePath,
        line: null,
        ts: Date.now(),
      });
      run("layout.select", { stack: "panel-body", child: "files" });
      run("layout.show", { id: "panel" });
    }
    cx.notify();
  }

  copyText(id, text, cx) {
    try {
      cx.write_to_clipboard(String(text || ""));
      this.copiedId = id;
      try { this.copiedResetTask?.cancel(); } catch {}
      this.copiedResetTask = cx.timer.after(1500, (cx) => {
        this.copiedId = null;
        this.copiedResetTask = null;
        cx.notify();
      });
      cx.notify();
    } catch {}
  }

  // -------------------------------------------------------------------------
  // Rendering
  // -------------------------------------------------------------------------

  renderBreathingDot(color, boxSize = 16) {
    const f = computeBreathingDotFrame(this.breathPhase, boxSize);
    return div()
      .relative()
      .flex()
      .items_center()
      .justify_center()
      .w(f.box)
      .h(f.box)
      .flex_none()
      .child(
        div()
          .absolute()
          .w(f.haloSize)
          .h(f.haloSize)
          .rounded_full()
          .bg(withHexAlpha(color, f.haloAlpha))
      )
      .child(
        div()
          .w(f.coreSize)
          .h(f.coreSize)
          .rounded_full()
          .bg(color)
      );
  }

  columnPad() {
    const total = Math.max(
      320,
      Number(this.rootWidth > 0 ? this.rootWidth : this.contentWidth) || CHAT_COLUMN_MAX_WIDTH,
    );
    const inner = computeEffectiveColumnWidth(total);
    return Math.max(CHAT_COLUMN_MIN_PAD, Math.floor((total - inner) / 2));
  }

  getLayoutSettings() {
    let opts = {};
    try {
      const rawOpts = typeof layoutOptions === "function" ? layoutOptions() : null;
      if (rawOpts && typeof rawOpts === "object") opts = rawOpts;
    } catch {}
    const custom = safeSharedObj("goddard.layoutSettings");
    const previewFont = typeof props?.()?.previewChatFont === "string" ? props().previewChatFont.trim() : "";
    const customFont = typeof custom.chatFont === "string" ? custom.chatFont.trim() : "";
    const chatFont = previewFont || customFont;
    const SIZE_MAP = { small: 12, medium: 13.5, large: 15, xl: 17 };
    const optSizeKey = typeof opts.chat_font_size === "string" ? opts.chat_font_size.toLowerCase() : "";
    const chatFontSize = SIZE_MAP[optSizeKey] ?? 13.5;
    return { chatFont, uiFont: "", chatFontSize };
  }

  renderRow(item, renderCtx, cx, isLast = false, rowIndex = 0) {
    if (!item) return div().w_full().flex_none();
    const { p, chatFont, chatFontSize } = renderCtx;
    const enteredAt = item.id ? this.rowEnterTimes?.get(item.id) : null;
    const motion = enteredAt ? computeRowEnterMotion(enteredAt) : null;
    const rowId = item.id || `chat-row-${rowIndex}`;
    const body = this.renderItemBody(item, renderCtx, cx, rowId);
    const isExpandable = item.kind === "tool_group";
    return h_flex()
      .id(rowId)
      .w_full()
      .flex_none()
      .px(CHAT_COLUMN_MIN_PAD)
      .justify_center()
      .pt(5)
      .pb(isLast ? 14 : 5)
      .when(Boolean(chatFont), (el) => el.font_family(chatFont))
      .text_size(chatFontSize)
      .line_height(CHAT_BODY_LINE_HEIGHT_MULT)
      .text_color(p.inkPrimary)
      .when(Boolean(motion && !motion.done), (el) =>
        el.opacity(motion.opacity).pt(5 + motion.offsetY),
      )
      .when(isExpandable, (el) =>
        el.on_click((_e, clickCx) => this.toggleItemExpanded(item.id, clickCx)),
      )
      .when(isLast, (el) =>
        el.on_size_change((size, sCx) => {
          const h = Math.round(size?.height || 0);
          if (h > 0 && Math.abs(h - this.lastRowMeasuredH) >= 4) {
            this.lastRowMeasuredH = h;
            if (!this.userScrolledUp && Date.now() < this.autoScrollUntil && this.visibleRows.length > 0) {
              try {
                this.scrollHandle.scroll_to_item(this.visibleRows.length);
              } catch {}
              sCx.notify();
            }
          }
        }),
      )
      .on_mouse_down("right", (e, rCx) => this.handleRowSecondaryClick(rowId, e, rCx))
      .child(
        v_flex()
          .flex_1()
          .max_w(CHAT_COLUMN_MAX_WIDTH)
          .min_w(0)
          .child(body),
      );
  }

  renderItemBody(item, renderCtx, cx, rowId = null) {
    const { t, p, fonts, mono, chatFont, chatFontSize, widthBucket, scopeKey } = renderCtx;
    const resolvedRowId = rowId || item?.id || "row";
    const bodyFont = chatFont || fonts.sans;

    if (item.kind === "user") {
      const titleSize = Math.max(19, Math.min(21, chatFontSize + 6));
      const prepared = this.getPreparedRow(item, resolvedRowId, scopeKey, widthBucket, chatFontSize);
      return v_flex()
        .w_full()
        .min_w(0)
        .pt(14)
        .pb(6)
        .border_t(1)
        .border_color(p.line)
        .child(
          prepared?.scopedId
            ? this.renderSelectableMarkdown(
                prepared.scopedId,
                prepared.escaped,
                {
                  font: fonts.sans,
                  fontSize: titleSize,
                  lineHeight: 1.32,
                  textColor: p.inkPrimary,
                  bold: true,
                },
              )
            : div().w_full()
        );
    }

    if (item.kind === "assistant") {
      const copied = this.copiedId === item.id;
      const prepared = this.getPreparedRow(item, resolvedRowId, scopeKey, widthBucket, chatFontSize);
      const segments = prepared?.segments || [];
      const isLastRow = this.visibleRows?.[this.visibleRows.length - 1]?.id === item.id;
      const rowAgent = renderCtx.agent || this.activeAgent;
      const rowChatKey = renderCtx.chatKey || this.activeAgentKey;
      const isStreaming = Boolean(
        isLastRow && (rowAgent?.status === "working" || this.chatActivity?.isSending?.(rowChatKey))
      );

      return v_flex()
        .w_full()
        .min_w(0)
        .gap(10)
        .pt(4)
        .pb(6)
        .font_family(bodyFont)
        .child(
          h_flex()
            .w_full()
            .items_center()
            .justify_between()
            .child(
              h_flex()
                .items_center()
                .gap(8)
                .child(
                  renderHardwareLed({
                    tone: isStreaming ? "pulse" : "green",
                    size: 8,
                    palette: p,
                  })
                )
                .child(
                  div()
                    .font_family(fonts.sans)
                    .text_size(12.5)
                    .font_medium()
                    .text_color(isStreaming ? p.signalRedInk : p.inkSecondary)
                    .child(isStreaming ? "Working" : "Answer")
                )
                .when(copied, (el) =>
                  el.child(
                    div()
                      .font_family(fonts.sans)
                      .text_size(11)
                      .font_medium()
                      .text_color(p.instrumentGreenInk)
                      .child("Copied")
                  )
                )
            )
            .when(Boolean(item.markdown), (el) =>
              el.child(
                h_flex()
                  .id(`answer-copy-${resolvedRowId}`)
                  .h(22)
                  .px(8)
                  .gap(4)
                  .items_center()
                  .rounded(RADIUS_SM)
                  .border_1()
                  .border_color(copied ? p.instrumentGreenLine : p.line)
                  .bg(copied ? p.instrumentGreenSoft : p.surface)
                  .cursor_pointer()
                  .tooltip("Copy full answer")
                  .hover((s) => s.bg(p.recessed).border_color(p.lineInk))
                  .on_mouse_down("left", (_e, mCx) => mCx.stop_propagation())
                  .on_click((_e, cCx) => {
                    cCx.stop_propagation();
                    this.copyText(item.id, item.markdown || "", cCx);
                  })
                  .child(svg(ICON.copy).size(10).text_color(copied ? p.instrumentGreenInk : p.inkMuted))
                  .child(
                    div()
                      .font_family(fonts.sans)
                      .text_size(10.5)
                      .font_medium()
                      .text_color(copied ? p.instrumentGreenInk : p.inkSecondary)
                      .child(copied ? "Copied" : "Copy")
                  )
              )
            )
        )
        .child(
          v_flex()
            .w_full()
            .min_w(0)
            .gap(7)
            .children(
              segments.map((seg, segIdx) =>
                this.renderMarkdownSegment(seg, segIdx, resolvedRowId, renderCtx)
              )
            )
        );
    }

    if (item.kind === "subagent_result") {
      const hasBody = Boolean(item.markdown && item.markdown.trim());
      const expanded = hasBody && this.isItemExpanded(item);
      const copied = this.copiedId === item.id;
      const prepared = expanded
        ? this.getPreparedRow(item, resolvedRowId, scopeKey, widthBucket, chatFontSize)
        : null;
      const segments = prepared?.segments || [];
      const isError = item.status === "failed" || item.status === "killed" || item.status === "error";
      const badgeLabel = item.sourceKind === "teammate" ? "Teammate" : "Subagent";
      const usageLabel = formatSubagentUsage(item.usage);

      return v_flex()
        .w_full()
        .min_w(0)
        .gap(0)
        .py(2)
        .rounded(RADIUS_SM)
        .border_1()
        .border_color(isError ? p.signalRedLine : expanded ? p.lineStrong : p.line)
        .overflow_hidden()
        .child(
          h_flex()
            .id(`subagent-hdr-${resolvedRowId}`)
            .w_full()
            .min_h(32)
            .px(11)
            .py(5)
            .gap(8)
            .items_center()
            .bg(p.canvas)
            .when(expanded && segments.length > 0, (el) => el.border_b(1).border_color(p.line))
            .when(hasBody, (el) =>
              el
                .cursor_pointer()
                .hover((s) => s.bg(p.recessed))
                .on_click((_e, clickCx) => this.toggleItemExpanded(item.id, clickCx))
            )
            .when(hasBody, (el) =>
              el.child(svg(expanded ? ICON.chevDown : ICON.chevRight).size(11).flex_none().text_color(p.inkMuted))
            )
            .child(renderHardwareLed({ tone: isError ? "red" : "green", size: 6, palette: p }))
            .child(
              div()
                .font_family(fonts.sans)
                .text_size(11.5)
                .font_medium()
                .text_color(isError ? p.signalRedInk : p.inkSecondary)
                .flex_none()
                .child(badgeLabel)
            )
            .child(
              div()
                .flex_1()
                .min_w(0)
                .truncate()
                .font_family(fonts.sans)
                .text_size(11.5)
                .text_color(p.inkPrimary)
                .child(item.summary || `${badgeLabel} ${item.status || "completed"}`)
            )
            .when(Boolean(usageLabel), (el) =>
              el.child(
                div()
                  .font_family(fonts.mono)
                  .text_size(10)
                  .text_color(p.inkMuted)
                  .flex_none()
                  .child(usageLabel)
              )
            )
            .when(hasBody, (el) =>
              el.child(
                h_flex()
                  .id(`subagent-copy-${resolvedRowId}`)
                  .h(20)
                  .px(7)
                  .gap(4)
                  .items_center()
                  .flex_none()
                  .rounded(RADIUS_SM)
                  .border_1()
                  .border_color(copied ? p.instrumentGreenLine : p.line)
                  .bg(copied ? p.instrumentGreenSoft : p.surface)
                  .cursor_pointer()
                  .tooltip("Copy subagent result")
                  .hover((s) => s.bg(p.recessed).border_color(p.lineInk))
                  .on_mouse_down("left", (_e, mCx) => mCx.stop_propagation())
                  .on_click((_e, cCx) => {
                    cCx.stop_propagation();
                    this.copyText(item.id, item.markdown || "", cCx);
                  })
                  .child(svg(ICON.copy).size(9.5).text_color(copied ? p.instrumentGreenInk : p.inkMuted))
                  .child(
                    div()
                      .font_family(fonts.sans)
                      .text_size(10)
                      .font_medium()
                      .text_color(copied ? p.instrumentGreenInk : p.inkSecondary)
                      .child(copied ? "Copied" : "Copy")
                  )
              )
            )
        )
        .when(expanded && segments.length > 0, (el) =>
          el.child(
            v_flex()
              .w_full()
              .min_w(0)
              .px(12)
              .py(10)
              .gap(7)
              .bg(p.surface)
              .font_family(bodyFont)
              .children(
                segments.map((seg, segIdx) =>
                  this.renderMarkdownSegment(seg, segIdx, resolvedRowId, renderCtx)
                )
              )
          )
        );
    }

    if (item.kind === "thinking") {
      const expanded = this.isItemExpanded(item);
      const prepared = expanded
        ? this.getPreparedRow(item, resolvedRowId, scopeKey, widthBucket, chatFontSize)
        : null;
      return v_flex()
        .w_full()
        .rounded(RADIUS_SM)
        .border_1()
        .border_color(p.line)
        .overflow_hidden()
        .child(
          h_flex()
            .id(`thinking-hdr-${resolvedRowId}`)
            .h(28)
            .px(10)
            .gap(6)
            .items_center()
            .bg(p.canvas)
            .when(expanded, (el) => el.border_b(1).border_color(p.line))
            .cursor_pointer()
            .hover((s) => s.bg(p.recessed))
            .on_click((_e, clickCx) => this.toggleItemExpanded(item.id, clickCx))
            .child(svg(expanded ? ICON.chevDown : ICON.chevRight).size(11).text_color(p.inkMuted))
            .child(
              div()
                .font_family(fonts.sans)
                .text_size(11.5)
                .font_medium()
                .text_color(p.inkSecondary)
                .child("Reasoning")
            )
        )
        .when(expanded, (el) =>
          el.child(
            div()
              .w_full()
              .min_w(0)
              .px(12)
              .py(9)
              .bg(p.surface)
              .child(
                prepared?.scopedId
                  ? this.renderSelectableMarkdown(
                      prepared.scopedId,
                      prepared.escaped,
                      {
                        font: bodyFont,
                        fontSize: 12,
                        lineHeight: 1.45,
                        textColor: p.inkSecondary,
                      },
                    )
                  : div().w_full()
              )
          )
        );
    }

    if (item.kind === "tool_group") {
      const expanded = this.isItemExpanded(item);
      const calls = item.calls || [];
      const anyRunning = calls.some((c) => c.status === "running");
      const anyError = calls.some((c) => c.status === "error");
      const isFeatured = expanded || anyRunning || item.id === this.latestToolGroupId;

      if (!isFeatured) {
        const badgeCount = Math.min(3, calls.length);
        return h_flex()
          .w_full()
          .h(32)
          .px(11)
          .gap(8)
          .items_center()
          .rounded(RADIUS_SM)
          .bg(p.canvas)
          .border_1()
          .border_color(anyError ? p.signalRedLine : p.line)
          .cursor_pointer()
          .hover((s) => s.bg(p.recessed).border_color(p.lineInk))
          .child(
            div()
              .font_family(fonts.sans)
              .text_size(11.5)
              .font_medium()
              .text_color(p.inkSecondary)
              .flex_none()
              .child("Sources")
          )
          .child(
            h_flex()
              .gap(3)
              .items_center()
              .flex_none()
              .children(
                Array.from({ length: badgeCount }, (_v, idx) =>
                  renderCitationPill({
                    index: idx + 1,
                    palette: p,
                    monoFont: fonts.mono,
                  })
                )
              )
          )
          .child(
            div()
              .flex_1()
              .min_w(0)
              .truncate()
              .font_family(fonts.sans)
              .text_size(11.5)
              .text_color(p.inkSecondary)
              .child(item.summary || `${calls.length} sources`)
          )
          .child(svg(ICON.chevRight).size(11).flex_none().text_color(p.inkMuted));
      }

      const sourceCards = extractSourceCardsFromTools(
        calls.map((c) => ({
          name: c.toolName || c.category || "tool",
          target: c.filePath || c.summary || "",
          summary: c.summary || "",
          status: c.status || "done",
          path: c.filePath || "",
        })),
        3,
      );
      const extraCount = Math.max(0, calls.length - sourceCards.length);

      return v_flex()
        .w_full()
        .gap(8)
        .py(2)
        .child(
          renderEditorialSectionLabel({
            text: anyRunning ? "Inspecting sources" : "Sources and activity",
            count: calls.length,
            palette: p,
            sansFont: fonts.sans,
            monoFont: fonts.mono,
            rightEl: h_flex()
              .items_center()
              .gap(5)
              .cursor_pointer()
              .child(
                div()
                  .font_family(fonts.sans)
                  .text_size(11)
                  .font_medium()
                  .text_color(p.inkMuted)
                  .child(extraCount > 0 && !expanded ? `+${extraCount} more` : expanded ? "Hide details" : "Details")
              )
              .child(svg(expanded ? ICON.chevDown : ICON.chevRight).size(11).text_color(p.inkMuted)),
          })
        )
        .when(sourceCards.length > 0, (el) =>
          el.child(
            h_flex()
              .w_full()
              .gap(10)
              .children(
                sourceCards.map((sc) =>
                  renderSourceCard({
                    index: sc.index,
                    title: sc.title,
                    domain: sc.domain,
                    status: sc.status,
                    palette: p,
                    sansFont: fonts.sans,
                    monoFont: fonts.mono,
                  })
                )
              )
          )
        )
        .when(expanded, (el) =>
          el.child(
            v_flex()
              .w_full()
              .gap(6)
              .pt(2)
              .children(calls.map((c) => this.renderToolDetail(c, p, fonts)))
          )
        );
    }

    if (item.kind === "slash_output") {
      const addr = this.activeAgent?.address;
      const bodyText = item.pending
        ? "Running command in terminal…"
        : item.output || "(No terminal output — open Terminal to inspect)";
      const opts = Array.isArray(item.menuOptions) ? item.menuOptions : [];

      return v_flex()
        .w_full()
        .rounded(RADIUS_SM)
        .bg(p.surface)
        .border_1()
        .border_color(item.isInteractiveMenu ? p.signalRedLine : p.line)
        .overflow_hidden()
        .child(
          h_flex()
            .h(32)
            .px(12)
            .gap(8)
            .items_center()
            .justify_between()
            .bg(p.canvas)
            .border_b(1)
            .border_color(p.line)
            .child(
              h_flex()
                .gap(7)
                .items_center()
                .min_w(0)
                .child(svg(ICON.terminal).size(12).flex_none().text_color(p.inkSecondary))
                .child(
                  div()
                    .font_family(fonts.mono)
                    .text_size(11.5)
                    .font_semibold()
                    .text_color(p.inkPrimary)
                    .truncate()
                    .child(item.command || "/command")
                )
                .when(item.isInteractiveMenu, (el) =>
                  el.child(
                    div()
                      .px(6)
                      .py(0.5)
                      .rounded(RADIUS_XS)
                      .bg(p.signalRedSoft)
                      .border_1()
                      .border_color(p.signalRedLine)
                      .font_family(fonts.sans)
                      .text_size(10)
                      .font_medium()
                      .text_color(p.signalRedInk)
                      .child("Interactive")
                  )
                )
            )
            .child(
              h_flex()
                .gap(5)
                .items_center()
                .flex_none()
                .child(
                  h_flex()
                    .id(`slash-open-term-${item.id}`)
                    .h(22)
                    .px(8)
                    .items_center()
                    .rounded(RADIUS_SM)
                    .border_1()
                    .border_color(p.lineStrong)
                    .bg(p.surface)
                    .cursor_pointer()
                    .hover((s) => s.bg(p.recessed).border_color(p.lineInk))
                    .on_click((_e, clickCx) => this.switchToTerminal(clickCx))
                    .child(div().font_family(fonts.sans).text_size(10.5).font_medium().text_color(p.inkPrimary).child("Terminal"))
                )
                .child(
                  h_flex()
                    .id(`slash-dismiss-${item.id}`)
                    .w(20)
                    .h(20)
                    .items_center()
                    .justify_center()
                    .rounded(RADIUS_SM)
                    .cursor_pointer()
                    .text_color(p.inkMuted)
                    .hover((s) => s.bg(p.recessed).text_color(p.inkPrimary))
                    .on_click((_e, clickCx) => {
                      this.slashOutputs = (this.slashOutputs || []).filter((o) => o.id !== item.id);
                      this.rebuildVisibleRows();
                      clickCx.notify();
                    })
                    .child(svg(ICON.close).size(10))
                )
            )
        )
        .child(
          div()
            .w_full()
            .px(12)
            .py(10)
            .bg(p.screenBg)
            .font_family(fonts.mono)
            .text_size(11.5)
            .text_color(item.pending || !item.output ? p.inkMuted : p.screenFg)
            .child(bodyText)
        )
        .when(item.isInteractiveMenu && Boolean(addr), (el) =>
          el.child(
            v_flex()
              .w_full()
              .px(12)
              .pb(10)
              .pt(8)
              .gap(6)
              .bg(p.surface)
              .border_t(1)
              .border_color(p.line)
              .when(opts.length > 0, (wrap) =>
                wrap.child(
                  h_flex()
                    .gap(6)
                    .flex_wrap()
                    .children(
                      opts.map((opt, idx) =>
                        h_flex()
                          .id(`slash-opt-${item.id}-${idx}`)
                          .h(26)
                          .px(10)
                          .gap(5)
                          .items_center()
                          .rounded(RADIUS_SM)
                          .border_1()
                          .border_color(opt.selected ? p.lineInk : p.lineStrong)
                          .bg(opt.selected ? p.recessed : p.surface)
                          .cursor_pointer()
                          .hover((s) => s.bg(p.recessed).border_color(p.lineInk))
                          .on_click((_e, clickCx) => {
                            clickCx.spawn((sCx) =>
                              this.sendSlashTerminalKeys(addr, opt.submitKeys || ["Enter"], item.id, item.beforeLines || [], item.command, sCx),
                            );
                          })
                          .child(div().font_family(fonts.mono).text_size(10).text_color(p.inkMuted).child(String(opt.index)))
                          .child(div().font_family(fonts.sans).text_size(11.5).text_color(p.inkPrimary).truncate().max_w(260).child(opt.label))
                      )
                    )
                )
              )
              .child(
                h_flex()
                  .gap(6)
                  .items_center()
                  .children(
                    [
                      { label: "↑", keys: ["Up"] },
                      { label: "↓", keys: ["Down"] },
                      { label: "Enter", keys: ["Enter"] },
                      { label: "Esc", keys: ["Escape"] },
                    ].map((ctl) =>
                      h_flex()
                        .id(`slash-key-${item.id}-${ctl.label}`)
                        .h(22)
                        .px(8)
                        .items_center()
                        .rounded(RADIUS_SM)
                        .border_1()
                        .border_color(p.lineStrong)
                        .bg(p.surface)
                        .cursor_pointer()
                        .hover((s) => s.bg(p.recessed).border_color(p.lineInk))
                        .on_click((_e, clickCx) => {
                          clickCx.spawn((sCx) =>
                            this.sendSlashTerminalKeys(addr, ctl.keys, item.id, item.beforeLines || [], item.command, sCx),
                          );
                        })
                        .child(div().font_family(fonts.mono).text_size(10).text_color(p.inkSecondary).child(ctl.label))
                    )
                  )
              )
          )
        );
    }

    if (item.kind === "question") {
      const questions =
        Array.isArray(item.questions) && item.questions.length > 0
          ? item.questions
          : item.question
            ? [item.question]
            : [];
      return v_flex()
        .w_full()
        .rounded(RADIUS_SM)
        .bg(p.surface)
        .border_1()
        .border_color(p.line)
        .overflow_hidden()
        .child(
          h_flex()
            .h(28)
            .px(12)
            .items_center()
            .bg(p.canvas)
            .border_b(1)
            .border_color(p.line)
            .child(
              div()
                .font_family(fonts.sans)
                .text_size(11.5)
                .font_medium()
                .text_color(p.inkSecondary)
                .child("Question")
            )
        )
        .child(
          v_flex()
            .w_full()
            .p(12)
            .gap(10)
            .children(
              questions.map((q) =>
                v_flex()
                  .w_full()
                  .gap(5)
                  .child(
                    div()
                      .font_family(fonts.sans)
                      .text_size(14)
                      .font_semibold()
                      .text_color(p.inkPrimary)
                      .child(q?.prompt || "Question")
                  )
                  .children(
                    (q?.options || []).map((opt) => {
                      const isChosen = Boolean(q?.answered && opt.selected);
                      return div()
                        .font_family(fonts.sans)
                        .text_size(12)
                        .when(isChosen, (el) => el.font_semibold())
                        .text_color(isChosen ? p.instrumentGreenInk : (q?.answered ? p.inkMuted : p.inkSecondary))
                        .child(`${isChosen ? "✓ " : ""}${opt.index}. ${opt.label}`);
                    })
                  )
                  .when(Boolean(q?.customAnswer), (el) =>
                    el.child(
                      div()
                        .font_family(fonts.sans)
                        .text_size(12)
                        .font_semibold()
                        .text_color(p.instrumentGreenInk)
                        .child(`✓ ${q.customAnswer}`)
                    )
                  )
              )
            )
        );
    }

    return div()
      .w_full()
      .py(2)
      .font_family(fonts.mono)
      .text_size(11)
      .text_color(p.inkMuted)
      .child(item.text || "");
  }

  renderMarkdownSegment(seg, segIdx, rowId, renderCtx) {
    const { p, fonts, mono, chatFont, chatFontSize: fontSize } = renderCtx;
    const bodyFont = chatFont || fonts.sans;
    const codeFont = fonts.mono || mono;

    if (seg.kind === "code") {
      const codeId = `code-${rowId}-${segIdx}`;
      const codeCopied = this.copiedId === codeId;
      const codeText = seg.codeText ?? String(seg.code || "");
      return v_flex()
        .w_full()
        .min_w(0)
        .rounded(RADIUS_SM)
        .bg(p.screenBg)
        .border_1()
        .border_color(p.line)
        .overflow_hidden()
        .child(
          h_flex()
            .w_full()
            .items_center()
            .justify_between()
            .px(12)
            .py(5)
            .bg(p.canvas)
            .border_b(1)
            .border_color(p.line)
            .child(
              div()
                .font_family(codeFont)
                .text_size(Math.max(10, fontSize - 2.5))
                .text_color(p.inkMuted)
                .child(seg.lang || "code")
            )
            .child(
              h_flex()
                .id(`code-copy-${rowId}-${segIdx}`)
                .h(20)
                .px(7)
                .gap(4)
                .items_center()
                .rounded(RADIUS_SM)
                .border_1()
                .border_color(codeCopied ? p.instrumentGreenLine : p.line)
                .bg(codeCopied ? p.instrumentGreenSoft : p.surface)
                .cursor_pointer()
                .hover((s) => s.bg(p.recessed).border_color(p.lineInk))
                .on_mouse_down("left", (_e, mCx) => mCx.stop_propagation())
                .on_click((_e, cCx) => {
                  cCx.stop_propagation();
                  this.copyText(codeId, codeText, cCx);
                })
                .child(
                  div()
                    .font_family(fonts.sans)
                    .text_size(10)
                    .font_medium()
                    .text_color(codeCopied ? p.instrumentGreenInk : p.inkSecondary)
                    .child(codeCopied ? "Copied" : "Copy")
                )
            )
        )
        .child(
          seg.scopedId
            ? div()
                .w_full()
                .min_w(0)
                .px(8)
                .py(6)
                .bg(p.screenBg)
                .child(
                  this.renderSelectableMarkdown(
                    seg.scopedId,
                    seg.fencedMd,
                    {
                      font: codeFont,
                      fontSize: Math.max(11, fontSize - 1.5),
                      lineHeight: 1.45,
                      textColor: p.screenFg,
                    },
                  )
                )
            : div().px(12).py(8).bg(p.screenBg)
        );
    }

    if (seg.kind === "table") {
      const { headers, rows, alignments, colWeights, colCount, headerIds, rowCellIds } = seg;
      const renderCell = (cellText, cellId, colIdx, isHeader) => {
        const align = alignments[colIdx] || "left";
        return v_flex()
          .flex_basis(0)
          .flex_grow(colWeights[colIdx] || 1)
          .flex_shrink_1()
          .min_w(0)
          .px(10)
          .py(isHeader ? 7 : 6)
          .justify_center()
          .overflow_hidden()
          .when(colIdx > 0, (el) => el.border_l(1).border_color(p.line))
          .when(isHeader, (el) => el.font_medium())
          .child(
            cellId
              ? this.renderSelectableMarkdown(
                  cellId,
                  cellText,
                  {
                    font: isHeader ? fonts.sans : bodyFont,
                    fontSize: isHeader ? 11.5 : fontSize,
                    lineHeight: CHAT_BODY_LINE_HEIGHT_MULT,
                    textColor: isHeader ? p.inkMuted : p.inkPrimary,
                    align,
                    bold: false,
                  },
                )
              : div().w_full()
          );
      };

      return v_flex()
        .w_full()
        .min_w(0)
        .rounded(RADIUS_SM)
        .border_1()
        .border_color(p.line)
        .bg(p.surface)
        .overflow_hidden()
        .child(
          h_flex()
            .w_full()
            .min_w(0)
            .items_stretch()
            .bg(p.canvas)
            .border_b(1)
            .border_color(p.lineStrong)
            .children(
              Array.from({ length: colCount }, (_, cIdx) =>
                renderCell(headers[cIdx] || "", headerIds[cIdx] || "", cIdx, true)
              )
            )
        )
        .children(
          rows.map((row, rIdx) => {
            const ids = rowCellIds[rIdx] || [];
            return h_flex()
              .w_full()
              .min_w(0)
              .items_stretch()
              .when(rIdx > 0, (el) => el.border_t(1).border_color(p.line))
              .when(rIdx % 2 === 1, (el) => el.bg(p.canvas))
              .children(
                Array.from({ length: colCount }, (_, cIdx) =>
                  renderCell(Array.isArray(row) ? row[cIdx] || "" : "", ids[cIdx] || "", cIdx, false)
                )
              );
          })
        );
    }

    if (!seg.scopedId) return div().w_full();
    return this.renderSelectableMarkdown(seg.scopedId, seg.mdText, {
      font: bodyFont,
      fontSize,
      lineHeight: CHAT_BODY_LINE_HEIGHT_MULT,
      textColor: p.inkPrimary,
    });
  }

  renderToolDetail(call, p, fonts) {
    const isErrorOrActive =
      call.status === "error" || call.status === "denied" || call.status === "running";
    const statusColor = isErrorOrActive ? p.signalRedInk : p.instrumentGreenInk;

    return v_flex()
      .w_full()
      .p(9)
      .gap(6)
      .rounded(RADIUS_SM)
      .bg(p.canvas)
      .border_1()
      .border_color(isErrorOrActive ? p.signalRedLine : p.line)
      .child(
        h_flex()
          .justify_between()
          .items_center()
          .gap(8)
          .child(
            h_flex()
              .gap(6)
              .items_center()
              .min_w(0)
              .child(svg(toolCategoryIcon(call.category)).size(11).text_color(statusColor))
              .child(
                div()
                  .font_family(fonts.sans)
                  .text_size(11.5)
                  .font_medium()
                  .text_color(p.inkPrimary)
                  .truncate()
                  .child(call.summary || call.toolName)
              )
              .child(
                div()
                  .font_family(fonts.mono)
                  .text_size(10)
                  .text_color(statusColor)
                  .child(call.status)
              )
          )
          .when(Boolean(call.filePath), (el) =>
            el.child(
              h_flex()
                .h(20)
                .px(7)
                .gap(4)
                .items_center()
                .rounded(RADIUS_XS)
                .border_1()
                .border_color(p.line)
                .bg(p.surface)
                .child(
                  div()
                    .font_family(fonts.mono)
                    .text_size(10)
                    .text_color(p.inkSecondary)
                    .child(call.category === "edit" ? `Diff ${basenameOf(call.filePath)} (right-click)` : `Open ${basenameOf(call.filePath)} (right-click)`)
                )
            )
          )
      )
      .when(Boolean(call.inputPreview), (el) =>
        el.child(
          div()
            .p(8)
            .rounded(RADIUS_SM)
            .bg(p.screenBg)
            .border_1()
            .border_color(p.line)
            .font_family(fonts.mono)
            .text_size(10.5)
            .text_color(p.screenFg)
            .child(call.inputPreview)
        )
      )
      .when(Boolean(call.outputPreview), (el) =>
        el.child(
          div()
            .p(8)
            .rounded(RADIUS_SM)
            .bg(p.screenBg)
            .border_1()
            .border_color(call.status === "error" ? p.signalRedLine : p.line)
            .font_family(fonts.mono)
            .text_size(10.5)
            .text_color(call.status === "error" ? p.signalRedInk : p.screenFg)
            .child(call.outputPreview)
        )
      );
  }

  renderLatestLinksBar(t) {
    const rows = this.visibleRows || [];
    let latestAssistant = null;
    for (let i = rows.length - 1; i >= 0; i -= 1) {
      if (rows[i]?.kind === "assistant" && rows[i]?.markdown) {
        latestAssistant = rows[i];
        break;
      }
    }
    if (!latestAssistant) return null;
    const links = extractMarkdownLinks(latestAssistant.markdown, 6);
    if (links.length === 0) return null;

    const p = resolveEditorialPalette(t);
    const fonts = resolveEditorialFonts(settings?.());

    return h_flex()
      .id("agent-chat-latest-links")
      .w_full()
      .px(CHAT_COLUMN_MIN_PAD)
      .justify_center()
      .pt(4)
      .pb(4)
      .flex_none()
      .child(
        h_flex()
          .flex_1()
          .max_w(CHAT_COLUMN_MAX_WIDTH)
          .min_w(0)
          .gap(6)
          .flex_wrap()
          .items_center()
          .child(
            div()
              .font_family(fonts.sans)
              .text_size(11)
              .font_medium()
              .text_color(p.inkMuted)
              .child("Links")
          )
          .children(
            links.map((lk, idx) => {
              const isFile = /^file:\/\//i.test(lk.url);
              return h_flex()
                .id(`chat-link-chip-${idx}`)
                .h(22)
                .px(8)
                .gap(4)
                .items_center()
                .rounded(RADIUS_SM)
                .bg(p.recessed)
                .border_1()
                .border_color(p.line)
                .cursor_pointer()
                .tooltip(lk.url)
                .hover((s) => s.bg(p.surface).border_color(p.lineInk))
                .on_click((_e, clickCx) => this.handleMarkdownLinkClick(lk.url, clickCx))
                .child(
                  div()
                    .font_family(fonts.mono)
                    .text_size(10.5)
                    .text_color(p.inkPrimary)
                    .max_w(200)
                    .truncate()
                    .child(`${isFile ? "file: " : "↗ "}${lk.label}`)
                );
            })
          )
      );
  }

  handleRowSecondaryClick(key, _e, cx) {
    const rows = this.visibleRows || [];
    let item = rows.find((r) => r?.id === key);
    if (!item && typeof key === "string" && key.startsWith("chat-row-")) {
      const idx = Number(key.slice(9));
      if (Number.isInteger(idx) && idx >= 0 && idx < rows.length) item = rows[idx];
    }
    if (!item) return;
    const itemKey = item.id || key;
    if (item.kind === "assistant" && item.markdown) {
      const selected = String(this.activeSelectionText || "").trim();
      this.copyText(itemKey, selected || item.markdown, cx);
      return;
    }
    if (item.kind === "subagent_result" && (item.markdown || item.summary)) {
      const selected = String(this.activeSelectionText || "").trim();
      this.copyText(itemKey, selected || item.markdown || item.summary, cx);
      return;
    }
    if (item.kind === "user" && item.text) {
      const selected = String(this.activeSelectionText || "").trim();
      this.copyText(itemKey, selected || item.text, cx);
      return;
    }
    if (item.kind === "tool_group") {
      const fileCall = (item.calls || []).find((c) => c?.filePath);
      if (fileCall) this.openToolFile(fileCall, cx);
    }
  }

  startMascotDockFlight(now = Date.now()) {
    if (
      !this.activeAgentKey ||
      this.mascotEmptyReadyChatKey !== this.activeAgentKey ||
      this.mascotDockFlight ||
      this.mascotDockFlightPlayedChatKey === this.activeAgentKey
    ) {
      return null;
    }
    const w = Math.max(320, this.rootWidth || this.contentWidth || 720);
    const composerH = Math.max(56, this.composerShellHeight || 108);
    const rootH = this.rootHeight > 0
      ? this.rootHeight
      : (Math.max(180, this.viewportHeight || 420) + composerH);
    const emptyVpH = Math.max(180, rootH - composerH);
    const startCenterX = w / 2;
    const startCenterY = Math.max(76, emptyVpH / 2 - 29);

    this.mascotDockFlight = {
      chatKey: this.activeAgentKey,
      startedAt: now,
      durationMs: MASCOT_DOCK_DURATION_MS,
      startCenterX,
      startCenterY,
      startSize: 120,
      endSize: 28,
    };
    this.mascotDockPresence = 1;
    this.mascotDockLastNow = now;
    this.mascotEmptyReadyChatKey = null;
    this.mascotDockFlightPlayedChatKey = this.activeAgentKey;
    return this.mascotDockFlight;
  }

  getActiveMascotFlightFrame(now = Date.now()) {
    const flight = this.mascotDockFlight;
    if (!flight || flight.chatKey !== this.activeAgentKey) return null;
    const progress = (now - flight.startedAt) / Math.max(1, flight.durationMs);
    if (progress >= 1) return null;

    const pad = this.columnPad();
    const composerH = Math.max(56, this.composerShellHeight || 108);
    const rootH = this.rootHeight > 0
      ? this.rootHeight
      : (Math.max(180, this.viewportHeight || 420) + 36 + composerH);
    const endCenterX = pad + 14;
    const endCenterY = Math.max(80, rootH - composerH - 18);

    return computeMascotDockFlight(progress, {
      ...flight,
      endCenterX,
      endCenterY,
    });
  }

  renderWorkingBanner(agent, t, activeTab = null, { hideDockedMascot = false } = {}) {
    const now = Date.now();
    const chatKey = buildChatDraftKey(activeTab?.id, agent?.address) || this.activeAgentKey;
    if (chatKey && agent) {
      this.chatActivity?.syncAgentStatus?.(chatKey, {
        status: agent.status,
        since: agent.since || activeTab?.working_since,
        now,
      });
    }
    const activity = describeWorkingActivity({
      agent,
      tab: activeTab,
      groupedItems: this.groupedItems,
      sending: Boolean(chatKey && this.chatActivity?.isSending?.(chatKey)),
      awaitingReply: Boolean(chatKey && this.chatActivity?.isAwaitingReply?.(chatKey, now)),
      startedAt: chatKey ? (this.chatActivity?.getWorkingStartedAt?.(chatKey) || 0) : 0,
      now,
    });
    if (activity) {
      this.lastWorkingActivity = {
        shimmerText: activity.shimmerText,
        detail: activity.detail,
        elapsedText: activity.elapsedText,
      };
    }
    const showDockedMascot = (this.visibleRows?.length || 0) > 0 && Boolean(agent);
    const wantVisible = Boolean(activity || hideDockedMascot);
    const rawPresence = hideDockedMascot
      ? 1
      : wantVisible
        ? Math.max(this.mascotDockPresence || 0, 0.08)
        : (this.mascotDockPresence || 0);
    if (!wantVisible && rawPresence <= 0.001) return null;

    const style = computeMascotDockPresenceStyle(rawPresence, !wantVisible);
    if (!wantVisible && style.stripHeight <= 0) return null;

    const displayActivity = activity || (!wantVisible && rawPresence > 0.001 ? this.lastWorkingActivity : null);
    const p = resolveEditorialPalette(t);
    const fonts = resolveEditorialFonts(settings?.());
    const dockedState = showDockedMascot
      ? resolveDockedMascotState({
          activity,
          composerHasText: this.composerHasText,
          celebratingUntil: this.mascotCelebrateUntil,
          now,
        })
      : "idle";
    const dockedRig = this.mascotRig
      ? {
          ...this.mascotRig,
          floatY: (Number(this.mascotRig.floatY) || 0) + style.offsetY,
          tiltDeg: (Number(this.mascotRig.tiltDeg) || 0) + style.tiltOffsetDeg,
        }
      : null;
    const mascotColor = style.opacity >= 0.995
      ? p.inkSecondary
      : withHexAlpha(p.inkSecondary, style.opacity);
    const shimmerChars = displayActivity
      ? computeTextShimmerColors(displayActivity.shimmerText || "Working", {
          now: this.shimmerNow || now,
          baseColor: p.inkMuted,
          highlightColor: p.inkPrimary,
        })
      : [];

    return h_flex()
      .id("agent-chat-working")
      .w_full()
      .h(Math.max(wantVisible ? 1 : 0, style.stripHeight))
      .overflow_hidden()
      .px(CHAT_COLUMN_MIN_PAD)
      .justify_center()
      .items_start()
      .flex_none()
      .child(
        h_flex()
          .flex_1()
          .max_w(CHAT_COLUMN_MAX_WIDTH)
          .min_w(0)
          .h(36)
          .items_center()
          .gap(8)
          .mt(style.slideY)
          .opacity(style.opacity)
          .when(showDockedMascot, (row) =>
            row.child(
              hideDockedMascot
                ? div().id("agent-chat-mascot-dock-placeholder").w(28).h(28).flex_shrink_0()
                : div()
                    .w(28)
                    .h(28)
                    .flex()
                    .items_center()
                    .justify_center()
                    .flex_shrink_0()
                    .child(
                      renderGoddardMascot({
                        modName: "agent-chat",
                        state: dockedState,
                        rig: dockedRig,
                        size: style.ufoSize,
                        color: mascotColor,
                        palette: p,
                      }),
                    ),
            ),
          )
          .when(Boolean(displayActivity), (row) =>
            row
              .child(
                h_flex()
                  .id("agent-chat-working-shimmer")
                  .items_center()
                  .gap(0)
                  .flex_none()
                  .children(
                    shimmerChars.map((ch) =>
                      div()
                        .font_family(fonts.sans)
                        .text_size(12.5)
                        .font_medium()
                        .text_color(ch.color)
                        .child(ch.char),
                    ),
                  ),
              )
              .when(Boolean(displayActivity.detail), (el) =>
                el.child(
                  div()
                    .max_w(320)
                    .min_w(0)
                    .truncate()
                    .font_family(fonts.mono)
                    .text_size(11.5)
                    .text_color(p.inkMuted)
                    .child(displayActivity.detail),
                ),
              )
              .when(Boolean(displayActivity.elapsedText), (el) =>
                el.child(
                  div()
                    .id("agent-chat-working-elapsed")
                    .flex_none()
                    .font_family(fonts.sans)
                    .text_size(12)
                    .text_color(p.inkMuted)
                    .child(displayActivity.elapsedText),
                ),
              ),
          ),
      );
  }

  renderBlockedCard(t, mono, cx) {
    const card = this.blockedCard;
    if (!card) return null;
    const p = resolveEditorialPalette(t);
    const fonts = resolveEditorialFonts(settings?.());
    const isApproval = card.kind === "approval";

    return h_flex()
      .w_full()
      .px(CHAT_COLUMN_MIN_PAD)
      .justify_center()
      .pt(10)
      .pb(8)
      .flex_none()
      .child(
        v_flex()
          .flex_1()
          .max_w(CHAT_COLUMN_MAX_WIDTH)
          .min_w(0)
          .p(12)
          .gap(9)
          .rounded(RADIUS_SM)
          .bg(p.signalRedSoft)
          .border_1()
          .border_color(p.signalRedLine)
          .child(
            h_flex()
              .gap(8)
              .items_center()
              .child(renderHardwareLed({ tone: "red", size: 8, palette: p }))
              .child(
                div()
                  .font_family(fonts.sans)
                  .text_size(12.5)
                  .font_semibold()
                  .text_color(p.inkPrimary)
                  .child(card.title || "Action required")
              )
          )
          .when(Boolean(card.command || card.prompt), (el) =>
            el.child(
              div()
                .p(9)
                .rounded(RADIUS_SM)
                .bg(isApproval ? p.screenBg : p.surface)
                .border_1()
                .border_color(p.line)
                .font_family(isApproval ? fonts.mono : fonts.sans)
                .text_size(11.5)
                .text_color(isApproval ? p.screenFg : p.inkPrimary)
                .child(card.command || card.prompt)
            )
          )
          .child(
            h_flex()
              .gap(8)
              .flex_wrap()
              .children(
                (() => {
                  const opts = card.options || [];
                  const hasCursor = opts.some((o) => o.selected);
                  return opts.map((opt) => {
                    const isChecked = Boolean(card.multiSelect && opt.checked);
                    const isHighlighted = card.multiSelect
                      ? isChecked
                      : this.submittingOptionIndex != null
                        ? opt.index === this.submittingOptionIndex
                        : hasCursor
                          ? Boolean(opt.selected)
                          : opt.style === "primary" || Boolean(opt.recommended);
                    const isDanger = !card.multiSelect && opt.style === "danger";
                    const isPrimaryApprove = !card.multiSelect && isHighlighted && !isDanger;

                    let btnBg = p.surface;
                    let btnBorder = p.lineStrong;
                    let btnText = p.inkPrimary;
                    let numText = p.inkMuted;
                    if (isPrimaryApprove) {
                      btnBg = p.instrumentGreen;
                      btnBorder = p.instrumentGreen;
                      btnText = p.accentForeground;
                      numText = p.accentForeground;
                    } else if (isDanger) {
                      btnBg = isHighlighted ? p.signalRed : p.surface;
                      btnBorder = isHighlighted ? p.signalRed : p.signalRedLine;
                      btnText = isHighlighted ? p.accentForeground : p.signalRedInk;
                      numText = isHighlighted ? p.accentForeground : p.signalRedInk;
                    } else if (isChecked) {
                      btnBg = p.instrumentGreenSoft;
                      btnBorder = p.instrumentGreenLine;
                      btnText = p.inkPrimary;
                    }

                    return h_flex()
                      .id(`card-opt-${opt.index}`)
                      .h(28)
                      .px(10)
                      .gap(6)
                      .items_center()
                      .rounded(RADIUS_SM)
                      .border_1()
                      .border_color(btnBorder)
                      .bg(btnBg)
                      .cursor_pointer()
                      .hover((s) =>
                        isPrimaryApprove || (isDanger && isHighlighted)
                          ? s.opacity(0.92)
                          : s.border_color(isDanger ? p.signalRed : p.lineInk).bg(p.recessed)
                      )
                      .on_click((_e, clickCx) => clickCx.spawn((sCx) => this.submitCardOption(opt, sCx)))
                      .when(Boolean(card.multiSelect), (el) =>
                        el.child(
                          div()
                            .w(14)
                            .h(14)
                            .rounded(RADIUS_XS)
                            .border_1()
                            .border_color(isChecked ? p.instrumentGreen : p.lineStrong)
                            .bg(isChecked ? p.instrumentGreen : p.surface)
                            .flex()
                            .items_center()
                            .justify_center()
                            .text_size(10)
                            .font_semibold()
                            .text_color(isChecked ? p.accentForeground : p.inkMuted)
                            .child(isChecked ? "✓" : "")
                        )
                      )
                      .when(!card.multiSelect, (el) =>
                        el.child(
                          div()
                            .font_family(fonts.mono)
                            .text_size(10.5)
                            .font_semibold()
                            .text_color(numText)
                            .child(String(opt.index))
                        )
                      )
                      .child(
                        div()
                          .font_family(fonts.sans)
                          .text_size(11.5)
                          .font_medium()
                          .text_color(btnText)
                          .child(opt.label)
                      );
                  });
                })()
              )
          )
          .when(Boolean(card.multiSelect), (el) =>
            el.child(
              h_flex()
                .pt(2)
                .justify_end()
                .child(
                  h_flex()
                    .id("card-multi-confirm")
                    .h(28)
                    .px(12)
                    .items_center()
                    .rounded(RADIUS_SM)
                    .border_1()
                    .border_color(p.instrumentGreen)
                    .bg(p.instrumentGreen)
                    .cursor_pointer()
                    .hover((s) => s.opacity(0.92))
                    .on_click((_e, clickCx) => clickCx.spawn((sCx) => this.confirmBlockedCard(sCx)))
                    .child(
                      div()
                        .font_family(fonts.sans)
                        .text_size(11.5)
                        .font_semibold()
                        .text_color(p.accentForeground)
                        .child("Confirm (Enter)")
                    )
                )
            )
          )
      );
  }

  renderSlashPopover(agent, t, mono, cx) {
    if (!this.slashOpen) return null;
    const cmds = filterSlashCommands(detectAgentKind(agent), this.slashQuery);
    if (cmds.length === 0) return null;
    const p = resolveEditorialPalette(t);
    const fonts = resolveEditorialFonts(settings?.());
    const metrics = computeDropdownMetrics({
      items: cmds.map((cmd) => ({ type: "option", label: cmd.name, height: 30 })),
      maxHeight: 210,
      defaultRowHeight: 30,
      itemGap: 0,
      padding: 8,
    });

    return v_flex()
      .w_full()
      .rounded(RADIUS_MD)
      .bg(p.popover)
      .border_1()
      .border_color(p.lineStrong)
      .shadow_lg()
      .py(4)
      .when(metrics.shouldScroll, (el) => el.h(metrics.bodyHeight).overflow_y_scrollbar())
      .children(
        cmds.map((cmd, idx) =>
          h_flex()
            .id(`slash-${cmd.name}`)
            .h(30)
            .px(10)
            .gap(10)
            .items_center()
            .cursor_pointer()
            .when(idx === this.slashIndex, (el) => el.bg(p.recessed))
            .hover((s) => s.bg(p.recessed))
            .on_click((_e, cx) => {
              const nextVal = `${cmd.name} `;
              if (!this.composerDraftKey && this.activeAgentKey) {
                this.composerDraftKey = this.activeAgentKey;
              }
              try { this.pasteCaretTask?.cancel(); } catch {}
              this.pasteCaretTask = null;
              this.setComposerValueSilently(nextVal);
              try {
                this.composer?.set_selected_range?.({ start: nextVal.length, end: nextVal.length });
              } catch {}
              this.lastComposerCaret = nextVal.length;
              this.typed = [nextVal, nextVal];
              this.composerHasText = true;
              this.slashOpen = false;
              this.saveCurrentComposerDraft();
              this.composer.focus();
              cx.notify();
            })
            .child(div().font_family(fonts.mono).text_size(11.5).font_semibold().text_color(p.signalRedInk).child(cmd.name))
            .child(div().font_family(fonts.sans).text_size(11.5).text_color(p.inkMuted).truncate().child(cmd.desc))
        )
      );
  }

  async runCommandInTerminal(commandText, cx, { switchView = true } = {}) {
    const { agent } = this.resolveCurrentContext();
    if (!agent?.address || !commandText) return;
    this.activeQuickMenu = null;
    this.resetModelMenuState();
    this.modelTriggerAnchor = null;
    cx.notify();
    try {
      await hc(["send", "--force", "--json", agent.address, commandText]);
    } catch (err) {
      this.logger?.error?.("quick-cmd", err);
    }
    if (switchView) {
      this.switchToTerminal(cx);
    } else {
      const forceLocate = /^\/(?:resume|clear|new)(?:\s|$)/i.test(commandText);
      cx.timer.after(300, (c) => c.spawn((sCx) => this.refreshTranscript(sCx, { forceLocate })));
      cx.timer.after(1100, (c) => c.spawn((sCx) => this.refreshTranscript(sCx, { forceLocate })));
    }
  }

  async loadRecentSessionsForResume(agent, cx) {
    if (!agent) return;
    this.loadingSessions = true;
    cx.notify();
    const kind = detectAgentKind(agent);
    const userHome = typeof home === "function" ? home() : "";
    const out = [];
    try {
      if (kind === "agy" && userHome) {
        const brainDir = `${userHome}/.gemini/antigravity-cli/brain`;
        const entries = await fs.readdir(brainDir).catch(() => []);
        const candidates = [];
        for (const name of entries || []) {
          if (!name || name.startsWith(".")) continue;
          const tPath = `${brainDir}/${name}/.system_generated/logs/transcript.jsonl`;
          try {
            const st = await fs.stat(tPath);
            if (st && st.size > 0) {
              candidates.push({ id: name, path: tPath, mtimeMs: st.mtimeMs || 0 });
            }
          } catch {}
        }
        candidates.sort((a, b) => b.mtimeMs - a.mtimeMs);
        for (const cand of candidates.slice(0, 14)) {
          if (out.length >= 8) break;
          try {
            const raw = await fs.readFile(cand.path, "utf8");
            const title = extractFirstPromptFromTranscriptHead(raw.slice(0, 24000));
            if (!title) continue;
            out.push({
              id: cand.id,
              title,
              mtimeMs: cand.mtimeMs,
              isCurrent: Boolean(this.sessionPath && this.sessionPath.includes(cand.id)),
            });
          } catch {}
        }
      } else if (kind === "claude" && userHome) {
        const encoded = encodeClaudeProjectDir(this.activeSpaceFolder || "");
        const projDir = `${userHome}/.claude/projects/${encoded}`;
        const entries = await fs.readdir(projDir).catch(() => []);
        const candidates = [];
        for (const name of entries || []) {
          if (!name || !name.endsWith(".jsonl")) continue;
          const tPath = `${projDir}/${name}`;
          try {
            const st = await fs.stat(tPath);
            if (st && st.size > 0) {
              candidates.push({ id: name.replace(/\.jsonl$/, ""), path: tPath, mtimeMs: st.mtimeMs || 0 });
            }
          } catch {}
        }
        candidates.sort((a, b) => b.mtimeMs - a.mtimeMs);
        for (const cand of candidates.slice(0, 10)) {
          if (out.length >= 8) break;
          try {
            const raw = await fs.readFile(cand.path, "utf8");
            const title = extractFirstPromptFromTranscriptHead(raw.slice(0, 24000)) || cand.id.slice(0, 12);
            out.push({
              id: cand.id,
              title,
              mtimeMs: cand.mtimeMs,
              isCurrent: Boolean(this.sessionPath && this.sessionPath.includes(cand.id)),
            });
          } catch {}
        }
      }
    } catch (err) {
      this.logger?.error?.("load-sessions", err);
    } finally {
      this.recentSessions = out;
      this.loadingSessions = false;
      cx.notify();
    }
  }

  cancelModelConfirmTasks() {
    for (const task of this.modelConfirmTasks || []) {
      try { task?.cancel?.(); } catch {}
    }
    this.modelConfirmTasks = [];
  }

  setBoundedMap(map, key, value, maxEntries = 64) {
    if (!map || !key) return;
    if (map.has(key)) {
      map.delete(key);
    } else if (map.size >= maxEntries) {
      const oldest = map.keys().next().value;
      if (oldest !== undefined) map.delete(oldest);
    }
    map.set(key, value);
  }

  async readLocalText(filePath) {
    if (!filePath) return "";
    try {
      return await fs.readFile(filePath, "utf8");
    } catch {
      return "";
    }
  }

  async readLocalJson(filePath) {
    const raw = await this.readLocalText(filePath);
    if (!raw) return null;
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  getActiveModelInfo(agent, pane = null, space = null) {
    const providerKind = detectModelProviderKind(agent);
    const cwd = pane?.cwd || space?.folder || this.activeSpaceFolder || "";
    const machine = space?.machine ?? this.activeSpaceMachine ?? null;
    const cacheKey = `${providerKind}::${machine || ""}::${cwd}`;
    const cached = this.modelCatalogCache?.get(cacheKey) || null;
    const chatKey = buildChatDraftKey(this.activeTabId, agent?.address);
    const override = chatKey ? (this.selectedModelByChat?.get(chatKey) || null) : null;
    const terminalModel = chatKey ? (this.terminalModelByChat?.get(chatKey) || "") : "";
    const transcriptModel = this.parserState?.usage?.model || "";
    const assistantTurns = (this.groupedItems || []).filter((i) => i?.kind === "assistant").length;
    const defaultModel = cached?.defaultModel || "";
    const catalogModels = mergeModelCatalog(
      cached?.models || [],
      getModelPresetsForAgent(providerKind),
      {
        activeModelId: override?.id || transcriptModel || terminalModel,
        defaultModelId: defaultModel,
      },
    );
    const activeState = resolveActiveModelState({
      override,
      transcriptModel,
      assistantTurns,
      terminalModel,
      defaultModel,
      catalogModels,
    });
    return { providerKind, catalogModels, defaultModel, activeState, cacheKey, cwd, machine };
  }

  async probeTerminalModel(agent, chatKey, catalogModels = [], cx = null, { force = false } = {}) {
    if (!agent?.address || !chatKey || this.closed) return "";
    const now = Date.now();
    const lastProbe = this.terminalModelProbeAt?.get(chatKey) || 0;
    if (!force && now - lastProbe < 4000) return "";
    this.setBoundedMap(this.terminalModelProbeAt, chatKey, now, 64);
    try {
      const lines = await this.readTerminalScreenLines(agent.address);
      if (this.closed) return "";
      const providerKind = detectModelProviderKind(agent);
      const currentOverride = this.selectedModelByChat?.get(chatKey) || null;
      let rejection = "";
      let overrideMutated = false;

      if (currentOverride?.pendingConfirm && now - (currentOverride.ts || 0) < 15_000) {
        rejection = detectModelSwitchRejection(lines);
        if (rejection) {
          if (currentOverride.prevOverride) {
            this.setBoundedMap(this.selectedModelByChat, chatKey, currentOverride.prevOverride, 64);
          } else {
            this.selectedModelByChat.delete(chatKey);
          }
          this.cancelModelConfirmTasks();
          try {
            notify({ title: "Model switch failed", body: rejection, level: "error" });
          } catch {}
          overrideMutated = true;
        }
      }

      const detected = extractModelFromTerminalLines(lines, providerKind, catalogModels);
      let terminalMutated = false;
      if (detected) {
        const prev = this.terminalModelByChat?.get(chatKey) || "";
        if (detected !== prev) {
          this.setBoundedMap(this.terminalModelByChat, chatKey, detected, 64);
          terminalMutated = true;
        }
        if (currentOverride?.pendingConfirm && !rejection) {
          const matchedId = findMatchingCatalogModel(detected, catalogModels)?.id || detected;
          if (String(matchedId).toLowerCase() === String(currentOverride.id || "").toLowerCase()) {
            this.setBoundedMap(
              this.selectedModelByChat,
              chatKey,
              {
                id: currentOverride.id,
                label: currentOverride.label,
                assistantTurnsAtSelection: currentOverride.assistantTurnsAtSelection,
                ts: currentOverride.ts,
                pendingConfirm: false,
              },
              64,
            );
          }
        }
      }
      if (overrideMutated || terminalMutated) {
        cx?.notify?.();
      }
      return detected;
    } catch {
      return "";
    }
  }

  async loadModelCatalog(agent, cwd, cx, { force = false, machine = null } = {}) {
    if (!agent || this.closed) return;
    const providerKind = detectModelProviderKind(agent);
    const scopeCwd = cwd || this.activeSpaceFolder || "";
    const cacheKey = `${providerKind}::${machine || ""}::${scopeCwd}`;
    const existing = this.modelCatalogCache?.get(cacheKey) || null;
    if (!force && existing && Date.now() - existing.fetchedAt < 60_000) {
      return;
    }
    if (this.modelCatalogInFlight.has(cacheKey)) return;
    this.modelCatalogInFlight.add(cacheKey);
    this.loadingModels = true;
    cx?.notify?.();

    const userHome = typeof home === "function" ? home() : "";
    let primaryModels = existing?.models || [];
    let extraModels = [];
    let defaultModel = existing?.defaultModel || "";

    try {
      if (providerKind === "claude") {
        // 1. Resolve explicit model setting override (project-local -> project -> global)
        const settingsPaths = [
          scopeCwd ? `${scopeCwd}/.claude/settings.local.json` : "",
          scopeCwd ? `${scopeCwd}/.claude/settings.json` : "",
          userHome ? `${userHome}/.claude/settings.json` : "",
        ].filter(Boolean);
        let explicitModel = "";
        for (const sp of settingsPaths) {
          const obj = await this.readLocalJson(sp);
          if (typeof obj?.model === "string" && obj.model.trim()) {
            explicitModel = obj.model.trim();
            break;
          }
        }

        // 2. Load hosted/published Claude Code model catalog cache
        let bestCatalog = { models: [], defaultModel: "", fetchedAt: 0, version: 0 };
        if (userHome) {
          const catalogDir = `${userHome}/.claude/cache/model-catalog`;
          const files = await fs.readdir(catalogDir).catch(() => []);
          for (const fname of files || []) {
            if (!fname || !fname.startsWith("published-") || fname === "published-floor.json" || !fname.endsWith(".json")) {
              continue;
            }
            const raw = await this.readLocalText(`${catalogDir}/${fname}`);
            const parsed = parseClaudeModelCatalog(raw);
            if (
              parsed.models.length > 0 &&
              (bestCatalog.models.length === 0 ||
                parsed.fetchedAt > bestCatalog.fetchedAt ||
                parsed.version > bestCatalog.version)
            ) {
              bestCatalog = parsed;
            }
          }
          const claudeJsonRaw = await this.readLocalText(`${userHome}/.claude.json`);
          extraModels = parseClaudeAdditionalModels(claudeJsonRaw);
        }
        if (bestCatalog.models.length > 0) {
          primaryModels = bestCatalog.models;
        }
        defaultModel = explicitModel || bestCatalog.defaultModel || defaultModel;
      } else if (providerKind === "agy") {
        if (userHome) {
          const agyCfg = await this.readLocalJson(`${userHome}/.gemini/antigravity-cli/settings.json`);
          if (typeof agyCfg?.model === "string" && agyCfg.model.trim()) {
            defaultModel = agyCfg.model.trim();
          }
        }
        const res = await exec("agy", ["models"], { on: machine || null, timeout: 10000 }).catch(() => null);
        const parsed = parseAgyModelsOutput(res?.stdout || "");
        if (parsed.length > 0) {
          primaryModels = parsed;
        }
      } else if (providerKind === "opencode") {
        const cfgPaths = [
          scopeCwd ? `${scopeCwd}/opencode.json` : "",
          userHome ? `${userHome}/.config/opencode/opencode.json` : "",
        ].filter(Boolean);
        for (const cp of cfgPaths) {
          const obj = await this.readLocalJson(cp);
          if (typeof obj?.model === "string" && obj.model.trim()) {
            defaultModel = obj.model.trim();
            break;
          }
        }
        if (!defaultModel && userHome) {
          const stateObj = await this.readLocalJson(`${userHome}/.local/state/opencode/model.json`);
          const firstRecent = Array.isArray(stateObj?.recent) ? stateObj.recent[0] : null;
          if (firstRecent?.providerID && firstRecent?.modelID) {
            defaultModel = `${firstRecent.providerID}/${firstRecent.modelID}`;
          }
        }
        const res = await exec("opencode", ["models"], { on: machine || null, timeout: 10000 }).catch(() => null);
        const parsed = parseOpenCodeModelsOutput(res?.stdout || "");
        if (parsed.length > 0) {
          primaryModels = parsed;
        }
      } else if (providerKind === "pi") {
        if (userHome) {
          const piCfg = await this.readLocalJson(`${userHome}/.pi/agent/settings.json`);
          if (typeof piCfg?.defaultModel === "string" && piCfg.defaultModel.trim()) {
            const prov = typeof piCfg.defaultProvider === "string" ? piCfg.defaultProvider.trim() : "";
            defaultModel = prov ? `${prov}/${piCfg.defaultModel.trim()}` : piCfg.defaultModel.trim();
          }
        }
        const res = await exec("pi", ["--list-models"], { on: machine || null, timeout: 10000 }).catch(() => null);
        const parsed = parsePiModelsOutput(res?.stdout || "");
        if (parsed.length > 0) {
          primaryModels = parsed;
        }
      } else if (providerKind === "codex") {
        const tomlPaths = [
          scopeCwd ? `${scopeCwd}/.codex/config.toml` : "",
          userHome ? `${userHome}/.codex/config.toml` : "",
        ].filter(Boolean);
        for (const tp of tomlPaths) {
          const rawToml = await this.readLocalText(tp);
          const found = parseTomlStringValue(rawToml, "model");
          if (found) {
            defaultModel = found;
            break;
          }
        }
        if (userHome) {
          const cacheRaw = await this.readLocalText(`${userHome}/.codex/models_cache.json`);
          const parsedCache = parseCodexModelsCache(cacheRaw);
          if (parsedCache.length > 0) {
            primaryModels = parsedCache;
          }
        }
      } else if (providerKind === "gemini") {
        const gemPaths = [
          scopeCwd ? `${scopeCwd}/.gemini/settings.json` : "",
          userHome ? `${userHome}/.gemini/settings.json` : "",
        ].filter(Boolean);
        for (const gp of gemPaths) {
          const obj = await this.readLocalJson(gp);
          const modVal = typeof obj?.model === "string" ? obj.model : obj?.model?.name;
          if (typeof modVal === "string" && modVal.trim()) {
            defaultModel = modVal.trim();
            break;
          }
        }
      }

      const mergedModels = mergeModelCatalog(
        primaryModels,
        getModelPresetsForAgent(providerKind),
        {
          extraModels,
          defaultModelId: defaultModel,
        },
      );

      this.setBoundedMap(
        this.modelCatalogCache,
        cacheKey,
        {
          models: mergedModels,
          defaultModel,
          fetchedAt: Date.now(),
          source: providerKind,
        },
        16,
      );
    } catch (err) {
      this.logger?.error?.("load-model-catalog", err);
    } finally {
      this.modelCatalogInFlight.delete(cacheKey);
      this.loadingModels = false;
      if (!this.closed) {
        cx?.notify?.();
      }
    }
  }

  getMcpCacheKey(agent, cwd = "", machine = null) {
    const providerKind = detectModelProviderKind(agent);
    return `${providerKind}::${machine || ""}::${cwd || ""}`;
  }

  getCachedMcpServers(agent, cwd = "", machine = null) {
    const key = this.getMcpCacheKey(agent, cwd, machine);
    return this.mcpServersCache?.get(key) || [];
  }

  async loadMcpServers(agent, cwd = "", cx, { force = false, machine = null } = {}) {
    if (!agent || this.closed || machine) return;
    const providerKind = detectModelProviderKind(agent);
    const cacheKey = this.getMcpCacheKey(agent, cwd, machine);
    if (!force && this.mcpServersCache.has(cacheKey)) return;
    const userHome = typeof home === "function" ? (home() || "") : "";
    const scopeCwd = String(cwd || "").trim().replace(/[\\/]+$/, "");
    const files = [];
    if (providerKind === "claude") {
      if (scopeCwd) {
        files.push(`${scopeCwd}/.mcp.json`);
        files.push(`${scopeCwd}/.claude/settings.local.json`);
        files.push(`${scopeCwd}/.claude/settings.json`);
      }
      if (userHome) {
        files.push(`${userHome}/.claude.json`);
        files.push(`${userHome}/.claude/settings.json`);
      }
    } else if (providerKind === "agy") {
      if (userHome) {
        files.push(`${userHome}/.gemini/antigravity-cli/settings.json`);
        files.push(`${userHome}/.gemini/antigravity/mcp_config.json`);
      }
    } else if (providerKind === "opencode") {
      if (scopeCwd) files.push(`${scopeCwd}/opencode.json`);
      if (userHome) files.push(`${userHome}/.config/opencode/opencode.json`);
    } else if (providerKind === "gemini") {
      if (scopeCwd) files.push(`${scopeCwd}/.gemini/settings.json`);
      if (userHome) files.push(`${userHome}/.gemini/settings.json`);
    }
    this.loadingMcp = true;
    try {
      const merged = [];
      const seen = new Set();
      for (const fp of files) {
        const raw = await this.readLocalJson(fp);
        if (!raw) continue;
        for (const srv of parseMcpServersFromConfig(raw, fp)) {
          const k = srv.name.toLowerCase();
          if (seen.has(k)) continue;
          seen.add(k);
          merged.push(srv);
        }
      }
      merged.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
      this.mcpServersCache.set(cacheKey, merged);
    } catch {}
    finally {
      this.loadingMcp = false;
      if (!this.closed) cx?.notify?.();
    }
  }

  async selectEffort(effortId, variantModelId, agent, cx) {
    if (!agent?.address) return;
    const { activeTab } = this.resolveCurrentContext();
    const chatKey = buildChatDraftKey(activeTab?.id, agent.address);
    const providerKind = detectModelProviderKind(agent);
    if (chatKey) {
      if (!effortId || effortId === "default") this.selectedEffortByChat.delete(chatKey);
      else this.selectedEffortByChat.set(chatKey, effortId);
    }
    this.activeQuickMenu = null;
    this.resetModelMenuState();
    this.modelTriggerAnchor = null;
    cx?.notify?.();
    const cmd = buildEffortSwitchCommand(providerKind, effortId, variantModelId);
    if (cmd) {
      if (variantModelId && chatKey) {
        const { catalogModels } = this.getActiveModelInfo(agent);
        const target = catalogModels.find((m) => m.id === variantModelId) || { id: variantModelId, label: variantModelId };
        await this.selectModel(target, agent, cx);
        return;
      }
      try {
        await hc(["send", "--force", "--json", agent.address, cmd]);
      } catch (err) {
        this.logger?.error?.("select-effort", err);
      }
    }
  }

  async selectMode(modeId, agent, cx) {
    if (!agent?.address) return;
    const { activeTab } = this.resolveCurrentContext();
    const chatKey = buildChatDraftKey(activeTab?.id, agent.address);
    const providerKind = detectModelProviderKind(agent);
    if (chatKey) {
      this.selectedModeByChat.set(chatKey, modeId || "manual");
    }
    this.activeQuickMenu = null;
    this.resetModelMenuState();
    this.modelTriggerAnchor = null;
    cx?.notify?.();
    const cmd = buildModeSwitchCommand(providerKind, modeId);
    if (cmd) {
      try {
        await hc(["send", "--force", "--json", agent.address, cmd]);
      } catch (err) {
        this.logger?.error?.("select-mode", err);
      }
    }
  }

  async selectModel(modelEntry, agent, cx) {
    if (!agent?.address || !modelEntry?.id || this.closed) return;
    const { activeTab, pane, space } = this.resolveCurrentContext();
    const providerKind = detectModelProviderKind(agent);
    const cmd = buildModelSwitchCommand(providerKind, modelEntry.id);
    if (!cmd) return;

    const chatKey = buildChatDraftKey(activeTab?.id, agent.address);
    const assistantTurnsAtSelection = (this.groupedItems || []).filter((i) => i?.kind === "assistant").length;
    const prevOverride = chatKey ? (this.selectedModelByChat?.get(chatKey) || null) : null;
    const cleanPrev =
      prevOverride && typeof prevOverride === "object"
        ? {
            id: prevOverride.id,
            label: prevOverride.label,
            assistantTurnsAtSelection: prevOverride.assistantTurnsAtSelection,
            ts: prevOverride.ts,
            pendingConfirm: false,
          }
        : null;

    if (chatKey) {
      this.setBoundedMap(
        this.selectedModelByChat,
        chatKey,
        {
          id: modelEntry.id,
          label: modelEntry.label || modelEntry.id,
          assistantTurnsAtSelection,
          ts: Date.now(),
          pendingConfirm: true,
          prevOverride: cleanPrev,
        },
        64,
      );
    }

    this.activeQuickMenu = null;
    this.resetModelMenuState();
    this.modelTriggerAnchor = null;
    this.modelFilterQuery = "";
    try { this.modelFilterInput?.set_value?.(""); } catch {}
    cx.notify();

    try {
      const res = await hc(["send", "--force", "--json", agent.address, cmd]);
      if (res && typeof res === "object" && typeof res.code === "number" && res.code !== 0) {
        throw new Error(res.stderr || `hc send failed with code ${res.code}`);
      }
    } catch (err) {
      this.logger?.error?.("select-model", err);
      if (chatKey && !this.closed) {
        if (cleanPrev) this.setBoundedMap(this.selectedModelByChat, chatKey, cleanPrev, 64);
        else this.selectedModelByChat.delete(chatKey);
        cx.notify();
      }
      return;
    }

    if (this.closed) return;
    const { catalogModels } = this.getActiveModelInfo(agent, pane, space);
    this.cancelModelConfirmTasks();
    for (const delay of [450, 1400, 2600]) {
      const handle = cx.timer.after(delay, (c) => {
        if (this.closed) return;
        if (chatKey) {
          c.spawn((sCx) => this.probeTerminalModel(agent, chatKey, catalogModels, sCx, { force: true }));
        }
        if (this.sessionPath) {
          c.spawn((sCx) => this.refreshTranscript(sCx, { forceLocate: false }));
        }
      });
      this.modelConfirmTasks.push(handle);
    }
  }

  getQuotaCacheKey(agent, space = null) {
    const providerKind = detectModelProviderKind(agent);
    const machine = space?.machine ?? this.activeSpaceMachine ?? "";
    return `${providerKind}::${machine || ""}`;
  }

  getCachedAccountQuota(agent, space = null) {
    const key = this.getQuotaCacheKey(agent, space);
    return this.accountQuotaCache?.get(key) || null;
  }

  async probeTerminalQuota(agent, providerKind, cx, { cmd = "/usage", dismissKey = "esc" } = {}) {
    if (!agent?.address || this.closed) return null;
    const sleepMs = async (ms) => {
      if (typeof cx?.sleep === "function") {
        await cx.sleep(ms);
      } else if (typeof setTimeout === "function") {
        await new Promise((r) => setTimeout(r, ms));
      }
    };
    let sentCommand = false;
    try {
      const beforeLines = await this.readTerminalScreenLines(agent.address);
      const alreadyOnScreen = parseProviderQuotaOutput(providerKind, beforeLines.join("\n"));
      if (alreadyOnScreen.buckets.length > 0) {
        return { ...alreadyOnScreen, source: "terminal", fetchedAt: Date.now() };
      }
      if (agent.status === "working" || agent.status === "blocked" || this.chatActivity?.isAddressSending?.(agent.address)) {
        return null;
      }
      await hc(["send", "--force", "--json", agent.address, cmd]);
      sentCommand = true;
      let parsed = null;
      let nudgedEnter = false;
      const startedAt = Date.now();
      const deadline = startedAt + 5500;
      while (Date.now() < deadline && !this.closed) {
        await sleepMs(350);
        if (this.closed) break;
        const lines = await this.readTerminalScreenLines(agent.address);
        const joined = lines.join("\n");
        const candidate = parseProviderQuotaOutput(providerKind, joined);
        if (candidate.buckets.length > 0 || candidate.isApiBilling) {
          parsed = { ...candidate, source: "terminal", fetchedAt: Date.now() };
          break;
        }
        // If slash autocomplete intercepted the initial Enter (leaving `/usage` in input without opening the Usage panel), nudge Enter once.
        if (
          !nudgedEnter &&
          Date.now() - startedAt >= 1000 &&
          !/loading\s+usage|settings:\s+.*usage|esc\s+to\s+cancel/i.test(joined) &&
          joined.includes(cmd)
        ) {
          nudgedEnter = true;
          try {
            await hc(["keys", agent.address, "enter"]);
          } catch {}
        }
      }
      return parsed;
    } catch (err) {
      this.logger?.error?.("probe-terminal-quota", err);
      return null;
    } finally {
      if (sentCommand && dismissKey && !this.closed) {
        try {
          await hc(["keys", agent.address, dismissKey]);
        } catch {}
      }
    }
  }

  async loadAccountQuota(agent, cx, { force = false, allowTerminalProbe = true } = {}) {
    if (!agent || this.closed) return;
    const { pane, space } = this.resolveCurrentContext();
    const providerKind = detectModelProviderKind(agent);
    const machine = space?.machine ?? this.activeSpaceMachine ?? null;
    const cwd = pane?.cwd || space?.folder || this.activeSpaceFolder || "";
    const cacheKey = this.getQuotaCacheKey(agent, space);
    const existing = this.accountQuotaCache?.get(cacheKey) || null;
    const existingHasBuckets = Array.isArray(existing?.buckets) && existing.buckets.length > 0;
    if (!force && existing && Date.now() - (existing.fetchedAt || 0) < 60_000) {
      if (existingHasBuckets || !allowTerminalProbe || existing.source === "terminal") {
        return;
      }
    }
    if (this.accountQuotaInFlight.has(cacheKey)) return;
    this.accountQuotaInFlight.add(cacheKey);
    this.loadingQuota = true;
    cx?.notify?.();

    const execOpts = { timeout: 12_000 };
    if (machine) execOpts.on = machine;
    if (cwd) execOpts.cwd = cwd;

    let result = null;
    try {
      if (providerKind === "agy") {
        let res = await exec("agy", ["usage", "--json"], execOpts).catch(() => null);
        let parsed = parseAgyUsageJson(res?.stdout || "");
        if (parsed.buckets.length === 0) {
          res = await exec("agy", ["usage"], execOpts).catch(() => null);
          parsed = parseAgyUsageJson(res?.stdout || "");
        }
        result = {
          ...parsed,
          source: "cli",
          fetchedAt: Date.now(),
          error: parsed.buckets.length === 0 && res?.code && res.code !== 0
            ? String(res?.stderr || res?.stdout || "").trim().slice(0, 140)
            : "",
        };
      } else if (providerKind === "claude") {
        const res = await exec("claude", ["-p", "/usage", "--no-session-persistence"], execOpts).catch(() => null);
        const combined = [res?.stdout || "", res?.stderr || ""].filter(Boolean).join("\n");
        let parsed = parseClaudeUsageOutput(combined);
        let source = "cli";
        if (parsed.buckets.length === 0 && allowTerminalProbe && agent?.address) {
          const termQuota = await this.probeTerminalQuota(agent, "claude", cx, { cmd: "/usage", dismissKey: "esc" });
          if (termQuota && (termQuota.buckets.length > 0 || termQuota.isApiBilling)) {
            parsed = termQuota;
            source = "terminal";
          }
        }
        result = {
          ...parsed,
          source,
          fetchedAt: Date.now(),
          error: "",
        };
      } else if (providerKind === "codex") {
        let parsed = null;
        if (agent?.address) {
          const lines = await this.readTerminalScreenLines(agent.address).catch(() => []);
          const screenParsed = parseCodexUsageOutput(lines.join("\n"));
          if (screenParsed.buckets.length > 0) {
            parsed = { ...screenParsed, source: "terminal", fetchedAt: Date.now() };
          }
        }
        if (!parsed && allowTerminalProbe && agent?.address) {
          parsed = await this.probeTerminalQuota(agent, "codex", cx, { cmd: "/status", dismissKey: "" });
        }
        result = parsed || {
          provider: "codex",
          providerLabel: "Codex",
          planLabel: "Subscription",
          isApiBilling: false,
          note: "Click Run /status to query live Codex plan limits.",
          buckets: [],
          source: "session",
          fetchedAt: Date.now(),
          error: "",
        };
      } else {
        const labelMap = { gemini: "Gemini", opencode: "OpenCode", generic: "Agent" };
        result = {
          provider: providerKind,
          providerLabel: labelMap[providerKind] || "Agent",
          planLabel: "",
          isApiBilling: false,
          note: "",
          buckets: [],
          source: "session",
          fetchedAt: Date.now(),
          error: "",
        };
      }

      if (result) {
        if (result.buckets.length > 0 || !existing || existing.buckets.length === 0 || result.isApiBilling) {
          this.setBoundedMap(this.accountQuotaCache, cacheKey, result, 16);
          if (providerKind === "agy") {
            this.accountQuota = result.buckets;
          }
        } else {
          // Preserve last known buckets if refresh hit a transient busy/offline state
          this.setBoundedMap(
            this.accountQuotaCache,
            cacheKey,
            { ...existing, fetchedAt: Date.now(), staleNote: result.error || existing.staleNote || "" },
            16,
          );
        }
      }
    } catch (err) {
      this.logger?.error?.("load-account-quota", err);
    } finally {
      this.accountQuotaInFlight.delete(cacheKey);
      this.loadingQuota = this.accountQuotaInFlight.size > 0;
      if (!this.closed) cx?.notify?.();
    }
  }

  cancelModelSubmenuCloseTask() {
    try { this.modelSubmenuCloseTask?.cancel?.(); } catch {}
    this.modelSubmenuCloseTask = null;
  }

  resetModelMenuState() {
    this.cancelModelSubmenuCloseTask();
    this.modelSubmenu = null;
    this.modelHoveredRow = null;
    this.modelSubmenuHovered = false;
    this.modelFilterFocused = false;
  }

  openModelSubmenu(key, cx) {
    this.cancelModelSubmenuCloseTask();
    if (this.modelSubmenu !== key) {
      this.modelSubmenu = key;
      cx?.notify?.();
    }
  }

  scheduleModelSubmenuClose(cx) {
    this.cancelModelSubmenuCloseTask();
    if (!cx?.timer?.after) return;
    this.modelSubmenuCloseTask = cx.timer.after(MODEL_SUBMENU_CLOSE_DELAY_MS, (timerCx) => {
      this.modelSubmenuCloseTask = null;
      if (this.closed) return;
      if (
        shouldCloseModelSubmenu({
          activeQuickMenu: this.activeQuickMenu,
          modelSubmenu: this.modelSubmenu,
          hoveredRow: this.modelHoveredRow,
          submenuHovered: this.modelSubmenuHovered,
          filterFocused: this.modelFilterFocused,
        })
      ) {
        this.modelSubmenu = null;
        timerCx?.notify?.();
      }
    });
  }

  closeQuickMenu(cx) {
    if (!this.activeQuickMenu) return;
    const prev = this.activeQuickMenu;
    this.activeQuickMenu = null;
    this.resetModelMenuState();
    this.modelTriggerAnchor = null;
    if (prev === "model") {
      this.modelFilterQuery = "";
      try { this.modelFilterInput?.set_value?.(""); } catch {}
    }
    cx?.notify?.();
  }

  toggleQuickMenu(menuName, agent, cx) {
    if (menuName !== "model" && menuName !== "usage" && menuName !== "context" && menuName !== "send-actions") return;
    if (this.activeQuickMenu === menuName) {
      this.activeQuickMenu = null;
      this.resetModelMenuState();
      this.modelTriggerAnchor = null;
      if (menuName === "model") {
        this.modelFilterQuery = "";
        try { this.modelFilterInput?.set_value?.(""); } catch {}
      }
      cx.notify();
      return;
    }
    this.activeQuickMenu = menuName;
    this.slashOpen = false;
    this.resetModelMenuState();
    if (menuName === "send-actions" || menuName === "context") {
      this.modelTriggerAnchor = null;
      cx.notify();
      return;
    }
    if (menuName === "model") {
      const zoom = Math.max(0.25, Number(settings?.()?.zoom) || 1);
      this.modelTriggerAnchor = resolveModelTriggerAnchor({
        triggerBounds: this.modelTriggerBounds,
        rootBounds: this.composerShellBounds || this.rootBounds,
        rootWidth: this.rootWidth,
        contentWidth: this.contentWidth,
        pad: this.columnPad(),
        zoom,
      });
      this.modelFilterQuery = "";
      try { this.modelFilterInput?.set_value?.(""); } catch {}
      cx.notify();
      const { activeTab, pane, space } = this.resolveCurrentContext();
      const cwd = pane?.cwd || space?.folder || this.activeSpaceFolder || "";
      const machine = space?.machine ?? this.activeSpaceMachine ?? null;
      const chatKey = buildChatDraftKey(activeTab?.id, agent?.address);
      const { catalogModels } = this.getActiveModelInfo(agent, pane, space);
      cx.spawn((sCx) => this.loadModelCatalog(agent, cwd, sCx, { machine }));
      cx.spawn((sCx) => this.loadMcpServers(agent, cwd, sCx, { machine }));
      if (chatKey) {
        cx.spawn((sCx) => this.probeTerminalModel(agent, chatKey, catalogModels, sCx));
      }
      return;
    }
    this.modelTriggerAnchor = null;
    cx.notify();
    if (agent) {
      cx.spawn((sCx) => this.loadAccountQuota(agent, sCx, { force: false, allowTerminalProbe: true }));
    }
  }

  renderModelPopoverParts(agent, t, mono, cx) {
    const p = resolveEditorialPalette(t);
    const fonts = resolveEditorialFonts(settings?.());
    const { activeTab, pane, space } = this.resolveCurrentContext();
    const { catalogModels, defaultModel, activeState, cwd, machine } = this.getActiveModelInfo(agent, pane, space);
    const chatKey = buildChatDraftKey(activeTab?.id, agent?.address);
    const families = groupModelsByFamily(catalogModels, {
      activeModelId: activeState.id,
      defaultModelId: defaultModel,
    });
    const activeFamily = families.find((f) => f.isActive) || families.find((f) => f.isDefault) || families[0] || null;
    const splitActive = splitModelAndEffort(activeState.displayLabel, activeState.id);
    const chosenEffort = (chatKey && this.selectedEffortByChat.get(chatKey)) || "";
    const effectiveEffort = chosenEffort || splitActive.effort || activeFamily?.defaultEffort || "default";
    const effortSummary = effectiveEffort && effectiveEffort !== "default"
      ? (chosenEffort ? formatEffortLabel(chosenEffort) : `Default · ${formatEffortLabel(effectiveEffort)}`)
      : "Default";
    const currentModeId = (chatKey && this.selectedModeByChat.get(chatKey)) || "manual";
    const currentMode = getModeOption(currentModeId);
    const mcpList = this.getCachedMcpServers(agent, cwd, machine);
    const mcpEnabledCount = mcpList.filter((s) => s.enabled).length;
    const mcpSummary = mcpList.length > 0 ? `${mcpEnabledCount} of ${mcpList.length} enabled` : "None";
    const submenu = this.modelSubmenu || null;

    const zoom = Math.max(0.25, Number(settings?.()?.zoom) || 1);
    const containerW = this.rootWidth > 0
      ? this.rootWidth
      : this.composerShellBounds?.width > 0
        ? Math.round(this.composerShellBounds.width / zoom)
        : (this.contentWidth || 760);
    const modelLayout = computeModelPopoverLayout({
      anchor: this.modelTriggerAnchor,
      containerWidth: containerW,
      pad: this.columnPad(),
      submenuKey: submenu,
      mainWidth: MODEL_POPOVER_MAIN_WIDTH,
      submenuWidths: MODEL_SUBMENU_WIDTHS,
    });

    const menuRow = (id, key, label, valueText, opts = {}) => {
      const isActive = submenu === key;
      return h_flex()
        .id(id)
        .w_full()
        .h(32)
        .px(10)
        .gap(10)
        .items_center()
        .justify_between()
        .rounded(RADIUS_SM)
        .cursor_pointer()
        .when(isActive, (el) => el.bg(p.hover))
        .hover((s) => s.bg(p.hover))
        .on_hover((hovered, hoverCx) => {
          if (hovered) {
            this.modelHoveredRow = key;
            this.openModelSubmenu(key, hoverCx);
          } else if (this.modelHoveredRow === key) {
            this.modelHoveredRow = null;
            if (!this.modelSubmenuHovered) {
              this.scheduleModelSubmenuClose(hoverCx);
            }
          }
        })
        .on_click((_e, clickCx) => {
          this.modelHoveredRow = key;
          this.openModelSubmenu(key, clickCx);
        })
        .child(
          div()
            .flex_none()
            .font_family(fonts.sans)
            .text_size(12)
            .font_medium()
            .text_color(p.inkPrimary)
            .child(label),
        )
        .child(
          h_flex()
            .gap(6)
            .items_center()
            .min_w(0)
            .when(Boolean(opts.icon), (el) => el.child(svg(opts.icon).size(11.5).flex_none().text_color(p.inkSecondary)))
            .child(
              div()
                .min_w(0)
                .truncate()
                .font_family(fonts.sans)
                .text_size(11.5)
                .text_color(p.inkMuted)
                .child(valueText),
            )
            .child(svg(ICON.chevRight).size(10).flex_none().text_color(p.inkMuted)),
        );
    };

    const mainCard = v_flex()
      .id("agent-chat-model-menu")
      .w(modelLayout.mainWidth)
      .p(5)
      .gap(1)
      .flex_none()
      .rounded(RADIUS_MD)
      .bg(p.popover)
      .border_1()
      .border_color(p.lineStrong)
      .shadow_lg()
      .child(menuRow("model-nav-model", "model", "Model", splitActive.baseLabel || activeState.displayLabel || "Model"))
      .child(menuRow("model-nav-effort", "effort", "Effort", effortSummary))
      .child(menuRow("model-nav-mode", "mode", "Mode", currentMode.label))
      .child(menuRow("model-nav-mcp", "mcp", "MCP servers", mcpSummary));

    let subCard = null;
    if (submenu === "model") {
      const qTokens = String(this.modelFilterQuery || "").trim().toLowerCase().split(/\s+/).filter(Boolean);
      const filteredFamilies = qTokens.length === 0
        ? families
        : families.filter((f) => {
            const hay = `${f.id} ${f.label} ${f.desc}`.toLowerCase();
            return qTokens.every((tok) => hay.includes(tok));
          });
      const metrics = computeDropdownMetrics({
        items: filteredFamilies.map((f) => ({ type: "option", label: f.label, height: 34 })),
        maxHeight: 280,
        defaultRowHeight: 34,
        itemGap: 1,
        padding: 10,
      });
      const modelRows = filteredFamilies.length > 0
        ? filteredFamilies.map((fam) => {
            const pickTarget = () => {
              if (fam.variants.length > 0 && chosenEffort) {
                const matchVar = fam.variants.find((v) => v.effort === chosenEffort);
                if (matchVar) return { id: matchVar.id, label: `${fam.label} (${matchVar.label})` };
              }
              return { id: fam.id, label: fam.label };
            };
            return h_flex()
              .id(`quick-model-${fam.id}`)
              .w_full()
              .h(34)
              .px(8)
              .gap(8)
              .flex_none()
              .items_center()
              .justify_between()
              .rounded(RADIUS_SM)
              .cursor_pointer()
              .when(fam.isActive, (el) => el.bg(p.recessed))
              .hover((s) => s.bg(p.hover))
              .on_click((_e, clickCx) => {
                clickCx.spawn((sCx) => this.selectModel(pickTarget(), agent, sCx));
              })
              .child(
                h_flex()
                  .gap(8)
                  .items_center()
                  .min_w(0)
                  .flex_1()
                  .child(
                    div()
                      .flex_none()
                      .font_family(fonts.sans)
                      .text_size(12)
                      .font_medium()
                      .text_color(p.inkPrimary)
                      .child(fam.label),
                  )
                  .child(
                    div()
                      .flex_1()
                      .min_w(0)
                      .truncate()
                      .font_family(fonts.sans)
                      .text_size(11)
                      .text_color(p.inkMuted)
                      .child(fam.desc || ""),
                  ),
              )
              .when(fam.isActive, (el) =>
                el.child(
                  div()
                    .flex_none()
                    .font_family(fonts.sans)
                    .text_size(11)
                    .font_medium()
                    .text_color(p.instrumentGreenInk)
                    .child("✓"),
                ),
              );
          })
        : [
            div()
              .id("quick-model-empty")
              .h(32)
              .px(8)
              .flex()
              .items_center()
              .font_family(fonts.sans)
              .text_size(11.5)
              .text_color(p.inkMuted)
              .child(this.loadingModels ? "Loading models…" : "No matching models"),
          ];

      const listEl = v_flex()
        .w_full()
        .p(5)
        .gap(1)
        .children(modelRows);

      subCard = v_flex()
        .id("model-submenu-model")
        .w(modelLayout.subWidth)
        .rounded(RADIUS_MD)
        .bg(p.popover)
        .border_1()
        .border_color(p.lineStrong)
        .shadow_lg()
        .overflow_hidden()
        .when(families.length > 5, (el) =>
          el
            .child(
              h_flex()
                .id("quick-model-filter-bar")
                .h(34)
                .px(10)
                .gap(6)
                .items_center()
                .child(svg(ICON.search).size(11.5).flex_none().text_color(p.inkMuted))
                .child(
                  Input.new(this.modelFilterInput)
                    .w_full()
                    .min_w(0)
                    .font_family(fonts.sans)
                    .text_size(12)
                    .text_color(p.inkPrimary),
                ),
            )
            .child(div().w_full().h(1).bg(p.line)),
        )
        .child(
          metrics.shouldScroll === true
            ? div()
                .relative()
                .w_full()
                .h(metrics.bodyHeight)
                .overflow_hidden()
                .on_scroll_wheel((_e, scx) => scx.stop_propagation())
                .child(
                  v_flex()
                    .id("agent-chat-model-list")
                    .size_full()
                    .overflow_y_scroll()
                    .track_scroll(this.modelScrollHandle)
                    .pr(8)
                    .child(listEl),
                )
                .child(
                  div()
                    .absolute()
                    .top(4)
                    .bottom(4)
                    .right(2)
                    .w(6)
                    .child(Scrollbar.vertical("agent-chat-model-list").absolute().inset_0()),
                )
            : listEl,
        );
    } else if (submenu === "effort") {
      const variants = activeFamily?.variants || [];
      const options = variants.length > 0
        ? variants.map((v) => ({ id: v.effort, label: v.label, variantId: v.id }))
        : EFFORT_OPTIONS.map((e) => ({ id: e.id, label: e.label, variantId: "" }));
      const defaultHint = activeFamily?.defaultEffort
        ? `${formatEffortLabel(activeFamily.defaultEffort)} for this model`
        : "Use model default";
      const isDefaultSelected = !chosenEffort && (!splitActive.effort || splitActive.effort === activeFamily?.defaultEffort);
      subCard = v_flex()
        .id("model-submenu-effort")
        .w(modelLayout.subWidth)
        .p(5)
        .gap(1)
        .rounded(RADIUS_MD)
        .bg(p.popover)
        .border_1()
        .border_color(p.lineStrong)
        .shadow_lg()
        .child(
          h_flex()
            .id("quick-effort-default")
            .w_full()
            .px(8)
            .py(6)
            .gap(8)
            .items_center()
            .rounded(RADIUS_SM)
            .cursor_pointer()
            .when(isDefaultSelected, (el) => el.bg(p.recessed))
            .hover((s) => s.bg(p.hover))
            .on_click((_e, clickCx) => {
              clickCx.spawn((sCx) => this.selectEffort("default", "", agent, sCx));
            })
            .child(
              v_flex()
                .flex_1()
                .min_w(0)
                .gap(1)
                .child(div().font_family(fonts.sans).text_size(12).font_medium().text_color(p.inkPrimary).child("Default"))
                .child(div().font_family(fonts.sans).text_size(10.5).text_color(p.inkMuted).truncate().child(defaultHint)),
            )
            .when(isDefaultSelected, (el) =>
              el.child(div().font_family(fonts.sans).text_size(11).text_color(p.instrumentGreenInk).child("✓")),
            ),
        )
        .child(div().w_full().h(1).my(3).bg(p.line))
        .children(
          options.map((opt) => {
            const isSel = chosenEffort
              ? chosenEffort === opt.id
              : (variants.length > 0 && splitActive.effort === opt.id && !isDefaultSelected);
            return h_flex()
              .id(`quick-effort-${opt.id}`)
              .w_full()
              .h(30)
              .px(8)
              .gap(8)
              .items_center()
              .justify_between()
              .rounded(RADIUS_SM)
              .cursor_pointer()
              .when(isSel, (el) => el.bg(p.recessed))
              .hover((s) => s.bg(p.hover))
              .on_click((_e, clickCx) => {
                clickCx.spawn((sCx) => this.selectEffort(opt.id, opt.variantId, agent, sCx));
              })
              .child(div().font_family(fonts.sans).text_size(12).font_medium().text_color(p.inkPrimary).child(opt.label))
              .when(isSel, (el) =>
                el.child(div().font_family(fonts.sans).text_size(11).text_color(p.instrumentGreenInk).child("✓")),
              );
          }),
        );
    } else if (submenu === "mode") {
      subCard = v_flex()
        .id("model-submenu-mode")
        .w(modelLayout.subWidth)
        .p(5)
        .gap(1)
        .rounded(RADIUS_MD)
        .bg(p.popover)
        .border_1()
        .border_color(p.lineStrong)
        .shadow_lg()
        .children(
          MODE_OPTIONS.map((m) => {
            const isSel = currentModeId === m.id;
            return h_flex()
              .id(`quick-mode-${m.id}`)
              .w_full()
              .px(8)
              .py(6)
              .gap(8)
              .items_center()
              .justify_between()
              .rounded(RADIUS_SM)
              .cursor_pointer()
              .when(isSel, (el) => el.bg(p.recessed))
              .hover((s) => s.bg(p.hover))
              .on_click((_e, clickCx) => {
                clickCx.spawn((sCx) => this.selectMode(m.id, agent, sCx));
              })
              .child(
                v_flex()
                  .flex_1()
                  .min_w(0)
                  .gap(1)
                  .child(div().font_family(fonts.sans).text_size(12).font_medium().text_color(p.inkPrimary).child(m.label))
                  .child(div().font_family(fonts.sans).text_size(10.5).text_color(p.inkMuted).truncate().child(m.desc)),
              )
              .when(isSel, (el) =>
                el.child(div().font_family(fonts.sans).text_size(11).text_color(p.instrumentGreenInk).child("✓")),
              );
          }),
        );
    } else if (submenu === "mcp") {
      subCard = v_flex()
        .id("model-submenu-mcp")
        .w(modelLayout.subWidth)
        .rounded(RADIUS_MD)
        .bg(p.popover)
        .border_1()
        .border_color(p.lineStrong)
        .shadow_lg()
        .overflow_hidden()
        .child(
          v_flex()
            .w_full()
            .p(5)
            .gap(1)
            .when(mcpList.length === 0, (el) =>
              el.child(
                div()
                  .h(32)
                  .px(8)
                  .flex()
                  .items_center()
                  .font_family(fonts.sans)
                  .text_size(11.5)
                  .text_color(p.inkMuted)
                  .child(this.loadingMcp ? "Loading MCP servers…" : "No MCP servers found"),
              ),
            )
            .children(
              mcpList.map((srv) =>
                h_flex()
                  .id(`quick-mcp-${srv.name}`)
                  .w_full()
                  .h(30)
                  .px(8)
                  .gap(8)
                  .items_center()
                  .rounded(RADIUS_SM)
                  .tooltip(srv.source)
                  .child(
                    div()
                      .w(12)
                      .flex_none()
                      .font_family(fonts.sans)
                      .text_size(11)
                      .text_color(srv.enabled ? p.instrumentGreenInk : p.inkMuted)
                      .child(srv.enabled ? "✓" : "–"),
                  )
                  .child(
                    div()
                      .flex_1()
                      .min_w(0)
                      .truncate()
                      .font_family(fonts.sans)
                      .text_size(12)
                      .text_color(srv.enabled ? p.inkPrimary : p.inkMuted)
                      .child(srv.name),
                  ),
              ),
            ),
        )
        .child(div().w_full().h(1).bg(p.line))
        .child(
          div()
            .p(5)
            .child(
              h_flex()
                .id("quick-mcp-refresh")
                .w_full()
                .h(30)
                .px(8)
                .gap(8)
                .items_center()
                .rounded(RADIUS_SM)
                .cursor_pointer()
                .text_color(p.inkSecondary)
                .hover((s) => s.bg(p.hover).text_color(p.inkPrimary))
                .on_click((_e, clickCx) => {
                  clickCx.spawn((sCx) => this.loadMcpServers(agent, cwd, sCx, { force: true, machine }));
                })
                .child(
                  this.loadingMcp
                    ? svg(ICON.spinner).size(12).flex_none().text_color(p.signalRed).spin(900)
                    : svg(ICON.refresh).size(12).flex_none(),
                )
                .child(div().font_family(fonts.sans).text_size(12).font_medium().child("Refresh servers")),
            ),
        );
    }

    return { layout: modelLayout, mainCard, subCard };
  }

  renderQuickActionPopover(agent, t, mono, cx) {
    const menu = this.activeQuickMenu;
    if (!menu) return null;
    const p = resolveEditorialPalette(t);
    const fonts = resolveEditorialFonts(settings?.());
    const kind = detectAgentKind(agent);

    const headerRow = (title, _terminalCmd, _terminalLabel, extraEl = null) =>
      h_flex()
        .px(12)
        .pt(10)
        .pb(6)
        .gap(8)
        .items_center()
        .justify_between()
        .child(
          div()
            .font_family(fonts.sans)
            .text_size(12)
            .font_semibold()
            .text_color(p.inkPrimary)
            .child(title)
        )
        .when(Boolean(extraEl), (el) =>
          el.child(
            h_flex()
              .gap(6)
              .items_center()
              .child(extraEl)
          )
        );

    if (menu === "usage") {
      const { space } = this.resolveCurrentContext();
      const providerKind = detectModelProviderKind(agent);
      const stats = summarizeSessionUsage(this.parserState, this.groupedItems);
      const cachedQuota = this.getCachedAccountQuota(agent, space);
      const quotaBuckets = cachedQuota?.buckets || [];
      const groupedQuota = groupQuotaBuckets(quotaBuckets);
      const usageCmd = providerKind === "codex" ? "/status" : providerKind === "gemini" ? "/stats" : "/usage";
      const providerTitle = cachedQuota?.providerLabel
        || (providerKind === "claude" ? "Claude" : providerKind === "agy" ? "Antigravity" : providerKind === "codex" ? "Codex" : providerKind === "gemini" ? "Gemini" : "Plan");
      const planBadge = cachedQuota?.planLabel || "";
      const isRefreshing = Boolean(this.loadingQuota);
      const BAR_TRACK_PX = 292;

      return v_flex()
        .id("agent-chat-usage-popover")
        .w(320)
        .rounded(RADIUS_MD)
        .bg(p.popover)
        .border_1()
        .border_color(p.lineStrong)
        .shadow_lg()
        .overflow_hidden()
        .child(
          h_flex()
            .px(14)
            .pt(12)
            .pb(10)
            .gap(8)
            .items_center()
            .justify_between()
            .child(
              div()
                .font_family(fonts.sans)
                .text_size(12.5)
                .font_semibold()
                .text_color(p.inkPrimary)
                .child("Plan usage")
            )
            .when(Boolean(planBadge), (el) =>
              el.child(
                div()
                  .flex_none()
                  .px(6)
                  .py(1)
                  .rounded(RADIUS_XS)
                  .bg(p.recessed)
                  .font_family(fonts.sans)
                  .text_size(10.5)
                  .font_medium()
                  .text_color(p.inkSecondary)
                  .child(planBadge)
              )
            )
        )
        .child(
          v_flex()
            .w_full()
            .px(14)
            .pb(12)
            .gap(12)
            .when(isRefreshing && quotaBuckets.length === 0, (el) =>
              el.child(
                div()
                  .py(4)
                  .font_family(fonts.sans)
                  .text_size(12)
                  .text_color(p.inkMuted)
                  .child("Loading usage…")
              )
            )
            .when(groupedQuota.length > 0, (el) =>
              el.children(
                groupedQuota.map((grp, gIdx) =>
                  v_flex()
                    .w_full()
                    .gap(10)
                    .when(gIdx > 0, (g) => g.pt(8).border_t(1).border_color(p.line))
                    .when(Boolean(grp.name), (g) =>
                      g.child(
                        div()
                          .font_family(fonts.sans)
                          .text_size(11)
                          .font_medium()
                          .text_color(p.inkMuted)
                          .truncate()
                          .child(grp.name)
                      )
                    )
                    .children(
                      grp.buckets.map((b) => {
                        const isCritical = b.usedPct >= 85;
                        const isWarn = b.usedPct >= 65 && b.usedPct < 85;
                        const barFill = isCritical ? p.faultRed : isWarn ? p.faultRedInk : p.instrumentGreen;
                        const fillPx = b.usedPct <= 0 ? 0 : Math.max(4, Math.round((b.usedPct / 100) * BAR_TRACK_PX));
                        const shortLabel = formatQuotaBucketShortLabel(b.label, b.id);
                        return v_flex()
                          .id(`agent-usage-bucket-${b.id}`)
                          .w_full()
                          .gap(5)
                          .tooltip(`${b.label}: ${b.usedPct}% used (${b.remainingPct}% left)`)
                          .child(
                            h_flex()
                              .w_full()
                              .justify_between()
                              .items_center()
                              .gap(8)
                              .child(
                                h_flex()
                                  .gap(5)
                                  .items_center()
                                  .min_w(0)
                                  .child(
                                    div()
                                      .font_family(fonts.sans)
                                      .text_size(12)
                                      .font_medium()
                                      .text_color(p.inkPrimary)
                                      .truncate()
                                      .child(shortLabel)
                                  )
                                  .child(
                                    div()
                                      .font_family(fonts.mono)
                                      .text_size(11.5)
                                      .font_semibold()
                                      .text_color(isCritical ? p.faultRedInk : p.inkPrimary)
                                      .child(`${b.usedPct}%`)
                                  )
                              )
                              .when(Boolean(b.resetLabel), (r) =>
                                r.child(
                                  div()
                                    .font_family(fonts.sans)
                                    .text_size(11)
                                    .text_color(p.inkMuted)
                                    .truncate()
                                    .child(`Resets ${b.resetLabel}`)
                                )
                              )
                          )
                          .child(
                            div()
                              .w_full()
                              .h(5)
                              .rounded_full()
                              .bg(p.recessed)
                              .overflow_hidden()
                              .when(fillPx > 0, (track) =>
                                track.child(
                                  div()
                                    .h_full()
                                    .w(fillPx)
                                    .rounded_full()
                                    .bg(barFill)
                                )
                              )
                          )
                          .when(Boolean(b.spentText), (meta) =>
                            meta.child(
                              div()
                                .font_family(fonts.mono)
                                .text_size(10)
                                .text_color(p.inkMuted)
                                .truncate()
                                .child(b.spentText)
                            )
                          );
                      })
                    )
                )
              )
            )
            .when(!isRefreshing && quotaBuckets.length === 0, (el) =>
              el.child(
                div()
                  .py(2)
                  .font_family(fonts.sans)
                  .text_size(11.5)
                  .text_color(p.inkMuted)
                  .child(
                    cachedQuota?.note
                      || (agent?.status === "working"
                        ? `${providerTitle} is busy — refresh when idle.`
                        : `No usage data yet. Click refresh to check ${usageCmd}.`)
                  )
              )
            )
        )
        .child(div().w_full().h(1).bg(p.line))
        .child(
          h_flex()
            .w_full()
            .px(14)
            .py(8)
            .gap(10)
            .items_center()
            .justify_between()
            .child(
              div()
                .font_family(fonts.sans)
                .text_size(11)
                .text_color(p.inkMuted)
                .truncate()
                .child(
                  cachedQuota?.fetchedAt
                    ? `Updated ${formatRelativeAge(cachedQuota.fetchedAt)}`
                    : (stats.totalTokens > 0
                        ? `${formatTokenCount(stats.totalTokens)} tokens`
                        : `${stats.userTurns} ${stats.userTurns === 1 ? "turn" : "turns"}`)
                )
            )
            .child(
              h_flex()
                .id("agent-usage-refresh")
                .w(24)
                .h(24)
                .flex_none()
                .items_center()
                .justify_center()
                .rounded(RADIUS_SM)
                .cursor_pointer()
                .tooltip("Refresh usage")
                .hover((s) => (isRefreshing ? s.bg(p.hover) : s.bg(p.hover).text_color(p.inkPrimary)))
                .on_click((_e, clickCx) => {
                  if (agent) {
                    clickCx.spawn((sCx) => this.loadAccountQuota(agent, sCx, { force: true, allowTerminalProbe: true }));
                  }
                })
                .child(
                  isRefreshing
                    ? svg(ICON.spinner).size(12).flex_none().text_color(p.signalRed).spin(900)
                    : svg(ICON.refresh).size(12.5).flex_none().text_color(p.inkSecondary),
                )
            )
        );
    }

    if (menu === "context") {
      const { pane, space } = this.resolveCurrentContext();
      const { activeState } = this.getActiveModelInfo(agent, pane, space);
      const providerKind = detectModelProviderKind(agent);
      const ctxInfo = summarizeContextWindow(this.parserState, {
        modelId: activeState.id,
        providerKind,
      });
      const BAR_TRACK_PX = 264;
      const isCritical = ctxInfo.usedPct >= 85;
      const isWarn = ctxInfo.usedPct >= 65 && ctxInfo.usedPct < 85;
      const barFill = isCritical ? p.faultRed : isWarn ? p.faultRedInk : p.instrumentGreen;
      const fillPx = ctxInfo.usedPct <= 0 ? 0 : Math.max(4, Math.round((ctxInfo.usedPct / 100) * BAR_TRACK_PX));
      const cacheTone = ctxInfo.cacheState === "expired"
        ? p.faultRedInk
        : ctxInfo.cacheState === "active"
          ? p.instrumentGreenInk
          : p.inkMuted;

      const kvRow = (label, value, valueColor = p.inkPrimary) =>
        h_flex()
          .w_full()
          .justify_between()
          .items_center()
          .gap(10)
          .child(
            div()
              .font_family(fonts.sans)
              .text_size(12)
              .text_color(p.inkSecondary)
              .child(label),
          )
          .child(
            div()
              .font_family(fonts.mono)
              .text_size(11.5)
              .font_medium()
              .text_color(valueColor)
              .child(value),
          );

      return v_flex()
        .id("agent-chat-context-popover")
        .w(292)
        .rounded(RADIUS_MD)
        .bg(p.popover)
        .border_1()
        .border_color(p.lineStrong)
        .shadow_lg()
        .overflow_hidden()
        .child(
          v_flex()
            .w_full()
            .px(14)
            .py(12)
            .gap(6)
            .child(kvRow("Prompt cache", ctxInfo.cacheLabel, cacheTone))
            .child(kvRow("Last prompt", ctxInfo.lastPromptCachedPct !== null ? `${ctxInfo.lastPromptCachedPct}% cached` : "—"))
            .child(kvRow("This session", ctxInfo.sessionCachedPct !== null ? `${ctxInfo.sessionCachedPct}% cached` : "—"))
            .when(ctxInfo.cacheExpired, (el) =>
              el.child(
                div()
                  .pt(2)
                  .font_family(fonts.sans)
                  .text_size(11)
                  .text_color(p.inkMuted)
                  .child("The next message re-reads most of the context."),
              ),
            ),
        )
        .child(div().w_full().h(1).bg(p.line))
        .child(
          v_flex()
            .w_full()
            .px(14)
            .py(12)
            .gap(8)
            .child(
              h_flex()
                .w_full()
                .justify_between()
                .items_center()
                .child(
                  div()
                    .font_family(fonts.sans)
                    .text_size(12)
                    .font_semibold()
                    .text_color(p.inkPrimary)
                    .child("Context window"),
                )
                .child(
                  div()
                    .font_family(fonts.mono)
                    .text_size(11.5)
                    .font_semibold()
                    .text_color(isCritical ? p.signalRedInk : p.inkPrimary)
                    .child(`${ctxInfo.usedPct}%`),
                ),
            )
            .child(
              div()
                .w_full()
                .h(5)
                .rounded_full()
                .bg(p.recessed)
                .overflow_hidden()
                .when(fillPx > 0, (track) =>
                  track.child(div().h_full().w(fillPx).rounded_full().bg(barFill)),
                ),
            )
            .child(
              v_flex()
                .w_full()
                .pt(2)
                .gap(5)
                .child(kvRow("Used", `${formatTokenCount(ctxInfo.usedTokens)} tokens`))
                .child(kvRow("Available", `${formatTokenCount(ctxInfo.availableTokens)} tokens`))
                .child(kvRow("Total", `${formatTokenCount(ctxInfo.totalTokens)} tokens`))
                .child(kvRow("Compacts at", `${formatTokenCount(ctxInfo.compactsAtTokens)} tokens`)),
            ),
        )
        .when(Boolean(ctxInfo.estimatedCostLabel), (el) =>
          el
            .child(div().w_full().h(1).bg(p.line))
            .child(
              div()
                .w_full()
                .px(14)
                .py(10)
                .child(kvRow("Estimated cost at API rates", ctxInfo.estimatedCostLabel)),
            ),
        );
    }

    if (menu === "resume") {
      const list = this.recentSessions || [];
      return v_flex()
        .w(360)
        .max_w(400)
        .rounded(RADIUS_MD)
        .bg(p.popover)
        .border_1()
        .border_color(p.lineStrong)
        .shadow_lg()
        .overflow_hidden()
        .child(headerRow("Resume session", "/resume", "Open /resume"))
        .child(
          v_flex()
            .p(6)
            .gap(2)
            .when(this.loadingSessions, (el) =>
              el.child(div().px(10).py(10).font_family(fonts.sans).text_size(11.5).text_color(p.inkMuted).child("Loading recent sessions…"))
            )
            .when(!this.loadingSessions && list.length === 0, (el) =>
              el.child(
                div()
                  .px(10)
                  .py(10)
                  .font_family(fonts.sans)
                  .text_size(11.5)
                  .text_color(p.inkMuted)
                  .child("No local sessions found. Click Open /resume to browse in Terminal.")
              )
            )
            .when(!this.loadingSessions && list.length > 0, (el) =>
              el.children(
                list.map((s) =>
                  h_flex()
                    .id(`quick-resume-${s.id}`)
                    .h(32)
                    .px(10)
                    .gap(8)
                    .items_center()
                    .justify_between()
                    .rounded(RADIUS_SM)
                    .cursor_pointer()
                    .bg(s.isCurrent ? p.recessed : p.surface)
                    .when(s.isCurrent, (el) => el.border_1().border_color(p.line))
                    .hover((st) => st.bg(p.recessed))
                    .on_click((_e, clickCx) =>
                      clickCx.spawn((sCx) => this.runCommandInTerminal(`/resume ${s.id}`, sCx, { switchView: false }))
                    )
                    .child(
                      div()
                        .flex_1()
                        .min_w(0)
                        .truncate()
                        .font_family(fonts.sans)
                        .text_size(12)
                        .text_color(p.inkPrimary)
                        .child(s.title)
                    )
                    .child(
                      div()
                        .flex_none()
                        .font_family(fonts.mono)
                        .text_size(10)
                        .text_color(s.isCurrent ? p.instrumentGreenInk : p.inkMuted)
                        .child(s.isCurrent ? "Current" : formatRelativeAge(s.mtimeMs))
                    )
                )
              )
            )
        );
    }

    if (menu === "send-actions") {
      const actions = this.getSendActions();
      const metricItems = actions.map((act) => ({
        type: "option",
        label: act.name,
        height: 32,
      }));
      const metrics = computeDropdownMetrics({
        items: metricItems,
        maxHeight: 240,
        defaultRowHeight: 32,
        itemGap: 1,
        padding: 10,
      });

      const listBody = v_flex()
        .w_full()
        .px(5)
        .pb(5)
        .gap(1)
        .when(actions.length === 0, (el) =>
          el.child(
            div()
              .h(32)
              .px(8)
              .flex()
              .items_center()
              .font_family(fonts.sans)
              .text_size(12)
              .text_color(p.inkMuted)
              .child("No actions yet"),
          ),
        )
        .children(
          actions.map((act) =>
            h_flex()
              .id(`quick-send-action-${act.id}`)
              .w_full()
              .h(32)
              .px(8)
              .flex_none()
              .items_center()
              .rounded(RADIUS_SM)
              .cursor_pointer()
              .tooltip(act.prompt)
              .hover((st) => st.bg(p.hover))
              .on_click((_e, clickCx) => clickCx.spawn((sCx) => this.sendActionMessage(act, sCx)))
              .child(
                div()
                  .flex_1()
                  .min_w(0)
                  .truncate()
                  .font_family(fonts.sans)
                  .text_size(12.5)
                  .font_medium()
                  .text_color(p.inkPrimary)
                  .child(act.name),
              ),
          ),
        );

      return v_flex()
        .id("agent-quick-popover")
        .w(248)
        .rounded(RADIUS_MD)
        .bg(p.popover)
        .border_1()
        .border_color(p.lineStrong)
        .shadow_lg()
        .overflow_hidden()
        .child(
          div()
            .px(12)
            .pt(9)
            .pb(3)
            .font_family(fonts.sans)
            .text_size(11)
            .font_medium()
            .text_color(p.inkMuted)
            .child("Actions"),
        )
        .child(
          metrics.shouldScroll
            ? div()
                .w_full()
                .h(metrics.bodyHeight)
                .overflow_y_scrollbar()
                .track_scroll(this.sendActionsScrollHandle)
                .child(listBody)
            : listBody,
        )
        .child(div().w_full().h(1).bg(p.line))
        .child(
          div()
            .w_full()
            .px(5)
            .py(5)
            .child(
              h_flex()
                .id("quick-manage-send-actions")
                .w_full()
                .h(32)
                .px(8)
                .gap(8)
                .items_center()
                .rounded(RADIUS_SM)
                .cursor_pointer()
                .text_color(p.inkSecondary)
                .hover((st) => st.bg(p.hover).text_color(p.inkPrimary))
                .on_click((_e, clickCx) => {
                  this.activeQuickMenu = null;
                  this.resetModelMenuState();
                  this.modelTriggerAnchor = null;
                  clickCx.notify();
                  openOverlay({
                    mod: "goddard-modals",
                    kind: "dialog",
                    frame: "none",
                    width: 520,
                    height: 500,
                    props: { role: "layout-settings", tab: "actions" },
                  });
                })
                .child(svg(ICON.settings).size(13).flex_none())
                .child(
                  div()
                    .font_family(fonts.sans)
                    .text_size(12)
                    .font_medium()
                    .child("Manage actions…"),
                ),
            ),
        );
    }

    return null;
  }

  renderQueuedMessagesCard(activeTab, agent, t, cx) {
    const chatKey = buildChatDraftKey(activeTab?.id, agent?.address);
    const items = chatKey ? this.messageQueue.list(chatKey) : [];
    if (items.length === 0) return null;

    const p = resolveEditorialPalette(t);
    const fonts = resolveEditorialFonts(settings?.());
    const headerLabel = items.length === 1 ? "Queued message" : `${items.length} queued messages`;
    const sendNowBg = withHexAlpha(p.signalRed, "24");
    const sendNowBorder = withHexAlpha(p.signalRed, "6b");
    const deleteHoverBg = withHexAlpha(p.signalRed, "1f");

    return h_flex()
      .id("agent-chat-queue-wrap")
      .w_full()
      .px(CHAT_COLUMN_MIN_PAD)
      .justify_center()
      .pt(6)
      .pb(6)
      .flex_none()
      .child(
        v_flex()
          .id("agent-chat-queue-card")
          .flex_1()
          .max_w(CHAT_COLUMN_MAX_WIDTH)
          .min_w(0)
          .rounded(RADIUS_MD)
          .bg(p.surface)
          .border_1()
          .border_color(p.lineStrong)
          .shadow_sm()
          .overflow_hidden()
          .child(
            h_flex()
              .w_full()
              .px(12)
              .py(6)
              .gap(8)
              .items_center()
              .justify_between()
              .bg(p.recessed)
              .border_b_1()
              .border_color(p.line)
              .child(
                h_flex()
                  .gap(6)
                  .items_center()
                  .child(
                    div()
                      .w(6)
                      .h(6)
                      .rounded_full()
                      .bg(p.signalRed)
                  )
                  .child(
                    div()
                      .font_family(fonts.sans)
                      .text_size(11)
                      .font_semibold()
                      .text_color(p.inkPrimary)
                      .child(headerLabel)
                  )
              )
              .child(
                div()
                  .font_family(fonts.sans)
                  .text_size(10.5)
                  .text_color(p.inkMuted)
                  .child("Will send when agent finishes")
              )
          )
          .children(
            items.map((item, idx) => {
              const preview = formatQueuedMessagePreview(item.rawText, item.attachments, 140);
              const attachCount = Array.isArray(item.attachments) ? item.attachments.length : 0;
              return h_flex()
                .id(`agent-chat-queue-item-${idx}`)
                .w_full()
                .px(12)
                .py(7)
                .gap(10)
                .items_center()
                .justify_between()
                .when(idx > 0, (el) => el.border_t_1().border_color(p.line))
                .child(
                  h_flex()
                    .flex_1()
                    .min_w(0)
                    .gap(6)
                    .items_center()
                    .child(
                      div()
                        .flex_1()
                        .min_w(0)
                        .font_family(fonts.sans)
                        .text_size(12)
                        .text_color(p.inkPrimary)
                        .truncate()
                        .child(preview)
                    )
                    .when(attachCount > 0, (el) =>
                      el.child(
                        div()
                          .flex_none()
                          .px(6)
                          .py(1)
                          .rounded(RADIUS_XS)
                          .bg(p.recessed)
                          .border_1()
                          .border_color(p.line)
                          .font_family(fonts.mono)
                          .text_size(10)
                          .text_color(p.inkSecondary)
                          .child(attachCount === 1 ? "+1 file" : `+${attachCount} files`)
                      )
                    )
                )
                .child(
                  h_flex()
                    .flex_none()
                    .gap(5)
                    .items_center()
                    .child(
                      h_flex()
                        .id(`agent-chat-queue-send-${idx}`)
                        .h(24)
                        .px(8)
                        .gap(4)
                        .items_center()
                        .rounded(RADIUS_SM)
                        .bg(sendNowBg)
                        .border_1()
                        .border_color(sendNowBorder)
                        .cursor_pointer()
                        .hover((s) => s.bg(p.signalRed).border_color(p.signalRed))
                        .tooltip("Send this message immediately")
                        .on_mouse_down("left", (_e, mCx) => mCx.stop_propagation())
                        .on_click((_e, clickCx) => {
                          clickCx.stop_propagation();
                          clickCx.spawn((sCx) => this.sendQueuedMessageNow(chatKey, item.id, sCx));
                        })
                        .child(svg(ICON.send).size(10.5).text_color(p.inkPrimary))
                        .child(
                          div()
                            .font_family(fonts.sans)
                            .text_size(11)
                            .font_semibold()
                            .text_color(p.inkPrimary)
                            .child("Send now")
                        )
                    )
                    .child(
                      h_flex()
                        .id(`agent-chat-queue-edit-${idx}`)
                        .h(24)
                        .px(8)
                        .gap(4)
                        .items_center()
                        .rounded(RADIUS_SM)
                        .bg(p.recessed)
                        .border_1()
                        .border_color(p.line)
                        .cursor_pointer()
                        .hover((s) => s.border_color(p.lineInk))
                        .tooltip("Move back to input to edit")
                        .on_mouse_down("left", (_e, mCx) => mCx.stop_propagation())
                        .on_click((_e, clickCx) => {
                          clickCx.stop_propagation();
                          this.editQueuedMessage(chatKey, item.id, clickCx);
                        })
                        .child(svg(ICON.edit).size(10.5).text_color(p.inkSecondary))
                        .child(
                          div()
                            .font_family(fonts.sans)
                            .text_size(11)
                            .font_medium()
                            .text_color(p.inkSecondary)
                            .child("Edit")
                        )
                    )
                    .child(
                      h_flex()
                        .id(`agent-chat-queue-delete-${idx}`)
                        .h(24)
                        .px(8)
                        .gap(4)
                        .items_center()
                        .rounded(RADIUS_SM)
                        .bg(p.recessed)
                        .border_1()
                        .border_color(p.line)
                        .cursor_pointer()
                        .hover((s) => s.bg(deleteHoverBg).border_color(sendNowBorder))
                        .tooltip("Remove from queue")
                        .on_mouse_down("left", (_e, mCx) => mCx.stop_propagation())
                        .on_click((_e, clickCx) => {
                          clickCx.stop_propagation();
                          this.deleteQueuedMessage(chatKey, item.id, clickCx);
                        })
                        .child(svg(ICON.close).size(10).text_color(p.inkMuted))
                        .child(
                          div()
                            .font_family(fonts.sans)
                            .text_size(11)
                            .font_medium()
                            .text_color(p.inkSecondary)
                            .child("Delete")
                        )
                    )
                );
            })
          )
      );
  }

  renderComposer(agent, pane, t, mono, cx) {
    const p = resolveEditorialPalette(t);
    const fonts = resolveEditorialFonts(settings?.());
    const rawVal = this.composer?.value?.() ?? "";
    const val = rawVal.trim();
    const attached = this.attachedFiles || [];
    const isWorking = agent?.status === "working";
    const composerChatKey = this.activeAgentKey || buildChatDraftKey(this.activeTabId, agent?.address);
    const isSending = Boolean(composerChatKey && this.chatActivity?.isSending?.(composerChatKey));
    const hasInput = val.length > 0 || attached.length > 0;
    const willQueue = hasInput && shouldQueueComposerMessage({
      agentStatus: agent?.status,
      isSending,
      isSlash: isSlashCommandMessage(val),
    });
    const canSend = hasInput && (willQueue || !isSending);
    const isFocused = Boolean(this.composer?.is_focused?.());
    const { chatFont, chatFontSize } = this.getLayoutSettings();
    const bodyFont = chatFont || fonts.sans;
    const { activeState } = this.getActiveModelInfo(agent, pane);
    const modelShort = activeState.displayLabel || "Model";

    const quickKey = (id, menuName, label) => {
      const on = this.activeQuickMenu === menuName;
      return h_flex()
        .id(id)
        .h(24)
        .px(8)
        .gap(4)
        .items_center()
        .rounded(RADIUS_SM)
        .border_1()
        .border_color(on ? p.lineInk : p.line)
        .bg(on ? p.recessed : p.surface)
        .cursor_pointer()
        .hover((s) => s.bg(p.recessed).border_color(p.lineInk))
        .on_click((_e, clickCx) => this.toggleQuickMenu(menuName, agent, clickCx))
        .child(
          div()
            .font_family(fonts.sans)
            .text_size(11)
            .font_medium()
            .text_color(on ? p.inkPrimary : p.inkSecondary)
            .truncate()
            .max_w(160)
            .child(label)
        );
    };

    const sendActive = canSend || isWorking;
    const splitMenuOpen = this.activeQuickMenu === "send-actions";
    const splitDividerColor = sendActive ? withHexAlpha(p.accentForeground, "38") : p.lineStrong;

    return h_flex()
      .id("agent-chat-composer-shell")
      .w_full()
      .px(CHAT_COLUMN_MIN_PAD)
      .justify_center()
      .pt(6)
      .pb(14)
      .flex_none()
      .bg(p.surface)
      .font_family(bodyFont)
      .on_mouse_move((e) => {
        if (e?.bounds) this.composerShellBounds = e.bounds;
      })
      .on_mouse_down("left", (e) => {
        if (e?.bounds) this.composerShellBounds = e.bounds;
      })
      .on_size_change((size, sCx) => {
        const zoom = Math.max(0.25, Number(settings?.()?.zoom) || 1);
        const nextH = Math.round((size?.height || 108) / zoom);
        if (nextH > 0 && Math.abs(nextH - (this.composerShellHeight || 108)) >= 2) {
          this.composerShellHeight = nextH;
          if (this.activeQuickMenu || this.slashOpen) {
            sCx.notify();
          }
        }
      })
      .child(
        v_flex()
          .flex_1()
          .max_w(CHAT_COLUMN_MAX_WIDTH)
          .min_w(0)
          .gap(4)
          .child(
            v_flex()
              .w_full()
              .rounded(RADIUS_MD)
              .bg(p.surface)
              .border_1()
              .border_color(isFocused ? p.lineInk : p.lineStrong)
              .overflow_hidden()
              .on_drop((e, dropCx) => this.addAttachedFiles(e?.paths, dropCx))
              .when(attached.length > 0, (el) =>
                el.child(
                  h_flex()
                    .w_full()
                    .px(10)
                    .pt(8)
                    .pb(6)
                    .gap(6)
                    .flex_wrap()
                    .border_b(1)
                    .border_color(p.line)
                    .children(
                      attached.map((filePath) =>
                        h_flex()
                          .id(`attach-chip-${filePath}`)
                          .h(22)
                          .px(7)
                          .gap(5)
                          .items_center()
                          .rounded(RADIUS_XS)
                          .bg(p.recessed)
                          .border_1()
                          .border_color(p.line)
                          .tooltip(filePath)
                          .child(svg(ICON.file).size(10.5).flex_none().text_color(p.inkSecondary))
                          .child(
                            div()
                              .max_w(180)
                              .truncate()
                              .font_family(fonts.mono)
                              .text_size(10.5)
                              .text_color(p.inkPrimary)
                              .child(basenameOf(filePath) || filePath),
                          )
                          .child(
                            h_flex()
                              .id(`attach-rm-${filePath}`)
                              .size(16)
                              .items_center()
                              .justify_center()
                              .rounded(RADIUS_XS)
                              .cursor_pointer()
                              .text_color(p.inkMuted)
                              .hover((s) => s.bg(p.surface).text_color(p.inkPrimary))
                              .on_click((_e, rmCx) => this.removeAttachedFile(filePath, rmCx))
                              .child(svg(ICON.close).size(9)),
                          ),
                      ),
                    ),
                ),
              )
              .child(
                div()
                  .w_full()
                  .px(12)
                  .py(9)
                  .on_key_down((e, cx) => {
                    const ks = String(e?.keystroke || "").toLowerCase();
                    const key = String(e?.key || "").toLowerCase();
                    const mods = e?.modifiers || {};
                    const hasCmdCtrl = Boolean(mods.control || mods.platform);
                    if (
                      (hasCmdCtrl && key === "v") ||
                      (mods.shift && key === "insert") ||
                      ks === "ctrl-v" ||
                      ks === "cmd-v" ||
                      ks === "shift-insert"
                    ) {
                      this.lastComposerPasteKeyAt = Date.now();
                    } else if (
                      (hasCmdCtrl && (key === "z" || key === "y")) ||
                      ks === "ctrl-z" ||
                      ks === "cmd-z" ||
                      ks === "ctrl-y" ||
                      ks === "cmd-y" ||
                      ks === "ctrl-shift-z" ||
                      ks === "cmd-shift-z"
                    ) {
                      this.lastComposerUndoRedoAt = Date.now();
                    }
                    if (e.key === "escape" && (this.slashOpen || this.activeQuickMenu)) {
                      this.slashOpen = false;
                      this.activeQuickMenu = null;
                      this.resetModelMenuState();
                      this.modelTriggerAnchor = null;
                      cx.notify();
                    }
                  })
                  .child(
                    Textarea.new(this.composer)
                      .w_full()
                      .min_w(0)
                      .font_family(bodyFont)
                      .text_size(chatFontSize)
                      .text_color(p.inkPrimary)
                  )
              )
              .child(
                h_flex()
                  .w_full()
                  .px(10)
                  .pt(2)
                  .pb(8)
                  .gap(8)
                  .items_center()
                  .justify_between()
                  .child(
                    h_flex()
                      .gap(6)
                      .items_center()
                      .min_w(0)
                      .child(
                        h_flex()
                          .id("agent-chat-attach")
                          .w(24)
                          .h(24)
                          .flex_none()
                          .items_center()
                          .justify_center()
                          .rounded(RADIUS_SM)
                          .border_1()
                          .border_color(p.line)
                          .bg(p.surface)
                          .cursor_pointer()
                          .text_color(p.inkSecondary)
                          .tooltip("Attach files (or drag & drop files / paste image)")
                          .hover((s) => s.bg(p.recessed).border_color(p.lineInk).text_color(p.inkPrimary))
                          .on_click((_e, pickCx) => pickCx.spawn((sCx) => this.pickFilesToAttach(sCx)))
                          .child(svg(ICON.paperclip).size(12.5)),
                      )
                  )
                  .child(
                    h_flex()
                      .gap(6)
                      .items_center()
                      .min_w(0)
                      .child((() => {
                        const modelOpen = this.activeQuickMenu === "model";
                        const providerKind = detectModelProviderKind(agent);
                        const splitPill = splitModelAndEffort(activeState.displayLabel, activeState.id);
                        const { activeTab, terminal } = this.resolveCurrentContext();
                        const chatKey = buildChatDraftKey(activeTab?.id, agent?.address);
                        const chosenEffort = (chatKey && this.selectedEffortByChat.get(chatKey)) || "";
                        const effLabel = chosenEffort
                          ? formatEffortLabel(chosenEffort)
                          : (splitPill.effort ? formatEffortLabel(splitPill.effort) : "");
                        const modeId = (chatKey && this.selectedModeByChat.get(chatKey)) || "manual";
                        const modeOpt = getModeOption(modeId);
                        const showModeBadge = modeId !== "manual";
                        return h_flex()
                          .id("agent-quick-model")
                          .h(24)
                          .px(8)
                          .gap(6)
                          .items_center()
                          .rounded(RADIUS_SM)
                          .border_1()
                          .border_color(modelOpen ? p.lineInk : p.line)
                          .bg(modelOpen ? p.recessed : p.surface)
                          .cursor_pointer()
                          .hover((s) => s.bg(p.recessed).border_color(p.lineInk))
                          .on_mouse_down("left", (e) => {
                            if (e?.bounds) this.modelTriggerBounds = e.bounds;
                          })
                          .on_click((_e, clickCx) => this.toggleQuickMenu("model", agent, clickCx))
                          .child(renderProviderIcon(agent, terminal, providerKind, 13, p.inkSecondary))
                          .child(
                            div()
                              .font_family(fonts.sans)
                              .text_size(11.5)
                              .font_medium()
                              .text_color(p.inkPrimary)
                              .truncate()
                              .max_w(160)
                              .child(splitPill.baseLabel || modelShort),
                          )
                          .when(Boolean(effLabel), (el) =>
                            el.child(
                              div()
                                .font_family(fonts.sans)
                                .text_size(10.5)
                                .text_color(p.inkMuted)
                                .flex_none()
                                .child(effLabel),
                            ),
                          )
                          .when(showModeBadge, (el) =>
                            el.child(
                              div()
                                .flex_none()
                                .px(5)
                                .py(0.5)
                                .rounded(RADIUS_XS)
                                .bg(p.recessed)
                                .font_family(fonts.sans)
                                .text_size(10)
                                .font_medium()
                                .text_color(p.inkSecondary)
                                .child(modeOpt.shortLabel),
                            ),
                          );
                      })())
                      .child((() => {
                        const ctxOpen = this.activeQuickMenu === "context";
                        const providerKind = detectModelProviderKind(agent);
                        const ctxInfo = summarizeContextWindow(this.parserState, {
                          modelId: activeState.id,
                          providerKind,
                        });
                        const ctxLabel = ctxInfo.hasData ? `${ctxInfo.usedPct}%` : "—";
                        const ctxTooltip = ctxInfo.hasData
                          ? `Context window: ${ctxInfo.usedPct}% (${formatTokenCount(ctxInfo.usedTokens)} / ${formatTokenCount(ctxInfo.totalTokens)})`
                          : "Context window";
                        return h_flex()
                          .id("agent-quick-context")
                          .h(24)
                          .px(7)
                          .gap(5)
                          .flex_none()
                          .items_center()
                          .rounded(RADIUS_SM)
                          .border_1()
                          .border_color(ctxOpen ? p.lineInk : p.line)
                          .bg(ctxOpen ? p.recessed : p.surface)
                          .cursor_pointer()
                          .tooltip(ctxTooltip)
                          .hover((s) => s.bg(p.recessed).border_color(p.lineInk))
                          .on_click((_e, clickCx) => this.toggleQuickMenu("context", agent, clickCx))
                          .child(renderContextPie(ctxInfo.usedPct, ctxInfo.hasData, p))
                          .child(
                            div()
                              .font_family(fonts.mono)
                              .text_size(10.5)
                              .font_medium()
                              .text_color(ctxOpen ? p.inkPrimary : p.inkSecondary)
                              .child(ctxLabel),
                          );
                      })())
                      .child((() => {
                        const usageOpen = this.activeQuickMenu === "usage";
                        const cachedQuota = this.getCachedAccountQuota(agent);
                        const summary = summarizeQuotaButton(cachedQuota?.buckets);
                        const trackColor = (pct) => {
                          if (pct === null) return p.lineStrong;
                          if (pct >= 85) return p.faultRed;
                          if (pct >= 65) return p.faultRedInk;
                          return p.instrumentGreen;
                        };
                        const microLine = (pct) => {
                          const wPx = pct === null ? 0 : Math.max(2, Math.round((pct / 100) * 12));
                          return div()
                            .w(12)
                            .h(2.5)
                            .rounded_full()
                            .bg(p.recessed)
                            .overflow_hidden()
                            .when(wPx > 0, (track) =>
                              track.child(div().h_full().w(wPx).rounded_full().bg(trackColor(pct)))
                            );
                        };
                        const usageTooltip = summary.hasData
                          ? `Plan usage (${summary.text})`
                          : "Plan usage";
                        return h_flex()
                          .id("agent-quick-usage")
                          .h(24)
                          .px(7)
                          .gap(6)
                          .flex_none()
                          .items_center()
                          .rounded(RADIUS_SM)
                          .border_1()
                          .border_color(usageOpen ? p.lineInk : p.line)
                          .bg(usageOpen ? p.recessed : p.surface)
                          .cursor_pointer()
                          .tooltip(usageTooltip)
                          .hover((s) => s.bg(p.recessed).border_color(p.lineInk))
                          .on_click((_e, clickCx) => this.toggleQuickMenu("usage", agent, clickCx))
                          .child(
                            v_flex()
                              .gap(2)
                              .flex_none()
                              .child(microLine(summary.shortPct))
                              .child(microLine(summary.weeklyPct))
                          )
                          .child(
                            div()
                              .font_family(fonts.mono)
                              .text_size(10.5)
                              .font_medium()
                              .text_color(usageOpen ? p.inkPrimary : p.inkSecondary)
                              .child(summary.text)
                          );
                      })())
                      .child(
                        h_flex()
                          .id("agent-chat-send-group")
                      .h(26)
                      .flex_none()
                      .items_center()
                      .rounded(RADIUS_SM)
                      .bg(sendActive ? p.signalRed : p.recessed)
                      .border_1()
                      .border_color(sendActive ? p.signalRed : p.line)
                      .overflow_hidden()
                      .child(
                        h_flex()
                          .id("agent-chat-send")
                          .h_full()
                          .px(9)
                          .gap(5)
                          .items_center()
                          .justify_center()
                          .cursor_pointer()
                          .when(sendActive, (el) => el.hover((s) => s.opacity(0.92)))
                          .tooltip(
                            canSend
                              ? (willQueue ? "Queue message while agent is working (Enter)" : "Send message (Enter)")
                              : isWorking
                                ? "Interrupt agent (Ctrl+C)"
                                : "Type a message"
                          )
                          .on_click((_e, clickCx) => {
                            if (canSend) clickCx.spawn((sCx) => this.sendComposerMessage(sCx));
                            else if (isWorking) clickCx.spawn((sCx) => this.interruptAgent(sCx));
                          })
                          .child(
                            svg(canSend ? ICON.send : isWorking ? ICON.stop : ICON.send)
                              .size(12)
                              .text_color(sendActive ? p.accentForeground : p.inkMuted)
                          )
                          .when(canSend && willQueue, (el) =>
                            el.child(
                              div()
                                .font_family(fonts.sans)
                                .text_size(11.5)
                                .font_semibold()
                                .text_color(p.accentForeground)
                                .child("Queue")
                            )
                          )
                      )
                      .child(div().w(1).h(14).bg(splitDividerColor))
                      .child(
                        h_flex()
                          .id("agent-chat-send-menu")
                          .w(22)
                          .h_full()
                          .items_center()
                          .justify_center()
                          .cursor_pointer()
                          .when(splitMenuOpen, (m) => m.bg(withHexAlpha(p.inkPrimary, "14")))
                          .hover((s) => s.opacity(0.85))
                          .tooltip("Send with preconfigured action")
                          .on_click((_e, clickCx) => this.toggleQuickMenu("send-actions", agent, clickCx))
                          .child(
                            svg(ICON.chevDown)
                              .size(10)
                              .text_color(sendActive ? p.accentForeground : p.inkSecondary)
                          )
                      )
                  )
                  ),
              ),
          )
      );
  }

  render(cx) {
    // Zero per-frame allocations when #main-chat is hidden behind #main-terminal
    if (!isMainChatVisible()) {
      this.wasVisible = false;
      this.cancelPendingSeenTask();
      this.cancelPendingComposerFocus();
      if (this.activeAgent?.address) {
        const activeAddr = this.activeAgent.address;
        const liveAgents = agents() ?? [];
        const live = liveAgents.find((a) => a?.address === activeAddr) || null;
        if (!live || (this.activeAgentApp && live.app && live.app !== this.activeAgentApp)) {
          const prevKey = this.activeAgentKey;
          const prevKind = detectAgentKind(this.activeAgent);
          this.activeAgentKey = null;
          this.activeAgent = null;
          this.activeAgentApp = null;
          this.activeTabId = null;
          this.refreshGate.bumpEpoch();
          this.clearActiveSessionInMemory(prevKey, prevKind);
          this.scheduleDeferredClearAgentSessionPath(activeAddr, cx);
        }
      }
      return div().size_full();
    }

    const becameVisible = !this.wasVisible;
    this.wasVisible = true;

    const t = theme();
    const sObj = settings?.();
    const p = resolveEditorialPalette(t);
    const fonts = resolveEditorialFonts(sObj);
    const { chatFont, chatFontSize } = this.getLayoutSettings();
    const mono = chatFont || fonts.mono;
    const pad = this.columnPad();
    const effectiveWidth = computeEffectiveColumnWidth(this.contentWidth);
    const widthBucket = Math.floor(effectiveWidth / 16) * 16;
    const scopeKey = `${this.activeAgentKey || ""}::${this.sessionPath || ""}`;
    const renderCtx = { t, p, fonts, mono, chatFont, chatFontSize, pad, widthBucket, scopeKey };

    try {
      const { activeTab, agent, pane, space, terminal } = this.resolveCurrentContext();
      const prevKey = this.activeAgentKey;
      this.scheduleAgentSwitch(agent, activeTab?.id || null, space?.folder || "", cx, space?.machine || null);
      renderCtx.agent = agent;
      renderCtx.chatKey = buildChatDraftKey(activeTab?.id, agent?.address) || this.activeAgentKey;
      this.scheduleMarkAgentSeen(agent, terminal, cx);
      if (becameVisible && agent && prevKey === this.activeAgentKey && !this.pendingSwitchTask) {
        if (agent.app && this.activeAgentApp && agent.app !== this.activeAgentApp) {
          this.activeAgentApp = agent.app;
          this.clearActiveSessionInMemory(this.activeAgentKey, detectAgentKind(agent));
          this.scheduleDeferredClearAgentSessionPath(agent.address, cx);
        }
        const targetKey = this.activeAgentKey;
        const hasSessionToVerify = Boolean(this.sessionPath);
        this.pendingSwitchTask = cx.timer.after(0, (cx) => {
          this.pendingSwitchTask = null;
          this.activeAgent = agent;
          if (this.sessionPath && !this.watchToken) {
            this.ensureWatcher(dirnameOf(this.sessionPath), cx);
          }
          this.focusComposerOnSwitch(targetKey, cx);
          cx.notify();
          cx.spawn((sCx) =>
            this.loadModelCatalog(agent, space?.folder || "", sCx, {
              machine: space?.machine || null,
            }),
          );
          cx.spawn((sCx) =>
            this.loadAccountQuota(agent, sCx, {
              force: false,
              allowTerminalProbe: false,
            }),
          );
          cx.spawn((sCx) =>
            this.refreshTranscript(sCx, { forceLocate: true, retryOnUnconfirmed: hasSessionToVerify }),
          );
        });
      }

      if (!agent) {
        return v_flex()
          .size_full()
          .bg(p.surface)
          .child(
            renderEditorialEmptyState({
              mediaEl: renderGoddardMascot({
                modName: "agent-chat",
                state: "idle",
                size: 96,
                palette: p,
              }),
              title: "No active agent in this tab",
              subtitle: "Start an AI agent or switch to the terminal view.",
              palette: p,
              sansFont: fonts.sans,
              actionEl: h_flex()
                .id("agent-chat-empty-term")
                .h(30)
                .px(14)
                .items_center()
                .rounded(RADIUS_SM)
                .border_1()
                .border_color(p.lineStrong)
                .bg(p.surface)
                .cursor_pointer()
                .hover((s) => s.bg(p.recessed).border_color(p.lineInk))
                .on_click((_e, cx) => this.switchToTerminal(cx))
                .child(
                  div()
                    .font_family(fonts.sans)
                    .text_size(12)
                    .font_medium()
                    .text_color(p.inkPrimary)
                    .child("Show Terminal")
                ),
            })
          );
      }

      const hasEarlier = (this.groupedItems?.length || 0) > (this.visibleRows?.length || 0);
      const flightFrame = this.visibleRows.length > 0
        ? this.getActiveMascotFlightFrame(Date.now())
        : null;
      const workingBannerEl = this.renderWorkingBanner(agent, t, activeTab, {
        hideDockedMascot: Boolean(flightFrame),
      });
      const blockedCardEl = this.blockedCard ? this.renderBlockedCard(t, mono, cx) : null;
      const latestLinksEl = !blockedCardEl ? this.renderLatestLinksBar(t) : null;
      const queuedCardEl = this.renderQueuedMessagesCard(activeTab, agent, t, cx);
      const slashPopover = this.slashOpen ? this.renderSlashPopover(agent, t, mono, cx) : null;
      const modelPopover = this.activeQuickMenu === "model" ? this.renderModelPopoverParts(agent, t, mono, cx) : null;
      const quickPopover = this.activeQuickMenu && this.activeQuickMenu !== "model"
        ? this.renderQuickActionPopover(agent, t, mono, cx)
        : null;
      const floatingBottom = Math.max(56, (this.composerShellHeight || 108) - 2);
      const quickPopoverAlign = this.activeQuickMenu === "resume" ? "left" : "right";

      return v_flex()
        .id("agent-chat-root")
        .relative()
        .size_full()
        .min_w(0)
        .bg(p.surface)
        .on_mouse_down("left", (e) => {
          if (e?.bounds) this.rootBounds = e.bounds;
        })
        .on_size_change((size) => {
          const zoom = Math.max(0.25, Number(settings?.()?.zoom) || 1);
          const w = Math.round((size?.width || 0) / zoom);
          const h = Math.round((size?.height || 0) / zoom);
          if (w > 0) this.rootWidth = w;
          if (h > 0) this.rootHeight = h;
        })
        .on_drop((e, dropCx) => this.addAttachedFiles(e?.paths, dropCx))
        .when(hasEarlier, (el) =>
          el.child(
            h_flex()
              .id("agent-chat-earlier-bar")
              .w_full()
              .py(6)
              .justify_center()
              .flex_none()
              .child(
                h_flex()
                  .id("agent-chat-load-earlier")
                  .h(26)
                  .px(10)
                  .items_center()
                  .rounded(RADIUS_SM)
                  .border_1()
                  .border_color(p.lineStrong)
                  .bg(p.surface)
                  .cursor_pointer()
                  .hover((s) => s.bg(p.recessed).border_color(p.lineInk))
                  .on_click((_e, cx) => {
                    this.lastUserScrollInputAt = Date.now();
                    this.followNextReplyChatKey = null;
                    this.visibleLimit += DEFAULT_INITIAL_WINDOW;
                    this.lastSliceStart = null;
                    this.rebuildVisibleRows();
                    cx.notify();
                  })
                  .child(
                    div()
                      .font_family(fonts.sans)
                      .text_size(11.5)
                      .font_medium()
                      .text_color(p.inkSecondary)
                      .child(`Load earlier messages (${this.groupedItems.length - this.visibleRows.length} more)`)
                  )
              )
          )
        )
        .child(
          v_flex()
            .id("agent-chat-viewport")
            .flex_1()
            .min_h(0)
            .w_full()
            .relative()
            .on_mouse_down("left", () => {
              this.lastUserScrollInputAt = Date.now();
            })
            .on_scroll_wheel((e, cx) => {
              const dy = Number(e?.delta?.y) || 0;
              if (dy !== 0) {
                this.lastUserScrollInputAt = Date.now();
                this.autoScrollUntil = 0;
                this.pendingScrollToBottom = false;
                try { this.scrollFollowUpTask?.cancel(); } catch {}
                this.scrollFollowUpTask = null;
              }
              if (dy > 0) {
                this.lastWheelUpAt = Date.now();
                this.lastKnownNearBottom = false;
                this.followNextReplyChatKey = null;
                if (!this.userScrolledUp) {
                  this.userScrolledUp = true;
                  cx.notify();
                }
              }
              if (dy !== 0) {
                try { this.scrollCheckTask?.cancel(); } catch {}
                this.scrollCheckTask = cx.timer.after(32, (c) => {
                  this.scrollCheckTask = null;
                  const m = this.readScrollMetrics();
                  this.recordScrollObservation(m);
                  if (m.nearBottom === true && (this.userScrolledUp || this.hasUnreadBelow)) {
                    this.userScrolledUp = false;
                    this.hasUnreadBelow = false;
                    c.notify();
                  } else if (m.nearBottom === false && !this.userScrolledUp) {
                    this.userScrolledUp = true;
                    c.notify();
                  }
                });
              }
            })
            .on_size_change((size, cx) => {
              const zoom = Math.max(0.25, Number(settings?.()?.zoom) || 1);
              const nextW = Math.round((size?.width || 720) / zoom);
              const nextH = Math.round((size?.height || 0) / zoom);
              const prevW = this.contentWidth;
              const widthChanged = Math.abs(nextW - prevW) >= 8;
              const heightChanged = nextH > 0 && Math.abs(nextH - (this.viewportHeight || 0)) >= 8;
              const prevBucket = Math.floor(computeEffectiveColumnWidth(prevW) / 16);
              const nextBucket = Math.floor(computeEffectiveColumnWidth(nextW) / 16);
              const effectiveWidthChanged = prevBucket !== nextBucket;
              if (widthChanged) this.contentWidth = nextW;
              if (heightChanged) this.viewportHeight = nextH;
              if (effectiveWidthChanged || heightChanged || (widthChanged && (this.activeQuickMenu || this.mascotDockFlight))) {
                try { this.resizeTask?.cancel(); } catch {}
                this.resizeTask = cx.timer.after(16, (resizeCx) => {
                  this.resizeTask = null;
                  if (effectiveWidthChanged) this.rebuildVisibleRows();
                  resizeCx.notify();
                });
              }
            })
            .when(this.visibleRows.length === 0, (el) => {
              const emptyState = resolveEmptyViewportState({
                visibleRowCount: this.visibleRows.length,
                loadingTranscript: this.loadingTranscript,
                loadingStartedAt: this.loadingStartedAt,
                now: this.shimmerNow || Date.now(),
              });
              if (emptyState === "loading_clean") {
                return el.child(div().id("agent-chat-loading-clean").size_full());
              }
              if (emptyState === "loading_indicator") {
                const shimmerChars = computeTextShimmerColors("Loading conversation", {
                  now: this.shimmerNow || Date.now(),
                  baseColor: p.inkMuted,
                  highlightColor: p.inkPrimary,
                });
                return el.child(
                  v_flex()
                    .id("agent-chat-loading-state")
                    .size_full()
                    .items_center()
                    .justify_center()
                    .gap(10)
                    .child(
                      renderGoddardMascot({
                        modName: "agent-chat",
                        state: "thinking",
                        rig: this.mascotRig,
                        size: 104,
                        palette: p,
                      }),
                    )
                    .child(
                      h_flex()
                        .items_center()
                        .gap(0)
                        .children(
                          shimmerChars.map((ch) =>
                            div()
                              .font_family(fonts.sans)
                              .text_size(12.5)
                              .font_medium()
                              .text_color(ch.color)
                              .child(ch.char),
                          ),
                        ),
                    ),
                );
              }
              if (
                canArmMascotEmptyReady({
                  activeAgentKey: this.activeAgentKey,
                  visibleRowCount: this.visibleRows.length,
                  emptyState,
                  hasActiveFlight: Boolean(this.mascotDockFlight),
                  playedChatKey: this.mascotDockFlightPlayedChatKey,
                  isSending: Boolean(this.chatActivity?.isSending?.(this.activeAgentKey)),
                  hasPendingUserMessages: this.getActivePendingUserMessages().length > 0,
                })
              ) {
                this.mascotEmptyReadyChatKey = this.activeAgentKey;
              }
              const mascotState = resolveNewSessionMascotState({
                emptyState,
                composerHasText: this.composerHasText,
                isWorking: agent?.status === "working",
                isSending: Boolean(this.chatActivity?.isSending?.(this.activeAgentKey)),
              });
              return el.child(
                renderEditorialEmptyState({
                  mediaEl: renderGoddardMascot({
                    modName: "agent-chat",
                    state: mascotState,
                    rig: this.mascotRig,
                    size: 120,
                    palette: p,
                  }),
                  title: "Ready for launch",
                  subtitle: mascotState === "reading"
                    ? "Listening… press Enter to send or switch to Terminal anytime."
                    : "Describe a task below or switch to Terminal anytime.",
                  palette: p,
                  sansFont: fonts.sans,
                })
              );
            })
            .when(this.visibleRows.length > 0, (el) => {
              const lastIdx = this.visibleRows.length - 1;
              const { trackHeight, checkpoints, hoveredCp } = this.readChatScrollOverlayState(renderCtx);
              const cpRestBg = withHexAlpha(p.signalRed, p.isDark ? "cc" : "b8");

              return el
                .child(
                  v_flex()
                    .id("agent-chat-list")
                    .size_full()
                    .overflow_y_scroll()
                    .track_scroll(this.scrollHandle)
                    .children(
                      this.visibleRows.map((row, i) => this.renderRow(row, renderCtx, cx, i === lastIdx, i))
                    )
                    .child(div().id("agent-chat-bottom-anchor").h(1).w_full().flex_none())
                )
                .child(Scrollbar.vertical("agent-chat-list").mode("always").absolute().inset_0())
                .children(
                  checkpoints.map((cp) => {
                    const isHovered = Boolean(hoveredCp && hoveredCp.id === cp.id);
                    return h_flex()
                      .id(`chat-checkpoint-${cp.rowIndex}`)
                      .absolute()
                      .right(2)
                      .top(Math.max(2, 8 + cp.yPx - 7))
                      .w(16)
                      .h(14)
                      .items_center()
                      .justify_center()
                      .cursor_pointer()
                      .on_hover((hovered, hCx) => {
                        if (hovered) {
                          if (this.hoveredCheckpointId !== cp.id) {
                            this.hoveredCheckpointId = cp.id;
                            hCx.notify();
                          }
                        } else if (this.hoveredCheckpointId === cp.id) {
                          this.hoveredCheckpointId = null;
                          hCx.notify();
                        }
                      })
                      .on_mouse_down("left", (_e, mCx) => mCx?.stop_propagation?.())
                      .on_click((_e, cCx) => {
                        cCx?.stop_propagation?.();
                        this.jumpToCheckpoint(cp.rowIndex, cCx);
                      })
                      .child(
                        div()
                          .w(isHovered ? 14 : 10)
                          .h(isHovered ? 5 : 3.5)
                          .rounded_full()
                          .bg(isHovered ? p.signalRed : cpRestBg)
                      );
                  })
                )
                .when(Boolean(hoveredCp), (wrap) => {
                  const popoverTop = 8 + computeCheckpointPopoverTop(hoveredCp.yPx, trackHeight, 108);
                  return wrap.child(
                    v_flex()
                      .id("agent-chat-checkpoint-popover")
                      .absolute()
                      .right(26)
                      .top(popoverTop)
                      .w(288)
                      .p(10)
                      .gap(6)
                      .rounded(RADIUS_MD)
                      .bg(p.popover)
                      .border_1()
                      .border_color(p.lineStrong)
                      .shadow_md()
                      .child(
                        h_flex()
                          .w_full()
                          .items_center()
                          .justify_between()
                          .gap(8)
                          .child(
                            h_flex()
                              .items_center()
                              .gap(6)
                              .child(div().w(6).h(6).rounded_full().flex_none().bg(p.signalRed))
                              .child(
                                div()
                                  .font_family(fonts.sans)
                                  .text_size(11)
                                  .font_semibold()
                                  .text_color(p.inkPrimary)
                                  .child(`Prompt #${hoveredCp.promptNumber}`)
                              )
                          )
                          .child(
                            div()
                              .font_family(fonts.sans)
                              .text_size(10)
                              .text_color(p.inkMuted)
                              .child("Click to jump")
                          )
                      )
                      .child(
                        div()
                          .w_full()
                          .font_family(fonts.sans)
                          .text_size(11.5)
                          .line_height(1.38)
                          .text_color(p.inkSecondary)
                          .child(hoveredCp.preview)
                      )
                  );
                });
            })
            .when(
              shouldShowJumpToLatest({
                visibleRowCount: this.visibleRows.length,
                userScrolledUp: this.userScrolledUp,
                hasUnreadBelow: this.hasUnreadBelow,
                nearBottom: this.checkNearBottom(),
              }),
              (el) =>
              el.child(
                h_flex()
                  .id("agent-chat-scroll-bottom")
                  .absolute()
                  .bottom(12)
                  .right(28)
                  .h(30)
                  .px(10)
                  .gap(5)
                  .items_center()
                  .rounded(RADIUS_SM)
                  .bg(p.surface)
                  .border_1()
                  .border_color(p.lineStrong)
                  .shadow_md()
                  .cursor_pointer()
                  .hover((s) => s.bg(p.recessed).border_color(p.lineInk))
                  .on_mouse_down("left", (_e, mCx) => mCx.stop_propagation())
                  .on_click((_e, cx) => {
                    cx.stop_propagation();
                    this.userScrolledUp = false;
                    this.hasUnreadBelow = false;
                    this.lastSliceStart = null;
                    this.rebuildVisibleRows();
                    this.scrollToBottom(cx);
                    cx.notify();
                  })
                  .child(svg(ICON.arrowDown).size(12).text_color(p.inkPrimary))
                  .child(div().font_family(fonts.sans).text_size(11.5).font_medium().text_color(p.inkPrimary).child("Latest"))
              )
            )
        )
        .when(Boolean(workingBannerEl), (el) => el.child(workingBannerEl))
        .when(Boolean(blockedCardEl), (el) => el.child(blockedCardEl))
        .when(Boolean(latestLinksEl), (el) => el.child(latestLinksEl))
        .when(Boolean(queuedCardEl), (el) => el.child(queuedCardEl))
        .child(this.renderComposer(agent, pane, t, mono, cx))
        .when(Boolean(flightFrame), (el) => {
          const flightRig = this.mascotRig
            ? {
                ...this.mascotRig,
                tiltDeg: (Number(this.mascotRig.tiltDeg) || 0) + flightFrame.bankTiltDeg,
              }
            : null;
          return el.child(
            div()
              .id("agent-chat-mascot-flight")
              .absolute()
              .left(flightFrame.left)
              .top(flightFrame.top)
              .w(flightFrame.size)
              .h(flightFrame.size)
              .child(
                renderGoddardMascot({
                  modName: "agent-chat",
                  state: "thinking",
                  rig: flightRig,
                  size: flightFrame.size,
                  palette: p,
                }),
              ),
          );
        })
        .when(Boolean(slashPopover), (el) =>
          el.child(
            h_flex()
              .id("agent-chat-slash-layer")
              .absolute()
              .bottom(floatingBottom)
              .left(0)
              .right(0)
              .px(CHAT_COLUMN_MIN_PAD)
              .justify_center()
              .child(
                v_flex()
                  .flex_1()
                  .max_w(CHAT_COLUMN_MAX_WIDTH)
                  .min_w(0)
                  .child(slashPopover),
              ),
          ),
        )
        .when(Boolean(modelPopover || quickPopover), (el) =>
          el.child(
            div()
              .id("agent-chat-popover-backdrop")
              .absolute()
              .inset_0()
              .on_mouse_down("left", (_e, mCx) => mCx.stop_propagation())
              .on_scroll_wheel((_e, sCx) => sCx.stop_propagation())
              .on_click((_e, clickCx) => {
                clickCx.stop_propagation();
                this.closeQuickMenu(clickCx);
              })
              .when(Boolean(modelPopover), (bd) =>
                bd
                  .child(
                    div()
                      .id("agent-chat-popover-anchor")
                      .absolute()
                      .bottom(floatingBottom)
                      .left(modelPopover.layout.mainLeft)
                      .on_mouse_down("left", (_e, mCx) => mCx.stop_propagation())
                      .on_scroll_wheel((_e, sCx) => sCx.stop_propagation())
                      .on_click((_e, cCx) => cCx.stop_propagation())
                      .child(modelPopover.mainCard),
                  )
                  .when(Boolean(modelPopover.subCard), (wrap) =>
                    wrap.child(
                      div()
                        .id("agent-chat-model-submenu-wrap")
                        .absolute()
                        .bottom(floatingBottom)
                        .left(modelPopover.layout.subWrapLeft)
                        .when(modelPopover.layout.subWrapPadLeft > 0, (w) => w.pl(modelPopover.layout.subWrapPadLeft))
                        .when(modelPopover.layout.subWrapPadRight > 0, (w) => w.pr(modelPopover.layout.subWrapPadRight))
                        .on_hover((hovered, hoverCx) => {
                          this.modelSubmenuHovered = Boolean(hovered);
                          if (hovered) {
                            this.cancelModelSubmenuCloseTask();
                          } else if (!this.modelHoveredRow) {
                            this.scheduleModelSubmenuClose(hoverCx);
                          }
                        })
                        .on_mouse_down("left", (_e, mCx) => mCx.stop_propagation())
                        .on_scroll_wheel((_e, sCx) => sCx.stop_propagation())
                        .on_click((_e, cCx) => cCx.stop_propagation())
                        .child(modelPopover.subCard),
                    ),
                  ),
              )
              .when(!modelPopover && Boolean(quickPopover), (bd) =>
                bd.child(
                  div()
                    .id("agent-chat-popover-anchor")
                    .absolute()
                    .bottom(floatingBottom)
                    .when(quickPopoverAlign === "right", (a) => a.right(pad))
                    .when(quickPopoverAlign !== "right", (a) => a.left(pad))
                    .on_mouse_down("left", (_e, mCx) => mCx.stop_propagation())
                    .on_scroll_wheel((_e, sCx) => sCx.stop_propagation())
                    .on_click((_e, cCx) => cCx.stop_propagation())
                    .child(quickPopover),
                ),
              ),
          ),
        );
    } catch (err) {
      const ser = this.logger?.recordRenderError?.(err, { agent: this.activeAgentKey || null }, cx);
      const summary = ser ? `${ser.name}: ${ser.message}` : String(err?.message || err);
      return renderErrorFallbackCard({
        modName: "agent-chat",
        errorSummary: summary,
        t,
        onRetry: (retryCx) => retryCx.notify(),
      });
    }
  }
}
