import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  normPath,
  shortFolder,
  findNode,
  asPlainObject,
  isViewerTab,
  resolveMainStackTarget,
  setTabChatMode,
  resolveTerminalFocusTarget,
  formatKeyBinding,
} from "../mods/goddard-status/status-logic.js";

const ROOT = resolve(import.meta.dirname, "..");

describe("goddard-status status-logic", () => {
  test("normPath and shortFolder normalize slashes and extract basename", () => {
    assert.equal(normPath("C:\\Dev\\my-repo\\\\"), "C:/Dev/my-repo");
    assert.equal(normPath("/home/user/project/"), "/home/user/project");
    assert.equal(shortFolder("/home/user/project/"), "project");
    assert.equal(shortFolder("C:\\Dev\\service-a\\"), "service-a");
    assert.equal(shortFolder(""), "");
  });

  test("findNode and asPlainObject behave safely on nested/invalid inputs", () => {
    const tree = { id: "root", children: [{ id: "status" }, { id: "work", children: [{ id: "main-stack" }] }] };
    assert.equal(findNode(tree, "main-stack")?.id, "main-stack");
    assert.equal(findNode(tree, "missing"), null);
    assert.equal(findNode(null, "root"), null);

    assert.deepEqual(asPlainObject({ a: 1 }), { a: 1 });
    assert.deepEqual(asPlainObject([1, 2]), {});
    assert.deepEqual(asPlainObject(null), {});
    assert.deepEqual(asPlainObject("x"), {});
  });

  test("isViewerTab recognizes viewer mods and open file tab entries", () => {
    assert.equal(isViewerTab([{ mod: "files-search" }]), true);
    assert.equal(isViewerTab([{ mod: "changes-review" }]), true);
    assert.equal(isViewerTab([{ mod: "git-history" }]), true);
    assert.equal(isViewerTab([{ terminal: "t1" }], { path: "a.js" }), true);
    assert.equal(isViewerTab([{ terminal: "t1" }], null), false);
    assert.equal(isViewerTab([], null), false);
  });

  test("formatKeyBinding formats global bindings for macOS and Linux/Windows including trailing --", () => {
    const keysList = [
      { section: "global", action: "app.palette", keys: "ctrl-shift-p" },
      { section: "global", action: "goddard-tabs.toggle_chat", keys: "ctrl-t" },
      { section: "global", action: "zoom.out", keys: "ctrl--" },
      { section: "pane", action: "ignored.action", keys: "alt-x" },
    ];
    assert.equal(formatKeyBinding(keysList, "app.palette", "linux"), "Ctrl+Shift+P");
    assert.equal(formatKeyBinding(keysList, "app.palette", "macos"), "⌃⇧P");
    assert.equal(formatKeyBinding(keysList, "goddard-tabs.toggle_chat", "linux"), "Ctrl+T");
    assert.equal(formatKeyBinding(keysList, "goddard-tabs.toggle_chat", "macos"), "⌃T");
    assert.equal(formatKeyBinding(keysList, "zoom.out", "linux"), "Ctrl+-");
    assert.equal(formatKeyBinding(keysList, "ignored.action", "linux"), null);
    assert.equal(formatKeyBinding(keysList, "missing", "linux"), null);
    assert.equal(formatKeyBinding(null, "app.palette", "linux"), null);
  });

  test("resolveMainStackTarget handles eligible modes and rejects ineligible tabs", () => {
    const baseAgent = { address: "t1", tab: "tb1", focused: true };
    const basePane = { pane: "p1", tab: "tb1", terminal: "t1" };

    // Auto mode defaults to main-chat
    const auto = resolveMainStackTarget({
      activeTab: { id: "tb1", panes: 1 },
      panes: [basePane],
      agents: [baseAgent],
    });
    assert.deepEqual(auto, { target: "main-chat", eligible: true, agent: baseAgent, mode: "auto" });

    // autoSwitchChat=false stays on main-terminal but remains eligible
    const autoOff = resolveMainStackTarget({
      activeTab: { id: "tb1", panes: 1 },
      panes: [basePane],
      agents: [baseAgent],
      autoSwitchChat: false,
    });
    assert.deepEqual(autoOff, { target: "main-terminal", eligible: true, agent: baseAgent, mode: "auto" });

    // Explicit overrides
    assert.equal(
      resolveMainStackTarget({
        activeTab: { id: "tb1", panes: 1 },
        panes: [basePane],
        agents: [baseAgent],
        chatViewOverrides: setTabChatMode({}, "tb1", "main-terminal", 100),
      }).target,
      "main-terminal",
    );
    assert.equal(
      resolveMainStackTarget({
        activeTab: { id: "tb1", panes: 1 },
        panes: [basePane],
        agents: [baseAgent],
        chatViewOverrides: setTabChatMode({}, "tb1", "main-chat", 100),
        autoSwitchChat: false,
      }).target,
      "main-chat",
    );

    // Missing tab
    assert.equal(resolveMainStackTarget({}).eligible, false);

    // Viewer tab
    assert.equal(
      resolveMainStackTarget({
        activeTab: { id: "tb1", panes: 1 },
        panes: [{ pane: "p1", tab: "tb1", mod: "changes-review" }],
        agents: [baseAgent],
      }).eligible,
      false,
    );

    // Multi-pane split tab
    assert.equal(
      resolveMainStackTarget({
        activeTab: { id: "tb1", panes: 2 },
        panes: [basePane, { pane: "p2", tab: "tb1", terminal: "t2" }],
        agents: [baseAgent],
      }).eligible,
      false,
    );

    // Runner-only tab
    assert.equal(
      resolveMainStackTarget({
        activeTab: { id: "tb1", panes: 1 },
        panes: [basePane],
        agents: [{ address: "t1", tab: "tb1" }],
        terminals: [{ address: "t1", labels: { goddardRunner: "true" } }],
      }).eligible,
      false,
    );

    // Plain shell tab (no agents)
    assert.equal(
      resolveMainStackTarget({
        activeTab: { id: "tb1", panes: 1 },
        panes: [basePane],
        agents: [],
      }).eligible,
      false,
    );
  });

  test("setTabChatMode writes explicit mode overrides without mutating input", () => {
    const prev = { tb0: { mode: "terminal", updatedAt: 10 } };
    const next = setTabChatMode(prev, "tb1", "main-chat", 200);
    assert.deepEqual(next, {
      tb0: { mode: "terminal", updatedAt: 10 },
      tb1: { mode: "chat", updatedAt: 200 },
    });
    assert.equal("tb1" in prev, false);

    const term = setTabChatMode(next, "tb1", "main-terminal", 300);
    assert.deepEqual(term.tb1, { mode: "terminal", updatedAt: 300 });
    assert.deepEqual(setTabChatMode(prev, "", "main-chat", 400), prev);
  });

  test("resolveTerminalFocusTarget prefers matching pane, falls back to tab pane or terminal address", () => {
    const panes = [
      { pane: "p1", tab: "tb1", terminal: "t1" },
      { pane: "p2", tab: "tb2", terminal: "t2" },
    ];
    assert.deepEqual(
      resolveTerminalFocusTarget({ activeTabId: "tb1", agent: { address: "t2" }, panes }),
      { pane: "p2" },
    );
    assert.deepEqual(
      resolveTerminalFocusTarget({ activeTabId: "tb1", agent: null, panes }),
      { pane: "p1" },
    );
    assert.deepEqual(
      resolveTerminalFocusTarget({ activeTabId: "tb3", agent: { address: "t9" }, panes }),
      { terminal: "t9" },
    );
    assert.equal(
      resolveTerminalFocusTarget({ activeTabId: "tb3", agent: null, panes }),
      null,
    );
  });
});

describe("goddard-status / goddard-tabs Chat|Term toggle placement regression", () => {
  test("toggle lives at the far right of goddard-status and is removed from goddard-tabs UI", () => {
    const tabsSrc = readFileSync(resolve(ROOT, "mods/goddard-tabs/main.js"), "utf8");
    const statusSrc = readFileSync(resolve(ROOT, "mods/goddard-status/main.js"), "utf8");

    // Removed from goddard-tabs UI
    assert.equal(tabsSrc.includes('"toggle-agent-chat"'), false);
    assert.equal(tabsSrc.includes('"mode-chat"'), false);
    assert.equal(tabsSrc.includes('"mode-term"'), false);

    // Non-UI orchestration remains intact in goddard-tabs
    assert.equal(tabsSrc.includes("isToggleChatCommand"), true);
    assert.equal(tabsSrc.includes("resolveMainStackTarget"), true);

    // Added to goddard-status after paletteItem
    assert.equal(statusSrc.includes('"toggle-agent-chat"'), true);
    assert.equal(statusSrc.includes('"mode-chat"'), true);
    assert.equal(statusSrc.includes('"mode-term"'), true);
    assert.equal(statusSrc.includes("mods/goddard-status/icons/chat.svg"), true);
    assert.equal(statusSrc.includes("mods/goddard-status/icons/terminal.svg"), true);

    const paletteIdx = statusSrc.lastIndexOf(".child(paletteItem)");
    const toggleIdx = statusSrc.lastIndexOf(".child(chatModeToggle)");
    assert.ok(paletteIdx > 0 && toggleIdx > paletteIdx, "chatModeToggle must be rendered after paletteItem");

    // Icons moved cleanly
    assert.equal(existsSync(resolve(ROOT, "mods/goddard-status/icons/chat.svg")), true);
    assert.equal(existsSync(resolve(ROOT, "mods/goddard-status/icons/terminal.svg")), true);
    assert.equal(existsSync(resolve(ROOT, "mods/goddard-tabs/icons/chat.svg")), false);
    assert.equal(existsSync(resolve(ROOT, "mods/goddard-tabs/icons/terminal.svg")), false);
  });
});
