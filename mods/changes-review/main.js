import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, TextareaState, Textarea, Scrollbar, ScrollHandle } from "gpui-base";
import * as fsPromises from "fs/promises";
import { readdir, exists } from "fs/promises";
import { join } from "path";
import {
  spaces, panes, focused, agents, terminals, exec, readTextFile, watchFolder,
  theme, settings, notify, hc, run, layout, props, shared, setShared, window, appHome, home,
} from "herdr";
import {
  RADIUS_XS,
  RADIUS_SM,
  RADIUS_MD,
  resolveEditorialPalette,
  resolveEditorialFonts,
  withHexAlpha,
} from "./editorial-ui.js";
import {
  DISCOVER_SKIP_DIRS,
  diffRows,
  diffSyntaxTokenColor,
  resolveDiffFileIcon,
  computeDiffContentWidth,
  normPathStr,
  normCmpStr,
  isSameOrChildPath,
  resolveNormalizedPath,
  extractScanDirNames,
  safeReaddirEntries,
  DEFAULT_JSONL_HEAD_BYTES,
  sliceBoundedHeadAndTailText,
  readBoundedJsonlTail,
  readBoundedJsonlBatch,
  listSubagentJsonlPaths,
  shouldRunBackgroundPoll,
  hasRelevantWatchChange,
  isRelevantWorktreeGitDirChange,
  getParentDir,
  formatReviewTabTitle,
  getSessionNotesKey,
  resolveSessionAgentTabId,
  pickNextUnreviewedFile,
  normalizeCommentSide,
  buildCommentKey,
  buildReviewedFileKey,
  partitionSessionUnifiedEntries,
  collectActiveFeatureBranches,
  isMatchingFeatureBranch,
  changedFilesMatchTranscript,
  normalizeTranscriptForMatching,
  evaluateRepoSessionActivity,
  shouldLoadTranscriptForRepoAttribution,
  findBaselineRepoEntry,
  normalizeSessionBaseline,
  getDiskSessionBaselinePath,
  readDiskSessionBaseline,
  writeDiskSessionBaseline,
  resolveSessionStartTime,
  buildFreshSessionBaseline,
  createResetSessionBaseline,
  compactFlowsMap,
  extractResumeKeyFromTranscript,
  filterUnbaselinedRepoEntries,
  resolveWorkspaceRoot,
  READ_GIT_FLAGS,
  DEFAULT_GIT_EXEC_TIMEOUT_MS,
  DEFAULT_HC_READ_TIMEOUT_MS,
  DEFAULT_REFRESH_WATCHDOG_MS,
  WINDOWS_REFRESH_WATCHDOG_MS,
  MAX_SIBLING_HEAD_PROBES,
  WORKTREE_MAIN_OVERRIDE,
  readLocalGitHeadBranch,
  inspectLocalGitWorktreeMeta,
  readLocalLinkedWorktrees,
  parseGitWorktreeListPorcelain,
  extractWorktreeAddTargetsFromTranscript,
  extractTranscriptDirectoryHints,
  extractSessionSignalsFromJsonl,
  buildWorktreeServiceIdentity,
  serviceMentionedInTranscript,
  resolveSessionWorktreeBindings,
  runWithConcurrency,
  selectSnapshotCandidateRepos,
  selectRelevantDeferredRepos,
  raceWithTimeout,
  wrapBoundedExec,
  computeRefreshTimeoutBackoffMs,
  formatRefreshTimeoutError,
  mergeBusCandidateServices,
  collectServiceSessionSnapshot,
  computeFileReviewFingerprint,
  parseReviewedFileRecord,
  reconcileReviewedFiles,
  resolveReviewMarkdownSourceSpec,
  computeViewerMarkdownFileId,
  computeReviewMarkdownLoadToken,
  buildReviewMarkdownCacheKey,
  validateMarkdownTextContent,
  formatGitShowMarkdownError,
  buildVariableRowLayout,
  computeVariableWindowSlice,
  computeDiffScrollOffsetForRow,
  computeDiffScrollbarMetrics,
  resolveDiffWheelDeltaPx,
  resolveDiffScrollbarDragPx,
  DEFAULT_CONTEXT_EXPAND_STEP,
  splitSourceFileLines,
  annotateDiffGaps,
  syncBottomGapWithTotalLines,
  expandDiffGapInRows,
  computeAnchorPreservedScrollPx,
  formatReviewAgentMessage,
  parseHcJsonOutput,
  formatHcErrorMessage,
  decideSendSubmitAction,
  computeReviewCommentWrapCols,
  extractHcReadText,
  selectPathsToStageForCommit,
  buildAgentActivitySignature,
  hasAgentActivityChanged,
  shouldRefreshReviewOnContextSwitch,
  shouldRefreshReviewOnShow,
  resolveReviewDiffNavTargetPath,
  buildReviewBaseGitShowRef,
  findDiffRowIndexForLine,
  computeDiffScrollTargetPx,
  buildReviewDisambiguationItems,
  buildReviewDisambiguationHeader,
  buildReviewNavNotice,
  computeReviewNavAnchorRect,
  findMatchingOpenFileTabForReview,
  buildDiffHoverRowKey,
  resolveNextHoveredDiffRowKey,
  shouldShowDiffCommentButton,
  REVIEW_INLINE_COMPOSER_HEIGHT,
  computeDiffRowExtraHeight,
  getInlineCommentActionLabels,
  buildInlineCommentNote,
} from "./review-logic.js";
import {
  NAV_HIGHLIGHT_DURATION_MS,
  NAV_LOADING_DELAY_MS,
  isNavModifierHeld,
  buildPendingFileOpenKey,
  prunePendingFileOpens,
  findActivePendingFileOpen,
  recordPendingFileOpen,
  isPendingFileOpenInFlight,
} from "./code-nav-logic.js";
import { resolveCrossFileNavigation } from "./symbol-index.js";
import { computeDropdownMetrics, computeAnchoredPopoverPosition } from "./dropdown-logic.js";
import { renderDropdownPopover } from "./dropdown.js";
import { computeWrapColumns, countWrappedLines, wrapPlainText, wrapStyledSpans } from "./code-wrap.js";
import { isMarkdownFile, resolveRelativeMarkdownPath } from "./markdown-view-logic.js";
import {
  BLAME_GUTTER_WIDTH,
  BLAME_EXEC_TIMEOUT_MS,
  buildGitBlameArgs,
  parseGitBlamePorcelain,
  formatBlameGutterEntry,
  computeContextMenuPosition,
  createBlameCache,
} from "./git-blame-logic.js";
import { createMarkdownRenderCache, renderMarkdownToggleButton, renderMarkdownViewer } from "./markdown-view.js";
import { createModLogger, renderErrorFallbackCard } from "./diagnostics.js";

const reviewWrapCache = new WeakMap();
const REVIEW_ROW_HEIGHT = 20;
const REVIEW_HUNK_ROW_HEIGHT = 26;
const AGENT_JSONL_TAIL_BYTES = 393_216;
const AGENT_JSONL_HEAD_BYTES = DEFAULT_JSONL_HEAD_BYTES;
const SUBAGENT_JSONL_TAIL_BYTES = 131_072;
const MAX_SUBAGENT_JSONLS = 24;
const WORKTREE_CACHE_TTL_MS = 45_000;
const MAX_GIT_WORKTREE_FALLBACK_REPOS = 12;

function setBoundedCacheEntry(map, keyStr, value, maxEntries = 16) {
  if (!(map instanceof Map) || !keyStr) return;
  if (map.has(keyStr)) map.delete(keyStr);
  else if (map.size >= maxEntries) {
    const oldest = map.keys().next().value;
    if (oldest !== undefined) map.delete(oldest);
  }
  map.set(keyStr, value);
}

function encodeClaudeProjectDirSlug(cwd) {
  const normalized = String(cwd || "").trim().replace(/[\\/]+$/, "");
  if (!normalized) return "";
  return normalized.replace(/[^a-zA-Z0-9-]/g, "-");
}

function readPlainObject(val) {
  return val && typeof val === "object" && !Array.isArray(val) ? val : {};
}

function safeShared(key, fallback = null) {
  try {
    const val = shared(key);
    return val === undefined ? fallback : val;
  } catch {
    return fallback;
  }
}

function hcReadBounded(args, cx = null, timeoutMs = DEFAULT_HC_READ_TIMEOUT_MS) {
  return raceWithTimeout(
    hc(args).catch(() => null),
    timeoutMs,
    { fallback: null, timer: cx?.timer || null },
  );
}

function getSafeAppHome() {
  try {
    return typeof appHome === "function" ? appHome() : "";
  } catch {
    return "";
  }
}

const SESSION_BASELINE_CACHE = new Map(); // tabId -> { baseline, mtimeMs }
const MAX_BASELINE_CACHE_ENTRIES = 32;
let flowsBusOomDetected = false;

function cacheSessionBaseline(tabId, baseline, mtimeMs = 0) {
  if (!tabId || !baseline) return;
  if (SESSION_BASELINE_CACHE.size >= MAX_BASELINE_CACHE_ENTRIES && !SESSION_BASELINE_CACHE.has(tabId)) {
    const oldest = SESSION_BASELINE_CACHE.keys().next().value;
    if (oldest !== undefined) SESSION_BASELINE_CACHE.delete(oldest);
  }
  const prev = SESSION_BASELINE_CACHE.get(tabId);
  const nextMtime = Number(mtimeMs) > 0 ? Number(mtimeMs) : (Number(prev?.mtimeMs) || 0);
  SESSION_BASELINE_CACHE.set(tabId, { baseline, mtimeMs: nextMtime });
}

function getCachedSessionBaselineEntry(tabId) {
  const entry = SESSION_BASELINE_CACHE.get(tabId);
  if (!entry) return null;
  if (entry.baseline) return entry;
  return { baseline: entry, mtimeMs: 0 };
}

async function getDiskBaselineMtimeMs(appHomeDir, tabId) {
  const diskPath = getDiskSessionBaselinePath(appHomeDir, tabId);
  if (!diskPath || typeof fsPromises?.stat !== "function") return 0;
  try {
    const st = await fsPromises.stat(diskPath);
    return Number.isFinite(st?.mtimeMs) ? st.mtimeMs : 0;
  } catch {
    return 0;
  }
}

function safeReadFlows() {
  try {
    return readPlainObject(shared("goddard.flows"));
  } catch (err) {
    const msg = String(err?.message || err || "");
    if (!err || /out of memory/i.test(msg)) {
      flowsBusOomDetected = true;
    }
    return {};
  }
}

function mergeSessionBaselineIntoFlow(tabId, baseline, sessionRepos = null, force = false, diskMtimeMs = 0, worktreeBindings = undefined) {
  if (!tabId) return;
  const normalized = normalizeSessionBaseline(baseline);
  if (!normalized) return;
  cacheSessionBaseline(tabId, normalized, diskMtimeMs);
  const rawFlows = safeReadFlows();
  const liveTabIds = getLiveTabIdsSet();
  const flows = compactFlowsMap(rawFlows, liveTabIds);
  const hadLegacyBaseline = Object.values(rawFlows).some((f) => f && typeof f === "object" && Boolean(f.sessionBaseline));
  const prunedCount = Object.keys(rawFlows).length !== Object.keys(flows).length;
  const cur = flows[tabId] && typeof flows[tabId] === "object" ? flows[tabId] : {};
  const prevRepos = Array.isArray(cur.sessionRepos) ? cur.sessionRepos.map((r) => normPathStr(r)) : [];
  const nextRepos = Array.isArray(sessionRepos) ? sessionRepos.map((r) => normPathStr(r)).filter(Boolean) : null;
  const reposChanged = Boolean(nextRepos && (prevRepos.length !== nextRepos.length || prevRepos.some((r, idx) => r !== nextRepos[idx])));
  const prevBindingsJson = JSON.stringify(readPlainObject(cur.worktreeBindings));
  const nextBindingsObj = worktreeBindings !== undefined ? readPlainObject(worktreeBindings) : undefined;
  const bindingsChanged = Boolean(nextBindingsObj !== undefined && JSON.stringify(nextBindingsObj) !== prevBindingsJson);
  const nextRev = Number(normalized.rev) || 0;
  const metaChanged =
    force ||
    flowsBusOomDetected ||
    hadLegacyBaseline ||
    prunedCount ||
    cur.sessionStartedAt !== normalized.startedAt ||
    (Number(cur.baselineRev) || 0) !== nextRev;
  if (!metaChanged && !reposChanged && !bindingsChanged) return;
  flowsBusOomDetected = false;
  const updatedEntry = {
    ...cur,
    sessionStartedAt: normalized.startedAt,
    baselineRev: nextRev,
    ...(nextRepos ? { sessionRepos: nextRepos } : {}),
    updatedAt: Date.now(),
  };
  if (nextBindingsObj !== undefined) {
    if (Object.keys(nextBindingsObj).length > 0) {
      updatedEntry.worktreeBindings = nextBindingsObj;
    } else {
      delete updatedEntry.worktreeBindings;
    }
  }
  setShared("goddard.flows", {
    ...flows,
    [tabId]: updatedEntry,
  });
}

function persistFlowWorktreeBindings(tabId, nextBindings) {
  if (!tabId) return;
  const rawFlows = safeReadFlows();
  const liveTabIds = getLiveTabIdsSet();
  const flows = compactFlowsMap(rawFlows, liveTabIds);
  const cur = flows[tabId] && typeof flows[tabId] === "object" ? flows[tabId] : {};
  const cleanNext = readPlainObject(nextBindings);
  if (JSON.stringify(readPlainObject(cur.worktreeBindings)) === JSON.stringify(cleanNext)) return;
  const updated = { ...cur, updatedAt: Date.now() };
  if (Object.keys(cleanNext).length > 0) {
    updated.worktreeBindings = cleanNext;
  } else {
    delete updated.worktreeBindings;
  }
  setShared("goddard.flows", { ...flows, [tabId]: updated });
}

function getLiveTabIdsSet() {
  const allSpaces = spaces() || [];
  const ids = new Set();
  for (const s of allSpaces) {
    for (const t of s?.tabs || []) {
      if (t?.id) ids.add(t.id);
    }
  }
  return ids;
}

async function peekExistingSessionBaseline(sessionTabId, workspaceRoot, tabTermAddrs = [], cx = null, readTranscript = null) {
  if (!sessionTabId) return null;
  const normWs = normPathStr(workspaceRoot || "");
  const flows = safeReadFlows();
  const curFlow = readPlainObject(flows[sessionTabId]);
  const flowRev = Number(curFlow.baselineRev) || 0;
  const appHomeDir = getSafeAppHome();
  const diskMtime = appHomeDir ? await getDiskBaselineMtimeMs(appHomeDir, sessionTabId) : 0;

  const isWinWs = /^[a-zA-Z]:\//.test(normWs) || /^[a-zA-Z]:$/.test(normWs);
  const wsMatches = (a, b) => !a || !b || normCmpStr(a, isWinWs) === normCmpStr(b, isWinWs);

  const cachedEntry = getCachedSessionBaselineEntry(sessionTabId);
  const cached = normalizeSessionBaseline(cachedEntry?.baseline);
  if (
    cached &&
    wsMatches(cached.workspaceRoot, normWs) &&
    (cached.rev || 0) >= flowRev &&
    (!diskMtime || !cachedEntry?.mtimeMs || diskMtime <= cachedEntry.mtimeMs)
  ) {
    return { baseline: cached, dirtyChanged: false };
  }

  const rawExisting = curFlow.sessionBaseline;
  const existing = normalizeSessionBaseline(rawExisting);
  if (
    existing &&
    wsMatches(existing.workspaceRoot, normWs) &&
    (existing.rev || 0) >= flowRev &&
    !diskMtime
  ) {
    cacheSessionBaseline(sessionTabId, existing, 0);
    return { baseline: existing, dirtyChanged: true };
  }

  if (appHomeDir) {
    const fromTab = await readDiskSessionBaseline(appHomeDir, sessionTabId, workspaceRoot, [], false, fsPromises);
    if (fromTab) {
      cacheSessionBaseline(sessionTabId, fromTab, diskMtime);
      return { baseline: fromTab, dirtyChanged: false };
    }
    if (Array.isArray(tabTermAddrs) && tabTermAddrs.length > 0) {
      const transcript = typeof readTranscript === "function"
        ? await readTranscript()
        : (await Promise.all(
            tabTermAddrs.slice(0, 2).map((addr) => hcReadBounded(["read", "--lines", "100", addr], cx))
          )).map(extractHcReadText).filter(Boolean).join("\n");
      const resumeKey = extractResumeKeyFromTranscript(transcript, workspaceRoot);
      if (resumeKey) {
        const fromResume = await readDiskSessionBaseline(
          appHomeDir,
          sessionTabId,
          workspaceRoot,
          [],
          { resumeKey, hasResumeCommand: true },
          fsPromises
        );
        if (fromResume) {
          cacheSessionBaseline(sessionTabId, fromResume, 0);
          return { baseline: fromResume, dirtyChanged: true, resumeKey };
        }
      }
    }
  }

  return null;
}

async function resolveOrInitSessionBaseline(sessionTabId, serviceResults, tabTermAddrs, workspaceRoot, preloaded = null, cx = null, readTranscript = null) {
  if (!sessionTabId) return { baseline: null, isFresh: false, anchored: false, dirtyChanged: false, primaryBranch: "" };
  const normWs = normPathStr(workspaceRoot || "");
  const isWinWs = /^[a-zA-Z]:\//.test(normWs) || /^[a-zA-Z]:$/.test(normWs);
  const primaryService = (serviceResults || []).find((r) => normCmpStr(r.service?.root, isWinWs) === normCmpStr(normWs, isWinWs))
    || (serviceResults || []).find((r) => r.branch)
    || null;
  const primaryBranch = String(primaryService?.branch || "").trim();
  const candidateBranches = Array.from(
    new Set((serviceResults || []).map((r) => String(r.branch || r.service?.branch || "").trim()).filter(Boolean))
  );

  const existingHit = preloaded || await peekExistingSessionBaseline(sessionTabId, workspaceRoot, tabTermAddrs, cx, readTranscript);
  if (existingHit?.baseline) {
    return {
      baseline: existingHit.baseline,
      isFresh: false,
      anchored: false,
      dirtyChanged: Boolean(existingHit.dirtyChanged),
      primaryBranch,
      resumeKey: existingHit.resumeKey || "",
    };
  }

  const appHomeDir = getSafeAppHome();
  let resumeKey = "";
  if (appHomeDir && Array.isArray(tabTermAddrs) && tabTermAddrs.length > 0) {
    const transcript = typeof readTranscript === "function"
      ? await readTranscript()
      : (await Promise.all(
          tabTermAddrs.slice(0, 2).map((addr) => hcReadBounded(["read", "--lines", "100", addr], cx))
        )).map(extractHcReadText).filter(Boolean).join("\n");
    resumeKey = extractResumeKeyFromTranscript(transcript, workspaceRoot);
    if (resumeKey) {
      const fromResume = await readDiskSessionBaseline(
        appHomeDir,
        sessionTabId,
        workspaceRoot,
        candidateBranches,
        { resumeKey, hasResumeCommand: true },
        fsPromises
      );
      if (fromResume) {
        cacheSessionBaseline(sessionTabId, fromResume, 0);
        return { baseline: fromResume, isFresh: false, anchored: false, dirtyChanged: true, primaryBranch, resumeKey };
      }
    }
  }

  const flows = safeReadFlows();
  const curFlow = readPlainObject(flows[sessionTabId]);
  const { startedAt, anchored } = resolveSessionStartTime(curFlow);
  const baseline = buildFreshSessionBaseline(serviceResults, {
    workspaceRoot: normWs,
    startedAt,
    anchored,
    rev: Number(curFlow.baselineRev) || 0,
  });
  cacheSessionBaseline(sessionTabId, baseline, 0);
  return { baseline, isFresh: true, anchored, dirtyChanged: true, primaryBranch, resumeKey };
}

function location() {
  const space = (spaces() || []).find((s) => s.active) || null;
  const f = focused();
  const allPanes = panes() || [];
  const storedAgentTabs = readPlainObject(safeShared("goddard.spaceAgentTabs", {}));
  const sessionTabId = resolveSessionAgentTabId(space, allPanes, storedAgentTabs);
  const spaceTabs = new Set((space?.tabs ?? []).map((t) => t.id));
  const spacePanes = allPanes.filter((p) => spaceTabs.has(p.tab));
  const focusedPane = f?.pane ? spacePanes.find((p) => p.pane === f.pane) : null;
  // Anchor to sessionTabId's primary pane before focused split-pane cwd so focusing an auxiliary
  // split terminal in another directory never flips key() and wipes review state.
  const sessionTabPane = sessionTabId ? spacePanes.find((p) => p.tab === sessionTabId && p.cwd) : null;
  const pane =
    sessionTabPane ||
    (focusedPane?.cwd ? focusedPane : null) ||
    spacePanes.find((p) => p.cwd) ||
    focusedPane ||
    null;
  const on = pane?.machine || space?.machine || null;
  const isWin = !on && window()?.platform === "windows";
  const workspaceRoot = resolveWorkspaceRoot({
    spaceFolder: space?.folder,
    paneCwd: pane?.cwd,
    on,
    isWindows: isWin,
    appHomeDir: getSafeAppHome(),
  });

  return { cwd: workspaceRoot, paneCwd: pane?.cwd || null, on, spaceId: space?.id ?? null, tabId: sessionTabId };
}

const key = () => {
  const loc = location();
  return JSON.stringify({ cwd: loc.cwd, on: loc.on, spaceId: loc.spaceId, tabId: loc.tabId });
};

// Reads write nothing under .git (no index refresh or lock, no fsmonitor cookie):
// the folder watch would see it, and every refresh would start the next one.
const READ = READ_GIT_FLAGS;
const countLines = (text) => text ? text.split("\n").length - Number(text.endsWith("\n")) : 0;

function getDiffColors(t) {
  const p = resolveEditorialPalette(t);
  return { add: p.diffAddFg, del: p.diffDelFg };
}

function getDiffTheme(t) {
  const p = resolveEditorialPalette(t);
  return {
    add: p.diffAddFg,
    del: p.diffDelFg,
    addEdge: p.instrumentGreen,
    delEdge: p.signalRed,
    addBg: p.diffAddBg,
    delBg: p.diffDelBg,
    addHover: withHexAlpha(p.instrumentGreen, p.isDark ? "33" : "24"),
    delHover: withHexAlpha(p.signalRed, p.isDark ? "33" : "24"),
  };
}

function syntaxTokenColor(kind, t) {
  return diffSyntaxTokenColor(kind, t);
}

const REPO_CACHE_TTL_MS = 120000;
const BUS_MAX_AGE_MS = 90000;
const WATCH_DEBOUNCE_MS = 800;
const TRANSCRIPT_THROTTLE_MS = 4000;

function findLayoutNode(node, id) {
  if (!node || typeof node !== "object") return null;
  if (node.id === id) return node;
  for (const child of node.children ?? []) {
    const found = findLayoutNode(child, id);
    if (found) return found;
  }
  return null;
}

function findChangesBlock(node) {
  if (!node || typeof node !== "object") return null;
  if (node.content?.mod === "changes-review") return node;
  for (const child of node.children ?? []) {
    const found = findChangesBlock(child);
    if (found) return found;
  }
  return null;
}

function isChangesVisible() {
  const root = layout();
  if (!root || typeof root !== "object") return false;
  const panel = findLayoutNode(root, "panel");
  const body = findLayoutNode(root, "panel-body");
  if (panel && body) {
    return !panel.hidden && body.active === "changes";
  }
  const block = findChangesBlock(root);
  return block ? !block.hidden : false;
}

async function safeExists(p) {
  try {
    return Boolean(await exists(p));
  } catch {
    return false;
  }
}

// Workspace-capable file reader: Herdr's `fs/promises` is home-scoped (`~`), so workspaces
// stored outside `~` (e.g. `C:\Dev\...`, `D:\...`, `/opt/...`) reject `fs/promises` reads.
// `herdr.readTextFile` reaches any workspace path natively with zero subprocess spawns.
async function readWorkspaceFile(p, encoding = "utf8") {
  if (typeof fsPromises?.readFile === "function") {
    try {
      const raw = await fsPromises.readFile(p, encoding);
      if (typeof raw === "string") return raw;
    } catch {}
  }
  if (typeof readTextFile === "function") {
    const text = await readTextFile(p, { on: null }).catch(() => null);
    if (typeof text === "string") return text;
  }
  throw new Error(`Unable to read workspace file: ${p}`);
}

const WORKSPACE_FS = {
  ...fsPromises,
  readFile: readWorkspaceFile,
};

async function isLocalGitRootDir(dirPath) {
  if (!dirPath) return false;
  if (await safeExists(join(dirPath, ".git"))) return true;
  if (typeof readTextFile === "function") {
    // Linked worktree -> `<dir>/.git` is a `gitdir:` text file.
    // Standard repository -> `<dir>/.git/HEAD` is a text file.
    const gitPointer = await readTextFile(join(dirPath, ".git"), { on: null }).catch(() => null);
    if (typeof gitPointer === "string" && /^\s*gitdir:/mi.test(gitPointer)) return true;
    const headText = await readTextFile(join(dirPath, ".git", "HEAD"), { on: null }).catch(() => null);
    if (typeof headText === "string" && headText.trim().length > 0) return true;
  }
  return false;
}

async function safeReaddir(p, opts) {
  return safeReaddirEntries(readdir, p, opts);
}

const DISCOVER_FS_CONCURRENCY = 8;

async function fsScanRepos(targetRoot, depth2 = true) {
  if (!targetRoot) return [];
  // Short-circuit immediately when targetRoot is itself a git repository:
  // never traverse depth-1/depth-2 subdirectories inside an already-identified repo.
  if (await safeExists(join(targetRoot, ".git"))) {
    return [targetRoot];
  }
  if (await isLocalGitRootDir(targetRoot)) {
    return [targetRoot];
  }
  const level1 = await safeReaddir(targetRoot, { withFileTypes: true });
  let level1Names = extractScanDirNames(level1, DISCOVER_SKIP_DIRS);
  if (!level1Names) {
    const level1Plain = await safeReaddir(targetRoot);
    level1Names = extractScanDirNames(level1Plain, DISCOVER_SKIP_DIRS);
  }
  if (!level1Names) return null;
  const found = [];
  await runWithConcurrency(level1Names, DISCOVER_FS_CONCURRENCY, async (name1) => {
    const p1 = join(targetRoot, name1);
    if (await safeExists(join(p1, ".git"))) {
      found.push(p1);
      return;
    }
    if (!depth2) return;
    const level2 = await safeReaddir(p1, { withFileTypes: true });
    let level2Names = extractScanDirNames(level2, DISCOVER_SKIP_DIRS);
    if (!level2Names) {
      const level2Plain = await safeReaddir(p1);
      level2Names = extractScanDirNames(level2Plain, DISCOVER_SKIP_DIRS);
    }
    if (!level2Names) return;
    await runWithConcurrency(level2Names, DISCOVER_FS_CONCURRENCY, async (name2) => {
      const p2 = join(p1, name2);
      if (await safeExists(join(p2, ".git"))) {
        found.push(p2);
      }
    });
  });
  return found;
}

async function findLocalGitRoot(startDir, maxDepth = 16, knownRoots = [], isWindowsHint = false) {
  let cur = normPathStr(startDir);
  if (!cur) return null;
  if (Array.isArray(knownRoots) && knownRoots.length > 0) {
    let bestKnown = "";
    for (const rawRoot of knownRoots) {
      const normRoot = normPathStr(rawRoot);
      if (!normRoot) continue;
      if (isSameOrChildPath(cur, normRoot, isWindowsHint) && normRoot.length > bestKnown.length) {
        bestKnown = normRoot;
      }
    }
    if (bestKnown) return bestKnown;
  }
  for (let i = 0; i < maxDepth && cur; i++) {
    if (await isLocalGitRootDir(cur)) return cur;
    const idx = cur.lastIndexOf("/");
    if (idx <= 0) break;
    const parent = cur.slice(0, idx);
    if (!parent || parent === cur || /^[A-Za-z]:$/.test(parent)) break;
    cur = parent;
  }
  return null;
}

async function discoverRepos(workspaceRoot, on, isWindows = false, extraCwds = [], execFn = exec) {
  if (!workspaceRoot) return [];

  let discovered = [];
  const normWorkspace = normPathStr(workspaceRoot);

  const scanRoot = async (targetRoot, depth2 = true) => {
    if (!targetRoot) return [];
    if (!on) {
      const fsResult = await fsScanRepos(targetRoot, depth2);
      if (fsResult !== null) return fsResult;
    }

    if (isWindows) {
      try {
        const escaped = targetRoot.replace(/'/g, "''");
        const psScript = `
          $root = '${escaped}';
          if (Test-Path -LiteralPath (Join-Path $root '.git')) { Write-Output $root; exit 0 };
          $skip = @('node_modules','target','dist','build','.git','vendor','.venv','__pycache__','.next','.nuxt','.idea','.vscode','.gradle','.cache','out','bin','obj','coverage','tmp','temp');
          $res = @();
          foreach ($d1 in (Get-ChildItem -LiteralPath $root -Directory -Force -ErrorAction SilentlyContinue)) {
            if ($skip -contains $d1.Name) { continue };
            if (Test-Path -LiteralPath (Join-Path $d1.FullName '.git')) { $res += $d1.FullName; continue };
            ${depth2 ? "foreach ($d2 in (Get-ChildItem -LiteralPath $d1.FullName -Directory -Force -ErrorAction SilentlyContinue)) { if ($skip -contains $d2.Name) { continue }; if (Test-Path -LiteralPath (Join-Path $d2.FullName '.git')) { $res += $d2.FullName } }" : ""}
          };
          $res | Select-Object -Unique
        `.trim();
        const r = await execFn("powershell", ["-NoProfile", "-Command", psScript], { on, timeout: DEFAULT_GIT_EXEC_TIMEOUT_MS }).catch(() => null);
        if (r && r.code === 0 && r.stdout) {
          return r.stdout.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
        }
      } catch {}
      return [];
    }
    const script = depth2
      ? 'root="$1"; if [ -e "$root/.git" ]; then printf "%s\\n" "$root"; exit 0; fi; for d in "$root"/* "$root"/*/*; do [ -e "$d/.git" ] || continue; case "$d" in */node_modules/*|*/target/*|*/dist/*|*/build/*|*/.git/*|*/vendor/*|*/.venv/*) continue ;; esac; printf "%s\\n" "$d"; done'
      : 'root="$1"; for d in "$root"/*; do [ -e "$d/.git" ] || continue; case "$d" in */node_modules/*|*/target/*|*/dist/*|*/build/*|*/.git/*|*/vendor/*|*/.venv/*) continue ;; esac; printf "%s\\n" "$d"; done';
    try {
      const r = await execFn("sh", ["-c", script, "repos", targetRoot], { on, timeout: DEFAULT_GIT_EXEC_TIMEOUT_MS }).catch(() => null);
      if (r && r.code === 0 && r.stdout) {
        return r.stdout.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
      }
    } catch {}
    return [];
  };

  discovered = await scanRoot(workspaceRoot, true);

  let repoPaths = [];
  for (const p of discovered) {
    const norm = normPathStr(p);
    if (norm && !repoPaths.some(r => normCmpStr(r, isWindows) === normCmpStr(norm, isWindows))) {
      repoPaths.push(norm);
    }
  }

  if (repoPaths.length === 0) {
    const localTop = !on ? await findLocalGitRoot(workspaceRoot) : null;
    if (localTop) {
      repoPaths = [localTop];
    } else {
      const top = await exec("git", [...READ, "rev-parse", "--show-toplevel"], { cwd: workspaceRoot, on, timeout: DEFAULT_GIT_EXEC_TIMEOUT_MS }).catch(() => null);
      if (top && top.code === 0 && top.stdout.trim()) {
        repoPaths = [normPathStr(top.stdout.trim())];
      }
    }
  }

  // If workspaceRoot itself is a single repo (or inside one), also check sibling repos in its parent folder
  const isSingleRepoRoot =
    repoPaths.length === 1 &&
    isSameOrChildPath(normWorkspace, repoPaths[0], isWindows);
  if (isSingleRepoRoot) {
    const parentDir = getParentDir(repoPaths[0]);
    if (parentDir) {
      const siblings = await scanRoot(parentDir, false);
      for (const s of siblings) {
        const normS = normPathStr(s);
        if (normS && !repoPaths.some(r => normCmpStr(r, isWindows) === normCmpStr(normS, isWindows))) {
          repoPaths.push(normS);
        }
      }
    }
  }

  // Also check any extra pane cwds in the active space that may point to other modified repos
  for (const extra of extraCwds || []) {
    if (!extra) continue;
    const normExtra = normPathStr(extra);
    if (!normExtra || repoPaths.some(r => isSameOrChildPath(normExtra, r, isWindows))) continue;
    const localTop = !on ? await findLocalGitRoot(extra) : null;
    if (localTop) {
      if (!repoPaths.some(r => normCmpStr(r, isWindows) === normCmpStr(localTop, isWindows))) repoPaths.push(localTop);
      continue;
    }
    const top = await exec("git", [...READ, "rev-parse", "--show-toplevel"], { cwd: extra, on, timeout: DEFAULT_GIT_EXEC_TIMEOUT_MS }).catch(() => null);
    if (top && top.code === 0 && top.stdout.trim()) {
      const normTop = normPathStr(top.stdout.trim());
      if (normTop && !repoPaths.some(r => normCmpStr(r, isWindows) === normCmpStr(normTop, isWindows))) repoPaths.push(normTop);
    }
  }

  const services = repoPaths.map(repoRoot => {
    const isInsideWorkspace = isSameOrChildPath(repoRoot, normWorkspace, isWindows);
    let relPath = "";
    if (normCmpStr(repoRoot, isWindows) !== normCmpStr(normWorkspace, isWindows) && isInsideWorkspace) {
      relPath = repoRoot.slice(normWorkspace.length + 1);
    }
    const name = repoRoot.split("/").filter(Boolean).pop() || "root";
    const id = relPath || (normCmpStr(repoRoot, isWindows) === normCmpStr(normWorkspace, isWindows) ? "." : (isInsideWorkspace ? name : `../${name}`));
    return {
      id,
      name,
      relPath,
      root: repoRoot,
      isSibling: !isInsideWorkspace,
    };
  });

  return services;
}

async function loadServiceSessionSnapshot(service, on, opts = {}, execFn = exec) {
  return collectServiceSessionSnapshot(service, on, opts, { exec: execFn, fsPromises: WORKSPACE_FS });
}

function readFlows() {
  return safeReadFlows();
}

function readAllActiveDiffs() {
  return readPlainObject(safeShared("changes-review.activeDiff", {}));
}

function readActiveDiff(spaceId) {
  if (!spaceId) return null;
  const all = readAllActiveDiffs();
  const entry = all[spaceId];
  return entry && typeof entry === "object" && !Array.isArray(entry) ? entry : null;
}

function writeActiveDiff(spaceId, state) {
  if (!spaceId) return null;
  const all = readAllActiveDiffs();
  setShared("changes-review.activeDiff", { ...all, [spaceId]: state });
  return state;
}

function buildFileDescriptor(f) {
  if (!f) return null;
  return {
    key: f.key,
    path: f.path,
    ...(f.oldPath ? { oldPath: f.oldPath } : {}),
    displayPath: f.displayPath || f.path,
    repoRoot: f.repoRoot || "",
    serviceId: f.serviceId || ".",
    serviceName: f.serviceName || "root",
    relPrefix: f.relPrefix || "",
    status: f.status || "M",
    workingStatus: f.workingStatus || "",
    inWorkingTree: Boolean(f.inWorkingTree),
    hasHead: Boolean(f.hasHead),
    headHash: f.headHash || "",
    baseRef: f.baseRef || "",
    baseHash: f.baseHash || "",
    baseSource: f.baseSource || "",
    fresh: Boolean(f.fresh),
    binary: Boolean(f.binary),
    add: Number(f.add) || 0,
    del: Number(f.del) || 0,
    sig: f.sig || "",
    mtimeMs: Number(f.mtimeMs) || 0,
  };
}

function buildServiceSummary(s) {
  if (!s) return null;
  const workingCount = Number(s.workingCount) || 0;
  return {
    id: s.id,
    name: s.name,
    relPath: s.relPath || "",
    root: s.root || "",
    isSibling: Boolean(s.isSibling),
    branch: s.branch || "",
    baseRef: s.baseRef || "",
    baseHash: s.baseHash || "",
    workingCount,
    aheadCount: Number(s.aheadCount) || 0,
    dirty: workingCount > 0,
  };
}

function findReviewTabInSpace(spaceId, allSpaces = null, allPanesList = null) {
  if (!spaceId) return null;
  const sList = allSpaces || spaces() || [];
  const pList = allPanesList || panes() || [];
  const space = sList.find((s) => s.id === spaceId) || null;
  if (!space) return null;
  const spaceTabIds = new Set((space.tabs || []).map((t) => t.id));
  const pane = pList.find((p) => p && spaceTabIds.has(p.tab) && p.mod === "changes-review") || null;
  return pane ? { tabId: pane.tab, paneId: pane.pane, space } : null;
}

function getActiveSpaceAndTab() {
  const allSpaces = spaces() || [];
  const allPanes = panes() || [];
  const activeSpace = allSpaces.find((s) => s.active) || null;
  const activeTab = activeSpace?.tabs?.find((t) => t.active) || null;
  const storedAgentTabs = readPlainObject(safeShared("goddard.spaceAgentTabs", {}));
  const sessionTabId = resolveSessionAgentTabId(activeSpace, allPanes, storedAgentTabs);
  return { activeSpace, activeTab, activeTabId: activeTab?.id || null, sessionTabId };
}

function updateTabFlow(tabId, mutator, workspaceRoot = "") {
  if (!tabId) return null;
  const flows = readFlows();
  const prev = flows[tabId] || {
    tabId,
    workspaceRoot: workspaceRoot || "",
    stage: "plan",
    ticket: null,
    derivedTitle: null,
    manualTitle: false,
    leadTerminal: null,
    reviewedFiles: {},
    updatedAt: 0,
  };
  const patch = typeof mutator === "function" ? mutator(prev) : mutator;
  if (!patch || typeof patch !== "object") return prev;
  const nextFlow = {
    ...prev,
    ...patch,
    tabId,
    workspaceRoot: prev.workspaceRoot || workspaceRoot || "",
    updatedAt: Date.now(),
  };
  setShared("goddard.flows", { ...flows, [tabId]: nextFlow });
  return nextFlow;
}

export default class ChangesReview extends View {
  init(initProps, cx) {
    const p = initProps ?? props();
    this.viewerProps = p || null;
    this.isViewer = p?.role === "viewer";
    this.logger = createModLogger("changes-review");
    this.logger.lifecycle("mod.init", { mode: this.isViewer ? "viewer" : "panel" }, cx);
    safeReadFlows();
    if (flowsBusOomDetected && cx?.timer?.after) {
      cx.timer.after(0, () => {
        if (!flowsBusOomDetected) return;
        flowsBusOomDetected = false;
        try {
          setShared("goddard.flows", {});
        } catch {}
      });
    }

    this.files = [];
    this.allSessionFiles = [];
    this.rows = [];
    this.diffWidth = 300;
    this.panelWidth = 420;
    this.viewerWidth = 900;
    this.diffViewportWidth = 0;
    this.diffViewportHeight = 0;
    this.diffScrollPx = 0;
    this.diffScrollbarDrag = null;
    this.focusCommentTask = null;
    this.handle = cx.focus_handle();
    this.bottomTab = "review"; // "review" | "commit"
    this.reviews = []; // Cached mirror of shared("goddard.reviewNotes")[sessionKey]
    this.activeComment = null; // { fileKey, serviceId, serviceName, repoRoot, file, displayPath, line, side, baseRef, snippet }
    this.commentText = "";
    this.sendingReview = false;
    this.sendingInlineComment = false;
    this.busy = false;
    this.pendingRefresh = false;
    this.pendingRefreshForce = false;
    this.pendingRefreshSignals = false;
    this.watchDebounceRefreshSignals = false;
    this.refreshGen = 0;
    this.refreshPhase = "";
    this.refreshWatchdogTask = null;
    this.viewerSourceLines = null;
    this.viewerSourceKey = "";
    this.viewerSourceFilePath = "";
    this.viewerExpandingGapId = null;
    this.reviewCtrlHeld = false;
    this.reviewHoveredTokenKey = null;
    this.hoveredDiffRowKey = null;
    this.reviewNavDisambig = null;
    this.reviewNavNotice = null;
    this.reviewNavLoading = null;
    this.reviewNavSeq = 0;
    this.reviewHighlightRowIndex = null;
    this.reviewHighlightLine = null;
    this.reviewHighlightCol = null;
    this.reviewHighlightSymbol = null;
    this.reviewHighlightSide = null;
    this.reviewHighlightTask = null;
    this.reviewNoticeTask = null;
    this.reviewNavLoadingTask = null;
    this.reviewNavDropdownScroll = ScrollHandle.new();
    this._reviewContainerBounds = null;
    this._reviewLastPointer = null;
    this._pendingTokenPointerDown = null;
    this.localReviewedFiles = new Set();
    this.localReviewedMeta = {};

    // Multi-repository & Git inspection state
    this.workspaceRoot = null;
    this.services = [];
    this.lastPublishedServicesSig = null;
    this.hostIsWindows = window()?.platform === "windows";
    this.watchedRoots = new Map();
    this.watchDebounceTask = null;
    this.candidateCacheMap = new Map();
    this.pollTickCount = 0;
    this.baseRefCache = new Map();
    this.cleanSnapshotCache = new Map();
    this.workspaceWorktreeMainRoot = "";
    this.workspaceWorktrees = [];
    this.activeWorkspaceWorktree = null;
    this.activeSessionWorktrees = [];
    this.workspaceIsDirectWorktree = false;
    this.worktreePickerOpen = false;
    this.activeRefreshCount = 0;
    this.lastTimeoutAt = 0;
    this.consecutiveTimeouts = 0;
    this.lastTranscriptScan = { ts: 0, sig: "", text: "", editedPaths: [], worktreeAddTargets: [] };
    this.agentJsonlPathCache = new Map();
    this.agentJsonlSignalsCache = new Map();
    this.linkedWorktreeCache = new Map();
    this.contextStateCache = new Map();
    this.lastWatchTargets = [];
    this.contextSwitchTask = null;
    this.needsContextActivation = false;
    this.lastObservedAgentSig = "";
    this.lastConsumedBusTs = 0;
    this.lastConsumedBusSig = "";
    this.renderRefreshTask = null;
    this.renderRefreshSignals = false;
    this.agentTabSyncTask = null;
    this.sharedSyncTask = null;
    this.viewerLoadTask = null;
    this.pollTask = null;
    this.viewerLoadedKey = "";
    this.viewerScheduledKey = "";
    this.viewerLoading = false;
    this._viewerClosed = false;
    this.viewerMarkdownRendered = false;
    this.viewerMarkdownFileId = "";
    this.viewerMarkdownLoadedKey = "";
    this.viewerMarkdownLoadedToken = "";
    this.viewerMarkdownLoading = false;
    this.viewerMarkdownError = "";
    this.viewerMarkdownNotice = "";
    this.viewerMarkdownPrepared = null;
    this.viewerMarkdownLoadGen = 0;
    this.viewerMarkdownRawCache = new Map();
    this.viewerMarkdownRenderCache = createMarkdownRenderCache(16);
    this.viewerBlameEnabled = false;
    this.viewerBlameLoading = false;
    this.viewerBlameMap = null;
    this.viewerBlameKey = "";
    this.viewerBlameGen = 0;
    this.viewerBlameCache = createBlameCache(16);
    this.viewerContextMenu = null;
    this.viewerMarkdownReloadNonces = new Map();
    this.viewerMarkdownLastKeyByFileId = new Map();
    this.lastRequestSeq = 0;
    this.lastHandledSeq = 0;
    this.panelNote = null;
    this.viewerNote = null;
    this.wasVisible = !this.isViewer && isChangesVisible();
    this.hasLoadedOnce = false;
    this.needsRefreshOnShow = false;
    this.diffResizeTask = null;
    this.showAllWorkingChanges = false;
    this.hiddenPreExistingCount = 0;
    this.lastCandidateRoots = [];
    this.lastPrimaryBranch = "";
    this.lastRefreshSummarySig = "";

    // Git commit input
    this.message = "";
    this.input = InputState.new({ placeholder: "Commit message" });
    this.input.on("change", (_e, cx) => {
      const hadMessage = Boolean(this.message.trim());
      this.message = this.input.value();
      if (hadMessage !== Boolean(this.message.trim())) cx.notify();
    });
    this.input.on("submit", (_e, cx) => this.commit(cx));
    this.input.on("focus", (_e, cx) => { this.typingCommit = true; cx.notify(); });
    this.input.on("blur", (_e, cx) => { this.typingCommit = false; cx.notify(); });

    // Inline review comment textarea (fixed box height for virtual list stability)
    this.commentInput = TextareaState.new({ placeholder: "Add a review note…", rows: 3 });
    this.commentInput.set_soft_wrap(true);
    this.commentInput.on("change", (_e, cx) => {
      const hadText = Boolean(this.commentText.trim());
      this.commentText = this.commentInput.value();
      if (hadText !== Boolean(this.commentText.trim())) cx.notify();
    });
    this.commentInput.on("submit", (_e, cx) => this.saveActiveComment(cx));
    this.commentInput.on("focus", (_e, cx) => { this.typingComment = true; cx.notify(); });
    this.commentInput.on("blur", (_e, cx) => { this.typingComment = false; cx.notify(); });

    if (!this.isViewer) {
      this.logger?.startEventLoopMonitor?.(cx, { getPhase: () => this.refreshPhase });
      if (this.wasVisible) this.refresh(cx);
      this.pollTask = cx.timer.every(30000, (cx) => {
        if (!isChangesVisible()) return;
        this.pollTickCount = (this.pollTickCount || 0) + 1;
        const activeAgent = this.findActiveAgent();
        const termEntry = activeAgent?.address
          ? (terminals() || []).find((tm) => tm.address === activeAgent.address)
          : null;
        const agentStatus = activeAgent?.status || termEntry?.status || "idle";
        if (
          !shouldRunBackgroundPoll({
            tickCount: this.pollTickCount,
            isRemote: Boolean(this.on),
            watcherCount: this.watchedRoots?.size || 0,
            hasError: Boolean(this.error),
            hasLoadedOnce: Boolean(this.hasLoadedOnce),
            agentStatus,
          })
        ) {
          return;
        }
        this.refresh(cx);
      });
    }
  }

  close() {
    this._viewerClosed = true;
    try { this.logger?.dispose?.(); } catch {}
    this.resetViewerMarkdownState(true);
    try { this.renderRefreshTask?.cancel?.(); } catch {}
    this.renderRefreshTask = null;
    this.renderRefreshSignals = false;
    try { this.contextSwitchTask?.cancel?.(); } catch {}
    this.contextSwitchTask = null;
    try { this.refreshWatchdogTask?.cancel?.(); } catch {}
    this.refreshWatchdogTask = null;
    try { this.watchDebounceTask?.cancel?.(); } catch {}
    this.watchDebounceTask = null;
    this.watchDebounceRefreshSignals = false;
    this.pendingRefreshSignals = false;
    try { this.agentTabSyncTask?.cancel?.(); } catch {}
    this.agentTabSyncTask = null;
    try { this.sharedSyncTask?.cancel?.(); } catch {}
    this.sharedSyncTask = null;
    try { this.viewerLoadTask?.cancel?.(); } catch {}
    this.viewerLoadTask = null;
    try { this.diffResizeTask?.cancel?.(); } catch {}
    this.diffResizeTask = null;
    try { this.focusCommentTask?.cancel?.(); } catch {}
    this.focusCommentTask = null;
    try { this.reviewHighlightTask?.cancel?.(); } catch {}
    this.reviewHighlightTask = null;
    try { this.reviewNoticeTask?.cancel?.(); } catch {}
    this.reviewNoticeTask = null;
    try { this.reviewNavLoadingTask?.cancel?.(); } catch {}
    this.reviewNavLoadingTask = null;
    try { this.reviewNavDropdownScroll?.release?.(); } catch {}
    this.reviewNavDropdownScroll = null;
    this.reviewCtrlHeld = false;
    this.reviewHoveredTokenKey = null;
    this.hoveredDiffRowKey = null;
    this.reviewNavDisambig = null;
    this.reviewNavNotice = null;
    this.reviewNavLoading = null;
    this.sendingInlineComment = false;
    this.reviewHighlightRowIndex = null;
    this.reviewHighlightLine = null;
    this.reviewHighlightCol = null;
    this.reviewHighlightSymbol = null;
    this.reviewHighlightSide = null;
    this._reviewContainerBounds = null;
    this._reviewLastPointer = null;
    this._pendingTokenPointerDown = null;
    this.diffScrollbarDrag = null;
    this.viewerSourceLines = null;
    this.viewerSourceKey = "";
    this.viewerSourceFilePath = "";
    this.viewerExpandingGapId = null;
    try { this.pollTask?.cancel?.(); } catch {}
    this.pollTask = null;
    this.stopAllWatchers();
    this.agentJsonlPathCache?.clear?.();
    this.agentJsonlSignalsCache?.clear?.();
    this.linkedWorktreeCache?.clear?.();
    this.contextStateCache?.clear?.();
    this.lastWatchTargets = [];
    this.activeSessionWorktrees = [];
    this.lastObservedAgentSig = "";
    try { this.input?.release(); } catch {}
    try { this.commentInput?.release(); } catch {}
  }

  isViewerMode() {
    const p = props() || this.viewerProps;
    return p?.role === "viewer" || this.isViewer;
  }

  getSessionContext() {
    const vp = props() || this.viewerProps || {};
    const allSpaces = spaces() || [];
    const allPanes = panes() || [];
    const storedAgentTabs = readPlainObject(safeShared("goddard.spaceAgentTabs", {}));

    if (this.isViewerMode()) {
      const targetSpaceId = vp.spaceId || null;
      const space = (targetSpaceId && allSpaces.find((s) => s.id === targetSpaceId)) || allSpaces.find((s) => s.active) || null;
      const spaceId = space?.id || targetSpaceId || "default";
      const diff = readActiveDiff(spaceId);
      const sourceTabId =
        diff?.sourceTabId ||
        vp.sourceTabId ||
        resolveSessionAgentTabId(space, allPanes, storedAgentTabs) ||
        null;
      const workspaceRoot = diff?.workspaceRoot || space?.folder || this.workspaceRoot || "";
      return {
        space,
        spaceId,
        sourceTabId,
        workspaceRoot,
        notesKey: getSessionNotesKey(spaceId, sourceTabId),
      };
    }

    const { activeSpace, sessionTabId } = getActiveSpaceAndTab();
    const spaceId = activeSpace?.id || "default";
    const sourceTabId = sessionTabId || null;
    return {
      space: activeSpace,
      spaceId,
      sourceTabId,
      workspaceRoot: this.workspaceRoot || activeSpace?.folder || "",
      notesKey: getSessionNotesKey(spaceId, sourceTabId),
    };
  }

  recordActiveTerminalTabNow() {
    const allSpaces = spaces() || [];
    const allPanes = panes() || [];
    const activeSpace = allSpaces.find((s) => s.active);
    if (!activeSpace?.id) return;
    const activeTab = (activeSpace.tabs || []).find((t) => t.active);
    if (!activeTab?.id) return;
    const hasTerminal = allPanes.some((p) => p.tab === activeTab.id && Boolean(p.terminal));
    if (!hasTerminal) return;
    const prev = readPlainObject(safeShared("goddard.spaceAgentTabs", {}));
    if (prev[activeSpace.id] === activeTab.id) return;
    setShared("goddard.spaceAgentTabs", { ...prev, [activeSpace.id]: activeTab.id });
  }

  scheduleAgentTabSync(cx) {
    if (this.agentTabSyncTask || !cx?.timer) return;
    this.agentTabSyncTask = cx.timer.after(0, () => {
      this.agentTabSyncTask = null;
      this.recordActiveTerminalTabNow();
    });
  }

  scheduleSharedSync(cx, opts = {}) {
    if (this.sharedSyncTask || !cx?.timer) return;
    this.sharedSyncTask = cx.timer.after(0, (cx) => {
      this.sharedSyncTask = null;
      if (this.isViewerMode()) return;
      const ctx = this.getSessionContext();
      const diff = readActiveDiff(ctx.spaceId);
      const revTab = findReviewTabInSpace(ctx.spaceId);
      let changed = false;

      if (revTab && diff && diff.sourceTabId === ctx.sourceTabId) {
        if (diff.openFileKey !== this.open) {
          this.open = diff.openFileKey || null;
          this.closed = !this.open;
          changed = true;
        }
      }

      if (opts.forceNotify || changed) cx.notify();
    });
  }

  getSessionReviews(ctx = null) {
    const c = ctx || this.getSessionContext();
    const allNotes = readPlainObject(safeShared("goddard.reviewNotes", {}));
    const list = allNotes[c.notesKey];
    return Array.isArray(list) ? list : [];
  }

  saveSessionReviews(nextReviews, ctx = null) {
    const c = ctx || this.getSessionContext();
    const prevAll = readPlainObject(safeShared("goddard.reviewNotes", {}));
    const safeList = Array.isArray(nextReviews) ? nextReviews : [];
    this.reviews = safeList;
    setShared("goddard.reviewNotes", { ...prevAll, [c.notesKey]: safeList });
    return safeList;
  }

  resolveFileDescriptor(fileOrKey, fallbackFiles = null) {
    if (!fileOrKey) return null;
    if (typeof fileOrKey === "object" && fileOrKey.key) return buildFileDescriptor(fileOrKey);
    const k = String(fileOrKey);
    const found =
      (this.files || []).find((f) => f.key === k) ||
      (this.allSessionFiles || []).find((f) => f.key === k) ||
      (Array.isArray(fallbackFiles) ? fallbackFiles.find((f) => f.key === k) : null);
    return found ? buildFileDescriptor(found) : null;
  }

  buildActiveDiffPayload(file, overrides = {}) {
    const ctx = this.getSessionContext();
    const prev = readActiveDiff(ctx.spaceId);
    const rawFiles = overrides.files ?? (this.isViewerMode() ? (prev?.files || []) : this.files);
    const rawServices = overrides.services ?? (this.isViewerMode() ? (prev?.services || []) : this.services);
    const openFileDesc = file ? buildFileDescriptor(file) : null;
    const bumpSeq = overrides.bumpSeq !== false;
    const nextSeq = bumpSeq
      ? Math.max(prev?.requestSeq || 0, this.lastRequestSeq || 0) + 1
      : (prev?.requestSeq || this.lastRequestSeq || 1);
    this.lastRequestSeq = nextSeq;

    return {
      spaceId: ctx.spaceId,
      sourceTabId: ctx.sourceTabId,
      workspaceRoot: ctx.workspaceRoot || prev?.workspaceRoot || "",
      on: overrides.on !== undefined ? overrides.on : (this.isViewerMode() ? (prev?.on ?? this.on ?? null) : (this.on ?? null)),
      openFileKey: openFileDesc ? openFileDesc.key : null,
      openFile: openFileDesc,
      files: (rawFiles || []).map(buildFileDescriptor).filter(Boolean),
      services: (rawServices || []).map(buildServiceSummary).filter(Boolean),
      requestSeq: nextSeq,
      focusLine: overrides.focusLine !== undefined ? overrides.focusLine : null,
      focusSide: overrides.focusSide !== undefined ? overrides.focusSide : null,
      openCommentLine: overrides.openCommentLine !== undefined ? overrides.openCommentLine : null,
      openCommentSide: overrides.openCommentSide !== undefined ? overrides.openCommentSide : null,
      ts: Date.now(),
    };
  }

  openReviewTabForFile(fileOrKey, opts = {}) {
    this.recordActiveTerminalTabNow();
    const ctx = this.getSessionContext();
    if (!ctx.spaceId) return null;
    const fileDesc = this.resolveFileDescriptor(fileOrKey);
    const existing = findReviewTabInSpace(ctx.spaceId);

    if (!existing && opts.create === false) {
      return null;
    }

    const payload = this.buildActiveDiffPayload(fileDesc, {
      bumpSeq: opts.bumpSeq !== false,
      focusLine: opts.focusLine ?? null,
      focusSide: opts.focusSide ?? null,
      openCommentLine: opts.openCommentLine ?? null,
      openCommentSide: opts.openCommentSide ?? null,
    });
    writeActiveDiff(ctx.spaceId, payload);

    const title = formatReviewTabTitle(fileDesc);
    if (existing) {
      run("tab.rename", { id: existing.tabId, name: title });
      if (opts.select !== false) {
        run("tab.select", { id: existing.tabId });
      }
    } else if (opts.create !== false) {
      run("tab.new", {
        space: ctx.spaceId,
        name: title,
        mod: "changes-review",
        props: {
          role: "viewer",
          spaceId: ctx.spaceId,
          sourceTabId: ctx.sourceTabId,
        },
      });
    }
    return payload;
  }

  getLiveAgentActivitySig() {
    const agent = this.findActiveAgent();
    if (!agent?.address) return "";
    const termEntry = (terminals() || []).find((tm) => tm.address === agent.address) || null;
    return buildAgentActivitySignature(agent, termEntry);
  }

  getMatchingBusInfo(bus, workspaceRoot, sessionTabId) {
    if (!bus || typeof bus !== "object") return { matches: false, sig: "" };
    const cmpWs = normCmpStr(workspaceRoot, this.isWindows);
    const busWs = normCmpStr(bus.workspaceRoot, this.isWindows);
    if (!cmpWs || !busWs || cmpWs !== busWs) return { matches: false, sig: "" };
    if (bus.tabId && sessionTabId && bus.tabId !== sessionTabId) return { matches: false, sig: "" };
    const sig = typeof bus.sig === "string" && bus.sig ? bus.sig : "";
    return { matches: true, sig };
  }

  saveContextStateSnapshot(ctxKey = this.context) {
    if (!ctxKey || !this.hasLoadedOnce || this.error) return;
    const watchTargets = Array.isArray(this.lastWatchTargets) ? [...this.lastWatchTargets] : [];
    const watchedRootSet = new Set();
    for (const s of watchTargets) {
      const cmp = normCmpStr(s?.root, this.isWindows);
      if (cmp) watchedRootSet.add(cmp);
      const cmpGit = normCmpStr(s?.worktreeGitDir, this.isWindows);
      if (cmpGit) watchedRootSet.add(cmpGit);
    }
    const existing = this.contextStateCache?.get(ctxKey);
    const liveSig = this.lastObservedAgentSig || this.getLiveAgentActivitySig();
    setBoundedCacheEntry(this.contextStateCache, ctxKey, {
      context: ctxKey,
      workspaceRoot: this.workspaceRoot || "",
      root: this.root || "",
      on: this.on || null,
      services: Array.isArray(this.services) ? [...this.services] : [],
      allSessionFiles: Array.isArray(this.allSessionFiles) ? [...this.allSessionFiles] : [],
      files: Array.isArray(this.files) ? [...this.files] : [],
      open: this.open || null,
      message: this.message || "",
      panelNote: this.panelNote || null,
      limited: Boolean(this.limited),
      closed: Boolean(this.closed),
      workspaceWorktreeMainRoot: this.workspaceWorktreeMainRoot || "",
      workspaceWorktrees: Array.isArray(this.workspaceWorktrees) ? [...this.workspaceWorktrees] : [],
      activeWorkspaceWorktree: this.activeWorkspaceWorktree ? { ...this.activeWorkspaceWorktree } : null,
      activeSessionWorktrees: Array.isArray(this.activeSessionWorktrees) ? [...this.activeSessionWorktrees] : [],
      workspaceIsDirectWorktree: Boolean(this.workspaceIsDirectWorktree),
      localReviewedFiles: new Set(this.localReviewedFiles || []),
      localReviewedMeta: { ...(this.localReviewedMeta || {}) },
      showAllWorkingChanges: Boolean(this.showAllWorkingChanges),
      hiddenPreExistingCount: Number(this.hiddenPreExistingCount) || 0,
      lastCandidateRoots: Array.isArray(this.lastCandidateRoots) ? [...this.lastCandidateRoots] : [],
      lastPrimaryBranch: this.lastPrimaryBranch || "",
      lastRefreshSummarySig: this.lastRefreshSummarySig || "",
      lastTranscriptScan: this.lastTranscriptScan
        ? { ...this.lastTranscriptScan }
        : { ts: 0, sig: "", text: "", editedPaths: [], worktreeAddTargets: [] },
      lastObservedAgentSig: liveSig,
      lastConsumedBusSig: this.lastConsumedBusSig || "",
      watchTargets,
      watchedRootSet,
      dirty: Boolean(existing?.dirty && ctxKey !== this.context),
      savedAt: Date.now(),
    }, 16);
  }

  restoreContextStateSnapshot(cached) {
    if (!cached || !cached.context) return false;
    this.context = cached.context;
    this.workspaceRoot = cached.workspaceRoot || "";
    this.root = cached.root || cached.workspaceRoot || "";
    this.on = cached.on || null;
    this.isWindows = !this.on && this.hostIsWindows;
    this.services = Array.isArray(cached.services) ? [...cached.services] : [];
    this.allSessionFiles = Array.isArray(cached.allSessionFiles) ? [...cached.allSessionFiles] : [];
    this.files = Array.isArray(cached.files) ? [...cached.files] : [];
    this.open = cached.open || null;
    this.message = cached.message || "";
    this.panelNote = cached.panelNote || null;
    this.error = null;
    this.limited = Boolean(cached.limited);
    this.closed = Boolean(cached.closed);
    this.workspaceWorktreeMainRoot = cached.workspaceWorktreeMainRoot || "";
    this.workspaceWorktrees = Array.isArray(cached.workspaceWorktrees) ? [...cached.workspaceWorktrees] : [];
    this.activeWorkspaceWorktree = cached.activeWorkspaceWorktree ? { ...cached.activeWorkspaceWorktree } : null;
    this.activeSessionWorktrees = Array.isArray(cached.activeSessionWorktrees) ? [...cached.activeSessionWorktrees] : [];
    this.workspaceIsDirectWorktree = Boolean(cached.workspaceIsDirectWorktree);
    this.worktreePickerOpen = false;
    this.localReviewedFiles = new Set(cached.localReviewedFiles || []);
    this.localReviewedMeta = { ...(cached.localReviewedMeta || {}) };
    this.showAllWorkingChanges = Boolean(cached.showAllWorkingChanges);
    this.hiddenPreExistingCount = Number(cached.hiddenPreExistingCount) || 0;
    this.lastCandidateRoots = Array.isArray(cached.lastCandidateRoots) ? [...cached.lastCandidateRoots] : [];
    this.lastPrimaryBranch = cached.lastPrimaryBranch || "";
    this.lastRefreshSummarySig = cached.lastRefreshSummarySig || "";
    this.lastTranscriptScan = cached.lastTranscriptScan
      ? { ...cached.lastTranscriptScan }
      : { ts: 0, sig: "", text: "", editedPaths: [], worktreeAddTargets: [] };
    this.lastObservedAgentSig = cached.lastObservedAgentSig || "";
    this.lastConsumedBusSig = cached.lastConsumedBusSig || "";
    this.lastWatchTargets = Array.isArray(cached.watchTargets) ? [...cached.watchTargets] : [];
    this.hasLoadedOnce = true;
    this.needsRefreshOnShow = false;
    this.loading = false;
    this.refreshPhase = "";
    this.pendingRefresh = false;
    this.pendingRefreshForce = false;
    this.pendingRefreshSignals = false;
    this.watchDebounceRefreshSignals = false;
    this.lastTimeoutAt = 0;
    this.consecutiveTimeouts = 0;
    return true;
  }

  scheduleContextActivated(cx, { targetContext, watchTargets = [], message = "", shouldRefresh = false, refreshSignals = false } = {}) {
    if (this.isViewerMode() || !cx?.timer) return;
    if (this.contextSwitchTask) {
      try { this.contextSwitchTask.cancel(); } catch {}
      this.contextSwitchTask = null;
    }
    this.contextSwitchTask = cx.timer.after(0, (timerCx) => {
      this.contextSwitchTask = null;
      if (this._viewerClosed || key() !== targetContext) return;
      if (this.input && this.input.value() !== message) {
        this.input.set_value(message);
      }
      if (Array.isArray(watchTargets) && watchTargets.length > 0) {
        this.watch(watchTargets, timerCx);
      } else {
        this.stopAllWatchers();
      }
      if (shouldRefresh && isChangesVisible()) {
        this.refresh(timerCx, { refreshSignals });
      }
    });
  }

  scheduleRenderRefresh(cx, opts = null) {
    if (this.isViewerMode() || !cx?.timer) return;
    if (opts?.refreshSignals) this.renderRefreshSignals = true;
    if (this.renderRefreshTask) return;
    this.renderRefreshTask = cx.timer.after(0, (cx) => {
      this.renderRefreshTask = null;
      const refreshSignals = Boolean(this.renderRefreshSignals);
      this.renderRefreshSignals = false;
      if (isChangesVisible()) {
        this.refresh(cx, refreshSignals ? { refreshSignals: true } : {});
      }
    });
  }

  buildCommentMapForFile(fileKey, ctx = null) {
    const commentMap = new Map();
    if (!fileKey) return commentMap;
    const sessionReviews = this.getSessionReviews(ctx);
    for (const r of sessionReviews) {
      if (r && (r.fileKey === fileKey || r.file === fileKey)) {
        commentMap.set(buildCommentKey(fileKey, r.line, r.side), r);
      }
    }
    return commentMap;
  }

  getComment(fileKey, line, side = "new", ctx = null) {
    const targetSide = normalizeCommentSide(side);
    const reviews = this.getSessionReviews(ctx);
    return reviews.find(
      (r) =>
        r &&
        (r.fileKey === fileKey || r.file === fileKey) &&
        r.line === line &&
        normalizeCommentSide(r.side) === targetSide,
    );
  }

  cancelFocusCommentTask() {
    if (this.focusCommentTask) {
      try { this.focusCommentTask.cancel(); } catch {}
      this.focusCommentTask = null;
    }
  }

  focusCommentInput(cx, expectedFileKey = null, expectedLine = null, expectedSide = null) {
    try { this.commentInput?.focus?.(); } catch {}
    this.cancelFocusCommentTask();
    if (!cx?.timer) return;
    const targetKey = expectedFileKey ?? this.activeComment?.fileKey ?? null;
    const targetLine = expectedLine ?? this.activeComment?.line ?? null;
    const targetSide = expectedSide ?? this.activeComment?.side ?? null;
    this.focusCommentTask = cx.timer.after(20, () => {
      this.focusCommentTask = null;
      if (this._viewerClosed || !this.activeComment) return;
      if (targetKey !== null && this.activeComment.fileKey !== targetKey) return;
      if (targetLine !== null && this.activeComment.line !== targetLine) return;
      if (targetSide !== null && normalizeCommentSide(this.activeComment.side) !== normalizeCommentSide(targetSide)) return;
      try { this.commentInput?.focus?.(); } catch {}
    });
  }

  openCommentEditor(file, line, side, snippet, initialText, cx = null) {
    const text = initialText ?? "";
    const normSide = normalizeCommentSide(side);
    const diff = this.isViewerMode() ? readActiveDiff(this.getSessionContext().spaceId) : null;
    const fallbackKey = file?.key || diff?.openFileKey || this.open;
    this.activeComment = {
      fileKey: fallbackKey,
      serviceId: file?.serviceId || "",
      serviceName: file?.serviceName || "",
      repoRoot: file?.repoRoot || this.root || "",
      file: file?.path || fallbackKey,
      displayPath: file?.displayPath || file?.path || fallbackKey,
      baseRef: file?.baseRef || "",
      line,
      side: normSide,
      snippet: (snippet || "").trim(),
    };
    this.commentText = text;
    this.commentInput.set_value(text);
    this.commentInput.set_selected_range({ start: text.length, end: text.length });
    this.focusCommentInput(cx, fallbackKey, line, normSide);
  }

  startComment(fileKey, line, side, snippet, cx, rowIndex = -1) {
    const normSide = normalizeCommentSide(side);
    if (
      this.activeComment &&
      this.activeComment.fileKey === fileKey &&
      this.activeComment.line === line &&
      normalizeCommentSide(this.activeComment.side) === normSide
    ) {
      this.focusCommentInput(cx, fileKey, line, normSide);
      cx?.notify();
      return;
    }
    const ctx = this.getSessionContext();
    const diff = this.isViewerMode() ? readActiveDiff(ctx.spaceId) : null;
    const file =
      (diff?.openFile?.key === fileKey ? diff.openFile : null) ||
      (diff?.files || []).find((f) => f.key === fileKey) ||
      (this.files || []).find((f) => f.key === fileKey) ||
      (this.allSessionFiles || []).find((f) => f.key === fileKey);
    const existing = this.getComment(fileKey, line, normSide, ctx);
    this.openCommentEditor(file, line, normSide, snippet, existing ? existing.text : "", cx);
    if (rowIndex >= 0 && this.rows.length > 0) {
      const commentMap = this.buildCommentMapForFile(fileKey, ctx);
      const layout = this.computeDiffRowLayout(commentMap, this.getReviewWrapCols(), fileKey);
      const baseVpH = this.getDiffViewportHeight();
      this.diffScrollPx = computeDiffScrollOffsetForRow(layout, rowIndex, baseVpH, "nearest", this.diffScrollPx);
    }
    cx.notify();
  }

  saveActiveComment(cx) {
    if (!this.activeComment) return;
    const ctx = this.getSessionContext();
    const curReviews = this.getSessionReviews(ctx);
    const { fileKey, line, side } = this.activeComment;
    const normSide = normalizeCommentSide(side);
    const matchesTarget = (r) =>
      r &&
      (r.fileKey === fileKey || r.file === fileKey) &&
      r.line === line &&
      normalizeCommentSide(r.side) === normSide;

    const item = buildInlineCommentNote(this.activeComment, this.commentInput.value());
    let nextReviews;
    if (item) {
      const idx = curReviews.findIndex(matchesTarget);
      if (idx >= 0) {
        nextReviews = curReviews.map((r, i) => (i === idx ? item : r));
      } else {
        nextReviews = [...curReviews, item];
      }
    } else {
      nextReviews = curReviews.filter((r) => !matchesTarget(r));
    }
    this.saveSessionReviews(nextReviews, ctx);
    this.cancelFocusCommentTask();
    this.activeComment = null;
    this.commentText = "";
    this.viewerNote = null;
    this.commentInput.set_value("");
    cx.notify();
  }

  cancelActiveComment(cx) {
    this.cancelFocusCommentTask();
    this.activeComment = null;
    this.commentText = "";
    this.viewerNote = null;
    this.commentInput.set_value("");
    cx.notify();
  }

  removeComment(fileKey, line, side = "new", cx = null) {
    const normSide = normalizeCommentSide(side);
    const ctx = this.getSessionContext();
    const curReviews = this.getSessionReviews(ctx);
    const nextReviews = curReviews.filter(
      (r) => !(r && (r.fileKey === fileKey || r.file === fileKey) && r.line === line && normalizeCommentSide(r.side) === normSide),
    );
    this.saveSessionReviews(nextReviews, ctx);
    if (
      this.activeComment &&
      this.activeComment.fileKey === fileKey &&
      this.activeComment.line === line &&
      normalizeCommentSide(this.activeComment.side) === normSide
    ) {
      this.cancelActiveComment(cx);
    } else {
      cx?.notify();
    }
  }

  clearComments(cx) {
    const ctx = this.getSessionContext();
    this.saveSessionReviews([], ctx);
    this.cancelFocusCommentTask();
    this.activeComment = null;
    this.commentText = "";
    this.commentInput.set_value("");
    cx?.notify();
  }

  jumpToComment(comment, cx) {
    this.recordActiveTerminalTabNow();
    const ctx = this.getSessionContext();
    const commentSide = normalizeCommentSide(comment?.side);
    const latest = this.getComment(comment.fileKey || comment.file, comment.line, commentSide, ctx) || comment;
    this.bottomTab = "review";

    const targetKey = latest.fileKey || latest.file;
    const targetFile = this.resolveFileDescriptor(targetKey) || buildFileDescriptor({
      key: targetKey,
      path: latest.file || targetKey,
      displayPath: latest.displayPath || latest.file || targetKey,
      repoRoot: latest.repoRoot || this.root || "",
      serviceId: latest.serviceId || "",
      serviceName: latest.serviceName || "",
      baseRef: latest.baseRef || "",
      status: "M",
      hasHead: true,
      fresh: false,
      add: 0,
      del: 0,
    });
    this.open = targetFile?.key || targetKey;
    this.closed = false;
    this.panelNote = null;
    const focusSide = normalizeCommentSide(latest.side);
    this.openReviewTabForFile(targetFile, {
      create: true,
      select: true,
      bumpSeq: true,
      focusLine: latest.line,
      focusSide,
      openCommentLine: latest.line,
      openCommentSide: focusSide,
    });
    cx.notify();
  }

  findActiveAgent() {
    const allAgents = agents() || [];
    const allTerminals = terminals() || [];
    const allPanes = panes() || [];
    const f = focused();
    const { sessionTabId } = this.getSessionContext ? { sessionTabId: this.getSessionContext().sourceTabId } : getActiveSpaceAndTab();
    const targetTabId = sessionTabId;

    const agentMap = new Map(allAgents.map((a) => [a.address, a]));
    const termMap = new Map(allTerminals.map((t) => [t.address, t]));

    const isRunner = (addr, pane) => {
      if (pane?.labels?.goddardRunner === "true") return true;
      const term = addr ? termMap.get(addr) : null;
      return term?.labels?.goddardRunner === "true";
    };

    const toTerminalAgent = (term, fallbackTabId) => {
      if (!term || (term.state && term.state !== "live")) return null;
      return {
        address: term.address,
        title: term.title || term.name || term.program?.name || term.address,
        app: term.program?.name || term.program?.key || term.name || null,
        program: term.program || null,
        tab: fallbackTabId || targetTabId || null,
      };
    };

    // 1. goddard.flows[targetTabId]?.leadTerminal -> match in agents() or terminals() (excluding runners)
    if (targetTabId) {
      const flows = readFlows();
      const leadAddr = flows[targetTabId]?.leadTerminal || null;
      if (leadAddr && !isRunner(leadAddr, null)) {
        const leadAgent = agentMap.get(leadAddr);
        if (leadAgent) return leadAgent;
        const leadTerm = toTerminalAgent(termMap.get(leadAddr), targetTabId);
        if (leadTerm) return leadTerm;
      }
    }

    // 2. focused()?.agent -> match in agents() (excluding goddardRunner=true)
    if (f?.agent && !isRunner(f.agent, null)) {
      const focusedAgent = agentMap.get(f.agent);
      if (focusedAgent) return focusedAgent;
    }

    // 3. Non-runner agent in targetTabId (panes() + terminals() + agents(), excluding labels?.goddardRunner === "true")
    if (targetTabId) {
      const tabPanes = allPanes.filter((p) => p.tab === targetTabId && p.terminal && !isRunner(p.terminal, p));
      const sortedTabPanes = [...tabPanes].sort((a, b) => Number(Boolean(b.focused)) - Number(Boolean(a.focused)));
      for (const p of sortedTabPanes) {
        const m = agentMap.get(p.terminal);
        if (m) return m;
      }
      const tabNonRunnerAgent = allAgents.find((a) => a.tab === targetTabId && !isRunner(a.address, null));
      if (tabNonRunnerAgent) return tabNonRunnerAgent;

      for (const p of sortedTabPanes) {
        const term = termMap.get(p.terminal);
        if (p.program?.agent || term?.program?.agent || term?.reported) {
          const candidate = toTerminalAgent(term, targetTabId);
          if (candidate) return candidate;
        }
      }

      // 4. Non-runner or fallback agent in targetTabId
      const tabFallbackAgent =
        allAgents.find((a) => a.tab === targetTabId && !isRunner(a.address, null)) ||
        allAgents.find((a) => a.tab === targetTabId);
      if (tabFallbackAgent) return tabFallbackAgent;
    }

    // 5. agents()[0] global fallback (prefer non-runner)
    return allAgents.find((a) => !isRunner(a.address, null)) || allAgents[0] || null;
  }

  dispatchMessageToAgent(agent, message, { reviewCount = 1, mode = "batch", onSuccess, onError, onFinally } = {}, cx) {
    this.logger?.action("review.sendStarted", {
      agentAddress: agent.address,
      reviewCount,
      mode,
      messageLength: message.length,
    }, cx);

    const runSend = async (asyncCx) => {
      try {
        const preScreenRes = await hc(["read", "--lines", "0", agent.address]).catch(() => null);
        const preScreen = preScreenRes && preScreenRes.code === 0 && typeof preScreenRes.stdout === "string"
          ? preScreenRes.stdout
          : "";

        const r = await hc(["send", "--json", agent.address, message]);
        if (this._viewerClosed) return;
        if (!r || r.code !== 0) {
          throw new Error(formatHcErrorMessage(r, "Failed to send review to agent"));
        }

        const sendResult = parseHcJsonOutput(r.stdout || "");
        let nudges = 0;

        if (sendResult?.started !== true) {
          const maxNudges = sendResult?.started === false ? 2 : 1;
          for (let attempt = 0; attempt < maxNudges; attempt += 1) {
            const waitMs = attempt === 0 ? (sendResult?.started === false ? 250 : 350) : 450;
            if (asyncCx?.sleep) {
              await asyncCx.sleep(waitMs);
            }
            if (this._viewerClosed) return;

            const [termRes, screenRes] = await Promise.all([
              hc(["get", "--json", agent.address]).catch(() => null),
              hc(["read", "--lines", "0", agent.address]).catch(() => null),
            ]);
            if (this._viewerClosed) return;

            const liveTerminal = termRes && termRes.code === 0 ? parseHcJsonOutput(termRes.stdout || "") : null;
            const postScreen = screenRes && screenRes.code === 0 && typeof screenRes.stdout === "string"
              ? screenRes.stdout
              : "";

            const decision = decideSendSubmitAction({
              sendResult,
              liveTerminal,
              preScreen,
              postScreen,
              message,
              requireScreenMatch: attempt > 0,
            });
            if (!decision.shouldNudge) {
              break;
            }

            nudges += 1;
            this.logger?.action("review.sendSubmitNudge", {
              agentAddress: agent.address,
              attempt: nudges,
              mode,
              reason: decision.reason,
              submitKey: decision.submitKey,
            }, asyncCx);
            await hc(["keys", agent.address, decision.submitKey]).catch(() => null);
          }
        }

        if (this._viewerClosed) return;
        this.logger?.action("review.sendSuccess", {
          agentAddress: agent.address,
          reviewCount,
          mode,
          started: sendResult?.started ?? null,
          nudges,
        }, asyncCx);
        if (typeof onSuccess === "function") {
          onSuccess(asyncCx, { sendResult, nudges });
        }
      } catch (e) {
        if (this._viewerClosed) return;
        this.logger?.error("review.sendFailed", e, {
          agentAddress: agent.address,
          reviewCount,
          mode,
        }, asyncCx);
        if (typeof onError === "function") {
          onError(e, asyncCx);
        }
      } finally {
        if (!this._viewerClosed && typeof onFinally === "function") {
          onFinally(asyncCx);
        }
      }
    };

    if (cx?.spawn) {
      cx.spawn(runSend);
    } else {
      runSend(cx);
    }
  }

  sendReview(cx) {
    const ctx = this.getSessionContext();
    const sessionReviews = this.getSessionReviews(ctx);
    if (this.sendingReview || sessionReviews.length === 0) return;
    const agent = this.findActiveAgent();
    if (!agent) {
      this.panelNote = "No active agent found to send review notes to.";
      cx?.notify();
      return;
    }

    const message = formatReviewAgentMessage(sessionReviews, {
      workspaceRoot: ctx.workspaceRoot,
      fallbackRoot: this.root,
    });

    this.sendingReview = true;
    this.panelNote = null;
    cx?.notify();

    this.dispatchMessageToAgent(
      agent,
      message,
      {
        reviewCount: sessionReviews.length,
        mode: "batch",
        onSuccess: (asyncCx) => {
          notify({ title: "Review notes sent to agent", level: "success" });
          this.clearComments(asyncCx);
        },
        onError: (e) => {
          this.panelNote = `Failed to send review: ${e?.message || e}`;
        },
        onFinally: (asyncCx) => {
          this.sendingReview = false;
          try { asyncCx?.notify(); } catch {}
        },
      },
      cx,
    );
  }

  sendActiveCommentNow(cx) {
    if (!this.activeComment || this.sendingInlineComment || this.sendingReview) return;
    const note = buildInlineCommentNote(this.activeComment, this.commentInput.value());
    if (!note) return;
    const agent = this.findActiveAgent();
    if (!agent) {
      const msg = "No active agent found to send review comment to.";
      this.viewerNote = msg;
      notify({
        title: "No active agent found",
        body: "Start or focus an agent session to send this comment.",
        level: "error",
      });
      cx?.notify();
      return;
    }

    const ctx = this.getSessionContext();
    const message = formatReviewAgentMessage([note], {
      workspaceRoot: ctx.workspaceRoot,
      fallbackRoot: this.root,
    });
    const targetFileKey = note.fileKey;
    const targetLine = note.line;
    const targetSide = note.side;

    this.sendingInlineComment = true;
    this.viewerNote = null;
    cx?.notify();

    this.dispatchMessageToAgent(
      agent,
      message,
      {
        reviewCount: 1,
        mode: "inline",
        onSuccess: (asyncCx) => {
          notify({ title: "Review comment sent to agent", level: "success" });
          if (
            this.activeComment &&
            this.activeComment.fileKey === targetFileKey &&
            this.activeComment.line === targetLine &&
            normalizeCommentSide(this.activeComment.side) === targetSide
          ) {
            this.cancelActiveComment(asyncCx);
          }
        },
        onError: (e) => {
          const msg = String(e?.message || e);
          this.viewerNote = `Failed to send comment: ${msg}`;
          notify({
            title: "Failed to send comment to agent",
            body: msg,
            level: "error",
          });
        },
        onFinally: (asyncCx) => {
          this.sendingInlineComment = false;
          try { asyncCx?.notify(); } catch {}
        },
      },
      cx,
    );
  }

  fileReviewKey(file) {
    return buildReviewedFileKey(file) || null;
  }

  isFileReviewed(file, flow) {
    const rk = this.fileReviewKey(file);
    if (!rk) return false;
    const flowEntry = flow?.reviewedFiles?.[rk];
    if (flowEntry !== undefined) {
      return Boolean(parseReviewedFileRecord(flowEntry));
    }
    if (flow?.tabId || this.getSessionContext().sourceTabId) {
      return false;
    }
    return Boolean(this.localReviewedFiles?.has(rk));
  }

  buildLocalReviewedSnapshot() {
    const out = { ...(this.localReviewedMeta || {}) };
    for (const rk of this.localReviewedFiles || []) {
      if (!Object.prototype.hasOwnProperty.call(out, rk)) {
        out[rk] = true;
      }
    }
    return out;
  }

  syncLocalReviewedFromMap(map) {
    this.localReviewedFiles.clear();
    this.localReviewedMeta = {};
    for (const [rk, val] of Object.entries(map || {})) {
      const rec = parseReviewedFileRecord(val);
      if (rec) {
        this.localReviewedFiles.add(rk);
        this.localReviewedMeta[rk] = rec;
      }
    }
  }

  applyFileReviewToggle(fileObj, fileKey, ctx) {
    const rk = this.fileReviewKey(fileKey);
    if (!rk || !fileKey) return { nextReviewed: false, updatedFlow: null };

    const flows = readFlows();
    const curFlow = ctx.sourceTabId ? (flows[ctx.sourceTabId] || {}) : {};
    const nextReviewed = !this.isFileReviewed(fileKey, curFlow);
    const record = nextReviewed
      ? {
          reviewed: true,
          fp: computeFileReviewFingerprint(fileObj || { key: fileKey }),
          reviewedAt: Date.now(),
        }
      : null;

    if (nextReviewed) {
      this.localReviewedFiles.add(rk);
      this.localReviewedMeta[rk] = record;
    } else {
      this.localReviewedFiles.delete(rk);
      delete this.localReviewedMeta[rk];
    }

    let updatedFlow = curFlow;
    if (ctx.sourceTabId) {
      updatedFlow = updateTabFlow(
        ctx.sourceTabId,
        (prev) => {
          const nextMap = { ...(prev.reviewedFiles || {}) };
          if (nextReviewed) nextMap[rk] = record;
          else delete nextMap[rk];
          return { reviewedFiles: nextMap };
        },
        ctx.workspaceRoot,
      );
    }

    return { nextReviewed, updatedFlow };
  }

  toggleFileReviewed(file, cx) {
    const fileKey = typeof file === "string" ? file : file?.key;
    const rk = this.fileReviewKey(fileKey);
    if (!rk || !fileKey) return;

    const fileObj = typeof file === "object" && file ? file : this.resolveFileDescriptor(fileKey);
    const ctx = this.getSessionContext();
    this.applyFileReviewToggle(fileObj, fileKey, ctx);
    cx.notify();
  }

  pickPreferredFileForCurrentList(preferUnreviewed = false) {
    const files = this.files || [];
    if (files.length === 0) return null;
    if (!preferUnreviewed && this.open) {
      const existing = files.find((f) => f.key === this.open);
      if (existing) return existing;
    }
    const ctx = this.getSessionContext();
    const flows = readFlows();
    const flow = ctx.sourceTabId ? (flows[ctx.sourceTabId] || {}) : {};
    return (
      pickNextUnreviewedFile(files, null, (f) => this.isFileReviewed(f, flow)) ||
      files[0] ||
      null
    );
  }

  getTargetRepos() {
    if (!this.services || this.services.length === 0) return [];
    return this.services.filter((s) => Array.isArray(s.dirtyPaths) && s.dirtyPaths.length > 0);
  }

  commit(cx) {
    const targetRepos = this.getTargetRepos();
    if (!this.message.trim() || targetRepos.length === 0 || this.busy || this.loading || this.context !== key()) return;
    const on = this.on, context = this.context, message = this.message.trim();
    this.busy = true;
    this.panelNote = null;
    cx.spawn(async (cx) => {
      const errors = [];
      try {
        for (const repo of targetRepos) {
          const root = repo.root;
          const dirtyPaths = Array.isArray(repo.dirtyPaths) ? repo.dirtyPaths.filter(Boolean) : [];
          if (dirtyPaths.length === 0) continue;
          const stagePaths = Array.isArray(repo.stagePaths) ? repo.stagePaths.filter(Boolean) : dirtyPaths;
          let repoOk = true;
          // Stage ONLY visible session dirty paths needing staging (skipping already-staged `git rm`
          // deletions where `git add -- <path>` would exit 128; never `git add -A`).
          const CHUNK = 100;
          for (let i = 0; i < stagePaths.length; i += CHUNK) {
            const slice = stagePaths.slice(i, i + CHUNK);
            const addRes = await exec("git", ["add", "--", ...slice], { cwd: root, on });
            if (addRes.code !== 0) {
              errors.push(`[${repo.name}]: ${(addRes.stderr || addRes.stdout).trim()}`);
              repoOk = false;
              break;
            }
          }
          if (!repoOk) continue;
          const commitRes = await exec("git", ["commit", "-m", message], { cwd: root, on });
          if (commitRes.code !== 0) {
            errors.push(`[${repo.name}]: ${(commitRes.stderr || commitRes.stdout).trim()}`);
          }
        }
        if (errors.length > 0) {
          throw new Error(errors.join("\n"));
        }
        if (key() === context) {
          this.message = "";
          this.input.set_value("");
        }
      } catch (e) {
        if (key() === context) this.panelNote = `Commit failed:\n${e.message || e}`;
      } finally {
        this.busy = false;
        this.candidateCacheMap?.clear();
        this.baseRefCache.clear();
        this.cleanSnapshotCache.clear();
        this.refresh(cx, { force: true });
        cx.notify();
      }
    });
    cx.notify();
  }

  stopAllWatchers() {
    if (this.watchedRoots) {
      for (const entry of this.watchedRoots.values()) {
        try { entry?.handle?.cancel?.(); } catch {}
      }
      this.watchedRoots.clear();
    }
    this.logger?.trackWatchers?.(0);
    if (this.watchDebounceTask) {
      try { this.watchDebounceTask.cancel(); } catch {}
      this.watchDebounceTask = null;
    }
    this.watchDebounceRefreshSignals = false;
  }

  scheduleRefresh(cx, delayMs = WATCH_DEBOUNCE_MS, opts = {}) {
    if (this.isViewerMode()) return;
    if (opts?.refreshSignals) {
      this.watchDebounceRefreshSignals = true;
    }
    if (this.watchDebounceTask) {
      try { this.watchDebounceTask.cancel(); } catch {}
      this.watchDebounceTask = null;
    }
    const ctx = this.context;
    this.watchDebounceTask = cx.timer.after(delayMs, (cx) => {
      this.watchDebounceTask = null;
      const refreshSignals = Boolean(this.watchDebounceRefreshSignals);
      this.watchDebounceRefreshSignals = false;
      if (key() !== ctx) return;
      if (!isChangesVisible()) {
        this.needsRefreshOnShow = true;
        return;
      }
      this.refresh(cx, { fromWatch: true, refreshSignals });
    });
  }

  watch(services, cx) {
    if (this.isViewerMode() || this.on || !Array.isArray(services) || services.length === 0) {
      this.stopAllWatchers();
      return;
    }
    const MAX_WATCHED_REPOS = 24;
    const targets = services.length <= MAX_WATCHED_REPOS
      ? services
      : (this.workspaceRoot ? [{ root: this.workspaceRoot }] : services.slice(0, MAX_WATCHED_REPOS));
    const desired = new Map();
    for (const s of targets) {
      if (!s?.root) continue;
      const norm = normPathStr(s.root);
      const isWtDirFlag = Boolean(s.isWorktreeGitDir);
      if (norm && !desired.has(norm)) desired.set(norm, { rawRoot: s.root, isWorktreeGitDir: isWtDirFlag });
      if (s.worktreeGitDir) {
        const normGit = normPathStr(s.worktreeGitDir);
        if (normGit && !desired.has(normGit)) {
          desired.set(normGit, { rawRoot: s.worktreeGitDir, isWorktreeGitDir: true });
        }
      }
    }
    for (const [existingNorm, existingEntry] of [...this.watchedRoots.entries()]) {
      if (!desired.has(existingNorm)) {
        try { existingEntry?.handle?.cancel?.(); } catch {}
        this.watchedRoots.delete(existingNorm);
      }
    }
    for (const [normRoot, entry] of desired.entries()) {
      const { rawRoot, isWorktreeGitDir } = entry;
      if (this.watchedRoots.has(normRoot)) continue;
      const token = Symbol(normRoot);
      const watchEntry = { token, handle: null };
      this.watchedRoots.set(normRoot, watchEntry);
      const ctx = this.context;
      cx.spawn(async (cx) => {
        while (this.watchedRoots.get(normRoot)?.token === token && this.context === ctx) {
          try {
            const handle = watchFolder(rawRoot);
            watchEntry.handle = handle;
            const changed = await handle;
            if (watchEntry.handle === handle) watchEntry.handle = null;
            if (this.watchedRoots.get(normRoot)?.token !== token || this.context !== ctx) break;
            const relevant = isWorktreeGitDir
              ? isRelevantWorktreeGitDirChange(changed, rawRoot)
              : hasRelevantWatchChange(changed, rawRoot);
            if (!relevant) continue;
            const cmpChangedRoot = normCmpStr(normRoot, this.isWindows);
            if (cmpChangedRoot && this.contextStateCache?.size > 0) {
              for (const cachedEntry of this.contextStateCache.values()) {
                if (cachedEntry?.watchedRootSet?.has(cmpChangedRoot)) {
                  cachedEntry.dirty = true;
                }
              }
            }
            if (!isChangesVisible()) {
              this.needsRefreshOnShow = true;
              continue;
            }
            this.scheduleRefresh(cx, WATCH_DEBOUNCE_MS, isWorktreeGitDir ? { refreshSignals: true } : undefined);
          } catch {
            watchEntry.handle = null;
            if (this.watchedRoots.get(normRoot)?.token !== token || this.context !== ctx) break;
            await cx.sleep(3000);
          }
        }
      });
    }
    this.logger?.trackWatchers?.(this.watchedRoots.size, cx);
  }

  selectWorkspaceWorktree(targetRootOrMain, cx) {
    const { sessionTabId } = getActiveSpaceAndTab();
    const mainRoot = normPathStr(this.workspaceWorktreeMainRoot || this.workspaceRoot || "");
    if (!sessionTabId || !mainRoot) return;
    const flows = safeReadFlows();
    const curFlow = readPlainObject(flows[sessionTabId]);
    const nextBindings = { ...readPlainObject(curFlow.worktreeBindings) };
    // Remove any case-variant key for the same mainRoot on Windows.
    const cmpMain = normCmpStr(mainRoot, this.isWindows);
    for (const k of Object.keys(nextBindings)) {
      if (normCmpStr(k, this.isWindows) === cmpMain) delete nextBindings[k];
    }
    if (targetRootOrMain === null) {
      // Reset to automatic worktree detection.
    } else if (targetRootOrMain === WORKTREE_MAIN_OVERRIDE) {
      nextBindings[mainRoot] = { root: WORKTREE_MAIN_OVERRIDE, mode: "manual" };
    } else {
      nextBindings[mainRoot] = { root: normPathStr(targetRootOrMain), mode: "manual" };
    }
    persistFlowWorktreeBindings(sessionTabId, nextBindings);
    this.worktreePickerOpen = false;
    this.candidateCacheMap?.clear();
    this.logger?.action("review.selectWorktree", {
      mainRoot,
      target: targetRootOrMain || "auto",
    }, cx);
    this.refresh(cx, { force: true });
    cx?.notify();
  }

  toggleShowAllWorkingChanges(cx) {
    this.showAllWorkingChanges = !this.showAllWorkingChanges;
    this.logger?.action("review.toggleShowAll", {
      showAll: this.showAllWorkingChanges,
      hiddenPreExistingCount: this.hiddenPreExistingCount,
    }, cx);
    this.refresh(cx, { force: true });
    cx.notify();
  }

  resetSessionBaseline(cx) {
    const { sessionTabId } = getActiveSpaceAndTab();
    if (!sessionTabId || !this.workspaceRoot) return;
    const flows = safeReadFlows();
    const cachedEntry = getCachedSessionBaselineEntry(sessionTabId);
    const curBaseline = cachedEntry?.baseline || flows[sessionTabId]?.sessionBaseline || null;
    const repoRoots = Array.from(
      new Set([
        ...(this.lastCandidateRoots || []),
        ...(this.services || []).map((s) => normPathStr(s?.root)).filter(Boolean),
        normPathStr(this.workspaceRoot),
      ].filter(Boolean))
    );
    this.logger?.action("review.resetBaseline", {
      repoCount: repoRoots.length,
      previousHiddenCount: this.hiddenPreExistingCount,
    }, cx);
    const nextBaseline = createResetSessionBaseline(curBaseline, repoRoots, this.workspaceRoot);
    this.showAllWorkingChanges = false;
    this.hiddenPreExistingCount = 0;
    const appHomeDir = getSafeAppHome();
    const workspaceRoot = this.workspaceRoot;
    const primaryBranch = this.lastPrimaryBranch || "";
    cx.spawn(async (cx) => {
      let diskMtime = 0;
      if (appHomeDir) {
        await writeDiskSessionBaseline(appHomeDir, sessionTabId, workspaceRoot, primaryBranch, nextBaseline, "", fsPromises);
        diskMtime = await getDiskBaselineMtimeMs(appHomeDir, sessionTabId);
      }
      mergeSessionBaselineIntoFlow(sessionTabId, nextBaseline, null, true, diskMtime);
      try {
        notify({ title: "Session baseline reset", body: "All current working changes are now included in this session.", level: "info" });
      } catch {}
      this.refresh(cx, { force: true });
    });
    cx.notify();
  }

  refresh(cx, opts = {}) {
    if (this.isViewerMode() || this.busy) return;
    const loc = location(), context = key();
    const contextChanged = context !== this.context;
    if (this.loading && !contextChanged) {
      this.pendingRefresh = true;
      if (opts?.force) this.pendingRefreshForce = true;
      if (opts?.refreshSignals) this.pendingRefreshSignals = true;
      return;
    }
    if (this.loading && contextChanged) {
      // Cancel stale in-flight refresh from the previous agent tab immediately.
      this.refreshGen += 1;
      this.loading = false;
      this.refreshPhase = "";
    }
    this.pendingRefresh = false;
    this.pendingRefreshForce = false;
    const queuedRefreshSignals = Boolean(this.pendingRefreshSignals);
    this.pendingRefreshSignals = false;
    this.recordActiveTerminalTabNow();
    const workspaceRoot = loc.cwd;
    const on = loc.on;
    const force = Boolean(opts?.force);
    const refreshSignals = Boolean(force || opts?.refreshSignals || queuedRefreshSignals);

    if (contextChanged) {
      if (this.context && this.hasLoadedOnce && !this.error) {
        this.saveContextStateSnapshot(this.context);
      }
      const cachedNext = !force ? this.contextStateCache?.get(context) : null;
      if (cachedNext) {
        this.restoreContextStateSnapshot(cachedNext);
        if (this.input && this.input.value() !== this.message) {
          this.input.set_value(this.message);
        }
        const liveAgentSig = this.getLiveAgentActivitySig();
        const { sessionTabId: nextTabId } = getActiveSpaceAndTab();
        const busNow = safeShared("goddard.services", null);
        const busInfo = this.getMatchingBusInfo(busNow, workspaceRoot, nextTabId);
        const decision = shouldRefreshReviewOnContextSwitch({
          hasCachedSnapshot: true,
          cachedDirty: Boolean(cachedNext.dirty),
          prevAgentSig: cachedNext.lastObservedAgentSig,
          nextAgentSig: liveAgentSig,
          busMatchesContext: busInfo.matches,
          prevBusSig: cachedNext.lastConsumedBusSig,
          nextBusSig: busInfo.sig,
          force,
        });
        if (!decision.shouldRefresh) {
          this.watch(this.lastWatchTargets, cx);
          cx?.notify();
          return;
        }
        cachedNext.dirty = false;
      } else {
        this.context = context;
        this.workspaceRoot = workspaceRoot;
        this.root = workspaceRoot;
        this.on = on;
        this.services = [];
        this.allSessionFiles = [];
        this.files = [];
        this.open = null;
        this.message = "";
        this.input.set_value("");
        this.error = null;
        this.panelNote = null;
        this.stopAllWatchers();
        this.lastWatchTargets = [];
        this.workspaceWorktreeMainRoot = "";
        this.workspaceWorktrees = [];
        this.activeWorkspaceWorktree = null;
        this.activeSessionWorktrees = [];
        this.workspaceIsDirectWorktree = false;
        this.worktreePickerOpen = false;
        this.lastTimeoutAt = 0;
        this.consecutiveTimeouts = 0;
        this.lastTranscriptScan = { ts: 0, sig: "", text: "", editedPaths: [], worktreeAddTargets: [] };
        this.lastObservedAgentSig = "";
        this.lastConsumedBusTs = 0;
        this.lastConsumedBusSig = "";
        this.hasLoadedOnce = false;
        this.needsRefreshOnShow = false;
        this.pendingRefresh = false;
        this.pendingRefreshForce = false;
        this.pendingRefreshSignals = false;
        this.watchDebounceRefreshSignals = false;
        this.closed = false;
        this.limited = false;
        this.localReviewedFiles.clear();
        this.localReviewedMeta = {};
        this.showAllWorkingChanges = false;
        this.hiddenPreExistingCount = 0;
        this.lastCandidateRoots = [];
        this.lastPrimaryBranch = "";
        this.lastRefreshSummarySig = "";
      }
    }

    this.isWindows = !on && this.hostIsWindows;

    if (!workspaceRoot) {
      this.error = "No folder";
      return;
    }

    this.hasLoadedOnce = true;
    const { activeSpace, sessionTabId } = getActiveSpaceAndTab();
    const normWs = normPathStr(workspaceRoot);
    const cmpWs = normCmpStr(workspaceRoot, this.isWindows);
    const bus = !force ? safeShared("goddard.services", null) : null;
    const matchingBus = this.getMatchingBusInfo(bus, workspaceRoot, sessionTabId);
    if (matchingBus.matches) {
      if (typeof bus?.ts === "number") this.lastConsumedBusTs = bus.ts;
      if (matchingBus.sig) this.lastConsumedBusSig = matchingBus.sig;
    }

    // Prevent zombie refresh pile-up on automatic triggers while a prior timed-out refresh is
    // still unwinding, or during exponential post-timeout backoff. Explicit `force` (Retry/reload)
    // and workspace/tab context switches always run immediately.
    if (!force && !contextChanged) {
      if (this.activeRefreshCount > 0) {
        if (opts?.fromWatch || opts?.refreshSignals) this.pendingRefresh = true;
        if (opts?.refreshSignals) this.pendingRefreshSignals = true;
        return;
      }
      const backoffMs = computeRefreshTimeoutBackoffMs(this.consecutiveTimeouts || (this.lastTimeoutAt > 0 ? 1 : 0));
      if (this.lastTimeoutAt > 0 && backoffMs > 0 && (Date.now() - this.lastTimeoutAt) < backoffMs) {
        return;
      }
    }
    const recoveringFromTimeout = Boolean(force && (this.lastTimeoutAt > 0 || this.consecutiveTimeouts > 0));
    if (force) {
      this.lastTimeoutAt = 0;
      this.consecutiveTimeouts = 0;
      if (!recoveringFromTimeout) {
        this.candidateCacheMap?.clear();
        this.baseRefCache.clear();
        this.cleanSnapshotCache.clear();
      }
    }

    const busFresh = Boolean(
      bus &&
      typeof bus.ts === "number" &&
      (Date.now() - bus.ts) < BUS_MAX_AGE_MS &&
      normCmpStr(bus.workspaceRoot, this.isWindows) === cmpWs &&
      (bus.tabId || null) === (sessionTabId || null) &&
      (bus.on || null) === (on || null) &&
      Array.isArray(bus.services)
    );

    if (busFresh && Array.isArray(bus.candidates) && bus.candidates.length === 0) {
      this.workspaceRoot = workspaceRoot;
      this.services = [];
      this.root = workspaceRoot;
      this.allSessionFiles = [];
      this.files = [];
      this.open = null;
      this.stopAllWatchers();
      this.error = "Not a git repository";
      cx.notify();
      return;
    }

    this.loading = true;
    const gen = ++this.refreshGen;
    const refreshStartedAt = Date.now();
    const isWindows = Boolean(this.isWindows || /^[a-zA-Z]:[\\/]/.test(String(workspaceRoot || "")));
    const watchdogMs = isWindows ? WINDOWS_REFRESH_WATCHDOG_MS : DEFAULT_REFRESH_WATCHDOG_MS;
    this.refreshPhase = "discover";
    if (this.refreshWatchdogTask) {
      try { this.refreshWatchdogTask.cancel(); } catch {}
      this.refreshWatchdogTask = null;
    }
    if (cx?.timer) {
      this.refreshWatchdogTask = cx.timer.after(watchdogMs, (wdCx) => {
        this.refreshWatchdogTask = null;
        if (this._viewerClosed || gen !== this.refreshGen || !this.loading) return;
        const stalledPhase = this.refreshPhase || "refresh";
        this.refreshGen += 1;
        this.loading = false;
        this.refreshPhase = "";
        this.lastTimeoutAt = Date.now();
        this.consecutiveTimeouts = (Number(this.consecutiveTimeouts) || 0) + 1;
        const msg = formatRefreshTimeoutError(stalledPhase, watchdogMs);
        this.error = msg;
        this.logger?.error("review.refreshTimeout", new Error(msg), {
          phase: stalledPhase,
          workspaceRoot,
          elapsedMs: watchdogMs,
          consecutiveTimeouts: this.consecutiveTimeouts,
        }, wdCx);
        try { wdCx?.notify(); } catch {}
      });
    }
    const isStale = () => this._viewerClosed || gen !== this.refreshGen || key() !== context;
    const allPanesList = panes() || [];
    const extraCwds = sessionTabId
      ? Array.from(new Set(allPanesList.filter((p) => p?.cwd && p.tab === sessionTabId).map((p) => p.cwd)))
      : [];
    const tabPaneCwds = extraCwds;
    const tabFlowObj = sessionTabId && safeReadFlows()[sessionTabId];
    const prevSessionReposList = Array.isArray(tabFlowObj?.sessionRepos) ? tabFlowObj.sessionRepos : [];
    const tabTermAddrs = sessionTabId
      ? Array.from(
          new Set([
            ...(tabFlowObj?.leadTerminal ? [tabFlowObj.leadTerminal] : []),
            ...allPanesList.filter((p) => p.tab === sessionTabId && p.terminal && p.labels?.goddardRunner !== "true").map((p) => p.terminal),
            ...(agents() || []).filter((a) => a.tab === sessionTabId).map((a) => a.address),
          ])
        )
      : [];

    this.activeRefreshCount += 1;
    cx.spawn(async (cx) => {
      try {
        const userHomeDir = (() => {
          try { return typeof home === "function" ? String(home() || "").trim() : ""; } catch { return ""; }
        })();
        let sessionTranscriptLoaded = false;
        let sessionTranscriptText = "";
        let sessionEditedPaths = [];
        let sessionWorktreeAddTargets = [];
        let sessionJsonlCount = 0;
        let sessionSubagentJsonlCount = 0;

        const trackedExec = async (cmd, args, execOpts) => {
          this.logger?.trackSpawn?.(cmd, cx);
          const t0 = Date.now();
          const out = await exec(cmd, args, execOpts);
          this.logger?.perfIfSlow?.("perf.slowExec", Date.now() - t0, 1000, {
            cmd: String(cmd || ""),
            arg0: Array.isArray(args) && args.length > 0 ? String(args[0]) : "",
            phase: this.refreshPhase || "",
          }, cx);
          return out;
        };
        const boundedExec = wrapBoundedExec(trackedExec, {
          timeoutMs: DEFAULT_GIT_EXEC_TIMEOUT_MS,
          timer: cx?.timer || null,
        });

        const resolveAgentJsonlPathForAddr = async (addr, pids, hintCwd, fgName) => {
          if (on || !userHomeDir) return "";
          const cached = !force ? this.agentJsonlPathCache?.get(addr) : null;
          if (cached?.path && (Date.now() - cached.ts) < 30_000) {
            if (await safeExists(cached.path)) return cached.path;
          }

          const claudeSessionsDir = `${userHomeDir}/.claude/sessions`;
          const claudeProjectsDir = `${userHomeDir}/.claude/projects`;
          for (const pid of pids) {
            let rawPid = "";
            try {
              if (typeof fsPromises?.readFile === "function") {
                rawPid = await fsPromises.readFile(`${claudeSessionsDir}/${pid}.json`, "utf8");
              }
            } catch {
              rawPid = "";
            }
            if (!rawPid) continue;
            const parsedPid = parseHcJsonOutput(rawPid);
            const sessId = typeof parsedPid?.sessionId === "string" ? parsedPid.sessionId.trim() : "";
            if (!sessId) continue;
            const sessCwd = (typeof parsedPid?.cwd === "string" && parsedPid.cwd.trim()) ? parsedPid.cwd.trim() : hintCwd;
            const slug = encodeClaudeProjectDirSlug(sessCwd);
            if (slug) {
              const exact = `${claudeProjectsDir}/${slug}/${sessId}.jsonl`;
              if (await safeExists(exact)) {
                setBoundedCacheEntry(this.agentJsonlPathCache, addr, { path: exact, ts: Date.now() }, 16);
                return exact;
              }
            }
            const projDirs = await safeReaddir(claudeProjectsDir);
            if (Array.isArray(projDirs)) {
              for (const d of projDirs) {
                const name = typeof d === "string" ? d : d?.name;
                if (!name) continue;
                const cand = `${claudeProjectsDir}/${name}/${sessId}.jsonl`;
                if (await safeExists(cand)) {
                  setBoundedCacheEntry(this.agentJsonlPathCache, addr, { path: cand, ts: Date.now() }, 16);
                  return cand;
                }
              }
            }
            return "";
          }

          const lowerFg = String(fgName || "").toLowerCase();
          if (!isWindows && (lowerFg.includes("agy") || lowerFg.includes("antigravity"))) {
            const agyDir = `${userHomeDir}/.gemini/antigravity-cli`;
            for (const pid of pids) {
              const fdRes = await exec(
                "sh",
                ["-c", 'for f in /proc/"$1"/fd/*; do readlink "$f" 2>/dev/null; done', "sh", String(pid)],
                { timeout: 2000 },
              ).catch(() => null);
              const lines = String(fdRes?.stdout || "").split(/\r?\n/);
              for (const target of lines) {
                const lockMatch = /\/presence\/([a-zA-Z0-9_-]+)\.lock$/.exec(target.replace(/\\/g, "/").trim());
                if (!lockMatch) continue;
                const convId = lockMatch[1];
                for (const fname of ["transcript_full.jsonl", "transcript.jsonl"]) {
                  const cand = `${agyDir}/brain/${convId}/.system_generated/logs/${fname}`;
                  if (await safeExists(cand)) {
                    setBoundedCacheEntry(this.agentJsonlPathCache, addr, { path: cand, ts: Date.now() }, 16);
                    return cand;
                  }
                }
              }
            }
          }
          return "";
        };

        const loadJsonlSignalsForTab = async () => {
          if (on || !userHomeDir || tabTermAddrs.length === 0) {
            return { editedPaths: [], worktreeAddTargets: [], commandText: "", jsonlCount: 0, subagentJsonlCount: 0 };
          }
          const addrs = tabTermAddrs.slice(0, 3);
          const sharedAgentSessions = readPlainObject(safeShared("goddard.agentSessions"));
          const parentPaths = [];
          const seenJsonl = new Set();
          const unresolvedAddrs = [];

          // 1. Prefer live session JSONL paths already resolved by agent-chat on the shared bus.
          for (const addr of addrs) {
            const busPath = typeof sharedAgentSessions[addr]?.path === "string" ? sharedAgentSessions[addr].path.trim() : "";
            if (busPath && !seenJsonl.has(busPath) && await safeExists(busPath)) {
              seenJsonl.add(busPath);
              parentPaths.push(busPath);
              continue;
            }
            unresolvedAddrs.push(addr);
          }
          if (isStale()) {
            return { editedPaths: [], worktreeAddTargets: [], commandText: "", jsonlCount: 0, subagentJsonlCount: 0 };
          }

          // 2. Fallback: resolve via hc get (including foreground.pids) + ~/.claude/sessions/<pid>.json.
          if (unresolvedAddrs.length > 0) {
            const agentsList = agents() || [];
            const getResults = await Promise.all(
              unresolvedAddrs.map((addr) => hcReadBounded(["get", addr, "--json"], cx)),
            );
            if (isStale()) {
              return { editedPaths: [], worktreeAddTargets: [], commandText: "", jsonlCount: 0, subagentJsonlCount: 0 };
            }
            for (let i = 0; i < unresolvedAddrs.length; i += 1) {
              const addr = unresolvedAddrs[i];
              const rawGet = extractHcReadText(getResults[i]);
              const info = parseHcJsonOutput(rawGet) || (typeof getResults[i] === "object" && !("stdout" in (getResults[i] || {})) ? getResults[i] : null);
              const pids = [];
              for (const v of [
                info?.foreground?.pid,
                info?.pid,
                ...(Array.isArray(info?.pids) ? info.pids : []),
                ...(Array.isArray(info?.foreground?.pids) ? info.foreground.pids : []),
              ]) {
                const n = Number(v);
                if (Number.isInteger(n) && n > 1 && !pids.includes(n)) pids.push(n);
              }
              if (pids.length === 0) continue;
              const matchedAgent = agentsList.find((a) => a.address === addr);
              const fgName = info?.foreground?.name || (Array.isArray(info?.foreground?.argv) ? info.foreground.argv[0] : "") || matchedAgent?.app || "";
              const hintCwd = info?.foreground?.cwd || info?.cwd || tabPaneCwds[0] || workspaceRoot || "";
              const jsonlPath = await resolveAgentJsonlPathForAddr(addr, pids, hintCwd, fgName);
              if (isStale()) {
                return { editedPaths: [], worktreeAddTargets: [], commandText: "", jsonlCount: 0, subagentJsonlCount: 0 };
              }
              if (!jsonlPath || seenJsonl.has(jsonlPath)) continue;
              seenJsonl.add(jsonlPath);
              parentPaths.push(jsonlPath);
            }
          }

          if (parentPaths.length === 0) {
            return { editedPaths: [], worktreeAddTargets: [], commandText: "", jsonlCount: 0, subagentJsonlCount: 0 };
          }

          // 3. Discover bounded Claude Code subagent JSONLs (`<sessionId>/subagents/*.jsonl`)
          //    and read ALL parent + subagent JSONLs in a single fast batch.
          const batchItems = parentPaths.map((p) => ({
            path: p,
            tailBytes: AGENT_JSONL_TAIL_BYTES,
            headBytes: AGENT_JSONL_HEAD_BYTES,
          }));
          let subagentCount = 0;
          for (const parentPath of parentPaths) {
            if (!/\.jsonl$/i.test(parentPath)) continue;
            const subagentsDir = `${parentPath.slice(0, -6)}/subagents`;
            const subEntries = await safeReaddir(subagentsDir);
            if (isStale()) {
              return { editedPaths: [], worktreeAddTargets: [], commandText: "", jsonlCount: 0, subagentJsonlCount: 0 };
            }
            const subPaths = listSubagentJsonlPaths(parentPath, subEntries, MAX_SUBAGENT_JSONLS)
              .filter((p) => !seenJsonl.has(p));
            for (const sp of subPaths) {
              seenJsonl.add(sp);
              subagentCount += 1;
              batchItems.push({ path: sp, tailBytes: SUBAGENT_JSONL_TAIL_BYTES, headBytes: 0 });
            }
          }

          const batchResults = await readBoundedJsonlBatch(batchItems, {
            fsApi: fsPromises,
            execFn: boundedExec,
            isWindows,
            noStatTtlMs: TRANSCRIPT_THROTTLE_MS,
            cache: this.agentJsonlSignalsCache,
            concurrency: 4,
          });
          if (isStale()) {
            return { editedPaths: [], worktreeAddTargets: [], commandText: "", jsonlCount: 0, subagentJsonlCount: 0 };
          }

          const pathSet = new Set();
          const wtAdds = [];
          const cmdChunks = [];
          for (const res of batchResults) {
            if (!res) continue;
            let sig = null;
            if (res.fromCache && res.cached) {
              sig = res.cached;
            } else if (res.rawSlice) {
              sig = extractSessionSignalsFromJsonl(res.rawSlice, { isWindows, homeDir: userHomeDir });
              if (res.sigKey) {
                setBoundedCacheEntry(this.agentJsonlSignalsCache, res.sigKey, sig, 48);
              }
            }
            if (!sig) continue;
            for (const p of sig.editedPaths || []) pathSet.add(p);
            for (const wt of sig.worktreeAddTargets || []) wtAdds.push(wt);
            if (sig.commandText) cmdChunks.push(sig.commandText);
          }

          return {
            editedPaths: Array.from(pathSet),
            worktreeAddTargets: wtAdds,
            commandText: cmdChunks.join("\n"),
            jsonlCount: parentPaths.length,
            subagentJsonlCount: subagentCount,
          };
        };

        const ensureSessionTranscript = async (phaseName = "transcript") => {
          if (sessionTranscriptLoaded) return sessionTranscriptText;
          sessionTranscriptLoaded = true;
          if (!tabTermAddrs.length) return "";
          const trSig = "tab::" + tabTermAddrs.join(",");
          const nowTs = Date.now();
          if (!refreshSignals && this.lastTranscriptScan && this.lastTranscriptScan.sig === trSig && (nowTs - this.lastTranscriptScan.ts) < TRANSCRIPT_THROTTLE_MS) {
            sessionTranscriptText = this.lastTranscriptScan.text;
            sessionEditedPaths = Array.isArray(this.lastTranscriptScan.editedPaths) ? this.lastTranscriptScan.editedPaths : [];
            sessionWorktreeAddTargets = Array.isArray(this.lastTranscriptScan.worktreeAddTargets) ? this.lastTranscriptScan.worktreeAddTargets : [];
            sessionJsonlCount = Number(this.lastTranscriptScan.jsonlCount) || 0;
            sessionSubagentJsonlCount = Number(this.lastTranscriptScan.subagentJsonlCount) || 0;
            return sessionTranscriptText;
          }
          this.refreshPhase = phaseName;
          const emptyJsonlSignals = { editedPaths: [], worktreeAddTargets: [], commandText: "", jsonlCount: 0, subagentJsonlCount: 0, timedOut: false };
          const timedOutSentinel = { ...emptyJsonlSignals, timedOut: true };
          const [reads, jsonlSignals] = await Promise.all([
            Promise.all(tabTermAddrs.slice(0, 3).map((addr) => hcReadBounded(["read", "--lines", "180", addr], cx))),
            raceWithTimeout(
              loadJsonlSignalsForTab().catch(() => emptyJsonlSignals),
              8_000,
              { fallback: timedOutSentinel, timer: cx?.timer || null },
            ),
          ]);
          const scrollTranscript = reads.map(extractHcReadText).filter(Boolean).join("\n");
          const prevSameScan = this.lastTranscriptScan && this.lastTranscriptScan.sig === trSig ? this.lastTranscriptScan : null;
          if (jsonlSignals.timedOut && prevSameScan && prevSameScan.jsonlCount > 0) {
            sessionEditedPaths = Array.isArray(prevSameScan.editedPaths) ? prevSameScan.editedPaths : [];
            sessionWorktreeAddTargets = Array.isArray(prevSameScan.worktreeAddTargets) ? prevSameScan.worktreeAddTargets : [];
            sessionJsonlCount = Number(prevSameScan.jsonlCount) || 0;
            sessionSubagentJsonlCount = Number(prevSameScan.subagentJsonlCount) || 0;
          } else {
            sessionEditedPaths = jsonlSignals.editedPaths || [];
            sessionWorktreeAddTargets = jsonlSignals.worktreeAddTargets || [];
            sessionJsonlCount = Number(jsonlSignals.jsonlCount) || 0;
            sessionSubagentJsonlCount = Number(jsonlSignals.subagentJsonlCount) || 0;
          }
          const boundedCmdText = sliceBoundedHeadAndTailText(jsonlSignals.commandText || "", 24_576, 24_576);
          const combinedRaw = [boundedCmdText, sessionEditedPaths.join("\n"), scrollTranscript].filter(Boolean).join("\n");
          sessionTranscriptText = normalizeTranscriptForMatching(combinedRaw, false);
          if (!jsonlSignals.timedOut) {
            this.lastTranscriptScan = {
              sig: trSig,
              ts: nowTs,
              text: sessionTranscriptText,
              editedPaths: sessionEditedPaths,
              worktreeAddTargets: sessionWorktreeAddTargets,
              jsonlCount: sessionJsonlCount,
              subagentJsonlCount: sessionSubagentJsonlCount,
            };
          }
          return sessionTranscriptText;
        };

        let candidateServices;
        const usingBusCandidates = Boolean(busFresh && Array.isArray(bus?.candidates) && bus.candidates.length > 0);
        if (usingBusCandidates) {
          candidateServices = mergeBusCandidateServices(bus.candidates, bus.services, isWindows);
        } else {
          const cacheKey = `${workspaceRoot}|${on || ""}|${extraCwds.slice().sort().join(",")}`;
          const now = Date.now();
          const cachedCandidates = !force ? this.candidateCacheMap?.get(cacheKey) : null;
          if (cachedCandidates && (now - cachedCandidates.ts) < REPO_CACHE_TTL_MS) {
            candidateServices = cachedCandidates.services.map((s) => ({ ...s }));
          } else {
            this.refreshPhase = "discover";
            const discoverStart = Date.now();
            candidateServices = await discoverRepos(workspaceRoot, on, isWindows, extraCwds, boundedExec);
            if (isStale()) return;
            this.logger?.perfIfSlow?.("perf.discoverSlow", Date.now() - discoverStart, 1500, {
              candidatesCount: Array.isArray(candidateServices) ? candidateServices.length : 0,
              workspaceRoot,
            }, cx);
            setBoundedCacheEntry(
              this.candidateCacheMap,
              cacheKey,
              { services: candidateServices.map((s) => ({ ...s })), ts: Date.now() },
              8,
            );
          }
        }

        if (!candidateServices || candidateServices.length === 0) {
          this.services = [];
          this.allSessionFiles = [];
          this.files = [];
          this.open = null;
          this.stopAllWatchers();
          this.error = "Not a git repository";
          return;
        }

        // Pre-load existing session baseline so snapshots receive startHead & dirtyFiles upfront.
        this.refreshPhase = "baseline-peek";
        const preloadedBaseline = sessionTabId
          ? await peekExistingSessionBaseline(
              sessionTabId,
              workspaceRoot,
              tabTermAddrs,
              cx,
              () => ensureSessionTranscript("baseline-peek"),
            )
          : null;
        if (isStale()) return;

        const SNAPSHOT_CONCURRENCY = 4;

        // Discover Git linked worktrees across all session-relevant & sibling microservices
        // (zero-git local `.git` / `.git/worktrees` reads + JSONL session signals; lock-free
        // `git worktree list --porcelain` over SSH) and resolve per-tab worktree isolation so
        // worktrees touched across one or multiple services appear accurately in Review.
        this.refreshPhase = "worktree-detect";
        const persistedWorktreeBindings = readPlainObject(tabFlowObj?.worktreeBindings);
        let worktreeTranscript = "";
        if (tabTermAddrs.length > 0) {
          worktreeTranscript = await ensureSessionTranscript("worktree-detect");
          if (isStale()) return;
        }

        let workspaceWorktreeMeta = { isWorktree: false, mainRepoRoot: normWs, worktreeName: "", worktreeGitDir: "" };
        const linkedWorktreesByMain = new Map();
        const addLinkedWorktreesForMain = (mainRoot, wtList) => {
          const normMain = normPathStr(mainRoot);
          const cmpMain = normCmpStr(normMain, isWindows);
          if (!cmpMain || !Array.isArray(wtList) || wtList.length === 0) return;
          const existing = linkedWorktreesByMain.get(cmpMain) || [];
          const seenWt = new Set(existing.map((w) => normCmpStr(w.root, isWindows)));
          for (const wt of wtList) {
            const cmpWt = normCmpStr(wt?.root, isWindows);
            if (!cmpWt || seenWt.has(cmpWt)) continue;
            seenWt.add(cmpWt);
            existing.push(wt);
          }
          if (existing.length > 0) linkedWorktreesByMain.set(cmpMain, existing);
        };

        const candidateByCmpRoot = new Map();
        for (const svc of candidateServices) {
          if (!svc?.root) continue;
          candidateByCmpRoot.set(normCmpStr(svc.root, isWindows), svc);
        }
        const ensureCandidateForGitRoot = (rootPath, meta = null) => {
          const normRoot = normPathStr(rootPath);
          const cmpRoot = normCmpStr(normRoot, isWindows);
          if (!normRoot || !cmpRoot) return null;
          let cand = candidateByCmpRoot.get(cmpRoot);
          if (!cand) {
            const isInsideWs = isSameOrChildPath(normRoot, normWs, isWindows);
            const relPath = isInsideWs && cmpRoot !== cmpWs ? normRoot.slice(normWs.length + 1) : "";
            const name = normRoot.split("/").filter(Boolean).pop() || "root";
            const id = relPath || (cmpRoot === cmpWs ? "." : `../${name}`);
            cand = { id, name, relPath, root: normRoot, isSibling: !isInsideWs };
            candidateServices.push(cand);
            candidateByCmpRoot.set(cmpRoot, cand);
          }
          if (meta?.isWorktree && meta.mainRepoRoot) {
            const wtLike = {
              root: normRoot,
              name: normRoot.split("/").filter(Boolean).pop() || meta.worktreeName || cand.name,
              mainRepoRoot: meta.mainRepoRoot,
              worktreeName: meta.worktreeName || "",
            };
            const identity = buildWorktreeServiceIdentity(wtLike, normWs, isWindows);
            cand.id = identity.id;
            cand.name = identity.name;
            cand.relPath = identity.relPath;
            cand.isSibling = identity.isSibling;
            cand.isWorktree = true;
            cand.mainRepoRoot = meta.mainRepoRoot;
            cand.worktreeGitDir = meta.worktreeGitDir || "";
            cand.worktreeName = meta.worktreeName || wtLike.name;
          }
          return cand;
        };

        let fsPromisesWorksInWorkspace = true;
        const readLinkedWorktreesCached = async (mainRoot, { allowGitFallback = false } = {}) => {
          const normMain = normPathStr(mainRoot);
          const cmpMain = normCmpStr(normMain, isWindows);
          if (!normMain || !cmpMain) return [];
          const cached = !refreshSignals ? this.linkedWorktreeCache?.get(cmpMain) : null;
          if (cached && (Date.now() - cached.ts) < WORKTREE_CACHE_TTL_MS) {
            return cached.list;
          }
          const diag = { readdirCount: 0, readdirFailed: false, candidateCount: 0, gitdirReadCount: 0, existsPassedCount: 0, entryShape: "" };
          let list = fsPromisesWorksInWorkspace
            ? await readLocalLinkedWorktrees(normMain, WORKSPACE_FS, diag).catch(() => [])
            : [];
          let suspiciousEmpty = false;
          if (list.length === 0) {
            const hasWorktreesDir = fsPromisesWorksInWorkspace
              && (diag.readdirCount > 0 || await safeExists(join(normMain, ".git", "worktrees")));
            if (hasWorktreesDir || (!fsPromisesWorksInWorkspace && allowGitFallback)) {
              suspiciousEmpty = hasWorktreesDir;
              const wtRes = await boundedExec("git", [...READ, "worktree", "list", "--porcelain"], {
                cwd: normMain,
                timeout: Math.min(DEFAULT_GIT_EXEC_TIMEOUT_MS, 4_000),
              }).catch(() => null);
              if (wtRes?.code === 0 && wtRes.stdout) {
                const parsedWt = parseGitWorktreeListPorcelain(wtRes.stdout);
                if (Array.isArray(parsedWt.worktrees) && parsedWt.worktrees.length > 0) {
                  list = parsedWt.worktrees;
                }
              }
              if (hasWorktreesDir) {
                this.logger?.warn("review.worktreeLocalFallback", {
                  readdirCount: diag.readdirCount,
                  candidateCount: diag.candidateCount,
                  gitdirReadCount: diag.gitdirReadCount,
                  existsPassedCount: diag.existsPassedCount,
                  entryShape: diag.entryShape || "",
                  gitFallbackCount: list.length,
                }, cx);
              }
            }
          }
          if (list.length > 0 || !suspiciousEmpty) {
            setBoundedCacheEntry(this.linkedWorktreeCache, cmpMain, { list, ts: Date.now() }, 128);
          }
          return list;
        };

        if (!on) {
          fsPromisesWorksInWorkspace = await safeExists(workspaceRoot);
          workspaceWorktreeMeta = await inspectLocalGitWorktreeMeta(workspaceRoot, WORKSPACE_FS);
          if (isStale()) return;

          // Resolve git roots directly from JSONL mutating paths, `git worktree add` targets,
          // command directory hints (`cd`, `git -C`, `hc --cwd`, `worktrees/<name>`), active tab
          // pane cwds, persisted bindings, and prior sessionRepos (works outside `~` via
          // `herdr.readTextFile` without relying solely on shallow folder scans or `fs/promises`).
          const seedDirs = new Set();
          const addSeedPath = (rawPath, isDir = false) => {
            const norm = resolveNormalizedPath("", rawPath, userHomeDir, isWindows);
            if (!norm) return;
            if (norm.includes("/.git/") || norm.endsWith("/.git")) return;
            const target = isDir ? norm : (getParentDir(norm) || norm);
            if (target) seedDirs.add(target);
          };
          for (const p of sessionEditedPaths) addSeedPath(p, false);
          for (const addEntry of sessionWorktreeAddTargets) {
            const baseCands = [];
            if (addEntry.gitCwd) baseCands.push(resolveNormalizedPath(normWs, addEntry.gitCwd, userHomeDir, isWindows));
            baseCands.push(normWs, ...tabPaneCwds);
            for (const base of baseCands) {
              const resolved = resolveNormalizedPath(base, addEntry.path, userHomeDir, isWindows);
              if (resolved) addSeedPath(resolved, true);
            }
          }
          if (worktreeTranscript) {
            const dirHints = extractTranscriptDirectoryHints(worktreeTranscript, {
              baseDir: normWs,
              homeDir: userHomeDir,
              isWindows,
            });
            for (const hintDir of dirHints) addSeedPath(hintDir, true);
          }
          for (const c of tabPaneCwds) addSeedPath(c, true);
          for (const [k, v] of Object.entries(persistedWorktreeBindings)) {
            addSeedPath(k, true);
            if (v?.root && v.root !== WORKTREE_MAIN_OVERRIDE) addSeedPath(v.root, true);
            if (Array.isArray(v?.roots)) {
              for (const r of v.roots) addSeedPath(r, true);
            }
          }
          for (const r of prevSessionReposList) addSeedPath(r, true);

          const knownCandidateRoots = candidateServices.map((s) => s?.root).filter(Boolean);
          const seedList = Array.from(seedDirs).slice(0, 96);
          const seedGitRoots = await runWithConcurrency(
            seedList,
            12,
            (dir) => findLocalGitRoot(dir, 16, knownCandidateRoots, isWindows).catch(() => null),
            isStale,
          );
          if (isStale()) return;

          const seedDiscoveredRoots = new Set();
          for (const gitRoot of seedGitRoots) {
            if (gitRoot) {
              ensureCandidateForGitRoot(gitRoot);
              const cmpSeedRoot = normCmpStr(gitRoot, isWindows);
              if (cmpSeedRoot) seedDiscoveredRoots.add(cmpSeedRoot);
            }
          }

          // Inspect `.git` metadata on non-sibling candidates, seed-discovered candidates, and
          // transcript-mentioned siblings using `WORKSPACE_FS` (`readTextFile` fallback) so linked
          // worktrees anywhere on disk (including outside `~`) resolve their `mainRepoRoot`.
          const normTranscriptForWt = worktreeTranscript ? normalizeTranscriptForMatching(worktreeTranscript, isWindows) : "";
          const inspectTargets = [];
          const seenInspect = new Set();
          for (const svc of candidateServices) {
            if (!svc?.root) continue;
            const cmpRoot = normCmpStr(svc.root, isWindows);
            if (!cmpRoot || seenInspect.has(cmpRoot)) continue;
            const mentioned = Boolean(
              !svc.isSibling ||
              seedDiscoveredRoots.has(cmpRoot) ||
              sessionEditedPaths.some((p) => isSameOrChildPath(p, svc.root, isWindows)) ||
              (normTranscriptForWt && serviceMentionedInTranscript(svc, normTranscriptForWt, isWindows, true)),
            );
            if (mentioned) {
              seenInspect.add(cmpRoot);
              inspectTargets.push(svc);
            }
          }
          const inspectedMetas = await runWithConcurrency(
            inspectTargets,
            16,
            (svc) => inspectLocalGitWorktreeMeta(svc.root, WORKSPACE_FS).catch(() => null),
            isStale,
          );
          if (isStale()) return;
          for (let i = 0; i < inspectTargets.length; i += 1) {
            const svc = inspectTargets[i];
            const meta = inspectedMetas[i];
            if (meta?.isWorktree && meta.mainRepoRoot) {
              ensureCandidateForGitRoot(svc.root, meta);
              addLinkedWorktreesForMain(meta.mainRepoRoot, [{
                root: normPathStr(svc.root),
                name: normPathStr(svc.root).split("/").filter(Boolean).pop() || meta.worktreeName || svc.name,
                worktreeName: meta.worktreeName || "",
                mainRepoRoot: normPathStr(meta.mainRepoRoot),
                worktreeGitDir: normPathStr(meta.worktreeGitDir || ""),
                branch: svc.branch || "",
                createdAtMs: 0,
              }]);
            }
          }

          const mainRootsToScan = new Map();
          const relevantMainRoots = new Set();
          const queueMainScan = (rawRoot, isRelevant = false) => {
            const normMain = normPathStr(rawRoot);
            const cmpMain = normCmpStr(normMain, isWindows);
            if (!normMain || !cmpMain) return;
            if (!mainRootsToScan.has(cmpMain)) {
              mainRootsToScan.set(cmpMain, normMain);
            }
            if (isRelevant) relevantMainRoots.add(cmpMain);
          };
          const wsMainRoot = workspaceWorktreeMeta.isWorktree ? workspaceWorktreeMeta.mainRepoRoot : normWs;
          if (workspaceWorktreeMeta.isWorktree || candidateByCmpRoot.has(normCmpStr(wsMainRoot, isWindows))) {
            queueMainScan(wsMainRoot, true);
          }
          for (const r of prevSessionReposList) {
            queueMainScan(r, true);
          }
          for (const [k, v] of Object.entries(persistedWorktreeBindings)) {
            if (v?.root !== WORKTREE_MAIN_OVERRIDE) queueMainScan(k, true);
          }
          for (const svc of candidateServices) {
            if (!svc?.root) continue;
            const cmpSvc = normCmpStr(svc.root, isWindows);
            const isSeedOrEdited = Boolean(
              seedDiscoveredRoots.has(cmpSvc) ||
              sessionEditedPaths.some((p) => isSameOrChildPath(p, svc.root, isWindows)),
            );
            if (svc.isWorktree && svc.mainRepoRoot) {
              queueMainScan(svc.mainRepoRoot, true);
            } else if (!svc.isSibling || isSeedOrEdited) {
              queueMainScan(svc.root, isSeedOrEdited);
            }
          }
          // Prioritized sibling microservice `.git/worktrees` discovery (transcript-mentioned first, cap 128)
          const siblingScanPool = candidateServices
            .filter((s) => s?.root && s.isSibling && !s.isWorktree)
            .map((s) => ({
              svc: s,
              hit: Boolean(normTranscriptForWt && serviceMentionedInTranscript(s, normTranscriptForWt, isWindows, true)),
            }))
            .sort((a, b) => (a.hit ? 0 : 1) - (b.hit ? 0 : 1));
          for (const item of siblingScanPool) {
            if (mainRootsToScan.size >= 128) break;
            queueMainScan(item.svc.root, item.hit);
          }

          // When `fs/promises` is denied outside `~`, limit `git worktree list --porcelain`
          // fallback strictly to prioritized relevant main repos (capped at MAX_GIT_WORKTREE_FALLBACK_REPOS)
          // so we discover linked worktrees reliably without spawning git on dozens of untouched siblings.
          const scanList = fsPromisesWorksInWorkspace
            ? Array.from(mainRootsToScan.values())
            : Array.from(mainRootsToScan.entries())
                .filter(([cmpMain]) => relevantMainRoots.has(cmpMain))
                .slice(0, MAX_GIT_WORKTREE_FALLBACK_REPOS)
                .map(([, normMain]) => normMain);
          const wtResults = await runWithConcurrency(
            scanList,
            fsPromisesWorksInWorkspace ? 16 : 4,
            (mainRoot) => readLinkedWorktreesCached(mainRoot, { allowGitFallback: !fsPromisesWorksInWorkspace }),
            isStale,
            { budgetMs: 4_500, minCompleted: 1 },
          );
          if (isStale()) return;
          for (let i = 0; i < scanList.length; i += 1) {
            addLinkedWorktreesForMain(scanList[i], wtResults[i]);
          }
        } else {
          const sshWtTargets = [workspaceRoot];
          const seenSsh = new Set([cmpWs]);
          const normTranscriptForSsh = worktreeTranscript ? normalizeTranscriptForMatching(worktreeTranscript, isWindows) : "";
          for (const extraRoot of [...tabPaneCwds, ...prevSessionReposList, ...Object.keys(persistedWorktreeBindings)]) {
            const norm = normPathStr(extraRoot);
            const cmp = normCmpStr(norm, isWindows);
            if (norm && cmp && !seenSsh.has(cmp) && sshWtTargets.length < 8) {
              seenSsh.add(cmp);
              sshWtTargets.push(norm);
            }
          }
          for (const svc of candidateServices) {
            if (sshWtTargets.length >= 8) break;
            if (!svc?.root) continue;
            const cmp = normCmpStr(svc.root, isWindows);
            if (cmp && !seenSsh.has(cmp) && normTranscriptForSsh && serviceMentionedInTranscript(svc, normTranscriptForSsh, isWindows, true)) {
              seenSsh.add(cmp);
              sshWtTargets.push(normPathStr(svc.root));
            }
          }
          const wtListResults = await runWithConcurrency(
            sshWtTargets,
            4,
            (cwdRoot) => boundedExec("git", [...READ, "worktree", "list", "--porcelain"], {
              cwd: cwdRoot,
              on,
              timeout: Math.min(DEFAULT_GIT_EXEC_TIMEOUT_MS, 5_000),
            }).catch(() => null),
            isStale,
          );
          if (isStale()) return;
          for (let i = 0; i < sshWtTargets.length; i += 1) {
            const wtListRes = wtListResults[i];
            if (wtListRes?.code !== 0 || !wtListRes.stdout) continue;
            const parsedWt = parseGitWorktreeListPorcelain(wtListRes.stdout);
            if (parsedWt.mainRepoRoot) {
              const cmpMain = normCmpStr(parsedWt.mainRepoRoot, isWindows);
              if (i === 0 && cmpMain && cmpMain !== cmpWs) {
                const selfEntry = parsedWt.worktrees.find((w) => normCmpStr(w.root, isWindows) === cmpWs);
                workspaceWorktreeMeta = {
                  isWorktree: true,
                  mainRepoRoot: parsedWt.mainRepoRoot,
                  worktreeName: selfEntry?.name || (normWs.split("/").filter(Boolean).pop() || ""),
                  worktreeGitDir: "",
                };
              }
              addLinkedWorktreesForMain(parsedWt.mainRepoRoot, parsedWt.worktrees);
            }
          }
        }

        // Inject discovered linked worktrees into `candidateServices` using collision-safe identities.
        if (workspaceWorktreeMeta.isWorktree) {
          ensureCandidateForGitRoot(workspaceRoot, workspaceWorktreeMeta);
        }
        for (const wtList of linkedWorktreesByMain.values()) {
          for (const wt of wtList) {
            const cmpWt = normCmpStr(wt.root, isWindows);
            if (!cmpWt) continue;
            const existingCand = candidateByCmpRoot.get(cmpWt);
            if (existingCand) {
              ensureCandidateForGitRoot(wt.root, {
                isWorktree: true,
                mainRepoRoot: wt.mainRepoRoot,
                worktreeGitDir: wt.worktreeGitDir || "",
                worktreeName: wt.worktreeName || existingCand.name,
              });
              if (!existingCand.branch && wt.branch) existingCand.branch = wt.branch;
            } else {
              const identity = buildWorktreeServiceIdentity(wt, normWs, isWindows);
              const wtService = {
                id: identity.id,
                name: identity.name,
                relPath: identity.relPath,
                root: wt.root,
                isSibling: identity.isSibling,
                isWorktree: true,
                mainRepoRoot: wt.mainRepoRoot,
                worktreeGitDir: wt.worktreeGitDir || "",
                worktreeName: wt.worktreeName || wt.name,
                branch: wt.branch || "",
              };
              candidateServices.push(wtService);
              candidateByCmpRoot.set(cmpWt, wtService);
            }
          }
        }

        const worktreeSessionStartedAt = Number(
          preloadedBaseline?.baseline?.startedAt ||
          tabFlowObj?.sessionStartedAt ||
          tabFlowObj?.createdAt ||
          0,
        );
        const worktreeResolution = resolveSessionWorktreeBindings({
          workspaceRoot,
          paneCwds: tabPaneCwds,
          transcript: worktreeTranscript,
          editedPaths: sessionEditedPaths,
          extraWorktreeAddTargets: sessionWorktreeAddTargets,
          homeDir: userHomeDir,
          linkedWorktreesByMain,
          workspaceWorktreeMeta,
          persistedBindings: persistedWorktreeBindings,
          sessionStartedAt: worktreeSessionStartedAt,
          isWindows,
        });
        const {
          activeBindings: activeWorktreeBindings,
          shadowedMainRoots,
          activeWorktreeRoots,
          nextPersistedBindings,
        } = worktreeResolution;

        const wsMainRootNorm = normPathStr(workspaceWorktreeMeta.isWorktree ? workspaceWorktreeMeta.mainRepoRoot : normWs);
        const wsMainCmp = normCmpStr(wsMainRootNorm, isWindows);
        const wsLinkedWorktrees = linkedWorktreesByMain.get(wsMainCmp) || [];
        const wsActiveBinding = activeWorktreeBindings.get(wsMainCmp) || null;
        this.workspaceWorktreeMainRoot = wsMainRootNorm;
        this.workspaceWorktrees = wsLinkedWorktrees.map((w) => ({ ...w }));
        this.workspaceIsDirectWorktree = Boolean(workspaceWorktreeMeta.isWorktree);
        this.activeWorkspaceWorktree = wsActiveBinding
          ? {
              root: wsActiveBinding.worktree.root,
              name: wsActiveBinding.worktree.name,
              branch: wsActiveBinding.worktree.branch || "",
              mainRepoRoot: wsActiveBinding.mainRepoRoot,
              source: wsActiveBinding.source,
              mode: wsActiveBinding.mode,
            }
          : null;
        const activeSessionWts = [];
        const seenSessionWt = new Set();
        for (const binding of activeWorktreeBindings.values()) {
          const list = Array.isArray(binding?.worktrees) && binding.worktrees.length > 0
            ? binding.worktrees
            : (binding?.worktree ? [binding.worktree] : []);
          for (const w of list) {
            const cmpWt = normCmpStr(w?.root, isWindows);
            if (!cmpWt || seenSessionWt.has(cmpWt)) continue;
            seenSessionWt.add(cmpWt);
            const svcMatch = candidateByCmpRoot.get(cmpWt);
            activeSessionWts.push({
              root: normPathStr(w.root),
              name: svcMatch?.name || w.name,
              branch: w.branch || svcMatch?.branch || "",
              mainRepoRoot: binding.mainRepoRoot,
              source: binding.source,
              mode: binding.mode,
            });
          }
        }
        for (const cmpWt of activeWorktreeRoots) {
          if (seenSessionWt.has(cmpWt)) continue;
          const svcMatch = candidateByCmpRoot.get(cmpWt);
          if (!svcMatch) continue;
          seenSessionWt.add(cmpWt);
          activeSessionWts.push({
            root: normPathStr(svcMatch.root),
            name: svcMatch.name,
            branch: svcMatch.branch || "",
            mainRepoRoot: svcMatch.mainRepoRoot || "",
            source: "auto",
            mode: "auto",
          });
        }
        this.activeSessionWorktrees = activeSessionWts;
        if (this.workspaceWorktrees.length === 0) {
          this.worktreePickerOpen = false;
        }

        // Two-phase targeted snapshotting with wave budgets:
        // Phase 1a (`corePrimary`) snapshots active worktrees, workspaceRoot, and active tab paneCwds first.
        // Phase 1b (`secondaryPrimary`) snapshots restored sessionRepos (dirty/ahead first) and
        // small container repos within the remaining time budget so bloated sessionRepos never
        // starve the active workspace or trigger an all-or-nothing watchdog wipe.
        // Main repositories shadowed by an active session worktree are excluded completely.
        const normSessionEditedForSelect = sessionEditedPaths
          .map((p) => resolveNormalizedPath("", p, userHomeDir, isWindows))
          .filter(Boolean);
        const {
          corePrimary,
          secondaryPrimary,
          deferred: deferredCandidates,
        } = selectSnapshotCandidateRepos(
          candidateServices,
          {
            workspaceRoot,
            paneCwds: tabPaneCwds,
            sessionRepos: prevSessionReposList,
            editedPaths: normSessionEditedForSelect,
            activeWorktreeRoots,
            shadowedMainRoots,
            isWindows,
          },
        );

        const snapshotService = (service) => {
          const baselineRepo = findBaselineRepoEntry(preloadedBaseline?.baseline?.repos, service?.root, isWindows);
          return loadServiceSessionSnapshot(service, on, {
            baselineRepo,
            isStale,
            baseRefCache: this.baseRefCache,
            bypassBaseRefCache: force && !recoveringFromTimeout,
            cleanSnapshotCache: this.cleanSnapshotCache,
            bypassCleanSnapshotCache: force && !recoveringFromTimeout,
          }, boundedExec);
        };

        this.refreshPhase = "snapshots";
        const coreResults = corePrimary.length > 0
          ? await runWithConcurrency(corePrimary, SNAPSHOT_CONCURRENCY, snapshotService, isStale)
          : [];
        if (isStale()) return;

        let secondaryResults = [];
        const budgetDeferredSecondary = [];
        if (secondaryPrimary.length > 0) {
          const remainingForSecondaryMs = Math.max(3_000, watchdogMs - (Date.now() - refreshStartedAt) - 4_500);
          const rawSecondary = await runWithConcurrency(
            secondaryPrimary,
            SNAPSHOT_CONCURRENCY,
            snapshotService,
            isStale,
            { budgetMs: remainingForSecondaryMs, minCompleted: 1 },
          );
          if (isStale()) return;
          for (let i = 0; i < secondaryPrimary.length; i += 1) {
            if (rawSecondary[i]) {
              secondaryResults.push(rawSecondary[i]);
            } else {
              budgetDeferredSecondary.push(secondaryPrimary[i]);
            }
          }
        }
        const primaryResults = [...coreResults, ...secondaryResults];
        const snapshottedPrimary = [
          ...corePrimary,
          ...secondaryPrimary.filter((_, idx) => Boolean(secondaryResults.find((r) => r?.service === secondaryPrimary[idx]))),
        ];

        // Phase 2: filter deferred sibling repositories using zero-git signals (agent transcript
        // mentions + direct `.git/HEAD` branch reads when on a non-base feature branch).
        let relevantDeferred = [];
        let deferredResults = [];
        const remainingForDeferredMs = watchdogMs - (Date.now() - refreshStartedAt) - 4_000;
        if (deferredCandidates.length > 0 && budgetDeferredSecondary.length === 0 && remainingForDeferredMs > 2_500) {
          const primaryActiveBranches = collectActiveFeatureBranches(primaryResults, {
            workspaceRoot,
            paneCwds: tabPaneCwds,
            activeWorktreeRoots,
            isWindows,
          });
          let probeTranscript = "";
          if (tabTermAddrs.length > 0) {
            probeTranscript = await ensureSessionTranscript("sibling-probe");
            if (isStale()) return;
          }
          const probedBranches = new Map();
          if (primaryActiveBranches.size > 0 && !on) {
            this.refreshPhase = "sibling-probe";
            const probeSlice = deferredCandidates.slice(0, MAX_SIBLING_HEAD_PROBES);
            const branches = await runWithConcurrency(
              probeSlice,
              16,
              (service) => readLocalGitHeadBranch(service?.root, WORKSPACE_FS),
              isStale,
            );
            if (isStale()) return;
            for (let i = 0; i < probeSlice.length; i += 1) {
              const br = branches[i];
              if (br && probeSlice[i]?.root) {
                probedBranches.set(normCmpStr(probeSlice[i].root, isWindows), br);
              }
            }
          }
          relevantDeferred = selectRelevantDeferredRepos(deferredCandidates, {
            transcript: probeTranscript,
            activeFeatureBranches: primaryActiveBranches,
            probedBranches,
            isWindows,
          });
          if (relevantDeferred.length > 0) {
            this.refreshPhase = "snapshots-siblings";
            const siblingBudgetMs = Math.max(2_500, watchdogMs - (Date.now() - refreshStartedAt) - 3_500);
            const partialDeferred = [];
            await raceWithTimeout(
              runWithConcurrency(
                relevantDeferred,
                SNAPSHOT_CONCURRENCY,
                async (service) => {
                  const snap = await snapshotService(service);
                  if (snap && !snap.stale) partialDeferred.push(snap);
                  return snap;
                },
                isStale,
                { budgetMs: siblingBudgetMs, minCompleted: 1 },
              ),
              siblingBudgetMs,
              { fallback: null, timer: cx?.timer || null },
            );
            if (isStale()) return;
            deferredResults = partialDeferred;
          }
        }

        const snapshottedServices = [...snapshottedPrimary, ...deferredResults.map((r) => r.service).filter(Boolean)];
        const serviceResults = [...primaryResults, ...deferredResults].filter((r) => Boolean(r && !r.stale));

        const erroredServiceIds = new Set();
        let firstSnapshotError = null;
        for (const res of serviceResults) {
          if (res.error) {
            if (!firstSnapshotError) firstSnapshotError = res;
            if (res.service?.id) erroredServiceIds.add(res.service.id);
          }
        }
        if (firstSnapshotError) {
          this.logger?.error("review.snapshotFailed", firstSnapshotError.error, {
            serviceId: firstSnapshotError.service?.id || "",
            serviceName: firstSnapshotError.service?.name || "",
            erroredCount: erroredServiceIds.size,
            candidatesCount: candidateServices.length,
            snapshottedCount: serviceResults.length,
          }, cx);
        }

        this.refreshPhase = "baseline-init";
        const baselineInit = sessionTabId
          ? await resolveOrInitSessionBaseline(
              sessionTabId,
              serviceResults,
              tabTermAddrs,
              workspaceRoot,
              preloadedBaseline,
              cx,
              () => ensureSessionTranscript("baseline-init"),
            )
          : { baseline: null, isFresh: false, dirtyChanged: false, primaryBranch: "" };
        if (isStale()) return;

        const sessionBaseline = baselineInit.baseline;
        let baselineDirtyChanged = Boolean(baselineInit.dirtyChanged);
        let touchedResults = [];
        let totalHiddenPreExisting = 0;
        this.lastCandidateRoots = snapshottedServices.map((s) => normPathStr(s?.root)).filter(Boolean);
        this.lastPrimaryBranch = baselineInit.primaryBranch || "";

        const activeFeatureBranches = collectActiveFeatureBranches(serviceResults, {
          workspaceRoot,
          paneCwds: tabPaneCwds,
          activeWorktreeRoots,
          isWindows,
        });

        if (sessionTabId && sessionBaseline) {
          const startedAt = sessionBaseline.startedAt || 0;
          const flowsNow = safeReadFlows();
          const curFlowNow = readPlainObject(flowsNow[sessionTabId]);
          const prevSessionRepos = new Set(
            Array.isArray(curFlowNow.sessionRepos)
              ? curFlowNow.sessionRepos.map((r) => normCmpStr(r, isWindows)).filter(Boolean)
              : []
          );
          const normPaneCwds = tabPaneCwds.map((c) => normPathStr(c)).filter(Boolean);

          const needsSessionTranscript = shouldLoadTranscriptForRepoAttribution(serviceResults, {
            workspaceRoot,
            paneCwds: tabPaneCwds,
            activeWorktreeRoots,
            shadowedMainRoots,
            activeFeatureBranches,
            baselineRepos: sessionBaseline.repos,
            isFreshBaseline: Boolean(baselineInit.isFresh),
            isWindows,
          });

          let sessionTranscript = sessionTranscriptLoaded ? sessionTranscriptText : "";
          if (needsSessionTranscript && tabTermAddrs.length > 0) {
            sessionTranscript = await ensureSessionTranscript("transcript");
            if (isStale()) return;
          }
          const normSessionTranscript = sessionTranscript
            ? normalizeTranscriptForMatching(sessionTranscript, isWindows)
            : "";

          const normSessionEditedPaths = sessionEditedPaths
            .map((p) => resolveNormalizedPath("", p, userHomeDir, isWindows))
            .filter(Boolean);

          for (const res of serviceResults) {
            const normRoot = normPathStr(res.service?.root);
            const cmpRoot = normCmpStr(normRoot, isWindows);
            if (res.error || (cmpRoot && shadowedMainRoots.has(cmpRoot))) {
              res.touched = false;
              continue;
            }
            let baselineRepo = findBaselineRepoEntry(sessionBaseline.repos, normRoot, isWindows);
            const rawUnifiedFiles = Array.isArray(res.files) ? res.files : [];
            const rawWorkingFiles = Array.isArray(res.workingFiles) ? res.workingFiles : [];
            const inActiveWorktree = Boolean(cmpRoot && activeWorktreeRoots.has(cmpRoot));
            const isWorktreeRepo = Boolean(res.service?.isWorktree || inActiveWorktree);
            const inPaneCwd = Boolean(normRoot && normPaneCwds.some((c) => isSameOrChildPath(c, normRoot, isWindows)));
            const inWorkspaceRoot = Boolean((cmpRoot && cmpWs && cmpRoot === cmpWs) || inActiveWorktree);
            const sameFeatureBranch = isMatchingFeatureBranch(res.branch || res.service?.branch, activeFeatureBranches);
            const inSessionRepos = Boolean(cmpRoot && prevSessionRepos.has(cmpRoot));
            const editedInTranscript = Boolean(
              normRoot && normSessionEditedPaths.some((p) => isSameOrChildPath(p, normRoot, isWindows)),
            );
            const needsTranscriptCheck = Boolean(normSessionTranscript && !inWorkspaceRoot && !inPaneCwd && !sameFeatureBranch && !editedInTranscript);
            const matchedTranscript = needsTranscriptCheck
              ? serviceMentionedInTranscript(res.service, normSessionTranscript, isWindows, true)
              : false;
            const changedFileMatchedTranscript = needsTranscriptCheck
              ? changedFilesMatchTranscript(res.service, rawUnifiedFiles, normSessionTranscript, isWindows, true)
              : false;

            let sessionFiles = [];
            let visibleWorkingFiles = [];
            let hiddenCount = 0;

            if (isWorktreeRepo) {
              // Dedicated per-development worktrees always compare cleanly in full against origin/<base>.
              sessionFiles = rawUnifiedFiles;
              visibleWorkingFiles = rawWorkingFiles;
              hiddenCount = 0;
              if (!baselineRepo && normRoot) {
                baselineRepo = {
                  dirtyFiles: {},
                  ...(res.headHash ? { startHead: res.headHash } : {}),
                  ...(res.branch ? { startBranch: res.branch } : {}),
                };
                sessionBaseline.repos[normRoot] = baselineRepo;
                baselineDirtyChanged = true;
              }
            } else if (baselineRepo) {
              // Backfill missing startHead/startBranch for pre-upgrade disk baselines.
              if (res.headHash && !baselineRepo.startHead) {
                baselineRepo.startHead = res.headHash;
                baselineDirtyChanged = true;
              }
              if (res.branch && !baselineRepo.startBranch) {
                baselineRepo.startBranch = res.branch;
                baselineDirtyChanged = true;
              }
              const unifiedPart = partitionSessionUnifiedEntries(rawUnifiedFiles, baselineRepo, res.committedPaths, startedAt);
              sessionFiles = unifiedPart.visible;
              hiddenCount = unifiedPart.hidden.length;
              const workingPart = partitionSessionUnifiedEntries(rawWorkingFiles, baselineRepo, null, startedAt);
              visibleWorkingFiles = workingPart.visible;
            } else {
              // Do NOT treat prose-only filename mentions (`changedFileMatchedTranscript`, e.g.
              // mentioning `application-dev.yml` or `CLAUDE.md` in chat) as mutating attribution
              // for an unbaselined sibling repo when mtimeMs is unavailable (QuickJS lacks stat).
              const isAttributed = Boolean(
                inActiveWorktree ||
                inPaneCwd ||
                inWorkspaceRoot ||
                sameFeatureBranch ||
                editedInTranscript
              );
              const unbaselinedRes = filterUnbaselinedRepoEntries(rawWorkingFiles, startedAt, { isAttributed, editedInTranscript });
              visibleWorkingFiles = unbaselinedRes.sessionFiles;
              const newBaselineRepo = {
                dirtyFiles: unbaselinedRes.backfillDirtyFiles,
                ...(res.headHash ? { startHead: res.headHash } : {}),
                ...(res.branch ? { startBranch: res.branch } : {}),
              };
              if (normRoot) {
                sessionBaseline.repos[normRoot] = newBaselineRepo;
                baselineDirtyChanged = true;
              }
              baselineRepo = newBaselineRepo;
              const unifiedPart = partitionSessionUnifiedEntries(rawUnifiedFiles, baselineRepo, res.committedPaths, startedAt);
              sessionFiles = unifiedPart.visible;
              hiddenCount = unifiedPart.hidden.length;
            }

            const hasNewWorkingEdit = visibleWorkingFiles.length > 0;
            const hasActivity = evaluateRepoSessionActivity({
              hasNewWorkingEdit,
              inPaneCwd,
              inWorkspaceRoot,
              sameFeatureBranch,
              inSessionRepos,
              startHead: baselineRepo?.startHead || "",
              headHash: res.headHash || "",
              repoMatchesTranscript: matchedTranscript,
              changedFileMatchesTranscript: changedFileMatchedTranscript,
              editedInTranscript,
              isActiveWorktree: inActiveWorktree,
            });

            if (!isWorktreeRepo && (hasActivity || !res.service?.isSibling)) {
              totalHiddenPreExisting += hiddenCount;
            }

            const displayFiles = (this.showAllWorkingChanges || isWorktreeRepo) ? rawUnifiedFiles : sessionFiles;
            const displayDirtyFiles = (this.showAllWorkingChanges || isWorktreeRepo) ? rawWorkingFiles : visibleWorkingFiles;
            const dirtyPaths = displayDirtyFiles.map((w) => w.path).filter(Boolean);
            const stagePaths = selectPathsToStageForCommit(displayDirtyFiles);

            res.allUnifiedFiles = rawUnifiedFiles;
            res.files = displayFiles;
            if (res.service) {
              res.service.dirtyPaths = dirtyPaths;
              res.service.stagePaths = stagePaths;
              res.service.workingCount = dirtyPaths.length;
              res.service.unifiedCount = displayFiles.length;
            }
            const showForPreExistingRecovery = Boolean(this.showAllWorkingChanges && (!res.service?.isSibling || inActiveWorktree) && hiddenCount > 0);
            res.touched = Boolean((hasActivity || showForPreExistingRecovery) && displayFiles.length > 0);
          }

          this.hiddenPreExistingCount = totalHiddenPreExisting;
          touchedResults = serviceResults
            .filter((r) => r.touched)
            .sort((a, b) => String(a.service?.name || "").localeCompare(String(b.service?.name || "")));

          const nextSessionRepoSet = new Set(
            touchedResults
              .map((r) => normPathStr(r.service?.root))
              .filter((r) => Boolean(r) && !shadowedMainRoots.has(normCmpStr(r, isWindows))),
          );
          for (const deferredSvc of budgetDeferredSecondary) {
            const normDeferred = normPathStr(deferredSvc?.root);
            if (
              normDeferred &&
              !shadowedMainRoots.has(normCmpStr(normDeferred, isWindows)) &&
              Boolean(findBaselineRepoEntry(sessionBaseline.repos, normDeferred, isWindows))
            ) {
              nextSessionRepoSet.add(normDeferred);
            }
          }
          const sessionRepos = Array.from(nextSessionRepoSet);
          const appHomeDir = getSafeAppHome();
          let diskMtime = 0;
          if (baselineDirtyChanged) {
            const curFlowRev = Number(curFlowNow?.baselineRev) || 0;
            sessionBaseline.rev = Math.max(Number(sessionBaseline.rev) || 0, curFlowRev) + 1;
          }
          if (appHomeDir && baselineDirtyChanged) {
            this.refreshPhase = "write-baseline";
            await writeDiskSessionBaseline(
              appHomeDir,
              sessionTabId,
              workspaceRoot,
              baselineInit.primaryBranch,
              sessionBaseline,
              baselineInit.resumeKey || "",
              fsPromises
            );
            if (isStale()) return;
            diskMtime = await getDiskBaselineMtimeMs(appHomeDir, sessionTabId);
            if (isStale()) return;
          }
          mergeSessionBaselineIntoFlow(sessionTabId, sessionBaseline, sessionRepos, false, diskMtime, nextPersistedBindings);
        } else {
          // No terminal session tab resolved yet: still surface non-sibling workspace repository diffs
          // plus active worktrees and any sibling repository checked out on the exact same non-base feature branch.
          this.hiddenPreExistingCount = 0;
          for (const res of serviceResults) {
            const cmpRoot = normCmpStr(res.service?.root, isWindows);
            const inActiveWorktree = Boolean(cmpRoot && activeWorktreeRoots.has(cmpRoot));
            const sameFeatureBranch = isMatchingFeatureBranch(res.branch || res.service?.branch, activeFeatureBranches);
            if (res.error || (cmpRoot && shadowedMainRoots.has(cmpRoot)) || (res.service?.isSibling && !sameFeatureBranch && !inActiveWorktree)) {
              res.touched = false;
              continue;
            }
            const rawUnifiedFiles = Array.isArray(res.files) ? res.files : [];
            const rawWorkingFiles = Array.isArray(res.workingFiles) ? res.workingFiles : [];
            const dirtyPaths = rawWorkingFiles.map((w) => w.path).filter(Boolean);
            const stagePaths = selectPathsToStageForCommit(rawWorkingFiles);
            res.allUnifiedFiles = rawUnifiedFiles;
            res.files = rawUnifiedFiles;
            if (res.service) {
              res.service.dirtyPaths = dirtyPaths;
              res.service.stagePaths = stagePaths;
              res.service.workingCount = dirtyPaths.length;
              res.service.unifiedCount = rawUnifiedFiles.length;
            }
            res.touched = rawUnifiedFiles.length > 0;
          }
          touchedResults = serviceResults
            .filter((r) => r.touched)
            .sort((a, b) => String(a.service?.name || "").localeCompare(String(b.service?.name || "")));
        }
        const services = touchedResults.map((r) => r.service);

        this.workspaceRoot = workspaceRoot;
        this.services = services;
        this.root = services[0]?.root || this.activeWorkspaceWorktree?.root || workspaceRoot;

        // Only publish goddard.services when sessionTabId is resolved (never wipe bus on null tab).
        if (sessionTabId) {
          const existingBus = safeShared("goddard.services", null);
          const sameBusWorkspace = Boolean(existingBus && normCmpStr(existingBus.workspaceRoot, isWindows) === cmpWs);
          const candidateList = candidateServices.map((s) => ({
            id: s.id,
            name: s.name,
            relPath: s.relPath || "",
            root: s.root,
            isSibling: Boolean(s.isSibling),
            branch: s.branch || "",
            isWorktree: Boolean(s.isWorktree),
            mainRepoRoot: s.mainRepoRoot || "",
          }));
          const existingCandSet = new Set(
            (Array.isArray(existingBus?.candidates) ? existingBus.candidates : [])
              .map((c) => normCmpStr(c?.root, isWindows))
              .filter(Boolean),
          );
          const hasExtraDiscoveredCands = candidateList.some((c) => !existingCandSet.has(normCmpStr(c.root, isWindows)));
          const nextCandidates = (sameBusWorkspace && Array.isArray(existingBus.candidates) && !hasExtraDiscoveredCands)
            ? existingBus.candidates
            : candidateList;
          const servicesSig = sessionTabId + "::" + normWs + "::" + nextCandidates.length + "::" + services.map((s) => `${normPathStr(s.root)}@${s.branch || ""}:${s.workingCount || 0}:${s.aheadCount || 0}`).join(",");
          const existingBusSig = existingBus && sameBusWorkspace && (existingBus.tabId || null) === sessionTabId
            ? (existingBus.sig || (sessionTabId + "::" + normWs + "::" + (existingBus.candidates?.length ?? -1) + "::" + (existingBus.services || []).map((s) => `${normPathStr(s.root)}@${s.branch || ""}:${s.workingCount || 0}:${s.aheadCount || 0}`).join(",")))
            : null;
          if ((!usingBusCandidates || force || servicesSig !== existingBusSig) && servicesSig !== this.lastPublishedServicesSig) {
            this.lastPublishedServicesSig = servicesSig;
            const pubTs = Date.now();
            this.lastConsumedBusTs = pubTs;
            this.lastConsumedBusSig = servicesSig;
            setShared("goddard.services", {
              tabId: sessionTabId,
              workspaceRoot,
              on,
              services: services.map((s) => ({
                id: s.id,
                name: s.name,
                relPath: s.relPath,
                root: s.root,
                isSibling: Boolean(s.isSibling),
                branch: s.branch || "",
                baseRef: s.baseRef || "",
                workingCount: s.workingCount || 0,
                aheadCount: s.aheadCount || 0,
              })),
              candidates: nextCandidates,
              sig: servicesSig,
              ts: pubTs,
            });
          } else {
            this.lastPublishedServicesSig = servicesSig;
            if (existingBusSig) this.lastConsumedBusSig = existingBusSig;
          }
        }

        const allVisibleFiles = [];
        const allUnifiedFiles = [];
        for (const res of touchedResults) {
          allVisibleFiles.push(...res.files);
          allUnifiedFiles.push(...(res.allUnifiedFiles || res.files));
        }
        const allReconcileFiles = [];
        for (const res of serviceResults) {
          if (res.error) continue;
          allReconcileFiles.push(...(res.allUnifiedFiles || res.files || []));
        }

        this.files = allVisibleFiles;
        this.allSessionFiles = allUnifiedFiles;

        const latestReviewedFiles = sessionTabId
          ? (readFlows()?.[sessionTabId]?.reviewedFiles || {})
          : this.buildLocalReviewedSnapshot();
        const reconciled = reconcileReviewedFiles(latestReviewedFiles, {
          sessionFiles: allReconcileFiles,
          erroredServiceIds,
        });

        if (sessionTabId) {
          if (reconciled.changed) {
            updateTabFlow(
              sessionTabId,
              () => ({ reviewedFiles: reconciled.nextMap }),
              workspaceRoot,
            );
          }
          this.syncLocalReviewedFromMap(reconciled.nextMap);
        } else if (reconciled.changed) {
          this.syncLocalReviewedFromMap(reconciled.nextMap);
        }

        // Watch active/session-relevant repositories plus active main `.git/worktrees` dir
        // so newly created worktrees during a live agent conversation trigger refresh immediately.
        const watchTargets = snapshottedServices.length > 0 ? [...snapshottedServices] : [{ root: workspaceRoot }];
        if (!on && wsMainRootNorm) {
          const wtContainerDir = `${wsMainRootNorm}/.git/worktrees`;
          if (await safeExists(wtContainerDir)) {
            watchTargets.push({ root: wtContainerDir, isWorktreeGitDir: true });
          }
        }
        if (isStale()) return;
        this.lastWatchTargets = watchTargets;
        this.watch(watchTargets, cx);

        this.limited = this.files.length > 1000;
        const allReposErrored = Boolean(firstSnapshotError && serviceResults.length > 0 && erroredServiceIds.size === serviceResults.length);
        this.error = allReposErrored
          ? `Failed to inspect git changes: ${firstSnapshotError.error?.message || firstSnapshotError.error}`
          : null;
        if (!this.error) {
          this.lastTimeoutAt = 0;
          this.consecutiveTimeouts = 0;
          if (budgetDeferredSecondary.length > 0) {
            this.panelNote = `Loaded ${snapshottedPrimary.length} of ${corePrimary.length + secondaryPrimary.length} session repos (${budgetDeferredSecondary.length} deferred by git budget). Click Reload to inspect remaining.`;
          }
        }
        const primarySnap = serviceResults.find((r) => activeWorktreeRoots.has(normCmpStr(r.service?.root, isWindows)))
          || serviceResults.find((r) => normCmpStr(r.service?.root, isWindows) === cmpWs)
          || null;
        const refreshSummarySig = `${candidateServices.length}|${snapshottedServices.length}|${touchedResults.length}|${this.files.length}|${this.hiddenPreExistingCount}|${erroredServiceIds.size}|${Boolean(sessionTabId)}|${primarySnap?.baseRef || ""}|${primarySnap?.baseSource || ""}`;
        if (refreshSummarySig !== this.lastRefreshSummarySig) {
          this.lastRefreshSummarySig = refreshSummarySig;
          this.logger?.info("review.refreshSummary", {
            candidatesCount: candidateServices.length,
            snapshottedCount: snapshottedServices.length,
            touchedCount: touchedResults.length,
            filesCount: this.files.length,
            hiddenPreExistingCount: this.hiddenPreExistingCount,
            erroredCount: erroredServiceIds.size,
            hasSessionTab: Boolean(sessionTabId),
            paneCwdCount: tabPaneCwds.length,
            jsonlCount: sessionJsonlCount,
            subagentJsonlCount: sessionSubagentJsonlCount,
            editedPathsCount: sessionEditedPaths.length,
            worktreeAddsCount: sessionWorktreeAddTargets.length,
            linkedWorktreesCount: Array.from(linkedWorktreesByMain.values()).reduce((sum, list) => sum + list.length, 0),
            activeWorktreesCount: activeWorktreeRoots.size,
            shadowedMainCount: shadowedMainRoots.size,
            fsWorkspaceReadable: Boolean(fsPromisesWorksInWorkspace),
            primaryBranch: primarySnap?.branch || "",
            primaryBaseRef: primarySnap?.baseRef || "",
            primaryBaseSource: primarySnap?.baseSource || "",
            showAllWorkingChanges: Boolean(this.showAllWorkingChanges),
          }, cx);
        }
        const spaceId = activeSpace?.id || "default";
        const revTab = findReviewTabInSpace(spaceId);
        const curDiff = revTab ? readActiveDiff(spaceId) : null;
        if (revTab && curDiff && curDiff.sourceTabId === sessionTabId && curDiff.openFileKey && this.files.some((f) => f.key === curDiff.openFileKey)) {
          this.open = curDiff.openFileKey;
        }
        const prevOpen = this.open;
        if (this.open && !this.files.some((f) => f.key === this.open)) {
          this.open = null;
        }
        if (!this.open && !this.closed && this.files.length) {
          const preferred = this.pickPreferredFileForCurrentList(false);
          this.open = preferred ? preferred.key : null;
        }
        if (revTab) {
          if (!curDiff || curDiff.sourceTabId === sessionTabId) {
            const openFile = this.open ? (this.files.find((f) => f.key === this.open) || null) : null;
            const fileChanged = prevOpen !== this.open || (curDiff && curDiff.openFileKey !== this.open);
            const openFpChanged = Boolean(
              openFile &&
              curDiff?.openFile &&
              computeFileReviewFingerprint(curDiff.openFile) !== computeFileReviewFingerprint(openFile)
            );
            const payload = this.buildActiveDiffPayload(openFile, {
              bumpSeq: Boolean(fileChanged || openFpChanged || force),
              focusLine: fileChanged ? null : (curDiff?.focusLine ?? null),
              focusSide: fileChanged ? null : (curDiff?.focusSide ?? null),
              openCommentLine: fileChanged ? null : (curDiff?.openCommentLine ?? null),
              openCommentSide: fileChanged ? null : (curDiff?.openCommentSide ?? null),
            });
            writeActiveDiff(spaceId, payload);
            if (fileChanged) {
              run("tab.rename", { id: revTab.tabId, name: formatReviewTabTitle(openFile) });
            }
          }
        }
        const liveSigAfterRefresh = this.getLiveAgentActivitySig();
        if (liveSigAfterRefresh) this.lastObservedAgentSig = liveSigAfterRefresh;
        if (!this.error && key() === context) {
          this.saveContextStateSnapshot(context);
          const savedEntry = this.contextStateCache?.get(context);
          if (savedEntry) savedEntry.dirty = false;
        }
      } catch (e) {
        if (gen !== this.refreshGen) return;
        this.logger?.error("review.refreshFailed", e, {
          phase: this.refreshPhase || "",
          workspaceRoot,
          showAllWorkingChanges: this.showAllWorkingChanges,
        }, cx);
        if (key() === context) this.error = String(e.message || e);
      } finally {
        this.activeRefreshCount = Math.max(0, this.activeRefreshCount - 1);
        if (gen === this.refreshGen) {
          if (this.refreshWatchdogTask) {
            try { this.refreshWatchdogTask.cancel(); } catch {}
            this.refreshWatchdogTask = null;
          }
          this.refreshPhase = "";
          this.loading = false;
          try { cx.notify(); } catch {}
          if (this.pendingRefresh && !this._viewerClosed && key() === context) {
            const nextForce = Boolean(this.pendingRefreshForce);
            const nextRefreshSignals = Boolean(this.pendingRefreshSignals);
            this.pendingRefresh = false;
            this.pendingRefreshForce = false;
            this.pendingRefreshSignals = false;
            cx.timer.after(0, (nextCx) => {
              if (!this._viewerClosed && key() === context) {
                this.refresh(nextCx, nextForce ? { force: true } : { fromWatch: true, refreshSignals: nextRefreshSignals });
              }
            });
          }
        }
      }
    });
  }

  async fetchFileDiffLines(file, on) {
    if (!file || !file.repoRoot) return ["No file selected"];
    const root = file.repoRoot;
    const path = file.path;
    let lines;

    if (file.fresh) {
      const text = await readTextFile(`${root}/${path}`, { on }).catch(() => null);
      if (text === null) lines = ["Cannot preview this file (binary, too large, or unreadable)"];
      else if (text.includes("\0")) lines = ["Binary file · no text diff"];
      else {
        const lineTotal = countLines(text);
        lines = [`@@ -0,0 +1,${lineTotal} @@`, ...text.slice(0, 400000).replace(/\n$/, "").split("\n").slice(0, 450).map((l) => `+${l}`)];
      }
    } else if (!file.hasHead) {
      const diffArgs = ["diff", "--cached", "--no-ext-diff", "--no-textconv", "--no-color", "--", path];
      const r = await exec("git", [...READ, ...diffArgs], { cwd: root, on, timeout: DEFAULT_GIT_EXEC_TIMEOUT_MS });
      if (r.code !== 0) throw new Error(r.stderr || "git diff --cached failed");
      const all = r.stdout.replace(/\n$/, "").split("\n"), first = all.findIndex((l) => l.startsWith("@@"));
      lines = first < 0 ? [file.binary ? "Binary file changed" : "No text diff available"] : all.slice(first);
    } else {
      const baseTarget = file.baseHash || "HEAD";
      const diffArgs = ["diff", baseTarget, "--no-ext-diff", "--no-textconv", "--no-color", "--", path];
      const r = await exec("git", [...READ, ...diffArgs], { cwd: root, on, timeout: DEFAULT_GIT_EXEC_TIMEOUT_MS });
      if (r.code !== 0) throw new Error(r.stderr || "git diff failed");
      const all = r.stdout.replace(/\n$/, "").split("\n"), first = all.findIndex((l) => l.startsWith("@@"));
      lines = first < 0 ? [file.binary ? "Binary file changed" : "No text diff available"] : all.slice(first);
    }

    const maxLines = 500;
    let finalLines = lines || [];
    if (finalLines.length > maxLines) {
      const remaining = finalLines.length - maxLines;
      finalLines = finalLines.slice(0, maxLines);
      finalLines.push(`@@ -0,0 +0,0 @@ [Diff preview truncated: showing first ${maxLines} lines. ${remaining} more lines hidden.]`);
    }
    return finalLines.map((line) => (line.length > 4000 ? line.slice(0, 4000) + "… (line truncated)" : line));
  }

  async fetchViewerSourceLines(file, on) {
    if (!file || !file.repoRoot || !file.path || file.binary || file.status === "D") return null;
    const text = await readTextFile(`${file.repoRoot}/${file.path}`, { on }).catch(() => null);
    return splitSourceFileLines(text);
  }

  computeViewerLoadedKey(diff) {
    if (!diff?.openFileKey) return "empty";
    return `${diff.requestSeq || 0}::${diff.openFileKey}::${diff.openFile?.baseHash || ""}`;
  }

  scheduleViewerLoad(diff, cx) {
    const targetKey = this.computeViewerLoadedKey(diff);
    if (targetKey === this.viewerLoadedKey || targetKey === this.viewerScheduledKey || !cx?.timer) return;
    if (this.viewerLoadTask) {
      try { this.viewerLoadTask.cancel(); } catch {}
      this.viewerLoadTask = null;
    }
    this.viewerScheduledKey = targetKey;
    const spaceId = diff?.spaceId || this.getSessionContext().spaceId;
    this.viewerLoadTask = cx.timer.after(0, (cx) => {
      this.viewerLoadTask = null;
      this.viewerScheduledKey = "";
      this.loadViewerDiffNow(readActiveDiff(spaceId) || diff, cx);
    });
  }

  getMarkdownReloadNonce(fileId) {
    if (!fileId || !this.viewerMarkdownReloadNonces) return 0;
    return this.viewerMarkdownReloadNonces.get(fileId) || 0;
  }

  invalidateViewerMarkdownCacheForFile(fileId) {
    if (!fileId) return;
    const prevKey = this.viewerMarkdownLastKeyByFileId?.get(fileId);
    if (prevKey) {
      this.viewerMarkdownRawCache?.delete(prevKey);
      this.viewerMarkdownLastKeyByFileId?.delete(fileId);
    }
    if (this.viewerMarkdownReloadNonces) {
      const nextNonce = (this.viewerMarkdownReloadNonces.get(fileId) || 0) + 1;
      if (!this.viewerMarkdownReloadNonces.has(fileId) && this.viewerMarkdownReloadNonces.size >= 32) {
        const oldest = this.viewerMarkdownReloadNonces.keys().next().value;
        if (oldest !== undefined) this.viewerMarkdownReloadNonces.delete(oldest);
      }
      this.viewerMarkdownReloadNonces.set(fileId, nextNonce);
    }
  }

  getMarkdownRawCacheEntry(key) {
    if (!key || !this.viewerMarkdownRawCache?.has(key)) return null;
    const hit = this.viewerMarkdownRawCache.get(key);
    this.viewerMarkdownRawCache.delete(key);
    this.viewerMarkdownRawCache.set(key, hit);
    return hit;
  }

  setMarkdownRawCacheEntry(key, value) {
    if (!key || !this.viewerMarkdownRawCache) return;
    if (this.viewerMarkdownRawCache.has(key)) {
      this.viewerMarkdownRawCache.delete(key);
    } else if (this.viewerMarkdownRawCache.size >= 16) {
      const oldest = this.viewerMarkdownRawCache.keys().next().value;
      if (oldest !== undefined) this.viewerMarkdownRawCache.delete(oldest);
    }
    this.viewerMarkdownRawCache.set(key, value);
  }

  resetViewerMarkdownState(clearCaches = false) {
    this.viewerMarkdownRendered = false;
    this.viewerMarkdownFileId = "";
    this.viewerMarkdownLoadedKey = "";
    this.viewerMarkdownLoadedToken = "";
    this.viewerMarkdownLoading = false;
    this.viewerMarkdownError = "";
    this.viewerMarkdownNotice = "";
    this.viewerMarkdownPrepared = null;
    this.viewerMarkdownLoadGen = (this.viewerMarkdownLoadGen || 0) + 1;
    if (clearCaches) {
      this.viewerMarkdownRawCache?.clear?.();
      this.viewerMarkdownRenderCache?.clear?.();
      this.viewerMarkdownReloadNonces?.clear?.();
      this.viewerMarkdownLastKeyByFileId?.clear?.();
    }
  }

  toggleViewerMarkdown(diff, cx) {
    if (this._viewerClosed) return;
    const ctx = this.getSessionContext();
    const activeDiff = diff || readActiveDiff(ctx.spaceId);
    const files = activeDiff?.files || [];
    const openFile = activeDiff?.openFile || files.find((f) => f.key === activeDiff?.openFileKey) || null;
    const openFilePath = openFile?.path || openFile?.displayPath || "";
    if (!openFile || !isMarkdownFile(openFilePath)) return;

    const fileId = computeViewerMarkdownFileId(openFile);
    const isCurrentlyActive = Boolean(this.viewerMarkdownRendered && this.viewerMarkdownFileId === fileId);

    if (isCurrentlyActive) {
      this.viewerMarkdownRendered = false;
      this.viewerMarkdownLoading = false;
      this.hoveredDiffRowKey = null;
      this.viewerMarkdownLoadGen = (this.viewerMarkdownLoadGen || 0) + 1;
      cx?.notify();
      return;
    }

    this.viewerMarkdownRendered = true;
    this.viewerMarkdownFileId = fileId;
    this.hoveredDiffRowKey = null;
    this.diffScrollbarDrag = null;
    if (this.activeComment) {
      this.cancelFocusCommentTask();
      this.activeComment = null;
      this.commentText = "";
      this.typingComment = false;
      try { this.commentInput?.set_value?.(""); } catch {}
    }
    this.loadViewerMarkdownNow(activeDiff, cx);
  }

  isMarkdownLoadStillCurrent(spaceId, fileId, gen) {
    if (this._viewerClosed || gen !== this.viewerMarkdownLoadGen) return false;
    if (!this.viewerMarkdownRendered || this.viewerMarkdownFileId !== fileId) return false;
    const curDiff = readActiveDiff(spaceId);
    const curOpen = curDiff?.openFile || (curDiff?.files || []).find((f) => f.key === curDiff?.openFileKey) || null;
    return computeViewerMarkdownFileId(curOpen) === fileId;
  }

  loadViewerMarkdownNow(diff, cx, opts = {}) {
    if (this._viewerClosed) return;
    const ctx = this.getSessionContext();
    const latestDiff = diff || readActiveDiff(ctx.spaceId);
    const files = latestDiff?.files || [];
    const openFile = latestDiff?.openFile || files.find((f) => f.key === latestDiff?.openFileKey) || null;
    const filePath = openFile?.path || openFile?.displayPath || "";

    if (!openFile || !isMarkdownFile(filePath)) {
      this.resetViewerMarkdownState(false);
      cx?.notify();
      return;
    }

    const fileId = computeViewerMarkdownFileId(openFile);
    if (!this.viewerMarkdownRendered || this.viewerMarkdownFileId !== fileId) {
      return;
    }

    if (opts.forceReload) {
      this.invalidateViewerMarkdownCacheForFile(fileId);
    }

    const reloadNonce = this.getMarkdownReloadNonce(fileId);
    const loadToken = computeReviewMarkdownLoadToken(openFile, {
      requestSeq: latestDiff?.requestSeq || 0,
      reloadNonce,
    });
    const cacheKey = buildReviewMarkdownCacheKey(openFile, {
      loadToken,
    });

    if (this.viewerMarkdownLastKeyByFileId) {
      if (!this.viewerMarkdownLastKeyByFileId.has(fileId) && this.viewerMarkdownLastKeyByFileId.size >= 32) {
        const oldest = this.viewerMarkdownLastKeyByFileId.keys().next().value;
        if (oldest !== undefined) this.viewerMarkdownLastKeyByFileId.delete(oldest);
      }
      this.viewerMarkdownLastKeyByFileId.set(fileId, cacheKey);
    }

    const cached = !opts.bypassCache ? this.getMarkdownRawCacheEntry(cacheKey) : null;
    if (cached) {
      this.viewerMarkdownLoadGen = (this.viewerMarkdownLoadGen || 0) + 1;
      this.viewerMarkdownLoading = false;
      this.viewerMarkdownLoadedKey = cacheKey;
      this.viewerMarkdownLoadedToken = loadToken;
      this.viewerMarkdownNotice = cached.notice || "";
      this.viewerMarkdownError = "";
      this.viewerMarkdownPrepared = this.viewerMarkdownRenderCache.getOrPrepare(cacheKey, cached.text, { filePath });
      cx?.notify();
      return;
    }

    const spec = resolveReviewMarkdownSourceSpec(openFile, {
      on: latestDiff?.on ?? null,
    });

    if (spec.kind === "unavailable") {
      this.viewerMarkdownLoadGen = (this.viewerMarkdownLoadGen || 0) + 1;
      this.viewerMarkdownLoading = false;
      this.viewerMarkdownLoadedKey = cacheKey;
      this.viewerMarkdownLoadedToken = loadToken;
      this.viewerMarkdownNotice = spec.notice || "";
      this.viewerMarkdownError = spec.error || spec.unavailableMessage || "Markdown preview is unavailable.";
      this.viewerMarkdownPrepared = null;
      cx?.notify();
      return;
    }

    const gen = (this.viewerMarkdownLoadGen || 0) + 1;
    this.viewerMarkdownLoadGen = gen;
    this.viewerMarkdownLoading = true;
    this.viewerMarkdownError = "";
    this.viewerMarkdownNotice = spec.notice || "";
    this.viewerMarkdownPrepared = null;
    this.viewerMarkdownLoadedKey = cacheKey;
    this.viewerMarkdownLoadedToken = loadToken;
    cx?.notify();

    const runLoad = async (asyncCx) => {
      try {
        let rawText = null;
        if (spec.kind === "file") {
          rawText = await readTextFile(spec.absPath, { on: spec.on }).catch(() => null);
          if (!this.isMarkdownLoadStillCurrent(ctx.spaceId, fileId, gen)) return;
        } else if (spec.kind === "git") {
          const res = await exec("git", spec.args, { cwd: spec.cwd, on: spec.on }).catch((e) => ({
            code: -1,
            stdout: "",
            stderr: String(e?.message || e || ""),
          }));
          if (!this.isMarkdownLoadStillCurrent(ctx.spaceId, fileId, gen)) return;
          if (!res || res.code !== 0) {
            this.viewerMarkdownError = formatGitShowMarkdownError(res?.stderr, spec);
            this.viewerMarkdownPrepared = null;
            return;
          }
          rawText = typeof res.stdout === "string" ? res.stdout : String(res.stdout ?? "");
        }

        const checked = validateMarkdownTextContent(rawText, spec.unavailableMessage);
        if (!checked.ok) {
          this.viewerMarkdownError = checked.error;
          this.viewerMarkdownPrepared = null;
          return;
        }

        this.setMarkdownRawCacheEntry(cacheKey, { text: checked.text, notice: spec.notice || "" });
        this.viewerMarkdownPrepared = this.viewerMarkdownRenderCache.getOrPrepare(cacheKey, checked.text, { filePath });
        this.viewerMarkdownError = "";
        this.viewerMarkdownNotice = spec.notice || "";
      } catch (e) {
        if (!this.isMarkdownLoadStillCurrent(ctx.spaceId, fileId, gen)) return;
        this.viewerMarkdownError = String(e?.message || e || spec.unavailableMessage || "Cannot preview Markdown file.");
        this.viewerMarkdownPrepared = null;
      } finally {
        if (!this._viewerClosed && gen === this.viewerMarkdownLoadGen) {
          this.viewerMarkdownLoading = false;
          try { asyncCx?.notify(); } catch {}
        }
      }
    };

    if (cx?.spawn) {
      cx.spawn(runLoad);
    } else {
      runLoad(cx);
    }
  }

  loadViewerDiffNow(diff, cx, opts = {}) {
    if (this._viewerClosed) return;
    if (this.viewerLoadTask) {
      try { this.viewerLoadTask.cancel(); } catch {}
      this.viewerLoadTask = null;
    }
    this.viewerScheduledKey = "";

    const gen = (this.viewerLoadGen || 0) + 1;
    this.viewerLoadGen = gen;

    const prevOpenKey = this.open;
    const loadKey = this.computeViewerLoadedKey(diff);
    this.viewerLoadedKey = loadKey;

    const openFile = diff?.openFile || (diff?.files || []).find((f) => f.key === diff?.openFileKey) || null;
    this.open = openFile ? openFile.key : null;
    this.viewerNote = null;

    const openFilePath = openFile?.path || openFile?.displayPath || "";
    const isMdFile = Boolean(openFile && isMarkdownFile(openFilePath));
    const nextFileId = isMdFile ? computeViewerMarkdownFileId(openFile) : "";
    const seq = diff?.requestSeq || 0;
    const isCommentJump = Boolean(diff?.openCommentLine != null && seq && seq !== this.lastHandledSeq);

    if (!openFile || !isMdFile || opts.resetMarkdown || nextFileId !== this.viewerMarkdownFileId || isCommentJump) {
      this.resetViewerMarkdownState(false);
    }
    if (opts.forceReload && nextFileId) {
      this.invalidateViewerMarkdownCacheForFile(nextFileId);
    }

    if (prevOpenKey && prevOpenKey !== this.open && this.activeComment && this.activeComment.fileKey !== this.open) {
      this.cancelFocusCommentTask();
      this.activeComment = null;
      this.commentText = "";
      this.commentInput.set_value("");
    }
    if (prevOpenKey !== this.open) {
      this.diffScrollbarDrag = null;
    }
    this.viewerSourceLines = null;
    this.viewerSourceKey = "";
    this.viewerExpandingGapId = null;
    if (prevOpenKey !== openFile?.key) {
      this.reviewNavSeq = (this.reviewNavSeq || 0) + 1;
      this.reviewNavDisambig = null;
      this.reviewNavNotice = null;
      this.reviewHoveredTokenKey = null;
      this.hoveredDiffRowKey = null;
      this.reviewHighlightRowIndex = null;
      this.reviewHighlightLine = null;
      this.reviewHighlightCol = null;
      this.reviewHighlightSymbol = null;
      this.reviewHighlightSide = null;
      try { this.reviewHighlightTask?.cancel?.(); } catch {}
      this.reviewHighlightTask = null;
      this.clearReviewNavLoading();
    }

    if (!openFile) {
      this.setLines([]);
      this.diffScrollPx = 0;
      this.viewerLoading = false;
      cx?.notify();
      return;
    }

    if (isMdFile && this.viewerMarkdownRendered && this.viewerMarkdownFileId === nextFileId) {
      this.loadViewerMarkdownNow(diff, cx, { bypassCache: Boolean(opts.forceReload) });
    }

    this.viewerLoading = true;
    cx?.notify();

    const runLoad = async (asyncCx) => {
      try {
        const lines = await this.fetchFileDiffLines(openFile, diff?.on ?? null);
        if (this._viewerClosed || gen !== this.viewerLoadGen) return;
        const canExpandBottom = Boolean(
          !openFile.fresh &&
          !openFile.binary &&
          openFile.status !== "D" &&
          !(!openFile.hasHead && openFile.status === "A")
        );
        this.setLines(lines, openFile.path, { canExpandBottom });

        const shouldConsumeDirectives = Boolean(seq && seq !== this.lastHandledSeq) || Boolean(opts.forceScrollTop);
        if (seq && seq !== this.lastHandledSeq) {
          this.lastHandledSeq = seq;
        }

        const findRowForTarget = (targetLine, targetSide) => {
          if (targetSide) {
            const normSide = normalizeCommentSide(targetSide);
            const exact = this.rows.findIndex(
              (r) => r.number === targetLine && (r.kind === "-" ? "old" : "new") === normSide,
            );
            if (exact >= 0) return exact;
          }
          return this.rows.findIndex((r) => r.number === targetLine);
        };

        if (diff?.openCommentLine != null && diff?.openCommentLine !== undefined && shouldConsumeDirectives) {
          const commentSide = normalizeCommentSide(diff.openCommentSide);
          const rowIdx = findRowForTarget(diff.openCommentLine, commentSide);
          const row = rowIdx >= 0 ? this.rows[rowIdx] : null;
          const ctxNow = this.getSessionContext();
          const cur = this.getComment(openFile.key, diff.openCommentLine, commentSide, ctxNow);
          this.openCommentEditor(
            openFile,
            diff.openCommentLine,
            commentSide,
            cur?.snippet || row?.text || "",
            cur ? cur.text : "",
            asyncCx,
          );
        }

        if (shouldConsumeDirectives && diff?.focusLine != null) {
          const rowIdx = findRowForTarget(diff.focusLine, diff.focusSide);
          if (rowIdx >= 0) {
            const ctxNow = this.getSessionContext();
            const cMap = this.buildCommentMapForFile(openFile.key, ctxNow);
            const layout = this.computeDiffRowLayout(cMap, this.getReviewWrapCols(), openFile.key);
            this.diffScrollPx = computeDiffScrollOffsetForRow(layout, rowIdx, this.getDiffViewportHeight(), "center");
          }
        } else if (prevOpenKey !== openFile.key || opts.forceScrollTop) {
          this.diffScrollPx = 0;
        }
      } catch (e) {
        if (this._viewerClosed || gen !== this.viewerLoadGen) return;
        this.setLines([]);
        this.viewerNote = `Cannot preview this diff (too large or unreadable): ${e.message || e}`;
      } finally {
        if (!this._viewerClosed && gen === this.viewerLoadGen) {
          this.viewerLoading = false;
          try { asyncCx?.notify(); } catch {}
        }
      }
    };

    if (cx?.spawn) {
      cx.spawn(runLoad);
    } else {
      runLoad(cx);
    }
  }

  openViewerFile(nextFile, diff, ctx, cx, overrides = {}) {
    const payload = this.buildActiveDiffPayload(nextFile, {
      ...overrides,
      files: overrides.files ?? diff?.files ?? [],
      services: overrides.services ?? diff?.services ?? [],
      on: overrides.on !== undefined ? overrides.on : (diff?.on ?? null),
      bumpSeq: true,
      focusLine: null,
      focusSide: null,
      openCommentLine: null,
      openCommentSide: null,
    });
    writeActiveDiff(ctx.spaceId, payload);
    const revTab = findReviewTabInSpace(ctx.spaceId);
    if (revTab) {
      run("tab.rename", { id: revTab.tabId, name: formatReviewTabTitle(nextFile) });
    }
    this.loadViewerDiffNow(payload, cx, { forceScrollTop: true, resetMarkdown: true });
    return payload;
  }

  stepViewerFile(delta, cx) {
    const ctx = this.getSessionContext();
    const diff = readActiveDiff(ctx.spaceId);
    const files = diff?.files || [];
    if (files.length <= 1) return;
    const curIdx = files.findIndex((f) => f.key === diff?.openFileKey);
    const nextIdx = curIdx >= 0 ? (curIdx + delta + files.length) % files.length : 0;
    const nextFile = files[nextIdx];
    if (nextFile) {
      this.openViewerFile(nextFile, diff, ctx, cx);
    }
  }

  toggleViewerFileReviewed(cx) {
    const ctx = this.getSessionContext();
    const diff = readActiveDiff(ctx.spaceId);
    const files = diff?.files || [];
    const curFile = diff?.openFile || files.find((f) => f.key === diff?.openFileKey) || null;
    if (!curFile) return;

    const rk = this.fileReviewKey(curFile);
    if (!rk) return;

    const { nextReviewed, updatedFlow } = this.applyFileReviewToggle(curFile, curFile.key, ctx);

    if (nextReviewed) {
      const nextFile = pickNextUnreviewedFile(
        files,
        curFile.key,
        (cand) => this.isFileReviewed(cand, updatedFlow),
      );
      if (nextFile) {
        this.openViewerFile(nextFile, diff, ctx, cx);
        return;
      }
    }

    cx.notify();
  }

  setLines(lines, filePath = "", gapOpts = null) {
    const baseRows = diffRows(lines, filePath);
    this.rows = gapOpts ? annotateDiffGaps(baseRows, gapOpts) : baseRows;
    this.hoveredDiffRowKey = null;
    this.viewerSourceFilePath = filePath || "";
    this.diffWidth = computeDiffContentWidth(this.rows);
  }

  pick(fileKey, cx) {
    const file = this.resolveFileDescriptor(fileKey);
    if (!file) return;
    this.open = file.key;
    this.closed = false;
    this.panelNote = null;
    this.openReviewTabForFile(file, {
      create: true,
      select: true,
      bumpSeq: true,
      focusLine: null,
      focusSide: null,
      openCommentLine: null,
      openCommentSide: null,
    });
    cx.notify();
  }

  applyGapExpansionWithSource(gapId, direction, sourceLines, activeKey, cx) {
    const syncedRows = syncBottomGapWithTotalLines(this.rows, sourceLines.length);
    const liveIdx = syncedRows.findIndex((r) => r?.kind === "@" && r?.gap?.id === gapId);
    if (liveIdx < 0) {
      if (syncedRows !== this.rows) {
        this.rows = syncedRows;
        this.diffWidth = computeDiffContentWidth(this.rows);
        cx?.notify();
      }
      return;
    }

    const ctx = this.getSessionContext();
    const openKey = activeKey || this.open;
    const commentMap = this.buildCommentMapForFile(openKey, ctx);
    const wrapCols = this.getReviewWrapCols();
    const vpH = this.getDiffViewportHeight();

    // Measure old layout before splicing (keep pre-sync row positions aligned with current screen).
    const oldLayout = this.computeDiffRowLayout(commentMap, wrapCols, openKey);
    const oldGapIdx = this.rows.findIndex((r) => r?.kind === "@" && r?.gap?.id === gapId);
    const oldGapOffset = oldGapIdx >= 0 ? (oldLayout.offsets[oldGapIdx] ?? 0) : 0;
    const gapScreenY = oldGapOffset - (this.diffScrollPx || 0);
    const anchorPreference = gapScreenY >= vpH * 0.5 ? "above" : "below";

    const result = expandDiffGapInRows(syncedRows, liveIdx, direction, sourceLines, {
      step: DEFAULT_CONTEXT_EXPAND_STEP,
      filePath: this.viewerSourceFilePath || "",
      anchorPreference,
    });
    if (!result.changed) return;

    const oldScrollPx = this.diffScrollPx || 0;
    this.rows = result.rows;
    this.hoveredDiffRowKey = null;
    this.diffWidth = computeDiffContentWidth(this.rows);
    const newLayout = this.computeDiffRowLayout(commentMap, wrapCols, openKey);
    this.diffScrollPx = computeAnchorPreservedScrollPx(
      oldLayout,
      newLayout,
      oldScrollPx,
      result.oldAnchorIndex,
      result.newAnchorIndex,
      vpH,
    );
    cx?.notify();
  }

  expandDiffGap(rowIndex, direction, fallbackOpenKey, cx) {
    if (this.viewerLoading || this.viewerExpandingGapId) return;
    if (!Number.isInteger(rowIndex) || rowIndex < 0 || rowIndex >= this.rows.length) return;
    const rowObj = this.rows[rowIndex];
    const gap = rowObj?.gap;
    if (!gap || !gap.id) return;

    const ctx = this.getSessionContext();
    const diff = readActiveDiff(ctx.spaceId);
    const activeKey = diff?.openFileKey || fallbackOpenKey || this.open;
    const openFile = diff?.openFile || (diff?.files || []).find((f) => f.key === activeKey) || null;
    if (!openFile) return;

    this.logger?.action("review.expandGap", {
      gapId: gap.id,
      position: gap.position,
      direction,
      startLine: gap.startLine,
      endLine: gap.endLine,
      openKey: activeKey || "",
    }, cx);

    try { this.handle?.focus?.(); } catch {}

    const loadedKey = this.viewerLoadedKey;
    if (this.viewerSourceKey === loadedKey && Array.isArray(this.viewerSourceLines)) {
      this.applyGapExpansionWithSource(gap.id, direction, this.viewerSourceLines, activeKey, cx);
      return;
    }

    const gen = this.viewerLoadGen;
    const gapId = gap.id;
    this.viewerExpandingGapId = gapId;
    cx?.notify();

    cx.spawn(async (asyncCx) => {
      try {
        const sourceLines = await this.fetchViewerSourceLines(openFile, diff?.on ?? null);
        if (this._viewerClosed || gen !== this.viewerLoadGen || loadedKey !== this.viewerLoadedKey) return;
        this.viewerExpandingGapId = null;
        if (!Array.isArray(sourceLines)) {
          this.viewerNote = "Cannot expand context for this file (binary or unreadable).";
          asyncCx.notify();
          return;
        }
        this.viewerSourceLines = sourceLines;
        this.viewerSourceKey = loadedKey;
        this.applyGapExpansionWithSource(gapId, direction, sourceLines, activeKey, asyncCx);
      } catch (e) {
        if (this._viewerClosed || gen !== this.viewerLoadGen) return;
        this.viewerExpandingGapId = null;
        this.logger?.error("review.expandGapFailed", e, { gapId, openKey: activeKey || "" }, asyncCx);
        asyncCx.notify();
      }
    });
  }

  getDiffViewportHeight() {
    return this.diffViewportHeight > 0 ? this.diffViewportHeight : 560;
  }

  toggleViewerBlame(openFile, diff, cx) {
    this.viewerContextMenu = null;
    this.viewerBlameEnabled = !this.viewerBlameEnabled;
    if (!this.viewerBlameEnabled) {
      this.viewerBlameLoading = false;
      cx.notify();
      return;
    }
    this.loadViewerBlame(openFile, diff, cx);
  }

  loadViewerBlame(openFile, diff, cx) {
    const repoRoot = openFile?.repoRoot || "";
    const isDeleted = openFile?.status === "D";
    const filePath = isDeleted ? (openFile?.oldPath || openFile?.path || "") : (openFile?.path || "");
    const rev = isDeleted ? (openFile?.baseHash || "HEAD") : "";
    if (!repoRoot || !filePath) {
      this.viewerBlameLoading = false;
      this.viewerBlameMap = null;
      cx.notify();
      return;
    }
    const cacheKey = `${repoRoot}|${rev || "WORKTREE"}|${filePath}|${openFile?.sig || ""}`;
    const cached = this.viewerBlameCache.get(cacheKey);
    if (cached) {
      this.viewerBlameKey = cacheKey;
      this.viewerBlameMap = cached;
      this.viewerBlameLoading = false;
      cx.notify();
      return;
    }

    this.viewerBlameKey = cacheKey;
    this.viewerBlameLoading = true;
    const gen = ++this.viewerBlameGen;
    const on = diff?.on ?? null;
    cx.notify();

    cx.spawn(async (asyncCx) => {
      try {
        const opts = { cwd: repoRoot, timeout: BLAME_EXEC_TIMEOUT_MS };
        if (on) opts.on = on;
        const res = await exec("git", buildGitBlameArgs({ rev, filePath }), opts);
        if (this._viewerClosed || gen !== this.viewerBlameGen) return;
        this.viewerBlameLoading = false;
        if (res && res.code === 0 && typeof res.stdout === "string") {
          const parsed = parseGitBlamePorcelain(res.stdout);
          this.viewerBlameCache.set(cacheKey, parsed);
          this.viewerBlameMap = parsed;
        } else {
          this.viewerBlameMap = null;
          this.viewerBlameEnabled = false;
          const errMsg = (res?.stderr || "Git Blame unavailable for this file").trim().slice(0, 140);
          notify({ title: "Git Blame unavailable", body: errMsg, level: "warning" });
        }
      } catch (err) {
        if (this._viewerClosed || gen !== this.viewerBlameGen) return;
        this.viewerBlameLoading = false;
        this.viewerBlameMap = null;
        this.viewerBlameEnabled = false;
        notify({ title: "Git Blame failed", body: String(err?.message || err), level: "error" });
      }
      asyncCx.notify();
    });
  }

  getReviewWrapCols() {
    return computeWrapColumns({
      viewportWidth: this.diffViewportWidth > 0
        ? this.diffViewportWidth
        : Math.max(240, (this.viewerWidth || 900) - 8),
      gutterWidth: 56 + (this.viewerBlameEnabled ? BLAME_GUTTER_WIDTH + 6 : 0),
      rightPadding: 20,
      fontSize: 11.5,
      minCols: 12,
    });
  }

  getWrappedCommentLines(text, wrapCols) {
    const commentCols = computeReviewCommentWrapCols(wrapCols);
    const rawLines = String(text || "").split(/\r?\n/);
    const out = [];
    for (let i = 0; i < rawLines.length; i++) {
      const wrapped = wrapPlainText(rawLines[i], commentCols, { toNbsp: false });
      for (let j = 0; j < wrapped.length; j++) {
        out.push(wrapped[j]);
      }
    }
    return out.length > 0 ? out : [" "];
  }

  computeDiffRowLayout(commentMap, wrapCols, openKey = null) {
    const rows = this.rows;
    const len = rows.length;
    const activeOpenKey = openKey || this.open || "";

    const active = this.activeComment && this.activeComment.fileKey === activeOpenKey ? this.activeComment : null;
    const activeLine = active ? active.line : null;
    const activeSide = active ? normalizeCommentSide(active.side) : "";
    const activeSig = active ? `${activeLine}:${activeSide}` : "";

    let commentSig = "";
    if (commentMap && commentMap.size > 0) {
      commentMap.forEach((rec, cKey) => {
        commentSig += `${cKey}:${rec?.text?.length || 0};`;
      });
    }
    const cacheSig = `${len}|${wrapCols}|${activeOpenKey}|${activeSig}|${commentSig}`;
    if (
      this._rowLayoutCache &&
      this._rowLayoutCache.rows === rows &&
      this._rowLayoutCache.sig === cacheSig
    ) {
      return this._rowLayoutCache.layout;
    }

    const heights = new Array(len);
    for (let i = 0; i < len; i++) {
      const r = rows[i];
      if (!r) {
        heights[i] = REVIEW_ROW_HEIGHT;
        continue;
      }
      if (r.kind === "@") {
        heights[i] = REVIEW_HUNK_ROW_HEIGHT;
        continue;
      }
      const lineCount = countWrappedLines(r.text || " ", wrapCols);
      let h = Math.max(1, lineCount) * REVIEW_ROW_HEIGHT;
      if (r.number !== undefined) {
        const rowSide = r.kind === "-" ? "old" : "new";
        const hasActiveComposer = Boolean(active && r.number === activeLine && rowSide === activeSide);
        const existing = !hasActiveComposer && commentMap
          ? commentMap.get(buildCommentKey(activeOpenKey, r.number, rowSide))
          : null;
        const savedCommentLineCount = existing ? this.getWrappedCommentLines(existing.text, wrapCols).length : 0;
        h += computeDiffRowExtraHeight({ hasActiveComposer, savedCommentLineCount });
      }
      heights[i] = h;
    }
    const layout = buildVariableRowLayout(heights);
    this._rowLayoutCache = { rows, sig: cacheSig, layout };
    return layout;
  }

  scheduleDiffResizeReflow(nextW, nextH, cx) {
    const prevCols = this.getReviewWrapCols();
    const prevH = this.diffViewportHeight || 0;
    let shouldNotify = false;

    if (nextW > 0 && Math.abs(nextW - (this.diffViewportWidth || 0)) > 4) {
      this.diffViewportWidth = nextW;
      if (this.getReviewWrapCols() !== prevCols) {
        shouldNotify = true;
      }
    }
    if (nextH > 0 && Math.abs(nextH - prevH) > 4) {
      this.diffViewportHeight = nextH;
      shouldNotify = true;
    }
    if (!shouldNotify) return;

    if (this.diffResizeTask) {
      try { this.diffResizeTask.cancel(); } catch {}
      this.diffResizeTask = null;
    }
    const timer = cx?.timer;
    if (timer) {
      this.diffResizeTask = timer.after(16, (timerCx) => {
        this.diffResizeTask = null;
        if (this._viewerClosed) return;
        try { (timerCx || cx)?.notify(); } catch {}
      });
    } else {
      cx?.notify();
    }
  }

  scrollDiffByPx(deltaPx, layout, cx) {
    if (!deltaPx || !layout) return;
    const vpH = this.getDiffViewportHeight();
    const maxScrollPx = Math.max(0, (layout.totalHeight || 0) - vpH);
    const prev = Math.max(0, Math.min(maxScrollPx, Math.round(this.diffScrollPx || 0)));
    const next = Math.max(0, Math.min(maxScrollPx, prev + Math.round(deltaPx)));
    if (next !== this.diffScrollPx) {
      this.diffScrollPx = next;
      this.hoveredDiffRowKey = null;
      cx?.notify();
    }
  }

  handleDiffRowActivate(rowIndex, fallbackOpenKey, cx) {
    if (!Number.isInteger(rowIndex) || rowIndex < 0 || rowIndex >= this.rows.length) return;
    const rowObj = this.rows[rowIndex];
    if (!rowObj) return;
    const activeKey = readActiveDiff(this.getSessionContext().spaceId)?.openFileKey || fallbackOpenKey || this.open;
    const rowSide = rowObj.kind === "-" ? "old" : "new";
    this.logger?.action("review.diffRowClick", {
      rowIndex,
      kind: rowObj.kind || "",
      line: rowObj.number ?? null,
      side: rowSide,
      openKey: activeKey || "",
    }, cx);
    if (rowObj.kind === "@") {
      const gap = rowObj.gap;
      if (!gap) return;
      const hiddenCount = gap.endLine != null ? Math.max(0, gap.endLine - gap.startLine + 1) : null;
      if (gap.position === "top") {
        this.expandDiffGap(rowIndex, hiddenCount != null && hiddenCount <= DEFAULT_CONTEXT_EXPAND_STEP ? "all" : "up", activeKey, cx);
      } else if (gap.position === "bottom") {
        this.expandDiffGap(rowIndex, hiddenCount != null && hiddenCount <= DEFAULT_CONTEXT_EXPAND_STEP ? "all" : "down", activeKey, cx);
      } else if (hiddenCount != null && hiddenCount <= DEFAULT_CONTEXT_EXPAND_STEP) {
        this.expandDiffGap(rowIndex, "all", activeKey, cx);
      }
    } else if (rowObj.number !== undefined) {
      this.startComment(activeKey, rowObj.number, rowSide, rowObj.text, cx, rowIndex);
    }
  }

  clearReviewNavLoading(cx = null) {
    try { this.reviewNavLoadingTask?.cancel?.(); } catch {}
    this.reviewNavLoadingTask = null;
    if (this.reviewNavLoading) {
      this.reviewNavLoading = null;
      cx?.notify?.();
    }
  }

  setReviewNavNotice(notice, cx = null) {
    try { this.reviewNoticeTask?.cancel?.(); } catch {}
    this.reviewNoticeTask = null;
    this.reviewNavNotice = notice || null;
    if (notice && cx?.timer) {
      this.reviewNoticeTask = cx.timer.after(3200, (timerCx) => {
        this.reviewNoticeTask = null;
        if (this._viewerClosed) return;
        this.reviewNavNotice = null;
        timerCx.notify();
      });
    }
    cx?.notify?.();
  }

  triggerReviewTemporaryHighlight({ rowIndex = null, line = null, col = null, symbol = null, side = null } = {}, cx = null) {
    try { this.reviewHighlightTask?.cancel?.(); } catch {}
    this.reviewHighlightTask = null;
    this.reviewHighlightRowIndex = Number.isFinite(Number(rowIndex)) ? Number(rowIndex) : null;
    this.reviewHighlightLine = Number.isFinite(Number(line)) ? Number(line) : null;
    this.reviewHighlightCol = Number.isFinite(Number(col)) ? Number(col) : null;
    this.reviewHighlightSymbol = typeof symbol === "string" && symbol ? symbol : null;
    this.reviewHighlightSide = side || null;
    if (cx?.timer) {
      this.reviewHighlightTask = cx.timer.after(NAV_HIGHLIGHT_DURATION_MS, (timerCx) => {
        this.reviewHighlightTask = null;
        if (this._viewerClosed) return;
        this.reviewHighlightRowIndex = null;
        this.reviewHighlightLine = null;
        this.reviewHighlightCol = null;
        this.reviewHighlightSymbol = null;
        this.reviewHighlightSide = null;
        timerCx.notify();
      });
    }
  }

  handleDiffRowHover(hovered, rowKey, cx) {
    if (this._viewerClosed) return;
    const next = resolveNextHoveredDiffRowKey(this.hoveredDiffRowKey, hovered, rowKey);
    if (next === this.hoveredDiffRowKey) return;
    this.hoveredDiffRowKey = next;
    cx?.notify?.();
  }

  handleReviewTokenHover(nextKey, tokenKey, cx) {
    if (this._viewerClosed) return;
    const prev = this.reviewHoveredTokenKey || null;
    if (nextKey) {
      if (prev === nextKey) return;
      this.reviewHoveredTokenKey = nextKey;
    } else {
      if (!prev || (tokenKey && prev !== tokenKey)) return;
      this.reviewHoveredTokenKey = null;
    }
    if (this.reviewCtrlHeld) {
      cx.notify();
    }
  }

  openFileTabFromReview({
    root = "",
    path = "",
    on = null,
    line = 1,
    column = 1,
    highlightSymbol = null,
    serviceId = null,
    serviceName = null,
  } = {}) {
    if (!path) return { reused: false };
    const isWin = !on && this.hostIsWindows;
    const normRoot = normPathStr(root || "");
    const rawPath = String(path || "").replace(/\\/g, "/");
    const isAbs = rawPath.startsWith("/") || /^[A-Za-z]:\//.test(rawPath);
    const absPath = isAbs ? normPathStr(rawPath) : normPathStr(normRoot ? `${normRoot}/${rawPath.replace(/^\/+/, "")}` : rawPath);
    const relPath = normRoot && isSameOrChildPath(absPath, normRoot, isWin)
      ? absPath.slice(normRoot.length).replace(/^\/+/, "")
      : rawPath.replace(/^\/+/, "");

    const allSpaces = spaces() || [];
    const sessionSpaceId = this.getSessionContext?.()?.spaceId || null;
    const targetSpace = (sessionSpaceId && allSpaces.find((s) => s?.id === sessionSpaceId))
      || allSpaces.find((s) => s?.active)
      || allSpaces[0]
      || null;
    if (!targetSpace?.id) return { reused: false };
    const resolvedSpaceId = targetSpace.id;

    const allPanes = panes() || [];
    const filePaneTabIds = new Set(
      allPanes.filter((p) => p?.mod === "files-search" && p?.tab).map((p) => p.tab)
    );
    const spaceTabIds = new Set((targetSpace.tabs || []).map((t) => t?.id).filter(Boolean));

    const rawOpenTabs = shared("goddard.openFileTabs");
    const openTabs = rawOpenTabs && typeof rawOpenTabs === "object" && !Array.isArray(rawOpenTabs)
      ? { ...rawOpenTabs }
      : {};
    const resolvedLine = Math.max(1, Math.floor(Number(line) || 1));
    const colNum = Number(column);
    const resolvedCol = Number.isFinite(colNum) && colNum >= 1 ? Math.floor(colNum) : null;
    const resolvedSym = typeof highlightSymbol === "string" && highlightSymbol ? highlightSymbol : null;

    const match = findMatchingOpenFileTabForReview(openTabs, spaceTabIds, filePaneTabIds, absPath, isWin);
    if (match) {
      openTabs[match.tabId] = {
        ...match.entry,
        tabId: match.tabId,
        spaceId: resolvedSpaceId,
        root: normRoot || match.entry.root || "",
        path: relPath || match.entry.path || "",
        absPath,
        line: resolvedLine,
        column: resolvedCol,
        highlightSymbol: resolvedSym,
        navSeq: (Number(match.entry?.navSeq) || 0) + 1,
        serviceId: serviceId ?? match.entry.serviceId ?? null,
        serviceName: serviceName ?? match.entry.serviceName ?? null,
        updatedAt: Date.now(),
      };
      setShared("goddard.openFileTabs", openTabs);
      run("tab.select", { id: match.tabId });
      return { reused: true, tabId: match.tabId, absPath };
    }

    const viewerKey = normCmpStr(absPath, isWin);
    const pendingKey = buildPendingFileOpenKey(resolvedSpaceId, absPath, isWin);
    const now = Date.now();
    const rawPending = shared("goddard.pendingFileOpens");
    const { pending: prunedPending, changed: pendingChanged } = prunePendingFileOpens(rawPending, now);
    const activePending = findActivePendingFileOpen(prunedPending, pendingKey, now);
    if (activePending && isPendingFileOpenInFlight(activePending, now)) {
      if (pendingChanged) {
        setShared("goddard.pendingFileOpens", prunedPending);
      }
      return { reused: true, pending: true, absPath };
    }

    const baseName = absPath.split("/").filter(Boolean).pop() || relPath || "File";
    const tabTitle = serviceName ? `${baseName} · ${serviceName}` : baseName;
    const viewerId = `fv-rev-${now.toString(36)}-${Math.floor(Math.random() * 10000).toString(36)}`;

    setShared("goddard.pendingFileOpens", recordPendingFileOpen(prunedPending, pendingKey, {
      viewerId,
      spaceId: resolvedSpaceId,
      key: viewerKey,
      line: resolvedLine,
      column: resolvedCol,
      highlightSymbol: resolvedSym,
      ts: now,
    }, now));

    run("tab.new", {
      space: resolvedSpaceId,
      name: tabTitle,
      mod: "files-search",
      props: {
        role: "viewer",
        viewerId,
        tabTitle,
        spaceId: resolvedSpaceId,
        root: normRoot,
        path: relPath,
        absPath,
        displayPath: relPath || absPath,
        on: on ?? null,
        line: resolvedLine,
        column: resolvedCol,
        highlightSymbol: resolvedSym,
        serviceId: serviceId || null,
        serviceName: serviceName || null,
      },
    });
    return { reused: false, viewerId, absPath };
  }

  collectReviewNavServices(activeDiff = null) {
    const bus = readPlainObject(safeShared("goddard.services", null));
    const merged = [];
    const seen = new Set();
    const addList = (list) => {
      if (!Array.isArray(list)) return;
      for (const s of list) {
        if (!s || !s.root) continue;
        const normRoot = normPathStr(s.root);
        const key = `${normRoot}::${s.id || s.name || ""}`;
        if (seen.has(key)) continue;
        seen.add(key);
        merged.push(s);
      }
    };
    addList(this.services);
    addList(activeDiff?.services);
    addList(bus.services);
    addList(bus.candidates);
    return merged;
  }

  openReviewNavTarget(loc, openFile, diffRowLayout, cx) {
    if (this._viewerClosed || !loc) return;
    const targetPath = loc.filePath || loc.path;
    if (!targetPath) return;

    this.reviewNavDisambig = null;
    this.reviewNavNotice = null;
    this.reviewCtrlHeld = false;
    this.reviewHoveredTokenKey = null;

    const activeDiff = readActiveDiff(this.getSessionContext?.()?.spaceId);
    const targetOn = loc.on ?? activeDiff?.on ?? this.on ?? null;
    const isWin = !targetOn && this.hostIsWindows;
    const targetLine = Math.max(1, Math.floor(Number(loc.line) || 1));
    const targetCol = Math.max(1, Math.floor(Number(loc.column) || 1));
    const targetSym = loc.symbol || loc.name || loc.highlightSymbol || null;

    const openNewAbsPath = resolveReviewDiffNavTargetPath(openFile);
    const openOldAbsPath = resolveReviewDiffNavTargetPath(openFile, { useOldPath: true });
    const normTarget = normPathStr(targetPath);
    const normTargetCmp = normCmpStr(normTarget, isWin);
    const matchesNewPath = Boolean(openNewAbsPath && normTargetCmp === normCmpStr(openNewAbsPath, isWin));
    const matchesOldPath = Boolean(openOldAbsPath && normTargetCmp === normCmpStr(openOldAbsPath, isWin));
    const isSameFile = matchesNewPath || matchesOldPath;
    if (isSameFile && Array.isArray(this.rows) && this.rows.length > 0) {
      const preferredSide = loc.side || (matchesOldPath && !matchesNewPath ? "old" : "new");
      const rowIdx = findDiffRowIndexForLine(this.rows, targetLine, preferredSide);
      if (rowIdx >= 0) {
        if (diffRowLayout) {
          this.diffScrollPx = computeDiffScrollTargetPx(
            diffRowLayout,
            rowIdx,
            Number(this.diffViewportHeight) || 540,
          );
        }
        this.triggerReviewTemporaryHighlight(
          { rowIndex: rowIdx, line: targetLine, col: targetCol, symbol: targetSym, side: this.rows[rowIdx]?.kind === "-" ? "old" : "new" },
          cx,
        );
        cx?.notify?.();
        return;
      }
    }

    const services = typeof this.collectReviewNavServices === "function"
      ? this.collectReviewNavServices(activeDiff)
      : ChangesReview.prototype.collectReviewNavServices.call(this, activeDiff);
    const matchedSvc = services.find(
      (s) => (loc.serviceId && s.id === loc.serviceId) || (s.root && isSameOrChildPath(normTarget, s.root, isWin))
    ) || null;
    const targetRoot = normPathStr(loc.root || loc.serviceRoot || matchedSvc?.root || openFile?.repoRoot || "");

    this.openFileTabFromReview({
      root: targetRoot,
      path: normTarget,
      on: targetOn,
      line: targetLine,
      column: targetCol,
      highlightSymbol: targetSym,
      serviceId: loc.serviceId ?? matchedSvc?.id ?? openFile?.serviceId ?? null,
      serviceName: loc.serviceName ?? matchedSvc?.name ?? openFile?.serviceName ?? null,
    });
    cx?.notify?.();
  }

  handleReviewTokenClick(tokenInfo, openFile, diffRowLayout, cx) {
    if (this._viewerClosed || !tokenInfo || !openFile) return;
    const navSeq = ++this.reviewNavSeq;
    const side = tokenInfo.side || "new";
    const isOldLine = side === "old";
    const absPath = resolveReviewDiffNavTargetPath(openFile, { useOldPath: isOldLine });
    if (!absPath) return;

    const activeDiff = readActiveDiff(this.getSessionContext?.()?.spaceId);
    const navOn = activeDiff?.on ?? this.on ?? null;
    const isWin = !navOn && this.hostIsWindows;
    const repoRoot = normPathStr(openFile.repoRoot || "");
    const anchorRect = computeReviewNavAnchorRect(tokenInfo, this._reviewContainerBounds, this._reviewLastPointer);

    this.clearReviewNavLoading();
    if (cx?.timer) {
      this.reviewNavLoadingTask = cx.timer.after(NAV_LOADING_DELAY_MS, (timerCx) => {
        this.reviewNavLoadingTask = null;
        if (this._viewerClosed || navSeq !== this.reviewNavSeq) return;
        this.reviewNavLoading = {
          symbol: tokenInfo.symbol || "",
          line: tokenInfo.line,
          col: tokenInfo.col,
          anchorRect,
        };
        timerCx.notify();
      });
    }

    cx.spawn(async (innerCx) => {
      try {
        let sourceText = null;
        if (isOldLine) {
          const baseSpec = buildReviewBaseGitShowRef(openFile);
          if (baseSpec && repoRoot) {
            const shown = await exec("git", [...READ_GIT_FLAGS, "show", baseSpec], { cwd: repoRoot, on: navOn }).catch(() => null);
            if (shown && shown.code === 0 && typeof shown.stdout === "string") {
              sourceText = shown.stdout;
            }
          }
          if (typeof sourceText !== "string") {
            sourceText = await readTextFile(absPath, { on: navOn }).catch(() => null);
          }
        } else {
          sourceText = await readTextFile(absPath, { on: navOn }).catch(() => null);
        }

        if (this._viewerClosed || navSeq !== this.reviewNavSeq) return;
        if (typeof sourceText !== "string" || sourceText.includes("\0")) {
          this.clearReviewNavLoading(innerCx);
          this.setReviewNavNotice(
            buildReviewNavNotice({ status: "not-found" }, { symbol: tokenInfo.symbol }),
            innerCx,
          );
          return;
        }

        const services = typeof this.collectReviewNavServices === "function"
          ? this.collectReviewNavServices(activeDiff)
          : ChangesReview.prototype.collectReviewNavServices.call(this, activeDiff);
        const openFilesTextMap = new Map([[absPath, sourceText]]);
        let safeHome = null;
        try { safeHome = appHome(); } catch {}

        const result = await resolveCrossFileNavigation({
          sourceText,
          filePath: absPath,
          line: tokenInfo.line,
          col: tokenInfo.col,
          currentRoot: repoRoot,
          on: navOn,
          services,
          openFilesTextMap,
          appHomeDir: safeHome,
        });
        if (this._viewerClosed || navSeq !== this.reviewNavSeq) return;
        this.clearReviewNavLoading(innerCx);

        const originSide = isOldLine ? "old" : "new";
        const attachOriginSide = (cand) => {
          if (!cand || cand.side) return cand;
          const candPath = normPathStr(cand.filePath || cand.path || "");
          if (candPath && normCmpStr(candPath, isWin) === normCmpStr(absPath, isWin)) {
            return { ...cand, side: originSide };
          }
          return cand;
        };

        if (result?.status === "ok" && result.best) {
          const target = attachOriginSide(result.best);
          const sameLine = normCmpStr(target.filePath || target.path || "", isWin) === normCmpStr(absPath, isWin)
            && Number(target.line) === Number(tokenInfo.line);
          const sameCol = !target.column || Math.abs(Number(target.column) - Number(tokenInfo.col)) <= 1;
          if (sameLine && sameCol) {
            this.setReviewNavNotice(
              buildReviewNavNotice({ status: "already-there" }, result.context || { symbol: tokenInfo.symbol }, result.context?.intent),
              innerCx,
            );
            return;
          }
          this.openReviewNavTarget(target, openFile, diffRowLayout, innerCx);
          return;
        }

        if (result?.status === "ambiguous" && Array.isArray(result.candidates) && result.candidates.length > 0) {
          this.reviewNavNotice = null;
          try { innerCx.focus(this.handle); } catch {}
          this.reviewNavDisambig = {
            candidates: result.candidates.map(attachOriginSide),
            selectedIndex: 0,
            openFile,
            diffRowLayout,
            root: repoRoot,
            serviceName: openFile.serviceName || "",
            mode: result.mode || result?.context?.intent || null,
            symbol: tokenInfo.symbol || "",
            anchorRect,
          };
          innerCx.notify();
          return;
        }

        this.setReviewNavNotice(
          buildReviewNavNotice(result, result?.context || { symbol: tokenInfo.symbol }, result?.context?.intent),
          innerCx,
        );
      } catch {
        if (!this._viewerClosed && navSeq === this.reviewNavSeq) {
          this.clearReviewNavLoading(innerCx);
          this.setReviewNavNotice(
            buildReviewNavNotice({ status: "not-found" }, { symbol: tokenInfo.symbol }),
            innerCx,
          );
        }
      }
    });
  }

  renderReviewNavLoadingIndicator(t, p, containerWidth, containerHeight) {
    const loading = this.reviewNavLoading;
    if (!loading) return null;
    const label = loading.symbol ? `Resolving ${loading.symbol}…` : "Resolving symbol…";
    const anchor = loading.anchorRect || null;
    const pillWidth = Math.min(260, Math.max(150, label.length * 7 + 44));
    const pillHeight = 28;
    const hasAnchor = Boolean(anchor && Number.isFinite(Number(anchor.x)) && Number.isFinite(Number(anchor.y)));
    const left = hasAnchor
      ? Math.max(10, Math.min(Math.max(10, containerWidth - pillWidth - 12), Math.round(Number(anchor.x))))
      : null;
    const top = hasAnchor
      ? Math.max(38, Math.min(Math.max(38, containerHeight - pillHeight - 12), Math.round(Number(anchor.bottomY || (Number(anchor.y) + 20)) + 4)))
      : null;

    const pill = h_flex()
      .id("review-nav-loading")
      .px(10)
      .py(5)
      .gap(7)
      .items_center()
      .rounded(RADIUS_SM)
      .bg(p.surface)
      .border_1()
      .border_color(p.lineStrong)
      .shadow_md()
      .text_size(11)
      .text_color(p.inkSecondary)
      .child(div().w(6).h(6).rounded_full().flex_none().bg(p.signalRed))
      .child(div().flex_1().min_w(0).truncate().child(label));

    if (hasAnchor && left !== null && top !== null) {
      return div().absolute().left(left).top(top).child(pill);
    }
    return div().absolute().bottom(14).right(18).child(pill);
  }

  renderReviewNavToastBanner(p) {
    const notice = this.reviewNavNotice;
    if (!notice || !notice.message) return null;
    const isWarn = notice.level === "warn";
    return div()
      .absolute()
      .bottom(14)
      .right(18)
      .max_w(440)
      .child(
        h_flex()
          .id("review-nav-toast")
          .px(10)
          .py(5)
          .gap(8)
          .items_center()
          .rounded(RADIUS_SM)
          .bg(p.screenBg)
          .border_1()
          .border_color(p.lineStrong)
          .text_size(11.5)
          .text_color(p.screenFg)
          .child(div().w(6).h(6).rounded_full().flex_none().bg(isWarn ? p.signalRed : p.instrumentGreen))
          .child(div().flex_1().min_w(0).truncate().child(notice.message))
          .child(
            div()
              .text_size(11)
              .text_color(p.screenFg)
              .opacity(0.75)
              .cursor_pointer()
              .hover((s) => s.opacity(1))
              .on_click((_e, dismissCx) => {
                dismissCx?.stop_propagation?.();
                this.reviewNavNotice = null;
                dismissCx.notify();
              })
              .child("×")
          )
      );
  }

  renderReviewNavDisambigPopover(t, p, mono, containerWidth, containerHeight) {
    const disambig = this.reviewNavDisambig;
    if (!disambig || !Array.isArray(disambig.candidates) || disambig.candidates.length === 0) return null;
    const rawItems = buildReviewDisambiguationItems(
      disambig.candidates,
      disambig.root || "",
      disambig.serviceName || "",
    );
    const selectedIndex = Math.max(0, Math.min(rawItems.length - 1, Math.floor(Number(disambig.selectedIndex) || 0)));
    const items = rawItems.map((item, idx) => ({
      ...item,
      selected: idx === selectedIndex,
      onSelect: (_e, pickCx) => {
        if (item?.candidate) {
          this.openReviewNavTarget(item.candidate, disambig.openFile, disambig.diffRowLayout, pickCx);
        }
      },
    }));
    const headerMeta = buildReviewDisambiguationHeader({
      symbol: disambig.symbol || "",
      mode: disambig.mode || "",
      count: items.length,
    });
    const headerHeight = 30;
    const safeContainerW = Number.isFinite(Number(containerWidth)) && Number(containerWidth) > 0 ? Number(containerWidth) : 640;
    const safeContainerH = Number.isFinite(Number(containerHeight)) && Number(containerHeight) > 0 ? Number(containerHeight) : 480;
    const effectiveMinW = Math.min(280, Math.max(180, safeContainerW - 24));
    const effectiveMaxH = Math.max(160, Math.min(300, safeContainerH - 60));
    const metrics = computeDropdownMetrics({
      items,
      panelWidth: safeContainerW,
      minWidth: effectiveMinW,
      maxWidth: 460,
      maxHeight: effectiveMaxH,
      marginX: 24,
      chromeTopHeight: headerHeight,
      headerTitle: headerMeta.title,
    });
    const anchor = disambig.anchorRect || null;
    const pos = computeAnchoredPopoverPosition({
      anchorX: anchor?.x ?? null,
      anchorY: anchor?.y ?? null,
      anchorBottomY: anchor?.bottomY ?? null,
      popoverWidth: metrics.width,
      popoverHeight: metrics.bodyHeight,
      containerWidth: safeContainerW,
      containerHeight: safeContainerH,
      marginX: 12,
      marginTop: 40,
      marginBottom: 14,
      gapY: 4,
      alignOffsetX: 12,
    });
    const headerEl = h_flex()
      .w_full()
      .h(headerHeight)
      .px(10)
      .gap(8)
      .items_center()
      .border_b(1)
      .border_color(p.line)
      .bg(p.recessed)
      .child(div().flex_1().min_w(0).truncate().text_size(11).font_semibold().text_color(p.inkPrimary).child(headerMeta.title))
      .child(div().flex_none().text_size(10).font_family(mono).text_color(p.inkMuted).child(`${headerMeta.countText} · ${headerMeta.hintText}`));

    return renderDropdownPopover({
      overlayId: "review-nav-disambig-overlay",
      menuId: "review-nav-disambig-menu",
      top: pos.top,
      left: pos.left,
      anchor: "left",
      minWidth: effectiveMinW,
      maxWidth: 460,
      maxHeight: effectiveMaxH,
      panelWidth: safeContainerW,
      marginX: 24,
      items,
      header: headerEl,
      headerHeight,
      headerTitle: headerMeta.title,
      scrollHandle: this.reviewNavDropdownScroll,
      monoFont: mono,
      t,
      onClose: (_e, closeCx) => {
        this.reviewNavDisambig = null;
        closeCx?.notify?.();
      },
    });
  }

  diffRow(rowObj, rowIndex, t, p, dt, commentMap, activeOpenKey = null, wrapCols = 96, expectedHeight = REVIEW_ROW_HEIGHT, openFile = null, diffRowLayout = null, sansFont = null) {
    const { kind, number, text, tokens, gap } = rowObj;
    const openKey = activeOpenKey || this.open || "none";
    const rowId = `diff-row-${openKey}-${rowIndex}`;
    if (kind === "@") {
      const hunkH = expectedHeight || REVIEW_HUNK_ROW_HEIGHT;
      const hiddenCount = gap && gap.endLine != null ? Math.max(0, gap.endLine - gap.startLine + 1) : null;
      const isLoadingGap = Boolean(gap && this.viewerExpandingGapId === gap.id);
      const step = DEFAULT_CONTEXT_EXPAND_STEP;
      const barClickable = Boolean(
        gap &&
        !isLoadingGap &&
        (gap.position === "top" || gap.position === "bottom" || (hiddenCount != null && hiddenCount <= step))
      );

      const renderGapBtn = (btnId, label, dir, tipText, subtle = false) =>
        div()
          .id(btnId)
          .flex_none()
          .px(6)
          .py(1)
          .rounded(RADIUS_SM)
          .border_1()
          .border_color(subtle ? p.line : p.lineStrong)
          .bg(subtle ? p.canvas : p.surface)
          .text_size(9.5)
          .font_medium()
          .text_color(subtle ? p.inkMuted : p.inkSecondary)
          .cursor_pointer()
          .hover((s) => s.border_color(p.lineInk).text_color(p.inkPrimary))
          .tooltip(tipText)
          .on_mouse_down("left", (_e, stopCx) => stopCx.stop_propagation())
          .on_click((_e, clickCx) => {
            clickCx.stop_propagation();
            this.expandDiffGap(rowIndex, dir, openKey, clickCx);
          })
          .child(label);

      const controls = [];
      if (gap) {
        if (isLoadingGap) {
          controls.push(
            div().flex_none().px(6).py(1).rounded(RADIUS_SM).bg(p.surface).text_size(9.5).text_color(p.inkMuted).child("Loading…")
          );
        } else if (gap.position === "top") {
          if (hiddenCount != null && hiddenCount <= step) {
            controls.push(
              renderGapBtn(
                `gap-up-${gap.id}`,
                `↑ Expand ${hiddenCount} ${hiddenCount === 1 ? "line" : "lines"}`,
                "all",
                `Show all ${hiddenCount} hidden lines above this block`,
              )
            );
          } else {
            controls.push(
              renderGapBtn(
                `gap-up-${gap.id}`,
                `↑ +${step}`,
                "up",
                `Expand ${step} lines upward above this block`,
              )
            );
            if (hiddenCount != null) {
              controls.push(
                renderGapBtn(
                  `gap-all-${gap.id}`,
                  `All (${hiddenCount})`,
                  "all",
                  `Expand all ${hiddenCount} hidden lines above this block`,
                  true,
                )
              );
            }
          }
        } else if (gap.position === "bottom") {
          if (hiddenCount == null) {
            controls.push(
              renderGapBtn(
                `gap-down-${gap.id}`,
                `↓ Expand below`,
                "down",
                `Expand ${step} lines below this block`,
              )
            );
          } else if (hiddenCount <= step) {
            controls.push(
              renderGapBtn(
                `gap-down-${gap.id}`,
                `↓ Expand ${hiddenCount} ${hiddenCount === 1 ? "line" : "lines"}`,
                "all",
                `Show all ${hiddenCount} remaining lines below`,
              )
            );
          } else {
            controls.push(
              renderGapBtn(
                `gap-down-${gap.id}`,
                `↓ +${step}`,
                "down",
                `Expand ${step} lines downward below this block`,
              )
            );
            controls.push(
              renderGapBtn(
                `gap-all-${gap.id}`,
                `All (${hiddenCount})`,
                "all",
                `Expand all ${hiddenCount} remaining lines below`,
                true,
              )
            );
          }
        } else if (gap.position === "between") {
          if (hiddenCount != null && hiddenCount <= step) {
            controls.push(
              renderGapBtn(
                `gap-all-${gap.id}`,
                `↕ Expand ${hiddenCount} ${hiddenCount === 1 ? "line" : "lines"}`,
                "all",
                `Show all ${hiddenCount} hidden lines between blocks`,
              )
            );
          } else {
            controls.push(
              renderGapBtn(
                `gap-down-${gap.id}`,
                `↓ +${step}`,
                "down",
                `Expand ${step} lines downward below the previous block`,
              )
            );
            controls.push(
              renderGapBtn(
                `gap-up-${gap.id}`,
                `↑ +${step}`,
                "up",
                `Expand ${step} lines upward above the next block`,
              )
            );
            if (hiddenCount != null) {
              controls.push(
                renderGapBtn(
                  `gap-all-${gap.id}`,
                  `All (${hiddenCount})`,
                  "all",
                  `Expand all ${hiddenCount} hidden lines in this block`,
                  true,
                )
              );
            }
          }
        }
      }

      const headerLabel = text || (gap?.position === "bottom" && hiddenCount != null ? `${hiddenCount} lines hidden below` : "");
      return h_flex().id(rowId).w_full().h(hunkH).px(12).flex_none().items_center().gap(6)
        .bg(p.canvas).border_y(1).border_color(p.line)
        .when(barClickable, (e) => e
          .cursor_pointer()
          .hover((s) => s.bg(p.recessed))
          .on_click((_e, clickCx) => this.handleDiffRowActivate(rowIndex, openKey, clickCx))
        )
        .when(controls.length > 0, (e) => e.children(controls))
        .when(Boolean(headerLabel), (e) => e.child(
          div()
            .flex_1()
            .min_w(0)
            .truncate()
            .pl(controls.length > 0 ? 4 : 0)
            .text_size(11)
            .text_color(p.inkMuted)
            .when(Boolean(text), (lbl) => lbl.tooltip(text))
            .child(headerLabel)
        ));
    }
    const isCommentable = number !== undefined;
    const rowSide = kind === "-" ? "old" : "new";
    const existing = (isCommentable && commentMap) ? commentMap.get(buildCommentKey(openKey, number, rowSide)) : null;
    const isActive = Boolean(
      this.activeComment &&
      this.activeComment.fileKey === openKey &&
      this.activeComment.line === number &&
      normalizeCommentSide(this.activeComment.side) === rowSide
    );
    const hoverRowKey = isCommentable ? buildDiffHoverRowKey(openKey, rowIndex) : null;
    const isRowHovered = Boolean(hoverRowKey && this.hoveredDiffRowKey === hoverRowKey);

    const isAdd = kind === "+";
    const isDel = kind === "-";
    const diffColor = isAdd ? dt.add : isDel ? dt.del : null;
    const edgeColor = isAdd ? dt.addEdge : isDel ? dt.delEdge : null;
    const rowBg = isAdd ? dt.addBg : isDel ? dt.delBg : null;
    const hoverBg = isAdd ? dt.addHover : isDel ? dt.delHover : p.recessed;
    const gutterSign = isAdd ? "+" : isDel ? "-" : " ";

    const hasTokens = Array.isArray(tokens) && tokens.length > 0;
    const wCacheKey = `${wrapCols}|${hasTokens ? 1 : 0}`;
    let cachedWrap = reviewWrapCache.get(rowObj);
    if (!cachedWrap || cachedWrap.key !== wCacheKey) {
      const segments = hasTokens
        ? wrapStyledSpans(tokens, wrapCols, { toNbsp: true })
        : wrapPlainText(text || " ", wrapCols, { toNbsp: true });
      cachedWrap = { key: wCacheKey, segments };
      reviewWrapCache.set(rowObj, cachedWrap);
    }
    const segments = cachedWrap.segments;

    const isHighlightedRow = Boolean(
      this.reviewHighlightRowIndex === rowIndex ||
      (this.reviewHighlightLine !== null && number === this.reviewHighlightLine && (!this.reviewHighlightSide || this.reviewHighlightSide === rowSide))
    );

    const renderSegContent = (seg, wrapIdx = 0) => {
      if (!hasTokens) {
        return div().flex_1().min_w(0).overflow_hidden().whitespace_nowrap()
          .text_color(diffColor || p.inkPrimary)
          .child(seg || "\u00a0");
      }
      if (!seg || seg.length === 0) {
        return div().flex_1().min_w(0).overflow_hidden().whitespace_nowrap()
          .text_color(diffColor || p.inkPrimary)
          .child("\u00a0");
      }
      const spanEls = new Array(seg.length);
      for (let i = 0; i < seg.length; i++) {
        const sp = seg[i];
        const segKind = sp[0];
        const segText = sp[1] || "\u00a0";
        const meta = sp[2] || null;
        const isNavigable = Boolean(meta?.nav && openFile && number !== undefined);
        const tokenCol = Number.isFinite(Number(meta?.col)) ? Number(meta.col) : 1;
        const isNavTargetMatch = Boolean(
          isHighlightedRow &&
          this.reviewHighlightSymbol &&
          segText === this.reviewHighlightSymbol &&
          (!this.reviewHighlightCol || tokenCol === Number(this.reviewHighlightCol))
        );

        if (!isNavigable) {
          spanEls[i] = div()
            .flex_none()
            .whitespace_nowrap()
            .text_color(syntaxTokenColor(segKind, t))
            .when(isNavTargetMatch, (el) => el.bg(p.signalRed).text_color(p.accentForeground).rounded(2).font_semibold())
            .child(segText);
          continue;
        }

        const tokenKey = `rev:${rowIndex}:${wrapIdx}:${tokenCol}:${segText}`;
        const isHoveredNav = Boolean(this.reviewCtrlHeld && this.reviewHoveredTokenKey === tokenKey);

        spanEls[i] = div()
          .id(`rev-tok-${rowIndex}-${wrapIdx}-${i}`)
          .flex_none()
          .whitespace_nowrap()
          .text_color(syntaxTokenColor(segKind, t))
          .when(isNavTargetMatch && !isHoveredNav, (el) =>
            el.bg(p.signalRed).text_color(p.accentForeground).rounded(2).font_semibold()
          )
          .when(isHoveredNav, (el) =>
            el.cursor_pointer().underline().text_color(p.signalRedInk)
          )
          .on_hover((hovered, hoverCx) => {
            this.handleReviewTokenHover(hovered ? tokenKey : null, tokenKey, hoverCx);
          })
          .on_mouse_down("left", (e, _downCx) => {
            this._pendingTokenPointerDown = {
              key: tokenKey,
              bounds: e?.bounds || null,
              position: e?.position || null,
            };
          })
          .on_click((e, clickCx) => {
            const mods = e?.modifiers || e;
            if (!isNavModifierHeld(mods) && !this.reviewCtrlHeld) return;
            clickCx?.stop_propagation?.();
            const downMeta = this._pendingTokenPointerDown?.key === tokenKey ? this._pendingTokenPointerDown : null;
            this._pendingTokenPointerDown = null;
            this.handleReviewTokenClick(
              {
                line: number,
                col: tokenCol,
                symbol: segText,
                side: rowSide,
                tokenKey,
                bounds: downMeta?.bounds || e?.bounds || null,
                position: downMeta?.position || null,
              },
              openFile,
              diffRowLayout,
              clickCx,
            );
          })
          .child(segText);
      }
      return h_flex().flex_1().min_w(0).overflow_hidden().items_center().children(spanEls);
    };

    const buildVisualSubRow = (seg, isFirstSeg, applyOuterFrame, wrapIdx = 0) =>
      h_flex().w_full().h(REVIEW_ROW_HEIGHT).flex_none().items_center().gap(6).pr(14)
        .when(applyOuterFrame, (e) => e
          .border_l(2)
          .border_color(isHighlightedRow ? p.signalRed : (edgeColor || p.surface))
          .when(Boolean(rowBg), (b) => b.bg(rowBg))
          .when(Boolean(existing) || Boolean(isActive), (b) => b.bg(p.recessed))
          .when(isHighlightedRow, (b) => b.bg(withHexAlpha(p.signalRed, 0.14)))
          .hover((s) => s.bg(hoverBg))
        )
        .child(
          shouldShowDiffCommentButton({ isCommentable, isFirstSeg, isHovered: isRowHovered })
            ? h_flex()
                .w(36)
                .h_full()
                .flex_none()
                .items_center()
                .justify_center()
                .border_r(1)
                .border_color(p.line)
                .child(
                  h_flex()
                    .id(`diff-comment-btn-${openKey}-${rowIndex}`)
                    .w(24)
                    .h(16)
                    .flex_none()
                    .items_center()
                    .justify_center()
                    .rounded(RADIUS_XS)
                    .border_1()
                    .border_color(existing || isActive ? p.signalRedLine : p.lineStrong)
                    .bg(existing || isActive ? p.signalRedSoft : p.surface)
                    .text_color(existing || isActive ? p.signalRedInk : p.inkSecondary)
                    .cursor_pointer()
                    .hover((s) => s.bg(p.signalRed).border_color(p.signalRed).text_color(p.accentForeground))
                    .tooltip(existing ? `Edit comment on line ${number}` : `Add comment on line ${number}`)
                    .on_mouse_down("left", (_e, stopCx) => stopCx.stop_propagation())
                    .on_click((_e, clickCx) => {
                      clickCx.stop_propagation();
                      this.handleDiffRowActivate(rowIndex, openKey, clickCx);
                    })
                    .child(svg("mods/changes-review/icons/comment.svg").size(11).flex_none())
                )
            : h_flex()
                .w(36)
                .h_full()
                .pr(6)
                .flex_none()
                .items_center()
                .justify_end()
                .border_r(1)
                .border_color(p.line)
                .text_color(isHighlightedRow ? p.signalRedInk : (existing || isActive ? p.inkPrimary : diffColor || p.inkMuted))
                .child(!isFirstSeg || number === undefined ? "\u00a0" : String(number))
        )
        .child(
          div().w(10).flex_none().text_center().font_semibold()
            .text_color(diffColor || p.inkMuted)
            .child(isFirstSeg ? gutterSign : "\u00a0")
        )
        .when(Boolean(this.viewerBlameEnabled), (bWrap) => {
          const canShowBlame = isFirstSeg && number !== undefined && (rowSide === "new" || this._viewerBlameIsDeletedFile);
          const entry = canShowBlame && this.viewerBlameMap ? this.viewerBlameMap.get(number) : null;
          const formatted = entry ? formatBlameGutterEntry(entry) : null;
          return bWrap.child(
            h_flex()
              .w(BLAME_GUTTER_WIDTH)
              .flex_none()
              .h_full()
              .px(6)
              .gap(4)
              .items_center()
              .border_r(1)
              .border_color(p.line)
              .text_size(10)
              .when(Boolean(formatted), (bEl) =>
                bEl
                  .child(
                    div()
                      .flex_1()
                      .min_w(0)
                      .truncate()
                      .text_color(formatted.uncommitted ? p.signalRedInk : p.inkSecondary)
                      .child(formatted.author)
                  )
                  .child(
                    div()
                      .flex_none()
                      .text_color(p.inkMuted)
                      .child(formatted.date)
                  )
              )
              .when(!formatted && canShowBlame && Boolean(this.viewerBlameLoading), (bEl) =>
                bEl.child(div().text_color(p.inkMuted).child("…"))
              )
          );
        })
        .child(renderSegContent(seg, wrapIdx));

    const codeHeight = Math.max(1, segments.length) * REVIEW_ROW_HEIGHT;
    const baseRow = segments.length <= 1
      ? buildVisualSubRow(segments[0], true, true, 0)
      : v_flex().w_full().h(codeHeight).flex_none().overflow_hidden()
          .border_l(2)
          .border_color(isHighlightedRow ? p.signalRed : (edgeColor || p.surface))
          .when(Boolean(rowBg), (b) => b.bg(rowBg))
          .when(Boolean(existing) || Boolean(isActive), (b) => b.bg(p.recessed))
          .when(isHighlightedRow, (b) => b.bg(withHexAlpha(p.signalRed, 0.14)))
          .hover((s) => s.bg(hoverBg))
          .children(segments.map((seg, idx) => buildVisualSubRow(seg, idx === 0, false, idx)));

    const hasInlineAttachment = Boolean(isActive || existing);
    const row = baseRow
      .id(hasInlineAttachment ? `diff-code-row-${openKey}-${rowIndex}` : rowId)
      .when(Boolean(hoverRowKey), (e) =>
        e.on_hover((hovered, hoverCx) => this.handleDiffRowHover(hovered, hoverRowKey, hoverCx))
      );

    if (!hasInlineAttachment) {
      return row;
    }

    if (isActive) {
      const composerH = computeDiffRowExtraHeight({ hasActiveComposer: true });
      const totalRowH = expectedHeight || (codeHeight + composerH);
      return v_flex().id(rowId).w_full().h(totalRowH).flex_none().overflow_hidden()
        .child(row)
        .child(this.renderCommentComposer(p, commentMap, openKey, sansFont));
    }

    const commentLines = this.getWrappedCommentLines(existing.text, wrapCols);
    const commentBoxH = computeDiffRowExtraHeight({ savedCommentLineCount: commentLines.length });
    const totalRowH = expectedHeight || (codeHeight + commentBoxH);

    return v_flex().id(rowId).w_full().h(totalRowH).flex_none().overflow_hidden()
      .child(row)
      .child(
        h_flex()
          .id(`diff-saved-comment-${openKey}-${rowIndex}`)
          .w_full().min_w(0).h(commentBoxH).pl(12).pr(16).py(6).bg(p.canvas).border_y(1).border_color(p.line)
          .cursor_pointer().hover((s) => s.bg(p.recessed))
          .on_click((_ev, clickCx) => {
            this.handleDiffRowActivate(rowIndex, openKey, clickCx);
          })
          .child(
            h_flex().w_full().min_w(0).gap(8).items_start()
              .child(div().pt(2).flex_none().child(svg("mods/changes-review/icons/comment.svg").size(11).text_color(p.signalRedInk)))
              .child(
                v_flex().flex_1().min_w(0).overflow_hidden().children(
                  commentLines.map((line) =>
                    div().w_full().h(16).flex_none().overflow_hidden().whitespace_nowrap().text_size(11.5).text_color(p.inkPrimary).child(line || " ")
                  )
                )
              )
              .child(div().flex_none().text_size(10).text_color(p.inkMuted).child(isActive ? "Editing" : "Edit"))
          )
      );
  }

  /**
   * Renders the inline review-comment composer directly underneath the target diff line
   * (or below `#changes-diff-viewport` as a fallback when the line is absent from the diff).
   */
  renderCommentComposer(p, commentMap, openKey, sansFont = null) {
    const active = this.activeComment;
    if (!active || active.fileKey !== openKey) return div();
    const activeSide = normalizeCommentSide(active.side);
    const existing = commentMap ? commentMap.get(buildCommentKey(openKey, active.line, activeSide)) : null;
    const isSending = Boolean(this.sendingInlineComment);
    const canAct = Boolean(this.commentText.trim()) && !isSending;
    const labels = getInlineCommentActionLabels({ isExisting: Boolean(existing), isSending });
    const lineTitle = activeSide === "old" ? `Line ${active.line} (removed)` : `Line ${active.line}`;
    return v_flex().id("review-comment-composer").w_full().min_w(0).flex_none()
      .h(REVIEW_INLINE_COMPOSER_HEIGHT)
      .when(Boolean(sansFont), (el) => el.font_family(sansFont))
      .pl(12).pr(16).py(8).gap(6).bg(p.canvas).border_y(1).border_color(p.line)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_mouse_down("right", (_e, cx) => cx.stop_propagation())
      .child(
        h_flex().w_full().min_w(0).h(24).items_center().justify_between().gap(8)
          .child(
            h_flex().items_center().gap(6).min_w(0).flex_1()
              .child(svg("mods/changes-review/icons/comment.svg").size(11).flex_none().text_color(p.signalRedInk))
              .child(div().flex_none().whitespace_nowrap().text_size(11.5).font_semibold().text_color(p.inkPrimary).child(lineTitle))
              .when(Boolean(active.snippet), (e) =>
                e.child(div().flex_1().min_w(0).truncate().text_size(11).text_color(p.inkMuted).child(active.snippet))
              )
          )
          .when(Boolean(existing), (e) =>
            e.child(
              h_flex().id("inline-delete-btn").h(24).px(7).flex_none().items_center().gap(4).rounded(RADIUS_SM)
                .text_color(p.signalRedInk).text_size(11).font_medium().cursor_pointer()
                .hover((s) => s.bg(p.signalRedSoft))
                .on_click((_e, cx) => this.removeComment(openKey, active.line, activeSide, cx))
                .child(svg("mods/changes-review/icons/trash.svg").size(10).flex_none().text_color(p.signalRedInk))
                .child("Delete")
            )
          )
      )
      .child(
        v_flex().id("review-comment-input-box").w_full().min_w(0).h(78).p(7).rounded(RADIUS_SM)
          .border_1().border_color(this.typingComment ? p.lineInk : p.lineStrong).bg(p.surface).cursor_text()
          .child(Textarea.new(this.commentInput).w_full().min_w(0).h(62).text_size(12).text_color(p.inkPrimary))
      )
      .child(
        h_flex().w_full().min_w(0).h(24).gap(8).items_center().justify_between()
          .child(div().flex_1().min_w(0).truncate().text_size(10.5).text_color(p.inkMuted).child(
            existing ? "Esc to cancel, Cmd/Ctrl+Enter to edit note" : "Esc to cancel, Cmd/Ctrl+Enter to add note"
          ))
          .child(
            h_flex().flex_none().gap(6).items_center()
              .child(
                h_flex().id("inline-cancel-btn").h(24).px(8).flex_none().items_center().rounded(RADIUS_SM)
                  .text_color(p.inkSecondary).text_size(11).font_medium().cursor_pointer()
                  .hover((s) => s.bg(p.recessed).text_color(p.inkPrimary))
                  .on_click((_e, cx) => this.cancelActiveComment(cx))
                  .child(labels.cancelLabel)
              )
              .child(
                h_flex().id("inline-save-btn").h(24).px(9).flex_none().items_center().rounded(RADIUS_SM)
                  .border_1()
                  .border_color(canAct ? p.lineStrong : p.line)
                  .bg(canAct ? p.surface : p.recessed)
                  .text_color(canAct ? p.inkPrimary : p.inkMuted)
                  .text_size(11).font_medium()
                  .when(canAct, (e) => e.cursor_pointer().hover((s) => s.border_color(p.lineInk).bg(p.surface)).on_click((_e, cx) => this.saveActiveComment(cx)))
                  .child(labels.saveLabel)
              )
              .child(
                h_flex().id("inline-send-now-btn").h(24).px(10).gap(5).flex_none().items_center().rounded(RADIUS_SM)
                  .border_1()
                  .border_color(canAct ? p.signalRed : p.line)
                  .bg(canAct ? p.signalRed : p.recessed)
                  .text_color(canAct ? p.accentForeground : p.inkMuted)
                  .text_size(11).font_semibold()
                  .tooltip("Send this comment directly to the active agent without saving it to Review notes")
                  .when(canAct, (e) => e.cursor_pointer().hover((s) => s.opacity(0.92)).on_click((_e, cx) => this.sendActiveCommentNow(cx)))
                  .child(svg("mods/changes-review/icons/send.svg").size(10.5).flex_none())
                  .child(labels.sendNowLabel)
              )
          )
      );
  }

  render(cx) {
    try {
      if (this.isViewerMode()) {
        return this.renderViewer(cx);
      }
      return this.renderPanel(cx);
    } catch (err) {
      const ser = this.logger?.recordRenderError(err, {
        mode: this.isViewerMode() ? "viewer" : "panel",
        filesCount: this.files?.length || 0,
        hiddenPreExistingCount: this.hiddenPreExistingCount || 0,
      }, cx);
      const summary = ser ? `${ser.name}: ${ser.message}` : String(err || "Render error");
      return renderErrorFallbackCard({
        modName: "changes-review",
        errorSummary: summary,
        t: theme(),
        onRetry: (retryCx) => {
          this.error = null;
          retryCx.notify();
        },
        onExport: (exportCx) => {
          exportCx.spawn(async () => {
            await this.logger?.exportReport({
              trigger: "error-card",
              extraState: {
                mode: this.isViewerMode() ? "viewer" : "panel",
                filesCount: this.files?.length || 0,
                hiddenPreExistingCount: this.hiddenPreExistingCount || 0,
                showAllWorkingChanges: Boolean(this.showAllWorkingChanges),
              },
            });
          });
        },
      });
    }
  }

  renderViewer(cx) {
    const t = theme();
    const p = resolveEditorialPalette(t);
    const fonts = resolveEditorialFonts(settings?.());
    const dt = getDiffTheme(t);
    const { add, del } = dt;
    const mono = fonts.mono;

    const ctx = this.getSessionContext();
    const diff = readActiveDiff(ctx.spaceId);
    const desiredKey = this.computeViewerLoadedKey(diff);
    if (desiredKey !== this.viewerLoadedKey && desiredKey !== this.viewerScheduledKey) {
      this.scheduleViewerLoad(diff, cx);
    }

    const files = diff?.files || [];
    const services = diff?.services || [];
    const openFile = diff?.openFile || files.find((f) => f.key === diff?.openFileKey) || null;
    this._viewerBlameIsDeletedFile = Boolean(openFile && openFile.status === "D");
    if (this.viewerBlameEnabled && openFile && !this.viewerBlameLoading && !this._viewerClosed) {
      const isDel = openFile.status === "D";
      const bp = isDel ? (openFile.oldPath || openFile.path || "") : (openFile.path || "");
      const br = isDel ? (openFile.baseHash || "HEAD") : "";
      const desiredBlameKey = `${openFile.repoRoot || ""}|${br || "WORKTREE"}|${bp}|${openFile.sig || ""}`;
      if (openFile.repoRoot && bp && desiredBlameKey !== this.viewerBlameKey) {
        this.viewerBlameKey = desiredBlameKey;
        cx.timer.after(0, (timerCx) => {
          if (!this._viewerClosed && this.viewerBlameEnabled) this.loadViewerBlame(openFile, diff, timerCx);
        });
      }
    }
    const openKey = openFile?.key || diff?.openFileKey || null;
    const openFilePath = openFile?.path || openFile?.displayPath || "";
    const isMdFile = Boolean(openFile && isMarkdownFile(openFilePath));
    const currentMdFileId = isMdFile ? computeViewerMarkdownFileId(openFile) : "";
    const markdownActive = Boolean(
      isMdFile &&
      this.viewerMarkdownRendered &&
      this.viewerMarkdownFileId === currentMdFileId
    );

    const flows = readFlows();
    const flow = ctx.sourceTabId ? (flows[ctx.sourceTabId] || {}) : {};
    const openFileReviewed = openFile ? this.isFileReviewed(openFile, flow) : false;
    const reviewedFilesCount = files.reduce((n, f) => n + (this.isFileReviewed(f, flow) ? 1 : 0), 0);
    const allFilesReviewed = files.length > 0 && reviewedFilesCount === files.length;
    const fileIdx = openKey ? files.findIndex((f) => f.key === openKey) : -1;

    const commentMap = this.buildCommentMapForFile(openKey, ctx);
    const wrapCols = markdownActive ? 96 : this.getReviewWrapCols();
    const diffRowLayout = !markdownActive ? this.computeDiffRowLayout(commentMap, wrapCols, openKey) : null;
    const diffViewportH = this.getDiffViewportHeight();
    const diffSlice = diffRowLayout
      ? computeVariableWindowSlice(diffRowLayout, this.diffScrollPx, diffViewportH, 2)
      : null;
    const diffScrollbar = diffSlice
      ? computeDiffScrollbarMetrics(diffSlice.totalHeight, diffSlice.scrollPx, diffSlice.viewportHeight, Math.max(24, diffSlice.viewportHeight - 8))
      : null;

    const canStepFiles = files.length > 1;
    const openIcon = openFile ? resolveDiffFileIcon(openFile.path || openFile.displayPath, t) : null;
    const compactViewer = (this.viewerWidth || 900) < 680;
    const baseBadgeLabel = openFile?.baseRef
      ? `vs ${openFile.baseRef}`
      : (openFile?.hasHead === false ? "New repo" : "Session");

    const renderFileInfo = () =>
      h_flex()
        .when(!compactViewer, (b) => b.flex_1().min_w(180))
        .when(compactViewer, (b) => b.w_full().min_w(0))
        .gap(6)
        .items_center()
        .when(services.length > 1 && Boolean(openFile?.serviceName), (b) => b.child(
          div().flex_none().px(5).py(0.5).rounded(RADIUS_XS).bg(p.recessed).border_1().border_color(p.line)
            .font_family(mono).text_size(10).font_medium().text_color(p.inkSecondary)
            .child(openFile.serviceName)
        ))
        .child(
          div().flex_none().w(14).text_center().font_family(mono).text_size(11).font_semibold()
            .text_color(openFile?.status === "A" ? p.instrumentGreenInk : openFile?.status === "D" || openFile?.status === "U" ? p.signalRedInk : p.inkPrimary)
            .child(openFile?.status || "M")
        )
        .when(Boolean(openIcon), (b) => b.child(svg(openIcon.path).size(13).flex_none().text_color(openIcon.color)))
        .child(
          div().flex_1().min_w(0).truncate().font_family(mono).text_size(12).font_medium()
            .text_color(openFileReviewed ? p.inkMuted : p.inkPrimary)
            .child(openFile?.displayPath || openFile?.path || "")
        )
        .when((openFile?.add || 0) > 0, (b) => b.child(div().flex_none().font_family(mono).text_size(10.5).text_color(add).child(`+${openFile.add}`)))
        .when((openFile?.del || 0) > 0, (b) => b.child(div().flex_none().font_family(mono).text_size(10.5).text_color(del).child(`−${openFile.del}`)))
        .when(!compactViewer, (b) => b.child(
          div().flex_none().px(5).py(0.5).rounded(RADIUS_XS).bg(p.recessed).border_1().border_color(p.line)
            .font_family(mono).text_size(10).text_color(p.inkSecondary)
            .child(baseBadgeLabel)
        ));

    const renderReviewControls = () =>
      h_flex()
        .when(compactViewer, (b) => b.w_full().justify_between())
        .when(!compactViewer, (b) => b.flex_none())
        .flex_wrap()
        .gap(5)
        .items_center()
        .when(files.length > 0, (b) => b.child(
          h_flex().flex_none().gap(4).items_center()
            .child(
              h_flex().id("diff-prev-btn").h(24).w(24).items_center().justify_center().rounded(RADIUS_SM)
                .border_1().border_color(p.lineStrong).bg(p.surface)
                .text_size(11).text_color(canStepFiles ? p.inkPrimary : p.inkMuted)
                .when(!canStepFiles, (btn) => btn.opacity(0.4))
                .when(canStepFiles, (btn) => btn.cursor_pointer().hover((s) => s.border_color(p.lineInk).bg(p.surface)).on_click((_e, cx) => this.stepViewerFile(-1, cx)))
                .tooltip("Previous file")
                .child("←")
            )
            .when(fileIdx >= 0, (el) => el.child(
              div().flex_none().px(3).font_family(mono).text_size(10.5).text_color(p.inkMuted).child(`${fileIdx + 1}/${files.length}`)
            ))
            .child(
              h_flex().id("diff-next-btn").h(24).w(24).items_center().justify_center().rounded(RADIUS_SM)
                .border_1().border_color(p.lineStrong).bg(p.surface)
                .text_size(11).text_color(canStepFiles ? p.inkPrimary : p.inkMuted)
                .when(!canStepFiles, (btn) => btn.opacity(0.4))
                .when(canStepFiles, (btn) => btn.cursor_pointer().hover((s) => s.border_color(p.lineInk).bg(p.surface)).on_click((_e, cx) => this.stepViewerFile(1, cx)))
                .tooltip("Next file")
                .child("→")
            )
            .child(
              div().flex_none().px(5).py(0.5).rounded(RADIUS_XS)
                .bg(allFilesReviewed ? p.instrumentGreenSoft : p.recessed)
                .border_1()
                .border_color(allFilesReviewed ? p.instrumentGreenLine : p.line)
                .font_family(mono).text_size(10).font_medium().text_color(allFilesReviewed ? p.instrumentGreenInk : p.inkSecondary)
                .tooltip(`${reviewedFilesCount} of ${files.length} files reviewed`)
                .child(`${reviewedFilesCount}/${files.length} ✓`)
            )
        ))
        .child(
          h_flex().flex_none().flex_wrap().gap(5).items_center()
            .when(isMdFile, (bar) => bar.child(
              renderMarkdownToggleButton({
                id: "diff-markdown-toggle",
                active: markdownActive,
                compact: compactViewer,
                height: 24,
                rounded: RADIUS_SM,
                icon: "mods/changes-review/icons/file-types/markdown.svg",
                tooltip: markdownActive ? "Switch back to diff view" : "Render formatted Markdown",
                t,
                onClick: (_e, cx) => this.toggleViewerMarkdown(diff, cx),
              })
            ))
            .child(
              h_flex().id("diff-reload-btn").h(24).w(24).items_center().justify_center().rounded(RADIUS_SM)
                .border_1().border_color(p.lineStrong).bg(p.surface)
                .text_size(11.5).text_color(p.inkSecondary).cursor_pointer()
                .hover((s) => s.border_color(p.lineInk).text_color(p.inkPrimary))
                .tooltip(markdownActive ? "Reload Markdown & diff" : "Reload diff")
                .on_click((_e, cx) => this.loadViewerDiffNow(diff, cx, { forceReload: true }))
                .child(
                  this.viewerLoading
                    ? svg("mods/changes-review/icons/spinner.svg").size(12).flex_none().text_color(p.signalRed).spin(900)
                    : svg("mods/changes-review/icons/refresh.svg").size(12)
                )
            )
            .child(
              h_flex()
                .id("diff-viewed-btn")
                .h(24)
                .px(compactViewer ? 8 : 10)
                .gap(5)
                .flex_none()
                .items_center()
                .justify_center()
                .rounded(RADIUS_SM)
                .border_1()
                .cursor_pointer()
                .tooltip(openFileReviewed ? "Click to unapprove file" : "Approve file & advance to next unreviewed file")
                .when(openFileReviewed, (btn) =>
                  btn
                    .bg(p.instrumentGreen)
                    .border_color(p.instrumentGreen)
                    .text_color(p.accentForeground)
                    .hover((s) => s.opacity(0.92))
                )
                .when(!openFileReviewed, (btn) =>
                  btn
                    .bg(p.surface)
                    .border_color(p.lineStrong)
                    .text_color(p.inkPrimary)
                    .hover((s) => s.border_color(p.lineInk).bg(p.surface))
                )
                .on_click((_e, cx) => this.toggleViewerFileReviewed(cx))
                .when(!openFileReviewed, (btn) =>
                  btn.child(div().w(6).h(6).rounded_full().bg(p.instrumentGreen).flex_shrink_0())
                )
                .child(
                  div()
                    .text_size(11)
                    .font_semibold()
                    .child(openFileReviewed ? (compactViewer ? "Approved" : "Approved ✓") : "Approve")
                )
            )
        );

    return v_flex().id("review-tab-viewer").size_full().min_h(0).rounded(0).overflow_hidden().relative()
      .font_family(fonts.sans).bg(p.surface).text_color(p.inkPrimary).text_size(12.5)
      .track_focus(this.handle)
      .on_modifiers_changed((e, modCx) => {
        const nextCtrl = isNavModifierHeld(e?.modifiers || e);
        if (nextCtrl !== Boolean(this.reviewCtrlHeld)) {
          this.reviewCtrlHeld = nextCtrl;
          modCx.notify();
        }
      })
      .on_mouse_move((e, moveCx) => {
        if (e?.bounds) this._reviewContainerBounds = e.bounds;
        if (e?.local_position) this._reviewLastPointer = e.local_position;
        else if (e?.position && e?.bounds) {
          this._reviewLastPointer = { x: e.position.x - e.bounds.x, y: e.position.y - e.bounds.y };
        }
        let dirty = false;
        const nextCtrl = isNavModifierHeld(e?.modifiers || e);
        if (nextCtrl !== Boolean(this.reviewCtrlHeld)) {
          this.reviewCtrlHeld = nextCtrl;
          dirty = true;
        }
        const drag = this.diffScrollbarDrag;
        if (drag && Number.isFinite(e?.position?.y)) {
          const thumbTop = (e.position.y - drag.trackTopY) - drag.grabOffsetY;
          const nextPx = resolveDiffScrollbarDragPx(thumbTop, drag.trackHeight, drag.thumbHeight, drag.maxScrollPx);
          if (nextPx !== this.diffScrollPx) {
            this.diffScrollPx = nextPx;
            this.hoveredDiffRowKey = null;
            dirty = true;
          }
        }
        if (dirty) moveCx.notify();
      })
      .on_size_change((size, cx) => {
        const zoom = Math.max(0.25, Number(settings()?.zoom) || 1);
        const w = Math.round((size?.width || 0) / zoom);
        const prevW = this.viewerWidth || 900;
        if (w > 0 && Math.abs(w - prevW) > 12) {
          const compactChanged = (prevW < 680) !== (w < 680);
          this.viewerWidth = w;
          if (compactChanged || !this.diffViewportWidth) {
            cx.notify();
          }
        }
      })
      .when(Boolean(this.diffScrollbarDrag), (el) =>
        el.on_mouse_up("left", (_e, upCx) => {
          if (this.diffScrollbarDrag) {
            this.diffScrollbarDrag = null;
            upCx.notify();
          }
        })
      )
      .on_key_down((e, cx) => {
        if (this.reviewNavDisambig && Array.isArray(this.reviewNavDisambig.candidates) && this.reviewNavDisambig.candidates.length > 0) {
          const key = String(e.key || "").toLowerCase();
          if (key === "escape") {
            this.reviewNavDisambig = null;
            cx.stop_propagation();
            cx.notify();
            return;
          }
          if (key === "down" || key === "arrowdown") {
            const count = this.reviewNavDisambig.candidates.length;
            this.reviewNavDisambig = {
              ...this.reviewNavDisambig,
              selectedIndex: Math.min(count - 1, (this.reviewNavDisambig.selectedIndex || 0) + 1),
            };
            cx.stop_propagation();
            cx.notify();
            return;
          }
          if (key === "up" || key === "arrowup") {
            this.reviewNavDisambig = {
              ...this.reviewNavDisambig,
              selectedIndex: Math.max(0, (this.reviewNavDisambig.selectedIndex || 0) - 1),
            };
            cx.stop_propagation();
            cx.notify();
            return;
          }
          if (key === "enter") {
            const count = this.reviewNavDisambig.candidates.length;
            const pickIdx = Math.max(0, Math.min(count - 1, this.reviewNavDisambig.selectedIndex || 0));
            const pick = this.reviewNavDisambig.candidates[pickIdx];
            const dis = this.reviewNavDisambig;
            this.reviewNavDisambig = null;
            if (pick) {
              this.openReviewNavTarget(pick, dis.openFile, dis.diffRowLayout, cx);
            }
            cx.stop_propagation();
            cx.notify();
            return;
          }
        }
        if (!markdownActive && e.key === "escape" && (this.typingComment || this.activeComment)) {
          this.cancelActiveComment(cx);
          this.handle.focus();
          cx.stop_propagation();
          cx.notify();
          return;
        }
        if (
          !markdownActive &&
          !this.typingComment &&
          !this.activeComment &&
          diffRowLayout &&
          this.rows.length > 0 &&
          !e.modifiers?.control &&
          !e.modifiers?.alt &&
          !e.modifiers?.platform
        ) {
          const k = e.key;
          const pagePx = Math.max(REVIEW_ROW_HEIGHT * 3, diffViewportH - REVIEW_ROW_HEIGHT * 2);
          if (k === "down" || k === "arrowdown") {
            this.scrollDiffByPx(REVIEW_ROW_HEIGHT * 2, diffRowLayout, cx);
            cx.stop_propagation();
          } else if (k === "up" || k === "arrowup") {
            this.scrollDiffByPx(-REVIEW_ROW_HEIGHT * 2, diffRowLayout, cx);
            cx.stop_propagation();
          } else if (k === "pagedown") {
            this.scrollDiffByPx(pagePx, diffRowLayout, cx);
            cx.stop_propagation();
          } else if (k === "pageup") {
            this.scrollDiffByPx(-pagePx, diffRowLayout, cx);
            cx.stop_propagation();
          } else if (k === "home") {
            if (this.diffScrollPx !== 0) {
              this.diffScrollPx = 0;
              this.hoveredDiffRowKey = null;
              cx.notify();
            }
            cx.stop_propagation();
          } else if (k === "end") {
            const maxPx = Math.max(0, diffRowLayout.totalHeight - diffViewportH);
            if (this.diffScrollPx !== maxPx) {
              this.diffScrollPx = maxPx;
              this.hoveredDiffRowKey = null;
              cx.notify();
            }
            cx.stop_propagation();
          }
        }
      })
      .when(Boolean(openFile), (el) => el.child(
        (compactViewer ? v_flex() : h_flex().flex_wrap())
          .id("diff-file-review-bar")
          .min_h(36)
          .flex_none()
          .px(10)
          .py(5)
          .gap(compactViewer ? 5 : 6)
          .when(!compactViewer, (b) => b.items_center().justify_between())
          .border_b(1)
          .border_color(p.line)
          .bg(p.canvas)
          .child(renderFileInfo())
          .child(renderReviewControls())
      ))
      .when(!markdownActive && Boolean(this.viewerNote), (el) => el.child(
        div().flex_none().px(12).py(6).border_b(1).border_color(p.signalRedLine).bg(p.signalRedSoft).text_size(11).text_color(p.signalRedInk).child(this.viewerNote)
      ))
      .child(
        markdownActive
          ? renderMarkdownViewer({
              id: `changes-md-view::${currentMdFileId}::${this.viewerMarkdownLoadedToken || "0"}`,
              scrollId: `changes-md-scroll::${currentMdFileId}::${this.viewerMarkdownLoadedToken || "0"}`,
              prepared: this.viewerMarkdownPrepared,
              filePath: openFilePath,
              loading: this.viewerMarkdownLoading,
              error: this.viewerMarkdownError,
              noticeBanner: this.viewerMarkdownNotice,
              emptyText: this.viewerMarkdownNotice
                ? `${this.viewerMarkdownNotice} (Empty Markdown file)`
                : "Empty Markdown file",
              monoFont: mono,
              t,
              onRelativeLink: (href, linkCx) => {
                const targetRel = resolveRelativeMarkdownPath(openFilePath, href);
                if (!targetRel) return;
                const normTarget = targetRel.replace(/^\/+/, "");
                const targetFile = files.find((f) => {
                  if (!f || f.serviceId !== openFile?.serviceId) return false;
                  const fp = String(f.path || "").replace(/\\/g, "/").replace(/^\/+/, "");
                  return fp === normTarget;
                });
                if (targetFile) {
                  this.openViewerFile(targetFile, diff, ctx, linkCx || cx);
                }
              },
            })
          : (() => {
              const visibleRowEls = [];
              if (diffSlice && diffRowLayout && this.rows.length > 0) {
                for (let i = diffSlice.start; i < diffSlice.end; i++) {
                  visibleRowEls.push(
                    this.diffRow(this.rows[i], i, t, p, dt, commentMap, openKey, wrapCols, diffRowLayout.heights[i], openFile, diffRowLayout, fonts.sans)
                  );
                }
              }
              return v_flex().id("changes-diff-viewport").flex_1().min_h(0).w_full()
                .on_mouse_down("right", (e, rightCx) => {
                  if (!openFile) return;
                  rightCx.stop_propagation();
                  const pt = e?.local_position || { x: 24, y: 48 };
                  const pos = computeContextMenuPosition({
                    x: pt.x,
                    y: pt.y + 36,
                    containerWidth: Number(this.viewerWidth) || 900,
                    containerHeight: (Number(this.diffViewportHeight) || 540) + 36,
                    menuWidth: 196,
                    menuHeight: 40,
                  });
                  this.viewerContextMenu = pos;
                  rightCx.notify();
                })
                .on_size_change((size, sizeCx) => {
                  const zoom = Math.max(0.25, Number(settings()?.zoom) || 1);
                  const w = Math.round((size?.width || 0) / zoom);
                  const h = Math.round((size?.height || 0) / zoom);
                  this.scheduleDiffResizeReflow(w, h, sizeCx);
                })
                .when(Boolean(diffRowLayout) && this.rows.length > 0, (el) =>
                  el.on_scroll_wheel((e, wheelCx) => {
                    const dx = Math.abs(e.delta?.x || 0);
                    const dy = Math.abs(e.delta?.y || 0);
                    const dlY = Number(e.delta_lines?.y || 0);
                    if (dlY !== 0 || (dy > 0 && dy >= dx && !e.modifiers?.shift)) {
                      const deltaPx = resolveDiffWheelDeltaPx(e.delta?.y || 0, dlY, REVIEW_ROW_HEIGHT);
                      if (deltaPx !== 0) {
                        this.scrollDiffByPx(deltaPx, diffRowLayout, wheelCx);
                        wheelCx.stop_propagation();
                      }
                    }
                  })
                )
                .child(
                  div().id("changes-diff-wrap").size_full().relative().overflow_hidden().font_family(mono).text_size(11.5)
                    .on_hover((hovered, hoverCx) => {
                      if (!hovered && this.hoveredDiffRowKey !== null) {
                        this.hoveredDiffRowKey = null;
                        hoverCx.notify();
                      }
                    })
                    .when(visibleRowEls.length > 0 && Boolean(diffSlice), (el) => el
                      .child(
                        v_flex()
                          .id("changes-diff-lines")
                          .w_full()
                          .absolute()
                          .top(diffSlice.topOffsetPx)
                          .left_0()
                          .right_0()
                          .children(visibleRowEls)
                      )
                    )
                    .when(Boolean(diffScrollbar?.visible), (el) => el
                      .child(
                        v_flex()
                          .id("changes-diff-scrollbar-track")
                          .absolute()
                          .top(4)
                          .bottom(4)
                          .right(2)
                          .w(10)
                          .items_center()
                          .cursor_pointer()
                          .on_mouse_down("left", (e, dragCx) => {
                            dragCx.stop_propagation();
                            const posY = Number(e?.position?.y);
                            const localY = Number.isFinite(e?.local_position?.y)
                              ? e.local_position.y
                              : (Number.isFinite(posY) && Number.isFinite(e?.bounds?.y) ? posY - e.bounds.y : 0);
                            const trackTopY = Number.isFinite(e?.bounds?.y)
                              ? e.bounds.y
                              : (Number.isFinite(posY) ? posY - localY : 0);
                            const hitThumb = localY >= diffScrollbar.thumbTop && localY <= (diffScrollbar.thumbTop + diffScrollbar.thumbHeight);
                            const grabOffsetY = hitThumb ? (localY - diffScrollbar.thumbTop) : (diffScrollbar.thumbHeight / 2);
                            this.diffScrollbarDrag = {
                              trackTopY,
                              trackHeight: diffScrollbar.trackHeight,
                              thumbHeight: diffScrollbar.thumbHeight,
                              maxScrollPx: diffScrollbar.maxScrollPx,
                              grabOffsetY,
                            };
                            if (!hitThumb) {
                              this.diffScrollPx = resolveDiffScrollbarDragPx(
                                localY - grabOffsetY,
                                diffScrollbar.trackHeight,
                                diffScrollbar.thumbHeight,
                                diffScrollbar.maxScrollPx,
                              );
                              this.hoveredDiffRowKey = null;
                            }
                            dragCx.notify();
                          })
                          .child(div().w_full().h(diffScrollbar.thumbTop).flex_none())
                          .child(
                            div()
                              .id("changes-diff-scrollbar-thumb")
                              .w(6)
                              .h(diffScrollbar.thumbHeight)
                              .flex_none()
                              .rounded(RADIUS_XS)
                              .bg(this.diffScrollbarDrag ? p.inkSecondary : p.lineStrong)
                              .hover((s) => s.bg(p.inkSecondary))
                          )
                          .child(div().w_full().flex_1().min_h(0))
                      )
                    )
                    .when(!openFile, (e) => e.child(
                      h_flex().absolute().inset_0().items_center().justify_center()
                        .child(div().text_size(12).text_color(p.inkMuted).child(
                          files.length === 0
                            ? "No changes in this session yet"
                            : "Select a file from the Changes panel to review its diff"
                        ))
                    ))
                    .when(Boolean(openFile) && this.viewerLoading && this.rows.length === 0, (e) => e.child(
                      div().absolute().top(12).left(14).text_size(11.5).text_color(p.inkMuted).child("Loading diff…")
                    ))
                );
            })()
      )
      .when(
        !markdownActive &&
        Boolean(this.activeComment && this.activeComment.fileKey === openKey) &&
        !this.rows.some((r) =>
          r &&
          r.number !== undefined &&
          r.number === this.activeComment.line &&
          (r.kind === "-" ? "old" : "new") === normalizeCommentSide(this.activeComment.side)
        ),
        (el) => el.child(this.renderCommentComposer(p, commentMap, openKey, fonts.sans))
      )
      .when(Boolean(this.reviewNavLoading && !this.reviewNavDisambig), (el) =>
        el.child(
          this.renderReviewNavLoadingIndicator(
            t,
            p,
            Math.max(240, Number(this._reviewContainerBounds?.width) || Number(this.viewerWidth) || 900),
            Math.max(200, Number(this._reviewContainerBounds?.height) || ((Number(this.diffViewportHeight) || 540) + 36)),
          )
        )
      )
      .when(Boolean(this.reviewNavNotice), (el) =>
        el.child(this.renderReviewNavToastBanner(p))
      )
      .when(Boolean(this.reviewNavDisambig), (el) =>
        el.child(
          this.renderReviewNavDisambigPopover(
            t,
            p,
            mono,
            Math.max(240, Number(this._reviewContainerBounds?.width) || Number(this.viewerWidth) || 900),
            Math.max(200, Number(this._reviewContainerBounds?.height) || ((Number(this.diffViewportHeight) || 540) + 36)),
          )
        )
      )
      .when(Boolean(this.viewerContextMenu), (el) =>
        el.child(
          div()
            .id("changes-context-menu-backdrop")
            .absolute()
            .top(0)
            .left(0)
            .size_full()
            .on_mouse_down("left", (_e, bgCx) => {
              bgCx.stop_propagation();
              this.viewerContextMenu = null;
              bgCx.notify();
            })
            .on_mouse_down("right", (_e, bgCx) => {
              bgCx.stop_propagation();
              this.viewerContextMenu = null;
              bgCx.notify();
            })
            .child(
              v_flex()
                .id("changes-context-menu")
                .absolute()
                .top(this.viewerContextMenu.top)
                .left(this.viewerContextMenu.left)
                .w(196)
                .p(4)
                .rounded(RADIUS_MD)
                .border_1()
                .border_color(p.lineStrong)
                .bg(p.surface)
                .shadow_lg()
                .child(
                  h_flex()
                    .id("changes-context-menu-blame")
                    .h(28)
                    .px(8)
                    .gap(8)
                    .rounded(RADIUS_SM)
                    .items_center()
                    .cursor_pointer()
                    .hover((s) => s.bg(p.recessed))
                    .on_mouse_down("left", (_e, mCx) => mCx.stop_propagation())
                    .on_click((_e, clickCx) => {
                      clickCx.stop_propagation();
                      this.toggleViewerBlame(openFile, diff, clickCx);
                    })
                    .child(
                      div()
                        .flex_1()
                        .text_size(11.5)
                        .text_color(p.inkPrimary)
                        .child(this.viewerBlameEnabled ? "Hide Git Blame" : "Show Git Blame")
                    )
                    .when(Boolean(this.viewerBlameEnabled), (cEl) =>
                      cEl.child(div().text_size(11).text_color(p.signalRedInk).child("✓"))
                    )
                )
            )
        )
      );
  }

  renderPanel(cx) {
    const visible = isChangesVisible();
    const nextContext = key();
    const loc = location();
    const { sessionTabId: curSessionTabId } = getActiveSpaceAndTab();
    const bus = safeShared("goddard.services", null);
    const busInfo = this.getMatchingBusInfo(bus, loc.cwd, curSessionTabId);
    const liveAgentSig = this.getLiveAgentActivitySig();
    const becameVisible = visible && !this.wasVisible;
    this.wasVisible = visible;

    if (nextContext !== this.context) {
      if (this.context && this.hasLoadedOnce && !this.error) {
        this.saveContextStateSnapshot(this.context);
      }
      if (this.loading) {
        this.refreshGen += 1;
        this.loading = false;
        this.refreshPhase = "";
      }
      const cached = this.contextStateCache?.get(nextContext) || null;
      if (cached) {
        this.restoreContextStateSnapshot(cached);
        const switchDecision = shouldRefreshReviewOnContextSwitch({
          hasCachedSnapshot: true,
          cachedDirty: Boolean(cached.dirty),
          prevAgentSig: cached.lastObservedAgentSig,
          nextAgentSig: liveAgentSig,
          busMatchesContext: busInfo.matches,
          prevBusSig: cached.lastConsumedBusSig,
          nextBusSig: busInfo.sig,
          force: false,
        });
        if (liveAgentSig) this.lastObservedAgentSig = liveAgentSig;
        if (switchDecision.shouldRefresh) {
          cached.dirty = false;
        }
        if (visible) {
          this.needsContextActivation = false;
          this.scheduleContextActivated(cx, {
            targetContext: nextContext,
            watchTargets: this.lastWatchTargets,
            message: this.message,
            shouldRefresh: switchDecision.shouldRefresh,
            refreshSignals: switchDecision.refreshSignals,
          });
        } else {
          this.needsContextActivation = true;
          if (switchDecision.shouldRefresh) {
            this.needsRefreshOnShow = true;
          }
        }
      } else if (visible) {
        this.needsContextActivation = false;
        this.needsRefreshOnShow = false;
        this.scheduleRenderRefresh(cx);
      } else {
        this.needsContextActivation = false;
        this.needsRefreshOnShow = true;
      }
    } else if (visible) {
      const showDecision = shouldRefreshReviewOnShow({
        hasLoadedOnce: this.hasLoadedOnce,
        hasError: Boolean(this.error),
        needsRefreshOnShow: this.needsRefreshOnShow,
        prevAgentSig: this.lastObservedAgentSig,
        nextAgentSig: liveAgentSig,
        busMatchesContext: busInfo.matches,
        prevBusSig: this.lastConsumedBusSig,
        nextBusSig: busInfo.sig,
      });
      if (liveAgentSig) this.lastObservedAgentSig = liveAgentSig;
      if (this.needsContextActivation) {
        this.needsContextActivation = false;
        this.needsRefreshOnShow = false;
        this.scheduleContextActivated(cx, {
          targetContext: nextContext,
          watchTargets: this.lastWatchTargets,
          message: this.message,
          shouldRefresh: showDecision.shouldRefresh,
          refreshSignals: showDecision.refreshSignals,
        });
      } else if (showDecision.shouldRefresh) {
        this.needsRefreshOnShow = false;
        if (showDecision.reason === "agent-activity") {
          this.scheduleRefresh(cx, 300, { refreshSignals: true });
        } else {
          this.scheduleRenderRefresh(cx, { refreshSignals: showDecision.refreshSignals });
        }
      }
    } else if (busInfo.matches && busInfo.sig && this.lastConsumedBusSig && busInfo.sig !== this.lastConsumedBusSig) {
      this.needsRefreshOnShow = true;
      const curCached = this.contextStateCache?.get(this.context);
      if (curCached) curCached.dirty = true;
    }

    // Zero per-frame allocations when the Changes sidebar panel is hidden.
    if (!visible) {
      return div().id("changes");
    }

    const allSpaces = spaces() || [];
    const allPanes = panes() || [];
    const curSpace = allSpaces.find((s) => s.active);
    const curTab = (curSpace?.tabs || []).find((t) => t.active);
    if (curSpace?.id && curTab?.id && allPanes.some((p) => p.tab === curTab.id && Boolean(p.terminal))) {
      const storedAgentTabs = readPlainObject(safeShared("goddard.spaceAgentTabs", {}));
      if (storedAgentTabs[curSpace.id] !== curTab.id) {
        this.scheduleAgentTabSync(cx);
      }
    }

    const ctx = this.getSessionContext();
    const activeDiff = readActiveDiff(ctx.spaceId);
    const revTab = findReviewTabInSpace(ctx.spaceId, allSpaces, allPanes);
    const diffSyncedFromViewer = Boolean(
      revTab &&
      activeDiff &&
      activeDiff.sourceTabId === ctx.sourceTabId &&
      activeDiff.openFileKey !== this.open
    );
    if (diffSyncedFromViewer) {
      this.scheduleSharedSync(cx);
    }

    const t = theme();
    const p = resolveEditorialPalette(t);
    const fonts = resolveEditorialFonts(settings?.());
    const addCount = this.files.reduce((n, f) => n + f.add, 0);
    const delCount = this.files.reduce((n, f) => n + f.del, 0);
    const dt = getDiffTheme(t);
    const { add, del } = dt;

    const flows = readFlows();
    const flow = ctx.sourceTabId ? (flows[ctx.sourceTabId] || {}) : {};
    const sessionReviews = this.getSessionReviews(ctx);

    const targetRepos = this.getTargetRepos();
    const commitEnabled = Boolean(this.message.trim() && targetRepos.length > 0 && !this.busy && !this.loading);
    const sendEnabled = Boolean(sessionReviews.length > 0 && !this.sendingReview);
    const agent = this.findActiveAgent();
    const agentName = agent ? (agent.title || agent.app || agent.address) : null;
    const highlightedOpenKey = (revTab && activeDiff && activeDiff.sourceTabId === ctx.sourceTabId)
      ? activeDiff.openFileKey
      : this.open;
    const reviewedFilesCount = this.files.reduce((n, f) => n + (this.isFileReviewed(f, flow) ? 1 : 0), 0);
    const allFilesReviewed = this.files.length > 0 && reviewedFilesCount === this.files.length;
    const compactPanel = (this.panelWidth || 420) < 380;

    const renderPanelHeaderBadges = () =>
      h_flex().flex_none().gap(7).items_center()
        .child(div().flex_none().font_family(fonts.sans).text_size(15).font_semibold().text_color(p.inkPrimary).child("Review"))
        .child(div().flex_none().px(6).py(1).rounded(RADIUS_XS).bg(p.recessed).border_1().border_color(p.line).font_family(fonts.mono).text_size(10).text_color(p.inkSecondary).child(compactPanel ? `${this.files.length}` : `${this.files.length} files`))
        .when(this.files.length > 0 && reviewedFilesCount > 0, (el) => el.child(
          div()
            .flex_none()
            .px(6)
            .py(1)
            .rounded(RADIUS_XS)
            .border_1()
            .border_color(allFilesReviewed ? p.instrumentGreenLine : p.line)
            .bg(allFilesReviewed ? p.instrumentGreenSoft : p.recessed)
            .font_family(fonts.mono)
            .text_size(10)
            .font_medium()
            .text_color(allFilesReviewed ? p.instrumentGreenInk : p.inkSecondary)
            .child(`${reviewedFilesCount}/${this.files.length} ✓`)
        ));

    return v_flex().id("changes").size_full().min_h(0).rounded(0).overflow_hidden().relative().bg(p.canvas).border_l(1).border_color(p.line).font_family(fonts.sans).text_color(p.inkPrimary).text_size(12.5).track_focus(this.handle)
      .on_size_change((size, cx) => {
        const w = Math.round(size?.width || 0);
        const prevW = this.panelWidth || 420;
        if (w > 0 && Math.abs(w - prevW) > 12) {
          const compactChanged = (prevW < 380) !== (w < 380);
          this.panelWidth = w;
          if (compactChanged) {
            cx.notify();
          }
        }
      })
      .on_key_down((e, cx) => {
        if (e.key === "escape") {
          if (this.worktreePickerOpen) {
            this.worktreePickerOpen = false;
            cx.stop_propagation();
            cx.notify();
            return;
          }
          if (this.typingCommit) {
            this.typingCommit = false;
            this.handle.focus();
            cx.stop_propagation();
            cx.notify();
            return;
          }
        }
      })
      // Compact unified header (no commit picker, no repo filter bar)
      .child(
        h_flex().h(44).flex_none().px(12).gap(8).items_center().bg(p.canvas).border_b(1).border_color(p.line)
          .child(renderPanelHeaderBadges())
          .child(div().flex_1())
          .child(div().flex_none().font_family(fonts.mono).text_size(10.5).text_color(add).child(`+${addCount}`))
          .child(div().flex_none().font_family(fonts.mono).text_size(10.5).text_color(del).child(`−${delCount}`))
      )

      // Contextual Git worktree isolation scope bar (rendered ONLY when linked worktrees exist)
      .when(this.workspaceWorktrees.length > 0 || this.workspaceIsDirectWorktree || this.activeSessionWorktrees.length > 0, (el) => {
        const activeWt = this.activeWorkspaceWorktree;
        const wtList = this.workspaceWorktrees || [];
        const sessionWts = this.activeSessionWorktrees || [];
        const extraSessionWts = sessionWts.filter(
          (w) => !activeWt || normCmpStr(w.root, this.isWindows) !== normCmpStr(activeWt.root, this.isWindows),
        );
        const totalActiveWts = (activeWt ? 1 : 0) + extraSessionWts.length;
        const mainName = normPathStr(this.workspaceWorktreeMainRoot || this.workspaceRoot || "").split("/").filter(Boolean).pop() || "main";
        const isIsolated = Boolean(activeWt) || extraSessionWts.length > 0;
        const multiServiceList = sessionWts.map((w) => `${w.name}${w.branch ? ` [${w.branch}]` : ""}: ${w.root}`).join("\n");
        const scopeTooltip = extraSessionWts.length > 0
          ? `Reviewing ${totalActiveWts} active worktrees across session services:\n${multiServiceList}`
          : activeWt
            ? `Reviewing linked worktree ${activeWt.root}. Main repo ${mainName} is isolated so edits from other agents will not mix into this review.`
            : `Reviewing main repository ${mainName}. ${wtList.length} linked ${wtList.length === 1 ? "worktree" : "worktrees"} detected.`;

        const singleWt = !this.workspaceIsDirectWorktree && wtList.length === 1 ? wtList[0] : null;
        const multiWt = !this.workspaceIsDirectWorktree && wtList.length > 1;
        const badgeLabel = isIsolated
          ? (totalActiveWts > 1 ? `Worktrees (${totalActiveWts})` : "Worktree")
          : "Main";

        return el.child(
          v_flex()
            .id("worktree-scope-bar")
            .flex_none()
            .border_b(1)
            .border_color(isIsolated ? p.signalRedLine : p.line)
            .bg(isIsolated ? p.signalRedSoft : p.canvas)
            .child(
              h_flex()
                .min_h(28)
                .px(10)
                .py(4)
                .gap(6)
                .items_center()
                .child(
                  div()
                    .flex_none()
                    .px(5)
                    .py(0.5)
                    .rounded(RADIUS_XS)
                    .border_1()
                    .border_color(isIsolated ? p.signalRedLine : p.line)
                    .bg(isIsolated ? p.surface : p.recessed)
                    .font_family(fonts.mono)
                    .text_size(9.5)
                    .font_semibold()
                    .text_color(isIsolated ? p.signalRedInk : p.inkSecondary)
                    .child(badgeLabel),
                )
                .child(
                  h_flex()
                    .flex_1()
                    .min_w(0)
                    .gap(6)
                    .items_center()
                    .tooltip(scopeTooltip)
                    .when(Boolean(activeWt), (row) =>
                      row
                        .child(div().truncate().text_size(10.5).font_medium().text_color(p.inkPrimary).child(activeWt.name))
                        .when(Boolean(activeWt.branch), (br) =>
                          br.child(div().truncate().font_family(fonts.mono).text_size(10).text_color(p.inkSecondary).child(activeWt.branch))
                        )
                        .when(extraSessionWts.length > 0, (ex) =>
                          ex.child(div().flex_none().font_family(fonts.mono).text_size(9.5).text_color(p.signalRedInk).child(`+${extraSessionWts.length}`))
                        )
                    )
                    .when(!activeWt && extraSessionWts.length > 0, (row) =>
                      row.child(div().truncate().text_size(10.5).font_medium().text_color(p.inkPrimary).child(extraSessionWts.map((w) => w.name).join(", ")))
                    )
                    .when(!activeWt && extraSessionWts.length === 0, (row) =>
                      row.child(div().truncate().text_size(10.5).text_color(p.inkSecondary).child(`Main repo (${mainName})`))
                    ),
                )
                .when(Boolean(singleWt), (row) => row.child(
                  div()
                    .id("worktree-toggle-btn")
                    .flex_none()
                    .px(7)
                    .py(2)
                    .rounded(RADIUS_SM)
                    .border_1()
                    .border_color(p.lineStrong)
                    .bg(p.surface)
                    .text_size(10)
                    .font_medium()
                    .text_color(p.inkPrimary)
                    .cursor_pointer()
                    .hover((s) => s.border_color(p.lineInk).bg(p.surface))
                    .tooltip(isIsolated ? `Switch review back to main repo (${mainName})` : `Isolate review to worktree ${singleWt.name}`)
                    .on_click((_e, cx) => this.selectWorkspaceWorktree(isIsolated ? WORKTREE_MAIN_OVERRIDE : singleWt.root, cx))
                    .child(isIsolated ? "Main repo" : `Use ${singleWt.name}`),
                ))
                .when(multiWt, (row) => row.child(
                  div()
                    .id("worktree-picker-btn")
                    .flex_none()
                    .px(7)
                    .py(2)
                    .rounded(RADIUS_SM)
                    .border_1()
                    .border_color(this.worktreePickerOpen ? p.lineInk : p.lineStrong)
                    .bg(p.surface)
                    .text_size(10)
                    .font_medium()
                    .text_color(this.worktreePickerOpen ? p.signalRedInk : p.inkPrimary)
                    .cursor_pointer()
                    .hover((s) => s.border_color(p.lineInk).bg(p.surface))
                    .tooltip("Choose which worktree (or main repo) this tab reviews")
                    .on_click((_e, cx) => {
                      this.worktreePickerOpen = !this.worktreePickerOpen;
                      cx.notify();
                    })
                    .child(this.worktreePickerOpen ? "Close" : `Switch (${wtList.length})`),
                )),
            )
            .when(multiWt && this.worktreePickerOpen, (box) => {
              const activeCmp = activeWt ? normCmpStr(activeWt.root, this.isWindows) : "";
              const wsMainCmpNow = normCmpStr(this.workspaceWorktreeMainRoot, this.isWindows);
              const isManualOverride = Boolean(
                activeWt?.mode === "manual" ||
                (!activeWt && Object.entries(readPlainObject(flow?.worktreeBindings)).some(
                  ([k, v]) => normCmpStr(k, this.isWindows) === wsMainCmpNow && v?.mode === "manual",
                )),
              );
              return box.child(
                v_flex()
                  .id("worktree-picker-list")
                  .px(8)
                  .pb(6)
                  .pt(3)
                  .gap(2)
                  .border_t(1)
                  .border_color(p.line)
                  .bg(p.canvas)
                  .children(
                    wtList.map((wt, idx) => {
                      const isSel = Boolean(activeCmp && normCmpStr(wt.root, this.isWindows) === activeCmp);
                      return h_flex()
                        .id(`worktree-opt-${idx}`)
                        .h(24)
                        .px(7)
                        .gap(6)
                        .items_center()
                        .rounded(RADIUS_SM)
                        .cursor_pointer()
                        .when(isSel, (r) => r.bg(p.recessed))
                        .hover((s) => s.bg(p.recessed))
                        .on_click((_e, cx) => this.selectWorkspaceWorktree(wt.root, cx))
                        .child(div().w(12).flex_none().text_size(10).text_color(isSel ? p.signalRedInk : p.inkMuted).child(isSel ? "✓" : ""))
                        .child(div().flex_1().min_w(0).truncate().text_size(11).font_medium().text_color(p.inkPrimary).child(wt.name))
                        .when(Boolean(wt.branch), (r) => r.child(
                          div().flex_none().max_w(130).truncate().font_family(fonts.mono).text_size(10).text_color(p.inkMuted).child(wt.branch),
                        ));
                    }),
                  )
                  .child(
                    h_flex()
                      .id("worktree-opt-main")
                      .h(24)
                      .px(7)
                      .gap(6)
                      .items_center()
                      .rounded(RADIUS_SM)
                      .cursor_pointer()
                      .when(!activeWt, (r) => r.bg(p.recessed))
                      .hover((s) => s.bg(p.recessed))
                      .on_click((_e, cx) => this.selectWorkspaceWorktree(WORKTREE_MAIN_OVERRIDE, cx))
                      .child(div().w(12).flex_none().text_size(10).text_color(!activeWt ? p.signalRedInk : p.inkMuted).child(!activeWt ? "✓" : ""))
                      .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(p.inkSecondary).child(`Main repo (${mainName})`)),
                  )
                  .when(isManualOverride, (listEl) => listEl.child(
                    h_flex()
                      .id("worktree-opt-auto")
                      .h(22)
                      .px(7)
                      .gap(6)
                      .items_center()
                      .rounded(RADIUS_SM)
                      .cursor_pointer()
                      .hover((s) => s.bg(p.recessed))
                      .on_click((_e, cx) => this.selectWorkspaceWorktree(null, cx))
                      .child(div().w(12).flex_none())
                      .child(div().flex_1().min_w(0).truncate().text_size(10).text_color(p.inkMuted).child("Reset to auto-detect")),
                  )),
              );
            }),
        );
      })

      // Pre-existing hidden files banner + toggle + baseline reset
      .when(this.hiddenPreExistingCount > 0 || this.showAllWorkingChanges, (el) => {
        const n = this.hiddenPreExistingCount;
        const label = this.showAllWorkingChanges
          ? (n > 0 ? `Showing all changes (${n} pre-existing)` : "Showing all changes")
          : `${n} ${n === 1 ? "file" : "files"} hidden as pre-existing`;
        return el.child(
          h_flex()
            .id("preexisting-baseline-bar")
            .min_h(28)
            .flex_none()
            .px(10)
            .py(4)
            .gap(6)
            .items_center()
            .border_b(1)
            .border_color(p.line)
            .bg(p.canvas)
            .child(
              div()
                .flex_1()
                .min_w(0)
                .truncate()
                .text_size(10.5)
                .text_color(this.showAllWorkingChanges ? p.inkPrimary : p.inkSecondary)
                .child(label),
            )
            .child(
              div()
                .id("toggle-preexisting-btn")
                .flex_none()
                .px(7)
                .py(2)
                .rounded(RADIUS_SM)
                .border_1()
                .border_color(this.showAllWorkingChanges ? p.signalRedLine : p.lineStrong)
                .bg(this.showAllWorkingChanges ? p.signalRedSoft : p.surface)
                .text_size(10)
                .font_medium()
                .text_color(this.showAllWorkingChanges ? p.signalRedInk : p.inkPrimary)
                .cursor_pointer()
                .hover((s) => s.border_color(p.lineInk))
                .tooltip(this.showAllWorkingChanges ? "Show only changes made during this session" : "Show all dirty working-tree files including pre-existing ones")
                .on_click((_e, cx) => this.toggleShowAllWorkingChanges(cx))
                .child(this.showAllWorkingChanges ? "Session only" : "Show all"),
            )
            .child(
              div()
                .id("reset-baseline-btn")
                .flex_none()
                .px(7)
                .py(2)
                .rounded(RADIUS_SM)
                .border_1()
                .border_color(p.lineStrong)
                .bg(p.surface)
                .text_size(10)
                .text_color(p.inkSecondary)
                .cursor_pointer()
                .hover((s) => s.border_color(p.lineInk).text_color(p.inkPrimary))
                .tooltip("Clear pre-existing baseline snapshot so all current working changes belong to this session")
                .on_click((_e, cx) => this.resetSessionBaseline(cx))
                .child("Reset baseline"),
            ),
        );
      })

      // Unified changed files list across all session-touched repositories
      .child(v_flex().id("changes-list").flex_1().min_h(0).overflow_y_scrollbar().p(5).gap(1).children(this.files.map((f) => {
        const parts = f.path.split("/"), name = parts.pop();
        const isReviewed = this.isFileReviewed(f, flow);
        const isOpen = highlightedOpenKey === f.key;
        const fileIcon = resolveDiffFileIcon(f.path, t);
        return h_flex().id(`change-${f.key}`).h(28).flex_none().px(7).gap(6).items_center().rounded(RADIUS_SM).cursor_pointer()
          .when(isOpen, (e) => e.bg(p.recessed))
          .hover((s) => s.bg(p.recessed))
          .on_click((_e, cx) => this.pick(f.key, cx))
          .child(
            h_flex()
              .id(`file-check-${f.key}`)
              .w(16)
              .h(16)
              .flex_none()
              .items_center()
              .justify_center()
              .rounded(RADIUS_XS)
              .border_1()
              .cursor_pointer()
              .tooltip(isReviewed ? "Mark file as unreviewed" : "Mark file as reviewed")
              .when(isReviewed, (cb) => cb.bg(p.instrumentGreen).border_color(p.instrumentGreen).text_color(p.accentForeground))
              .when(!isReviewed, (cb) => cb.bg(p.surface).border_color(p.lineStrong).hover((s) => s.border_color(p.instrumentGreen)))
              .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
              .on_click((_e, cx) => {
                cx.stop_propagation();
                this.toggleFileReviewed(f, cx);
              })
              .child(div().text_size(9.5).font_semibold().child(isReviewed ? "✓" : ""))
          )
          .child(div().w(12).font_family(fonts.mono).text_size(10.5).font_semibold().text_color(f.status === "A" ? p.instrumentGreenInk : f.status === "D" || f.status === "U" ? p.signalRedInk : p.inkPrimary).child(f.status))
          .when(this.services.length > 1, (e) => e.child(
            div().flex_none().px(4).py(0.5).rounded(RADIUS_XS).bg(p.recessed).border_1().border_color(p.line).font_family(fonts.mono).text_size(9.5).text_color(p.inkSecondary).child(f.serviceName)
          ))
          .child(svg(fileIcon.path).size(13).flex_none().text_color(fileIcon.color))
          .child(
            h_flex().flex_1().min_w(0).text_size(12)
              .child(div().text_color(p.inkMuted).truncate().child(parts.length ? parts.join("/") + "/" : ""))
              .child(div().max_w(260).min_w(0).truncate().text_color(isReviewed ? p.inkMuted : p.inkPrimary).child(name))
          )
          .when(f.add > 0, (e) => e.child(div().font_family(fonts.mono).text_size(10.5).text_color(isReviewed ? p.inkMuted : add).child(`+${f.add}`)))
          .when(f.del > 0, (e) => e.child(div().font_family(fonts.mono).text_size(10.5).text_color(isReviewed ? p.inkMuted : del).child(`−${f.del}`)));
      })).when(!this.files.length, (e) => e.child(
        v_flex().p(8).gap(8).items_start()
          .child(
            div().text_size(11.5).text_color(this.error ? p.signalRedInk : p.inkMuted).child(
              this.error || (this.loading ? "Loading changes…" : !this.workspaceRoot ? "No folder" : "No changes in this session yet")
            )
          )
          .when(Boolean(this.error) && !this.loading, (box) => box.child(
            div()
              .id("changes-retry-btn")
              .px(8)
              .py(3)
              .rounded(RADIUS_SM)
              .border_1()
              .border_color(p.lineStrong)
              .bg(p.surface)
              .text_size(11)
              .font_medium()
              .text_color(p.inkPrimary)
              .cursor_pointer()
              .hover((s) => s.border_color(p.lineInk).bg(p.surface))
              .on_click((_ev, retryCx) => {
                this.error = null;
                this.candidateCacheMap?.clear();
                this.refresh(retryCx, { force: true });
                retryCx.notify();
              })
              .child("Retry")
          ))
      )))

      .when(this.limited, (el) => el.child(div().px(10).py(4).text_size(10.5).text_color(p.inkMuted).child("Showing the first 1,000 changed files")))
      .when(Boolean(this.panelNote), (e) => e.child(div().px(10).py(4).text_size(10.5).text_color(p.signalRedInk).child(this.panelNote)))

      // Bottom switcher bar (Review | Commit) — underline tabs with 2px Signal Red active rule
      .child(
        h_flex().flex_none().h(32).px(10).gap(12).items_center().border_t(1).border_color(p.line).bg(p.canvas)
          .child(
            h_flex().id("tab-review").h_full().px(2).gap(5).items_center().border_b(2)
              .border_color(this.bottomTab === "review" ? p.signalRed : p.canvas)
              .text_size(11.5).cursor_pointer()
              .when(this.bottomTab === "review", (e) => e.font_semibold().text_color(p.inkPrimary), (e) => e.font_medium().text_color(p.inkSecondary).hover((s) => s.text_color(p.inkPrimary)))
              .on_click((_e, cx) => { this.bottomTab = "review"; cx.notify(); })
              .child(svg("mods/changes-review/icons/comment.svg").size(11).text_color(this.bottomTab === "review" ? p.inkPrimary : p.inkMuted))
              .child(div().child("Review"))
              .when(sessionReviews.length > 0, (el) => el.child(
                div().px(4).py(0.5).rounded(RADIUS_XS).bg(p.recessed).border_1().border_color(p.line).font_family(fonts.mono).text_color(p.inkSecondary).text_size(9.5).child(String(sessionReviews.length))
              ))
          )
          .child(
            h_flex().id("tab-commit").h_full().px(2).gap(5).items_center().border_b(2)
              .border_color(this.bottomTab === "commit" ? p.signalRed : p.canvas)
              .text_size(11.5).cursor_pointer()
              .when(this.bottomTab === "commit", (e) => e.font_semibold().text_color(p.inkPrimary), (e) => e.font_medium().text_color(p.inkSecondary).hover((s) => s.text_color(p.inkPrimary)))
              .on_click((_e, cx) => { this.bottomTab = "commit"; cx.notify(); })
              .child(svg("mods/changes-review/icons/git-commit.svg").size(11).text_color(this.bottomTab === "commit" ? p.inkPrimary : p.inkMuted))
              .child(div().child("Commit"))
          )
      )

      // Commit section (strictly targets visible dirty working-tree files)
      .when(this.bottomTab === "commit", (el) => el.child(
        targetRepos.length > 0 || this.files.length === 0
          ? h_flex().flex_none().p(8).gap(6).items_center().border_t(1).border_color(p.line).bg(p.canvas)
              .child(
                div().id("commit-message").flex_1().min_w(0).h(30).px(8).flex().items_center().rounded(RADIUS_SM).border_1().border_color(this.typingCommit ? p.lineInk : p.lineStrong).bg(p.surface).cursor_text().on_mouse_down("left", (_e, cx) => cx.stop_propagation())
                  .child(Input.new(this.input).h_full().text_size(12).text_color(p.inkPrimary))
              )
              .child(
                div().id("commit").h(30).px(12).flex().items_center().rounded(RADIUS_SM)
                  .border_1()
                  .border_color(commitEnabled ? p.signalRed : p.line)
                  .bg(commitEnabled ? p.signalRed : p.recessed)
                  .text_color(commitEnabled ? p.accentForeground : p.inkMuted)
                  .text_size(11.5)
                  .font_semibold()
                  .when(commitEnabled, (e) => e.cursor_pointer().hover((s) => s.opacity(0.92)))
                  .on_click((_e, cx) => this.commit(cx))
                  .child(this.busy ? "Committing…" : targetRepos.length > 1 ? `Commit (${targetRepos.length} repos)` : "Commit")
              )
          : h_flex().flex_none().px(10).py(8).gap(6).items_center().border_t(1).border_color(p.line).bg(p.canvas)
              .child(svg("mods/changes-review/icons/git-commit.svg").size(12).flex_none().text_color(p.inkMuted))
              .child(div().flex_1().min_w(0).text_size(11).text_color(p.inkMuted).child("All session changes are already committed (no uncommitted working-tree files)."))
      ))

      // Review section (scrollable list of side-aware notes + send to agent)
      .when(this.bottomTab === "review", (el) => el.child(
        v_flex().flex_none().p(8).gap(6).border_t(1).border_color(p.line).bg(p.canvas)
          .when(sessionReviews.length === 0, (h) => h.child(
            div().py(5).px(4).text_size(11).text_color(p.inkMuted).child("Click any changed file to review its diff in a tab.")
          ))
          .when(sessionReviews.length > 0, (l) => l.child(
            div().w_full().h(Math.min(116, Math.max(26, sessionReviews.length * 29 - 3))).flex_none().relative()
              .child(
                v_flex().id("reviews-list").size_full().overflow_y_scroll().when(sessionReviews.length > 4, (e) => e.pr(10)).gap(3).children(
                  sessionReviews.map((r) => {
                    const fileName = (r.displayPath || r.file).split("/").pop();
                    const firstLine = String(r.text || "").split(/\r?\n/)[0];
                    const servicePrefix = this.services.length > 1 && r.serviceName ? `[${r.serviceName}] ` : "";
                    const noteSide = normalizeCommentSide(r.side);
                    const sideTag = noteSide === "old" ? " (-)" : "";
                    return h_flex().id(`review-${r.fileKey || r.file}-${noteSide}-${r.line}`).h(26).flex_none().px(7).gap(6).items_center().rounded(RADIUS_SM).bg(p.surface).border_1().border_color(p.line).cursor_pointer()
                      .hover((s) => s.bg(p.recessed))
                      .on_click((_e, cx) => this.jumpToComment(r, cx))
                      .child(svg("mods/changes-review/icons/comment.svg").size(11).text_color(p.signalRedInk))
                      .child(div().font_family(fonts.mono).text_size(10.5).text_color(p.inkSecondary).child(`${servicePrefix}${fileName}:${r.line}${sideTag}`))
                      .child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(p.inkPrimary).child(firstLine))
                      .child(
                        div().p(3).rounded(RADIUS_XS).cursor_pointer().hover((s) => s.bg(p.signalRedSoft))
                          .on_click((_e, cx) => {
                            cx.stop_propagation();
                            this.removeComment(r.fileKey || r.file, r.line, noteSide, cx);
                          })
                          .child(svg("mods/changes-review/icons/trash.svg").size(10).text_color(p.inkMuted))
                      );
                  })
                )
              )
              .when(sessionReviews.length > 4, (e) => e.child(
                Scrollbar.vertical("reviews-list").mode("always").absolute().top_0().bottom_0().right_0().w(6)
              ))
          ))
          .child(
            h_flex().pt(2).gap(8).items_center().justify_between()
              .child(
                h_flex().gap(4).items_center().text_size(10.5).text_color(p.inkMuted)
                  .child(svg("mods/changes-review/icons/bot.svg").size(11).text_color(p.inkMuted))
                  .child(div().child(agentName || "No agent active"))
              )
              .child(
                h_flex().gap(6).items_center()
                  .when(sessionReviews.length > 0, (el) => el.child(
                    div().px(6).py(2).rounded(RADIUS_SM).text_size(10.5).text_color(p.inkSecondary).cursor_pointer()
                      .hover((s) => s.bg(p.signalRedSoft).text_color(p.signalRedInk))
                      .on_click((_e, cx) => this.clearComments(cx))
                      .child("Clear all")
                  ))
                  .child(
                    h_flex().id("send-review-btn").h(28).px(11).gap(5).items_center().rounded(RADIUS_SM)
                      .border_1()
                      .border_color(sendEnabled ? p.signalRed : p.line)
                      .bg(sendEnabled ? p.signalRed : p.recessed)
                      .text_color(sendEnabled ? p.accentForeground : p.inkMuted)
                      .text_size(11.5)
                      .font_semibold()
                      .when(sendEnabled, (b) => b.cursor_pointer().hover((s) => s.opacity(0.92)).on_click((_e, cx) => this.sendReview(cx)))
                      .child(svg("mods/changes-review/icons/send.svg").size(11).text_color(sendEnabled ? p.accentForeground : p.inkMuted))
                      .child(div().child(this.sendingReview ? "Sending…" : "Send to agent"))
                  )
              )
          )
      ));
  }
}
