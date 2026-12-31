import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { execFile, execFileSync } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import moduleApi from "node:module";

let activeCx = null;

class FakeInputState {
  constructor(opts = {}) {
    this._val = typeof opts.value === "string" ? opts.value : "";
    this._range = { start: this._val.length, end: this._val.length };
    this._focused = false;
    this._released = false;
    this._handlers = { change: [], submit: [], focus: [], blur: [] };
  }

  value() {
    return this._val;
  }

  set_value(next) {
    this._val = typeof next === "string" ? next : "";
    const len = this._val.length;
    this._range = { start: len, end: len };
    for (const fn of this._handlers.change) {
      fn({}, activeCx);
    }
  }

  selected_range() {
    return { ...this._range };
  }

  set_selected_range(range) {
    if (range && typeof range === "object") {
      this._range = { start: range.start, end: range.end };
    }
  }

  on(event, fn) {
    if (!this._handlers[event]) this._handlers[event] = [];
    this._handlers[event].push(fn);
    return true;
  }

  set_soft_wrap() {}
  set_auto_grow() {}

  is_focused() {
    return this._focused;
  }

  focus() {
    this._focused = true;
  }

  blur() {
    this._focused = false;
  }

  release() {
    this._released = true;
  }
}

const mockState = {
  spaces: [],
  panes: [],
  focused: null,
  terminals: [],
  agents: [],
  sharedData: {},
  props: null,
  layout: {
    id: "root",
    children: [
      {
        id: "panel",
        hidden: false,
        children: [
          {
            id: "panel-body",
            active: "changes",
            children: [{ id: "changes", content: { mod: "changes-review" } }],
          },
        ],
      },
    ],
  },
  windowInfo: { platform: "linux", active: true, visible: true },
  home: "",
  appHome: "",
  hcCalls: [],
  hcImpl: null,
  execCalls: [],
  execImpl: null,
  notifyCalls: [],
  runCalls: [],
  setSharedCalls: [],
  openUrlCalls: [],
  watchHandles: [],
};

globalThis.__CHANGES_REVIEW_FUNC_MOCK__ = mockState;
globalThis.__CHANGES_REVIEW_FAKE_INPUT__ = FakeInputState;
globalThis.__CHANGES_REVIEW_EXEC_FILE__ = execFile;

moduleApi.registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      specifier === "herdr" ||
      specifier === "gpui-kit" ||
      specifier === "gpui-base" ||
      specifier === "fs/promises"
    ) {
      return { shortCircuit: true, url: `reviewfunc:${specifier}` };
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url === "reviewfunc:fs/promises") {
      return {
        shortCircuit: true,
        format: "module",
        source: `
          import * as realFs from "node:fs/promises";
          export * from "node:fs/promises";
          export async function exists(p) {
            try { await realFs.access(p); return true; } catch { return false; }
          }
        `,
      };
    }
    if (url === "reviewfunc:gpui-kit") {
      return {
        shortCircuit: true,
        format: "module",
        source: `
          function makeEl(kind, arg) {
            const el = {
              _kind: kind,
              _arg: arg,
              _id: null,
              _tooltip: null,
              _children: [],
              _handlers: {},
            };
            const proxy = new Proxy(el, {
              get(target, prop) {
                if (prop in target) return target[prop];
                if (prop === "id") return (v) => { target._id = v; return proxy; };
                if (prop === "tooltip") return (v) => { target._tooltip = v; return proxy; };
                if (prop === "child") return (c) => { if (c !== null && c !== undefined) target._children.push(c); return proxy; };
                if (prop === "children") return (arr) => { if (Array.isArray(arr)) target._children.push(...arr); return proxy; };
                if (prop === "when") return (cond, fn) => { if (cond && typeof fn === "function") fn(proxy); return proxy; };
                if (prop === "when_some") return (val, fn) => { if (val != null && typeof fn === "function") fn(proxy, val); return proxy; };
                if (prop === "on_click") return (fn) => { target._handlers.click = fn; return proxy; };
                if (prop === "on_size_change") return (fn) => { target._handlers.size_change = fn; return proxy; };
                if (prop === "on_key_down") return (fn) => { target._handlers.key_down = fn; return proxy; };
                if (prop === "on_mouse_down") return (_btn, fn) => { target._handlers.mouse_down = fn; return proxy; };
                if (prop === "on_mouse_move") return (fn) => { target._handlers.mouse_move = fn; return proxy; };
                if (prop === "on_mouse_up") return (fn) => { target._handlers.mouse_up = fn; return proxy; };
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
    if (url === "reviewfunc:gpui-base") {
      return {
        shortCircuit: true,
        format: "module",
        source: `
          import { div } from "gpui-kit";
          export const v_flex = () => div();
          export const h_flex = () => div();
          export const Input = { new: () => div() };
          export const Textarea = { new: () => div() };
          export const Scrollbar = { vertical: () => div(), horizontal: () => div() };
          export const TextView = { markdown: () => div() };
          export const ScrollHandle = {
            new: () => ({
              _released: false,
              scroll_to_item() {},
              offset() { return { x: 0, y: 0 }; },
              viewport_size() { return { width: 800, height: 600 }; },
              content_size() { return { width: 800, height: 600 }; },
              release() { this._released = true; },
            }),
          };
          export const InputState = {
            new: (opts) => new globalThis.__CHANGES_REVIEW_FAKE_INPUT__(opts),
          };
          export const TextareaState = {
            new: (opts) => new globalThis.__CHANGES_REVIEW_FAKE_INPUT__(opts),
          };
        `,
      };
    }
    if (url === "reviewfunc:herdr") {
      return {
        shortCircuit: true,
        format: "module",
        source: `
          import * as realFs from "node:fs/promises";
          const st = () => globalThis.__CHANGES_REVIEW_FUNC_MOCK__;
          export const spaces = () => st().spaces;
          export const panes = () => st().panes;
          export const focused = () => st().focused;
          export const terminals = () => st().terminals;
          export const agents = () => st().agents;
          export const props = () => st().props;
          export const layout = () => st().layout;
          export const window = () => st().windowInfo;
          export const home = () => st().home;
          export const appHome = () => st().appHome;
          export const settings = () => ({ zoom: 1, font_family: "monospace", ui_font: "sans-serif" });
          export const theme = () => new Proxy({ is_dark: true }, {
            get: (t, k) => (k in t ? t[k] : "#1e1e1e"),
          });
          export const shared = (k) => (k ? st().sharedData[k] : st().sharedData);
          export const setShared = (k, v) => {
            st().setSharedCalls.push({ key: k, value: v });
            st().sharedData[k] = v;
          };
          export const run = (cmd, args) => { st().runCalls.push({ cmd, args }); return null; };
          export const notify = (arg) => { st().notifyCalls.push(arg); return "toast-1"; };
          export const readTextFile = async (p) => realFs.readFile(p, "utf8");
          export const exec = async (cmd, args, opts = {}) => {
            st().execCalls.push({ cmd, args, opts });
            if (typeof st().execImpl === "function") {
              return st().execImpl(cmd, args, opts);
            }
            return await new Promise((resolve) => {
              globalThis.__CHANGES_REVIEW_EXEC_FILE__(
                cmd,
                Array.isArray(args) ? args : [],
                {
                  cwd: opts?.cwd || undefined,
                  timeout: opts?.timeout || 15000,
                  maxBuffer: 16 * 1024 * 1024,
                  encoding: "utf8",
                },
                (err, stdout, stderr) => {
                  if (!err) {
                    resolve({ code: 0, stdout: String(stdout || ""), stderr: String(stderr || "") });
                    return;
                  }
                  const code = typeof err.code === "number"
                    ? err.code
                    : (typeof err.status === "number" ? err.status : 1);
                  resolve({
                    code,
                    stdout: String(stdout || ""),
                    stderr: String(stderr || err.message || ""),
                  });
                },
              );
            });
          };
          export const hc = async (args) => {
            st().hcCalls.push(args);
            if (typeof st().hcImpl === "function") {
              return st().hcImpl(args);
            }
            return { code: 0, stdout: "", stderr: "" };
          };
          export const watchFolder = (rawRoot) => {
            let resolveFn;
            const p = new Promise((r) => { resolveFn = r; });
            p.rawRoot = rawRoot;
            p.resolved = false;
            p.cancel = () => {
              if (!p.resolved) {
                p.resolved = true;
                resolveFn([]);
              }
            };
            p.close = p.cancel;
            p._trigger = (changed) => {
              if (!p.resolved) {
                p.resolved = true;
                resolveFn(Array.isArray(changed) ? changed : []);
              }
            };
            st().watchHandles.push(p);
            return p;
          };
        `,
      };
    }
    return nextLoad(url, context);
  },
});

const { default: ChangesReview } = await import("../mods/changes-review/main.js");

function createFakeCx() {
  const afterTasks = [];
  const everyTasks = [];
  const spawned = [];
  let notifyCount = 0;

  const cx = {
    get notifyCount() {
      return notifyCount;
    },
    afterTasks,
    everyTasks,
    notify() {
      notifyCount += 1;
    },
    focus_handle() {
      return { focus() {} };
    },
    stop_propagation() {},
    open_url(url) {
      mockState.openUrlCalls.push(url);
    },
    sleep(ms) {
      return new Promise((r) => setTimeout(r, Math.min(Number(ms) || 0, 10)));
    },
    spawn(fn) {
      const p = Promise.resolve().then(() => fn(cx));
      spawned.push(p);
      return p;
    },
    timer: {
      after(ms, fn) {
        const task = {
          ms,
          fn,
          cancelled: false,
          ran: false,
          cancel() {
            this.cancelled = true;
          },
        };
        afterTasks.push(task);
        return task;
      },
      every(ms, fn) {
        const task = {
          ms,
          fn,
          cancelled: false,
          cancel() {
            this.cancelled = true;
          },
        };
        everyTasks.push(task);
        return task;
      },
    },
    async flush({ maxRounds = 12, maxAfterMs = 100 } = {}) {
      for (let round = 0; round < maxRounds; round += 1) {
        let didWork = false;
        const ready = afterTasks.filter((t) => !t.cancelled && !t.ran && t.ms <= maxAfterMs);
        for (const t of ready) {
          t.ran = true;
          didWork = true;
          t.fn(cx);
        }
        await new Promise((r) => setTimeout(r, 5));
        const moreReady = afterTasks.some((t) => !t.cancelled && !t.ran && t.ms <= maxAfterMs);
        if (!didWork && !moreReady) break;
      }
    },
  };

  activeCx = cx;
  return cx;
}

async function waitForRefreshIdle(view, cx, opts = {}) {
  const { timeoutMs = 15000, minGen = 1 } = typeof opts === "number" ? { timeoutMs: opts } : opts;
  const start = Date.now();
  await cx.flush({ maxAfterMs: 100 });
  while (Date.now() - start < timeoutMs) {
    if (view.refreshGen >= minGen && !view.loading && view.activeRefreshCount === 0 && view.hasLoadedOnce) {
      await cx.flush({ maxAfterMs: 100 });
      if (view.refreshGen >= minGen && !view.loading && view.activeRefreshCount === 0) return;
    }
    await new Promise((r) => setTimeout(r, 20));
    await cx.flush({ maxAfterMs: 100 });
  }
  throw new Error(
    `Timed out waiting for ChangesReview refresh idle (gen=${view.refreshGen}/${minGen}, loading=${view.loading}, activeRefreshCount=${view.activeRefreshCount}, phase=${view.refreshPhase}, error=${view.error})`,
  );
}

async function waitForViewerIdle(viewer, cx, { timeoutMs = 10000, expectedOpenKey = null } = {}) {
  const start = Date.now();
  await cx.flush({ maxAfterMs: 100 });
  while (Date.now() - start < timeoutMs) {
    const keyMatches = !expectedOpenKey || viewer.open === expectedOpenKey;
    if (!viewer.viewerLoading && keyMatches && Array.isArray(viewer.rows) && viewer.rows.length > 0) {
      return;
    }
    if (!viewer.viewerLoading && keyMatches && viewer.viewerNote) return;
    await new Promise((r) => setTimeout(r, 15));
    await cx.flush({ maxAfterMs: 100 });
  }
  throw new Error(
    `Timed out waiting for ChangesReview viewer idle (viewerLoading=${viewer.viewerLoading}, open=${viewer.open}, rows=${viewer.rows?.length}, note=${viewer.viewerNote})`,
  );
}

function collectTreeText(node, out = []) {
  if (node == null) return out;
  if (typeof node === "string" || typeof node === "number") {
    out.push(String(node));
    return out;
  }
  if (Array.isArray(node._children)) {
    for (const ch of node._children) collectTreeText(ch, out);
  }
  return out;
}

function findNodeById(node, id) {
  if (!node || typeof node !== "object") return null;
  if (node._id === id) return node;
  if (Array.isArray(node._children)) {
    for (const ch of node._children) {
      const found = findNodeById(ch, id);
      if (found) return found;
    }
  }
  return null;
}

const GIT_ENV = {
  ...process.env,
  GIT_AUTHOR_NAME: "Functional Test",
  GIT_AUTHOR_EMAIL: "func-test@example.com",
  GIT_COMMITTER_NAME: "Functional Test",
  GIT_COMMITTER_EMAIL: "func-test@example.com",
};

function runGit(cwd, args) {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    env: GIT_ENV,
  }).trim();
}

function encodeClaudeSlug(cwd) {
  return String(cwd || "").trim().replace(/[\\/]+$/, "").replace(/[^a-zA-Z0-9-]/g, "-");
}

async function writeClaudeSessionFixture(homeDir, { pid, sessionId, cwd, events }) {
  const sessionsDir = path.join(homeDir, ".claude", "sessions");
  const slug = encodeClaudeSlug(cwd);
  const projectDir = path.join(homeDir, ".claude", "projects", slug);
  await fs.mkdir(sessionsDir, { recursive: true });
  await fs.mkdir(projectDir, { recursive: true });
  await fs.writeFile(
    path.join(sessionsDir, `${pid}.json`),
    JSON.stringify({ pid, sessionId, cwd }),
    "utf8",
  );
  const jsonlPath = path.join(projectDir, `${sessionId}.jsonl`);
  const lines = events.map((ev) => JSON.stringify(ev)).join("\n") + "\n";
  await fs.writeFile(jsonlPath, lines, "utf8");
  return jsonlPath;
}

async function createRepoWithOrigin(baseTmp, name, defaultBranch = "main") {
  const bareDir = path.join(baseTmp, "origins", `${name}.git`);
  const seedDir = path.join(baseTmp, "seeds", name);
  const repoDir = path.join(baseTmp, "projects", name);
  await fs.mkdir(path.dirname(bareDir), { recursive: true });
  await fs.mkdir(seedDir, { recursive: true });
  await fs.mkdir(path.dirname(repoDir), { recursive: true });

  runGit(baseTmp, ["init", "--bare", `--initial-branch=${defaultBranch}`, bareDir]);
  runGit(baseTmp, ["init", `--initial-branch=${defaultBranch}`, seedDir]);
  await fs.writeFile(path.join(seedDir, "README.md"), `# ${name}\n`, "utf8");
  await fs.mkdir(path.join(seedDir, "src"), { recursive: true });
  const initialFile = name.includes("wallet") ? "wallet.js" : name.includes("business") ? "api.js" : "index.js";
  await fs.writeFile(path.join(seedDir, "src", initialFile), `export const base = "${name}";\n`, "utf8");
  runGit(seedDir, ["add", "."]);
  runGit(seedDir, ["commit", "-m", "initial commit"]);
  runGit(seedDir, ["remote", "add", "origin", bareDir]);
  runGit(seedDir, ["push", "-u", "origin", defaultBranch]);

  runGit(baseTmp, ["clone", "--branch", defaultBranch, bareDir, repoDir]);
  return { bareDir, seedDir, repoDir, defaultBranch };
}

function resetHarness({
  homeDir,
  appHomeDir,
  spaceFolder,
  paneCwd = spaceFolder,
  spaceId = "sp-func",
  tabId = "tb-func",
  termAddr = "t1",
  agentStatus = "idle",
  agentTurn = 1,
  reviewTab = null,
}) {
  mockState.home = homeDir;
  mockState.appHome = appHomeDir;
  mockState.sharedData = {};
  mockState.props = null;
  mockState.focused = { pane: "p1", space: spaceId, tab: tabId };
  mockState.hcCalls = [];
  mockState.hcImpl = null;
  mockState.execCalls = [];
  mockState.execImpl = null;
  mockState.notifyCalls = [];
  mockState.runCalls = [];
  mockState.setSharedCalls = [];
  mockState.openUrlCalls = [];
  for (const w of mockState.watchHandles) w.cancel();
  mockState.watchHandles = [];

  const tabs = [{ id: tabId, name: "Agent Session", active: !reviewTab?.active }];
  if (reviewTab) tabs.push(reviewTab);

  mockState.spaces = [
    {
      id: spaceId,
      name: "workspace",
      folder: spaceFolder,
      machine: null,
      active: true,
      tabs,
    },
  ];
  mockState.panes = [
    { pane: "p1", tab: tabId, terminal: termAddr, cwd: paneCwd, labels: {} },
    ...(reviewTab
      ? [{ pane: "p-rev", tab: reviewTab.id, terminal: null, mod: "changes-review", labels: {} }]
      : []),
  ];
  mockState.agents = [
    { address: termAddr, pane: "p1", tab: tabId, status: agentStatus, app: "claude-code", turn: agentTurn },
  ];
  mockState.terminals = [{ address: termAddr, turn: agentTurn, status: agentStatus, labels: {} }];
  mockState.layout = {
    id: "root",
    children: [
      {
        id: "panel",
        hidden: false,
        children: [
          {
            id: "panel-body",
            active: "changes",
            children: [{ id: "changes", content: { mod: "changes-review" } }],
          },
        ],
      },
    ],
  };
}

let testCounter = 0;
function uniqueTabId(prefix) {
  testCounter += 1;
  return `${prefix}-${Date.now()}-${testCounter}`;
}

describe("ChangesReview end-to-end functional flows", () => {
  it("shows multi-service linked worktrees with colliding folder names against each origin/<base> via merge-base and renders diffs in viewer", async () => {
    const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "herdr-cr-func1-"));
    let panelView = null;
    let viewerView = null;
    try {
      const homeDir = path.join(tmpRoot, "home");
      const appHomeDir = path.join(tmpRoot, "app-home");
      await fs.mkdir(homeDir, { recursive: true });
      await fs.mkdir(appHomeDir, { recursive: true });

      const wallet = await createRepoWithOrigin(tmpRoot, "ms-wallet", "development");
      const biz = await createRepoWithOrigin(tmpRoot, "ms-business-api", "main");
      const untouched = await createRepoWithOrigin(tmpRoot, "ms-untouched", "main");

      // Create external worktrees for BOTH services with colliding folder basename `feat-p2p`
      const wtWallet = path.join(tmpRoot, "worktrees", "ms-wallet", "feat-p2p");
      const wtBiz = path.join(tmpRoot, "worktrees", "ms-business-api", "feat-p2p");
      await fs.mkdir(path.dirname(wtWallet), { recursive: true });
      await fs.mkdir(path.dirname(wtBiz), { recursive: true });
      runGit(wallet.repoDir, ["worktree", "add", "-b", "feat/p2p-wallet", wtWallet, "origin/development"]);
      runGit(biz.repoDir, ["worktree", "add", "-b", "feat/p2p-biz", wtBiz, "origin/main"]);

      // Advance upstream origin branches AFTER worktree creation -> merge-base must exclude these files!
      await fs.writeFile(path.join(wallet.seedDir, "upstream-wallet.txt"), "newer upstream wallet commit\n", "utf8");
      runGit(wallet.seedDir, ["add", "."]);
      runGit(wallet.seedDir, ["commit", "-m", "upstream wallet commit"]);
      runGit(wallet.seedDir, ["push", "origin", "development"]);
      runGit(wallet.repoDir, ["fetch", "origin"]);

      await fs.writeFile(path.join(biz.seedDir, "upstream-biz.txt"), "newer upstream biz commit\n", "utf8");
      runGit(biz.seedDir, ["add", "."]);
      runGit(biz.seedDir, ["commit", "-m", "upstream biz commit"]);
      runGit(biz.seedDir, ["push", "origin", "main"]);
      runGit(biz.repoDir, ["fetch", "origin"]);

      // Noise edits in untouched main checkouts & ms-untouched
      await fs.writeFile(path.join(wallet.repoDir, "main-wallet-dirty.txt"), "unrelated main wallet edit\n", "utf8");
      await fs.writeFile(path.join(biz.repoDir, "main-biz-dirty.txt"), "unrelated main biz edit\n", "utf8");
      await fs.writeFile(path.join(untouched.repoDir, "untouched-dirty.txt"), "unrelated service edit\n", "utf8");

      // Agent work inside wtWallet: 1 committed change + 1 untracked file
      await fs.writeFile(path.join(wtWallet, "src", "wallet.js"), 'export const base = "ms-wallet";\nexport const p2p = true;\n', "utf8");
      runGit(wtWallet, ["add", "src/wallet.js"]);
      runGit(wtWallet, ["commit", "-m", "feat: p2p wallet change"]);
      await fs.writeFile(path.join(wtWallet, "src", "new-wallet.js"), "export const createdByAgent = 1;\n", "utf8");

      // Agent work inside wtBiz: uncommitted change
      await fs.writeFile(path.join(wtBiz, "src", "api.js"), 'export const base = "ms-business-api";\nexport const endpoint = "/v2/p2p";\n', "utf8");

      const expectedWalletMergeBase = runGit(wtWallet, ["merge-base", "HEAD", "origin/development"]);
      const expectedBizMergeBase = runGit(wtBiz, ["merge-base", "HEAD", "origin/main"]);

      // Claude Code PID session + JSONL transcript
      await writeClaudeSessionFixture(homeDir, {
        pid: 54321,
        sessionId: "sess-func-1",
        cwd: wallet.repoDir,
        events: [
          {
            type: "assistant",
            message: {
              content: [
                {
                  type: "tool_use",
                  name: "Bash",
                  input: { command: `git -C "${wallet.repoDir}" worktree add -b feat/p2p-wallet "${wtWallet}" origin/development` },
                },
                {
                  type: "tool_use",
                  name: "Bash",
                  input: { command: `cd "${biz.repoDir}" && git worktree add -b feat/p2p-biz "${wtBiz}" origin/main` },
                },
                {
                  type: "tool_use",
                  name: "Edit",
                  input: { file_path: path.join(wtWallet, "src", "wallet.js") },
                },
                {
                  type: "tool_use",
                  name: "Write",
                  input: { file_path: path.join(wtWallet, "src", "new-wallet.js") },
                },
                {
                  type: "tool_use",
                  name: "Edit",
                  input: { file_path: path.join(wtBiz, "src", "api.js") },
                },
                {
                  // Read-only access to ms-untouched MUST NOT drag ms-untouched into Review
                  type: "tool_use",
                  name: "Read",
                  input: { file_path: path.join(untouched.repoDir, "README.md") },
                },
              ],
            },
          },
        ],
      });

      const tabId = uniqueTabId("tb-func1");
      resetHarness({
        homeDir,
        appHomeDir,
        spaceFolder: wallet.repoDir,
        paneCwd: wallet.repoDir,
        tabId,
      });
      mockState.hcImpl = async (args) => {
        if (args[0] === "get") {
          return {
            code: 0,
            stdout: JSON.stringify({ foreground: { pid: 54321, name: "claude", cwd: wallet.repoDir } }),
            stderr: "",
          };
        }
        return { code: 0, stdout: "", stderr: "" };
      };

      const cx = createFakeCx();
      panelView = new ChangesReview();
      panelView.init(null, cx);
      await waitForRefreshIdle(panelView, cx);

      const filePaths = panelView.files.map((f) => `${f.serviceName}:${f.path}`).sort();
      assert.deepEqual(
        filePaths.map((s) => s.split(":")[1]).sort(),
        ["src/api.js", "src/new-wallet.js", "src/wallet.js"],
        `expected only worktree edits, got ${JSON.stringify(filePaths)}`,
      );

      const walletCommitted = panelView.files.find((f) => f.path === "src/wallet.js");
      const walletUntracked = panelView.files.find((f) => f.path === "src/new-wallet.js");
      const bizModified = panelView.files.find((f) => f.path === "src/api.js");
      assert.ok(walletCommitted && walletUntracked && bizModified);
      assert.equal(walletCommitted.baseRef, "origin/development");
      assert.equal(walletCommitted.baseHash, expectedWalletMergeBase);
      assert.equal(walletUntracked.baseRef, "origin/development");
      assert.equal(bizModified.baseRef, "origin/main");
      assert.equal(bizModified.baseHash, expectedBizMergeBase);
      assert.notEqual(walletCommitted.serviceId, bizModified.serviceId);
      assert.equal(panelView.hiddenPreExistingCount, 0);

      // Assert no upstream-only or dirty-main-checkout files leaked in
      for (const f of panelView.files) {
        assert.equal(f.path.includes("upstream-"), false);
        assert.equal(f.path.includes("dirty"), false);
      }

      const panelTree = panelView.render(cx);
      const allPanelText = collectTreeText(panelTree).join(" | ");
      const scopeBar = findNodeById(panelTree, "worktree-scope-bar");
      assert.ok(scopeBar, "expected #worktree-scope-bar to render");
      const scopeText = collectTreeText(scopeBar).join(" ");
      assert.match(scopeText, /Worktrees \(2\)/);
      assert.match(allPanelText, /3 files/);

      // End-to-end panel -> activeDiff -> Viewer diff rendering for both worktree services
      const payload1 = panelView.openReviewTabForFile(walletCommitted, { create: true });
      assert.ok(payload1?.openFile);
      const viewerRun = mockState.runCalls.find((r) => r.cmd === "tab.new");
      assert.ok(viewerRun?.args?.props, "expected openReviewTabForFile to dispatch tab.new viewer props");

      const viewerCx = createFakeCx();
      mockState.props = viewerRun.args.props;
      viewerView = new ChangesReview();
      viewerView.init(viewerRun.args.props, viewerCx);
      viewerView.loadViewerDiffNow(payload1, viewerCx, { forceScrollTop: true });
      await waitForViewerIdle(viewerView, viewerCx, { expectedOpenKey: walletCommitted.key });

      const walletViewerTree = viewerView.render(viewerCx);
      assert.match(collectTreeText(walletViewerTree).join(" "), /vs origin\/development/);
      const walletLinesText = viewerView.rows.map((r) => `${r.text || ""}`).join("\n");
      assert.match(walletLinesText, /export const p2p = true;/);
      assert.doesNotMatch(walletLinesText, /newer upstream wallet commit/);

      // Switch viewer to ms-business-api worktree file
      mockState.spaces[0].tabs.push({ id: "tb-rev-1", name: viewerRun.args.name, active: false });
      mockState.panes.push({ pane: "p-rev-1", tab: "tb-rev-1", terminal: null, mod: "changes-review", labels: {} });
      const payload2 = panelView.openReviewTabForFile(bizModified, { create: false });
      assert.ok(payload2?.openFile, "expected existing review tab update payload for ms-business-api");
      assert.ok(mockState.runCalls.some((r) => r.cmd === "tab.rename" && r.args?.id === "tb-rev-1"));
      viewerView.loadViewerDiffNow(payload2, viewerCx, { forceScrollTop: true });
      await waitForViewerIdle(viewerView, viewerCx, { expectedOpenKey: bizModified.key });
      const bizViewerTree = viewerView.render(viewerCx);
      assert.match(collectTreeText(bizViewerTree).join(" "), /vs origin\/main/);
      const bizLinesText = viewerView.rows.map((r) => `${r.text || ""}`).join("\n");
      assert.match(bizLinesText, /\/v2\/p2p/);
      assert.doesNotMatch(bizLinesText, /newer upstream biz commit/);
    } finally {
      panelView?.close?.();
      viewerView?.close?.();
      await fs.rm(tmpRoot, { recursive: true, force: true });
    }
  });

  it("discovers sibling worktree edits even when workspaceRoot itself is already a linked worktree", async () => {
    const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "herdr-cr-func2-"));
    let view = null;
    try {
      const homeDir = path.join(tmpRoot, "home");
      const appHomeDir = path.join(tmpRoot, "app-home");
      await fs.mkdir(homeDir, { recursive: true });
      await fs.mkdir(appHomeDir, { recursive: true });

      const wallet = await createRepoWithOrigin(tmpRoot, "ms-wallet", "development");
      const biz = await createRepoWithOrigin(tmpRoot, "ms-business-api", "main");
      const untouched = await createRepoWithOrigin(tmpRoot, "ms-untouched", "main");

      // Note: wtWallet sits next to main repos or in external folder, while spaceFolder IS wtWallet!
      const wtWallet = path.join(tmpRoot, "worktrees", "ms-wallet", "feat-direct");
      const wtBiz = path.join(tmpRoot, "worktrees", "ms-business-api", "feat-direct");
      await fs.mkdir(path.dirname(wtWallet), { recursive: true });
      await fs.mkdir(path.dirname(wtBiz), { recursive: true });
      runGit(wallet.repoDir, ["worktree", "add", "-b", "feat/direct-w", wtWallet, "origin/development"]);
      runGit(biz.repoDir, ["worktree", "add", "-b", "feat/direct-b", wtBiz, "origin/main"]);

      // Dirty files in main checkouts & untouched
      await fs.writeFile(path.join(wallet.repoDir, "main-dirty.txt"), "ignore\n", "utf8");
      await fs.writeFile(path.join(biz.repoDir, "biz-main-dirty.txt"), "ignore\n", "utf8");
      await fs.writeFile(path.join(untouched.repoDir, "untouched.txt"), "ignore\n", "utf8");

      // Agent edits across BOTH worktrees while workspaceRoot === wtWallet
      await fs.writeFile(path.join(wtWallet, "src", "wallet.js"), 'export const direct = "wallet";\n', "utf8");
      await fs.writeFile(path.join(wtBiz, "src", "api.js"), 'export const direct = "biz";\n', "utf8");

      await writeClaudeSessionFixture(homeDir, {
        pid: 65432,
        sessionId: "sess-func-2",
        cwd: wtWallet,
        events: [
          {
            type: "assistant",
            message: {
              content: [
                {
                  type: "tool_use",
                  name: "Bash",
                  input: { command: `git -C "${biz.repoDir}" worktree add -b feat/direct-b "${wtBiz}" origin/main` },
                },
                {
                  type: "tool_use",
                  name: "Edit",
                  input: { file_path: path.join(wtWallet, "src", "wallet.js") },
                },
                {
                  type: "tool_use",
                  name: "Edit",
                  input: { file_path: path.join(wtBiz, "src", "api.js") },
                },
              ],
            },
          },
        ],
      });

      const tabId = uniqueTabId("tb-func2");
      resetHarness({
        homeDir,
        appHomeDir,
        spaceFolder: wtWallet,
        paneCwd: wtWallet,
        tabId,
      });
      mockState.hcImpl = async (args) => {
        if (args[0] === "get") {
          return {
            code: 0,
            stdout: JSON.stringify({ foreground: { pid: 65432, name: "claude", cwd: wtWallet } }),
            stderr: "",
          };
        }
        return { code: 0, stdout: "", stderr: "" };
      };

      const cx = createFakeCx();
      view = new ChangesReview();
      view.init(null, cx);
      await waitForRefreshIdle(view, cx);

      assert.equal(view.workspaceIsDirectWorktree, true);
      const relPaths = view.files.map((f) => f.path).sort();
      assert.deepEqual(relPaths, ["src/api.js", "src/wallet.js"]);

      const tree = view.render(cx);
      const scopeBar = findNodeById(tree, "worktree-scope-bar");
      assert.ok(scopeBar);
      assert.match(collectTreeText(scopeBar).join(" "), /Worktrees \(2\)/);
    } finally {
      view?.close?.();
      await fs.rm(tmpRoot, { recursive: true, force: true });
    }
  });

  it("auto-refreshes via deferred 300ms timer on agent turn completion without synchronous render mutations, and watches .git/worktrees", async () => {
    const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "herdr-cr-func3-"));
    let view = null;
    try {
      const homeDir = path.join(tmpRoot, "home");
      const appHomeDir = path.join(tmpRoot, "app-home");
      await fs.mkdir(homeDir, { recursive: true });
      await fs.mkdir(appHomeDir, { recursive: true });

      const wallet = await createRepoWithOrigin(tmpRoot, "ms-wallet", "development");
      await writeClaudeSessionFixture(homeDir, {
        pid: 77777,
        sessionId: "sess-func-3",
        cwd: wallet.repoDir,
        events: [],
      });

      const tabId = uniqueTabId("tb-func3");
      resetHarness({
        homeDir,
        appHomeDir,
        spaceFolder: wallet.repoDir,
        paneCwd: wallet.repoDir,
        tabId,
        agentStatus: "working",
        agentTurn: 1,
      });
      mockState.hcImpl = async (args) => {
        if (args[0] === "get") {
          return {
            code: 0,
            stdout: JSON.stringify({ foreground: { pid: 77777, name: "claude", cwd: wallet.repoDir } }),
            stderr: "",
          };
        }
        return { code: 0, stdout: "", stderr: "" };
      };

      const cx = createFakeCx();
      view = new ChangesReview();
      view.init(null, cx);
      await waitForRefreshIdle(view, cx);
      assert.equal(view.files.length, 0);

      // Prime lastObservedAgentSig with working turn 1
      view.render(cx);

      // While agent works, create a linked worktree and edit a file + update JSONL
      const wtLive = path.join(tmpRoot, "worktrees", "ms-wallet", "feat-live");
      await fs.mkdir(path.dirname(wtLive), { recursive: true });
      runGit(wallet.repoDir, ["worktree", "add", "-b", "feat/live", wtLive, "origin/development"]);
      await fs.writeFile(path.join(wtLive, "src", "live-feature.js"), "export const live = true;\n", "utf8");
      await writeClaudeSessionFixture(homeDir, {
        pid: 77777,
        sessionId: "sess-func-3",
        cwd: wallet.repoDir,
        events: [
          {
            type: "assistant",
            message: {
              content: [
                {
                  type: "tool_use",
                  name: "Bash",
                  input: { command: `git -C "${wallet.repoDir}" worktree add -b feat/live "${wtLive}" origin/development` },
                },
                {
                  type: "tool_use",
                  name: "Write",
                  input: { file_path: path.join(wtLive, "src", "live-feature.js") },
                },
              ],
            },
          },
        ],
      });

      // Transition agent from working -> done (turn 2)
      mockState.agents[0].status = "done";
      mockState.agents[0].turn = 2;
      mockState.terminals[0].status = "done";
      mockState.terminals[0].turn = 2;

      const notifyBefore = cx.notifyCount;
      const setSharedBefore = mockState.setSharedCalls.length;
      const tasksBefore = cx.afterTasks.length;

      view.render(cx);

      assert.equal(cx.notifyCount, notifyBefore, "renderPanel must NOT call cx.notify synchronously");
      assert.equal(mockState.setSharedCalls.length, setSharedBefore, "renderPanel must NOT call setShared synchronously");
      const scheduled300 = cx.afterTasks.slice(tasksBefore).find((t) => t.ms === 300 && !t.cancelled);
      assert.ok(scheduled300, "expected a deferred 300ms refresh timer on agent working -> done");

      // Fire the 300ms deferred refresh and wait for completion
      const prevGen = view.refreshGen;
      await cx.flush({ maxAfterMs: 400 });
      await waitForRefreshIdle(view, cx, { minGen: prevGen + 1 });

      assert.deepEqual(
        view.files.map((f) => `${f.path}@${f.baseRef}`),
        ["src/live-feature.js@origin/development"],
      );

      // Verify watcher is armed on .git/worktrees and triggering index change schedules a debounced 800ms refresh
      const wtGitDirWatcher = mockState.watchHandles.find(
        (w) => !w.resolved && w.rawRoot.includes(".git/worktrees"),
      );
      assert.ok(wtGitDirWatcher, "expected watchFolder on .git/worktrees");

      const beforeWatchTasks = cx.afterTasks.length;
      wtGitDirWatcher._trigger([path.join(wallet.repoDir, ".git", "worktrees", "feat-live", "index")]);
      await new Promise((r) => setTimeout(r, 10));
      const watchTimer = cx.afterTasks.slice(beforeWatchTasks).find((t) => t.ms === 800 && !t.cancelled);
      assert.ok(watchTimer, "expected 800ms debounced refresh scheduled from .git/worktrees index event");
    } finally {
      view?.close?.();
      await fs.rm(tmpRoot, { recursive: true, force: true });
    }
  });

  it("preserves pre-existing filter inside main checkouts (!isWorktree) while hiding only prior dirty files", async () => {
    const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "herdr-cr-func4-"));
    let view = null;
    try {
      const homeDir = path.join(tmpRoot, "home");
      const appHomeDir = path.join(tmpRoot, "app-home");
      await fs.mkdir(homeDir, { recursive: true });
      await fs.mkdir(appHomeDir, { recursive: true });

      const wallet = await createRepoWithOrigin(tmpRoot, "ms-wallet", "development");
      // Dirty file existing BEFORE session starts (backdated prior to tab createdAt)
      const prePath = path.join(wallet.repoDir, "preexisting.txt");
      await fs.writeFile(prePath, "old dirty work\n", "utf8");
      const beforeSession = new Date(Date.now() - 60_000);
      await fs.utimes(prePath, beforeSession, beforeSession);
      await writeClaudeSessionFixture(homeDir, {
        pid: 88888,
        sessionId: "sess-func-4",
        cwd: wallet.repoDir,
        events: [],
      });

      const tabId = uniqueTabId("tb-func4");
      resetHarness({
        homeDir,
        appHomeDir,
        spaceFolder: wallet.repoDir,
        paneCwd: wallet.repoDir,
        tabId,
      });
      mockState.sharedData["goddard.flows"] = {
        [tabId]: { createdAt: Date.now() - 10_000 },
      };
      mockState.hcImpl = async (args) => {
        if (args[0] === "get") {
          return {
            code: 0,
            stdout: JSON.stringify({ foreground: { pid: 88888, name: "claude", cwd: wallet.repoDir } }),
            stderr: "",
          };
        }
        return { code: 0, stdout: "", stderr: "" };
      };

      const cx = createFakeCx();
      view = new ChangesReview();
      view.init(null, cx);
      await waitForRefreshIdle(view, cx);

      assert.equal(view.files.length, 0);
      assert.equal(view.hiddenPreExistingCount, 1);

      // Now the agent edits a new file in the main checkout during the session
      await fs.writeFile(path.join(wallet.repoDir, "src", "agent-main-edit.js"), "export const inMain = true;\n", "utf8");
      await writeClaudeSessionFixture(homeDir, {
        pid: 88888,
        sessionId: "sess-func-4",
        cwd: wallet.repoDir,
        events: [
          {
            type: "assistant",
            message: {
              content: [
                {
                  type: "tool_use",
                  name: "Write",
                  input: { file_path: path.join(wallet.repoDir, "src", "agent-main-edit.js") },
                },
              ],
            },
          },
        ],
      });

      const prevGen = view.refreshGen;
      view.refresh(cx, { force: true });
      await waitForRefreshIdle(view, cx, { minGen: prevGen + 1 });

      assert.deepEqual(view.files.map((f) => f.path), ["src/agent-main-edit.js"]);
      assert.equal(view.hiddenPreExistingCount, 1);
    } finally {
      view?.close?.();
      await fs.rm(tmpRoot, { recursive: true, force: true });
    }
  });

  it("never cross-diffs a local base branch (development) against origin/main when origin/development does not exist", async () => {
    const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "herdr-cr-func5-"));
    let view = null;
    try {
      const homeDir = path.join(tmpRoot, "home");
      const appHomeDir = path.join(tmpRoot, "app-home");
      await fs.mkdir(homeDir, { recursive: true });
      await fs.mkdir(appHomeDir, { recursive: true });

      const svc = await createRepoWithOrigin(tmpRoot, "ms-local-base", "main");
      // Checkout local `development` branch with commits ahead of `origin/main` and NO `origin/development` ref
      runGit(svc.repoDir, ["checkout", "-b", "development"]);
      await fs.writeFile(path.join(svc.repoDir, "dev-committed.js"), "export const committed = true;\n", "utf8");
      runGit(svc.repoDir, ["add", "dev-committed.js"]);
      runGit(svc.repoDir, ["commit", "-m", "local development commit"]);

      // Agent edits dev-wip.js
      await fs.writeFile(path.join(svc.repoDir, "dev-wip.js"), "export const wip = true;\n", "utf8");
      await writeClaudeSessionFixture(homeDir, {
        pid: 99999,
        sessionId: "sess-func-5",
        cwd: svc.repoDir,
        events: [
          {
            type: "assistant",
            message: {
              content: [
                {
                  type: "tool_use",
                  name: "Write",
                  input: { file_path: path.join(svc.repoDir, "dev-wip.js") },
                },
              ],
            },
          },
        ],
      });

      const tabId = uniqueTabId("tb-func5");
      resetHarness({
        homeDir,
        appHomeDir,
        spaceFolder: svc.repoDir,
        paneCwd: svc.repoDir,
        tabId,
      });
      // Anchor session start prior to agent writing dev-wip.js (as goddard-tabs does when creating the tab)
      mockState.sharedData["goddard.flows"] = {
        [tabId]: { createdAt: Date.now() - 10_000 },
      };
      mockState.hcImpl = async (args) => {
        if (args[0] === "get") {
          return {
            code: 0,
            stdout: JSON.stringify({ foreground: { pid: 99999, name: "claude", cwd: svc.repoDir } }),
            stderr: "",
          };
        }
        return { code: 0, stdout: "", stderr: "" };
      };

      const cx = createFakeCx();
      view = new ChangesReview();
      view.init(null, cx);
      await waitForRefreshIdle(view, cx);

      assert.deepEqual(view.files.map((f) => f.path), ["dev-wip.js"]);
      assert.notEqual(view.files[0]?.baseRef, "origin/main");
    } finally {
      view?.close?.();
      await fs.rm(tmpRoot, { recursive: true, force: true });
    }
  });

  it("caches review state per agent tab for instant zero-reload switching and lazily refreshes only when changes occur", async () => {
    const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "herdr-review-lazy-"));
    let view = null;
    try {
      const homeDir = path.join(tmpRoot, "home");
      const appHomeDir = path.join(tmpRoot, "appHome");
      const reposDir = path.join(tmpRoot, "repos");
      await fs.mkdir(homeDir, { recursive: true });
      await fs.mkdir(appHomeDir, { recursive: true });
      await fs.mkdir(reposDir, { recursive: true });

      const svcA = await createRepoWithOrigin(reposDir, "svc-a", "main");
      const svcB = await createRepoWithOrigin(reposDir, "svc-b", "main");

      await fs.writeFile(path.join(svcA.repoDir, "a-edit.js"), "export const aEdit = true;\n", "utf8");
      await fs.writeFile(path.join(svcB.repoDir, "b-edit.js"), "export const bEdit = true;\n", "utf8");

      const tabA = uniqueTabId("tb-lazy-a");
      const tabB = uniqueTabId("tb-lazy-b");
      resetHarness({
        homeDir,
        appHomeDir,
        spaceFolder: svcA.repoDir,
        paneCwd: svcA.repoDir,
        tabId: tabA,
      });
      mockState.spaces = [
        {
          id: "sp-1",
          name: "space",
          folder: svcA.repoDir,
          active: true,
          tabs: [
            { id: tabA, name: "Agent A", active: true },
            { id: tabB, name: "Agent B", active: false },
          ],
        },
      ];
      mockState.panes = [
        { pane: "p-a", tab: tabA, terminal: "t-a", cwd: svcA.repoDir, labels: {} },
        { pane: "p-b", tab: tabB, terminal: "t-b", cwd: svcB.repoDir, labels: {} },
      ];
      mockState.terminals = [
        { address: "t-a", cwd: svcA.repoDir, status: "idle", turn: 1 },
        { address: "t-b", cwd: svcB.repoDir, status: "working", turn: 1 },
      ];
      mockState.agents = [
        { address: "t-a", app: "claude", status: "idle", turn: 1, title: "Claude A" },
        { address: "t-b", app: "claude", status: "working", turn: 1, title: "Claude B" },
      ];
      mockState.sharedData["goddard.flows"] = {
        [tabA]: { createdAt: Date.now() - 10_000 },
        [tabB]: { createdAt: Date.now() - 10_000 },
      };

      const switchTo = (targetTabId) => {
        for (const tab of mockState.spaces[0].tabs) {
          tab.active = tab.id === targetTabId;
        }
        mockState.focused = targetTabId === tabA ? { pane: "p-a", tab: tabA } : { pane: "p-b", tab: tabB };
      };

      const cx = createFakeCx();
      view = new ChangesReview();
      view.init(null, cx);
      await waitForRefreshIdle(view, cx);
      assert.deepEqual(view.files.map((f) => f.path), ["a-edit.js"]);

      // Switch to Agent B (cold -> loads once)
      switchTo(tabB);
      view.render(cx);
      await cx.flush({ maxAfterMs: 50 });
      await waitForRefreshIdle(view, cx);
      assert.deepEqual(view.files.map((f) => f.path), ["b-edit.js"]);

      // Switch back to Agent A with NO changes -> instant restore, ZERO refresh, ZERO git execs!
      const genBeforeCleanSwitch = view.refreshGen;
      const execBeforeCleanSwitch = mockState.execCalls.length;
      switchTo(tabA);
      const treeAInstant = view.render(cx);
      assert.equal(view.loading, false, "clean switch to cached Agent A must not show loading state");
      assert.deepEqual(view.files.map((f) => f.path), ["a-edit.js"], "cached Agent A files must appear on frame 0");
      assert.match(collectTreeText(treeAInstant).join(" "), /a-edit\.js/);
      await cx.flush({ maxAfterMs: 100 });
      assert.equal(view.refreshGen, genBeforeCleanSwitch, "clean switch back to Agent A must NOT run refresh()");
      assert.equal(mockState.execCalls.length, execBeforeCleanSwitch, "clean switch back to Agent A must spawn ZERO git commands");

      // While on Agent A, Agent B writes a new file AND finishes its turn (working -> done, turn 2)
      await fs.writeFile(path.join(svcB.repoDir, "b-second.js"), "export const bSecond = true;\n", "utf8");
      mockState.agents[1].status = "done";
      mockState.agents[1].turn = 2;
      mockState.terminals[1].status = "done";
      mockState.terminals[1].turn = 2;

      // Switch back to Agent B -> restores cached b-edit.js on frame 0 AND lazily refreshes to pick up b-second.js
      const genBeforeDirtySwitch = view.refreshGen;
      switchTo(tabB);
      view.render(cx);
      assert.deepEqual(view.files.map((f) => f.path), ["b-edit.js"], "cached Agent B files remain visible during lazy refresh (no blank flash)");
      await cx.flush({ maxAfterMs: 100 });
      await waitForRefreshIdle(view, cx, { minGen: genBeforeDirtySwitch + 1 });
      assert.deepEqual(view.files.map((f) => f.path).sort(), ["b-edit.js", "b-second.js"]);
    } finally {
      view?.close?.();
      await fs.rm(tmpRoot, { recursive: true, force: true });
    }
  });
});
