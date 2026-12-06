// Pure viewport prompt parser for Approval & Question Cards when agent.status === "blocked".
// Zero GPUI/Herdr/FS imports.

import { stripAnsi, truncatePreview } from "./chat-logic.js";

const NUMBERED_OPTION_RE =
  /^\s*(?:([❯>›●•*])\s*)?(?:(\[[ xX✓✔]\]|[☐☑☒◯◉])\s+)?(\d+)\.\s+(?:(\[[ xX✓✔]\]|[☐☑☒◯◉])\s+)?(.+)$/;
const CHECKBOX_OPTION_RE = /^\s*(?:([❯>›●•*])\s*)?(\[[ xX✓✔]\]|[☐☑☒◯◉])\s+(.+)$/;
const CURSOR_GLYPH_RE = /[❯>›]/;
const CHECKED_GLYPH_RE = /(?:\[[xX✓✔]\]|[☑☒◉])/;
const MULTI_SELECT_HINT_RE = /\b(?:select all that apply|space to (?:toggle|select)|multi[- ]?select)\b/i;
const APPROVAL_HEADER_RE = /(?:do you want to (?:proceed|run|allow|make this edit)|wants to run|allow\s+(?:this|command|tool)|permission required|approve)/i;

function buildArrowMoves(fromPos, toPos) {
  const delta = toPos - fromPos;
  if (delta > 0) return Array(delta).fill("Down");
  if (delta < 0) return Array(-delta).fill("Up");
  return [];
}

/**
 * Parse terminal viewport lines (from terminalRows or `hc read --lines 0`) into an
 * actionable Approval Card or Question Card when the agent is waiting for user input.
 */
export function parseBlockedCard(viewportTextOrLines, agentKind = "claude") {
  const rawLines = Array.isArray(viewportTextOrLines)
    ? viewportTextOrLines.map((l) => stripAnsi(l))
    : stripAnsi(viewportTextOrLines || "").split("\n");

  const lines = rawLines.map((l) => l.replace(/\s+$/, ""));
  // Focus on the bottom 45 non-empty-ish lines where active prompts live
  const tail = lines.slice(-45);

  const numbered = [];
  const checkboxes = [];
  for (let i = 0; i < tail.length; i += 1) {
    const line = tail[i];
    const m = NUMBERED_OPTION_RE.exec(line);
    if (m) {
      const box = m[2] || m[4] || "";
      numbered.push({
        lineIdx: i,
        index: Number(m[3]),
        label: m[5].trim(),
        selected: Boolean(m[1] && CURSOR_GLYPH_RE.test(m[1])),
        hasCheckbox: Boolean(box),
        checked: Boolean(box && CHECKED_GLYPH_RE.test(box)),
      });
      continue;
    }
    const cm = CHECKBOX_OPTION_RE.exec(line);
    if (cm) {
      checkboxes.push({
        lineIdx: i,
        index: checkboxes.length + 1,
        label: cm[3].trim(),
        selected: Boolean(cm[1] && CURSOR_GLYPH_RE.test(cm[1])),
        hasCheckbox: true,
        checked: CHECKED_GLYPH_RE.test(cm[2]),
      });
    }
  }

  // Keep only the last contiguous/near-contiguous numbered block starting at 1,
  // or fall back to an unnumbered checkbox list for multi-select prompts.
  let block = extractLastOptionBlock(numbered);
  if (block.length < 2) {
    block = extractLastCheckboxBlock(checkboxes);
  }
  if (block.length >= 2) {
    const firstIdx = block[0].lineIdx;
    const lastIdx = block[block.length - 1].lineIdx;
    const headerLines = tail
      .slice(Math.max(0, firstIdx - 12), firstIdx)
      .map((l) => l.trim())
      .filter((l) => l && !/^[─━═\-_╭╮╰╯│┌┐└┘]+$/.test(l));
    const footerLines = tail
      .slice(lastIdx + 1, Math.min(tail.length, lastIdx + 6))
      .map((l) => l.trim())
      .filter(Boolean);

    const headerText = headerLines.join("\n");
    const contextText = `${headerText}\n${footerLines.join("\n")}`;
    const labelsJoined = block.map((o) => o.label).join(" | ");
    const multiSelect =
      block.some((o) => o.hasCheckbox) || MULTI_SELECT_HINT_RE.test(contextText);
    const cursorPos = block.findIndex((o) => o.selected);

    const isApproval =
      !multiSelect &&
      (APPROVAL_HEADER_RE.test(headerText) ||
        (/\b(?:yes|allow)\b/i.test(labelsJoined) && /\b(?:no|deny|cancel|reject)\b/i.test(labelsJoined)));

    if (isApproval) {
      const title = pickApprovalTitle(headerLines, agentKind);
      const command = headerLines
        .filter((l) => l !== title && !APPROVAL_HEADER_RE.test(l))
        .join("\n");

      return {
        kind: "approval",
        title,
        command: truncatePreview(command, 1200),
        multiSelect: false,
        options: block.map((o, pos) => ({
          index: o.index,
          label: o.label,
          selected: o.selected,
          style: classifyOptionStyle(o.label, o.index),
          submitKeys:
            cursorPos >= 0
              ? [...buildArrowMoves(cursorPos, pos), "Enter"]
              : [String(o.index), "Enter"],
        })),
      };
    }

    const promptLine = headerLines[headerLines.length - 1] || "Choose an option";
    const allowCustom = block.some((o) => /type something|other|custom/i.test(o.label));
    return {
      kind: "question",
      title: multiSelect ? "Agent question (multi-select)" : "Agent question",
      prompt: promptLine,
      multiSelect,
      confirmKeys: multiSelect ? ["Enter"] : null,
      options: block.map((o, pos) => {
        const fromPos = cursorPos >= 0 ? cursorPos : 0;
        const navKeys = buildArrowMoves(fromPos, pos);
        if (multiSelect) {
          const toggleKeys = [...navKeys, "Space"];
          return {
            index: o.index,
            label: o.label,
            selected: o.selected,
            checked: o.checked,
            recommended: /\(recommended\)/i.test(o.label),
            toggleKeys,
            submitKeys: toggleKeys,
          };
        }
        return {
          index: o.index,
          label: o.label,
          selected: o.selected,
          checked: false,
          recommended: /\(recommended\)/i.test(o.label),
          submitKeys:
            cursorPos >= 0
              ? [...navKeys, "Enter"]
              : [String(o.index), "Enter"],
        };
      }),
      allowCustom,
    };
  }

  // Fallback: simple [y/N] or (y/n) approval line
  for (let i = tail.length - 1; i >= 0; i -= 1) {
    const line = tail[i].trim();
    if (!line) continue;
    if (/\[(y\/n|Y\/n|y\/N)\]|\((y\/n|Y\/n|y\/N)\)/.test(line)) {
      return {
        kind: "approval",
        title: "Permission required",
        command: truncatePreview(line, 400),
        multiSelect: false,
        options: [
          { index: 1, label: "Allow (y)", selected: true, style: "primary", submitKeys: ["y", "Enter"] },
          { index: 2, label: "Deny (n)", selected: false, style: "danger", submitKeys: ["n", "Enter"] },
        ],
      };
    }
  }

  return null;
}

function extractLastOptionBlock(numbered) {
  if (numbered.length === 0) return [];
  let start = -1;
  for (let i = numbered.length - 1; i >= 0; i -= 1) {
    if (numbered[i].index === 1) {
      start = i;
      break;
    }
  }
  if (start < 0) return [];
  const block = [numbered[start]];
  for (let i = start + 1; i < numbered.length; i += 1) {
    const prev = block[block.length - 1];
    const curr = numbered[i];
    if (curr.index === prev.index + 1 && curr.lineIdx - prev.lineIdx <= 3) {
      block.push(curr);
    } else {
      break;
    }
  }
  return block;
}

function extractLastCheckboxBlock(checkboxes) {
  if (checkboxes.length < 2) return [];
  const block = [checkboxes[checkboxes.length - 1]];
  for (let i = checkboxes.length - 2; i >= 0; i -= 1) {
    const next = block[0];
    const curr = checkboxes[i];
    if (next.lineIdx - curr.lineIdx <= 3) {
      block.unshift(curr);
    } else {
      break;
    }
  }
  return block.map((item, idx) => ({ ...item, index: idx + 1 }));
}

function pickApprovalTitle(headerLines, agentKind) {
  for (const line of headerLines) {
    if (/\b(?:bash|command|edit|write|read|tool|mcp)\b/i.test(line) && line.length <= 80) {
      return line;
    }
  }
  return agentKind === "agy" ? "Antigravity wants permission" : "Permission required";
}

function classifyOptionStyle(label, index) {
  const low = String(label || "").toLowerCase();
  if (/^\s*(?:no\b|deny|reject|cancel)/.test(low)) return "danger";
  if (index === 1 || /^\s*(?:yes\b|allow\s+once)/.test(low)) return "primary";
  return "secondary";
}
