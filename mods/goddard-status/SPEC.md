---
id: submodule-mod-goddard-status
type: submodule-design
status: active
title: Goddard Status Bar Mod (mods/goddard-status)
parent: module-mods
references: [module-layouts]
covers: [workspace-status-bar, agent-counters]
tags: [mod, status-bar, telemetry]
---

## Responsibility

The `submodule-mod-goddard-status` provides the bottom `28px` Warp-style workspace telemetry bar (`#status`) in `layouts/goddard.json` (`[[module-layouts]]`). Rendering compact `20px` micro-chips with dynamic `theme()` tokens, it surfaces host identity, clickable multi-service dirty counts, a quick `Files` panel toggle, active workspace folder / active service scope, Git branch navigation, live agent counters, diagnostic JSON log export, the command palette trigger, and the segmented `[Chat | Term]` view switcher (`#toggle-agent-chat`) for eligible single-pane AI agent tabs.

## Boundary

- **Owns:**
  - Manifest file: `mods/goddard-status/mod.json` (`{ "place": "none", "title": "Goddard Status" }`).
  - Main view component: `mods/goddard-status/main.js` (`GoddardStatus` extending `View`).
  - Pure helper logic: `mods/goddard-status/status-logic.js` (`normPath`, `shortFolder`, `findNode`, `asPlainObject`, `isViewerTab`, `resolveMainStackTarget`, `setTabChatMode`, `resolveTerminalFocusTarget`, `formatKeyBinding`).
  - Synced shared diagnostics modules (`[[module-shared]]`): `mods/goddard-status/diagnostics-logic.js`, `mods/goddard-status/diagnostics.js`.
  - Self-contained SVG icon assets: `mods/goddard-status/icons/{server,monitor,branch,layers,chat,terminal}.svg`.
- **Public surface:**
  - Registered mod identifier: `goddard-status`.
  - Layout slot: `#status` (`28px` height) in `layouts/goddard.json`.
  - Reactive shared bus consumers (during `render()`):
    - `shared("goddard.services")`: Multi-microservice topology and dirty summary.
    - `shared("goddard.activeService")`: Active microservice filter for right-cluster scope display.
    - `shared("goddard.diagnostics")`: Unread error counter and diagnostic metadata for the `Logs` export chip.
    - `shared("goddard.openFileTabs")`: Detects viewer tabs to hide `[Chat | Term]` when ineligible.
  - Shared bus reader/writer (on `#mode-chat` / `#mode-term` click only):
    - `goddard.chatView`: Persists per-tab `"chat" | "terminal"` override for `#main-stack`.
  - Host command dispatches:
    - Services / dirty chip click -> `run("layout.select", { stack: "panel-body", child: "changes" })` + `run("layout.show", { id: "panel" })`.
    - Quick `Files` chip click -> toggles `#files` panel via `layout.hide` or `layout.select` + `layout.show`.
    - Branch chip click -> `run("layout.select", { stack: "panel-body", child: "git" })` + `run("layout.show", { id: "panel" })`.
    - Palette chip click -> `run("app.palette")`.
    - `[Chat | Term]` chip click -> `setShared("goddard.chatView", ...)`, `run("layout.select", { stack: "main-stack", child: "main-chat" | "main-terminal" })`, and `run("pane.focus", ...)` when returning to terminal.
- **Allowed deps:**
  - `gpui-kit`: `View`, `div`, `svg`.
  - `gpui-base`: `h_flex`, `v_flex`.
  - `herdr`: `spaces`, `panes`, `terminals`, `agents`, `theme`, `settings`, `shared`, `setShared`, `run`, `window`, `keys`, `layout`, `layoutOptions`.
- **Forbidden:**
  - Any reference to `localStorage`, browser DOM globals, or non-GPUI elements.
  - Hardcoded hex color literals outside dynamic `theme()` tokens.
  - Mutating `goddard.*` shared state or spawning subprocesses (`exec`, `hc`) during status bar rendering.
  - Reading or mutating internal closures of sibling mods.

## Architecture & Interaction Flow

```text
+------------------------------------------------------------------------------------------------------------------------------+
| [^ Machine] [● 3 services · 2 dirty] [Files]     [folder] [branch main] [● 3 agents · 1 active] [Logs] [Palette Ctrl+P] [Chat | Term] |
+------------------------------------------------------------------------------------------------------------------------------+
```

### Telemetry Micro-Chips (`h(18) px(6) gap(4) rounded(4) bg(t.raised)`)

1. **Left Cluster:**
   - **Host / Machine (`#status-machine`):** Displays a `^` indicator in `t.accent` paired with `space?.machine ?? "This computer"`.
   - **Services & Dirty Summary (`#status-services`):** Shown when `shared("goddard.services")` matches the active space folder and contains at least one service (`services.length > 0`). Renders a `6px` semantic dot (`t.working` when dirty, `t.done` when clean) with `${services.length} service(s)` (appending `· ${dirtyCount} dirty` when dirty); clicking opens the `#changes` Review drawer.
   - **Quick Files Toggle (`#status-files`):** Toggles the `#files` panel in `#panel-body`, highlighting with `bg(t.selected)` and `t.foreground` when active.
2. **Right Cluster (`ml_auto() gap(5)`):**
   - **Active Workspace Folder / Service (`#status-folder`):** Displays the active scoped service name from `shared("goddard.activeService")` (when matching the active space and not `"all"`) or the basename of `space?.folder`.
   - **Active Git Branch (`#status-branch`):** Displays `space?.branch` with `branch.svg`; clicking opens the `#git` history drawer.
   - **Agent Counters (`#status-agents`):** Displays `${agents().length} agent(s)` with a `6px` semantic dot (`t.blocked`, `t.working`, or `t.dim`), appending `· ${workingCount} working` (`t.working`) and `· ${blockedCount} blocked` (`t.blocked`) when nonzero.
   - **Diagnostic Log Export (`#status-diagnostics`):** Preserves `diagnostics.js` JSON export behavior, displaying `"Logs"`, `"Exporting…"`, or an unread error badge (`⚠ N error(s) · Export` in `t.blocked`).
   - **Command Palette (`#palette`):** Displays `"Palette"` alongside the bound global `app.palette` shortcut from `keys()` formatted for `window().platform` (`⌘`/`⌃`/`⇧`/`⌥` on macOS, `Ctrl+`/`Shift+`/`Alt+` on Linux/Windows) and invokes `run("app.palette")` on click.
   - **Agent Chat / Terminal Switcher (`#toggle-agent-chat`):** Rendered at the far right end after `#palette` only when the active tab is an eligible single-pane non-runner AI agent tab (`resolveMainStackTarget`). Provides `#mode-chat` and `#mode-term` pills (`chat.svg` / `terminal.svg`) whose tooltips reflect the bound `goddard-tabs.toggle_chat` shortcut (fallback `Ctrl+T`); clicks persist per-tab mode in `goddard.chatView`, switch `#main-stack`, and refocus the terminal pane when switching to `main-terminal`.

## Shared Bus Contracts

| Key | Role | Expected Shape |
| :--- | :--- | :--- |
| `goddard.services` | Consumer | `{ workspaceRoot?: string, services: Array<{ id, name, relPath, root, workingCount?, dirty? }> }` |
| `goddard.activeService` | Consumer | `{ workspaceRoot?: string, serviceId: string, ts: number }` |
| `goddard.diagnostics` | Consumer / Reset on Export | `{ errorCount: number, lastErrorMod?: string, lastErrorEvent?: string, lastExportPath?: string, ts: number }` |
| `goddard.openFileTabs` | Consumer | `Record<tabId, OpenFileTabMeta>` |
| `goddard.chatView` | Consumer / Producer (on click) | `Record<tabId, { mode: "auto" \| "chat" \| "terminal", updatedAt: number }>` |

## Invariants

1. **Zero `localStorage` Invariant:**
   `mods/goddard-status` contains zero `localStorage` references and persists no local state.
2. **Pure GPUI-Kit & Dynamic Theme Tokens:**
   All visual nodes use `gpui-kit` / `gpui-base` primitives (`View`, `div`, `svg`, `h_flex`, `v_flex`) and derive all colors exclusively from `theme()` tokens without hardcoded hex literals.
3. **Pure Render Invariant:**
   `GoddardStatus.render()` performs zero subprocess executions, zero filesystem I/O, and zero `setShared()` / `run()` / `cx.notify()` mutations. Only explicit user clicks on `#mode-chat` / `#mode-term` update `goddard.chatView` and dispatch `layout.select` / `pane.focus`.
4. **Workspace Isolation:**
   `goddard.services` and `goddard.activeService` entries are gated against the active space folder (normalized across platforms) when present to prevent cross-workspace leakage.
