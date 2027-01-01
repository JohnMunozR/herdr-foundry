import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  HERDR_SEEN_LABEL,
  CHAT_COLUMN_MAX_WIDTH,
  CHAT_COLUMN_MIN_PAD,
  resolveMainStackTarget,
  toggleTabChatMode,
  buildChatDraftKey,
  buildEffortSwitchCommand,
  buildFencedCodeMarkdown,
  buildModeSwitchCommand,
  buildModelDropdownEntries,
  buildModelSwitchCommand,
  buildPieWedgePoints,
  buildScopedTextViewId,
  canAutoFlushQueuedMessage,
  clampSelectionRange,
  computeBreathingDotFrame,
  computeChatScrollbarMetrics,
  computeCheckpointPopoverTop,
  computeComposerHeight,
  computeEffectiveColumnWidth,
  computeIsNearBottom,
  computePasteCaretTarget,
  computePromptCheckpoints,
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
  decodeBase64Utf8,
  describeWorkingActivity,
  detectAgentKind,
  detectModelProviderKind,
  detectModelSwitchRejection,
  detectUnexpectedScrollTopReset,
  escapePlainTextForMarkdown,
  estimateChatRowHeight,
  extractAddressFromChatKey,
  extractFirstPromptFromTranscriptHead,
  extractMarkdownLinks,
  extractModelFromTerminalLines,
  extractSlashCommandTerminalOutput,
  filterSlashCommands,
  findMatchingCatalogModel,
  extractToolFilePath,
  formatCheckpointPreview,
  formatMessageWithAttachments,
  formatQueuedMessagePreview,
  formatQuotaBucketShortLabel,
  formatRelativeAge,
  formatRunningToolAction,
  formatSubagentUsage,
  formatTokenCount,
  formatWorkingElapsed,
  getModelPresetsForAgent,
  groupChatItems,
  groupModelsByFamily,
  isFirstChatInteraction,
  isSlashCommandMessage,
  isToggleChatViewCommand,
  mergeModelCatalog,
  normalizeAttachedPaths,
  normalizeSendActions,
  composeActionMessage,
  DEFAULT_SEND_ACTIONS,
  parseMcpServersFromConfig,
  splitModelAndEffort,
  summarizeContextWindow,
  summarizeQuotaButton,
  inferContextWindowLimit,
  parseAgyModelsOutput,
  parseAgyUsageJson,
  parseAgyUsageOutput,
  parseChatMarkdownBlocks,
  parseClaudeAdditionalModels,
  parseClaudeModelCatalog,
  parseClaudeUsageOutput,
  parseInlineMarkdown,
  parseClipboardFileUris,
  parseCodexModelsCache,
  parseCodexUsageOutput,
  parseNonNegativeInt,
  parseOpenCodeModelsOutput,
  parseModCommandName,
  parsePiModelsOutput,
  parseProviderQuotaOutput,
  parseTomlStringValue,
  formatQuotaResetLabel,
  computeQuotaSeverity,
  groupQuotaBuckets,
  planSeenLabelUpdate,
  reconcileOptimisticMessages,
  removeAttachedPath,
  resolveActiveModelState,
  resolveEmptyViewportState,
  canArmMascotEmptyReady,
  resolveModelTriggerAnchor,
  MODEL_POPOVER_MAIN_WIDTH,
  MODEL_SUBMENU_CLOSE_DELAY_MS,
  MODEL_SUBMENU_WIDTHS,
  computeModelPopoverLayout,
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
  splitCodePillLines,
  stripSubmitNewline,
  summarizeSessionUsage,
  unwrapPastedContentTags,
} from "../mods/agent-chat/chat-logic.js";

import {
  encodeClaudeProjectDir,
  parseClaudePidSession,
  extractAgyConversationIdFromPath,
  resolveClaudeSessionFile,
  resolveAgySessionFile,
  extractPidsFromHcGet,
  extractProcessPidsFromHcGet,
  planSessionLocateTransition,
} from "../mods/agent-chat/session-locator.js";

import {
  MAX_TRANSCRIPT_LINE_CHARS,
  MAX_PARTIAL_LINE_CHARS,
  MAX_TRANSCRIPT_ITEMS,
  MAX_TRANSCRIPT_READ_BYTES,
  MAX_FULL_READ_FALLBACK_BYTES,
  createParserState,
  pruneParserState,
  planTranscriptRead,
  buildWindowsTailReadScript,
  feedTranscriptChunk,
  extractAgyUserRequest,
  parseClaudeUserText,
  parseFallbackTerminalText,
} from "../mods/agent-chat/transcript-parser.js";

import { parseBlockedCard } from "../mods/agent-chat/card-parser.js";
import {
  normalizeLayoutSettings,
  parseInstalledFontFamilies,
  filterFontFamilies,
  formatChatFontPillLabel,
} from "../mods/goddard-modals/modals-logic.js";

// ---------------------------------------------------------------------------
// Auto-switch & override state machine
// ---------------------------------------------------------------------------

test("resolveMainStackTarget auto-switches to main-chat for single-pane agent tab", () => {
  const res = resolveMainStackTarget({
    activeTab: { id: "tb1", panes: 1 },
    panes: [{ tab: "tb1", terminal: "t1" }],
    agents: [{ address: "t1", tab: "tb1", app: "claude-code", focused: true }],
    chatViewOverrides: {},
  });
  assert.equal(res.target, "main-chat");
  assert.equal(res.eligible, true);
  assert.equal(res.agent.address, "t1");
});

test("resolveMainStackTarget stays on main-terminal for shell, split, viewer, runner, or terminal override", () => {
  // Plain shell (no agents)
  assert.equal(
    resolveMainStackTarget({
      activeTab: { id: "tb1", panes: 1 },
      panes: [{ tab: "tb1", terminal: "t1" }],
      agents: [],
    }).target,
    "main-terminal",
  );

  // Split tab (panes > 1)
  assert.equal(
    resolveMainStackTarget({
      activeTab: { id: "tb1", panes: 2 },
      panes: [{ tab: "tb1", terminal: "t1" }, { tab: "tb1", terminal: "t2" }],
      agents: [{ address: "t1", tab: "tb1", app: "claude-code" }],
    }).target,
    "main-terminal",
  );

  // Viewer tab (changes-review)
  assert.equal(
    resolveMainStackTarget({
      activeTab: { id: "tb2", panes: 1 },
      panes: [{ tab: "tb2", mod: "changes-review" }],
      agents: [{ address: "t1", tab: "tb2", app: "claude-code" }],
    }).target,
    "main-terminal",
  );

  // Goddard runner terminal excluded
  assert.equal(
    resolveMainStackTarget({
      activeTab: { id: "tb1", panes: 1 },
      panes: [{ tab: "tb1", terminal: "t9" }],
      agents: [{ address: "t9", tab: "tb1", app: "claude-code" }],
      terminals: [{ address: "t9", labels: { goddardRunner: "true" } }],
    }).target,
    "main-terminal",
  );

  // Manual override to terminal
  const overridden = resolveMainStackTarget({
    activeTab: { id: "tb1", panes: 1 },
    panes: [{ tab: "tb1", terminal: "t1" }],
    agents: [{ address: "t1", tab: "tb1", app: "claude-code" }],
    chatViewOverrides: { tb1: { mode: "terminal", updatedAt: 100 } },
  });
  assert.equal(overridden.target, "main-terminal");
  assert.equal(overridden.eligible, true);
  assert.equal(overridden.mode, "terminal");
});

test("toggleTabChatMode flips between terminal and chat cleanly", () => {
  const after1 = toggleTabChatMode({}, "tb1", "main-chat", 1000);
  assert.equal(after1.tb1.mode, "terminal");
  const after2 = toggleTabChatMode(after1, "tb1", "main-terminal", 2000);
  assert.equal(after2.tb1.mode, "chat");
});

test("detectAgentKind identifies Claude Code, Antigravity, and generic agents", () => {
  assert.equal(detectAgentKind({ app: "claude-code" }), "claude");
  assert.equal(detectAgentKind({ program: { name: "Antigravity CLI" } }), "agy");
  assert.equal(detectAgentKind({ app: "agy" }), "agy");
  assert.equal(detectAgentKind({ app: "codex" }), "other");
});

// ---------------------------------------------------------------------------
// Session Locator
// ---------------------------------------------------------------------------

test("session-locator resolves Claude Code session via PID file and cwd fallback", async () => {
  assert.equal(encodeClaudeProjectDir("/home/nmr/Projects/herdr-goddard"), "-home-nmr-Projects-herdr-goddard");
  assert.deepEqual(extractPidsFromHcGet({ pid: 100, foreground: { pid: 205 } }), [205, 100]);

  const parsed = parseClaudePidSession(JSON.stringify({ pid: 205, sessionId: "sess-abc", cwd: "/repo" }));
  assert.equal(parsed.sessionId, "sess-abc");

  const existing = new Set(["/claude/projects/-repo/sess-abc.jsonl"]);
  const hit = await resolveClaudeSessionFile({
    pids: [205],
    cwd: "/repo",
    claudeSessionsDir: "/claude/sessions",
    claudeProjectsDir: "/claude/projects",
    readFile: async (p) => (p === "/claude/sessions/205.json" ? JSON.stringify({ pid: 205, sessionId: "sess-abc", cwd: "/repo" }) : Promise.reject(new Error("ENOENT"))),
    readdir: async () => [],
    stat: async (p) => (existing.has(p) ? { mtimeMs: 500 } : Promise.reject(new Error("ENOENT"))),
  });
  assert.deepEqual(hit, {
    path: "/claude/projects/-repo/sess-abc.jsonl",
    sessionId: "sess-abc",
    source: "pid",
  });
});

test("session-locator resolves Antigravity CLI session via /proc/<pid>/fd presence lock", async () => {
  assert.equal(
    extractAgyConversationIdFromPath("/home/nmr/.gemini/antigravity-cli/presence/645bdf17-3232.lock"),
    "645bdf17-3232",
  );

  const expected = "/home/nmr/.gemini/antigravity-cli/brain/645bdf17-3232/.system_generated/logs/transcript_full.jsonl";
  const hit = await resolveAgySessionFile({
    pids: [4242],
    agyDir: "/home/nmr/.gemini/antigravity-cli",
    exists: async (p) => p === expected,
    listOpenFiles: async (pid) =>
      pid === 4242
        ? ["/dev/null", "/home/nmr/.gemini/antigravity-cli/presence/645bdf17-3232.lock"]
        : [],
  });
  assert.deepEqual(hit, {
    path: expected,
    sessionId: "645bdf17-3232",
    source: "presence-lock",
  });

  // Regression: brand-new session with presence lock but no transcript file yet must NOT steal another old conversation
  const brandNewAgy = await resolveAgySessionFile({
    pids: [5555],
    agyDir: "/home/nmr/.gemini/antigravity-cli",
    exists: async (p) => p === "/home/nmr/.gemini/antigravity-cli/brain/old-unrelated/.system_generated/logs/transcript_full.jsonl",
    readdir: async () => ["old-unrelated"],
    listOpenFiles: async () => ["/home/nmr/.gemini/antigravity-cli/presence/new-empty-conv.lock"],
  });
  assert.deepEqual(brandNewAgy, {
    path: null,
    sessionId: "new-empty-conv",
    source: "presence-lock-empty",
  });

  // Regression: brand-new Claude session with PID file but no JSONL yet must NOT steal an older cwd session
  const brandNewClaude = await resolveClaudeSessionFile({
    pids: [7777],
    cwd: "/repo",
    claudeSessionsDir: "/claude/sessions",
    claudeProjectsDir: "/claude/projects",
    readFile: async () => JSON.stringify({ pid: 7777, sessionId: "brand-new-sess", cwd: "/repo" }),
    exists: async (p) => p === "/claude/projects/-repo/old-unrelated.jsonl",
    readdir: async () => ["old-unrelated.jsonl"],
  });
  assert.deepEqual(brandNewClaude, {
    path: null,
    sessionId: "brand-new-sess",
    source: "pid-empty",
  });
});

test("planSessionLocateTransition switches, clears stale sessions on restart/empty, and fails safe on transient errors", () => {
  // 1. New concrete transcript -> switch
  assert.deepEqual(
    planSessionLocateTransition({
      currentPath: "/claude/old.jsonl",
      currentSessionId: "old",
      currentPid: 1001,
      located: { path: "/claude/new.jsonl", sessionId: "new", source: "pid" },
      livePids: [2002],
    }),
    { action: "switch", path: "/claude/new.jsonl", sessionId: "new", source: "pid", pid: 2002 },
  );

  // 2. Same concrete transcript -> keep & backfill pid
  assert.deepEqual(
    planSessionLocateTransition({
      currentPath: "/claude/same.jsonl",
      currentSessionId: null,
      currentPid: null,
      located: { path: "/claude/same.jsonl", sessionId: "same", source: "pid" },
      livePids: [1001],
    }),
    { action: "keep", path: "/claude/same.jsonl", sessionId: "same", source: "pid", pid: 1001 },
  );

  // 3. Brand-new Claude pid-empty -> clear old transcript
  assert.deepEqual(
    planSessionLocateTransition({
      currentPath: "/claude/old.jsonl",
      currentSessionId: "old",
      currentPid: 1001,
      located: { path: null, sessionId: "brand-new", source: "pid-empty" },
      livePids: [2002],
    }),
    { action: "clear", path: null, sessionId: "brand-new", source: "pid-empty", pid: 2002 },
  );

  // 4. Brand-new Antigravity presence-lock-empty -> clear old transcript
  assert.deepEqual(
    planSessionLocateTransition({
      currentPath: "/agy/old/transcript_full.jsonl",
      currentSessionId: "old",
      currentPid: 3003,
      located: { path: null, sessionId: "new-agy", source: "presence-lock-empty" },
      livePids: [4004],
    }),
    { action: "clear", path: null, sessionId: "new-agy", source: "presence-lock-empty", pid: 4004 },
  );

  // 5. OS PID changed before new session lock/pid file exists -> clear stale transcript
  assert.deepEqual(
    planSessionLocateTransition({
      currentPath: "/claude/old.jsonl",
      currentSessionId: "old",
      currentPid: 1001,
      located: null,
      livePids: [2002],
    }),
    { action: "clear", path: null, sessionId: null, source: "pid-changed", pid: 2002 },
  );

  // 6. Transient hc get failure (livePids empty) -> fail-safe keep
  assert.deepEqual(
    planSessionLocateTransition({
      currentPath: "/claude/old.jsonl",
      currentSessionId: "old",
      currentPid: 1001,
      located: null,
      livePids: [],
    }),
    { action: "keep", path: "/claude/old.jsonl", sessionId: "old", source: null, pid: 1001 },
  );

  // 7. Same PID with located === null -> fail-safe keep
  assert.deepEqual(
    planSessionLocateTransition({
      currentPath: "/claude/old.jsonl",
      currentSessionId: "old",
      currentPid: 1001,
      located: null,
      livePids: [1001],
    }),
    { action: "keep", path: "/claude/old.jsonl", sessionId: "old", source: null, pid: 1001 },
  );

  // 8. liveAgentPid distinguishes child agent restart even when shell PID stays unchanged in livePids
  assert.deepEqual(
    planSessionLocateTransition({
      currentPath: "/claude/old.jsonl",
      currentSessionId: "old",
      currentPid: 205,
      located: null,
      livePids: [309, 100],
      liveAgentPid: 309,
    }),
    { action: "clear", path: null, sessionId: null, source: "pid-changed", pid: 309 },
  );

  // Even if currentPid mistakenly held the shell PID (100), liveAgentPid (309) !== 100 clears stale session
  assert.deepEqual(
    planSessionLocateTransition({
      currentPath: "/claude/old.jsonl",
      currentSessionId: "old",
      currentPid: 100,
      located: null,
      livePids: [309, 100],
      liveAgentPid: 309,
    }),
    { action: "clear", path: null, sessionId: null, source: "pid-changed", pid: 309 },
  );

  // 9. Terminal returned to shell with no agent transcript -> clear stale session
  assert.deepEqual(
    planSessionLocateTransition({
      currentPath: "/claude/old.jsonl",
      currentSessionId: "old",
      currentPid: 205,
      located: null,
      livePids: [100],
      liveAgentPid: null,
      foregroundIsShell: true,
    }),
    { action: "clear", path: null, sessionId: null, source: "foreground-shell", pid: null },
  );

  // 10. Brand-new empty session (no currentPath/currentSessionId) discovering pid-empty or
  //     presence-lock-empty keeps the active state (never clears optimistic messages or dock flight)
  assert.deepEqual(
    planSessionLocateTransition({
      currentPath: null,
      currentSessionId: null,
      currentPid: null,
      located: { path: null, sessionId: "first-sess", source: "pid-empty" },
      livePids: [5005],
      liveAgentPid: 5005,
    }),
    { action: "keep", path: null, sessionId: "first-sess", source: "pid-empty", pid: 5005 },
  );
  assert.deepEqual(
    planSessionLocateTransition({
      currentPath: null,
      currentSessionId: null,
      currentPid: 100,
      located: { path: null, sessionId: "first-agy", source: "presence-lock-empty" },
      livePids: [309, 100],
      liveAgentPid: 309,
    }),
    { action: "keep", path: null, sessionId: "first-agy", source: "presence-lock-empty", pid: 309 },
  );

  // 11. Replacing an existing empty sessionId (s1 -> s2 or PID restart on s1) still clears
  assert.deepEqual(
    planSessionLocateTransition({
      currentPath: null,
      currentSessionId: "s1",
      currentPid: 1001,
      located: { path: null, sessionId: "s2", source: "pid-empty" },
      livePids: [1001],
    }),
    { action: "clear", path: null, sessionId: "s2", source: "pid-empty", pid: 1001 },
  );
  assert.deepEqual(
    planSessionLocateTransition({
      currentPath: null,
      currentSessionId: "s1",
      currentPid: 1001,
      located: { path: null, sessionId: "s1", source: "presence-lock-empty" },
      livePids: [2002],
      liveAgentPid: 2002,
    }),
    { action: "clear", path: null, sessionId: "s1", source: "presence-lock-empty", pid: 2002 },
  );
});

test("extractProcessPidsFromHcGet separates persistent shell PID from foreground agent PID", () => {
  // Bash shell hosting child agent
  assert.deepEqual(
    extractProcessPidsFromHcGet({
      pid: 470636,
      foreground: { pid: 470765, name: "agy", argv: ["agy"] },
      status: { app: "antigravity", state: "working" },
    }),
    {
      pids: [470765, 470636],
      foregroundPid: 470765,
      shellPid: 470636,
      agentPid: 470765,
      foregroundIsShell: false,
    },
  );

  // Terminal exited back to bash shell
  assert.deepEqual(
    extractProcessPidsFromHcGet({
      pid: 577711,
      foreground: { pid: 577711, name: "bash", argv: ["/usr/bin/bash"] },
      status: null,
    }),
    {
      pids: [577711],
      foregroundPid: 577711,
      shellPid: 577711,
      agentPid: null,
      foregroundIsShell: true,
    },
  );

  // Direct-exec agent terminal where foreground.pid === pid
  assert.deepEqual(
    extractProcessPidsFromHcGet({
      pid: 9001,
      foreground: { pid: 9001, name: "claude", argv: ["claude"] },
      status: { app: "claude-code", state: "idle" },
    }),
    {
      pids: [9001],
      foregroundPid: 9001,
      shellPid: 9001,
      agentPid: 9001,
      foregroundIsShell: false,
    },
  );
});

test("createChatTranscriptCache persists session identity metadata and exposes entries/keys", () => {
  const cache = createChatTranscriptCache({ maxEntries: 4 });
  cache.set("tb-1::t1", {
    address: "t1",
    sessionPath: "/claude/s1.jsonl",
    sessionId: "s1",
    sessionPid: 205,
    agentApp: "claude-code",
    groupedItems: [{ kind: "user", text: "hi" }],
  });
  const entry = cache.get("tb-1::t1");
  assert.equal(entry.address, "t1");
  assert.equal(entry.sessionId, "s1");
  assert.equal(entry.sessionPid, 205);
  assert.equal(entry.agentApp, "claude-code");
  assert.deepEqual(cache.keys(), ["tb-1::t1"]);
  assert.equal(cache.entries().length, 1);
  assert.equal(cache.entries()[0][0], "tb-1::t1");
  assert.equal(extractAddressFromChatKey("tb-1::t1"), "t1");
  assert.equal(extractAddressFromChatKey("tb-1::nested::t2"), "t2");
  assert.equal(extractAddressFromChatKey("invalid"), null);
  assert.equal(extractAddressFromChatKey(""), null);
});

// ---------------------------------------------------------------------------
// Claude Code & Antigravity Transcript Parsers
// ---------------------------------------------------------------------------

test("Claude Code incremental JSONL parser handles partial chunks, thinking, tool_use/tool_result pairing, and grouping", () => {
  const state = createParserState("claude");
  const lines = [
    JSON.stringify({ type: "user", uuid: "u1", timestamp: "2026-12-04T10:00:00Z", message: { content: "Fix the bug in app.js" } }),
    JSON.stringify({
      type: "assistant",
      uuid: "a1",
      timestamp: "2026-12-04T10:00:05Z",
      message: {
        model: "claude-sonnet-4-5",
        usage: { input_tokens: 1200, output_tokens: 340, cache_read_input_tokens: 5000 },
        content: [
          { type: "thinking", thinking: "Let me inspect app.js first." },
          { type: "tool_use", id: "tu1", name: "Read", input: { file_path: "/repo/src/app.js" } },
          { type: "tool_use", id: "tu2", name: "Edit", input: { file_path: "/repo/src/app.js", old_string: "a", new_string: "b" } },
        ],
      },
    }),
    JSON.stringify({
      type: "user",
      uuid: "u2",
      message: {
        content: [
          { type: "tool_result", tool_use_id: "tu1", content: "const x = 1;" },
          { type: "tool_result", tool_use_id: "tu2", content: "Updated successfully" },
        ],
      },
    }),
    JSON.stringify({
      type: "assistant",
      uuid: "a2",
      message: { content: [{ type: "text", text: "Done! Fixed the issue in `src/app.js`." }] },
    }),
  ].join("\n") + "\n";

  // Feed in two arbitrary split chunks to test partialLine buffering
  feedTranscriptChunk(state, lines.slice(0, 140));
  feedTranscriptChunk(state, lines.slice(140));

  assert.equal(state.usage.model, "claude-sonnet-4-5");
  assert.equal(state.usage.inputTokens, 1200);
  assert.equal(state.openTools.size, 0);

  const grouped = groupChatItems(state.items);
  assert.equal(grouped.length, 4); // user, thinking, tool_group, assistant
  assert.equal(grouped[0].kind, "user");
  assert.equal(grouped[1].kind, "thinking");
  assert.equal(grouped[2].kind, "tool_group");
  assert.equal(grouped[2].calls.length, 2);
  assert.equal(grouped[2].summary, "Read 1 file · Edited 1 file");
  assert.equal(grouped[2].calls[0].filePath, "/repo/src/app.js");
  assert.equal(grouped[2].calls[0].status, "done");
  assert.equal(grouped[3].kind, "assistant");
  assert.match(grouped[3].markdown, /Fixed the issue/);
});

test("Antigravity CLI JSONL parser handles USER_REQUEST, out-of-order GENERIC results, injected SYSTEM_MESSAGE, ask_question, and denied calls", () => {
  assert.equal(
    extractAgyUserRequest("<USER_REQUEST>\nPlan the chat feature\n</USER_REQUEST>\n<ADDITIONAL_METADATA>x</ADDITIONAL_METADATA>"),
    "Plan the chat feature",
  );

  const state = createParserState("agy");
  const lines = [
    JSON.stringify({ step_index: 1, source: "USER", type: "USER_INPUT", content: "<USER_REQUEST>\nCheck tests\n</USER_REQUEST>" }),
    // Out-of-order GENERIC result arriving before PLANNER_RESPONSE!
    JSON.stringify({ step_index: 3, source: "SYSTEM", type: "GENERIC", status: "DONE", content: "all 10 tests passed" }),
    JSON.stringify({
      step_index: 2,
      source: "MODEL",
      type: "PLANNER_RESPONSE",
      thinking: "Running npm test",
      content: "I will run the tests now.",
      tool_calls: [{ name: "run_command", args: { CommandLine: "npm test" } }],
    }),
    // Planner asks a question and has a denied call before next USER_INPUT
    JSON.stringify({
      step_index: 4,
      source: "MODEL",
      type: "PLANNER_RESPONSE",
      content: "",
      tool_calls: [
        { name: "ask_question", args: { questions: [{ question: "Which mode?", options: ["(Recommended) Auto", "Manual"] }] } },
        { name: "write_file", args: { Path: "/repo/foo.js", Content: "x" } },
      ],
    }),
    JSON.stringify({ step_index: 7, source: "USER", type: "USER_INPUT", content: "<USER_REQUEST>\nAuto\n</USER_REQUEST>" }),
  ].join("\n") + "\n";

  feedTranscriptChunk(state, lines);

  const grouped = groupChatItems(state.items);
  const runCall = state.items.find((i) => i.kind === "tool_call" && i.toolName === "run_command");
  assert.equal(runCall.status, "done");
  assert.equal(runCall.outputPreview, "all 10 tests passed");

  const deniedCall = state.items.find((i) => i.kind === "tool_call" && i.toolName === "write_file");
  assert.equal(deniedCall.status, "denied");

  const questionItem = grouped.find((i) => i.kind === "question");
  assert.ok(questionItem);
  assert.equal(questionItem.question.options.length, 2);
  assert.equal(questionItem.question.options[0].recommended, true);
});

test("parseFallbackTerminalText strips ANSI escapes cleanly", () => {
  const items = parseFallbackTerminalText("\x1b[32mHello\x1b[0m world");
  assert.equal(items.length, 1);
  assert.match(items[0].markdown, /Hello world/);
  assert.ok(!items[0].markdown.includes("\x1b"));
});

// ---------------------------------------------------------------------------
// Blocked Approval & Question Card Parser
// ---------------------------------------------------------------------------

test("parseBlockedCard parses Claude Code approval prompts and numbered questions", () => {
  const approvalScreen = [
    "────────────────────────────────────",
    "Bash command",
    "  npm test",
    "Do you want to proceed?",
    "❯ 1. Yes",
    "  2. Yes, and don't ask again for npm test",
    "  3. No",
  ].join("\n");

  const card = parseBlockedCard(approvalScreen, "claude");
  assert.equal(card.kind, "approval");
  assert.equal(card.title, "Bash command");
  assert.match(card.command, /npm test/);
  assert.equal(card.options.length, 3);
  assert.equal(card.options[0].style, "primary");
  assert.equal(card.options[0].selected, true);
  assert.equal(card.options[1].selected, false);
  assert.equal(card.options[2].style, "danger");
  assert.deepEqual(card.options[0].submitKeys, ["Enter"]);
  assert.deepEqual(card.options[1].submitKeys, ["Down", "Enter"]);
  assert.deepEqual(card.options[2].submitKeys, ["Down", "Down", "Enter"]);

  const questionScreen = [
    "Which agent parser should be prioritized?",
    "  1. (Recommended) Claude Code & Antigravity",
    "❯ 2. Codex",
    "  3. Type something else",
  ].join("\n");

  const qCard = parseBlockedCard(questionScreen, "agy");
  assert.equal(qCard.kind, "question");
  assert.equal(qCard.multiSelect, false);
  assert.equal(qCard.options.length, 3);
  assert.equal(qCard.options[0].recommended, true);
  assert.equal(qCard.options[1].selected, true);
  assert.deepEqual(qCard.options[0].submitKeys, ["Up", "Enter"]);
  assert.deepEqual(qCard.options[1].submitKeys, ["Enter"]);
  assert.deepEqual(qCard.options[2].submitKeys, ["Down", "Enter"]);
  assert.equal(qCard.allowCustom, true);

  // Without a cursor glyph, fall back to numeric submit keys
  const plainNumbered = [
    "Choose target:",
    "1. Staging",
    "2. Production",
  ].join("\n");
  const plainCard = parseBlockedCard(plainNumbered, "claude");
  assert.deepEqual(plainCard.options[0].submitKeys, ["1", "Enter"]);
  assert.deepEqual(plainCard.options[1].submitKeys, ["2", "Enter"]);

  // Multi-select checkbox prompt uses Space to toggle and Enter to confirm
  const multiScreen = [
    "Which elements worked well?",
    "❯ [x] 1. (Recommended) Tables",
    "  [ ] 2. Lists and checkboxes",
    "  [ ] 3. Code blocks",
    "Space to toggle · Enter to confirm",
  ].join("\n");
  const mCard = parseBlockedCard(multiScreen, "agy");
  assert.equal(mCard.kind, "question");
  assert.equal(mCard.multiSelect, true);
  assert.deepEqual(mCard.confirmKeys, ["Enter"]);
  assert.equal(mCard.options.length, 3);
  assert.equal(mCard.options[0].checked, true);
  assert.equal(mCard.options[1].checked, false);
  assert.deepEqual(mCard.options[0].toggleKeys, ["Space"]);
  assert.deepEqual(mCard.options[1].toggleKeys, ["Down", "Space"]);
  assert.deepEqual(mCard.options[2].toggleKeys, ["Down", "Down", "Space"]);
});

// ---------------------------------------------------------------------------
// Helpers: slash commands, row height, file paths, token formatting
// ---------------------------------------------------------------------------

test("helpers filter slash commands, extract file paths, estimate heights, and format tokens", () => {
  const cmds = filterSlashCommands("claude", "/comp");
  assert.equal(cmds.length, 1);
  assert.equal(cmds[0].name, "/compact");

  assert.equal(extractToolFilePath("edit_file", { Path: "/a/b/c.js" }), "/a/b/c.js");
  assert.equal(formatTokenCount(14500), "15k");
  assert.equal(formatTokenCount(1_250_000), "1.25M");

  const hCollapsed = estimateChatRowHeight(
    { id: "tg-1", kind: "tool_group", calls: [{ id: "c1", inputPreview: "a\nb\nc\nd\ne" }] },
    700,
    new Set(),
  );
  const hExpanded = estimateChatRowHeight(
    { id: "tg-1", kind: "tool_group", calls: [{ id: "c1", inputPreview: "a\nb\nc\nd\ne" }] },
    700,
    new Set(["tg-1"]),
  );
  assert.ok(hExpanded > hCollapsed);

  assert.equal(stripSubmitNewline("hello\n", "hello"), "hello");
  assert.equal(stripSubmitNewline("hel\nlo", "hello"), "hello");
  assert.equal(stripSubmitNewline("line1\nline2", "line1"), "line1\nline2");
});

test("layout-settings font discovery, filtering, and normalization", () => {
  const parsed = parseInstalledFontFamilies(
    "JetBrainsMono Nerd Font,JetBrainsMono NF\nFira Code\njetbrainsmono nerd font\n.HiddenFont\nInter\n",
  );
  assert.deepEqual(parsed, ["Fira Code", "Inter", "JetBrainsMono Nerd Font", "JetBrainsMono NF"]);
  assert.deepEqual(filterFontFamilies(parsed, "jetbrains"), [
    "JetBrainsMono Nerd Font",
    "JetBrainsMono NF",
  ]);

  const normalized = normalizeLayoutSettings({
    chatFont: "  JetBrainsMono NF ",
    uiFont: " Inter ",
    chatFontSize: 14,
    autoSwitchChat: false,
  });
  assert.deepEqual(normalized, {
    chatFont: "JetBrainsMono NF",
    uiFont: "Inter",
    chatFontSize: 14,
    autoSwitchChat: false,
    sendActions: normalized.sendActions,
  });
  assert.equal(normalized.sendActions.length, 3);

  const clamped = normalizeLayoutSettings({ chatFontSize: 99 });
  assert.equal(clamped.chatFontSize, 13);
  assert.equal(clamped.autoSwitchChat, true);

  assert.equal(formatChatFontPillLabel(""), "Default");
  assert.equal(formatChatFontPillLabel("JetBrainsMono NF"), "JetBrainsMono NF");
  assert.equal(formatChatFontPillLabel("Noto Sans Armenian Condensed Black", 22), "Noto Sans Armenian Co…");

  const mdBlocks = parseChatMarkdownBlocks("## Title\n\nHello world\n\n- Item 1\n- Item 2\n\n```js\nconst x = 1;\n```\n\n> Note");
  assert.deepEqual(
    mdBlocks.map((b) => b.kind),
    ["heading", "paragraph", "list", "code", "quote"],
  );
  assert.equal(mdBlocks[3].lang, "js");
  assert.equal(mdBlocks[3].code, "const x = 1;");

  const working = describeWorkingActivity({
    agent: { app: "antigravity", status: "working", since: 10_000 },
    groupedItems: [
      { kind: "tool_group", calls: [{ summary: "Edited main.js", status: "running" }] },
    ],
    now: 17_000,
  });
  assert.equal(working.active, true);
  assert.equal(working.shimmerText, "Editing main.js");
  assert.equal(working.label, "Editing main.js");
  assert.equal(working.elapsedSec, 7);
  assert.equal(working.elapsedText, "7s");

  assert.equal(describeWorkingActivity({ agent: { app: "claude-code", status: "idle" } }), null);

  const attached = normalizeAttachedPaths(["/a/foo.js"], ["/a/foo.js", "/b/my file.png"]);
  assert.deepEqual(attached, ["/a/foo.js", "/b/my file.png"]);
  assert.deepEqual(removeAttachedPath(attached, "/a/foo.js"), ["/b/my file.png"]);
  assert.equal(
    formatMessageWithAttachments("Check this", attached),
    'Check this\n/a/foo.js "/b/my file.png"',
  );

  assert.deepEqual(
    parseClipboardFileUris("copy\nfile:///home/nmr/my%20file.png\n# comment\nfile://localhost/tmp/a.txt\n"),
    ["/home/nmr/my file.png", "/tmp/a.txt"],
  );
});

test("slash command terminal output capture extracts new output and interactive TUI menus", () => {
  assert.equal(isSlashCommandMessage("/status"), true);
  assert.equal(isSlashCommandMessage("  /model sonnet"), true);
  assert.equal(isSlashCommandMessage("hello /status"), false);

  const before = ["Previous turn line 1", "Previous turn line 2", "❯ "];
  const after = [
    "Previous turn line 1",
    "Previous turn line 2",
    "❯ /status",
    "\x1b[36mModel:\x1b[0m claude-opus-4",
    "Context: 12% used",
    "❯ ",
  ];
  const res = extractSlashCommandTerminalOutput(before, after, "/status");
  assert.equal(res.isInteractiveMenu, false);
  assert.equal(res.output, "Model: claude-opus-4\nContext: 12% used");
  assert.equal(res.lineCount, 2);

  const menuAfter = [
    "Select model",
    "❯ 1. Sonnet 4.5",
    "  2. Opus 4.1",
    "  3. Haiku 4",
    "Enter to select · Esc to cancel",
  ];
  const menuRes = extractSlashCommandTerminalOutput(before, menuAfter, "/model");
  assert.equal(menuRes.isInteractiveMenu, true);
  assert.equal(menuRes.menuOptions.length, 3);
  assert.equal(menuRes.menuOptions[0].selected, true);
  assert.deepEqual(menuRes.menuOptions[0].submitKeys, ["Enter"]);
  assert.deepEqual(menuRes.menuOptions[2].submitKeys, ["Down", "Down", "Enter"]);

  const rowH = estimateChatRowHeight({
    id: "slash-1",
    kind: "slash_output",
    command: "/model",
    output: menuRes.output,
    isInteractiveMenu: true,
    menuOptions: menuRes.menuOptions,
  });
  assert.ok(rowH > 150);
});

test("model presets, usage summary, and resume transcript title extraction work cleanly", () => {
  const agyModels = getModelPresetsForAgent("agy");
  assert.ok(agyModels.some((m) => m.id === "gemini-4-neon-medium"));
  const claudeModels = getModelPresetsForAgent("claude");
  assert.ok(claudeModels.some((m) => m.id === "sonnet"));

  const stats = summarizeSessionUsage(
    { usage: { model: "gemini-4-neon-medium", inputTokens: 3200, outputTokens: 900 } },
    [
      { kind: "user", text: "Hi" },
      { kind: "tool_group", calls: [{ id: "1" }, { id: "2" }] },
      { kind: "assistant", markdown: "Hello" },
    ],
  );
  assert.equal(stats.totalTokens, 4100);
  assert.equal(stats.userTurns, 1);
  assert.equal(stats.assistantTurns, 1);
  assert.equal(stats.toolCalls, 2);

  const claudeHead = JSON.stringify({ type: "user", message: { content: "Fix sidebar layout" } });
  assert.equal(extractFirstPromptFromTranscriptHead(claudeHead), "Fix sidebar layout");

  const agyHead = JSON.stringify({
    parts: [{ text: "<USER_REQUEST>\nRedesign Goddard\n</USER_REQUEST>" }],
  });
  assert.equal(extractFirstPromptFromTranscriptHead(agyHead), "Redesign Goddard");

  const now = 20_000_000;
  assert.equal(formatRelativeAge(now - 30_000, now), "just now");
  assert.equal(formatRelativeAge(now - 5 * 60_000, now), "5m ago");
  assert.equal(formatRelativeAge(now - 3 * 3600_000, now), "3h ago");

  const models = parseAgyModelsOutput(
    "\r⠋ Fetching available models...\rgemini-4-neon-high             Gemini 4 Neon (High)\nclaude-opus-5-5-high           Claude Opus 5.5 (High)\n",
  );
  assert.equal(models.length, 2);
  assert.deepEqual(models[0], {
    id: "gemini-4-neon-high",
    label: "Gemini 4 Neon (High)",
    desc: "gemini-4-neon-high",
  });
  assert.equal(models[1].id, "claude-opus-5-5-high");

  // Piped non-TTY single-tab output also parses cleanly
  const pipedModels = parseAgyModelsOutput(
    "gemini-4-neon-high\tGemini 4 Neon (High)\ngemini-pro-orchestrator-neon\tOrchestrator (Neon)\n",
  );
  assert.deepEqual(pipedModels, [
    { id: "gemini-4-neon-high", label: "Gemini 4 Neon (High)", desc: "gemini-4-neon-high" },
    { id: "gemini-pro-orchestrator-neon", label: "Orchestrator (Neon)", desc: "gemini-pro-orchestrator-neon" },
  ]);

  const quotas = parseAgyUsageOutput(
    "\r⠙ Fetching usage...\rQuota:\nGemini Models          Weekly Limit Remaining     59%   2026-12-08 10:10 -05\nClaude and GPT models  Weekly Limit Remaining     100%  1969-12-31 19:00 -05\n",
  );
  assert.equal(quotas.length, 2);
  assert.equal(quotas[0].remainingPct, 59);
  assert.equal(quotas[0].resetAt, "2026-12-08 10:10 -05");
  assert.equal(quotas[1].remainingPct, 100);
  assert.equal(quotas[1].resetAt, "");

  const pipedQuotas = parseAgyUsageOutput(
    "Gemini Models\tWeekly Limit Remaining\t86%\t2026-12-21T14:56:41Z\nClaude and GPT models\tWeekly Limit Remaining\t100%\t1970-01-01T00:00:00Z\n",
  );
  assert.equal(pipedQuotas.length, 2);
  assert.equal(pipedQuotas[0].group, "Gemini Models");
  assert.equal(pipedQuotas[0].window, "Weekly Limit Remaining");
  assert.equal(pipedQuotas[0].remainingPct, 86);
  assert.equal(pipedQuotas[0].resetAt, "2026-12-21T14:56:41Z");
  assert.equal(pipedQuotas[1].resetAt, "");

  // Composer grows cleanly 1 -> 2 -> 3 lines max and caps at 3 lines
  const h1 = computeComposerHeight("hi", 720, 14, 3);
  const h2 = computeComposerHeight("line1\nline2", 720, 14, 3);
  const h3 = computeComposerHeight("line1\nline2\nline3", 720, 14, 3);
  const h5 = computeComposerHeight("1\n2\n3\n4\n5", 720, 14, 3);
  assert.ok(h2 > h1 && h3 > h2);
  assert.equal(h5, h3);

  // Blank lines in markdown do not inflate assistant row height into empty voids
  const hCompact = estimateChatRowHeight({ id: "a1", kind: "assistant", markdown: "Para 1\nPara 2" }, 720, null, 14);
  const hSpaced = estimateChatRowHeight({ id: "a2", kind: "assistant", markdown: "Para 1\n\n\n\nPara 2" }, 720, null, 14);
  assert.ok(Math.abs(hSpaced - hCompact) <= 10);

  // Breathing working dot expands at pi and contracts at 0/2pi cleanly
  const minDot = computeBreathingDotFrame(0, 16);
  const maxDot = computeBreathingDotFrame(Math.PI, 16);
  assert.equal(minDot.box, 16);
  assert.ok(maxDot.coreSize > minDot.coreSize);
  assert.ok(maxDot.haloSize > minDot.haloSize);
  assert.match(maxDot.haloAlpha, /^[0-9a-f]{2}$/);

  // New chat row enter motion glides upward from 12px and clarifies from ~0.04 to 1.0 over 240ms
  const enterStart = computeRowEnterMotion(1000, 1000, 240);
  const enterMid = computeRowEnterMotion(1000, 1120, 240);
  const enterEnd = computeRowEnterMotion(1000, 1240, 240);
  assert.equal(enterStart.done, false);
  assert.ok(enterStart.opacity < 0.1 && enterStart.offsetY > 11);
  assert.ok(enterMid.opacity > enterStart.opacity && enterMid.offsetY < enterStart.offsetY);
  assert.deepEqual(enterEnd, { opacity: 1, offsetY: 0, done: true });
});

test("parseChatMarkdownBlocks parses GFM tables and multi-question transcripts preserve all questions", () => {
  const md = [
    "Intro paragraph.",
    "",
    "| Component | Status | Count |",
    "| :--- | :---: | ---: |",
    "| Tables | OK | 1 |",
    "| Lists | OK | 3 |",
  ].join("\n");
  const blocks = parseChatMarkdownBlocks(md);
  const table = blocks.find((b) => b.kind === "table");
  assert.ok(table);
  assert.deepEqual(table.headers, ["Component", "Status", "Count"]);
  assert.deepEqual(table.alignments, ["left", "center", "right"]);
  assert.equal(table.rows.length, 2);

  const tableHeight = estimateChatRowHeight({ id: "t1", kind: "assistant", markdown: md }, 720, null, 14);
  const plainHeight = estimateChatRowHeight({ id: "t2", kind: "assistant", markdown: "Intro paragraph." }, 720, null, 14);
  assert.ok(tableHeight > plainHeight + 60);

  // Inline markdown tokenizer covers bold, italic, bold_italic, strike, code, and link
  const spans = parseInlineMarkdown(
    "Normal **bold** *italic* ***both*** ~~strike~~ `code` [docs](https://example.com)",
  );
  assert.deepEqual(
    spans.filter((s) => s.kind !== "text").map((s) => [s.kind, s.text, s.url || ""]),
    [
      ["bold", "bold", ""],
      ["italic", "italic", ""],
      ["bold_italic", "both", ""],
      ["strike", "strike", ""],
      ["code", "code", ""],
      ["link", "docs", "https://example.com"],
    ],
  );

  // Task list checkboxes parse checked state
  const taskBlocks = parseChatMarkdownBlocks("- [x] Done\n- [ ] Todo");
  assert.equal(taskBlocks[0].kind, "list");
  assert.equal(taskBlocks[0].items[0].checked, true);
  assert.equal(taskBlocks[0].items[0].marker, "☑");
  assert.equal(taskBlocks[0].items[1].checked, false);
  assert.equal(taskBlocks[0].items[1].marker, "☐");

  // extractMarkdownLinks collects deduplicated links outside fenced code blocks
  const extractedLinks = extractMarkdownLinks(
    "See [Docs](https://example.com) and [main.js](file:///repo/main.js#L10).\n```md\n[ignored](https://ignored.test)\n```\nRepeat [Docs2](https://example.com).",
  );
  assert.deepEqual(extractedLinks, [
    { label: "Docs", url: "https://example.com" },
    { label: "main.js", url: "file:///repo/main.js#L10" },
  ]);

  const state = createParserState("agy");
  feedTranscriptChunk(
    state,
    JSON.stringify({
      step_index: 1,
      source: "MODEL",
      type: "PLANNER_RESPONSE",
      content: "",
      tool_calls: [
        {
          name: "ask_question",
          args: {
            questions: [
              { question: "First?", options: ["(Recommended) A", "B"], is_multi_select: false },
              { question: "Second?", options: ["X", "Y"], is_multi_select: true },
            ],
          },
        },
      ],
    }) + "\n",
  );
  feedTranscriptChunk(
    state,
    JSON.stringify({
      step_index: 2,
      source: "USER",
      type: "GENERIC",
      content: "Duration: 5s\nA1: B\nA2: X, Y",
    }) + "\n",
  );
  const qItem = state.items.find((i) => i.kind === "question");
  assert.ok(qItem);
  assert.equal(qItem.questions.length, 2);
  assert.equal(qItem.questions[0].multiSelect, false);
  assert.equal(qItem.questions[0].answered, true);
  assert.equal(qItem.questions[0].options[0].selected, false);
  assert.equal(qItem.questions[0].options[1].selected, true);
  assert.equal(qItem.questions[1].multiSelect, true);
  assert.equal(qItem.questions[1].answered, true);
  assert.equal(qItem.questions[1].options[0].selected, true);
  assert.equal(qItem.questions[1].options[1].selected, true);
  assert.equal(qItem.question.prompt, "First?");
});

test("estimateChatRowHeight prevents Windows bottom clipping on wrapped tables, inline code pills, and narrow viewports", () => {
  // Effective column width accounts for columnPad() (min 24px each side, max 740px inner column)
  assert.equal(computeEffectiveColumnWidth(1200), 740);
  assert.equal(computeEffectiveColumnWidth(788), 740);
  assert.equal(computeEffectiveColumnWidth(740), 692);
  assert.equal(computeEffectiveColumnWidth(720), 672);
  assert.equal(computeEffectiveColumnWidth(600), 552);

  // Wrapped table cell height scales well above single-line table rows
  const shortTableMd = [
    "| Type | Handler | Note |",
    "| --- | --- | --- |",
    "| BREB | `BrebHandler` | No |",
    "| P2P | `P2pHandler` | No |",
  ].join("\n");
  const wrappedTableMd = [
    "| Type | Handler | Note |",
    "| --- | --- | --- |",
    "| BREB | `BrebCreationHandler` | Sí: `name` / `last_name` del titular Bre-B, `reference_name` = `beneficiaryName` truncado a 20 |",
    "| BANK_TRANSFER, BANK_ROUTING, SWIFT | `BankingCreationHandler` | No |",
    "| P2P | `P2pCreationHandler` | No |",
  ].join("\n");
  const hShortTable = estimateChatRowHeight({ id: "t-short", kind: "assistant", markdown: shortTableMd }, 740, null, 13.5);
  const hWrappedTable = estimateChatRowHeight({ id: "t-wrap", kind: "assistant", markdown: wrappedTableMd }, 740, null, 13.5);
  // Extra row + multi-line wrapping in BREB & BANK_TRANSFER cells must add substantial height (>= 90px)
  assert.ok(hWrappedTable >= hShortTable + 90, `expected wrapped table (${hWrappedTable}) >= short (${hShortTable}) + 90`);

  // Full screenshot reproduction: GFM table + paragraphs + bullet lists with long inline code pills
  const fullResponseMd = [
    wrappedTableMd,
    "",
    "Del lado de business-api no hay que tocar nada",
    "",
    "- La respuesta del iuse no cambia de forma y business-api solo usa `beneficiaryId`, `routeId` y `customerId`.",
    "- Su propio registro de la transacción guarda el nombre que envió el integrador (`ApiTransactionMapper.resolveBeneficiaryName`), sin leer el contacto.",
    "- Consecuencia visible: en BREB, el nombre en el historial de business-api (integrador) puede diferir del nombre del contacto en `ms-beneficiary` (titular real).",
    "",
    "Límites de esta validación",
    "",
    "- Revisé el checkout local de `ms-business-api`, que está en una rama del 4 de noviembre (`nmunoz/prod/BMB-4263-...`), no en `master` actual.",
    "- La prueba funcional que corrimos fue directa contra el iuse, no de punta a punta pasando por business-api.",
  ].join("\n");

  const hLinux = estimateChatRowHeight(
    { id: "win-repro", kind: "assistant", markdown: fullResponseMd },
    740,
    null,
    13.5,
    { isWindows: false, isLast: false },
  );
  const hWindows = estimateChatRowHeight(
    { id: "win-repro", kind: "assistant", markdown: fullResponseMd },
    740,
    null,
    13.5,
    { isWindows: true, isLast: false },
  );
  const hWindowsLast = estimateChatRowHeight(
    { id: "win-repro", kind: "assistant", markdown: fullResponseMd },
    740,
    null,
    13.5,
    { isWindows: true, isLast: true },
  );
  const hWindowsNarrow = estimateChatRowHeight(
    { id: "win-repro", kind: "assistant", markdown: fullResponseMd },
    620,
    null,
    13.5,
    { isWindows: true, isLast: true },
  );

  // Must allocate enough height to render the full table + both bullet lists without clipping or excess void
  assert.ok(hLinux >= 500, `expected Linux height (${hLinux}) >= 500px`);
  assert.ok(hWindows > hLinux && hWindows <= hLinux + 60, `expected tight Windows headroom (${hWindows} vs Linux ${hLinux})`);
  assert.equal(hWindowsLast, hWindows + 16);
  assert.ok(hWindowsNarrow > hWindowsLast, `expected narrow viewport (${hWindowsNarrow}) > standard (${hWindowsLast})`);

  // Inline code pills reserve more height than equivalent plain text without pills
  const pillListMd = [
    "- Uses `ApiTransactionMapper.resolveBeneficiaryName` and `ms-business-api` with `beneficiaryId`, `routeId`, `customerId`.",
    "- Verified against `nmunoz/prod/BMB-4263-long-branch-name` instead of `master`.",
  ].join("\n");
  const plainListMd = pillListMd.replace(/`/g, "");
  const hPills = estimateChatRowHeight({ id: "p1", kind: "assistant", markdown: pillListMd }, 720, null, 13.5, { isWindows: true });
  const hPlain = estimateChatRowHeight({ id: "p2", kind: "assistant", markdown: plainListMd }, 720, null, 13.5, { isWindows: true });
  assert.ok(hPills > hPlain, `expected inline code pills (${hPills}) > plain text (${hPlain})`);

  // Multi-question row height scales with all questions in item.questions
  const singleQ = estimateChatRowHeight({
    id: "q1",
    kind: "question",
    questions: [{ prompt: "First?", options: [{ index: 1, label: "A" }, { index: 2, label: "B" }] }],
  }, 720, null, 13.5, { isWindows: true });
  const multiQ = estimateChatRowHeight({
    id: "q2",
    kind: "question",
    questions: [
      { prompt: "First?", options: [{ index: 1, label: "A" }, { index: 2, label: "B" }] },
      { prompt: "Second?", options: [{ index: 1, label: "X" }, { index: 2, label: "Y" }] },
    ],
  }, 720, null, 13.5, { isWindows: true });
  assert.ok(multiQ > singleQ + 50, `expected multi-question (${multiQ}) > single (${singleQ}) + 50`);
});

test("computeTableColumnLayout & splitCodePillLines prevent table column overlap and hidden code text", () => {
  // Short inline code stays single-line
  assert.deepEqual(splitCodePillLines("@ErrorResponses", 24), ["@ErrorResponses"]);

  // UPPER_SNAKE_CASE splits cleanly after underscores without dropping characters
  const snakeLines = splitCodePillLines("REQUEST_PARAMETER_NOT_VALID", 20);
  assert.ok(snakeLines.length === 2, `expected 2 lines, got ${JSON.stringify(snakeLines)}`);
  assert.equal(snakeLines.join(""), "REQUEST_PARAMETER_NOT_VALID");
  assert.ok(snakeLines.every((l) => l.length <= 20));
  assert.ok(snakeLines[0].endsWith("_"), `expected underscore break, got ${JSON.stringify(snakeLines)}`);

  // CamelCase Java identifiers split cleanly on camelCase boundary
  const camelLines = splitCodePillLines("PurposeTransactionReplacementController", 24);
  assert.ok(camelLines.length >= 2);
  assert.equal(camelLines.join(""), "PurposeTransactionReplacementController");
  assert.ok(camelLines.every((l) => l.length <= 24));
  assert.ok(/^[A-Z]/.test(camelLines[1]), `expected camelCase boundary, got ${JSON.stringify(camelLines)}`);

  // Delimiter-free strings hard-split cleanly at maxChars
  const hardLines = splitCodePillLines("aaaaaaaaaaaaaaaaaaaaaaaaaaaa", 10);
  assert.deepEqual(hardLines, ["aaaaaaaaaa", "aaaaaaaaaa", "aaaaaaaa"]);

  // Reproduce the 4-column PR review table (#, Hallazgo, Válido, Cambio propuesto)
  const headers = ["#", "Hallazgo", "Válido", "Cambio propuesto"];
  const rows = [
    [
      "1",
      "Falta `@ErrorResponses` para el 400 por `purposeId` repetido",
      "Sí",
      "Declararlo en `PurposeTransactionReplacementController` con `REQUEST_PARAMETER_NOT_VALID` / `BUSINESS_SERVICE`. 25 de las 66 interfaces del repo ya lo usan.",
    ],
    ["2", "`log.warn` justo antes del `throw`", "Sí", "Quitar el warn; el manejador global ya registra la excepción."],
    [
      "3",
      "El reemplazo exitoso no deja log",
      "Sí",
      "Agregar un `log.info` con la transacción y los ids de propósito, sin montos. Lo habíamos visto en las pruebas funcionales.",
    ],
    [
      "4",
      "Faltan logs START/END en el controller",
      "Sí, con un matiz",
      "Agregarlos con `@Slf4j`. En el repo solo 1 de 27 controllers los tiene, pero es el lineamiento y Product Gateway ya los lleva.",
    ],
  ];

  const tableW = computeEffectiveColumnWidth(740); // 692px
  const layout = computeTableColumnLayout(headers, rows, tableW, 13.5, { isWindows: true });
  assert.equal(layout.widths.length, 4);
  assert.equal(layout.widths.reduce((a, b) => a + b, 0), tableW - 2);
  // '#' column stays compact instead of hogging 25% (~172px)
  assert.ok(layout.widths[0] <= 60, `expected compact '#' col, got ${layout.widths[0]}px`);
  // 'Válido' stays narrower than 'Hallazgo' and 'Cambio propuesto'
  assert.ok(layout.widths[2] < layout.widths[1], `expected Válido (${layout.widths[2]}) < Hallazgo (${layout.widths[1]})`);
  // 'Cambio propuesto' receives the widest allocation (>= 260px)
  assert.ok(layout.widths[3] >= 260, `expected wide Cambio propuesto col, got ${layout.widths[3]}px`);

  // Height estimation for this full 4-column table stays safely above actual wrapped height
  const tableMd = [
    "### ms-transaction (PR 95351) — 4 hallazgos",
    "",
    `| ${headers.join(" | ")} |`,
    "| --- | --- | --- | --- |",
    ...rows.map((r) => `| ${r.join(" | ")} |`),
  ].join("\n");
  const hWin = estimateChatRowHeight({ id: "pr-table", kind: "assistant", markdown: tableMd }, 740, null, 13.5, {
    isWindows: true,
    isLast: true,
  });
  assert.ok(hWin >= 440, `expected generous height for 4-col wrapped table, got ${hWin}px`);
});

test("regression: agent-chat feed uses native GPUI ScrollHandle auto-height layout (no clipping and no empty void)", () => {
  const mainSrc = fs.readFileSync(path.resolve("mods/agent-chat/main.js"), "utf8");
  assert.equal(/\bv_virtual_list\s*\(/.test(mainSrc), false, "agent-chat must not use fixed-height v_virtual_list");
  assert.match(mainSrc, /ScrollHandle\.new\(\)/);
  assert.match(mainSrc, /\.id\("agent-chat-list"\)[\s\S]*?\.overflow_y_scroll\(\)[\s\S]*?\.track_scroll\(this\.scrollHandle\)/);
  assert.match(mainSrc, /id\("agent-chat-bottom-anchor"\)/);
  assert.match(mainSrc, /scroll_to_item\(this\.visibleRows\.length\)/);
  assert.equal(/renderReaderOverlay/.test(mainSrc), false, "reader overlay must stay removed");
});

test("segmentChatMarkdown coalesces contiguous prose and splits tables/code blocks cleanly", () => {
  // Empty / whitespace input yields empty segment list
  assert.deepEqual(segmentChatMarkdown(""), []);
  assert.deepEqual(segmentChatMarkdown("   \n\n  \n"), []);

  // Contiguous headings, paragraphs, lists, blockquotes, and rules stay in one selectable markdown segment
  const proseOnly = [
    "## Summary",
    "",
    "Intro paragraph with `inlineCode` and **bold** text.",
    "",
    "- Bullet one",
    "- Bullet two",
    "",
    "> Quoted note",
    "",
    "---",
    "",
    "Closing line.",
  ].join("\n");
  const proseSegs = segmentChatMarkdown(proseOnly);
  assert.equal(proseSegs.length, 1);
  assert.equal(proseSegs[0].kind, "markdown");
  assert.equal(proseSegs[0].markdown, proseOnly);

  // Interleaved tables and fenced code blocks split cleanly while keeping surrounding prose intact
  const mixedLf = [
    "# Overview",
    "",
    "Before table paragraph.",
    "",
    "| Col A | Col B |",
    "| :--- | ---: |",
    "| foo | 1 |",
    "| bar | 2 |",
    "",
    "Between table and code.",
    "",
    "```js",
    "const x = 1;",
    "console.log(x);",
    "```",
    "",
    "After code.",
    "- Final item",
  ].join("\n");
  const mixedSegs = segmentChatMarkdown(mixedLf);
  assert.equal(mixedSegs.length, 5);
  assert.deepEqual(mixedSegs[0], {
    kind: "markdown",
    markdown: "# Overview\n\nBefore table paragraph.",
  });
  assert.deepEqual(mixedSegs[1], {
    kind: "table",
    headers: ["Col A", "Col B"],
    alignments: ["left", "right"],
    rows: [
      ["foo", "1"],
      ["bar", "2"],
    ],
  });
  assert.deepEqual(mixedSegs[2], {
    kind: "markdown",
    markdown: "Between table and code.",
  });
  assert.deepEqual(mixedSegs[3], {
    kind: "code",
    lang: "js",
    code: "const x = 1;\nconsole.log(x);",
  });
  assert.deepEqual(mixedSegs[4], {
    kind: "markdown",
    markdown: "After code.\n- Final item",
  });

  // CRLF input produces identical segmentation
  assert.deepEqual(segmentChatMarkdown(mixedLf.replace(/\n/g, "\r\n")), mixedSegs);

  // Unclosed fenced code block (live streaming) auto-closes into a code segment without dropping lines
  const streaming = "Working on it:\n\n```python\ndef hello():\n    return 'ok'";
  const streamSegs = segmentChatMarkdown(streaming);
  assert.deepEqual(streamSegs, [
    { kind: "markdown", markdown: "Working on it:" },
    { kind: "code", lang: "python", code: "def hello():\n    return 'ok'" },
  ]);
});

test("buildFencedCodeMarkdown and escapePlainTextForMarkdown guard raw code and plain text", () => {
  // Default triple-backtick fence and safe lang
  assert.equal(
    buildFencedCodeMarkdown("const a = 1;", "js"),
    "```js\nconst a = 1;\n```",
  );

  // Upgrades fence length past longest consecutive backtick run in code body
  assert.equal(
    buildFencedCodeMarkdown("Example:\n```md\nhi\n```", "markdown"),
    "````markdown\nExample:\n```md\nhi\n```\n````",
  );
  assert.equal(
    buildFencedCodeMarkdown("````four````", "txt"),
    "`````txt\n````four````\n`````",
  );

  // Sanitizes unsafe characters in lang tag
  assert.equal(
    buildFencedCodeMarkdown("echo hi", "sh; rm -rf /"),
    "```shrm-rf\necho hi\n```",
  );

  // Escapes Markdown control characters and preserves single vs blank-line breaks
  assert.equal(escapePlainTextForMarkdown(""), "");
  const plain = "# Not a heading\r\n*bold* _ital_ `code` [link](url) <USER_REQUEST> > quote\n\nNext paragraph";
  const escaped = escapePlainTextForMarkdown(plain);
  assert.equal(
    escaped,
    "\\# Not a heading  \n\\*bold\\* \\_ital\\_ \\`code\\` \\[link\\]\\(url\\) \\<USER\\_REQUEST\\> \\> quote\n\nNext paragraph",
  );
});

test("regression: agent-chat renders inline selectable TextView.markdown while keeping ScrollHandle and proportional tables", () => {
  const mainSrc = fs.readFileSync(path.resolve("mods/agent-chat/main.js"), "utf8");
  assert.match(mainSrc, /TextView\.markdown\(/);
  assert.match(mainSrc, /\.selectable\(true\)/);
  assert.match(mainSrc, /\.scrollable\(false\)/);
  assert.match(mainSrc, /\.raw_html\(false\)/);
  assert.match(mainSrc, /on_selection_change\(/);
  assert.match(mainSrc, /computeTableColumnLayout\(/);
  assert.match(mainSrc, /ScrollHandle\.new\(\)/);
  assert.match(mainSrc, /id\("agent-chat-list"\)/);
  assert.match(mainSrc, /id\("agent-chat-bottom-anchor"\)/);
  assert.equal(/\bv_virtual_list\s*\(/.test(mainSrc), false);
  assert.equal(/renderReaderOverlay/.test(mainSrc), false);
  // Reasoning header carries its own click toggle rather than wrapping the selectable body
  assert.match(mainSrc, /\.id\(`thinking-hdr-\$\{resolvedRowId\}`\)[\s\S]*?\.on_click\(/);
  assert.match(mainSrc, /const isExpandable = item\.kind === "tool_group";/);
  assert.match(mainSrc, /createTranscriptRefreshGate\(\)/);
  assert.match(mainSrc, /buildScopedTextViewId\(/);
  assert.match(mainSrc, /preparedRowCache = new WeakMap\(\)/);
  assert.match(mainSrc, /_onTextViewLinkClick/);
  assert.match(mainSrc, /_onTextViewSelectionChange/);
  // Per-row renderers must not invoke host settings/layoutOptions FFI inside loops
  const renderRowSlice = mainSrc.slice(mainSrc.indexOf("  renderRow("), mainSrc.indexOf("  renderToolDetail("));
  assert.equal(/getLayoutSettings\(\)/.test(renderRowSlice), false, "renderRow/renderItemBody must use hoisted renderCtx");
  assert.equal(/settings\?\.\(\)/.test(renderRowSlice), false, "renderRow/renderItemBody must not call settings() per row");
  // Composer must let Textarea handle Ctrl+V / Cmd+V natively (no secondary-v hijack) and handle paste_other cross-platform
  assert.equal(/secondary-v/.test(mainSrc), false, "composer must not hijack secondary-v from native Textarea paste");
  assert.equal(/goddard_chat_paste/.test(mainSrc), false, "PASTE_ACTION override must stay removed");
  assert.match(mainSrc, /on\("paste_other"/);
  assert.match(mainSrc, /handleComposerPasteOther/);
  assert.match(mainSrc, /powershell\.exe/);
  assert.match(mainSrc, /item\.kind === "subagent_result"/);
  assert.match(mainSrc, /formatSubagentUsage\(/);
});

test("buildScopedTextViewId and createTranscriptRefreshGate prevent stale TextView cache and dropped refresh races", () => {
  // 1. Scoped TextView IDs stay stable for identical content+session, bust on content or session change, and stay O(1) on large inputs
  const idA1 = buildScopedTextViewId("chat-tv-md-ag-0-0", "tab1::/s1.jsonl", "Hello world");
  const idA1Repeat = buildScopedTextViewId("chat-tv-md-ag-0-0", "tab1::/s1.jsonl", "Hello world");
  const idA1Updated = buildScopedTextViewId("chat-tv-md-ag-0-0", "tab1::/s1.jsonl", "Hello world!");
  const idOtherSession = buildScopedTextViewId("chat-tv-md-ag-0-0", "tab2::/s2.jsonl", "Hello world");
  assert.equal(idA1, idA1Repeat);
  assert.notEqual(idA1, idA1Updated);
  assert.notEqual(idA1, idOtherSession);
  const largeBase = "x".repeat(60_000);
  const largeId1 = buildScopedTextViewId("chat-tv-md-big-0", "tab1::/s1.jsonl", largeBase);
  const largeId2 = buildScopedTextViewId("chat-tv-md-big-0", "tab1::/s1.jsonl", `${largeBase}!`);
  assert.notEqual(largeId1, largeId2);

  // 2. Refresh gate coalesces overlapping same-agent refreshes instead of cancelling after byteOffset mutation
  const gate = createTranscriptRefreshGate();
  const r1 = gate.tryStart(false);
  assert.deepEqual(r1, { epoch: 0, forceLocate: false });
  assert.equal(gate.isCurrentEpoch(r1.epoch), true);

  // Overlapping refresh #2 while #1 is in flight queues with OR-merged forceLocate
  assert.equal(gate.tryStart(true), null);
  assert.equal(gate.tryStart(false), null);

  // Refresh #1 mutates transcript and tracks dirty visible sync
  gate.markTranscriptMutated();
  assert.equal(gate.needsVisibleSync(), true);
  gate.markVisibleSynced();
  assert.equal(gate.needsVisibleSync(), false);

  // Finishing #1 requests one coalesced rerun with forceLocate=true
  const next1 = gate.finish(r1.epoch);
  assert.deepEqual(next1, { rerun: true, forceLocate: true });

  // Coalesced rerun #2 runs and finishes cleanly with no further rerun
  const r2 = gate.tryStart(next1.forceLocate);
  assert.deepEqual(r2, { epoch: 0, forceLocate: true });
  assert.deepEqual(gate.finish(r2.epoch), { rerun: false, forceLocate: false });

  // 3. Agent switch bumps epoch, invalidating in-flight work without corrupting new epoch
  const rOld = gate.tryStart(false);
  assert.ok(rOld);
  assert.equal(gate.tryStart(true), null);
  const newEpoch = gate.bumpEpoch();
  assert.equal(newEpoch, 1);
  assert.equal(gate.isCurrentEpoch(rOld.epoch), false);
  assert.equal(gate.isCurrentEpoch(newEpoch), true);
  assert.deepEqual(gate.finish(rOld.epoch), { rerun: false, forceLocate: false });
  // New epoch can start immediately
  assert.deepEqual(gate.tryStart(true), { epoch: 1, forceLocate: true });
});

test("regression: Claude Code <task-notification> and synthetic user envelopes parse into subagent_result/status instead of escaped user QUERY", () => {
  const payload = [
    "<task-notification>",
    "<task-id>agent-42</task-id>",
    "<tool-use-id>toolu_01abc</tool-use-id>",
    "<status>completed</status>",
    "<summary>Agent \"Explore ms-beneficiary\" completed</summary>",
    "<result>",
    "- `ContactHelper` is `@Component @RequiredArgsConstructor` (`:18-19`).",
    "",
    "## Key Learnings",
    "1. In ms-beneficiary, `GET /beneficiary/b2b/contacts/{product}` returns `Page<BeneficiaryContactRecord>`.",
    "2. Literal snippet mentioning `</result>` in prose stays intact.",
    "</result>",
    "<usage><subagent_tokens>123220</subagent_tokens><tool_uses>51</tool_uses><duration_ms>227138</duration_ms></usage>",
    "</task-notification>",
    "Full transcript available at: /tmp/claude/agent-42.output",
  ].join("\n");

  const st = createParserState("claude");
  const lines = [
    JSON.stringify({ type: "user", uuid: "u-human", message: { role: "user", content: "Inspect ms-beneficiary" } }),
    JSON.stringify({ type: "user", uuid: "u-notif", message: { role: "user", content: payload } }),
    JSON.stringify({ type: "user", uuid: "u-compact", isCompactSummary: true, message: { role: "user", content: "This session is being continued..." } }),
    JSON.stringify({
      type: "user",
      uuid: "u-tm",
      message: {
        role: "user",
        content: `<teammate-message teammate_id="reviewer" summary="Found edge case">\n## Findings\n- Fix \`Foo\`\n</teammate-message>`,
      },
    }),
    JSON.stringify({
      type: "user",
      uuid: "u-tm-idle",
      message: {
        role: "user",
        content: `<teammate-message teammate_id="reviewer">{"type":"idle_notification","from":"reviewer"}</teammate-message>`,
      },
    }),
    JSON.stringify({
      type: "user",
      uuid: "u-rem",
      message: {
        role: "user",
        content: "<system-reminder>Internal hint</system-reminder>\nReal follow-up prompt",
      },
    }),
    JSON.stringify({
      type: "user",
      uuid: "u-cmd",
      message: {
        role: "user",
        content: "<local-command-caveat>Caveat</local-command-caveat><command-name>/model</command-name><command-args>opus</command-args>",
      },
    }),
  ].join("\n") + "\n";

  feedTranscriptChunk(st, lines);

  const grouped = groupChatItems(st.items);
  const stats = summarizeSessionUsage(st, grouped);
  assert.equal(stats.userTurns, 2, "synthetic notifications/commands/compact summaries must not inflate userTurns");

  assert.equal(st.items[0].kind, "user");
  assert.equal(st.items[0].text, "Inspect ms-beneficiary");

  const notif = st.items[1];
  assert.equal(notif.kind, "subagent_result");
  assert.equal(notif.sourceKind, "subagent");
  assert.equal(notif.taskId, "agent-42");
  assert.equal(notif.toolUseId, "toolu_01abc");
  assert.equal(notif.status, "completed");
  assert.equal(notif.summary, 'Agent "Explore ms-beneficiary" completed');
  assert.equal(notif.markdown.includes("## Key Learnings"), true);
  assert.equal(notif.markdown.includes("`Page<BeneficiaryContactRecord>`"), true);
  assert.equal(notif.markdown.includes("Literal snippet mentioning `</result>`"), true);
  assert.equal(notif.markdown.includes("</task-notification>"), false);
  assert.equal(notif.markdown.includes("<usage>"), false);
  assert.deepEqual(notif.usage, { tokens: 123220, toolUses: 51, durationMs: 227138 });
  assert.equal(formatSubagentUsage(notif.usage), "123k tok · 51 tools · 3m 47s");

  // Compaction summary -> status
  assert.equal(st.items[2].kind, "status");
  assert.equal(st.items[2].text, "Context compacted");

  // Teammate markdown -> subagent_result (sourceKind=teammate)
  assert.equal(st.items[3].kind, "subagent_result");
  assert.equal(st.items[3].sourceKind, "teammate");
  assert.equal(st.items[3].summary, "Found edge case");
  assert.equal(st.items[3].markdown, "## Findings\n- Fix `Foo`");

  // Teammate idle JSON -> compact status
  assert.equal(st.items[4].kind, "status");
  assert.match(st.items[4].text, /reviewer.*idle/i);

  // Mixed system-reminder + real prompt -> preserves only real prompt
  assert.equal(st.items[5].kind, "user");
  assert.equal(st.items[5].text, "Real follow-up prompt");

  // Local command envelope -> compact status
  assert.equal(st.items[6].kind, "status");
  assert.equal(st.items[6].text, "Command: /model opus");

  // Inline mention of <task-notification> inside real user prose stays untouched as kind=user
  const proseParsed = parseClaudeUserText("Why does <task-notification> appear in logs?");
  assert.deepEqual(proseParsed, [{ kind: "user", text: "Why does <task-notification> appear in logs?" }]);

  // Height estimator handles collapsed vs expanded subagent_result cleanly
  const collapsedH = estimateChatRowHeight(notif, 720, new Set(), 14);
  const expandedH = estimateChatRowHeight(notif, 720, new Set([notif.id]), 14);
  assert.ok(collapsedH < expandedH, "expanded subagent_result must estimate taller than collapsed");

  // Head title extractor skips synthetic notification records
  const headTitle = extractFirstPromptFromTranscriptHead(
    [
      JSON.stringify({ type: "user", message: { content: payload } }),
      JSON.stringify({ type: "user", message: { content: "Actual user title" } }),
    ].join("\n"),
  );
  assert.equal(headTitle, "Actual user title");
});

test("regression: escapePlainTextForMarkdown escapes ordered lists and 4-space indents, and inline triple-backticks never swallow Markdown", () => {
  // Ordered lists and 4-space indented lines stay literal plain text
  const escaped = escapePlainTextForMarkdown("1. First\n2. Second\n    at Foo.bar(Foo.java:10)");
  assert.equal(escaped.includes("1\\. First"), true);
  assert.equal(escaped.includes("2\\. Second"), true);
  assert.equal(escaped.includes("\u00A0\u00A0\u00A0\u00A0at Foo.bar\\(Foo.java:10\\)"), true);

  // Inline ```foo``` at start of a line must not open an unclosed fenced code block
  const md = "```inlineCode``` is a span.\n\n## Next Heading\n\n- bullet";
  const segs = segmentChatMarkdown(md);
  assert.equal(segs.length, 1);
  assert.equal(segs[0].kind, "markdown");
  assert.equal(segs[0].markdown.includes("## Next Heading"), true);

  const blocks = parseChatMarkdownBlocks(md);
  assert.equal(blocks.some((b) => b.kind === "heading" && b.text === "Next Heading"), true);
  assert.equal(blocks.some((b) => b.kind === "code"), false);
});

// ---------------------------------------------------------------------------
// Seen-acknowledgment logic (Chat mode)
// ---------------------------------------------------------------------------

test("shouldMarkAgentSeen only allows visible chat, active+visible window, non-checking, status=done", () => {
  const activeWin = { platform: "linux", active: true, visible: true };
  const doneAgent = { address: "t2n", status: "done" };
  const remoteDoneAgent = { address: "vps/t7", status: "done" };

  assert.equal(
    shouldMarkAgentSeen({ isChatVisible: true, windowState: activeWin, agent: doneAgent, isChecking: false }),
    true,
  );
  assert.equal(
    shouldMarkAgentSeen({ isChatVisible: true, windowState: activeWin, agent: remoteDoneAgent, isChecking: false }),
    true,
  );

  // Hidden chat, checking mode, or missing/inactive/hidden window must never mark seen
  assert.equal(
    shouldMarkAgentSeen({ isChatVisible: false, windowState: activeWin, agent: doneAgent, isChecking: false }),
    false,
  );
  assert.equal(
    shouldMarkAgentSeen({ isChatVisible: true, windowState: activeWin, agent: doneAgent, isChecking: true }),
    false,
  );
  assert.equal(
    shouldMarkAgentSeen({ isChatVisible: true, windowState: null, agent: doneAgent, isChecking: false }),
    false,
  );
  assert.equal(
    shouldMarkAgentSeen({ isChatVisible: true, windowState: { active: false, visible: true }, agent: doneAgent }),
    false,
  );
  assert.equal(
    shouldMarkAgentSeen({ isChatVisible: true, windowState: { active: true, visible: false }, agent: doneAgent }),
    false,
  );

  // Non-done statuses or missing addresses must never mark seen
  for (const status of ["working", "blocked", "idle", null, undefined]) {
    assert.equal(
      shouldMarkAgentSeen({ isChatVisible: true, windowState: activeWin, agent: { address: "t2n", status } }),
      false,
    );
  }
  assert.equal(
    shouldMarkAgentSeen({ isChatVisible: true, windowState: activeWin, agent: { address: "   ", status: "done" } }),
    false,
  );
  assert.equal(
    shouldMarkAgentSeen({ isChatVisible: true, windowState: activeWin, agent: null }),
    false,
  );
});

test("parseNonNegativeInt and planSeenLabelUpdate compute exact herdr.seen=<turn> plans", () => {
  assert.equal(parseNonNegativeInt(0), 0);
  assert.equal(parseNonNegativeInt(7), 7);
  assert.equal(parseNonNegativeInt("0"), 0);
  assert.equal(parseNonNegativeInt(" 12 "), 12);
  for (const bad of [-1, 1.5, NaN, Infinity, "abc", "12px", "", null, undefined]) {
    assert.equal(parseNonNegativeInt(bad), null);
  }

  // Direct label when turn is known (including turn === 0) and herdr.seen < turn or unset
  assert.deepEqual(
    planSeenLabelUpdate({ turn: 0, labels: {} }),
    { action: "label", turn: 0, seenTurn: null, labelArg: `${HERDR_SEEN_LABEL}=0` },
  );
  assert.deepEqual(
    planSeenLabelUpdate({ turn: 5, labels: { [HERDR_SEEN_LABEL]: "3" } }),
    { action: "label", turn: 5, seenTurn: 3, labelArg: `${HERDR_SEEN_LABEL}=5` },
  );

  // Pre-fetch falls back to fetch when turn is missing or seenTurn >= turn (stale cached terminals)
  assert.deepEqual(
    planSeenLabelUpdate({ labels: { [HERDR_SEEN_LABEL]: "3" } }, { afterFetch: false }),
    { action: "fetch", turn: null, seenTurn: 3 },
  );
  assert.deepEqual(
    planSeenLabelUpdate({ turn: 5, labels: { [HERDR_SEEN_LABEL]: "5" } }, { afterFetch: false }),
    { action: "fetch", turn: 5, seenTurn: 5 },
  );

  // Post-fetch returns already_seen (never turn + 1) or skip when turn invalid
  assert.deepEqual(
    planSeenLabelUpdate({ turn: 5, labels: { [HERDR_SEEN_LABEL]: "5" } }, { afterFetch: true }),
    { action: "already_seen", turn: 5, seenTurn: 5 },
  );
  assert.deepEqual(
    planSeenLabelUpdate({ turn: 5, labels: { [HERDR_SEEN_LABEL]: "8" } }, { afterFetch: true }),
    { action: "already_seen", turn: 5, seenTurn: 8 },
  );
  assert.deepEqual(
    planSeenLabelUpdate({ turn: null, labels: {} }, { afterFetch: true }),
    { action: "skip", turn: null, seenTurn: null },
  );
});

test("createSeenMarkerTracker deduplicates in-flight/same-turn, resets on working, aborts cleanly, and bounds size", () => {
  const tracker = createSeenMarkerTracker({
    retryCooldownMs: 4000,
    alreadySeenCooldownMs: 15000,
    maxEntries: 3,
  });

  // In-flight lock blocks concurrent attempts for same address
  assert.equal(tracker.canAttempt("t1", 5, 1000), true);
  tracker.begin("t1", 5, 1000);
  assert.equal(tracker.canAttempt("t1", 5, 1050), false);
  assert.equal(tracker.canAttempt("t1", 6, 1050), false);

  // Abort clears in-flight without imposing a failure cooldown
  tracker.abort("t1");
  assert.equal(tracker.canAttempt("t1", 5, 1060), true);

  // Marking turn 5 suppresses same-turn retry within cooldown, but allows newer turn 6 immediately
  tracker.begin("t1", 5, 1100);
  tracker.finish("t1", { turn: 5, status: "marked", now: 1200 });
  assert.equal(tracker.canAttempt("t1", 5, 2000), false);
  assert.equal(tracker.canAttempt("t1", 6, 2000), true);

  // Abort after prior marked turn keeps prior marked turn intact
  tracker.begin("t1", 6, 2100);
  tracker.abort("t1");
  assert.equal(tracker.canAttempt("t1", 6, 2110), true);
  assert.equal(tracker.canAttempt("t1", 5, 2110), false);

  // noteWorking clears lastStatus when not in flight so next done attempts even if turn is null
  tracker.noteWorking("t1");
  assert.equal(tracker.canAttempt("t1", null, 2200), true);

  // noteWorking does NOT clear lock while in flight
  tracker.begin("t1", 6, 2300);
  tracker.noteWorking("t1");
  assert.equal(tracker.canAttempt("t1", 6, 2310), false);

  // already_seen cooldown and failure retryCooldown expiration
  tracker.finish("t1", { turn: 6, status: "already_seen", now: 3000 });
  assert.equal(tracker.canAttempt("t1", 6, 10000), false);
  assert.equal(tracker.canAttempt("t1", 6, 18000), true);

  tracker.begin("t2", 1, 1000);
  tracker.finish("t2", { turn: 1, status: "failed", now: 1000 });
  assert.equal(tracker.canAttempt("t2", 1, 3000), false);
  assert.equal(tracker.canAttempt("t2", 1, 5000), true);

  // maxEntries bounding & clear()
  tracker.begin("t3", 1, 6000);
  tracker.finish("t3", { turn: 1, status: "marked", now: 6000 });
  tracker.begin("t4", 1, 7000);
  tracker.finish("t4", { turn: 1, status: "marked", now: 7000 });
  assert.equal(tracker.size(), 3);
  tracker.clear();
  assert.equal(tracker.size(), 0);
});

test("regression: mods/agent-chat/main.js wires deferred seen-acknowledgment safely", () => {
  const src = fs.readFileSync(path.resolve("mods/agent-chat/main.js"), "utf8");
  assert.match(src, /\bchecking,\s*\n?\s*\}\s*from\s*"herdr"/);
  assert.equal(src.includes("this.scheduleMarkAgentSeen(agent, terminal, cx);"), true);
  assert.equal(src.includes("this.cancelPendingSeenTask();"), true);
  assert.equal(src.includes('hc(["label", address, plan.labelArg])'), true);
  assert.equal(src.includes("cx.timer.after(0,"), true);
});

// ---------------------------------------------------------------------------
// Per-Chat Composer Draft Isolation
// ---------------------------------------------------------------------------

test("buildChatDraftKey and clampSelectionRange handle tab/address keys and bounds cleanly", () => {
  assert.equal(buildChatDraftKey("tb1", "t2n"), "tb1::t2n");
  assert.equal(buildChatDraftKey("tb2", "vps/t7"), "tb2::vps/t7");
  assert.equal(buildChatDraftKey(null, "t2n"), "::t2n");
  assert.equal(buildChatDraftKey("tb1", ""), null);
  assert.equal(buildChatDraftKey("tb1", "   "), null);
  assert.equal(buildChatDraftKey("tb1", null), null);

  assert.deepEqual(clampSelectionRange({ start: 2, end: 5 }, 10), { start: 2, end: 5 });
  assert.deepEqual(clampSelectionRange({ start: 7, end: 3 }, 10), { start: 3, end: 7 });
  assert.deepEqual(clampSelectionRange({ start: -4, end: 99 }, 6), { start: 0, end: 6 });
  assert.deepEqual(clampSelectionRange(null, 8), { start: 8, end: 8 });
  assert.deepEqual(clampSelectionRange({ start: NaN, end: 2 }, 5), { start: 5, end: 5 });
  assert.deepEqual(clampSelectionRange({ start: 1, end: 4 }, -3), { start: 0, end: 0 });
});

test("createChatDraftStore isolates drafts per chat, preserves whitespace/attachments/selection, and bounds size via LRU", () => {
  const store = createChatDraftStore({ maxEntries: 2 });

  const attachmentsA = ["/tmp/a.txt"];
  assert.equal(
    store.save("tb1::t1", {
      text: "Draft for chat A",
      attachedFiles: attachmentsA,
      selectedRange: { start: 5, end: 9 },
    }),
    true,
  );
  // Mutating original array must not mutate stored snapshot
  attachmentsA.push("/tmp/mutated.txt");

  // Switching to chat B starts empty and stores its own draft independently
  assert.deepEqual(store.get("tb2::t2"), {
    text: "",
    attachedFiles: [],
    selectedRange: { start: 0, end: 0 },
  });
  store.save("tb2::t2", {
    text: "   ",
    attachedFiles: [],
    selectedRange: { start: 1, end: 3 },
  });

  // Returning to chat A restores exact draft without leakage from chat B
  const restoredA = store.get("tb1::t1");
  assert.deepEqual(restoredA, {
    text: "Draft for chat A",
    attachedFiles: ["/tmp/a.txt"],
    selectedRange: { start: 5, end: 9 },
  });
  restoredA.attachedFiles.push("/tmp/mutated-after-get.txt");
  assert.deepEqual(store.get("tb1::t1").attachedFiles, ["/tmp/a.txt"]);

  // Whitespace-only draft in chat B stays preserved
  assert.equal(store.get("tb2::t2").text, "   ");

  // Saving empty text + empty attachments removes entry cleanly
  assert.equal(store.save("tb2::t2", { text: "", attachedFiles: [] }), false);
  assert.equal(store.has("tb2::t2"), false);
  assert.equal(store.size(), 1);

  // LRU eviction keeps recently accessed entries over oldest stale entries
  store.save("tb2::t2", { text: "B" });
  store.get("tb1::t1"); // refresh tb1::t1 recency so tb2::t2 is oldest
  store.save("tb3::t3", { text: "C" });
  assert.equal(store.size(), 2);
  assert.equal(store.has("tb1::t1"), true);
  assert.equal(store.has("tb3::t3"), true);
  assert.equal(store.has("tb2::t2"), false);

  // delete() removes sent draft without affecting sibling chats
  assert.equal(store.delete("tb1::t1"), true);
  assert.equal(store.has("tb1::t1"), false);
  assert.equal(store.get("tb3::t3").text, "C");

  store.clear();
  assert.equal(store.size(), 0);
});

test("regression: mods/agent-chat/main.js isolates composer drafts per chat without synchronous render set_value", () => {
  const src = fs.readFileSync(path.resolve("mods/agent-chat/main.js"), "utf8");
  for (const needle of [
    "this.draftStore = createChatDraftStore();",
    "this.composerDraftKey = null;",
    "this.restoringComposer = false;",
    "setComposerValueSilently(",
    "saveCurrentComposerDraft()",
    "restoreComposerDraft(",
    "this.restoreComposerDraft(this.activeAgentKey);",
  ]) {
    assert.equal(src.includes(needle), true, `expected ${needle} in mods/agent-chat/main.js`);
  }

  const switchIdx = src.indexOf("scheduleAgentSwitch(");
  const timerIdx = src.indexOf("this.pendingSwitchTask = cx.timer.after(0", switchIdx);
  assert.ok(switchIdx !== -1 && timerIdx > switchIdx);
  const syncSwitchBody = src.slice(switchIdx, timerIdx);
  assert.equal(syncSwitchBody.includes("set_value"), false);
  assert.equal(syncSwitchBody.includes("setComposerValueSilently"), false);
  assert.equal(syncSwitchBody.includes("restoreComposerDraft"), false);
});

// ---------------------------------------------------------------------------
// Multi-Agent Model Discovery, Default Resolution, & Dropdown Formatting
// ---------------------------------------------------------------------------

test("detectModelProviderKind identifies all providers while keeping detectAgentKind unchanged", () => {
  assert.equal(detectModelProviderKind({ app: "claude-code" }), "claude");
  assert.equal(detectModelProviderKind({ app: "agy" }), "agy");
  assert.equal(detectModelProviderKind({ program: { name: "Antigravity CLI" } }), "agy");
  assert.equal(detectModelProviderKind({ app: "codex" }), "codex");
  assert.equal(detectModelProviderKind({ program: { key: "opencode" } }), "opencode");
  assert.equal(detectModelProviderKind({ app: "gemini" }), "gemini");
  assert.equal(detectModelProviderKind({ app: "pi" }), "pi");
  assert.equal(detectModelProviderKind({ app: "api-bot" }), "other");
  assert.equal(detectAgentKind({ app: "codex" }), "other");
});

test("decodeBase64Utf8 and parseClaudeModelCatalog parse full 13-model catalog and global default", () => {
  const doc = {
    version: 3901,
    surfaces: {
      cc: {
        model_selector_state: [{ id: "cc", model: "claude-opus-5-5" }],
        model_selector_config: [
          {
            id: "cc",
            models: [
              { id: "claude-opus-5-5", name: "Opus 5.5", short_name: "Opus", section: "main", description: "Complex work" },
              { id: "claude-sonnet-5-5", name: "Sonnet 5.5", short_name: "Sonnet", section: "main", description: "Fast" },
              { id: "claude-opus-5", name: "Opus 5", short_name: "Opus", section: "overflow" },
              { id: "claude-haiku-4-5-20251001", name: "Haiku 4.5", short_name: "Haiku", section: "overflow" },
            ],
          },
        ],
      },
    },
  };
  const b64 = Buffer.from(JSON.stringify(doc), "utf8").toString("base64");
  assert.equal(decodeBase64Utf8(b64), JSON.stringify(doc));

  const parsed = parseClaudeModelCatalog(JSON.stringify({ fetchedAt: 123456, documentBytes: b64 }));
  assert.equal(parsed.defaultModel, "claude-opus-5-5");
  assert.equal(parsed.version, 3901);
  assert.equal(parsed.fetchedAt, 123456);
  assert.equal(parsed.models.length, 4);
  assert.equal(parsed.models[0].section, "Recommended");
  assert.equal(parsed.models[2].section, "More models");
  assert.equal(parsed.models[3].label, "Haiku 4.5");

  assert.deepEqual(parseClaudeModelCatalog("{bad json"), { models: [], defaultModel: "", fetchedAt: 0, version: 0 });
  assert.deepEqual(
    parseClaudeAdditionalModels({ additionalModelOptionsCache: ["custom-claude-1", { id: "custom-2", name: "Custom 2" }] }),
    [
      { id: "custom-claude-1", label: "custom-claude-1", desc: "custom-claude-1", section: "Custom" },
      { id: "custom-2", label: "Custom 2", desc: "custom-2", section: "Custom" },
    ],
  );
});

test("multi-provider parsers handle opencode, pi, codex TOML, and codex models cache", () => {
  const oc = parseOpenCodeModelsOutput("Warning: ignored\nanthropic/claude-opus-5-5\nopencode-go/glm-5.1\n");
  assert.deepEqual(oc, [
    { id: "anthropic/claude-opus-5-5", label: "claude-opus-5-5", desc: "anthropic/claude-opus-5-5", section: "anthropic" },
    { id: "opencode-go/glm-5.1", label: "glm-5.1", desc: "opencode-go/glm-5.1", section: "opencode-go" },
  ]);

  const piModels = parsePiModelsOutput(
    "Warning: No models available.\nprovider  model\nanthropic  claude-sonnet-5-5  200k\nopenai\tgpt-5.4\tFlagship\nopenai/gpt-5.4\n",
  );
  assert.deepEqual(piModels, [
    { id: "anthropic/claude-sonnet-5-5", label: "claude-sonnet-5-5", desc: "200k", section: "anthropic" },
    { id: "openai/gpt-5.4", label: "gpt-5.4", desc: "Flagship", section: "openai" },
  ]);

  const toml = [
    '# top comment',
    'model = "gpt-5.4" # inline comment',
    '[features]',
    'model = "ignored-in-section"',
  ].join("\n");
  assert.equal(parseTomlStringValue(toml, "model"), "gpt-5.4");
  assert.equal(parseTomlStringValue("[features]\nmodel = 'gpt-5'\n", "model"), "");

  assert.deepEqual(
    parseCodexModelsCache({
      models: [
        { slug: "gpt-5.4", display_name: "GPT-5.4", description: "Flagship" },
        { slug: "hidden-m", supported_in_api: false },
      ],
    }),
    [{ id: "gpt-5.4", label: "GPT-5.4", desc: "Flagship", section: "Recommended" }],
  );
});

test("findMatchingCatalogModel avoids substring collisions and extractModelFromTerminalLines scans bottom-up", () => {
  const catalog = [
    { id: "claude-opus-5-5", label: "Opus 5.5", shortName: "Opus", section: "Recommended" },
    { id: "claude-sonnet-5-5", label: "Sonnet 5.5", shortName: "Sonnet", section: "Recommended" },
    { id: "claude-opus-5", label: "Opus 5", shortName: "Opus", section: "More models" },
    { id: "claude-opus-4-6", label: "Opus 4.6", shortName: "Opus", section: "More models" },
    { id: "gemini-pro-orchestrator-neon", label: "Orchestrator (Neon)", section: "Recommended" },
  ];

  // Exact match wins; never collides claude-opus-5-5 with claude-opus-5
  assert.equal(findMatchingCatalogModel("claude-opus-5-5", catalog)?.id, "claude-opus-5-5");
  assert.equal(findMatchingCatalogModel("claude-opus-5", catalog)?.id, "claude-opus-5");
  assert.equal(findMatchingCatalogModel("Orchestrator (Neon)", catalog)?.id, "gemini-pro-orchestrator-neon");
  assert.equal(findMatchingCatalogModel("default", catalog, { defaultModelId: "claude-sonnet-5-5" })?.id, "claude-sonnet-5-5");
  assert.equal(findMatchingCatalogModel("sonnet", catalog)?.id, "claude-sonnet-5-5");
  assert.equal(findMatchingCatalogModel("claude-opus-4-6-20260101", catalog)?.id, "claude-opus-4-6");

  // Terminal extraction picks newest confirmation over older startup banner
  const lines = [
    "  Opus 5.5 · Claude Max",
    "  > /model claude-sonnet-5-5",
    "  Set model to Sonnet 5.5 (claude-sonnet-5-5)",
  ];
  assert.equal(extractModelFromTerminalLines(lines, "claude", catalog), "claude-sonnet-5-5");
  assert.equal(extractModelFromTerminalLines(["  │ Orchestrator (Neon) │"], "agy", catalog), "gemini-pro-orchestrator-neon");
  assert.equal(extractModelFromTerminalLines(["  model: gpt-5.4"], "codex", []), "gpt-5.4");

  // Echoed prompt lines and model-error lines never override actual active banner model
  const rejectedScreen = [
    "  Claude Code v2.1.337",
    "  Opus 5.5 · API Usage Billing",
    "❯ /model claude-sonnet-5-5",
    "  ⎿  Unable to validate model: OAuth refresh token is no longer valid; run /login to re-authenticate",
  ];
  assert.equal(extractModelFromTerminalLines(rejectedScreen, "claude", catalog), "claude-opus-5-5");
  assert.equal(
    extractModelFromTerminalLines(
      [
        "  Opus 5.5 · API Usage Billing",
        '❯ <hc from="t2n">/model claude-sonnet-5-5</hc>',
        "  Login expired · Please run /login",
      ],
      "claude",
      catalog,
    ),
    "claude-opus-5-5",
  );
  assert.equal(
    extractModelFromTerminalLines(
      [
        "  Opus 5.5 · API Usage Billing",
        "❯ /model claude-sonnet-5-5",
        "  ⎿  Set model to Sonnet 5.5 (claude-sonnet-5-5)",
      ],
      "claude",
      catalog,
    ),
    "claude-sonnet-5-5",
  );

  // Explicit rejection detector identifies `/model` errors and clears on confirmation
  assert.equal(
    detectModelSwitchRejection(rejectedScreen),
    "Unable to validate model: OAuth refresh token is no longer valid; run /login to re-authenticate",
  );
  assert.equal(
    detectModelSwitchRejection([
      "❯ /model claude-sonnet-5-5",
      "  ⎿  Set model to Sonnet 5.5 (claude-sonnet-5-5)",
    ]),
    "",
  );
  assert.equal(detectModelSwitchRejection(["  Claude Code v2.1.337", "  Opus 5.5 · API Usage Billing"]), "");
});

test("resolveActiveModelState and buildModelDropdownEntries isolate pre-interaction selection, default display, and sections", () => {
  const catalog = mergeModelCatalog(
    [
      { id: "claude-opus-5-5", label: "Opus 5.5", desc: "Complex work", section: "Recommended" },
      { id: "claude-sonnet-5-5", label: "Sonnet 5.5", desc: "Efficient", section: "Recommended" },
      { id: "claude-opus-5", label: "Opus 5", desc: "claude-opus-5", section: "More models" },
    ],
    getModelPresetsForAgent("claude"),
    { defaultModelId: "claude-opus-5-5" },
  );

  // Brand new chat shows configured default
  const initial = resolveActiveModelState({ defaultModel: "claude-opus-5-5", catalogModels: catalog });
  assert.equal(initial.id, "claude-opus-5-5");
  assert.equal(initial.displayLabel, "Opus 5.5");
  assert.equal(initial.source, "default");

  // Pre-interaction selection overrides default immediately
  const overridden = resolveActiveModelState({
    override: { id: "claude-sonnet-5-5", label: "Sonnet 5.5", assistantTurnsAtSelection: 0 },
    defaultModel: "claude-opus-5-5",
    catalogModels: catalog,
  });
  assert.equal(overridden.id, "claude-sonnet-5-5");
  assert.equal(overridden.displayLabel, "Sonnet 5.5");
  assert.equal(overridden.source, "selected");

  // Once a newer assistant turn arrives in transcript, transcript wins
  const postTurn = resolveActiveModelState({
    override: { id: "claude-sonnet-5-5", label: "Sonnet 5.5", assistantTurnsAtSelection: 0 },
    transcriptModel: "claude-opus-5-5",
    assistantTurns: 1,
    defaultModel: "claude-opus-5-5",
    catalogModels: catalog,
  });
  assert.equal(postTurn.id, "claude-opus-5-5");
  assert.equal(postTurn.source, "transcript");

  // Dropdown highlights ONLY exact active model (no claude-opus-5 collision) + section headers
  const entries = buildModelDropdownEntries(catalog, {
    activeModelId: "claude-opus-5-5",
    defaultModelId: "claude-opus-5-5",
  });
  assert.deepEqual(
    entries.map((e) => ({ type: e.type, id: e.id, isActive: e.isActive, isDefault: e.isDefault })),
    [
      { type: "section", id: "sec-recommended", isActive: undefined, isDefault: undefined },
      { type: "model", id: "claude-opus-5-5", isActive: true, isDefault: true },
      { type: "model", id: "claude-sonnet-5-5", isActive: false, isDefault: false },
      { type: "section", id: "sec-more-models", isActive: undefined, isDefault: undefined },
      { type: "model", id: "claude-opus-5", isActive: false, isDefault: false },
    ],
  );

  // Filter matches multi-token query cleanly
  const filtered = buildModelDropdownEntries(catalog, {
    query: "opus 5-5",
    activeModelId: "claude-opus-5-5",
    defaultModelId: "claude-opus-5-5",
  });
  assert.deepEqual(
    filtered.map((e) => e.id),
    ["claude-opus-5-5"],
  );

  assert.equal(buildModelSwitchCommand("claude", "claude-sonnet-5-5"), "/model claude-sonnet-5-5");
  assert.equal(buildModelSwitchCommand("claude", "   "), "");
});

test("unwrapPastedContentTags removes pasted wrapper envelopes across chat, agy, and titles while preserving code contexts", () => {
  // Exact screenshot pattern: typed prefix / raw block wrapped in <pasted_content id="2858">...</pasted_content id="2858">
  const screenshotPayload = [
    '<pasted_content id="2858">',
    "Estos son los resultados de las queries",
    "p2p_transaction_id type trx_type comment platform device",
    "14244716 PAGO_1_1 NATIONAL Virtual:CCA:0012|086019049777|261208|",
    "total_p2p cuentas_destino primero ultimo",
    "30055 3017 2026-11-01T00:04:56 2026-12-15T18:40:54",
    '</pasted_content id="2858">',
  ].join("\n");
  assert.equal(
    unwrapPastedContentTags(screenshotPayload),
    [
      "Estos son los resultados de las queries",
      "p2p_transaction_id type trx_type comment platform device",
      "14244716 PAGO_1_1 NATIONAL Virtual:CCA:0012|086019049777|261208|",
      "total_p2p cuentas_destino primero ultimo",
      "30055 3017 2026-11-01T00:04:56 2026-12-15T18:40:54",
    ].join("\n"),
  );

  // Mixed typed prefix + multiple pasted blocks + suffix + inline tag + standard closing tag + kebab-case
  const mixed = [
    "Por favor revisa esto:",
    '<pasted_content id="1">',
    "SELECT * FROM foo;",
    '</pasted_content id="1">',
    'Y compara <pasted_content id="9">foo bar</pasted_content id="9"> con:',
    "<pasted-content>",
    "SELECT * FROM bar;",
    "</pasted-content>",
    "Gracias",
  ].join("\n");
  assert.equal(
    unwrapPastedContentTags(mixed),
    [
      "Por favor revisa esto:",
      "SELECT * FROM foo;",
      "Y compara foo bar con:",
      "SELECT * FROM bar;",
      "Gracias",
    ].join("\n"),
  );

  // Opening with id + closing without id falls back cleanly; spoofed closer inside matching id block does not close early
  assert.equal(
    unwrapPastedContentTags('<pasted_content id="42">\nhi\n</pasted_content>'),
    "hi",
  );
  assert.equal(
    unwrapPastedContentTags('<pasted_content id="2858">\nline 1\nfake </pasted_content>\nline 2\n</pasted_content id="2858">'),
    "line 1\nfake </pasted_content>\nline 2",
  );

  // Unclosed tag and external fenced/inline code blocks stay untouched; code fence INSIDE a paste block is preserved
  const unclosed = '<pasted_content id="1">\nunclosed body';
  assert.equal(unwrapPastedContentTags(unclosed), unclosed);

  const fencedOuter = "```xml\n<pasted_content id=\"1\">\nhi\n</pasted_content id=\"1\">\n```";
  assert.equal(unwrapPastedContentTags(fencedOuter), fencedOuter);

  const inlineTickOuter = 'Example `<pasted_content id="1">hi</pasted_content id="1">` here';
  assert.equal(unwrapPastedContentTags(inlineTickOuter), inlineTickOuter);

  const fencedInner = '<pasted_content id="2">\n```sql\nSELECT 1;\n```\n</pasted_content id="2">';
  assert.equal(unwrapPastedContentTags(fencedInner), "```sql\nSELECT 1;\n```");

  // Transcript parser & prompt head extractor unwrap cleanly
  const state = createParserState("claude");
  feedTranscriptChunk(
    state,
    JSON.stringify({
      type: "user",
      uuid: "u-paste-1",
      timestamp: "2026-12-15T18:40:54Z",
      message: {
        role: "user",
        content: `Analiza estas filas:\n${screenshotPayload}`,
      },
    }) + "\n",
  );
  assert.equal(state.items.length, 1);
  assert.equal(state.items[0].kind, "user");
  assert.equal(state.items[0].text.includes("pasted_content"), false);
  assert.match(state.items[0].text, /^Analiza estas filas:\nEstos son los resultados de las queries/);

  const parsedUser = parseClaudeUserText(screenshotPayload);
  assert.equal(parsedUser.length, 1);
  assert.equal(parsedUser[0].text.startsWith("Estos son los resultados de las queries"), true);
  assert.equal(parsedUser[0].text.includes("pasted_content"), false);

  assert.equal(
    extractAgyUserRequest(`<ADDITIONAL_METADATA>x</ADDITIONAL_METADATA>\n<USER_REQUEST>\n${screenshotPayload}\n</USER_REQUEST>`),
    [
      "Estos son los resultados de las queries",
      "p2p_transaction_id type trx_type comment platform device",
      "14244716 PAGO_1_1 NATIONAL Virtual:CCA:0012|086019049777|261208|",
      "total_p2p cuentas_destino primero ultimo",
      "30055 3017 2026-11-01T00:04:56 2026-12-15T18:40:54",
    ].join("\n"),
  );

  const jsonlHead = JSON.stringify({
    type: "user",
    uuid: "u-head-1",
    message: { role: "user", content: screenshotPayload },
  });
  const title = extractFirstPromptFromTranscriptHead(jsonlHead, 72);
  assert.equal(title.includes("pasted_content"), false);
  assert.equal(title.startsWith("Estos son los resultados de las queries"), true);
});

test("planTranscriptRead plans noop, full, bounded tail, incremental delta, and truncation resets cleanly", () => {
  assert.equal(MAX_TRANSCRIPT_READ_BYTES, 2 * 1024 * 1024);
  assert.equal(MAX_FULL_READ_FALLBACK_BYTES, 8 * 1024 * 1024);

  // Empty file
  assert.deepEqual(
    planTranscriptRead({ fileSize: 0, prevByteOffset: 0, hasState: false, maxTailBytes: 1000 }),
    { mode: "noop", startByte: 0, length: 0, resetState: false, dropLeadingPartial: false },
  );
  // Truncated to 0 with prior state -> reset
  assert.deepEqual(
    planTranscriptRead({ fileSize: 0, prevByteOffset: 500, hasState: true, maxTailBytes: 1000 }),
    { mode: "noop", startByte: 0, length: 0, resetState: true, dropLeadingPartial: false },
  );
  // Unchanged offset
  assert.deepEqual(
    planTranscriptRead({ fileSize: 500, prevByteOffset: 500, hasState: true, maxTailBytes: 1000 }),
    { mode: "noop", startByte: 500, length: 0, resetState: false, dropLeadingPartial: false },
  );
  // Small file <= cap
  assert.deepEqual(
    planTranscriptRead({ fileSize: 500, prevByteOffset: 0, hasState: false, maxTailBytes: 1000 }),
    { mode: "full", startByte: 0, length: 500, resetState: true, dropLeadingPartial: false },
  );
  // First load of multi-MB file -> bounded tail with dropLeadingPartial
  assert.deepEqual(
    planTranscriptRead({ fileSize: 5000, prevByteOffset: 0, hasState: false, maxTailBytes: 1000 }),
    { mode: "tail", startByte: 4000, length: 1000, resetState: true, dropLeadingPartial: true },
  );
  // Incremental growth within cap -> delta only
  assert.deepEqual(
    planTranscriptRead({ fileSize: 5250, prevByteOffset: 5000, hasState: true, maxTailBytes: 1000 }),
    { mode: "delta", startByte: 5000, length: 250, resetState: false, dropLeadingPartial: false },
  );
  // Huge jump > cap -> reset & re-tail
  assert.deepEqual(
    planTranscriptRead({ fileSize: 8000, prevByteOffset: 5000, hasState: true, maxTailBytes: 1000 }),
    { mode: "tail", startByte: 7000, length: 1000, resetState: true, dropLeadingPartial: true },
  );
  // Shrunk large file -> reset & re-tail
  assert.deepEqual(
    planTranscriptRead({ fileSize: 3000, prevByteOffset: 5000, hasState: true, maxTailBytes: 1000 }),
    { mode: "tail", startByte: 2000, length: 1000, resetState: true, dropLeadingPartial: true },
  );
});

test("feedTranscriptChunk skips >1MB oversized JSONL lines across chunks, handles CRLF, and prunes state", () => {
  const state = createParserState("claude");
  const validBefore = JSON.stringify({
    type: "user",
    uuid: "u-ok-1",
    message: { role: "user", content: "before oversized\r\nline" },
  });
  const halfMega = "x".repeat(Math.floor(MAX_TRANSCRIPT_LINE_CHARS * 0.6));
  const secondHalf = "y".repeat(Math.floor(MAX_TRANSCRIPT_LINE_CHARS * 0.6));
  const oversizedHead = `{"type":"assistant","uuid":"huge","text":"${halfMega}`;
  const oversizedTail = `${secondHalf}"}\r\n`;
  const validAfter = JSON.stringify({
    type: "assistant",
    uuid: "a-ok-1",
    message: { role: "assistant", content: [{ type: "text", text: "recovered cleanly" }] },
  }) + "\r\n";

  feedTranscriptChunk(state, `${validBefore}\r\n${oversizedHead}`);
  assert.equal(state.skippingOversizedLine, false);
  assert.equal(state.items.length, 1);

  // Additional huge middle chunk crosses MAX_PARTIAL_LINE_CHARS -> drops partialLine & enters skip mode
  feedTranscriptChunk(state, halfMega);
  assert.equal(state.skippingOversizedLine, true);
  assert.equal(state.partialLine, "");

  // End of oversized line + valid next JSONL line
  feedTranscriptChunk(state, `${oversizedTail}${validAfter}`);
  assert.equal(state.skippingOversizedLine, false);
  assert.equal(state.items.length, 2);
  assert.equal(state.items[0].text, "before oversized\nline");
  assert.equal(state.items[1].markdown, "recovered cleanly");

  // Single-chunk line strictly larger than MAX_TRANSCRIPT_LINE_CHARS is skipped without breaking following line
  const singleChunkOver = `{"type":"user","text":"${"z".repeat(MAX_TRANSCRIPT_LINE_CHARS + 32)}"}\n` +
    JSON.stringify({ type: "user", uuid: "u-ok-2", message: { role: "user", content: "after single over" } }) + "\n";
  feedTranscriptChunk(state, singleChunkOver);
  assert.equal(state.items.length, 3);
  assert.equal(state.items[2].text, "after single over");

  // pruneParserState evicts older items when exceeding MAX_TRANSCRIPT_ITEMS + 100 and cleans openTools/agy maps
  assert.equal(MAX_PARTIAL_LINE_CHARS, 1_048_576);
  assert.equal(MAX_TRANSCRIPT_ITEMS, 600);
  const bigState = createParserState("antigravity");
  for (let i = 0; i < 710; i += 1) {
    const item = { id: `it-${i}`, kind: "tool", text: `item ${i}` };
    bigState.items.push(item);
    bigState.openTools.set(`call-${i}`, item);
    bigState.agy.slotOf.set(`call-${i}`, i);
    bigState.agy.slot.set(i, item);
  }
  pruneParserState(bigState);
  assert.equal(bigState.items.length, MAX_TRANSCRIPT_ITEMS);
  assert.equal(bigState.items[0].id, "it-110");
  assert.equal(bigState.openTools.has("call-0"), false);
  assert.equal(bigState.openTools.has("call-709"), true);
  assert.equal(bigState.agy.slot.has(0), false);
});

test("buildWindowsTailReadScript uses FileShare.ReadWrite, UTF-8 encoding, and escapes quotes", () => {
  const script = buildWindowsTailReadScript("C:\\Dev\\user's repo\\sess.jsonl", 4096, 2048);
  assert.match(script, /OutputEncoding = \[System\.Text\.Encoding\]::UTF8/);
  assert.match(script, /FileShare\]::ReadWrite/);
  assert.match(script, /'C:\\Dev\\user''s repo\\sess\.jsonl'/);
  assert.match(script, /\[int64\]4096/);
  assert.match(script, /\[int64\]2048/);
});

test("computePasteCaretTarget advances stuck caret to end of pasted text without breaking typing or deletions", () => {
  // 1. Paste into empty composer (stuck at 0)
  assert.deepEqual(
    computePasteCaretTarget({
      prevText: "",
      nextText: "pasted text",
      selectedRange: { start: 0, end: 0 },
      prevCaret: 0,
    }),
    { targetOffset: 11, stuckOffset: 0 },
  );

  // 2. Paste at end of existing text (stuck at 5)
  assert.deepEqual(
    computePasteCaretTarget({
      prevText: "Hola ",
      nextText: "Hola mundo",
      selectedRange: { start: 5, end: 5 },
      prevCaret: 5,
    }),
    { targetOffset: 10, stuckOffset: 5 },
  );

  // 3. Paste in the middle of existing text (stuck at insertion point 5)
  assert.deepEqual(
    computePasteCaretTarget({
      prevText: "Hola mundo",
      nextText: "Hola buen mundo",
      selectedRange: { start: 5, end: 5 },
      prevCaret: 5,
    }),
    { targetOffset: 10, stuckOffset: 5 },
  );

  // 4. Multi-line paste
  assert.deepEqual(
    computePasteCaretTarget({
      prevText: "Query:\n",
      nextText: "Query:\nSELECT 1;\nSELECT 2;",
      selectedRange: { start: 7, end: 7 },
      prevCaret: 7,
    }),
    { targetOffset: 26, stuckOffset: 7 },
  );

  // 5. Replacement paste shorter than replaced selection ("Hola mundo grande" -> "Hola sol")
  assert.deepEqual(
    computePasteCaretTarget({
      prevText: "Hola mundo grande",
      nextText: "Hola sol",
      selectedRange: { start: 5, end: 5 },
      prevCaret: 5,
    }),
    { targetOffset: 8, stuckOffset: 5 },
  );

  // 6. Repeated identical multi-char paste ("foo|" -> "foofoo", stuck at 3 with prevCaret 3)
  assert.deepEqual(
    computePasteCaretTarget({
      prevText: "foo",
      nextText: "foofoo",
      selectedRange: { start: 3, end: 3 },
      prevCaret: 3,
    }),
    { targetOffset: 6, stuckOffset: 3 },
  );

  // 7. Single-char paste via explicit paste shortcut even when identical to previous char ("a" -> "aa")
  assert.deepEqual(
    computePasteCaretTarget({
      prevText: "a",
      nextText: "aa",
      selectedRange: { start: 1, end: 1 },
      prevCaret: 1,
      isPasteShortcut: true,
    }),
    { targetOffset: 2, stuckOffset: 1 },
  );

  // Non-interference checks:
  // Normal typing ("a" inserted after first "a" inside "aa" -> "aa|a", caret at 2, prevCaret was 1)
  assert.equal(
    computePasteCaretTarget({
      prevText: "aa",
      nextText: "aaa",
      selectedRange: { start: 2, end: 2 },
      prevCaret: 1,
    }),
    null,
  );
  // Caret already at end of pasted text
  assert.equal(
    computePasteCaretTarget({
      prevText: "Hola ",
      nextText: "Hola mundo",
      selectedRange: { start: 10, end: 10 },
      prevCaret: 5,
    }),
    null,
  );
  // Backspace / Delete
  assert.equal(
    computePasteCaretTarget({
      prevText: "Hola mundo",
      nextText: "Hola ",
      selectedRange: { start: 5, end: 5 },
      prevCaret: 10,
    }),
    null,
  );
  // Undo/Redo shortcut
  assert.equal(
    computePasteCaretTarget({
      prevText: "",
      nextText: "Hola mundo",
      selectedRange: { start: 0, end: 0 },
      prevCaret: 0,
      isUndoRedo: true,
    }),
    null,
  );
  // Non-collapsed selection
  assert.equal(
    computePasteCaretTarget({
      prevText: "",
      nextText: "Hola mundo",
      selectedRange: { start: 0, end: 10 },
      prevCaret: 0,
    }),
    null,
  );
});

test("createOptimisticUserMessage and reconcileOptimisticMessages display sent prompts immediately and reconcile 1-to-1", () => {
  assert.equal(createOptimisticUserMessage({ text: "   " }), null);

  const m1 = createOptimisticUserMessage({
    text: '<pasted_content id="7">\nRevisa este SQL\n</pasted_content id="7">',
    chatKey: "tb-a::t1",
    baseItemCount: 2,
    baseUserCount: 1,
    now: 10_000,
    seq: 1,
  });
  assert.equal(m1.kind, "user");
  assert.equal(m1.text, "Revisa este SQL");
  assert.equal(m1.optimistic, true);

  // Unrelated assistant reply from previous turn does not prematurely drop pending user message
  const baseWithAssistant = [
    { id: "u-0", kind: "user", text: "Anterior" },
    { id: "a-0", kind: "assistant", markdown: "Resp anterior" },
    { id: "a-1", kind: "assistant", markdown: "Streaming previo" },
  ];
  const rKeep = reconcileOptimisticMessages(baseWithAssistant, [m1], { now: 11_000 });
  assert.equal(rKeep.remaining.length, 1);
  assert.deepEqual(rKeep.reconciledRealIds, []);

  // Once matching real user message arrives in JSONL, reconcile cleanly and return its id
  const withReal = [
    ...baseWithAssistant,
    { id: "u-1", kind: "user", text: "Revisa este SQL" },
  ];
  const rDone = reconcileOptimisticMessages(withReal, [m1], { now: 11_200 });
  assert.deepEqual(rDone.remaining, []);
  assert.deepEqual(rDone.reconciledRealIds, ["u-1"]);

  // Duplicate identical sends ("ok" twice) reconcile 1-to-1 without dropping the second pending send
  const ok1 = createOptimisticUserMessage({ text: "ok", chatKey: "tb-a::t1", baseItemCount: 0, baseUserCount: 0, now: 20_000, seq: 2 });
  const ok2 = createOptimisticUserMessage({ text: "ok", chatKey: "tb-a::t1", baseItemCount: 0, baseUserCount: 0, now: 20_100, seq: 3 });
  const rOne = reconcileOptimisticMessages([{ id: "u-ok-1", kind: "user", text: "ok" }], [ok1, ok2], { now: 20_500 });
  assert.equal(rOne.remaining.length, 1);
  assert.equal(rOne.remaining[0].id, ok2.id);
  assert.deepEqual(rOne.reconciledRealIds, ["u-ok-1"]);

  const rTwo = reconcileOptimisticMessages(
    [
      { id: "u-ok-1", kind: "user", text: "ok" },
      { id: "u-ok-2", kind: "user", text: "ok" },
    ],
    [ok1, ok2],
    { now: 20_900 },
  );
  assert.deepEqual(rTwo.remaining, []);
  assert.deepEqual(rTwo.reconciledRealIds, ["u-ok-1", "u-ok-2"]);

  // Non-JSONL fallback terminal text reconciles when prompt appears in terminal scrollback
  const termMsg = createOptimisticUserMessage({ text: "Explicame este modulo", chatKey: "tb-a::t9", baseItemCount: 0, baseUserCount: 0, now: 30_000, seq: 4 });
  const rTerm = reconcileOptimisticMessages([], [termMsg], {
    now: 30_500,
    fallbackText: "> Explicame este modulo\nAnalizando...",
  });
  assert.deepEqual(rTerm.remaining, []);

  // Expired pending messages beyond TTL are dropped cleanly
  const rExpired = reconcileOptimisticMessages([], [termMsg], { now: 90_000, ttlMs: 45_000 });
  assert.deepEqual(rExpired.remaining, []);
});

test("computeTextShimmerColors sweeps left-to-right and describeWorkingActivity surfaces live action and elapsed duration", () => {
  // Shimmer peak moves monotonically left -> middle -> right across "Working"
  const early = computeTextShimmerColors("Working", { now: 250, cycleMs: 1500, baseColor: "#7D7D76", highlightColor: "#F3F3EE" });
  const mid = computeTextShimmerColors("Working", { now: 580, cycleMs: 1500, baseColor: "#7D7D76", highlightColor: "#F3F3EE" });
  const late = computeTextShimmerColors("Working", { now: 900, cycleMs: 1500, baseColor: "#7D7D76", highlightColor: "#F3F3EE" });
  const rest = computeTextShimmerColors("Working", { now: 1350, cycleMs: 1500, baseColor: "#7D7D76", highlightColor: "#F3F3EE" });

  assert.equal(early.length, 7);
  const peakIdx = (arr) => arr.reduce((best, item, i) => (item.intensity > arr[best].intensity ? i : best), 0);
  assert.ok(peakIdx(early) < peakIdx(mid), "shimmer peak should advance from left toward middle");
  assert.ok(peakIdx(mid) < peakIdx(late), "shimmer peak should advance from middle toward right");
  assert.ok(rest.every((c) => c.intensity === 0 && c.color === "#7d7d76"), "shimmer should rest cleanly at baseColor between sweeps");

  // Elapsed formatting
  assert.equal(formatWorkingElapsed(0), "0s");
  assert.equal(formatWorkingElapsed(52), "52s");
  assert.equal(formatWorkingElapsed(72), "1m 12s");
  assert.equal(formatWorkingElapsed(120), "2m");
  assert.equal(formatWorkingElapsed(3660), "1h 1m");

  // Running tool actions
  assert.deepEqual(formatRunningToolAction({ toolName: "Read", filePath: "/repo/src/app.js" }), {
    action: "Reading app.js",
    detail: "",
  });
  assert.deepEqual(formatRunningToolAction({ toolName: "Bash", summary: "npm test" }), {
    action: "Running command",
    detail: "npm test",
  });
  assert.deepEqual(formatRunningToolAction({ toolName: "Grep", summary: 'Searched "auth"' }), {
    action: "Searching",
    detail: '"auth"',
  });

  // Thinking, Writing, Working, and ignoring stale agent.since when sending
  const thinking = describeWorkingActivity({
    agent: { app: "claude-code", status: "working", since: 100_000 },
    groupedItems: [
      { kind: "user", text: "Help" },
      { kind: "thinking", text: "Analyzing..." },
    ],
    now: 152_000,
  });
  assert.equal(thinking.shimmerText, "Thinking");
  assert.equal(thinking.elapsedText, "52s");

  const writing = describeWorkingActivity({
    agent: { app: "claude-code", status: "working", since: 100_000 },
    groupedItems: [
      { kind: "user", text: "Help" },
      { kind: "assistant", markdown: "Here is the answer" },
    ],
    now: 112_000,
  });
  assert.equal(writing.shimmerText, "Writing");
  assert.equal(writing.elapsedText, "12s");

  // While sending (agent still "done" with stale since from 10 minutes ago), use startedAt instead of stale agent.since
  const sendingAct = describeWorkingActivity({
    agent: { app: "claude-code", status: "done", since: 10_000 },
    sending: true,
    startedAt: 600_000,
    now: 602_000,
  });
  assert.equal(sendingAct.shimmerText, "Sending");
  assert.equal(sendingAct.elapsedSec, 2);
  assert.equal(sendingAct.elapsedText, "2s");
});

test("always-visible chat scrollbar metrics, prompt checkpoints, and hover popover geometry work cleanly", () => {
  // Non-scrollable content still returns a full-track always-visible thumb
  const shortMetrics = computeChatScrollbarMetrics({
    offsetY: 0,
    viewportHeight: 500,
    contentHeight: 320,
    trackHeight: 480,
  });
  assert.equal(shortMetrics.scrollable, false);
  assert.equal(shortMetrics.thumbTop, 0);
  assert.equal(shortMetrics.thumbHeight, 480);

  // Scrollable content computes proportional thumb height and top offset
  const longMetrics = computeChatScrollbarMetrics({
    offsetY: 750,
    viewportHeight: 500,
    contentHeight: 2000,
    trackHeight: 400,
  });
  assert.equal(longMetrics.scrollable, true);
  assert.equal(longMetrics.thumbHeight, 100);
  assert.equal(longMetrics.ratio, 0.5);
  assert.equal(longMetrics.thumbTop, 150);

  // Checkpoint extraction maps user prompts proportionally along the track and formats previews
  const rows = [
    { id: "u-1", kind: "user", text: "Primer prompt del usuario" },
    { id: "a-1", kind: "assistant", markdown: "Respuesta larga\n".repeat(40) },
    { id: "u-2", kind: "user", text: "Segundo prompt con varias lineas\nlinea 2\nlinea 3\nlinea 4\nlinea 5" },
    { id: "a-2", kind: "assistant", markdown: "Segunda respuesta\n".repeat(25) },
  ];
  const cps = computePromptCheckpoints(rows, { contentWidth: 740, trackHeight: 400 });
  assert.equal(cps.length, 2);
  assert.equal(cps[0].rowIndex, 0);
  assert.equal(cps[0].promptNumber, 1);
  assert.equal(cps[0].preview, "Primer prompt del usuario");
  assert.equal(cps[1].rowIndex, 2);
  assert.equal(cps[1].promptNumber, 2);
  assert.ok(cps[1].yPx > cps[0].yPx + 40, "second prompt checkpoint should sit further down the track");
  assert.ok(cps[1].preview.endsWith("…"));

  // formatCheckpointPreview unwraps pasted_content tags and truncates long prompts
  assert.equal(
    formatCheckpointPreview('<pasted_content id="1">\nSELECT * FROM p2p\n</pasted_content id="1">'),
    "SELECT * FROM p2p",
  );
  assert.equal(formatCheckpointPreview("a".repeat(300), 60).length, 60);

  // Popover vertical clamping never clips above top edge or below bottom edge
  assert.equal(computeCheckpointPopoverTop(10, 400, 108), 8);
  assert.equal(computeCheckpointPopoverTop(395, 400, 108), 284);
  assert.equal(computeCheckpointPopoverTop(200, 400, 108), 146);
});

test("shouldAutoFocusComposer only permits focus when chat is visible, active, has an agent, and no quick menu is open", () => {
  assert.equal(
    shouldAutoFocusComposer({
      closed: false,
      isChatVisible: true,
      hasAgent: true,
      windowState: { active: true, visible: true },
      isChecking: false,
      hasQuickMenu: false,
    }),
    true,
  );
  assert.equal(
    shouldAutoFocusComposer({ isChatVisible: true, hasAgent: true, windowState: null }),
    true,
  );
  assert.equal(
    shouldAutoFocusComposer({ closed: true, isChatVisible: true, hasAgent: true }),
    false,
  );
  assert.equal(
    shouldAutoFocusComposer({ isChatVisible: false, hasAgent: true }),
    false,
  );
  assert.equal(
    shouldAutoFocusComposer({ isChatVisible: true, hasAgent: false }),
    false,
  );
  assert.equal(
    shouldAutoFocusComposer({ isChatVisible: true, hasAgent: true, isChecking: true }),
    false,
  );
  assert.equal(
    shouldAutoFocusComposer({ isChatVisible: true, hasAgent: true, hasQuickMenu: true }),
    false,
  );
  assert.equal(
    shouldAutoFocusComposer({ isChatVisible: true, hasAgent: true, windowState: { active: false, visible: true } }),
    false,
  );
  assert.equal(
    shouldAutoFocusComposer({ isChatVisible: true, hasAgent: true, windowState: { active: true, visible: false } }),
    false,
  );
});

test("createChatTranscriptCache enforces LRU eviction and resolveEmptyViewportState suppresses premature ready flash", () => {
  const cache = createChatTranscriptCache({ maxEntries: 2 });
  cache.set("tb-a::t1", {
    sessionPath: "/tmp/a.jsonl",
    groupedItems: [{ id: "u-1", kind: "user", text: "A" }],
    seenRowIds: new Set(["u-1"]),
    hasLoadedInitialRows: true,
  });
  cache.set("tb-b::t2", {
    sessionPath: "/tmp/b.jsonl",
    groupedItems: [{ id: "u-2", kind: "user", text: "B" }],
    seenRowIds: new Set(["u-2"]),
    hasLoadedInitialRows: true,
  });
  assert.equal(cache.size(), 2);

  // Touch tb-a so tb-b becomes LRU
  const hitA = cache.get("tb-a::t1");
  assert.equal(hitA?.sessionPath, "/tmp/a.jsonl");
  assert.equal(hitA?.seenRowIds instanceof Set, true);
  assert.equal(hitA?.seenRowIds.has("u-1"), true);

  cache.set("tb-c::t3", {
    sessionPath: "/tmp/c.jsonl",
    groupedItems: [{ id: "u-3", kind: "user", text: "C" }],
  });
  assert.equal(cache.size(), 2);
  assert.equal(cache.has("tb-b::t2"), false, "least recently used chat must be evicted");
  assert.equal(cache.has("tb-a::t1"), true);
  assert.equal(cache.has("tb-c::t3"), true);

  assert.equal(resolveEmptyViewportState({ visibleRowCount: 3, loadingTranscript: true }), "messages");
  assert.equal(
    resolveEmptyViewportState({ visibleRowCount: 0, loadingTranscript: true, loadingStartedAt: 1000, now: 1050, slowLoadingDelayMs: 150 }),
    "loading_clean",
  );
  assert.equal(
    resolveEmptyViewportState({ visibleRowCount: 0, loadingTranscript: true, loadingStartedAt: 1000, now: 1180, slowLoadingDelayMs: 150 }),
    "loading_indicator",
  );
  assert.equal(
    resolveEmptyViewportState({ visibleRowCount: 0, loadingTranscript: false, loadingStartedAt: 0, now: 1180 }),
    "ready",
  );
});

test("Ctrl+T chat/terminal toggle command parser and keys.json / install.sh registration", () => {
  assert.equal(parseModCommandName("toggle"), "toggle");
  assert.equal(parseModCommandName("  AGENT-CHAT.TOGGLE  "), "agent-chat.toggle");
  assert.equal(parseModCommandName({ name: "agent-chat:toggle" }), "agent-chat:toggle");
  assert.equal(parseModCommandName({ command: "toggle" }), "toggle");
  assert.equal(parseModCommandName(null), "");

  assert.equal(isToggleChatViewCommand("toggle"), true);
  assert.equal(isToggleChatViewCommand("agent-chat.toggle"), true);
  assert.equal(isToggleChatViewCommand("agent-chat:toggle"), true);
  assert.equal(isToggleChatViewCommand({ name: "toggle" }), true);
  assert.equal(isToggleChatViewCommand("focus"), false);
  assert.equal(isToggleChatViewCommand(""), false);

  const keysCfg = JSON.parse(fs.readFileSync(path.resolve("keys.json"), "utf8"));
  assert.equal(keysCfg.global["ctrl-t"], "goddard-tabs.toggle_chat");

  const installSh = fs.readFileSync(path.resolve("install.sh"), "utf8");
  assert.match(installSh, /setdefault\("ctrl-t",\s*"goddard-tabs\.toggle_chat"\)/);
});

test("reading-first scroll anchoring helpers handle GPUI negative offsets, zero metrics, top-anchor stability, and Latest pill", () => {
  // 1. Negative GPUI offset.y (`-scrollTop`) and positive scrollTop both work identically
  assert.equal(computeIsNearBottom({ x: 0, y: -1400 }, { height: 600 }, { height: 2000 }), true);
  assert.equal(computeIsNearBottom({ x: 0, y: -1380 }, { height: 600 }, { height: 2000 }), true);
  assert.equal(computeIsNearBottom({ x: 0, y: -900 }, { height: 600 }, { height: 2000 }), false);
  assert.equal(computeIsNearBottom({ x: 0, y: 0 }, { height: 600 }, { height: 2000 }), false);
  assert.equal(computeIsNearBottom({ x: 0, y: 1400 }, { height: 600 }, { height: 2000 }), true);
  // Content fits in viewport -> near bottom
  assert.equal(computeIsNearBottom({ x: 0, y: 0 }, { height: 600 }, { height: 420 }), true);
  // Unavailable layout metrics -> null (never falsely returns true!)
  assert.equal(computeIsNearBottom({ x: 0, y: 0 }, { height: 0 }, { height: 0 }), null);
  assert.equal(computeIsNearBottom(null, null, null), null);

  // 2. Top-anchor stability freezes sliceStart while streaming so top rows are never evicted
  assert.equal(computeStableVisibleWindowStart(70, 60, { prevSliceStart: null, preserveTopAnchor: false }), 10);
  assert.equal(computeStableVisibleWindowStart(75, 60, { prevSliceStart: 10, preserveTopAnchor: true }), 10);
  assert.equal(computeStableVisibleWindowStart(75, 60, { prevSliceStart: 10, preserveTopAnchor: false }), 15);
  assert.equal(computeStableVisibleWindowStart(50, 60, { prevSliceStart: 10, preserveTopAnchor: true }), 0);

  // 3. Streaming auto-scroll follows ONLY when at the very bottom; stays anchored whenever scrolled up
  assert.equal(shouldAutoScrollOnTranscriptUpdate({ hasCompletedInitialScroll: false }), true);
  assert.equal(shouldAutoScrollOnTranscriptUpdate({ hasCompletedInitialScroll: false, userScrolledUp: true }), false);
  assert.equal(shouldAutoScrollOnTranscriptUpdate({ hasCompletedInitialScroll: true, nearBottom: true, userScrolledUp: false }), true);
  assert.equal(shouldAutoScrollOnTranscriptUpdate({ hasCompletedInitialScroll: true, nearBottom: false, userScrolledUp: false }), false);
  assert.equal(shouldAutoScrollOnTranscriptUpdate({ hasCompletedInitialScroll: true, nearBottom: true, userScrolledUp: true }), false);
  assert.equal(shouldAutoScrollOnTranscriptUpdate({ hasCompletedInitialScroll: true, nearBottom: null, userScrolledUp: false }), false);
  assert.equal(shouldAutoScrollOnTranscriptUpdate({ hasCompletedInitialScroll: true, isExplicitScrollRequest: true, userScrolledUp: true }), true);

  // 4. Floating Latest pill visibility
  assert.equal(shouldShowJumpToLatest({ visibleRowCount: 0, userScrolledUp: true }), false);
  assert.equal(shouldShowJumpToLatest({ visibleRowCount: 5, userScrolledUp: false, hasUnreadBelow: false, nearBottom: true }), false);
  assert.equal(shouldShowJumpToLatest({ visibleRowCount: 5, userScrolledUp: false, hasUnreadBelow: true, nearBottom: false }), true);
  assert.equal(shouldShowJumpToLatest({ visibleRowCount: 5, userScrolledUp: false, hasUnreadBelow: true, nearBottom: null }), true);
  assert.equal(shouldShowJumpToLatest({ visibleRowCount: 5, userScrolledUp: true, hasUnreadBelow: false, nearBottom: null }), true);
  assert.equal(shouldShowJumpToLatest({ visibleRowCount: 5, userScrolledUp: false, hasUnreadBelow: false, nearBottom: false }), true);
});

test("queued message store and helpers isolate per chat, enforce FIFO/caps, and format previews", () => {
  assert.equal(shouldQueueComposerMessage({ agentStatus: "working", isSending: false, isSlash: false }), true);
  assert.equal(shouldQueueComposerMessage({ agentStatus: "done", isSending: true, isSlash: false }), true);
  assert.equal(shouldQueueComposerMessage({ agentStatus: "working", isSending: false, isSlash: true }), false);
  assert.equal(shouldQueueComposerMessage({ agentStatus: "done", isSending: false, isSlash: false }), false);

  assert.equal(canAutoFlushQueuedMessage({ agentStatus: "working", hasQueued: true }), false);
  assert.equal(canAutoFlushQueuedMessage({ agentStatus: "blocked", hasQueued: true }), false);
  assert.equal(canAutoFlushQueuedMessage({ agentStatus: "done", hasQueued: true, hasBlockedCard: true }), false);
  assert.equal(canAutoFlushQueuedMessage({ agentStatus: "done", hasQueued: true, isSending: true }), false);
  assert.equal(canAutoFlushQueuedMessage({ agentStatus: "done", hasQueued: true, isFlushing: true }), false);
  assert.equal(canAutoFlushQueuedMessage({ agentStatus: "done", hasQueued: false }), false);
  assert.equal(canAutoFlushQueuedMessage({ agentStatus: "done", hasQueued: true }), true);
  assert.equal(canAutoFlushQueuedMessage({ agentStatus: "idle", hasQueued: true }), true);

  assert.equal(formatQueuedMessagePreview("  Check   tests\nplease  ", []), "Check tests please");
  assert.equal(formatQueuedMessagePreview("", ["/repo/src/app.js"]), "Attachment: app.js");
  assert.equal(formatQueuedMessagePreview("", ["/a.js", "/b.js"]), "2 attachments (a.js, …)");
  assert.ok(formatQueuedMessagePreview("x".repeat(200), [], 40).endsWith("…"));

  const store = createMessageQueueStore({ maxChats: 2, maxPerChat: 2 });
  const q1 = store.enqueue("tb-a::t1", { rawText: "First", text: "First", now: 100 });
  const q2 = store.enqueue("tb-a::t1", { rawText: "Second", attachments: ["/f.ts"], text: "Second\n/f.ts", now: 200 });
  store.enqueue("tb-b::t2", { rawText: "Chat B msg", text: "Chat B msg", now: 300 });
  assert.equal(store.count("tb-a::t1"), 2);
  assert.equal(store.count("tb-b::t2"), 1);

  // Removing specific item preserves order and isolation
  const removed = store.remove("tb-a::t1", q1.id);
  assert.equal(removed?.rawText, "First");
  assert.equal(store.peek("tb-a::t1")?.id, q2.id);

  // Unshift restores item at front (used on send error rollback) without duplicating
  assert.equal(store.unshift("tb-a::t1", removed), true);
  assert.equal(store.unshift("tb-a::t1", removed), false);
  assert.equal(store.shift("tb-a::t1")?.id, q1.id);

  // LRU chat eviction respects maxChats
  store.enqueue("tb-c::t3", { rawText: "Chat C", text: "Chat C", now: 400 });
  assert.equal(store.count("tb-b::t2"), 0, "least recently touched chat must be evicted");
  assert.equal(store.count("tb-a::t1"), 1);
  assert.equal(store.count("tb-c::t3"), 1);
  store.clearAll();
  assert.equal(store.chatKeys().length, 0);
});

test("multi-provider subscription quota parsers adapt transparently to Claude (including Fable), Antigravity, and Codex", () => {
  const nowMs = Date.parse("2026-12-18T15:10:00Z");

  // 1. Antigravity `agy usage --json` (grouped models + fractional remaining + ISO reset times)
  const agyJson = JSON.stringify({
    status: "SUCCESS",
    command: {
      name: "usage",
      data: {
        groups: [
          {
            name: "Gemini Models",
            description: "Models within this group: Gemini 4 Neon, Gemini 4 Carbon",
            buckets: [
              { id: "gemini-weekly", name: "Weekly Limit Remaining", window: "weekly", remaining_fraction: 0.335, reset_time: "2026-12-21T14:56:41Z" },
              { id: "gemini-5h", name: "Five Hour Limit Remaining", window: "5h", remaining_fraction: 0.904, reset_time: "2026-12-18T19:17:49Z" },
            ],
          },
          {
            name: "Claude and GPT models",
            description: "Models within this group: Claude Opus 5.5, Claude Sonnet 5.5",
            buckets: [
              { id: "3p-weekly", name: "Weekly Limit Remaining", window: "weekly", remaining_fraction: 1 },
            ],
          },
        ],
      },
    },
  });
  const agyParsed = parseAgyUsageJson(agyJson, nowMs);
  assert.equal(agyParsed.provider, "agy");
  assert.equal(agyParsed.buckets.length, 3);
  assert.equal(agyParsed.buckets[0].group, "Gemini Models");
  assert.equal(agyParsed.buckets[0].groupHint, "Gemini 4 Neon, Gemini 4 Carbon");
  assert.equal(agyParsed.buckets[0].label, "Weekly limit");
  assert.equal(agyParsed.buckets[0].remainingPct, 34);
  assert.equal(agyParsed.buckets[0].usedPct, 66);
  assert.equal(agyParsed.buckets[0].resetLabel, "in 2d 23h");
  assert.equal(agyParsed.buckets[1].label, "5-hour limit");
  assert.equal(agyParsed.buckets[1].usedPct, 10);
  assert.equal(agyParsed.buckets[1].resetLabel, "in 4h 8m");
  assert.equal(agyParsed.buckets[2].group, "Claude and GPT models");
  assert.equal(agyParsed.buckets[2].usedPct, 0);
  const agyGrouped = groupQuotaBuckets(agyParsed.buckets);
  assert.equal(agyGrouped.length, 2);
  assert.equal(agyGrouped[0].buckets.length, 2);

  // 2. Claude Code single-line `-p "/usage"` including Fable & Extra usage (must ignore diagnostic section below)
  const claudeSingle = [
    "You are currently using your Claude Max subscription to power your Claude Code usage",
    "Current session: 23% used · resets Dec 18 at 5pm (America/Bogota)",
    "Current week (all models): 45% used · resets Dec 22 at 10am (America/Bogota)",
    "Current week (Fable): 88% used · resets Dec 22 at 10am (America/Bogota)",
    "Extra usage: $4.20 / $50.00 spent · resets Jan 1",
    "",
    "What's contributing to your usage?",
    "92% Code review skill",
  ].join("\n");
  const claudeParsed = parseClaudeUsageOutput(claudeSingle, nowMs);
  assert.equal(claudeParsed.provider, "claude");
  assert.equal(claudeParsed.planLabel, "Max");
  assert.equal(claudeParsed.isApiBilling, false);
  assert.equal(claudeParsed.buckets.length, 4, "must capture all 4 quota buckets and stop before local contributors");
  assert.equal(claudeParsed.buckets[0].label, "Current session");
  assert.equal(claudeParsed.buckets[0].usedPct, 23);
  assert.equal(claudeParsed.buckets[0].remainingPct, 77);
  assert.equal(claudeParsed.buckets[0].resetLabel, "Dec 18 at 5pm (America/Bogota)");
  assert.equal(claudeParsed.buckets[2].label, "Current week (Fable)");
  assert.equal(claudeParsed.buckets[2].usedPct, 88);
  assert.equal(claudeParsed.buckets[3].label, "Extra usage");
  assert.equal(claudeParsed.buckets[3].spentText, "$4.20 / $50.00");
  assert.equal(claudeParsed.buckets[3].usedPct, 8);
  assert.deepEqual(computeQuotaSeverity(claudeParsed.buckets), { maxUsedPct: 88, tone: "critical" });

  // 3. Claude Code interactive multi-line TUI `/usage` panel with box borders and half-block bars
  const claudeTui = [
    "╭──────────────────────────────────────────────────────╮",
    "│ Settings:  Status   Config   Usage   (tab to cycle)  │",
    "│                                                      │",
    "│ Current session                                      │",
    "│ ██████████▌░░░░░░░░░ 52% used                        │",
    "│ Resets 5pm (America/Bogota)                          │",
    "│                                                      │",
    "│ Current week (Fable)                                 │",
    "│ ██░░░░░░░░░░░░░░░░░░ 12% used                        │",
    "│ Resets Dec 22, 10am (America/Bogota)                 │",
    "│                                                      │",
    "│ Extra usage                                          │",
    "│ Extra usage not enabled • /extra-usage to enable     │",
    "│ Esc to cancel                                        │",
    "╰──────────────────────────────────────────────────────╯",
  ].join("\n");
  const claudeTuiParsed = parseClaudeUsageOutput(claudeTui, nowMs);
  assert.equal(claudeTuiParsed.buckets.length, 2);
  assert.equal(claudeTuiParsed.buckets[0].label, "Current session");
  assert.equal(claudeTuiParsed.buckets[0].usedPct, 52);
  assert.equal(claudeTuiParsed.buckets[0].resetLabel, "5pm (America/Bogota)");
  assert.equal(claudeTuiParsed.buckets[1].label, "Current week (Fable)");
  assert.equal(claudeTuiParsed.buckets[1].usedPct, 12);

  // 4. Claude API pay-as-you-go fallback output
  const claudeApi = "Estimated cost:        $0.0000\nTotal duration (API):  0s\nUsage: 0 input, 0 output";
  const claudeApiParsed = parseClaudeUsageOutput(claudeApi, nowMs);
  assert.equal(claudeApiParsed.isApiBilling, true);
  assert.equal(claudeApiParsed.planLabel, "API");
  assert.equal(claudeApiParsed.buckets.length, 0);

  // 5. Codex `/status` output
  const codexStatus = [
    "Codex Status (Plan: Plus)",
    "5-Hour Window:",
    "  Remaining: 45% (Tokens consumed: 55%)",
    "  Resets in: 2h 14m (at 17:30 UTC)",
    "Weekly Limit:",
    "  Remaining: 82% (Tokens consumed: 18%)",
    "  Resets in: 3 days, 14 hours",
  ].join("\n");
  const codexParsed = parseCodexUsageOutput(codexStatus, nowMs);
  assert.equal(codexParsed.planLabel, "Plus");
  assert.equal(codexParsed.buckets.length, 2);
  assert.equal(codexParsed.buckets[0].label, "5-hour window");
  assert.equal(codexParsed.buckets[0].usedPct, 55);
  assert.equal(codexParsed.buckets[1].label, "Weekly limit");
  assert.equal(codexParsed.buckets[1].usedPct, 18);

  // 6. Dispatcher and reset formatting edge cases
  assert.equal(parseProviderQuotaOutput("agy", agyJson, nowMs).buckets.length, 3);
  assert.equal(parseProviderQuotaOutput("claude", claudeSingle, nowMs).buckets.length, 4);
  assert.equal(formatQuotaResetLabel("1970-01-01T00:00:00Z", nowMs), "");
});

test("regression: transient empty transcript guard and unexpected jump-to-top detector protect bottom-pinned users without fighting real scroll-up", () => {
  // 1. Single transient 0-byte read on an active populated transcript is ignored; 2nd consecutive empty read resets
  assert.equal(
    shouldIgnoreTransientEmptyTranscriptRead({
      prevByteOffset: 42000,
      prevItemCount: 18,
      nextLength: 0,
      consecutiveEmptyReads: 1,
    }),
    true,
  );
  assert.equal(
    shouldIgnoreTransientEmptyTranscriptRead({
      prevByteOffset: 42000,
      prevItemCount: 18,
      nextLength: 0,
      consecutiveEmptyReads: 2,
    }),
    false,
  );
  assert.equal(
    shouldIgnoreTransientEmptyTranscriptRead({
      prevByteOffset: 42000,
      prevItemCount: 18,
      nextLength: 100,
      consecutiveEmptyReads: 1,
    }),
    false,
  );
  assert.equal(
    shouldIgnoreTransientEmptyTranscriptRead({
      prevByteOffset: 0,
      prevItemCount: 0,
      nextLength: 0,
      consecutiveEmptyReads: 1,
    }),
    false,
  );

  // 2. Unexpected teleport from deep bottom directly to offset.y === 0 during settle window is detected
  const baseArgs = {
    hasCompletedInitialScroll: true,
    userScrolledUp: false,
    prevNearBottom: true,
    prevOffsetY: 1800,
    curOffset: { x: 0, y: 0 },
    viewportSize: { height: 600 },
    contentSize: { height: 2400 },
    now: 5000,
    lastSettleActivityAt: 4600,
    lastUserScrollInputAt: 0,
  };
  assert.equal(detectUnexpectedScrollTopReset(baseArgs), true);
  assert.equal(detectUnexpectedScrollTopReset({ ...baseArgs, curOffset: { x: 0, y: -3 } }), true);

  // 3. Normal upward scroll to non-zero offset (e.g. -1500 or -200) MUST NOT be flagged as top reset
  assert.equal(detectUnexpectedScrollTopReset({ ...baseArgs, curOffset: { x: 0, y: -1500 } }), false);
  assert.equal(detectUnexpectedScrollTopReset({ ...baseArgs, curOffset: { x: 0, y: -200 } }), false);

  // 4. Genuine user scroll input (wheel/pointer/checkpoint/load-earlier) within grace window suppresses recovery
  assert.equal(detectUnexpectedScrollTopReset({ ...baseArgs, lastUserScrollInputAt: 4500 }), false);
  assert.equal(detectUnexpectedScrollTopReset({ ...baseArgs, userScrolledUp: true }), false);
  assert.equal(detectUnexpectedScrollTopReset({ ...baseArgs, prevNearBottom: false }), false);
  assert.equal(detectUnexpectedScrollTopReset({ ...baseArgs, prevOffsetY: 40 }), false);
  assert.equal(detectUnexpectedScrollTopReset({ ...baseArgs, contentSize: { height: 620 } }), false);
  assert.equal(detectUnexpectedScrollTopReset({ ...baseArgs, lastSettleActivityAt: 1000 }), false);
});

test("regression: queue auto-flush deferral and dispatched-reply follow helpers guard multi-item queues and live replies", () => {
  // 1. Defer 2nd queued item while 1st auto-flushed item is waiting for agent to enter `working`
  assert.equal(
    shouldDeferQueueAutoFlush({
      now: 2000,
      queueFlushAwaitingWorkUntil: 5000,
      agentStatus: "done",
      awaitingReplyUntil: 9000,
    }),
    true,
  );
  // Once flush hold expires (or is cleared when agent enters `working`), done/idle allows next flush
  assert.equal(
    shouldDeferQueueAutoFlush({
      now: 6000,
      queueFlushAwaitingWorkUntil: 5000,
      agentStatus: "done",
      awaitingReplyUntil: 9000,
    }),
    false,
  );
  // Non-done/idle status still defers while awaitingReplyUntil is active
  assert.equal(
    shouldDeferQueueAutoFlush({
      now: 2000,
      queueFlushAwaitingWorkUntil: 0,
      agentStatus: "unknown",
      awaitingReplyUntil: 5000,
    }),
    true,
  );

  // 2. Dispatched-reply follow activates only for the matching chat when user hasn't scrolled up
  assert.equal(
    shouldFollowDispatchedReply({ followChatKey: "tb-a::t1", activeChatKey: "tb-a::t1", userScrolledUp: false }),
    true,
  );
  assert.equal(
    shouldFollowDispatchedReply({ followChatKey: "tb-a::t1", activeChatKey: "tb-a::t1", userScrolledUp: true }),
    false,
  );
  assert.equal(
    shouldFollowDispatchedReply({ followChatKey: "tb-a::t1", activeChatKey: "tb-b::t2", userScrolledUp: false }),
    false,
  );
  assert.equal(
    shouldFollowDispatchedReply({ followChatKey: null, activeChatKey: "tb-a::t1", userScrolledUp: false }),
    false,
  );
});

test("first-interaction split send detection and action message composition", () => {
  // Empty chat or only non-user items is still on its first interaction
  assert.equal(
    isFirstChatInteraction({ groupedItems: [], pendingUserMessages: new Map(), chatKey: "tab1::a1" }),
    true,
  );
  assert.equal(
    isFirstChatInteraction({
      groupedItems: [{ kind: "assistant", text: "Hello" }],
      pendingUserMessages: new Map(),
      chatKey: "tab1::a1",
    }),
    true,
  );

  // Any user message or pending optimistic user message ends first interaction
  assert.equal(
    isFirstChatInteraction({
      groupedItems: [{ kind: "user", text: "Hi" }],
      pendingUserMessages: new Map(),
      chatKey: "tab1::a1",
    }),
    false,
  );
  const pending = new Map([["tab1::a1", [{ id: "opt-1", text: "Hi" }]]]);
  assert.equal(
    isFirstChatInteraction({ groupedItems: [], pendingUserMessages: pending, chatKey: "tab1::a1" }),
    false,
  );
  assert.equal(
    isFirstChatInteraction({ groupedItems: [], pendingUserMessages: pending, chatKey: "tab2::a2" }),
    true,
  );

  // composeActionMessage supports empty input, concatenation, and {{input}} placeholder
  assert.equal(composeActionMessage("Create a plan.", ""), "Create a plan.");
  assert.equal(composeActionMessage("Create a plan.", "Add auth"), "Create a plan.\n\nAdd auth");
  assert.equal(composeActionMessage("", "Add auth"), "Add auth");
  assert.equal(
    composeActionMessage("Task: {{input}}\nReturn steps.", "Fix bug"),
    "Task: Fix bug\nReturn steps.",
  );

  // normalizeSendActions provides editable defaults when unset and preserves explicit empty arrays
  assert.equal(normalizeSendActions(undefined).length, DEFAULT_SEND_ACTIONS.length);
  assert.deepEqual(normalizeSendActions([]), []);
  assert.deepEqual(
    normalizeSendActions([
      { id: "a1", name: "  Custom  ", prompt: "  Do X  " },
      { id: "bad", name: "", prompt: "No name" },
    ]),
    [{ id: "a1", name: "Custom", prompt: "Do X" }],
  );
});

test("formatQuotaBucketShortLabel and summarizeQuotaButton format compact inline usage", () => {
  assert.equal(formatQuotaBucketShortLabel("Current session"), "5h");
  assert.equal(formatQuotaBucketShortLabel("Current week (all models)"), "7d");
  assert.equal(formatQuotaBucketShortLabel("Current week (Fable)"), "Fable");
  assert.equal(formatQuotaBucketShortLabel("Five Hour Limit Remaining", "gemini-5h"), "5h");
  assert.equal(formatQuotaBucketShortLabel("Weekly Limit Remaining", "gemini-weekly"), "7d");

  assert.deepEqual(summarizeQuotaButton([]), {
    hasData: false,
    shortPct: null,
    weeklyPct: null,
    primaryLabel: "",
    primaryPct: null,
    text: "—",
  });

  const summary = summarizeQuotaButton([
    { id: "s1", label: "Current session", usedPct: 11 },
    { id: "w1", label: "Current week (all models)", usedPct: 22 },
    { id: "f1", label: "Current week (Fable)", usedPct: 38 },
  ]);
  assert.equal(summary.hasData, true);
  assert.equal(summary.shortPct, 11);
  assert.equal(summary.weeklyPct, 22);
  assert.equal(summary.primaryLabel, "5h");
  assert.equal(summary.primaryPct, 11);
  assert.equal(summary.text, "5h 11%");
});

test("splitModelAndEffort, groupModelsByFamily, parseMcpServersFromConfig, and switch commands", () => {
  assert.deepEqual(splitModelAndEffort("Gemini Helium (Medium)", "gemini-helium-medium"), {
    baseLabel: "Gemini Helium",
    baseId: "gemini-helium",
    effort: "medium",
  });
  assert.deepEqual(splitModelAndEffort("Fable 5.2", "claude-fable-5-2"), {
    baseLabel: "Fable 5.2",
    baseId: "claude-fable-5-2",
    effort: "",
  });

  const families = groupModelsByFamily(
    [
      { id: "gemini-helium-low", label: "Gemini Helium (Low)", desc: "Fast" },
      { id: "gemini-helium-high", label: "Gemini Helium (High)", desc: "Deep" },
      { id: "gemini-helium-medium", label: "Gemini Helium (Medium)", desc: "Balanced" },
      { id: "claude-fable-5-2", label: "Fable 5.2", desc: "Top", defaultEffort: "xhigh" },
    ],
    { activeModelId: "gemini-helium-high", defaultModelId: "gemini-helium-medium" },
  );
  assert.equal(families.length, 2);
  assert.equal(families[0].label, "Gemini Helium");
  assert.equal(families[0].isActive, true);
  assert.deepEqual(families[0].variants.map((v) => v.effort), ["low", "medium", "high"]);
  assert.equal(families[1].label, "Fable 5.2");
  assert.equal(families[1].defaultEffort, "xhigh");

  const mcp = parseMcpServersFromConfig(
    {
      mcpServers: {
        context7: { command: "npx" },
        disabledSrv: { command: "node", disabled: true },
      },
      mcp: {
        engram: { type: "local" },
      },
    },
    "~/.claude.json",
  );
  assert.deepEqual(mcp, [
    { name: "context7", enabled: true, source: "~/.claude.json" },
    { name: "disabledSrv", enabled: false, source: "~/.claude.json" },
    { name: "engram", enabled: true, source: "~/.claude.json" },
  ]);

  assert.equal(buildEffortSwitchCommand("claude", "high"), "/effort high");
  assert.equal(buildEffortSwitchCommand("agy", "high", "gemini-helium-high"), "/model gemini-helium-high");
  assert.equal(buildEffortSwitchCommand("claude", "default"), "");
  assert.equal(buildModeSwitchCommand("claude", "plan"), "/plan");
  assert.equal(buildModeSwitchCommand("claude", "manual"), "");
});

test("inferContextWindowLimit and summarizeContextWindow compute cache, limits, and cost", () => {
  assert.equal(inferContextWindowLimit("claude-fable-5-2", "claude"), 1_000_000);
  assert.equal(inferContextWindowLimit("gemini-helium-medium", "agy"), 1_000_000);
  assert.equal(inferContextWindowLimit("claude-sonnet-4-6", "claude"), 200_000);

  const nowMs = 1_700_000_000_000;
  const expiredState = {
    usage: {
      model: "claude-fable-5-2",
      inputTokens: 120_000,
      cacheReadTokens: 30_000,
      cacheCreationTokens: 16_000,
      outputTokens: 5_000,
      totalInputTokens: 20_000,
      totalCacheReadTokens: 970_000,
      totalCacheCreationTokens: 10_000,
      totalOutputTokens: 10_000,
      lastUsageAt: nowMs - 65 * 60 * 1000,
    },
  };
  const info = summarizeContextWindow(expiredState, { modelId: "claude-fable-5-2", providerKind: "claude", nowMs });
  assert.equal(info.hasData, true);
  assert.equal(info.usedTokens, 171_000);
  assert.equal(info.availableTokens, 829_000);
  assert.equal(info.totalTokens, 1_000_000);
  assert.equal(info.compactsAtTokens, 967_000);
  assert.equal(info.usedPct, 17);
  assert.equal(info.lastPromptCachedPct, 18);
  assert.equal(info.sessionCachedPct, 97);
  assert.equal(info.cacheState, "expired");
  assert.equal(info.cacheExpired, true);
  assert.match(info.cacheLabel, /Expired 1h ago/);
  assert.ok(info.estimatedCostLabel.startsWith("$"));

  assert.deepEqual(buildPieWedgePoints(0, 12, 6), []);
  const q25 = buildPieWedgePoints(25, 12, 6);
  assert.deepEqual(q25[0], [6, 6]);
  assert.ok(Math.abs(q25[1][0] - 6) < 1e-6 && Math.abs(q25[1][1] - 0) < 1e-6);
  assert.ok(Math.abs(q25[q25.length - 1][0] - 12) < 1e-6 && Math.abs(q25[q25.length - 1][1] - 6) < 1e-6);
  const q50 = buildPieWedgePoints(50, 12, 6);
  assert.ok(Math.abs(q50[q50.length - 1][0] - 6) < 1e-6 && Math.abs(q50[q50.length - 1][1] - 12) < 1e-6);
});

test("resolveModelTriggerAnchor converts trigger and container bounds across zoom levels", () => {
  assert.equal(resolveModelTriggerAnchor({ triggerBounds: null, rootBounds: { x: 0, width: 1000 } }), null);
  assert.equal(resolveModelTriggerAnchor({ triggerBounds: { x: 100, width: 0 }, rootBounds: { x: 0, width: 1000 } }), null);
  assert.equal(resolveModelTriggerAnchor({ triggerBounds: { x: 100, width: 140 }, rootBounds: { x: 0, width: 0 } }), null);

  // 1x zoom with measured rootWidth
  const a1 = resolveModelTriggerAnchor({
    triggerBounds: { x: 620, width: 150 },
    rootBounds: { x: 100, width: 1000 },
    rootWidth: 1000,
    pad: 130,
    zoom: 1,
  });
  assert.deepEqual(a1, {
    left: 520,
    width: 150,
    offsetFromComposerRight: 350,
    capturedContainerWidth: 1000,
  });

  // 1.5x zoom with zoomed pointer bounds & measured logical rootWidth
  const a2 = resolveModelTriggerAnchor({
    triggerBounds: { x: 930, width: 225 },
    rootBounds: { x: 150, width: 1500 },
    rootWidth: 1000,
    pad: 130,
    zoom: 1.5,
  });
  assert.equal(Math.round(a2.left), 520);
  assert.equal(Math.round(a2.width), 150);
  assert.equal(Math.round(a2.offsetFromComposerRight), 350);
  assert.equal(a2.capturedContainerWidth, 1000);

  // Unmeasured rootWidth === 0 falls back to zoom division
  const a3 = resolveModelTriggerAnchor({
    triggerBounds: { x: 930, width: 225 },
    rootBounds: { x: 150, width: 1500 },
    rootWidth: 0,
    pad: 130,
    zoom: 1.5,
  });
  assert.equal(Math.round(a3.left), 520);
  assert.equal(Math.round(a3.width), 150);
  assert.equal(a3.capturedContainerWidth, 1000);
});

test("computeModelPopoverLayout pins primary menu above button, keeps it invariant, and chooses consistent submenu side", () => {
  const anchorRightRoom = {
    left: 200,
    width: 150,
    offsetFromComposerRight: 670,
    capturedContainerWidth: 1000,
  };

  // Primary-only menu sits directly at trigger left
  const primaryOnly = computeModelPopoverLayout({
    anchor: anchorRightRoom,
    containerWidth: 1000,
    pad: 130,
    submenuKey: null,
  });
  assert.equal(primaryOnly.mainLeft, 200);
  assert.equal(primaryOnly.mainWidth, MODEL_POPOVER_MAIN_WIDTH);
  assert.equal(primaryOnly.subSide, null);
  assert.equal(primaryOnly.subLeft, null);
  assert.equal(primaryOnly.subWidth, 0);

  // Right side has plenty of room -> opens on right with bridge padding and invariant mainLeft
  for (const key of ["model", "effort", "mode", "mcp"]) {
    const lay = computeModelPopoverLayout({
      anchor: anchorRightRoom,
      containerWidth: 1000,
      pad: 130,
      submenuKey: key,
    });
    assert.equal(lay.mainLeft, 200);
    assert.equal(lay.mainWidth, MODEL_POPOVER_MAIN_WIDTH);
    assert.equal(lay.subSide, "right");
    assert.equal(lay.subWrapLeft, 200 + MODEL_POPOVER_MAIN_WIDTH);
    assert.equal(lay.subWrapPadLeft, 6);
    assert.equal(lay.subWrapPadRight, 0);
    assert.equal(lay.subWidth, MODEL_SUBMENU_WIDTHS[key]);
  }

  // Right side tight (button at x=520 in 1000px container) -> consistently flips to left for all 4 submenus
  const anchorFlipLeft = {
    left: 520,
    width: 150,
    offsetFromComposerRight: 350,
    capturedContainerWidth: 1000,
  };
  for (const key of ["model", "effort", "mode", "mcp"]) {
    const lay = computeModelPopoverLayout({
      anchor: anchorFlipLeft,
      containerWidth: 1000,
      pad: 130,
      submenuKey: key,
    });
    assert.equal(lay.mainLeft, 520);
    assert.equal(lay.subSide, "left");
    assert.equal(lay.subWrapPadRight, 6);
    assert.equal(lay.subWrapPadLeft, 0);
    assert.equal(lay.subWidth, MODEL_SUBMENU_WIDTHS[key]);
    assert.equal(lay.subLeft, 520 - 6 - MODEL_SUBMENU_WIDTHS[key]);
    assert.equal(lay.subWrapLeft, lay.subLeft);
  }

  // Live resize recalculates mainLeft via offsetFromComposerRight
  const resized = computeModelPopoverLayout({
    anchor: anchorFlipLeft,
    containerWidth: 1200,
    pad: 230,
    submenuKey: null,
  });
  assert.equal(resized.mainLeft, (1200 - 230) - 350);

  // Narrow pane shrinks submenu down to >= 200px before overlapping
  const narrow = computeModelPopoverLayout({
    anchor: {
      left: 260,
      width: 140,
      offsetFromComposerRight: 236,
      capturedContainerWidth: 520,
    },
    containerWidth: 520,
    pad: 24,
    submenuKey: "model",
  });
  assert.equal(narrow.subSide, "left");
  assert.ok(narrow.subWidth >= 200 && narrow.subWidth < MODEL_SUBMENU_WIDTHS.model);
  assert.equal(narrow.subLeft + narrow.subWidth + 6, narrow.mainLeft);

  // Ultra-narrow pane clamps cleanly inside margins
  const ultraNarrow = computeModelPopoverLayout({
    anchor: { left: 100, width: 120, offsetFromComposerRight: 200, capturedContainerWidth: 320 },
    containerWidth: 320,
    pad: 24,
    submenuKey: "model",
    margin: 12,
  });
  assert.ok(ultraNarrow.subLeft >= 12);
  assert.ok(ultraNarrow.subLeft + ultraNarrow.subWidth <= 320 - 12);
});

test("shouldCloseModelSubmenu respects quickMenu, row hover, submenu hover, and filter focus", () => {
  assert.equal(MODEL_SUBMENU_CLOSE_DELAY_MS, 220);
  assert.equal(shouldCloseModelSubmenu({ activeQuickMenu: "usage", modelSubmenu: "model" }), false);
  assert.equal(shouldCloseModelSubmenu({ activeQuickMenu: "model", modelSubmenu: null }), false);
  assert.equal(shouldCloseModelSubmenu({ activeQuickMenu: "model", modelSubmenu: "effort", hoveredRow: "effort" }), false);
  assert.equal(shouldCloseModelSubmenu({ activeQuickMenu: "model", modelSubmenu: "effort", submenuHovered: true }), false);
  assert.equal(shouldCloseModelSubmenu({ activeQuickMenu: "model", modelSubmenu: "model", filterFocused: true }), false);
  assert.equal(shouldCloseModelSubmenu({ activeQuickMenu: "model", modelSubmenu: "effort", filterFocused: true }), true);
  assert.equal(shouldCloseModelSubmenu({ activeQuickMenu: "model", modelSubmenu: "model" }), true);
});

test("canArmMascotEmptyReady enforces one-shot launch arming per empty session", () => {
  assert.equal(
    canArmMascotEmptyReady({
      activeAgentKey: "tb-a::t1",
      visibleRowCount: 0,
      emptyState: "ready",
      hasActiveFlight: false,
      playedChatKey: null,
      isSending: false,
      hasPendingUserMessages: false,
    }),
    true,
  );
  assert.equal(canArmMascotEmptyReady({ activeAgentKey: null }), false);
  assert.equal(canArmMascotEmptyReady({ activeAgentKey: "tb-a::t1", visibleRowCount: 1 }), false);
  assert.equal(canArmMascotEmptyReady({ activeAgentKey: "tb-a::t1", emptyState: "loading_clean" }), false);
  assert.equal(canArmMascotEmptyReady({ activeAgentKey: "tb-a::t1", emptyState: "loading_indicator" }), false);
  assert.equal(canArmMascotEmptyReady({ activeAgentKey: "tb-a::t1", hasActiveFlight: true }), false);
  assert.equal(canArmMascotEmptyReady({ activeAgentKey: "tb-a::t1", playedChatKey: "tb-a::t1" }), false);
  assert.equal(canArmMascotEmptyReady({ activeAgentKey: "tb-a::t1", isSending: true }), false);
  assert.equal(canArmMascotEmptyReady({ activeAgentKey: "tb-a::t1", hasPendingUserMessages: true }), false);
  assert.equal(canArmMascotEmptyReady({ activeAgentKey: "tb-b::t2", playedChatKey: "tb-a::t1" }), true);
});

test("createChatActivityStore isolates dispatch state, tracks observedWorking completion, and evicts safely", () => {
  const store = createChatActivityStore({ maxChats: 3 });

  // Idle defaults & non-mutating reads
  assert.deepEqual(store.get("tb-a::t1"), {
    sending: false,
    awaitingReplyUntil: 0,
    workingStartedAt: 0,
    observedWorking: false,
    queueFlushAwaitingWorkUntil: 0,
  });
  assert.equal(store.size(), 0);
  store.syncAgentStatus("tb-a::t1", { status: "done", now: 1000 });
  assert.equal(store.size(), 0);

  // Per-chat send isolation
  store.beginSend("tb-a::t1", { now: 10_000, awaitingMs: 12_000 });
  assert.equal(store.isSending("tb-a::t1"), true);
  assert.equal(store.isSending("tb-b::t2"), false);
  assert.equal(store.isAddressSending("t1"), true);
  assert.equal(store.isAddressSending("t2"), false);
  assert.equal(store.getWorkingStartedAt("tb-a::t1"), 10_000);
  assert.equal(store.getAwaitingReplyUntil("tb-a::t1"), 22_000);
  assert.equal(store.isAwaitingReply("tb-a::t1", 15_000), true);
  assert.equal(store.isAwaitingReply("tb-b::t2", 15_000), false);

  // finishSend(succeeded: true) clears sending and extends awaitingReplyUntil
  store.finishSend("tb-a::t1", { succeeded: true, isSlash: false, now: 11_000, awaitingMs: 12_000 });
  assert.equal(store.isSending("tb-a::t1"), false);
  assert.equal(store.isAddressSending("t1"), false);
  assert.equal(store.getAwaitingReplyUntil("tb-a::t1"), 23_000);

  // Before observedWorking: transient non-working keeps awaitingReplyUntil active until expiry
  store.syncAgentStatus("tb-a::t1", { status: "done", now: 12_000 });
  assert.equal(store.isAwaitingReply("tb-a::t1", 12_000), true);
  assert.equal(store.getWorkingStartedAt("tb-a::t1"), 10_000);

  // Once observed working and then done: immediately clears awaitingReplyUntil & workingStartedAt
  store.setQueueFlushAwaitingWorkUntil("tb-a::t1", 20_000);
  store.syncAgentStatus("tb-a::t1", { status: "working", since: 13_000, now: 13_500 });
  assert.equal(store.get("tb-a::t1").observedWorking, true);
  assert.equal(store.getQueueFlushAwaitingWorkUntil("tb-a::t1"), 0);
  store.syncAgentStatus("tb-a::t1", { status: "done", now: 14_000 });
  assert.equal(store.getAwaitingReplyUntil("tb-a::t1"), 0);
  assert.equal(store.getWorkingStartedAt("tb-a::t1"), 0);
  assert.equal(store.size(), 0);

  // Without observedWorking: expiry clears awaitingReplyUntil & workingStartedAt
  store.beginSend("tb-a::t1", { now: 10_000, awaitingMs: 5_000 });
  store.finishSend("tb-a::t1", { succeeded: true, isSlash: false, now: 10_000, awaitingMs: 5_000 });
  store.syncAgentStatus("tb-a::t1", { status: "done", now: 16_000 });
  assert.equal(store.getAwaitingReplyUntil("tb-a::t1"), 0);
  assert.equal(store.getWorkingStartedAt("tb-a::t1"), 0);
  assert.equal(store.size(), 0);

  // clearAwaitingReply clears awaitingReplyUntil only, keeping workingStartedAt while active
  store.beginSend("tb-a::t1", { now: 10_000, awaitingMs: 12_000 });
  store.finishSend("tb-a::t1", { succeeded: true, isSlash: false, now: 10_000, awaitingMs: 12_000 });
  store.clearAwaitingReply("tb-a::t1");
  assert.equal(store.getAwaitingReplyUntil("tb-a::t1"), 0);
  assert.equal(store.getWorkingStartedAt("tb-a::t1"), 10_000);

  // failSend clears and deletes the entry completely
  store.failSend("tb-a::t1");
  assert.equal(store.size(), 0);

  // LRU eviction prefers non-sending entries over actively sending ones
  store.beginSend("tb-s::s1", { now: 1_000, awaitingMs: 12_000 });
  store.setAwaitingReplyUntil("tb-w::w1", 20_000);
  store.setAwaitingReplyUntil("tb-w::w2", 20_000);
  store.setAwaitingReplyUntil("tb-w::w3", 20_000);
  assert.equal(store.size(), 3);
  assert.equal(store.isSending("tb-s::s1"), true);
  assert.equal(store.getAwaitingReplyUntil("tb-w::w1"), 0);

  // delete and clearAll
  store.delete("tb-w::w2");
  assert.equal(store.size(), 2);
  store.clearAll();
  assert.equal(store.size(), 0);
});

test("CHAT_COLUMN_MAX_WIDTH and CHAT_COLUMN_MIN_PAD match computeEffectiveColumnWidth", () => {
  assert.equal(CHAT_COLUMN_MAX_WIDTH, 740);
  assert.equal(CHAT_COLUMN_MIN_PAD, 24);
  assert.equal(computeEffectiveColumnWidth(2300), CHAT_COLUMN_MAX_WIDTH);
  assert.equal(computeEffectiveColumnWidth(1800), CHAT_COLUMN_MAX_WIDTH);
  assert.equal(computeEffectiveColumnWidth(600), 600 - CHAT_COLUMN_MIN_PAD * 2);
  assert.equal(computeEffectiveColumnWidth(320), 320 - CHAT_COLUMN_MIN_PAD * 2);
});
