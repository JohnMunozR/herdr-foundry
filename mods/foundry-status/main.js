import { View, div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { spaces, agents, theme, settings, shared, run, window, keys, layout } from "herdr";
import { createModLogger } from "./diagnostics.js";
import {
  RADIUS_XS,
  resolveEditorialPalette,
  resolveEditorialFonts,
  renderHardwareLed,
} from "./editorial-ui.js";

function normPath(p) {
  return String(p || "").replace(/\\/g, "/").replace(/\/+$/, "");
}

function shortFolder(folder) {
  const norm = normPath(folder);
  if (!norm) return "";
  const parts = norm.split("/").filter(Boolean);
  return parts[parts.length - 1] || norm;
}

function findNode(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = findNode(child, id);
    if (found) return found;
  }
  return null;
}

export default class FoundryStatus extends View {
  init() {
    this.logger = createModLogger("foundry-status");
    this.exportingDiagnostics = false;
  }

  close() {
    try { this.logger?.dispose?.(); } catch {}
  }

  exportDiagnostics(cx) {
    if (this.exportingDiagnostics) return;
    this.exportingDiagnostics = true;
    const diag = shared("foundry.diagnostics");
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

  // Format the actual bound key for app.palette; returns null when unbound.
  paletteBinding() {
    const mac = window()?.platform === "macos";
    const mod = {
      cmd: mac ? "⌘" : "Ctrl+",
      ctrl: mac ? "⌃" : "Ctrl+",
      shift: mac ? "⇧" : "Shift+",
      alt: mac ? "⌥" : "Alt+",
      option: mac ? "⌥" : "Alt+",
    };
    const allKeys = keys() ?? [];
    const b = allKeys.find((k) => k.section === "global" && k.action === "app.palette");
    const parts = b && b.keys.endsWith("--") ? [...b.keys.slice(0, -2).split("-"), "-"] : b?.keys?.split("-");
    return parts ? parts.map((p) => mod[p.toLowerCase()] ?? p.toUpperCase()).join("") : null;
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

    const foundryServices = shared("foundry.services");
    const activeFolder = space?.folder ? normPath(space.folder) : null;
    const servicesRoot = foundryServices?.workspaceRoot ? normPath(foundryServices.workspaceRoot) : null;
    const servicesMatchSpace = !activeFolder || !servicesRoot || servicesRoot === activeFolder;
    const services = servicesMatchSpace && Array.isArray(foundryServices?.services) ? foundryServices.services : [];
    const dirtyCount = services.filter((s) => (Number(s?.workingCount) || 0) > 0 || s?.dirty === true).length;
    const serviceNoun = services.length === 1 ? "service" : "services";
    const servicesTooltip = dirtyCount > 0
      ? `${services.length} ${serviceNoun}, ${dirtyCount} dirty — open Review drawer`
      : `${services.length} ${serviceNoun} — open Review drawer`;

    const activeServiceState = shared("foundry.activeService");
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

    const diag = shared("foundry.diagnostics");
    const diagErrors = Number(diag?.errorCount) || 0;
    const diagTooltip = diagErrors > 0
      ? `${diagErrors} diagnostic ${diagErrors === 1 ? "error" : "errors"} (${diag?.lastErrorMod || "mod"}: ${diag?.lastErrorEvent || "error"}). Click to export JSON report.`
      : "Export Foundry diagnostic JSON report";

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
          ? svg("mods/foundry-status/icons/layers.svg").size(11).flex_none().text_color(p.inkMuted)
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
      .child(svg("mods/foundry-status/icons/branch.svg").size(11.5).flex_none().text_color(p.inkMuted))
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

    return h_flex()
      .id("foundry-status")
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
          .child(paletteItem),
      );
  }
}
