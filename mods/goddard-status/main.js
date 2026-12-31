import { View, div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import {
  spaces, panes, terminals, agents, theme, settings, shared, setShared,
  run, window, keys, layout, layoutOptions,
} from "herdr";
import { createModLogger } from "./diagnostics.js";
import {
  RADIUS_XS,
  RADIUS_SM,
  resolveEditorialPalette,
  resolveEditorialFonts,
  renderHardwareLed,
} from "./editorial-ui.js";
import {
  normPath,
  shortFolder,
  findNode,
  asPlainObject,
  resolveMainStackTarget,
  setTabChatMode,
  resolveTerminalFocusTarget,
  formatKeyBinding,
} from "./status-logic.js";

function safeReadSharedObject(key) {
  try {
    return asPlainObject(shared(key));
  } catch {
    return {};
  }
}

export default class GoddardStatus extends View {
  init() {
    this.logger = createModLogger("goddard-status");
    this.exportingDiagnostics = false;
  }

  close() {
    try { this.logger?.dispose?.(); } catch {}
  }

  exportDiagnostics(cx) {
    if (this.exportingDiagnostics) return;
    this.exportingDiagnostics = true;
    const diag = shared("goddard.diagnostics");
    this.logger?.action("status.exportDiagnostics", {
      unreadErrors: Number(diag?.errorCount) || 0,
      lastErrorMod: diag?.lastErrorMod || null,
    }, cx);
    cx.spawn(async (cx) => {
      try {
        await this.logger?.exportReport({ trigger: "status-bar" });
      } finally {
        this.exportingDiagnostics = false;
        cx.notify();
      }
    });
    cx.notify();
  }

  switchChatMode(targetChild, { activeTabId, currentChild, agent, panesList }, cx) {
    if (!activeTabId || currentChild === targetChild) return false;
    const nextOverrides = setTabChatMode(
      safeReadSharedObject("goddard.chatView"),
      activeTabId,
      targetChild,
    );
    setShared("goddard.chatView", nextOverrides);
    run("layout.select", { stack: "main-stack", child: targetChild });
    if (targetChild === "main-terminal") {
      const focusTarget = resolveTerminalFocusTarget({
        activeTabId,
        agent,
        panes: panesList,
      });
      if (focusTarget) {
        run("pane.focus", focusTarget);
      }
    }
    cx?.notify?.();
    return true;
  }

  // Format the actual bound key for app.palette; returns null when unbound.
  paletteBinding() {
    return formatKeyBinding(keys(), "app.palette", window()?.platform);
  }

  render() {
    const t = theme();
    const p = resolveEditorialPalette(t);
    const fonts = resolveEditorialFonts(settings?.());
    const spaceList = spaces() ?? [];
    const space = spaceList.find((s) => s.active) ?? null;

    const root = layout();
    const panel = findNode(root, "panel");
    const body = findNode(root, "panel-body");
    const filesOpen = Boolean(panel && !panel.hidden && body?.active === "files");

    const goddardServices = shared("goddard.services");
    const activeFolder = space?.folder ? normPath(space.folder) : null;
    const servicesRoot = goddardServices?.workspaceRoot ? normPath(goddardServices.workspaceRoot) : null;
    const servicesMatchSpace = !activeFolder || !servicesRoot || servicesRoot === activeFolder;
    const services = servicesMatchSpace && Array.isArray(goddardServices?.services) ? goddardServices.services : [];
    const dirtyCount = services.filter((s) => (Number(s?.workingCount) || 0) > 0 || s?.dirty === true).length;
    const serviceNoun = services.length === 1 ? "service" : "services";
    const servicesTooltip = dirtyCount > 0
      ? `${services.length} ${serviceNoun}, ${dirtyCount} dirty — open Review drawer`
      : `${services.length} ${serviceNoun} — open Review drawer`;

    const activeServiceState = shared("goddard.activeService");
    const activeServiceMatchesSpace =
      !activeFolder ||
      !activeServiceState?.workspaceRoot ||
      normPath(activeServiceState.workspaceRoot) === activeFolder;
    const activeServiceObj =
      activeServiceMatchesSpace && activeServiceState?.serviceId && activeServiceState.serviceId !== "all"
        ? services.find((s) => s?.id === activeServiceState.serviceId) ?? null
        : null;
    const folderLabel = activeServiceObj?.name || shortFolder(space?.folder);
    const folderTooltip = activeServiceObj?.root || space?.folder || "";

    const agentList = agents() ?? [];
    const blockedCount = agentList.filter((a) => a.status === "blocked").length;
    const workingCount = agentList.filter((a) => a.status === "working").length;
    const agentLedTone = blockedCount > 0 || workingCount > 0 ? "red" : "hollow";
    const agentNoun = agentList.length === 1 ? "agent" : "agents";

    const activeTabObj = space?.tabs?.find((tab) => tab.active) ?? null;
    const allPanes = panes() ?? [];
    const allTerminals = terminals() ?? [];
    const mainStack = findNode(root, "main-stack");
    const chatViewOverrides = safeReadSharedObject("goddard.chatView");
    const openFileTabs = safeReadSharedObject("goddard.openFileTabs");
    let autoSwitchChat = true;
    try {
      const lo = typeof layoutOptions === "function" ? layoutOptions() : null;
      if (lo && (lo.auto_switch_chat === false || lo.auto_switch_chat === "off")) {
        autoSwitchChat = false;
      }
    } catch {}
    const chatStack = resolveMainStackTarget({
      activeTab: activeTabObj,
      panes: allPanes,
      agents: agentList,
      terminals: allTerminals,
      chatViewOverrides,
      openFileEntry: activeTabObj ? openFileTabs[activeTabObj.id] ?? null : null,
      autoSwitchChat,
    });
    const inChat = (mainStack?.active ?? chatStack.target) === "main-chat";
    const currentChild = inChat ? "main-chat" : "main-terminal";
    const toggleChatKey = formatKeyBinding(keys(), "goddard-tabs.toggle_chat", window()?.platform) || "Ctrl+T";

    const diag = shared("goddard.diagnostics");
    const diagErrors = Number(diag?.errorCount) || 0;
    const diagTooltip = diagErrors > 0
      ? `${diagErrors} diagnostic ${diagErrors === 1 ? "error" : "errors"} (${diag?.lastErrorMod || "mod"}: ${diag?.lastErrorEvent || "error"}). Click to export JSON report.`
      : "Export Goddard diagnostic JSON report";

    const paletteKey = this.paletteBinding();

    const sep = () => div().w(1).h(12).flex_none().bg(p.line);

    const item = (id, { active = false, textColor = null, hoverTextColor = null, tooltip = null, onClick = null } = {}) => {
      const baseColor = textColor || (active ? p.inkPrimary : p.inkSecondary);
      const nextHoverText = hoverTextColor || p.inkPrimary;
      return h_flex()
        .id(id)
        .h(20)
        .px(6)
        .gap(5)
        .flex_none()
        .items_center()
        .rounded(RADIUS_XS)
        .when(active, (el) => el.bg(p.surface).border_1().border_color(p.line).font_semibold())
        .font_family(fonts.sans)
        .text_size(11.5)
        .text_color(baseColor)
        .when(Boolean(tooltip), (el) => el.tooltip(tooltip))
        .when(Boolean(onClick), (el) =>
          el
            .cursor_pointer()
            .hover((s) => s.bg(p.recessed).text_color(nextHoverText))
            .on_click(onClick),
        );
    };

    const folderIcon = (color) =>
      v_flex()
        .w(10)
        .h(8.5)
        .flex_none()
        .justify_end()
        .child(div().w(4.5).h(2).rounded_tl(1.5).rounded_tr(1.5).bg(color))
        .child(div().w(10).h(6.5).rounded(1.5).border_1().border_color(color));

    const machineName = space?.machine ?? "This computer";
    const machineItem = item("status-machine", {
      textColor: p.inkPrimary,
      tooltip: space?.machine ? `Remote host: ${space.machine}` : "Local machine",
    })
      .child(div().w(6).h(6).rounded(1.5).flex_none().bg(p.signalRed))
      .child(div().max_w(140).truncate().font_medium().child(machineName));

    const servicesItem = item("status-services", {
      textColor: dirtyCount > 0 ? p.inkPrimary : p.inkSecondary,
      tooltip: servicesTooltip,
      onClick: () => {
        run("layout.select", { stack: "panel-body", child: "changes" });
        run("layout.show", { id: "panel" });
      },
    })
      .child(renderHardwareLed({ tone: dirtyCount > 0 ? "red" : "green", size: 6, palette: p }))
      .child(
        h_flex()
          .items_center()
          .gap(5)
          .child(div().font_family(fonts.mono).text_size(11).child(`${services.length} ${serviceNoun}`))
          .when(dirtyCount > 0, (el) =>
            el.child(
              div()
                .font_family(fonts.mono)
                .text_size(10.5)
                .font_medium()
                .text_color(p.signalRedInk)
                .child(`${dirtyCount} dirty`),
            ),
          ),
      );

    const filesItem = item("status-files", {
      active: filesOpen,
      tooltip: filesOpen ? "Hide Files panel" : "Open Files panel",
      onClick: () => {
        if (filesOpen) {
          run("layout.hide", { id: "panel" });
        } else {
          run("layout.select", { stack: "panel-body", child: "files" });
          run("layout.show", { id: "panel" });
        }
      },
    })
      .child(folderIcon(filesOpen ? p.inkPrimary : p.inkSecondary))
      .child("Files");

    const folderItem = item("status-folder", {
      tooltip: folderTooltip,
    })
      .child(
        activeServiceObj
          ? svg("mods/goddard-status/icons/layers.svg").size(11).flex_none().text_color(p.inkMuted)
          : folderIcon(p.inkMuted),
      )
      .child(div().max_w(160).truncate().font_family(fonts.mono).text_size(11).child(folderLabel));

    const branchItem = item("status-branch", {
      tooltip: space?.branch ? `Branch ${space.branch} — open Git history` : null,
      onClick: () => {
        run("layout.select", { stack: "panel-body", child: "git" });
        run("layout.show", { id: "panel" });
      },
    })
      .child(svg("mods/goddard-status/icons/branch.svg").size(11.5).flex_none().text_color(p.inkMuted))
      .child(div().max_w(160).truncate().font_family(fonts.mono).text_size(11).child(space?.branch || ""));

    const agentsItem = item("status-agents", {
      active: workingCount > 0,
      tooltip: `${agentList.length} ${agentNoun} (${workingCount} working, ${blockedCount} blocked)`,
    })
      .child(renderHardwareLed({ tone: agentLedTone, size: 6, palette: p }))
      .child(div().font_family(fonts.mono).text_size(11).child(`${agentList.length} ${agentNoun}`))
      .when(workingCount > 0, (el) =>
        el.child(div().font_family(fonts.mono).text_size(10.5).text_color(p.signalRedInk).child(`${workingCount} active`)),
      )
      .when(blockedCount > 0, (el) =>
        el.child(div().font_family(fonts.mono).text_size(10.5).font_medium().text_color(p.signalRedInk).child(`${blockedCount} blocked`)),
      );

    const logsItem = item("status-diagnostics", {
      textColor: diagErrors > 0 ? p.signalRedInk : p.inkMuted,
      hoverTextColor: diagErrors > 0 ? p.signalRedInk : p.inkPrimary,
      tooltip: diagTooltip,
      onClick: (_e, cx) => this.exportDiagnostics(cx),
    })
      .when(diagErrors > 0, (el) => el.child(renderHardwareLed({ tone: "red", size: 6, palette: p })))
      .child(
        this.exportingDiagnostics
          ? "Exporting…"
          : diagErrors > 0
            ? `${diagErrors} ${diagErrors === 1 ? "error" : "errors"}`
            : "Logs",
      );

    const paletteItem = item("palette", {
      textColor: p.inkSecondary,
      tooltip: "Open command palette",
      onClick: () => run("app.palette"),
    })
      .child("Palette")
      .when(Boolean(paletteKey), (el) =>
        el.child(
          div()
            .px(4)
            .py(0.5)
            .rounded(RADIUS_XS)
            .bg(p.recessed)
            .border_1()
            .border_color(p.line)
            .font_family(fonts.mono)
            .text_size(9.5)
            .text_color(p.inkMuted)
            .child(paletteKey),
        ),
      );

    const chatModeToggle = chatStack.eligible
      ? h_flex()
          .id("toggle-agent-chat")
          .items_center()
          .p(1)
          .gap(1.5)
          .flex_none()
          .rounded(RADIUS_SM)
          .bg(p.recessed)
          .border_1()
          .border_color(p.line)
          .child(
            h_flex()
              .id("mode-chat")
              .h(18)
              .px(6)
              .gap(4)
              .items_center()
              .rounded(RADIUS_XS)
              .font_family(fonts.sans)
              .text_size(11)
              .cursor_pointer()
              .tooltip(`Switch to Agent Chat view (${toggleChatKey})`)
              .when(inChat, (b) => b.bg(p.surface).border_1().border_color(p.line).font_semibold().text_color(p.inkPrimary))
              .when(!inChat, (b) => b.font_medium().text_color(p.inkSecondary).hover((s) => s.text_color(p.inkPrimary)))
              .on_click((_e, cx) =>
                this.switchChatMode(
                  "main-chat",
                  { activeTabId: activeTabObj?.id, currentChild, agent: chatStack.agent, panesList: allPanes },
                  cx,
                ),
              )
              .child(svg("mods/goddard-status/icons/chat.svg").size(11).flex_none().text_color(inChat ? p.signalRed : p.inkMuted))
              .child("Chat"),
          )
          .child(
            h_flex()
              .id("mode-term")
              .h(18)
              .px(6)
              .gap(4)
              .items_center()
              .rounded(RADIUS_XS)
              .font_family(fonts.sans)
              .text_size(11)
              .cursor_pointer()
              .tooltip(`Switch to raw terminal (${toggleChatKey})`)
              .when(!inChat, (b) => b.bg(p.surface).border_1().border_color(p.line).font_semibold().text_color(p.inkPrimary))
              .when(inChat, (b) => b.font_medium().text_color(p.inkSecondary).hover((s) => s.text_color(p.inkPrimary)))
              .on_click((_e, cx) =>
                this.switchChatMode(
                  "main-terminal",
                  { activeTabId: activeTabObj?.id, currentChild, agent: chatStack.agent, panesList: allPanes },
                  cx,
                ),
              )
              .child(svg("mods/goddard-status/icons/terminal.svg").size(11).flex_none().text_color(!inChat ? p.signalRed : p.inkMuted))
              .child("Term"),
          )
      : null;

    return h_flex()
      .id("goddard-status")
      .size_full()
      .w_full()
      .h(28)
      .px(10)
      .gap(6)
      .items_center()
      .overflow_hidden()
      .bg(p.canvas)
      .border_t(1)
      .border_color(p.line)
      .font_family(fonts.sans)
      .text_size(11.5)
      .text_color(p.inkSecondary)
      .child(machineItem)
      .when(services.length > 0, (el) => el.child(sep()).child(servicesItem))
      .child(sep())
      .child(filesItem)
      .child(
        h_flex()
          .ml_auto()
          .flex_none()
          .items_center()
          .gap(6)
          .when(Boolean(folderLabel), (el) => el.child(folderItem).child(sep()))
          .when(Boolean(space?.branch), (el) => el.child(branchItem).child(sep()))
          .child(agentsItem)
          .child(sep())
          .child(logsItem)
          .child(sep())
          .child(paletteItem)
          .when(Boolean(chatModeToggle), (el) => el.child(sep()).child(chatModeToggle)),
      );
  }
}
