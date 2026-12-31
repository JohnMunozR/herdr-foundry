// Pure incremental JSONL transcript parsers for Claude Code and Antigravity CLI (agy),
// plus ANSI-stripped terminal fallback. Zero GPUI/Herdr/FS imports.

import {
  classifyToolCategory,
  cleanInlineMarkdown,
  extractToolFilePath,
  stripAnsi,
  summarizeToolCall,
  truncatePreview,
  unwrapPastedContentTags,
} from "./chat-logic.js";

export const MAX_TRANSCRIPT_LINE_CHARS = 1_048_576;
export const MAX_PARTIAL_LINE_CHARS = 1_048_576;
export const MAX_TRANSCRIPT_ITEMS = 600;
export const MAX_TRANSCRIPT_READ_BYTES = 2 * 1024 * 1024;
export const MAX_FULL_READ_FALLBACK_BYTES = 8 * 1024 * 1024;

export function createParserState(kind = "claude") {
  return {
    kind,
    items: [],
    openTools: new Map(), // toolId -> ToolCallItem reference inside items
    usage: {
      inputTokens: 0,
      outputTokens: 0,
      cacheReadTokens: 0,
      cacheCreationTokens: 0,
      totalInputTokens: 0,
      totalOutputTokens: 0,
      totalCacheReadTokens: 0,
      totalCacheCreationTokens: 0,
      lastUsageAt: 0,
      model: "",
    },
    agy: {
      slot: new Map(),     // resultStepIndex -> toolId
      slotOf: new Map(),   // toolId -> resultStepIndex
      early: new Map(),    // resultStepIndex -> { text, error }
      injected: new Set(), // step indices that are neither USER_INPUT, PLANNER_RESPONSE, nor GENERIC
      callStep: new Map(), // toolId -> planner step_index
    },
    seq: 0,
    partialLine: "",
    skippingOversizedLine: false,
    byteOffset: 0,
    charOffset: 0,
  };
}

function parseTimestamp(value) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim()) {
    const ms = Date.parse(value);
    if (Number.isFinite(ms)) return ms;
  }
  return 0;
}

function formatJsonPreview(obj) {
  if (obj === undefined || obj === null) return "";
  if (typeof obj === "string") return truncatePreview(obj);
  try {
    return truncatePreview(JSON.stringify(obj, null, 2));
  } catch {
    return truncatePreview(String(obj));
  }
}

/**
 * Bound in-memory transcript items and open tracking maps so long-running sessions
 * stay well within QuickJS heap limits.
 */
export function pruneParserState(state, maxItems = MAX_TRANSCRIPT_ITEMS) {
  if (!state || !Array.isArray(state.items)) return state;
  const cap = Number.isFinite(Number(maxItems)) && Number(maxItems) > 0
    ? Math.trunc(Number(maxItems))
    : MAX_TRANSCRIPT_ITEMS;
  if (state.items.length > cap + 100) {
    const evictedCount = state.items.length - cap;
    const evicted = state.items.slice(0, evictedCount);
    state.items = state.items.slice(evictedCount);
    const evictedSet = new Set(evicted);
    if (state.openTools instanceof Map) {
      for (const [toolId, item] of state.openTools.entries()) {
        if (evictedSet.has(item)) {
          state.openTools.delete(toolId);
          const slotStep = state.agy?.slotOf?.get(toolId);
          if (slotStep !== undefined) {
            state.agy.slot.delete(slotStep);
            state.agy.slotOf.delete(toolId);
          }
          state.agy?.callStep?.delete(toolId);
        }
      }
    }
  }
  if (state.agy?.early instanceof Map && state.agy.early.size > 64) {
    const keys = Array.from(state.agy.early.keys());
    for (let i = 0; i < keys.length - 64; i += 1) {
      state.agy.early.delete(keys[i]);
    }
  }
  if (state.agy?.injected instanceof Set && state.agy.injected.size > 256) {
    const vals = Array.from(state.agy.injected.values());
    state.agy.injected = new Set(vals.slice(-256));
  }
  return state;
}

/**
 * Plan how to read a JSONL transcript without loading multi-megabyte files into memory.
 */
export function planTranscriptRead({
  fileSize,
  prevByteOffset = 0,
  hasState = false,
  maxTailBytes = MAX_TRANSCRIPT_READ_BYTES,
} = {}) {
  const size = Number.isFinite(Number(fileSize)) ? Math.max(0, Math.trunc(Number(fileSize))) : 0;
  const prev = Number.isFinite(Number(prevByteOffset)) ? Math.max(0, Math.trunc(Number(prevByteOffset))) : 0;
  const cap = Number.isFinite(Number(maxTailBytes)) && Number(maxTailBytes) > 0
    ? Math.trunc(Number(maxTailBytes))
    : MAX_TRANSCRIPT_READ_BYTES;

  if (size <= 0) {
    return {
      mode: "noop",
      startByte: 0,
      length: 0,
      resetState: Boolean(hasState && prev > 0),
      dropLeadingPartial: false,
    };
  }
  if (hasState && size === prev) {
    return {
      mode: "noop",
      startByte: size,
      length: 0,
      resetState: false,
      dropLeadingPartial: false,
    };
  }
  if (size <= cap) {
    return {
      mode: "full",
      startByte: 0,
      length: size,
      resetState: !hasState || size < prev,
      dropLeadingPartial: false,
    };
  }
  if (!hasState || size < prev || (size - prev) > cap) {
    const startByte = Math.max(0, size - cap);
    return {
      mode: "tail",
      startByte,
      length: size - startByte,
      resetState: true,
      dropLeadingPartial: startByte > 0,
    };
  }
  return {
    mode: "delta",
    startByte: prev,
    length: size - prev,
    resetState: false,
    dropLeadingPartial: false,
  };
}

/**
 * Build a PowerShell one-liner that reads a bounded UTF-8 byte slice using FileShare.ReadWrite
 * so active Windows CLI transcripts can be tailed without locking or full-file RAM spikes.
 */
export function buildWindowsTailReadScript(filePath, startByte = 0, length = MAX_TRANSCRIPT_READ_BYTES) {
  const escaped = String(filePath || "").replace(/'/g, "''");
  const start = Math.max(0, Math.trunc(Number(startByte) || 0));
  const len = Math.max(1, Math.trunc(Number(length) || MAX_TRANSCRIPT_READ_BYTES));
  return [
    `[Console]::OutputEncoding = [System.Text.Encoding]::UTF8`,
    `$p = '${escaped}'`,
    `$fs = [System.IO.File]::Open($p, [System.IO.FileMode]::Open, [System.IO.FileAccess]::Read, [System.IO.FileShare]::ReadWrite)`,
    `try {`,
    `  $start = [Math]::Min([int64]${start}, $fs.Length)`,
    `  $null = $fs.Seek($start, [System.IO.SeekOrigin]::Begin)`,
    `  $toRead = [int][Math]::Min([int64]${len}, $fs.Length - $start)`,
    `  if ($toRead -gt 0) {`,
    `    $buf = New-Object byte[] $toRead`,
    `    $read = 0`,
    `    while ($read -lt $toRead) {`,
    `      $n = $fs.Read($buf, $read, $toRead - $read)`,
    `      if ($n -le 0) { break }`,
    `      $read += $n`,
    `    }`,
    `    if ($read -gt 0) { [Console]::Out.Write([System.Text.Encoding]::UTF8.GetString($buf, 0, $read)) }`,
    `  }`,
    `} finally { $fs.Dispose() }`,
  ].join("; ");
}

/**
 * Feed an incremental UTF-8 text chunk into the parser state using single-pass newline scanning.
 * Avoids giant `combined.split("\n")` allocations and skips pathological oversized lines.
 */
export function feedTranscriptChunk(state, chunkText) {
  if (!state || typeof chunkText !== "string" || chunkText.length === 0) return state;

  let pos = 0;
  const len = chunkText.length;

  if (state.skippingOversizedLine) {
    const nl = chunkText.indexOf("\n", pos);
    if (nl === -1) {
      state.partialLine = "";
      return state;
    }
    state.skippingOversizedLine = false;
    state.partialLine = "";
    pos = nl + 1;
  }

  while (pos < len) {
    const nlIdx = chunkText.indexOf("\n", pos);
    if (nlIdx === -1) {
      const remLen = len - pos;
      const curPartialLen = typeof state.partialLine === "string" ? state.partialLine.length : 0;
      if (curPartialLen + remLen > MAX_PARTIAL_LINE_CHARS) {
        state.partialLine = "";
        state.skippingOversizedLine = true;
      } else {
        const tail = pos === 0 ? chunkText : chunkText.slice(pos);
        state.partialLine = curPartialLen > 0 ? state.partialLine + tail : tail;
      }
      break;
    }

    const segLen = nlIdx - pos;
    const prevPartial = typeof state.partialLine === "string" ? state.partialLine : "";
    state.partialLine = "";
    const totalLen = prevPartial.length + segLen;
    if (totalLen > MAX_TRANSCRIPT_LINE_CHARS) {
      pos = nlIdx + 1;
      continue;
    }

    const raw = prevPartial ? prevPartial + chunkText.slice(pos, nlIdx) : chunkText.slice(pos, nlIdx);
    pos = nlIdx + 1;
    const trimmed = raw.trim();
    if (!trimmed) continue;

    let obj;
    try {
      obj = JSON.parse(trimmed);
    } catch {
      continue;
    }
    if (!obj || typeof obj !== "object") continue;
    feedTranscriptObject(state, obj);
  }

  pruneParserState(state);
  return state;
}

export function feedTranscriptObject(state, obj) {
  if (isAgyRecord(obj)) {
    feedAgyObject(state, obj);
  } else {
    feedClaudeObject(state, obj);
  }
}

export function isAgyRecord(obj) {
  return (
    obj &&
    obj.uuid === undefined &&
    typeof obj.step_index === "number" &&
    typeof obj.type === "string" &&
    typeof obj.source === "string"
  );
}

// ---------------------------------------------------------------------------
// Claude Code JSONL adapter
// ---------------------------------------------------------------------------

function extractTextFromBlocks(content) {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .filter((b) => b && b.type === "text" && typeof b.text === "string")
    .map((b) => b.text)
    .join("\n");
}

function extractToolResultText(content) {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return formatJsonPreview(content);
  return content
    .map((b) => {
      if (typeof b === "string") return b;
      if (b?.type === "text" && typeof b.text === "string") return b.text;
      return formatJsonPreview(b);
    })
    .join("\n");
}

function extractXmlTagInner(text, tagName, useLastClose = false) {
  const openTag = `<${tagName}>`;
  const closeTag = `</${tagName}>`;
  const start = text.indexOf(openTag);
  if (start === -1) return "";
  const bodyStart = start + openTag.length;
  const end = useLastClose ? text.lastIndexOf(closeTag) : text.indexOf(closeTag, bodyStart);
  if (end === -1 || end < bodyStart) return "";
  return text.slice(bodyStart, end).trim();
}

function stripXmlTagBlocks(text, tagName) {
  const openTag = `<${tagName}>`;
  const closeTag = `</${tagName}>`;
  let out = "";
  let pos = 0;
  while (pos < text.length) {
    const start = text.indexOf(openTag, pos);
    if (start === -1) {
      out += text.slice(pos);
      break;
    }
    const end = text.indexOf(closeTag, start + openTag.length);
    if (end === -1) {
      out += text.slice(pos);
      break;
    }
    out += text.slice(pos, start);
    pos = end + closeTag.length;
  }
  return out;
}

function parseUsageNumber(usageText, xmlTags = [], keyNames = []) {
  if (!usageText) return 0;
  for (const tag of xmlTags) {
    const raw = extractXmlTagInner(usageText, tag);
    if (raw) {
      const n = Number(raw.replace(/,/g, ""));
      if (Number.isFinite(n) && n > 0) return Math.round(n);
    }
  }
  for (const key of keyNames) {
    const re = new RegExp(`(?:^|[\\s,{])${key}\\s*[:=]\\s*(\\d[\\d,]*)`, "i");
    const m = re.exec(usageText);
    if (m) {
      const n = Number(m[1].replace(/,/g, ""));
      if (Number.isFinite(n) && n > 0) return Math.round(n);
    }
  }
  return 0;
}

function deriveMarkdownFallbackSummary(markdown, fallback) {
  const lines = String(markdown || "").replace(/\r\n/g, "\n").split("\n");
  for (const line of lines) {
    const cleaned = cleanInlineMarkdown(line.replace(/^\s*(?:#{1,6}\s+|[-*+]\s+|\d+\.\s+|>\s*)/, "")).trim();
    if (cleaned) {
      return cleaned.length > 76 ? `${cleaned.slice(0, 75)}…` : cleaned;
    }
  }
  return fallback;
}

function parseTaskNotificationBlock(inner) {
  const taskId = extractXmlTagInner(inner, "task-id");
  const toolUseId = extractXmlTagInner(inner, "tool-use-id");
  const status = extractXmlTagInner(inner, "status") || "completed";
  const summaryRaw = extractXmlTagInner(inner, "summary");

  let result = extractXmlTagInner(inner, "result", true);
  if (!result) {
    const openIdx = inner.indexOf("<result>");
    if (openIdx !== -1) {
      const usageIdx = inner.indexOf("<usage>", openIdx + 8);
      result = (usageIdx !== -1 ? inner.slice(openIdx + 8, usageIdx) : inner.slice(openIdx + 8)).trim();
    }
  }

  const usageInner = extractXmlTagInner(inner, "usage", true);
  const tokens = parseUsageNumber(usageInner, ["subagent_tokens", "total_tokens"], ["subagent_tokens", "total_tokens"]);
  const toolUses = parseUsageNumber(usageInner, ["tool_uses"], ["tool_uses"]);
  const durationMs = parseUsageNumber(usageInner, ["duration_ms"], ["duration_ms"]);
  const hasUsage = tokens > 0 || toolUses > 0 || durationMs > 0;

  const fallbackSummary = taskId ? `Task ${taskId} ${status}` : `Subagent ${status}`;
  const summary = summaryRaw || deriveMarkdownFallbackSummary(result, fallbackSummary);

  return {
    kind: "subagent_result",
    sourceKind: "subagent",
    taskId,
    toolUseId,
    status,
    summary,
    markdown: result,
    usage: hasUsage ? { tokens, toolUses, durationMs } : null,
  };
}

function parseXmlAttr(attrText, name) {
  const re = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`);
  const m = re.exec(String(attrText || ""));
  return m ? (m[1] ?? m[2] ?? "").trim() : "";
}

function parseTeammateMessageBlock(attrText, bodyText) {
  const teammateId = parseXmlAttr(attrText, "teammate_id");
  const summaryAttr = parseXmlAttr(attrText, "summary");
  const body = String(bodyText || "").trim();

  if (body.startsWith("{") && body.endsWith("}")) {
    try {
      const parsed = JSON.parse(body);
      if (parsed && typeof parsed === "object" && typeof parsed.type === "string") {
        const who = parsed.from || teammateId || "teammate";
        if (parsed.type === "idle_notification") {
          return { kind: "status", text: `Teammate "${who}" is idle` };
        }
        if (parsed.type === "shutdown_approved") {
          return { kind: "status", text: `Teammate "${who}" shut down` };
        }
        if (parsed.type === "shutdown_request") {
          return { kind: "status", text: `Shutdown requested for teammate "${who}"` };
        }
      }
    } catch {}
  }

  const fallback = teammateId ? `Message from ${teammateId}` : "Teammate message";
  return {
    kind: "subagent_result",
    sourceKind: "teammate",
    taskId: teammateId,
    toolUseId: "",
    status: "completed",
    summary: summaryAttr || deriveMarkdownFallbackSummary(body, fallback),
    markdown: body,
    usage: null,
  };
}

/**
 * Parse a Claude Code `type: "user"` text payload, separating genuine human prompts
 * from synthetic system envelopes (`<task-notification>`, `<teammate-message>`,
 * `<system-reminder>`, local slash commands, and bash envelopes).
 */
export function parseClaudeUserText(rawText) {
  const input = String(rawText ?? "").replace(/\r\n/g, "\n").trim();
  if (!input) return [];

  const items = [];
  let remaining = input;

  // Strip pure system boilerplate envelopes first
  if (remaining.includes("<system-reminder>")) {
    remaining = stripXmlTagBlocks(remaining, "system-reminder");
  }
  if (remaining.includes("<local-command-caveat>")) {
    remaining = stripXmlTagBlocks(remaining, "local-command-caveat");
  }

  // Extract <task-notification>...</task-notification> blocks (background subagents/tasks)
  let extractedTaskNotifications = false;
  if (remaining.includes("<task-notification>")) {
    let next = "";
    let pos = 0;
    const openTag = "<task-notification>";
    const closeTag = "</task-notification>";
    while (pos < remaining.length) {
      const start = remaining.indexOf(openTag, pos);
      if (start === -1) {
        next += remaining.slice(pos);
        break;
      }
      // Require tag at line start with envelope subtags so prose mentions stay untouched
      const lineStart = remaining.lastIndexOf("\n", start - 1) + 1;
      const isLineStart = start === 0 || /^[ \t]*$/.test(remaining.slice(lineStart, start));
      const end = remaining.indexOf(closeTag, start + openTag.length);
      if (!isLineStart) {
        next += remaining.slice(pos, start + openTag.length);
        pos = start + openTag.length;
        continue;
      }
      const inner =
        end !== -1
          ? remaining.slice(start + openTag.length, end)
          : remaining.slice(start + openTag.length);
      const looksLikeEnvelope =
        inner.includes("<result>") ||
        inner.includes("<status>") ||
        inner.includes("<task-id>") ||
        inner.includes("<summary>") ||
        inner.includes("<usage>");
      if (!looksLikeEnvelope) {
        next += remaining.slice(pos, start + openTag.length);
        pos = start + openTag.length;
        continue;
      }
      next += remaining.slice(pos, start);
      items.push(parseTaskNotificationBlock(inner));
      extractedTaskNotifications = true;
      pos = end !== -1 ? end + closeTag.length : remaining.length;
    }
    remaining = next;
  }

  if (extractedTaskNotifications) {
    remaining = remaining
      .replace(/^\s*Full transcript available at:.*$/gim, "")
      .replace(/^\s*Read the output file to retrieve the result:.*$/gim, "")
      .trim();
  }

  // Extract <teammate-message ...>...</teammate-message> blocks (Agent Teams)
  if (remaining.includes("<teammate-message")) {
    let next = "";
    let pos = 0;
    const openPrefix = "<teammate-message";
    const closeTag = "</teammate-message>";
    while (pos < remaining.length) {
      const start = remaining.indexOf(openPrefix, pos);
      if (start === -1) {
        next += remaining.slice(pos);
        break;
      }
      const tagEnd = remaining.indexOf(">", start + openPrefix.length);
      const end = tagEnd !== -1 ? remaining.indexOf(closeTag, tagEnd + 1) : -1;
      if (tagEnd === -1 || end === -1) {
        next += remaining.slice(pos);
        break;
      }
      next += remaining.slice(pos, start);
      const attrText = remaining.slice(start + openPrefix.length, tagEnd);
      const bodyText = remaining.slice(tagEnd + 1, end);
      items.push(parseTeammateMessageBlock(attrText, bodyText));
      pos = end + closeTag.length;
    }
    remaining = next;
  }

  // Local slash command envelopes (<command-name>, <command-message>, <command-args>)
  if (remaining.includes("<command-name>")) {
    const cmdName = extractXmlTagInner(remaining, "command-name");
    const cmdArgs = extractXmlTagInner(remaining, "command-args");
    if (cmdName) {
      items.push({
        kind: "status",
        text: cmdArgs ? `Command: ${cmdName} ${cmdArgs}` : `Command: ${cmdName}`,
      });
      remaining = stripXmlTagBlocks(remaining, "command-name");
      remaining = stripXmlTagBlocks(remaining, "command-message");
      remaining = stripXmlTagBlocks(remaining, "command-args");
    }
  }

  // Local command stdout/stderr envelopes
  if (remaining.includes("<local-command-stdout>") || remaining.includes("<local-command-stderr>")) {
    const stdout = stripAnsi(extractXmlTagInner(remaining, "local-command-stdout")).trim();
    const stderr = stripAnsi(extractXmlTagInner(remaining, "local-command-stderr")).trim();
    const combined = [stdout, stderr].filter(Boolean).join("\n").trim();
    if (combined) {
      items.push({ kind: "status", text: truncatePreview(combined, 240) });
    }
    remaining = stripXmlTagBlocks(remaining, "local-command-stdout");
    remaining = stripXmlTagBlocks(remaining, "local-command-stderr");
  }

  // Interactive bash envelopes (<bash-input>, <bash-stdout>, <bash-stderr>)
  if (
    remaining.includes("<bash-input>") ||
    remaining.includes("<bash-stdout>") ||
    remaining.includes("<bash-stderr>")
  ) {
    const bashIn = extractXmlTagInner(remaining, "bash-input");
    const bashOut = stripAnsi(extractXmlTagInner(remaining, "bash-stdout")).trim();
    const bashErr = stripAnsi(extractXmlTagInner(remaining, "bash-stderr")).trim();
    if (bashIn) {
      items.push({ kind: "status", text: `$ ${truncatePreview(bashIn, 160)}` });
    }
    const output = [bashOut, bashErr].filter(Boolean).join("\n").trim();
    if (output) {
      items.push({ kind: "status", text: truncatePreview(output, 240) });
    }
    remaining = stripXmlTagBlocks(remaining, "bash-input");
    remaining = stripXmlTagBlocks(remaining, "bash-stdout");
    remaining = stripXmlTagBlocks(remaining, "bash-stderr");
  }

  remaining = unwrapPastedContentTags(remaining);
  const finalUserText = remaining.trim();
  if (finalUserText) {
    items.push({ kind: "user", text: finalUserText });
  }
  return items;
}

function emitClaudeUserItems(state, obj, rawText, ts) {
  const parsed = parseClaudeUserText(rawText);
  for (let i = 0; i < parsed.length; i += 1) {
    const entry = parsed[i];
    state.seq += 1;
    const baseId = obj.uuid
      ? (parsed.length === 1 ? obj.uuid : `${obj.uuid}-${i}-${state.seq}`)
      : (entry.kind === "subagent_result" ? `sr-${state.seq}` : entry.kind === "status" ? `st-${state.seq}` : `u-${state.seq}`);
    state.items.push({
      ...entry,
      id: baseId,
      ts,
    });
  }
}

function feedClaudeObject(state, obj) {
  const ts = parseTimestamp(obj.timestamp);
  const msg = obj.message && typeof obj.message === "object" ? obj.message : null;

  if (msg?.model && typeof msg.model === "string") {
    state.usage.model = msg.model;
  }
  if (msg?.usage && typeof msg.usage === "object") {
    const inTok = typeof msg.usage.input_tokens === "number" ? msg.usage.input_tokens : 0;
    const outTok = typeof msg.usage.output_tokens === "number" ? msg.usage.output_tokens : 0;
    const cacheRead = typeof msg.usage.cache_read_input_tokens === "number" ? msg.usage.cache_read_input_tokens : 0;
    const cacheCreate = typeof msg.usage.cache_creation_input_tokens === "number" ? msg.usage.cache_creation_input_tokens : 0;
    if (typeof msg.usage.input_tokens === "number") {
      state.usage.inputTokens = inTok;
      state.usage.totalInputTokens = (state.usage.totalInputTokens || 0) + inTok;
    }
    if (typeof msg.usage.output_tokens === "number") {
      state.usage.outputTokens = outTok;
      state.usage.totalOutputTokens = (state.usage.totalOutputTokens || 0) + outTok;
    }
    if (typeof msg.usage.cache_read_input_tokens === "number") {
      state.usage.cacheReadTokens = cacheRead;
      state.usage.totalCacheReadTokens = (state.usage.totalCacheReadTokens || 0) + cacheRead;
    }
    if (typeof msg.usage.cache_creation_input_tokens === "number") {
      state.usage.cacheCreationTokens = cacheCreate;
      state.usage.totalCacheCreationTokens = (state.usage.totalCacheCreationTokens || 0) + cacheCreate;
    }
    if (ts) state.usage.lastUsageAt = ts;
  }

  if (obj.type === "user" && msg) {
    const content = msg.content;
    const userTexts = [];
    if (Array.isArray(content)) {
      for (const block of content) {
        if (!block || typeof block !== "object") continue;
        if (block.type === "tool_result" && block.tool_use_id) {
          const open = state.openTools.get(block.tool_use_id);
          if (open) {
            open.outputPreview = truncatePreview(extractToolResultText(block.content));
            open.status = block.is_error ? "error" : "done";
            state.openTools.delete(block.tool_use_id);
          }
        } else if (block.type === "text" && typeof block.text === "string" && block.text.trim()) {
          userTexts.push(block.text.trim());
        }
      }
    } else if (typeof content === "string" && content.trim()) {
      userTexts.push(content.trim());
    }

    if (obj.isMeta) return;
    if (obj.isCompactSummary) {
      state.seq += 1;
      state.items.push({
        id: obj.uuid || `cmp-${state.seq}`,
        kind: "status",
        text: "Context compacted",
        ts,
      });
      return;
    }
    if (obj.isVisibleInTranscriptOnly) return;

    if (userTexts.length > 0) {
      emitClaudeUserItems(state, obj, userTexts.join("\n\n"), ts);
    }
    return;
  }

  if (obj.type === "assistant" && msg) {
    const content = msg.content;
    if (typeof content === "string" && content.trim()) {
      state.seq += 1;
      state.items.push({
        id: obj.uuid || `a-${state.seq}`,
        kind: "assistant",
        markdown: content.trim(),
        ts,
        model: state.usage.model || undefined,
      });
      return;
    }
    if (!Array.isArray(content)) return;

    for (let i = 0; i < content.length; i += 1) {
      const block = content[i];
      if (!block || typeof block !== "object") continue;

      if (block.type === "thinking" && typeof block.thinking === "string" && block.thinking.trim()) {
        state.seq += 1;
        state.items.push({
          id: `${obj.uuid || "t"}-th-${i}-${state.seq}`,
          kind: "thinking",
          text: block.thinking.trim(),
          ts,
        });
      } else if (block.type === "text" && typeof block.text === "string" && block.text.trim()) {
        state.seq += 1;
        state.items.push({
          id: `${obj.uuid || "a"}-tx-${i}-${state.seq}`,
          kind: "assistant",
          markdown: block.text.trim(),
          ts,
          model: state.usage.model || undefined,
        });
      } else if (block.type === "tool_use") {
        state.seq += 1;
        const toolId = block.id || `tc-${state.seq}`;
        const toolName = String(block.name || "Tool");
        const args = block.input && typeof block.input === "object" ? block.input : {};
        const item = {
          id: toolId,
          kind: "tool_call",
          toolName,
          category: classifyToolCategory(toolName),
          summary: summarizeToolCall(toolName, args),
          filePath: extractToolFilePath(toolName, args),
          inputPreview: formatJsonPreview(args),
          outputPreview: "",
          status: "running",
          ts,
        };
        state.items.push(item);
        state.openTools.set(toolId, item);
      }
    }
    return;
  }

  if (obj.type === "summary" && typeof obj.summary === "string" && obj.summary.trim()) {
    state.seq += 1;
    state.items.push({
      id: `sum-${state.seq}`,
      kind: "status",
      text: `Context compacted: ${obj.summary.trim()}`,
      ts,
    });
  }
}

// ---------------------------------------------------------------------------
// Antigravity CLI (agy) JSONL adapter
// ---------------------------------------------------------------------------

export function extractAgyUserRequest(content) {
  const s = String(content || "");
  const match = /<USER_REQUEST>\s*([\s\S]*?)\s*<\/USER_REQUEST>/i.exec(s);
  if (match) return unwrapPastedContentTags(match[1]).trim();
  const stripped = s.replace(/<ADDITIONAL_METADATA>[\s\S]*?<\/ADDITIONAL_METADATA>/gi, "");
  return unwrapPastedContentTags(stripped).trim();
}

function closeOpenAgyCalls(state, beforeStep) {
  for (const [toolId, resultStep] of Array.from(state.agy.slotOf.entries())) {
    if (beforeStep !== null && resultStep >= beforeStep) continue;
    const item = state.openTools.get(toolId);
    if (item && item.status === "running") {
      item.status = "denied";
    }
    state.openTools.delete(toolId);
    state.agy.slotOf.delete(toolId);
    state.agy.slot.delete(resultStep);
    state.agy.callStep.delete(toolId);
  }
}

function injectAgyStep(state, step) {
  if (state.agy.injected.has(step)) return;
  state.agy.injected.add(step);
  // Shift any open call slots >= step forward by 1
  const shifted = [];
  for (const [resultStep, toolId] of Array.from(state.agy.slot.entries())) {
    if (resultStep >= step) {
      state.agy.slot.delete(resultStep);
      shifted.push([resultStep + 1, toolId]);
    }
  }
  for (const [newStep, toolId] of shifted) {
    state.agy.slot.set(newStep, toolId);
    state.agy.slotOf.set(toolId, newStep);
  }
}

function applyQuestionAnswers(item, rawText) {
  if (!item || item.kind !== "question") return;
  const questions =
    Array.isArray(item.questions) && item.questions.length > 0
      ? item.questions
      : item.question
        ? [item.question]
        : [];
  if (questions.length === 0) return;

  const answers = new Map();
  const lines = String(rawText || "").replace(/\r\n?/g, "\n").split("\n");
  for (const line of lines) {
    const m = /^A(\d+):\s*(.*)$/.exec(line.trim());
    if (m) {
      answers.set(Number(m[1]), m[2].trim());
    }
  }
  if (answers.size === 0) return;

  for (let qi = 0; qi < questions.length; qi += 1) {
    const q = questions[qi];
    const qNum = qi + 1;
    if (!answers.has(qNum)) continue;
    const ans = answers.get(qNum) || "";
    q.answered = true;
    q.answer = ans;
    let matchedAny = false;
    for (const opt of q.options || []) {
      const label = String(opt.label || "");
      const isMatch = q.multiSelect
        ? Boolean(ans && label && ans.includes(label))
        : Boolean(ans) && (ans === label || ans === String(opt.index));
      opt.selected = isMatch;
      if (isMatch) matchedAny = true;
    }
    q.customAnswer = ans && !matchedAny ? ans : "";
  }
}

function applyAgyResult(state, toolId, result) {
  const item = state.openTools.get(toolId);
  if (!item) return;
  item.outputPreview = truncatePreview(result.text);
  item.status = result.error ? "error" : "done";
  if (item.kind === "question") {
    applyQuestionAnswers(item, result.text);
  }
  state.openTools.delete(toolId);
  const slotStep = state.agy.slotOf.get(toolId);
  if (slotStep !== undefined) {
    state.agy.slot.delete(slotStep);
    state.agy.slotOf.delete(toolId);
  }
  state.agy.callStep.delete(toolId);
}

function openAgySlot(state, toolId, resultStep, plannerStep) {
  state.agy.slot.set(resultStep, toolId);
  state.agy.slotOf.set(toolId, resultStep);
  state.agy.callStep.set(toolId, plannerStep);
  if (state.agy.early.has(resultStep)) {
    const early = state.agy.early.get(resultStep);
    state.agy.early.delete(resultStep);
    applyAgyResult(state, toolId, early);
  }
}

function feedAgyObject(state, obj) {
  const step = obj.step_index;
  const bid = `ag-${step}`;
  const ts = parseTimestamp(obj.created_at);
  const content = typeof obj.content === "string" ? obj.content : "";
  const type = obj.type;

  if (type !== "GENERIC") {
    closeOpenAgyCalls(state, type === "USER_INPUT" ? null : step);
  }
  if (type !== "GENERIC" && type !== "USER_INPUT" && type !== "PLANNER_RESPONSE") {
    injectAgyStep(state, step);
  }

  if (type === "USER_INPUT") {
    const text = extractAgyUserRequest(content);
    if (!text) return;
    state.items.push({
      id: bid,
      kind: "user",
      text,
      ts,
    });
    return;
  }

  if (type === "PLANNER_RESPONSE") {
    if (typeof obj.model === "string" && obj.model) {
      state.usage.model = obj.model;
    }
    if (typeof obj.input_tokens === "number") state.usage.inputTokens = obj.input_tokens;
    if (typeof obj.output_tokens === "number") state.usage.outputTokens = obj.output_tokens;
    if (typeof obj.cache_read_tokens === "number") state.usage.cacheReadTokens = obj.cache_read_tokens;

    if (typeof obj.thinking === "string" && obj.thinking.trim()) {
      state.items.push({
        id: `${bid}-think`,
        kind: "thinking",
        text: obj.thinking.trim(),
        ts,
      });
    }
    const text = content.trim();
    if (text) {
      state.items.push({
        id: bid,
        kind: "assistant",
        markdown: text,
        ts,
      });
    }
    const calls = Array.isArray(obj.tool_calls) ? obj.tool_calls : [];
    let at = step;
    for (let i = 0; i < calls.length; i += 1) {
      const c = calls[i];
      if (!c || typeof c !== "object") continue;
      at += 1;
      while (state.agy.injected.has(at)) at += 1;

      const toolId = `${bid}-c${i}`;
      const rawName = String(c.name || "tool");
      const args = c.args && typeof c.args === "object" ? c.args : {};

      if (rawName === "ask_question" && Array.isArray(args.questions) && args.questions.length > 0) {
        const parsedQuestions = args.questions.map((q) => ({
          title: q?.is_multi_select ? "Agent question (multi-select)" : "Agent question",
          prompt: String(q?.question || ""),
          multiSelect: Boolean(q?.is_multi_select),
          options: (Array.isArray(q?.options) ? q.options : []).map((opt, idx) => ({
            index: idx + 1,
            label: String(opt),
            recommended: String(opt).toLowerCase().includes("(recommended)"),
            submitKeys: [String(idx + 1), "Enter"],
          })),
          allowCustom: true,
        }));
        const qItem = {
          id: `q-${toolId}`,
          kind: "question",
          ts,
          question: parsedQuestions[0],
          questions: parsedQuestions,
        };
        state.items.push(qItem);
        state.openTools.set(toolId, qItem);
        openAgySlot(state, toolId, at, step);
        continue;
      }

      const item = {
        id: toolId,
        kind: "tool_call",
        toolName: rawName,
        category: classifyToolCategory(rawName),
        summary: summarizeToolCall(rawName, args),
        filePath: extractToolFilePath(rawName, args),
        inputPreview: formatJsonPreview(args),
        outputPreview: "",
        status: "running",
        ts,
      };
      state.items.push(item);
      state.openTools.set(toolId, item);
      openAgySlot(state, toolId, at, step);
    }
    return;
  }

  if (type === "GENERIC") {
    const isError =
      String(obj.status || "").toUpperCase().includes("ERROR") ||
      String(obj.status || "").toUpperCase().includes("FAIL");
    const result = { text: content, error: isError };
    const toolId = state.agy.slot.get(step);
    if (toolId) {
      applyAgyResult(state, toolId, result);
    } else {
      state.agy.early.set(step, result);
    }
    return;
  }

  if (type === "CHECKPOINT") {
    state.items.push({
      id: bid,
      kind: "status",
      text: "Earlier conversation checkpointed",
      ts,
    });
  }
}

// ---------------------------------------------------------------------------
// Generic terminal fallback
// ---------------------------------------------------------------------------

export function parseFallbackTerminalText(rawText) {
  const clean = stripAnsi(rawText || "").trim();
  if (!clean) return [];
  return [
    {
      id: "fallback-term",
      kind: "assistant",
      markdown: "```text\n" + truncatePreview(clean, 12000) + "\n```",
      ts: 0,
    },
  ];
}
