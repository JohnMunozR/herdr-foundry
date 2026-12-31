// Pure helper logic for goddard-status: path normalization, layout lookup,
// Chat/Terminal eligibility, override updates, focus targeting, and key formatting.

const VIEWER_MODS = new Set(["files-search", "changes-review", "git-history"]);

export function normPath(p) {
  return String(p || "").replace(/\\/g, "/").replace(/\/+$/, "");
}

export function shortFolder(folder) {
  const norm = normPath(folder);
  if (!norm) return "";
  const parts = norm.split("/").filter(Boolean);
  return parts[parts.length - 1] || norm;
}

export function findNode(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = findNode(child, id);
    if (found) return found;
  }
  return null;
}

export function asPlainObject(value) {
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}

export function isViewerTab(tabPanes, openFileEntry = null) {
  if (Boolean(openFileEntry)) return true;
  const list = Array.isArray(tabPanes) ? tabPanes : [];
  return list.some((p) => VIEWER_MODS.has(p?.mod));
}

export function resolveMainStackTarget({
  activeTab,
  panes = [],
  agents = [],
  terminals = [],
  chatViewOverrides = {},
  openFileEntry = null,
  autoSwitchChat = true,
} = {}) {
  if (!activeTab || !activeTab.id) {
    return { target: "main-terminal", eligible: false, agent: null, mode: "auto" };
  }
  const tabPanes = (Array.isArray(panes) ? panes : []).filter((p) => p?.tab === activeTab.id);
  if (isViewerTab(tabPanes, openFileEntry)) {
    return { target: "main-terminal", eligible: false, agent: null, mode: "auto" };
  }
  const paneCount = typeof activeTab.panes === "number" ? activeTab.panes : tabPanes.length || 1;
  if (paneCount > 1) {
    return { target: "main-terminal", eligible: false, agent: null, mode: "auto" };
  }
  const termByAddr = new Map();
  for (const term of Array.isArray(terminals) ? terminals : []) {
    if (term?.address) termByAddr.set(term.address, term);
  }
  const tabAgents = (Array.isArray(agents) ? agents : []).filter((a) => {
    if (!a || a.tab !== activeTab.id) return false;
    const term = a.address ? termByAddr.get(a.address) : null;
    if (a.labels?.goddardRunner === "true" || term?.labels?.goddardRunner === "true") return false;
    return true;
  });
  if (tabAgents.length === 0) {
    return { target: "main-terminal", eligible: false, agent: null, mode: "auto" };
  }
  const primaryAgent = tabAgents.find((a) => a.focused) || tabAgents[0];
  const mode = chatViewOverrides?.[activeTab.id]?.mode ?? "auto";
  const target =
    mode === "terminal"
      ? "main-terminal"
      : mode === "chat"
        ? "main-chat"
        : autoSwitchChat
          ? "main-chat"
          : "main-terminal";
  return { target, eligible: true, agent: primaryAgent, mode };
}

export function setTabChatMode(chatViewOverrides, tabId, targetChild, now = Date.now()) {
  const base = asPlainObject(chatViewOverrides);
  if (!tabId) return { ...base };
  const nextMode = targetChild === "main-chat" ? "chat" : "terminal";
  return {
    ...base,
    [tabId]: { mode: nextMode, updatedAt: now },
  };
}

export function resolveTerminalFocusTarget({ activeTabId, agent, panes = [] } = {}) {
  const allPanes = Array.isArray(panes) ? panes : [];
  const pane = agent
    ? allPanes.find((p) => p?.terminal === agent.address || p?.pane === agent.pane)
    : allPanes.find((p) => p?.tab === activeTabId);
  if (pane?.pane) return { pane: pane.pane };
  if (agent?.address) return { terminal: agent.address };
  return null;
}

export function formatKeyBinding(keysList, actionName, platform) {
  if (!Array.isArray(keysList) || !actionName) return null;
  const mac = platform === "macos";
  const mod = {
    cmd: mac ? "⌘" : "Ctrl+",
    ctrl: mac ? "⌃" : "Ctrl+",
    shift: mac ? "⇧" : "Shift+",
    alt: mac ? "⌥" : "Alt+",
    option: mac ? "⌥" : "Alt+",
  };
  const b = keysList.find((k) => k?.section === "global" && k?.action === actionName);
  if (!b?.keys) return null;
  const parts = b.keys.endsWith("--") ? [...b.keys.slice(0, -2).split("-"), "-"] : b.keys.split("-");
  return parts.map((p) => mod[p.toLowerCase()] ?? p.toUpperCase()).join("");
}
