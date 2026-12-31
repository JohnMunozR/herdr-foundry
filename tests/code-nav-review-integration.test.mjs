import test from "node:test";
import assert from "node:assert/strict";
import moduleApi from "node:module";
import {
  NAV_HIGHLIGHT_DURATION_MS,
  NAV_LOADING_DELAY_MS,
  PENDING_FILE_OPEN_TTL_MS,
  PENDING_FILE_OPEN_REUSE_MS,
  isNavModifierHeld,
  buildPendingFileOpenKey,
  prunePendingFileOpens,
  findActivePendingFileOpen,
  recordPendingFileOpen,
  removePendingFileOpenByViewerId,
  isPendingFileOpenInFlight,
  extractNavContext,
} from "../shared/code-nav-logic.js";
import {
  buildWrappedViewerDocument,
  buildFileViewerKey,
  MAX_INTERACTIVE_NAV_LINES,
} from "../mods/files-search/search-logic.js";
import {
  diffRows,
  expandDiffGapInRows,
  resolveReviewDiffNavTargetPath,
  buildReviewBaseGitShowRef,
  findDiffRowIndexForLine,
  computeDiffScrollTargetPx,
  buildReviewDisambiguationItems,
  buildReviewDisambiguationHeader,
  buildReviewNavNotice,
  computeReviewNavAnchorRect,
  findMatchingOpenFileTabForReview,
} from "../mods/changes-review/review-logic.js";
import fs from "node:fs/promises";
import path from "node:path";
import { resetHerdrMock, createTempDir, cleanupTempDir } from "./helpers/herdr-mock.mjs";

resetHerdrMock();

moduleApi.registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      specifier === "herdr" ||
      specifier === "fs/promises" ||
      specifier === "gpui-kit" ||
      specifier === "gpui-base"
    ) {
      return { shortCircuit: true, url: `navint:${specifier}` };
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url === "navint:herdr") {
      return {
        shortCircuit: true,
        format: "module",
        source: `
          const state = () => globalThis.__HERDR_TEST_MOCK__;
          export const spaces = () => state().spaces || [];
          export const panes = () => state().panes || [];
          export const terminals = () => state().terminals || [];
          export const agents = () => state().agents || [];
          export const focused = () => state().focused || null;
          export const exec = (...a) => state().execImpl(...a);
          export const readTextFile = (...a) => state().readTextFileImpl(...a);
          export const watchFolder = () => ({ close() {} });
          export const appHome = () => state().appHome || "";
          export const home = () => state().home || "/home/test";
          export const theme = () => ({
            background: "#1c1c1e",
            foreground: "#f5f5f7",
            muted: "#2c2c2e",
            muted_foreground: "#8e8e93",
            border: "#3a3a3c",
            accent: "#ff3b30",
            accent_foreground: "#ffffff",
            is_dark: true,
          });
          export const settings = () => ({ font_family: "sans-serif", mono_font_family: "monospace" });
          export const notify = () => {};
          export const hc = async () => ({ code: 0, stdout: "", stderr: "" });
          export const run = (...a) => {
            state().runCalls = state().runCalls || [];
            state().runCalls.push(a);
          };
          export const layout = () => ({ id: "root", children: [] });
          export const props = () => ({});
          export const window = () => ({ platform: "linux", width: 1280, height: 800 });
          export const shared = (k) => (k ? state().sharedData[k] : state().sharedData);
          export const setShared = (k, v) => { state().sharedData[k] = v; };
        `,
      };
    }
    if (url === "navint:fs/promises") {
      return {
        shortCircuit: true,
        format: "module",
        source: `
          import * as realFs from "node:fs/promises";
          export * from "node:fs/promises";
          export async function exists(p) {
            try {
              await realFs.access(p);
              return true;
            } catch {
              return false;
            }
          }
        `,
      };
    }
    if (url === "navint:gpui-kit") {
      return {
        shortCircuit: true,
        format: "module",
        source: `
          function makeEl(kind, arg) {
            const el = {
              _kind: kind,
              _arg: arg,
              _id: null,
              _bg: null,
              _left: null,
              _top: null,
              _bottom: null,
              _right: null,
              _spin: null,
              _onClick: null,
              _children: [],
            };
            const proxy = new Proxy(el, {
              get(target, prop) {
                if (prop in target) return target[prop];
                if (prop === "id") return (v) => { target._id = v; return proxy; };
                if (prop === "bg") return (v) => { target._bg = v; return proxy; };
                if (prop === "left") return (v) => { target._left = v; return proxy; };
                if (prop === "top") return (v) => { target._top = v; return proxy; };
                if (prop === "bottom") return (v) => { target._bottom = v; return proxy; };
                if (prop === "right") return (v) => { target._right = v; return proxy; };
                if (prop === "spin") return (v) => { target._spin = v; return proxy; };
                if (prop === "on_click") return (fn) => { target._onClick = fn; return proxy; };
                if (prop === "child") return (c) => { if (c !== null && c !== undefined) target._children.push(c); return proxy; };
                if (prop === "children") return (arr) => { if (Array.isArray(arr)) target._children.push(...arr); return proxy; };
                if (prop === "when") return (cond, fn) => { if (cond && typeof fn === "function") fn(proxy); return proxy; };
                if (prop === "when_some") return (val, fn) => { if (val != null && typeof fn === "function") fn(proxy, val); return proxy; };
                return () => proxy;
              },
            });
            return proxy;
          }
          export class View {}
          export const div = () => makeEl("div");
          export const svg = (p) => makeEl("svg", p);
          export const PathBuilder = { fill: () => ({}), stroke: () => ({}) };
        `,
      };
    }
    if (url === "navint:gpui-base") {
      return {
        shortCircuit: true,
        format: "module",
        source: `
          import { div } from "gpui-kit";
          export const v_flex = () => div();
          export const h_flex = () => div();
          export const v_virtual_list = () => div();
          export const Input = { new: () => div() };
          export const Textarea = { new: () => div() };
          export const TextView = { markdown: () => div() };
          export const InputState = { new: () => ({ value: () => "", set_value() {}, release() {} }) };
          export const TextareaState = { new: () => ({ value: () => "", set_value() {}, release() {} }) };
          export const Scrollbar = { vertical: () => div(), horizontal: () => div() };
          export const ScrollHandle = { new: () => ({ release() {} }) };
        `,
      };
    }
    return nextLoad(url, context);
  },
});

function collectNodes(node, out = []) {
  if (!node || typeof node !== "object") return out;
  out.push(node);
  if (Array.isArray(node._children)) {
    for (const c of node._children) {
      if (c && typeof c === "object") collectNodes(c, out);
    }
  }
  return out;
}

function collectText(node, out = []) {
  if (typeof node === "string") {
    out.push(node);
    return out;
  }
  if (!node || typeof node !== "object") return out;
  if (Array.isArray(node._children)) {
    for (const c of node._children) collectText(c, out);
  }
  return out;
}

test("code-nav-logic exports highlight duration, 300ms loading delay, and modifier checks with AltGr exclusion", () => {
  assert.ok(NAV_HIGHLIGHT_DURATION_MS >= 2000 && NAV_HIGHLIGHT_DURATION_MS <= 5000);
  assert.equal(NAV_LOADING_DELAY_MS, 300);
  assert.equal(isNavModifierHeld({ control: true }), true);
  assert.equal(isNavModifierHeld({ platform: true }), true);
  assert.equal(isNavModifierHeld({ meta: true }), true);
  assert.equal(isNavModifierHeld({ command: true }), true);
  assert.equal(isNavModifierHeld({ shift: true, alt: true }), false);
  // AltGr on Windows/Linux international keyboards sets control + alt simultaneously
  assert.equal(isNavModifierHeld({ control: true, alt: true }), false);
  assert.equal(isNavModifierHeld({ ctrl: true, alt: true }), false);
  assert.equal(isNavModifierHeld({ platform: true, alt: true }), false);
  assert.equal(isNavModifierHeld({ meta: true, alt: true }), false);
  assert.equal(isNavModifierHeld(null), false);
});

test("cross-mod pendingKey parity and claim cleanup on goddard.pendingFileOpens", () => {
  const t0 = 1_700_000_000_000;
  const posixFromReview = buildPendingFileOpenKey("sp-1", "/repo/src/order.ts", false);
  const posixFromViewer = buildPendingFileOpenKey("sp-1", buildFileViewerKey("/repo", "/repo/src/order.ts", false), false);
  assert.equal(posixFromReview, "sp-1::/repo/src/order.ts");
  assert.equal(posixFromReview, posixFromViewer);

  const winFromReview = buildPendingFileOpenKey("sp-1", "C:\\Repo\\Src\\Order.ts", true);
  const winFromViewer = buildPendingFileOpenKey("sp-1", buildFileViewerKey("C:\\Repo", "c:/repo/src/order.ts", true), true);
  assert.equal(winFromReview, "sp-1::c:/repo/src/order.ts");
  assert.equal(winFromReview, winFromViewer);

  const staleKey = buildPendingFileOpenKey("sp-1", "/repo/src/old.ts", false);
  const otherKey = buildPendingFileOpenKey("sp-1", "/repo/src/other.ts", false);
  const initial = {
    [staleKey]: { viewerId: "fv-old", ts: t0 - PENDING_FILE_OPEN_TTL_MS - 10 },
    bad: null,
  };

  const pruned = prunePendingFileOpens(initial, t0);
  assert.equal(pruned.changed, true);
  assert.deepEqual(pruned.pending, {});

  let map = recordPendingFileOpen(initial, posixFromReview, { viewerId: "fv-1", line: 42 }, t0);
  map = recordPendingFileOpen(map, otherKey, { viewerId: "fv-2", line: 7 }, t0 + 10);
  assert.ok(map[posixFromReview]);
  assert.ok(map[otherKey]);
  assert.equal(map[staleKey], undefined);

  const active = findActivePendingFileOpen(map, posixFromViewer, t0 + 100);
  assert.equal(active?.viewerId, "fv-1");
  assert.equal(isPendingFileOpenInFlight(active, t0 + 100), true);
  assert.equal(isPendingFileOpenInFlight(active, t0 + PENDING_FILE_OPEN_REUSE_MS + 10), false);
  assert.equal(findActivePendingFileOpen(map, posixFromViewer, t0 + PENDING_FILE_OPEN_TTL_MS + 5), null);

  // Claim cleanup removes only the claimed viewerId while preserving other active claims
  const cleaned = removePendingFileOpenByViewerId(map, "fv-1", t0 + 120);
  assert.equal(cleaned.changed, true);
  assert.equal(cleaned.pending[posixFromReview], undefined);
  assert.equal(cleaned.pending[otherKey]?.viewerId, "fv-2");
});

test("buildWrappedViewerDocument gates interactive nav spans by supported language and line cap", () => {
  const tsCode = "const count = 1;\nexport function computeTotal() { return count; }\n";
  const tsDoc = buildWrappedViewerDocument(tsCode, "/repo/src/calc.ts", 100);
  const tsHasNav = tsDoc.rows.some((r) => r.segments.some((s) => Boolean(s?.[2]?.nav)));
  assert.equal(tsHasNav, true);

  const jsonCode = '{\n  "name": "herdr-goddard",\n  "version": "1.0.0"\n}\n';
  const jsonDoc = buildWrappedViewerDocument(jsonCode, "/repo/package.json", 100);
  const jsonHasNav = jsonDoc.rows.some((r) => r.segments.some((s) => Boolean(s?.[2]?.nav)));
  assert.equal(jsonHasNav, false);

  // Explicit cap stops interactive spans past maxInteractiveLines while preserving all lines
  assert.ok(MAX_INTERACTIVE_NAV_LINES >= 4000);
  const capped = buildWrappedViewerDocument("const a = 1;\nconst b = 2;\nconst c = 3;\n", "/repo/a.ts", 100, {
    maxInteractiveLines: 1,
  });
  assert.equal(capped.totalLines, 4);
  assert.equal(capped.rows[0].segments.some((s) => Boolean(s?.[2]?.nav)), true);
  assert.equal(capped.rows[1].segments.some((s) => Boolean(s?.[2]?.nav)), false);
});

test("changes-review diffRows emits interactive nav tokens for supported languages only", () => {
  const unifiedTs = [
    "@@ -1,3 +1,3 @@",
    " const base = 10;",
    "-const total = computeOld(base);",
    "+const total = computeNew(base);",
  ];
  const tsRows = diffRows(unifiedTs, "src/order.ts");
  const delRow = tsRows.find((r) => r.kind === "-");
  const addRow = tsRows.find((r) => r.kind === "+");
  const ctxRow = tsRows.find((r) => r.kind === " ");
  assert.ok(delRow.tokens.some((sp) => sp[1] === "computeOld" && sp[2]?.nav === true && sp[2]?.col > 1));
  assert.ok(addRow.tokens.some((sp) => sp[1] === "computeNew" && sp[2]?.nav === true && sp[2]?.col > 1));
  assert.ok(ctxRow.tokens.some((sp) => sp[1] === "base" && sp[2]?.nav === true));

  const unifiedJson = [
    "@@ -1,2 +1,2 @@",
    '-  "name": "old"',
    '+  "name": "new"',
  ];
  const jsonRows = diffRows(unifiedJson, "package.json");
  assert.equal(
    jsonRows.some((r) => Array.isArray(r.tokens) && r.tokens.some((sp) => Boolean(sp?.[2]?.nav))),
    false,
  );
});

test("expandDiffGapInRows emits interactive nav tokens for supported languages only", () => {
  const sourceLines = [
    "const baseRate = 10;",
    "const bonus = computeBonus(baseRate);",
    "const finalVal = bonus + 1;",
  ];
  const initialRows = [
    { kind: "gap", gap: { startLine: 1, endLine: 2, position: "top" } },
    { kind: "+", number: 3, text: sourceLines[2], tokens: [] },
  ];

  const tsRes = expandDiffGapInRows(initialRows, 0, "all", sourceLines, { filePath: "src/calc.ts" });
  assert.equal(tsRes.changed, true);
  const expandedLine2 = tsRes.rows.find((r) => r.expandedContext && r.number === 2);
  assert.ok(expandedLine2);
  assert.ok(
    expandedLine2.tokens.some((sp) => sp[1] === "computeBonus" && sp[2]?.nav === true && sp[2]?.col > 1),
    "expanded TS context row should expose interactive nav tokens",
  );

  const jsonRes = expandDiffGapInRows(initialRows, 0, "all", ['{"a": 1}', '{"b": 2}', '{"c": 3}'], {
    filePath: "package.json",
  });
  assert.equal(
    jsonRes.rows.some((r) => r.expandedContext && r.tokens?.some((sp) => Boolean(sp?.[2]?.nav))),
    false,
    "expanded JSON context row must not emit interactive nav tokens",
  );

  // Expanding a large gap caps interactive nav spans at maxInteractiveRows (counting existing code rows)
  const cappedRes = expandDiffGapInRows(initialRows, 0, "all", sourceLines, {
    filePath: "src/calc.ts",
    maxInteractiveRows: 2, // 1 existing '+' row + 1 newly expanded row
  });
  const expandedLine1 = cappedRes.rows.find((r) => r.expandedContext && r.number === 1);
  const cappedLine2 = cappedRes.rows.find((r) => r.expandedContext && r.number === 2);
  assert.equal(expandedLine1.tokens.some((sp) => Boolean(sp?.[2]?.nav)), true);
  assert.equal(cappedLine2.tokens.some((sp) => Boolean(sp?.[2]?.nav)), false);
});

test("openReviewNavTarget resolves renamed-file and same-file '-' lines to the old-side diff row", async () => {
  const { default: ChangesReview } = await import("../mods/changes-review/main.js");
  const renamedFile = {
    repoRoot: "/repo",
    path: "src/new-order.ts",
    oldPath: "src/legacy-order.ts",
    baseHash: "abc1234",
  };
  const rows = [
    { kind: "@", text: "@@ -10,3 +10,3 @@" },
    { kind: "+", number: 11, text: "const unrelatedNew = 99;" },
    { kind: "-", number: 11, text: "function legacyHelper() { return 1; }" },
    { kind: "-", number: 12, text: "legacyHelper();" },
  ];
  const layout = { offsets: [0, 26, 46, 66], totalHeight: 200 };

  let openedExternal = 0;
  let highlighted = null;
  let notified = 0;
  const fakeView = {
    _viewerClosed: false,
    hostIsWindows: false,
    rows,
    diffViewportHeight: 200,
    diffScrollPx: 0,
    services: [],
    triggerReviewTemporaryHighlight(payload) { highlighted = payload; },
    openFileTabFromReview() { openedExternal += 1; },
  };
  const fakeCx = { notify() { notified += 1; } };

  // 1. Renamed file: target resolves against oldPath without explicit side -> stays in diff and picks '-' row (index 2)
  ChangesReview.prototype.openReviewNavTarget.call(
    fakeView,
    { filePath: "/repo/src/legacy-order.ts", line: 11, column: 10, symbol: "legacyHelper" },
    renamedFile,
    layout,
    fakeCx,
  );
  assert.equal(openedExternal, 0, "renamed oldPath target must navigate inside the open diff rather than opening a new tab");
  assert.equal(highlighted?.rowIndex, 2, "must select the '-' row at line 11, not the unrelated '+' row at index 1");
  assert.equal(highlighted?.side, "old");
  assert.equal(highlighted?.line, 11);
  assert.equal(notified, 1);

  // 2. Non-renamed file: target with side: 'old' selects '-' row over '+' row at the same line number
  highlighted = null;
  const sameNameFile = { repoRoot: "/repo", path: "src/order.ts", baseHash: "abc1234" };
  ChangesReview.prototype.openReviewNavTarget.call(
    fakeView,
    { filePath: "/repo/src/order.ts", line: 11, column: 10, symbol: "legacyHelper", side: "old" },
    sameNameFile,
    layout,
    fakeCx,
  );
  assert.equal(openedExternal, 0);
  assert.equal(highlighted?.rowIndex, 2);
  assert.equal(highlighted?.side, "old");
});

test("handleReviewTokenClick on a renamed-file '-' line tags origin side and navigates to the '-' declaration row", async () => {
  resetHerdrMock();
  const state = globalThis.__HERDR_TEST_MOCK__;
  const baseSource = [
    "function legacyHelper() { return 1; }",
    "export function run() {",
    "  return legacyHelper();",
    "}",
  ].join("\n");
  state.execImpl = async (cmd, args) => {
    if (cmd === "git" && args.includes("show")) {
      return { code: 0, stdout: baseSource, stderr: "" };
    }
    return { code: 1, stdout: "", stderr: "" };
  };

  const { default: ChangesReview } = await import("../mods/changes-review/main.js");
  const openFile = {
    repoRoot: "/repo",
    path: "src/new-order.ts",
    oldPath: "src/legacy-order.ts",
    baseHash: "abc1234",
  };
  const rows = [
    { kind: "@", text: "@@ -1,4 +1,2 @@" },
    { kind: "+", number: 1, text: "export const replaced = true;" },
    { kind: "-", number: 1, text: "function legacyHelper() { return 1; }" },
    { kind: "-", number: 2, text: "export function run() {" },
    { kind: "-", number: 3, text: "  return legacyHelper();" },
    { kind: "-", number: 4, text: "}" },
  ];
  const layout = { offsets: [0, 26, 46, 66, 86, 106], totalHeight: 200 };

  let openedExternal = 0;
  let highlighted = null;
  const pendingTasks = [];
  const fakeView = {
    _viewerClosed: false,
    hostIsWindows: false,
    reviewNavSeq: 0,
    rows,
    diffViewportHeight: 200,
    diffScrollPx: 0,
    services: [],
    clearReviewNavLoading() {},
    setReviewNavNotice() {},
    triggerReviewTemporaryHighlight(payload) { highlighted = payload; },
    openFileTabFromReview() { openedExternal += 1; },
    openReviewNavTarget: ChangesReview.prototype.openReviewNavTarget,
  };
  const fakeCx = {
    notify() {},
    focus() {},
    spawn(fn) { pendingTasks.push(fn(fakeCx)); },
  };

  ChangesReview.prototype.handleReviewTokenClick.call(
    fakeView,
    { side: "old", line: 3, col: 10, symbol: "legacyHelper" },
    openFile,
    layout,
    fakeCx,
  );
  await Promise.all(pendingTasks);

  assert.equal(openedExternal, 0, "must resolve in-diff on the '-' side");
  assert.equal(highlighted?.rowIndex, 2, "must highlight '-' declaration row at index 2, not '+' row at index 1");
  assert.equal(highlighted?.side, "old");
  assert.equal(highlighted?.line, 1);
});

test("openFileTabFromReview prefers session context spaceId before falling back to activeSpace", async () => {
  resetHerdrMock();
  const state = globalThis.__HERDR_TEST_MOCK__;
  state.spaces = [
    { id: "space-active", active: true, tabs: [] },
    { id: "space-session", active: false, tabs: [] },
  ];
  state.panes = [];
  state.runCalls = [];
  const { default: ChangesReview } = await import("../mods/changes-review/main.js");
  const fakeView = {
    hostIsWindows: false,
    getSessionContext() { return { spaceId: "space-session" }; },
  };
  const res = ChangesReview.prototype.openFileTabFromReview.call(fakeView, {
    root: "/repo",
    path: "/repo/src/app.ts",
    line: 15,
  });
  assert.equal(res.reused, false);
  const tabNewCall = state.runCalls.find(([cmd]) => cmd === "tab.new");
  assert.ok(tabNewCall);
  assert.equal(tabNewCall[1].space, "space-session");
  assert.equal(tabNewCall[1].props.spaceId, "space-session");
});

test("renderNavLoadingIndicator renders spinner svg and label for active loading state", async () => {
  const { renderNavLoadingIndicator } = await import("../mods/files-search/code-viewer.js");
  const mockTheme = {
    background: "#1c1c1e",
    foreground: "#f5f5f7",
    muted: "#2c2c2e",
    muted_foreground: "#8e8e93",
    border: "#3a3a3c",
    accent: "#ff3b30",
    accent_foreground: "#ffffff",
    is_dark: true,
  };

  assert.equal(renderNavLoadingIndicator({ t: mockTheme, loading: null }), null);

  const anchored = renderNavLoadingIndicator({
    id: "test-nav-loading",
    t: mockTheme,
    loading: { symbol: "PaymentGateway", anchorRect: { x: 140, y: 120, bottomY: 140 } },
    containerWidth: 800,
    containerHeight: 600,
  });
  assert.ok(anchored);
  assert.equal(anchored._left, 140);
  assert.equal(anchored._top, 144);
  const anchoredNodes = collectNodes(anchored);
  const spinner = anchoredNodes.find((n) => n._kind === "svg");
  assert.equal(spinner?._arg, "mods/files-search/spinner.svg");
  assert.equal(spinner?._spin, 900);
  assert.ok(collectText(anchored).some((s) => s.includes("Resolving PaymentGateway")));

  const fallback = renderNavLoadingIndicator({
    t: mockTheme,
    loading: { symbol: "" },
    containerWidth: 800,
    containerHeight: 600,
  });
  assert.ok(fallback);
  assert.equal(fallback._bottom, 14);
  assert.equal(fallback._right, 18);
  assert.ok(collectText(fallback).some((s) => s.includes("Resolving symbol")));
});

test("renderReviewNavDisambigPopover wires selected highlight, click selection, and backdrop close", async () => {
  const { default: ChangesReview } = await import("../mods/changes-review/main.js");
  const mockTheme = {
    background: "#1c1c1e",
    foreground: "#f5f5f7",
    muted: "#2c2c2e",
    muted_foreground: "#8e8e93",
    border: "#3a3a3c",
    accent: "#ff3b30",
    accent_foreground: "#ffffff",
    is_dark: true,
  };
  const palette = {
    line: "#3a3a3c",
    recessed: "#2c2c2e",
    inkPrimary: "#f5f5f7",
    inkMuted: "#8e8e93",
  };
  const candidates = [
    {
      filePath: "/repo/src/stripe.ts",
      root: "/repo",
      line: 24,
      column: 3,
      name: "charge",
      containerName: "StripeGateway",
      signature: "charge(amount: number)",
      serviceName: "payments",
    },
    {
      filePath: "/repo/src/paypal.ts",
      root: "/repo",
      line: 18,
      column: 3,
      name: "charge",
      containerName: "PaypalGateway",
      signature: "charge(amount: number)",
      serviceName: "payments",
    },
  ];

  const openedTargets = [];
  const fakeView = {
    reviewNavDisambig: {
      symbol: "charge",
      mode: "implementations",
      root: "/repo",
      serviceName: "payments",
      candidates,
      selectedIndex: 1,
      anchorRect: { x: 120, y: 160, bottomY: 180 },
      openFile: { path: "src/payment.ts", repoRoot: "/repo" },
      diffRowLayout: { offsets: [0, 20], totalHeight: 40 },
    },
    reviewNavDropdownScroll: null,
    openReviewNavTarget(cand, openFile, layout, cx) {
      openedTargets.push({ cand, openFile, layout, cx });
    },
  };

  const tree = ChangesReview.prototype.renderReviewNavDisambigPopover.call(
    fakeView,
    mockTheme,
    palette,
    "monospace",
    800,
    600,
  );
  assert.ok(tree);
  assert.equal(tree._id, "review-nav-disambig-overlay");

  const nodes = collectNodes(tree);
  assert.ok(nodes.some((n) => n._id === "review-nav-disambig-menu"));

  const item0 = nodes.find((n) => typeof n._id === "string" && n._id.startsWith("review-nav-cand-0-"));
  const item1 = nodes.find((n) => typeof n._id === "string" && n._id.startsWith("review-nav-cand-1-"));
  assert.ok(item0 && item1, "both candidate rows should render with stable ids");
  assert.equal(item0._bg, null, "unselected item should not have selected background");
  assert.ok(item1._bg, "selectedIndex=1 item should have highlighted background");
  assert.equal(typeof item0._onClick, "function");
  assert.equal(typeof item1._onClick, "function");

  let stopped = 0;
  let notified = 0;
  const fakeCx = {
    stop_propagation() { stopped += 1; },
    notify() { notified += 1; },
  };
  item1._onClick({}, fakeCx);
  assert.equal(stopped, 1);
  assert.equal(openedTargets.length, 1);
  assert.equal(openedTargets[0].cand.filePath, "/repo/src/paypal.ts");
  assert.equal(openedTargets[0].cand.line, 18);

  // Clicking the backdrop closes the disambiguation popover
  tree._onClick({}, fakeCx);
  assert.equal(fakeView.reviewNavDisambig, null);
  assert.equal(notified, 1);
});

test("changes-review removed-line baseHash spec, same-file row lookup, and scroll centering", () => {
  const openFile = {
    repoRoot: "/workspace/orders",
    path: "src/order-service.ts",
    oldPath: "src/legacy-order.ts",
    baseHash: "abc1234",
  };
  assert.equal(resolveReviewDiffNavTargetPath(openFile), "/workspace/orders/src/order-service.ts");
  assert.equal(resolveReviewDiffNavTargetPath(openFile, { useOldPath: true }), "/workspace/orders/src/legacy-order.ts");
  assert.equal(buildReviewBaseGitShowRef(openFile), "abc1234:src/legacy-order.ts");
  assert.equal(buildReviewBaseGitShowRef({ ...openFile, baseHash: "" }), null);

  const rows = [
    { kind: "@", text: "@@ -10,3 +10,3 @@" },
    { kind: " ", number: 10, text: "const x = 1;" },
    { kind: "-", number: 11, text: "oldCall(x);" },
    { kind: "+", number: 11, text: "newCall(x);" },
    { kind: " ", number: 12, text: "return x;" },
  ];
  assert.equal(findDiffRowIndexForLine(rows, 11, "old"), 2);
  assert.equal(findDiffRowIndexForLine(rows, 11, "new"), 3);
  assert.equal(findDiffRowIndexForLine(rows, 99, "new"), -1);

  const layout = { offsets: [0, 26, 46, 66, 86, 106, 500], totalHeight: 1200 };
  const scrollPx = computeDiffScrollTargetPx(layout, 6, 400);
  assert.equal(scrollPx, 500 - Math.round(400 * 0.35));
  assert.equal(computeDiffScrollTargetPx(layout, 0, 400), 0);
});

test("changes-review disambiguation items include file/relPath, line, code preview, and notices", () => {
  const items = buildReviewDisambiguationItems(
    [
      {
        filePath: "/repo/src/stripe-gateway.ts",
        root: "/repo",
        line: 24,
        column: 3,
        name: "charge",
        containerName: "StripeGateway",
        signature: "async charge(amount: number): Promise<Receipt>",
        serviceName: "payments",
      },
      {
        filePath: "/repo/src/paypal-gateway.ts",
        root: "/repo",
        line: 18,
        column: 3,
        name: "charge",
        containerName: "PaypalGateway",
        signature: "async charge(amount: number): Promise<Receipt>",
        serviceName: "billing",
      },
    ],
    "/repo",
    "payments",
  );
  assert.equal(items.length, 2);
  assert.equal(items[0].subline, "src/stripe-gateway.ts:24");
  assert.equal(items[0].rightText, ":24");
  assert.equal(items[0].meta, "async charge(amount: number): Promise<Receipt>");
  assert.equal(items[0].badge, "");
  assert.equal(items[1].badge, "billing");

  const implHeader = buildReviewDisambiguationHeader({ symbol: "charge", mode: "implementations", count: 2 });
  assert.equal(implHeader.title, "Implementations of charge");
  assert.equal(implHeader.countText, "2 matches");
  assert.equal(implHeader.hintText, "↑↓ · Enter · Esc");

  const refHeader = buildReviewDisambiguationHeader({ symbol: "charge", mode: "references", count: 3 });
  assert.equal(refHeader.title, "Usages of charge");

  assert.equal(buildReviewNavNotice({ status: "not-found" }, { symbol: "missingFn" }).level, "warn");
  assert.match(buildReviewNavNotice({ status: "not-found" }, { symbol: "missingFn" }).message, /missingFn/);
  assert.equal(buildReviewNavNotice({ status: "external", externalPackage: "react" }).level, "info");
  assert.equal(buildReviewNavNotice({ status: "already-there" }, { symbol: "foo" }, "declaration").level, "info");

  const rect = computeReviewNavAnchorRect(
    { bounds: { x: 180, y: 240, height: 20 } },
    { x: 100, y: 200 },
    null,
  );
  assert.deepEqual(rect, { x: 80, y: 40, bottomY: 60 });
});

test("findMatchingOpenFileTabForReview reuses existing open tab in active space without duplicates", () => {
  const openTabs = {
    "tab-a": { absPath: "/repo/src/utils.ts", line: 10 },
    "tab-b": { absPath: "/repo/src/other.ts", line: 5 },
  };
  const spaceTabIds = new Set(["tab-a", "tab-b"]);
  const filePaneTabIds = new Set(["tab-a", "tab-b"]);

  const hit = findMatchingOpenFileTabForReview(openTabs, spaceTabIds, filePaneTabIds, "/repo/src/utils.ts", false);
  assert.equal(hit?.tabId, "tab-a");

  const missSpace = findMatchingOpenFileTabForReview(openTabs, new Set(["tab-b"]), filePaneTabIds, "/repo/src/utils.ts", false);
  assert.equal(missSpace, null);

  const winHit = findMatchingOpenFileTabForReview(
    { "tab-w": { absPath: "C:\\Repo\\Src\\Utils.ts" } },
    new Set(["tab-w"]),
    new Set(["tab-w"]),
    "c:/repo/src/utils.ts",
    true,
  );
  assert.equal(winHit?.tabId, "tab-w");
});

test("synced mods/changes-review/symbol-index.js resolves definitions, references, and polymorphic implementations", async () => {
  resetHerdrMock();
  const { resolveCrossFileNavigation, invalidateServiceSymbolIndex } = await import("../mods/changes-review/symbol-index.js");
  const tmpRoot = await createTempDir("herdr-review-nav-");
  try {
    const srcDir = path.join(tmpRoot, "src");
    await fs.mkdir(srcDir, { recursive: true });
    const filePath = path.join(srcDir, "payment.ts");
    const sourceText = [
      "export interface PaymentGateway {",
      "  charge(amount: number): void;",
      "}",
      "export class StripeGateway implements PaymentGateway {",
      "  charge(amount: number) { return amount; }",
      "}",
      "export class PaypalGateway implements PaymentGateway {",
      "  charge(amount: number) { return amount; }",
      "}",
      "export function runCheckout(gw: PaymentGateway) {",
      "  const total = 42;",
      "  gw.charge(total);",
      "  return total;",
      "}",
    ].join("\n");
    await fs.writeFile(filePath, sourceText, "utf8");

    const services = [{ id: "svc-1", name: "payments", root: tmpRoot }];
    const indexedFilesByRoot = new Map([[tmpRoot, ["src/payment.ts"]]]);
    const readTextFn = async (p) => {
      try { return await fs.readFile(p, "utf8"); } catch { return null; }
    };

    // 1. Variable usage -> declaration
    const varRes = await resolveCrossFileNavigation({
      sourceText,
      filePath,
      line: 12,
      col: 14, // `total` in `gw.charge(total);`
      currentRoot: tmpRoot,
      services,
      indexedFilesByRoot,
      readTextFn,
    });
    assert.equal(varRes.status, "ok");
    assert.equal(varRes.best.line, 11);

    // 2. Click directly on variable declaration -> references/usages (2 usages: lines 12 and 13)
    const refRes = await resolveCrossFileNavigation({
      sourceText,
      filePath,
      line: 11,
      col: 9, // `total` in `const total = 42;`
      currentRoot: tmpRoot,
      services,
      indexedFilesByRoot,
      readTextFn,
    });
    assert.equal(refRes.status, "ambiguous");
    assert.equal(refRes.mode, "references");
    assert.ok(refRes.candidates.some((c) => c.line === 12));
    assert.ok(refRes.candidates.some((c) => c.line === 13));

    // 3. Interface method with multiple implementations -> ambiguous popover list with previews
    const implRes = await resolveCrossFileNavigation({
      sourceText,
      filePath,
      line: 2,
      col: 4, // `charge` in `interface PaymentGateway`
      currentRoot: tmpRoot,
      services,
      indexedFilesByRoot,
      readTextFn,
    });
    assert.equal(implRes.status, "ambiguous");
    assert.equal(implRes.candidates.length, 2);
    assert.ok(implRes.candidates.every((c) => typeof c.signature === "string" && c.signature.length > 0));
  } finally {
    invalidateServiceSymbolIndex?.(tmpRoot);
    await cleanupTempDir(tmpRoot);
  }
});

test("viewer-mode ChangesReview with empty this.services resolves and opens cross-service targets from goddard.services / activeDiff", async () => {
  resetHerdrMock();
  const state = globalThis.__HERDR_TEST_MOCK__;
  const tmpRoot = await createTempDir("herdr-review-cross-svc-");
  const { invalidateServiceSymbolIndex } = await import("../mods/changes-review/symbol-index.js");
  try {
    const ordersRoot = path.join(tmpRoot, "orders-svc");
    const billingRoot = path.join(tmpRoot, "billing-svc");
    await fs.mkdir(path.join(ordersRoot, "src"), { recursive: true });
    await fs.mkdir(path.join(billingRoot, "src"), { recursive: true });

    const ordersFile = path.join(ordersRoot, "src", "checkout.ts");
    const billingFile = path.join(billingRoot, "src", "invoice.ts");
    const ordersSource = [
      "export function finalizeOrder(amount: number) {",
      "  return issueBillingInvoice(amount);",
      "}",
    ].join("\n");
    const billingSource = [
      "export function issueBillingInvoice(amount: number) {",
      "  return { total: amount };",
      "}",
    ].join("\n");
    await fs.writeFile(ordersFile, ordersSource, "utf8");
    await fs.writeFile(billingFile, billingSource, "utf8");

    state.readTextFileImpl = async (p) => {
      try { return await fs.readFile(p, "utf8"); } catch { return null; }
    };
    const execCalls = [];
    state.execImpl = async (cmd, args, opts) => {
      execCalls.push({ cmd, args, opts });
      if ((cmd === "rg" && args.includes("-l")) || (cmd === "git" && args.includes("grep"))) {
        if (opts?.cwd === billingRoot) return { code: 0, stdout: "src/invoice.ts\n", stderr: "" };
        return { code: 1, stdout: "", stderr: "" };
      }
      if (cmd === "git" && args.includes("ls-files")) {
        if (opts?.cwd === ordersRoot) return { code: 0, stdout: "src/checkout.ts\n", stderr: "" };
        if (opts?.cwd === billingRoot) return { code: 0, stdout: "src/invoice.ts\n", stderr: "" };
      }
      return { code: 127, stdout: "", stderr: "not found" };
    };
    state.spaces = [{ id: "space-review", active: true, tabs: [] }];
    state.panes = [];
    state.runCalls = [];
    state.sharedData["goddard.services"] = {
      tabId: "tab-agent-1",
      workspaceRoot: tmpRoot,
      services: [
        { id: "svc-orders", name: "orders", root: ordersRoot },
      ],
      candidates: [
        { id: "svc-billing", name: "billing", root: billingRoot },
      ],
    };
    state.sharedData["changes-review.activeDiff"] = {
      "space-review": {
        openFileKey: "svc-orders::src/checkout.ts",
        on: "ssh://devbox",
        services: [
          { id: "svc-orders", name: "orders", root: ordersRoot },
          { id: "svc-billing", name: "billing", root: billingRoot },
        ],
      },
    };

    const { default: ChangesReview } = await import("../mods/changes-review/main.js");
    const openFile = {
      repoRoot: ordersRoot,
      path: "src/checkout.ts",
      serviceId: "svc-orders",
      serviceName: "orders",
    };
    const openedCalls = [];
    const pendingTasks = [];
    const fakeView = {
      _viewerClosed: false,
      hostIsWindows: false,
      reviewNavSeq: 0,
      rows: [
        { kind: "@", text: "@@ -1,3 +1,3 @@" },
        { kind: "+", number: 2, text: "  return issueBillingInvoice(amount);" },
      ],
      diffViewportHeight: 300,
      diffScrollPx: 0,
      services: [], // Viewer-mode instance has empty local this.services
      getSessionContext() { return { spaceId: "space-review" }; },
      clearReviewNavLoading() {},
      setReviewNavNotice() {},
      triggerReviewTemporaryHighlight() {},
      openFileTabFromReview(payload) { openedCalls.push(payload); },
      collectReviewNavServices: ChangesReview.prototype.collectReviewNavServices,
      openReviewNavTarget: ChangesReview.prototype.openReviewNavTarget,
    };
    const fakeCx = {
      notify() {},
      focus() {},
      spawn(fn) { pendingTasks.push(fn(fakeCx)); },
    };

    // 1. Direct openReviewNavTarget with only filePath + line resolves target service metadata from activeDiff/goddard.services
    ChangesReview.prototype.openReviewNavTarget.call(
      fakeView,
      { filePath: billingFile, line: 1, column: 17, symbol: "issueBillingInvoice" },
      openFile,
      { offsets: [0, 26], totalHeight: 52 },
      fakeCx,
    );
    assert.equal(openedCalls.length, 1);
    assert.equal(openedCalls[0].root, billingRoot);
    assert.equal(openedCalls[0].serviceId, "svc-billing");
    assert.equal(openedCalls[0].serviceName, "billing");
    assert.equal(openedCalls[0].on, "ssh://devbox");

    // 2. End-to-end handleReviewTokenClick resolves cross-service symbol despite empty this.services
    openedCalls.length = 0;
    ChangesReview.prototype.handleReviewTokenClick.call(
      fakeView,
      { side: "new", line: 2, col: 12, symbol: "issueBillingInvoice" },
      openFile,
      { offsets: [0, 26], totalHeight: 52 },
      fakeCx,
    );
    await Promise.all(pendingTasks);

    assert.equal(openedCalls.length, 1, "handleReviewTokenClick should open cross-service definition tab");
    assert.equal(openedCalls[0].path, billingFile);
    assert.equal(openedCalls[0].root, billingRoot);
    assert.equal(openedCalls[0].serviceId, "svc-billing");
    assert.equal(openedCalls[0].serviceName, "billing");
    assert.equal(openedCalls[0].on, "ssh://devbox");
  } finally {
    invalidateServiceSymbolIndex?.(path.join(tmpRoot, "orders-svc"));
    invalidateServiceSymbolIndex?.(path.join(tmpRoot, "billing-svc"));
    await cleanupTempDir(tmpRoot);
  }
});

test("extractNavContext does not mark import type identifiers as declaration signatures", () => {
  const src = 'import type Foo from "./missing";\nconst x: Foo = 1;\n';
  const ctx = extractNavContext(src, 1, 13, "/repo/src/a.ts"); // `Foo` in `import type Foo`
  assert.ok(ctx);
  assert.equal(ctx.symbol, "Foo");
  assert.equal(ctx.isImportLine, true);
  assert.equal(ctx.isDeclarationSignature, false);
});
