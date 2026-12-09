import { View, div, svg } from "gpui-kit";
import {
  v_flex, h_flex, InputState, TextareaState, Textarea, Scrollbar, ScrollHandle,
} from "gpui-base";
import {
  spaces, panes, focused, agents, terminals, exec,
  theme, settings, notify, hc, run, layout, props, shared, setShared, window,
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
  READ_GIT_FLAGS,
  MAX_CONTEXT_SOURCE_BYTES,
  normalizeGitPath,
  basenamePath,
  dirnamePath,
  isPrPanelVisible,
  resolveSessionAgentTabId,
  resolveWorkspaceFolder,
  resolveWorkspaceCandidates,
  parseForEachRefOutput,
  inferPrBaseBranch,
  pickDefaultPrBranch,
  buildBranchDropdownItems,
  parseNameStatusZ,
  parseNumstatZ,
  mergePrDiffFiles,
  summarizePrDiffStats,
  parseUnifiedDiffLines,
  diffRows,
  annotateDiffGaps,
  expandDiffGapInRows,
  buildVariableRowLayout,
  computeVariableWindowSlice,
  computeDiffScrollOffsetForRow,
  computeDiffScrollbarMetrics,
  resolveDiffWheelDeltaPx,
  buildPrPairKey,
  reconcilePrReviewedFiles,
  applyPrFileReviewToggle,
  pickNextUnreviewedPrFile,
  countPrReviewedFiles,
  buildPrCommentKey,
  upsertPrNote,
  removePrNote,
  getPrNotesForFile,
  formatPrReviewMarkdown,
  computePrViewerLoadedKey,
  formatPrReviewTabTitle,
  resolvePrMarkdownSourceSpec,
  findActiveAgentFromList,
  resolvePrFileIconSpec,
} from "./pr-logic.js";
import { computeWrapColumns, wrapStyledSpans, wrapPlainText } from "./code-wrap.js";
import { getDiffSyntaxPalette, diffSyntaxTokenColor, expandCodeTabs } from "./code-syntax.js";
import { isMarkdownFile } from "./markdown-view-logic.js";
import {
  createMarkdownRenderCache,
  renderMarkdownToggleButton,
  renderMarkdownViewer,
} from "./markdown-view.js";
import { renderDropdownTrigger, renderDropdownPopover } from "./dropdown.js";
import { createModLogger, renderErrorFallbackCard } from "./diagnostics.js";
import {
  BLAME_GUTTER_WIDTH,
  BLAME_EXEC_TIMEOUT_MS,
  buildGitBlameArgs,
  parseGitBlamePorcelain,
  formatBlameGutterEntry,
  computeContextMenuPosition,
  createBlameCache,
} from "./git-blame-logic.js";

const ACTIVE_DIFF_KEY = "pr-review.activeDiff";
const SELECTION_KEY = "pr-review.selection";
const REVIEWED_KEY = "pr-review.reviewed";
const NOTES_KEY = "pr-review.notes";
const AGENT_TABS_KEY = "foundry.spaceAgentTabs";
const FLOWS_KEY = "foundry.flows";

const DEFAULT_GIT_TIMEOUT_MS = 10000;
const FETCH_GIT_TIMEOUT_MS = 30000;

const ICON_PR = "mods/pr-review/icons/pr.svg";
const ICON_BRANCH = "mods/pr-review/icons/git-branch.svg";
const ICON_COMPARE = "mods/pr-review/icons/git-compare.svg";
const ICON_CHEVRON = "mods/pr-review/icons/chevron-down.svg";
const ICON_COMMENT = "mods/pr-review/icons/comment.svg";
const ICON_SEND = "mods/pr-review/icons/send.svg";
const ICON_TRASH = "mods/pr-review/icons/trash.svg";

const logger = createModLogger("pr-review");

// --- Shared Bus Helpers ---

function safeReadObj(key) {
  try {
    const val = shared(key);
    return val && typeof val === "object" && !Array.isArray(val) ? val : {};
  } catch {
    return {};
  }
}

function readActiveDiff(spaceId) {
  if (!spaceId) return null;
  const map = safeReadObj(ACTIVE_DIFF_KEY);
  return map[spaceId] || null;
}

function writeActiveDiff(spaceId, state) {
  if (!spaceId) return;
  const map = safeReadObj(ACTIVE_DIFF_KEY);
  setShared(ACTIVE_DIFF_KEY, { ...map, [spaceId]: state });
}

function readSelection(spaceId) {
  if (!spaceId) return null;
  const map = safeReadObj(SELECTION_KEY);
  return map[spaceId] || null;
}

function writeSelection(spaceId, sel) {
  if (!spaceId) return;
  const map = safeReadObj(SELECTION_KEY);
  setShared(SELECTION_KEY, { ...map, [spaceId]: sel });
}

function readReviewedMap(pairKey) {
  if (!pairKey) return {};
  const map = safeReadObj(REVIEWED_KEY);
  const entry = map[pairKey];
  return entry && typeof entry === "object" ? entry : {};
}

function writeReviewedMap(pairKey, reviewed) {
  if (!pairKey) return;
  const map = safeReadObj(REVIEWED_KEY);
  setShared(REVIEWED_KEY, { ...map, [pairKey]: reviewed });
}

function readNotesList(pairKey) {
  if (!pairKey) return [];
  const map = safeReadObj(NOTES_KEY);
  return Array.isArray(map[pairKey]) ? map[pairKey] : [];
}

function writeNotesList(pairKey, notes) {
  if (!pairKey) return;
  const map = safeReadObj(NOTES_KEY);
  setShared(NOTES_KEY, { ...map, [pairKey]: notes });
}

// --- Color & Theme Helpers ---

function resolveThemeColorKey(colorKey, p) {
  const map = {
    accent: p.signalRedInk,
    yellow: p.inkSecondary,
    cyan: p.inkSecondary,
    green: p.instrumentGreenInk,
    red: p.signalRedInk,
    magenta: p.inkSecondary,
    muted: p.inkMuted,
  };
  return map[colorKey] || p.inkSecondary;
}

function statusBadgeColor(status, p) {
  if (status === "A") return p.instrumentGreenInk;
  if (status === "D") return p.signalRedInk;
  if (status === "R" || status === "C") return p.inkSecondary;
  return p.inkPrimary;
}

// --- Bounded Git Execution ---

function runGit(args, { cwd, on, timeoutMs = DEFAULT_GIT_TIMEOUT_MS, readOnly = true, cx = null } = {}) {
  const fullArgs = readOnly ? [...READ_GIT_FLAGS, ...args] : args;
  const opts = { cwd, timeout: timeoutMs };
  if (on) opts.on = on;

  let settled = false;
  let timerHandle = null;
  const clearTimer = () => {
    if (!timerHandle) return;
    if (typeof timerHandle.cancel === "function") {
      try { timerHandle.cancel(); } catch {}
    } else if (typeof clearTimeout === "function") {
      try { clearTimeout(timerHandle); } catch {}
    }
    timerHandle = null;
  };

  return new Promise((resolve) => {
    const finish = (res) => {
      if (settled) return;
      settled = true;
      clearTimer();
      resolve(res);
    };

    if (cx?.timer?.after) {
      timerHandle = cx.timer.after(timeoutMs, () => {
        finish({ code: 124, stdout: "", stderr: `git timed out after ${timeoutMs}ms` });
      });
    } else if (typeof setTimeout === "function") {
      timerHandle = setTimeout(() => {
        finish({ code: 124, stdout: "", stderr: `git timed out after ${timeoutMs}ms` });
      }, timeoutMs);
    }

    exec("git", fullArgs, opts).then(
      (res) => finish(res || { code: 1, stdout: "", stderr: "empty git result" }),
      (err) => finish({ code: 1, stdout: "", stderr: String(err?.message || err) })
    );
  });
}

function findPrReviewTabInSpace(spaceId, allSpaces, allPanes) {
  const sp = (allSpaces || []).find((s) => s?.id === spaceId);
  if (!sp || !Array.isArray(sp.tabs)) return null;
  const tabIds = new Set(sp.tabs.map((t) => t?.id).filter(Boolean));
  const pane = (allPanes || []).find((p) => p?.mod === "pr-review" && tabIds.has(p.tab));
  return pane ? pane.tab : null;
}

// --- Main Dual-Mode View ---

export default class PrReview extends View {
  init(initProps, cx) {
    const p = initProps ?? props() ?? {};
    this.viewerProps = p || null;
    this.isViewer = p?.role === "viewer";

    // Panel state
    this.contextKey = "";
    this.repoRoot = "";
    this.repoName = "";
    this.on = null;
    this.currentBranch = "";
    this.originHeadRef = "";
    this.branches = [];
    this.prRef = "";
    this.baseRef = "";
    this.mergeBase = "";
    this.prHash = "";
    this.commitCount = 0;
    this.files = [];
    this.loading = false;
    this.fetching = false;
    this.error = "";
    this.notGitRepo = false;
    this.refreshGen = 0;
    this.panelWidth = 420;
    this.filesScroll = ScrollHandle.new();
    this.notesScroll = ScrollHandle.new();

    // Dropdown state (zero allocations when closed)
    this.openDropdown = null; // "pr" | "base" | null
    this.dropdownSearchQuery = "";
    this.dropdownSearchInput = InputState.new({ placeholder: "Filter branches…" });
    this.dropdownScroll = ScrollHandle.new();

    // Viewer state
    this.viewerLoadedKey = "";
    this.viewerScheduledKey = "";
    this.viewerLoadGen = 0;
    this.viewerRows = [];
    this.viewerLoading = false;
    this.viewerError = "";
    this.viewerBinary = false;
    this.viewerWidth = 900;
    this.viewerViewportH = 540;
    this.diffScrollPx = 0;
    this.wrapCache = new WeakMap();
    this.sourceLinesCache = new Map();
    this.sourceLinesFetching = false;

    // Markdown rendered preview state
    this.viewerMarkdownRendered = false;
    this.viewerMarkdownFileId = "";
    this.viewerMarkdownLoading = false;
    this.viewerMarkdownError = "";
    this.viewerMarkdownRaw = "";
    this.viewerMarkdownNotice = "";
    this.viewerMarkdownLoadGen = 0;
    this.markdownRenderCache = createMarkdownRenderCache(16);

    // Git blame & right-click context menu state
    this.viewerBlameEnabled = false;
    this.viewerBlameLoading = false;
    this.viewerBlameMap = null;
    this.viewerBlameKey = "";
    this.viewerBlameGen = 0;
    this.viewerBlameCache = createBlameCache(16);
    this.viewerContextMenu = null;

    // Inline comment composer state
    this.activeComment = null; // { file, line, side, snippet, existingKey }
    this.commentInput = TextareaState.new({ placeholder: "Add PR review note… (Ctrl+Enter to save)", rows: 3 });
    if (typeof this.commentInput.set_soft_wrap === "function") {
      this.commentInput.set_soft_wrap(true);
    }
    this.sendingReview = false;

    // Timers / Tasks
    this.pendingRefreshTask = null;
    this.pendingViewerLoadTask = null;
    this.pendingResizeTask = null;
    this.pendingAgentTabTask = null;
    this.pendingFocusTask = null;
    this._closed = false;

    // Subscribe to dropdown search input changes
    if (this.dropdownSearchInput && typeof this.dropdownSearchInput.on === "function") {
      this.dropdownSearchInput.on("change", (_e, changeCx) => {
        this.dropdownSearchQuery = String(this.dropdownSearchInput.value() ?? "");
        changeCx.notify();
      });
    }
  }

  close() {
    this._closed = true;
    this.refreshGen += 1;
    this.viewerLoadGen += 1;
    this.viewerMarkdownLoadGen += 1;
    for (const key of [
      "pendingRefreshTask",
      "pendingViewerLoadTask",
      "pendingResizeTask",
      "pendingAgentTabTask",
      "pendingFocusTask",
    ]) {
      if (this[key] && typeof this[key].cancel === "function") {
        try { this[key].cancel(); } catch {}
      }
      this[key] = null;
    }
    this.markdownRenderCache.clear();
    this.sourceLinesCache.clear();
  }

  getActiveSpace() {
    const allSpaces = spaces() || [];
    const p = props() || {};
    if (this.isViewer && p.spaceId) {
      const match = allSpaces.find((s) => s?.id === p.spaceId);
      if (match) return match;
    }
    const foc = focused();
    if (foc?.space) {
      const match = allSpaces.find((s) => s?.id === foc.space);
      if (match) return match;
    }
    return allSpaces.find((s) => s?.active) || allSpaces[0] || null;
  }

  getSessionContext() {
    const sp = this.getActiveSpace();
    const allPanes = panes() || [];
    const agentTabs = safeReadObj(AGENT_TABS_KEY);
    const p = props() || {};
    const foc = focused();
    const focusedPaneId = foc?.pane || "";
    const spaceId = (this.isViewer && p.spaceId) || sp?.id || "";
    const sourceTabId = (this.isViewer && p.sourceTabId) || resolveSessionAgentTabId(sp, allPanes, agentTabs);
    const workspaceCandidates = resolveWorkspaceCandidates(sp, allPanes, agentTabs, focusedPaneId);
    const workspaceFolder = workspaceCandidates[0] || "";
    const on = sp?.on || null;
    return { space: sp, spaceId, sourceTabId, workspaceFolder, workspaceCandidates, on, allPanes };
  }

  scheduleAgentTabRecord(spaceId, tabId, cx) {
    if (!spaceId || !tabId) return;
    const current = safeReadObj(AGENT_TABS_KEY);
    if (current[spaceId] === tabId) return;
    if (this.pendingAgentTabTask) return;
    this.pendingAgentTabTask = cx.timer.after(0, (timerCx) => {
      this.pendingAgentTabTask = null;
      if (this._closed) return;
      const latest = safeReadObj(AGENT_TABS_KEY);
      if (latest[spaceId] !== tabId) {
        setShared(AGENT_TABS_KEY, { ...latest, [spaceId]: tabId });
        timerCx.notify();
      }
    });
  }

  // --- Panel Data Loading ---

  schedulePanelRefresh(cx, { force = false } = {}) {
    if (this.pendingRefreshTask && !force) return;
    if (this.pendingRefreshTask && typeof this.pendingRefreshTask.cancel === "function") {
      try { this.pendingRefreshTask.cancel(); } catch {}
    }
    this.pendingRefreshTask = cx.timer.after(0, (timerCx) => {
      this.pendingRefreshTask = null;
      if (this._closed) return;
      this.loadRepoAndBranches(timerCx, { force });
    });
  }

  loadRepoAndBranches(cx, { force = false } = {}) {
    const ctx = this.getSessionContext();
    const folder = ctx.workspaceFolder;
    const key = `${ctx.spaceId}|${folder}|${ctx.on || ""}`;
    if (!force && this.loading && key === this.contextKey) return;

    this.contextKey = key;
    this.on = ctx.on;
    this.loading = true;
    this.error = "";
    this.notGitRepo = false;
    const gen = ++this.refreshGen;
    cx.notify();

    const candidates = Array.isArray(ctx.workspaceCandidates) && ctx.workspaceCandidates.length > 0
      ? ctx.workspaceCandidates
      : (folder ? [folder] : []);

    if (candidates.length === 0) {
      this.loading = false;
      this.notGitRepo = true;
      this.repoRoot = "";
      this.repoName = "";
      this.branches = [];
      this.files = [];
      cx.notify();
      return;
    }

    cx.spawn(async (asyncCx) => {
      let resolvedRoot = "";
      for (const dir of candidates) {
        const topRes = await runGit(["rev-parse", "--show-toplevel"], { cwd: dir, on: ctx.on, cx: asyncCx });
        if (this._closed || gen !== this.refreshGen) return;
        if (topRes.code === 0 && topRes.stdout?.trim()) {
          resolvedRoot = normalizeGitPath(topRes.stdout.trim());
          break;
        }
      }

      if (!resolvedRoot) {
        this.loading = false;
        this.notGitRepo = true;
        this.repoRoot = "";
        this.repoName = "";
        this.branches = [];
        this.files = [];
        asyncCx.notify();
        return;
      }

      const repoRoot = resolvedRoot;
      const repoChanged = repoRoot !== this.repoRoot;
      this.repoRoot = repoRoot;
      this.repoName = basenamePath(repoRoot) || "repo";
      this.notGitRepo = false;

      const [headRes, originHeadRes, refsRes] = await Promise.all([
        runGit(["rev-parse", "--abbrev-ref", "HEAD"], { cwd: repoRoot, on: ctx.on }),
        runGit(["symbolic-ref", "--quiet", "refs/remotes/origin/HEAD"], { cwd: repoRoot, on: ctx.on }),
        runGit(
          [
            "for-each-ref",
            "--sort=-committerdate",
            "--format=%(refname:short)%09%(refname)%09%(objectname:short)%09%(committerdate:relative)%09%(subject)",
            "refs/heads",
            "refs/remotes",
          ],
          { cwd: repoRoot, on: ctx.on }
        ),
      ]);
      if (this._closed || gen !== this.refreshGen) return;

      this.currentBranch = headRes.code === 0 ? headRes.stdout.trim() : "";
      this.originHeadRef = originHeadRes.code === 0 ? originHeadRes.stdout.trim() : "";
      this.branches = refsRes.code === 0 ? parseForEachRefOutput(refsRes.stdout) : [];

      const branchSet = new Set(this.branches.map((b) => b.name));
      const saved = readSelection(ctx.spaceId);
      const savedMatchesRepo = saved && normalizeGitPath(saved.repoRoot) === repoRoot;

      if (repoChanged || !this.prRef || !branchSet.has(this.prRef)) {
        if (savedMatchesRepo && saved.prRef && branchSet.has(saved.prRef)) {
          this.prRef = saved.prRef;
        } else {
          const guessedBase = inferPrBaseBranch(this.branches, this.currentBranch, this.originHeadRef);
          this.prRef = pickDefaultPrBranch(this.branches, this.currentBranch, guessedBase);
        }
      }

      if (repoChanged || !this.baseRef || !branchSet.has(this.baseRef)) {
        if (savedMatchesRepo && saved.baseRef && branchSet.has(saved.baseRef)) {
          this.baseRef = saved.baseRef;
        } else {
          this.baseRef = inferPrBaseBranch(this.branches, this.prRef || this.currentBranch, this.originHeadRef);
        }
      }

      await this.loadPrComparisonAsync(asyncCx, gen, ctx.spaceId);
    });
  }

  async loadPrComparisonAsync(asyncCx, gen, spaceId) {
    if (!this.repoRoot || !this.prRef || !this.baseRef || this.prRef === this.baseRef) {
      this.mergeBase = "";
      this.prHash = "";
      this.commitCount = 0;
      this.files = [];
      this.loading = false;
      asyncCx.notify();
      return;
    }

    const [mbRes, prHashRes] = await Promise.all([
      runGit(["merge-base", this.baseRef, this.prRef], { cwd: this.repoRoot, on: this.on }),
      runGit(["rev-parse", this.prRef], { cwd: this.repoRoot, on: this.on }),
    ]);
    if (this._closed || gen !== this.refreshGen) return;

    if (mbRes.code !== 0 || !mbRes.stdout?.trim()) {
      this.error = `Could not find merge-base between ${this.baseRef} and ${this.prRef}.`;
      this.mergeBase = "";
      this.prHash = "";
      this.commitCount = 0;
      this.files = [];
      this.loading = false;
      asyncCx.notify();
      return;
    }

    const mergeBase = mbRes.stdout.trim();
    const prHash = prHashRes.code === 0 ? prHashRes.stdout.trim() : this.prRef;
    this.mergeBase = mergeBase;
    this.prHash = prHash;

    const [countRes, nsRes, numRes] = await Promise.all([
      runGit(["rev-list", "--count", `${mergeBase}..${this.prRef}`], { cwd: this.repoRoot, on: this.on }),
      runGit(["diff", "--name-status", "-z", "--no-renames", mergeBase, this.prRef], { cwd: this.repoRoot, on: this.on }),
      runGit(["diff", "--numstat", "-z", "--no-renames", mergeBase, this.prRef], { cwd: this.repoRoot, on: this.on }),
    ]);
    if (this._closed || gen !== this.refreshGen) return;

    this.commitCount = countRes.code === 0 ? (parseInt(countRes.stdout.trim(), 10) || 0) : 0;
    const ns = nsRes.code === 0 ? parseNameStatusZ(nsRes.stdout) : [];
    const num = numRes.code === 0 ? parseNumstatZ(numRes.stdout) : new Map();
    this.files = mergePrDiffFiles(ns, num, {
      mergeBase,
      prHash,
      baseRef: this.baseRef,
      prRef: this.prRef,
    });
    this.error = nsRes.code !== 0 ? (nsRes.stderr?.trim() || "Failed to compute PR diff") : "";
    this.loading = false;

    // Reconcile reviewed files against updated fingerprints
    const pairKey = buildPrPairKey(this.repoRoot, this.baseRef, this.prRef);
    const curReviewed = readReviewedMap(pairKey);
    const reconciled = reconcilePrReviewedFiles(curReviewed, this.files);
    if (reconciled.changed) {
      writeReviewedMap(pairKey, reconciled.reviewed);
    }

    // Persist selection for this Space
    if (spaceId) {
      writeSelection(spaceId, {
        repoRoot: this.repoRoot,
        baseRef: this.baseRef,
        prRef: this.prRef,
        ts: Date.now(),
      });
    }

    asyncCx.notify();
  }

  selectBranch(role, branchName, cx) {
    this.closeDropdown(cx);
    if (!branchName) return;
    const ctx = this.getSessionContext();

    if (role === "pr") {
      this.prRef = branchName;
      // If base is unset or matches the new PR branch, auto-infer a better base
      if (!this.baseRef || this.baseRef === branchName) {
        this.baseRef = inferPrBaseBranch(this.branches, branchName, this.originHeadRef);
      }
    } else {
      this.baseRef = branchName;
    }

    this.loading = true;
    this.error = "";
    const gen = ++this.refreshGen;
    cx.notify();

    cx.spawn(async (asyncCx) => {
      await this.loadPrComparisonAsync(asyncCx, gen, ctx.spaceId);
    });
  }

  swapBranches(cx) {
    if (!this.prRef || !this.baseRef) return;
    const prevPr = this.prRef;
    this.prRef = this.baseRef;
    this.baseRef = prevPr;
    const ctx = this.getSessionContext();
    this.loading = true;
    this.error = "";
    const gen = ++this.refreshGen;
    cx.notify();
    cx.spawn(async (asyncCx) => {
      await this.loadPrComparisonAsync(asyncCx, gen, ctx.spaceId);
    });
  }

  fetchRemotes(cx) {
    if (!this.repoRoot || this.fetching) return;
    this.fetching = true;
    this.error = "";
    cx.notify();

    const repoRoot = this.repoRoot;
    const on = this.on;
    cx.spawn(async (asyncCx) => {
      const res = await runGit(["fetch", "--prune"], {
        cwd: repoRoot,
        on,
        timeoutMs: FETCH_GIT_TIMEOUT_MS,
        readOnly: false,
      });
      if (this._closed) return;
      this.fetching = false;
      if (res.code !== 0) {
        const msg = (res.stderr || res.stdout || "git fetch failed").trim().slice(0, 180);
        notify({ title: "Fetch failed", body: msg, level: "error" });
        logger.warn("pr.fetchFailed", { msg });
      } else {
        notify({ title: "Fetched remote branches", level: "success" });
      }
      this.loadRepoAndBranches(asyncCx, { force: true });
    });
  }

  openDropdownMenu(role, cx) {
    if (this.openDropdown === role) {
      this.closeDropdown(cx);
      return;
    }
    this.openDropdown = role;
    this.dropdownSearchQuery = "";
    if (this.dropdownSearchInput && typeof this.dropdownSearchInput.set_value === "function") {
      try { this.dropdownSearchInput.set_value(""); } catch {}
    }
    if (this.branches.length === 0 && !this.loading) {
      this.loadRepoAndBranches(cx, { force: true });
    }
    cx.notify();
    this.pendingFocusTask = cx.timer.after(16, () => {
      this.pendingFocusTask = null;
      if (!this._closed && this.openDropdown && typeof this.dropdownSearchInput?.focus === "function") {
        try { this.dropdownSearchInput.focus(); } catch {}
      }
    });
  }

  closeDropdown(cx) {
    if (!this.openDropdown) return;
    this.openDropdown = null;
    this.dropdownSearchQuery = "";
    cx.notify();
  }

  // --- Opening / Reusing the Single #main PR Review Tab ---

  openPrViewerTab(file, cx, { focusLine = null, focusSide = "new", openCommentLine = null, openCommentSide = "new" } = {}) {
    if (!file || !file.path) return;
    const ctx = this.getSessionContext();
    if (!ctx.spaceId) return;

    if (ctx.sourceTabId) {
      const curAgentTabs = safeReadObj(AGENT_TABS_KEY);
      if (curAgentTabs[ctx.spaceId] !== ctx.sourceTabId) {
        setShared(AGENT_TABS_KEY, { ...curAgentTabs, [ctx.spaceId]: ctx.sourceTabId });
      }
    }

    const prev = readActiveDiff(ctx.spaceId);
    const nextSeq = (Number(prev?.requestSeq) || 0) + 1;
    const nextState = {
      spaceId: ctx.spaceId,
      sourceTabId: ctx.sourceTabId,
      repoRoot: this.repoRoot,
      repoName: this.repoName,
      on: this.on,
      baseRef: this.baseRef,
      prRef: this.prRef,
      mergeBase: this.mergeBase,
      prHash: this.prHash,
      openFileKey: file.path,
      openFile: file,
      files: this.files,
      expanded: false,
      requestSeq: nextSeq,
      focusLine,
      focusSide,
      openCommentLine,
      openCommentSide,
      ts: Date.now(),
    };
    writeActiveDiff(ctx.spaceId, nextState);

    const tabTitle = formatPrReviewTabTitle(file, this.prRef);
    const existingTabId = findPrReviewTabInSpace(ctx.spaceId, spaces(), panes());
    if (existingTabId) {
      run("tab.rename", { id: existingTabId, name: tabTitle });
      run("tab.select", { id: existingTabId });
    } else {
      run("tab.new", {
        space: ctx.spaceId,
        name: tabTitle,
        mod: "pr-review",
        props: {
          role: "viewer",
          spaceId: ctx.spaceId,
          sourceTabId: ctx.sourceTabId,
        },
      });
    }
  }

  // --- Viewer Diff Loading ---

  scheduleViewerLoad(diff, cx) {
    const desired = computePrViewerLoadedKey(diff);
    if (!desired) return;
    this.viewerScheduledKey = desired;
    if (this.pendingViewerLoadTask && typeof this.pendingViewerLoadTask.cancel === "function") {
      try { this.pendingViewerLoadTask.cancel(); } catch {}
    }
    this.pendingViewerLoadTask = cx.timer.after(0, (timerCx) => {
      this.pendingViewerLoadTask = null;
      if (this._closed) return;
      this.loadViewerDiffNow(diff, timerCx);
    });
  }

  loadViewerDiffNow(diff, cx) {
    if (!diff || !diff.openFile || !diff.repoRoot || !diff.mergeBase || !diff.prRef) {
      this.viewerRows = [];
      this.viewerLoading = false;
      this.viewerError = "";
      this.viewerLoadedKey = computePrViewerLoadedKey(diff);
      this.viewerScheduledKey = this.viewerLoadedKey;
      cx.notify();
      return;
    }

    const file = diff.openFile;
    const desiredKey = computePrViewerLoadedKey(diff);
    const prevFileKey = this.viewerLoadedKey.split("|")[1] || "";
    const fileChanged = prevFileKey !== file.path;

    this.viewerLoadedKey = desiredKey;
    this.viewerScheduledKey = desiredKey;
    this.viewerLoading = true;
    this.viewerError = "";
    this.viewerBinary = Boolean(file.binary);
    if (fileChanged) {
      this.diffScrollPx = 0;
      this.viewerMarkdownRendered = false;
      this.viewerMarkdownFileId = "";
      this.activeComment = null;
    }
    const gen = ++this.viewerLoadGen;
    cx.notify();

    if (file.binary) {
      this.viewerRows = [];
      this.viewerLoading = false;
      cx.notify();
      return;
    }

    cx.spawn(async (asyncCx) => {
      const ctxLines = diff.expanded ? "-U99999" : "-U3";
      const res = await runGit(
        ["diff", ctxLines, "--no-color", "--no-renames", diff.mergeBase, diff.prRef, "--", file.path],
        { cwd: diff.repoRoot, on: diff.on }
      );
      if (this._closed || gen !== this.viewerLoadGen) return;

      if (res.code !== 0) {
        this.viewerError = (res.stderr || "Failed to load diff").trim();
        this.viewerRows = [];
        this.viewerLoading = false;
        asyncCx.notify();
        return;
      }

      const rawLines = parseUnifiedDiffLines(res.stdout || "");
      let rows = diffRows(rawLines, file.path);
      if (!diff.expanded && file.status !== "D") {
        rows = annotateDiffGaps(rows, 0);
      }
      this.viewerRows = rows;
      this.viewerLoading = false;

      // Scroll to focusLine or open inline comment composer if requested
      if (Number.isFinite(Number(diff.focusLine)) && Number(diff.focusLine) > 0) {
        const targetLine = Number(diff.focusLine);
        const targetSide = diff.focusSide === "old" ? "old" : "new";
        const rowIdx = rows.findIndex((r) =>
          targetSide === "old" ? r.oldLine === targetLine : r.newLine === targetLine
        );
        if (rowIdx >= 0) {
          const layoutObj = this.computeViewerRowLayout(diff, this.getViewerWrapCols());
          this.diffScrollPx = computeDiffScrollOffsetForRow(layoutObj, rowIdx, this.viewerViewportH);
        }
      }

      if (Number.isFinite(Number(diff.openCommentLine)) && Number(diff.openCommentLine) > 0) {
        const cLine = Number(diff.openCommentLine);
        const cSide = diff.openCommentSide === "old" ? "old" : "new";
        const pairKey = buildPrPairKey(diff.repoRoot, diff.baseRef, diff.prRef);
        const notes = readNotesList(pairKey);
        const cKey = buildPrCommentKey(file.path, cLine, cSide);
        const existing = notes.find((n) => buildPrCommentKey(n.file, n.line, n.side) === cKey);
        this.openCommentComposer(file.path, cLine, cSide, existing?.snippet || "", existing?.text || "", asyncCx);
      }

      asyncCx.notify();
    });
  }

  expandGap(diff, gapId, cx) {
    if (!diff || !diff.openFile || this.sourceLinesFetching) return;
    const cacheKey = `${diff.repoRoot}|${diff.prHash || diff.prRef}|${diff.openFile.path}`;
    const cached = this.sourceLinesCache.get(cacheKey);
    if (cached) {
      this.viewerRows = expandDiffGapInRows(this.viewerRows, gapId, cached, diff.openFile.path);
      cx.notify();
      return;
    }

    this.sourceLinesFetching = true;
    cx.spawn(async (asyncCx) => {
      const res = await runGit(["show", `${diff.prRef}:${diff.openFile.path}`], {
        cwd: diff.repoRoot,
        on: diff.on,
      });
      this.sourceLinesFetching = false;
      if (this._closed) return;
      if (res.code !== 0 || typeof res.stdout !== "string") {
        notify({ title: "Could not expand context", level: "warning" });
        return;
      }
      if (res.stdout.length > MAX_CONTEXT_SOURCE_BYTES) {
        notify({ title: "File too large to expand inline", level: "warning" });
        return;
      }
      const lines = res.stdout.replace(/\r\n/g, "\n").split("\n");
      if (this.sourceLinesCache.size >= 12) {
        const firstKey = this.sourceLinesCache.keys().next().value;
        if (firstKey !== undefined) this.sourceLinesCache.delete(firstKey);
      }
      this.sourceLinesCache.set(cacheKey, lines);
      this.viewerRows = expandDiffGapInRows(this.viewerRows, gapId, lines, diff.openFile.path);
      asyncCx.notify();
    });
  }

  toggleMarkdownPreview(diff, cx) {
    const file = diff?.openFile;
    if (!file || !isMarkdownFile(file.path)) return;
    const fileId = `${file.path}|${diff.mergeBase}|${diff.prHash}`;

    if (this.viewerMarkdownRendered && this.viewerMarkdownFileId === fileId) {
      this.viewerMarkdownRendered = false;
      cx.notify();
      return;
    }

    this.viewerMarkdownRendered = true;
    this.viewerMarkdownFileId = fileId;
    this.viewerMarkdownLoading = true;
    this.viewerMarkdownError = "";
    this.viewerMarkdownRaw = "";
    this.activeComment = null;
    const gen = ++this.viewerMarkdownLoadGen;

    const spec = resolvePrMarkdownSourceSpec(file, diff.mergeBase, diff.prRef);
    this.viewerMarkdownNotice = spec.noticeBanner || "";
    cx.notify();

    if (!spec.available) {
      this.viewerMarkdownLoading = false;
      this.viewerMarkdownError = spec.reason || "Markdown preview unavailable";
      cx.notify();
      return;
    }

    cx.spawn(async (asyncCx) => {
      const res = await runGit(["show", spec.gitSpec], { cwd: diff.repoRoot, on: diff.on });
      if (this._closed || gen !== this.viewerMarkdownLoadGen) return;
      this.viewerMarkdownLoading = false;
      if (res.code !== 0) {
        this.viewerMarkdownError = (res.stderr || "Could not load Markdown content").trim();
      } else if ((res.stdout || "").includes("\0")) {
        this.viewerMarkdownError = "Binary file cannot be rendered as Markdown";
      } else {
        this.viewerMarkdownRaw = res.stdout || "";
      }
      asyncCx.notify();
    });
  }

  // --- Viewer Navigation & Approve ---

  stepViewerFile(diff, delta, cx) {
    const files = diff?.files || [];
    if (files.length < 2) return;
    const curIdx = files.findIndex((f) => f.path === diff.openFileKey);
    const nextIdx = curIdx < 0 ? 0 : (curIdx + delta + files.length) % files.length;
    const nextFile = files[nextIdx];
    this.switchViewerToFile(diff, nextFile, cx);
  }

  switchViewerToFile(diff, nextFile, cx) {
    if (!diff || !nextFile) return;
    const nextState = {
      ...diff,
      openFileKey: nextFile.path,
      openFile: nextFile,
      expanded: false,
      requestSeq: (Number(diff.requestSeq) || 0) + 1,
      focusLine: null,
      openCommentLine: null,
      ts: Date.now(),
    };
    writeActiveDiff(diff.spaceId, nextState);
    const tabId = findPrReviewTabInSpace(diff.spaceId, spaces(), panes());
    if (tabId) {
      run("tab.rename", { id: tabId, name: formatPrReviewTabTitle(nextFile, diff.prRef) });
    }
    this.loadViewerDiffNow(nextState, cx);
  }

  toggleFileReviewedInPanel(file, cx) {
    if (!file || !this.repoRoot || !this.baseRef || !this.prRef) return;
    const pairKey = buildPrPairKey(this.repoRoot, this.baseRef, this.prRef);
    const cur = readReviewedMap(pairKey);
    const nextReviewed = !cur[file.path]?.reviewed;
    writeReviewedMap(pairKey, applyPrFileReviewToggle(cur, file, nextReviewed));
    cx.notify();
  }

  toggleViewerFileReviewed(diff, cx) {
    const file = diff?.openFile;
    if (!file || !diff.repoRoot || !diff.baseRef || !diff.prRef) return;
    const pairKey = buildPrPairKey(diff.repoRoot, diff.baseRef, diff.prRef);
    const cur = readReviewedMap(pairKey);
    const nextReviewed = !cur[file.path]?.reviewed;
    const updated = applyPrFileReviewToggle(cur, file, nextReviewed);
    writeReviewedMap(pairKey, updated);

    if (nextReviewed) {
      const nextFile = pickNextUnreviewedPrFile(diff.files || [], file.path, updated);
      if (nextFile) {
        this.switchViewerToFile(diff, nextFile, cx);
        return;
      }
      notify({ title: "All PR files approved", level: "success" });
    }
    cx.notify();
  }

  // --- Inline Comments, Copy Markdown & Send to Agent ---

  openCommentComposer(filePath, line, side, snippet, existingText, cx) {
    this.activeComment = {
      file: filePath,
      line,
      side: side === "old" ? "old" : "new",
      snippet: snippet || "",
      existingKey: buildPrCommentKey(filePath, line, side),
    };
    if (this.commentInput && typeof this.commentInput.set_value === "function") {
      try { this.commentInput.set_value(existingText || ""); } catch {}
    }
    cx.notify();
    this.pendingFocusTask = cx.timer.after(16, () => {
      this.pendingFocusTask = null;
      if (!this._closed && this.activeComment && typeof this.commentInput?.focus === "function") {
        try { this.commentInput.focus(); } catch {}
      }
    });
  }

  saveActiveComment(diff, cx) {
    if (!this.activeComment || !diff?.repoRoot) return;
    const pairKey = buildPrPairKey(diff.repoRoot, diff.baseRef, diff.prRef);
    const text = typeof this.commentInput?.value === "function" ? String(this.commentInput.value() || "") : "";
    const next = upsertPrNote(readNotesList(pairKey), {
      file: this.activeComment.file,
      line: this.activeComment.line,
      side: this.activeComment.side,
      snippet: this.activeComment.snippet,
      text,
      ts: Date.now(),
    });
    writeNotesList(pairKey, next);
    this.activeComment = null;
    cx.notify();
  }

  deleteNoteByKey(pairKey, key, cx) {
    if (!pairKey || !key) return;
    writeNotesList(pairKey, removePrNote(readNotesList(pairKey), key));
    cx.notify();
  }

  clearAllNotes(pairKey, cx) {
    if (!pairKey) return;
    writeNotesList(pairKey, []);
    cx.notify();
  }

  copyNotesMarkdown(cx) {
    const pairKey = buildPrPairKey(this.repoRoot, this.baseRef, this.prRef);
    const notes = readNotesList(pairKey);
    if (notes.length === 0) return;
    const md = formatPrReviewMarkdown({
      repoName: this.repoName,
      repoRoot: this.repoRoot,
      prRef: this.prRef,
      baseRef: this.baseRef,
      mergeBase: this.mergeBase,
      notes,
    });
    if (typeof cx.write_to_clipboard === "function") {
      cx.write_to_clipboard(md);
      notify({ title: "PR review copied as Markdown", level: "success" });
    } else {
      notify({ title: "Clipboard API unavailable", level: "warning" });
    }
  }

  sendNotesToAgent(cx) {
    if (this.sendingReview) return;
    const pairKey = buildPrPairKey(this.repoRoot, this.baseRef, this.prRef);
    const notes = readNotesList(pairKey);
    if (notes.length === 0) return;

    const ctx = this.getSessionContext();
    const agent = findActiveAgentFromList({
      sessionTabId: ctx.sourceTabId,
      flows: safeReadObj(FLOWS_KEY),
      focusedAgent: focused()?.agent || "",
      allPanes: ctx.allPanes,
      allTerminals: terminals() || [],
      allAgents: agents() || [],
    });

    if (!agent?.address) {
      notify({ title: "No active agent found", body: "Open an agent tab or use Copy MD instead.", level: "warning" });
      return;
    }

    const md = formatPrReviewMarkdown({
      repoName: this.repoName,
      repoRoot: this.repoRoot,
      prRef: this.prRef,
      baseRef: this.baseRef,
      mergeBase: this.mergeBase,
      notes,
    });

    this.sendingReview = true;
    cx.notify();

    cx.spawn(async (asyncCx) => {
      try {
        const res = await hc(["send", "--json", agent.address, md]);
        if (this._closed) return;
        this.sendingReview = false;
        if (res && res.code === 0) {
          notify({ title: "PR review notes sent to agent", level: "success" });
        } else {
          const errMsg = (res?.stderr || res?.stdout || "hc send failed").trim().slice(0, 180);
          notify({ title: "Failed to send to agent", body: errMsg, level: "error" });
        }
      } catch (err) {
        this.sendingReview = false;
        notify({ title: "Failed to send to agent", body: String(err?.message || err), level: "error" });
      }
      asyncCx.notify();
    });
  }

  // --- Wrapping & Virtualization Helpers ---

  toggleViewerBlame(diff, cx) {
    this.viewerContextMenu = null;
    this.viewerBlameEnabled = !this.viewerBlameEnabled;
    if (!this.viewerBlameEnabled) {
      this.viewerBlameLoading = false;
      cx.notify();
      return;
    }
    this.loadViewerBlame(diff, cx);
  }

  loadViewerBlame(diff, cx) {
    const file = diff?.openFile;
    const repoRoot = diff?.repoRoot || "";
    const isDeleted = file?.status === "D";
    const filePath = isDeleted ? (file?.oldPath || file?.path || "") : (file?.path || "");
    const rev = isDeleted ? (diff?.mergeBase || "") : (diff?.prRef || diff?.prHash || "");
    if (!repoRoot || !filePath || !rev) {
      this.viewerBlameLoading = false;
      this.viewerBlameMap = null;
      cx.notify();
      return;
    }
    const cacheKey = `${repoRoot}|${rev}|${diff?.prHash || ""}|${filePath}`;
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
        if (this._closed || gen !== this.viewerBlameGen) return;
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
        if (this._closed || gen !== this.viewerBlameGen) return;
        this.viewerBlameLoading = false;
        this.viewerBlameMap = null;
        this.viewerBlameEnabled = false;
        notify({ title: "Git Blame failed", body: String(err?.message || err), level: "error" });
      }
      asyncCx.notify();
    });
  }

  getViewerWrapCols() {
    const blameW = this.viewerBlameEnabled ? BLAME_GUTTER_WIDTH + 8 : 0;
    const contentW = Math.max(240, (this.viewerWidth || 900) - 116 - blameW);
    const fontSize = Number(settings()?.font_size) || 12;
    return computeWrapColumns(contentW, Math.max(6.8, fontSize * 0.6));
  }

  getWrappedRowLines(row, wrapCols) {
    let byCols = this.wrapCache.get(row);
    if (!byCols) {
      byCols = new Map();
      this.wrapCache.set(row, byCols);
    }
    if (byCols.has(wrapCols)) return byCols.get(wrapCols);

    const expanded = expandCodeTabs(row.text || "", 4);
    const wrapped = row.tokens
      ? wrapStyledSpans(row.tokens, wrapCols)
      : wrapPlainText(expanded, wrapCols).map((text) => [{ text, kind: "plain" }]);

    if (byCols.size > 4) byCols.clear();
    byCols.set(wrapCols, wrapped);
    return wrapped;
  }

  computeViewerRowLayout(diff, wrapCols) {
    const pairKey = diff?.repoRoot ? buildPrPairKey(diff.repoRoot, diff.baseRef, diff.prRef) : "";
    const filePath = diff?.openFile?.path || "";
    const notes = pairKey ? getPrNotesForFile(readNotesList(pairKey), filePath) : [];
    const noteByKey = new Map(notes.map((n) => [buildPrCommentKey(n.file, n.line, n.side), n]));

    const heights = this.viewerRows.map((row) => {
      if (row.kind === "hdr") return 26;
      if (row.kind === "gap") return 26;
      const wrapped = this.getWrappedRowLines(row, wrapCols);
      let h = Math.max(20, wrapped.length * 18 + 2);
      const side = row.kind === "del" ? "old" : "new";
      const lineNum = side === "old" ? row.oldLine : row.newLine;
      if (lineNum && noteByKey.has(buildPrCommentKey(filePath, lineNum, side))) {
        const note = noteByKey.get(buildPrCommentKey(filePath, lineNum, side));
        const noteLines = Math.max(1, Math.ceil((note.text || "").length / Math.max(30, wrapCols - 10)));
        h += 24 + noteLines * 16;
      }
      return h;
    });
    return buildVariableRowLayout(heights);
  }

  scheduleResizeReflow(cx) {
    if (this.pendingResizeTask && typeof this.pendingResizeTask.cancel === "function") {
      try { this.pendingResizeTask.cancel(); } catch {}
    }
    this.pendingResizeTask = cx.timer.after(16, (timerCx) => {
      this.pendingResizeTask = null;
      if (!this._closed) timerCx.notify();
    });
  }

  // --- Rendering ---

  render(cx) {
    try {
      return this.isViewer ? this.renderViewer(cx) : this.renderPanel(cx);
    } catch (err) {
      logger.error("pr.renderError", { error: String(err?.message || err) });
      return renderErrorFallbackCard({
        modName: "pr-review",
        title: "PR Review failed to render",
        error: err,
        t: theme(),
        onRetry: (_e, retryCx) => {
          this.error = "";
          retryCx.notify();
        },
      });
    }
  }

  renderPanel(cx) {
    if (!isPrPanelVisible(layout())) return div();

    const t = theme();
    const p = resolveEditorialPalette(t);
    const fonts = resolveEditorialFonts(settings?.());
    const monoFont = fonts.mono;
    const ctx = this.getSessionContext();
    const desiredKey = `${ctx.spaceId}|${ctx.workspaceFolder}|${ctx.on || ""}`;

    if (ctx.sourceTabId) {
      this.scheduleAgentTabRecord(ctx.spaceId, ctx.sourceTabId, cx);
    }
    if (desiredKey !== this.contextKey && !this.loading) {
      this.schedulePanelRefresh(cx);
    }

    const pairKey = this.repoRoot && this.baseRef && this.prRef
      ? buildPrPairKey(this.repoRoot, this.baseRef, this.prRef)
      : "";
    const reviewedMap = readReviewedMap(pairKey);
    const notes = readNotesList(pairKey);
    const stats = summarizePrDiffStats(this.files);
    const progress = countPrReviewedFiles(this.files, reviewedMap);
    const activeDiff = readActiveDiff(ctx.spaceId);
    const activeFileKey = activeDiff?.openFileKey || "";

    const notesByFile = new Map();
    for (const n of notes) {
      notesByFile.set(n.file, (notesByFile.get(n.file) || 0) + 1);
    }

    const allReviewed = progress.reviewed === progress.total && progress.total > 0;
    const header = h_flex()
      .id("pr-panel-header")
      .h(44)
      .px(12)
      .gap(8)
      .flex_none()
      .items_center()
      .bg(p.canvas)
      .border_b(1)
      .border_color(p.line)
      .child(svg(ICON_PR).size(13).flex_none().text_color(p.inkSecondary))
      .child(div().font_family(fonts.sans).text_size(15).font_semibold().text_color(p.inkPrimary).child("PR Review"))
      .when(Boolean(this.repoName), (el) =>
        el.child(
          div()
            .px(6)
            .py(1)
            .rounded(RADIUS_XS)
            .bg(p.recessed)
            .border_1()
            .border_color(p.line)
            .font_family(fonts.mono)
            .text_size(10)
            .text_color(p.inkSecondary)
            .truncate()
            .max_w(110)
            .child(this.repoName)
        )
      )
      .child(div().flex_1())
      .when(stats.count > 0, (el) =>
        el.child(
          h_flex()
            .gap(4)
            .items_center()
            .flex_none()
            .child(
              div()
                .px(6)
                .py(1)
                .rounded(RADIUS_XS)
                .border_1()
                .border_color(allReviewed ? p.instrumentGreenLine : p.line)
                .bg(allReviewed ? p.instrumentGreenSoft : p.recessed)
                .font_family(fonts.mono)
                .text_size(10)
                .text_color(allReviewed ? p.instrumentGreenInk : p.inkSecondary)
                .child(`${progress.reviewed}/${progress.total} ✓`)
            )
        )
      )
      .child(
        h_flex()
          .id("pr-fetch-btn")
          .h(24)
          .px(9)
          .rounded(RADIUS_SM)
          .border_1()
          .border_color(this.fetching ? p.signalRedLine : p.lineStrong)
          .bg(this.fetching ? p.signalRedSoft : p.surface)
          .items_center()
          .cursor_pointer()
          .hover((s) => s.border_color(p.lineInk).bg(p.surface))
          .on_click((_e, clickCx) => this.fetchRemotes(clickCx))
          .child(
            div()
              .font_family(fonts.sans)
              .text_size(11)
              .font_medium()
              .text_color(this.fetching ? p.signalRedInk : p.inkPrimary)
              .child(this.fetching ? "Fetching…" : "Fetch")
          )
      )
      .child(
        h_flex()
          .id("pr-refresh-btn")
          .w(24)
          .h(24)
          .rounded(RADIUS_SM)
          .border_1()
          .border_color(p.lineStrong)
          .bg(p.surface)
          .items_center()
          .justify_center()
          .cursor_pointer()
          .hover((s) => s.border_color(p.lineInk).bg(p.surface))
          .on_click((_e, clickCx) => this.loadRepoAndBranches(clickCx, { force: true }))
          .child(div().text_size(12).text_color(p.inkSecondary).child("↻"))
      );

    const branchControls = v_flex()
      .id("pr-branch-controls")
      .px(10)
      .py(8)
      .gap(6)
      .flex_none()
      .bg(p.canvas)
      .border_b(1)
      .border_color(p.line)
      .child(
        h_flex()
          .gap(6)
          .items_center()
          .child(div().w(34).flex_none().text_size(10.5).text_color(p.inkMuted).child("PR"))
          .child(
            renderDropdownTrigger({
              id: "pr-head-trigger",
              isOpen: this.openDropdown === "pr",
              label: this.prRef || "Select PR branch…",
              labelColor: this.prRef ? p.inkPrimary : p.inkMuted,
              leftIcon: ICON_BRANCH,
              leftIconColor: p.signalRedInk,
              chevronIcon: ICON_CHEVRON,
              flex1: true,
              t,
              onClick: (_e, clickCx) => this.openDropdownMenu("pr", clickCx),
            })
          )
      )
      .child(
        h_flex()
          .gap(6)
          .items_center()
          .child(div().w(34).flex_none().text_size(10.5).text_color(p.inkMuted).child("Base"))
          .child(
            renderDropdownTrigger({
              id: "pr-base-trigger",
              isOpen: this.openDropdown === "base",
              label: this.baseRef || "Select base branch…",
              labelColor: this.baseRef ? p.inkPrimary : p.inkMuted,
              leftIcon: ICON_COMPARE,
              leftIconColor: p.inkMuted,
              chevronIcon: ICON_CHEVRON,
              flex1: true,
              t,
              onClick: (_e, clickCx) => this.openDropdownMenu("base", clickCx),
            })
          )
          .child(
            h_flex()
              .id("pr-swap-btn")
              .w(24)
              .h(24)
              .rounded(RADIUS_SM)
              .border_1()
              .border_color(p.lineStrong)
              .bg(p.surface)
              .items_center()
              .justify_center()
              .cursor_pointer()
              .hover((s) => s.border_color(p.lineInk).bg(p.surface))
              .on_click((_e, clickCx) => this.swapBranches(clickCx))
              .child(div().text_size(11).text_color(p.inkSecondary).child("⇄"))
          )
      )
      .when(Boolean(this.mergeBase || stats.count > 0), (el) =>
        el.child(
          h_flex()
            .gap(8)
            .items_center()
            .pt(2)
            .child(
              h_flex()
                .flex_1()
                .min_w(0)
                .gap(8)
                .items_center()
                .when(Boolean(this.mergeBase), (mEl) =>
                  mEl
                    .child(
                      div()
                        .font_family(monoFont)
                        .text_size(10)
                        .text_color(p.inkSecondary)
                        .child(`${this.commitCount} ${this.commitCount === 1 ? "commit" : "commits"}`)
                    )
                    .child(
                      div()
                        .font_family(monoFont)
                        .text_size(10)
                        .text_color(p.inkMuted)
                        .truncate()
                        .child(`base ${this.mergeBase.slice(0, 7)}`)
                    )
                )
            )
            .when(stats.count > 0, (sEl) =>
              sEl
                .child(div().font_family(monoFont).text_size(10.5).text_color(p.instrumentGreenInk).child(`+${stats.add}`))
                .child(div().font_family(monoFont).text_size(10.5).text_color(p.signalRedInk).child(`-${stats.del}`))
            )
        )
      );

    // Body: Loading / Not git / Empty / Files list
    let bodyNode;
    if (this.notGitRepo) {
      bodyNode = v_flex()
        .flex_1()
        .items_center()
        .justify_center()
        .px(16)
        .gap(6)
        .child(div().text_size(12).text_color(p.inkSecondary).child("No Git repository detected"))
        .child(div().text_size(11).text_color(p.inkMuted).child("Open a project folder to compare PR branches."));
    } else if (this.loading && this.files.length === 0) {
      bodyNode = v_flex()
        .flex_1()
        .items_center()
        .justify_center()
        .child(div().text_size(11.5).text_color(p.inkMuted).child("Loading PR comparison…"));
    } else if (this.error) {
      bodyNode = v_flex()
        .flex_1()
        .items_center()
        .justify_center()
        .px(16)
        .gap(8)
        .child(div().text_size(11.5).text_color(p.signalRedInk).child(this.error));
    } else if (!this.prRef) {
      bodyNode = v_flex()
        .flex_1()
        .items_center()
        .justify_center()
        .px(16)
        .gap(6)
        .child(div().text_size(12).text_color(p.inkPrimary).child("Select a PR branch"))
        .child(div().text_size(11).text_color(p.inkMuted).child("Pick a local or remote branch above to inspect changes without checkout."));
    } else if (this.prRef === this.baseRef) {
      bodyNode = v_flex()
        .flex_1()
        .items_center()
        .justify_center()
        .px(16)
        .child(div().text_size(11.5).text_color(p.inkMuted).child("PR branch and base branch are identical."));
    } else if (this.files.length === 0) {
      bodyNode = v_flex()
        .flex_1()
        .items_center()
        .justify_center()
        .px(16)
        .child(div().text_size(11.5).text_color(p.inkMuted).child(`No changes in ${this.prRef} vs ${this.baseRef}.`));
    } else {
      bodyNode = div()
        .id("pr-files-list-wrap")
        .relative()
        .flex_1()
        .min_h(0)
        .w_full()
        .child(
          v_flex()
            .id("pr-files-list")
            .size_full()
            .overflow_y_scroll()
            .track_scroll(this.filesScroll)
            .py(4)
            .px(4)
            .gap(1)
            .children(
              this.files.map((file, idx) => {
                const isReviewed = Boolean(reviewedMap[file.path]?.reviewed);
                const isSelected = activeFileKey === file.path;
                const iconSpec = resolvePrFileIconSpec(file.path);
                const fileName = basenamePath(file.path);
                const dirName = dirnamePath(file.path);
                const noteCount = notesByFile.get(file.path) || 0;

                return h_flex()
                  .id(`pr-file-row-${idx}`)
                  .h(28)
                  .px(8)
                  .gap(6)
                  .rounded(RADIUS_SM)
                  .items_center()
                  .cursor_pointer()
                  .when(isSelected, (el) => el.bg(p.recessed))
                  .hover((s) => s.bg(p.recessed))
                  .on_click((_e, clickCx) => this.openPrViewerTab(file, clickCx))
                  .child(
                    h_flex()
                      .id(`pr-file-check-${idx}`)
                      .w(15)
                      .h(15)
                      .flex_none()
                      .rounded(RADIUS_XS)
                      .border_1()
                      .border_color(isReviewed ? p.instrumentGreen : p.lineStrong)
                      .bg(isReviewed ? p.instrumentGreen : p.surface)
                      .items_center()
                      .justify_center()
                      .on_mouse_down("left", (_e, mCx) => mCx.stop_propagation())
                      .on_click((_e, clickCx) => {
                        clickCx.stop_propagation();
                        this.toggleFileReviewedInPanel(file, clickCx);
                      })
                      .when(isReviewed, (cEl) =>
                        cEl.child(div().text_size(9.5).font_bold().text_color(p.accentForeground).child("✓"))
                      )
                  )
                  .child(
                    div()
                      .w(12)
                      .flex_none()
                      .font_family(monoFont)
                      .text_size(10.5)
                      .font_semibold()
                      .text_color(statusBadgeColor(file.status, p))
                      .child(file.status)
                  )
                  .child(
                    svg(iconSpec.path)
                      .size(13)
                      .flex_none()
                      .text_color(resolveThemeColorKey(iconSpec.colorKey, p))
                  )
                  .child(
                    h_flex()
                      .flex_1()
                      .min_w(0)
                      .gap(5)
                      .items_center()
                      .child(
                        div()
                          .text_size(11.5)
                          .text_color(isReviewed ? p.inkMuted : p.inkPrimary)
                          .truncate()
                          .child(fileName)
                      )
                      .when(Boolean(dirName), (dEl) =>
                        dEl.child(
                          div()
                            .flex_1()
                            .min_w(0)
                            .text_size(10.5)
                            .text_color(p.inkMuted)
                            .truncate()
                            .child(dirName)
                        )
                      )
                  )
                  .when(noteCount > 0, (nEl) =>
                    nEl.child(
                      h_flex()
                        .px(4)
                        .py(0.5)
                        .gap(2)
                        .rounded(RADIUS_XS)
                        .bg(p.signalRedSoft)
                        .border_1()
                        .border_color(p.signalRedLine)
                        .items_center()
                        .flex_none()
                        .child(svg(ICON_COMMENT).size(9.5).text_color(p.signalRedInk))
                        .child(div().font_family(monoFont).text_size(9.5).text_color(p.signalRedInk).child(String(noteCount)))
                    )
                  )
                  .when(file.binary, (bEl) =>
                    bEl.child(div().font_family(monoFont).text_size(10).text_color(p.inkMuted).flex_none().child("Bin"))
                  )
                  .when(!file.binary, (sEl) =>
                    sEl
                      .when(file.add > 0, (aEl) =>
                        aEl.child(div().font_family(monoFont).text_size(10).text_color(p.instrumentGreenInk).flex_none().child(`+${file.add}`))
                      )
                      .when(file.del > 0, (dEl) =>
                        dEl.child(div().font_family(monoFont).text_size(10).text_color(p.signalRedInk).flex_none().child(`-${file.del}`))
                      )
                  );
              })
            )
        )
        .child(Scrollbar.vertical("pr-files-list").absolute().top_0().bottom_0().right_0().w(8));
    }

    // Bottom Notes Drawer
    const notesDrawer = v_flex()
      .id("pr-notes-drawer")
      .flex_none()
      .border_t(1)
      .border_color(p.line)
      .bg(p.canvas)
      .child(
        h_flex()
          .h(32)
          .px(10)
          .gap(6)
          .items_center()
          .border_b(notes.length > 0 ? 1 : 0)
          .border_color(p.line)
          .child(svg(ICON_COMMENT).size(11).text_color(notes.length > 0 ? p.signalRedInk : p.inkMuted))
          .child(
            div()
              .flex_1()
              .text_size(11)
              .font_semibold()
              .text_color(p.inkPrimary)
              .child(`Notes (${notes.length})`)
          )
          .when(notes.length > 0, (el) =>
            el
              .child(
                div()
                  .id("pr-notes-clear")
                  .px(6)
                  .py(2)
                  .rounded(RADIUS_SM)
                  .cursor_pointer()
                  .hover((s) => s.bg(p.recessed).text_color(p.inkPrimary))
                  .text_size(10.5)
                  .text_color(p.inkSecondary)
                  .on_click((_e, clickCx) => this.clearAllNotes(pairKey, clickCx))
                  .child("Clear")
              )
              .child(
                h_flex()
                  .id("pr-notes-copy")
                  .h(22)
                  .px(7)
                  .rounded(RADIUS_SM)
                  .border_1()
                  .border_color(p.lineStrong)
                  .bg(p.surface)
                  .items_center()
                  .cursor_pointer()
                  .hover((s) => s.border_color(p.lineInk).bg(p.surface))
                  .on_click((_e, clickCx) => this.copyNotesMarkdown(clickCx))
                  .child(div().text_size(10.5).font_medium().text_color(p.inkPrimary).child("Copy MD"))
              )
              .child(
                h_flex()
                  .id("pr-notes-send")
                  .h(22)
                  .px(8)
                  .gap(4)
                  .rounded(RADIUS_SM)
                  .border_1()
                  .border_color(p.signalRed)
                  .bg(p.signalRed)
                  .items_center()
                  .cursor_pointer()
                  .hover((s) => s.opacity(0.92))
                  .on_click((_e, clickCx) => this.sendNotesToAgent(clickCx))
                  .child(svg(ICON_SEND).size(10).text_color(p.accentForeground))
                  .child(div().text_size(10.5).font_semibold().text_color(p.accentForeground).child(this.sendingReview ? "Sending…" : "Send"))
              )
          )
      )
      .when(notes.length > 0, (el) =>
        el.child(
          div()
            .relative()
            .max_h(140)
            .w_full()
            .child(
              v_flex()
                .id("pr-notes-list")
                .w_full()
                .max_h(140)
                .overflow_y_scroll()
                .track_scroll(this.notesScroll)
                .py(3)
                .children(
                  notes.map((note, idx) => {
                    const noteKey = buildPrCommentKey(note.file, note.line, note.side);
                    return h_flex()
                      .id(`pr-note-item-${idx}`)
                      .px(10)
                      .py(4)
                      .gap(6)
                      .items_center()
                      .cursor_pointer()
                      .hover((s) => s.bg(p.recessed))
                      .on_click((_e, clickCx) => {
                        const targetFile = this.files.find((f) => f.path === note.file);
                        if (targetFile) {
                          this.openPrViewerTab(targetFile, clickCx, {
                            focusLine: note.line,
                            focusSide: note.side,
                            openCommentLine: note.line,
                            openCommentSide: note.side,
                          });
                        }
                      })
                      .child(
                        v_flex()
                          .flex_1()
                          .min_w(0)
                          .gap(1)
                          .child(
                            div()
                              .font_family(monoFont)
                              .text_size(10)
                              .text_color(p.signalRedInk)
                              .truncate()
                              .child(`${basenamePath(note.file)}:${note.line}${note.side === "old" ? " (old)" : ""}`)
                          )
                          .child(
                            div()
                              .text_size(11)
                              .text_color(p.inkPrimary)
                              .truncate()
                              .child(note.text)
                          )
                      )
                      .child(
                        h_flex()
                          .id(`pr-note-del-${idx}`)
                          .w(18)
                          .h(18)
                          .flex_none()
                          .rounded(RADIUS_XS)
                          .items_center()
                          .justify_center()
                          .hover((s) => s.bg(p.recessed))
                          .on_mouse_down("left", (_e, mCx) => mCx.stop_propagation())
                          .on_click((_e, clickCx) => {
                            clickCx.stop_propagation();
                            this.deleteNoteByKey(pairKey, noteKey, clickCx);
                          })
                          .child(svg(ICON_TRASH).size(10).text_color(p.inkMuted))
                      );
                  })
                )
            )
            .child(Scrollbar.vertical("pr-notes-list").absolute().top_0().bottom_0().right_0().w(8))
        )
      );

    // Floating dropdown popover (zero allocation when closed)
    const renderActiveDropdown = () => {
      const role = this.openDropdown;
      const items = buildBranchDropdownItems(this.branches, {
        role,
        selectedRef: role === "pr" ? this.prRef : this.baseRef,
        otherRef: role === "pr" ? this.baseRef : this.prRef,
        currentBranch: this.currentBranch,
      }).map((item) => {
        if (item.type !== "option") return item;
        return {
          ...item,
          onSelect: (_e, selCx) => this.selectBranch(role, item.value, selCx),
        };
      });

      return renderDropdownPopover({
        overlayId: `pr-${role}-dropdown-overlay`,
        menuId: `pr-${role}-dropdown-menu`,
        triggerId: role === "pr" ? "pr-head-trigger" : "pr-base-trigger",
        top: role === "pr" ? 72 : 102,
        left: 10,
        panelWidth: this.panelWidth,
        minWidth: 220,
        maxWidth: Math.max(260, this.panelWidth - 20),
        maxHeight: 320,
        items,
        search: {
          inputState: this.dropdownSearchInput,
          value: this.dropdownSearchQuery,
          placeholder: role === "pr" ? "Search PR branch…" : "Search base branch…",
          emptyLabel: "No matching branches",
          onClear: (_e, clrCx) => {
            this.dropdownSearchQuery = "";
            if (typeof this.dropdownSearchInput?.set_value === "function") {
              try { this.dropdownSearchInput.set_value(""); } catch {}
            }
            clrCx.notify();
          },
        },
        scrollHandle: this.dropdownScroll,
        monoFont,
        t,
        onClose: (_e, closeCx) => this.closeDropdown(closeCx),
      });
    };

    return div()
      .id("pr-review-panel")
      .relative()
      .size_full()
      .font_family(fonts.sans)
      .bg(p.canvas)
      .on_size_change((size, resizeCx) => {
        if (size?.width && Math.abs(size.width - this.panelWidth) > 8) {
          this.panelWidth = size.width;
          this.scheduleResizeReflow(resizeCx);
        }
      })
      .child(
        v_flex()
          .size_full()
          .child(header)
          .child(branchControls)
          .child(bodyNode)
          .child(notesDrawer)
      )
      .when(Boolean(this.openDropdown), (el) => el.child(renderActiveDropdown()));
  }

  renderViewer(cx) {
    const t = theme();
    const p = resolveEditorialPalette(t);
    const fonts = resolveEditorialFonts(settings?.());
    const monoFont = fonts.mono;
    const ctx = this.getSessionContext();
    const diff = readActiveDiff(ctx.spaceId);

    const desiredKey = computePrViewerLoadedKey(diff);
    if (desiredKey !== this.viewerLoadedKey && desiredKey !== this.viewerScheduledKey) {
      this.scheduleViewerLoad(diff, cx);
    }

    if (!diff || !diff.openFile) {
      return v_flex()
        .id("pr-review-tab-empty")
        .size_full()
        .font_family(fonts.sans)
        .bg(p.surface)
        .items_center()
        .justify_center()
        .child(div().text_size(12).text_color(p.inkMuted).child("Select a file from the PR Review panel to inspect its diff."));
    }

    const file = diff.openFile;
    const isDeletedFile = file.status === "D";
    if (this.viewerBlameEnabled && !this.viewerBlameLoading && !this._closed) {
      const bp = isDeletedFile ? (file.oldPath || file.path || "") : (file.path || "");
      const br = isDeletedFile ? (diff.mergeBase || "") : (diff.prRef || diff.prHash || "");
      const desiredBlameKey = `${diff.repoRoot || ""}|${br}|${diff.prHash || ""}|${bp}`;
      if (diff.repoRoot && bp && br && desiredBlameKey !== this.viewerBlameKey) {
        this.viewerBlameKey = desiredBlameKey;
        cx.timer.after(0, (timerCx) => {
          if (!this._closed && this.viewerBlameEnabled) this.loadViewerBlame(diff, timerCx);
        });
      }
    }
    const files = diff.files || [];
    const fileIdx = files.findIndex((f) => f.path === file.path);
    const pairKey = buildPrPairKey(diff.repoRoot, diff.baseRef, diff.prRef);
    const reviewedMap = readReviewedMap(pairKey);
    const isReviewed = Boolean(reviewedMap[file.path]?.reviewed);
    const progress = countPrReviewedFiles(files, reviewedMap);
    const iconSpec = resolvePrFileIconSpec(file.path);
    const isMdFile = isMarkdownFile(file.path);
    const currentMdFileId = `${file.path}|${diff.mergeBase}|${diff.prHash}`;
    const markdownActive = Boolean(isMdFile && this.viewerMarkdownRendered && this.viewerMarkdownFileId === currentMdFileId);

    const fileNotes = getPrNotesForFile(readNotesList(pairKey), file.path);
    const noteByKey = new Map(fileNotes.map((n) => [buildPrCommentKey(n.file, n.line, n.side), n]));

    const wrapCols = markdownActive ? 96 : this.getViewerWrapCols();
    const rowLayout = !markdownActive ? this.computeViewerRowLayout(diff, wrapCols) : null;
    const slice = rowLayout
      ? computeVariableWindowSlice(rowLayout, this.diffScrollPx, this.viewerViewportH, 3)
      : null;
    const scrollbar = slice
      ? computeDiffScrollbarMetrics(slice.totalHeight, this.viewerViewportH, slice.clampedScrollPx, 24)
      : null;

    const palette = getDiffSyntaxPalette(t);

    // Top Review Bar
    const topBar = h_flex()
      .id("pr-diff-bar")
      .h(36)
      .px(12)
      .gap(8)
      .flex_none()
      .items_center()
      .border_b(1)
      .border_color(p.line)
      .bg(p.canvas)
      .child(
        div()
          .font_family(monoFont)
          .text_size(11)
          .font_semibold()
          .text_color(statusBadgeColor(file.status, p))
          .child(file.status)
      )
      .child(svg(iconSpec.path).size(14).flex_none().text_color(resolveThemeColorKey(iconSpec.colorKey, p)))
      .child(
        div()
          .flex_1()
          .min_w(0)
          .truncate()
          .font_family(monoFont)
          .text_size(12)
          .text_color(p.inkPrimary)
          .child(file.displayPath || file.path)
      )
      .when(!file.binary, (el) =>
        el
          .child(div().font_family(monoFont).text_size(11).text_color(p.instrumentGreenInk).child(`+${file.add}`))
          .child(div().font_family(monoFont).text_size(11).text_color(p.signalRedInk).child(`-${file.del}`))
      )
      .child(
        div()
          .px(6)
          .py(2)
          .rounded(RADIUS_XS)
          .bg(p.recessed)
          .border_1()
          .border_color(p.line)
          .font_family(monoFont)
          .text_size(10.5)
          .text_color(p.inkSecondary)
          .max_w(220)
          .truncate()
          .child(`${diff.prRef} vs ${diff.baseRef}`)
      )
      .when(files.length > 1, (el) =>
        el.child(
          h_flex()
            .gap(3)
            .items_center()
            .child(
              h_flex()
                .id("pr-prev-file")
                .w(24)
                .h(24)
                .rounded(RADIUS_SM)
                .border_1()
                .border_color(p.lineStrong)
                .bg(p.surface)
                .items_center()
                .justify_center()
                .cursor_pointer()
                .hover((s) => s.border_color(p.lineInk).bg(p.surface))
                .on_click((_e, clickCx) => this.stepViewerFile(diff, -1, clickCx))
                .child(div().text_size(11).text_color(p.inkPrimary).child("←"))
            )
            .child(
              div()
                .px(4)
                .font_family(monoFont)
                .text_size(10.5)
                .text_color(p.inkMuted)
                .child(`${fileIdx + 1}/${files.length}`)
            )
            .child(
              h_flex()
                .id("pr-next-file")
                .w(24)
                .h(24)
                .rounded(RADIUS_SM)
                .border_1()
                .border_color(p.lineStrong)
                .bg(p.surface)
                .items_center()
                .justify_center()
                .cursor_pointer()
                .hover((s) => s.border_color(p.lineInk).bg(p.surface))
                .on_click((_e, clickCx) => this.stepViewerFile(diff, 1, clickCx))
                .child(div().text_size(11).text_color(p.inkPrimary).child("→"))
            )
        )
      )
      .child(
        div()
          .px(6)
          .py(1)
          .rounded(RADIUS_XS)
          .bg(p.recessed)
          .border_1()
          .border_color(p.line)
          .font_family(monoFont)
          .text_size(10.5)
          .text_color(p.inkSecondary)
          .child(`${progress.reviewed}/${progress.total} ✓`)
      )
      .when(isMdFile, (el) =>
        el.child(
          renderMarkdownToggleButton({
            id: "pr-markdown-toggle",
            active: markdownActive,
            label: "MD",
            activeLabel: "Diff",
            t,
            onClick: (_e, clickCx) => this.toggleMarkdownPreview(diff, clickCx),
          })
        )
      )
      .child(
        h_flex()
          .id("pr-viewer-reload")
          .w(24)
          .h(24)
          .rounded(RADIUS_SM)
          .border_1()
          .border_color(p.lineStrong)
          .bg(p.surface)
          .items_center()
          .justify_center()
          .cursor_pointer()
          .hover((s) => s.border_color(p.lineInk).bg(p.surface))
          .on_click((_e, clickCx) => this.loadViewerDiffNow(diff, clickCx))
          .child(div().text_size(12).text_color(p.inkSecondary).child("↻"))
      )
      .child(
        h_flex()
          .id("pr-diff-viewed-btn")
          .h(24)
          .px(9)
          .gap(5)
          .rounded(RADIUS_SM)
          .border_1()
          .border_color(isReviewed ? p.instrumentGreen : p.lineStrong)
          .bg(isReviewed ? p.instrumentGreen : p.surface)
          .items_center()
          .cursor_pointer()
          .hover((s) => isReviewed ? s.opacity(0.92) : s.border_color(p.lineInk).bg(p.surface))
          .on_click((_e, clickCx) => this.toggleViewerFileReviewed(diff, clickCx))
          .when(!isReviewed, (dEl) =>
            dEl.child(div().w(6).h(6).rounded_full().bg(p.instrumentGreen).flex_shrink_0())
          )
          .child(
            div()
              .text_size(11)
              .font_semibold()
              .text_color(isReviewed ? p.accentForeground : p.inkPrimary)
              .child(isReviewed ? "Approved ✓" : "Approve")
          )
      );

    // Main Diff / Markdown Body
    let contentNode;
    if (markdownActive) {
      contentNode = renderMarkdownViewer({
        id: `pr-md-${file.path}`,
        scrollId: `pr-md-scroll-${file.path}`,
        rawText: this.viewerMarkdownRaw,
        cacheKey: `${currentMdFileId}|${this.viewerMarkdownRaw.length}`,
        cache: this.markdownRenderCache,
        loading: this.viewerMarkdownLoading,
        error: this.viewerMarkdownError,
        noticeBanner: this.viewerMarkdownNotice,
        monoFont,
        t,
      });
    } else if (this.viewerLoading) {
      contentNode = v_flex()
        .flex_1()
        .items_center()
        .justify_center()
        .child(div().text_size(12).text_color(p.inkMuted).child("Loading diff…"));
    } else if (this.viewerError) {
      contentNode = v_flex()
        .flex_1()
        .items_center()
        .justify_center()
        .px(20)
        .child(div().text_size(12).text_color(p.signalRedInk).child(this.viewerError));
    } else if (this.viewerBinary) {
      contentNode = v_flex()
        .flex_1()
        .items_center()
        .justify_center()
        .child(div().text_size(12).text_color(p.inkMuted).child("Binary file diff cannot be displayed as text."));
    } else if (this.viewerRows.length === 0) {
      contentNode = v_flex()
        .flex_1()
        .items_center()
        .justify_center()
        .child(div().text_size(12).text_color(p.inkMuted).child("No textual differences in this file."));
    } else {
      const visibleNodes = [];
      if (slice.topSpacer > 0) {
        visibleNodes.push(div().h(slice.topSpacer).flex_none());
      }

      for (let i = slice.start; i < slice.end; i++) {
        const row = this.viewerRows[i];
        if (row.kind === "gap") {
          visibleNodes.push(
            h_flex()
              .id(`pr-gap-${row.gapId}`)
              .h(26)
              .px(12)
              .items_center()
              .bg(p.canvas)
              .border_y(1)
              .border_color(p.line)
              .cursor_pointer()
              .hover((s) => s.bg(p.recessed))
              .on_click((_e, clickCx) => this.expandGap(diff, row.gapId, clickCx))
              .child(div().font_family(monoFont).text_size(11).text_color(p.inkMuted).child(`⋯ ${row.text}`))
          );
          continue;
        }

        if (row.kind === "hdr") {
          visibleNodes.push(
            h_flex()
              .id(`pr-hdr-${i}`)
              .h(26)
              .px(12)
              .items_center()
              .bg(p.canvas)
              .border_y(1)
              .border_color(p.line)
              .child(div().font_family(monoFont).text_size(11).text_color(p.inkMuted).truncate().child(row.text))
          );
          continue;
        }

        const isAdd = row.kind === "add";
        const isDel = row.kind === "del";
        const side = isDel ? "old" : "new";
        const lineNum = isDel ? row.oldLine : row.newLine;
        const rowBg = isAdd ? p.diffAddBg : isDel ? p.diffDelBg : p.surface;
        const rowHoverBg = isAdd
          ? withHexAlpha(p.instrumentGreen, p.isDark ? "33" : "24")
          : isDel
            ? withHexAlpha(p.signalRed, p.isDark ? "33" : "24")
            : p.recessed;
        const gutterColor = isAdd ? p.diffAddFg : isDel ? p.diffDelFg : p.inkMuted;

        const wrappedLines = this.getWrappedRowLines(row, wrapCols);
        const existingNote = lineNum ? noteByKey.get(buildPrCommentKey(file.path, lineNum, side)) : null;

        const codeCol = v_flex()
          .flex_1()
          .min_w(0)
          .py(1)
          .children(
            wrappedLines.map((spans) =>
              h_flex()
                .h(18)
                .items_center()
                .children(
                  spans.map((sp) =>
                    div()
                      .font_family(monoFont)
                      .text_size(12)
                      .text_color(diffSyntaxTokenColor(sp.kind, palette, p.inkPrimary))
                      .child(sp.text)
                  )
                )
            )
          );

        visibleNodes.push(
          v_flex()
            .id(`pr-row-wrap-${i}`)
            .w_full()
            .child(
              h_flex()
                .id(`pr-row-${i}`)
                .w_full()
                .bg(rowBg)
                .border_l(2)
                .border_color(isAdd ? p.instrumentGreen : isDel ? p.signalRed : p.surface)
                .cursor_pointer()
                .hover((s) => s.bg(rowHoverBg))
                .on_click((_e, clickCx) => {
                  if (!lineNum) return;
                  this.openCommentComposer(file.path, lineNum, side, row.text, existingNote?.text || "", clickCx);
                })
                .child(
                  div()
                    .w(44)
                    .flex_none()
                    .pr(6)
                    .border_r(1)
                    .border_color(p.line)
                    .text_right()
                    .font_family(monoFont)
                    .text_size(10.5)
                    .text_color(p.inkMuted)
                    .child(row.oldLine != null ? String(row.oldLine) : "")
                )
                .child(
                  div()
                    .w(44)
                    .flex_none()
                    .pr(6)
                    .border_r(1)
                    .border_color(p.line)
                    .text_right()
                    .font_family(monoFont)
                    .text_size(10.5)
                    .text_color(p.inkMuted)
                    .child(row.newLine != null ? String(row.newLine) : "")
                )
                .child(
                  div()
                    .w(16)
                    .flex_none()
                    .text_center()
                    .font_family(monoFont)
                    .text_size(11.5)
                    .text_color(gutterColor)
                    .child(isAdd ? "+" : isDel ? "-" : " ")
                )
                .when(Boolean(this.viewerBlameEnabled), (bWrap) => {
                  const canShowBlame = Boolean(lineNum) && (!isDel || isDeletedFile);
                  const entry = canShowBlame && this.viewerBlameMap ? this.viewerBlameMap.get(lineNum) : null;
                  const formatted = entry ? formatBlameGutterEntry(entry) : null;
                  return bWrap.child(
                    h_flex()
                      .w(BLAME_GUTTER_WIDTH)
                      .flex_none()
                      .px(6)
                      .mr(6)
                      .gap(4)
                      .items_center()
                      .border_r(1)
                      .border_color(p.line)
                      .font_family(monoFont)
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
                .child(codeCol)
            )
            .when(Boolean(existingNote), (nEl) =>
              nEl.child(
                h_flex()
                  .id(`pr-inline-note-${i}`)
                  .mx(48)
                  .my(3)
                  .px(10)
                  .py(6)
                  .gap(8)
                  .rounded(RADIUS_SM)
                  .border_1()
                  .border_color(p.lineStrong)
                  .bg(p.canvas)
                  .items_center()
                  .cursor_pointer()
                  .on_click((_e, clickCx) =>
                    this.openCommentComposer(file.path, lineNum, side, row.text, existingNote.text, clickCx)
                  )
                  .child(svg(ICON_COMMENT).size(11).flex_none().text_color(p.signalRedInk))
                  .child(div().flex_1().text_size(11.5).text_color(p.inkPrimary).child(existingNote.text))
                  .child(
                    div()
                      .id(`pr-inline-note-del-${i}`)
                      .px(4)
                      .rounded(RADIUS_XS)
                      .cursor_pointer()
                      .hover((s) => s.bg(p.recessed).text_color(p.signalRedInk))
                      .text_size(11)
                      .text_color(p.inkMuted)
                      .on_mouse_down("left", (_e, mCx) => mCx.stop_propagation())
                      .on_click((_e, clickCx) => {
                        clickCx.stop_propagation();
                        this.deleteNoteByKey(pairKey, buildPrCommentKey(file.path, lineNum, side), clickCx);
                      })
                      .child("×")
                  )
              )
            )
        );
      }

      if (slice.bottomSpacer > 0) {
        visibleNodes.push(div().h(slice.bottomSpacer).flex_none());
      }

      contentNode = div()
        .id("pr-diff-viewport")
        .relative()
        .flex_1()
        .min_h(0)
        .w_full()
        .overflow_hidden()
        .on_mouse_down("right", (e, rightCx) => {
          rightCx.stop_propagation();
          const pt = e?.local_position || { x: 24, y: 48 };
          const pos = computeContextMenuPosition({
            x: pt.x,
            y: pt.y + 36,
            containerWidth: Number(this.viewerWidth) || 900,
            containerHeight: (Number(this.viewerViewportH) || 540) + 36,
            menuWidth: 196,
            menuHeight: 40,
          });
          this.viewerContextMenu = pos;
          rightCx.notify();
        })
        .on_size_change((size, resizeCx) => {
          let changed = false;
          if (size?.width && Math.abs(size.width - this.viewerWidth) > 8) {
            this.viewerWidth = size.width;
            changed = true;
          }
          if (size?.height && Math.abs(size.height - this.viewerViewportH) > 8) {
            this.viewerViewportH = size.height;
            changed = true;
          }
          if (changed) this.scheduleResizeReflow(resizeCx);
        })
        .on_scroll_wheel((ev, wheelCx) => {
          const delta = resolveDiffWheelDeltaPx(ev, 28);
          if (delta === 0) return;
          const maxScroll = Math.max(0, (rowLayout?.totalHeight || 0) - this.viewerViewportH);
          const next = Math.max(0, Math.min(maxScroll, this.diffScrollPx + delta));
          if (next !== this.diffScrollPx) {
            this.diffScrollPx = next;
            wheelCx.notify();
          }
        })
        .child(
          v_flex()
            .id("pr-diff-lines")
            .w_full()
            .mt(-slice.clampedScrollPx)
            .children(visibleNodes)
        )
        .when(Boolean(scrollbar?.visible), (sbEl) =>
          sbEl.child(
            div()
              .absolute()
              .top(0)
              .right(2)
              .w(6)
              .h(this.viewerViewportH)
              .child(
                div()
                  .absolute()
                  .top(scrollbar.thumbTop)
                  .left(0)
                  .w(6)
                  .h(scrollbar.thumbH)
                  .rounded(RADIUS_XS)
                  .bg(withHexAlpha(p.inkMuted, "66"))
              )
          )
        );
    }

    // Docked inline comment composer
    const composerNode = this.activeComment
      ? v_flex()
          .id("pr-comment-composer")
          .flex_none()
          .px(12)
          .py(8)
          .gap(6)
          .border_t(1)
          .border_color(p.lineStrong)
          .bg(p.canvas)
          .child(
            h_flex()
              .gap(8)
              .items_center()
              .child(svg(ICON_COMMENT).size(11).text_color(p.signalRedInk))
              .child(
                div()
                  .flex_1()
                  .font_family(monoFont)
                  .text_size(11)
                  .text_color(p.inkPrimary)
                  .child(
                    `Note on ${basenamePath(this.activeComment.file)}:${this.activeComment.line}${this.activeComment.side === "old" ? " (removed line)" : ""}`
                  )
              )
              .child(
                div()
                  .id("pr-comment-cancel")
                  .px(8)
                  .py(3)
                  .rounded(RADIUS_SM)
                  .border_1()
                  .border_color(p.lineStrong)
                  .bg(p.surface)
                  .cursor_pointer()
                  .hover((s) => s.border_color(p.lineInk).bg(p.surface))
                  .text_size(11)
                  .font_medium()
                  .text_color(p.inkPrimary)
                  .on_click((_e, clickCx) => {
                    this.activeComment = null;
                    clickCx.notify();
                  })
                  .child("Cancel")
              )
              .child(
                div()
                  .id("pr-comment-save")
                  .px(9)
                  .py(3)
                  .rounded(RADIUS_SM)
                  .border_1()
                  .border_color(p.signalRed)
                  .bg(p.signalRed)
                  .cursor_pointer()
                  .hover((s) => s.opacity(0.92))
                  .text_size(11)
                  .font_semibold()
                  .text_color(p.accentForeground)
                  .on_click((_e, clickCx) => this.saveActiveComment(diff, clickCx))
                  .child("Save note")
              )
          )
          .child(
            div()
              .h(68)
              .w_full()
              .rounded(RADIUS_SM)
              .bg(p.surface)
              .border_1()
              .border_color(p.lineStrong)
              .on_key_down((ev, kCx) => {
                if ((ev?.key === "enter" || ev?.key === "Enter") && (ev?.modifiers?.control || ev?.modifiers?.platform)) {
                  this.saveActiveComment(diff, kCx);
                } else if (ev?.key === "escape" || ev?.key === "Escape") {
                  this.activeComment = null;
                  kCx.notify();
                }
              })
              .child(Textarea.new(this.commentInput).h_full())
          )
      : null;

    return v_flex()
      .id("pr-review-tab-viewer")
      .relative()
      .size_full()
      .font_family(fonts.sans)
      .bg(p.surface)
      .child(topBar)
      .child(contentNode)
      .when(Boolean(composerNode), (el) => el.child(composerNode))
      .when(Boolean(this.viewerContextMenu), (el) =>
        el.child(
          div()
            .id("pr-context-menu-backdrop")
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
                .id("pr-context-menu")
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
                    .id("pr-context-menu-blame")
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
                      this.toggleViewerBlame(diff, clickCx);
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
}
