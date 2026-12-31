// Pure/injectable session locator for Claude Code and Antigravity CLI (agy) transcripts.
// Compatible with Herdr QuickJS `fs/promises` (exists, readFile, readdir) without requiring fs.stat/fs.readlink.

/**
 * Claude Code encodes a workspace path into a project folder name under ~/.claude/projects/
 * by replacing path separators and non-alphanumeric characters with '-'.
 */
export function encodeClaudeProjectDir(cwd) {
  const normalized = String(cwd || "").trim().replace(/[\\/]+$/, "");
  if (!normalized) return "";
  return normalized.replace(/[^a-zA-Z0-9-]/g, "-");
}

export function parseClaudePidSession(jsonText) {
  if (!jsonText || typeof jsonText !== "string") return null;
  try {
    const obj = JSON.parse(jsonText);
    const sessionId = typeof obj?.sessionId === "string" ? obj.sessionId.trim() : "";
    if (!sessionId) return null;
    return {
      pid: typeof obj.pid === "number" ? obj.pid : null,
      sessionId,
      cwd: typeof obj.cwd === "string" ? obj.cwd.trim() : "",
      startedAt: obj.startedAt ?? obj.procStart ?? null,
    };
  } catch {
    return null;
  }
}

export function extractAgyConversationIdFromPath(linkTarget) {
  const s = String(linkTarget || "").replace(/\\/g, "/");
  const match = /\/presence\/([a-zA-Z0-9_-]+)\.lock$/.exec(s);
  return match ? match[1] : null;
}

export function buildAgyTranscriptPaths(agyDir, conversationId) {
  const root = String(agyDir || "").replace(/[\\/]+$/, "");
  const id = String(conversationId || "").trim();
  if (!root || !id) return [];
  const base = `${root}/brain/${id}/.system_generated/logs`;
  return [`${base}/transcript_full.jsonl`, `${base}/transcript.jsonl`];
}

const SHELL_PROCESS_NAMES = new Set([
  "bash",
  "zsh",
  "fish",
  "sh",
  "dash",
  "ksh",
  "nu",
  "pwsh",
  "powershell",
  "cmd",
  "cmd.exe",
]);

function normalizePid(value) {
  const n = Number(value);
  return Number.isInteger(n) && n > 1 ? n : null;
}

function resolveForegroundName(hcJson) {
  const rawName = typeof hcJson?.foreground?.name === "string" ? hcJson.foreground.name.trim() : "";
  if (rawName) return rawName.toLowerCase();
  const argv0 = Array.isArray(hcJson?.foreground?.argv) && typeof hcJson.foreground.argv[0] === "string"
    ? hcJson.foreground.argv[0].trim()
    : "";
  if (!argv0) return "";
  const normalized = argv0.replace(/\\/g, "/");
  const idx = normalized.lastIndexOf("/");
  return (idx >= 0 ? normalized.slice(idx + 1) : normalized).toLowerCase();
}

export function extractProcessPidsFromHcGet(hcJson) {
  const pids = extractPidsFromHcGet(hcJson);
  if (!hcJson || typeof hcJson !== "object") {
    return {
      pids,
      foregroundPid: null,
      shellPid: null,
      agentPid: null,
      foregroundIsShell: false,
    };
  }
  const shellPid = normalizePid(hcJson.pid);
  const foregroundPid = normalizePid(hcJson.foreground?.pid);
  const fgName = resolveForegroundName(hcJson);
  const foregroundIsShell = Boolean(
    foregroundPid &&
    shellPid &&
    foregroundPid === shellPid &&
    (SHELL_PROCESS_NAMES.has(fgName) || hcJson.status === null),
  );
  let agentPid = null;
  if (foregroundPid && shellPid && foregroundPid !== shellPid) {
    agentPid = foregroundPid;
  } else if (foregroundPid && !foregroundIsShell) {
    agentPid = foregroundPid;
  }
  return {
    pids,
    foregroundPid,
    shellPid,
    agentPid,
    foregroundIsShell,
  };
}

export function extractPidsFromHcGet(hcJson) {
  const pids = [];
  const push = (v) => {
    const n = Number(v);
    if (Number.isInteger(n) && n > 1 && !pids.includes(n)) pids.push(n);
  };
  if (!hcJson || typeof hcJson !== "object") return pids;
  push(hcJson.foreground?.pid);
  push(hcJson.pid);
  if (Array.isArray(hcJson.pids)) {
    for (const p of hcJson.pids) push(p);
  }
  if (Array.isArray(hcJson.foreground?.pids)) {
    for (const p of hcJson.foreground.pids) push(p);
  }
  return pids;
}

async function checkExists(path, { exists, stat }) {
  if (typeof exists === "function") {
    try {
      return Boolean(await exists(path));
    } catch {
      return false;
    }
  }
  if (typeof stat === "function") {
    try {
      return Boolean(await stat(path));
    } catch {
      return false;
    }
  }
  return false;
}

/**
 * Resolve Claude Code JSONL transcript path for a terminal's PIDs / cwd.
 */
export async function resolveClaudeSessionFile({
  pids = [],
  cwd = "",
  claudeSessionsDir,
  claudeProjectsDir,
  exists,
  readFile,
  readdir,
  stat,
  listNewestJsonl,
  claimedPaths = new Set(),
} = {}) {
  // 1. Primary: ~/.claude/sessions/<pid>.json -> sessionId + cwd
  if (claudeSessionsDir && typeof readFile === "function") {
    for (const pid of pids) {
      const pidFile = `${claudeSessionsDir}/${pid}.json`;
      let raw = null;
      try {
        raw = await readFile(pidFile, "utf8");
      } catch {
        continue;
      }
      const parsed = parseClaudePidSession(raw);
      if (!parsed) continue;
      const targetCwd = parsed.cwd || cwd;
      const slug = encodeClaudeProjectDir(targetCwd);
      if (slug && claudeProjectsDir) {
        const exact = `${claudeProjectsDir}/${slug}/${parsed.sessionId}.jsonl`;
        if (await checkExists(exact, { exists, stat })) {
          return { path: exact, sessionId: parsed.sessionId, source: "pid" };
        }
      }
      if (claudeProjectsDir && typeof readdir === "function") {
        try {
          const dirs = await readdir(claudeProjectsDir);
          for (const d of dirs) {
            const candidate = `${claudeProjectsDir}/${d}/${parsed.sessionId}.jsonl`;
            if (await checkExists(candidate, { exists, stat })) {
              return { path: candidate, sessionId: parsed.sessionId, source: "pid-scan" };
            }
          }
        } catch {
          // ignore
        }
      }
      // PID file named an exact sessionId, but its JSONL has not been written yet (0 turns).
      // Fail closed: never steal an older session from the same cwd!
      return { path: null, sessionId: parsed.sessionId, source: "pid-empty" };
    }
  }

  return null;
}

/**
 * Resolve Antigravity CLI (agy) JSONL transcript path via open presence/<id>.lock
 * (listOpenFiles callback or /proc/<pid>/fd readlink).
 * Fails closed (returns null or { path: null }) rather than stealing an unrelated old brain/<id> conversation.
 */
export async function resolveAgySessionFile({
  pids = [],
  agyDir,
  exists,
  readdir,
  readlink,
  stat,
  listOpenFiles,
} = {}) {
  for (const pid of pids) {
    let openTargets = [];
    if (typeof listOpenFiles === "function") {
      try {
        openTargets = (await listOpenFiles(pid)) || [];
      } catch {
        openTargets = [];
      }
    } else if (typeof readdir === "function" && typeof readlink === "function") {
      const fdDir = `/proc/${pid}/fd`;
      try {
        const fds = await readdir(fdDir);
        for (const fd of fds) {
          try {
            openTargets.push(await readlink(`${fdDir}/${fd}`));
          } catch {
            // ignore closed fd
          }
        }
      } catch {
        // ignore
      }
    }

    for (const target of openTargets) {
      const convId = extractAgyConversationIdFromPath(target);
      if (!convId) continue;
      for (const candidate of buildAgyTranscriptPaths(agyDir, convId)) {
        if (await checkExists(candidate, { exists, stat })) {
          return { path: candidate, sessionId: convId, source: "presence-lock" };
        }
      }
      // Presence lock exists for this brand-new conversation, but transcript_full.jsonl has not been written yet.
      return { path: null, sessionId: convId, source: "presence-lock-empty" };
    }
  }

  return null;
}

/**
 * Decide whether the active chat view should switch to a new transcript,
 * clear a stale transcript (e.g. closed/restarted agent in the same terminal),
 * or keep the current transcript state.
 */
export function planSessionLocateTransition({
  currentPath = null,
  currentSessionId = null,
  currentPid = null,
  located = null,
  livePids = [],
  liveAgentPid = null,
  foregroundIsShell = false,
} = {}) {
  const validLivePids = Array.isArray(livePids)
    ? livePids.map(Number).filter((p) => Number.isInteger(p) && p > 1)
    : [];
  const validAgentPid = normalizePid(liveAgentPid);
  const hasCurrentPid = Number.isInteger(currentPid) && currentPid > 1;

  let primaryLivePid;
  let pidChanged;
  if (validAgentPid !== null) {
    primaryLivePid = validAgentPid;
    pidChanged = Boolean(hasCurrentPid && validAgentPid !== currentPid);
  } else if (foregroundIsShell) {
    primaryLivePid = null;
    pidChanged = false;
  } else {
    primaryLivePid = validLivePids[0] ?? null;
    pidChanged = Boolean(
      hasCurrentPid && validLivePids.length > 0 && !validLivePids.includes(currentPid),
    );
  }

  // Case 1: Located a different concrete transcript file
  if (located?.path && located.path !== currentPath) {
    return {
      action: "switch",
      path: located.path,
      sessionId: located.sessionId || null,
      source: located.source || null,
      pid: primaryLivePid,
    };
  }

  // Case 2: Located the same concrete transcript file
  if (located?.path && located.path === currentPath) {
    return {
      action: "keep",
      path: currentPath,
      sessionId: located.sessionId || currentSessionId || null,
      source: located.source || null,
      pid: primaryLivePid || (hasCurrentPid ? currentPid : null),
    };
  }

  // Case 3: Brand-new empty session reported explicitly by PID file or presence lock
  if (
    located &&
    located.path === null &&
    (located.source === "pid-empty" || located.source === "presence-lock-empty")
  ) {
    const nextSessionId = located.sessionId || null;
    const hadSessionId = Boolean(currentSessionId);
    if (currentPath || (hadSessionId && (currentSessionId !== nextSessionId || pidChanged))) {
      return {
        action: "clear",
        path: null,
        sessionId: nextSessionId,
        source: located.source,
        pid: primaryLivePid,
      };
    }
    return {
      action: "keep",
      path: null,
      sessionId: nextSessionId,
      source: located.source,
      pid: primaryLivePid || (hasCurrentPid ? currentPid : null),
    };
  }

  // Case 4: Foreground OS PID changed and no transcript is associated with the new process yet
  if (pidChanged && !located) {
    if (currentPath || currentSessionId) {
      return {
        action: "clear",
        path: null,
        sessionId: null,
        source: "pid-changed",
        pid: primaryLivePid,
      };
    }
    return {
      action: "keep",
      path: null,
      sessionId: null,
      source: null,
      pid: primaryLivePid,
    };
  }

  // Case 4b: Terminal returned to its shell with no associated agent transcript
  if (foregroundIsShell && !located) {
    if (currentPath || currentSessionId) {
      return {
        action: "clear",
        path: null,
        sessionId: null,
        source: "foreground-shell",
        pid: null,
      };
    }
    return {
      action: "keep",
      path: null,
      sessionId: null,
      source: null,
      pid: null,
    };
  }

  // Case 5: Fail-safe for transient hc get / exec failures or same PID before lock file appears
  return {
    action: "keep",
    path: currentPath || null,
    sessionId: currentSessionId || null,
    source: null,
    pid: primaryLivePid || (hasCurrentPid ? currentPid : null),
  };
}
