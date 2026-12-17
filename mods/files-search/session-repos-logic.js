// Canonical zero-UI session repository scoping, two-phase targeted candidate selection,
// and per-tab Git worktree isolation engine shared across files-search, changes-review, and git-history.
// Keep this module strictly free of gpui-kit, gpui-base, and herdr imports.

export const READ_GIT_FLAGS = [
  "--no-optional-locks",
  "-c",
  "core.fsmonitor=false",
  "-c",
  "diff.autoRefreshIndex=false",
];

export const BASE_BRANCH_NAMES = new Set([
  "main",
  "master",
  "development",
  "develop",
  "release",
  "ci",
  "HEAD",
  "",
]);

export const SMALL_WORKSPACE_REPO_CAP = 6;
export const MAX_SIBLING_HEAD_PROBES = 250;
export const WORKTREE_MAIN_OVERRIDE = "__main__";

export function normPathStr(p) {
  const s = String(p || "").replace(/\\/g, "/");
  if (s === "/") return "/";
  return s.replace(/\/+$/, "");
}

export function normCmpStr(p, isWindows = false) {
  const n = normPathStr(p);
  return isWindows ? n.toLowerCase() : n;
}

export function isSameOrChildPath(child, parent, isWindows = false) {
  const c = normCmpStr(child, isWindows);
  const p = normCmpStr(parent, isWindows);
  if (!c || !p) return false;
  return c === p || c.startsWith(p + "/");
}

function isWindowsDrivePath(normPath) {
  return /^[a-zA-Z]:\//.test(String(normPath || "")) || /^[a-zA-Z]:$/.test(String(normPath || ""));
}

function joinPathSegs(base, ...parts) {
  let out = String(base || "").replace(/\\/g, "/");
  for (const part of parts) {
    const clean = String(part || "").replace(/\\/g, "/").replace(/^\/+/, "");
    if (!clean) continue;
    if (!out) out = clean;
    else if (out.endsWith("/")) out += clean;
    else out += "/" + clean;
  }
  return out;
}

function escapeRegexLiteral(s) {
  return String(s || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function stripAnsiEscapes(text) {
  return String(text || "")
    .replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, "")
    .replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, "");
}

function direntIsDirectory(entry) {
  if (!entry || typeof entry !== "object") return false;
  if (typeof entry.isDirectory === "function") return Boolean(entry.isDirectory());
  if (typeof entry.isDirectory === "boolean") return entry.isDirectory;
  if (typeof entry.isDir === "function") return Boolean(entry.isDir());
  if (typeof entry.isDir === "boolean") return entry.isDir;
  if (typeof entry.is_dir === "boolean") return entry.is_dir;
  if (typeof entry.type === "string") {
    const t = entry.type.toLowerCase();
    if (t === "dir" || t === "directory") return true;
    if (t === "file" || t === "symlink") return false;
  }
  if (typeof entry.kind === "string") {
    const k = entry.kind.toLowerCase();
    if (k === "dir" || k === "directory") return true;
    if (k === "file" || k === "symlink") return false;
  }
  if (typeof entry.isFile === "function") return !entry.isFile();
  if (typeof entry.isFile === "boolean") return !entry.isFile;
  if (typeof entry.is_file === "boolean") return !entry.is_file;
  // Unknown Dirent-like object with `.name`: let downstream `.git` / `gitdir` reads validate it.
  return typeof entry.name === "string" && entry.name.length > 0;
}

function describeReaddirEntryShape(entries) {
  if (!Array.isArray(entries)) return "non-array";
  if (entries.length === 0) return "empty";
  const first = entries[0];
  if (typeof first === "string") return "string";
  if (first && typeof first === "object") {
    const keys = Object.keys(first).sort().slice(0, 6).join(",");
    return `object(${keys || "proto"})`;
  }
  return typeof first;
}

/**
 * Parse a branch name from raw `.git/HEAD` content (`ref: refs/heads/<branch>`).
 * Returns `""` for detached HEAD commits or invalid inputs.
 */
export function parseGitHeadBranch(headContent) {
  const m = String(headContent || "").match(/^\s*ref:\s*refs\/heads\/(.+?)\s*$/m);
  return m ? m[1].trim() : "";
}

/**
 * Resolve `rawTarget` against `baseDir` with pure cross-platform `/` normalization,
 * collapsing `.` and `..` segments cleanly for POSIX, Windows drive (`C:/...`), and UNC (`//...`) paths.
 */
export function resolveNormalizedPath(baseDir, rawTarget, homeDir = "", isWindowsHint = false) {
  let cleanTarget = String(rawTarget || "").trim().replace(/\\/g, "/");
  if (!cleanTarget) return normPathStr(baseDir);
  const cleanHome = normPathStr(homeDir);
  if (cleanHome) {
    if (cleanTarget === "~") cleanTarget = cleanHome;
    else if (cleanTarget.startsWith("~/")) cleanTarget = `${cleanHome}/${cleanTarget.slice(2)}`;
  }

  const winContext = Boolean(isWindowsHint || isWindowsDrivePath(normPathStr(baseDir)) || isWindowsDrivePath(cleanHome));
  if (winContext) {
    const msysDrive = /^\/([a-zA-Z])(?:\/(.*))?$/.exec(cleanTarget);
    if (msysDrive) {
      cleanTarget = `${msysDrive[1].toUpperCase()}:/${msysDrive[2] || ""}`;
    }
  }

  let combined;
  if (/^(?:[a-zA-Z]:\/|\/|\/\/)/.test(cleanTarget)) {
    combined = cleanTarget;
  } else {
    const cleanBase = normPathStr(baseDir);
    combined = cleanBase ? `${cleanBase}/${cleanTarget}` : cleanTarget;
  }

  let prefix = "";
  let rest = combined;
  const uncMatch = rest.match(/^(\/\/[^/]+\/[^/]+)(?:\/(.*))?$/);
  const driveMatch = !uncMatch ? rest.match(/^([a-zA-Z]:)(?:\/(.*))?$/) : null;
  if (uncMatch) {
    prefix = uncMatch[1];
    rest = uncMatch[2] || "";
  } else if (driveMatch) {
    prefix = driveMatch[1];
    rest = driveMatch[2] || "";
  } else if (rest.startsWith("/")) {
    prefix = "/";
    rest = rest.slice(1);
  }

  const stack = [];
  for (const part of rest.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") {
      if (stack.length > 0 && stack[stack.length - 1] !== "..") {
        stack.pop();
      } else if (!prefix) {
        stack.push("..");
      }
    } else {
      stack.push(part);
    }
  }

  if (prefix === "/") return `/${stack.join("/")}`;
  if (prefix) return stack.length > 0 ? `${prefix}/${stack.join("/")}` : prefix;
  return stack.join("/");
}

/**
 * Resolve the actual gitdir path from a `.git` worktree/submodule file (`gitdir: <path>`).
 * Supports POSIX paths, Windows drive/UNC paths, and relative paths resolved against `repoRoot`.
 */
export function resolveGitDirPath(repoRoot, gitFileContent) {
  const m = String(gitFileContent || "").match(/^\s*gitdir:\s*(.+?)\s*$/mi);
  if (!m) return "";
  const rawTarget = m[1].trim();
  if (!rawTarget) return "";
  if (/^(?:[a-zA-Z]:[\\/]|\/|\\\\)/.test(rawTarget)) {
    return rawTarget;
  }
  return repoRoot ? resolveNormalizedPath(repoRoot, rawTarget) : rawTarget;
}

/**
 * Read a local repository's checked-out branch directly from `.git/HEAD` (or linked worktree
 * `gitdir:` target) without spawning a `git` subprocess. Returns `""` on detached HEAD or error.
 */
export async function readLocalGitHeadBranch(repoRoot, fsDeps) {
  if (!repoRoot) return "";
  const reader = typeof fsDeps?.readFile === "function" ? fsDeps.readFile : null;
  if (!reader) return "";
  const rootStr = String(repoRoot);
  try {
    const rawHead = await reader(joinPathSegs(rootStr, ".git", "HEAD"), "utf8");
    return parseGitHeadBranch(typeof rawHead === "string" ? rawHead : String(rawHead || ""));
  } catch {
    // `.git` may be a worktree/submodule pointer file (`gitdir: ...`) instead of a directory.
  }
  try {
    const rawPointer = await reader(joinPathSegs(rootStr, ".git"), "utf8");
    const gitDir = resolveGitDirPath(rootStr, typeof rawPointer === "string" ? rawPointer : String(rawPointer || ""));
    if (!gitDir) return "";
    const rawHead = await reader(joinPathSegs(gitDir, "HEAD"), "utf8");
    return parseGitHeadBranch(typeof rawHead === "string" ? rawHead : String(rawHead || ""));
  } catch {
    return "";
  }
}

/**
 * Parse the main repository root from a resolved linked-worktree gitdir path
 * (e.g. `/repos/app/.git/worktrees/feat-x` -> `{ isWorktree: true, mainRepoRoot: "/repos/app", worktreeName: "feat-x", worktreeGitDir }`).
 * Returns `null` for non-worktree gitdirs (such as submodules under `.git/modules/...`).
 */
export function parseWorktreeMainRepoFromGitDir(gitDirPath) {
  const norm = normPathStr(gitDirPath);
  if (!norm) return null;
  const stdMatch = norm.match(/^(.+)\/\.git\/worktrees\/([^/]+)$/i);
  if (stdMatch) {
    return {
      isWorktree: true,
      mainRepoRoot: normPathStr(stdMatch[1]),
      worktreeName: stdMatch[2],
      worktreeGitDir: norm,
    };
  }
  const bareMatch = norm.match(/^(.+)\/worktrees\/([^/]+)$/i);
  if (bareMatch && !bareMatch[1].toLowerCase().endsWith("/.git")) {
    return {
      isWorktree: true,
      mainRepoRoot: normPathStr(bareMatch[1]),
      worktreeName: bareMatch[2],
      worktreeGitDir: norm,
    };
  }
  return null;
}

/**
 * Inspect `<repoRoot>/.git` without spawning `git` to determine whether `repoRoot` is a linked
 * Git worktree and, if so, resolve its `mainRepoRoot` and `worktreeGitDir`.
 */
export async function inspectLocalGitWorktreeMeta(repoRoot, fsDeps) {
  const normRoot = normPathStr(repoRoot);
  if (!normRoot) {
    return { isWorktree: false, mainRepoRoot: "", worktreeName: "", worktreeGitDir: "" };
  }
  const reader = typeof fsDeps?.readFile === "function" ? fsDeps.readFile : null;
  if (!reader) {
    return { isWorktree: false, mainRepoRoot: normRoot, worktreeName: "", worktreeGitDir: "" };
  }
  try {
    const rawPointer = await reader(joinPathSegs(repoRoot, ".git"), "utf8");
    const m = String(rawPointer || "").match(/^\s*gitdir:\s*(.+?)\s*$/mi);
    if (!m) {
      return { isWorktree: false, mainRepoRoot: normRoot, worktreeName: "", worktreeGitDir: "" };
    }
    const resolvedGitDir = resolveNormalizedPath(normRoot, m[1].trim());
    const parsed = parseWorktreeMainRepoFromGitDir(resolvedGitDir);
    if (parsed && parsed.mainRepoRoot) {
      return parsed;
    }
    return { isWorktree: false, mainRepoRoot: normRoot, worktreeName: "", worktreeGitDir: resolvedGitDir };
  } catch {
    return { isWorktree: false, mainRepoRoot: normRoot, worktreeName: "", worktreeGitDir: "" };
  }
}

/**
 * Discover all existing linked Git worktrees registered under `<mainRepoRoot>/.git/worktrees`
 * using direct filesystem reads (zero `git` subprocess spawns).
 */
export async function readLocalLinkedWorktrees(mainRepoRoot, fsDeps, diag = null) {
  const normMain = normPathStr(mainRepoRoot);
  if (!normMain) return [];
  const dirReader = typeof fsDeps?.readdir === "function" ? fsDeps.readdir : null;
  const fileReader = typeof fsDeps?.readFile === "function" ? fsDeps.readFile : null;
  const statFn = typeof fsDeps?.stat === "function" ? fsDeps.stat : null;
  const existsFn = typeof fsDeps?.exists === "function" ? fsDeps.exists : null;
  if (!dirReader || !fileReader) return [];

  const isWin = isWindowsDrivePath(normMain);
  const worktreesBase = joinPathSegs(mainRepoRoot, ".git", "worktrees");
  let entries = null;
  // Prefer plain 1-arg `readdir` first: inside `.git/worktrees`, every valid metadata entry
  // has a `<name>/gitdir` file, and Herdr QuickJS `readdir` may omit `isDirectory` on Dirents.
  try {
    entries = await dirReader(worktreesBase);
  } catch {
    entries = null;
  }
  if (!Array.isArray(entries)) {
    try {
      entries = await dirReader(worktreesBase, { withFileTypes: true });
    } catch {
      entries = null;
    }
  }
  if (!Array.isArray(entries) && isWin) {
    try {
      entries = await dirReader(worktreesBase.replace(/\//g, "\\"));
    } catch {
      entries = null;
    }
  }
  if (diag && typeof diag === "object") {
    diag.readdirCount = Array.isArray(entries) ? entries.length : 0;
    diag.readdirFailed = !Array.isArray(entries);
    diag.entryShape = describeReaddirEntryShape(entries);
    diag.candidateCount = 0;
    diag.gitdirReadCount = 0;
    diag.existsPassedCount = 0;
  }
  if (!Array.isArray(entries) || entries.length === 0) return [];

  const results = [];
  const seenRoots = new Set();

  for (const entry of entries) {
    const wtName = typeof entry === "string"
      ? entry
      : (direntIsDirectory(entry) && typeof entry?.name === "string" ? entry.name : "");
    if (!wtName || wtName === "." || wtName === "..") continue;
    if (diag && typeof diag === "object") diag.candidateCount += 1;
    const wtMetaDir = joinPathSegs(worktreesBase, wtName);
    const gitdirFile = joinPathSegs(wtMetaDir, "gitdir");
    let rawGitdir = "";
    try {
      rawGitdir = String(await fileReader(gitdirFile, "utf8") || "").trim();
    } catch {
      continue;
    }
    if (!rawGitdir) continue;
    if (diag && typeof diag === "object") diag.gitdirReadCount += 1;
    const resolvedGitFile = resolveNormalizedPath(normPathStr(wtMetaDir), rawGitdir);
    const wtRoot = resolvedGitFile.replace(/\/\.git$/i, "");
    const normWtRoot = normPathStr(wtRoot);
    const cmpWtRoot = normCmpStr(normWtRoot, isWin);
    if (!normWtRoot || !cmpWtRoot || cmpWtRoot === normCmpStr(normMain, isWin) || seenRoots.has(cmpWtRoot)) {
      continue;
    }

    let existsOnDisk = false;
    if (statFn) {
      try {
        existsOnDisk = Boolean(await statFn(normWtRoot));
      } catch {
        existsOnDisk = false;
      }
    } else if (existsFn) {
      try {
        existsOnDisk = Boolean(await existsFn(normWtRoot));
      } catch {
        existsOnDisk = false;
      }
      if (!existsOnDisk) {
        try {
          existsOnDisk = Boolean(await existsFn(joinPathSegs(normWtRoot, ".git")));
        } catch {
          existsOnDisk = false;
        }
      }
    } else {
      existsOnDisk = true;
    }
    if (!existsOnDisk) continue;
    if (diag && typeof diag === "object") diag.existsPassedCount += 1;

    let branch = "";
    try {
      const rawHead = await fileReader(joinPathSegs(wtMetaDir, "HEAD"), "utf8");
      branch = parseGitHeadBranch(typeof rawHead === "string" ? rawHead : String(rawHead || ""));
    } catch {
      branch = "";
    }

    let createdAtMs = 0;
    if (statFn) {
      try {
        const st = await statFn(gitdirFile);
        const birth = Number(st?.birthtimeMs || 0);
        const mtime = Number(st?.mtimeMs || 0);
        createdAtMs = Number.isFinite(birth) && birth > 0 ? birth : (Number.isFinite(mtime) && mtime > 0 ? mtime : 0);
      } catch {
        createdAtMs = 0;
      }
    }

    seenRoots.add(cmpWtRoot);
    const name = normWtRoot.split("/").filter(Boolean).pop() || wtName;
    results.push({
      root: normWtRoot,
      name,
      worktreeName: wtName,
      mainRepoRoot: normMain,
      worktreeGitDir: normPathStr(wtMetaDir),
      branch,
      createdAtMs,
    });
  }

  return results;
}

/**
 * Parse lock-free `git worktree list --porcelain` output (used as SSH fallback when local
 * filesystem inspection is unavailable). Returns `{ mainRepoRoot, worktrees }`.
 */
export function parseGitWorktreeListPorcelain(stdout) {
  const text = String(stdout || "");
  if (!text.trim()) return { mainRepoRoot: "", worktrees: [] };
  const blocks = text.split(/\r?\n\r?\n+/).map((b) => b.trim()).filter(Boolean);
  const parsed = [];
  for (const block of blocks) {
    let root = "";
    let branch = "";
    let prunable = false;
    let bare = false;
    for (const line of block.split(/\r?\n/)) {
      if (line.startsWith("worktree ")) {
        root = normPathStr(line.slice("worktree ".length).trim());
      } else if (line.startsWith("branch ")) {
        const ref = line.slice("branch ".length).trim();
        branch = ref.startsWith("refs/heads/") ? ref.slice("refs/heads/".length) : ref;
      } else if (line === "prunable" || line.startsWith("prunable ")) {
        prunable = true;
      } else if (line === "bare") {
        bare = true;
      }
    }
    if (root) parsed.push({ root, branch, prunable, bare });
  }
  if (parsed.length === 0) return { mainRepoRoot: "", worktrees: [] };
  const mainRepoRoot = parsed[0].root;
  const worktrees = [];
  for (let i = 1; i < parsed.length; i += 1) {
    const item = parsed[i];
    if (item.prunable || item.bare) continue;
    const name = item.root.split("/").filter(Boolean).pop() || `worktree-${i}`;
    worktrees.push({
      root: item.root,
      name,
      worktreeName: name,
      mainRepoRoot,
      worktreeGitDir: "",
      branch: item.branch,
      createdAtMs: 0,
    });
  }
  return { mainRepoRoot, worktrees };
}

function tokenizeSimpleShellArgs(argStr) {
  const tokens = [];
  const s = String(argStr || "");
  let i = 0;
  while (i < s.length) {
    while (i < s.length && /\s/.test(s[i])) i += 1;
    if (i >= s.length) break;
    let tok = "";
    const ch = s[i];
    if (ch === "\"" || ch === "'") {
      const quote = ch;
      i += 1;
      while (i < s.length && s[i] !== quote) {
        if (quote === "\"" && s[i] === "\\" && i + 1 < s.length && (s[i + 1] === "\"" || s[i + 1] === "\\")) {
          i += 1;
        }
        tok += s[i];
        i += 1;
      }
      if (i < s.length && s[i] === quote) i += 1;
    } else {
      while (i < s.length && !/\s/.test(s[i])) {
        if (s[i] === ";" || s[i] === "&" || s[i] === "|") break;
        tok += s[i];
        i += 1;
      }
      if (!tok && (s[i] === ";" || s[i] === "&" || s[i] === "|")) break;
    }
    if (tok) tokens.push(tok);
    if (i < s.length && (s[i] === ";" || s[i] === "&" || s[i] === "|")) break;
  }
  return tokens;
}

const WORKTREE_ADD_FLAGS_WITH_VALUE = new Set(["-b", "-B", "--reason", "--orphan"]);

function splitShellChainSegments(line) {
  const segments = [];
  let cur = "";
  let quote = "";
  const s = String(line || "");
  for (let i = 0; i < s.length; i += 1) {
    const ch = s[i];
    if (quote) {
      if (quote === "\"" && ch === "\\" && i + 1 < s.length) {
        cur += ch + s[i + 1];
        i += 1;
        continue;
      }
      if (ch === quote) quote = "";
      cur += ch;
      continue;
    }
    if (ch === "\"" || ch === "'") {
      quote = ch;
      cur += ch;
      continue;
    }
    if (ch === ";") {
      segments.push(cur);
      cur = "";
      continue;
    }
    if ((ch === "&" && s[i + 1] === "&") || (ch === "|" && s[i + 1] === "|")) {
      segments.push(cur);
      cur = "";
      i += 1;
      continue;
    }
    if (ch === "|" || ch === "&") {
      segments.push(cur);
      cur = "";
      continue;
    }
    cur += ch;
  }
  if (cur) segments.push(cur);
  return segments;
}

function parseCdSegmentDir(seg) {
  const cleanSeg = String(seg || "").trim().replace(/^(?:[$%>❯›•#]\s+)+/, "");
  const m = /^(?:cd|pushd|Set-Location)\s+(.*)$/i.exec(cleanSeg);
  if (!m) return "";
  const tokens = tokenizeSimpleShellArgs(m[1]);
  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i];
    if (!tok || tok === "--") continue;
    if (tok === "-Path" && i + 1 < tokens.length) return tokens[i + 1];
    if (tok.startsWith("-") || /^\/[dl]$/i.test(tok)) continue;
    return tok;
  }
  return "";
}

function expandSimpleForLoopLine(rawLine) {
  if (!rawLine || !/\bfor\s+[A-Za-z_]/i.test(rawLine) || !/\bdone\b/i.test(rawLine)) {
    return [rawLine];
  }
  const m = /\bfor\s+([A-Za-z_][A-Za-z0-9_]*)\s+in\s+([^;\r\n]+?)\s*;\s*do\s*(?:;\s*)?([\s\S]+?)\s*;\s*done\b/i.exec(rawLine);
  if (!m) return [rawLine];
  const varName = m[1];
  const items = tokenizeSimpleShellArgs(m[2]).filter((v) => v && !v.includes("$")).slice(0, 16);
  const body = m[3];
  if (items.length === 0 || !body) return [rawLine];
  const prefix = rawLine.slice(0, m.index).trim();
  const varRe = new RegExp(`\\$\\{${escapeRegexLiteral(varName)}\\}|\\$${escapeRegexLiteral(varName)}(?![A-Za-z0-9_])`, "g");
  return items.map((val) => {
    const expandedBody = body.replace(varRe, val);
    return prefix ? `${prefix} ${expandedBody}` : expandedBody;
  });
}

/**
 * Extract target path(s) from `git worktree add [options] <path>` invocations in a session
 * terminal transcript, tracking `cd`/`pushd`/`Set-Location` across chained shell segments (`&&`, `;`),
 * `-C <dir>`, `-b/-B <branch>`, quoted paths, simple `for var in ...; do ...; done` loops, and Windows separators.
 * Returns `{ path, gitCwd }[]` in chronological order (oldest -> newest).
 */
export function extractWorktreeAddTargetsFromTranscript(transcript, { isWindows = false } = {}) {
  if (typeof transcript !== "string" || !transcript) return [];
  const clean = stripAnsiEscapes(transcript);
  if (!clean) return [];
  const matches = [];
  const cmdRe = /\bgit\s+([^\r\n;|&]*?\bworktree\s+add\b[^\r\n;|&]*)/i;
  for (const origLine of clean.split(/\r?\n/)) {
    if (!origLine || !origLine.toLowerCase().includes("worktree")) continue;
    for (const rawLine of expandSimpleForLoopLine(origLine)) {
      let lineCwd = "";
      for (const seg of splitShellChainSegments(rawLine)) {
        const cdDir = parseCdSegmentDir(seg);
        if (cdDir) {
          lineCwd = lineCwd
            ? resolveNormalizedPath(lineCwd, cdDir, "", isWindows)
            : (isWindows ? (resolveNormalizedPath("", cdDir, "", true) || cdDir) : cdDir);
          continue;
        }
        const m = cmdRe.exec(seg);
        if (!m) continue;
        const tokens = tokenizeSimpleShellArgs(m[1]);
        let gitCwd = lineCwd;
        let addIdx = -1;
        for (let i = 0; i < tokens.length; i += 1) {
          if (tokens[i] === "-C" && i + 1 < tokens.length) {
            const cArg = tokens[i + 1];
            gitCwd = gitCwd
              ? resolveNormalizedPath(gitCwd, cArg, "", isWindows)
              : (isWindows ? (resolveNormalizedPath("", cArg, "", true) || cArg) : cArg);
            i += 1;
            continue;
          }
          if (tokens[i].toLowerCase() === "worktree" && tokens[i + 1]?.toLowerCase() === "add") {
            addIdx = i + 2;
            break;
          }
        }
        if (addIdx < 0) continue;
        let targetPath = "";
        for (let i = addIdx; i < tokens.length; i += 1) {
          const t = tokens[i];
          if (t === "--") {
            targetPath = tokens[i + 1] || "";
            break;
          }
          if (WORKTREE_ADD_FLAGS_WITH_VALUE.has(t)) {
            i += 1;
            continue;
          }
          if (t.startsWith("-")) continue;
          targetPath = t;
          break;
        }
        if (targetPath && !targetPath.includes("$")) {
          matches.push({ path: targetPath, gitCwd });
        }
      }
    }
  }
  return matches;
}

export const MAX_TRANSCRIPT_MATCH_CHARS = 65_536;
const MAX_JSONL_EDITED_PATHS = 512;
const MAX_JSONL_COMMANDS = 256;

const CLAUDE_MUTATING_TOOL_NAMES = new Set([
  "edit",
  "write",
  "multiedit",
  "notebookedit",
  "createfile",
  "deletefile",
]);

const AGY_MUTATING_TOOL_NAMES = new Set([
  "edit_file",
  "write_file",
  "replace_file_content",
  "multi_replace_file_content",
  "write_to_file",
  "create_file",
  "delete_file",
  "apply_patch",
]);

const AGY_SHELL_TOOL_NAMES = new Set(["run_command", "bash", "shell"]);

const MUTATING_SHELL_CMD_RE =
  /\b(?:git\s+(?:-\S+(?:\s+\S+)?\s+)*(?:worktree\s+add|commit|add|mv|rm|checkout|switch)|sed\s+-i|tee|touch|mkdir|cp)\b|(?:^|[^-])>{1,2}\s*\S/i;

const REDIRECT_TARGET_RE = /(?:^|[^-])>{1,2}\s*(?:"([^"]+)"|'([^']+)'|([^\s;|&]+))/g;
const GIT_WORKTREE_ADD_SEG_RE = /\bgit\s+(?:-\S+(?:\s+\S+)?\s+)*worktree\s+add\b/i;
const GIT_MUTATING_SUBCMDS = new Set(["add", "commit", "mv", "rm", "checkout", "switch"]);
const GIT_FILE_MUTATING_SUBCMDS = new Set(["add", "mv", "rm"]);
const GIT_VALUE_FLAGS = new Set([
  "-C", "-c", "-m", "--message", "-b", "-B", "-F", "--file", "-t", "--template", "--author", "--date",
]);
const CP_VALUE_FLAGS = new Set(["-t", "--target-directory", "-S", "--suffix", "--backup"]);
const TOUCH_MKDIR_VALUE_FLAGS = new Set(["-m", "--mode", "-t", "-d", "--date", "-r", "--reference"]);

function stripLeadingEnvAssignments(tokens) {
  let idx = 0;
  while (idx < tokens.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(tokens[idx])) {
    idx += 1;
  }
  return tokens.slice(idx);
}

function stripInlineRedirectTokens(tokens) {
  const out = [];
  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i];
    if (/^(?:\d+)?>>?$/.test(tok)) {
      i += 1; // skip redirect target
      continue;
    }
    if (/^(?:\d+)?>>?.+/.test(tok)) continue;
    out.push(tok);
  }
  return out;
}

function extractMutatedPathsFromShellSegment(seg, curCwd, { homeDir = "", isWindows = false } = {}) {
  const rawSeg = String(seg || "").trim();
  if (!rawSeg || !MUTATING_SHELL_CMD_RE.test(rawSeg)) return [];
  // `git worktree add` targets are already captured by `extractWorktreeAddTargetsFromTranscript`
  // and never mutate files inside the main checkout.
  if (GIT_WORKTREE_ADD_SEG_RE.test(rawSeg)) return [];

  const mutated = [];
  const pushTarget = (rawTok, base) => {
    const clean = String(rawTok || "").trim().replace(/^[("'`]+|[)"'`,;]+$/g, "");
    if (!clean || clean.startsWith("/dev/")) return;
    const norm = resolveNormalizedPath(base, clean, homeDir, isWindows);
    if (norm) mutated.push(norm);
  };

  // Capture explicit output redirection targets (`> target`, `>> target`) without harvesting read-only inputs.
  REDIRECT_TARGET_RE.lastIndex = 0;
  let redirMatch;
  while ((redirMatch = REDIRECT_TARGET_RE.exec(rawSeg)) !== null) {
    const target = redirMatch[1] || redirMatch[2] || redirMatch[3] || "";
    if (target) pushTarget(target, curCwd);
  }

  const rawTokens = stripLeadingEnvAssignments(tokenizeSimpleShellArgs(rawSeg));
  const tokens = stripInlineRedirectTokens(rawTokens);
  if (tokens.length === 0) return mutated;

  const cmd = String(tokens[0] || "").replace(/^.*\//, "").toLowerCase();

  if (cmd === "cp") {
    let targetDir = "";
    const positionals = [];
    for (let i = 1; i < tokens.length; i += 1) {
      const tok = tokens[i];
      if (tok === "--") {
        for (let j = i + 1; j < tokens.length; j += 1) positionals.push(tokens[j]);
        break;
      }
      if (tok.startsWith("--target-directory=")) {
        targetDir = tok.slice("--target-directory=".length);
        continue;
      }
      if (CP_VALUE_FLAGS.has(tok) && i + 1 < tokens.length) {
        if (tok === "-t" || tok === "--target-directory") targetDir = tokens[i + 1];
        i += 1;
        continue;
      }
      if (tok.startsWith("-")) continue;
      positionals.push(tok);
    }
    // `cp SRC... DEST` only writes to `DEST` (or `-t DIR`), NEVER to `SRC`.
    if (targetDir) {
      pushTarget(targetDir, curCwd);
    } else if (positionals.length >= 2) {
      pushTarget(positionals[positionals.length - 1], curCwd);
    }
    return mutated;
  }

  if (cmd === "tee") {
    for (let i = 1; i < tokens.length; i += 1) {
      const tok = tokens[i];
      if (tok === "--") continue;
      if (tok.startsWith("-")) continue;
      pushTarget(tok, curCwd);
    }
    return mutated;
  }

  if (cmd === "touch" || cmd === "mkdir") {
    for (let i = 1; i < tokens.length; i += 1) {
      const tok = tokens[i];
      if (tok === "--") continue;
      if (TOUCH_MKDIR_VALUE_FLAGS.has(tok) && i + 1 < tokens.length) {
        i += 1;
        continue;
      }
      if (tok.startsWith("-")) continue;
      pushTarget(tok, curCwd);
    }
    return mutated;
  }

  if (cmd === "sed") {
    let hasInPlace = false;
    let hasExplicitScript = false;
    const positionals = [];
    for (let i = 1; i < tokens.length; i += 1) {
      const tok = tokens[i];
      if (tok === "-i" || tok.startsWith("-i") || tok === "--in-place" || tok.startsWith("--in-place=")) {
        hasInPlace = true;
        continue;
      }
      if ((tok === "-e" || tok === "-f" || tok === "--expression" || tok === "--file") && i + 1 < tokens.length) {
        hasExplicitScript = true;
        i += 1;
        continue;
      }
      if (tok.startsWith("-")) continue;
      positionals.push(tok);
    }
    if (hasInPlace) {
      const fileArgs = hasExplicitScript ? positionals : positionals.slice(1);
      for (const f of fileArgs) pushTarget(f, curCwd);
    }
    return mutated;
  }

  if (cmd === "git") {
    let segCwd = curCwd;
    let subcmd = "";
    let subcmdIdx = -1;
    for (let i = 1; i < tokens.length; i += 1) {
      const tok = tokens[i];
      if (tok === "-C" && i + 1 < tokens.length) {
        const resolvedDir = resolveNormalizedPath(segCwd, tokens[i + 1], homeDir, isWindows);
        if (resolvedDir) segCwd = resolvedDir;
        i += 1;
        continue;
      }
      if (GIT_VALUE_FLAGS.has(tok) && i + 1 < tokens.length) {
        i += 1;
        continue;
      }
      if (tok.startsWith("-")) continue;
      subcmd = tok.toLowerCase();
      subcmdIdx = i;
      break;
    }
    if (!GIT_MUTATING_SUBCMDS.has(subcmd)) return mutated;
    // Attribute the mutated git repo root (e.g. `git -C <worktree> commit`) so worktrees
    // receive session attribution even when no individual file path arguments were passed.
    if (segCwd) mutated.push(segCwd);
    if (GIT_FILE_MUTATING_SUBCMDS.has(subcmd)) {
      for (let i = subcmdIdx + 1; i < tokens.length; i += 1) {
        const tok = tokens[i];
        if (tok === "--") continue;
        if (GIT_VALUE_FLAGS.has(tok) && i + 1 < tokens.length) {
          i += 1;
          continue;
        }
        if (tok.startsWith("-")) continue;
        if (looksLikePathToken(tok)) pushTarget(tok, segCwd);
      }
    }
    return mutated;
  }

  return mutated;
}

function looksLikePathToken(rawTok) {
  const s = String(rawTok || "").trim().replace(/^[("'`]+|[)"'`,;]+$/g, "");
  if (!s || s.length < 2) return false;
  if (/^(?:[a-zA-Z]+:\/\/|\/dev\/|-)/.test(s)) return false;
  if (/^s[\/|#:].*[\/|#:].*$/.test(s)) return false;
  return (
    s.startsWith("/") ||
    s.startsWith("~/") ||
    s.startsWith("./") ||
    s.startsWith("../") ||
    s.startsWith(".\\") ||
    s.startsWith("..\\") ||
    /^[a-zA-Z]:[\\/]/.test(s)
  );
}

/**
 * Extract mutating file paths, shell commands, and `git worktree add` targets from
 * Claude Code or Antigravity (`agy`) JSONL transcripts while ignoring read-only lookups.
 */
export function extractSessionSignalsFromJsonl(jsonlText, { isWindows = false, homeDir = "" } = {}) {
  const empty = { editedPaths: [], commands: [], commandText: "", worktreeAddTargets: [] };
  if (typeof jsonlText !== "string" || !jsonlText.trim()) return empty;

  const editedSet = new Set();
  const commands = [];
  const worktreeAddTargets = [];

  const pushEditedPath = (rawPath, baseCwd = "") => {
    if (editedSet.size >= MAX_JSONL_EDITED_PATHS) return;
    if (typeof rawPath !== "string" || !rawPath.trim()) return;
    const norm = resolveNormalizedPath(baseCwd, rawPath, homeDir, isWindows);
    if (norm) editedSet.add(norm);
  };

  const handleShellCommand = (rawCmd, baseCwd = "") => {
    const raw = String(rawCmd || "").trim();
    if (!raw) return;
    const flattened = raw
      .replace(/\\\r?\n/g, " ")
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => Boolean(l) && !l.startsWith("#"))
      .join(" ; ");
    if (!flattened) return;

    const effectiveCmd = baseCwd
      ? `cd "${String(baseCwd).replace(/"/g, '\\"')}" && ${flattened}`
      : flattened;
    if (commands.length < MAX_JSONL_COMMANDS) {
      commands.push(effectiveCmd);
    }

    const wtAdds = extractWorktreeAddTargetsFromTranscript(effectiveCmd, { isWindows });
    for (const wt of wtAdds) {
      worktreeAddTargets.push(wt);
      const wtBase = wt.gitCwd
        ? resolveNormalizedPath(baseCwd, wt.gitCwd, homeDir, isWindows)
        : normPathStr(baseCwd);
      const wtResolved = resolveNormalizedPath(wtBase, wt.path, homeDir, isWindows);
      if (wtResolved) editedSet.add(wtResolved);
    }

    if (!MUTATING_SHELL_CMD_RE.test(flattened)) return;

    let curCwd = resolveNormalizedPath("", baseCwd, homeDir, isWindows);
    for (const seg of splitShellChainSegments(flattened)) {
      const cdDir = parseCdSegmentDir(seg);
      if (cdDir) {
        const nextDir = resolveNormalizedPath(curCwd, cdDir, homeDir, isWindows);
        if (nextDir) {
          curCwd = nextDir;
        }
        continue;
      }
      const segMutated = extractMutatedPathsFromShellSegment(seg, curCwd, { homeDir, isWindows });
      for (const p of segMutated) {
        pushEditedPath(p, "");
      }
    }
  };

  for (const rawLine of jsonlText.split(/\r?\n/)) {
    const s = rawLine.trim();
    if (!s || s[0] !== "{") continue;
    let obj;
    try {
      obj = JSON.parse(s);
    } catch {
      continue;
    }
    if (!obj || typeof obj !== "object") continue;
    const entryCwd = typeof obj.cwd === "string" ? obj.cwd.trim() : "";

    // Claude Code assistant message with tool_use content blocks
    if (obj.type === "assistant" && Array.isArray(obj.message?.content)) {
      for (const block of obj.message.content) {
        if (!block || typeof block !== "object" || block.type !== "tool_use") continue;
        const name = String(block.name || "").trim().toLowerCase();
        const inp = block.input && typeof block.input === "object" ? block.input : null;
        if (!inp) continue;
        if (CLAUDE_MUTATING_TOOL_NAMES.has(name)) {
          pushEditedPath(inp.file_path ?? inp.path ?? inp.notebook_path, entryCwd);
          if (Array.isArray(inp.edits)) {
            for (const ed of inp.edits) {
              pushEditedPath(ed?.file_path ?? ed?.path, entryCwd);
            }
          }
        } else if (name === "bash" && typeof inp.command === "string") {
          handleShellCommand(inp.command, entryCwd);
        } else if (name === "agent" || name === "task") {
          // Delegated subagent invocation: preserve bounded path cues (without adding to
          // `editedPaths`, so read-only references to a main repo never un-shadow it) and
          // capture any embedded `git worktree add` directives.
          const rawPrompt = [inp.description, inp.prompt]
            .filter((v) => typeof v === "string" && v.trim())
            .join(" ");
          if (rawPrompt) {
            const boundedPrompt = rawPrompt.slice(0, 2048);
            const wtAdds = extractWorktreeAddTargetsFromTranscript(boundedPrompt, { isWindows });
            for (const wt of wtAdds) {
              worktreeAddTargets.push(wt);
              const wtBase = wt.gitCwd
                ? resolveNormalizedPath(entryCwd, wt.gitCwd, homeDir, isWindows)
                : normPathStr(entryCwd);
              const wtResolved = resolveNormalizedPath(wtBase, wt.path, homeDir, isWindows);
              if (wtResolved) editedSet.add(wtResolved);
            }
            if ((boundedPrompt.includes("/") || boundedPrompt.includes("\\")) && commands.length < MAX_JSONL_COMMANDS) {
              commands.push(boundedPrompt.replace(/\s+/g, " ").trim());
            }
          }
        }
      }
      continue;
    }

    // Antigravity (`agy`) planner response with tool_calls
    if (obj.type === "PLANNER_RESPONSE" && Array.isArray(obj.tool_calls)) {
      for (const call of obj.tool_calls) {
        if (!call || typeof call !== "object") continue;
        const name = String(call.name || "").trim().toLowerCase();
        const args = call.args && typeof call.args === "object" ? call.args : null;
        if (!args) continue;
        if (AGY_MUTATING_TOOL_NAMES.has(name)) {
          pushEditedPath(args.Path ?? args.TargetFile ?? args.path ?? args.file_path, entryCwd);
        } else if (AGY_SHELL_TOOL_NAMES.has(name)) {
          const cmd = args.CommandLine ?? args.command ?? "";
          const cmdCwd = typeof (args.Cwd ?? args.cwd) === "string" ? (args.Cwd ?? args.cwd) : entryCwd;
          handleShellCommand(cmd, cmdCwd);
        }
      }
    }
  }

  return {
    editedPaths: Array.from(editedSet),
    commands,
    commandText: commands.join("\n"),
    worktreeAddTargets,
  };
}

export const DEFAULT_JSONL_TAIL_BYTES = 393_216;
export const DEFAULT_JSONL_HEAD_BYTES = 131_072;
export const DEFAULT_JSONL_MAX_FULL_READ_BYTES = 8 * 1024 * 1024;
export const DEFAULT_JSONL_NOSTAT_TTL_MS = 4000;
const JSONL_HEAD_TAIL_BOUNDARY = "\n__HERDR_JSONL_BOUNDARY__\n";
const JSONL_HEAD_TAIL_BOUNDARY_RE = /\r?\n__HERDR_JSONL_BOUNDARY__\r?\n/;
const WINDOWS_POWERSHELL_TAIL_TIMEOUT_MS = 8_000;
const WINDOWS_CMD_SIZE_PROBE_TIMEOUT_MS = 2_500;
const UNSAFE_CMD_PATH_RE = /["&|<>^%\r\n]/;

function splitHeadTailBoundary(combined) {
  if (!combined) return null;
  const m = JSONL_HEAD_TAIL_BOUNDARY_RE.exec(combined);
  if (!m) return null;
  return {
    headPart: combined.slice(0, m.index),
    tailPart: combined.slice(m.index + m[0].length),
  };
}

export function sliceBoundedHeadAndTailText(fullText, limit, headLimit = 0) {
  const full = String(fullText || "");
  if (!full) return "";
  if (headLimit > 0 && full.length > limit + headLimit) {
    const headClean = trimPartialHeadChunk(full.slice(0, headLimit));
    const tailClean = trimPartialTailChunk(full.slice(-limit));
    return headClean && tailClean ? `${headClean}\n${tailClean}` : (headClean || tailClean);
  }
  if (headLimit > 0) return full;
  if (full.length > limit) {
    return trimPartialTailChunk(full.slice(-limit));
  }
  return full;
}

function trimPartialHeadChunk(raw) {
  if (!raw) return "";
  const lastNl = raw.lastIndexOf("\n");
  return lastNl >= 0 ? raw.slice(0, lastNl) : raw;
}

function trimPartialTailChunk(raw) {
  if (!raw) return "";
  const firstNl = raw.indexOf("\n");
  return firstNl >= 0 ? raw.slice(firstNl + 1) : raw;
}

function decodeUtf8Bytes(bytes) {
  if (!bytes || bytes.length === 0) return "";
  if (typeof TextDecoder === "function") return new TextDecoder("utf-8").decode(bytes);
  if (typeof Buffer !== "undefined") return Buffer.from(bytes).toString("utf8");
  return "";
}

/**
 * List bounded Claude Code subagent JSONL transcript paths (`<sessionId>/subagents/*.jsonl`)
 * from a directory listing of `<parentJsonlPath without .jsonl>/subagents`.
 */
export function listSubagentJsonlPaths(parentJsonlPath, dirEntries, maxFiles = 8) {
  if (typeof parentJsonlPath !== "string" || !/\.jsonl$/i.test(parentJsonlPath)) return [];
  if (!Array.isArray(dirEntries) || dirEntries.length === 0) return [];
  const cap = Math.max(1, Math.min(32, Number(maxFiles) || 8));
  const subDir = `${parentJsonlPath.slice(0, -6)}/subagents`;
  const names = [];
  for (const entry of dirEntries) {
    const name = typeof entry === "string" ? entry : entry?.name;
    if (typeof name !== "string") continue;
    const trimmed = name.trim();
    if (!trimmed || trimmed.startsWith(".") || !trimmed.toLowerCase().endsWith(".jsonl")) continue;
    names.push(trimmed);
  }
  names.sort((a, b) => a.localeCompare(b));
  const selected = names.length > cap ? names.slice(names.length - cap) : names;
  return selected.map((name) => `${subDir}/${name}`);
}

/**
 * Read up to the trailing `tailBytes` (and optionally leading `headBytes` so early-session
 * commands like `git worktree add` survive long transcripts) of an agent JSONL transcript
 * without assuming `fsPromises.stat` or `fsPromises.open` exist (Herdr QuickJS runtimes omit
 * both). Never falls back to an unbounded `readFile` when the file size is unknown, preventing
 * QuickJS OOM on multi-MB transcripts.
 */
export async function readBoundedJsonlTail(
  jsonlPath,
  {
    fsApi = null,
    execFn = null,
    isWindows = false,
    tailBytes = DEFAULT_JSONL_TAIL_BYTES,
    headBytes = 0,
    maxFullReadBytes = DEFAULT_JSONL_MAX_FULL_READ_BYTES,
    nowMs = Date.now(),
    noStatTtlMs = DEFAULT_JSONL_NOSTAT_TTL_MS,
    cache = null,
  } = {},
) {
  if (!jsonlPath) return { sigKey: "", rawSlice: "", fromCache: false, cached: null };
  const limit = Math.max(1024, Number(tailBytes) || DEFAULT_JSONL_TAIL_BYTES);
  const headLimit = Math.max(0, Number(headBytes) || 0);

  let st = null;
  if (typeof fsApi?.stat === "function") {
    try {
      st = await fsApi.stat(jsonlPath);
    } catch {
      st = null;
    }
  }

  const hasStat = Boolean(st && Number.isFinite(Number(st.size)));
  const stSize = hasStat ? Math.max(0, Number(st.size)) : -1;
  const ttl = Math.max(500, Number(noStatTtlMs) || DEFAULT_JSONL_NOSTAT_TTL_MS);
  const headTag = headLimit > 0 ? `|h:${headLimit}` : "";
  const sigKey = hasStat
    ? `${jsonlPath}|${stSize}:${Math.trunc(Number(st.mtimeMs || 0))}${headTag}`
    : `${jsonlPath}|nostat:${Math.floor((Number(nowMs) || Date.now()) / ttl)}${headTag}`;

  if (cache instanceof Map && cache.has(sigKey)) {
    return { sigKey, rawSlice: "", fromCache: true, cached: cache.get(sigKey) };
  }

  let rawSlice = "";
  let alreadyTrimmed = false;
  const needsTailRead = !hasStat || stSize > limit;

  if (needsTailRead) {
    if (hasStat && typeof fsApi?.open === "function") {
      let fh = null;
      const readRange = async (startPos, readLen) => {
        if (readLen <= 0) return "";
        const buf = new Uint8Array(readLen);
        let totalRead = 0;
        while (totalRead < readLen) {
          const res = await fh.read(buf, totalRead, readLen - totalRead, startPos + totalRead);
          const bytesRead = Number(res?.bytesRead || 0);
          if (bytesRead <= 0) break;
          totalRead += bytesRead;
        }
        if (totalRead <= 0) return "";
        const slice = totalRead === buf.length ? buf : buf.subarray(0, totalRead);
        return decodeUtf8Bytes(slice);
      };
      try {
        fh = await fsApi.open(jsonlPath, "r");
        if (headLimit > 0 && stSize <= limit + headLimit) {
          rawSlice = await readRange(0, stSize);
          alreadyTrimmed = true;
        } else if (headLimit > 0) {
          const headText = trimPartialHeadChunk(await readRange(0, headLimit));
          const tailText = trimPartialTailChunk(await readRange(Math.max(0, stSize - limit), limit));
          rawSlice = headText && tailText ? `${headText}\n${tailText}` : (headText || tailText);
          alreadyTrimmed = true;
        } else {
          const startPos = Math.max(0, stSize - limit);
          rawSlice = await readRange(startPos, stSize - startPos);
        }
      } catch {
        rawSlice = "";
      } finally {
        try { await fh?.close?.(); } catch {}
      }
    }

    if (!rawSlice && typeof execFn === "function") {
      if (!isWindows) {
        try {
          if (headLimit > 0) {
            const htRes = await execFn(
              "sh",
              [
                "-c",
                'head -c "$1" "$3"; printf "\\n__HERDR_JSONL_BOUNDARY__\\n"; tail -c "$2" "$3"',
                "sh",
                String(headLimit),
                String(limit),
                jsonlPath,
              ],
              { timeout: 3000 },
            );
            const combined = htRes?.code === 0 ? String(htRes.stdout || "") : "";
            if (combined) {
              const parts = splitHeadTailBoundary(combined);
              if (parts) {
                const { headPart, tailPart } = parts;
                if (headPart.length < headLimit) {
                  rawSlice = headPart;
                } else {
                  const headClean = trimPartialHeadChunk(headPart);
                  const tailClean = tailPart.length >= limit ? trimPartialTailChunk(tailPart) : tailPart;
                  rawSlice = headClean && tailClean ? `${headClean}\n${tailClean}` : (headClean || tailClean);
                }
                alreadyTrimmed = true;
              } else {
                rawSlice = combined;
              }
            }
          } else {
            const tailRes = await execFn("tail", ["-c", String(limit), jsonlPath], { timeout: 2500 });
            rawSlice = tailRes?.code === 0 ? String(tailRes.stdout || "") : "";
          }
        } catch {
          rawSlice = "";
        }
      } else {
        try {
          const escapedJsonl = String(jsonlPath).replace(/'/g, "''");
          const psScript = headLimit > 0
            ? `[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; $fs = [System.IO.File]::Open('${escapedJsonl}', [System.IO.FileMode]::Open, [System.IO.FileAccess]::Read, [System.IO.FileShare]::ReadWrite); try { $head = [int64]${headLimit}; $tail = [int64]${limit}; if ($fs.Length -le ($head + $tail)) { $n = [int]$fs.Length; if ($n -gt 0) { $b = New-Object byte[] $n; $r = 0; while ($r -lt $n) { $k = $fs.Read($b, $r, $n - $r); if ($k -le 0) { break }; $r += $k }; if ($r -gt 0) { [Console]::Out.Write([System.Text.Encoding]::UTF8.GetString($b, 0, $r)) } } } else { $hn = [int]$head; $hb = New-Object byte[] $hn; $hr = 0; while ($hr -lt $hn) { $k = $fs.Read($hb, $hr, $hn - $hr); if ($k -le 0) { break }; $hr += $k }; if ($hr -gt 0) { [Console]::Out.Write([System.Text.Encoding]::UTF8.GetString($hb, 0, $hr)) }; [Console]::Out.Write("\`n__HERDR_JSONL_BOUNDARY__\`n"); $s = [Math]::Max([int64]0, $fs.Length - $tail); $null = $fs.Seek($s, [System.IO.SeekOrigin]::Begin); $tn = [int]($fs.Length - $s); if ($tn -gt 0) { $tb = New-Object byte[] $tn; $tr = 0; while ($tr -lt $tn) { $k = $fs.Read($tb, $tr, $tn - $tr); if ($k -le 0) { break }; $tr += $k }; if ($tr -gt 0) { [Console]::Out.Write([System.Text.Encoding]::UTF8.GetString($tb, 0, $tr)) } } } } finally { $fs.Dispose() }`
            : `[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; $fs = [System.IO.File]::Open('${escapedJsonl}', [System.IO.FileMode]::Open, [System.IO.FileAccess]::Read, [System.IO.FileShare]::ReadWrite); try { $s = [Math]::Max([int64]0, $fs.Length - [int64]${limit}); $null = $fs.Seek($s, [System.IO.SeekOrigin]::Begin); $n = [int]($fs.Length - $s); if ($n -gt 0) { $b = New-Object byte[] $n; $r = 0; while ($r -lt $n) { $k = $fs.Read($b, $r, $n - $r); if ($k -le 0) { break }; $r += $k }; if ($r -gt 0) { [Console]::Out.Write([System.Text.Encoding]::UTF8.GetString($b, 0, $r)) } } } finally { $fs.Dispose() }`;
          const tailRes = await execFn("powershell", ["-NoProfile", "-Command", psScript], { timeout: WINDOWS_POWERSHELL_TAIL_TIMEOUT_MS });
          const combined = tailRes?.code === 0 ? String(tailRes.stdout || "") : "";
          if (combined && headLimit > 0) {
            const parts = splitHeadTailBoundary(combined);
            if (parts) {
              const headClean = trimPartialHeadChunk(parts.headPart);
              const tailClean = trimPartialTailChunk(parts.tailPart);
              rawSlice = headClean && tailClean ? `${headClean}\n${tailClean}` : (headClean || tailClean);
            } else {
              rawSlice = combined;
            }
            alreadyTrimmed = true;
          } else {
            rawSlice = combined;
          }
        } catch {
          rawSlice = "";
        }
      }
    }
  }

  if (!rawSlice && hasStat && stSize > 0 && stSize <= maxFullReadBytes && typeof fsApi?.readFile === "function") {
    try {
      const full = String(await fsApi.readFile(jsonlPath, "utf8") || "");
      rawSlice = sliceBoundedHeadAndTailText(full, limit, headLimit);
      alreadyTrimmed = true;
    } catch {
      rawSlice = "";
    }
  }

  if (!alreadyTrimmed && rawSlice && ((hasStat && stSize > limit) || rawSlice.length >= limit)) {
    const nlIdx = rawSlice.indexOf("\n");
    if (nlIdx >= 0) rawSlice = rawSlice.slice(nlIdx + 1);
  }

  return { sigKey, rawSlice, fromCache: false, cached: null };
}

/**
 * Batch-read bounded slices of one or more agent JSONL transcripts (e.g. parent session +
 * delegated Claude Code subagents). On Windows QuickJS where `fs.stat`/`fs.open` are absent
 * and PowerShell cold-starts take 3.5-5s, probes exact file sizes for all uncached paths in a
 * single ~15ms `cmd /c` call and reads verified <= `maxFullReadBytes` files natively via
 * `fsApi.readFile` (avoiding PowerShell timeouts while staying strictly OOM-safe).
 */
export async function readBoundedJsonlBatch(
  items,
  {
    fsApi = null,
    execFn = null,
    isWindows = false,
    maxFullReadBytes = DEFAULT_JSONL_MAX_FULL_READ_BYTES,
    nowMs = Date.now(),
    noStatTtlMs = DEFAULT_JSONL_NOSTAT_TTL_MS,
    cache = null,
    concurrency = 4,
  } = {},
) {
  if (!Array.isArray(items) || items.length === 0) return [];
  const ttl = Math.max(500, Number(noStatTtlMs) || DEFAULT_JSONL_NOSTAT_TTL_MS);
  const bucket = Math.floor((Number(nowMs) || Date.now()) / ttl);
  const maxBytes = Math.max(65_536, Number(maxFullReadBytes) || DEFAULT_JSONL_MAX_FULL_READ_BYTES);
  const hasNativeStat = typeof fsApi?.stat === "function";

  const results = new Array(items.length).fill(null);
  const pendingIndices = [];

  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    const jsonlPath = typeof item === "string" ? item : String(item?.path || "");
    const limit = Math.max(1024, Number(item?.tailBytes) || DEFAULT_JSONL_TAIL_BYTES);
    const headLimit = Math.max(0, Number(item?.headBytes) || 0);
    if (!jsonlPath) {
      results[i] = { path: "", sigKey: "", rawSlice: "", fromCache: false, cached: null };
      continue;
    }
    const headTag = headLimit > 0 ? `|h:${headLimit}` : "";
    const noStatKey = `${jsonlPath}|nostat:${bucket}${headTag}`;
    if (!hasNativeStat && cache instanceof Map && cache.has(noStatKey)) {
      results[i] = { path: jsonlPath, sigKey: noStatKey, rawSlice: "", fromCache: true, cached: cache.get(noStatKey) };
      continue;
    }
    pendingIndices.push({ idx: i, path: jsonlPath, limit, headLimit, noStatKey });
  }

  if (pendingIndices.length === 0) return results;

  // Fast Windows QuickJS path: probe exact file sizes via quote-free `cmd /c dir /-c /a-d <dir>`
  // grouped per parent directory (typically 1-2 calls, ~20ms total, locale-independent), then
  // read every verified <= maxBytes file natively via `fsApi.readFile` (0 PowerShell spawns!).
  const remaining = [];
  if (isWindows && !hasNativeStat && typeof fsApi?.readFile === "function" && typeof execFn === "function") {
    const safeCmdItems = pendingIndices.filter((p) => !UNSAFE_CMD_PATH_RE.test(p.path));
    const unsafeCmdItems = pendingIndices.filter((p) => UNSAFE_CMD_PATH_RE.test(p.path));
    for (const u of unsafeCmdItems) remaining.push(u);

    const sizeByCmpPath = new Map();
    if (safeCmdItems.length > 0) {
      const byDir = new Map();
      for (const entry of safeCmdItems) {
        const normP = normPathStr(entry.path);
        const slashIdx = normP.lastIndexOf("/");
        if (slashIdx <= 0) continue;
        const dirNorm = normP.slice(0, slashIdx);
        const base = normP.slice(slashIdx + 1);
        if (!dirNorm || !base) continue;
        const dirKey = normCmpStr(dirNorm, true);
        let group = byDir.get(dirKey);
        if (!group) {
          group = { dirWin: dirNorm.replace(/\//g, "\\"), targets: [] };
          byDir.set(dirKey, group);
        }
        group.targets.push({ cmpPath: normCmpStr(entry.path, true), lowerBase: base.toLowerCase() });
      }
      const dirGroups = Array.from(byDir.values());
      await runWithConcurrency(dirGroups, 4, async (group) => {
        try {
          const cmdRes = await execFn(
            "cmd",
            ["/c", "dir", "/-c", "/a-d", group.dirWin],
            { timeout: WINDOWS_CMD_SIZE_PROBE_TIMEOUT_MS },
          );
          if (cmdRes?.code !== 0 || !cmdRes.stdout) return;
          for (const rawLine of String(cmdRes.stdout).split(/\r?\n/)) {
            const trimmed = rawLine.trimEnd();
            if (!trimmed) continue;
            // Also accept legacy `<size>|<fullPath>` lines if emitted by mocks/wrappers.
            const sep = trimmed.indexOf("|");
            if (sep > 0) {
              const sz = Number.parseInt(trimmed.slice(0, sep).trim(), 10);
              const fullPath = trimmed.slice(sep + 1).trim();
              const cmp = normCmpStr(fullPath, true);
              if (cmp && Number.isFinite(sz) && sz >= 0) {
                sizeByCmpPath.set(cmp, sz);
                continue;
              }
            }
            const lowerLine = trimmed.toLowerCase();
            for (const target of group.targets) {
              if (!lowerLine.endsWith(target.lowerBase)) continue;
              const prefix = trimmed.slice(0, trimmed.length - target.lowerBase.length);
              const szMatch = prefix.match(/(?:^|\s)(\d+)\s+$/);
              if (szMatch) {
                const sz = Number.parseInt(szMatch[1], 10);
                if (Number.isFinite(sz) && sz >= 0) {
                  sizeByCmpPath.set(target.cmpPath, sz);
                }
                break;
              }
            }
          }
        } catch {
          // Fall through to batched PowerShell bounded reader for unmatched items
        }
      });
    }

    const fastReadable = [];
    for (const entry of safeCmdItems) {
      const probedSize = sizeByCmpPath.get(normCmpStr(entry.path, true));
      if (probedSize === 0) {
        results[entry.idx] = { path: entry.path, sigKey: entry.noStatKey, rawSlice: "", fromCache: false, cached: null };
      } else if (Number.isFinite(probedSize) && probedSize > 0 && probedSize <= maxBytes) {
        fastReadable.push(entry);
      } else {
        remaining.push(entry);
      }
    }

    if (fastReadable.length > 0) {
      await runWithConcurrency(fastReadable, Math.max(1, concurrency), async (entry) => {
        try {
          const full = String(await fsApi.readFile(entry.path, "utf8") || "");
          const rawSlice = sliceBoundedHeadAndTailText(full, entry.limit, entry.headLimit);
          results[entry.idx] = { path: entry.path, sigKey: entry.noStatKey, rawSlice, fromCache: false, cached: null };
        } catch {
          // e.g. EBUSY file lock -> fall back to PowerShell FileShare.ReadWrite
          remaining.push(entry);
        }
      });
    }
  } else {
    remaining.push(...pendingIndices);
  }

  // When multiple Windows files remain (e.g. >maxFullReadBytes or EBUSY), read ALL of them in
  // ONE single PowerShell startup instead of spawning N separate 1.3s PowerShell processes.
  let unresolved = remaining;
  if (isWindows && remaining.length > 1 && typeof execFn === "function") {
    try {
      const specs = remaining.map((entry, k) => {
        const esc = String(entry.path).replace(/'/g, "''");
        return `@('${esc}',${entry.headLimit},${entry.limit},${k})`;
      });
      const psBatchScript = [
        "[Console]::OutputEncoding = [System.Text.Encoding]::UTF8;",
        `$items = @(${specs.join(",")});`,
        "foreach ($it in $items) {",
        "  $p = $it[0]; $head = [int64]$it[1]; $tail = [int64]$it[2]; $k = $it[3];",
        "  [Console]::Out.Write(\"`n__HERDR_BATCH_START_$k`__`n\");",
        "  try {",
        "    $fs = [System.IO.File]::Open($p, [System.IO.FileMode]::Open, [System.IO.FileAccess]::Read, [System.IO.FileShare]::ReadWrite);",
        "    try {",
        "      if ($head -gt 0 -and $fs.Length -gt ($head + $tail)) {",
        "        $hn = [int]$head; $hb = New-Object byte[] $hn; $hr = 0;",
        "        while ($hr -lt $hn) { $c = $fs.Read($hb, $hr, $hn - $hr); if ($c -le 0) { break }; $hr += $c };",
        "        if ($hr -gt 0) { [Console]::Out.Write([System.Text.Encoding]::UTF8.GetString($hb, 0, $hr)) };",
        "        [Console]::Out.Write(\"`n__HERDR_JSONL_BOUNDARY__`n\");",
        "        $s = [Math]::Max([int64]0, $fs.Length - $tail); $null = $fs.Seek($s, [System.IO.SeekOrigin]::Begin);",
        "        $tn = [int]($fs.Length - $s);",
        "        if ($tn -gt 0) { $tb = New-Object byte[] $tn; $tr = 0; while ($tr -lt $tn) { $c = $fs.Read($tb, $tr, $tn - $tr); if ($c -le 0) { break }; $tr += $c }; if ($tr -gt 0) { [Console]::Out.Write([System.Text.Encoding]::UTF8.GetString($tb, 0, $tr)) } }",
        "      } else {",
        "        $s = if ($head -gt 0) { [int64]0 } else { [Math]::Max([int64]0, $fs.Length - $tail) };",
        "        if ($s -gt 0) { $null = $fs.Seek($s, [System.IO.SeekOrigin]::Begin) };",
        "        $n = [int]($fs.Length - $s);",
        "        if ($n -gt 0) { $b = New-Object byte[] $n; $r = 0; while ($r -lt $n) { $c = $fs.Read($b, $r, $n - $r); if ($c -le 0) { break }; $r += $c }; if ($r -gt 0) { [Console]::Out.Write([System.Text.Encoding]::UTF8.GetString($b, 0, $r)) } }",
        "      }",
        "    } finally { $fs.Dispose() }",
        "  } catch {}",
        "  [Console]::Out.Write(\"`n__HERDR_BATCH_END_$k`__`n\");",
        "}",
      ].join(" ");
      const psRes = await execFn("powershell", ["-NoProfile", "-Command", psBatchScript], {
        timeout: Math.max(WINDOWS_POWERSHELL_TAIL_TIMEOUT_MS, 9_000),
      });
      const out = psRes?.code === 0 ? String(psRes.stdout || "") : "";
      if (out && out.includes("__HERDR_BATCH_START_")) {
        const nextUnresolved = [];
        for (let k = 0; k < remaining.length; k += 1) {
          const entry = remaining[k];
          const startRe = new RegExp(`(?:^|\\r?\\n)__HERDR_BATCH_START_${k}__\\r?\\n`);
          const endRe = new RegExp(`\\r?\\n__HERDR_BATCH_END_${k}__(?:\\r?\\n|$)`);
          const sm = startRe.exec(out);
          if (!sm) {
            nextUnresolved.push(entry);
            continue;
          }
          const bodyStart = sm.index + sm[0].length;
          const em = endRe.exec(out.slice(bodyStart));
          if (!em) {
            nextUnresolved.push(entry);
            continue;
          }
          let combined = out.slice(bodyStart, bodyStart + em.index);
          let rawSlice = combined;
          if (combined && entry.headLimit > 0) {
            const parts = splitHeadTailBoundary(combined);
            if (parts) {
              const headClean = trimPartialHeadChunk(parts.headPart);
              const tailClean = trimPartialTailChunk(parts.tailPart);
              rawSlice = headClean && tailClean ? `${headClean}\n${tailClean}` : (headClean || tailClean);
            }
          } else if (rawSlice && rawSlice.length >= entry.limit) {
            const nlIdx = rawSlice.indexOf("\n");
            if (nlIdx >= 0) rawSlice = rawSlice.slice(nlIdx + 1);
          }
          results[entry.idx] = { path: entry.path, sigKey: entry.noStatKey, rawSlice, fromCache: false, cached: null };
        }
        unresolved = nextUnresolved;
      }
    } catch {
      unresolved = remaining;
    }
  }

  if (unresolved.length > 0) {
    await runWithConcurrency(unresolved, Math.max(1, isWindows ? 2 : concurrency), async (entry) => {
      const res = await readBoundedJsonlTail(entry.path, {
        fsApi,
        execFn,
        isWindows,
        tailBytes: entry.limit,
        headBytes: entry.headLimit,
        maxFullReadBytes: maxBytes,
        nowMs,
        noStatTtlMs: ttl,
        cache,
      });
      results[entry.idx] = { path: entry.path, ...res };
    });
  }

  return results;
}

/**
 * Compute unique service ID and non-colliding display label for a linked Git worktree
 * so multiple microservices using the same branch/worktree basename never collide in Review.
 */
export function buildWorktreeServiceIdentity(wt, workspaceRoot = "", isWindows = false) {
  const normWt = normPathStr(wt?.root || "");
  const normWs = normPathStr(workspaceRoot || "");
  const normMain = normPathStr(wt?.mainRepoRoot || "");
  const mainName = normMain.split("/").filter(Boolean).pop() || "";
  const wtBase = String(wt?.name || "").trim() || (normWt.split("/").filter(Boolean).pop() || wt?.worktreeName || "worktree");

  const isInsideWs = Boolean(normWs && normWt && isSameOrChildPath(normWt, normWs, isWindows));
  const isWsExact = Boolean(normWs && normWt && normCmpStr(normWt, isWindows) === normCmpStr(normWs, isWindows));
  const relPath = isInsideWs && !isWsExact ? normWt.slice(normWs.length + 1) : "";

  const lowMain = mainName.toLowerCase();
  const lowBase = wtBase.toLowerCase();
  const name =
    !mainName ||
    lowBase === lowMain ||
    lowBase.startsWith(`${lowMain}-`) ||
    lowBase.startsWith(`${lowMain}_`)
      ? wtBase
      : `${mainName}/${wtBase}`;

  const id = isWsExact
    ? "."
    : relPath || (mainName ? `wt:${mainName}::${wtBase}` : `../${wtBase}`);

  return {
    id,
    name,
    relPath,
    isSibling: !isInsideWs,
  };
}

/**
 * Normalize a terminal transcript once for bounded, zero-OOM token matching.
 * Clamps to the trailing `MAX_TRANSCRIPT_MATCH_CHARS` characters so multi-megabyte
 * terminal dumps never exhaust QuickJS heap when checking dozens of sibling repos.
 */
export function normalizeTranscriptForMatching(transcript, isWindows = false, maxChars = MAX_TRANSCRIPT_MATCH_CHARS) {
  if (!transcript) return "";
  let s = String(transcript);
  if (s.length > maxChars) {
    s = s.slice(s.length - maxChars);
  }
  s = stripAnsiEscapes(s);
  if (s.includes("\\")) {
    s = s.replace(/\\/g, "/");
  }
  return isWindows ? s.toLowerCase() : s;
}

function isBoundaryBefore(ch) {
  return (
    ch === " " || ch === "\t" || ch === "\n" || ch === "\r" ||
    ch === "\"" || ch === "'" || ch === "`" || ch === "(" || ch === ":" || ch === "/"
  );
}

function isBoundaryAfter(ch, allowSlash = true, allowQuestionDot = false) {
  if (
    ch === " " || ch === "\t" || ch === "\n" || ch === "\r" ||
    ch === "\"" || ch === "'" || ch === "`" || ch === ")" || ch === "," || ch === ":"
  ) {
    return true;
  }
  if (allowSlash && ch === "/") return true;
  if (allowQuestionDot && (ch === "?" || ch === ".")) return true;
  return false;
}

export function includesBoundedToken(haystack, needle, { allowSlashAfter = true, allowQuestionDotAfter = false } = {}) {
  if (!haystack || !needle) return false;
  const nLen = needle.length;
  const hLen = haystack.length;
  let pos = haystack.indexOf(needle, 0);
  while (pos !== -1) {
    const okBefore = pos === 0 || isBoundaryBefore(haystack[pos - 1]);
    const end = pos + nLen;
    const okAfter = end === hLen || isBoundaryAfter(haystack[end], allowSlashAfter, allowQuestionDotAfter);
    if (okBefore && okAfter) return true;
    pos = haystack.indexOf(needle, pos + 1);
  }
  return false;
}

/**
 * Return true when a service (`root`, `relPath`, or `name`) is mentioned in a terminal transcript.
 * Uses bounded string matching (zero per-repo RegExp compilation) to prevent QuickJS OOM.
 */
export function serviceMentionedInTranscript(service, transcript, isWindows = false, preNormalized = false) {
  if (!service || !transcript) return false;
  const tr = preNormalized ? String(transcript) : normalizeTranscriptForMatching(transcript, isWindows);
  if (!tr) return false;
  const cmpRoot = normCmpStr(service.root, isWindows);
  if (cmpRoot && tr.includes(cmpRoot)) return true;
  const cmpRel = isWindows ? String(service.relPath || "").trim().toLowerCase() : String(service.relPath || "").trim();
  if (cmpRel && cmpRel.length >= 2 && includesBoundedToken(tr, cmpRel, { allowSlashAfter: true })) {
    return true;
  }
  const cmpName = isWindows ? String(service.name || "").trim().toLowerCase() : String(service.name || "").trim();
  if (cmpName && cmpName.length >= 3 && includesBoundedToken(tr, cmpName, { allowSlashAfter: true })) {
    return true;
  }
  return false;
}

/**
 * Extract bounded directory path hints from agent command transcripts (`cd <dir>`, `git -C <dir>`,
 * `--cwd[= ]<dir>`, and explicit `.../worktrees/<name>` or `.../.worktrees/<name>` paths) so
 * worktrees created or launched by the agent (e.g. via `hc` tabs or shell commands) are seeded
 * directly into git-root discovery without leaking unrelated workspace siblings.
 */
export function extractTranscriptDirectoryHints(
  transcript,
  { baseDir = "", homeDir = "", isWindows = false, maxHints = 48 } = {},
) {
  if (typeof transcript !== "string" || !transcript.trim()) return [];
  const cap = Math.max(1, Math.min(128, Number(maxHints) || 48));
  const raw = stripAnsiEscapes(transcript);
  const out = [];
  const seen = new Set();

  const pushHint = (candidate) => {
    if (out.length >= cap) return;
    let clean = String(candidate || "").trim().replace(/^["'`]+|["'`.,;:)]+$/g, "");
    if (!clean || clean.length < 2 || clean.includes("$") || clean.includes("*")) return;
    const resolved = resolveNormalizedPath(baseDir, clean, homeDir, isWindows);
    if (!resolved) return;
    const cmp = normCmpStr(resolved, isWindows);
    if (!cmp || seen.has(cmp)) return;
    seen.add(cmp);
    out.push(resolved);
  };

  // 1. Explicit `cd <dir>`, `git -C <dir>`, and `--cwd[= ]<dir>` command flags
  const flagRe = /(?:^|[\s;&|()])(?:cd(?:\s+\/d)?|git\s+-C|--cwd(?:=|\s+))\s*(?:"([^"\r\n]+)"|'([^'\r\n]+)'|([^\s"'`;&|()]+))/gi;
  let m;
  while ((m = flagRe.exec(raw)) !== null) {
    pushHint(m[1] || m[2] || m[3] || "");
    if (out.length >= cap) return out;
  }

  // 2. Explicit absolute or relative `worktrees/<name>` / `.worktrees/<name>` paths
  const wtPathRe = /(?:[A-Za-z]:[\\/]|\/|~\/|\.\.?[\\/])?[^\s"'`<>|;()]*?[\\/]\.?worktrees[\\/][A-Za-z0-9._-]+/gi;
  while ((m = wtPathRe.exec(raw)) !== null) {
    pushHint(m[0]);
    if (out.length >= cap) return out;
  }

  return out;
}

function worktreeMentionedWithPathCue(wt, mainRepoRoot, transcript, isWindows = false) {
  if (!wt?.root || !transcript) return false;
  const rawTr = String(transcript).replace(/\\/g, "/");
  const tr = isWindows ? rawTr.toLowerCase() : rawTr;
  const normRoot = normPathStr(wt.root);
  const cmpRoot = isWindows ? normRoot.toLowerCase() : normRoot;
  if (cmpRoot && includesBoundedToken(tr, cmpRoot, { allowSlashAfter: true })) return true;

  const rootParts = cmpRoot.split("/").filter(Boolean);
  if (rootParts.length >= 2) {
    const parentSeg = rootParts[rootParts.length - 2];
    const leafSeg = rootParts[rootParts.length - 1];
    if (parentSeg && leafSeg && !/^[a-z]:$/i.test(parentSeg)) {
      const parentAndLeaf = `${parentSeg}/${leafSeg}`;
      if (includesBoundedToken(tr, parentAndLeaf, { allowSlashAfter: true })) return true;
    }
  }

  const normMain = normPathStr(mainRepoRoot);
  const cmpMain = isWindows ? normMain.toLowerCase() : normMain;
  if (cmpMain && cmpRoot.startsWith(cmpMain + "/")) {
    const relFromMain = cmpRoot.slice(cmpMain.length + 1);
    if (relFromMain.length >= 2) {
      const relRe = new RegExp(`(?:^|[\\s"'\`(:\\/])${escapeRegexLiteral(relFromMain)}(?:\\/|\\s|"|'|\`|$)`);
      if (relRe.test(tr)) return true;
    }
  }

  const cmpName = isWindows ? String(wt.name || "").toLowerCase() : String(wt.name || "");
  if (cmpName && cmpName.length >= 3) {
    const nameWithSlashRe = new RegExp(`(?:^|[\\s"'\`(:\\/])${escapeRegexLiteral(cmpName)}\\/`);
    if (nameWithSlashRe.test(tr)) return true;
  }
  return false;
}

/**
 * Resolve per-tab Git worktree bindings and main-repo shadowing so a session working inside a
 * linked Git worktree focuses ONLY on that worktree and never leaks concurrent edits made
 * by another agent in the main repository checkout.
 */
export function resolveSessionWorktreeBindings({
  workspaceRoot = "",
  paneCwds = [],
  transcript = "",
  editedPaths = [],
  extraWorktreeAddTargets = [],
  homeDir = "",
  linkedWorktreesByMain = null,
  workspaceWorktreeMeta = null,
  persistedBindings = null,
  sessionStartedAt = 0,
  isWindows = false,
} = {}) {
  const activeBindings = new Map();
  const shadowedMainRoots = new Set();
  const activeWorktreeRoots = new Set();
  const nextPersistedBindings = {};

  const normWs = normPathStr(workspaceRoot);
  const cmpWs = normCmpStr(normWs, isWindows);
  const normPaneCwds = (Array.isArray(paneCwds) ? paneCwds : []).map((c) => normPathStr(c)).filter(Boolean);
  const normEditedPaths = Array.from(
    new Set(
      (Array.isArray(editedPaths) ? editedPaths : [])
        .map((p) => resolveNormalizedPath("", p, homeDir, isWindows))
        .filter(Boolean),
    ),
  );
  const rawPersisted = persistedBindings && typeof persistedBindings === "object" && !Array.isArray(persistedBindings)
    ? persistedBindings
    : {};
  const persistedByCmpMain = new Map();
  for (const [k, v] of Object.entries(rawPersisted)) {
    const normK = normPathStr(k);
    const cmpK = normCmpStr(normK, isWindows);
    if (!cmpK || !v || typeof v !== "object") continue;
    const rootsList = Array.isArray(v.roots)
      ? v.roots.map((r) => normPathStr(r)).filter(Boolean)
      : [];
    const primaryRoot = v.root === WORKTREE_MAIN_OVERRIDE ? WORKTREE_MAIN_OVERRIDE : normPathStr(v.root);
    if (primaryRoot && primaryRoot !== WORKTREE_MAIN_OVERRIDE && !rootsList.some((r) => normCmpStr(r, isWindows) === normCmpStr(primaryRoot, isWindows))) {
      rootsList.unshift(primaryRoot);
    }
    persistedByCmpMain.set(cmpK, {
      mainRepoRoot: normK,
      root: primaryRoot,
      roots: rootsList,
      mode: v.mode === "manual" ? "manual" : "auto",
    });
  }

  let wsMainCmpBound = "";

  // Case 1: Workspace root itself is a linked worktree -> bind and shadow its main repository.
  if (workspaceWorktreeMeta?.isWorktree && workspaceWorktreeMeta.mainRepoRoot && normWs) {
    const mainNorm = normPathStr(workspaceWorktreeMeta.mainRepoRoot);
    const cmpMain = normCmpStr(mainNorm, isWindows);
    if (cmpMain && cmpMain !== cmpWs) {
      const selfWt = {
        root: normWs,
        name: normWs.split("/").filter(Boolean).pop() || workspaceWorktreeMeta.worktreeName || "worktree",
        worktreeName: workspaceWorktreeMeta.worktreeName || "",
        mainRepoRoot: mainNorm,
        worktreeGitDir: normPathStr(workspaceWorktreeMeta.worktreeGitDir || ""),
        branch: "",
        createdAtMs: 0,
      };
      activeBindings.set(cmpMain, { mainRepoRoot: mainNorm, worktree: selfWt, worktrees: [selfWt], source: "workspace", mode: "workspace" });
      shadowedMainRoots.add(cmpMain);
      activeWorktreeRoots.add(cmpWs);
      wsMainCmpBound = cmpMain;
    }
  }

  const addTargets = [
    ...(Array.isArray(extraWorktreeAddTargets) ? extraWorktreeAddTargets : []),
    ...(transcript ? extractWorktreeAddTargetsFromTranscript(transcript, { isWindows }) : []),
  ];
  const mapEntries = linkedWorktreesByMain instanceof Map
    ? Array.from(linkedWorktreesByMain.entries())
    : (linkedWorktreesByMain && typeof linkedWorktreesByMain === "object" ? Object.entries(linkedWorktreesByMain) : []);

  const hasDirectMainEditForRepo = (mainNorm, worktrees) => {
    const cmpMain = normCmpStr(mainNorm, isWindows);
    return normEditedPaths.some(
      (p) =>
        normCmpStr(p, isWindows) !== cmpMain &&
        isSameOrChildPath(p, mainNorm, isWindows) &&
        !isSameOrChildPath(p, `${mainNorm}/.git`, isWindows) &&
        !worktrees.some((w) => isSameOrChildPath(p, w.root, isWindows)),
    );
  };

  for (const [rawMainKey, rawList] of mapEntries) {
    const worktrees = Array.isArray(rawList) ? rawList.filter((w) => Boolean(w?.root)) : [];
    if (worktrees.length === 0) continue;
    const mainNorm = normPathStr(worktrees[0].mainRepoRoot || rawMainKey);
    const cmpMain = normCmpStr(mainNorm, isWindows);
    if (!cmpMain) continue;

    const findWtByRoot = (targetRoot) => {
      const cmpTarget = normCmpStr(targetRoot, isWindows);
      if (!cmpTarget) return null;
      return worktrees.find((w) => normCmpStr(w.root, isWindows) === cmpTarget) || null;
    };

    const resolveAddTargetWorktrees = () => {
      const foundList = [];
      const seen = new Set();
      for (let i = addTargets.length - 1; i >= 0; i -= 1) {
        const entry = addTargets[i];
        const baseCandidates = [];
        if (entry.gitCwd) baseCandidates.push(resolveNormalizedPath(mainNorm, entry.gitCwd, homeDir, isWindows));
        baseCandidates.push(mainNorm);
        for (const cwd of normPaneCwds) baseCandidates.push(cwd);
        for (const base of baseCandidates) {
          const resolved = resolveNormalizedPath(base, entry.path, homeDir, isWindows);
          const found = findWtByRoot(resolved);
          if (found) {
            const cmpFound = normCmpStr(found.root, isWindows);
            if (cmpFound && !seen.has(cmpFound)) {
              seen.add(cmpFound);
              foundList.push(found);
            }
            break;
          }
        }
      }
      return foundList;
    };

    // If workspace root already bound this main repo in Case 1, still surface any additional
    // sibling worktrees under the same main repo that were explicitly edited/added in this session,
    // and un-shadow main if direct edits hit the main repo checkout outside linked worktrees.
    if (activeBindings.has(cmpMain)) {
      if (cmpMain === wsMainCmpBound) {
        for (const w of worktrees) {
          if (normEditedPaths.some((p) => isSameOrChildPath(p, w.root, isWindows))) {
            activeWorktreeRoots.add(normCmpStr(w.root, isWindows));
          }
        }
        for (const w of resolveAddTargetWorktrees()) {
          activeWorktreeRoots.add(normCmpStr(w.root, isWindows));
        }
        if (hasDirectMainEditForRepo(mainNorm, worktrees)) {
          shadowedMainRoots.delete(cmpMain);
        }
      }
      continue;
    }

    const persisted = persistedByCmpMain.get(cmpMain) || null;

    if (persisted?.mode === "manual") {
      if (persisted.root === WORKTREE_MAIN_OVERRIDE) {
        nextPersistedBindings[mainNorm] = { root: WORKTREE_MAIN_OVERRIDE, mode: "manual" };
        continue;
      }
      const manualWt = findWtByRoot(persisted.root);
      if (manualWt) {
        activeBindings.set(cmpMain, { mainRepoRoot: mainNorm, worktree: manualWt, worktrees: [manualWt], source: "manual", mode: "manual" });
        shadowedMainRoots.add(cmpMain);
        activeWorktreeRoots.add(normCmpStr(manualWt.root, isWindows));
        nextPersistedBindings[mainNorm] = { root: normPathStr(manualWt.root), mode: "manual" };
        continue;
      }
    }

    const matchedWorktrees = [];
    const seenMatched = new Set();
    let matchedSource = "";
    const pushMatched = (wt, source) => {
      const cmpWt = normCmpStr(wt?.root, isWindows);
      if (!cmpWt || seenMatched.has(cmpWt)) return;
      seenMatched.add(cmpWt);
      matchedWorktrees.push(wt);
      if (!matchedSource) matchedSource = source;
    };

    for (const cwd of normPaneCwds) {
      const found = worktrees.find((w) => isSameOrChildPath(cwd, w.root, isWindows));
      if (found) pushMatched(found, "paneCwd");
    }

    if (normEditedPaths.length > 0) {
      for (const w of worktrees) {
        if (normEditedPaths.some((p) => isSameOrChildPath(p, w.root, isWindows))) {
          pushMatched(w, "editedPath");
        }
      }
    }

    if (addTargets.length > 0) {
      for (const found of resolveAddTargetWorktrees()) {
        pushMatched(found, matchedSource || "transcriptAdd");
      }
    }

    if (matchedWorktrees.length === 0 && persisted?.mode === "auto") {
      for (const prevRoot of persisted.roots || []) {
        if (!prevRoot || prevRoot === WORKTREE_MAIN_OVERRIDE) continue;
        const prevWt = findWtByRoot(prevRoot);
        if (prevWt) pushMatched(prevWt, "persisted");
      }
    }

    if (matchedWorktrees.length === 0 && transcript) {
      const startedAtNum = Number(sessionStartedAt || 0);
      const refMatches = [];
      for (const w of worktrees) {
        const hasPathCue = worktreeMentionedWithPathCue(w, mainNorm, transcript, isWindows);
        const mentioned = hasPathCue || serviceMentionedInTranscript(w, transcript, isWindows);
        if (!mentioned) continue;
        const createdDuringSession = Boolean(
          startedAtNum > 0 &&
          Number(w.createdAtMs || 0) > 0 &&
          Number(w.createdAtMs) >= (startedAtNum - 60_000),
        );
        if (createdDuringSession || hasPathCue) {
          refMatches.push({ wt: w, createdDuringSession, hasPathCue });
        }
      }
      if (refMatches.length === 1) {
        pushMatched(refMatches[0].wt, "transcriptRef");
      } else if (refMatches.length > 1) {
        const recent = refMatches.filter((r) => r.createdDuringSession);
        if (recent.length > 0) {
          for (const r of recent) pushMatched(r.wt, "transcriptRef");
        } else {
          const pathCueMatches = refMatches.filter((r) => r.hasPathCue);
          for (const r of pathCueMatches) pushMatched(r.wt, "transcriptRef");
        }
      }
    }

    if (matchedWorktrees.length > 0) {
      const primaryWt = matchedWorktrees[0];
      activeBindings.set(cmpMain, {
        mainRepoRoot: mainNorm,
        worktree: primaryWt,
        worktrees: matchedWorktrees,
        source: matchedSource,
        mode: "auto",
      });
      for (const wt of matchedWorktrees) {
        activeWorktreeRoots.add(normCmpStr(wt.root, isWindows));
      }
      if (!hasDirectMainEditForRepo(mainNorm, worktrees)) {
        shadowedMainRoots.add(cmpMain);
      }
      const normRoots = matchedWorktrees.map((w) => normPathStr(w.root));
      nextPersistedBindings[mainNorm] = normRoots.length > 1
        ? { root: normRoots[0], roots: normRoots, mode: "auto" }
        : { root: normRoots[0], mode: "auto" };
    }
  }

  return {
    activeBindings,
    shadowedMainRoots,
    activeWorktreeRoots,
    nextPersistedBindings,
  };
}

/**
 * Collect active non-base feature branches from the workspace root, active tab panes,
 * and active linked worktrees.
 */
export function collectActiveFeatureBranches(
  serviceResults,
  { workspaceRoot = "", paneCwds = [], activeWorktreeRoots = null, isWindows = false } = {},
) {
  const active = new Set();
  const cmpWs = workspaceRoot ? normCmpStr(workspaceRoot, isWindows) : "";
  const normCwds = (Array.isArray(paneCwds) ? paneCwds : []).map((c) => normPathStr(c)).filter(Boolean);
  const activeWtSet = new Set(
    (activeWorktreeRoots ? Array.from(activeWorktreeRoots) : []).map((r) => normCmpStr(r, isWindows)).filter(Boolean),
  );
  for (const res of Array.isArray(serviceResults) ? serviceResults : []) {
    if (!res || res.error) continue;
    const branch = String(res.branch || res.service?.branch || "").trim();
    if (!branch || BASE_BRANCH_NAMES.has(branch)) continue;
    const normRoot = normPathStr(res.service?.root);
    if (!normRoot) continue;
    const cmpRoot = normCmpStr(normRoot, isWindows);
    const inWs = Boolean(cmpWs && cmpRoot === cmpWs);
    const inCwd = normCwds.some((c) => isSameOrChildPath(c, normRoot, isWindows));
    const inWt = Boolean(cmpRoot && activeWtSet.has(cmpRoot));
    if (inWs || inCwd || inWt) {
      active.add(branch);
    }
  }
  return active;
}

/**
 * Return true when `branch` is a non-base feature branch present in `activeFeatureBranches`.
 */
export function isMatchingFeatureBranch(branch, activeFeatureBranches) {
  const clean = String(branch || "").trim();
  if (!clean || BASE_BRANCH_NAMES.has(clean)) return false;
  if (!activeFeatureBranches || typeof activeFeatureBranches.has !== "function") return false;
  return activeFeatureBranches.has(clean);
}

/**
 * Run an async worker across `items` with a bounded worker pool while preserving input order
 * and aborting launches immediately whenever `isStale()` turns true or `opts.budgetMs` expires.
 */
export async function runWithConcurrency(items, concurrency, workerFn, isStale = null, opts = null) {
  const list = Array.isArray(items) ? items : [];
  if (list.length === 0) return [];
  const limit = Math.max(1, Math.min(list.length, Math.trunc(Number(concurrency) || 1)));
  const budgetMs = Number.isFinite(Number(opts?.budgetMs)) && Number(opts.budgetMs) > 0
    ? Number(opts.budgetMs)
    : 0;
  const minCompleted = Number.isFinite(Number(opts?.minCompleted)) && Number(opts.minCompleted) > 0
    ? Math.trunc(Number(opts.minCompleted))
    : 0;
  const nowFn = typeof opts?.nowFn === "function" ? opts.nowFn : Date.now;
  const startedAt = budgetMs > 0 ? nowFn() : 0;
  const results = new Array(list.length);
  let nextIdx = 0;
  let completedCount = 0;

  const budgetExceeded = () => (
    budgetMs > 0 &&
    completedCount >= minCompleted &&
    (nowFn() - startedAt) >= budgetMs
  );

  const worker = async () => {
    while (true) {
      if (typeof isStale === "function" && isStale()) return;
      if (budgetExceeded()) return;
      const idx = nextIdx;
      if (idx >= list.length) return;
      nextIdx += 1;
      results[idx] = await workerFn(list[idx], idx);
      completedCount += 1;
    }
  };

  await Promise.all(Array.from({ length: limit }, () => worker()));
  return results;
}

/**
 * Partition discovered candidate repositories into:
 * - `corePrimary`: active worktrees, `workspaceRoot` repo, and active tab `paneCwds` (rank 0-1).
 * - `secondaryPrimary`: restored `sessionRepos` (dirty/ahead ordered first) and small-container
 *   children `<= smallWorkspaceCap` (rank 2-3).
 * - `primary`: combined ordered `corePrimary + secondaryPrimary`.
 * - `deferred`: sibling/extra repositories that MUST NOT spawn `git` unless matched in Phase 2.
 * Shadowed main repositories (`shadowedMainRoots`) are excluded completely.
 */
export function selectSnapshotCandidateRepos(
  candidateServices,
  {
    workspaceRoot = "",
    paneCwds = [],
    sessionRepos = [],
    editedPaths = [],
    activeWorktreeRoots = null,
    shadowedMainRoots = null,
    isWindows = false,
    smallWorkspaceCap = SMALL_WORKSPACE_REPO_CAP,
  } = {},
) {
  const list = Array.isArray(candidateServices) ? candidateServices.filter((s) => Boolean(s?.root)) : [];
  if (list.length === 0) return { primary: [], corePrimary: [], secondaryPrimary: [], deferred: [] };

  const cmpWs = workspaceRoot ? normCmpStr(workspaceRoot, isWindows) : "";
  const normCwds = (Array.isArray(paneCwds) ? paneCwds : []).map((c) => normPathStr(c)).filter(Boolean);
  const normEdited = (Array.isArray(editedPaths) ? editedPaths : []).map((p) => normPathStr(p)).filter(Boolean);
  const sessionRepoSet = new Set(
    (Array.isArray(sessionRepos) ? sessionRepos : []).map((r) => normCmpStr(r, isWindows)).filter(Boolean),
  );
  const activeWtSet = new Set(
    (activeWorktreeRoots ? Array.from(activeWorktreeRoots) : []).map((r) => normCmpStr(r, isWindows)).filter(Boolean),
  );
  const shadowedSet = new Set(
    (shadowedMainRoots ? Array.from(shadowedMainRoots) : []).map((r) => normCmpStr(r, isWindows)).filter(Boolean),
  );
  const cap = Number.isFinite(Number(smallWorkspaceCap)) && Number(smallWorkspaceCap) >= 0
    ? Math.trunc(Number(smallWorkspaceCap))
    : SMALL_WORKSPACE_REPO_CAP;

  let hasWorkspaceRootRepo = Boolean(cmpWs && shadowedSet.has(cmpWs));
  let nonSiblingCount = 0;
  for (const s of list) {
    const cmpRoot = normCmpStr(s.root, isWindows);
    if (shadowedSet.has(cmpRoot)) continue;
    if (cmpWs && cmpRoot === cmpWs) hasWorkspaceRootRepo = true;
    if (!s.isSibling) nonSiblingCount += 1;
  }
  const includeSmallWorkspaceChildren = Boolean(!hasWorkspaceRootRepo && nonSiblingCount > 0 && nonSiblingCount <= cap);

  const prioritizedPrimary = [];
  const deferred = [];
  const seen = new Set();

  for (let i = 0; i < list.length; i += 1) {
    const s = list[i];
    const normRoot = normPathStr(s.root);
    const cmpRoot = normCmpStr(normRoot, isWindows);
    if (!cmpRoot || seen.has(cmpRoot)) continue;
    if (shadowedSet.has(cmpRoot)) continue;
    seen.add(cmpRoot);

    const inActiveWorktree = activeWtSet.has(cmpRoot);
    const inWorkspaceRoot = Boolean(cmpWs && cmpRoot === cmpWs);
    const hasEditedPath = normEdited.length > 0 && normEdited.some((p) => isSameOrChildPath(p, normRoot, isWindows));
    const inPaneCwd = normCwds.some((c) => isSameOrChildPath(c, normRoot, isWindows));
    const inSessionRepos = sessionRepoSet.has(cmpRoot);
    const inSmallContainer = Boolean(includeSmallWorkspaceChildren && !s.isSibling);

    if (inActiveWorktree || inWorkspaceRoot || hasEditedPath || inPaneCwd || inSessionRepos || inSmallContainer) {
      const hasKnownChanges = Boolean((Number(s.workingCount) || 0) > 0 || (Number(s.aheadCount) || 0) > 0);
      const rank = (inActiveWorktree || inWorkspaceRoot || hasEditedPath)
        ? 0
        : inPaneCwd
          ? 1
          : inSessionRepos
            ? (hasKnownChanges ? 2 : 2.5)
            : 3;
      prioritizedPrimary.push({ service: s, rank, idx: i });
    } else {
      deferred.push(s);
    }
  }

  prioritizedPrimary.sort((a, b) => (a.rank - b.rank) || (a.idx - b.idx));
  const corePrimary = [];
  const secondaryPrimary = [];
  for (const item of prioritizedPrimary) {
    if (item.rank <= 1) corePrimary.push(item.service);
    else secondaryPrimary.push(item.service);
  }
  return {
    primary: prioritizedPrimary.map((item) => item.service),
    corePrimary,
    secondaryPrimary,
    deferred,
  };
}

/**
 * Filter `deferred` sibling/container repositories using zero-git session signals
 * (agent transcript mention OR matching non-base feature branch from `.git/HEAD` probe).
 */
export function selectRelevantDeferredRepos(
  deferredCandidates,
  {
    transcript = "",
    activeFeatureBranches = null,
    probedBranches = null,
    isWindows = false,
  } = {},
) {
  const list = Array.isArray(deferredCandidates) ? deferredCandidates : [];
  if (list.length === 0) return [];
  const normTranscript = transcript ? normalizeTranscriptForMatching(transcript, isWindows) : "";
  const selected = [];
  for (const service of list) {
    if (!service?.root) continue;
    const cmpRoot = normCmpStr(service.root, isWindows);
    const probedBranch = probedBranches && typeof probedBranches.get === "function"
      ? (probedBranches.get(cmpRoot) || probedBranches.get(service.root) || "")
      : "";
    const branch = String(probedBranch || service.branch || "").trim();
    const matchesBranch = isMatchingFeatureBranch(branch, activeFeatureBranches);
    if (matchesBranch || (normTranscript && serviceMentionedInTranscript(service, normTranscript, isWindows, true))) {
      selected.push(branch && !service.branch ? { ...service, branch } : service);
    }
  }
  return selected;
}

/**
 * Select the canonical set of repositories visible in Files / Git selectors for the active tab:
 * 1. The current repository where the terminal/workspace stands (or its active linked worktree if shadowed),
 * 2. Any repositories inside `workspaceRoot` (multi-repo container) or active tab `paneCwds`,
 * 3. Any repositories modified/attributed during the current session (`sessionServices` / `sessionRepos`),
 * strictly excluding unrelated sibling repositories and any shadowed main repository.
 */
export function selectVisibleSessionRepoRoots({
  workspaceRoot = "",
  discoveredRoots = [],
  paneCwds = [],
  sessionServices = [],
  sessionRepos = [],
  activeBindings = null,
  activeWorktreeRoots = null,
  shadowedMainRoots = null,
  isWindows = false,
} = {}) {
  const cmpWs = workspaceRoot ? normCmpStr(workspaceRoot, isWindows) : "";
  const normCwds = (Array.isArray(paneCwds) ? paneCwds : []).map((c) => normPathStr(c)).filter(Boolean);
  const shadowedSet = new Set(
    (shadowedMainRoots ? Array.from(shadowedMainRoots) : []).map((r) => normCmpStr(r, isWindows)).filter(Boolean),
  );

  // Preserve original path casing on Windows when `activeWorktreeRoots` contains normalized compare keys.
  const prettyByCmp = new Map();
  const rememberPretty = (raw) => {
    const norm = normPathStr(typeof raw === "string" ? raw : (raw?.root || raw?.path || ""));
    const cmp = normCmpStr(norm, isWindows);
    if (norm && cmp && !prettyByCmp.has(cmp)) prettyByCmp.set(cmp, norm);
  };
  if (activeBindings instanceof Map) {
    for (const binding of activeBindings.values()) rememberPretty(binding?.worktree?.root);
  }
  for (const item of Array.isArray(discoveredRoots) ? discoveredRoots : []) rememberPretty(item);
  for (const svc of Array.isArray(sessionServices) ? sessionServices : []) rememberPretty(svc);
  for (const repoRoot of Array.isArray(sessionRepos) ? sessionRepos : []) rememberPretty(repoRoot);

  const activeWtList = [];
  const activeWtSet = new Set();
  if (activeBindings instanceof Map) {
    for (const binding of activeBindings.values()) {
      const wtNorm = normPathStr(binding?.worktree?.root);
      const wtCmp = normCmpStr(wtNorm, isWindows);
      if (wtNorm && wtCmp && !activeWtSet.has(wtCmp)) {
        activeWtSet.add(wtCmp);
        activeWtList.push(wtNorm);
      }
    }
  }
  for (const rawWt of activeWorktreeRoots ? Array.from(activeWorktreeRoots) : []) {
    const norm = normPathStr(rawWt);
    const cmp = normCmpStr(norm, isWindows);
    if (norm && cmp && !activeWtSet.has(cmp)) {
      activeWtSet.add(cmp);
      activeWtList.push(prettyByCmp.get(cmp) || norm);
    }
  }

  const out = [];
  const seen = new Set();
  const addRoot = (raw) => {
    const norm = normPathStr(typeof raw === "string" ? raw : (raw?.root || raw?.path || ""));
    const cmp = normCmpStr(norm, isWindows);
    if (!norm || !cmp || seen.has(cmp) || shadowedSet.has(cmp)) return;
    seen.add(cmp);
    out.push(prettyByCmp.get(cmp) || norm);
  };

  // 1. Active linked worktrees first (rank 0)
  for (const wtRoot of activeWtList) addRoot(wtRoot);

  // 2. Discovered repositories inside `workspaceRoot` or matching active tab `paneCwds`
  for (const item of Array.isArray(discoveredRoots) ? discoveredRoots : []) {
    const norm = normPathStr(typeof item === "string" ? item : (item?.root || item?.path || ""));
    const cmp = normCmpStr(norm, isWindows);
    if (!norm || !cmp || shadowedSet.has(cmp)) continue;
    const isInWs = Boolean(
      cmpWs && (
        cmp === cmpWs ||
        isSameOrChildPath(norm, workspaceRoot, isWindows) ||
        isSameOrChildPath(workspaceRoot, norm, isWindows)
      ),
    );
    const isInCwd = normCwds.some((c) => isSameOrChildPath(c, norm, isWindows));
    if (isInWs || isInCwd || activeWtSet.has(cmp)) {
      addRoot(norm);
    }
  }

  // 3. Session-modified repositories from `foundry.services.services` and `flow.sessionRepos`
  for (const svc of Array.isArray(sessionServices) ? sessionServices : []) {
    addRoot(svc);
  }
  for (const repoRoot of Array.isArray(sessionRepos) ? sessionRepos : []) {
    addRoot(repoRoot);
  }

  return out;
}
