// Pure logic for mods/agent-chat: auto-switch resolution, tool grouping, row-height estimation, slash commands, and file path extraction.
// Zero gpui-kit, gpui-base, or herdr imports so Node --test exercises it directly.

export const CHAT_VIEW_KEY = "goddard.chatView";
export const HERDR_SEEN_LABEL = "herdr.seen";
export const MAX_PREVIEW_CHARS = 4000;
export const DEFAULT_INITIAL_WINDOW = 24;

const VIEWER_MODS = new Set(["files-search", "changes-review", "git-history"]);

const ANSI_RE = /\x1b(?:\[[0-9;?]*[ -/]*[@-~]|\][^\x07\x1b]*(?:\x07|\x1b\\)|[()][A-Z0-9]|[=>])/g;

export const DEFAULT_SLASH_COMMANDS = {
  claude: [
    { name: "/clear", desc: "Clear conversation history and start fresh" },
    { name: "/compact", desc: "Compact conversation context to free tokens" },
    { name: "/plan", desc: "Enter planning mode before editing" },
    { name: "/model", desc: "Switch active Claude model" },
    { name: "/cost", desc: "Show token usage and session cost" },
    { name: "/status", desc: "Show Claude Code session status" },
    { name: "/review", desc: "Review current code changes" },
    { name: "/resume", desc: "Resume a previous Claude session" },
    { name: "/memory", desc: "Inspect or edit CLAUDE.md memory" },
    { name: "/init", desc: "Initialize project CLAUDE.md guide" },
    { name: "/doctor", desc: "Run Claude Code diagnostics" },
    { name: "/help", desc: "Show available commands and shortcuts" },
  ],
  agy: [
    { name: "/plan", desc: "Plan step-by-step before implementation" },
    { name: "/compact", desc: "Summarize context to free window space" },
    { name: "/grill-me", desc: "Align on design decisions interactively" },
    { name: "/boost", desc: "Deep thinking, multi-perspective planning & verification" },
    { name: "/goal", desc: "Run thoroughly until the goal is achieved" },
    { name: "/teamwork", desc: "Coordinate a team of autonomous agents" },
    { name: "/learn", desc: "Persist lessons and behavior for future tasks" },
    { name: "/schedule", desc: "Run an instruction on a schedule or timer" },
    { name: "/browser", desc: "Browse or interact with web applications" },
    { name: "/new", desc: "Start a new conversation" },
    { name: "/resume", desc: "Resume an existing conversation" },
    { name: "/help", desc: "Show available commands" },
  ],
  other: [
    { name: "/help", desc: "Show available commands" },
    { name: "/clear", desc: "Clear conversation" },
    { name: "/compact", desc: "Compact context" },
    { name: "/model", desc: "Select model" },
  ],
};

export function stripAnsi(text) {
  return String(text ?? "").replace(ANSI_RE, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
}

export function truncatePreview(text, maxChars = MAX_PREVIEW_CHARS) {
  const s = String(text ?? "");
  if (s.length <= maxChars) return s;
  return `${s.slice(0, Math.max(0, maxChars - 1))}…`;
}

export function isRunnerAgent(agent, terminalsByAddr = null) {
  if (!agent) return true;
  if (agent.labels?.goddardRunner === "true") return true;
  if (terminalsByAddr && agent.address) {
    const term = terminalsByAddr.get(agent.address);
    if (term?.labels?.goddardRunner === "true") return true;
  }
  return false;
}

export function detectAgentKind(agent) {
  const raw = [
    agent?.app,
    agent?.program?.id,
    agent?.program?.name,
    agent?.name,
    agent?.command,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  if (raw.includes("claude")) return "claude";
  if (raw.includes("antigravity") || /\bagy\b/.test(raw)) return "agy";
  return "other";
}

/**
 * Identify the specific agent CLI provider for model discovery & formatting.
 * Keeps `detectAgentKind` backward-compatible ("claude" | "agy" | "other") while
 * distinguishing codex, opencode, gemini, and pi.
 */
export function detectModelProviderKind(agent) {
  const raw = [
    agent?.app,
    agent?.program?.key,
    agent?.program?.id,
    agent?.program?.name,
    agent?.name,
    agent?.command,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  if (raw.includes("claude")) return "claude";
  if (raw.includes("antigravity") || /\bagy\b/.test(raw)) return "agy";
  if (raw.includes("codex")) return "codex";
  if (raw.includes("opencode")) return "opencode";
  if (raw.includes("gemini")) return "gemini";
  if (/\bpi\b/.test(raw) || raw.includes("pi-coding-agent")) return "pi";
  return "other";
}

export function agentDisplayName(agent) {
  if (!agent) return "Agent";
  const kind = detectAgentKind(agent);
  if (kind === "claude") return "Claude Code";
  if (kind === "agy") return "Antigravity";
  return agent.program?.name || agent.app || "Agent";
}

/**
 * Resolve whether #main-stack should show "main-chat" or "main-terminal".
 * Viewer tabs and multi-pane split tabs always stay on "main-terminal".
 */
export function resolveMainStackTarget({
  activeTab,
  panes = [],
  agents = [],
  terminals = [],
  chatViewOverrides = {},
  openFileEntry = null,
} = {}) {
  if (!activeTab || !activeTab.id) {
    return { target: "main-terminal", eligible: false, agent: null, mode: "auto" };
  }

  const tabPanes = (Array.isArray(panes) ? panes : []).filter((p) => p?.tab === activeTab.id);
  const isViewer =
    Boolean(openFileEntry) ||
    tabPanes.some((p) => VIEWER_MODS.has(p?.mod));
  if (isViewer) {
    return { target: "main-terminal", eligible: false, agent: null, mode: "auto" };
  }

  const paneCount = typeof activeTab.panes === "number" ? activeTab.panes : tabPanes.length || 1;
  if (paneCount > 1) {
    return { target: "main-terminal", eligible: false, agent: null, mode: "auto" };
  }

  const termMap = new Map();
  for (const t of Array.isArray(terminals) ? terminals : []) {
    if (t?.address) termMap.set(t.address, t);
  }

  const tabAgents = (Array.isArray(agents) ? agents : []).filter(
    (a) => a && a.tab === activeTab.id && !isRunnerAgent(a, termMap),
  );
  if (tabAgents.length === 0) {
    return { target: "main-terminal", eligible: false, agent: null, mode: "auto" };
  }

  const primaryAgent = tabAgents.find((a) => a.focused) || tabAgents[0];
  const override = chatViewOverrides?.[activeTab.id]?.mode ?? "auto";
  const target = override === "terminal" ? "main-terminal" : "main-chat";
  return { target, eligible: true, agent: primaryAgent, mode: override };
}

export function toggleTabChatMode(chatViewOverrides, tabId, currentTarget, now = Date.now()) {
  const base =
    chatViewOverrides && typeof chatViewOverrides === "object" && !Array.isArray(chatViewOverrides)
      ? { ...chatViewOverrides }
      : {};
  if (!tabId) return base;
  const nextMode = currentTarget === "main-chat" ? "terminal" : "chat";
  base[tabId] = { mode: nextMode, updatedAt: now };
  return base;
}

export function classifyToolCategory(toolName) {
  const name = String(toolName || "").toLowerCase();
  if (
    name === "edit" ||
    name === "multiedit" ||
    name === "write" ||
    name === "notebookedit" ||
    name === "edit_file" ||
    name === "write_file" ||
    name === "replace_file_content" ||
    name === "multi_replace_file_content"
  ) {
    return "edit";
  }
  if (
    name === "read" ||
    name === "read_file" ||
    name === "view_file" ||
    name === "view_file_outline" ||
    name === "ls" ||
    name === "list_dir"
  ) {
    return "file";
  }
  if (
    name === "bash" ||
    name === "run_command" ||
    name === "shell" ||
    name === "exec" ||
    name === "command_status"
  ) {
    return "terminal";
  }
  if (
    name === "grep" ||
    name === "glob" ||
    name === "grep_search" ||
    name === "find_by_name" ||
    name === "search_web" ||
    name === "websearch" ||
    name === "webfetch"
  ) {
    return "search";
  }
  return "other";
}

export function extractToolFilePath(toolName, args) {
  if (!args || typeof args !== "object") return null;
  const candidates = [
    args.file_path,
    args.path,
    args.Path,
    args.TargetFile,
    args.AbsolutePath,
    args.FilePath,
    args.notebook_path,
    args.DirectoryPath,
  ];
  for (const val of candidates) {
    if (typeof val === "string" && val.trim()) {
      return val.trim();
    }
  }
  return null;
}

export function basenameOf(filePath) {
  const s = String(filePath || "").replace(/\\/g, "/").replace(/\/+$/, "");
  if (!s) return "";
  const idx = s.lastIndexOf("/");
  return idx >= 0 ? s.slice(idx + 1) : s;
}

export function summarizeToolCall(toolName, args) {
  const name = String(toolName || "Tool");
  const cat = classifyToolCategory(name);
  const filePath = extractToolFilePath(name, args);
  if (filePath) {
    const base = basenameOf(filePath);
    if (cat === "edit") return `Edited ${base}`;
    if (cat === "file") return `Read ${base}`;
    return `${name} ${base}`;
  }
  if (cat === "terminal") {
    const cmd = String(args?.command ?? args?.CommandLine ?? args?.cmd ?? "").trim().split("\n")[0];
    if (cmd) return cmd.length > 52 ? `${cmd.slice(0, 51)}…` : cmd;
    return "Ran command";
  }
  if (cat === "search") {
    const q = String(args?.pattern ?? args?.query ?? args?.Query ?? args?.glob ?? "").trim();
    if (q) return `Searched "${q.length > 36 ? `${q.slice(0, 35)}…` : q}"`;
    return "Searched";
  }
  return name;
}

export function summarizeToolGroup(calls) {
  if (!Array.isArray(calls) || calls.length === 0) return "Tool activity";
  if (calls.length === 1) return calls[0].summary || calls[0].toolName || "Tool";

  const counts = { file: 0, edit: 0, terminal: 0, search: 0, other: 0 };
  for (const c of calls) {
    const cat = c.category || classifyToolCategory(c.toolName);
    counts[cat] = (counts[cat] || 0) + 1;
  }

  const parts = [];
  if (counts.file) parts.push(`Read ${counts.file} ${counts.file === 1 ? "file" : "files"}`);
  if (counts.edit) parts.push(`Edited ${counts.edit} ${counts.edit === 1 ? "file" : "files"}`);
  if (counts.terminal) parts.push(`Ran ${counts.terminal} ${counts.terminal === 1 ? "command" : "commands"}`);
  if (counts.search) parts.push(`${counts.search} ${counts.search === 1 ? "search" : "searches"}`);
  if (counts.other) parts.push(`${counts.other} ${counts.other === 1 ? "tool" : "tools"}`);
  return parts.join(" · ");
}

/**
 * Fold consecutive tool_call items into compact tool_group items while preserving order.
 */
export function groupChatItems(rawItems) {
  const out = [];
  let pendingGroup = null;

  const flushGroup = () => {
    if (!pendingGroup) return;
    pendingGroup.summary = summarizeToolGroup(pendingGroup.calls);
    out.push(pendingGroup);
    pendingGroup = null;
  };

  for (const item of Array.isArray(rawItems) ? rawItems : []) {
    if (!item) continue;
    if (item.kind === "tool_call") {
      if (!pendingGroup) {
        pendingGroup = {
          id: `tg-${item.id}`,
          kind: "tool_group",
          ts: item.ts || 0,
          calls: [item],
          summary: "",
        };
      } else {
        pendingGroup.calls.push(item);
      }
    } else if (item.kind === "tool_group") {
      flushGroup();
      out.push({
        ...item,
        summary: item.summary || summarizeToolGroup(item.calls),
      });
    } else {
      flushGroup();
      out.push(item);
    }
  }
  flushGroup();
  return out;
}

export const CHAT_BODY_LINE_HEIGHT_MULT = 1.5;
export const CHAT_COLUMN_MAX_WIDTH = 740;
export const CHAT_COLUMN_MIN_PAD = 24;

/**
 * Compute the actual inner column width (px) available to chat row content,
 * mirroring the native GPUI centered flex column (`px(24)` + `max_w(740)`).
 */
export function computeEffectiveColumnWidth(contentWidth = 720) {
  const w = Math.max(320, Number(contentWidth) || CHAT_COLUMN_MAX_WIDTH);
  const pad = Math.max(CHAT_COLUMN_MIN_PAD, Math.floor((w - CHAT_COLUMN_MAX_WIDTH) / 2));
  return Math.max(220, Math.min(CHAT_COLUMN_MAX_WIDTH, w - pad * 2));
}

/**
 * Deterministic height estimator for v_virtual_list rows.
 * Optional 5th argument `options` accepts `{ isWindows?: boolean, isLast?: boolean }`
 * (or a bare boolean for `isWindows`).
 */
export function estimateChatRowHeight(item, contentWidth = 720, expandedIds = null, fontSize = 14, options = null) {
  const isWindows = typeof options === "boolean" ? options : Boolean(options?.isWindows);
  const isLast = Boolean(options && typeof options === "object" && options.isLast);
  const width = computeEffectiveColumnWidth(contentWidth);
  const fs = Math.max(11, Number(fontSize) || 14);
  const widthScale = isWindows ? 1.12 : 1.04;
  const charsPerLine = Math.max(28, Math.floor((width - 24) / (fs * 0.54 * widthScale)));
  const isExpanded = Boolean(expandedIds && item?.id && expandedIds.has(item.id));
  const lastPad = isLast ? 16 : 0;

  if (!item) return 40 + lastPad;

  switch (item.kind) {
    case "user": {
      const titleSize = Math.max(20, Math.min(28, fs + 7));
      const titleChars = Math.max(18, Math.floor((width - 8) / (titleSize * 0.52 * widthScale)));
      const lines = countWordWrappedLines(item.text || "", titleChars);
      const titleLineH = Math.ceil(titleSize * (isWindows ? 1.48 : 1.38));
      return Math.max(78, 52 + lines * titleLineH) + lastPad;
    }
    case "assistant": {
      return estimateAssistantMarkdownHeight(String(item.markdown || ""), width, fs, { isWindows }) + lastPad;
    }
    case "subagent_result": {
      if (!isExpanded || !item.markdown) return 44 + lastPad;
      return 48 + estimateAssistantMarkdownHeight(String(item.markdown || ""), Math.max(200, width - 26), fs, { isWindows }) + lastPad;
    }
    case "thinking": {
      if (!isExpanded) return 36 + lastPad;
      const thinkChars = Math.max(24, Math.floor((width - 26) / (12 * 0.54 * widthScale)));
      const lines = Math.min(28, countWordWrappedLines(item.text || "", thinkChars));
      const thinkLineH = isWindows ? 20 : 18;
      return 50 + lines * thinkLineH + lastPad;
    }
    case "tool_group": {
      const calls = Array.isArray(item.calls) ? item.calls : [];
      if (!isExpanded) {
        return (calls.length > 0 ? 104 : 46) + lastPad;
      }
      const detailLineH = isWindows ? 18 : 16;
      let h = 110;
      for (const c of calls) {
        const inLines = Math.min(8, countWordWrappedLines(c.inputPreview || "", charsPerLine));
        const outLines = c.outputPreview
          ? Math.min(8, countWordWrappedLines(c.outputPreview, charsPerLine))
          : 0;
        h += 44 + inLines * detailLineH + (outLines ? 20 + outLines * detailLineH : 0);
      }
      return h + lastPad;
    }
    case "question": {
      const questions =
        Array.isArray(item.questions) && item.questions.length > 0
          ? item.questions
          : item.question
            ? [item.question]
            : [];
      if (questions.length === 0) return 74 + lastPad;
      const optLineH = isWindows ? 22 : 20;
      const optChars = Math.max(24, Math.floor((width - 32) / (12 * 0.55 * widthScale)));
      const promptChars = Math.max(20, Math.floor((width - 32) / (15 * 0.54 * widthScale)));
      let h = 38 + Math.max(0, questions.length - 1) * 10;
      for (const q of questions) {
        const promptLines = countWordWrappedLines(q?.prompt || "Question", promptChars);
        h += promptLines * (isWindows ? 24 : 22) + 8;
        const opts = Array.isArray(q?.options) ? q.options : [];
        for (const opt of opts) {
          const optLines = countWordWrappedLines(`${opt?.index || ""}. ${opt?.label || ""}`, optChars);
          h += optLines * optLineH + 5;
        }
        if (q?.customAnswer) {
          h += countWordWrappedLines(String(q.customAnswer), optChars) * optLineH + 5;
        }
      }
      return Math.max(78, h) + lastPad;
    }
    case "slash_output": {
      const monoChars = Math.max(24, Math.floor((width - 28) / (11.5 * 0.64 * widthScale)));
      const outLines = item.output
        ? Math.min(48, countWrappedLines(String(item.output), monoChars))
        : 1;
      const optRows = item.isInteractiveMenu && Array.isArray(item.menuOptions) && item.menuOptions.length > 0
        ? Math.ceil(item.menuOptions.length / 2) * 34 + 44
        : item.isInteractiveMenu
          ? 40
          : 0;
      return Math.max(84, 62 + outLines * (isWindows ? 19 : 17) + optRows) + lastPad;
    }
    case "status":
    default:
      return 36 + lastPad;
  }
}

function countWrappedLines(text, charsPerLine) {
  const safeCols = Math.max(1, charsPerLine);
  const raw = String(text || "").split("\n");
  let total = 0;
  for (const line of raw) {
    total += Math.max(1, Math.ceil(line.length / safeCols));
  }
  return Math.max(1, total);
}

function countWordWrappedLines(text, charsPerLine) {
  const safeCols = Math.max(1, charsPerLine);
  const raw = String(text || "").split("\n");
  let total = 0;
  for (const line of raw) {
    if (!line) {
      total += 1;
      continue;
    }
    const pieces = line.match(/\S+\s*|\s+/g) || [line];
    let col = 0;
    let lines = 1;
    for (let i = 0; i < pieces.length; i += 1) {
      const len = pieces[i].length;
      if (col > 0 && col + len > safeCols) {
        lines += 1;
        col = 0;
      }
      if (len > safeCols) {
        const wraps = Math.ceil(len / safeCols);
        lines += wraps - 1;
        col = len - (wraps - 1) * safeCols;
      } else {
        col += len;
      }
    }
    total += lines;
  }
  return Math.max(1, total);
}

function measureTextPx(str, charW) {
  let w = 0;
  for (let i = 0; i < str.length; i += 1) {
    const code = str.charCodeAt(i);
    if (code >= 65 && code <= 90) {
      w += charW * 1.24;
    } else if (
      code === 105 || code === 108 || code === 116 || code === 102 || code === 114
      || code === 46 || code === 44 || code === 58 || code === 59 || code === 32
    ) {
      w += charW * 0.65;
    } else if (code === 109 || code === 119 || code > 0x2e80) {
      w += charW * 1.35;
    } else {
      w += charW;
    }
  }
  return w;
}

/**
 * Split an overlong inline code identifier or unbroken token into readable lines
 * of at most `maxChars` characters, preferring natural boundaries (`.`, `/`, `_`,
 * `-`, `:`, `,`, whitespace, then camelCase) before hard-breaking.
 */
export function splitCodePillLines(text, maxChars) {
  const raw = String(text || "");
  const limit = Math.floor(Number(maxChars) || 0);
  if (!raw || limit <= 0 || raw.length <= limit) return [raw];
  const minBreakOffset = Math.max(2, Math.floor(limit * 0.4));
  const lines = [];
  let pos = 0;
  while (pos < raw.length) {
    const remaining = raw.length - pos;
    if (remaining <= limit) {
      lines.push(raw.slice(pos));
      break;
    }
    const maxEnd = pos + limit;
    let splitAt = -1;
    // 1. Prefer delimiter boundary (keep delimiter at end of current line)
    for (let i = maxEnd - 1; i >= pos + minBreakOffset; i -= 1) {
      const ch = raw[i];
      if (ch === "_" || ch === "-" || ch === "/" || ch === "." || ch === ":" || ch === "," || ch === " ") {
        splitAt = i + 1;
        break;
      }
    }
    // 2. Fallback to camelCase boundary ([a-z0-9] followed by [A-Z])
    if (splitAt < 0) {
      for (let i = maxEnd - 1; i >= pos + minBreakOffset; i -= 1) {
        const prev = raw.charCodeAt(i - 1);
        const curr = raw.charCodeAt(i);
        const prevLowerOrDigit = (prev >= 97 && prev <= 122) || (prev >= 48 && prev <= 57);
        const currUpper = curr >= 65 && curr <= 90;
        if (prevLowerOrDigit && currUpper) {
          splitAt = i;
          break;
        }
      }
    }
    if (splitAt <= pos) splitAt = maxEnd;
    lines.push(raw.slice(pos, splitAt));
    pos = splitAt;
  }
  return lines.length > 0 ? lines : [raw];
}

function measureInlineSingleLineMetrics(text, charW, codeCharW) {
  const tokens = parseInlineMarkdown(String(text || ""));
  let totalW = 0;
  let maxUnbrokenW = 0;
  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i];
    if (tok.kind === "code") {
      const w = tok.text.length * codeCharW + 16;
      totalW += w;
      if (w > maxUnbrokenW) maxUnbrokenW = w;
    } else {
      const pieces = tok.text.match(/\S+\s*|\s+/g) || [tok.text];
      for (let j = 0; j < pieces.length; j += 1) {
        const w = measureTextPx(pieces[j], charW);
        totalW += w;
        const trimmed = pieces[j].trim();
        if (trimmed) {
          const uw = measureTextPx(trimmed, charW);
          if (uw > maxUnbrokenW) maxUnbrokenW = uw;
        }
      }
    }
  }
  return { totalW, maxUnbrokenW };
}

/**
 * Compute proportional GFM table column widths and flex-grow weights so compact
 * columns (`#`, `Válido`, `Status`) stay tight while prose/code columns get room.
 * Shared by both `renderMarkdownBlock` and `estimateAssistantMarkdownHeight`.
 */
export function computeTableColumnLayout(headers = [], rows = [], tableWidth = 680, fontSize = 13.5, { isWindows = false } = {}) {
  const safeHeaders = Array.isArray(headers) ? headers : [];
  const safeRows = Array.isArray(rows) ? rows : [];
  const colCount = Math.max(
    1,
    safeHeaders.length,
    ...safeRows.map((r) => (Array.isArray(r) ? r.length : 0)),
  );
  const totalW = Math.max(160, Math.floor((Number(tableWidth) || 680) - 2));
  if (colCount === 1) {
    return { widths: [totalW], weights: [1] };
  }

  const fs = Math.max(10, Number(fontSize) || 13.5);
  const widthScale = isWindows ? 1.12 : 1.04;
  const charW = fs * 0.56 * widthScale;
  const headerCharW = Math.max(11, fs - 0.5) * 0.60 * widthScale;
  const codeCharW = Math.max(10.5, fs - 1.5) * 0.64 * widthScale;
  const cellChrome = 24; // px(10)*2 + border_l(1) + 3px breathing room
  const maxColShare = colCount === 2 ? 0.72 : 0.58;

  const minW = new Array(colCount);
  const desiredW = new Array(colCount);

  for (let c = 0; c < colCount; c += 1) {
    const hMetrics = measureInlineSingleLineMetrics(safeHeaders[c] || "", headerCharW, codeCharW);
    const headerW = hMetrics.totalW + cellChrome;
    let maxCellW = headerW;
    let sumCellW = 0;
    let cellCount = 0;
    let longestUnbrokenW = hMetrics.maxUnbrokenW + cellChrome;

    for (let r = 0; r < safeRows.length; r += 1) {
      const row = Array.isArray(safeRows[r]) ? safeRows[r] : [];
      const cellText = String(row[c] || "").trim();
      if (!cellText) continue;
      const m = measureInlineSingleLineMetrics(cellText, charW, codeCharW);
      const cw = m.totalW + cellChrome;
      if (cw > maxCellW) maxCellW = cw;
      const uw = m.maxUnbrokenW + cellChrome;
      if (uw > longestUnbrokenW) longestUnbrokenW = uw;
      sumCellW += cw;
      cellCount += 1;
    }

    const avgCellW = cellCount > 0 ? sumCellW / cellCount : headerW;
    const cappedUnbroken = Math.min(longestUnbrokenW, totalW * 0.44);
    const equalW = Math.floor(totalW / colCount);
    minW[c] = Math.max(38, Math.min(Math.ceil(headerW), equalW, 110));
    const naturalNeed = Math.max(headerW, Math.min(maxCellW, Math.max(avgCellW * 1.45, cappedUnbroken)));
    desiredW[c] = Math.max(minW[c], Math.min(Math.ceil(naturalNeed), Math.floor(totalW * maxColShare)));
  }

  const widths = new Array(colCount);
  const sumDesired = desiredW.reduce((a, b) => a + b, 0);

  if (sumDesired <= totalW) {
    // Expand surplus proportionally to desired width so wide columns absorb spare space
    const extra = totalW - sumDesired;
    const denom = Math.max(1, sumDesired);
    for (let c = 0; c < colCount; c += 1) {
      widths[c] = desiredW[c] + (extra * desiredW[c]) / denom;
    }
  } else {
    const sumMin = minW.reduce((a, b) => a + b, 0);
    if (sumMin >= totalW) {
      for (let c = 0; c < colCount; c += 1) {
        widths[c] = (totalW * minW[c]) / Math.max(1, sumMin);
      }
    } else {
      // Water-filling: keep compact columns near desiredW and flow remaining width to wide columns
      const locked = new Array(colCount).fill(false);
      let remBudget = totalW - sumMin;
      for (let c = 0; c < colCount; c += 1) widths[c] = minW[c];

      for (let pass = 0; pass < colCount && remBudget > 0.5; pass += 1) {
        let sumWant = 0;
        for (let c = 0; c < colCount; c += 1) {
          if (!locked[c]) sumWant += Math.max(0, desiredW[c] - widths[c]);
        }
        if (sumWant <= 0.5) break;
        let cappedAny = false;
        for (let c = 0; c < colCount; c += 1) {
          if (locked[c]) continue;
          const want = Math.max(0, desiredW[c] - widths[c]);
          const share = (remBudget * want) / sumWant;
          if (share >= want) {
            widths[c] = desiredW[c];
            remBudget -= want;
            locked[c] = true;
            cappedAny = true;
          }
        }
        if (!cappedAny) {
          for (let c = 0; c < colCount; c += 1) {
            if (locked[c]) continue;
            const want = Math.max(0, desiredW[c] - widths[c]);
            widths[c] += (remBudget * want) / sumWant;
          }
          remBudget = 0;
          break;
        }
      }
    }
  }

  // Round to positive integer px while preserving sum === totalW
  const rounded = widths.map((w) => Math.max(32, Math.round(w)));
  const diff = totalW - rounded.reduce((a, b) => a + b, 0);
  if (diff !== 0) {
    let widestIdx = 0;
    for (let c = 1; c < colCount; c += 1) {
      if (rounded[c] > rounded[widestIdx]) widestIdx = c;
    }
    rounded[widestIdx] = Math.max(32, rounded[widestIdx] + diff);
  }
  return { widths: rounded, weights: rounded };
}

/**
 * Single-pass O(n) inline flex-wrap height estimator matching `renderInlineMarkdown` in `main.js`.
 * Accounts for word-boundary wrapping, indivisible inline code pills (padding + border + mono width),
 * multi-line soft-wrapped overlong code pills, soft newline `gap(2)`, and Windows DirectWrite metrics.
 */
function estimateInlineWrappedHeight(text, availWidthPx, fontSize, {
  isWindows = false,
  bold = false,
  lineMult = null,
} = {}) {
  const safeW = Math.max(24, Number(availWidthPx) || 240);
  const fs = Math.max(10, Number(fontSize) || 13.5);
  const widthScale = isWindows ? 1.06 : 1.02;
  const effectiveLineMult = lineMult || (isWindows ? 1.54 : 1.50);
  const baseLineH = Math.ceil(fs * effectiveLineMult);
  const pillExtraH = isWindows ? 2 : 1;
  const codeFs = Math.max(10.5, fs - 1.5);
  const codeCharW = codeFs * 0.62 * widthScale;
  const codeLineH = Math.ceil(codeFs * (isWindows ? 1.40 : 1.36));
  const codePillChromeW = 16; // px(5)*2 + mx(1)*2 + border_1*2 + 2px rounding
  const maxCodeChars = Math.max(6, Math.floor((safeW - codePillChromeW) / Math.max(4, codeCharW)));

  const rawLines = String(text || "").split("\n");
  let totalH = 0;
  let totalLines = 0;

  for (let li = 0; li < rawLines.length; li += 1) {
    if (li > 0) totalH += 2; // v_flex().gap(2) between soft lines
    const lineText = rawLines[li];
    const tokens = parseInlineMarkdown(lineText);
    if (tokens.length === 0) {
      totalH += baseLineH;
      totalLines += 1;
      continue;
    }

    let curX = 0;
    let lineHasCode = false;
    let lineExtraStackH = 0;
    let rawH = 0;
    let linesInRaw = 1;

    const flushLine = () => {
      rawH += baseLineH + (lineHasCode ? pillExtraH : 0) + lineExtraStackH;
      curX = 0;
      lineHasCode = false;
      lineExtraStackH = 0;
      linesInRaw += 1;
    };

    for (let ti = 0; ti < tokens.length; ti += 1) {
      const tok = tokens[ti];
      if (tok.kind === "code") {
        const pillLines = splitCodePillLines(tok.text, maxCodeChars);
        if (pillLines.length > 1) {
          if (curX > 0) flushLine();
          lineHasCode = true;
          lineExtraStackH = Math.max(lineExtraStackH, (pillLines.length - 1) * codeLineH);
          curX = safeW;
          continue;
        }
        const pillW = tok.text.length * codeCharW + codePillChromeW;
        if (curX > 0 && curX + pillW > safeW) {
          flushLine();
        }
        curX += Math.min(safeW, pillW);
        lineHasCode = true;
        continue;
      }

      const isBoldTok = bold || tok.kind === "bold" || tok.kind === "bold_italic";
      const charW = fs * (isBoldTok ? 0.58 : 0.54) * widthScale;
      const pieces = tok.text.match(/\S+\s*|\s+/g) || [tok.text];
      for (let pi = 0; pi < pieces.length; pi += 1) {
        const pieceW = measureTextPx(pieces[pi], charW);
        if (curX > 0 && curX + pieceW > safeW) {
          flushLine();
        }
        if (pieceW > safeW) {
          const wraps = Math.ceil(pieceW / safeW);
          for (let wIdx = 1; wIdx < wraps; wIdx += 1) {
            flushLine();
          }
          curX = pieceW - (wraps - 1) * safeW;
        } else {
          curX += pieceW;
        }
      }
    }

    rawH += baseLineH + (lineHasCode ? pillExtraH : 0) + lineExtraStackH;
    totalH += rawH;
    totalLines += linesInRaw;
  }

  return { lines: Math.max(1, totalLines), height: Math.max(baseLineH, totalH) };
}

function estimateAssistantMarkdownHeight(md, width, fontSize, { isWindows = false } = {}) {
  const blocks = parseChatMarkdownBlocks(md);
  const widthScale = isWindows ? 1.06 : 1.02;
  const lineH = Math.ceil(fontSize * (isWindows ? 1.54 : 1.50));
  const codeFs = Math.max(11, fontSize - 1.5);
  const monoChars = Math.max(24, Math.floor((width - 28) / (codeFs * 0.62 * widthScale)));
  const codeLineH = Math.ceil(codeFs * (isWindows ? 1.50 : 1.45));
  // Answer header + body pt(4)/pb(6)/gap(10) + row py(5)*2
  const baseChrome = 48;
  let contentH = 0;
  for (let i = 0; i < blocks.length; i += 1) {
    const b = blocks[i];
    if (i > 0) contentH += 7; // v_flex().gap(7)
    if (b.kind === "heading") {
      const sz = b.level === 1 ? fontSize + 5 : b.level === 2 ? fontSize + 3 : fontSize + 1;
      const est = estimateInlineWrappedHeight(b.text, width, sz, {
        isWindows,
        bold: true,
        lineMult: isWindows ? 1.48 : 1.38,
      });
      contentH += 6 + est.height;
    } else if (b.kind === "code") {
      const codeLines = countWrappedLines(b.code || "", monoChars);
      contentH += (b.lang ? 26 : 0) + 22 + codeLines * codeLineH;
    } else if (b.kind === "list") {
      for (let j = 0; j < (b.items || []).length; j += 1) {
        const li = b.items[j];
        if (j > 0) contentH += 3;
        const indentPx = (li.indent || 0) * 14;
        const markerW = Math.max(18, Math.ceil(String(li.marker || "•").length * fontSize * 0.65) + 8);
        const liWidth = Math.max(110, width - indentPx - markerW);
        const est = estimateInlineWrappedHeight(li.text, liWidth, fontSize, { isWindows });
        contentH += est.height;
      }
    } else if (b.kind === "quote") {
      const est = estimateInlineWrappedHeight(b.text, Math.max(110, width - 14), fontSize, { isWindows });
      contentH += 6 + est.height;
    } else if (b.kind === "table") {
      const headers = Array.isArray(b.headers) ? b.headers : [];
      const rows = Array.isArray(b.rows) ? b.rows : [];
      const { widths: colWidths } = computeTableColumnLayout(headers, rows, width, fontSize, { isWindows });
      const colCount = colWidths.length;
      const headerFs = Math.max(11, fontSize - 0.5);
      const headerMinH = Math.ceil(headerFs * (isWindows ? 1.62 : 1.52));
      let tableH = 2; // outer border_1 top + bottom

      let headerRowContentH = headerMinH;
      for (let c = 0; c < colCount; c += 1) {
        const colInnerW = Math.max(24, colWidths[c] - 21);
        const cellEst = estimateInlineWrappedHeight(headers[c] || "", colInnerW, headerFs, {
          isWindows,
          bold: true,
        });
        if (cellEst.height > headerRowContentH) headerRowContentH = cellEst.height;
      }
      tableH += 15 + headerRowContentH; // py(7)*2 + border_b(1)

      for (let r = 0; r < rows.length; r += 1) {
        const row = Array.isArray(rows[r]) ? rows[r] : [];
        let rowContentH = lineH;
        for (let c = 0; c < colCount; c += 1) {
          const colInnerW = Math.max(24, colWidths[c] - 21);
          const cellEst = estimateInlineWrappedHeight(row[c] || "", colInnerW, fontSize, { isWindows });
          if (cellEst.height > rowContentH) rowContentH = cellEst.height;
        }
        tableH += 12 + (r > 0 ? 1 : 0) + rowContentH; // py(6)*2 + border_t(1)
      }
      contentH += tableH + 6;
    } else if (b.kind === "hr") {
      contentH += 9;
    } else {
      const est = estimateInlineWrappedHeight(b.text || "", width, fontSize, { isWindows });
      contentH += est.height;
    }
  }
  const tailPad = isWindows ? 12 : 10;
  const safetyHeadroom = Math.min(20, Math.ceil(contentH * (isWindows ? 0.03 : 0.015)));
  return Math.max(68, Math.ceil(baseChrome + contentH + tailPad + safetyHeadroom));
}

/**
 * Compute dynamic composer Textarea height (1 to maxLines=3 visual lines),
 * expanding upward smoothly up to 3 lines before internal scrolling kicks in.
 */
export function computeComposerHeight(text, contentWidth = 720, fontSize = 14, maxLines = 3) {
  const width = Math.max(220, Math.min(740, Number(contentWidth) || 720) - 104);
  const fs = Math.max(11, Number(fontSize) || 14);
  const charsPerLine = Math.max(22, Math.floor(width / (fs * 0.52)));
  const raw = String(text || "");
  const visualLines = raw.length === 0 ? 1 : countWrappedLines(raw, charsPerLine);
  const clampedLines = Math.max(1, Math.min(maxLines, visualLines));
  const lineH = Math.round(fs * 1.5);
  return 12 + clampedLines * lineH;
}

/**
 * Compute smooth sub-pixel breathing circle dimensions (expand -> contract cycle)
 * inside a fixed container box so there is zero layout shift at 60fps.
 */
export function computeBreathingDotFrame(phase = 0, boxSize = 16) {
  const p = Number.isFinite(phase) ? phase : 0;
  const box = Math.max(10, Number(boxSize) || 16);
  // Smooth ease-in-out cosine curve in [0, 1]
  const raw = 0.5 - 0.5 * Math.cos(p);
  const t = raw * raw * (3 - 2 * raw); // smoothstep for silky turnaround at min/max

  const coreMin = Math.max(4, box * 0.28);
  const coreMax = Math.max(coreMin + 2, box * 0.64);
  const coreSize = coreMin + t * (coreMax - coreMin);

  const haloMin = Math.max(coreMin + 1.5, box * 0.42);
  const haloMax = box;
  const haloSize = haloMin + t * (haloMax - haloMin);

  const haloAlpha = Math.round((0.12 + t * 0.26) * 255)
    .toString(16)
    .padStart(2, "0");

  return { box, coreSize, haloSize, haloAlpha };
}

export const ROW_ENTER_DURATION_MS = 240;

/**
 * Compute subtle upward glide + fade-in motion for newly arriving chat elements.
 * Uses cubic ease-out so elements glide up 12px and clarify smoothly over 240ms.
 */
export function computeRowEnterMotion(enteredAt, now = Date.now(), durationMs = ROW_ENTER_DURATION_MS) {
  const start = Number(enteredAt) || 0;
  const dur = Math.max(1, Number(durationMs) || ROW_ENTER_DURATION_MS);
  if (start <= 0) return { opacity: 1, offsetY: 0, done: true };
  const elapsed = Math.max(0, now - start);
  if (elapsed >= dur) return { opacity: 1, offsetY: 0, done: true };
  const t = elapsed / dur;
  const eased = 1 - Math.pow(1 - t, 3); // cubic ease-out
  return {
    opacity: 0.04 + 0.96 * eased,
    offsetY: (1 - eased) * 12,
    done: false,
  };
}

export function filterSlashCommands(agentKind, query) {
  const list = DEFAULT_SLASH_COMMANDS[agentKind] || DEFAULT_SLASH_COMMANDS.other;
  const q = String(query || "").trim().toLowerCase();
  if (!q || q === "/") return list;
  const needle = q.startsWith("/") ? q.slice(1) : q;
  return list.filter(
    (cmd) =>
      cmd.name.toLowerCase().includes(needle) ||
      cmd.desc.toLowerCase().includes(needle),
  );
}

export function formatTokenCount(n) {
  const v = Number(n) || 0;
  if (v < 1000) return `${v}`;
  if (v < 1_000_000) return `${(v / 1000).toFixed(v >= 10000 ? 0 : 1)}k`;
  return `${(v / 1_000_000).toFixed(2)}M`;
}

/**
 * Format compact usage telemetry for a `subagent_result` card header
 * (e.g. "123k tok · 51 tools · 3m 47s").
 */
export function formatSubagentUsage(usage) {
  if (!usage || typeof usage !== "object") return "";
  const parts = [];
  const tokens = Number(usage.tokens) || 0;
  const toolUses = Number(usage.toolUses) || 0;
  const durationMs = Number(usage.durationMs) || 0;
  if (tokens > 0) parts.push(`${formatTokenCount(tokens)} tok`);
  if (toolUses > 0) parts.push(`${toolUses} ${toolUses === 1 ? "tool" : "tools"}`);
  if (durationMs > 0) {
    const totalSec = Math.max(1, Math.round(durationMs / 1000));
    if (totalSec < 60) {
      parts.push(`${totalSec}s`);
    } else {
      const mins = Math.floor(totalSec / 60);
      const secs = totalSec % 60;
      parts.push(secs > 0 ? `${mins}m ${secs}s` : `${mins}m`);
    }
  }
  return parts.join(" · ");
}

/**
 * Strip the single "\n" that TextareaState inserts at the cursor just before firing "submit".
 */
export function stripSubmitNewline(now, before) {
  const cur = String(now ?? "");
  if (typeof before !== "string" || cur === before) return cur;
  let i = 0;
  while (i < cur.length && i < before.length && cur[i] === before[i]) i += 1;
  let j = 0;
  while (
    j < cur.length - i &&
    j < before.length - i &&
    cur[cur.length - 1 - j] === before[before.length - 1 - j]
  ) {
    j += 1;
  }
  return cur.slice(i, cur.length - j) === "\n" ? before : cur;
}

const TABLE_SEPARATOR_RE = /^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)+\|?\s*$/;

function splitTableRow(line) {
  let trimmed = String(line || "").trim();
  if (trimmed.startsWith("|")) trimmed = trimmed.slice(1);
  if (trimmed.endsWith("|")) trimmed = trimmed.slice(0, -1);
  return trimmed.split("|").map((c) => c.trim());
}

function parseTableAlignments(sepLine) {
  return splitTableRow(sepLine).map((cell) => {
    const left = cell.startsWith(":");
    const right = cell.endsWith(":");
    if (left && right) return "center";
    if (right) return "right";
    return "left";
  });
}

function isTableStart(lines, idx) {
  if (idx + 1 >= lines.length) return false;
  const header = lines[idx];
  const sep = lines[idx + 1];
  return header.includes("|") && TABLE_SEPARATOR_RE.test(sep);
}

function parseCodeFenceOpener(line) {
  const m = /^\s*(`{3,}|~{3,})(.*)$/.exec(String(line || ""));
  if (!m) return null;
  const fenceStr = m[1];
  const fenceChar = fenceStr[0];
  const fenceLen = fenceStr.length;
  const rest = m[2] || "";
  // CommonMark §4.5: backtick info strings cannot contain backticks (prevents inline ```foo``` from opening a fence)
  if (fenceChar === "`" && rest.includes("`")) return null;
  if (fenceChar === "~" && rest.includes(fenceStr)) return null;
  const firstToken = rest.trim().split(/\s+/)[0] || "";
  const lang = firstToken.replace(/[^a-zA-Z0-9_+-]/g, "");
  return { fenceChar, fenceLen, lang };
}

/**
 * Single-pass O(n) Markdown block parser for Agent Chat replies (used for virtualized
 * height estimation and structured block inspection, including GFM tables).
 */
export function parseChatMarkdownBlocks(markdown) {
  const lines = String(markdown || "").replace(/\r\n/g, "\n").split("\n");
  const blocks = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i += 1;
      continue;
    }

    // Fenced code block
    const fence = parseCodeFenceOpener(line);
    if (fence) {
      const { fenceChar, fenceLen, lang } = fence;
      const codeLines = [];
      const closeRe = new RegExp(`^\\s*${fenceChar}{${fenceLen},}\\s*$`);
      i += 1;
      while (i < lines.length) {
        if (closeRe.test(lines[i])) {
          i += 1;
          break;
        }
        codeLines.push(lines[i]);
        i += 1;
      }
      blocks.push({ kind: "code", lang, code: codeLines.join("\n") });
      continue;
    }

    // Heading
    const headMatch = /^(#{1,4})\s+(.+)$/.exec(line);
    if (headMatch) {
      blocks.push({ kind: "heading", level: headMatch[1].length, text: headMatch[2].trim() });
      i += 1;
      continue;
    }

    // Horizontal rule
    if (/^\s*(?:---+|\*\*\*+|___+)\s*$/.test(line)) {
      blocks.push({ kind: "hr" });
      i += 1;
      continue;
    }

    // Blockquote
    if (/^\s*>\s?/.test(line)) {
      const qLines = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
        qLines.push(lines[i].replace(/^\s*>\s?/, ""));
        i += 1;
      }
      blocks.push({ kind: "quote", text: qLines.join("\n") });
      continue;
    }

    // List item (unordered, ordered, or GFM task checkbox)
    const listMatch = /^(\s*)(?:[-*+]|\d+\.)\s+(.+)$/.exec(line);
    if (listMatch) {
      const items = [];
      while (i < lines.length) {
        const m = /^(\s*)(?:([-*+])|(\d+\.))\s+(.+)$/.exec(lines[i]);
        if (!m) break;
        let text = m[4].trim();
        let marker = m[3] || "•";
        let checked = null;
        if (!m[3]) {
          const taskMatch = /^\[([ xX])\]\s+(.*)$/.exec(text);
          if (taskMatch) {
            checked = taskMatch[1].toLowerCase() === "x";
            marker = checked ? "☑" : "☐";
            text = taskMatch[2];
          }
        }
        items.push({
          indent: Math.min(3, Math.floor(m[1].length / 2)),
          marker,
          checked,
          text,
        });
        i += 1;
      }
      blocks.push({ kind: "list", items });
      continue;
    }

    // GFM Table (header row + alignment separator + body rows)
    if (isTableStart(lines, i)) {
      const headers = splitTableRow(lines[i]);
      const alignments = parseTableAlignments(lines[i + 1]);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].trim() && lines[i].includes("|")) {
        rows.push(splitTableRow(lines[i]));
        i += 1;
      }
      blocks.push({ kind: "table", headers, alignments, rows });
      continue;
    }

    // Paragraph (coalesce contiguous plain lines)
    const pLines = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !parseCodeFenceOpener(lines[i]) &&
      !/^#{1,4}\s+/.test(lines[i]) &&
      !/^\s*>\s?/.test(lines[i]) &&
      !/^(\s*)(?:[-*+]|\d+\.)\s+/.test(lines[i]) &&
      !/^\s*(?:---+|\*\*\*+|___+)\s*$/.test(lines[i]) &&
      !isTableStart(lines, i)
    ) {
      pLines.push(lines[i]);
      i += 1;
    }
    if (pLines.length > 0) {
      blocks.push({ kind: "paragraph", text: pLines.join("\n") });
    } else if (i < lines.length) {
      blocks.push({ kind: "paragraph", text: lines[i] });
      i += 1;
    }
  }

  return blocks;
}

/**
 * Segment Markdown into hybrid blocks for native inline selection:
 * contiguous prose/headings/lists/quotes/rules coalesce into `{ kind: "markdown", markdown }`,
 * while fenced code blocks and GFM tables become `{ kind: "code" }` / `{ kind: "table" }` segments.
 */
export function segmentChatMarkdown(markdown) {
  const lines = String(markdown || "").replace(/\r\n/g, "\n").split("\n");
  const segments = [];
  const mdLines = [];

  const flushMarkdown = () => {
    while (mdLines.length > 0 && !mdLines[0].trim()) mdLines.shift();
    while (mdLines.length > 0 && !mdLines[mdLines.length - 1].trim()) mdLines.pop();
    if (mdLines.length > 0) {
      segments.push({ kind: "markdown", markdown: mdLines.join("\n") });
    }
    mdLines.length = 0;
  };

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];

    const fence = parseCodeFenceOpener(line);
    if (fence) {
      flushMarkdown();
      const { fenceChar, fenceLen, lang } = fence;
      const codeLines = [];
      const closeRe = new RegExp(`^\\s*${fenceChar}{${fenceLen},}\\s*$`);
      i += 1;
      while (i < lines.length) {
        if (closeRe.test(lines[i])) {
          i += 1;
          break;
        }
        codeLines.push(lines[i]);
        i += 1;
      }
      segments.push({ kind: "code", lang, code: codeLines.join("\n") });
      continue;
    }

    if (isTableStart(lines, i)) {
      flushMarkdown();
      const headers = splitTableRow(lines[i]);
      const alignments = parseTableAlignments(lines[i + 1]);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].trim() && lines[i].includes("|")) {
        rows.push(splitTableRow(lines[i]));
        i += 1;
      }
      segments.push({ kind: "table", headers, alignments, rows });
      continue;
    }

    mdLines.push(line);
    i += 1;
  }

  flushMarkdown();
  return segments;
}

/**
 * Wrap raw code in a fenced Markdown block whose backtick fence exceeds
 * the longest backtick run inside `code`, with sanitized language tag.
 */
export function buildFencedCodeMarkdown(code, lang = "") {
  const body = String(code ?? "");
  let maxRun = 0;
  let curRun = 0;
  for (let i = 0; i < body.length; i += 1) {
    if (body.charCodeAt(i) === 96) {
      curRun += 1;
      if (curRun > maxRun) maxRun = curRun;
    } else {
      curRun = 0;
    }
  }
  const fence = "`".repeat(Math.max(3, maxRun + 1));
  const safeLang = String(lang || "").replace(/[^a-zA-Z0-9_+-]/g, "");
  return `${fence}${safeLang}\n${body}\n${fence}`;
}

/**
 * Escape Markdown control characters in plain user/reasoning text so it renders
 * literally inside `TextView.markdown(..., .raw_html(false))` while preserving line breaks.
 */
export function escapePlainTextForMarkdown(text) {
  const normalized = String(text ?? "").replace(/\r\n/g, "\n");
  if (!normalized) return "";
  const escaped = normalized
    .replace(/[\\`*_{}\[\]()#+\-!|~><]/g, "\\$&")
    // Prevent ordered list parsing (e.g. "1. item") inside plain-text blocks
    .replace(/^([ \t]*\d+)\.(?=[ \t]|$)/gm, "$1\\.")
    // Prevent 4-space / tab CommonMark indented code blocks (which show raw escape backslashes)
    .replace(/^([ \t]+)/gm, (ws) => {
      if (!ws.includes("\t") && ws.length < 4) return ws;
      return ws.replace(/\t/g, "\u00A0\u00A0").replace(/ /g, "\u00A0");
    });
  return escaped
    .split(/\n[ \t]*\n+/)
    .map((para) => para.replace(/\n/g, "  \n"))
    .join("\n\n");
}

/**
 * Build a deterministic TextView element ID scoped to both session/agent and content
 * revision (FNV-1a 32-bit hash + length) so unchanged messages retain GPUI cache &
 * active selection while updated content or switched tabs always re-render cleanly.
 */
export function buildScopedTextViewId(baseId, scopeKey = "", content = "") {
  const scope = String(scopeKey || "");
  const body = String(content || "");
  let hash = 0x811c9dc5;
  for (let i = 0; i < scope.length; i += 1) {
    hash ^= scope.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  hash ^= 0;
  hash = Math.imul(hash, 0x01000193);
  if (body.length <= 512) {
    for (let i = 0; i < body.length; i += 1) {
      hash ^= body.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193);
    }
  } else {
    const midStart = Math.floor(body.length / 2) - 64;
    const endStart = body.length - 192;
    for (let i = 0; i < 192; i += 1) {
      hash ^= body.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193);
    }
    for (let i = midStart; i < midStart + 128; i += 1) {
      hash ^= body.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193);
    }
    for (let i = endStart; i < body.length; i += 1) {
      hash ^= body.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193);
    }
  }
  return `${baseId}::${body.length}:${(hash >>> 0).toString(36)}`;
}

/**
 * Pure serialized/coalesced refresh state machine for transcript polling & file watching.
 * Prevents concurrent same-agent refreshes from cancelling after mutating byteOffset.
 */
export function createTranscriptRefreshGate() {
  const state = {
    epoch: 0,
    inFlight: false,
    queued: false,
    queuedForceLocate: false,
    transcriptRev: 0,
    visibleRev: 0,
  };
  return {
    bumpEpoch() {
      state.epoch += 1;
      state.inFlight = false;
      state.queued = false;
      state.queuedForceLocate = false;
      state.transcriptRev = 0;
      state.visibleRev = 0;
      return state.epoch;
    },
    tryStart(forceLocate = false) {
      if (state.inFlight) {
        state.queued = true;
        state.queuedForceLocate = state.queuedForceLocate || Boolean(forceLocate);
        return null;
      }
      state.inFlight = true;
      return { epoch: state.epoch, forceLocate: Boolean(forceLocate) };
    },
    isCurrentEpoch(epoch) {
      return epoch === state.epoch;
    },
    markTranscriptMutated() {
      state.transcriptRev += 1;
      return state.transcriptRev;
    },
    markVisibleSynced() {
      state.visibleRev = state.transcriptRev;
    },
    needsVisibleSync() {
      return state.visibleRev !== state.transcriptRev;
    },
    finish(epoch) {
      if (epoch !== state.epoch) {
        return { rerun: false, forceLocate: false };
      }
      state.inFlight = false;
      if (state.queued) {
        const fl = state.queuedForceLocate;
        state.queued = false;
        state.queuedForceLocate = false;
        return { rerun: true, forceLocate: fl };
      }
      return { rerun: false, forceLocate: false };
    },
  };
}

/**
 * Tokenize inline Markdown formatting into styled spans for native GPUI rendering.
 * Supports `inline code`, [links](url), ***bold italic***, **bold**, ~~strike~~, and *italic*.
 */
export function parseInlineMarkdown(text) {
  const input = String(text || "");
  if (!input) return [];
  const re =
    /(`[^`\n]+`|\[([^\]\n]+)\]\(([^)\s]+)\)|\*\*\*([^*\n]+)\*\*\*|\*\*([^*\n]+)\*\*|~~([^~\n]+)~~|\*([^*\n]+)\*)/g;
  const tokens = [];
  let lastIdx = 0;
  let m;
  while ((m = re.exec(input)) !== null) {
    if (m.index > lastIdx) {
      tokens.push({ kind: "text", text: input.slice(lastIdx, m.index) });
    }
    const raw = m[1];
    if (raw.startsWith("`")) {
      tokens.push({ kind: "code", text: raw.slice(1, -1) });
    } else if (m[2] !== undefined && m[3] !== undefined) {
      tokens.push({ kind: "link", text: m[2], url: m[3] });
    } else if (m[4] !== undefined) {
      tokens.push({ kind: "bold_italic", text: m[4] });
    } else if (m[5] !== undefined) {
      tokens.push({ kind: "bold", text: m[5] });
    } else if (m[6] !== undefined) {
      tokens.push({ kind: "strike", text: m[6] });
    } else if (m[7] !== undefined) {
      tokens.push({ kind: "italic", text: m[7] });
    }
    lastIdx = re.lastIndex;
  }
  if (lastIdx < input.length) {
    tokens.push({ kind: "text", text: input.slice(lastIdx) });
  }
  return tokens;
}

/**
 * Clean inline Markdown markers for crisp display in plain-text summaries & height estimation.
 */
export function cleanInlineMarkdown(text) {
  return parseInlineMarkdown(text)
    .map((tok) => tok.text)
    .join("");
}

/**
 * Extract unique Markdown links (`[label](url)`) outside fenced code blocks
 * so Agent Chat can expose 1-click link chips outside the virtualized list.
 */
export function extractMarkdownLinks(markdown, maxLinks = 8) {
  const blocks = parseChatMarkdownBlocks(markdown);
  const seen = new Set();
  const links = [];

  const collect = (text) => {
    if (!text || links.length >= maxLinks) return;
    for (const tok of parseInlineMarkdown(text)) {
      if (tok.kind !== "link" || !tok.url) continue;
      if (seen.has(tok.url)) continue;
      seen.add(tok.url);
      links.push({ label: tok.text || tok.url, url: tok.url });
      if (links.length >= maxLinks) return;
    }
  };

  for (const b of blocks) {
    if (links.length >= maxLinks) break;
    if (b.kind === "code" || b.kind === "hr") continue;
    if (b.kind === "list") {
      for (const li of b.items || []) collect(li.text);
    } else if (b.kind === "table") {
      for (const h of b.headers || []) collect(h);
      for (const row of b.rows || []) {
        for (const cell of row || []) collect(cell);
      }
    } else {
      collect(b.text);
    }
  }
  return links;
}

export const SHIMMER_CYCLE_MS = 1500;

function parseHexRgb(hex) {
  if (typeof hex !== "string" || !hex.startsWith("#")) return null;
  let raw = hex.slice(1);
  if (raw.length === 3) {
    raw = raw[0] + raw[0] + raw[1] + raw[1] + raw[2] + raw[2];
  }
  if (raw.length !== 6 && raw.length !== 8) return null;
  const r = parseInt(raw.slice(0, 2), 16);
  const g = parseInt(raw.slice(2, 4), 16);
  const b = parseInt(raw.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return null;
  return [r, g, b];
}

function formatHexRgb(r, g, b) {
  const clamp = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
  return `#${clamp(r)}${clamp(g)}${clamp(b)}`;
}

/**
 * Compute per-character colors for a smooth left-to-right light shimmer wave
 * sweeping across `text` from `baseColor` to `highlightColor`.
 */
export function computeTextShimmerColors(
  text,
  {
    now = 0,
    cycleMs = SHIMMER_CYCLE_MS,
    baseColor = "#7D7D76",
    highlightColor = "#F3F3EE",
    spread = 1.65,
    sweepPortion = 0.78,
  } = {},
) {
  const chars = Array.from(String(text || ""));
  if (chars.length === 0) return [];

  const baseRgb = parseHexRgb(baseColor);
  const highRgb = parseHexRgb(highlightColor);
  if (!baseRgb || !highRgb) {
    return chars.map((char) => ({ char, color: baseColor, intensity: 0 }));
  }

  const safeCycle = Number.isFinite(Number(cycleMs)) && Number(cycleMs) > 0 ? Number(cycleMs) : SHIMMER_CYCLE_MS;
  const safeNow = Number.isFinite(Number(now)) ? Number(now) : 0;
  const safeSpread = Number.isFinite(Number(spread)) && Number(spread) > 0 ? Number(spread) : 1.65;
  const safePortion =
    Number.isFinite(Number(sweepPortion)) && Number(sweepPortion) > 0 && Number(sweepPortion) <= 1
      ? Number(sweepPortion)
      : 0.78;

  const phase = (((safeNow % safeCycle) + safeCycle) % safeCycle) / safeCycle;
  if (phase >= safePortion) {
    const restHex = formatHexRgb(baseRgb[0], baseRgb[1], baseRgb[2]);
    return chars.map((char) => ({ char, color: restHex, intensity: 0 }));
  }

  const progress = phase / safePortion;
  const startPos = -safeSpread * 1.4;
  const endPos = (chars.length - 1) + safeSpread * 1.8;
  const center = startPos + (endPos - startPos) * progress;
  const denom = 2 * safeSpread * safeSpread;

  return chars.map((char, idx) => {
    const dist = idx - center;
    const rawIntensity = Math.exp(-(dist * dist) / denom);
    const intensity = rawIntensity < 0.01 ? 0 : rawIntensity;
    const color = formatHexRgb(
      baseRgb[0] + (highRgb[0] - baseRgb[0]) * intensity,
      baseRgb[1] + (highRgb[1] - baseRgb[1]) * intensity,
      baseRgb[2] + (highRgb[2] - baseRgb[2]) * intensity,
    );
    return { char, color, intensity };
  });
}

/**
 * Format elapsed working duration cleanly (e.g., "0s", "52s", "1m 12s", "1h 4m").
 */
export function formatWorkingElapsed(elapsedSec) {
  const secs = Number.isFinite(Number(elapsedSec)) ? Math.max(0, Math.floor(Number(elapsedSec))) : 0;
  if (secs < 60) return `${secs}s`;
  const mins = Math.floor(secs / 60);
  const remSec = secs % 60;
  if (mins < 60) {
    return remSec > 0 ? `${mins}m ${remSec}s` : `${mins}m`;
  }
  const hrs = Math.floor(mins / 60);
  const remMin = mins % 60;
  return remMin > 0 ? `${hrs}h ${remMin}m` : `${hrs}h`;
}

/**
 * Format an active running tool call into a crisp present-participle action label
 * (e.g., "Editing main.js", "Reading chat-logic.js", "Running command", "Searching")
 * plus an optional secondary detail snippet.
 */
export function formatRunningToolAction(call) {
  if (!call || typeof call !== "object") {
    return { action: "Working", detail: "" };
  }
  const toolName = String(call.toolName || "").trim();
  const lower = toolName.toLowerCase();
  const cat = call.category || classifyToolCategory(toolName);
  const summary = String(call.summary || "").trim();
  const fileBase = call.filePath ? basenameOf(call.filePath) : "";

  if (cat === "edit") {
    const target = fileBase || (summary.startsWith("Edited ") ? summary.slice(7).trim() : "");
    return { action: target ? `Editing ${target}` : "Editing file", detail: "" };
  }
  if (cat === "file") {
    if (lower === "ls" || lower === "list_dir") {
      return { action: "Listing files", detail: fileBase };
    }
    const target = fileBase || (summary.startsWith("Read ") ? summary.slice(5).trim() : "");
    return { action: target ? `Reading ${target}` : "Reading file", detail: "" };
  }
  if (cat === "terminal") {
    const cmdDetail = summary && summary !== "Ran command" && summary !== toolName ? summary : "";
    return { action: "Running command", detail: cmdDetail };
  }
  if (cat === "search") {
    if (lower === "search_web" || lower === "websearch" || lower === "webfetch") {
      const webDetail = summary.startsWith("Searched ") ? summary.slice(9).trim() : "";
      return { action: "Searching web", detail: webDetail };
    }
    const qDetail = summary.startsWith("Searched ") ? summary.slice(9).trim() : "";
    return { action: "Searching", detail: qDetail };
  }
  if (lower === "task" || lower === "agent" || lower === "invoke_subagent") {
    const subDetail = summary && summary !== toolName ? summary : "";
    return { action: "Running agent", detail: subDetail };
  }
  if (summary && summary !== toolName) {
    if (summary.startsWith("Edited ")) return { action: `Editing ${summary.slice(7).trim()}`, detail: "" };
    if (summary.startsWith("Read ")) return { action: `Reading ${summary.slice(5).trim()}`, detail: "" };
    if (summary.startsWith("Searched ")) return { action: "Searching", detail: summary.slice(9).trim() };
    return { action: summary.length > 32 ? `${summary.slice(0, 31)}…` : summary, detail: "" };
  }
  if (toolName) {
    return { action: `Running ${toolName}`, detail: "" };
  }
  return { action: "Working", detail: "" };
}

/**
 * Derive the live Antigravity-style working action label, optional detail, and elapsed
 * execution time while an agent is responding.
 */
export function describeWorkingActivity({
  agent,
  tab = null,
  groupedItems = [],
  sending = false,
  awaitingReply = false,
  startedAt = 0,
  now = Date.now(),
} = {}) {
  const isWorking = agent?.status === "working";
  const active = Boolean(sending || awaitingReply || isWorking);
  if (!active) return null;

  let action = sending ? "Sending" : "Working";
  let detail = "";

  // Inspect only items from the current active turn (after the latest user message)
  let foundCurrentTurnAction = false;
  for (let i = groupedItems.length - 1; i >= 0; i -= 1) {
    const it = groupedItems[i];
    if (!it) continue;
    if (it.kind === "user") break;

    if (it.kind === "tool_group" && Array.isArray(it.calls)) {
      let running = null;
      for (let c = it.calls.length - 1; c >= 0; c -= 1) {
        if (it.calls[c]?.status === "running") {
          running = it.calls[c];
          break;
        }
      }
      if (running) {
        const formatted = formatRunningToolAction(running);
        action = formatted.action;
        detail = formatted.detail;
        foundCurrentTurnAction = true;
        break;
      }
    }

    if (!foundCurrentTurnAction && i === groupedItems.length - 1) {
      if (it.kind === "thinking") {
        action = "Thinking";
        foundCurrentTurnAction = true;
      } else if (it.kind === "assistant" && String(it.markdown || "").trim().length > 0 && isWorking) {
        action = "Writing";
        foundCurrentTurnAction = true;
      }
    }
  }

  // Only consult agent.since / tab.working_since when the agent is actually in "working" state,
  // avoiding stale completion timestamps from a prior turn while a new message is being sent.
  const agentSince = isWorking ? Number(agent?.since || 0) : 0;
  const tabSince = isWorking ? Number(tab?.working_since || 0) : 0;
  const fallbackStarted = Number(startedAt || 0);
  const since =
    (Number.isFinite(agentSince) && agentSince > 0 ? agentSince : 0) ||
    (Number.isFinite(tabSince) && tabSince > 0 ? tabSince : 0) ||
    (Number.isFinite(fallbackStarted) && fallbackStarted > 0 ? fallbackStarted : 0);
  const elapsedSec = since > 0 && now >= since ? Math.floor((now - since) / 1000) : 0;
  const elapsedText = since > 0 ? formatWorkingElapsed(elapsedSec) : "";
  const shimmerText = action.length > 36 ? `${action.slice(0, 35)}…` : action;

  return {
    active: true,
    label: shimmerText,
    shimmerText,
    detail,
    elapsedSec,
    elapsedText,
  };
}

export function normalizeAttachedPaths(existing = [], incoming = [], maxFiles = 10) {
  const out = [];
  const seen = new Set();
  for (const raw of [...(Array.isArray(existing) ? existing : []), ...(Array.isArray(incoming) ? incoming : [])]) {
    const p = String(raw || "").trim();
    if (!p || seen.has(p)) continue;
    seen.add(p);
    out.push(p);
    if (out.length >= maxFiles) break;
  }
  return out;
}

export function removeAttachedPath(existing = [], targetPath) {
  return (Array.isArray(existing) ? existing : []).filter((p) => p !== targetPath);
}

export function formatMessageWithAttachments(text, attachedPaths = []) {
  const cleanText = String(text || "").trim();
  const files = Array.isArray(attachedPaths) ? attachedPaths.filter(Boolean) : [];
  if (files.length === 0) return cleanText;
  const refs = files.map((p) => (/\s/.test(p) ? `"${p}"` : p)).join(" ");
  return cleanText ? `${cleanText}\n${refs}` : refs;
}

/**
 * Parse clipboard file URIs from `text/uri-list` or `x-special/gnome-copied-files`
 * (e.g. "copy\nfile:///home/user/my%20doc.pdf\n") into local filesystem paths.
 */
export function parseClipboardFileUris(raw) {
  const out = [];
  const seen = new Set();
  for (const line of String(raw || "").split(/\r?\n/)) {
    const s = line.trim();
    if (!s || s.startsWith("#") || s === "copy" || s === "cut") continue;
    let filePath = "";
    if (/^file:\/\//i.test(s)) {
      const stripped = s.replace(/^file:\/\/(?:localhost)?/i, "");
      try {
        filePath = decodeURIComponent(stripped);
      } catch {
        filePath = stripped;
      }
    } else if (s.startsWith("/")) {
      filePath = s;
    }
    if (filePath && !seen.has(filePath)) {
      seen.add(filePath);
      out.push(filePath);
    }
  }
  return out;
}

const ANSI_ESCAPE_RE = /\x1b(?:\[[0-9;?]*[ -/]*[@-~]|\][^\x07\x1b]*(?:\x07|\x1b\\)|[@-Z\\-_])/g;

function stripAnsiLine(line) {
  return String(line || "").replace(ANSI_ESCAPE_RE, "").replace(/\r/g, "").trimEnd();
}

function trimBlankEdges(lines) {
  let start = 0;
  let end = lines.length;
  while (start < end && !lines[start].trim()) start += 1;
  while (end > start && !lines[end - 1].trim()) end -= 1;
  return lines.slice(start, end);
}

/**
 * Returns true if the message is a CLI slash command (e.g. "/help", "/status", "/model").
 */
export function isSlashCommandMessage(text) {
  return /^\/[a-zA-Z0-9_-]+(?:\s|$)/.test(String(text || "").trim());
}

/**
 * Diff terminal screen snapshots before and after running a slash command so Agent Chat
 * displays the exact local CLI output (and interactive TUI menus like /model, /resume, /status)
 * that never get written to the JSONL transcript file.
 */
export function extractSlashCommandTerminalOutput(beforeLines = [], afterLines = [], command = "") {
  const before = trimBlankEdges(
    (Array.isArray(beforeLines) ? beforeLines : String(beforeLines || "").split("\n")).map(stripAnsiLine),
  );
  const after = trimBlankEdges(
    (Array.isArray(afterLines) ? afterLines : String(afterLines || "").split("\n")).map(stripAnsiLine),
  );

  if (after.length === 0) {
    return { output: "", lineCount: 0, isInteractiveMenu: false, menuOptions: [] };
  }

  // Strip common unchanged prefix lines between before & after snapshots
  let prefix = 0;
  const maxPrefix = Math.min(before.length, after.length);
  while (prefix < maxPrefix && before[prefix] === after[prefix]) {
    prefix += 1;
  }

  // If the entire screen was replaced (e.g., TUI modal/overlay or /clear), keep all after lines;
  // otherwise keep the newly appended/changed suffix.
  let diffLines = prefix > 0 && prefix < after.length ? after.slice(prefix) : after.slice();

  // Also check if an anchor from the end of `before` shifted upward due to scrolling
  if (prefix === 0 && before.length >= 3) {
    const tailAnchor = before[before.length - 1];
    const tailAnchor2 = before[before.length - 2];
    for (let i = after.length - 1; i >= 1; i -= 1) {
      if (after[i] === tailAnchor && after[i - 1] === tailAnchor2 && i < after.length - 1) {
        diffLines = after.slice(i + 1);
        break;
      }
    }
  }

  diffLines = trimBlankEdges(diffLines);

  // Strip redundant echoed command line at very top if followed by actual output
  const cmdTrim = String(command || "").trim();
  if (cmdTrim && diffLines.length > 1) {
    const firstClean = diffLines[0].replace(/^[❯›>$]\s*/, "").trim();
    if (firstClean === cmdTrim) {
      diffLines = trimBlankEdges(diffLines.slice(1));
    }
  }

  // Drop bare trailing input prompt chrome if there is real content above it
  while (
    diffLines.length > 1 &&
    (/^[❯›>$]\s*$/.test(diffLines[diffLines.length - 1].trim()) ||
      /^[─━═\-]{6,}$/.test(diffLines[diffLines.length - 1].trim()))
  ) {
    diffLines.pop();
  }
  diffLines = trimBlankEdges(diffLines);

  // Detect interactive TUI menu options (cursor ❯/› or numbered list + Esc/Enter hint)
  const menuOptions = [];
  let selectedIdx = -1;
  let hasNavHint = false;
  for (const line of diffLines) {
    const trimmed = line.trim();
    if (/(?:esc(?:ape)?\s+to\s+(?:cancel|close|exit)|enter\s+to\s+(?:select|confirm)|↑\/↓|use\s+arrow)/i.test(trimmed)) {
      hasNavHint = true;
      continue;
    }
    const numMatch = /^([❯›>*•]?)\s*(\d+)[.)]\s+(.+)$/.exec(trimmed);
    if (numMatch) {
      const selected = Boolean(numMatch[1] && /[❯›>*]/.test(numMatch[1]));
      const idx = menuOptions.length;
      if (selected) selectedIdx = idx;
      menuOptions.push({
        index: Number(numMatch[2]),
        label: numMatch[3].trim(),
        selected,
      });
      continue;
    }
    const cursorMatch = /^([❯›])\s+(.+)$/.exec(trimmed);
    if (cursorMatch && cursorMatch[2].trim() !== cmdTrim) {
      selectedIdx = menuOptions.length;
      menuOptions.push({
        index: menuOptions.length + 1,
        label: cursorMatch[2].trim(),
        selected: true,
      });
    }
  }

  const isInteractiveMenu = hasNavHint || (menuOptions.length >= 2 && selectedIdx >= 0);
  if (isInteractiveMenu && menuOptions.length > 0) {
    const baseSelected = selectedIdx >= 0 ? selectedIdx : 0;
    for (let i = 0; i < menuOptions.length; i += 1) {
      const delta = i - baseSelected;
      const navKeys = [];
      for (let step = 0; step < Math.abs(delta); step += 1) {
        navKeys.push(delta > 0 ? "Down" : "Up");
      }
      navKeys.push("Enter");
      menuOptions[i].submitKeys = navKeys;
    }
  }

  const MAX_LINES = 48;
  const capped = diffLines.length > MAX_LINES
    ? [...diffLines.slice(0, MAX_LINES - 1), `… (${diffLines.length - (MAX_LINES - 1)} more lines — open Terminal for full output)`]
    : diffLines;

  return {
    output: capped.join("\n"),
    lineCount: capped.length,
    isInteractiveMenu,
    menuOptions: isInteractiveMenu ? menuOptions.slice(0, 8) : [],
  };
}

export const AGENT_MODEL_PRESETS = Object.freeze({
  claude: [
    { id: "sonnet", label: "Claude Sonnet", desc: "Balanced speed & coding quality", section: "Recommended" },
    { id: "opus", label: "Claude Opus", desc: "Deepest reasoning for complex tasks", section: "Recommended" },
    { id: "haiku", label: "Claude Haiku", desc: "Fast & lightweight responses", section: "Recommended" },
    { id: "default", label: "Default", desc: "Use Claude Code configured default", section: "Recommended" },
  ],
  agy: [
    { id: "gemini-4-neon-medium", label: "Gemini 4 Neon (Medium)", desc: "Balanced reasoning & speed", section: "Recommended" },
    { id: "gemini-4-neon-high", label: "Gemini 4 Neon (High)", desc: "Deep reasoning & architecture", section: "Recommended" },
    { id: "gemini-4-neon-low", label: "Gemini 4 Neon (Low)", desc: "Fast iteration & quick edits", section: "Recommended" },
    { id: "claude-sonnet-4-6", label: "Claude Sonnet 4.6", desc: "Anthropic Sonnet via Antigravity", section: "Recommended" },
    { id: "claude-opus-4-6", label: "Claude Opus 4.6", desc: "Anthropic Opus via Antigravity", section: "Recommended" },
  ],
  codex: [
    { id: "gpt-5.4", label: "GPT-5.4", desc: "Balanced flagship coding model", section: "Recommended" },
    { id: "gpt-5.3-codex", label: "GPT-5.3 Codex", desc: "Agentic coding specialist", section: "Recommended" },
    { id: "gpt-5.4-mini", label: "GPT-5.4 Mini", desc: "Fast, lightweight coding turns", section: "Recommended" },
    { id: "o4-mini", label: "o4-mini", desc: "Compact reasoning model", section: "More models" },
  ],
  opencode: [
    { id: "default", label: "Default", desc: "OpenCode configured default model", section: "Recommended" },
  ],
  gemini: [
    { id: "gemini-2.5-pro", label: "Gemini 2.5 Pro", desc: "Deep reasoning & complex coding", section: "Recommended" },
    { id: "gemini-2.5-flash", label: "Gemini 2.5 Flash", desc: "Fast everyday coding & edits", section: "Recommended" },
    { id: "gemini-2.5-flash-lite", label: "Gemini 2.5 Flash Lite", desc: "Lightweight quick tasks", section: "More models" },
  ],
  pi: [
    { id: "default", label: "Default", desc: "Pi configured default model", section: "Recommended" },
  ],
  other: [
    { id: "default", label: "Default", desc: "Agent default model" },
  ],
});

/**
 * Return quick-select model presets for the active agent kind.
 */
export function getModelPresetsForAgent(kind) {
  return AGENT_MODEL_PRESETS[kind] || AGENT_MODEL_PRESETS.other;
}

/**
 * Compute live session usage telemetry for the Usage popover card.
 */
export function summarizeSessionUsage(parserState = null, groupedItems = []) {
  const usage = parserState?.usage || {};
  const inputTokens = Number(usage.inputTokens) || 0;
  const outputTokens = Number(usage.outputTokens) || 0;
  const totalTokens = inputTokens + outputTokens;
  const model = String(usage.model || "").trim() || "Default";
  const items = Array.isArray(groupedItems) ? groupedItems : [];
  let userTurns = 0;
  let assistantTurns = 0;
  let toolCalls = 0;
  for (const item of items) {
    if (!item) continue;
    if (item.kind === "user") userTurns += 1;
    else if (item.kind === "assistant") assistantTurns += 1;
    else if (item.kind === "tool_group") toolCalls += Array.isArray(item.calls) ? item.calls.length : 0;
  }
  return {
    model,
    inputTokens,
    outputTokens,
    totalTokens,
    userTurns,
    assistantTurns,
    toolCalls,
  };
}

function extractPastedAttrId(attrText) {
  const m = /(?:^|\s)id\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/i.exec(String(attrText || ""));
  return m ? (m[1] ?? m[2] ?? m[3] ?? "").trim() : "";
}

function findFirstClosingAfter(list, minStart) {
  if (!Array.isArray(list) || list.length === 0) return null;
  let lo = 0;
  let hi = list.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (list[mid].start < minStart) lo = mid + 1;
    else hi = mid;
  }
  return lo < list.length ? list[lo] : null;
}

/**
 * Unwrap CLI/Claude Code `<pasted_content id="...">...</pasted_content>` wrapper tags
 * while preserving tags inside Markdown fenced code blocks or inline backtick spans.
 */
export function unwrapPastedContentTags(rawText) {
  const input = String(rawText ?? "");
  if (!input) return "";
  const fastCheck = input.toLowerCase();
  if (!fastCheck.includes("<pasted_content") && !fastCheck.includes("<pasted-content")) {
    return input;
  }

  // Single linear pass to index closing tags so unclosed/mismatched tags remain O(n log n).
  const allCloses = new Map();
  const noIdCloses = new Map();
  const closesByTagAndId = new Map();
  let scanIdx = 0;
  while (scanIdx < input.length) {
    const start = input.indexOf("</", scanIdx);
    if (start === -1) break;
    const prefix = input.slice(start + 2, start + 17).toLowerCase();
    let tagName = "";
    if (prefix.startsWith("pasted_content")) tagName = "pasted_content";
    else if (prefix.startsWith("pasted-content")) tagName = "pasted-content";
    if (!tagName) {
      scanIdx = start + 2;
      continue;
    }
    const afterNameIdx = start + 2 + tagName.length;
    const delim = input[afterNameIdx];
    if (delim !== ">" && delim !== " " && delim !== "\t") {
      scanIdx = afterNameIdx;
      continue;
    }
    const end = input.indexOf(">", afterNameIdx);
    if (end === -1) break;
    const innerClose = input.slice(afterNameIdx, end);
    if (innerClose.includes("<") || innerClose.includes("\n") || innerClose.includes("\r")) {
      scanIdx = start + 2;
      continue;
    }
    const id = extractPastedAttrId(innerClose);
    const entry = { tagName, start, end, id };
    if (!allCloses.has(tagName)) allCloses.set(tagName, []);
    allCloses.get(tagName).push(entry);
    if (id) {
      const key = `${tagName}:${id}`;
      if (!closesByTagAndId.has(key)) closesByTagAndId.set(key, []);
      closesByTagAndId.get(key).push(entry);
    } else {
      if (!noIdCloses.has(tagName)) noIdCloses.set(tagName, []);
      noIdCloses.get(tagName).push(entry);
    }
    scanIdx = end + 1;
  }

  let out = "";
  let pos = 0;
  let inFence = false;
  let fenceChar = "";
  let fenceLen = 0;
  let inlineTicks = 0;
  let atLineStart = true;

  while (pos < input.length) {
    if (atLineStart) {
      let ls = pos;
      while (ls < input.length && (input[ls] === " " || input[ls] === "\t")) ls += 1;
      const ch = input[ls];
      if (ch === "`" || ch === "~") {
        let runLen = 0;
        while (ls + runLen < input.length && input[ls + runLen] === ch) runLen += 1;
        if (runLen >= 3) {
          const nl = input.indexOf("\n", ls + runLen);
          const lineEnd = nl === -1 ? input.length : nl + 1;
          const restOfLine = input.slice(ls + runLen, nl === -1 ? input.length : nl).replace(/\r$/, "");
          if (!inFence && (ch !== "`" || !restOfLine.includes("`"))) {
            inFence = true;
            fenceChar = ch;
            fenceLen = runLen;
            inlineTicks = 0;
            out += input.slice(pos, lineEnd);
            pos = lineEnd;
            atLineStart = true;
            continue;
          }
          if (inFence && ch === fenceChar && runLen >= fenceLen && /^[ \t]*$/.test(restOfLine)) {
            inFence = false;
            fenceChar = "";
            fenceLen = 0;
            out += input.slice(pos, lineEnd);
            pos = lineEnd;
            atLineStart = true;
            continue;
          }
        }
      }
      if (inFence) {
        const nl = input.indexOf("\n", pos);
        const lineEnd = nl === -1 ? input.length : nl + 1;
        out += input.slice(pos, lineEnd);
        pos = lineEnd;
        atLineStart = true;
        continue;
      }
    }

    const ch = input[pos];
    if (ch === "\n") {
      inlineTicks = 0;
      atLineStart = true;
      out += "\n";
      pos += 1;
      continue;
    }
    if (ch === "\r") {
      if (input[pos + 1] === "\n") {
        inlineTicks = 0;
        atLineStart = true;
        out += "\r\n";
        pos += 2;
      } else {
        atLineStart = false;
        out += "\r";
        pos += 1;
      }
      continue;
    }

    if (ch === "`") {
      let ticks = 0;
      while (pos + ticks < input.length && input[pos + ticks] === "`") ticks += 1;
      if (inlineTicks === 0) inlineTicks = ticks;
      else if (ticks === inlineTicks) inlineTicks = 0;
      atLineStart = false;
      out += input.slice(pos, pos + ticks);
      pos += ticks;
      continue;
    }

    if (inlineTicks === 0 && ch === "<") {
      const openSlice = input.slice(pos + 1, pos + 16).toLowerCase();
      let tagName = "";
      if (openSlice.startsWith("pasted_content")) tagName = "pasted_content";
      else if (openSlice.startsWith("pasted-content")) tagName = "pasted-content";

      if (tagName) {
        const afterNameIdx = pos + 1 + tagName.length;
        const delim = input[afterNameIdx];
        if (delim === ">" || delim === " " || delim === "\t") {
          const tagEnd = input.indexOf(">", afterNameIdx);
          if (tagEnd !== -1) {
            const attrText = input.slice(afterNameIdx, tagEnd);
            if (!attrText.includes("<") && !attrText.includes("\n") && !attrText.includes("\r")) {
              const openId = extractPastedAttrId(attrText);
              const matchedClose = openId
                ? findFirstClosingAfter(closesByTagAndId.get(`${tagName}:${openId}`), tagEnd + 1)
                  || findFirstClosingAfter(noIdCloses.get(tagName), tagEnd + 1)
                : findFirstClosingAfter(allCloses.get(tagName), tagEnd + 1);

              if (matchedClose) {
                let inner = input.slice(tagEnd + 1, matchedClose.start);
                inner = inner.replace(/^\r?\n/, "").replace(/\r?\n$/, "");
                out += inner;
                pos = matchedClose.end + 1;
                atLineStart = pos > 0 && input[pos - 1] === "\n";
                continue;
              }
            }
          }
        }
      }
    }

    atLineStart = false;
    let nextPos = input.length;
    const a = input.indexOf("\n", pos + 1);
    if (a !== -1 && a < nextPos) nextPos = a;
    const r = input.indexOf("\r", pos + 1);
    if (r !== -1 && r < nextPos) nextPos = r;
    const b = input.indexOf("`", pos + 1);
    if (b !== -1 && b < nextPos) nextPos = b;
    const lt = input.indexOf("<", pos + 1);
    if (lt !== -1 && lt < nextPos) nextPos = lt;
    out += input.slice(pos, nextPos);
    pos = nextPos;
  }

  return out;
}

/**
 * Extract the first human-readable prompt title from the head of a JSONL transcript.
 */
export function extractFirstPromptFromTranscriptHead(rawHead, maxChars = 72) {
  const lines = String(rawHead || "").split(/\r?\n/);
  for (const line of lines) {
    const s = line.trim();
    if (!s || s[0] !== "{") continue;
    try {
      const obj = JSON.parse(s);
      // Claude Code user entry (skip synthetic meta/compaction/notification envelopes)
      if (obj.type === "user" && obj.message && !obj.isMeta && !obj.isCompactSummary && !obj.isVisibleInTranscriptOnly) {
        const content = obj.message.content;
        const rawText = typeof content === "string"
          ? content
          : Array.isArray(content)
            ? content.map((b) => (typeof b === "string" ? b : b?.text || "")).join(" ")
            : "";
        const text = unwrapPastedContentTags(rawText);
        if (/^\s*<(?:task-notification|teammate-message|local-command-caveat|command-name|local-command-stdout)\b/i.test(text)) {
          continue;
        }
        const cleaned = text.replace(/\s+/g, " ").trim();
        if (cleaned) {
          return cleaned.length > maxChars ? `${cleaned.slice(0, maxChars - 1)}…` : cleaned;
        }
      }
      // Antigravity CLI transcript entry
      const parts = obj.parts || obj.content?.parts || obj.message?.parts;
      if (Array.isArray(parts)) {
        for (const p of parts) {
          const txt = typeof p?.text === "string" ? p.text : "";
          const m = /<USER_REQUEST>\s*([\s\S]*?)\s*<\/USER_REQUEST>/i.exec(txt);
          if (m && m[1]) {
            const cleaned = unwrapPastedContentTags(m[1]).replace(/\s+/g, " ").trim();
            if (cleaned) {
              return cleaned.length > maxChars ? `${cleaned.slice(0, maxChars - 1)}…` : cleaned;
            }
          }
        }
      }
    } catch {
      // skip truncated line at head boundary
    }
  }
  return "";
}

/**
 * Format a compact relative age label (e.g. "2m ago", "3h ago", "2d ago").
 */
export function formatRelativeAge(mtimeMs, now = Date.now()) {
  const ms = Number(mtimeMs) || 0;
  if (ms <= 0 || now < ms) return "";
  const sec = Math.floor((now - ms) / 1000);
  if (sec < 60) return "just now";
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const days = Math.floor(hr / 24);
  return `${days}d ago`;
}

/**
 * Parse live `agy models` stdout (handling carriage-return spinner frames cleanly).
 * Returns [{ id, label, desc }].
 */
export function parseAgyModelsOutput(raw) {
  const text = String(raw || "").replace(ANSI_ESCAPE_RE, "");
  const out = [];
  const seen = new Set();
  for (const rawLine of text.split("\n")) {
    // Take only text after the last carriage return on the line (strips spinner frames)
    const afterCr = rawLine.includes("\r") ? rawLine.slice(rawLine.lastIndexOf("\r") + 1) : rawLine;
    const line = afterCr.trim();
    if (!line || /^fetching\b/i.test(line) || /^available\b/i.test(line)) continue;
    const m = /^([a-zA-Z0-9._:-]+)(?:\t+|\s{2,})(.+)$/.exec(line);
    if (!m) continue;
    const id = m[1].trim();
    const label = m[2].trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push({ id, label, desc: id });
  }
  return out;
}

/**
 * Parse live `agy usage` stdout into structured quota bars.
 * Returns [{ group, window, remainingPct, resetAt }].
 */
export function parseAgyUsageOutput(raw) {
  const text = String(raw || "").replace(ANSI_ESCAPE_RE, "");
  const out = [];
  for (const rawLine of text.split("\n")) {
    const afterCr = rawLine.includes("\r") ? rawLine.slice(rawLine.lastIndexOf("\r") + 1) : rawLine;
    const line = afterCr.trim();
    if (!line || /^fetching\b/i.test(line) || /^quota:?$/i.test(line)) continue;
    const m = /^(.+?)(?:\t+|\s{2,})(.+?)(?:\t+|\s{2,})(\d+)%(?:(?:\t+|\s{2,})(.+))?$/.exec(line);
    if (!m) continue;
    const group = m[1].trim();
    const windowLabel = m[2].trim();
    const remainingPct = Math.max(0, Math.min(100, Number(m[3]) || 0));
    const rawReset = (m[4] || "").trim();
    const resetAt = rawReset && !rawReset.startsWith("1969-") && !rawReset.startsWith("1970-01-01")
      ? rawReset
      : "";
    out.push({ group, window: windowLabel, remainingPct, resetAt });
  }
  return out;
}

/**
 * Format an ISO timestamp or human reset string into a compact relative/readable reset label.
 */
export function formatQuotaResetLabel(rawReset, nowMs = Date.now()) {
  const clean = String(rawReset || "")
    .replace(ANSI_ESCAPE_RE, "")
    .trim()
    .replace(/^resets?\s*(?:in\s+)?/i, "")
    .replace(/^[·•\-–—\s]+/, "")
    .trim();
  if (!clean) return "";
  if (clean.startsWith("1969-") || clean.startsWith("1970-01-01")) return "";

  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(clean)) {
    const targetMs = Date.parse(clean);
    if (!Number.isFinite(targetMs)) return clean;
    const diffMs = targetMs - Number(nowMs || Date.now());
    if (diffMs <= 60_000) return "soon";
    const totalMins = Math.round(diffMs / 60_000);
    const days = Math.floor(totalMins / (60 * 24));
    const hours = Math.floor((totalMins % (60 * 24)) / 60);
    const mins = totalMins % 60;
    if (days > 0) return hours > 0 ? `in ${days}d ${hours}h` : `in ${days}d`;
    if (hours > 0) return mins > 0 ? `in ${hours}h ${mins}m` : `in ${hours}h`;
    return `in ${mins}m`;
  }
  return clean;
}

function normalizeAgyWindowLabel(windowKey, bucketName) {
  const key = String(windowKey || "").trim().toLowerCase();
  if (key === "5h" || /five\s*hour|5\s*-?\s*hour/i.test(String(bucketName || ""))) return "5-hour limit";
  if (key === "weekly" || /weekly/i.test(String(bucketName || ""))) return "Weekly limit";
  const cleaned = String(bucketName || "")
    .replace(/\bremaining\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned || "Quota";
}

function extractAgyGroupModelsHint(desc) {
  const text = String(desc || "").trim();
  if (!text) return "";
  const m = /models\s+within\s+this\s+group:\s*(.+)$/i.exec(text);
  return (m ? m[1] : text).trim();
}

/**
 * Parse `agy usage --json` (or fallback plain-text `agy usage`) into the unified quota schema.
 */
export function parseAgyUsageJson(raw, nowMs = Date.now()) {
  const text = String(raw || "").trim();
  const base = {
    provider: "agy",
    providerLabel: "Antigravity",
    planLabel: "Subscription",
    isApiBilling: false,
    note: "",
    buckets: [],
  };
  if (!text) return base;

  const jsonStart = text.indexOf("{");
  if (jsonStart !== -1) {
    try {
      const parsed = JSON.parse(text.slice(jsonStart));
      const groups = parsed?.command?.data?.groups;
      if (Array.isArray(groups) && groups.length > 0) {
        const buckets = [];
        for (const grp of groups) {
          const groupName = String(grp?.name || "").trim();
          const groupHint = extractAgyGroupModelsHint(grp?.description || "");
          for (const b of Array.isArray(grp?.buckets) ? grp.buckets : []) {
            const rawFrac = Number(b?.remaining_fraction);
            if (!Number.isFinite(rawFrac)) continue;
            const remainingPct = Math.max(0, Math.min(100, Math.round(rawFrac * 100)));
            const usedPct = Math.max(0, Math.min(100, 100 - remainingPct));
            buckets.push({
              id: String(b?.id || `${groupName}:${b?.window || b?.name || buckets.length}`),
              group: groupName,
              groupHint,
              label: normalizeAgyWindowLabel(b?.window, b?.name),
              usedPct,
              remainingPct,
              resetLabel: formatQuotaResetLabel(b?.reset_time || "", nowMs),
              spentText: "",
            });
          }
        }
        if (buckets.length > 0) {
          return { ...base, buckets };
        }
      }
    } catch {
      // fall through to plain-text parser
    }
  }

  const plainRows = parseAgyUsageOutput(text);
  if (plainRows.length > 0) {
    return {
      ...base,
      buckets: plainRows.map((r, idx) => ({
        id: `agy-${idx}-${r.group}-${r.window}`,
        group: r.group,
        groupHint: "",
        label: normalizeAgyWindowLabel("", r.window),
        usedPct: Math.max(0, Math.min(100, 100 - r.remainingPct)),
        remainingPct: r.remainingPct,
        resetLabel: formatQuotaResetLabel(r.resetAt, nowMs),
        spentText: "",
      })),
    };
  }
  return base;
}

const CLAUDE_QUOTA_STOP_RE = /^what(?:'s| is)\s+contributing\s+to\s+your\s+usage/i;
const TUI_BOX_EDGE_RE = /^[│┃║┌┐└┘├┤┬┴┼╭╮╰╯─━═\s]+|[│┃║┌┐└┘├┤┬┴┼╭╮╰╯─━═\s]+$/g;
const CLAUDE_NON_HEADER_LINE_RE = /^(?:resets?\b|esc\b|tab\b|enter\b|settings?:|status\b|config\b|loading\b|fetching\b|you are\b|press\b|ctrl\+|tip:|note:|error:|warning:|extra usage not enabled|\/\w+)/i;
const QUOTA_BAR_PCT_RE = /(?:^|[\s█▓▒░▌▐▀▄▉▊▋▍▎▏━─╸╺■□▪▫▬=])(\d{1,3})%\s*(used|consumed|spent|remaining|left)\b(.*)$/i;

function stripTuiBoxBorders(rawLine) {
  const afterCr = rawLine.includes("\r") ? rawLine.slice(rawLine.lastIndexOf("\r") + 1) : rawLine;
  return afterCr.replace(TUI_BOX_EDGE_RE, "").trim();
}

function looksLikeQuotaHeaderLine(line) {
  if (!line || line.length < 3 || line.length > 72) return false;
  if (/%/.test(line) || /\$\d/.test(line)) return false;
  if (CLAUDE_NON_HEADER_LINE_RE.test(line)) return false;
  if (/^[█▓▒░▌▐▀▄▉▊▋▍▎▏━─╸╺■□▪▫▬=.:\-•·]+$/.test(line)) return false;
  return /[a-zA-Z]/.test(line);
}

/**
 * Parse Claude Code `/usage` output (both single-line `claude -p "/usage"` and interactive
 * bordered/unbordered multi-line TUI `/usage` panel with `███░░░` bars) into the unified quota schema.
 * Dynamically captures any model-specific quota tier (e.g. Fable, Sonnet, Opus, Extra usage).
 */
export function parseClaudeUsageOutput(raw, nowMs = Date.now()) {
  const clean = String(raw || "").replace(ANSI_ESCAPE_RE, "");
  const lines = clean.split("\n").map(stripTuiBoxBorders);

  const buckets = [];
  const seenLabels = new Set();
  let planLabel = "";
  let hasApiCostCue = false;

  const pushBucket = (label, usedPct, resetRaw = "", spentText = "") => {
    const normLabel = String(label || "").replace(/[:·]+$/, "").trim();
    if (!normLabel) return;
    const key = normLabel.toLowerCase();
    if (seenLabels.has(key)) return;
    seenLabels.add(key);
    const clampedUsed = Math.max(0, Math.min(100, Math.round(Number(usedPct) || 0)));
    buckets.push({
      id: `claude-${buckets.length}-${key.replace(/[^a-z0-9]+/g, "-")}`,
      group: "",
      groupHint: "",
      label: normLabel,
      usedPct: clampedUsed,
      remainingPct: Math.max(0, 100 - clampedUsed),
      resetLabel: formatQuotaResetLabel(resetRaw, nowMs),
      spentText: String(spentText || "").trim(),
    });
  };

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (!line) continue;
    if (CLAUDE_QUOTA_STOP_RE.test(line)) break;

    if (/^estimated\s+cost:/i.test(line) || /^total\s+duration\s*\(api\):/i.test(line)) {
      hasApiCostCue = true;
    }
    const planMatch = /\bclaude\s+(max|pro|ultra|team|enterprise)\b/i.exec(line);
    if (planMatch && !planLabel) {
      planLabel = planMatch[1][0].toUpperCase() + planMatch[1].slice(1).toLowerCase();
    }

    // Format 1a: Single-line "<Label>: 23% used [· resets ...]" or "<Label>: 77% remaining [· resets ...]"
    const singlePct = /^([^:]{2,64}):\s*(?:[█▓▒░▌▐▀▄▉▊▋▍▎▏━─╸╺■□▪▫▬=.\-]+\s*)?(\d{1,3})%\s*(used|consumed|spent|remaining|left)\b(.*)$/i.exec(line);
    if (singlePct) {
      const label = singlePct[1].trim();
      const pct = Number(singlePct[2]);
      const dir = singlePct[3].toLowerCase();
      const tail = singlePct[4] || "";
      const resetMatch = /resets?\s+(.+)$/i.exec(tail);
      const usedPct = dir === "remaining" || dir === "left" ? 100 - pct : pct;
      pushBucket(label, usedPct, resetMatch ? resetMatch[1] : "");
      continue;
    }

    // Format 1b: Single-line spend quota "Extra usage: $4.20 / $50.00 spent [· resets Jan 1]"
    const singleSpend = /^([^:]{2,64}):\s*\$(\d+(?:\.\d+)?)\s*\/\s*\$(\d+(?:\.\d+)?)(.*)$/i.exec(line);
    if (singleSpend) {
      const label = singleSpend[1].trim();
      const spent = Number(singleSpend[2]);
      const limit = Number(singleSpend[3]);
      const tail = singleSpend[4] || "";
      const resetMatch = /resets?\s+(.+)$/i.exec(tail);
      const usedPct = limit > 0 ? Math.min(100, (spent / limit) * 100) : 0;
      pushBucket(label, usedPct, resetMatch ? resetMatch[1] : "", `$${singleSpend[2]} / $${singleSpend[3]}`);
      continue;
    }

    // Format 2: Multi-line interactive TUI `/usage` block (with or without `│` borders):
    //   Current week (Fable)
    //   ██░░░░░░░░░░░░░░░░░░ 12% used
    //   Resets Dec 22, 10am (America/Bogota)
    if (looksLikeQuotaHeaderLine(line)) {
      let pctFound = null;
      let spentText = "";
      let resetRaw = "";
      let consumed = 0;
      for (let j = i + 1; j <= Math.min(lines.length - 1, i + 3); j += 1) {
        const sub = lines[j];
        if (!sub) continue;
        if (pctFound === null) {
          const barPct = QUOTA_BAR_PCT_RE.exec(sub);
          if (barPct) {
            const pVal = Number(barPct[1]);
            const dir = barPct[2].toLowerCase();
            pctFound = dir === "remaining" || dir === "left" ? 100 - pVal : pVal;
            const inlineReset = /resets?\s+(.+)$/i.exec(barPct[3] || "");
            if (inlineReset) resetRaw = inlineReset[1];
            consumed = j - i;
            continue;
          }
          const spendBar = /\$(\d+(?:\.\d+)?)\s*\/\s*\$(\d+(?:\.\d+)?)(.*)$/i.exec(sub);
          if (spendBar) {
            const spent = Number(spendBar[1]);
            const limit = Number(spendBar[2]);
            pctFound = limit > 0 ? Math.min(100, (spent / limit) * 100) : 0;
            spentText = `$${spendBar[1]} / $${spendBar[2]}`;
            const inlineReset = /resets?\s+(.+)$/i.exec(spendBar[3] || "");
            if (inlineReset) resetRaw = inlineReset[1];
            consumed = j - i;
            continue;
          }
          // Stop if the immediate next non-empty line is neither a bar nor a spend line
          break;
        }
        const resetLine = /^resets?\s+(.+)$/i.exec(sub);
        if (resetLine && !resetRaw) {
          resetRaw = resetLine[1];
          consumed = j - i;
        } else {
          break;
        }
      }
      if (pctFound !== null) {
        pushBucket(line, pctFound, resetRaw, spentText);
        i += consumed;
      }
    }
  }

  const isApiBilling = buckets.length === 0 && hasApiCostCue;
  return {
    provider: "claude",
    providerLabel: "Claude",
    planLabel: planLabel || (isApiBilling ? "API" : "Subscription"),
    isApiBilling,
    note: isApiBilling ? "API pay-as-you-go billing — no fixed subscription quota limits." : "",
    buckets,
  };
}

/**
 * Parse Codex `/status` quota blocks (5-hour window, weekly limit, plan tier) into the unified quota schema.
 */
export function parseCodexUsageOutput(raw, nowMs = Date.now()) {
  const clean = String(raw || "").replace(ANSI_ESCAPE_RE, "");
  const lines = clean.split("\n").map(stripTuiBoxBorders);
  let planLabel = "";
  const buckets = [];
  const seen = new Set();

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (!line) continue;
    const planM = /\bplan:\s*([a-zA-Z0-9 +_-]+)/i.exec(line);
    if (planM && !planLabel) planLabel = planM[1].replace(/[)\]]+$/, "").trim();

    const headerM = /^(?:[^a-zA-Z0-9]*)((?:5|five)[- ]?hour\s*(?:window|limit)|weekly\s*(?:window|limit))(?:\s*:)?\s*(.*)$/i.exec(line);
    if (!headerM) continue;
    const label = /weekly/i.test(headerM[1]) ? "Weekly limit" : "5-hour window";
    if (seen.has(label)) continue;
    let usedPct = null;
    let resetRaw = "";

    const scanText = [headerM[2] || "", lines[i + 1] || "", lines[i + 2] || ""].join("\n");
    const remM = /remaining:\s*(\d{1,3})%/i.exec(scanText) || /(\d{1,3})%\s*(?:remaining|left)\b/i.exec(scanText);
    const usedM = /(?:consumed|used):\s*(\d{1,3})%/i.exec(scanText) || /(\d{1,3})%\s*(?:used|consumed)\b/i.exec(scanText);
    if (remM) usedPct = Math.max(0, Math.min(100, 100 - Number(remM[1])));
    else if (usedM) usedPct = Math.max(0, Math.min(100, Number(usedM[1])));

    const resetM = /resets?\s+(?:in\s+)?([^\r\n]+)/i.exec(scanText);
    if (resetM) resetRaw = resetM[1].trim();

    if (usedPct !== null) {
      seen.add(label);
      buckets.push({
        id: `codex-${buckets.length}-${label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
        group: "",
        groupHint: "",
        label,
        usedPct,
        remainingPct: Math.max(0, 100 - usedPct),
        resetLabel: formatQuotaResetLabel(resetRaw, nowMs),
        spentText: "",
      });
    }
  }

  return {
    provider: "codex",
    providerLabel: "Codex",
    planLabel: planLabel || "Subscription",
    isApiBilling: false,
    note: "",
    buckets,
  };
}

/**
 * Unified provider-agnostic quota parser that adapts transparently to Claude, Antigravity,
 * Codex, Gemini, and generic agents.
 */
export function parseProviderQuotaOutput(providerKind, raw, nowMs = Date.now()) {
  const kind = String(providerKind || "generic").toLowerCase();
  if (kind === "agy") return parseAgyUsageJson(raw, nowMs);
  if (kind === "claude") return parseClaudeUsageOutput(raw, nowMs);
  if (kind === "codex") {
    const codex = parseCodexUsageOutput(raw, nowMs);
    if (codex.buckets.length > 0) return codex;
    const fallback = parseClaudeUsageOutput(raw, nowMs);
    return { ...fallback, provider: "codex", providerLabel: "Codex", planLabel: codex.planLabel };
  }
  const generic = parseClaudeUsageOutput(raw, nowMs);
  const labelMap = { gemini: "Gemini", opencode: "OpenCode", generic: "Agent" };
  return {
    ...generic,
    provider: kind,
    providerLabel: labelMap[kind] || "Agent",
    planLabel: generic.buckets.length > 0 ? generic.planLabel : "",
  };
}

/**
 * Compute peak utilization severity across quota buckets for icon & progress bar tinting.
 */
export function computeQuotaSeverity(buckets) {
  if (!Array.isArray(buckets) || buckets.length === 0) {
    return { maxUsedPct: null, tone: "normal" };
  }
  let maxUsed = 0;
  for (const b of buckets) {
    const pct = Math.max(0, Math.min(100, Math.round(Number(b?.usedPct) || 0)));
    if (pct > maxUsed) maxUsed = pct;
  }
  const tone = maxUsed >= 85 ? "critical" : maxUsed >= 65 ? "warn" : "normal";
  return { maxUsedPct: maxUsed, tone };
}

/**
 * Condense verbose provider quota labels into compact tokens (`5h`, `7d`, `Fable`, etc.).
 */
export function formatQuotaBucketShortLabel(label, id = "") {
  const raw = String(label || "").trim();
  const lower = raw.toLowerCase();
  const lowerId = String(id || "").toLowerCase();
  const parenMatch = raw.match(/\(([^)]+)\)/);
  if (parenMatch) {
    const inner = parenMatch[1].trim();
    if (/^all\s+models?$/i.test(inner)) return "7d";
    if (inner.length <= 14) return inner;
  }
  if (/current\s+session|five\s*hour|\b5h\b|session/i.test(lower) || /\b5h\b|session/.test(lowerId)) {
    return "5h";
  }
  if (/current\s+week|weekly|\b7d\b|week/i.test(lower) || /\b7d\b|week/.test(lowerId)) {
    return "7d";
  }
  if (raw.length <= 12) return raw;
  return raw.slice(0, 11).trimEnd() + "…";
}

/**
 * Summarize normalized quota buckets for the compact inline composer button:
 * two vertical mini-bars (5h/session + 7d/weekly) and a short primary label (`5h 11%`).
 */
export function summarizeQuotaButton(buckets) {
  if (!Array.isArray(buckets) || buckets.length === 0) {
    return {
      hasData: false,
      shortPct: null,
      weeklyPct: null,
      primaryLabel: "",
      primaryPct: null,
      text: "—",
    };
  }
  let shortBucket = null;
  let weeklyBucket = null;
  for (const b of buckets) {
    if (!b) continue;
    const tag = formatQuotaBucketShortLabel(b.label, b.id);
    if (!shortBucket && tag === "5h") shortBucket = b;
    else if (!weeklyBucket && tag === "7d") weeklyBucket = b;
  }
  const primary = shortBucket || weeklyBucket || buckets[0];
  const secondary = primary === shortBucket ? weeklyBucket : (weeklyBucket || buckets[1] || null);
  const clamp = (v) => Math.max(0, Math.min(100, Math.round(Number(v) || 0)));
  const primaryPct = clamp(primary?.usedPct);
  const primaryLabel = formatQuotaBucketShortLabel(primary?.label, primary?.id) || "Quota";
  const shortPct = shortBucket ? clamp(shortBucket.usedPct) : primaryPct;
  const weeklyPct = weeklyBucket ? clamp(weeklyBucket.usedPct) : (secondary ? clamp(secondary.usedPct) : null);
  return {
    hasData: true,
    shortPct,
    weeklyPct,
    primaryLabel,
    primaryPct,
    text: `${primaryLabel} ${primaryPct}%`,
  };
}

/**
 * Group normalized quota buckets by `group` preserving provider order.
 */
export function groupQuotaBuckets(buckets) {
  if (!Array.isArray(buckets) || buckets.length === 0) return [];
  const groups = [];
  const byKey = new Map();
  for (const b of buckets) {
    if (!b) continue;
    const key = String(b.group || "");
    let entry = byKey.get(key);
    if (!entry) {
      entry = { name: key, hint: String(b.groupHint || ""), buckets: [] };
      byKey.set(key, entry);
      groups.push(entry);
    } else if (!entry.hint && b.groupHint) {
      entry.hint = String(b.groupHint);
    }
    entry.buckets.push(b);
  }
  return groups;
}

// ---------------------------------------------------------------------------
// Agent Seen-Acknowledgment Helpers (Chat mode)
// ---------------------------------------------------------------------------

/**
 * Parse a non-negative safe integer from a number or digit-only string.
 * Returns `null` when missing or invalid.
 */
export function parseNonNegativeInt(value) {
  if (typeof value === "number") {
    return Number.isSafeInteger(value) && value >= 0 ? value : null;
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!/^\d+$/.test(trimmed)) return null;
    const n = Number(trimmed);
    return Number.isSafeInteger(n) && n >= 0 ? n : null;
  }
  return null;
}

/**
 * Decide whether the active Agent Chat view should mark an agent as seen.
 * Only marks when Chat is visible, the Herdr window is active & visible,
 * not running under `herdr-app check`, and the agent status is `"done"`.
 */
export function shouldMarkAgentSeen({
  isChatVisible,
  windowState,
  agent,
  isChecking = false,
} = {}) {
  if (isChecking) return false;
  if (!isChatVisible) return false;
  if (!windowState || typeof windowState !== "object") return false;
  if (windowState.active === false || windowState.visible === false) return false;
  const address = typeof agent?.address === "string" ? agent.address.trim() : "";
  if (!address) return false;
  return agent?.status === "done";
}

/**
 * Decide whether the agent-chat composer should automatically receive keyboard
 * focus after a chat switch or when `#main-chat` transitions to visible.
 */
export function shouldAutoFocusComposer({
  closed = false,
  isChatVisible = false,
  hasAgent = false,
  windowState = null,
  isChecking = false,
  hasQuickMenu = false,
} = {}) {
  if (closed || !isChatVisible || !hasAgent || isChecking || hasQuickMenu) {
    return false;
  }
  if (windowState && typeof windowState === "object") {
    if (windowState.active === false || windowState.visible === false) {
      return false;
    }
  }
  return true;
}

/**
 * Plan the `herdr.seen=<turn>` label update from terminal metadata.
 * Never fabricates `turn + 1` and fetches via `hc get` when `turn` is absent
 * or when pre-fetch terminal metadata appears stale (`seenTurn >= turn`).
 */
export function planSeenLabelUpdate(termInfo, { afterFetch = false } = {}) {
  const turn = parseNonNegativeInt(termInfo?.turn);
  const seenTurn = parseNonNegativeInt(termInfo?.labels?.[HERDR_SEEN_LABEL]);
  if (turn === null) {
    return { action: afterFetch ? "skip" : "fetch", turn: null, seenTurn };
  }
  if (seenTurn !== null && seenTurn >= turn) {
    return { action: afterFetch ? "already_seen" : "fetch", turn, seenTurn };
  }
  return {
    action: "label",
    turn,
    seenTurn,
    labelArg: `${HERDR_SEEN_LABEL}=${turn}`,
  };
}

/**
 * Bounded tracker deduplicating and rate-limiting `hc label <addr> herdr.seen=<turn>` calls.
 */
export function createSeenMarkerTracker({
  retryCooldownMs = 4000,
  alreadySeenCooldownMs = 15000,
  maxEntries = 64,
} = {}) {
  const entries = new Map();
  const cap = Math.max(1, Number(maxEntries) || 64);

  function touchEvict(address) {
    if (entries.has(address)) {
      const existing = entries.get(address);
      entries.delete(address);
      return existing;
    }
    if (entries.size >= cap) {
      const oldest = entries.keys().next().value;
      if (oldest !== undefined) entries.delete(oldest);
    }
    return null;
  }

  return {
    canAttempt(address, observedTurn = null, now = Date.now()) {
      if (typeof address !== "string" || !address) return false;
      const entry = entries.get(address);
      if (!entry) return true;
      if (entry.inFlight) return false;
      if (entry.lastStatus === null) return true;
      const parsedTurn = parseNonNegativeInt(observedTurn);
      if (parsedTurn !== null && entry.lastTurn !== null && parsedTurn > entry.lastTurn) {
        return true;
      }
      const cooldown = entry.lastStatus === "already_seen" ? alreadySeenCooldownMs : retryCooldownMs;
      return now - entry.lastAt >= cooldown;
    },

    begin(address, observedTurn = null, now = Date.now()) {
      if (typeof address !== "string" || !address) return;
      const prev = touchEvict(address);
      entries.set(address, {
        inFlight: true,
        lastTurn: prev ? prev.lastTurn : null,
        lastStatus: prev ? prev.lastStatus : null,
        lastAt: prev ? prev.lastAt : now,
      });
    },

    finish(address, { turn = null, status = "marked", now = Date.now() } = {}) {
      if (typeof address !== "string" || !address) return;
      const prev = touchEvict(address);
      const parsedTurn = parseNonNegativeInt(turn);
      entries.set(address, {
        inFlight: false,
        lastTurn: parsedTurn !== null ? parsedTurn : (prev?.lastTurn ?? null),
        lastStatus: status,
        lastAt: now,
      });
    },

    abort(address) {
      if (typeof address !== "string" || !address) return;
      const prev = entries.get(address);
      if (!prev) return;
      entries.set(address, {
        ...prev,
        inFlight: false,
      });
    },

    noteWorking(address) {
      if (typeof address !== "string" || !address) return;
      const prev = entries.get(address);
      if (!prev || prev.inFlight) return;
      prev.lastStatus = null;
    },

    clear() {
      entries.clear();
    },

    size() {
      return entries.size;
    },
  };
}

// ---------------------------------------------------------------------------
// Per-Chat Composer Draft Store
// ---------------------------------------------------------------------------

/**
 * Build a stable draft key scoped to `(tabId, agentAddress)`.
 * Returns `null` when `agentAddress` is missing or blank.
 */
export function buildChatDraftKey(tabId, agentAddress) {
  const addr = typeof agentAddress === "string" ? agentAddress.trim() : "";
  if (!addr) return null;
  const tab = typeof tabId === "string" ? tabId.trim() : "";
  return `${tab}::${addr}`;
}

export function extractAddressFromChatKey(chatKey) {
  if (typeof chatKey !== "string" || !chatKey) return null;
  const idx = chatKey.lastIndexOf("::");
  if (idx < 0) return null;
  const addr = chatKey.slice(idx + 2).trim();
  return addr || null;
}

/**
 * Clamp a `{ start, end }` selection range to `[0, textLength]` with `start <= end`.
 * Defaults to the end of text when the range is missing or non-finite.
 */
export function clampSelectionRange(range, textLength) {
  const len =
    typeof textLength === "number" && Number.isFinite(textLength)
      ? Math.max(0, Math.floor(textLength))
      : 0;
  if (
    !range ||
    typeof range !== "object" ||
    typeof range.start !== "number" ||
    !Number.isFinite(range.start) ||
    typeof range.end !== "number" ||
    !Number.isFinite(range.end)
  ) {
    return { start: len, end: len };
  }
  const a = Math.max(0, Math.min(len, Math.floor(range.start)));
  const b = Math.max(0, Math.min(len, Math.floor(range.end)));
  return a <= b ? { start: a, end: b } : { start: b, end: a };
}

/**
 * Detect when a `TextareaState` `"change"` event inserted text (e.g. plain-text paste)
 * while leaving a collapsed caret stuck before the newly inserted text, and compute
 * the UTF-16 offset at the end of the inserted text.
 * Returns `{ targetOffset, stuckOffset }` or `null` when the caret should not be moved.
 */
export function computePasteCaretTarget({
  prevText = "",
  nextText = "",
  selectedRange = null,
  prevCaret = null,
  isPasteShortcut = false,
  isUndoRedo = false,
} = {}) {
  if (typeof prevText !== "string" || typeof nextText !== "string" || prevText === nextText) {
    return null;
  }
  if (isUndoRedo) return null;
  if (!selectedRange || typeof selectedRange !== "object") return null;

  const clamped = clampSelectionRange(selectedRange, nextText.length);
  if (clamped.start !== clamped.end) return null;
  const curPos = clamped.start;
  const delta = nextText.length - prevText.length;

  // Case A: Pure insertion (no characters deleted) where text grew by `delta > 0`.
  if (delta > 0 && curPos <= prevText.length) {
    const stuckAtStart =
      prevText.slice(0, curPos) === nextText.slice(0, curPos) &&
      prevText.slice(curPos) === nextText.slice(curPos + delta);
    if (stuckAtStart) {
      const validEndOfInsert =
        curPos >= delta &&
        prevText.slice(0, curPos - delta) === nextText.slice(0, curPos - delta) &&
        prevText.slice(curPos - delta) === nextText.slice(curPos);
      // Avoid touching normal typing of repeated characters (e.g. typing "a" inside "a|a" -> "aa|a").
      // If `validEndOfInsert` also holds (e.g. pasting "foo" right after "foo|"), advance only when
      // a paste shortcut fired or multi-char insertion occurred with an unmoved caret.
      const prevCaretNum = Number.isFinite(Number(prevCaret)) ? Math.floor(Number(prevCaret)) : null;
      const repeatedPaste =
        isPasteShortcut || (delta >= 2 && prevCaretNum !== null && curPos === prevCaretNum);
      if (!validEndOfInsert || repeatedPaste) {
        return { targetOffset: curPos + delta, stuckOffset: curPos };
      }
      return null;
    }
  }

  // Case B: Replacement paste (pasting over a selected range, even if pasted text is shorter/equal).
  const minLen = Math.min(prevText.length, nextText.length);
  let prefixLen = 0;
  while (prefixLen < minLen && prevText.charCodeAt(prefixLen) === nextText.charCodeAt(prefixLen)) {
    prefixLen += 1;
  }
  let suffixLen = 0;
  const maxSuffix = minLen - prefixLen;
  while (
    suffixLen < maxSuffix &&
    prevText.charCodeAt(prevText.length - 1 - suffixLen) ===
      nextText.charCodeAt(nextText.length - 1 - suffixLen)
  ) {
    suffixLen += 1;
  }
  const editStart = prefixLen;
  const editEnd = nextText.length - suffixLen;
  const insertedLen = editEnd - editStart;
  if (insertedLen <= 0) return null; // Pure deletion (Backspace / Delete / Cut)

  if (curPos <= editStart && curPos < editEnd && prevText.slice(0, curPos) === nextText.slice(0, curPos)) {
    const minInserted = isPasteShortcut ? 1 : 2;
    if (insertedLen >= minInserted || (curPos === editStart && insertedLen === 1 && prevText.length !== nextText.length)) {
      return { targetOffset: editEnd, stuckOffset: curPos };
    }
  }
  return null;
}

export const OPTIMISTIC_USER_TTL_MS = 45_000;

function normalizeOptimisticMatchText(text) {
  return unwrapPastedContentTags(String(text || ""))
    .replace(/\r\n/g, "\n")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Create an immediate optimistic user message item rendered in the chat feed
 * as soon as the user submits, before `hc send` finishes or JSONL flushes.
 */
export function createOptimisticUserMessage({
  text = "",
  chatKey = "",
  baseItemCount = 0,
  baseUserCount = 0,
  now = Date.now(),
  seq = 1,
} = {}) {
  const displayText = unwrapPastedContentTags(String(text || ""))
    .replace(/\r\n/g, "\n")
    .trim();
  if (!displayText) return null;
  const ts = Number.isFinite(Number(now)) ? Math.trunc(Number(now)) : Date.now();
  const safeSeq = Number.isFinite(Number(seq)) ? Math.max(1, Math.trunc(Number(seq))) : 1;
  const safeBaseItems = Number.isFinite(Number(baseItemCount)) ? Math.max(0, Math.trunc(Number(baseItemCount))) : 0;
  const safeBaseUsers = Number.isFinite(Number(baseUserCount)) ? Math.max(0, Math.trunc(Number(baseUserCount))) : 0;
  return {
    id: `opt-user-${ts}-${safeSeq}`,
    kind: "user",
    text: displayText,
    sentAt: ts,
    chatKey: typeof chatKey === "string" ? chatKey : "",
    baseItemCount: safeBaseItems,
    baseUserCount: safeBaseUsers,
    optimistic: true,
  };
}

/**
 * Reconcile pending optimistic user messages against the real parsed transcript items
 * (or fallback terminal text for non-JSONL agents). Consumes matching user items 1-to-1
 * so back-to-back or duplicate messages never flicker or double-render.
 */
export function reconcileOptimisticMessages(
  groupedItems,
  pendingMessages,
  { now = Date.now(), ttlMs = OPTIMISTIC_USER_TTL_MS, fallbackText = "" } = {},
) {
  const pending = Array.isArray(pendingMessages) ? pendingMessages.filter(Boolean) : [];
  if (pending.length === 0) {
    return { remaining: [], reconciledRealIds: [] };
  }
  const items = Array.isArray(groupedItems) ? groupedItems : [];
  const nowMs = Number.isFinite(Number(now)) ? Number(now) : Date.now();
  const maxAge = Number.isFinite(Number(ttlMs)) && Number(ttlMs) > 0 ? Number(ttlMs) : OPTIMISTIC_USER_TTL_MS;

  const active = [];
  for (const pm of pending) {
    const sentAt = Number(pm.sentAt || 0);
    if (sentAt > 0 && nowMs - sentAt > maxAge) continue;
    active.push(pm);
  }
  if (active.length === 0) {
    return { remaining: [], reconciledRealIds: [] };
  }

  const userEntries = [];
  for (let i = 0; i < items.length; i += 1) {
    const it = items[i];
    if (it?.kind === "user") {
      userEntries.push({
        index: i,
        id: it.id || null,
        norm: normalizeOptimisticMatchText(it.text),
      });
    }
  }
  const totalUsers = userEntries.length;
  const consumedUserIdx = new Set();
  const reconciledSet = new Set();
  const reconciledRealIds = [];

  // Pass 1: Match by normalized text (exact or substring >= 12 chars) against newly arrived user items
  for (let p = 0; p < active.length; p += 1) {
    const pm = active[p];
    const pmNorm = normalizeOptimisticMatchText(pm.text);
    if (!pmNorm) {
      reconciledSet.add(p);
      continue;
    }
    const baseItemCount = Number.isFinite(Number(pm.baseItemCount)) ? Math.max(0, Math.trunc(Number(pm.baseItemCount))) : 0;
    // Allow matching within the last 6 user entries if transcript pruning shifted array indices
    const minItemIndex = items.length < baseItemCount ? 0 : baseItemCount;
    let matched = null;
    for (let u = 0; u < userEntries.length; u += 1) {
      if (consumedUserIdx.has(u)) continue;
      const entry = userEntries[u];
      if (entry.index < minItemIndex && u < Math.max(0, userEntries.length - 6)) continue;
      if (entry.index < minItemIndex && totalUsers <= (Number(pm.baseUserCount) || 0)) continue;
      const exact = entry.norm === pmNorm;
      const contains =
        !exact &&
        pmNorm.length >= 12 &&
        entry.norm.length >= 12 &&
        (entry.norm.includes(pmNorm) || pmNorm.includes(entry.norm));
      if (exact || contains) {
        matched = u;
        break;
      }
    }
    if (matched !== null) {
      consumedUserIdx.add(matched);
      reconciledSet.add(p);
      if (userEntries[matched].id) reconciledRealIds.push(userEntries[matched].id);
    }
  }

  // Pass 2: Fallback positional match if a brand-new user item arrived after baseItemCount
  // (e.g. an agent significantly reformatted or wrapped the submitted prompt text).
  for (let p = 0; p < active.length; p += 1) {
    if (reconciledSet.has(p)) continue;
    const pm = active[p];
    const baseItemCount = Number.isFinite(Number(pm.baseItemCount)) ? Math.max(0, Math.trunc(Number(pm.baseItemCount))) : 0;
    const baseUserCount = Number.isFinite(Number(pm.baseUserCount)) ? Math.max(0, Math.trunc(Number(pm.baseUserCount))) : 0;
    if (totalUsers <= baseUserCount) continue;
    for (let u = 0; u < userEntries.length; u += 1) {
      if (consumedUserIdx.has(u)) continue;
      if (userEntries[u].index >= baseItemCount) {
        consumedUserIdx.add(u);
        reconciledSet.add(p);
        if (userEntries[u].id) reconciledRealIds.push(userEntries[u].id);
        break;
      }
    }
  }

  // Pass 3: Fallback terminal snapshot matching for non-JSONL agents
  const normFallback = fallbackText ? normalizeOptimisticMatchText(fallbackText) : "";
  if (normFallback) {
    for (let p = 0; p < active.length; p += 1) {
      if (reconciledSet.has(p)) continue;
      const pm = active[p];
      const pmNorm = normalizeOptimisticMatchText(pm.text);
      const firstLine = normalizeOptimisticMatchText(String(pm.text || "").split("\n").find((l) => l.trim()) || "");
      if (
        (pmNorm.length >= 4 && normFallback.includes(pmNorm)) ||
        (firstLine.length >= 4 && normFallback.includes(firstLine))
      ) {
        reconciledSet.add(p);
      }
    }
  }

  const remaining = [];
  for (let p = 0; p < active.length; p += 1) {
    if (!reconciledSet.has(p)) remaining.push(active[p]);
  }
  return { remaining, reconciledRealIds };
}

/**
 * Format a user prompt into a clean, compact preview for checkpoint hover popovers.
 */
export function formatCheckpointPreview(text, maxChars = 220, maxLines = 4) {
  const cleaned = unwrapPastedContentTags(String(text || ""))
    .replace(/\r\n/g, "\n")
    .trim();
  if (!cleaned) return "";
  const cap = Number.isFinite(Number(maxChars)) && Number(maxChars) > 16 ? Math.floor(Number(maxChars)) : 220;
  const lineCap = Number.isFinite(Number(maxLines)) && Number(maxLines) > 0 ? Math.floor(Number(maxLines)) : 4;
  const rawLines = cleaned.split("\n").map((l) => l.trim()).filter(Boolean);
  let joined = rawLines.slice(0, lineCap).join("\n");
  const truncatedLines = rawLines.length > lineCap;
  if (joined.length > cap) {
    joined = `${joined.slice(0, cap - 1).trimEnd()}…`;
  } else if (truncatedLines) {
    joined = `${joined}…`;
  }
  return joined;
}

/**
 * Compute proportional thumb geometry for the always-visible chat scrollbar rail.
 */
export function computeChatScrollbarMetrics({
  offsetY = 0,
  viewportHeight = 0,
  contentHeight = 0,
  trackHeight = 0,
  minThumbHeight = 28,
} = {}) {
  const safeTrack = Math.max(24, Math.floor(Number(trackHeight) || Number(viewportHeight) || 240));
  const vp = Math.max(0, Number(viewportHeight) || 0);
  const content = Math.max(vp, Number(contentHeight) || 0);
  const maxScroll = Math.max(0, content - vp);
  const scrollable = maxScroll > 2 && vp > 0 && content > vp;

  if (!scrollable) {
    return {
      scrollable: false,
      trackHeight: safeTrack,
      thumbHeight: safeTrack,
      thumbTop: 0,
      ratio: 0,
      maxScroll: 0,
    };
  }

  const safeMinThumb = Math.min(safeTrack, Math.max(16, Math.floor(Number(minThumbHeight) || 28)));
  const rawThumb = Math.round(safeTrack * (vp / content));
  const thumbHeight = Math.max(safeMinThumb, Math.min(safeTrack, rawThumb));
  const ratio = Math.max(0, Math.min(1, (Number(offsetY) || 0) / maxScroll));
  const travel = Math.max(0, safeTrack - thumbHeight);
  const thumbTop = Math.round(ratio * travel);

  return {
    scrollable: true,
    trackHeight: safeTrack,
    thumbHeight,
    thumbTop,
    ratio,
    maxScroll,
  };
}

/**
 * Compute vertical scrollbar checkpoint positions for every user prompt in `visibleRows`,
 * weighted by estimated row heights so indicators align with each prompt's location.
 */
export function computePromptCheckpoints(
  visibleRows,
  {
    contentWidth = 740,
    trackHeight = 400,
    expandedIds = null,
    allToolsExpanded = false,
    fontSize = 13.5,
    isWindows = false,
  } = {},
) {
  const rows = Array.isArray(visibleRows) ? visibleRows : [];
  if (rows.length === 0) return [];

  const safeTrack = Math.max(24, Math.floor(Number(trackHeight) || 400));
  const expandedLookup = allToolsExpanded
    ? { has: () => true }
    : expandedIds;

  const rowTops = new Array(rows.length);
  let cumH = 0;
  for (let i = 0; i < rows.length; i += 1) {
    rowTops[i] = cumH;
    const h = estimateChatRowHeight(rows[i], contentWidth, expandedLookup, fontSize, {
      isWindows,
      isLast: i === rows.length - 1,
    });
    cumH += Math.max(24, Number(h) || 40);
  }
  const totalH = Math.max(1, cumH);

  const padEdge = 8;
  const usable = Math.max(0, safeTrack - padEdge * 2);
  const checkpoints = [];
  let promptNumber = 0;

  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    if (row?.kind !== "user") continue;
    const preview = formatCheckpointPreview(row.text || "");
    if (!preview) continue;
    promptNumber += 1;
    const ratio = Math.max(0, Math.min(1, rowTops[i] / totalH));
    const yPx = Math.round(padEdge + ratio * usable);
    checkpoints.push({
      id: row.id || `user-cp-${i}`,
      rowIndex: i,
      promptNumber,
      ratio,
      yPx,
      preview,
    });
  }

  // Gentle anti-collision nudging so densely clustered prompts remain individually hoverable
  const minGap = 10;
  if (checkpoints.length > 1 && checkpoints.length * minGap <= usable) {
    for (let i = 1; i < checkpoints.length; i += 1) {
      if (checkpoints[i].yPx - checkpoints[i - 1].yPx < minGap) {
        checkpoints[i].yPx = Math.min(safeTrack - padEdge, checkpoints[i - 1].yPx + minGap);
      }
    }
    for (let i = checkpoints.length - 2; i >= 0; i -= 1) {
      if (checkpoints[i + 1].yPx - checkpoints[i].yPx < minGap) {
        checkpoints[i].yPx = Math.max(padEdge, checkpoints[i + 1].yPx - minGap);
      }
    }
  }

  return checkpoints;
}

/**
 * Clamp the floating checkpoint preview popover vertically within the chat viewport.
 */
export function computeCheckpointPopoverTop(anchorYPx, trackHeight, popoverHeight = 108) {
  const safeTrack = Math.max(40, Math.floor(Number(trackHeight) || 400));
  const popH = Math.max(48, Math.floor(Number(popoverHeight) || 108));
  const centered = Math.round((Number(anchorYPx) || 0) - popH / 2);
  return Math.max(8, Math.min(Math.max(8, safeTrack - popH - 8), centered));
}

/**
 * Bounded LRU store isolating composer text, attachments, and selection per chat.
 */
export function createChatDraftStore({ maxEntries = 64 } = {}) {
  const entries = new Map();
  const cap = Math.max(1, Number(maxEntries) || 64);

  return {
    save(key, { text = "", attachedFiles = [], selectedRange = null } = {}) {
      if (typeof key !== "string" || !key.trim()) return false;
      const normText = typeof text === "string" ? text : "";
      const normFiles = Array.isArray(attachedFiles)
        ? attachedFiles.filter((p) => typeof p === "string" && p.length > 0)
        : [];
      if (normText.length === 0 && normFiles.length === 0) {
        entries.delete(key);
        return false;
      }
      if (entries.has(key)) {
        entries.delete(key);
      } else if (entries.size >= cap) {
        const oldest = entries.keys().next().value;
        if (oldest !== undefined) entries.delete(oldest);
      }
      entries.set(key, {
        text: normText,
        attachedFiles: [...normFiles],
        selectedRange:
          selectedRange && typeof selectedRange === "object"
            ? clampSelectionRange(selectedRange, normText.length)
            : null,
      });
      return true;
    },

    get(key) {
      if (typeof key !== "string" || !key.trim()) {
        return { text: "", attachedFiles: [], selectedRange: { start: 0, end: 0 } };
      }
      const entry = entries.get(key);
      if (!entry) {
        return { text: "", attachedFiles: [], selectedRange: { start: 0, end: 0 } };
      }
      entries.delete(key);
      entries.set(key, entry);
      return {
        text: entry.text,
        attachedFiles: [...entry.attachedFiles],
        selectedRange: clampSelectionRange(entry.selectedRange, entry.text.length),
      };
    },

    has(key) {
      return typeof key === "string" && entries.has(key);
    },

    delete(key) {
      return typeof key === "string" ? entries.delete(key) : false;
    },

    clear() {
      entries.clear();
    },

    size() {
      return entries.size;
    },
  };
}

// ---------------------------------------------------------------------------
// Multi-Agent Model Discovery, Default Resolution, & Dropdown Formatting
// ---------------------------------------------------------------------------

const BASE64_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const BASE64_LOOKUP = (() => {
  const table = new Int16Array(256).fill(-1);
  for (let i = 0; i < BASE64_ALPHABET.length; i += 1) {
    table[BASE64_ALPHABET.charCodeAt(i)] = i;
  }
  return table;
})();

/**
 * Pure ES2022 base64-to-UTF-8 decoder (zero Node Buffer / atob dependency).
 */
export function decodeBase64Utf8(b64) {
  if (typeof b64 !== "string" || !b64) return "";
  const clean = b64.replace(/\s+/g, "");
  if (!clean) return "";
  const bytes = [];
  let buf = 0;
  let bits = 0;
  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean.charCodeAt(i);
    if (ch === 61) break; // '=' padding
    const val = ch < 256 ? BASE64_LOOKUP[ch] : -1;
    if (val < 0) continue;
    buf = (buf << 6) | val;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((buf >> bits) & 0xff);
    }
  }
  let out = "";
  for (let i = 0; i < bytes.length; ) {
    const b0 = bytes[i];
    if (b0 < 0x80) {
      out += String.fromCharCode(b0);
      i += 1;
    } else if ((b0 & 0xe0) === 0xc0 && i + 1 < bytes.length) {
      const b1 = bytes[i + 1];
      out += String.fromCharCode(((b0 & 0x1f) << 6) | (b1 & 0x3f));
      i += 2;
    } else if ((b0 & 0xf0) === 0xe0 && i + 2 < bytes.length) {
      const b1 = bytes[i + 1];
      const b2 = bytes[i + 2];
      out += String.fromCharCode(((b0 & 0x0f) << 12) | ((b1 & 0x3f) << 6) | (b2 & 0x3f));
      i += 3;
    } else if ((b0 & 0xf8) === 0xf0 && i + 3 < bytes.length) {
      const b1 = bytes[i + 1];
      const b2 = bytes[i + 2];
      const b3 = bytes[i + 3];
      const cp = ((b0 & 0x07) << 18) | ((b1 & 0x3f) << 12) | ((b2 & 0x3f) << 6) | (b3 & 0x3f);
      const adj = cp - 0x10000;
      out += String.fromCharCode(0xd800 + (adj >> 10), 0xdc00 + (adj & 0x3ff));
      i += 4;
    } else {
      out += "\uFFFD";
      i += 1;
    }
  }
  return out;
}

/**
 * Parse Claude Code's `~/.claude/cache/model-catalog/published-*.json` payload.
 */
export function parseClaudeModelCatalog(rawJson) {
  const empty = { models: [], defaultModel: "", fetchedAt: 0, version: 0 };
  if (!rawJson) return empty;
  let wrapper;
  try {
    wrapper = typeof rawJson === "string" ? JSON.parse(rawJson) : rawJson;
  } catch {
    return empty;
  }
  if (!wrapper || typeof wrapper !== "object") return empty;

  let doc = wrapper;
  if (typeof wrapper.documentBytes === "string" && wrapper.documentBytes.trim()) {
    try {
      doc = JSON.parse(decodeBase64Utf8(wrapper.documentBytes));
    } catch {
      return empty;
    }
  }
  if (!doc || typeof doc !== "object") return empty;

  const cc = doc.surfaces?.cc && typeof doc.surfaces.cc === "object" ? doc.surfaces.cc : doc;
  const configs = Array.isArray(cc.model_selector_config) ? cc.model_selector_config : [];
  const cfg = configs.find((c) => c?.id === "cc") || configs[0] || null;
  const rawModels = Array.isArray(cfg?.models) ? cfg.models : [];

  const models = [];
  const seen = new Set();
  for (const m of rawModels) {
    if (!m || typeof m !== "object") continue;
    const id = typeof m.id === "string" ? m.id.trim() : "";
    if (!id) continue;
    const key = id.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    models.push({
      id,
      label: String(m.name || id).trim() || id,
      desc: String(m.description || id).trim() || id,
      section: m.section === "overflow" ? "More models" : "Recommended",
      shortName: typeof m.short_name === "string" ? m.short_name.trim() : "",
      defaultEffort: typeof m.runtime?.default_effort === "string" ? m.runtime.default_effort.trim() : "",
    });
  }

  const states = Array.isArray(cc.model_selector_state) ? cc.model_selector_state : [];
  const st = states.find((s) => s?.id === "cc") || states[0] || null;
  const defaultModel = typeof st?.model === "string" ? st.model.trim() : "";

  return {
    models,
    defaultModel,
    fetchedAt: Number(wrapper.fetchedAt) || 0,
    version: Number(doc.version) || Number(wrapper.version) || 0,
  };
}

/**
 * Parse extra custom model options cached in `~/.claude.json` (`additionalModelOptionsCache`).
 */
export function parseClaudeAdditionalModels(rawJson) {
  if (!rawJson) return [];
  let data;
  try {
    data = typeof rawJson === "string" ? JSON.parse(rawJson) : rawJson;
  } catch {
    return [];
  }
  const arr = Array.isArray(data?.additionalModelOptionsCache) ? data.additionalModelOptionsCache : [];
  const out = [];
  const seen = new Set();
  for (const item of arr) {
    let id = "";
    let label = "";
    let desc = "";
    if (typeof item === "string") {
      id = item.trim();
      label = id;
    } else if (item && typeof item === "object") {
      id = String(item.id || item.model || item.value || "").trim();
      label = String(item.label || item.name || id).trim();
      desc = String(item.description || item.desc || "").trim();
    }
    if (!id) continue;
    const key = id.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ id, label: label || id, desc: desc || id, section: "Custom" });
  }
  return out;
}

/**
 * Parse `opencode models` stdout (`provider/model-id`) into structured entries.
 */
export function parseOpenCodeModelsOutput(raw) {
  const text = stripAnsi(raw);
  const out = [];
  const seen = new Set();
  for (const rawLine of text.split("\n")) {
    const line = rawLine.trim();
    if (!line || /^(?:warning|error|available|fetching)\b/i.test(line)) continue;
    const m = /^([a-zA-Z0-9._-]+)\/([a-zA-Z0-9._:/-]+)(?:\s{2,}(.+))?$/.exec(line);
    if (!m) continue;
    const provider = m[1].trim();
    const modelName = m[2].trim();
    const fullId = `${provider}/${modelName}`;
    const key = fullId.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      id: fullId,
      label: modelName,
      desc: (m[3] || "").trim() || fullId,
      section: provider,
    });
  }
  return out;
}

/**
 * Parse `pi --list-models` stdout (skipping login/warning/header lines) into structured entries.
 */
export function parsePiModelsOutput(raw) {
  const text = stripAnsi(raw);
  const out = [];
  const seen = new Set();
  for (const rawLine of text.split("\n")) {
    const line = rawLine.trim();
    if (
      !line ||
      /^(?:warning:|error:|no models\b|use \/login\b|see:\b|\/|[-=]{3,})/i.test(line) ||
      /^(?:provider\s+model|model\s+id)/i.test(line)
    ) {
      continue;
    }
    const slashMatch = /^([a-zA-Z0-9._-]+)\/([a-zA-Z0-9._:/-]+)(?:\s{2,}(.+))?$/.exec(line);
    if (slashMatch) {
      const provider = slashMatch[1].trim();
      const modelId = slashMatch[2].trim();
      const id = `${provider}/${modelId}`;
      const key = id.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ id, label: modelId, desc: (slashMatch[3] || "").trim() || id, section: provider });
      continue;
    }
    const parts = line.split(/(?:\t+|\s{2,})/).map((s) => s.trim()).filter(Boolean);
    if (parts.length >= 2 && /^[a-zA-Z0-9._-]+$/.test(parts[0]) && /^[a-zA-Z0-9._:/-]+$/.test(parts[1])) {
      const provider = parts[0];
      const modelId = parts[1];
      const id = `${provider}/${modelId}`;
      const key = id.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ id, label: modelId, desc: parts[2] || id, section: provider });
    }
  }
  return out;
}

/**
 * Read a top-level quoted string value from TOML (stops before the first `[section]`).
 */
export function parseTomlStringValue(rawToml, key) {
  if (typeof rawToml !== "string" || !rawToml || typeof key !== "string" || !key) return "";
  const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const keyRe = new RegExp(`^\\s*${escapedKey}\\s*=\\s*(.+)$`);
  for (const rawLine of rawToml.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    if (trimmed.startsWith("[")) break;
    const m = keyRe.exec(rawLine);
    if (!m) continue;
    const rhs = m[1].trim();
    if (rhs.startsWith('"')) {
      const dq = /^"((?:[^"\\]|\\.)*)"(?:\s*(?:#.*)?)?$/.exec(rhs);
      if (dq) {
        return dq[1].replace(/\\(["\\])/g, "$1").trim();
      }
    } else if (rhs.startsWith("'")) {
      const sq = /^'([^']*)'(?:\s*(?:#.*)?)?$/.exec(rhs);
      if (sq) {
        return sq[1].trim();
      }
    }
  }
  return "";
}

/**
 * Parse `~/.codex/models_cache.json` into catalog model entries.
 */
export function parseCodexModelsCache(rawJson) {
  if (!rawJson) return [];
  let data;
  try {
    data = typeof rawJson === "string" ? JSON.parse(rawJson) : rawJson;
  } catch {
    return [];
  }
  const list = Array.isArray(data?.models) ? data.models : Array.isArray(data) ? data : [];
  const out = [];
  const seen = new Set();
  for (const m of list) {
    if (!m || typeof m !== "object") continue;
    if (m.supported_in_api === false || m.visibility === "hide") continue;
    const id = String(m.slug || m.id || m.model || "").trim();
    if (!id) continue;
    const key = id.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const label = String(m.display_name || m.name || id).trim() || id;
    const desc = String(m.description || id).trim() || id;
    out.push({ id, label, desc, section: "Recommended" });
  }
  return out;
}

/**
 * Find the single best matching model entry in `catalogModels` without substring collisions.
 */
export function findMatchingCatalogModel(rawModel, catalogModels = [], { defaultModelId = "" } = {}, depth = 0) {
  const list = Array.isArray(catalogModels) ? catalogModels : [];
  const raw = typeof rawModel === "string" ? rawModel.trim() : "";
  if (!raw || list.length === 0) return null;
  const lower = raw.toLowerCase();

  // 1. Exact case-insensitive ID match
  const byId = list.find((m) => String(m?.id || "").trim().toLowerCase() === lower);
  if (byId) return byId;

  // 2. Exact case-insensitive label match
  const byLabel = list.find((m) => String(m?.label || "").trim().toLowerCase() === lower);
  if (byLabel) return byLabel;

  // 3. Explicit "default" alias resolves via defaultModelId (once)
  if (lower === "default" && depth === 0 && typeof defaultModelId === "string" && defaultModelId.trim()) {
    const resolved = findMatchingCatalogModel(defaultModelId.trim(), list, { defaultModelId: "" }, 1);
    if (resolved) return resolved;
  }

  // 4. Exact case-insensitive shortName or family alias (e.g. "opus", "sonnet", "haiku", "fable")
  const byShort = list.find((m) => {
    const sn = String(m?.shortName || "").trim().toLowerCase();
    return Boolean(sn) && sn === lower;
  });
  if (byShort) return byShort;

  if (/^(?:opus|sonnet|haiku|fable)$/.test(lower)) {
    const byFamily = list.find((m) => {
      const idLow = String(m?.id || "").trim().toLowerCase();
      const lblLow = String(m?.label || "").trim().toLowerCase();
      return (
        idLow.includes(`-${lower}-`) ||
        idLow.startsWith(`${lower}-`) ||
        lblLow === lower ||
        lblLow.startsWith(`${lower} `)
      );
    });
    if (byFamily) return byFamily;
  }

  // 5. Normalized trailing date-suffix match (e.g. claude-opus-4-6-20260101 <-> claude-opus-4-6)
  const stripDate = (s) => s.replace(/-\d{8}$/, "");
  const strippedRaw = stripDate(lower);
  const byStripped = list.find((m) => {
    const idLow = String(m?.id || "").trim().toLowerCase();
    if (!idLow) return false;
    return stripDate(idLow) === strippedRaw;
  });
  return byStripped || null;
}

/**
 * Scan terminal screen lines bottom-up for explicit `/model` confirmations or active model indicators.
 */
export function extractModelFromTerminalLines(lines, _providerKind = "other", catalogModels = []) {
  const rawList = Array.isArray(lines)
    ? lines
    : typeof lines === "string"
      ? lines.split(/\r?\n/)
      : [];
  if (rawList.length === 0) return "";

  const cleanLines = rawList.map((l) => stripAnsi(l).trim()).filter(Boolean);
  const catalog = Array.isArray(catalogModels) ? catalogModels : [];

  const sortedByIdLen = [...catalog].sort(
    (a, b) => String(b?.id || "").length - String(a?.id || "").length,
  );
  const sortedByLabelLen = [...catalog].sort(
    (a, b) => String(b?.label || "").length - String(a?.label || "").length,
  );

  for (let i = cleanLines.length - 1; i >= 0; i -= 1) {
    const line = cleanLines[i];
    if (/^[❯›>]\s/.test(line) || /^\/model\b/i.test(line)) continue;
    if (
      /\b(?:unable to validate model|invalid model|unknown model|model\b[^.\n]*\bnot found|failed to (?:set|switch|change) model|unsupported model|cannot (?:set|switch|use) model)\b/i.test(
        line,
      )
    ) {
      continue;
    }
    const parenId = /\(([a-zA-Z0-9._:/-]+)\)\s*$/.exec(line);
    const cmdMatch =
      /^(?:.*?\b)?(?:set|switched|changed)\s+model\s+to\s+(.+?)\s*$/i.exec(line) ||
      /^(?:.*?\b)?(?:current|active|using)\s+model\s*:\s*(.+?)\s*$/i.exec(line) ||
      /^model\s*:\s*([a-zA-Z0-9._:/-]+)\s*(?:$|·|\|)/i.exec(line);
    if (cmdMatch) {
      const candidate = (parenId?.[1] || cmdMatch[1] || "").trim().replace(/^["'`]|["'`]$/g, "");
      if (candidate) {
        const matched = findMatchingCatalogModel(candidate, catalog);
        return matched ? matched.id : candidate;
      }
    }

    for (const m of sortedByIdLen) {
      const id = String(m?.id || "").trim();
      if (!id || id.length < 4 || id.toLowerCase() === "default") continue;
      const idx = line.toLowerCase().indexOf(id.toLowerCase());
      if (idx < 0) continue;
      const before = idx === 0 ? " " : line[idx - 1];
      const after = idx + id.length >= line.length ? " " : line[idx + id.length];
      if (!/[a-zA-Z0-9_-]/.test(before) && !/[a-zA-Z0-9_-]/.test(after)) {
        return id;
      }
    }

    for (const m of sortedByLabelLen) {
      const lbl = String(m?.label || "").trim();
      if (!lbl || lbl.length < 4 || lbl.toLowerCase() === "default") continue;
      const idx = line.toLowerCase().indexOf(lbl.toLowerCase());
      if (idx < 0) continue;
      const before = idx === 0 ? " " : line[idx - 1];
      const after = idx + lbl.length >= line.length ? " " : line[idx + lbl.length];
      if (/^[\s│|(\[·•]/.test(before) && /^[\s·|│)\],.]/.test(after)) {
        return m.id;
      }
    }
  }
  return "";
}

/**
 * Inspect terminal screen lines after the latest `/model` command for an explicit rejection/error.
 * Returns the cleaned error message or `""` when confirmed or absent.
 */
export function detectModelSwitchRejection(lines) {
  const rawList = Array.isArray(lines)
    ? lines
    : typeof lines === "string"
      ? lines.split(/\r?\n/)
      : [];
  if (rawList.length === 0) return "";

  const cleanLines = rawList.map((l) => stripAnsi(l).trim()).filter(Boolean);
  let cmdIdx = -1;
  for (let i = cleanLines.length - 1; i >= 0; i -= 1) {
    if (/^(?:[❯›>]\s*)?(?:<hc\b[^>]*>)?\s*\/model(?:\s|$)/i.test(cleanLines[i])) {
      cmdIdx = i;
      break;
    }
  }
  if (cmdIdx < 0) return "";

  const limit = Math.min(cleanLines.length, cmdIdx + 7);
  for (let i = cmdIdx + 1; i < limit; i += 1) {
    const line = cleanLines[i];
    if (/^[─━═]{4,}$/.test(line) || /^[❯›>](?:\s|$)/.test(line)) break;
    if (/\b(?:set|switched|changed)\s+model\s+to\b/i.test(line) || /\bmodel\s+(?:set|switched|changed)\s+to\b/i.test(line)) {
      return "";
    }
    if (
      /\b(?:unable to validate model|invalid model|unknown model|model\b[^.\n]*\bnot found|failed to (?:set|switch|change) model|unsupported model|cannot (?:set|switch|use) model|login expired|not logged in)\b/i.test(
        line,
      )
    ) {
      return line.replace(/^[⎿∷│•·\-–—\s]+/, "").trim();
    }
  }
  return "";
}

/**
 * Merge primary discovered models, fallback presets, extra custom models, and active/default models.
 */
export function mergeModelCatalog(
  primaryModels = [],
  fallbackModels = [],
  { extraModels = [], activeModelId = "", defaultModelId = "" } = {},
) {
  const base = Array.isArray(primaryModels) && primaryModels.length > 0
    ? primaryModels
    : Array.isArray(fallbackModels)
      ? fallbackModels
      : [];
  const extras = Array.isArray(extraModels) ? extraModels : [];
  const merged = [];
  const seen = new Set();

  for (const m of [...base, ...extras]) {
    if (!m || typeof m !== "object") continue;
    const id = typeof m.id === "string" ? m.id.trim() : "";
    if (!id) continue;
    const key = id.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push({ ...m, id });
  }

  for (const rawCandidate of [defaultModelId, activeModelId]) {
    const id = typeof rawCandidate === "string" ? rawCandidate.trim() : "";
    if (!id || id.toLowerCase() === "default") continue;
    if (!findMatchingCatalogModel(id, merged, { defaultModelId })) {
      const key = id.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        merged.unshift({
          id,
          label: id,
          desc: "Current model",
          section: "Current",
        });
      }
    }
  }

  return merged;
}

/**
 * Resolve the effective active model and human-friendly display label for a chat.
 */
export function resolveActiveModelState({
  override = null,
  transcriptModel = "",
  assistantTurns = 0,
  terminalModel = "",
  defaultModel = "",
  catalogModels = [],
} = {}) {
  const cleanTranscript = typeof transcriptModel === "string" ? transcriptModel.trim() : "";
  const cleanTerminal = typeof terminalModel === "string" ? terminalModel.trim() : "";
  const cleanDefault = typeof defaultModel === "string" ? defaultModel.trim() : "";
  const list = Array.isArray(catalogModels) ? catalogModels : [];

  let rawId = "";
  let source = "none";

  const overrideId = typeof override?.id === "string" ? override.id.trim() : "";
  const overrideTurns = Number(override?.assistantTurnsAtSelection) || 0;
  if (overrideId && (!cleanTranscript || assistantTurns <= overrideTurns)) {
    rawId = overrideId;
    source = "selected";
  } else if (cleanTranscript) {
    rawId = cleanTranscript;
    source = "transcript";
  } else if (cleanTerminal) {
    rawId = cleanTerminal;
    source = "terminal";
  } else if (cleanDefault) {
    rawId = cleanDefault;
    source = "default";
  } else if (list.length > 0 && list[0]?.id) {
    rawId = String(list[0].id).trim();
    source = "catalog-fallback";
  }

  const matchedModel = findMatchingCatalogModel(rawId, list, { defaultModelId: cleanDefault });
  const id = matchedModel?.id || rawId || "";
  const displayLabel = matchedModel?.label || (overrideId && source === "selected" ? override?.label : "") || rawId || "Model";

  return {
    rawId,
    id,
    displayLabel,
    matchedModel,
    source,
  };
}

/**
 * Filter and group catalog models into section headers + selectable model rows.
 */
export function buildModelDropdownEntries(models = [], { query = "", activeModelId = "", defaultModelId = "" } = {}) {
  const list = Array.isArray(models) ? models : [];
  const activeMatch = findMatchingCatalogModel(activeModelId, list, { defaultModelId });
  const defaultMatch = findMatchingCatalogModel(defaultModelId, list);
  const tokens = String(query || "")
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);

  const filtered = tokens.length === 0
    ? list
    : list.filter((m) => {
        const hay = `${m?.id || ""} ${m?.label || ""} ${m?.desc || ""} ${m?.section || ""}`.toLowerCase();
        return tokens.every((tok) => hay.includes(tok));
      });

  const sections = [];
  const bySection = new Map();
  for (const m of filtered) {
    if (!m || !m.id) continue;
    const sec = typeof m.section === "string" && m.section.trim() ? m.section.trim() : "";
    if (!bySection.has(sec)) {
      bySection.set(sec, []);
      sections.push(sec);
    }
    bySection.get(sec).push(m);
  }

  const nonEmptySections = sections.filter(Boolean);
  const includeHeaders = nonEmptySections.length > 1;
  const entries = [];

  for (const sec of sections) {
    const group = bySection.get(sec) || [];
    if (group.length === 0) continue;
    if (includeHeaders && sec) {
      entries.push({
        type: "section",
        id: `sec-${sec.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
        label: sec,
      });
    }
    for (const m of group) {
      entries.push({
        type: "model",
        id: m.id,
        label: m.label || m.id,
        desc: m.desc || m.id,
        section: sec,
        isActive: Boolean(activeMatch && m.id === activeMatch.id),
        isDefault: Boolean(defaultMatch && m.id === defaultMatch.id),
      });
    }
  }

  return entries;
}

/**
 * Format the slash command sent to an agent terminal when switching models.
 */
export function buildModelSwitchCommand(_providerKind, modelId) {
  const id = typeof modelId === "string" ? modelId.trim() : "";
  if (!id) return "";
  return `/model ${id}`;
}

export const MODEL_SUBMENU_CLOSE_DELAY_MS = 220;
export const MODEL_POPOVER_MAIN_WIDTH = 248;
export const MODEL_SUBMENU_WIDTHS = Object.freeze({
  model: 320,
  effort: 216,
  mode: 256,
  mcp: 248,
});

/**
 * Convert pointer bounds captured on `#agent-quick-model` and its container into
 * a logical-pixel anchor descriptor that stays stable across zoom levels and resizes.
 */
export function resolveModelTriggerAnchor({
  triggerBounds = null,
  rootBounds = null,
  rootWidth = 0,
  contentWidth = 740,
  pad = 24,
  zoom = 1,
} = {}) {
  if (!triggerBounds || !rootBounds) return null;
  const tx = Number(triggerBounds.x);
  const tw = Number(triggerBounds.width);
  const rx = Number(rootBounds.x);
  const rw = Number(rootBounds.width);
  if (!Number.isFinite(tx) || !Number.isFinite(tw) || tw <= 0) return null;
  if (!Number.isFinite(rx) || !Number.isFinite(rw) || rw <= 0) return null;

  const safeZoom = Number.isFinite(Number(zoom)) && Number(zoom) >= 0.25 ? Number(zoom) : 1;
  const safePad = Number.isFinite(Number(pad)) && Number(pad) >= 0 ? Number(pad) : 24;
  const hasMeasuredRootW = Number.isFinite(Number(rootWidth)) && Number(rootWidth) > 0;
  const capturedContainerWidth = hasMeasuredRootW
    ? Number(rootWidth)
    : Math.round(rw / safeZoom);
  const scale = hasMeasuredRootW ? (Number(rootWidth) / rw) : (1 / safeZoom);

  const left = (tx - rx) * scale;
  const width = tw * scale;
  const composerRight = capturedContainerWidth - safePad;

  return {
    left,
    width,
    offsetFromComposerRight: composerRight - left,
    capturedContainerWidth,
  };
}

/**
 * Compute horizontal placement for the primary model menu (directly above the trigger
 * button, invariant to submenu state) and an optional hover-triggered secondary submenu
 * with a consistent preferred side and transparent hover-bridge padding.
 */
export function computeModelPopoverLayout({
  anchor = null,
  containerWidth = 760,
  pad = 24,
  submenuKey = null,
  mainWidth = MODEL_POPOVER_MAIN_WIDTH,
  submenuWidths = MODEL_SUBMENU_WIDTHS,
  gap = 6,
  margin = 12,
} = {}) {
  const safeContainerW = Math.max(320, Number(containerWidth) || 760);
  const safeMargin = Number.isFinite(Number(margin)) && Number(margin) >= 0 ? Number(margin) : 12;
  const safeGap = Number.isFinite(Number(gap)) && Number(gap) >= 0 ? Number(gap) : 6;
  const safePad = Number.isFinite(Number(pad)) && Number(pad) >= 0 ? Number(pad) : 24;
  const maxCardW = Math.max(180, safeContainerW - safeMargin * 2);
  const safeMainW = Math.min(Math.max(180, Number(mainWidth) || MODEL_POPOVER_MAIN_WIDTH), maxCardW);

  let rawTriggerLeft;
  if (
    anchor &&
    Number.isFinite(Number(anchor.left)) &&
    Number.isFinite(Number(anchor.offsetFromComposerRight)) &&
    Number.isFinite(Number(anchor.capturedContainerWidth))
  ) {
    rawTriggerLeft =
      Math.abs(safeContainerW - Number(anchor.capturedContainerWidth)) <= 2
        ? Number(anchor.left)
        : (safeContainerW - safePad) - Number(anchor.offsetFromComposerRight);
  } else {
    // Fallback when trigger bounds have not been observed yet: approximate left edge
    // of `#agent-quick-model` to the left of Context + Usage + Send controls.
    rawTriggerLeft = (safeContainerW - safePad) - 348;
  }

  const maxMainLeft = Math.max(safeMargin, safeContainerW - safeMainW - safeMargin);
  const mainLeft = Math.min(maxMainLeft, Math.max(safeMargin, Math.round(rawTriggerLeft)));
  const mainRight = mainLeft + safeMainW;

  if (!submenuKey) {
    return {
      mainLeft,
      mainWidth: safeMainW,
      subSide: null,
      subLeft: null,
      subWidth: 0,
      subWrapLeft: null,
      subWrapPadLeft: 0,
      subWrapPadRight: 0,
    };
  }

  const widthsObj = submenuWidths && typeof submenuWidths === "object" ? submenuWidths : MODEL_SUBMENU_WIDTHS;
  const preferredSubW = Math.max(
    180,
    Number(widthsObj[submenuKey]) || MODEL_SUBMENU_WIDTHS[submenuKey] || MODEL_POPOVER_MAIN_WIDTH,
  );
  const maxKnownSubW = Math.max(
    preferredSubW,
    ...Object.values(widthsObj).map((w) => Number(w) || 0),
  );

  const spaceRight = Math.max(0, safeContainerW - safeMargin - mainRight);
  const spaceLeft = Math.max(0, mainLeft - safeMargin);
  const subSide = spaceRight >= maxKnownSubW + safeGap
    ? "right"
    : spaceLeft >= maxKnownSubW + safeGap
      ? "left"
      : spaceRight >= spaceLeft
        ? "right"
        : "left";

  const sideSpace = subSide === "right" ? spaceRight : spaceLeft;
  let subWidth;
  let subLeft;
  let subWrapLeft;
  let subWrapPadLeft = 0;
  let subWrapPadRight = 0;

  if (sideSpace >= preferredSubW + safeGap) {
    subWidth = preferredSubW;
    if (subSide === "right") {
      subLeft = mainRight + safeGap;
      subWrapLeft = mainRight;
      subWrapPadLeft = safeGap;
    } else {
      subLeft = mainLeft - safeGap - subWidth;
      subWrapLeft = subLeft;
      subWrapPadRight = safeGap;
    }
  } else if (sideSpace >= 200 + safeGap) {
    subWidth = Math.min(preferredSubW, Math.floor(sideSpace - safeGap));
    if (subSide === "right") {
      subLeft = mainRight + safeGap;
      subWrapLeft = mainRight;
      subWrapPadLeft = safeGap;
    } else {
      subLeft = mainLeft - safeGap - subWidth;
      subWrapLeft = subLeft;
      subWrapPadRight = safeGap;
    }
  } else {
    subWidth = Math.min(preferredSubW, maxCardW);
    const maxSubLeft = Math.max(safeMargin, safeContainerW - subWidth - safeMargin);
    const rawSubLeft = subSide === "right" ? mainRight + safeGap : mainLeft - safeGap - subWidth;
    subLeft = Math.min(maxSubLeft, Math.max(safeMargin, Math.round(rawSubLeft)));
    subWrapLeft = subLeft;
  }

  return {
    mainLeft,
    mainWidth: safeMainW,
    subSide,
    subLeft,
    subWidth,
    subWrapLeft,
    subWrapPadLeft,
    subWrapPadRight,
  };
}

/**
 * Determine whether the grace close timer should dismiss the hover-opened model submenu.
 */
export function shouldCloseModelSubmenu({
  activeQuickMenu = null,
  modelSubmenu = null,
  hoveredRow = null,
  submenuHovered = false,
  filterFocused = false,
} = {}) {
  if (activeQuickMenu !== "model") return false;
  if (!modelSubmenu) return false;
  if (Boolean(hoveredRow)) return false;
  if (Boolean(submenuHovered)) return false;
  if (modelSubmenu === "model" && Boolean(filterFocused)) return false;
  return true;
}

export const EFFORT_OPTIONS = Object.freeze([
  { id: "low", label: "Low" },
  { id: "medium", label: "Medium" },
  { id: "high", label: "High" },
  { id: "xhigh", label: "Xhigh" },
  { id: "max", label: "Max" },
]);

export const MODE_OPTIONS = Object.freeze([
  { id: "manual", label: "Manual", shortLabel: "Manual", desc: "Always ask before making changes", command: "" },
  { id: "accept-edits", label: "Accept edits", shortLabel: "Accept edits", desc: "Automatically accept all file edits", command: "" },
  { id: "plan", label: "Plan", shortLabel: "Plan", desc: "Create a plan before making changes", command: "/plan" },
  { id: "auto", label: "Auto", shortLabel: "Auto", desc: "Handle permission decisions automatically", command: "" },
  { id: "bypass", label: "Bypass permissions", shortLabel: "Bypass permissions", desc: "Accept all permissions", command: "" },
]);

const EFFORT_RANK = new Map([
  ["low", 1],
  ["medium", 2],
  ["high", 3],
  ["xhigh", 4],
  ["max", 5],
]);

export function formatEffortLabel(effortId) {
  const k = String(effortId || "").trim().toLowerCase();
  if (!k || k === "default") return "Default";
  const found = EFFORT_OPTIONS.find((e) => e.id === k);
  return found ? found.label : k.charAt(0).toUpperCase() + k.slice(1);
}

export function getModeOption(modeId) {
  const k = String(modeId || "").trim().toLowerCase();
  return MODE_OPTIONS.find((m) => m.id === k) || MODE_OPTIONS[0];
}

/**
 * Strip trailing effort suffixes like `(Medium)` or `-xhigh` from a model label/id.
 */
export function splitModelAndEffort(label = "", id = "") {
  const rawLabel = String(label || "").trim();
  const rawId = String(id || "").trim();
  const labelMatch = /^(.*?)\s*\(\s*(low|medium|high|xhigh|max)\s*\)\s*$/i.exec(rawLabel);
  const idMatch = /^(.+?)[-_](low|medium|high|xhigh|max)$/i.exec(rawId);
  const effort = (labelMatch?.[2] || idMatch?.[2] || "").toLowerCase();
  const baseLabel = (labelMatch?.[1] || rawLabel || idMatch?.[1] || rawId).trim();
  const baseId = (idMatch?.[1] || rawId || baseLabel).trim();
  return { baseLabel, baseId, effort };
}

/**
 * Group effort-suffixed model variants (e.g. Gemini Helium Low/Medium/High/Xhigh)
 * into clean deduplicated model families while keeping non-variant models intact.
 */
export function groupModelsByFamily(models = [], { activeModelId = "", defaultModelId = "" } = {}) {
  const list = Array.isArray(models) ? models : [];
  const activeLower = String(activeModelId || "").trim().toLowerCase();
  const defaultLower = String(defaultModelId || "").trim().toLowerCase();
  const families = [];
  const byKey = new Map();

  for (const m of list) {
    if (!m || !m.id) continue;
    const { baseLabel, baseId, effort } = splitModelAndEffort(m.label, m.id);
    const key = effort ? baseId.toLowerCase() : String(m.id).trim().toLowerCase();
    let fam = byKey.get(key);
    if (!fam) {
      fam = {
        key,
        id: m.id,
        label: baseLabel || m.label || m.id,
        desc: m.desc || m.id,
        section: m.section || "",
        defaultEffort: typeof m.defaultEffort === "string" ? m.defaultEffort.trim().toLowerCase() : "",
        variants: [],
        isActive: false,
        isDefault: false,
      };
      byKey.set(key, fam);
      families.push(fam);
    }
    if (effort) {
      if (!fam.variants.some((v) => v.effort === effort)) {
        fam.variants.push({
          effort,
          label: formatEffortLabel(effort),
          id: m.id,
          desc: m.desc || m.id,
        });
      }
      if (String(m.id).trim().toLowerCase() === defaultLower) {
        fam.isDefault = true;
        fam.id = m.id;
        fam.defaultEffort = effort;
      }
      if (String(m.id).trim().toLowerCase() === activeLower) {
        fam.isActive = true;
        fam.id = m.id;
      }
    } else {
      if (String(m.id).trim().toLowerCase() === defaultLower) fam.isDefault = true;
      if (String(m.id).trim().toLowerCase() === activeLower) fam.isActive = true;
    }
  }

  for (const fam of families) {
    if (fam.variants.length > 0) {
      fam.variants.sort((a, b) => (EFFORT_RANK.get(a.effort) || 99) - (EFFORT_RANK.get(b.effort) || 99));
      if (!fam.isActive && !fam.isDefault) {
        const med = fam.variants.find((v) => v.effort === "medium");
        fam.id = (med || fam.variants[0]).id;
      }
    }
  }
  return families;
}

/**
 * Parse MCP server entries from common CLI JSON configs (`mcpServers` or `mcp`).
 */
export function parseMcpServersFromConfig(rawJson, source = "") {
  if (!rawJson) return [];
  let doc;
  try {
    doc = typeof rawJson === "string" ? JSON.parse(rawJson) : rawJson;
  } catch {
    return [];
  }
  if (!doc || typeof doc !== "object") return [];
  const maps = [doc.mcpServers, doc.mcp];
  const disabledSet = new Set(
    Array.isArray(doc.disabledMcpjsonServers)
      ? doc.disabledMcpjsonServers.map((s) => String(s).trim().toLowerCase())
      : [],
  );
  const out = [];
  const seen = new Set();
  for (const map of maps) {
    if (!map || typeof map !== "object" || Array.isArray(map)) continue;
    for (const [rawName, cfg] of Object.entries(map)) {
      const name = String(rawName || "").trim();
      if (!name) continue;
      const key = name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      const explicitDisabled =
        (cfg && typeof cfg === "object" && (cfg.disabled === true || cfg.enabled === false)) ||
        disabledSet.has(key);
      out.push({ name, enabled: !explicitDisabled, source });
    }
  }
  return out;
}

export function buildEffortSwitchCommand(providerKind, effortId, variantModelId = "") {
  if (variantModelId) return `/model ${variantModelId}`;
  const eff = String(effortId || "").trim().toLowerCase();
  if (!eff || eff === "default") return "";
  if (providerKind === "claude") return `/effort ${eff}`;
  return "";
}

export function buildModeSwitchCommand(_providerKind, modeId) {
  return getModeOption(modeId).command || "";
}

/**
 * Infer approximate context window limit in tokens for the active model/provider.
 */
export function inferContextWindowLimit(modelId = "", providerKind = "") {
  const m = String(modelId || "").toLowerCase();
  const p = String(providerKind || "").toLowerCase();
  if (m.includes("1m") || m.includes("fable") || m.includes("gemini") || p === "agy" || p === "gemini") {
    return 1_000_000;
  }
  return 200_000;
}

/**
 * Estimate cumulative session API cost in USD from token usage counters.
 */
export function estimateApiCostUsd(usage, modelId = "") {
  if (!usage || typeof usage !== "object") return null;
  const inTok = Number(usage.totalInputTokens ?? usage.inputTokens) || 0;
  const outTok = Number(usage.totalOutputTokens ?? usage.outputTokens) || 0;
  const cacheRead = Number(usage.totalCacheReadTokens ?? usage.cacheReadTokens) || 0;
  const cacheWrite = Number(usage.totalCacheCreationTokens ?? usage.cacheCreationTokens) || 0;
  if (inTok + outTok + cacheRead + cacheWrite <= 0) return null;

  const m = String(modelId || "").toLowerCase();
  // Approximate per-1M-token rates (USD)
  let inRate = 3;
  let outRate = 15;
  if (m.includes("opus") || m.includes("fable")) {
    inRate = 15;
    outRate = 75;
  } else if (m.includes("haiku") || m.includes("flash") || m.includes("helium")) {
    inRate = 0.8;
    outRate = 4;
  }
  const cacheReadRate = inRate * 0.1;
  const cacheWriteRate = inRate * 1.25;
  const cost =
    (inTok * inRate + outTok * outRate + cacheRead * cacheReadRate + cacheWrite * cacheWriteRate) /
    1_000_000;
  return Number.isFinite(cost) ? cost : null;
}

function formatShortDurationMs(ms) {
  const abs = Math.max(0, Math.round(ms / 1000));
  if (abs < 60) return `${abs}s`;
  const mins = Math.round(abs / 60);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs}h`;
  return `${Math.round(hrs / 24)}d`;
}

/**
 * Summarize prompt cache and context window telemetry for the composer button and popover.
 */
export function summarizeContextWindow(
  parserState,
  { modelId = "", providerKind = "", nowMs = Date.now(), cacheTtlMs = 5 * 60 * 1000 } = {},
) {
  const usage = parserState?.usage || {};
  const lastIn = Number(usage.inputTokens) || 0;
  const lastOut = Number(usage.outputTokens) || 0;
  const lastCacheRead = Number(usage.cacheReadTokens) || 0;
  const lastCacheCreate = Number(usage.cacheCreationTokens) || 0;

  const totalIn = Number(usage.totalInputTokens ?? lastIn) || 0;
  const totalCacheRead = Number(usage.totalCacheReadTokens ?? lastCacheRead) || 0;
  const totalCacheCreate = Number(usage.totalCacheCreationTokens ?? lastCacheCreate) || 0;

  const usedTokens = lastIn + lastCacheRead + lastCacheCreate + lastOut;
  const resolvedModel = modelId || String(usage.model || "");
  const totalTokens = inferContextWindowLimit(resolvedModel, providerKind);
  const availableTokens = Math.max(0, totalTokens - usedTokens);
  const compactsAtTokens = Math.round(totalTokens * 0.967);
  const usedPct = totalTokens > 0 && usedTokens > 0
    ? Math.min(100, Math.round((usedTokens / totalTokens) * 100))
    : 0;
  const hasData = usedTokens > 0 || totalIn + totalCacheRead + totalCacheCreate > 0;

  const lastPromptTotal = lastIn + lastCacheRead + lastCacheCreate;
  const lastPromptCachedPct = lastPromptTotal > 0
    ? Math.round((lastCacheRead / lastPromptTotal) * 100)
    : null;
  const sessionPromptTotal = totalIn + totalCacheRead + totalCacheCreate;
  const sessionCachedPct = sessionPromptTotal > 0
    ? Math.round((totalCacheRead / sessionPromptTotal) * 100)
    : null;

  const lastUsageAt = Number(usage.lastUsageAt) || 0;
  let cacheState = "none";
  let cacheLabel = "Not active";
  if (lastUsageAt > 0 && (lastCacheRead > 0 || lastCacheCreate > 0)) {
    const ageMs = Math.max(0, nowMs - lastUsageAt);
    if (ageMs < cacheTtlMs) {
      cacheState = "active";
      cacheLabel = `Active · ${formatShortDurationMs(cacheTtlMs - ageMs)} left`;
    } else {
      cacheState = "expired";
      cacheLabel = `Expired ${formatShortDurationMs(ageMs - cacheTtlMs)} ago`;
    }
  }

  const cost = estimateApiCostUsd(usage, resolvedModel);
  const estimatedCostLabel = cost === null
    ? ""
    : cost >= 1
      ? `$${Math.round(cost)}`
      : `$${cost.toFixed(2)}`;

  return {
    hasData,
    usedTokens,
    availableTokens,
    totalTokens,
    compactsAtTokens,
    usedPct,
    lastPromptCachedPct,
    sessionCachedPct,
    cacheState,
    cacheLabel,
    cacheExpired: cacheState === "expired",
    estimatedCostLabel,
  };
}

/**
 * Compute polygon vertices for a clockwise circular pie wedge starting at 12 o'clock.
 */
export function buildPieWedgePoints(pct, size = 12, radius = size / 2) {
  const num = Number(pct);
  if (!Number.isFinite(num) || num <= 0) return [];
  const clamped = num >= 100 ? 100 : Math.max(4, Math.min(99, num));
  const cx = size / 2;
  const cy = size / 2;
  const r = Math.max(0.5, Number(radius) || size / 2);
  const start = -Math.PI / 2;
  const sweep = (clamped / 100) * Math.PI * 2;
  const steps = Math.max(4, Math.ceil((clamped / 100) * 32));
  const points = [[cx, cy]];
  for (let i = 0; i <= steps; i += 1) {
    const theta = start + (sweep * i) / steps;
    points.push([cx + r * Math.cos(theta), cy + r * Math.sin(theta)]);
  }
  return points;
}

export const LOADING_INDICATOR_DELAY_MS = 150;
export const DEFAULT_TRANSCRIPT_CACHE_MAX_ENTRIES = 8;

/**
 * Bounded LRU cache storing parsed chat transcript state per `chatKey` so
 * switching back to a recently viewed chat renders immediately on frame 0
 * without flashing the empty "is ready" state or re-parsing from scratch.
 */
export function createChatTranscriptCache({ maxEntries = DEFAULT_TRANSCRIPT_CACHE_MAX_ENTRIES } = {}) {
  const cap = Math.max(1, Number(maxEntries) || DEFAULT_TRANSCRIPT_CACHE_MAX_ENTRIES);
  const map = new Map();

  return {
    get(key) {
      if (!key || !map.has(key)) return null;
      const entry = map.get(key);
      map.delete(key);
      map.set(key, entry);
      return entry;
    },
    set(key, snapshot) {
      if (!key || !snapshot || typeof snapshot !== "object") return;
      if (map.has(key)) map.delete(key);
      const seenIds = snapshot.seenRowIds instanceof Set
        ? new Set(snapshot.seenRowIds)
        : new Set(Array.isArray(snapshot.seenRowIds) ? snapshot.seenRowIds : []);
      map.set(key, {
        address: typeof snapshot.address === "string" && snapshot.address ? snapshot.address : null,
        sessionPath: typeof snapshot.sessionPath === "string" ? snapshot.sessionPath : null,
        sessionId: typeof snapshot.sessionId === "string" && snapshot.sessionId ? snapshot.sessionId : null,
        sessionPid: Number.isInteger(Number(snapshot.sessionPid)) && Number(snapshot.sessionPid) > 1 ? Number(snapshot.sessionPid) : null,
        agentApp: typeof snapshot.agentApp === "string" && snapshot.agentApp ? snapshot.agentApp : null,
        sessionSource: typeof snapshot.sessionSource === "string" ? snapshot.sessionSource : null,
        lastLocateAt: Number(snapshot.lastLocateAt) || 0,
        lastTranscriptFileSig: typeof snapshot.lastTranscriptFileSig === "string" ? snapshot.lastTranscriptFileSig : "",
        lastFallbackRaw: typeof snapshot.lastFallbackRaw === "string" ? snapshot.lastFallbackRaw : "",
        parserState: snapshot.parserState && typeof snapshot.parserState === "object" ? snapshot.parserState : null,
        groupedItems: Array.isArray(snapshot.groupedItems) ? snapshot.groupedItems : [],
        visibleLimit: Number(snapshot.visibleLimit) > 0 ? Number(snapshot.visibleLimit) : DEFAULT_INITIAL_WINDOW,
        hasLoadedInitialRows: Boolean(snapshot.hasLoadedInitialRows),
        seenRowIds: seenIds,
      });
      while (map.size > cap) {
        const oldest = map.keys().next().value;
        if (oldest === undefined) break;
        map.delete(oldest);
      }
    },
    has(key) {
      return Boolean(key && map.has(key));
    },
    delete(key) {
      if (!key) return false;
      return map.delete(key);
    },
    entries() {
      return Array.from(map.entries());
    },
    keys() {
      return Array.from(map.keys());
    },
    clear() {
      map.clear();
    },
    size() {
      return map.size;
    },
  };
}

/**
 * Decide what the chat viewport should render:
 * - `"messages"` when rows are available
 * - `"loading_clean"` during fast cold loads (< `slowLoadingDelayMs`) to avoid any flash
 * - `"loading_indicator"` when a cold load takes >= `slowLoadingDelayMs`
 * - `"ready"` only once initial transcript loading has completed and the session is truly empty
 */
export function resolveEmptyViewportState({
  visibleRowCount = 0,
  loadingTranscript = false,
  loadingStartedAt = 0,
  now = Date.now(),
  slowLoadingDelayMs = LOADING_INDICATOR_DELAY_MS,
} = {}) {
  if (Number(visibleRowCount) > 0) return "messages";
  if (loadingTranscript) {
    const started = Number(loadingStartedAt) || 0;
    const delay = Math.max(0, Number(slowLoadingDelayMs) || 0);
    if (started > 0 && (Number(now) - started) >= delay) {
      return "loading_indicator";
    }
    return "loading_clean";
  }
  return "ready";
}

export function canArmMascotEmptyReady({
  activeAgentKey = null,
  visibleRowCount = 0,
  emptyState = "ready",
  hasActiveFlight = false,
  playedChatKey = null,
  isSending = false,
  hasPendingUserMessages = false,
} = {}) {
  if (!activeAgentKey) return false;
  if (Number(visibleRowCount) > 0) return false;
  if (emptyState !== "ready") return false;
  if (hasActiveFlight) return false;
  if (playedChatKey && playedChatKey === activeAgentKey) return false;
  if (isSending || hasPendingUserMessages) return false;
  return true;
}

/**
 * Normalize a command delivered by Herdr's `nextCommand()`.
 */
export function parseModCommandName(rawCmd) {
  if (typeof rawCmd === "string") return rawCmd.trim().toLowerCase();
  if (rawCmd && typeof rawCmd === "object") {
    const val = rawCmd.name ?? rawCmd.command ?? "";
    return typeof val === "string" ? val.trim().toLowerCase() : "";
  }
  return "";
}

/**
 * Return true when a `nextCommand()` payload requests toggling between
 * the Agent Chat view and the raw Terminal view (bound to `ctrl-t`).
 */
export function isToggleChatViewCommand(rawCmd) {
  const name = parseModCommandName(rawCmd);
  return name === "toggle" || name === "agent-chat.toggle" || name === "agent-chat:toggle";
}

/**
 * Determine whether a GPUI `ScrollHandle` is currently near the bottom edge.
 * Handles both negative GPUI `offset.y` (`-scrollTop`) and positive `scrollTop`.
 * Returns `null` when layout metrics are unavailable (`height <= 0`) so callers
 * never falsely assume the user is at the bottom and yank their reading view.
 */
export function computeIsNearBottom(offset, viewportSize, contentSize, thresholdPx = 28) {
  const vpH = Number(viewportSize?.height) || 0;
  const csH = Number(contentSize?.height) || 0;
  if (vpH <= 0 || csH <= 0) return null;
  if (csH <= vpH + 4) return true;
  const scrollTop = Math.abs(Number(offset?.y) || 0);
  const safeThreshold = Math.max(0, Number(thresholdPx) || 28);
  return scrollTop + vpH >= csH - safeThreshold;
}

/**
 * Compute the starting slice index for `visibleRows`.
 * When `preserveTopAnchor` is true (user has finished initial load and may be reading
 * while new messages stream in), never advance `sliceStart` upward — preventing top-row
 * evictions that abruptly shift text upward under the user's eyes.
 */
export function computeStableVisibleWindowStart(
  totalCount,
  visibleLimit,
  { prevSliceStart = null, preserveTopAnchor = false } = {},
) {
  const total = Math.max(0, Math.floor(Number(totalCount) || 0));
  const limit = Math.max(1, Math.floor(Number(visibleLimit) || 60));
  const defaultStart = Math.max(0, total - limit);
  if (!preserveTopAnchor || prevSliceStart === null || prevSliceStart === undefined) {
    return defaultStart;
  }
  const prev = Math.max(0, Math.floor(Number(prevSliceStart) || 0));
  if (total === 0) return 0;
  return Math.min(prev, defaultStart);
}

/**
 * Decide whether an incoming transcript update should scroll to the bottom.
 * - Initial chat load and explicit requests (send message, clicking `Latest`) always scroll.
 * - During ongoing streaming: follows the bottom ONLY when the user is at the very bottom
 *   (`!userScrolledUp && nearBottom === true`), so new text pushes older text upward naturally.
 * - Whenever the user is scrolled up reading (`userScrolledUp` or `nearBottom !== true`),
 *   returns false so their reading viewport stays strictly anchored.
 */
export function shouldAutoScrollOnTranscriptUpdate({
  hasCompletedInitialScroll = false,
  isExplicitScrollRequest = false,
  userScrolledUp = false,
  nearBottom = null,
} = {}) {
  if (isExplicitScrollRequest) return true;
  if (!hasCompletedInitialScroll) return !userScrolledUp;
  if (userScrolledUp) return false;
  return nearBottom === true;
}

/**
 * Guard against transient 0-byte transcript reads (e.g., Windows atomic flush/rename)
 * wiping `parserState` / `groupedItems`, unmounting `#agent-chat-list`, and resetting
 * GPUI's scroll position to the very top. Requires `requiredEmptyReads` consecutive
 * empty reads before treating a previously populated transcript as cleared.
 */
export function shouldIgnoreTransientEmptyTranscriptRead({
  prevByteOffset = 0,
  prevItemCount = 0,
  nextLength = 0,
  consecutiveEmptyReads = 0,
  requiredEmptyReads = 2,
} = {}) {
  const prevBytes = Math.max(0, Number(prevByteOffset) || 0);
  const prevItems = Math.max(0, Number(prevItemCount) || 0);
  const nextLen = Math.max(0, Number(nextLength) || 0);
  if (prevBytes <= 0 || prevItems <= 0 || nextLen > 0) return false;
  const seen = Math.max(0, Math.floor(Number(consecutiveEmptyReads) || 0));
  const needed = Math.max(1, Math.floor(Number(requiredEmptyReads) || 2));
  return seen < needed;
}

/**
 * Detect an unintended single-step jump to the very top (`offset.y <= 4`) while the user
 * was pinned at the bottom during a transcript update or `working -> done` layout settle,
 * with zero recent wheel/pointer/checkpoint/load-earlier input.
 */
export function detectUnexpectedScrollTopReset({
  hasCompletedInitialScroll = false,
  userScrolledUp = false,
  prevNearBottom = false,
  prevOffsetY = 0,
  curOffset = null,
  viewportSize = null,
  contentSize = null,
  now = 0,
  lastSettleActivityAt = 0,
  lastUserScrollInputAt = 0,
  settleWindowMs = 1500,
  userInputGraceMs = 1200,
} = {}) {
  if (!hasCompletedInitialScroll || userScrolledUp || !prevNearBottom) return false;
  const prevY = Math.abs(Number(prevOffsetY) || 0);
  if (prevY < 120) return false;

  const vpH = Number(viewportSize?.height) || 0;
  const csH = Number(contentSize?.height) || 0;
  if (vpH <= 0 || csH <= vpH + 80) return false;

  const curY = Math.abs(Number(curOffset?.y) || 0);
  if (curY > 4) return false;

  const tNow = Number(now) || 0;
  const settleAt = Number(lastSettleActivityAt) || 0;
  if (settleAt <= 0 || tNow < settleAt || (tNow - settleAt) > settleWindowMs) {
    return false;
  }

  const inputAt = Number(lastUserScrollInputAt) || 0;
  if (inputAt > 0 && tNow >= inputAt && (tNow - inputAt) <= userInputGraceMs) {
    return false;
  }

  return true;
}

/**
 * Decide whether the floating `Latest` jump button should be visible.
 */
export function shouldShowJumpToLatest({
  visibleRowCount = 0,
  userScrolledUp = false,
  hasUnreadBelow = false,
  nearBottom = null,
} = {}) {
  if (Number(visibleRowCount) <= 0) return false;
  if (nearBottom === true) return false;
  if (nearBottom === false) return true;
  return Boolean(userScrolledUp || hasUnreadBelow);
}

/**
 * Decide whether a newly submitted composer message should be queued instead of
 * dispatched immediately (slash commands always execute directly).
 */
export function shouldQueueComposerMessage({
  agentStatus = "",
  isSending = false,
  isSlash = false,
} = {}) {
  if (isSlash) return false;
  return agentStatus === "working" || Boolean(isSending);
}

/**
 * Decide whether the next queued message for a chat can be automatically dispatched.
 */
export function canAutoFlushQueuedMessage({
  agentStatus = "",
  isSending = false,
  isFlushing = false,
  hasBlockedCard = false,
  hasQueued = false,
} = {}) {
  if (!hasQueued || isSending || isFlushing || hasBlockedCard) return false;
  const st = String(agentStatus || "").toLowerCase();
  if (st === "working" || st === "blocked") return false;
  return true;
}

/**
 * Decide whether an auto-flush of the NEXT queued message must pause while waiting
 * for the agent terminal to transition into `working` after a prior auto-flushed
 * queued message was just dispatched on `done`/`idle`.
 */
export function shouldDeferQueueAutoFlush({
  now = 0,
  queueFlushAwaitingWorkUntil = 0,
  agentStatus = "",
  awaitingReplyUntil = 0,
} = {}) {
  const tNow = Number(now) || 0;
  const flushHoldUntil = Number(queueFlushAwaitingWorkUntil) || 0;
  if (flushHoldUntil > 0 && tNow < flushHoldUntil) return true;
  const st = String(agentStatus || "").toLowerCase();
  const agentDoneOrIdle = st === "done" || st === "idle" || st === "ready";
  if (!agentDoneOrIdle && tNow < (Number(awaitingReplyUntil) || 0)) return true;
  return false;
}

/**
 * Decide whether incoming transcript chunks belong to a freshly dispatched user/queued
 * prompt whose first reply should stay scrolled into view unless the user scrolled up.
 */
export function shouldFollowDispatchedReply({
  followChatKey = null,
  activeChatKey = null,
  userScrolledUp = false,
} = {}) {
  if (!followChatKey || !activeChatKey || userScrolledUp) return false;
  return followChatKey === activeChatKey;
}

/**
 * Format a compact single-line preview for a queued message card.
 */
export function formatQueuedMessagePreview(rawText, attachments = [], maxChars = 140) {
  const flat = String(rawText || "").replace(/\s+/g, " ").trim();
  const limit = Math.max(24, Number(maxChars) || 140);
  if (flat) {
    return flat.length > limit ? `${flat.slice(0, limit - 1).trimEnd()}…` : flat;
  }
  const files = Array.isArray(attachments) ? attachments.filter(Boolean) : [];
  if (files.length === 1) {
    return `Attachment: ${basenameOf(files[0])}`;
  }
  if (files.length > 1) {
    return `${files.length} attachments (${basenameOf(files[0])}, …)`;
  }
  return "";
}

/**
 * Bounded per-chat FIFO queue store for user messages submitted while an agent is working.
 * Strictly isolated by `chatKey` (`tabId::agentAddress`) so queued messages never bleed across chats.
 */
export function createMessageQueueStore({ maxChats = 24, maxPerChat = 12 } = {}) {
  const capChats = Math.max(1, Number(maxChats) || 24);
  const capItems = Math.max(1, Number(maxPerChat) || 12);
  const byChat = new Map();
  let seq = 0;

  const touchChat = (chatKey, list) => {
    if (byChat.has(chatKey)) byChat.delete(chatKey);
    if (list.length > 0) {
      byChat.set(chatKey, list);
      while (byChat.size > capChats) {
        const oldest = byChat.keys().next().value;
        if (oldest === undefined) break;
        byChat.delete(oldest);
      }
    }
  };

  return {
    enqueue(chatKey, { rawText = "", attachments = [], text = "", now = Date.now() } = {}) {
      if (!chatKey || !String(text || "").trim()) return null;
      seq += 1;
      const item = {
        id: `q-${now}-${seq}`,
        rawText: String(rawText || ""),
        attachments: Array.isArray(attachments) ? [...attachments] : [],
        text: String(text),
        createdAt: Number(now) || Date.now(),
      };
      const prev = byChat.get(chatKey) || [];
      const next = prev.length >= capItems ? [...prev.slice(prev.length - capItems + 1), item] : [...prev, item];
      touchChat(chatKey, next);
      return item;
    },

    unshift(chatKey, item) {
      if (!chatKey || !item || !item.id) return false;
      const prev = byChat.get(chatKey) || [];
      if (prev.some((x) => x.id === item.id)) return false;
      const next = [item, ...prev].slice(0, capItems);
      touchChat(chatKey, next);
      return true;
    },

    list(chatKey) {
      if (!chatKey) return [];
      const arr = byChat.get(chatKey);
      return arr ? arr.map((it) => ({ ...it, attachments: [...it.attachments] })) : [];
    },

    count(chatKey) {
      if (!chatKey) return 0;
      return byChat.get(chatKey)?.length || 0;
    },

    peek(chatKey) {
      if (!chatKey) return null;
      const arr = byChat.get(chatKey);
      return arr && arr.length > 0 ? { ...arr[0], attachments: [...arr[0].attachments] } : null;
    },

    shift(chatKey) {
      if (!chatKey) return null;
      const arr = byChat.get(chatKey);
      if (!arr || arr.length === 0) return null;
      const [first, ...rest] = arr;
      touchChat(chatKey, rest);
      return { ...first, attachments: [...first.attachments] };
    },

    remove(chatKey, itemId) {
      if (!chatKey || !itemId) return null;
      const arr = byChat.get(chatKey);
      if (!arr || arr.length === 0) return null;
      const idx = arr.findIndex((it) => it.id === itemId);
      if (idx < 0) return null;
      const removed = arr[idx];
      const next = [...arr.slice(0, idx), ...arr.slice(idx + 1)];
      touchChat(chatKey, next);
      return { ...removed, attachments: [...removed.attachments] };
    },

    clearChat(chatKey) {
      if (!chatKey) return;
      byChat.delete(chatKey);
    },

    clearAll() {
      byChat.clear();
    },

    chatKeys() {
      return Array.from(byChat.keys());
    },
  };
}

export const DEFAULT_SEND_ACTIONS = [
  {
    id: "plan",
    name: "Plan",
    prompt: "Create a concise, step-by-step implementation plan before making any edits. List the files to change, risks, and verification steps.",
  },
  {
    id: "implement",
    name: "Implement",
    prompt: "Implement the requested change directly, following repository conventions, and run the relevant tests to verify.",
  },
  {
    id: "review",
    name: "Review",
    prompt: "Review the code or changes carefully for bugs, edge cases, regressions, and adherence to project invariants.",
  },
];

export function normalizeSendActions(raw) {
  if (!Array.isArray(raw)) {
    return DEFAULT_SEND_ACTIONS.map((a) => ({ ...a }));
  }
  const out = [];
  const seenIds = new Set();
  for (let i = 0; i < raw.length; i += 1) {
    const item = raw[i];
    if (!item || typeof item !== "object") continue;
    const name = typeof item.name === "string" ? item.name.trim() : "";
    const prompt = typeof item.prompt === "string" ? item.prompt.trim() : "";
    if (!name || !prompt) continue;
    let id = typeof item.id === "string" ? item.id.trim() : "";
    if (!id || seenIds.has(id)) {
      id = `action-${i + 1}`;
      while (seenIds.has(id)) id = `${id}-x`;
    }
    seenIds.add(id);
    out.push({ id, name: name.slice(0, 48), prompt });
  }
  return out;
}

/**
 * Determine whether the active chat is still on its first user interaction.
 * Returns true only when no user turns exist in groupedItems and no optimistic
 * user messages are pending for the active chatKey.
 */
export function isFirstChatInteraction({ groupedItems = [], pendingUserMessages = null, chatKey = "" } = {}) {
  if (Array.isArray(groupedItems)) {
    for (const item of groupedItems) {
      if (item?.kind === "user") return false;
    }
  }
  if (chatKey && pendingUserMessages && typeof pendingUserMessages.get === "function") {
    const pending = pendingUserMessages.get(chatKey);
    if (Array.isArray(pending) && pending.length > 0) return false;
  }
  return true;
}

/**
 * Combine a preconfigured action prompt with the user's composer input.
 * Supports optional `{{input}}` placeholder replacement; otherwise appends
 * user input after a blank line.
 */
export function composeActionMessage(actionPrompt, userInput) {
  const prompt = typeof actionPrompt === "string" ? actionPrompt.trim() : "";
  const input = typeof userInput === "string" ? userInput.trim() : "";
  if (!prompt) return input;
  if (!input) return prompt;
  if (prompt.includes("{{input}}")) {
    return prompt.split("{{input}}").join(input);
  }
  return `${prompt}\n\n${input}`;
}

const DEFAULT_CHAT_ACTIVITY = Object.freeze({
  sending: false,
  awaitingReplyUntil: 0,
  workingStartedAt: 0,
  observedWorking: false,
  queueFlushAwaitingWorkUntil: 0,
});

function isIdleChatActivity(entry) {
  return (
    !entry ||
    (!entry.sending &&
      !(entry.awaitingReplyUntil > 0) &&
      !(entry.workingStartedAt > 0) &&
      !entry.observedWorking &&
      !(entry.queueFlushAwaitingWorkUntil > 0))
  );
}

function normalizePositiveTs(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * Bounded per-chat activity/dispatch lifecycle store isolated by `chatKey` (`tabId::agentAddress`).
 * Prevents in-flight sends, awaiting-reply windows, working elapsed timers, and queue flush holds
 * from leaking across sessions when switching agents.
 */
export function createChatActivityStore({ maxChats = 24 } = {}) {
  const capChats = Math.max(1, Number(maxChats) || 24);
  const byChat = new Map();

  const evictIfNeeded = () => {
    while (byChat.size > capChats) {
      let victim = null;
      for (const [k, v] of byChat.entries()) {
        if (!v?.sending) {
          victim = k;
          break;
        }
      }
      if (victim === null) {
        victim = byChat.keys().next().value;
      }
      if (victim === undefined || victim === null) break;
      byChat.delete(victim);
    }
  };

  const touchChat = (chatKey, entry) => {
    if (!chatKey) return;
    if (byChat.has(chatKey)) byChat.delete(chatKey);
    if (!isIdleChatActivity(entry)) {
      byChat.set(chatKey, entry);
      evictIfNeeded();
    }
  };

  const ensureCopy = (chatKey) => {
    const existing = chatKey ? byChat.get(chatKey) : null;
    return existing ? { ...existing } : { ...DEFAULT_CHAT_ACTIVITY };
  };

  return {
    get(chatKey) {
      return ensureCopy(chatKey);
    },

    beginSend(chatKey, { now = Date.now(), awaitingMs = 12000 } = {}) {
      if (!chatKey) return;
      const entry = ensureCopy(chatKey);
      const ts = normalizePositiveTs(now) || Date.now();
      const holdMs = Math.max(0, Number(awaitingMs) || 0);
      entry.sending = true;
      entry.workingStartedAt = ts;
      entry.awaitingReplyUntil = ts + holdMs;
      entry.observedWorking = false;
      touchChat(chatKey, entry);
    },

    finishSend(chatKey, { succeeded = false, isSlash = false, now = Date.now(), awaitingMs = 12000 } = {}) {
      if (!chatKey) return;
      const entry = ensureCopy(chatKey);
      entry.sending = false;
      if (succeeded && !isSlash) {
        const ts = normalizePositiveTs(now) || Date.now();
        const holdMs = Math.max(0, Number(awaitingMs) || 0);
        entry.awaitingReplyUntil = Math.max(entry.awaitingReplyUntil || 0, ts + holdMs);
      }
      touchChat(chatKey, entry);
    },

    failSend(chatKey) {
      if (!chatKey) return;
      byChat.delete(chatKey);
    },

    syncAgentStatus(chatKey, { status = null, since = 0, now = Date.now() } = {}) {
      if (!chatKey) return;
      const hasEntry = byChat.has(chatKey);
      if (status !== "working" && !hasEntry) return;
      const entry = ensureCopy(chatKey);
      const ts = normalizePositiveTs(now) || Date.now();
      if (status === "working") {
        entry.queueFlushAwaitingWorkUntil = 0;
        if (!entry.sending) {
          entry.observedWorking = true;
        }
        if (!entry.workingStartedAt) {
          const parsedSince = normalizePositiveTs(since);
          entry.workingStartedAt = parsedSince || ts;
        }
      } else if (!entry.sending) {
        if (entry.observedWorking) {
          entry.awaitingReplyUntil = 0;
          entry.workingStartedAt = 0;
          entry.observedWorking = false;
        } else if (ts >= (entry.awaitingReplyUntil || 0)) {
          entry.awaitingReplyUntil = 0;
          entry.workingStartedAt = 0;
        }
      }
      touchChat(chatKey, entry);
    },

    clearAwaitingReply(chatKey) {
      if (!chatKey || !byChat.has(chatKey)) return;
      const entry = ensureCopy(chatKey);
      entry.awaitingReplyUntil = 0;
      touchChat(chatKey, entry);
    },

    setAwaitingReplyUntil(chatKey, until) {
      if (!chatKey) return;
      const val = normalizePositiveTs(until);
      if (val === 0 && !byChat.has(chatKey)) return;
      const entry = ensureCopy(chatKey);
      entry.awaitingReplyUntil = val;
      touchChat(chatKey, entry);
    },

    setWorkingStartedAt(chatKey, ts) {
      if (!chatKey) return;
      const val = normalizePositiveTs(ts);
      if (val === 0 && !byChat.has(chatKey)) return;
      const entry = ensureCopy(chatKey);
      entry.workingStartedAt = val;
      touchChat(chatKey, entry);
    },

    setQueueFlushAwaitingWorkUntil(chatKey, until) {
      if (!chatKey) return;
      const val = normalizePositiveTs(until);
      if (val === 0 && !byChat.has(chatKey)) return;
      const entry = ensureCopy(chatKey);
      entry.queueFlushAwaitingWorkUntil = val;
      touchChat(chatKey, entry);
    },

    isSending(chatKey) {
      return Boolean(chatKey && byChat.get(chatKey)?.sending);
    },

    isAddressSending(address) {
      const target = typeof address === "string" ? address.trim() : "";
      if (!target) return false;
      for (const [k, v] of byChat.entries()) {
        if (v?.sending && extractAddressFromChatKey(k) === target) {
          return true;
        }
      }
      return false;
    },

    getAwaitingReplyUntil(chatKey) {
      return chatKey ? (byChat.get(chatKey)?.awaitingReplyUntil || 0) : 0;
    },

    isAwaitingReply(chatKey, now = Date.now()) {
      const until = this.getAwaitingReplyUntil(chatKey);
      return until > 0 && now < until;
    },

    getWorkingStartedAt(chatKey) {
      return chatKey ? (byChat.get(chatKey)?.workingStartedAt || 0) : 0;
    },

    getQueueFlushAwaitingWorkUntil(chatKey) {
      return chatKey ? (byChat.get(chatKey)?.queueFlushAwaitingWorkUntil || 0) : 0;
    },

    delete(chatKey) {
      if (!chatKey) return;
      byChat.delete(chatKey);
    },

    clearAll() {
      byChat.clear();
    },

    keys() {
      return Array.from(byChat.keys());
    },

    size() {
      return byChat.size;
    },
  };
}
