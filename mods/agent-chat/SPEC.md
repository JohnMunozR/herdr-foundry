---
id: submodule-mod-agent-chat
type: submodule-design
status: active
title: Agent Chat View Mod (mods/agent-chat)
parent: module-mods
covers: [agent-chat-view, auto-chat-switch, claude-code-transcript, antigravity-transcript, blocked-approval-cards, slash-commands]
tags: [mod, agent-chat, gpui-kit, claude-code, antigravity]
---

## Responsibility

`mods/agent-chat` transforms single-pane AI coding agent tabs inside `#main-stack` (`[[module-layouts]]`) into a clean, readable, chat-style conversation interface—with first-class structured JSONL transcript support for **Claude Code** and **Antigravity CLI (`agy`)**, interactive Approval & Question Cards when an agent is `blocked`, `/` slash-command autocomplete, and clickable tool-chip links into `#files` (`[[submodule-mod-files-search]]`) and `#changes` (`[[submodule-mod-changes-review]]`).

## Exported Surface

- **GPUI View (`main.js`):** Default export `AgentChat extends View` mounted inside `#main-chat` (`layouts/goddard.json`), directly beneath `#main-tabs` with no internal `#agent-chat-header`, `Expand sources`, or header `Terminal` button (mode switching lives in `#status` and `Ctrl+T`).
- **Pure Logic Modules (zero GPUI/Herdr imports, tested via `tests/agent-chat-logic.test.mjs`):**
  - `chat-logic.js`: `CHAT_COLUMN_MAX_WIDTH`, `CHAT_COLUMN_MIN_PAD`, `resolveMainStackTarget`, `toggleTabChatMode`, `detectAgentKind`, `detectModelProviderKind`, `groupChatItems`, `estimateChatRowHeight`, `filterSlashCommands`, `extractToolFilePath`, `formatTokenCount`, `formatWorkingElapsed`, `formatRunningToolAction`, `computeTextShimmerColors`, `describeWorkingActivity`, `formatCheckpointPreview`, `computeChatScrollbarMetrics`, `computePromptCheckpoints`, `computeCheckpointPopoverTop`, `parseNonNegativeInt`, `shouldMarkAgentSeen`, `planSeenLabelUpdate`, `createSeenMarkerTracker`, `buildChatDraftKey`, `extractAddressFromChatKey`, `clampSelectionRange`, `computePasteCaretTarget`, `OPTIMISTIC_USER_TTL_MS`, `createOptimisticUserMessage`, `reconcileOptimisticMessages`, `createChatDraftStore`, `createChatActivityStore`, `decodeBase64Utf8`, `parseClaudeModelCatalog`, `parseClaudeAdditionalModels`, `parseOpenCodeModelsOutput`, `parsePiModelsOutput`, `parseTomlStringValue`, `parseCodexModelsCache`, `findMatchingCatalogModel`, `extractModelFromTerminalLines`, `detectModelSwitchRejection`, `mergeModelCatalog`, `resolveActiveModelState`, `buildModelDropdownEntries`, `buildModelSwitchCommand`, `unwrapPastedContentTags`, `DEFAULT_SEND_ACTIONS`, `normalizeSendActions`, `isFirstChatInteraction`, `composeActionMessage`, `formatQuotaBucketShortLabel`, `summarizeQuotaButton`, `MODEL_SUBMENU_CLOSE_DELAY_MS`, `MODEL_POPOVER_MAIN_WIDTH`, `MODEL_SUBMENU_WIDTHS`, `resolveModelTriggerAnchor`, `computeModelPopoverLayout`, `shouldCloseModelSubmenu`, `EFFORT_OPTIONS`, `MODE_OPTIONS`, `formatEffortLabel`, `getModeOption`, `splitModelAndEffort`, `groupModelsByFamily`, `parseMcpServersFromConfig`, `buildEffortSwitchCommand`, `buildModeSwitchCommand`, `inferContextWindowLimit`, `estimateApiCostUsd`, `summarizeContextWindow`, `buildPieWedgePoints`, `canArmMascotEmptyReady`.
  - `session-locator.js`: `encodeClaudeProjectDir`, `parseClaudePidSession`, `extractAgyConversationIdFromPath`, `extractProcessPidsFromHcGet`, `resolveClaudeSessionFile`, `resolveAgySessionFile`, `planSessionLocateTransition`.
  - `transcript-parser.js`: `MAX_TRANSCRIPT_LINE_CHARS`, `MAX_PARTIAL_LINE_CHARS`, `MAX_TRANSCRIPT_ITEMS`, `MAX_TRANSCRIPT_READ_BYTES`, `MAX_FULL_READ_FALLBACK_BYTES`, `createParserState`, `pruneParserState`, `planTranscriptRead`, `buildWindowsTailReadScript`, `feedTranscriptChunk`, `extractAgyUserRequest`, `parseFallbackTerminalText`.
  - `card-parser.js`: `parseBlockedCard`.

## Shared State Keys

- **Reads & Writes:** `goddard.chatView` (`Record<tabId, { mode: "auto" | "chat" | "terminal", updatedAt: number }>`).
- **Emits:** `files-search.select` (clicking a read/file tool chip) and `changes-review.focus` (clicking an edit tool chip).

## Seen Acknowledgment (Chat Mode)

Because `#main-stack` hides `#main-terminal` whenever `#main-chat` is active, Herdr does not observe the native terminal pane directly in Chat mode. `AgentChat` therefore acknowledges completed (`status === "done"`) conversations by scheduling a deferred, bounded `hc label <address> herdr.seen=<turn>` call (`cx.timer.after(0, ...)` → `cx.spawn(...)`) whenever `#main-chat` is visible, `window()` is both `active` and `visible`, and `checking()` is `false`.

## Per-Chat Composer Draft & Activity Isolation

`AgentChat` isolates unsent composer text, attached files, and cursor/selection ranges per `(tabId, agent.address)` using a bounded in-memory LRU draft store (`createChatDraftStore` + `buildChatDraftKey`) keyed by `composerDraftKey`. Switching between chats saves the outgoing chat's draft synchronously by `composerDraftKey` and restores the target chat's draft inside the deferred switch task (`cx.timer.after(0, ...)`), ensuring drafts never leak across conversations and `set_value()` never runs synchronously inside `render()`.

In-flight sends, awaiting-reply windows, working elapsed timers, observed-working completion transitions, and queue-flush hold timers are similarly isolated per `chatKey` (`tabId::agentAddress`) via `createChatActivityStore` (`maxChats: 24`) and `flushingQueueByChat`. Switching from a busy or just-dispatched session to an idle session immediately clears the active view's docked mascot state without leaking `#agent-chat-working`, the docked UFO icon, `"Working"` streaming labels, or send locks across sessions; async `dispatchMessageToAgent` `catch`/`finally` paths and timer callbacks (`onBreathTick`, `onPollTick`, `refreshTranscript`) guard mutations against the active `chatKey`.

## Interactive New-Session & Docked Mascot

`AgentChat` renders the monochrome theme-adaptive Goddard UFO mascot using a continuous 32ms (~31.25 FPS) parametric Bézier vector rig (`createGoddardMascotRig` / `stepGoddardMascotRig` / `renderGoddardMascot` via `PathBuilder` + `window.paint_path`) with a single constant theme color across every action (no abrupt color shifts):
- **Empty new session (`visibleRows.length === 0`):** centered large hero mascot (`120px` in `ready`, `104px` in `loading_indicator`, `96px` when no agent is active). Floats/blinks in `idle`, eases into `reading` when typing (`composerHasText === true`), and eases into `thinking` during slow cold loads (`>= 150ms`), working, or sending. During `< 150ms` `loading_clean` cold switches, `mascotRig` does not advance and no mascot renders.
- **Active conversation (`visibleRows.length > 0`):** rises smoothly from behind the composer alongside the `#agent-chat-working` strip (`MASCOT_DOCK_ENTER_MS = 380ms`, `MASCOT_DOCK_STRIP_HEIGHT = 36px` via `stepMascotDockPresence` / `computeMascotDockPresenceStyle`) only while the agent is actively executing, and slides back down **together with the working text** behind the composer to `0px` (`MASCOT_DOCK_EXIT_MS = 420ms`, `0%` idle CPU) when execution finishes to reclaim full reading height. On the very first message of a new session (`mascotEmptyReadyChatKey === activeAgentKey`), the mascot launches a smooth 520ms curved Bézier flight-and-shrink overlay (`#agent-chat-mascot-flight`, `120px → 28px`, aerodynamic banking tilt via `computeMascotDockFlight`) while `#agent-chat-mascot-dock-placeholder` reserves the `28×28` slot so text never shifts, then lands cleanly into the dock. Shows `thinking` during general working/thinking/sending activity and `reading` during active tool/writing steps. Zero animation work runs whenever `#main-chat` is hidden or idle with collapsed dock.

## Multi-Agent Model Discovery & Pre-Interaction Switching

`AgentChat` proactively discovers full model catalogs and configured defaults per provider (`claude` catalog cache & settings, `agy models` & settings, `opencode models` & config/state, `pi --list-models` & settings, `codex` config/cache, `gemini` settings) on chat activation (`scheduleAgentSwitch` → `loadModelCatalog`), caching results in a bounded map (`modelCatalogCache`, max 16 entries, 60s TTL). Brand-new chats immediately show the configured/live default model before any prompt is sent, and selecting a model records an optimistic per-chat override (`selectedModelByChat`) while dispatching `/model <id>` via `hc send` and probing the terminal screen cleanly (rolling back and surfacing an error toast if the CLI explicitly rejects the `/model` switch).

## Always-Available Split Send Button & Action Prompts

The composer's `#agent-chat-send-group` always renders an icon-only Send/Stop button (`#agent-chat-send`, showing `ICON.send` or `ICON.stop` with no `"Send"` or `"Stop"` text; `"Queue"` only when queueing while working) paired with a chevron trigger (`#agent-chat-send-menu`). Clicking the chevron toggles the `"send-actions"` quick menu floating above the Send button, listing user-configured actions from `goddard.layoutSettings.sendActions` (hydrated from `${appHome()}/goddard/layout-settings.json` with `DEFAULT_SEND_ACTIONS` fallback). Selecting an action combines its prompt with the current composer input and attachments via `composeActionMessage` (dispatching immediately when idle or queueing when the agent is working), and `Manage actions…` opens `goddard-modals` (`role: "layout-settings", tab: "actions"`). All composer popovers (`send-actions`, `model`, `usage`, `resume`, `slash`) mount as `.absolute()` floating overlays on `#agent-chat-root` with zero inline layout shift inside `#agent-chat-composer-shell`; quick menus dismiss on outside click via `#agent-chat-popover-backdrop`.

## Invariants & Forbidden Reaches

- MUST short-circuit `render()` with zero per-frame allocations and pause polling/watching whenever `#main-chat` is not the active child of `#main-stack`.
- MUST isolate unsent composer text, attachments, and selection per `(tabId, agent.address)` via `createChatDraftStore` and defer `composer.set_value()` calls off `render()`.
- MUST NEVER send approval or question keystrokes (`hc keys`) automatically on timers or render frames; keystrokes dispatch ONLY on explicit user action.
- MUST ONLY acknowledge seen state (`herdr.seen=<turn>`) via deferred `hc label` (never synchronously inside `render()`, never when `#main-chat` is hidden, `window()` is unfocused/hidden/null, or `checking()` is `true`, and never when `agent.status !== "done"` or with a value exceeding `turn`).
- MUST NOT run Git commands or depend on compiled native sidecars or `localStorage`.
- MUST keep centered chat bands (`renderRow`, `#agent-chat-latest-links`, `#agent-chat-working`, blocked card, `#agent-chat-queue-wrap`, `#agent-chat-composer-shell`, `#agent-chat-slash-layer`) laid out with native GPUI `px(CHAT_COLUMN_MIN_PAD)` + centered `flex_1().max_w(CHAT_COLUMN_MAX_WIDTH).min_w(0)` flex containers (never JS-computed `pl(pad)/pr(pad)`) so panel open/close/resize never causes a narrow-column reflow frame.
- MUST keep transcript reading and parsing memory-bounded: stat-skip unchanged transcript files (`size:mtimeMs`), byte-slice/tail files larger than `MAX_TRANSCRIPT_READ_BYTES` without full-file `fs.readFile` beyond `MAX_FULL_READ_FALLBACK_BYTES`, scan chunks with single-pass `indexOf("\n")` skipping oversized JSONL lines cleanly, and prune parsed state (`MAX_TRANSCRIPT_ITEMS`).
- MUST capture a fresh `AsyncApp` context (`cx.spawn((sCx) => ...)`) before awaiting inside `on_click` / `timer` callbacks and restore draft text/attachments with a user notification if `hc send` rejects or times out.
- MUST reuse canonical `shared/` modules (`markdown-view.js`, `markdown-view-logic.js`, `markdown-syntax.js`, `code-syntax.js`, `code-wrap.js`, `dropdown.js`, `dropdown-logic.js`, `diagnostics.js`, `diagnostics-logic.js`) via `scripts/sync-shared.mjs`.
