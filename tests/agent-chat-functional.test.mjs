import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import moduleApi from "node:module";

let activeCx = null;

class FakeTextareaState {
  constructor(opts = {}) {
    this._val = typeof opts.value === "string" ? opts.value : "";
    this._placeholder = typeof opts.placeholder === "string" ? opts.placeholder : "";
    this._range = { start: this._val.length, end: this._val.length };
    this._focused = false;
    this._released = false;
    this._handlers = { change: [], submit: [], focus: [], blur: [], paste_other: [] };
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

  _userType(next, cx, range = null) {
    this._val = next;
    this._range = range || { start: next.length, end: next.length };
    for (const fn of this._handlers.change) {
      fn({}, cx);
    }
  }

  _userPasteStuck(pastedText, cx, { resetAfterChange = false } = {}) {
    const start = Math.max(0, Math.min(this._val.length, this._range?.start ?? this._val.length));
    const end = Math.max(start, Math.min(this._val.length, this._range?.end ?? start));
    this._val = this._val.slice(0, start) + pastedText + this._val.slice(end);
    // Simulate GPUI leaving collapsed caret stuck at the pre-paste insertion offset.
    this._range = { start, end: start };
    for (const fn of this._handlers.change) {
      fn({}, cx);
    }
    if (resetAfterChange) {
      this._range = { start, end: start };
    }
  }

  _userSubmit(cx, event = {}) {
    for (const fn of this._handlers.submit) {
      fn(event, cx);
    }
  }
}

const mockState = {
  spaces: [],
  panes: [],
  terminals: [],
  agents: [],
  sharedData: {},
  props: {},
  layout: {
    id: "root",
    children: [
      {
        id: "main-stack",
        type: "stack",
        active: "main-chat",
        children: [{ id: "main-terminal" }, { id: "main-chat" }],
      },
    ],
  },
  layoutOptions: { auto_switch_chat: true, chat_font: "active", chat_font_size: "medium" },
  windowInfo: { platform: "linux", active: true, visible: true },
  checking: false,
  home: "",
  appHome: "",
  hcCalls: [],
  hcImpl: null,
  execCalls: [],
  execImpl: null,
  fsStatImpl: null,
  fsOpenImpl: null,
  fsReadFileImpl: null,
  notifyCalls: [],
  runCalls: [],
  watchHandles: [],
  enableWatchFolder: false,
  watchWaiters: [],
};

globalThis.__AGENT_CHAT_FUNC_MOCK__ = mockState;
globalThis.__AGENT_CHAT_FAKE_TEXTAREA__ = FakeTextareaState;

moduleApi.registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      specifier === "herdr" ||
      specifier === "gpui-kit" ||
      specifier === "gpui-base" ||
      specifier === "fs/promises"
    ) {
      return { shortCircuit: true, url: `chatfunc:${specifier}` };
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url === "chatfunc:fs/promises") {
      return {
        shortCircuit: true,
        format: "module",
        source: `
          import * as realFs from "node:fs/promises";
          const st = () => globalThis.__AGENT_CHAT_FUNC_MOCK__;
          export const access = (...a) => realFs.access(...a);
          export const mkdir = (...a) => realFs.mkdir(...a);
          export const readdir = (...a) => realFs.readdir(...a);
          export const writeFile = (...a) => realFs.writeFile(...a);
          export const rm = (...a) => realFs.rm(...a);
          export const mkdtemp = (...a) => realFs.mkdtemp(...a);
          export const lstat = (...a) => realFs.lstat(...a);
          export const realpath = (...a) => realFs.realpath(...a);
          export const readlink = (...a) => realFs.readlink(...a);
          export const stat = (...a) => (typeof st().fsStatImpl === "function" ? st().fsStatImpl(realFs.stat, ...a) : realFs.stat(...a));
          export const open = (...a) => (typeof st().fsOpenImpl === "function" ? st().fsOpenImpl(realFs.open, ...a) : realFs.open(...a));
          export const readFile = (...a) => (typeof st().fsReadFileImpl === "function" ? st().fsReadFileImpl(realFs.readFile, ...a) : realFs.readFile(...a));
          export async function exists(p) {
            try { await realFs.access(p); return true; } catch { return false; }
          }
        `,
      };
    }
    if (url === "chatfunc:gpui-kit") {
      return {
        shortCircuit: true,
        format: "module",
        source: `
          const HEX_COLOR_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
          function assertGpuiColor(prop, val) {
            if (typeof val === "string" && !HEX_COLOR_RE.test(val)) {
              throw new TypeError(\`'\${val}' is not a valid color literal (expected #rgb, #rrggbb or #rrggbbaa) in .\${prop}()\`);
            }
          }
          function makeEl(kind, arg) {
            const el = {
              _kind: kind,
              _arg: arg,
              _id: null,
              _spin: undefined,
              _children: [],
              _handlers: {},
              _styles: {},
            };
            const proxy = new Proxy(el, {
              get(target, prop) {
                if (prop in target) return target[prop];
                if (prop === "id") return (v) => { target._id = v; return proxy; };
                if (prop === "child") return (c) => { if (c !== null && c !== undefined) target._children.push(c); return proxy; };
                if (prop === "children") return (arr) => { if (Array.isArray(arr)) target._children.push(...arr); return proxy; };
                if (prop === "when") return (cond, fn) => { if (cond && typeof fn === "function") fn(proxy); return proxy; };
                if (prop === "when_some") return (val, fn) => { if (val != null && typeof fn === "function") fn(proxy, val); return proxy; };
                if (prop === "hover") return (fn) => { if (typeof fn === "function") fn(makeEl("style")); return proxy; };
                if (prop === "bg" || prop === "border_color" || prop === "text_color") {
                  return (c) => { assertGpuiColor(prop, c); target._styles[prop] = c; return proxy; };
                }
                if (prop === "pl" || prop === "pr" || prop === "px" || prop === "max_w" || prop === "left" || prop === "right" || prop === "bottom" || prop === "w") {
                  return (v) => { target._styles[prop] = v; return proxy; };
                }
                if (prop === "justify_center" || prop === "flex_1" || prop === "w_full") {
                  return () => { target._styles[prop] = true; return proxy; };
                }
                if (prop === "on_click") return (fn) => { target._handlers.click = fn; return proxy; };
                if (prop === "on_size_change") return (fn) => { target._handlers.size_change = fn; return proxy; };
                if (prop === "on_hover") return (fn) => { target._handlers.hover = fn; return proxy; };
                if (prop === "on_scroll_wheel") return (fn) => { target._handlers.scroll_wheel = fn; return proxy; };
                if (prop === "on_mouse_down") return (_btn, fn) => { target._handlers.mouse_down = fn; return proxy; };
                if (prop === "on_mouse_move") return (fn) => { target._handlers.mouse_move = fn; return proxy; };
                if (prop === "mode") return (v) => { target._mode = v; return proxy; };
                if (prop === "spin") return (ms) => { target._spin = ms; return proxy; };
                return () => proxy;
              },
            });
            return proxy;
          }
          export class View {}
          export const div = () => makeEl("div");
          export const svg = (p) => makeEl("svg", p);
          export const image = (p) => makeEl("image", p);
          const makePathBuilder = () => ({
            move_to() { return this; },
            line_to() { return this; },
            curve_to() { return this; },
            cubic_bezier_to() { return this; },
            add_polygon() { return this; },
            close() { return this; },
            build() { return {}; },
          });
          export const PathBuilder = {
            fill: () => makePathBuilder(),
            stroke: () => makePathBuilder(),
          };
        `,
      };
    }
    if (url === "chatfunc:gpui-base") {
      return {
        shortCircuit: true,
        format: "module",
        source: `
          import { div } from "gpui-kit";
          export const v_flex = () => div();
          export const h_flex = () => div();
          export const Textarea = { new: (s) => div() };
          export const Input = { new: (s) => div() };
          export const Scrollbar = {
            vertical: (id) => {
              const el = div();
              el.id("scrollbar:" + id);
              return el;
            },
            horizontal: (id) => {
              const el = div();
              el.id("scrollbar-h:" + id);
              return el;
            },
          };
          export const TextView = { markdown: () => div() };
          export const ScrollHandle = {
            new: () => ({
              _released: false,
              _scrolledTo: [],
              scroll_to_item(idx) { this._scrolledTo.push(idx); },
              offset() { return { x: 0, y: 0 }; },
              viewport_size() { return { width: 800, height: 600 }; },
              content_size() { return { width: 800, height: 600 }; },
              release() { this._released = true; },
            }),
          };
          export const VirtualListScrollHandle = { new: () => ({ scroll_to_item() {}, release() {} }) };
          export const TextareaState = {
            new: (opts) => new globalThis.__AGENT_CHAT_FAKE_TEXTAREA__(opts),
          };
          export const InputState = {
            new: (opts) => new globalThis.__AGENT_CHAT_FAKE_TEXTAREA__(opts),
          };
        `,
      };
    }
    if (url === "chatfunc:herdr") {
      return {
        shortCircuit: true,
        format: "module",
        source: `
          const st = () => globalThis.__AGENT_CHAT_FUNC_MOCK__;
          export const spaces = () => st().spaces;
          export const panes = () => st().panes;
          export const terminals = () => st().terminals;
          export const agents = () => st().agents;
          export const terminalRows = () => null;
          export const props = () => st().props;
          export const layout = () => st().layout;
          export const layoutOptions = () => st().layoutOptions;
          export const window = () => st().windowInfo;
          export const checking = () => st().checking;
          export const home = () => st().home;
          export const appHome = () => st().appHome;
          export const settings = () => ({ zoom: 1, font_family: "monospace", ui_font_family: "sans-serif" });
          export const theme = () => new Proxy({ is_dark: true }, { get: (t, k) => (k in t ? t[k] : "#1e1e1e") });
          export const shared = (k) => (k ? st().sharedData[k] : st().sharedData);
          export const setShared = (k, v) => { st().sharedData[k] = v; };
          export const run = (cmd, args) => { st().runCalls.push({ cmd, args }); return null; };
          export const nextCommand = () => {
            if (!st().enableNextCommand) return Promise.resolve("");
            if (Array.isArray(st().commandQueue) && st().commandQueue.length > 0) {
              return Promise.resolve(st().commandQueue.shift());
            }
            let resolveFn;
            const p = new Promise((r) => { resolveFn = r; });
            p.cancel = () => resolveFn("");
            st().commandWaiters.push(resolveFn);
            return p;
          };
          export const pickFiles = async () => null;
          export const openOverlay = (opts) => {
            if (!Array.isArray(st().overlayCalls)) st().overlayCalls = [];
            st().overlayCalls.push(opts);
            return "ov-1";
          };
          export const notify = (arg) => { st().notifyCalls.push(arg); return "toast-1"; };
          export const exec = async (cmd, args) => {
            st().execCalls.push({ cmd, args });
            if (typeof st().execImpl === "function") {
              return st().execImpl(cmd, args);
            }
            return { code: 0, stdout: "", stderr: "" };
          };
          export const hc = async (args) => {
            st().hcCalls.push(args);
            if (typeof st().hcImpl === "function") {
              return st().hcImpl(args);
            }
            return { code: 0, stdout: "", stderr: "" };
          };
          export const watchFolder = (dir) => {
            if (!st().enableWatchFolder) {
              const stub = { cancelled: false, cancel() { this.cancelled = true; }, close() { this.cancelled = true; } };
              st().watchHandles.push(stub);
              return stub;
            }
            let resolveFn;
            const entry = { dir, cancelled: false, resolve: null };
            const p = new Promise((r) => { resolveFn = r; entry.resolve = r; });
            p.cancel = () => { entry.cancelled = true; resolveFn([]); };
            p.close = () => { entry.cancelled = true; resolveFn([]); };
            st().watchHandles.push(p);
            st().watchWaiters.push(entry);
            return p;
          };
        `,
      };
    }
    return nextLoad(url, context);
  },
});

const { default: AgentChat } = await import("../mods/agent-chat/main.js");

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
    stop_propagation() {},
    focus_handle() {
      return { focus() {} };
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
    async flush({ maxRounds = 12, maxAfterMs = 0, awaitSpawned = true } = {}) {
      for (let round = 0; round < maxRounds; round += 1) {
        let didWork = false;
        const ready = afterTasks.filter((t) => !t.cancelled && !t.ran && t.ms <= maxAfterMs);
        for (const t of ready) {
          t.ran = true;
          didWork = true;
          t.fn(cx);
        }
        if (awaitSpawned && spawned.length > 0) {
          const batch = spawned.splice(0, spawned.length);
          didWork = true;
          await Promise.all(batch);
        }
        await Promise.resolve();
        const moreReady = afterTasks.some((t) => !t.cancelled && !t.ran && t.ms <= maxAfterMs);
        if (!didWork && (!awaitSpawned || spawned.length === 0) && !moreReady) break;
      }
    },
  };

  activeCx = cx;
  return cx;
}

function setWorld({
  activeTabId = "tb-a",
  tabs = [
    { id: "tb-a", name: "Chat A", active: true, panes: 1 },
    { id: "tb-b", name: "Chat B", active: false, panes: 1 },
    { id: "tb-c", name: "Chat C", active: false, panes: 1 },
  ],
  agentsList = [
    { address: "t1", pane: "p1", tab: "tb-a", status: "idle", app: "claude-code", focused: true },
    { address: "t2", pane: "p2", tab: "tb-b", status: "idle", app: "claude-code", focused: false },
    { address: "t3", pane: "p3", tab: "tb-c", status: "idle", app: "antigravity", focused: false },
  ],
  terminalsList = [
    { address: "t1", turn: 1, labels: {} },
    { address: "t2", turn: 1, labels: {} },
    { address: "t3", turn: 1, labels: {} },
  ],
  mainStackActive = "main-chat",
} = {}) {
  mockState.spaces = [
    {
      id: "sp-1",
      name: "herdr-goddard",
      folder: "/repo",
      active: true,
      tabs: tabs.map((t) => ({ ...t, active: t.id === activeTabId })),
    },
  ];
  mockState.panes = [
    { pane: "p1", tab: "tb-a", terminal: "t1", cwd: "/repo" },
    { pane: "p2", tab: "tb-b", terminal: "t2", cwd: "/repo" },
    { pane: "p3", tab: "tb-c", terminal: "t3", cwd: "/repo" },
  ];
  mockState.agents = agentsList;
  mockState.terminals = terminalsList;
  mockState.layout = {
    id: "root",
    children: [
      {
        id: "main-stack",
        type: "stack",
        active: mainStackActive,
        children: [{ id: "main-terminal" }, { id: "main-chat" }],
      },
    ],
  };
}

describe("AgentChat end-to-end functional flows", () => {
  beforeEach(() => {
    mockState.spaces = [];
    mockState.panes = [];
    mockState.terminals = [];
    mockState.agents = [];
    mockState.sharedData = {};
    mockState.props = {};
    mockState.windowInfo = { platform: "linux", active: true, visible: true };
    mockState.checking = false;
    mockState.home = "";
    mockState.appHome = "";
    mockState.hcCalls = [];
    mockState.hcImpl = null;
    mockState.execCalls = [];
    mockState.execImpl = null;
    mockState.fsStatImpl = null;
    mockState.fsOpenImpl = null;
    mockState.fsReadFileImpl = null;
    mockState.notifyCalls = [];
    mockState.runCalls = [];
    mockState.watchHandles = [];
    mockState.enableWatchFolder = false;
    mockState.watchWaiters = [];
    mockState.enableNextCommand = false;
    mockState.commandQueue = [];
    mockState.commandWaiters = [];
    setWorld();
  });

  it("isolates drafts, attachments, and selection across chats including rapid switching and hidden stack", async () => {
    const cx = createFakeCx();
    const view = new AgentChat();
    view.init({}, cx);

    // 1. Mount on Chat A
    view.render(cx);
    await cx.flush();
    assert.equal(view.composerDraftKey, "tb-a::t1");
    assert.equal(view.composer.value(), "");

    // Type draft + selection + attachment in Chat A
    view.composer._userType("Borrador chat A", cx, { start: 4, end: 8 });
    view.addAttachedFiles(["/repo/a.ts"], cx);
    assert.equal(view.composerHasText, true);

    // 2. Switch to Chat B -> composer starts clean
    setWorld({ activeTabId: "tb-b" });
    view.render(cx);
    await cx.flush();
    assert.equal(view.composerDraftKey, "tb-b::t2");
    assert.equal(view.composer.value(), "");
    assert.deepEqual(view.attachedFiles, []);
    assert.equal(view.composerHasText, false);

    // Type draft + attachment in Chat B
    view.composer._userType("Borrador chat B", cx);
    view.addAttachedFiles(["/repo/b.ts"], cx);

    // 3. Switch back to Chat A -> exact draft, attachment, and selection restored
    setWorld({ activeTabId: "tb-a" });
    view.render(cx);
    await cx.flush();
    assert.equal(view.composerDraftKey, "tb-a::t1");
    assert.equal(view.composer.value(), "Borrador chat A");
    assert.deepEqual(view.attachedFiles, ["/repo/a.ts"]);
    assert.deepEqual(view.composer.selected_range(), { start: 4, end: 8 });
    assert.equal(view.composerHasText, true);

    // 4. Rapid switch Chat A -> Chat B -> Chat C BEFORE flushing after(0)
    // Chat B's draft must NOT be overwritten by Chat A's text!
    setWorld({ activeTabId: "tb-b" });
    view.render(cx);
    setWorld({ activeTabId: "tb-c" });
    view.render(cx);
    await cx.flush();
    assert.equal(view.composerDraftKey, "tb-c::t3");
    assert.equal(view.composer.value(), "");
    assert.deepEqual(view.attachedFiles, []);

    // Verify Chat B kept its own draft untouched
    setWorld({ activeTabId: "tb-b" });
    view.render(cx);
    await cx.flush();
    assert.equal(view.composer.value(), "Borrador chat B");
    assert.deepEqual(view.attachedFiles, ["/repo/b.ts"]);

    // 5. Switch to Terminal mode (#main-terminal), change tab while hidden, and return to Chat mode
    setWorld({ activeTabId: "tb-b", mainStackActive: "main-terminal" });
    view.render(cx);
    setWorld({ activeTabId: "tb-a", mainStackActive: "main-terminal" });
    view.render(cx);
    setWorld({ activeTabId: "tb-a", mainStackActive: "main-chat" });
    view.render(cx);
    await cx.flush();
    assert.equal(view.composerDraftKey, "tb-a::t1");
    assert.equal(view.composer.value(), "Borrador chat A");
    assert.deepEqual(view.attachedFiles, ["/repo/a.ts"]);

    // Verify Chat B is still intact
    setWorld({ activeTabId: "tb-b", mainStackActive: "main-chat" });
    view.render(cx);
    await cx.flush();
    assert.equal(view.composer.value(), "Borrador chat B");
    assert.deepEqual(view.attachedFiles, ["/repo/b.ts"]);

    view.close();
  });

  it("clears only the sent chat draft and keeps slash popover & file:// pastes isolated", async () => {
    const cx = createFakeCx();
    const view = new AgentChat();
    view.init({}, cx);

    // Mount Chat A and prepare draft + slash/text
    view.render(cx);
    await cx.flush();
    view.composer._userType("/mod", cx);
    assert.equal(view.slashOpen, true);

    // Switch to Chat B -> slashOpen closes and Chat B has its own draft + file:// paste
    setWorld({ activeTabId: "tb-b" });
    view.render(cx);
    await cx.flush();
    assert.equal(view.slashOpen, false);
    assert.equal(view.composer.value(), "");

    view.composer._userType("Revisar en B", cx);
    view.composer._userType("file:///tmp/demo.png", cx);
    assert.equal(view.composer.value(), "Revisar en B");
    assert.deepEqual(view.attachedFiles, ["/tmp/demo.png"]);

    // Return to Chat A -> slashOpen opens again with "/mod" and no demo.png attachment
    setWorld({ activeTabId: "tb-a" });
    view.render(cx);
    await cx.flush();
    assert.equal(view.composer.value(), "/mod");
    assert.equal(view.slashOpen, true);
    assert.deepEqual(view.attachedFiles, []);

    // Replace with normal message + trailing newline from Enter and submit Chat A
    view.composer._userType("Enviar solo A\n", cx);
    view.composer._userSubmit(cx);
    await cx.flush();

    const sendCall = mockState.hcCalls.find((a) => a[0] === "send");
    assert.ok(sendCall, "expected hc send call for Chat A");
    assert.deepEqual(sendCall, ["send", "--force", "--json", "t1", "Enviar solo A"]);
    assert.equal(view.composer.value(), "");
    assert.equal(view.composerHasText, false);
    assert.equal(view.draftStore.has("tb-a::t1"), false);

    // Switch to Chat B -> draft and attachment remain untouched
    setWorld({ activeTabId: "tb-b" });
    view.render(cx);
    await cx.flush();
    assert.equal(view.composer.value(), "Revisar en B");
    assert.deepEqual(view.attachedFiles, ["/tmp/demo.png"]);

    view.close();
  });

  it("marks completed conversations as seen in Chat mode via deferred hc label and respects all guards", async () => {
    const cx = createFakeCx();
    const view = new AgentChat();
    view.init({}, cx);

    // Case 1: Chat A opens with status="done", turn=8, herdr.seen="7"
    setWorld({
      activeTabId: "tb-a",
      agentsList: [
        { address: "t1", pane: "p1", tab: "tb-a", status: "done", app: "claude-code", focused: true },
        { address: "t2", pane: "p2", tab: "tb-b", status: "done", app: "claude-code", focused: false },
        { address: "t3", pane: "p3", tab: "tb-c", status: "blocked", app: "claude-code", focused: false },
      ],
      terminalsList: [
        { address: "t1", turn: 8, labels: { "herdr.seen": "7" } },
        { address: "t2", turn: 5, labels: { "herdr.seen": "5" } },
        { address: "t3", turn: 2, labels: {} },
      ],
    });

    view.render(cx);
    // Must never invoke hc synchronously inside render()
    assert.equal(mockState.hcCalls.length, 0);

    await cx.flush();
    assert.deepEqual(
      mockState.hcCalls.filter((a) => a[0] === "label"),
      [["label", "t1", "herdr.seen=8"]],
    );

    // Re-rendering while status is still "done" at turn 8 must not spam duplicate hc label calls
    view.render(cx);
    await cx.flush();
    assert.equal(mockState.hcCalls.filter((a) => a[0] === "label").length, 1);

    // Case 2: Already-open chat transitions working (turn 8) -> done (turn 9)
    mockState.hcCalls.length = 0;
    setWorld({
      activeTabId: "tb-a",
      agentsList: [{ address: "t1", pane: "p1", tab: "tb-a", status: "working", app: "claude-code", focused: true }],
      terminalsList: [{ address: "t1", turn: 8, labels: { "herdr.seen": "8" } }],
    });
    view.render(cx);
    await cx.flush();
    assert.equal(mockState.hcCalls.filter((a) => a[0] === "label").length, 0);

    setWorld({
      activeTabId: "tb-a",
      agentsList: [{ address: "t1", pane: "p1", tab: "tb-a", status: "done", app: "claude-code", focused: true }],
      terminalsList: [{ address: "t1", turn: 9, labels: { "herdr.seen": "8" } }],
    });
    view.render(cx);
    await cx.flush();
    assert.deepEqual(
      mockState.hcCalls.filter((a) => a[0] === "label"),
      [["label", "t1", "herdr.seen=9"]],
    );

    // Case 3: Stale cached terminal (seenTurn >= turn) falls back to hc get; marks fresh turn=6, never fabricates turn+1
    mockState.hcCalls.length = 0;
    mockState.hcImpl = async (args) => {
      if (args[0] === "get" && args[1] === "t2") {
        return { code: 0, stdout: JSON.stringify({ address: "t2", turn: 6, labels: { "herdr.seen": "5" } }), stderr: "" };
      }
      return { code: 0, stdout: "", stderr: "" };
    };
    setWorld({
      activeTabId: "tb-b",
      agentsList: [
        { address: "t1", pane: "p1", tab: "tb-a", status: "idle", app: "claude-code", focused: false },
        { address: "t2", pane: "p2", tab: "tb-b", status: "done", app: "claude-code", focused: true },
        { address: "t3", pane: "p3", tab: "tb-c", status: "blocked", app: "claude-code", focused: false },
      ],
      terminalsList: [
        { address: "t1", turn: 9, labels: { "herdr.seen": "9" } },
        { address: "t2", turn: 5, labels: { "herdr.seen": "5" } },
        { address: "t3", turn: 2, labels: {} },
      ],
    });
    view.render(cx);
    await cx.flush();
    assert.equal(mockState.hcCalls.some((a) => a[0] === "get" && a[1] === "t2"), true);
    assert.deepEqual(
      mockState.hcCalls.filter((a) => a[0] === "label"),
      [["label", "t2", "herdr.seen=6"]],
    );

    // When hc get says herdr.seen >= turn already, do NOT emit hc label (never write turn + 1)
    mockState.hcCalls.length = 0;
    mockState.hcImpl = async (args) => {
      if (args[0] === "get" && args[1] === "t2") {
        return { code: 0, stdout: JSON.stringify({ address: "t2", turn: 7, labels: { "herdr.seen": "7" } }), stderr: "" };
      }
      return { code: 0, stdout: "", stderr: "" };
    };
    setWorld({
      activeTabId: "tb-b",
      agentsList: [{ address: "t2", pane: "p2", tab: "tb-b", status: "done", app: "claude-code", focused: true }],
      terminalsList: [{ address: "t2", turn: 7, labels: { "herdr.seen": "7" } }],
    });
    view.render(cx);
    await cx.flush();
    assert.equal(mockState.hcCalls.some((a) => a[0] === "get" && a[1] === "t2"), true);
    assert.deepEqual(mockState.hcCalls.filter((a) => a[0] === "label"), []);

    // Case 4: Guards block marking when unfocused, hidden, checking, or blocked
    mockState.hcCalls.length = 0;
    mockState.hcImpl = null;
    setWorld({
      activeTabId: "tb-c",
      agentsList: [{ address: "t3", pane: "p3", tab: "tb-c", status: "blocked", app: "claude-code", focused: true }],
      terminalsList: [{ address: "t3", turn: 2, labels: {} }],
    });
    view.render(cx);
    await cx.flush();
    assert.equal(mockState.hcCalls.filter((a) => a[0] === "label").length, 0);

    // Unfocused window blocks marking for status="done", then refocusing + onPollTick triggers it
    setWorld({
      activeTabId: "tb-c",
      agentsList: [{ address: "t3", pane: "p3", tab: "tb-c", status: "done", app: "claude-code", focused: true }],
      terminalsList: [{ address: "t3", turn: 3, labels: {} }],
    });
    mockState.windowInfo = { platform: "linux", active: false, visible: true };
    view.render(cx);
    await cx.flush();
    assert.equal(mockState.hcCalls.filter((a) => a[0] === "label").length, 0);

    mockState.windowInfo = { platform: "linux", active: true, visible: false };
    view.onPollTick(cx);
    await cx.flush();
    assert.equal(mockState.hcCalls.filter((a) => a[0] === "label").length, 0);

    mockState.windowInfo = { platform: "linux", active: true, visible: true };
    mockState.checking = true;
    view.onPollTick(cx);
    await cx.flush();
    assert.equal(mockState.hcCalls.filter((a) => a[0] === "label").length, 0);

    mockState.checking = false;
    view.onPollTick(cx);
    await cx.flush();
    assert.deepEqual(
      mockState.hcCalls.filter((a) => a[0] === "label"),
      [["label", "t3", "herdr.seen=3"]],
    );

    view.close();
  });

  it("aborts in-flight seen lookup on chat switch and releases resources on close()", async () => {
    const cx = createFakeCx();
    const view = new AgentChat();
    view.init({}, cx);

    let resolveGet;
    const pendingGet = new Promise((resolve) => {
      resolveGet = resolve;
    });
    mockState.hcImpl = (args) => {
      if (args[0] === "get" && args[1] === "t2") {
        return pendingGet;
      }
      return { code: 0, stdout: "", stderr: "" };
    };

    setWorld({
      activeTabId: "tb-b",
      agentsList: [
        { address: "t1", pane: "p1", tab: "tb-a", status: "idle", app: "claude-code", focused: false },
        { address: "t2", pane: "p2", tab: "tb-b", status: "done", app: "claude-code", focused: true },
      ],
      terminalsList: [
        { address: "t1", turn: 1, labels: { "herdr.seen": "1" } },
        { address: "t2", turn: 5, labels: { "herdr.seen": "5" } },
      ],
    });
    view.render(cx);

    // Run after(0) timer so markAgentSeen starts and awaits pending hc get for t2
    for (const t of cx.afterTasks) {
      if (!t.cancelled && !t.ran && t.ms === 0) {
        t.ran = true;
        t.fn(cx);
      }
    }
    await Promise.resolve();
    await Promise.resolve();

    // User switches away to Chat A before hc get resolves
    setWorld({
      activeTabId: "tb-a",
      agentsList: [
        { address: "t1", pane: "p1", tab: "tb-a", status: "idle", app: "claude-code", focused: true },
        { address: "t2", pane: "p2", tab: "tb-b", status: "done", app: "claude-code", focused: false },
      ],
    });
    view.render(cx);
    await cx.flush({ awaitSpawned: false });

    // Resolve stale hc get for t2 -> must abort without calling hc label t2
    resolveGet({ code: 0, stdout: JSON.stringify({ address: "t2", turn: 6, labels: { "herdr.seen": "5" } }), stderr: "" });
    await cx.flush();
    assert.equal(
      mockState.hcCalls.some((a) => a[0] === "label" && a[1] === "t2"),
      false,
    );

    // Keep a draft and verify close() cancels timers and releases resources
    view.composer._userType("Draft before close", cx);
    assert.equal(view.draftStore.size(), 1);
    const composerRef = view.composer;
    const scrollRef = view.scrollHandle;

    view.close();
    assert.equal(view.closed, true);
    assert.equal(composerRef._released, true);
    assert.equal(scrollRef._released, true);
    assert.equal(view.draftStore.size(), 0);
    assert.equal(view.seenMarkerTracker.size(), 0);
    assert.equal(cx.everyTasks.every((t) => t.cancelled), true);
  });

  it("proactively loads all Claude catalog models, displays default on new chat, and switches pre-interaction per chat", async () => {
    const fakeHome = await fs.mkdtemp(path.join(os.tmpdir(), "agent-chat-claude-models-"));
    try {
      const catalogDir = path.join(fakeHome, ".claude", "cache", "model-catalog");
      await fs.mkdir(catalogDir, { recursive: true });
      await fs.writeFile(path.join(fakeHome, ".claude", "settings.json"), JSON.stringify({}), "utf8");

      const claudeModels = [
        { id: "claude-opus-5-5", name: "Opus 5.5", short_name: "Opus", section: "main", description: "Complex work" },
        { id: "claude-sonnet-5-5", name: "Sonnet 5.5", short_name: "Sonnet", section: "main", description: "Simpler tasks" },
        { id: "claude-fable-5-1", name: "Fable 5.1", short_name: "Fable", section: "main", description: "Hardest tasks" },
        { id: "claude-haiku-5-5", name: "Haiku 5.5", short_name: "Haiku", section: "main", description: "Quick answers" },
        { id: "claude-haiku-4-5-20251001", name: "Haiku 4.5", short_name: "Haiku", section: "overflow" },
        { id: "claude-sonnet-5", name: "Sonnet 5", short_name: "Sonnet", section: "overflow" },
        { id: "claude-opus-5", name: "Opus 5", short_name: "Opus", section: "overflow" },
        { id: "claude-fable-5", name: "Fable 5", short_name: "Fable", section: "overflow" },
        { id: "claude-opus-4-8", name: "Opus 4.8", short_name: "Opus", section: "overflow" },
        { id: "claude-opus-4-7", name: "Opus 4.7", short_name: "Opus", section: "overflow" },
        { id: "claude-opus-4-6", name: "Opus 4.6", short_name: "Opus", section: "overflow" },
        { id: "claude-sonnet-4-6", name: "Sonnet 4.6", short_name: "Sonnet", section: "overflow" },
        { id: "claude-opus-4-1-20250805", name: "Opus 4.1", short_name: "Opus", section: "overflow" },
      ];
      const doc = {
        version: 3901,
        surfaces: {
          cc: {
            model_selector_state: [{ id: "cc", model: "claude-opus-5-5" }],
            model_selector_config: [{ id: "cc", models: claudeModels }],
          },
        },
      };
      const wrapper = {
        version: 2,
        fetchedAt: Date.now(),
        documentBytes: Buffer.from(JSON.stringify(doc), "utf8").toString("base64"),
      };
      await fs.writeFile(path.join(catalogDir, "published-test.json"), JSON.stringify(wrapper), "utf8");

      const findElById = (node, id) => {
        if (!node || typeof node !== "object") return null;
        if (node._id === id) return node;
        for (const c of node._children || []) {
          const hit = findElById(c, id);
          if (hit) return hit;
        }
        return null;
      };
      const collectByPrefix = (node, prefix, out = []) => {
        if (!node || typeof node !== "object") return out;
        if (typeof node._id === "string" && node._id.startsWith(prefix)) out.push(node);
        for (const c of node._children || []) collectByPrefix(c, prefix, out);
        return out;
      };
      const collectText = (node, out = []) => {
        if (typeof node === "string" || typeof node === "number") {
          out.push(String(node));
          return out;
        }
        if (!node || typeof node !== "object") return out;
        for (const c of node._children || []) collectText(c, out);
        return out;
      };

      mockState.home = fakeHome;
      const cx = createFakeCx();
      const view = new AgentChat();
      view.init({}, cx);

      // 1. Brand-new Claude chat proactively loads catalog and shows Opus 5.5 immediately
      const tree1 = view.render(cx);
      assert.ok(findElById(tree1, "agent-quick-model"));
      await cx.flush();

      const tree2 = view.render(cx);
      const pillText = collectText(findElById(tree2, "agent-quick-model")).join("");
      assert.equal(pillText, "Opus 5.5");

      // 2. Open model selector -> shows only primary menu initially, then hover Model row for 13 models
      findElById(tree2, "agent-quick-model")._handlers.click({}, cx);
      await cx.flush();
      const initialPopoverTree = view.render(cx);
      assert.ok(findElById(initialPopoverTree, "agent-chat-model-menu"));
      assert.equal(findElById(initialPopoverTree, "model-submenu-model"), null);

      findElById(initialPopoverTree, "model-nav-model")._handlers.hover(true, cx);
      const popoverTree = view.render(cx);
      const modelRows = collectByPrefix(popoverTree, "quick-model-").filter(
        (el) => !el._id.startsWith("quick-model-sec-") && el._id !== "quick-model-filter-bar" && el._id !== "quick-model-empty",
      );
      assert.equal(modelRows.length, 13);

      // Only claude-opus-5-5 is marked active with ✓ (no collision with claude-opus-5)
      const activeRows = modelRows.filter((row) => collectText(row).includes("✓"));
      assert.deepEqual(activeRows.map((r) => r._id), ["quick-model-claude-opus-5-5"]);
      assert.equal(collectText(findElById(popoverTree, "quick-model-claude-opus-5")).includes("✓"), false);

      // 3. Switch to Sonnet 5.5 BEFORE sending any prompt
      findElById(popoverTree, "quick-model-claude-sonnet-5-5")._handlers.click({}, cx);
      await cx.flush();
      assert.deepEqual(
        mockState.hcCalls.find((a) => a[0] === "send"),
        ["send", "--force", "--json", "t1", "/model claude-sonnet-5-5"],
      );

      const afterSwitchTree = view.render(cx);
      assert.equal(collectText(findElById(afterSwitchTree, "agent-quick-model")).join(""), "Sonnet 5.5");

      // 4. Switching to a second brand-new Claude chat keeps default Opus 5.5 independently
      setWorld({ activeTabId: "tb-b" });
      view.render(cx);
      await cx.flush();
      const chatBTree = view.render(cx);
      assert.equal(collectText(findElById(chatBTree, "agent-quick-model")).join(""), "Opus 5.5");

      view.close();
    } finally {
      await fs.rm(fakeHome, { recursive: true, force: true });
    }
  });

  it("loads Antigravity live models and configured default on brand-new agy chat", async () => {
    const fakeHome = await fs.mkdtemp(path.join(os.tmpdir(), "agent-chat-agy-models-"));
    try {
      const agyDir = path.join(fakeHome, ".gemini", "antigravity-cli");
      await fs.mkdir(agyDir, { recursive: true });
      await fs.writeFile(
        path.join(agyDir, "settings.json"),
        JSON.stringify({ model: "Orchestrator (Neon)" }),
        "utf8",
      );

      mockState.home = fakeHome;
      mockState.execImpl = async (cmd, args) => {
        if (cmd === "agy" && args?.[0] === "models") {
          return {
            code: 0,
            stdout: [
              "gemini-4-neon-high\tGemini 4 Neon (High)",
              "gemini-pro-orchestrator-neon\tOrchestrator (Neon)",
              "claude-opus-5-5-high\tClaude Opus 5.5 (High)",
            ].join("\n"),
            stderr: "",
          };
        }
        return { code: 0, stdout: "", stderr: "" };
      };

      setWorld({ activeTabId: "tb-c" });
      const cx = createFakeCx();
      const view = new AgentChat();
      view.init({}, cx);
      view.render(cx);
      await cx.flush();

      const info = view.getActiveModelInfo(view.activeAgent);
      assert.equal(info.activeState.id, "gemini-pro-orchestrator-neon");
      assert.equal(info.activeState.displayLabel, "Orchestrator (Neon)");
      assert.equal(info.catalogModels.length, 3);

      view.close();
    } finally {
      await fs.rm(fakeHome, { recursive: true, force: true });
    }
  });

  it("rolls back optimistic model selection and notifies on terminal /model rejection", async () => {
    const fakeHome = await fs.mkdtemp(path.join(os.tmpdir(), "agent-chat-model-reject-"));
    try {
      const catalogDir = path.join(fakeHome, ".claude", "cache", "model-catalog");
      await fs.mkdir(catalogDir, { recursive: true });
      await fs.writeFile(path.join(fakeHome, ".claude", "settings.json"), JSON.stringify({}), "utf8");

      const doc = {
        version: 3901,
        surfaces: {
          cc: {
            model_selector_state: [{ id: "cc", model: "claude-opus-5-5" }],
            model_selector_config: [
              {
                id: "cc",
                models: [
                  { id: "claude-opus-5-5", name: "Opus 5.5", short_name: "Opus", section: "main" },
                  { id: "claude-sonnet-5-5", name: "Sonnet 5.5", short_name: "Sonnet", section: "main" },
                ],
              },
            ],
          },
        },
      };
      await fs.writeFile(
        path.join(catalogDir, "published-test.json"),
        JSON.stringify({
          version: 2,
          fetchedAt: Date.now(),
          documentBytes: Buffer.from(JSON.stringify(doc), "utf8").toString("base64"),
        }),
        "utf8",
      );

      let terminalScreen = [
        "  Claude Code v2.1.337",
        "  Opus 5.5 · API Usage Billing",
        "❯",
      ].join("\n");

      mockState.home = fakeHome;
      mockState.hcImpl = async (args) => {
        if (args[0] === "read") {
          return { code: 0, stdout: terminalScreen, stderr: "" };
        }
        if (args[0] === "send") {
          terminalScreen = [
            "  Claude Code v2.1.337",
            "  Opus 5.5 · API Usage Billing",
            `❯ ${args[args.length - 1]}`,
            "  ⎿  Unable to validate model: OAuth refresh token is no longer valid; run /login to re-authenticate",
            "────────────────────────────────────",
            "❯",
          ].join("\n");
          return { code: 0, stdout: "{}", stderr: "" };
        }
        return { code: 0, stdout: "", stderr: "" };
      };

      const findElById = (node, id) => {
        if (!node || typeof node !== "object") return null;
        if (node._id === id) return node;
        for (const c of node._children || []) {
          const hit = findElById(c, id);
          if (hit) return hit;
        }
        return null;
      };
      const collectText = (node, out = []) => {
        if (typeof node === "string" || typeof node === "number") {
          out.push(String(node));
          return out;
        }
        if (!node || typeof node !== "object") return out;
        for (const c of node._children || []) collectText(c, out);
        return out;
      };

      const cx = createFakeCx();
      const view = new AgentChat();
      view.init({}, cx);
      view.render(cx);
      await cx.flush();

      const t1 = view.render(cx);
      assert.equal(collectText(findElById(t1, "agent-quick-model")).join(""), "Opus 5.5");

      // User clicks Sonnet 5.5 before interacting (hover Model row to open secondary submenu)
      findElById(t1, "agent-quick-model")._handlers.click({}, cx);
      await cx.flush();
      const initialPop = view.render(cx);
      assert.equal(findElById(initialPop, "model-submenu-model"), null);
      findElById(initialPop, "model-nav-model")._handlers.hover(true, cx);
      const pop = view.render(cx);
      findElById(pop, "quick-model-claude-sonnet-5-5")._handlers.click({}, cx);
      await cx.flush();

      // Run scheduled confirmation probe timer (450ms) once terminal prints rejection
      const { catalogModels } = view.getActiveModelInfo(view.activeAgent);
      await view.probeTerminalModel(view.activeAgent, "tb-a::t1", catalogModels, cx, { force: true });

      const rolledBackTree = view.render(cx);
      assert.equal(collectText(findElById(rolledBackTree, "agent-quick-model")).join(""), "Opus 5.5");
      assert.equal(view.selectedModelByChat.has("tb-a::t1"), false);
      assert.equal(view.terminalModelByChat.get("tb-a::t1"), "claude-opus-5-5");
      assert.equal(mockState.notifyCalls.length, 1);
      assert.equal(mockState.notifyCalls[0].level, "error");
      assert.match(mockState.notifyCalls[0].body, /Unable to validate model/);

      view.close();
    } finally {
      await fs.rm(fakeHome, { recursive: true, force: true });
    }
  });

  it("renders pasted Claude user transcript blocks cleanly without <pasted_content> wrapper tags", async () => {
    const fakeHome = await fs.mkdtemp(path.join(os.tmpdir(), "agent-chat-pasted-tag-"));
    try {
      const pid = 42424;
      const sessionId = "sess-paste-2858";
      const sessionsDir = path.join(fakeHome, ".claude", "sessions");
      const projectsDir = path.join(fakeHome, ".claude", "projects", "-repo");
      await fs.mkdir(sessionsDir, { recursive: true });
      await fs.mkdir(projectsDir, { recursive: true });
      await fs.writeFile(
        path.join(sessionsDir, `${pid}.json`),
        JSON.stringify({ pid, sessionId, cwd: "/repo" }),
        "utf8",
      );

      const pastedUserContent = [
        "Revisa estas queries:",
        '<pasted_content id="2858">',
        "Estos son los resultados de las queries",
        "p2p_transaction_id type trx_type",
        "14244716 PAGO_1_1 NATIONAL",
        '</pasted_content id="2858">',
      ].join("\n");

      const jsonlLines = [
        JSON.stringify({
          type: "user",
          uuid: "u-pasted-1",
          timestamp: "2026-12-15T18:40:54Z",
          message: { role: "user", content: pastedUserContent },
        }),
        JSON.stringify({
          type: "assistant",
          uuid: "a-pasted-1",
          timestamp: "2026-12-15T18:40:56Z",
          message: {
            role: "assistant",
            model: "claude-sonnet-5-5",
            content: [{ type: "text", text: "Listo, revisado." }],
          },
        }),
      ].join("\n") + "\n";
      await fs.writeFile(path.join(projectsDir, `${sessionId}.jsonl`), jsonlLines, "utf8");

      mockState.home = fakeHome;
      mockState.hcImpl = async (args) => {
        if (args[0] === "get" && args[1] === "t1") {
          return {
            code: 0,
            stdout: JSON.stringify({ address: "t1", cwd: "/repo", foreground: { pid } }),
            stderr: "",
          };
        }
        return { code: 0, stdout: "", stderr: "" };
      };

      const cx = createFakeCx();
      const view = new AgentChat();
      view.init({}, cx);
      view.render(cx);
      await cx.flush();

      const userRow = view.groupedItems.find((i) => i.kind === "user");
      assert.ok(userRow, "expected parsed user row from Claude transcript");
      assert.equal(userRow.text.includes("pasted_content"), false);
      assert.match(userRow.text, /Revisa estas queries:\nEstos son los resultados de las queries\np2p_transaction_id type trx_type/);

      const prepared = view.getPreparedRow(userRow, userRow.id, "tb-a::t1", 720, 13.5);
      assert.ok(prepared?.escaped);
      assert.equal(prepared.escaped.includes("pasted_content"), false);
      assert.match(prepared.escaped, /Estos son los resultados de las queries/);

      view.close();
    } finally {
      await fs.rm(fakeHome, { recursive: true, force: true });
    }
  });

  it("never captures revoking synchronous click/timer cx across await in cards, slash menus, and composer Send/Stop", async () => {
    const findNodeById = (root, id) => {
      if (!root || typeof root !== "object") return null;
      if (root._id === id) return root;
      for (const ch of root._children || []) {
        const hit = findNodeById(ch, id);
        if (hit) return hit;
      }
      return null;
    };
    const afterTasks = [];
    const everyTasks = [];
    const spawned = [];
    const revokedHits = [];

    function makeAsyncCx() {
      const asyncCx = {
        notify() {},
        focus_handle() {
          return { focus() {} };
        },
        spawn(fn) {
          const p = Promise.resolve().then(() => fn(makeAsyncCx()));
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
      };
      return asyncCx;
    }

    function makeStrictCallbackCx(label) {
      let revoked = false;
      queueMicrotask(() => {
        revoked = true;
      });
      const guard = (method) => {
        if (revoked) {
          const err = new TypeError(`cx is no longer valid (${label}.${method})`);
          revokedHits.push(err.message);
          throw err;
        }
      };
      const cbCx = {
        notify() {
          guard("notify");
        },
        focus_handle() {
          guard("focus_handle");
          return { focus() {} };
        },
        spawn(fn) {
          guard("spawn");
          const p = Promise.resolve().then(() => fn(makeAsyncCx()));
          spawned.push(p);
          return p;
        },
        timer: {
          after(ms, fn) {
            guard("timer.after");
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
            guard("timer.every");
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
      };
      return cbCx;
    }

    async function flushStrict({ maxRounds = 12, maxAfterMs = 250 } = {}) {
      for (let round = 0; round < maxRounds; round += 1) {
        let didWork = false;
        const ready = afterTasks.filter((t) => !t.cancelled && !t.ran && t.ms <= maxAfterMs);
        for (const t of ready) {
          t.ran = true;
          didWork = true;
          t.fn(makeStrictCallbackCx(`timer(${t.ms})`));
        }
        if (spawned.length > 0) {
          const batch = spawned.splice(0, spawned.length);
          didWork = true;
          await Promise.all(batch);
        }
        await Promise.resolve();
        if (!didWork && spawned.length === 0) break;
      }
    }

    const view = new AgentChat();
    const loggedErrors = [];
    const origLoggerErr = view.logger?.error?.bind(view.logger);
    if (view.logger) {
      view.logger.error = (ev, err, data, ctxArg) => {
        loggedErrors.push({ ev, msg: String(err?.message || err) });
        return origLoggerErr?.(ev, err, data, ctxArg);
      };
    }

    const initCx = makeStrictCallbackCx("init");
    activeCx = initCx;
    view.init({}, initCx);
    view.render(makeStrictCallbackCx("render-init"));
    await flushStrict();

    // 1. Single-select blocked card (#card-opt-1)
    view.blockedCard = {
      kind: "approval",
      title: "Allow tool?",
      multiSelect: false,
      options: [
        { index: 1, label: "Yes", submitKeys: ["y"] },
        { index: 2, label: "No", submitKeys: ["n"] },
      ],
    };
    const render1Cx = makeStrictCallbackCx("render-card1");
    activeCx = render1Cx;
    const tree1 = view.render(render1Cx);
    findNodeById(tree1, "card-opt-1")._handlers.click({}, makeStrictCallbackCx("click-card-opt-1"));
    await flushStrict();
    assert.ok(mockState.hcCalls.some((a) => a[0] === "keys" && a[1] === "t1" && a[2] === "y"));

    // 2. Multi-select confirm (#card-multi-confirm)
    view.blockedCard = {
      kind: "question",
      title: "Select features",
      multiSelect: true,
      options: [{ index: 1, label: "Alpha", selected: true, toggleKeys: ["Space"] }],
    };
    const tree2 = view.render(makeStrictCallbackCx("render-card2"));
    findNodeById(tree2, "card-multi-confirm")._handlers.click({}, makeStrictCallbackCx("click-card-confirm"));
    await flushStrict();
    assert.ok(mockState.hcCalls.some((a) => a[0] === "keys" && a[1] === "t1" && a[2] === "Enter"));

    // 3. Slash interactive menu option & key clicks
    view.slashOutputs.push({
      id: "sl-menu-1",
      kind: "slash_output",
      command: "/model",
      output: "Pick model",
      isInteractiveMenu: true,
      menuOptions: [{ index: 1, label: "Sonnet", submitKeys: ["Enter"] }],
      beforeLines: [],
    });
    view.rebuildVisibleRows();
    const tree3 = view.render(makeStrictCallbackCx("render-slash"));
    findNodeById(tree3, "slash-opt-sl-menu-1-0")._handlers.click({}, makeStrictCallbackCx("click-slash-opt"));
    findNodeById(tree3, "slash-key-sl-menu-1-↑")._handlers.click({}, makeStrictCallbackCx("click-slash-key"));
    await flushStrict();
    assert.ok(mockState.hcCalls.some((a) => a[0] === "keys" && a[1] === "t1" && a[2] === "Up"));

    // 4. Composer Send click
    view.composer._userType("Run checks", makeAsyncCx());
    const tree4 = view.render(makeStrictCallbackCx("render-send"));
    findNodeById(tree4, "agent-chat-send")._handlers.click({}, makeStrictCallbackCx("click-send"));
    await flushStrict();
    assert.ok(mockState.hcCalls.some((a) => a[0] === "send" && a[3] === "t1" && a[4] === "Run checks"));

    // 5. Working Stop click (interruptAgent)
    setWorld({
      agentsList: [
        { address: "t1", pane: "p1", tab: "tb-a", status: "working", app: "claude-code", focused: true },
      ],
    });
    const tree5 = view.render(makeStrictCallbackCx("render-stop"));
    findNodeById(tree5, "agent-chat-send")._handlers.click({}, makeStrictCallbackCx("click-stop"));
    await flushStrict();
    assert.ok(mockState.hcCalls.some((a) => a[0] === "keys" && a[1] === "t1" && a[2] === "Ctrl+c"));

    assert.deepEqual(revokedHits, []);
    assert.deepEqual(loggedErrors, []);
    view.close();
  });

  it("tails >2MB transcripts via bounded fs.open slice without full readFile, skips unchanged stats, and reads deltas", async () => {
    const fakeHome = await fs.mkdtemp(path.join(os.tmpdir(), "agent-chat-big-jsonl-"));
    try {
      const pid = 51515;
      const sessionId = "big-transcript";
      const sessionsDir = path.join(fakeHome, ".claude", "sessions");
      const projectsDir = path.join(fakeHome, ".claude", "projects", "-repo");
      await fs.mkdir(sessionsDir, { recursive: true });
      await fs.mkdir(projectsDir, { recursive: true });
      await fs.writeFile(
        path.join(sessionsDir, `${pid}.json`),
        JSON.stringify({ pid, sessionId, cwd: "/repo" }),
        "utf8",
      );

      const bigPath = path.join(projectsDir, `${sessionId}.jsonl`);
      const padPayload = "A".repeat(420);
      const chunks = [];
      let totalBytes = 0;
      let idx = 0;
      while (totalBytes < 2_150_000) {
        const line = JSON.stringify({
          type: "assistant",
          uuid: `old-${idx}`,
          message: { role: "assistant", content: [{ type: "text", text: `OLD_MSG_${idx} ${padPayload}` }] },
        }) + "\n";
        chunks.push(line);
        totalBytes += Buffer.byteLength(line, "utf8");
        idx += 1;
      }
      chunks.push(
        JSON.stringify({
          type: "user",
          uuid: "u-recent-1",
          message: { role: "user", content: "RECENT_USER_PROMPT" },
        }) + "\n",
      );
      chunks.push(
        JSON.stringify({
          type: "assistant",
          uuid: "a-recent-1",
          message: { role: "assistant", content: [{ type: "text", text: "RECENT_ASSISTANT_REPLY" }] },
        }) + "\n",
      );
      await fs.writeFile(bigPath, chunks.join(""), "utf8");

      const bigReadFileCalls = [];
      const bigOpenCalls = [];
      mockState.home = fakeHome;
      mockState.fsReadFileImpl = async (realReadFile, filePath, ...rest) => {
        if (filePath === bigPath) bigReadFileCalls.push(filePath);
        return realReadFile(filePath, ...rest);
      };
      mockState.fsOpenImpl = async (realOpen, filePath, ...rest) => {
        if (filePath === bigPath) bigOpenCalls.push(filePath);
        return realOpen(filePath, ...rest);
      };
      mockState.hcImpl = async (args) => {
        if (args[0] === "get" && args[1] === "t1") {
          return {
            code: 0,
            stdout: JSON.stringify({ address: "t1", cwd: "/repo", foreground: { pid } }),
            stderr: "",
          };
        }
        return { code: 0, stdout: "", stderr: "" };
      };

      const cx = createFakeCx();
      const view = new AgentChat();
      view.init({}, cx);
      view.render(cx);
      await cx.flush({ maxAfterMs: 500 });

      assert.deepEqual(bigReadFileCalls, []);
      assert.equal(bigOpenCalls.length, 1);
      assert.ok(view.groupedItems.some((it) => String(it.text || it.markdown || "").includes("RECENT_USER_PROMPT")));
      assert.ok(view.groupedItems.some((it) => String(it.text || it.markdown || "").includes("RECENT_ASSISTANT_REPLY")));
      assert.equal(view.groupedItems.some((it) => String(it.text || it.markdown || "").includes("OLD_MSG_0")), false);
      assert.equal(view.parserState.items.length <= 600, true);

      // Re-reading unchanged file is skipped via stat size:mtimeMs signature
      await view.refreshTranscript(cx, { forceLocate: false });
      assert.equal(bigOpenCalls.length, 1);

      // Appending a small delta reads via bounded open() delta slice without full readFile
      const handle = await fs.open(bigPath, "a");
      try {
        await handle.write(
          JSON.stringify({
            type: "assistant",
            uuid: "a-delta-2",
            message: { role: "assistant", content: [{ type: "text", text: "DELTA_APPEND_REPLY" }] },
          }) + "\n",
        );
      } finally {
        await handle.close();
      }
      await view.refreshTranscript(cx, { forceLocate: false });

      assert.deepEqual(bigReadFileCalls, []);
      assert.equal(bigOpenCalls.length, 2);
      assert.ok(view.groupedItems.some((it) => String(it.text || it.markdown || "").includes("DELTA_APPEND_REPLY")));
      assert.ok(view.groupedItems.some((it) => String(it.text || it.markdown || "").includes("RECENT_ASSISTANT_REPLY")));

      view.close();
    } finally {
      await fs.rm(fakeHome, { recursive: true, force: true });
    }
  });

  it("restores draft text and attachments and notifies error when hc send rejects or times out", async () => {
    mockState.hcImpl = async (args) => {
      if (args[0] === "send") {
        throw new Error("hc send timed out after 30000ms");
      }
      return { code: 0, stdout: "", stderr: "" };
    };

    const cx = createFakeCx();
    const view = new AgentChat();
    view.init({}, cx);
    view.render(cx);
    await cx.flush();

    view.composer._userType("Revisar PR #42", cx);
    view.addAttachedFiles(["/repo/foo.ts"], cx);
    const tree = view.render(cx);
    const findBtn = (root, id) => {
      if (!root || typeof root !== "object") return null;
      if (root._id === id) return root;
      for (const ch of root._children || []) {
        const hit = findBtn(ch, id);
        if (hit) return hit;
      }
      return null;
    };
    findBtn(tree, "agent-chat-send")._handlers.click({}, cx);
    await cx.flush();

    assert.equal(view.composer.value(), "Revisar PR #42");
    assert.equal(view.composerHasText, true);
    assert.deepEqual(view.attachedFiles, ["/repo/foo.ts"]);
    const errToast = mockState.notifyCalls.find((n) => n?.title === "Could not send message");
    assert.ok(errToast, "expected Could not send message notification");
    assert.equal(errToast.level, "error");
    assert.match(errToast.body, /timed out after 30000ms/);

    view.close();
  });

  it("moves caret to the end of pasted text across empty, mid-text, replacement, and post-change-reset pastes", async () => {
    const cx = createFakeCx();
    const view = new AgentChat();
    view.init({}, cx);
    view.render(cx);
    await cx.flush();

    // 1. Paste into empty composer
    view.composer._userPasteStuck("SELECT * FROM users;", cx);
    assert.equal(view.composer.value(), "SELECT * FROM users;");
    assert.deepEqual(view.composer.selected_range(), { start: 20, end: 20 });

    // 2. Paste at end of existing text
    view.composer._userType("Revisa ", cx);
    view.composer._userPasteStuck("este query", cx);
    assert.equal(view.composer.value(), "Revisa este query");
    assert.deepEqual(view.composer.selected_range(), { start: 17, end: 17 });

    // 3. Paste in middle of existing text
    view.composer.set_selected_range({ start: 7, end: 7 });
    view.lastComposerCaret = 7;
    view.composer._userPasteStuck("por favor ", cx);
    assert.equal(view.composer.value(), "Revisa por favor este query");
    assert.deepEqual(view.composer.selected_range(), { start: 17, end: 17 });

    // 4. Paste over a selected range (replacement shorter than replaced text)
    view.composer.set_selected_range({ start: 7, end: 21 });
    view.composer._userPasteStuck("mi", cx);
    assert.equal(view.composer.value(), "Revisa mi query");
    assert.deepEqual(view.composer.selected_range(), { start: 9, end: 9 });

    // 5. Repeated identical paste immediately after itself
    view.composer._userType("foo", cx);
    view.composer._userPasteStuck("foo", cx);
    assert.equal(view.composer.value(), "foofoo");
    assert.deepEqual(view.composer.selected_range(), { start: 6, end: 6 });

    // 6. Native GPUI reset right after "change" returns -> deferred timer(0) fixes it and saves draft
    view.composer._userType("Base: ", cx);
    view.composer._userPasteStuck("valor copiado", cx, { resetAfterChange: true });
    await cx.flush();
    assert.equal(view.composer.value(), "Base: valor copiado");
    assert.deepEqual(view.composer.selected_range(), { start: 19, end: 19 });

    // Switching chats and coming back preserves the end-of-paste caret position
    setWorld({ activeTabId: "tb-b" });
    view.render(cx);
    await cx.flush();
    setWorld({ activeTabId: "tb-a" });
    view.render(cx);
    await cx.flush();
    assert.equal(view.composer.value(), "Base: valor copiado");
    assert.deepEqual(view.composer.selected_range(), { start: 19, end: 19 });

    // 7. Normal repeated typing ("a" in middle of "a|a") keeps cursor right after typed char
    view.composer._userType("aa", cx, { start: 1, end: 1 });
    view.lastComposerCaret = 1;
    view.composer._userType("aaa", cx, { start: 2, end: 2 });
    assert.deepEqual(view.composer.selected_range(), { start: 2, end: 2 });

    // 8. Pasting file:// URI still attaches file instead of inserting raw text
    view.composer._userType("", cx);
    view.composer._userPasteStuck("file:///repo/README.md", cx);
    assert.equal(view.composer.value(), "");
    assert.deepEqual(view.attachedFiles, ["/repo/README.md"]);

    view.close();
  });

  it("displays sent user messages immediately before hc send resolves, isolates per chat, reconciles without duplicates, and rolls back on send error", async () => {
    const fakeHome = await fs.mkdtemp(path.join(os.tmpdir(), "agent-chat-optimistic-"));
    try {
      const pid = 61616;
      const sessionId = "sess-optimistic-1";
      const sessionsDir = path.join(fakeHome, ".claude", "sessions");
      const projectsDir = path.join(fakeHome, ".claude", "projects", "-repo");
      await fs.mkdir(sessionsDir, { recursive: true });
      await fs.mkdir(projectsDir, { recursive: true });
      await fs.writeFile(
        path.join(sessionsDir, `${pid}.json`),
        JSON.stringify({ pid, sessionId, cwd: "/repo" }),
        "utf8",
      );
      const jsonlPath = path.join(projectsDir, `${sessionId}.jsonl`);
      await fs.writeFile(
        jsonlPath,
        JSON.stringify({
          type: "user",
          uuid: "u-init",
          message: { role: "user", content: "Mensaje inicial" },
        }) + "\n",
        "utf8",
      );

      let resolveSend = null;
      let rejectNextSend = false;
      mockState.home = fakeHome;
      mockState.hcImpl = (args) => {
        if (args[0] === "get" && args[1] === "t1") {
          return Promise.resolve({
            code: 0,
            stdout: JSON.stringify({ address: "t1", cwd: "/repo", foreground: { pid } }),
            stderr: "",
          });
        }
        if (args[0] === "send") {
          if (rejectNextSend) {
            return Promise.reject(new Error("hc send timed out"));
          }
          return new Promise((resolve) => {
            resolveSend = () => resolve({ code: 0, stdout: "", stderr: "" });
          });
        }
        return Promise.resolve({ code: 0, stdout: "", stderr: "" });
      };

      const cx = createFakeCx();
      const view = new AgentChat();
      view.init({}, cx);
      view.render(cx);
      await cx.flush();
      assert.equal(view.visibleRows.length, 1);

      // 1. Send a message while hc send is STILL pending (has NOT resolved yet)
      view.composer._userType("Mensaje instantaneo", cx);
      view.composer._userSubmit(cx);
      await cx.flush({ awaitSpawned: false });

      // Must appear IMMEDIATELY in visibleRows even before hc send resolves or JSONL updates
      assert.equal(view.composer.value(), "");
      assert.equal(view.visibleRows.length, 2);
      assert.equal(view.visibleRows[1].kind, "user");
      assert.equal(view.visibleRows[1].text, "Mensaje instantaneo");
      assert.equal(view.visibleRows[1].optimistic, true);

      // 2. Switching to Chat B must NOT show Chat A's optimistic message; returning preserves it
      setWorld({ activeTabId: "tb-b" });
      view.render(cx);
      await cx.flush({ awaitSpawned: false });
      assert.equal(view.visibleRows.some((r) => r.text === "Mensaje instantaneo"), false);

      setWorld({ activeTabId: "tb-a" });
      view.render(cx);
      await cx.flush({ awaitSpawned: false });
      assert.equal(view.visibleRows.some((r) => r.text === "Mensaje instantaneo"), true);

      // 3. Finish hc send and flush the real user line into JSONL -> reconciles with ZERO duplicates
      resolveSend();
      await cx.flush();
      const handle = await fs.open(jsonlPath, "a");
      try {
        await handle.write(
          JSON.stringify({
            type: "user",
            uuid: "u-real-2",
            message: { role: "user", content: "Mensaje instantaneo" },
          }) + "\n",
        );
      } finally {
        await handle.close();
      }
      await view.refreshTranscript(cx, { forceLocate: false });

      const matches = view.visibleRows.filter((r) => r.kind === "user" && r.text === "Mensaje instantaneo");
      assert.equal(matches.length, 1, "expected exact 1-to-1 reconciliation without duplicate user row");
      assert.equal(matches[0].optimistic, undefined);
      assert.equal(view.getActivePendingUserMessages("tb-a::t1").length, 0);
      assert.equal(view.rowEnterTimes.has(matches[0].id), false, "reconciled real row must not replay enter animation");

      // 4. Failed hc send removes the optimistic message and restores composer draft
      rejectNextSend = true;
      view.composer._userType("Mensaje que falla", cx);
      view.composer._userSubmit(cx);
      await cx.flush();
      assert.equal(view.visibleRows.some((r) => r.text === "Mensaje que falla"), false);
      assert.equal(view.composer.value(), "Mensaje que falla");

      view.close();
    } finally {
      await fs.rm(fakeHome, { recursive: true, force: true });
    }
  });

  it("renders frameless Antigravity-style shimmering action text and elapsed timer without a modal box", async () => {
    const findNode = (root, id) => {
      if (!root || typeof root !== "object") return null;
      if (root._id === id) return root;
      for (const ch of root._children || []) {
        const hit = findNode(ch, id);
        if (hit) return hit;
      }
      return null;
    };
    const collectStr = (node, out = []) => {
      if (typeof node === "string") out.push(node);
      else if (node && typeof node === "object") {
        for (const ch of node._children || []) collectStr(ch, out);
      }
      return out;
    };

    const now = Date.now();
    setWorld({
      agentsList: [
        { address: "t1", pane: "p1", tab: "tb-a", status: "working", since: now - 52_000, app: "claude-code", focused: true },
      ],
    });

    const cx = createFakeCx();
    const view = new AgentChat();
    view.init({}, cx);
    view.render(cx);
    await cx.flush();

    // 1. Thinking state -> "Thinking" + "52s"
    view.groupedItems = [
      { id: "u-1", kind: "user", text: "Analiza esto" },
      { id: "th-1", kind: "thinking", text: "Revisando..." },
    ];
    view.shimmerNow = 400;
    const treeThink = view.render(cx);
    const shimmerEl = findNode(treeThink, "agent-chat-working-shimmer");
    const elapsedEl = findNode(treeThink, "agent-chat-working-elapsed");
    assert.ok(shimmerEl, "expected frameless shimmer container");
    assert.equal(collectStr(shimmerEl).join(""), "Thinking");
    assert.equal(shimmerEl._children.length, "Thinking".length);
    assert.ok(elapsedEl, "expected elapsed duration node");
    assert.match(collectStr(elapsedEl).join(""), /^5\ds$/);
    assert.equal(collectStr(treeThink).join("").includes("is thinking"), false);

    // 2. Running tool call -> "Editing main.js"
    view.groupedItems = [
      { id: "u-1", kind: "user", text: "Edita main.js" },
      { id: "tg-1", kind: "tool_group", calls: [{ toolName: "Edit", filePath: "/repo/main.js", status: "running" }] },
    ];
    const treeTool = view.render(cx);
    assert.equal(collectStr(findNode(treeTool, "agent-chat-working-shimmer")).join(""), "Editing main.js");

    // 3. Default working state (no thinking/tool yet) -> "Working"
    view.groupedItems = [{ id: "u-1", kind: "user", text: "Hola" }];
    const treeWork = view.render(cx);
    assert.equal(collectStr(findNode(treeWork, "agent-chat-working-shimmer")).join(""), "Working");

    view.close();
  });

  it("renders always-visible scrollbar with user prompt checkpoints, hover preview modal, and click-to-jump", async () => {
    const findNode = (root, id) => {
      if (!root || typeof root !== "object") return null;
      if (root._id === id) return root;
      for (const ch of root._children || []) {
        const hit = findNode(ch, id);
        if (hit) return hit;
      }
      return null;
    };
    const collectStr = (node, out = []) => {
      if (typeof node === "string") out.push(node);
      else if (node && typeof node === "object") {
        for (const ch of node._children || []) collectStr(ch, out);
      }
      return out;
    };

    const cx = createFakeCx();
    const view = new AgentChat();
    view.init({}, cx);
    view.render(cx);
    await cx.flush();

    view.groupedItems = [
      { id: "u-1", kind: "user", text: "Explica el flujo de pagos P2P" },
      { id: "a-1", kind: "assistant", markdown: "Detalle del flujo\n".repeat(30) },
      { id: "u-2", kind: "user", text: "Ahora agrega pruebas unitarias para el rollback" },
      { id: "a-2", kind: "assistant", markdown: "Pruebas añadidas\n".repeat(20) },
    ];
    view.rebuildVisibleRows();

    // 1. Single native always-visible scrollbar (no duplicate custom thumb) + both prompt checkpoints
    const tree1 = view.render(cx);
    const nativeSb = findNode(tree1, "scrollbar:agent-chat-list");
    assert.ok(nativeSb, "native Scrollbar.vertical('agent-chat-list') must render");
    assert.equal(nativeSb._mode, "always", "native scrollbar must use mode('always')");
    assert.equal(findNode(tree1, "agent-chat-scrollbar"), null, "must not render a duplicate custom scrollbar overlay");
    assert.equal(findNode(tree1, "agent-chat-scrollbar-thumb"), null, "must not render a duplicate custom thumb");
    const cp0 = findNode(tree1, "chat-checkpoint-0");
    const cp2 = findNode(tree1, "chat-checkpoint-2");
    assert.ok(cp0, "first user prompt checkpoint must render");
    assert.ok(cp2, "second user prompt checkpoint must render");
    assert.equal(findNode(tree1, "agent-chat-checkpoint-popover"), null, "hover popover must stay closed when not hovered");

    // 2. Hovering checkpoint 0 opens preview modal showing Prompt #1 and its text
    cp0._handlers.hover(true, cx);
    const treeHover = view.render(cx);
    const popover = findNode(treeHover, "agent-chat-checkpoint-popover");
    assert.ok(popover, "checkpoint hover popover must open on hover");
    const popoverText = collectStr(popover).join(" ");
    assert.match(popoverText, /Prompt #1/);
    assert.match(popoverText, /Explica el flujo de pagos P2P/);

    // 3. Clicking checkpoint 2 jumps straight to row index 2 via scrollHandle.scroll_to_item
    cp2._handlers.click({}, cx);
    assert.equal(view.scrollHandle._scrolledTo.at(-1), 2);
    assert.equal(view.userScrolledUp, true);

    // 4. Leaving hover closes the preview modal cleanly
    cp0._handlers.hover(false, cx);
    const treeAfterLeave = view.render(cx);
    assert.equal(findNode(treeAfterLeave, "agent-chat-checkpoint-popover"), null);

    view.close();
  });

  it("auto-focuses composer when switching between chats or returning from terminal, including after native pane.focus steals focus", async () => {
    setWorld({ activeTabId: "tb-a", mainStackActive: "main-chat" });

    const cx = createFakeCx();
    const view = new AgentChat();
    view.init({}, cx);

    let focusCalls = 0;
    const origFocus = view.composer.focus.bind(view.composer);
    view.composer.focus = () => {
      focusCalls += 1;
      origFocus();
    };

    // 1. Initial render of Chat A focuses composer immediately
    assert.equal(view.composer.is_focused(), false);
    view.render(cx);
    await cx.flush();
    assert.equal(view.composer.is_focused(), true, "composer should focus on initial chat mount");
    const callsAfterInit = focusCalls;

    // Type a draft in Chat A with caret in the middle
    view.composer._userType("Draft for chat A", cx, { start: 5, end: 5 });

    // 2. Switch to Chat B (simulating keyboard shortcut where focus was lost to hidden terminal pane)
    view.composer.blur();
    assert.equal(view.composer.is_focused(), false);
    setWorld({ activeTabId: "tb-b", mainStackActive: "main-chat" });
    view.render(cx);
    // Run only the 0ms pendingSwitchTask first
    await cx.flush({ maxAfterMs: 0 });
    assert.equal(view.composer.is_focused(), true, "switching to Chat B must focus composer immediately");
    assert.equal(view.composer.value(), "", "Chat B starts with its own isolated empty draft");

    // 3. Simulate Herdr native pane.focus stealing focus back before the 48ms follow-up beat
    view.composer.blur();
    assert.equal(view.composer.is_focused(), false);
    await cx.flush({ maxAfterMs: 60 });
    assert.equal(view.composer.is_focused(), true, "48ms follow-up beat must reclaim composer focus if stolen by native pane.focus");

    // 4. Switch back to Chat A: focuses composer AND preserves Chat A's draft & caret
    view.composer.blur();
    setWorld({ activeTabId: "tb-a", mainStackActive: "main-chat" });
    view.render(cx);
    await cx.flush();
    assert.equal(view.composer.is_focused(), true);
    assert.equal(view.composer.value(), "Draft for chat A");
    assert.deepEqual(view.composer.selected_range(), { start: 5, end: 5 });
    assert.ok(focusCalls > callsAfterInit);

    // 5. Returning to the SAME chat from Terminal mode (becameVisible: false -> true) focuses composer
    setWorld({ activeTabId: "tb-a", mainStackActive: "main-terminal" });
    view.render(cx);
    view.composer.blur();
    setWorld({ activeTabId: "tb-a", mainStackActive: "main-chat" });
    view.render(cx);
    await cx.flush();
    assert.equal(view.composer.is_focused(), true, "returning from terminal to chat must focus composer");

    // 6. When window is inactive, switching chats must NOT steal focus
    mockState.windowInfo = { platform: "linux", active: false, visible: true };
    view.composer.blur();
    setWorld({ activeTabId: "tb-b", mainStackActive: "main-chat" });
    view.render(cx);
    await cx.flush();
    assert.equal(view.composer.is_focused(), false, "inactive window must not auto-focus composer");

    // 7. When a quick menu is open, do not steal focus from the menu
    mockState.windowInfo = { platform: "linux", active: true, visible: true };
    view.composer.blur();
    view.activeQuickMenu = "model";
    assert.equal(view.tryFocusComposer(view.activeAgentKey), false);
    assert.equal(view.composer.is_focused(), false);

    view.close();
  });

  it("caches per-chat transcripts for instant frame-0 switch and suppresses ready flash during cold transcript load", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "herdr-chat-cache-"));
    try {
      const projSlug = "-repo";
      const sessDir = path.join(tmpDir, ".claude", "sessions");
      const projDir = path.join(tmpDir, ".claude", "projects", projSlug);
      await fs.mkdir(sessDir, { recursive: true });
      await fs.mkdir(projDir, { recursive: true });

      const jsonlA = path.join(projDir, "sess-a.jsonl");
      const jsonlB = path.join(projDir, "sess-b.jsonl");
      await fs.writeFile(path.join(sessDir, "1001.json"), JSON.stringify({ sessionId: "sess-a", cwd: "/repo" }));
      await fs.writeFile(path.join(sessDir, "1002.json"), JSON.stringify({ sessionId: "sess-b", cwd: "/repo" }));
      await fs.writeFile(
        jsonlA,
        `${JSON.stringify({ type: "user", message: { content: "Mensaje en Chat A" } })}\n${JSON.stringify({ type: "assistant", message: { content: [{ type: "text", text: "Respuesta de Chat A" }] } })}\n`,
      );
      await fs.writeFile(
        jsonlB,
        `${JSON.stringify({ type: "user", message: { content: "Mensaje en Chat B" } })}\n${JSON.stringify({ type: "assistant", message: { content: [{ type: "text", text: "Respuesta de Chat B" }] } })}\n`,
      );

      mockState.home = tmpDir;
      let releaseChatB = null;
      mockState.hcImpl = async (args) => {
        if (args[0] === "get" && args[1] === "t1") {
          return { code: 0, stdout: JSON.stringify({ pid: 1001, cwd: "/repo" }) };
        }
        if (args[0] === "get" && args[1] === "t2") {
          if (releaseChatB) await releaseChatB;
          return { code: 0, stdout: JSON.stringify({ pid: 1002, cwd: "/repo" }) };
        }
        return { code: 0, stdout: "" };
      };

      const findNode = (node, id) => {
        if (!node || typeof node !== "object") return null;
        if (node._id === id) return node;
        for (const ch of node._children || []) {
          const hit = findNode(ch, id);
          if (hit) return hit;
        }
        return null;
      };
      const collectText = (node, out = []) => {
        if (typeof node === "string") out.push(node);
        else if (node && typeof node === "object") {
          for (const ch of node._children || []) collectText(ch, out);
        }
        return out;
      };

      setWorld({ activeTabId: "tb-a", mainStackActive: "main-chat" });
      const cx = createFakeCx();
      const view = new AgentChat();
      view.init({}, cx);

      // 1. Initial cold frame for Chat A: must render clean loading state, NEVER "Ready for launch"
      const coldTreeA = view.render(cx);
      assert.equal(view.loadingTranscript, true);
      assert.ok(findNode(coldTreeA, "agent-chat-loading-clean"), "cold initial frame must stay clean without ready flash");
      assert.equal(collectText(coldTreeA).join(" ").includes("Ready for launch"), false);

      await cx.flush();
      assert.equal(view.loadingTranscript, false);
      assert.ok(view.visibleRows.some((r) => String(r.text || r.markdown || "").includes("Respuesta de Chat A")));

      // 2. Switch to cold Chat B while its locateSession is still in flight:
      //    must NOT flash "is ready" or keep stale Chat A messages; after >150ms shows subtle shimmer indicator
      let resolveB;
      releaseChatB = new Promise((r) => { resolveB = r; });
      setWorld({ activeTabId: "tb-b", mainStackActive: "main-chat" });
      const coldTreeB = view.render(cx);
      assert.equal(view.loadingTranscript, true);
      assert.equal(view.visibleRows.length, 0);
      assert.ok(findNode(coldTreeB, "agent-chat-loading-clean"), "cold switch to Chat B must show clean surface on frame 0");
      assert.equal(collectText(coldTreeB).join(" ").includes("Ready for launch"), false);

      // Simulate slow load (>150ms): shimmer loading state appears instead of "Ready for launch"
      view.loadingStartedAt = Date.now() - 220;
      const slowTreeB = view.render(cx);
      assert.ok(findNode(slowTreeB, "agent-chat-loading-state"), "slow cold load >=150ms must show subtle shimmer loading state");
      assert.equal(collectText(slowTreeB).join(" ").includes("Ready for launch"), false);

      // Finish loading Chat B
      resolveB();
      releaseChatB = null;
      await cx.flush();
      assert.equal(view.loadingTranscript, false);
      assert.ok(view.visibleRows.some((r) => String(r.text || r.markdown || "").includes("Respuesta de Chat B")));

      // 3. Switch BACK to cached Chat A: renders Chat A messages IMMEDIATELY on frame 0 (before cx.flush!)
      setWorld({ activeTabId: "tb-a", mainStackActive: "main-chat" });
      const warmTreeA = view.render(cx);
      assert.equal(view.loadingTranscript, false, "warm cached chat must not enter loading state");
      assert.ok(view.visibleRows.some((r) => String(r.text || r.markdown || "").includes("Respuesta de Chat A")), "cached Chat A messages must appear on frame 0");
      assert.equal(findNode(warmTreeA, "agent-chat-loading-clean"), null);
      assert.equal(collectText(warmTreeA).join(" ").includes("Ready for launch"), false);

      // 4. Switch to truly empty brand-new Chat C (no JSONL yet): shows clean load first, then "Ready for launch" once confirmed empty
      setWorld({ activeTabId: "tb-c", mainStackActive: "main-chat" });
      const coldTreeC = view.render(cx);
      assert.equal(view.loadingTranscript, true);
      assert.equal(collectText(coldTreeC).join(" ").includes("Ready for launch"), false);
      await cx.flush();
      assert.equal(view.loadingTranscript, false);
      const readyTreeC = view.render(cx);
      assert.equal(collectText(readyTreeC).join(" ").includes("Ready for launch"), true, "genuinely empty chat must show ready state once initial load confirms empty");

      view.close();
      assert.equal(view.transcriptCache.size(), 0, "close() must release cached transcripts");
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it("toggles between Chat and Terminal via nextCommand (Ctrl+T / agent-chat.toggle), focusing terminal or composer cleanly", async () => {
    mockState.enableNextCommand = true;
    setWorld({ activeTabId: "tb-a", mainStackActive: "main-chat" });
    const cx = createFakeCx();
    const view = new AgentChat();
    view.init({}, cx);
    view.render(cx);
    await cx.flush({ awaitSpawned: false });

    const deliverCommand = async (cmd) => {
      if (mockState.commandWaiters.length > 0) {
        const resolve = mockState.commandWaiters.shift();
        resolve(cmd);
      } else {
        mockState.commandQueue.push(cmd);
      }
      await Promise.resolve();
      await Promise.resolve();
    };

    // 1. Ctrl+T in Chat mode -> switches to Terminal mode, writes goddard.chatView override, focuses pane p1
    mockState.runCalls = [];
    await deliverCommand("toggle");
    assert.equal(mockState.sharedData["goddard.chatView"]?.["tb-a"]?.mode, "terminal");
    assert.deepEqual(mockState.runCalls, [
      { cmd: "layout.select", args: { stack: "main-stack", child: "main-terminal" } },
      { cmd: "pane.focus", args: { pane: "p1" } },
    ]);

    // 2. Host switches stack to main-terminal; Ctrl+T again -> switches back to Chat mode & focuses composer
    setWorld({ activeTabId: "tb-a", mainStackActive: "main-terminal" });
    view.render(cx);
    view.composer.blur();
    mockState.runCalls = [];
    await deliverCommand("agent-chat.toggle");
    assert.equal(mockState.sharedData["goddard.chatView"]?.["tb-a"]?.mode, "chat");
    assert.deepEqual(mockState.runCalls, [
      { cmd: "layout.select", args: { stack: "main-stack", child: "main-chat" } },
    ]);

    setWorld({ activeTabId: "tb-a", mainStackActive: "main-chat" });
    view.render(cx);
    await cx.flush({ awaitSpawned: false });
    assert.equal(view.composer.is_focused(), true, "toggling back to Chat via Ctrl+T must focus composer");

    // 3. Non-agent shell tab: Ctrl+T is a safe no-op
    setWorld({
      activeTabId: "tb-shell",
      tabs: [{ id: "tb-shell", name: "bash", active: true, panes: 1 }],
      agentsList: [],
      terminalsList: [{ address: "t9", turn: 0, labels: {} }],
      mainStackActive: "main-terminal",
    });
    mockState.panes = [{ pane: "p9", tab: "tb-shell", terminal: "t9", cwd: "/repo" }];
    mockState.runCalls = [];
    await deliverCommand("toggle");
    assert.deepEqual(mockState.runCalls, []);

    view.close();
  });

  it("keeps reading viewport anchored while agent streams new text, pins top window rows, and shows Latest jump button", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "herdr-chat-scroll-"));
    try {
      const sessDir = path.join(tmpDir, ".claude", "sessions");
      const projDir = path.join(tmpDir, ".claude", "projects", "-repo");
      await fs.mkdir(sessDir, { recursive: true });
      await fs.mkdir(projDir, { recursive: true });

      const sessionPath = path.join(projDir, "sess-stream.jsonl");
      const mkUser = (uuid, text) =>
        JSON.stringify({ type: "user", uuid, message: { role: "user", content: text } });
      const mkAssistant = (uuid, text) =>
        JSON.stringify({ type: "assistant", uuid, message: { role: "assistant", content: [{ type: "text", text }] } });

      const initialLines = [
        mkUser("u-1", "Analiza el flujo de remesas"),
        mkAssistant("a-1", "Párrafo 1: inicio del análisis que el usuario está leyendo."),
      ];
      await fs.writeFile(path.join(sessDir, "9001.json"), JSON.stringify({ sessionId: "sess-stream", cwd: "/repo" }));
      await fs.writeFile(sessionPath, initialLines.join("\n") + "\n");

      mockState.home = tmpDir;
      mockState.hcImpl = async (args) => {
        if (args[0] === "get") {
          return { code: 0, stdout: JSON.stringify({ pid: 9001, cwd: "/repo", foreground: { pid: 9001, cwd: "/repo" } }) };
        }
        return { code: 0, stdout: "", stderr: "" };
      };
      setWorld({
        activeTabId: "tb-a",
        mainStackActive: "main-chat",
        agents: [{ address: "t1", tab: "tb-a", app: "claude", status: "working", since: Date.now() - 2000 }],
      });

      const findById = (node, id) => {
        if (!node || typeof node !== "object") return null;
        if (node._id === id) return node;
        for (const ch of node._children || []) {
          const hit = findById(ch, id);
          if (hit) return hit;
        }
        return null;
      };

      const cx = createFakeCx();
      const view = new AgentChat();
      view.init({}, cx);
      view.render(cx);
      await cx.flush();

      // 1. Initial load scrolls once to bottom and marks initial scroll complete
      assert.equal(view.hasCompletedInitialScroll, true);
      const initialScrollCalls = view.scrollHandle._scrolledTo.length;
      assert.ok(initialScrollCalls >= 1, "initial chat load must scroll once to bottom");

      // Simulate viewport overflowing as agent streams below (GPUI negative offset.y = -200, viewport 600, content 1800)
      let fakeOffY = -200;
      let fakeContentH = 1800;
      view.scrollHandle.offset = () => ({ x: 0, y: fakeOffY });
      view.scrollHandle.viewport_size = () => ({ width: 800, height: 600 });
      view.scrollHandle.content_size = () => ({ width: 800, height: fakeContentH });

      // 2. Agent streams multiple new responses while working -> ZERO scroll_to_item pushes!
      const scrolledBeforeStream = view.scrollHandle._scrolledTo.length;
      const streamedLines = [
        ...initialLines,
        mkAssistant("a-2", "Párrafo 2 generado mientras el usuario lee el párrafo 1."),
        mkAssistant("a-3", "Párrafo 3 con más detalles de arquitectura."),
      ];
      await fs.writeFile(sessionPath, streamedLines.join("\n") + "\n");
      fakeContentH = 2400;
      await view.refreshTranscript(cx);
      await cx.flush();

      assert.equal(
        view.scrollHandle._scrolledTo.length,
        scrolledBeforeStream,
        "streaming agent output must NOT call scroll_to_item or push the user's reading view",
      );
      assert.equal(view.hasUnreadBelow, true, "unread output below viewport must be tracked");

      // 3. Render shows floating `Latest` jump button so user can jump down whenever ready
      const treeWhileReading = view.render(cx);
      const latestBtn = findById(treeWhileReading, "agent-chat-scroll-bottom");
      assert.ok(latestBtn, "Latest button must appear when streaming content extends below viewport");

      // 4. Even when total rows exceed visibleLimit while reading, top visible row stays pinned (no upward jump!)
      view.visibleLimit = 3;
      view.lastSliceStart = 0;
      const extraLines = [
        ...streamedLines,
        mkAssistant("a-4", "Párrafo 4"),
        mkAssistant("a-5", "Párrafo 5"),
      ];
      await fs.writeFile(sessionPath, extraLines.join("\n") + "\n");
      await view.refreshTranscript(cx);
      await cx.flush();
      assert.equal(view.visibleRows[0]?.id, "u-1", "top visible row must remain pinned while reading so content never shifts upward");
      assert.equal(
        view.scrollHandle._scrolledTo.length,
        scrolledBeforeStream,
        "appending rows past visibleLimit must still trigger 0 auto-scrolls",
      );

      // 5. Unavailable layout metrics (0x0) during poll must NEVER falsely clear userScrolledUp
      view.userScrolledUp = true;
      view.lastWheelUpAt = 0;
      view.scrollHandle.viewport_size = () => ({ width: 0, height: 0 });
      view.scrollHandle.content_size = () => ({ width: 0, height: 0 });
      view.onPollTick(cx);
      assert.equal(view.userScrolledUp, true, "zero layout metrics must never reset userScrolledUp");

      // 6. Clicking `Latest` explicitly scrolls to bottom once, clears unread state, and re-engages bottom-follow
      view.scrollHandle.viewport_size = () => ({ width: 800, height: 600 });
      view.scrollHandle.content_size = () => ({ width: 800, height: 2400 });
      fakeOffY = -1800; // now at bottom edge
      latestBtn._handlers.click({ stop_propagation() {} }, cx);
      const afterLatestClicks = view.scrollHandle._scrolledTo.length;
      assert.ok(afterLatestClicks > scrolledBeforeStream, "clicking Latest must scroll to bottom");
      assert.equal(view.userScrolledUp, false);
      assert.equal(view.hasUnreadBelow, false);
      const treeAtBottom = view.render(cx);
      assert.equal(
        findById(treeAtBottom, "agent-chat-scroll-bottom"),
        null,
        "Latest button must hide once user is at the bottom",
      );

      // 7. While user IS at the very bottom, new streamed text MUST auto-scroll (push old text upward)
      view.autoScrollUntil = 0; // expire initial Latest window so decision relies purely on nearBottom === true
      const moreLinesAtBottom = [
        ...extraLines,
        mkAssistant("a-6", "Párrafo 6 generado mientras el usuario está totalmente abajo."),
      ];
      await fs.writeFile(sessionPath, moreLinesAtBottom.join("\n") + "\n");
      await view.refreshTranscript(cx);
      await cx.flush();
      assert.ok(
        view.scrollHandle._scrolledTo.length > afterLatestClicks,
        "streaming output while at the very bottom MUST auto-scroll to push older text upward",
      );
      assert.equal(view.hasUnreadBelow, false);

      // 8. As soon as user scrolls up slightly off bottom, next streamed output stays anchored (0 auto-scrolls)
      view.autoScrollUntil = 0;
      view.scrollFollowUpTask = null;
      fakeOffY = -1500; // 300px above bottom
      const scrolledBeforeDetach = view.scrollHandle._scrolledTo.length;
      const moreLinesAfterScrollUp = [
        ...moreLinesAtBottom,
        mkAssistant("a-7", "Párrafo 7 no debe mover la vista si el usuario subió."),
      ];
      await fs.writeFile(sessionPath, moreLinesAfterScrollUp.join("\n") + "\n");
      await view.refreshTranscript(cx);
      await cx.flush();
      assert.equal(
        view.scrollHandle._scrolledTo.length,
        scrolledBeforeDetach,
        "streaming after scrolling above bottom must NOT auto-scroll",
      );
      assert.equal(view.userScrolledUp, true);
      assert.equal(view.hasUnreadBelow, true);

      view.close();
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it("queues messages while agent is working and supports Send now, Edit, Delete, per-chat isolation, and auto-flush on done", async () => {
    const sentPayloads = [];
    let failNextSend = false;
    mockState.hcImpl = async (args) => {
      if (args[0] === "send") {
        if (failNextSend) {
          failNextSend = false;
          throw new Error("temporary send failure");
        }
        sentPayloads.push({ address: args[3], text: args[4] });
        return { code: 0, stdout: "{}" };
      }
      return { code: 0, stdout: "" };
    };
    const workingAgents = [
      { address: "t1", tab: "tb-a", app: "claude", status: "working", since: Date.now() - 1000 },
      { address: "t2", tab: "tb-b", app: "claude", status: "done" },
    ];
    setWorld({
      activeTabId: "tb-a",
      mainStackActive: "main-chat",
      agentsList: workingAgents,
    });

    const findById = (node, id) => {
      if (!node || typeof node !== "object") return null;
      if (node._id === id) return node;
      for (const ch of node._children || []) {
        const hit = findById(ch, id);
        if (hit) return hit;
      }
      return null;
    };
    const collectText = (node, out = []) => {
      if (typeof node === "string") out.push(node);
      else if (node && typeof node === "object") {
        for (const ch of node._children || []) collectText(ch, out);
      }
      return out;
    };

    const cx = createFakeCx();
    const view = new AgentChat();
    view.init({}, cx);
    view.render(cx);
    await cx.flush();

    // 1. Composer shows "Queue" while agent is working and user has non-slash text
    view.composer.set_value("Follow-up step one");
    const typingTree = view.render(cx);
    const sendBtn = findById(typingTree, "agent-chat-send");
    assert.ok(collectText(sendBtn).includes("Queue"), "primary button must say Queue while working");

    // 2. Submitting while working queues the message instead of calling hc send immediately
    await view.sendComposerMessage(cx);
    assert.equal(sentPayloads.length, 0, "queued message must not call hc send immediately");
    assert.equal(view.composer.value(), "", "composer must clear after queuing");

    // Queue a second message with an attachment
    view.composer.set_value("Second queued prompt");
    view.attachedFiles = ["/repo/src/spec.md"];
    await view.sendComposerMessage(cx);
    assert.equal(sentPayloads.length, 0);

    // 3. Rendered queue card displays English labels: Send now, Edit, Delete, and matches composer width natively
    view.contentWidth = 1280;
    const queueTree = view.render(cx);
    const wrap = findById(queueTree, "agent-chat-queue-wrap");
    const card = findById(queueTree, "agent-chat-queue-card");
    const shell = findById(queueTree, "agent-chat-composer-shell");
    const composerInner = shell?._children?.[0];
    assert.ok(wrap, "queued messages wrapper must render");
    assert.ok(card, "queued messages card must render above composer");
    assert.ok(shell, "composer shell must render");
    assert.equal(wrap._styles.pl, undefined, "queue wrapper must not use JS-computed pl padding");
    assert.equal(wrap._styles.pr, undefined, "queue wrapper must not use JS-computed pr padding");
    assert.equal(wrap._styles.px, 24, "queue wrapper must use native min horizontal padding");
    assert.equal(wrap._styles.justify_center, true, "queue wrapper must center via GPUI flex");
    assert.equal(shell._styles.pl, undefined, "composer shell must not use JS-computed pl padding");
    assert.equal(shell._styles.pr, undefined, "composer shell must not use JS-computed pr padding");
    assert.equal(shell._styles.px, 24, "composer shell must use native min horizontal padding");
    assert.equal(shell._styles.justify_center, true, "composer shell must center via GPUI flex");
    assert.equal(card._styles.max_w, 740, "queue card must share native max_w(740) column width");
    assert.equal(composerInner._styles.max_w, 740, "composer inner column must share native max_w(740) column width");
    const cardText = collectText(card).join(" ");
    assert.match(cardText, /2 queued messages/);
    assert.match(cardText, /Follow-up step one/);
    assert.match(cardText, /Second queued prompt/);
    assert.match(cardText, /\+1 file/);
    assert.match(cardText, /Send now/);
    assert.match(cardText, /Edit/);
    assert.match(cardText, /Delete/);

    // 4. Per-chat isolation: switching to Chat B hides Chat A's queue; switching back shows it
    setWorld({ activeTabId: "tb-b", mainStackActive: "main-chat", agentsList: workingAgents });
    const treeB = view.render(cx);
    await cx.flush();
    assert.equal(findById(treeB, "agent-chat-queue-card"), null, "Chat B must not see Chat A's queued messages");

    setWorld({ activeTabId: "tb-a", mainStackActive: "main-chat", agentsList: workingAgents });
    const treeABack = view.render(cx);
    await cx.flush();
    assert.ok(findById(treeABack, "agent-chat-queue-card"), "returning to Chat A must restore its queue card");

    // 5. Clicking Edit on item 1 restores its text + attachment to composer, focuses it, and removes from queue
    const editBtn1 = findById(treeABack, "agent-chat-queue-edit-1");
    assert.ok(editBtn1);
    editBtn1._handlers.click({ stop_propagation() {} }, cx);
    assert.equal(view.composer.value(), "Second queued prompt");
    assert.deepEqual(view.attachedFiles, ["/repo/src/spec.md"]);
    assert.equal(view.composer.is_focused(), true);
    assert.equal(view.messageQueue.count("tb-a::t1"), 1);

    // Re-queue edited message and queue a third message to test Delete + Send now + Auto-flush
    view.composer.set_value("Edited second prompt");
    await view.sendComposerMessage(cx);
    view.composer.set_value("Third disposable prompt");
    await view.sendComposerMessage(cx);
    assert.equal(view.messageQueue.count("tb-a::t1"), 3);

    // 6. Clicking Delete removes the third message cleanly without sending
    const tree3 = view.render(cx);
    const delBtn2 = findById(tree3, "agent-chat-queue-delete-2");
    assert.ok(delBtn2);
    delBtn2._handlers.click({ stop_propagation() {} }, cx);
    assert.equal(view.messageQueue.count("tb-a::t1"), 2);
    assert.equal(sentPayloads.length, 0);

    // 7. Clicking Send now dispatches immediately (and rolls back to front of queue on error!)
    const tree2 = view.render(cx);
    const sendNowBtn0 = findById(tree2, "agent-chat-queue-send-0");
    assert.ok(sendNowBtn0);
    failNextSend = true;
    sendNowBtn0._handlers.click({ stop_propagation() {} }, cx);
    await cx.flush();
    assert.equal(sentPayloads.length, 0);
    assert.equal(view.messageQueue.count("tb-a::t1"), 2, "failed Send now must restore item at front of queue");
    assert.equal(view.messageQueue.peek("tb-a::t1")?.rawText, "Follow-up step one");

    const treeRetry = view.render(cx);
    findById(treeRetry, "agent-chat-queue-send-0")._handlers.click({ stop_propagation() {} }, cx);
    await cx.flush();
    assert.equal(sentPayloads.length, 1);
    assert.equal(sentPayloads[0].text, "Follow-up step one");
    assert.equal(view.messageQueue.count("tb-a::t1"), 1);

    // 8. When agent finishes working (`status: "done"`), remaining queued message auto-flushes FIFO
    setWorld({
      activeTabId: "tb-a",
      mainStackActive: "main-chat",
      agentsList: [
        { address: "t1", tab: "tb-a", app: "claude", status: "done" },
        { address: "t2", tab: "tb-b", app: "claude", status: "done" },
      ],
    });
    view.onPollTick(cx);
    await cx.flush();
    assert.equal(sentPayloads.length, 2, "agent finishing work must auto-flush the next queued message");
    assert.match(sentPayloads[1].text, /Edited second prompt/);
    assert.equal(view.messageQueue.count("tb-a::t1"), 0);
    assert.equal(findById(view.render(cx), "agent-chat-queue-card"), null, "queue card must disappear once empty");

    view.close();
  });

  it("renders icon-only quota button next to model selector and adapts progress popover transparently for Claude and Antigravity", async () => {
    let claudeCalls = 0;
    let agyCalls = 0;
    mockState.execImpl = async (cmd, args) => {
      if (cmd === "claude" && Array.isArray(args) && args.includes("/usage")) {
        claudeCalls += 1;
        return {
          code: 0,
          stdout: [
            "You are currently using your Claude Max subscription to power your Claude Code usage",
            "Current session: 35% used · resets Dec 18 at 6pm (America/Bogota)",
            "Current week (all models): 50% used · resets Dec 22 at 10am (America/Bogota)",
            "Current week (Fable): 88% used · resets Dec 22 at 10am (America/Bogota)",
          ].join("\n"),
          stderr: "",
        };
      }
      if (cmd === "agy" && Array.isArray(args) && args[0] === "usage") {
        agyCalls += 1;
        return {
          code: 0,
          stdout: JSON.stringify({
            status: "SUCCESS",
            command: {
              name: "usage",
              data: {
                groups: [
                  {
                    name: "Gemini Models",
                    description: "Models within this group: Gemini 4 Neon, Gemini 4 Carbon",
                    buckets: [
                      { id: "gemini-5h", name: "Five Hour Limit Remaining", window: "5h", remaining_fraction: 0.72, reset_time: "2099-01-01T00:00:00Z" },
                      { id: "gemini-weekly", name: "Weekly Limit Remaining", window: "weekly", remaining_fraction: 0.34, reset_time: "2099-01-04T00:00:00Z" },
                    ],
                  },
                  {
                    name: "Claude and GPT models",
                    description: "Models within this group: Claude Opus 5.5, Claude Sonnet 5.5",
                    buckets: [
                      { id: "3p-weekly", name: "Weekly Limit Remaining", window: "weekly", remaining_fraction: 0.9 },
                    ],
                  },
                ],
              },
            },
          }),
          stderr: "",
        };
      }
      return { code: 0, stdout: "", stderr: "" };
    };

    const findById = (node, id) => {
      if (!node || typeof node !== "object") return null;
      if (node._id === id) return node;
      for (const ch of node._children || []) {
        const hit = findById(ch, id);
        if (hit) return hit;
      }
      return null;
    };
    const collectText = (node, out = []) => {
      if (typeof node === "string") {
        out.push(node);
        return out;
      }
      if (!node || typeof node !== "object") return out;
      for (const ch of node._children || []) collectText(ch, out);
      return out;
    };

    const mixedAgents = [
      { address: "t1", tab: "tb-a", app: "claude", status: "idle" },
      { address: "t2", tab: "tb-b", app: "agy", status: "idle" },
    ];
    setWorld({ activeTabId: "tb-a", mainStackActive: "main-chat", agentsList: mixedAgents });

    const cx = createFakeCx();
    const view = new AgentChat();
    view.init({}, cx);
    const treeClosed = view.render(cx);
    await cx.flush();

    // 1. Quota preloads automatically on activation and button displays compact mini-bars + `5h 35%`
    const usageBtn = findById(treeClosed, "agent-quick-usage");
    assert.ok(usageBtn, "quota pill button #agent-quick-usage must render in composer toolbar");
    assert.equal(findById(treeClosed, "agent-chat-usage-popover"), null, "popover must stay closed initially");
    assert.equal(claudeCalls, 1, "Claude quota must preload automatically before first click");
    const treePreloaded = view.render(cx);
    assert.match(collectText(findById(treePreloaded, "agent-quick-usage")).join(""), /5h 35%/);

    // 2. Clicking button opens minimalist Plan usage popover immediately from cache
    findById(treePreloaded, "agent-quick-usage")._handlers.click({ stop_propagation() {} }, cx);
    await cx.flush();

    const treeClaude = view.render(cx);
    const claudePopover = findById(treeClaude, "agent-chat-usage-popover");
    assert.ok(claudePopover, "clicking quota button must open compact Plan usage popover");
    const claudeText = collectText(claudePopover).join(" ");
    assert.match(claudeText, /Plan usage/);
    assert.match(claudeText, /Max/);
    assert.match(claudeText, /5h 35%/);
    assert.match(claudeText, /Fable 88%/);
    assert.equal(findById(claudePopover, "agent-usage-close"), null, "minimal popover must not render close X button");
    assert.equal(findById(claudePopover, "agent-usage-terminal-cmd"), null, "minimal popover must not render redundant /usage button");

    // 3. Refresh button renders working-agent ring spinner while loading and restores circular refresh icon when idle
    view.loadingQuota = true;
    const refreshingBtn = findById(view.render(cx), "agent-usage-refresh");
    const refreshingSvg = refreshingBtn?._children?.find((c) => c?._kind === "svg");
    assert.equal(refreshingSvg?._arg, "mods/agent-chat/icons/spinner.svg");
    assert.equal(refreshingSvg?._spin, 900);
    assert.ok(refreshingSvg?._styles?.text_color, "spinner must set signalRed text_color");

    view.loadingQuota = false;
    const idleBtn = findById(view.render(cx), "agent-usage-refresh");
    const idleSvg = idleBtn?._children?.find((c) => c?._kind === "svg");
    assert.equal(idleSvg?._arg, "mods/agent-chat/icons/refresh.svg");
    assert.equal(idleSvg?._spin, undefined);

    // 4. Refresh button forces fresh fetch; clicking backdrop hides popover
    findById(claudePopover, "agent-usage-refresh")._handlers.click({ stop_propagation() {} }, cx);
    await cx.flush();
    assert.equal(claudeCalls, 2);

    findById(treeClaude, "agent-chat-popover-backdrop")._handlers.click({ stop_propagation() {} }, cx);
    assert.equal(findById(view.render(cx), "agent-chat-usage-popover"), null);

    // 4. Switching to Antigravity chat preloads and adapts transparently to grouped Gemini + Claude/GPT quotas
    setWorld({ activeTabId: "tb-b", mainStackActive: "main-chat", agentsList: mixedAgents });
    const treeBClosed = view.render(cx);
    await cx.flush();
    assert.equal(agyCalls, 1, "Antigravity quota must preload automatically on chat switch");
    findById(treeBClosed, "agent-quick-usage")._handlers.click({ stop_propagation() {} }, cx);
    await cx.flush();

    const treeAgy = view.render(cx);
    const agyPopover = findById(treeAgy, "agent-chat-usage-popover");
    assert.ok(agyPopover, "Antigravity quota popover must open cleanly");
    const agyText = collectText(agyPopover).join(" ");
    assert.match(agyText, /Plan usage/);
    assert.match(agyText, /Gemini Models/);
    assert.match(agyText, /66%/);
    assert.match(agyText, /Claude and GPT models/);
    assert.match(agyText, /10%/);

    // 5. Regression: when `claude -p "/usage"` returns empty, Claude falls back to live idle terminal probe
    //    using valid `hc send --force --json`, `cx.sleep`, bordered TUI parsing, and `hc keys ... esc`.
    let sentUsageToTerm = false;
    let dismissedEsc = false;
    let sleepCalls = 0;
    const prevExecImpl = mockState.execImpl;
    const prevHcImpl = mockState.hcImpl;
    mockState.execImpl = async (cmd, args) => {
      if (cmd === "claude" && Array.isArray(args) && args.includes("/usage")) {
        return { code: 0, stdout: "", stderr: "" };
      }
      return prevExecImpl(cmd, args);
    };
    mockState.hcImpl = async (args) => {
      if (args[0] === "send" && args[1] === "--force" && args[2] === "--json" && args[4] === "/usage") {
        sentUsageToTerm = true;
        return { code: 0, stdout: "{}" };
      }
      if (args[0] === "read" && sentUsageToTerm) {
        return {
          code: 0,
          stdout: [
            "╭──────────────────────────────────────────╮",
            "│ Current session                          │",
            "│ ████████▌░░░░░░░░░░ 42% used             │",
            "│ Resets 7pm (America/Bogota)              │",
            "│ Current week (Fable)                     │",
            "│ ████░░░░░░░░░░░░░░░ 19% used             │",
            "│ Resets Dec 22 at 10am (America/Bogota)   │",
            "╰──────────────────────────────────────────╯",
          ].join("\n"),
        };
      }
      if (args[0] === "keys" && args[2] === "esc") {
        dismissedEsc = true;
        return { code: 0, stdout: "" };
      }
      return prevHcImpl ? prevHcImpl(args) : { code: 0, stdout: "" };
    };
    cx.sleep = async () => { sleepCalls += 1; };

    setWorld({ activeTabId: "tb-a", mainStackActive: "main-chat", agentsList: mixedAgents });
    view.accountQuotaCache.clear();
    const treeFallbackClosed = view.render(cx);
    await cx.flush();
    findById(treeFallbackClosed, "agent-quick-usage")._handlers.click({ stop_propagation() {} }, cx);
    await cx.flush();

    assert.equal(sentUsageToTerm, true, "fallback must send /usage using valid `hc send --force --json`");
    assert.ok(sleepCalls >= 1, "fallback must wait using QuickJS-compatible `cx.sleep`");
    assert.equal(dismissedEsc, true, "fallback must dismiss Claude /usage modal via `hc keys <addr> esc`");

    const treeTermParsed = view.render(cx);
    const termPopover = findById(treeTermParsed, "agent-chat-usage-popover");
    const termText = collectText(termPopover).join(" ");
    assert.match(termText, /5h 42%/);
    assert.match(termText, /Fable 19%/);

    // Close popover cleanly before leaving test
    findById(treeTermParsed, "agent-chat-popover-backdrop")._handlers.click({ stop_propagation() {} }, cx);
    assert.equal(findById(view.render(cx), "agent-chat-usage-popover"), null);
    await cx.flush();

    view.close();
  });

  it("stays at bottom when agent finishes responding: resists transient empty reads, recovers unintended top resets, keeps stable IDs, and respects genuine scroll-up", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "herdr-chat-jump-top-"));
    try {
      const pid = 88991;
      const sessionId = "sess-jump-top";
      const cwd = "/work/demo";
      const slug = cwd.replace(/[^a-zA-Z0-9-]/g, "-");
      const sessionsDir = path.join(tmpDir, ".claude", "sessions");
      const projectsDir = path.join(tmpDir, ".claude", "projects", slug);
      await fs.mkdir(sessionsDir, { recursive: true });
      await fs.mkdir(projectsDir, { recursive: true });
      await fs.writeFile(path.join(sessionsDir, `${pid}.json`), JSON.stringify({ pid, sessionId, cwd }));

      const mkUser = (id, text) => JSON.stringify({
        type: "user",
        uuid: id,
        message: { role: "user", content: text },
      });
      const mkAssistant = (id, text) => JSON.stringify({
        type: "assistant",
        uuid: id,
        message: { role: "assistant", model: "claude-sonnet-4-6", content: [{ type: "text", text }] },
      });

      const sessionPath = path.join(projectsDir, `${sessionId}.jsonl`);
      const initialLines = [
        mkUser("u-1", "Pregunta 1"),
        mkAssistant("a-1", "Respuesta 1 inicial."),
        mkUser("u-2", "Pregunta 2"),
        mkAssistant("a-2", "Respuesta 2 en progreso..."),
      ];
      await fs.writeFile(sessionPath, initialLines.join("\n") + "\n");

      mockState.home = tmpDir;
      mockState.hcImpl = async (args) => {
        if (args[0] === "get") {
          return { code: 0, stdout: JSON.stringify({ pid, cwd, foreground: { pid, cwd } }) };
        }
        return { code: 0, stdout: "{}" };
      };

      let agentStatus = "working";
      const syncWorld = () => setWorld({
        activeTabId: "tb-a",
        mainStackActive: "main-chat",
        agentsList: [
          {
            address: "t1",
            tab: "tb-a",
            pane: "p1",
            app: "claude",
            focused: true,
            status: agentStatus,
            since: Date.now() - 5000,
          },
        ],
      });
      syncWorld();

      const findById = (node, id) => {
        if (!node || typeof node !== "object") return null;
        if (node._id === id) return node;
        for (const ch of node._children || []) {
          const hit = findById(ch, id);
          if (hit) return hit;
        }
        return null;
      };

      const cx = createFakeCx();
      const view = new AgentChat();
      view.init({}, cx);
      view.render(cx);
      await cx.flush();
      assert.equal(view.visibleRows.length, 4, "initial transcript must load all 4 rows");

      // Simulate user pinned all the way at the bottom of a long scrollable chat
      let fakeOffY = -1800;
      let fakeContentH = 2400;
      view.scrollHandle.offset = () => ({ x: 0, y: fakeOffY });
      view.scrollHandle.viewport_size = () => ({ width: 800, height: 600 });
      view.scrollHandle.content_size = () => ({ width: 800, height: fakeContentH });
      view.autoScrollUntil = 0;
      view.scrollFollowUpTask = null;
      view.onPollTick(cx);
      await cx.flush();
      assert.equal(view.userScrolledUp, false);
      assert.equal(view.lastKnownNearBottom, true);
      assert.equal(view.lastKnownScrollOffsetY, 1800);

      // 1. Transient single 0-byte read mid-flush must NOT wipe visibleRows or unmount #agent-chat-list
      const rowCountBeforeEmpty = view.visibleRows.length;
      await fs.writeFile(sessionPath, "");
      await view.refreshTranscript(cx);
      await cx.flush();
      assert.equal(
        view.visibleRows.length,
        rowCountBeforeEmpty,
        "single transient 0-byte read must never empty visibleRows or unmount scroll container",
      );

      // 2. Agent writes final answer and finishes (working -> done) while GPUI abruptly resets offset.y to 0
      const finalLines = [
        ...initialLines,
        mkAssistant("a-3", "Respuesta final completa con [doc](https://example.com/doc)."),
      ];
      await fs.writeFile(sessionPath, finalLines.join("\n") + "\n");
      agentStatus = "done";
      syncWorld();
      fakeOffY = 0; // simulate unintended GPUI jump-to-top right as agent finishes
      fakeContentH = 2900;
      const scrollsBeforeFinish = view.scrollHandle._scrolledTo.length;

      await view.refreshTranscript(cx);
      await cx.flush();

      assert.ok(
        view.scrollHandle._scrolledTo.length > scrollsBeforeFinish,
        "finishing response after unintended jump-to-top must immediately re-scroll to bottom",
      );
      assert.equal(
        view.userScrolledUp,
        false,
        "unintended top reset while pinned to bottom must NOT latch userScrolledUp=true",
      );

      // 3. Even if the top reset happens one poll later (after refresh already ran), onPollTick recovers it
      view.autoScrollUntil = 0;
      view.scrollFollowUpTask = null;
      fakeOffY = -2300; // back at bottom
      view.onPollTick(cx);
      assert.equal(view.lastKnownNearBottom, true);
      assert.equal(view.lastKnownScrollOffsetY, 2300);

      view.lastSettleActivityAt = Date.now();
      fakeOffY = 0; // sudden GPUI reset to y=0 with zero wheel/pointer/checkpoint input
      const scrollsBeforePollRecover = view.scrollHandle._scrolledTo.length;
      view.onPollTick(cx);
      assert.ok(
        view.scrollHandle._scrolledTo.length > scrollsBeforePollRecover,
        "onPollTick must recover unintended jump-to-top right after agent settles",
      );
      assert.equal(view.userScrolledUp, false);

      // 4. Stable IDs stay present across working -> done and hasEarlier toggle
      fakeOffY = -2300;
      view.visibleLimit = 3;
      view.rebuildVisibleRows();
      const tree = view.render(cx);
      assert.ok(findById(tree, "agent-chat-root"), "root container must have stable id");
      assert.equal(findById(tree, "agent-chat-header"), null, "agent-chat-header must be removed");
      assert.equal(findById(tree, "agent-chat-toggle-tools"), null, "Expand sources button must be removed");
      assert.equal(findById(tree, "agent-chat-open-terminal"), null, "header Terminal button must be removed");
      assert.ok(findById(tree, "agent-chat-earlier-bar"), "earlier bar must have stable id");
      assert.ok(findById(tree, "agent-chat-viewport"), "viewport must have stable id");
      assert.ok(findById(tree, "agent-chat-list"), "scroll list must have stable id");
      assert.ok(findById(tree, "agent-chat-latest-links"), "latest links bar must have stable id");
      assert.ok(findById(tree, "agent-chat-composer-shell"), "composer shell must have stable id");

      // 5. Genuine user wheel-up to y=0 MUST stay at the top (never overridden)
      fakeOffY = -2300;
      view.autoScrollUntil = 0;
      view.scrollFollowUpTask = null;
      view.onPollTick(cx);
      const viewport = findById(tree, "agent-chat-viewport");
      viewport._handlers.scroll_wheel({ delta: { x: 0, y: 120 } }, cx);
      fakeOffY = 0;
      view.lastSettleActivityAt = Date.now();
      const scrollsAfterUserWheel = view.scrollHandle._scrolledTo.length;
      view.onPollTick(cx);
      assert.equal(
        view.scrollHandle._scrolledTo.length,
        scrollsAfterUserWheel,
        "genuine user wheel-up to top must NEVER be overridden",
      );
      assert.equal(view.userScrolledUp, true);

      view.close();
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it("delivers live Claude responses to queued messages in Chat mode via async watchFolder loop and reply follow without toggling Terminal", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "herdr-chat-queued-reply-"));
    try {
      const pid = 99442;
      const sessionId = "sess-queued-reply";
      const cwd = "/work/queued-demo";
      const slug = cwd.replace(/[^a-zA-Z0-9-]/g, "-");
      const sessionsDir = path.join(tmpDir, ".claude", "sessions");
      const projectsDir = path.join(tmpDir, ".claude", "projects", slug);
      await fs.mkdir(sessionsDir, { recursive: true });
      await fs.mkdir(projectsDir, { recursive: true });
      await fs.writeFile(path.join(sessionsDir, `${pid}.json`), JSON.stringify({ pid, sessionId, cwd }));

      const mkUser = (id, text) => JSON.stringify({
        type: "user",
        uuid: id,
        message: { role: "user", content: text },
      });
      const mkAssistant = (id, text) => JSON.stringify({
        type: "assistant",
        uuid: id,
        message: { role: "assistant", model: "claude-sonnet-4-6", content: [{ type: "text", text }] },
      });

      const sessionPath = path.join(projectsDir, `${sessionId}.jsonl`);
      const turn1Lines = [
        mkUser("u-1", "Primera pregunta"),
        mkAssistant("a-1", "Primera respuesta inicial."),
      ];
      await fs.writeFile(sessionPath, turn1Lines.join("\n") + "\n");

      const sentPayloads = [];
      mockState.home = tmpDir;
      mockState.enableWatchFolder = true;
      mockState.hcImpl = async (args) => {
        if (args[0] === "get") {
          return { code: 0, stdout: JSON.stringify({ pid, cwd, foreground: { pid, cwd } }) };
        }
        if (args[0] === "send") {
          sentPayloads.push(args[4]);
          return { code: 0, stdout: "{}" };
        }
        return { code: 0, stdout: "{}" };
      };

      let agentStatus = "working";
      const syncWorld = () => setWorld({
        activeTabId: "tb-a",
        mainStackActive: "main-chat",
        agentsList: [
          {
            address: "t1",
            tab: "tb-a",
            pane: "p1",
            app: "claude",
            focused: true,
            status: agentStatus,
            since: Date.now() - 4000,
          },
        ],
      });
      syncWorld();

      const settleIo = async (maxAfterMs = 0) => {
        for (let i = 0; i < 4; i += 1) {
          await new Promise((r) => setTimeout(r, 8));
          await cx.flush({ awaitSpawned: false, maxAfterMs });
        }
      };

      const cx = createFakeCx();
      const view = new AgentChat();
      view.init({}, cx);
      view.render(cx);
      // Do not await long-lived watchFolder spawn promise; let real fs I/O + 0ms timers settle
      await settleIo(0);

      assert.equal(view.sessionPath, sessionPath, "sessionPath must be located");
      assert.equal(mockState.watchWaiters.length, 1, "ensureWatcher must start an active Promise-based watchFolder loop");

      // Queue TWO messages while Claude is working
      view.composer.set_value("Mensaje encolado 1");
      await view.sendComposerMessage(cx);
      view.composer.set_value("Mensaje encolado 2");
      await view.sendComposerMessage(cx);
      assert.equal(view.messageQueue.count("tb-a::t1"), 2);

      // Claude finishes turn 1 -> onPollTick auto-flushes ONLY message 1 (message 2 waits!)
      agentStatus = "done";
      syncWorld();
      view.onPollTick(cx);
      await settleIo(0);
      assert.deepEqual(sentPayloads, ["Mensaje encolado 1"]);
      assert.equal(view.messageQueue.count("tb-a::t1"), 1, "second queued message must remain queued while waiting for message 1 turn");

      // Next poll while status is still transiently `done` must NOT prematurely fire message 2
      view.onPollTick(cx);
      await settleIo(0);
      assert.deepEqual(sentPayloads, ["Mensaje encolado 1"], "2nd queued message must not fire while 1st auto-flush awaits working");

      // Simulate transient layout drift (nearBottom === false) while waiting for Claude's reply to queued msg 1
      let fakeOffY = -1200;
      let fakeContentH = 2200;
      view.scrollHandle.offset = () => ({ x: 0, y: fakeOffY });
      view.scrollHandle.viewport_size = () => ({ width: 800, height: 600 });
      view.scrollHandle.content_size = () => ({ width: 800, height: fakeContentH });
      view.onPollTick(cx);
      assert.equal(view.userScrolledUp, false, "waiting for dispatched queued reply must not falsely set userScrolledUp=true");

      // Late trailing assistant chunk from turn 1 arrives BEFORE queued msg 1 is written to JSONL:
      // must NOT wipe awaitingReplyUntil while optimistic queued user message is still pending!
      const lateTurn1Lines = [
        ...turn1Lines,
        mkAssistant("a-1b", "Cierre tardío del turno 1."),
      ];
      await fs.writeFile(sessionPath, lateTurn1Lines.join("\n") + "\n");
      const w1 = mockState.watchWaiters.shift();
      w1.resolve([sessionPath]);
      await settleIo(150);
      assert.ok(view.awaitingReplyUntil > Date.now(), "late turn-1 chunk must not cancel awaitingReplyUntil for pending queued message");

      // Claude now writes the queued user prompt + its assistant response to JSONL;
      // watchFolder wakes up and loads + scrolls to the response in Chat mode WITHOUT toggling Terminal!
      const scrollsBeforeReply = view.scrollHandle._scrolledTo.length;
      const turn2Lines = [
        ...lateTurn1Lines,
        mkUser("u-2", "Mensaje encolado 1"),
        mkAssistant("a-2", "Respuesta directa al mensaje encolado 1."),
      ];
      await fs.writeFile(sessionPath, turn2Lines.join("\n") + "\n");
      const w2 = mockState.watchWaiters.shift();
      assert.ok(w2, "watchFolder loop must re-arm automatically after each event");
      w2.resolve([sessionPath]);
      await settleIo(150);

      assert.ok(
        view.visibleRows.some((r) => r.kind === "assistant" && r.markdown?.includes("Respuesta directa al mensaje encolado 1")),
        "queued message response must appear live in Chat mode via watchFolder without toggling Terminal",
      );
      assert.ok(
        view.scrollHandle._scrolledTo.length > scrollsBeforeReply,
        "queued message response must scroll cleanly into view even after transient layout drift",
      );
      assert.equal(view.followNextReplyChatKey, null, "followNextReplyChatKey must clear once assistant reply arrives");

      // Closing view must cancel the active watchFolder handle cleanly
      const activeWaiter = mockState.watchWaiters[mockState.watchWaiters.length - 1];
      view.close();
      assert.equal(activeWaiter?.cancelled, true, "close() must cancel the active FolderWatch handle");
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it("renders always-available icon-only split Send button, opens actions menu, sends/queues actions, and opens layout settings", async () => {
    const findById = (node, id) => {
      if (!node || typeof node !== "object") return null;
      if (node._id === id) return node;
      for (const ch of node._children || []) {
        const hit = findById(ch, id);
        if (hit) return hit;
      }
      return null;
    };
    const collectText = (node, out = []) => {
      if (typeof node === "string") {
        out.push(node);
        return out;
      }
      if (!node || typeof node !== "object") return out;
      for (const ch of node._children || []) collectText(ch, out);
      return out;
    };

    const sentPayloads = [];
    mockState.overlayCalls = [];
    mockState.hcImpl = async (args) => {
      if (args?.[0] === "send") {
        sentPayloads.push(args[args.length - 1]);
      }
      return { code: 0, stdout: "", stderr: "" };
    };

    const setStatus = (status) => {
      setWorld({
        activeTabId: "tb-a",
        mainStackActive: "main-chat",
        agentsList: [{ address: "t1", tab: "tb-a", app: "claude", status }],
      });
    };
    setStatus("done");

    const cx = createFakeCx();
    const view = new AgentChat();
    view.init({}, cx);
    await cx.flush();
    view.activeAgent = mockState.agents[0];
    view.activeAgentKey = "tb-a::t1";
    view.composerDraftKey = "tb-a::t1";
    view.groupedItems = [];

    // 1. Empty chat: icon-only Send (no "Send" text) and split chevron menu are present
    let tree = view.render(cx);
    const sendBtn = findById(tree, "agent-chat-send");
    assert.ok(sendBtn, "expected #agent-chat-send");
    assert.equal(collectText(sendBtn).join("").includes("Send"), false, "Send button must be icon-only without 'Send' label");
    const menuBtn = findById(tree, "agent-chat-send-menu");
    assert.ok(menuBtn, "expected #agent-chat-send-menu on empty chat");

    // 2. After user messages exist, split Send menu must STILL be available
    view.groupedItems = [{ id: "u-1", kind: "user", text: "Previous question" }];
    tree = view.render(cx);
    assert.ok(findById(tree, "agent-chat-send-menu"), "expected #agent-chat-send-menu after prior turns");

    // 3. Toggle open and closed via #agent-chat-send-menu; popover must float outside composer shell
    findById(tree, "agent-chat-send-menu")._handlers.click({}, cx);
    assert.equal(view.activeQuickMenu, "send-actions");
    tree = view.render(cx);
    const shell = findById(tree, "agent-chat-composer-shell");
    assert.equal(findById(shell, "agent-quick-popover"), null, "send-actions popover must float outside #agent-chat-composer-shell");
    const backdrop = findById(tree, "agent-chat-popover-backdrop");
    assert.ok(backdrop, "expected floating #agent-chat-popover-backdrop on #agent-chat-root");
    const popover = findById(tree, "agent-quick-popover");
    assert.ok(popover, "expected #agent-quick-popover to open");
    const popoverText = collectText(popover).join(" ");
    assert.ok(popoverText.includes("Actions"), "expected sentence-case Actions label");
    assert.equal(popoverText.includes("ACTIONS"), false, "must not use all-caps ACTIONS label");
    assert.equal(findById(popover, "quick-close-send-actions"), null, "floating menu must not render close X button");
    assert.ok(popoverText.includes("Plan"), "expected Plan label");
    assert.ok(popoverText.includes("Implement"), "expected Implement label");
    assert.ok(popoverText.includes("Review"), "expected Review label");
    assert.ok(popoverText.includes("Manage actions…"), "expected Manage actions… footer label");
    assert.ok(findById(tree, "quick-send-action-plan"), "expected default Plan action");
    assert.ok(findById(tree, "quick-manage-send-actions"), "expected Manage actions footer");

    // Clicking outside on the backdrop dismisses the floating popover
    backdrop._handlers.click({ stop_propagation() {} }, cx);
    assert.equal(view.activeQuickMenu, null, "clicking backdrop must close activeQuickMenu");
    tree = view.render(cx);
    assert.equal(findById(tree, "agent-quick-popover"), null, "expected popover to close after backdrop click");

    // Second toggle via menu button also opens & closes cleanly
    findById(tree, "agent-chat-send-menu")._handlers.click({}, cx);
    assert.equal(view.activeQuickMenu, "send-actions");
    findById(tree, "agent-chat-send-menu")._handlers.click({}, cx);
    assert.equal(view.activeQuickMenu, null);
    tree = view.render(cx);
    assert.equal(findById(tree, "agent-quick-popover"), null, "expected popover to close on second click");

    // Usage popover also floats outside #agent-chat-composer-shell
    findById(tree, "agent-quick-usage")._handlers.click({}, cx);
    tree = view.render(cx);
    assert.equal(findById(findById(tree, "agent-chat-composer-shell"), "agent-chat-usage-popover"), null, "usage popover must float outside composer shell");
    assert.ok(findById(tree, "agent-chat-usage-popover"), "expected floating #agent-chat-usage-popover");
    findById(tree, "agent-chat-popover-backdrop")._handlers.click({ stop_propagation() {} }, cx);
    assert.equal(view.activeQuickMenu, null);
    await cx.flush();
    sentPayloads.length = 0;

    // 4. Open menu with composer text and click Plan -> sends "<plan prompt>\n\n<user text>", clears composer
    view.composer.set_value("Refactor auth middleware");
    findById(tree, "agent-chat-send-menu")._handlers.click({}, cx);
    tree = view.render(cx);
    findById(tree, "quick-send-action-plan")._handlers.click({}, cx);
    await cx.flush();
    assert.equal(sentPayloads.length, 1);
    assert.ok(sentPayloads[0].includes("implementation plan"), "expected Plan prompt prefix");
    assert.ok(sentPayloads[0].endsWith("\n\nRefactor auth middleware"), "expected user text appended after blank line");
    assert.equal(view.composer.value(), "", "composer should clear after sending action");
    assert.equal(view.activeQuickMenu, null, "menu should close after selecting action");

    // 5. Open menu with empty composer and click Review -> sends Review prompt alone
    tree = view.render(cx);
    findById(tree, "agent-chat-send-menu")._handlers.click({}, cx);
    tree = view.render(cx);
    findById(tree, "quick-send-action-review")._handlers.click({}, cx);
    await cx.flush();
    assert.equal(sentPayloads.length, 2);
    assert.ok(sentPayloads[1].includes("Review the code"), "expected Review prompt sent standalone");

    // 6. While agent is working: empty composer renders icon-only Stop (no "Stop" text),
    //    and clicking Implement with text queues the message instead of sending immediately
    setStatus("working");
    view.activeAgent = mockState.agents[0];
    tree = view.render(cx);
    assert.equal(
      collectText(findById(tree, "agent-chat-send")).join("").includes("Stop"),
      false,
      "Stop button must be icon-only without 'Stop' label",
    );
    view.composer.set_value("Fix edge case");
    tree = view.render(cx);
    assert.ok(findById(tree, "agent-chat-send-menu"), "expected #agent-chat-send-menu while working");
    findById(tree, "agent-chat-send-menu")._handlers.click({}, cx);
    tree = view.render(cx);
    findById(tree, "quick-send-action-implement")._handlers.click({}, cx);
    await cx.flush();
    assert.equal(sentPayloads.length, 2, "action while working must queue instead of calling hc send immediately");
    assert.equal(view.messageQueue.count("tb-a::t1"), 1, "expected queued action message");
    assert.equal(view.composer.value(), "", "composer should clear after queueing action");

    // 7. Clicking Manage Actions… closes popover and opens goddard-modals layout-settings on actions tab
    tree = view.render(cx);
    findById(tree, "agent-chat-send-menu")._handlers.click({}, cx);
    tree = view.render(cx);
    findById(tree, "quick-manage-send-actions")._handlers.click({}, cx);
    assert.equal(view.activeQuickMenu, null);
    assert.equal(mockState.overlayCalls.length, 1);
    assert.equal(mockState.overlayCalls[0].mod, "goddard-modals");
    assert.deepEqual(mockState.overlayCalls[0].props, { role: "layout-settings", tab: "actions" });

    view.close();
  });

  it("animates interactive Goddard UFO mascot smoothly at >= 30 FPS with constant color", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "goddard-mascot-"));
    const prevWindow = globalThis.window;
    const prevDateNow = Date.now;
    const paintCalls = [];
    try {
      globalThis.window = {
        ...(prevWindow && typeof prevWindow === "object" ? prevWindow : {}),
        paint_path: (builtPath, color) => {
          paintCalls.push({ builtPath, color });
          return {
            _kind: "paint_path",
            _color: color,
            _children: [],
            absolute() { return this; },
            inset_0() { return this; },
          };
        },
      };
      let fakeNow = 10000;
      Date.now = () => fakeNow;

      mockState.appHome = tmpDir;
      setWorld({
        activeTabId: "tb-a",
        mainStackActive: "main-chat",
        agentsList: [{ address: "t1", tab: "tb-a", app: "claude", status: "done" }],
      });
      const collectPaintPaths = (node, out = []) => {
        if (!node || typeof node !== "object") return out;
        if (node._kind === "paint_path") out.push(node);
        if (Array.isArray(node._children)) {
          for (const ch of node._children) collectPaintPaths(ch, out);
        }
        return out;
      };
      const findById = (node, id) => {
        if (!node || typeof node !== "object") return null;
        if (node._id === id) return node;
        if (Array.isArray(node._children)) {
          for (const ch of node._children) {
            const hit = findById(ch, id);
            if (hit) return hit;
          }
        }
        return null;
      };
      const collectText = (node, out = []) => {
        if (typeof node === "string") {
          out.push(node);
          return out;
        }
        if (!node || typeof node !== "object") return out;
        if (Array.isArray(node._children)) {
          for (const ch of node._children) collectText(ch, out);
        }
        return out;
      };

      const cx = createFakeCx();
      const view = new AgentChat();
      view.init({}, cx);
      await cx.flush();
      view.activeAgent = mockState.agents[0];
      view.activeAgentKey = "tb-a::t1";
      view.composerDraftKey = "tb-a::t1";

      // 1. Confirmed empty new chat renders painted mascot and advances continuously on 32ms onBreathTick
      view.loadingTranscript = false;
      view.visibleRows = [];
      let tree = view.render(cx);
      const idlePainted = collectPaintPaths(tree);
      assert.equal(idlePainted.length, 2, "expected stroke + fill paint_path layers for mascot");
      const idleColor = idlePainted[0]._color;
      assert.equal(collectText(tree).join(" ").includes("Ready for launch"), true);
      assert.equal(view.composer._placeholder, "Type a prompt...");

      const y0 = view.mascotRig.floatY;
      for (let i = 0; i < 10; i += 1) {
        fakeNow += 32;
        view.onBreathTick(cx);
      }
      assert.ok(Math.abs(view.mascotRig.floatY - y0) > 0.3, "expected smooth continuous hover float");

      // 2. Typing eases smoothly into reading (no instant jump) with the exact same constant color
      view.composer._userType("Help me refactor", cx);
      fakeNow += 32;
      view.onBreathTick(cx);
      assert.ok(view.mascotRig.readingWeight > 0 && view.mascotRig.readingWeight < 0.5, "reading should ease in smoothly");
      for (let i = 0; i < 15; i += 1) {
        fakeNow += 32;
        view.onBreathTick(cx);
      }
      assert.ok(view.mascotRig.readingWeight > 0.95);
      tree = view.render(cx);
      const readingPainted = collectPaintPaths(tree);
      assert.equal(readingPainted.length, 2);
      assert.equal(readingPainted[0]._color, idleColor, "mascot color must stay constant when switching to reading");

      // 3. Clearing composer eases smoothly back toward idle
      view.composer._userType("", cx);
      fakeNow += 32;
      view.onBreathTick(cx);
      assert.ok(view.mascotRig.readingWeight > 0.5 && view.mascotRig.readingWeight < 1, "reading should ease out smoothly");

      // 4. Slow cold load (>= 150ms) tilts smoothly into thinking with constant color and no "is ready"
      view.loadingTranscript = true;
      view.loadingStartedAt = fakeNow - 220;
      for (let i = 0; i < 18; i += 1) {
        fakeNow += 32;
        view.onBreathTick(cx);
      }
      assert.ok(view.mascotRig.thinkingWeight > 0.9);
      assert.ok(view.mascotRig.tiltDeg < -2);
      tree = view.render(cx);
      const loadingEl = findById(tree, "agent-chat-loading-state");
      assert.ok(loadingEl, "expected #agent-chat-loading-state");
      const thinkingPainted = collectPaintPaths(loadingEl);
      assert.equal(thinkingPainted.length, 2);
      assert.equal(thinkingPainted[0]._color, idleColor, "mascot color must stay constant when switching to thinking");
      assert.equal(collectText(tree).join(" ").includes("Ready for launch"), false);

      // 5. Sending first message from empty ready state launches curved dock flight with placeholder
      view.loadingTranscript = false;
      view.visibleRows = [];
      view.groupedItems = [];
      mockState.agents[0].status = "done";
      view.activeAgent = mockState.agents[0];
      view.mascotEmptyReadyChatKey = null;
      view.mascotDockFlight = null;
      tree = view.render(cx);
      assert.equal(view.mascotEmptyReadyChatKey, view.activeAgentKey);
      assert.equal(findById(tree, "agent-chat-mascot-flight"), null);

      // Dispatch first message -> launches flight immediately while reserving 28x28 dock placeholder
      const dispatchPromise = view.dispatchMessageToAgent({
        agentAddress: "t1",
        chatKey: view.activeAgentKey,
        text: "Hello",
        rawText: "Hello",
        cx,
      });
      await cx.flush();
      await dispatchPromise;
      assert.ok(view.mascotDockFlight, "first message should start dock flight");
      tree = view.render(cx);
      let flightEl = findById(tree, "agent-chat-mascot-flight");
      let workingBar = findById(tree, "agent-chat-working");
      assert.ok(flightEl, "expected #agent-chat-mascot-flight immediately after first send");
      assert.ok(findById(workingBar, "agent-chat-mascot-dock-placeholder"), "expected placeholder reserving dock slot");
      assert.equal(collectPaintPaths(flightEl).length, 2);
      assert.equal(collectPaintPaths(flightEl)[0]._color, idleColor, "flight mascot keeps constant color");

      // Mid-flight (~260ms): still flying and shrinking between 120px and 28px
      const startSize = view.getActiveMascotFlightFrame(fakeNow).size;
      fakeNow += 260;
      view.onBreathTick(cx);
      const midFrame = view.getActiveMascotFlightFrame(fakeNow);
      assert.ok(midFrame && midFrame.size < startSize && midFrame.size > 28, "expected mid-flight shrink");
      tree = view.render(cx);
      assert.ok(findById(tree, "agent-chat-mascot-flight"));

      // Touchdown (>= 520ms): flight unmounts and docked 28px mascot renders in #agent-chat-working
      fakeNow += 320;
      view.onBreathTick(cx);
      assert.equal(view.mascotDockFlight, null, "flight should clear upon completion");

      // 6. Once docked with messages (visibleRows.length > 0), mascot stays persistently in #agent-chat-working
      view.loadingTranscript = false;
      view.visibleRows = [{ kind: "user", id: "u1", text: "Hello" }];
      view.groupedItems = [
        { id: "u1", kind: "user", text: "Hello" },
        { id: "th1", kind: "thinking", text: "Thinking..." },
      ];
      mockState.agents[0].status = "working";
      view.activeAgent = mockState.agents[0];
      view.wasAgentWorking = true;
      for (let i = 0; i < 18; i += 1) {
        fakeNow += 32;
        view.onBreathTick(cx);
      }
      assert.ok(view.mascotRig.thinkingWeight > 0.9, "docked mascot should think during Thinking activity");
      tree = view.render(cx);
      assert.equal(findById(tree, "agent-chat-mascot-flight"), null);
      workingBar = findById(tree, "agent-chat-working");
      assert.ok(workingBar, "expected #agent-chat-working");
      assert.ok(findById(workingBar, "agent-chat-working-shimmer"), "expected shimmer while working");
      assert.equal(collectPaintPaths(workingBar).length, 2, "expected docked mascot inside #agent-chat-working");
      assert.equal(collectPaintPaths(workingBar)[0]._color, idleColor, "docked mascot keeps constant color");

      // 7. Active tool call (Editing main.js) shifts docked mascot smoothly to reading
      view.groupedItems = [
        { id: "u1", kind: "user", text: "Hello" },
        { id: "tg1", kind: "tool_group", calls: [{ toolName: "Edit", filePath: "/repo/main.js", status: "running" }] },
      ];
      for (let i = 0; i < 18; i += 1) {
        fakeNow += 32;
        view.onBreathTick(cx);
      }
      assert.ok(view.mascotRig.readingWeight > 0.9, "docked mascot should shift to reading during tool activity");

      // 8. Transition working -> done slides BOTH UFO and working text down together to 0px (0% idle CPU)
      //    Regression: refreshTranscript() on completion MUST NOT slam mascotDockPresence to 0!
      view.awaitingReplyUntil = 0;
      mockState.agents[0].status = "done";
      view.activeAgent = mockState.agents[0];
      await view.refreshTranscript(cx);
      assert.equal(view.mascotDockPresence, 1, "refreshTranscript must preserve dock presence so exit animation plays");
      view.visibleRows = [{ kind: "user", id: "u1", text: "Hello" }];
      fakeNow += 32;
      view.onBreathTick(cx);
      assert.ok(view.mascotDockPresence > 0 && view.mascotDockPresence < 1, `dock should start exiting smoothly (got ${view.mascotDockPresence})`);
      tree = view.render(cx);
      workingBar = findById(tree, "agent-chat-working");
      assert.ok(workingBar, "exiting #agent-chat-working remains mounted while sliding down");
      assert.ok(findById(workingBar, "agent-chat-working-shimmer"), "working text slides down together with UFO");
      assert.equal(collectPaintPaths(workingBar).length, 2, "mascot remains painted while sliding down");
      assert.equal(collectPaintPaths(workingBar)[0]._color.slice(0, 7).toLowerCase(), idleColor.slice(0, 7).toLowerCase());

      // Finish exit slide-down (~512ms) -> completely unmounted, 0px occupied, lastWorkingActivity cleared, zero idle ticks
      for (let i = 0; i < 16; i += 1) {
        fakeNow += 32;
        view.onBreathTick(cx);
      }
      assert.equal(view.mascotDockPresence, 0, "dock presence should settle to 0");
      assert.equal(view.lastWorkingActivity, null, "lastWorkingActivity should clear when collapsed");
      tree = view.render(cx);
      assert.equal(findById(tree, "agent-chat-working"), null, "working strip must unmount at 0px when idle");
      const phaseWhenIdle = view.mascotRig.phaseMs;
      fakeNow += 32;
      view.onBreathTick(cx);
      assert.equal(view.mascotRig.phaseMs, phaseWhenIdle, "collapsed idle dock must not advance mascotRig");

      // Next working turn smoothly slides the dock & mascot back up alongside shimmer with constant color
      mockState.agents[0].status = "working";
      view.activeAgent = mockState.agents[0];
      fakeNow += 32;
      view.onBreathTick(cx);
      assert.ok(view.mascotDockPresence > 0 && view.mascotDockPresence < 1, "dock should animate back in smoothly");
      for (let i = 0; i < 16; i += 1) {
        fakeNow += 32;
        view.onBreathTick(cx);
      }
      assert.equal(view.mascotDockPresence, 1);
      tree = view.render(cx);
      workingBar = findById(tree, "agent-chat-working");
      assert.ok(workingBar && findById(workingBar, "agent-chat-working-shimmer"));
      assert.equal(collectPaintPaths(workingBar)[0]._color, idleColor);

      // 9. Switching to another chat clears flight and dock presence state
      view.scheduleAgentSwitch({ address: "t2", tab: "tb-b", app: "claude", status: "done" }, "tb-b", "/repo", cx);
      assert.equal(view.mascotDockFlight, null);
      assert.equal(view.mascotEmptyReadyChatKey, null);
      assert.equal(view.mascotDockPresence, 0);

      // 10. When #main-chat is hidden, onBreathTick short-circuits without advancing mascotRig
      setWorld({
        activeTabId: "tb-a",
        mainStackActive: "main-terminal",
        agentsList: [{ address: "t1", tab: "tb-a", app: "claude", status: "working" }],
      });
      const phaseWhenVisible = view.mascotRig.phaseMs;
      fakeNow += 32;
      view.onBreathTick(cx);
      assert.equal(view.mascotRig.phaseMs, phaseWhenVisible, "hidden chat must not advance mascotRig");

      view.close();
    } finally {
      Date.now = prevDateNow;
      globalThis.window = prevWindow;
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it("clears stale transcript when closing and reopening a new agent session in the same terminal", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "goddard-restart-"));
    try {
      const oldJsonl = path.join(tmpDir, "sess-old.jsonl");
      const newEmptyJsonl = path.join(tmpDir, "sess-new-empty.jsonl");
      await fs.writeFile(
        oldJsonl,
        `${JSON.stringify({ type: "user", message: { role: "user", content: "Old session interaction" } })}\n` +
          `${JSON.stringify({ type: "assistant", message: { role: "assistant", content: [{ type: "text", text: "Old reply" }] } })}\n`,
        "utf8",
      );
      await fs.writeFile(newEmptyJsonl, "", "utf8");

      const collectText = (node, out = []) => {
        if (typeof node === "string") {
          out.push(node);
          return out;
        }
        if (node && typeof node === "object" && Array.isArray(node._children)) {
          for (const ch of node._children) collectText(ch, out);
        }
        return out;
      };

      mockState.appHome = tmpDir;
      let currentLocate = {
        located: { path: oldJsonl, sessionId: "sess-old", source: "pid" },
        livePids: [1111],
      };

      setWorld({
        activeTabId: "tb-a",
        mainStackActive: "main-chat",
        agentsList: [{ address: "t1", tab: "tb-a", app: "claude", status: "done" }],
      });

      const cx = createFakeCx();
      const view = new AgentChat();
      view.init({}, cx);
      view.locateSession = async () => currentLocate;
      await cx.flush();

      // 1. Load Session 1 (PID 1111, sess-old.jsonl)
      view.render(cx);
      await cx.flush();
      assert.equal(view.sessionPath, oldJsonl);
      assert.equal(view.sessionPid, 1111);
      assert.ok(view.groupedItems.some((it) => String(it.text || "").includes("Old session interaction")));

      // 2. Switch to Terminal mode, close Session 1, open brand-new Session 2 (PID 2222, pid-empty)
      setWorld({
        activeTabId: "tb-a",
        mainStackActive: "main-terminal",
        agentsList: [{ address: "t1", tab: "tb-a", app: "claude", status: "idle" }],
      });
      view.render(cx); // marks wasVisible = false
      currentLocate = {
        located: { path: null, sessionId: "sess-new", source: "pid-empty" },
        livePids: [2222],
      };

      // Return to Chat mode: becameVisible MUST forceLocate and clear old session!
      setWorld({
        activeTabId: "tb-a",
        mainStackActive: "main-chat",
        agentsList: [{ address: "t1", tab: "tb-a", app: "claude", status: "idle" }],
      });
      view.render(cx);
      await cx.flush();
      assert.equal(view.sessionPath, null, "brand-new pid-empty session must clear stale sessionPath");
      assert.equal(view.sessionId, "sess-new");
      assert.equal(view.sessionPid, 2222);
      assert.equal(view.groupedItems.length, 0);
      assert.equal(view.transcriptCache.get("tb-a::t1"), null);
      assert.equal(mockState.sharedData["goddard.agentSessions"]?.t1, undefined);
      const readyTree = view.render(cx);
      assert.equal(collectText(readyTree).join(" ").includes("Old session interaction"), false);
      assert.equal(collectText(readyTree).join(" ").includes("Ready for launch"), true);

      // 3. Reload Session 1, then restart with PID 3333 before new PID/lock file exists (located: null)
      currentLocate = {
        located: { path: oldJsonl, sessionId: "sess-old", source: "pid" },
        livePids: [1111],
      };
      await view.refreshTranscript(cx, { forceLocate: true });
      assert.equal(view.sessionPath, oldJsonl);
      currentLocate = { located: null, livePids: [3333] };
      await view.refreshTranscript(cx, { forceLocate: true });
      assert.equal(view.sessionPath, null, "OS PID change must clear stale session even when located is null");
      assert.equal(view.sessionPid, 3333);
      assert.equal(view.groupedItems.length, 0);

      // 4. Reload Session 1, then switch to Antigravity presence-lock-empty
      currentLocate = {
        located: { path: oldJsonl, sessionId: "sess-old", source: "pid" },
        livePids: [1111],
      };
      await view.refreshTranscript(cx, { forceLocate: true });
      assert.equal(view.sessionPath, oldJsonl);
      currentLocate = {
        located: { path: null, sessionId: "new-agy", source: "presence-lock-empty" },
        livePids: [4444],
      };
      await view.refreshTranscript(cx, { forceLocate: true });
      assert.equal(view.sessionPath, null, "presence-lock-empty must clear stale session");
      assert.equal(view.groupedItems.length, 0);

      // 5. Exiting agent on the same tab (agent: null) evicts transcriptCache instead of saving dead session
      currentLocate = {
        located: { path: oldJsonl, sessionId: "sess-old", source: "pid" },
        livePids: [1111],
      };
      await view.refreshTranscript(cx, { forceLocate: true });
      assert.equal(view.sessionPath, oldJsonl);
      view.saveTranscriptSnapshot("tb-a::t1");
      assert.ok(view.transcriptCache.get("tb-a::t1"));
      view.scheduleAgentSwitch(null, "tb-a", "/repo", cx);
      assert.equal(view.transcriptCache.get("tb-a::t1"), null, "agent exit on same tab must evict transcriptCache");
      await cx.flush();
      assert.equal(mockState.sharedData["goddard.agentSessions"]?.t1, undefined);

      // 6. Switching to a newly created 0-message JSONL clears previous session rows
      view.scheduleAgentSwitch({ address: "t1", tab: "tb-a", app: "claude", status: "done" }, "tb-a", "/repo", cx);
      await cx.flush();
      assert.equal(view.sessionPath, oldJsonl);
      assert.ok(view.groupedItems.length > 0);
      currentLocate = {
        located: { path: newEmptyJsonl, sessionId: "sess-new-empty", source: "pid" },
        livePids: [5555],
      };
      await view.refreshTranscript(cx, { forceLocate: true });
      assert.equal(view.sessionPath, newEmptyJsonl);
      assert.equal(view.groupedItems.length, 0, "empty new JSONL must not retain previous session rows");

      view.close();
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it("evicts exited agent sessions while hidden, preserves active toggles, prunes background cache, and retries unconfirmed locates", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "herdr-hidden-exit-"));
    const collectText = (node, out = []) => {
      if (typeof node === "string") {
        out.push(node);
        return out;
      }
      if (node && typeof node === "object" && Array.isArray(node._children)) {
        for (const ch of node._children) collectText(ch, out);
      }
      return out;
    };

    try {
      const oldJsonl = path.join(tmpDir, "sess-old.jsonl");
      await fs.writeFile(
        oldJsonl,
        `${JSON.stringify({ type: "user", message: { role: "user", content: "Previous terminal chat" } })}\n` +
          `${JSON.stringify({ type: "assistant", message: { role: "assistant", content: [{ type: "text", text: "Previous reply" }] } })}\n`,
        "utf8",
      );
      mockState.appHome = tmpDir;

      let currentLocate = {
        located: { path: oldJsonl, sessionId: "sess-old", source: "pid" },
        livePids: [1111, 100],
        liveAgentPid: 1111,
        foregroundIsShell: false,
      };

      // --- 1. Hidden exit caught by onPollTick -> frame 0 on reopen has zero old messages ---
      setWorld({
        activeTabId: "tb-a",
        mainStackActive: "main-chat",
        agentsList: [{ address: "t1", tab: "tb-a", app: "claude", status: "done" }],
      });
      const cx = createFakeCx();
      const view = new AgentChat();
      view.init({}, cx);
      view.locateSession = async () => currentLocate;
      await cx.flush();

      view.render(cx);
      await cx.flush();
      assert.equal(view.sessionPath, oldJsonl);
      assert.ok(view.visibleRows.length > 0);

      // Switch to terminal mode with agent still alive -> session must stay preserved
      setWorld({
        activeTabId: "tb-a",
        mainStackActive: "main-terminal",
        agentsList: [{ address: "t1", tab: "tb-a", app: "claude", status: "done" }],
      });
      view.render(cx);
      view.onPollTick(cx);
      assert.equal(view.sessionPath, oldJsonl, "same running agent must survive hidden toggle");

      // Reopen chat mode -> frame 0 still renders active conversation immediately
      setWorld({
        activeTabId: "tb-a",
        mainStackActive: "main-chat",
        agentsList: [{ address: "t1", tab: "tb-a", app: "claude", status: "done" }],
      });
      const preservedTree = view.render(cx);
      assert.ok(view.visibleRows.length > 0, "frame 0 must retain active conversation rows");
      assert.equal(
        view.visibleRows.some((r) => String(r?.text || "").includes("Previous terminal chat")),
        true,
        "frame 0 must retain previous conversation text for same running agent",
      );
      assert.equal(collectText(preservedTree).join(" ").includes("Ready for launch"), false);
      await cx.flush();

      // Switch to terminal mode, exit agent (agentsList empty) -> hidden onPollTick wipes it
      setWorld({
        activeTabId: "tb-a",
        mainStackActive: "main-terminal",
        agentsList: [],
      });
      view.onPollTick(cx);
      assert.equal(view.activeAgentKey, null);
      assert.equal(view.sessionPath, null);
      assert.equal(view.visibleRows.length, 0);
      assert.equal(mockState.sharedData["goddard.agentSessions"]?.t1, undefined);

      // Brand-new agent opens on same tab & terminal -> frame 0 BEFORE flush shows NO old text
      currentLocate = { located: null, livePids: [2222, 100], liveAgentPid: 2222, foregroundIsShell: false };
      setWorld({
        activeTabId: "tb-a",
        mainStackActive: "main-chat",
        agentsList: [{ address: "t1", tab: "tb-a", app: "claude", status: "idle" }],
      });
      const frame0 = view.render(cx);
      assert.equal(view.visibleRows.length, 0, "frame 0 must not flash previous session rows");
      assert.equal(collectText(frame0).join(" ").includes("Previous terminal chat"), false);
      await cx.flush();

      // --- 2. Hidden exit caught directly by render() without waiting for onPollTick ---
      currentLocate = {
        located: { path: oldJsonl, sessionId: "sess-old", source: "pid" },
        livePids: [1111, 100],
        liveAgentPid: 1111,
        foregroundIsShell: false,
      };
      await view.refreshTranscript(cx, { forceLocate: true });
      assert.equal(view.sessionPath, oldJsonl);

      setWorld({
        activeTabId: "tb-a",
        mainStackActive: "main-terminal",
        agentsList: [],
      });
      view.render(cx);
      assert.equal(view.activeAgentKey, null);
      assert.equal(view.sessionPath, null);
      assert.equal(view.visibleRows.length, 0);
      await cx.flush();
      assert.equal(mockState.sharedData["goddard.agentSessions"]?.t1, undefined);

      // --- 3. Background tab cache eviction when its agent exits ---
      currentLocate = {
        located: { path: oldJsonl, sessionId: "sess-old", source: "pid" },
        livePids: [1111, 100],
        liveAgentPid: 1111,
        foregroundIsShell: false,
      };
      setWorld({
        activeTabId: "tb-a",
        mainStackActive: "main-chat",
        agentsList: [
          { address: "t1", tab: "tb-a", app: "claude", status: "done" },
          { address: "t2", tab: "tb-b", app: "claude", status: "done" },
        ],
      });
      view.render(cx);
      await cx.flush();
      assert.equal(view.sessionPath, oldJsonl);

      // Switch to Tab B so Tab A lives in transcriptCache
      setWorld({
        activeTabId: "tb-b",
        mainStackActive: "main-chat",
        agentsList: [
          { address: "t1", tab: "tb-a", app: "claude", status: "done" },
          { address: "t2", tab: "tb-b", app: "claude", status: "done" },
        ],
      });
      view.render(cx);
      await cx.flush();
      assert.ok(view.transcriptCache.get("tb-a::t1"), "Tab A should be cached");

      // t1 exits while viewing Tab B -> onPollTick evicts cached Tab A
      setWorld({
        activeTabId: "tb-b",
        mainStackActive: "main-chat",
        agentsList: [{ address: "t2", tab: "tb-b", app: "claude", status: "done" }],
      });
      view.onPollTick(cx);
      assert.equal(view.transcriptCache.get("tb-a::t1"), null, "exited background tab must be evicted");
      assert.equal(mockState.sharedData["goddard.agentSessions"]?.t1, undefined);

      // --- 4. Bounded fast retry (400ms) on becameVisible clears stale session without 12s cooldown ---
      setWorld({
        activeTabId: "tb-a",
        mainStackActive: "main-chat",
        agentsList: [{ address: "t1", tab: "tb-a", app: "agy", status: "done" }],
      });
      currentLocate = {
        located: { path: oldJsonl, sessionId: "sess-old", source: "presence-lock" },
        livePids: [1111, 100],
        liveAgentPid: 1111,
        foregroundIsShell: false,
      };
      view.render(cx);
      await cx.flush();
      assert.equal(view.sessionPath, oldJsonl);

      // Toggle terminal -> chat; brand-new session hasn't written lock yet on first probe
      setWorld({
        activeTabId: "tb-a",
        mainStackActive: "main-terminal",
        agentsList: [{ address: "t1", tab: "tb-a", app: "agy", status: "idle" }],
      });
      view.render(cx);

      currentLocate = {
        located: null,
        livePids: [1111, 100],
        liveAgentPid: 1111,
        foregroundIsShell: false,
      };
      setWorld({
        activeTabId: "tb-a",
        mainStackActive: "main-chat",
        agentsList: [{ address: "t1", tab: "tb-a", app: "agy", status: "idle" }],
      });
      view.render(cx);
      await cx.flush();
      assert.ok(view.locateRetryTask, "unconfirmed locate on becameVisible must schedule fast retry");

      // On the 400ms retry, lock appears as presence-lock-empty -> clears old session immediately
      currentLocate = {
        located: { path: null, sessionId: "new-agy", source: "presence-lock-empty" },
        livePids: [1111, 100],
        liveAgentPid: 1111,
        foregroundIsShell: false,
      };
      await cx.flush({ maxAfterMs: 400 });
      assert.equal(view.sessionPath, null, "400ms fast retry must clear stale session");
      assert.equal(view.sessionId, "new-agy");
      assert.equal(view.groupedItems.length, 0);

      view.close();
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it("opens model selector directly above the trigger button with hover-only secondary submenus and close delay", async () => {
    const findElById = (node, id) => {
      if (!node || typeof node !== "object") return null;
      if (node._id === id) return node;
      for (const c of node._children || []) {
        const hit = findElById(c, id);
        if (hit) return hit;
      }
      return null;
    };

    setWorld({
      activeTabId: "tb-a",
      mainStackActive: "main-chat",
      agentsList: [{ address: "t1", tab: "tb-a", app: "claude", status: "idle" }],
    });

    const cx = createFakeCx();
    const view = new AgentChat();
    view.init({}, cx);
    view.rootWidth = 1000;
    view.contentWidth = 1000;
    const tree0 = view.render(cx);
    await cx.flush();

    const shell = findElById(tree0, "agent-chat-composer-shell");
    const trigger = findElById(tree0, "agent-quick-model");
    assert.ok(shell && trigger);

    // Simulate pointer bounds captured before click
    shell._handlers.mouse_move({ bounds: { x: 100, y: 600, width: 1000, height: 108 } }, cx);
    trigger._handlers.mouse_down({ bounds: { x: 620, y: 670, width: 150, height: 24 } }, cx);
    trigger._handlers.click({}, cx);
    await cx.flush();

    // 1. Only primary menu opens, anchored directly above trigger left (520px, NOT shifted left)
    const primaryTree = view.render(cx);
    const anchor = findElById(primaryTree, "agent-chat-popover-anchor");
    assert.ok(anchor);
    assert.ok(findElById(primaryTree, "agent-chat-model-menu"));
    assert.equal(anchor._styles.left, 520);
    assert.equal(findElById(primaryTree, "model-submenu-model"), null);
    assert.equal(findElById(primaryTree, "model-submenu-effort"), null);
    assert.equal(findElById(primaryTree, "model-submenu-mode"), null);
    assert.equal(findElById(primaryTree, "model-submenu-mcp"), null);
    assert.equal(findElById(primaryTree, "agent-chat-model-submenu-wrap"), null);

    // 2. Hovering each row opens its secondary submenu while keeping primary menu left unchanged
    for (const [navId, subId] of [
      ["model-nav-model", "model-submenu-model"],
      ["model-nav-effort", "model-submenu-effort"],
      ["model-nav-mode", "model-submenu-mode"],
      ["model-nav-mcp", "model-submenu-mcp"],
    ]) {
      const cur = view.render(cx);
      findElById(cur, navId)._handlers.hover(true, cx);
      const next = view.render(cx);
      assert.ok(findElById(next, subId), `${subId} should open when hovering ${navId}`);
      assert.equal(findElById(next, "agent-chat-popover-anchor")._styles.left, 520);
      assert.ok(findElById(next, "agent-chat-model-submenu-wrap"));
    }

    // 3. Moving hover from a primary row into submenu wrap cancels close timer and keeps submenu open
    const mcpTree = view.render(cx);
    findElById(mcpTree, "model-nav-mcp")._handlers.hover(false, cx);
    assert.ok(view.modelSubmenuCloseTask, "leaving row schedules grace close timer");
    findElById(mcpTree, "agent-chat-model-submenu-wrap")._handlers.hover(true, cx);
    assert.equal(view.modelSubmenuCloseTask, null, "entering submenu wrap cancels close timer");
    await cx.flush({ maxAfterMs: 300 });
    assert.ok(findElById(view.render(cx), "model-submenu-mcp"), "submenu stays open while hovered");

    // 4. Leaving submenu wrap closes only the secondary submenu after close delay
    findElById(view.render(cx), "agent-chat-model-submenu-wrap")._handlers.hover(false, cx);
    assert.ok(view.modelSubmenuCloseTask);
    await cx.flush({ maxAfterMs: 250 });
    const afterLeaveTree = view.render(cx);
    assert.ok(findElById(afterLeaveTree, "agent-chat-model-menu"), "primary menu remains open");
    assert.equal(findElById(afterLeaveTree, "model-submenu-mcp"), null, "secondary submenu closes after delay");

    // 5. Focusing modelFilterInput keeps #model-submenu-model open until blur
    findElById(afterLeaveTree, "model-nav-model")._handlers.hover(true, cx);
    const modelSubTree = view.render(cx);
    assert.ok(findElById(modelSubTree, "model-submenu-model"));
    for (const fn of view.modelFilterInput._handlers.focus) fn({}, cx);
    findElById(modelSubTree, "model-nav-model")._handlers.hover(false, cx);
    await cx.flush({ maxAfterMs: 300 });
    assert.ok(findElById(view.render(cx), "model-submenu-model"), "focused filter keeps model submenu open");

    for (const fn of view.modelFilterInput._handlers.blur) fn({}, cx);
    await cx.flush({ maxAfterMs: 250 });
    assert.equal(findElById(view.render(cx), "model-submenu-model"), null, "blurring filter allows submenu close");

    // 6. Backdrop click closes and resets modelSubmenu so reopening starts primary-only
    const beforeClose = view.render(cx);
    findElById(beforeClose, "model-nav-effort")._handlers.hover(true, cx);
    const openBeforeClose = view.render(cx);
    assert.ok(findElById(openBeforeClose, "model-submenu-effort"));
    findElById(openBeforeClose, "agent-chat-popover-backdrop")._handlers.click({ stop_propagation() {} }, cx);
    assert.equal(view.activeQuickMenu, null);
    assert.equal(view.modelSubmenu, null);

    const closedTree = view.render(cx);
    findElById(closedTree, "agent-quick-model")._handlers.click({}, cx);
    await cx.flush();
    const reopenedTree = view.render(cx);
    assert.ok(findElById(reopenedTree, "agent-chat-model-menu"));
    assert.equal(findElById(reopenedTree, "model-submenu-effort"), null);

    view.close();
  });

  it("never replays the initial UFO dock flight when transcript discovery, empty-lock backfill, or transient empty frames race with the first send", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "goddard-flight-once-"));
    const prevDateNow = Date.now;
    let fakeNow = 2_000_000;
    Date.now = () => fakeNow;
    const prevWindow = globalThis.window;
    globalThis.window = {
      paint_path() {},
      theme() { return mockState.theme; },
      active: true,
      visible: true,
    };

    try {
      const firstJsonl = path.join(tmpDir, "first.jsonl");
      const secondJsonl = path.join(tmpDir, "second.jsonl");
      const jsonlBody =
        `${JSON.stringify({ type: "user", message: { role: "user", content: "Hello" } })}\n` +
        `${JSON.stringify({ type: "assistant", message: { role: "assistant", content: [{ type: "text", text: "Hi!" }] } })}\n`;
      await fs.writeFile(firstJsonl, jsonlBody, "utf8");
      await fs.writeFile(secondJsonl, jsonlBody, "utf8");

      mockState.appHome = tmpDir;
      let currentLocate = { located: null, livePids: [4040], liveAgentPid: 4040 };
      let shouldFailSend = false;
      mockState.hcImpl = async (args) => {
        if (args[0] === "send" && shouldFailSend) {
          throw new Error("send timed out");
        }
        return { code: 0, stdout: "", stderr: "" };
      };

      setWorld({
        activeTabId: "tb-a",
        mainStackActive: "main-chat",
        agentsList: [{ address: "t1", tab: "tb-a", app: "claude", status: "done" }],
      });

      const cx = createFakeCx();
      const view = new AgentChat();
      view.init({}, cx);
      view.locateSession = async () => currentLocate;
      await cx.flush();

      view.activeAgent = mockState.agents[0];
      view.activeAgentKey = "tb-a::t1";
      view.composerDraftKey = "tb-a::t1";
      view.loadingTranscript = false;
      view.visibleRows = [];
      view.groupedItems = [];
      view.render(cx);
      assert.equal(view.mascotEmptyReadyChatKey, "tb-a::t1");

      // 1. Failed first send resets flight state so retrying launches the flight once cleanly
      shouldFailSend = true;
      await view.dispatchMessageToAgent({
        agentAddress: "t1",
        chatKey: "tb-a::t1",
        text: "Hello",
        rawText: "Hello",
        cx,
      });
      await cx.flush();
      assert.equal(view.visibleRows.length, 0);
      assert.equal(view.mascotDockFlight, null);
      assert.equal(view.mascotDockFlightPlayedChatKey, null);
      assert.equal(view.mascotDockPresence, 0);
      shouldFailSend = false;
      view.render(cx);
      assert.equal(view.mascotEmptyReadyChatKey, "tb-a::t1");

      // 2. Async switch race during Flight #1 (prevPath === null -> firstJsonl while readIncrementalTranscript is paused)
      const flight1Start = fakeNow;
      await view.dispatchMessageToAgent({
        agentAddress: "t1",
        chatKey: "tb-a::t1",
        text: "Hello",
        rawText: "Hello",
        cx,
      });
      await cx.flush();
      assert.ok(view.mascotDockFlight, "Flight #1 should launch on first send");
      assert.equal(view.mascotDockFlight.startedAt, flight1Start);
      assert.equal(view.mascotDockFlightPlayedChatKey, "tb-a::t1");
      assert.equal(view.visibleRows.length, 1);

      let releaseRead;
      const origReadIncremental = view.readIncrementalTranscript.bind(view);
      view.readIncrementalTranscript = async (...args) => {
        await new Promise((resolve) => { releaseRead = resolve; });
        return origReadIncremental(...args);
      };

      fakeNow += 150;
      currentLocate = {
        located: { path: firstJsonl, sessionId: "sess-1", source: "pid" },
        livePids: [4040],
        liveAgentPid: 4040,
      };
      const refreshPromise = view.refreshTranscript(cx, { forceLocate: true });
      await new Promise((resolve) => setImmediate(resolve));

      // While suspended in await readIncrementalTranscript, tick & render must NOT clear visibleRows or re-arm
      view.onBreathTick(cx);
      view.render(cx);
      assert.equal(view.visibleRows.length, 1, "optimistic row must stay visible during initial JSONL switch");
      assert.equal(view.mascotDockPresence, 1, "dock presence must remain 1 during Flight #1");
      assert.equal(view.mascotEmptyReadyChatKey, null, "must not re-arm during Flight #1");
      assert.equal(view.mascotDockFlight.startedAt, flight1Start, "Flight #1 must remain active untouched");

      releaseRead();
      await refreshPromise;
      view.readIncrementalTranscript = origReadIncremental;

      // Flight #1 completes (>= 520ms) and NEVER replays
      fakeNow += 450;
      view.onBreathTick(cx);
      assert.equal(view.mascotDockFlight, null);
      for (let i = 0; i < 4; i += 1) {
        fakeNow += 32;
        view.onBreathTick(cx);
        view.render(cx);
        assert.equal(view.mascotDockFlight, null, "Flight #2 must never launch after Flight #1 finishes");
      }

      // 3. Transient empty-row dip after Flight #1 completed does NOT re-arm or replay
      view.visibleRows = [];
      view.render(cx);
      assert.equal(view.mascotEmptyReadyChatKey, null);
      view.visibleRows = [{ id: "u1", kind: "user", text: "Hello" }];
      view.onBreathTick(cx);
      assert.equal(view.mascotDockFlight, null);

      // 4. Genuine session reset restores launch flight for the new empty session
      view.resetActiveSessionToEmpty("tb-a::t1", "t1", "claude", { sessionId: null, source: null, pid: null });
      assert.equal(view.mascotDockFlightPlayedChatKey, null);
      assert.equal(view.mascotEmptyReadyChatKey, null);
      view.loadingTranscript = false;
      view.render(cx);
      assert.equal(view.mascotEmptyReadyChatKey, "tb-a::t1");

      // 5. Brand-new agy presence-lock-empty discovery after first send preserves Flight #1 & optimistic row
      mockState.agents[0].app = "antigravity";
      currentLocate = {
        located: { path: null, sessionId: "conv-1", source: "presence-lock-empty" },
        livePids: [4040],
        liveAgentPid: 4040,
      };
      const agyFlightStart = fakeNow;
      await view.dispatchMessageToAgent({
        agentAddress: "t1",
        chatKey: "tb-a::t1",
        text: "Hello agy",
        rawText: "Hello agy",
        cx,
      });
      await cx.flush();
      assert.ok(view.mascotDockFlight);
      assert.equal(view.mascotDockFlight.startedAt, agyFlightStart);
      assert.equal(view.visibleRows.length, 1);

      await view.refreshTranscript(cx, { forceLocate: true });
      assert.equal(view.sessionId, "conv-1");
      assert.equal(view.sessionSource, "presence-lock-empty");
      assert.equal(view.visibleRows.length, 1, "presence-lock-empty backfill must not wipe optimistic row");
      assert.ok(view.mascotDockFlight && view.mascotDockFlight.startedAt === agyFlightStart);

      // Later JSONL appears and Flight #1 finishes -> still no Flight #2
      currentLocate = {
        located: { path: secondJsonl, sessionId: "conv-1", source: "presence-lock" },
        livePids: [4040],
        liveAgentPid: 4040,
      };
      await view.refreshTranscript(cx, { forceLocate: true });
      fakeNow += 600;
      view.onBreathTick(cx);
      assert.equal(view.mascotDockFlight, null);
      fakeNow += 32;
      view.onBreathTick(cx);
      view.render(cx);
      assert.equal(view.mascotDockFlight, null, "no Flight #2 after presence-lock-empty -> jsonl");

      view.close();
    } finally {
      Date.now = prevDateNow;
      globalThis.window = prevWindow;
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it("isolates working label and UFO mascot strictly to the executing session across rapid switches, in-flight sends, pre-render ticks, and background completion", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "goddard-working-isolation-"));
    const prevDateNow = Date.now;
    let fakeNow = 3_000_000;
    Date.now = () => fakeNow;
    const prevWindow = globalThis.window;
    globalThis.window = {
      paint_path: (builtPath, color) => ({
        _kind: "paint_path",
        _color: color,
        _children: [],
        absolute() { return this; },
        inset_0() { return this; },
      }),
      theme() { return mockState.theme; },
      active: true,
      visible: true,
    };

    const findById = (node, id) => {
      if (!node || typeof node !== "object") return null;
      if (node._id === id) return node;
      for (const ch of node._children || []) {
        const hit = findById(ch, id);
        if (hit) return hit;
      }
      return null;
    };
    const collectText = (node, out = []) => {
      if (typeof node === "string") out.push(node);
      else if (node && typeof node === "object") {
        for (const ch of node._children || []) collectText(ch, out);
      }
      return out;
    };
    const collectPaintPaths = (node, out = []) => {
      if (!node || typeof node !== "object") return out;
      if (node._kind === "paint_path") out.push(node);
      for (const ch of node._children || []) collectPaintPaths(ch, out);
      return out;
    };

    try {
      mockState.appHome = tmpDir;
      const agentA = { address: "tA", pane: "pA", tab: "tb-a", app: "claude", status: "done", focused: true };
      const agentB = { address: "tB", pane: "pB", tab: "tb-b", app: "claude", status: "done", focused: true };
      const agentC = { address: "tC", pane: "pC", tab: "tb-c", app: "claude", status: "done", focused: true };

      const setMultiWorld = (activeTabId) => {
        mockState.spaces = [{
          id: "sp-1",
          active: true,
          folder: tmpDir,
          tabs: [
            { id: "tb-a", active: activeTabId === "tb-a", panes: 1 },
            { id: "tb-b", active: activeTabId === "tb-b", panes: 1 },
            { id: "tb-c", active: activeTabId === "tb-c", panes: 1 },
          ],
        }];
        mockState.panes = [
          { pane: "pA", tab: "tb-a", terminal: "tA", cwd: tmpDir },
          { pane: "pB", tab: "tb-b", terminal: "tB", cwd: tmpDir },
          { pane: "pC", tab: "tb-c", terminal: "tC", cwd: tmpDir },
        ];
        mockState.terminals = [
          { address: "tA", tab: "tb-a", pane: "pA", turn: 1 },
          { address: "tB", tab: "tb-b", pane: "pB", turn: 1 },
          { address: "tC", tab: "tb-c", pane: "pC", turn: 1 },
        ];
        mockState.agents = [agentA, agentB, agentC];
      };

      const makeSeedItems = (prefix) => [
        { id: `${prefix}-u1`, kind: "user", text: `Prompt ${prefix}` },
        { id: `${prefix}-a1`, kind: "assistant", markdown: `Answer ${prefix}` },
      ];

      let sendGate = null;
      mockState.hcImpl = async (args) => {
        if (args[0] === "send" && sendGate) {
          return sendGate.promise;
        }
        return { code: 0, stdout: "", stderr: "" };
      };

      setMultiWorld("tb-a");
      const cx = createFakeCx();
      const view = new AgentChat();
      view.init({}, cx);
      view.locateSession = async () => ({ located: null, livePids: [], liveAgentPid: null });
      await cx.flush();

      // Seed cached history for A (messages) and B (messages); C remains uncached/empty
      view.transcriptCache.set("tb-a::tA", {
        address: "tA",
        sessionPath: null,
        sessionId: "sess-a",
        sessionPid: null,
        agentApp: "claude",
        sessionSource: "pid",
        lastLocateAt: fakeNow,
        lastTranscriptFileSig: "",
        lastFallbackRaw: "",
        parserState: null,
        groupedItems: makeSeedItems("A"),
        visibleLimit: 40,
        hasLoadedInitialRows: true,
        seenRowIds: new Set(["A-u1", "A-a1"]),
      });
      view.transcriptCache.set("tb-b::tB", {
        address: "tB",
        sessionPath: null,
        sessionId: "sess-b",
        sessionPid: null,
        agentApp: "claude",
        sessionSource: "pid",
        lastLocateAt: fakeNow,
        lastTranscriptFileSig: "",
        lastFallbackRaw: "",
        parserState: null,
        groupedItems: makeSeedItems("B"),
        visibleLimit: 40,
        hasLoadedInitialRows: true,
        seenRowIds: new Set(["B-u1", "B-a1"]),
      });

      view.render(cx);
      await cx.flush();
      assert.equal(view.activeAgentKey, "tb-a::tA");

      // 1. Immediate switch after send (within 12s awaitingReplyUntil window)
      const sendStart = fakeNow;
      await view.dispatchMessageToAgent({
        agentAddress: "tA",
        chatKey: "tb-a::tA",
        text: "Do work",
        rawText: "Do work",
        cx,
      });
      await cx.flush();
      fakeNow += 120;
      view.onBreathTick(cx);
      let treeA = view.render(cx);
      assert.ok(findById(treeA, "agent-chat-working"), "Agent A should display working banner after send");
      assert.ok(findById(treeA, "agent-chat-working-shimmer"), "Agent A should display shimmer text");
      assert.ok(collectPaintPaths(findById(treeA, "agent-chat-working")).length === 2, "Agent A should show docked UFO");

      // Switch to idle Agent B (cached with messages)
      setMultiWorld("tb-b");
      let treeB = view.render(cx);
      await cx.flush();
      assert.equal(view.activeAgentKey, "tb-b::tB");
      assert.equal(findById(treeB, "agent-chat-working"), null, "idle Agent B must NOT show working banner");
      assert.equal(findById(treeB, "agent-chat-working-shimmer"), null, "idle Agent B must NOT show working shimmer");
      assert.equal(collectText(treeB).includes("Working"), false, "idle Agent B assistant row must show Answer, not Working");
      for (let i = 0; i < 6; i += 1) {
        fakeNow += 32;
        view.onBreathTick(cx);
      }
      assert.equal(view.mascotDockPresence, 0, "idle Agent B dock presence must remain 0");
      treeB = view.render(cx);
      assert.equal(findById(treeB, "agent-chat-working"), null);

      // Switch to idle empty Agent C
      setMultiWorld("tb-c");
      let treeC = view.render(cx);
      await cx.flush();
      assert.equal(view.activeAgentKey, "tb-c::tC");
      assert.equal(findById(treeC, "agent-chat-working"), null, "empty idle Agent C must NOT show working banner");
      assert.equal(view.chatActivity.isSending("tb-c::tC"), false);
      assert.equal(view.chatActivity.isAwaitingReply("tb-c::tC", fakeNow), false);

      // Switch back to Agent A -> A's working banner and original elapsed start resume
      setMultiWorld("tb-a");
      treeA = view.render(cx);
      await cx.flush();
      assert.equal(view.activeAgentKey, "tb-a::tA");
      assert.equal(view.chatActivity.getWorkingStartedAt("tb-a::tA"), sendStart);
      assert.ok(findById(treeA, "agent-chat-working"), "Agent A working banner must still be active on return");

      // 2. Switch while hc send is still in flight (both resolve and reject)
      let resolveSendA;
      let rejectSendA;
      sendGate = {
        promise: new Promise((resolve, reject) => {
          resolveSendA = resolve;
          rejectSendA = reject;
        }),
      };
      const inFlightA = view.dispatchMessageToAgent({
        agentAddress: "tA",
        chatKey: "tb-a::tA",
        text: "Slow send A",
        rawText: "Slow send A",
        cx,
      });
      assert.equal(view.chatActivity.isSending("tb-a::tA"), true);

      // Switch to idle Agent B while Agent A's hc send is still pending
      setMultiWorld("tb-b");
      treeB = view.render(cx);
      await cx.flush();
      assert.equal(view.chatActivity.isSending("tb-b::tB"), false, "Agent B must not inherit Agent A's sending lock");
      assert.equal(findById(treeB, "agent-chat-working"), null, "Agent B must not show Sending/Working while A sends");
      assert.equal(collectText(treeB).includes("Working"), false);

      // Agent B can send independently without being blocked or queued by A
      sendGate = null;
      await view.dispatchMessageToAgent({
        agentAddress: "tB",
        chatKey: "tb-b::tB",
        text: "Independent B",
        rawText: "Independent B",
        cx,
      });
      await cx.flush();
      view.chatActivity.syncAgentStatus("tb-b::tB", { status: "working", since: fakeNow, now: fakeNow });
      view.chatActivity.syncAgentStatus("tb-b::tB", { status: "done", now: fakeNow + 10 });
      view.mascotDockPresence = 0;
      view.lastWorkingActivity = null;

      // Resolve Agent A's in-flight send while viewing idle Agent B -> B remains untouched
      const rowsBeforeResolve = view.visibleRows.length;
      resolveSendA({ code: 0, stdout: "", stderr: "" });
      await inFlightA;
      await cx.flush();
      assert.equal(view.visibleRows.length, rowsBeforeResolve);
      assert.equal(view.mascotDockPresence, 0);
      assert.equal(findById(view.render(cx), "agent-chat-working"), null);

      // Same for rejected in-flight send on Agent A while viewing Agent B
      setMultiWorld("tb-a");
      view.render(cx);
      await cx.flush();
      sendGate = {
        promise: new Promise((_resolve, reject) => {
          rejectSendA = reject;
        }),
      };
      const failingA = view.dispatchMessageToAgent({
        agentAddress: "tA",
        chatKey: "tb-a::tA",
        text: "Will fail A",
        rawText: "Will fail A",
        cx,
      });
      setMultiWorld("tb-b");
      view.render(cx);
      await cx.flush();
      const rowsBeforeReject = view.visibleRows.length;
      sendGate = null;
      rejectSendA(new Error("boom"));
      await failingA;
      await cx.flush();
      assert.equal(view.visibleRows.length, rowsBeforeReject);
      assert.equal(view.mascotDockPresence, 0);
      assert.equal(view.chatActivity.isSending("tb-a::tA"), false);
      assert.equal(findById(view.render(cx), "agent-chat-working"), null);

      // 3. Pre-render timer switch race (onBreathTick & onPollTick before render())
      setMultiWorld("tb-a");
      agentA.status = "working";
      agentA.since = fakeNow;
      view.render(cx);
      await cx.flush();
      view.groupedItems = makeSeedItems("A");
      view.rebuildVisibleRows();
      fakeNow += 200;
      view.onBreathTick(cx);
      assert.ok(view.mascotDockPresence > 0);
      assert.equal(view.wasAgentWorking, true);

      // Switch world state to idle Agent B and tick timers BEFORE render()
      setMultiWorld("tb-b");
      agentB.status = "done";
      fakeNow += 32;
      view.onBreathTick(cx);
      assert.equal(view.activeAgentKey, "tb-b::tB", "onBreathTick must switch activeAgentKey before evaluating mascot");
      assert.equal(view.mascotDockPresence, 0, "no dock bleed on pre-render onBreathTick");
      assert.equal(view.mascotCelebrateUntil, 0, "no celebration bleed on pre-render onBreathTick");
      assert.equal(findById(view.render(cx), "agent-chat-working"), null);

      // Repeat for onPollTick
      setMultiWorld("tb-a");
      view.render(cx);
      await cx.flush();
      setMultiWorld("tb-b");
      view.onPollTick(cx);
      assert.equal(view.activeAgentKey, "tb-b::tB", "onPollTick must switch activeAgentKey before evaluating status");
      assert.equal(view.mascotDockPresence, 0);

      // 4. Background completion: A finishes while viewing B -> returning to A within 12s shows no ghost banner
      setMultiWorld("tb-a");
      agentA.status = "done";
      view.render(cx);
      await cx.flush();
      await view.dispatchMessageToAgent({
        agentAddress: "tA",
        chatKey: "tb-a::tA",
        text: "Quick task",
        rawText: "Quick task",
        cx,
      });
      await cx.flush();
      // A is observed working
      agentA.status = "working";
      agentA.since = fakeNow;
      view.onPollTick(cx);
      // User switches to B
      setMultiWorld("tb-b");
      view.render(cx);
      await cx.flush();
      // A finishes in background within 12s
      agentA.status = "done";
      fakeNow += 1000;
      // User returns to A
      setMultiWorld("tb-a");
      treeA = view.render(cx);
      await cx.flush();
      assert.equal(view.chatActivity.getAwaitingReplyUntil("tb-a::tA"), 0, "stale awaitingReplyUntil must clear on return");
      assert.equal(findById(treeA, "agent-chat-working"), null, "no ghost working strip after background completion");

      view.close();
    } finally {
      Date.now = prevDateNow;
      globalThis.window = prevWindow;
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it("centers all chat bands natively with px(24) + max_w(740) so panel width changes never squeeze text", async () => {
    const findById = (node, id) => {
      if (!node || typeof node !== "object") return null;
      if (node._id === id) return node;
      for (const ch of node._children || []) {
        const hit = findById(ch, id);
        if (hit) return hit;
      }
      return null;
    };

    setWorld({
      activeTabId: "tb-a",
      mainStackActive: "main-chat",
      agentsList: [
        { address: "t1", pane: "p1", tab: "tb-a", status: "working", since: Date.now() - 5000, app: "claude", focused: true },
      ],
    });

    const cx = createFakeCx();
    const view = new AgentChat();
    view.init({}, cx);
    view.activeAgent = mockState.agents[0];
    view.activeAgentKey = "tb-a::t1";
    view.activeTabId = "tb-a";
    // Simulate stale wide width (e.g. panel closed on previous space)
    view.contentWidth = 2300;
    view.rootWidth = 2300;
    view.groupedItems = [
      { id: "u-1", kind: "user", text: "Compare approaches" },
      { id: "a-1", kind: "assistant", markdown: "See [main.js](file:///repo/main.js)." },
    ];
    view.slashOpen = true;
    view.slashQuery = "/";
    view.messageQueue.enqueue("tb-a::t1", {
      rawText: "Follow up",
      attachments: [],
      text: "Follow up",
      now: Date.now(),
    });
    view.rebuildVisibleRows();

    const tree = view.render(cx);
    for (const bandId of [
      "u-1",
      "a-1",
      "agent-chat-working",
      "agent-chat-latest-links",
      "agent-chat-queue-wrap",
      "agent-chat-composer-shell",
      "agent-chat-slash-layer",
    ]) {
      const band = findById(tree, bandId);
      assert.ok(band, `expected centered band #${bandId}`);
      assert.equal(band._styles.pl, undefined, `#${bandId} must not apply stale JS pl(pad)`);
      assert.equal(band._styles.pr, undefined, `#${bandId} must not apply stale JS pr(pad)`);
      assert.equal(band._styles.px, 24, `#${bandId} must apply native px(24)`);
      assert.equal(band._styles.justify_center, true, `#${bandId} must center children via GPUI flex`);
      const inner = band._children?.[0];
      assert.ok(inner, `expected inner column inside #${bandId}`);
      assert.equal(inner._styles.flex_1, true, `#${bandId} inner column must be flex_1()`);
      assert.equal(inner._styles.max_w, 740, `#${bandId} inner column must clamp to max_w(740)`);
    }

    // Viewport resize 2300 -> 1800 updates contentWidth immediately without rebuilding rows
    // because effective column width remains 740px on both sides.
    await cx.flush();
    let rebuildCount = 0;
    const origRebuild = view.rebuildVisibleRows.bind(view);
    view.rebuildVisibleRows = (...args) => {
      rebuildCount += 1;
      return origRebuild(...args);
    };
    const viewport = findById(tree, "agent-chat-viewport");
    assert.ok(viewport?._handlers?.size_change, "expected viewport on_size_change handler");
    viewport._handlers.size_change({ width: 1800, height: 800 }, cx);
    assert.equal(view.contentWidth, 1800, "contentWidth must update immediately on size change");
    await cx.flush({ maxAfterMs: 16 });
    assert.equal(rebuildCount, 0, "effective width stayed 740px so rows must not rebuild");

    // Shrinking below the 740px threshold triggers row rebuild via coalesced resize task
    viewport._handlers.size_change({ width: 600, height: 800 }, cx);
    assert.equal(view.contentWidth, 600);
    await cx.flush({ maxAfterMs: 16 });
    assert.equal(rebuildCount, 1, "shrinking effective width below 740px must rebuild rows");

    view.close();
  });
});
