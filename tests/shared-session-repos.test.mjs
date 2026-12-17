import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import {
  selectVisibleSessionRepoRoots,
  selectSnapshotCandidateRepos,
  selectRelevantDeferredRepos,
  resolveSessionWorktreeBindings,
  readLocalLinkedWorktrees,
  inspectLocalGitWorktreeMeta,
  readLocalGitHeadBranch,
  normalizeTranscriptForMatching,
  resolveNormalizedPath,
  extractWorktreeAddTargetsFromTranscript,
  extractTranscriptDirectoryHints,
  extractSessionSignalsFromJsonl,
  DEFAULT_JSONL_HEAD_BYTES,
  sliceBoundedHeadAndTailText,
  readBoundedJsonlTail,
  readBoundedJsonlBatch,
  listSubagentJsonlPaths,
  buildWorktreeServiceIdentity,
  normCmpStr,
  MAX_TRANSCRIPT_MATCH_CHARS,
  WORKTREE_MAIN_OVERRIDE,
} from "../shared/session-repos-logic.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

describe("shared session-repos-logic & cross-mod sync parity", () => {
  test("shared/session-repos-logic.js stays byte-identical across consuming mods and free of host imports", () => {
    const canonical = readFileSync(resolve(ROOT, "shared/session-repos-logic.js"), "utf8");
    assert.equal(/\bfrom\s+["'](?:gpui-kit|gpui-base|herdr)["']/.test(canonical), false);
    for (const target of [
      "mods/files-search/session-repos-logic.js",
      "mods/changes-review/session-repos-logic.js",
      "mods/git-history/session-repos-logic.js",
    ]) {
      const copy = readFileSync(resolve(ROOT, target), "utf8");
      assert.equal(copy, canonical, `${target} must match shared/session-repos-logic.js verbatim`);
    }
  });

  test("selectVisibleSessionRepoRoots returns only current repo + session-modified repos (never unrelated siblings)", () => {
    const ws = "C:\\Dev\\Global66\\ms-company";
    const discovered = [
      "C:/Dev/Global66/ms-company",
      "C:/Dev/Global66/ms-beneficiary",
      "C:/Dev/Global66/ms-card",
      "C:/Dev/Global66/ms-wallet",
      "C:/Dev/Global66/ms-multi-transaction",
      "C:/Dev/Global66/pg-bmb4500-prod",
    ];

    // Case 1: No sibling repos modified in this session -> ONLY current repo
    const onlyCurrent = selectVisibleSessionRepoRoots({
      workspaceRoot: ws,
      discoveredRoots: discovered,
      paneCwds: [ws],
      sessionServices: [],
      sessionRepos: [],
      isWindows: true,
    });
    assert.deepEqual(onlyCurrent, ["C:/Dev/Global66/ms-company"]);

    // Case 2: One sibling repo (`ms-card`) modified in this session -> current repo + ms-card only
    const withSessionMod = selectVisibleSessionRepoRoots({
      workspaceRoot: ws,
      discoveredRoots: discovered,
      paneCwds: [ws],
      sessionServices: [{ root: "C:/Dev/Global66/ms-card", workingCount: 2 }],
      sessionRepos: ["C:/Dev/Global66/ms-card"],
      isWindows: true,
    });
    assert.deepEqual(withSessionMod, [
      "C:/Dev/Global66/ms-company",
      "C:/Dev/Global66/ms-card",
    ]);
  });

  test("selectVisibleSessionRepoRoots respects worktree shadowing and replaces main repo with active worktree", () => {
    const mainWin = "C:/Dev/Global66/ms-company";
    const wtWin = "C:/Dev/Global66/ms-company-BMB-4570";
    const cardWin = "C:/Dev/Global66/ms-card";

    const wtRes = resolveSessionWorktreeBindings({
      workspaceRoot: mainWin,
      paneCwds: [mainWin],
      linkedWorktreesByMain: new Map([
        [mainWin.toLowerCase(), [{ root: wtWin, name: "ms-company-BMB-4570", mainRepoRoot: mainWin }]],
      ]),
      persistedBindings: { [mainWin]: { root: wtWin, mode: "auto" } },
      isWindows: true,
    });

    const visible = selectVisibleSessionRepoRoots({
      workspaceRoot: mainWin,
      discoveredRoots: [mainWin, cardWin],
      paneCwds: [mainWin],
      sessionServices: [{ root: cardWin, workingCount: 1 }],
      sessionRepos: [mainWin, wtWin, cardWin],
      activeWorktreeRoots: wtRes.activeWorktreeRoots,
      shadowedMainRoots: wtRes.shadowedMainRoots,
      isWindows: true,
    });

    assert.deepEqual(visible, [wtWin, cardWin]);
    assert.equal(visible.includes(mainWin), false, "shadowed main repo must never appear in visible roots");
  });

  test("selectVisibleSessionRepoRoots supports multi-repo container workspace without leaking external siblings", () => {
    const container = "/ws/platform";
    const visible = selectVisibleSessionRepoRoots({
      workspaceRoot: container,
      discoveredRoots: [
        "/ws/platform/svc-a",
        "/ws/platform/svc-b",
        "/ws/other-unrelated",
      ],
      paneCwds: [container],
      sessionServices: [],
      sessionRepos: [],
      isWindows: false,
    });
    assert.deepEqual(visible, ["/ws/platform/svc-a", "/ws/platform/svc-b"]);
  });

  test("regression: files-search and git-history enforce shared session scoping without sibling dumps", () => {
    const filesCtrl = readFileSync(resolve(ROOT, "mods/files-search/panel-controller.js"), "utf8");
    assert.match(filesCtrl, /from\s+["']\.\/session-repos-logic\.js["']/);
    assert.match(filesCtrl, /selectSnapshotCandidateRepos\(/);
    assert.match(filesCtrl, /resolveSessionWorktreeBindings\(/);

    const gitMain = readFileSync(resolve(ROOT, "mods/git-history/main.js"), "utf8");
    assert.match(gitMain, /from\s+["']\.\/session-repos-logic\.js["']/);
    assert.match(gitMain, /selectVisibleSessionRepoRoots\(/);
    assert.equal(gitMain.includes("freshBus.candidates"), false, "git-history must not dump all bus.candidates siblings into repo picker");
    assert.equal(gitMain.includes("scanRoot(parentDir"), false, "git-history must not scan parentDir for unrelated sibling repos");

    // Sanity check manual override constant exported cleanly
    assert.equal(WORKTREE_MAIN_OVERRIDE, "__main__");
    const emptyPart = selectSnapshotCandidateRepos([]);
    assert.deepEqual(emptyPart, { primary: [], corePrimary: [], secondaryPrimary: [], deferred: [] });
  });

  test("regression: normalizeTranscriptForMatching clamps oversized transcripts and selectRelevantDeferredRepos scales across 100 siblings without RegExp churn", () => {
    const hugePrefix = "x".repeat(250_000) + "\n";
    const tail = "Edited C:\\Dev\\Global66\\ms-card\\src\\CardService.java\n";
    const hugeTranscript = hugePrefix + tail;
    const norm = normalizeTranscriptForMatching(hugeTranscript, true);
    assert.equal(norm.length, MAX_TRANSCRIPT_MATCH_CHARS);
    assert.equal(norm.includes("c:/dev/global66/ms-card/src/cardservice.java"), true);

    const siblings = Array.from({ length: 100 }, (_, i) => ({
      id: `../svc-${i}`,
      name: i === 42 ? "ms-card" : `svc-${i}`,
      relPath: i === 42 ? "../ms-card" : `../svc-${i}`,
      root: i === 42 ? "C:/Dev/Global66/ms-card" : `C:/Dev/Global66/svc-${i}`,
      isSibling: true,
    }));

    const t0 = Date.now();
    const matched = selectRelevantDeferredRepos(siblings, {
      transcript: hugeTranscript,
      activeFeatureBranches: new Set(["feat/demo"]),
      probedBranches: new Map(),
      isWindows: true,
    });
    const elapsedMs = Date.now() - t0;
    assert.deepEqual(matched.map((s) => s.name), ["ms-card"]);
    assert.ok(elapsedMs < 500, `Expected 100-sibling scan to finish quickly, took ${elapsedMs}ms`);
  });

  test("tilde expansion, ANSI stripping, chained cd+worktree parsing, JSONL extraction, and non-colliding identities", () => {
    // 1. resolveNormalizedPath expands ~ and ~/ on POSIX and Windows
    assert.equal(resolveNormalizedPath("/ws/app", "~/Projects/wt-a", "/home/nmr"), "/home/nmr/Projects/wt-a");
    assert.equal(resolveNormalizedPath("C:/Dev", "~", "C:\\Users\\nmr"), "C:/Users/nmr");
    assert.equal(resolveNormalizedPath("/ws/app", "~/keep-without-home"), "/ws/app/~/keep-without-home");

    // 2. normalizeTranscriptForMatching strips ANSI escapes cleanly
    const ansiTranscript = "\x1b[32mEdited\x1b[0m \x1b[1m/ws/ms-wallet-wt/src/Pay.java\x1b[0m\n";
    const normAnsi = normalizeTranscriptForMatching(ansiTranscript, false);
    assert.equal(normAnsi.includes("/ws/ms-wallet-wt/src/Pay.java"), true);
    assert.equal(normAnsi.includes("\x1b"), false);

    // 3. extractWorktreeAddTargetsFromTranscript tracks chained cd / pushd / git -C
    const chainedTargets = extractWorktreeAddTargetsFromTranscript([
      "cd ../ms-wallet && git worktree add ../ms-wallet-worktrees/feat-p2p -b feat/p2p",
      "pushd C:\\Dev\\ms-api ; git worktree add ..\\ms-api-wt\\BMB-1",
      "git -C /ws/ms-auth worktree add /ws/ms-auth/.worktrees/hotfix origin/main",
    ].join("\n"));
    assert.deepEqual(chainedTargets, [
      { path: "../ms-wallet-worktrees/feat-p2p", gitCwd: "../ms-wallet" },
      { path: "..\\ms-api-wt\\BMB-1", gitCwd: "C:\\Dev\\ms-api" },
      { path: "/ws/ms-auth/.worktrees/hotfix", gitCwd: "/ws/ms-auth" },
    ]);

    // 4. extractSessionSignalsFromJsonl parses Claude Code & Agy mutating calls while ignoring read-only calls
    const claudeJsonl = [
      JSON.stringify({
        type: "assistant",
        cwd: "/ws/ms-wallet",
        message: {
          content: [
            { type: "tool_use", name: "Read", input: { file_path: "/ws/ms-untouched/README.md" } },
            { type: "tool_use", name: "Edit", input: { file_path: "/ws/ms-wallet-worktrees/feat-p2p/src/Pay.java" } },
            { type: "tool_use", name: "Write", input: { path: "~/worktrees/ms-auth/src/Auth.ts" } },
            {
              type: "tool_use",
              name: "Bash",
              input: { command: "cd /ws/ms-business-api && git worktree add ../ms-business-api-worktrees/feat-p2p -b feat/p2p" },
            },
          ],
        },
      }),
      JSON.stringify({
        type: "PLANNER_RESPONSE",
        tool_calls: [
          { name: "read_file", args: { Path: "/ws/ms-ignored/Secret.java" } },
          { name: "replace_file_content", args: { TargetFile: "/ws/ms-ledger/.worktrees/fix/Ledger.java" } },
          { name: "run_command", args: { Cwd: "/ws/ms-gateway", CommandLine: "git add ./src/Gateway.ts && git commit -m ok" } },
        ],
      }),
    ].join("\n");

    const signals = extractSessionSignalsFromJsonl(claudeJsonl, { homeDir: "/home/nmr" });
    assert.equal(signals.editedPaths.includes("/ws/ms-untouched/README.md"), false);
    assert.equal(signals.editedPaths.includes("/ws/ms-ignored/Secret.java"), false);
    assert.equal(signals.editedPaths.includes("/ws/ms-wallet-worktrees/feat-p2p/src/Pay.java"), true);
    assert.equal(signals.editedPaths.includes("/home/nmr/worktrees/ms-auth/src/Auth.ts"), true);
    assert.equal(signals.editedPaths.includes("/ws/ms-business-api-worktrees/feat-p2p"), true);
    assert.equal(signals.editedPaths.includes("/ws/ms-ledger/.worktrees/fix/Ledger.java"), true);
    assert.equal(signals.editedPaths.includes("/ws/ms-gateway/src/Gateway.ts"), true);
    assert.deepEqual(signals.worktreeAddTargets, [
      { path: "../ms-business-api-worktrees/feat-p2p", gitCwd: "/ws/ms-business-api" },
    ]);

    // 5. buildWorktreeServiceIdentity distinguishes identically named worktrees across services
    const idA = buildWorktreeServiceIdentity(
      { root: "/ws/ms-wallet-worktrees/feat-p2p", name: "feat-p2p", mainRepoRoot: "/ws/ms-wallet" },
      "/ws/ms-wallet",
      false,
    );
    const idB = buildWorktreeServiceIdentity(
      { root: "/ws/ms-business-api-worktrees/feat-p2p", name: "feat-p2p", mainRepoRoot: "/ws/ms-business-api" },
      "/ws/ms-wallet",
      false,
    );
    assert.notEqual(idA.id, idB.id);
    assert.equal(idA.id, "wt:ms-wallet::feat-p2p");
    assert.equal(idB.id, "wt:ms-business-api::feat-p2p");
    assert.equal(idA.name, "ms-wallet/feat-p2p");
    assert.equal(idB.name, "ms-business-api/feat-p2p");
  });

  test("resolveSessionWorktreeBindings resolves multi-service & multiple worktrees alongside direct main-repo edits and containers", () => {
    const wtWallet = "/ws/ms-wallet-worktrees/feat-p2p";
    const mainWallet = "/ws/ms-wallet";
    const wtBiz1 = "/ws/ms-biz-worktrees/feat-p2p";
    const wtBiz2 = "/ws/ms-biz-worktrees/hotfix";
    const mainBiz = "/ws/ms-biz";
    const wtLedger = "/ws/ms-ledger-wt/fix";
    const mainLedger = "/ws/ms-ledger";

    const res = resolveSessionWorktreeBindings({
      workspaceRoot: wtWallet,
      paneCwds: [wtWallet],
      workspaceWorktreeMeta: { isWorktree: true, mainRepoRoot: mainWallet, worktreeName: "feat-p2p", worktreeGitDir: `${mainWallet}/.git/worktrees/feat-p2p` },
      editedPaths: [
        `${wtWallet}/src/Wallet.java`,
        `${wtBiz1}/src/Biz.java`,
        `${wtBiz2}/src/Hotfix.java`,
        `${wtLedger}/src/Ledger.java`,
        `${mainLedger}/src/DirectMain.java`,
      ],
      linkedWorktreesByMain: new Map([
        [mainWallet, [{ root: wtWallet, name: "feat-p2p", mainRepoRoot: mainWallet }]],
        [mainBiz, [
          { root: wtBiz1, name: "feat-p2p", mainRepoRoot: mainBiz },
          { root: wtBiz2, name: "hotfix", mainRepoRoot: mainBiz },
        ]],
        [mainLedger, [{ root: wtLedger, name: "fix", mainRepoRoot: mainLedger }]],
      ]),
    });

    assert.equal(res.activeWorktreeRoots.has(normCmpStr(wtWallet)), true);
    assert.equal(res.activeWorktreeRoots.has(normCmpStr(wtBiz1)), true);
    assert.equal(res.activeWorktreeRoots.has(normCmpStr(wtBiz2)), true);
    assert.equal(res.activeWorktreeRoots.has(normCmpStr(wtLedger)), true);
    assert.equal(res.shadowedMainRoots.has(normCmpStr(mainWallet)), true);
    assert.equal(res.shadowedMainRoots.has(normCmpStr(mainBiz)), true);
    // mainLedger had an explicit direct edit outside its worktree, so it stays un-shadowed!
    assert.equal(res.shadowedMainRoots.has(normCmpStr(mainLedger)), false);

    // Container workspace with a worktree-bound child still keeps other non-sibling children in secondaryPrimary
    const container = "/ws/platform";
    const svcA = { id: "svc-a", name: "svc-a", root: "/ws/platform/svc-a", isSibling: false };
    const svcAWt = { id: "wt:svc-a::feat", name: "svc-a/feat", root: "/ws/worktrees/svc-a-feat", isSibling: true, isWorktree: true };
    const svcB = { id: "svc-b", name: "svc-b", root: "/ws/platform/svc-b", isSibling: false };
    const part = selectSnapshotCandidateRepos([svcA, svcAWt, svcB], {
      workspaceRoot: container,
      activeWorktreeRoots: new Set([normCmpStr(svcAWt.root)]),
      shadowedMainRoots: new Set([normCmpStr(svcA.root)]),
    });
    assert.equal(part.corePrimary.some((s) => s.root === svcAWt.root), true);
    assert.equal(part.secondaryPrimary.some((s) => s.root === svcB.root), true);
    assert.equal(part.primary.some((s) => s.root === svcA.root), false);
  });

  test("regression: readLocalLinkedWorktrees falls back to 1-arg readdir on QuickJS, resolves 2 worktrees per session, and normalizes Windows MSYS2 /c/ paths", async () => {
    const mainWin = "C:/Dev/Global66/ms-product-gateway";
    const wt1 = "C:/Dev/Global66/ms-product-gateway-feat-a";
    const wt2 = "C:/Dev/Global66/ms-product-gateway-feat-b";

    // 1. QuickJS readdir throws when passed { withFileTypes: true }, no .stat, only 1-arg readdir + readFile + exists
    const quickJsFs = {
      readdir: async (_dir, opts) => {
        if (opts !== undefined) throw new TypeError("options unsupported in QuickJS");
        return ["feat-a", "feat-b"];
      },
      readFile: async (p) => {
        if (p.endsWith("/feat-a/gitdir")) return "/c/Dev/Global66/ms-product-gateway-feat-a/.git\n";
        if (p.endsWith("/feat-b/gitdir")) return "C:\\Dev\\Global66\\ms-product-gateway-feat-b\\.git\n";
        if (p.endsWith("/feat-a/HEAD")) return "ref: refs/heads/feat/a\n";
        if (p.endsWith("/feat-b/HEAD")) return "ref: refs/heads/feat/b\n";
        throw new Error("ENOENT");
      },
      exists: async (p) => p === wt1 || p === wt2,
    };

    const linked = await readLocalLinkedWorktrees(mainWin, quickJsFs);
    assert.equal(linked.length, 2, "must discover both linked worktrees via 1-arg readdir fallback");
    assert.deepEqual(linked.map((w) => w.root).sort(), [wt1, wt2].sort());
    assert.equal(linked.find((w) => w.root === wt1)?.branch, "feat/a");
    assert.equal(linked.find((w) => w.root === wt2)?.branch, "feat/b");

    // 2. Both worktrees created via `git worktree add` (with MSYS2 /c/ paths) stay active simultaneously
    const resAddBoth = resolveSessionWorktreeBindings({
      workspaceRoot: mainWin,
      paneCwds: [mainWin],
      transcript: [
        "cd /c/Dev/Global66/ms-product-gateway && git worktree add ../ms-product-gateway-feat-a -b feat/a origin/development",
        "git -C /c/Dev/Global66/ms-product-gateway worktree add /c/Dev/Global66/ms-product-gateway-feat-b -b feat/b origin/development",
      ].join("\n"),
      linkedWorktreesByMain: new Map([[mainWin.toLowerCase(), linked]]),
      isWindows: true,
    });
    assert.equal(resAddBoth.activeWorktreeRoots.has(wt1.toLowerCase()), true);
    assert.equal(resAddBoth.activeWorktreeRoots.has(wt2.toLowerCase()), true);
    assert.equal(resAddBoth.shadowedMainRoots.has(mainWin.toLowerCase()), true);
    assert.equal(resAddBoth.nextPersistedBindings[mainWin]?.roots?.length, 2);

    // 3. Both worktrees referenced by explicit path cues in transcript (even with createdAtMs=0 on QuickJS) stay active
    const resRefBoth = resolveSessionWorktreeBindings({
      workspaceRoot: mainWin,
      paneCwds: [mainWin],
      transcript: [
        `Edited ${wt1}/src/ServiceA.java`,
        `Edited ${wt2}/src/ServiceB.java`,
      ].join("\n"),
      linkedWorktreesByMain: new Map([[mainWin.toLowerCase(), linked]]),
      isWindows: true,
    });
    assert.equal(resRefBoth.activeWorktreeRoots.has(wt1.toLowerCase()), true);
    assert.equal(resRefBoth.activeWorktreeRoots.has(wt2.toLowerCase()), true);

    // 4. MSYS2 path conversion applies only in Windows context, never breaking POSIX paths
    assert.equal(resolveNormalizedPath("C:/Dev/Global66", "/c/Dev/Global66/ms-wallet"), "C:/Dev/Global66/ms-wallet");
    assert.equal(resolveNormalizedPath("/home/dev/ws", "/c/some/posix/path"), "/c/some/posix/path");
  });

  test("regression: cp from main repo to worktree, read-only chained segments, and git worktree add do not un-shadow main checkout", () => {
    const mainTx = "C:/Dev/Global66/ms-transaction";
    const wtNew = "C:/Dev/Global66/worktrees/ms-transaction-dev-4685";
    const wtOld = "C:/Dev/Global66/worktrees/ms-transaction-prod-4483";

    const jsonl = [
      JSON.stringify({
        type: "assistant",
        cwd: mainTx,
        message: {
          content: [
            {
              type: "tool_use",
              name: "Bash",
              input: {
                command: "git fetch origin && git worktree add ../worktrees/ms-transaction-dev-4685 -b nmunoz/dev/BMB-4685 origin/development",
              },
            },
            {
              type: "tool_use",
              name: "Bash",
              input: {
                command: "cp ./src/main/resources/application-dev.yml ../worktrees/ms-transaction-dev-4685/src/main/resources/application-dev.yml",
              },
            },
            {
              type: "tool_use",
              name: "Bash",
              input: {
                command: "cat C:/Dev/Global66/ms-transaction/src/main/resources/application-dev.yml > C:/Dev/Global66/worktrees/ms-transaction-dev-4685/src/main/resources/application-dev.yml",
              },
            },
            {
              type: "tool_use",
              name: "Edit",
              input: {
                file_path: "C:\\Dev\\Global66\\worktrees\\ms-transaction-dev-4685\\src\\main\\java\\Service.java",
              },
            },
            {
              type: "tool_use",
              name: "Bash",
              input: {
                command: "git -C /c/Dev/Global66/ms-transaction status && git -C /c/Dev/Global66/worktrees/ms-transaction-dev-4685 commit -m 'feat(BMB-4685)'",
              },
            },
          ],
        },
      }),
    ].join("\n");

    const signals = extractSessionSignalsFromJsonl(jsonl, { isWindows: true, homeDir: "C:/Users/dev" });
    // Source file in main repo copied to worktree or read via cat must NOT appear as an edited path in main checkout
    assert.equal(
      signals.editedPaths.some((p) => p.toLowerCase().includes("ms-transaction/src/")),
      false,
      `cp/cat source paths in main checkout must not be marked edited: ${JSON.stringify(signals.editedPaths)}`,
    );
    assert.equal(
      signals.editedPaths.some((p) => p.toLowerCase().startsWith(wtNew.toLowerCase())),
      true,
    );

    const wtRes = resolveSessionWorktreeBindings({
      workspaceRoot: mainTx,
      paneCwds: [mainTx],
      transcript: signals.commandText,
      editedPaths: signals.editedPaths,
      extraWorktreeAddTargets: signals.worktreeAddTargets,
      homeDir: "C:/Users/dev",
      linkedWorktreesByMain: new Map([
        [
          mainTx.toLowerCase(),
          [
            { root: wtNew, name: "ms-transaction-dev-4685", mainRepoRoot: mainTx, branch: "nmunoz/dev/BMB-4685" },
            { root: wtOld, name: "ms-transaction-prod-4483", mainRepoRoot: mainTx, branch: "nmunoz/prod/BMB-4483" },
          ],
        ],
      ]),
      isWindows: true,
    });

    assert.equal(wtRes.activeWorktreeRoots.has(wtNew.toLowerCase()), true, "new session worktree must be active");
    assert.equal(wtRes.activeWorktreeRoots.has(wtOld.toLowerCase()), false, "old untouched worktree must not leak");
    assert.equal(wtRes.shadowedMainRoots.has(mainTx.toLowerCase()), true, "main checkout with old BMB-4483 branch must be shadowed");
  });

  test("regression: readBoundedJsonlTail head+tail preserves early git worktree add past 384KB and scans delegated subagent JSONLs", async () => {
    const mainTx = "C:/Dev/Global66/ms-transaction";
    const mainWal = "C:/Dev/Global66/ms-wallet";
    const wtTx = "C:/Dev/Global66/worktrees/ms-transaction-dev-4685";
    const wtWal = "C:/Dev/Global66/worktrees/ms-wallet-dev-4685";

    const earlyLine = JSON.stringify({
      type: "assistant",
      cwd: mainTx,
      message: {
        content: [
          {
            type: "tool_use",
            name: "Bash",
            input: {
              command: "cd /c/Dev/Global66/ms-transaction && git fetch origin && git worktree add ../worktrees/ms-transaction-dev-4685 -b nmunoz/dev/BMB-4685 origin/development",
            },
          },
          {
            type: "tool_use",
            name: "Bash",
            input: {
              command: "git -C /c/Dev/Global66/ms-wallet worktree add ../worktrees/ms-wallet-dev-4685 -b nmunoz/dev/BMB-4685 origin/development",
            },
          },
        ],
      },
    });
    const middlePad = `${JSON.stringify({ type: "user", text: "x".repeat(4000) })}\n`.repeat(140); // ~560 KB
    const lateLine = JSON.stringify({
      type: "assistant",
      cwd: mainTx,
      message: {
        content: [
          {
            type: "tool_use",
            name: "Agent",
            input: {
              description: "Implement BMB-4685 in worktrees",
              prompt: "Read existing reference in C:/Dev/Global66/ms-transaction and implement changes in C:/Dev/Global66/worktrees/ms-transaction-dev-4685/src/Service.java",
            },
          },
        ],
      },
    });
    const fullParentBytes = Buffer.from(`${earlyLine}\n${middlePad}${lateLine}\n`, "utf8");
    assert.ok(fullParentBytes.length > 500_000, "synthetic transcript must exceed 500 KB");

    // 1. fsApi.open with headBytes > 0 recovers BOTH early worktree adds and late Agent call
    const fakeFs = {
      stat: async () => ({ size: fullParentBytes.length, mtimeMs: 12345 }),
      open: async () => ({
        read: async (buf, offset, length, position) => {
          const end = Math.min(fullParentBytes.length, position + length);
          const slice = fullParentBytes.subarray(position, end);
          buf.set(slice, offset);
          return { bytesRead: slice.length };
        },
        close: async () => {},
      }),
    };
    const htResult = await readBoundedJsonlTail("C:/Users/dev/.claude/projects/g66/sess-4685.jsonl", {
      fsApi: fakeFs,
      tailBytes: 8192,
      headBytes: DEFAULT_JSONL_HEAD_BYTES,
    });
    const parentSignals = extractSessionSignalsFromJsonl(htResult.rawSlice, { isWindows: true, homeDir: "C:/Users/dev" });
    assert.equal(parentSignals.worktreeAddTargets.length, 2, "early head git worktree add commands must survive past 500KB");
    // Agent prompt mentioning main repo for read-only context must NOT mark main repo as edited
    assert.equal(
      parentSignals.editedPaths.some((p) => p.toLowerCase() === mainTx.toLowerCase() || p.toLowerCase().startsWith(`${mainTx.toLowerCase()}/`)),
      false,
      "read-only reference to main checkout in Agent prompt must not un-shadow main checkout",
    );

    // 2. QuickJS Windows fallback (no stat/open) emits single PowerShell script with head+tail boundary
    let capturedPs = "";
    const psResult = await readBoundedJsonlTail("C:/Users/dev/.claude/projects/g66/sess-4685.jsonl", {
      fsApi: {},
      isWindows: true,
      tailBytes: 4096,
      headBytes: 8192,
      execFn: async (cmd, args) => {
        assert.equal(cmd, "powershell");
        capturedPs = args[2] || "";
        const headPart = fullParentBytes.subarray(0, 8192).toString("utf8");
        const tailPart = fullParentBytes.subarray(fullParentBytes.length - 4096).toString("utf8");
        return { code: 0, stdout: `${headPart}\n__HERDR_JSONL_BOUNDARY__\n${tailPart}`, stderr: "" };
      },
    });
    assert.match(capturedPs, /FileShare\]::ReadWrite/);
    assert.match(capturedPs, /__HERDR_JSONL_BOUNDARY__/);
    const psSignals = extractSessionSignalsFromJsonl(psResult.rawSlice, { isWindows: true, homeDir: "C:/Users/dev" });
    assert.equal(psSignals.worktreeAddTargets.length, 2, "Windows PowerShell head+tail must recover both early worktree adds");

    // 3. Delegated Claude Code subagent JSONLs under <sessionId>/subagents/*.jsonl attribute edits cleanly
    const subPaths = listSubagentJsonlPaths(
      "C:/Users/dev/.claude/projects/g66/sess-4685.jsonl",
      [".hidden.jsonl", "notes.txt", { name: "agent-a.jsonl" }, { name: "agent-b.jsonl" }],
      8,
    );
    assert.deepEqual(subPaths, [
      "C:/Users/dev/.claude/projects/g66/sess-4685/subagents/agent-a.jsonl",
      "C:/Users/dev/.claude/projects/g66/sess-4685/subagents/agent-b.jsonl",
    ]);

    const subJsonl = [
      JSON.stringify({
        type: "assistant",
        cwd: wtTx,
        message: {
          content: [
            { type: "tool_use", name: "Edit", input: { file_path: `${wtTx}/src/main/java/TxService.java` } },
          ],
        },
      }),
      JSON.stringify({
        type: "assistant",
        cwd: wtWal,
        message: {
          content: [
            { type: "tool_use", name: "Write", input: { file_path: `${wtWal}/src/main/java/WalletService.java` } },
          ],
        },
      }),
    ].join("\n");
    const subSignals = extractSessionSignalsFromJsonl(subJsonl, { isWindows: true, homeDir: "C:/Users/dev" });

    const mergedEdited = Array.from(new Set([...parentSignals.editedPaths, ...subSignals.editedPaths]));
    const mergedAdds = [...parentSignals.worktreeAddTargets, ...subSignals.worktreeAddTargets];
    const mergedTranscript = [parentSignals.commandText, subSignals.commandText].filter(Boolean).join("\n");

    const bound = resolveSessionWorktreeBindings({
      workspaceRoot: mainTx,
      paneCwds: [mainTx],
      transcript: mergedTranscript,
      editedPaths: mergedEdited,
      extraWorktreeAddTargets: mergedAdds,
      homeDir: "C:/Users/dev",
      linkedWorktreesByMain: new Map([
        [mainTx.toLowerCase(), [{ root: wtTx, name: "ms-transaction-dev-4685", mainRepoRoot: mainTx }]],
        [mainWal.toLowerCase(), [{ root: wtWal, name: "ms-wallet-dev-4685", mainRepoRoot: mainWal }]],
      ]),
      isWindows: true,
    });
    assert.equal(bound.activeWorktreeRoots.has(wtTx.toLowerCase()), true, "tx worktree must bind from head + subagent signals");
    assert.equal(bound.activeWorktreeRoots.has(wtWal.toLowerCase()), true, "wallet worktree must bind from head + subagent signals");
    assert.equal(bound.shadowedMainRoots.has(mainTx.toLowerCase()), true, "ms-transaction main checkout must be shadowed");
    assert.equal(bound.shadowedMainRoots.has(mainWal.toLowerCase()), true, "ms-wallet main checkout must be shadowed");
  });

  test("regression: readBoundedJsonlBatch uses single cmd /c size probe + native readFile on Windows QuickJS (0 PowerShell timeouts) and handles >maxFullReadBytes + CRLF boundary", async () => {
    const parentPath = "C:/Users/dev/.claude/projects/g66/sess-parent.jsonl";
    const sub1Path = "C:/Users/dev/.claude/projects/g66/sess-parent/subagents/agent-1.jsonl";
    const hugePath = "C:/Users/dev/.claude/projects/g66/sess-parent/subagents/agent-huge.jsonl";

    const parentLine1 = JSON.stringify({
      type: "assistant",
      cwd: "C:/Dev/Global66/ms-transaction",
      message: {
        content: [
          {
            type: "tool_use",
            name: "Bash",
            input: { command: "git worktree add ../worktrees/ms-transaction-dev-4685 -b nmunoz/dev/BMB-4685 origin/development" },
          },
        ],
      },
    });
    const parentPad = `${JSON.stringify({ type: "user", text: "y".repeat(2000) })}\n`.repeat(120);
    const parentTail = JSON.stringify({
      type: "assistant",
      cwd: "C:/Dev/Global66/ms-product-gateway",
      message: {
        content: [{ type: "tool_use", name: "Edit", input: { file_path: "odd/tasks/bmb-4685.md" } }],
      },
    });
    const parentContent = `${parentLine1}\n${parentPad}${parentTail}\n`;
    const sub1Content = `${JSON.stringify({
      type: "assistant",
      cwd: "C:/Dev/Global66/worktrees/ms-wallet-dev-4685",
      message: {
        content: [{ type: "tool_use", name: "Edit", input: { file_path: "C:/Dev/Global66/worktrees/ms-wallet-dev-4685/Wallet.java" } }],
      },
    })}\n`;

    const execCalls = [];
    const readFileCalls = [];
    const cache = new Map();

    // QuickJS Windows mock: NO stat, NO open; readFile works for <= maxFullReadBytes
    const quickJsFs = {
      readFile: async (p) => {
        readFileCalls.push(p);
        if (p === parentPath) return parentContent;
        if (p === sub1Path) return sub1Content;
        throw new Error("should not call readFile on >maxFullReadBytes file");
      },
    };
    const fakeExec = async (cmd, args, opts) => {
      execCalls.push({ cmd, args, opts });
      if (cmd === "cmd") {
        // Must use quote-free `cmd /c dir /-c /a-d <dir>` (never nested quotes in `for %I in ("...")`)
        assert.equal(args[0], "/c");
        assert.equal(args[1], "dir");
        assert.equal(args[2], "/-c");
        assert.equal(args[3], "/a-d");
        const dirArg = String(args[4] || "").toLowerCase();
        if (dirArg.endsWith("\\subagents")) {
          // Localized Spanish Windows `dir /-c /a-d` output (`p. m.`)
          return {
            code: 0,
            stdout: [
              " El volumen de la unidad C es Windows",
              ` Directorio de ${args[4]}`,
              "",
              `17/12/2026  06:15 p. m.            ${Buffer.byteLength(sub1Content)} agent-1.jsonl`,
              `17/12/2026  06:16 p. m.          20000000 agent-huge.jsonl`,
              "               2 archivos     20000200 bytes",
            ].join("\r\n"),
          };
        }
        // English Windows `dir /-c /a-d` output
        return {
          code: 0,
          stdout: [
            ` Directory of ${args[4]}`,
            "",
            `12/17/2026  06:15 PM            ${Buffer.byteLength(parentContent)} sess-parent.jsonl`,
            "               1 File(s)     250000 bytes",
          ].join("\r\n"),
        };
      }
      if (cmd === "powershell") {
        // Must use generous >=7s timeout (Windows cold start ~4.7s) and handle CRLF boundary
        assert.ok(opts.timeout >= 7_000, `Windows PowerShell timeout must be >=7000ms, got ${opts.timeout}`);
        return {
          code: 0,
          stdout: `${parentLine1}\r\n__HERDR_JSONL_BOUNDARY__\r\npartial_tail\r\n${sub1Content}`,
        };
      }
      return { code: 1, stdout: "" };
    };

    const batch = await readBoundedJsonlBatch(
      [
        { path: parentPath, tailBytes: 4096, headBytes: 4096 },
        { path: sub1Path, tailBytes: 4096, headBytes: 0 },
        { path: hugePath, tailBytes: 4096, headBytes: 4096 },
      ],
      {
        fsApi: quickJsFs,
        execFn: fakeExec,
        isWindows: true,
        maxFullReadBytes: 8 * 1024 * 1024,
        nowMs: 20_000,
        noStatTtlMs: 4000,
        cache,
      },
    );

    assert.equal(batch.length, 3);
    // 1 fast `cmd /c dir` per unique parent directory (2 dirs) + 1 `powershell` call (ONLY for >8MB file!)
    assert.equal(execCalls.filter((c) => c.cmd === "cmd").length, 2);
    assert.equal(execCalls.filter((c) => c.cmd === "powershell").length, 1);
    assert.deepEqual(readFileCalls.sort(), [parentPath, sub1Path].sort());

    const pSig = extractSessionSignalsFromJsonl(batch[0].rawSlice, { isWindows: true });
    assert.equal(pSig.worktreeAddTargets.length, 1, "head slice must preserve early git worktree add");
    assert.equal(pSig.editedPaths.some((p) => p.includes("bmb-4685.md")), true, "tail slice must preserve late edit");

    const s1Sig = extractSessionSignalsFromJsonl(batch[1].rawSlice, { isWindows: true });
    assert.deepEqual(s1Sig.editedPaths, ["C:/Dev/Global66/worktrees/ms-wallet-dev-4685/Wallet.java"]);

    const hugeSig = extractSessionSignalsFromJsonl(batch[2].rawSlice, { isWindows: true });
    assert.equal(hugeSig.worktreeAddTargets.length, 1, "CRLF PowerShell boundary must preserve head");
    assert.equal(hugeSig.editedPaths.some((p) => p.includes("Wallet.java")), true, "CRLF PowerShell boundary must preserve tail");

    // Cache hit within same TTL bucket: 0 additional exec or readFile calls
    for (const r of batch) cache.set(r.sigKey, { cached: true });
    const cachedBatch = await readBoundedJsonlBatch(
      [
        { path: parentPath, tailBytes: 4096, headBytes: 4096 },
        { path: sub1Path, tailBytes: 4096, headBytes: 0 },
      ],
      { fsApi: quickJsFs, execFn: fakeExec, isWindows: true, nowMs: 20_500, noStatTtlMs: 4000, cache },
    );
    assert.equal(cachedBatch.every((r) => r.fromCache), true);
    assert.equal(execCalls.length, 3);

    // Pure helper sanity: sliceBoundedHeadAndTailText preserves both ends
    const sliced = sliceBoundedHeadAndTailText("line1\n" + "a".repeat(500) + "\nlineEnd\n", 32, 32);
    assert.equal(sliced.includes("line1"), true);
    assert.equal(sliced.includes("lineEnd"), true);
  });

  test("regression: readLocalLinkedWorktrees handles QuickJS Dirent shapes (isDir/is_dir/type/kind/bare name), exists(.git) fallback, diag counters, and shell for-loop git worktree add", async () => {
    const mainTx = "C:/Dev/Global66/ms-transaction";
    const wt1 = "C:/Dev/Global66/worktrees/ms-transaction-dev-4685";
    const wt2 = "C:/Dev/Global66/worktrees/ms-transaction-prod-4483";

    // 1. QuickJS readdir returns non-Node Dirent objects WITHOUT isDirectory + exists() only returns true for .git file
    const weirdQuickJsFs = {
      readdir: async () => [
        { name: "ms-transaction-dev-4685", isDir: true },
        { name: "ms-transaction-prod-4483", kind: "directory" },
        { name: "stray-file.txt", isFile: true },
        { name: "not-a-dir", isDir: false },
      ],
      readFile: async (p) => {
        if (p.endsWith("ms-transaction-dev-4685/gitdir")) return `${wt1}/.git\n`;
        if (p.endsWith("ms-transaction-dev-4685/HEAD")) return "ref: refs/heads/nmunoz/dev/BMB-4685\n";
        if (p.endsWith("ms-transaction-prod-4483/gitdir")) return `${wt2}/.git\n`;
        if (p.endsWith("ms-transaction-prod-4483/HEAD")) return "ref: refs/heads/nmunoz/prod/BMB-4483\n";
        throw new Error("ENOENT");
      },
      // Simulate runtime where exists(dir) returns false on Windows dir but exists(dir/.git) returns true
      exists: async (p) => p === `${wt1}/.git` || p === `${wt2}/.git`,
    };
    const diag = {};
    const linked = await readLocalLinkedWorktrees(mainTx, weirdQuickJsFs, diag);
    assert.equal(linked.length, 2, "must discover both worktrees despite QuickJS Dirent shape and exists(.git) fallback");
    assert.deepEqual(linked.map((w) => w.root).sort(), [wt1, wt2].sort());
    assert.equal(diag.readdirCount, 4);
    assert.equal(diag.candidateCount, 2);
    assert.equal(diag.gitdirReadCount, 2);
    assert.equal(diag.existsPassedCount, 2);

    // 2. Shell `for` loop worktree creation (both single-line and flattened multiline JSONL Bash command)
    const loopCmd = [
      'cd /c/Dev/Global66 && for r in ms-transaction ms-wallet; do ; git -C "$r" worktree add -b nmunoz/dev/BMB-4685 "../worktrees/${r}-dev-4685" origin/development ; done',
      'git -C $unknown worktree add ../worktrees/$unknown-wt origin/development',
    ].join("\n");
    const targets = extractWorktreeAddTargetsFromTranscript(loopCmd, { isWindows: true });
    assert.equal(targets.length, 2, "must expand both literal loop items and skip unresolved $unknown");
    assert.deepEqual(targets, [
      { path: "../worktrees/ms-transaction-dev-4685", gitCwd: "C:/Dev/Global66/ms-transaction" },
      { path: "../worktrees/ms-wallet-dev-4685", gitCwd: "C:/Dev/Global66/ms-wallet" },
    ]);
  });

  test("regression: main chat on root container (C:/Dev/Global66) detects external worktrees via readTextFile fallback, hc/cd directory hints, batched PowerShell, and editedPaths promotion", async () => {
    const wsRoot = "C:/Dev/Global66";
    const mainTx = "C:/Dev/Global66/ms-transaction";
    const mainWallet = "C:/Dev/Global66/ms-wallet";
    const wtTx = "C:/Dev/Global66/worktrees/ms-transaction-dev-4685";
    const wtWallet = "C:/Dev/Global66/worktrees/ms-wallet-dev-4685";

    // 1. Simulate workspace outside `~` where `fs/promises` is denied, but `readTextFile`-backed adapter works
    const readTextFileFiles = new Map([
      [`${wtTx}/.git`, `gitdir: ${mainTx}/.git/worktrees/ms-transaction-dev-4685\n`],
      [`${mainTx}/.git/worktrees/ms-transaction-dev-4685/HEAD`, "ref: refs/heads/nmunoz/dev/BMB-4685\n"],
      [`${wtWallet}/.git`, `gitdir: ${mainWallet}/.git/worktrees/ms-wallet-dev-4685\n`],
      [`${mainWallet}/.git/worktrees/ms-wallet-dev-4685/HEAD`, "ref: refs/heads/nmunoz/dev/BMB-4685\n"],
    ]);
    const workspaceFs = {
      readdir: async () => { throw new Error("EACCES: outside home directory"); },
      readFile: async (p) => {
        const key = String(p).replace(/\\/g, "/");
        if (readTextFileFiles.has(key)) return readTextFileFiles.get(key);
        throw new Error("ENOENT");
      },
    };
    const diagDenied = {};
    const localWts = await readLocalLinkedWorktrees(mainTx, workspaceFs, diagDenied);
    assert.equal(localWts.length, 0);
    assert.equal(diagDenied.readdirFailed, true, "must flag readdirFailed when fs/promises is denied outside ~");

    const metaTx = await inspectLocalGitWorktreeMeta(wtTx, workspaceFs);
    assert.equal(metaTx.isWorktree, true);
    assert.equal(metaTx.mainRepoRoot, mainTx);
    assert.equal(await readLocalGitHeadBranch(wtTx, workspaceFs), "nmunoz/dev/BMB-4685");

    // 2. Transcript directory hints & trailing-slash-free path cues (`hc --cwd` and `cd`)
    const transcript = [
      'hc tab new --cwd "C:\\Dev\\Global66\\worktrees\\ms-transaction-dev-4685" -- mvn spring-boot:run',
      "cd C:\\Dev\\Global66\\worktrees\\ms-wallet-dev-4685 && git status",
      "cd $DYNAMIC_DIR && echo ok",
    ].join("\n");
    const hints = extractTranscriptDirectoryHints(transcript, { baseDir: wsRoot, isWindows: true });
    assert.deepEqual(hints.sort(), [wtTx, wtWallet].sort());

    // 3. Binding from root container chat resolves BOTH worktrees and shadows BOTH main checkouts
    const linkedByMain = new Map([
      [normCmpStr(mainTx, true), [{ root: wtTx, name: "ms-transaction-dev-4685", mainRepoRoot: mainTx, branch: "nmunoz/dev/BMB-4685" }]],
      [normCmpStr(mainWallet, true), [{ root: wtWallet, name: "ms-wallet-dev-4685", mainRepoRoot: mainWallet, branch: "nmunoz/dev/BMB-4685" }]],
    ]);
    const bound = resolveSessionWorktreeBindings({
      workspaceRoot: wsRoot,
      paneCwds: [wsRoot],
      transcript,
      editedPaths: [],
      linkedWorktreesByMain: linkedByMain,
      workspaceWorktreeMeta: { isWorktree: false, mainRepoRoot: wsRoot },
      isWindows: true,
    });
    assert.equal(bound.activeWorktreeRoots.has(normCmpStr(wtTx, true)), true);
    assert.equal(bound.activeWorktreeRoots.has(normCmpStr(wtWallet, true)), true);
    assert.equal(bound.shadowedMainRoots.has(normCmpStr(mainTx, true)), true);
    assert.equal(bound.shadowedMainRoots.has(normCmpStr(mainWallet, true)), true);

    // 4. Container workspace with 89 repos (> smallWorkspaceCap): editedPaths + activeWorktrees go straight to corePrimary
    const manyCandidates = [
      { id: "ms-transaction", name: "ms-transaction", root: mainTx, isSibling: false },
      { id: "ms-wallet", name: "ms-wallet", root: mainWallet, isSibling: false },
      { id: "worktrees/ms-transaction-dev-4685", name: "ms-transaction-dev-4685", root: wtTx, isSibling: false, isWorktree: true, mainRepoRoot: mainTx },
      { id: "worktrees/ms-wallet-dev-4685", name: "ms-wallet-dev-4685", root: wtWallet, isSibling: false, isWorktree: true, mainRepoRoot: mainWallet },
      { id: "ms-direct-edit", name: "ms-direct-edit", root: "C:/Dev/Global66/ms-direct-edit", isSibling: false },
    ];
    for (let i = 0; i < 84; i += 1) {
      manyCandidates.push({ id: `svc-${i}`, name: `svc-${i}`, root: `C:/Dev/Global66/svc-${i}`, isSibling: false });
    }
    const sel = selectSnapshotCandidateRepos(manyCandidates, {
      workspaceRoot: wsRoot,
      paneCwds: [wsRoot],
      sessionRepos: [],
      editedPaths: ["C:/Dev/Global66/ms-direct-edit/src/App.java"],
      activeWorktreeRoots: bound.activeWorktreeRoots,
      shadowedMainRoots: bound.shadowedMainRoots,
      isWindows: true,
    });
    assert.deepEqual(
      sel.corePrimary.map((s) => s.root).sort(),
      ["C:/Dev/Global66/ms-direct-edit", wtTx, wtWallet].sort(),
      "edited repo and both active worktrees must be promoted to corePrimary even in an 89-repo container",
    );
    assert.equal(sel.primary.some((s) => s.root === mainTx || s.root === mainWallet), false, "shadowed main repos must stay excluded");

    // 5. Multiple Windows fallback files batch into ONE single PowerShell call (never N separate spawns)
    let psSpawns = 0;
    const multiHugeExec = async (cmd) => {
      if (cmd === "cmd") return { code: 1, stdout: "" };
      if (cmd === "powershell") {
        psSpawns += 1;
        return {
          code: 0,
          stdout: [
            "__HERDR_BATCH_START_0__",
            JSON.stringify({ type: "assistant", message: { content: [{ type: "tool_use", name: "Edit", input: { file_path: `${wtTx}/A.java` } }] } }),
            "__HERDR_BATCH_END_0__",
            "__HERDR_BATCH_START_1__",
            JSON.stringify({ type: "assistant", message: { content: [{ type: "tool_use", name: "Edit", input: { file_path: `${wtWallet}/B.java` } }] } }),
            "__HERDR_BATCH_END_1__",
          ].join("\r\n"),
        };
      }
      return { code: 1, stdout: "" };
    };
    const multiBatch = await readBoundedJsonlBatch(
      [
        { path: "C:/Users/dev/.claude/projects/g66/a.jsonl", tailBytes: 4096, headBytes: 4096 },
        { path: "C:/Users/dev/.claude/projects/g66/b.jsonl", tailBytes: 4096, headBytes: 0 },
      ],
      {
        fsApi: { readFile: async () => { throw new Error("EBUSY"); } },
        execFn: multiHugeExec,
        isWindows: true,
        nowMs: 50_000,
      },
    );
    assert.equal(psSpawns, 1, "multiple Windows fallback JSONLs must execute in ONE batched PowerShell call");
    assert.deepEqual(extractSessionSignalsFromJsonl(multiBatch[0].rawSlice, { isWindows: true }).editedPaths, [`${wtTx}/A.java`]);
    assert.deepEqual(extractSessionSignalsFromJsonl(multiBatch[1].rawSlice, { isWindows: true }).editedPaths, [`${wtWallet}/B.java`]);
  });
});
