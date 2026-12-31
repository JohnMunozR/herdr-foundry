---
id: submodule-mod-goddard-tabs
type: submodule-design
status: active
title: Goddard Tabs Mod (mods/goddard-tabs)
parent: module-mods
references: [module-layouts]
covers: [three-panel-switcher, space-panel-persistence, organic-tab-auto-naming, inline-tab-rename]
tags: [mod, tabs, navigation, auto-naming]
---

## Responsibility

The `submodule-mod-goddard-tabs` powers both the top `44px` chrome bar (`#tabs`, `props: { role: "chrome" }`) and the compact `30px` workspace tab strip (`#main-tabs`, `props: { role: "tabs" }`) directly above `#main-stack` in `layouts/goddard.json` (`[[module-layouts]]`, `[[module-mods]]`), plus the right-click `tabMenu: true` popup. (Omitting `role` renders `"full"` mode with all sections combined.)

- **`role: "chrome"` (`#tabs`):** Owns `leftCluster` (`#sidebar-toggle`, `#quick-picker`), `rightCluster` (`#search-everywhere`, `Files`/`Review`/`Git`, native window controls), `syncPanel`, `layoutOptions()` modals, `nextCommand()` (`Ctrl+T`), and `#main-stack` auto-switching (`resolveMainStackTarget` + `pendingMainStackTask`).
- **`role: "tabs"` (`#main-tabs`):** Owns `#tab-scroll`, `+ ▾` `new-menu` trigger, inline rename `InputState`, `probeCache`, and the `5000ms` `scanUnnamedTabs` auto-naming loop.

Evolving Herdr's core `tabs` view with flush architectural flat tabs separated by `1px` hairlines and dynamic `theme()` tokens, it preserves native Herdr window dragging (`window_drag: true`), macOS traffic-light padding, Windows/Linux window buttons, tab selection/drag-reordering, hover/active close controls, right-click tab context menus, and flush `+ ▾` `new-menu` creation while providing:

1. **Left Chrome Cluster:** Sidebar visibility toggle (`#sidebar-toggle`, toggling `#sidebar` via `layout.show` / `layout.hide`) and quick workspace/command picker trigger (`#quick-picker`, `mod.open:picker`), separated from the tab strip by a full-height `1px` vertical hairline.
2. **Right Utility & Panel Switcher:** Search Everywhere trigger (`#search-everywhere`, `mod.open:files-search`) plus flat toggle buttons for `#panel-body` stack children (`files` -> `Files`, `changes` -> `Review`, `git` -> `Git`), alongside native window controls when enabled. (`#main-stack` auto-switching via `resolveMainStackTarget` and the `Ctrl+T` `goddard-tabs.toggle_chat` command stay owned by `goddard-tabs`, while the interactive `[Chat | Term]` segmented toggle resides in `[[submodule-mod-goddard-status]]`.)
3. **Space Panel Persistence (`goddard.spacePanels`):** Zero-`localStorage` per-space panel memory stored on Herdr's persisted reactive bus (`shared("goddard.spacePanels")`).
4. **Organic Tab Auto-Naming & Inline Rename:** Non-blocking, cooldown-throttled (`8000ms`) detection of generic/unnamed agent tabs using `hc get` / `hc read` and lock-free `git rev-parse --abbrev-ref HEAD` to derive concise Jira-key + prompt/branch titles via `run("tab.rename")`, plus double-click inline `Input` renaming (`Enter` saves with `manualTitle: true`, `Esc` cancels).

## Boundary

- **Owns:**
  - Manifest: `mods/goddard-tabs/mod.json` (`{ "place": "none", "title": "Goddard Tabs" }`).
  - View implementation: `mods/goddard-tabs/main.js` (`GoddardTabs` view).
  - Pure tab-naming, panel-target, viewer-tab classification, & lead-pane helpers: `mods/goddard-tabs/tab-logic.js`.
  - Synced shared diagnostics modules (`[[module-shared]]`): `mods/goddard-tabs/diagnostics-logic.js`, `mods/goddard-tabs/diagnostics.js`.
  - Self-contained SVG icon assets: `mods/goddard-tabs/icons/*.svg` (`files.svg`, `changes.svg`, `git.svg`, `close.svg`, `plus.svg`, `chevron-down.svg`, `rename.svg`, `split-right.svg`, `split-down.svg`, `zoom.svg`, `unzoom.svg`, `spinner.svg`, `win-min.svg`, `win-max.svg`, `win-restore.svg`, `win-close.svg`).
- **Public surface:**
  - Registered mod identifier: `goddard-tabs` (`role: "chrome"` in `#tabs`, `role: "tabs"` in `#main-tabs`, default `"full"` combined bar, plus right-click `tabMenu: true` popup context menu offering `Rename`, `New tab`, `Split right`, `Split down`, `Zoom pane`/`Restore pane`, `Close pane`, and `Close tab`).
  - Layout slots: `#tabs` (`44px`, `role: "chrome"`, `window_drag: true`) and `#main-tabs` (`30px`, `role: "tabs"`, directly above `#main-stack`) in `layouts/goddard.json`.
  - Shared state channels:
    - Reads/writes `goddard.spacePanels`: `Record<spaceId, "files" | "changes" | "git" | null>`.
    - Reads/writes `goddard.flows`: `Record<tabId, GoddardFlowTabState>` (`ticket`, `derivedTitle`, `autoNamed`, `manualTitle`, `leadTerminal`, `reviewedServices`, `sessionRepos`, `updatedAt`).
    - Reads `goddard.openFileTabs`: `Record<tabId, OpenFileTabMeta>` to display semantic file-type icons and path tooltips on non-terminal `files-search` tabs alongside `changes-review` (`changes.svg`) and `git-history` (`git.svg`) viewer tab icons (via `classifyViewerTab` with accent tint) and quick one-click close buttons.
    - Enables `#panel-body` module toggles (`["files", "changes", "git"]`).
  - Herdr command invocations: `tab.select`, `tab.move`, `tab.close`, `tab.rename`, `tab.new`, `tab.next`, `tab.prev`, `pane.split`, `pane.zoom`, `pane.close`, `layout.select`, `layout.show`, `layout.hide`, `mod.open` (`picker`, `files-search`), `window.minimize`, `window.maximize`, `window.close`.
- **Allowed deps:**
  - `gpui-kit`: `View`, `div`, `svg`, `image`.
  - `gpui-base`: `h_flex`, `v_flex`, `ScrollHandle`, `InputState`, `Input`.
  - `herdr`: `spaces`, `panes`, `terminals`, `exec`, `hc`, `run`, `openOverlay`, `closeOverlay`, `props`, `keys`, `theme`, `window`, `shared`, `setShared`, `layout`, `settings`.
- **Forbidden:**
  - Any reference to browser `localStorage` or `window.localStorage` (`[[architecture]]`).
  - Hardcoded hex color literals outside dynamic `theme()` tokens.
  - Read-only `git` executions without `--no-optional-locks -c core.fsmonitor=false -c diff.autoRefreshIndex=false`.
  - Overwriting user-named tabs (`tab.named === true` or `goddard.flows[tabId].manualTitle === true`).
  - Targeting auxiliary runner split panes (`labels.goddardRunner === "true"`) during auto-naming probes.
  - Calling `run()`, `setShared()`, or `cx.notify()` synchronously inside `render()` (space-panel sync and newly-seen tab scans defer via `cx.timer.after(0, ...)`).
  - Referencing external core mod icon paths instead of self-contained `mods/goddard-tabs/icons/*.svg` assets (except dynamic `program.icon` entries managed by Herdr core and `goddard.openFileTabs` `iconPath` entries provided by `files-search`).

## Architecture & Interaction Flow

```text
Top chrome bar (#tabs, role: "chrome", 44px):
+------------------------------------------------------------------------------------------------------------+
| [lights] [|] [::]                                                              | ⌕ | Files Review Git [−□×]|
+------------------------------------------------------------------------------------------------------------+

Workspace tab strip (#main-tabs, role: "tabs", 30px, directly above #main-stack):
+------------------------------------------------------------------------------------------------------------+
| icon Title  ● × | icon PROJ-412 · Checkout  ⟳ × | + ▾                                                      |
+------------------------------------------------------------------------------------------------------------+
```

### Space Panel Persistence (`syncPanel`)

- Reads `shared("goddard.spacePanels")` (`Record<spaceId, panelId | null>`) and compares against current `#panel` visibility and `#panel-body` active child, deferring `run(...)` and `setShared(...)` mutations via `cx.timer.after(0, ...)`.
- On space change (`space.id !== this.space`), restores the target space's stored panel choice (validated against `enabled` panels) and installs a `1000ms` `pending = { want, until }` transition guard so transient `layout()` states do not overwrite stored choices.
- Writes `setShared("goddard.spacePanels", ...)` only when the resolved `now` state differs from the stored value for `space.id`.

### Organic Tab Auto-Naming Pipeline

1. **Eligibility:** Evaluates tabs where `!tab.named`, `flow.manualTitle !== true`, `flow.autoNamed !== true`, and `tab.name` matches generic patterns (`/^tb\d+$/`, `/^\d+$/`, `"Terminal"`, or `program?.name`).
2. **Lead Terminal Resolution:** Resolves `flow.leadTerminal` or the first pane in `panes()` for `tab.id` preferring `program.agent` and excluding panes/terminals labeled `goddardRunner === "true"`.
3. **Cooldown & Interaction Gate:** Enforces an `8000ms` per-`(tabId, terminalId)` cooldown in `this.probeCache`. Queries `hc(["get", terminal, "--json"])` and proceeds only once the user has interacted (`first_message`, `turn > 0`, or active status `"working" | "done" | "blocked"`).
4. **Prompt & Branch Signal Gathering:**
   - When `first_message` is absent, runs `hc(["read", "--lines", "40", terminal])` and extracts the first non-boilerplate prompt line (`>`, `❯`, `›`, `User:`, shell quoted task, or first clean text line).
   - Queries `git --no-optional-locks -c core.fsmonitor=false -c diff.autoRefreshIndex=false rev-parse --abbrev-ref HEAD` in `foreground.cwd || leadPane.cwd || space.folder`.
5. **Title Composition & Recording:**
   - Extracts Jira key via `/\b([A-Z][A-Z0-9]{1,9}-\d+)\b/` from `first_message`, `promptLine`, `title`, `branch`, or `status.msg`.
   - Strips greetings/filler phrases and punctuation, collapsing whitespace and trimming cleanly to ~28 characters.
   - Composes `${ticket} · ${summary}`, `${ticket} · ${branchSlug}`, `${ticket}`, `${summary}`, or `${branchSlug}`, verifies the result is non-generic, re-checks post-`await` tab/manual state, invokes `run("tab.rename", { id, name })`, and updates `goddard.flows[tabId]`.

## Invariants

1. **Zero `localStorage` Invariant:** All per-space panel persistence flows through `shared("goddard.spacePanels")` and `setShared("goddard.spacePanels", ...)`.
2. **Manual Title Sovereignty:** Tabs with `tab.named === true` or `goddard.flows[tabId].manualTitle === true` are never altered by background auto-naming.
3. **Lock-Free Git Inspection:** Every Git branch lookup prepends `--no-optional-locks -c core.fsmonitor=false -c diff.autoRefreshIndex=false` and uses a bounded `4000ms` timeout.
4. **Window-Drag Compatibility:** Every interactive button, tab, close icon, and inline rename container stops left `mouse_down` propagation so dragging open bar space moves the window cleanly.
5. **Probe Rate Bounding & Clean Teardown:** Auto-naming caches attempts in `this.probeCache` with a minimum `8000ms` cooldown per `(tabId, terminalId)` and halts probing once `autoNamed`, `manualTitle`, or `tab.named` is true; `close()` releases `renameInput` + `scroll` and cancels scheduled tasks (`focusRenameTask`, `pendingPanelSyncTask`, `pendingTabScanTask`).
6. **Self-Contained Assets & Dynamic Theme Tokens:** All panel, tab-close, spinner, and window-control SVGs resolve inside `mods/goddard-tabs/icons/`, geometric chrome icons use native GPUI builders, and all colors derive exclusively from `theme()`.
