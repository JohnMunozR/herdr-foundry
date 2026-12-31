// Goddard Modals — unified Warp-styled modal, popup, menu, picker, and toast suite
// replacing Herdr's shipped confirm, prompt, toast, menu, new-menu, and picker overlays.

import { View, div, svg, image } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, TextareaState, Textarea, ScrollHandle } from "gpui-base";
import {
  spaces,
  panes,
  terminals,
  agents,
  knownAgents,
  run,
  exec,
  hc,
  openOverlay,
  closeOverlay,
  props,
  keys,
  theme,
  settings,
  window,
  shared,
  setShared,
  checking,
  appHome,
} from "herdr";
import * as fs from "fs/promises";
import {
  mergeProps,
  detectModalRole,
  buildLockFreeGitArgs,
  parseGitCheckoutType,
  resolveSpacePlace,
  resolveToastAccentToken,
  resolveToastIconName,
  parseMachineLoginToast,
  resolveToastOpenFolderAction,
  buildOpenFolderExecSpec,
  isDestructiveConfirm,
  resolvePromptEyebrow,
  buildCloseSpaceConfirmDetail,
  buildTerminalMenuItems,
  buildSpaceMenuItems,
  buildNewMenuItems,
  spaceAvatar,
  resolveSpaceColorToken,
  buildPickerSections,
  filterPickerItems,
  flattenPickerRows,
  computePopupHeight,
  stepSelectableIndex,
  LAYOUT_SETTINGS_KEY,
  CHAT_FONT_SIZES,
  DEFAULT_SEND_ACTIONS,
  normalizeLayoutSettings,
  upsertSendAction,
  deleteSendAction,
  parseInstalledFontFamilies,
  filterFontFamilies,
  formatChatFontPillLabel,
} from "./modals-logic.js";

const ICON_DIR = "mods/goddard-modals/icons";
const KNOWN_AGENTS_KEY = "goddard-modals.agents";

function iconPath(name) {
  return `${ICON_DIR}/${name}.svg`;
}

function readSharedObject(key) {
  try {
    const val = shared(key);
    return val && typeof val === "object" && !Array.isArray(val) ? val : {};
  } catch {
    return {};
  }
}

import {
  RADIUS_XS,
  RADIUS_SM,
  RADIUS_MD,
  resolveEditorialPalette,
  resolveEditorialFonts,
  formatSectionLabel,
  renderHardwareLed,
} from "./editorial-ui.js";

function renderKbdChip(t, label) {
  const p = resolveEditorialPalette(t);
  const { mono } = resolveEditorialFonts(settings?.());
  return h_flex()
    .h(18)
    .px(5)
    .flex_none()
    .items_center()
    .justify_center()
    .rounded(RADIUS_XS)
    .bg(p.recessed)
    .border_1()
    .border_color(p.line)
    .font_family(mono)
    .text_size(9.5)
    .font_medium()
    .text_color(p.inkMuted)
    .child(label);
}

function renderEyebrow(t, label) {
  const p = resolveEditorialPalette(t);
  const { sans } = resolveEditorialFonts(settings?.());
  return div()
    .font_family(sans)
    .text_size(11.5)
    .font_medium()
    .text_color(p.inkMuted)
    .child(formatSectionLabel(label));
}

function renderDivider(t, mx = 0, my = 3) {
  const p = resolveEditorialPalette(t);
  return div().mx(mx).my(my).h(1).flex_none().bg(p.line);
}

function renderLeftIndicator(color) {
  return div()
    .absolute()
    .left(0)
    .top(3)
    .bottom(3)
    .w(2)
    .bg(color);
}

function renderFooterHint(t, key, label) {
  const p = resolveEditorialPalette(t);
  return h_flex()
    .gap(5)
    .flex_none()
    .items_center()
    .child(renderKbdChip(t, key))
    .child(div().text_size(11).text_color(p.inkMuted).child(label));
}

function renderPrimaryButton(t, { id, label, kbd, destructive = false, confirmGreen = false, onClick }) {
  const p = resolveEditorialPalette(t);
  const { sans, mono } = resolveEditorialFonts(settings?.());
  const fill = destructive ? p.signalRed : confirmGreen ? p.instrumentGreen : p.signalRed;
  const fg = p.accentForeground;
  return h_flex()
    .id(id)
    .h(28)
    .px(12)
    .gap(6)
    .flex_none()
    .items_center()
    .justify_center()
    .rounded(RADIUS_SM)
    .bg(fill)
    .border_1()
    .border_color(fill)
    .font_family(sans)
    .text_color(fg)
    .font_semibold()
    .text_size(12)
    .cursor_pointer()
    .hover((s) => s.opacity(0.92))
    .on_click(onClick)
    .child(label)
    .when(Boolean(kbd), (el) =>
      el.child(
        h_flex()
          .h(16)
          .px(4)
          .flex_none()
          .items_center()
          .justify_center()
          .rounded(RADIUS_XS)
          .border_1()
          .border_color(fg)
          .opacity(0.85)
          .font_family(mono)
          .text_size(9.5)
          .text_color(fg)
          .child(kbd),
      ),
    );
}

function renderSecondaryButton(t, { id, label, kbd, onClick }) {
  const p = resolveEditorialPalette(t);
  const { sans } = resolveEditorialFonts(settings?.());
  return h_flex()
    .id(id)
    .h(28)
    .px(11)
    .gap(6)
    .flex_none()
    .items_center()
    .justify_center()
    .rounded(RADIUS_SM)
    .bg(p.surface)
    .border_1()
    .border_color(p.lineStrong)
    .font_family(sans)
    .text_color(p.inkPrimary)
    .font_medium()
    .text_size(12)
    .cursor_pointer()
    .hover((s) => s.border_color(p.lineInk))
    .on_click(onClick)
    .child(label)
    .when(Boolean(kbd), (el) => el.child(renderKbdChip(t, kbd)));
}

export default class GoddardModals extends View {
  init(initialProps, cx) {
    this.initialProps =
      initialProps && typeof initialProps === "object" ? initialProps : null;
    this.isCheckMode = Boolean(checking());
    this.handle = cx.focus_handle();

    // Timers and handles cleaned up in close()
    this.focusTimer = null;
    this.toastTimer = null;
    this.deferredInitTimer = null;
    this.confirmScroll = null;
    this.newMenuScroll = null;
    this.pickerScroll = null;

    // Shared role state
    this.closed = false;
    this.initializedRole = null;
    this.menuAt = 0;
    this.gitCheckout = null;
    this.toastCopied = false;

    // Prompt state
    this.promptText = "";
    this.promptInput = null;
    this.promptFocused = true;

    // New-menu state
    this.knownAgentsList = [];
    this.knownAgentsFailed = false;
    this.newMenuAt = -1;

    // Picker state
    this.pickerFilter = "";
    this.pickerInput = null;
    this.pickerFocused = true;
    this.pickerAt = null;
    this.showEarlier = false;
    this.remoteMachines = [];

    // Layout settings state
    this.fontFilter = "";
    this.fontSearchInput = null;
    this.fontScroll = null;
    this.fontTarget = "chat"; // "chat" | "ui"
    this.installedFonts = [];
    this.fontsLoading = false;
    this.settingsTab = "fonts"; // "fonts" | "actions"
    this.actionsScroll = null;
    this.editingActionId = null; // null | "__new__" | <actionId>
    this.actionNameInput = null;
    this.actionPromptInput = null;
    this.actionNameText = "";
    this.actionPromptText = "";

    const p = this.currentProps();
    const role = detectModalRole(p);
    this.initForRole(role, p, cx);
  }

  currentProps() {
    return mergeProps(props() ?? {}, this.initialProps);
  }

  dismissOverlay(p) {
    this.closed = true;
    const target = p ?? this.currentProps();
    if (this.toastTimer) {
      try {
        this.toastTimer.cancel?.();
      } catch {}
      this.toastTimer = null;
    }
    if (target?.overlay != null) {
      closeOverlay(target.overlay);
    }
  }

  initForRole(role, p, cx) {
    this.initializedRole = role;

    if (role === "confirm") {
      this.confirmScroll = ScrollHandle.new();
      if (!this.isCheckMode) this.handle.focus();
      return;
    }

    if (role === "prompt") {
      this.ensurePromptInput(p);
      if (!this.isCheckMode) {
        this.promptInput.focus();
        this.focusTimer = cx.timer.after(180, () => {
          this.focusTimer = null;
          try {
            this.promptInput?.focus?.();
          } catch {}
        });
      }
      return;
    }

    if (role === "toast") {
      if (
        !this.isCheckMode &&
        typeof p.timeout === "number" &&
        p.timeout > 0
      ) {
        this.toastTimer = cx.timer.after(p.timeout, () => {
          this.toastTimer = null;
          this.dismissOverlay(this.currentProps());
        });
      }
      return;
    }

    if (role === "terminal-menu") {
      this.menuAt = 0;
      if (!this.isCheckMode) this.handle.focus();
      return;
    }

    if (role === "space-menu") {
      this.menuAt = 0;
      if (!this.isCheckMode) this.handle.focus();
      const targetId = p.target?.id ?? p.spaceId;
      const space = spaces().find((s) => s.id === targetId);
      const folder = space ? resolveSpacePlace(space, panes()) : "";
      if (folder && !this.isCheckMode) {
        cx.spawn(async (spawnCx) => {
          try {
            const top = await exec(
              "git",
              buildLockFreeGitArgs(["rev-parse", "--show-toplevel"]),
              { cwd: folder, on: space.machine },
            );
            const common = await exec(
              "git",
              buildLockFreeGitArgs([
                "rev-parse",
                "--path-format=absolute",
                "--git-common-dir",
              ]),
              { cwd: folder, on: space.machine },
            );
            if (top.code === 0 && common.code === 0) {
              this.gitCheckout = parseGitCheckoutType(top.stdout, common.stdout);
            } else {
              this.gitCheckout = null;
            }
          } catch {
            this.gitCheckout = null;
          }
          spawnCx.notify();
        });
      }
      return;
    }

    if (role === "new-menu") {
      this.newMenuScroll = ScrollHandle.new();
      if (!this.isCheckMode) this.handle.focus();
      const activeSpace = spaces().find((s) => s.active) || null;
      const machine = activeSpace?.machine;
      const cacheKey = machine ?? "";
      const cached = readSharedObject(KNOWN_AGENTS_KEY);
      this.knownAgentsList = Array.isArray(cached[cacheKey])
        ? cached[cacheKey]
        : [];
      if (!this.isCheckMode) {
        cx.spawn(async (spawnCx) => {
          try {
            const found = await knownAgents({ on: machine });
            this.knownAgentsList = Array.isArray(found) ? found : [];
            this.knownAgentsFailed = false;
            setShared(KNOWN_AGENTS_KEY, {
              ...readSharedObject(KNOWN_AGENTS_KEY),
              [cacheKey]: this.knownAgentsList,
            });
          } catch {
            this.knownAgentsFailed = true;
          }
          spawnCx.notify();
        });
      }
      return;
    }

    if (role === "layout-settings") {
      this.settingsTab = p?.tab === "actions" ? "actions" : "fonts";
      this.fontScroll = ScrollHandle.new();
      this.actionsScroll = ScrollHandle.new();
      if (!this.fontSearchInput) {
        this.fontSearchInput = InputState.new({ placeholder: "Search installed fonts…" });
        this.fontSearchInput.on("change", (_e, changeCx) => {
          this.fontFilter = this.fontSearchInput?.value?.() ?? "";
          changeCx.notify();
        });
      }
      if (!this.actionNameInput) {
        this.actionNameInput = InputState.new({ placeholder: "Action name (e.g. Plan, Implement, Review)" });
        this.actionNameInput.on("change", (_e, changeCx) => {
          this.actionNameText = this.actionNameInput?.value?.() ?? "";
          changeCx.notify();
        });
      }
      if (!this.actionPromptInput) {
        this.actionPromptInput = TextareaState.new({
          placeholder: "Preconfigured prompt sent to the agent (use {{input}} to place user text, or it appends automatically)…",
          rows: 4,
        });
        this.actionPromptInput.on("change", (_e, changeCx) => {
          this.actionPromptText = this.actionPromptInput?.value?.() ?? "";
          changeCx.notify();
        });
      }
      if (!this.isCheckMode) {
        this.loadPersistedLayoutSettings(cx);
        if (this.settingsTab === "fonts") {
          this.fontSearchInput.focus();
        }
        this.loadInstalledFonts(cx);
      }
      return;
    }

    // Default: "picker"
    this.ensurePickerInput();
    this.pickerScroll = ScrollHandle.new();
    if (!this.isCheckMode) {
      this.pickerInput.focus();
      this.focusTimer = cx.timer.after(180, () => {
        this.focusTimer = null;
        try {
          this.pickerInput?.focus?.();
        } catch {}
      });
      cx.spawn(async (spawnCx) => {
        try {
          const res = await hc(["machine", "ls", "--json"]);
          if (res.code === 0) {
            const parsed = JSON.parse(res.stdout);
            this.remoteMachines = (parsed?.machines ?? [])
              .filter((m) => m && m.state === "connected" && !m.temporary)
              .map((m) => m.name)
              .filter(Boolean);
          }
        } catch {}
        spawnCx.notify();
      });
    }
  }

  ensurePromptInput(p) {
    if (this.promptInput) return;
    this.promptText = typeof p?.value === "string" ? p.value : "";
    this.promptInput = InputState.new({
      value: this.promptText,
      placeholder: typeof p?.placeholder === "string" ? p.placeholder : "",
    });
    if (this.promptText.length > 0) {
      this.promptInput.set_selected_range({
        start: 0,
        end: this.promptText.length,
      });
    }
    this.promptInput.on("change", (_e, changeCx) => {
      this.promptText = this.promptInput.value();
      changeCx.notify();
    });
    this.promptInput.on("submit", () => {
      this.submitPrompt(this.currentProps());
    });
    this.promptInput.on("focus", (_e, focusCx) => {
      this.promptFocused = true;
      focusCx.notify();
    });
    this.promptInput.on("blur", (_e, blurCx) => {
      this.promptFocused = false;
      blurCx.notify();
    });
  }

  ensurePickerInput() {
    if (this.pickerInput) return;
    this.pickerInput = InputState.new({
      placeholder: "Go to a tab, space, agent, or action…",
    });
    this.pickerInput.on("change", (_e, changeCx) => {
      this.pickerFilter = this.pickerInput.value();
      const rows = this.buildCurrentPickerRows();
      const firstCtx = rows.findIndex((r) => r.kind === "ctx");
      const firstAny = rows.findIndex((r) => r.selectable);
      this.pickerAt = this.pickerFilter
        ? (firstCtx >= 0 ? firstCtx : firstAny)
        : firstAny;
      changeCx.notify();
    });
    this.pickerInput.on("submit", (_e, submitCx) => {
      const rows = this.buildCurrentPickerRows();
      const sel = rows[this.pickerAt];
      this.choosePickerRow(sel, submitCx);
    });
    this.pickerInput.on("focus", (_e, focusCx) => {
      this.pickerFocused = true;
      focusCx.notify();
    });
    this.pickerInput.on("blur", (_e, blurCx) => {
      this.pickerFocused = false;
      blurCx.notify();
    });
  }

  close() {
    for (const timerKey of ["focusTimer", "toastTimer", "deferredInitTimer"]) {
      try {
        this[timerKey]?.cancel?.();
      } catch {}
      this[timerKey] = null;
    }
    for (const scrollKey of ["confirmScroll", "newMenuScroll", "pickerScroll"]) {
      try {
        this[scrollKey]?.release?.();
      } catch {}
      this[scrollKey] = null;
    }
  }

  // ---------------------------------------------------------------------------
  // Role: confirm
  // ---------------------------------------------------------------------------
  submitConfirm(p) {
    if (this.closed) return;
    this.dismissOverlay(p);
    if (p?.command?.name) {
      run(p.command.name, p.command.args ?? {});
    }
  }

  renderConfirm(t, p) {
    const destructive = isDestructiveConfirm(p);
    const accentColor = destructive ? t.blocked : t.accent;
    const title = p.title ?? "Are you sure?";
    const detail = p.detail ?? "";
    const confirmLabel = p.confirmLabel ?? "Confirm";
    const cancelLabel = p.cancelLabel ?? "Cancel";
    if (!this.confirmScroll) this.confirmScroll = ScrollHandle.new();

    return v_flex()
      .id("cm-confirm")
      .track_focus(this.handle)
      .on_key_down((e, keyCx) => {
        if (e.key === "enter" || e.key === "Enter") {
          this.submitConfirm(this.currentProps());
        } else if (e.key === "escape" || e.key === "Escape") {
          this.dismissOverlay(this.currentProps());
        } else {
          return;
        }
        keyCx.stop_propagation();
      })
      .size_full()
      .min_h(0)
      .p(0)
      .gap(0)
      .rounded(RADIUS_MD)
      .border_1()
      .border_color(resolveEditorialPalette(t).lineStrong)
      .shadow_lg()
      .overflow_hidden()
      .bg(resolveEditorialPalette(t).surface)
      .font_family(resolveEditorialFonts(settings?.()).sans)
      .text_color(resolveEditorialPalette(t).inkPrimary)
      .child(
        h_flex()
          .h(32)
          .px(12)
          .gap(6)
          .flex_none()
          .items_center()
          .justify_between()
          .bg(resolveEditorialPalette(t).canvas)
          .border_b(1)
          .border_color(resolveEditorialPalette(t).line)
          .child(
            h_flex()
              .gap(7)
              .items_center()
              .child(renderHardwareLed({ tone: destructive ? "red" : "green", size: 7, t }))
              .child(renderEyebrow(t, "Confirm")),
          )
          .child(
            div()
              .id("cm-confirm-esc")
              .cursor_pointer()
              .on_click(() => this.dismissOverlay(p))
              .child(renderKbdChip(t, "Esc")),
          ),
      )
      .child(
        v_flex()
          .flex_1()
          .min_h(0)
          .bg(resolveEditorialPalette(t).surface)
          .px(14)
          .py(12)
          .gap(5)
          .child(
            div()
              .flex_none()
              .text_size(13.5)
              .font_semibold()
              .text_color(resolveEditorialPalette(t).inkPrimary)
              .child(title),
          )
          .when(Boolean(detail), (el) =>
            el.child(
              v_flex()
                .flex_1()
                .min_h(0)
                .overflow_y_scrollbar()
                .track_scroll(this.confirmScroll)
                .text_size(12.5)
                .text_color(resolveEditorialPalette(t).inkSecondary)
                .child(detail),
            ),
          ),
      )
      .child(
        h_flex()
          .h(42)
          .px(12)
          .gap(8)
          .flex_none()
          .items_center()
          .justify_end()
          .bg(resolveEditorialPalette(t).canvas)
          .border_t(1)
          .border_color(resolveEditorialPalette(t).line)
          .child(
            renderSecondaryButton(t, {
              id: "cm-confirm-cancel",
              label: cancelLabel,
              onClick: () => this.dismissOverlay(p),
            }),
          )
          .child(
            renderPrimaryButton(t, {
              id: "cm-confirm-ok",
              label: confirmLabel,
              kbd: "↵",
              destructive,
              confirmGreen: !destructive,
              onClick: () => this.submitConfirm(p),
            }),
          ),
      );
  }

  // ---------------------------------------------------------------------------
  // Role: prompt
  // ---------------------------------------------------------------------------
  submitPrompt(p) {
    if (this.closed) return;
    const field = typeof p?.field === "string" && p.field ? p.field : "name";
    const val = String(this.promptText ?? "").trim();
    this.dismissOverlay(p);
    if (p?.command?.name) {
      run(p.command.name, { ...(p.command.args ?? {}), [field]: val });
    }
  }

  renderPrompt(t, p) {
    this.ensurePromptInput(p);
    const eyebrow = resolvePromptEyebrow(p);
    const title = (p.title ?? "Enter value").replace(/^./, (c) =>
      c.toUpperCase(),
    );
    const confirmLabel = p.confirmLabel ?? "Save";
    const cancelLabel = p.cancelLabel ?? "Cancel";

    const pal = resolveEditorialPalette(t);
    const fonts = resolveEditorialFonts(settings?.());
    return v_flex()
      .id("cm-prompt")
      .track_focus(this.handle)
      .on_key_down((e, keyCx) => {
        if (e.key === "escape" || e.key === "Escape") {
          this.dismissOverlay(this.currentProps());
          keyCx.stop_propagation();
        }
      })
      .size_full()
      .min_h(0)
      .p(0)
      .gap(0)
      .rounded(RADIUS_MD)
      .border_1()
      .border_color(pal.lineStrong)
      .shadow_lg()
      .overflow_hidden()
      .bg(pal.surface)
      .font_family(fonts.sans)
      .text_color(pal.inkPrimary)
      .child(
        h_flex()
          .h(32)
          .px(12)
          .gap(6)
          .flex_none()
          .items_center()
          .justify_between()
          .bg(pal.canvas)
          .border_b(1)
          .border_color(pal.line)
          .child(
            h_flex()
              .gap(6)
              .items_center()
              .child(
                svg(iconPath("rename"))
                  .size(13)
                  .flex_none()
                  .text_color(pal.inkSecondary),
              )
              .child(renderEyebrow(t, eyebrow)),
          )
          .child(
            div()
              .id("cm-prompt-esc")
              .cursor_pointer()
              .on_click(() => this.dismissOverlay(p))
              .child(renderKbdChip(t, "Esc")),
          ),
      )
      .child(
        v_flex()
          .flex_1()
          .min_h(0)
          .bg(pal.surface)
          .px(14)
          .py(10)
          .gap(6)
          .child(
            div()
              .text_size(13)
              .font_semibold()
              .text_color(pal.inkPrimary)
              .child(title),
          )
          .child(
            Input.new(this.promptInput)
              .h(32)
              .px(8)
              .rounded(RADIUS_SM)
              .bg(pal.surface)
              .border_1()
              .border_color(this.promptFocused ? pal.lineInk : pal.lineStrong)
              .text_size(12.5)
              .text_color(pal.inkPrimary),
          )
          .when(Boolean(p.hint), (el) =>
            el.child(div().text_size(11.5).text_color(pal.inkSecondary).child(p.hint)),
          ),
      )
      .child(
        h_flex()
          .h(42)
          .px(12)
          .gap(8)
          .flex_none()
          .items_center()
          .justify_end()
          .bg(pal.canvas)
          .border_t(1)
          .border_color(pal.line)
          .child(
            renderSecondaryButton(t, {
              id: "cm-prompt-cancel",
              label: cancelLabel,
              onClick: () => this.dismissOverlay(p),
            }),
          )
          .child(
            renderPrimaryButton(t, {
              id: "cm-prompt-save",
              label: confirmLabel,
              kbd: "↵",
              onClick: () => this.submitPrompt(p),
            }),
          ),
      );
  }

  // ---------------------------------------------------------------------------
  // Role: toast
  // ---------------------------------------------------------------------------
  renderToast(t, p) {
    const pal = resolveEditorialPalette(t);
    const fonts = resolveEditorialFonts(settings?.());
    const accentToken = resolveToastAccentToken(p.level);
    const ledTone = accentToken === "done"
      ? "green"
      : (accentToken === "blocked" || accentToken === "working")
        ? "red"
        : "hollow";
    const login = parseMachineLoginToast(p.body);
    const folderAction = resolveToastOpenFolderAction(p);
    const hasAction = Boolean(folderAction || p.action?.name);
    const actionLabel = folderAction?.label || p.action?.args?.label || p.action?.label || "Open";
    const fitHeight = Boolean(p.fitHeight);

    const textBlock = (value) =>
      fitHeight
        ? div().child(value)
        : div()
            .truncate()
            .child(typeof value === "string" ? value.split("\n", 1)[0] : value);

    const runActionAndDismiss = (clickCx) => {
      if (folderAction) {
        const spec = buildOpenFolderExecSpec(folderAction.path, window()?.platform ?? "linux");
        if (spec && !this.isCheckMode) {
          try {
            const proc = exec(spec.command, spec.args, { timeout: 10000 });
            proc?.catch?.(() => {});
          } catch {}
        }
        if (clickCx?.timer?.after) {
          clickCx.timer.after(120, () => this.dismissOverlay(p));
          return;
        }
        this.dismissOverlay(p);
        return;
      }
      if (p.action?.name) {
        run(p.action.name, p.action.args ?? {});
      }
      this.dismissOverlay(p);
    };

    return h_flex()
      .id("cm-toast")
      .when(fitHeight, (el) => el.w_full().min_h(52).flex_none())
      .when(!fitHeight, (el) => el.size_full())
      .px(12)
      .py(9)
      .gap(10)
      .items_center()
      .rounded(RADIUS_SM)
      .overflow_hidden()
      .bg(pal.screenBg)
      .border_1()
      .border_color(pal.lineStrong)
      .shadow_lg()
      .font_family(fonts.sans)
      .text_color(pal.screenFg)
      .cursor_pointer()
      .on_click((_e, clickCx) => runActionAndDismiss(clickCx))
      .child(
        p.icon
          ? image(p.icon).w(15).h(15).flex_none()
          : renderHardwareLed({ tone: ledTone, size: 8, palette: pal }),
      )
      .child(
        v_flex()
          .flex_1()
          .min_w(0)
          .gap(2)
          .overflow_hidden()
          .child(
            textBlock(
              login ? `${login.machine} needs a login: run` : p.title ?? "",
            )
              .text_size(12.5)
              .font_medium()
              .text_color(pal.screenFg),
          )
          .when(!login && Boolean(p.body), (el) =>
            el.child(
              textBlock(p.body)
                .tooltip(String(p.body))
                .text_size(11.5)
                .text_color(pal.screenFg)
                .opacity(0.76),
            ),
          )
          .when(Boolean(login), (el) =>
            el.child(
              h_flex()
                .gap(6)
                .items_center()
                .child(
                  div()
                    .flex_1()
                    .min_w(0)
                    .truncate()
                    .tooltip(login.command)
                    .font_family(fonts.mono)
                    .text_size(11)
                    .text_color(pal.screenFg)
                    .opacity(0.8)
                    .child(login.command),
                )
                .child(
                  h_flex()
                    .id("cm-toast-copy")
                    .h(20)
                    .px(6)
                    .flex_none()
                    .items_center()
                    .rounded(RADIUS_XS)
                    .border_1()
                    .border_color(pal.lineStrong)
                    .text_size(10.5)
                    .text_color(pal.screenFg)
                    .cursor_pointer()
                    .on_click((_e, clickCx) => {
                      clickCx.stop_propagation();
                      clickCx.write_to_clipboard(login.command);
                      this.toastCopied = true;
                      clickCx.notify();
                    })
                    .child(this.toastCopied ? "Copied" : "Copy"),
                ),
            ),
          ),
      )
      .when(hasAction, (el) =>
        el.child(
          h_flex()
            .id("cm-toast-action")
            .h(24)
            .px(8)
            .flex_none()
            .items_center()
            .rounded(RADIUS_XS)
            .border_1()
            .border_color(pal.lineStrong)
            .text_size(11)
            .font_medium()
            .text_color(pal.screenFg)
            .when(Boolean(folderAction?.path), (btn) => btn.tooltip(folderAction.path))
            .cursor_pointer()
            .hover((s) => s.opacity(0.85))
            .on_click((_e, clickCx) => {
              clickCx.stop_propagation();
              runActionAndDismiss(clickCx);
            })
            .child(actionLabel),
        ),
      )
      .child(
        h_flex()
          .id("cm-toast-close")
          .size(20)
          .flex_none()
          .items_center()
          .justify_center()
          .rounded(RADIUS_XS)
          .text_color(pal.screenFg)
          .opacity(0.7)
          .cursor_pointer()
          .hover((s) => s.opacity(1))
          .on_click((_e, clickCx) => {
            clickCx.stop_propagation();
            this.dismissOverlay(p);
          })
          .child(svg(iconPath("x")).size(12)),
      );
  }

  // ---------------------------------------------------------------------------
  // Role: terminal-menu & space-menu
  // ---------------------------------------------------------------------------
  executeTerminalMenuItem(entry, p) {
    if (!entry) return;
    this.dismissOverlay(p);
    if (entry.action === "prompt-rename") {
      openOverlay({
        mod: "goddard-modals",
        kind: "dialog",
        frame: "none",
        width: 380,
        height: 164,
        props: {
          role: "prompt",
          title: "Rename pane",
          value: entry.currentName ?? "",
          command: { name: "pane.rename", args: entry.args },
        },
      });
      return;
    }
    run(entry.command, entry.args ?? {});
  }

  executeSpaceMenuItem(entry, p) {
    if (!entry) return;
    this.dismissOverlay(p);
    if (entry.action === "prompt-rename") {
      openOverlay({
        mod: "goddard-modals",
        kind: "dialog",
        frame: "none",
        width: 380,
        height: 164,
        props: {
          role: "prompt",
          title: "Rename space",
          value: entry.currentName ?? "",
          command: { name: "space.rename", args: entry.args },
        },
      });
      return;
    }
    if (entry.action === "worktree") {
      openOverlay({
        mod: "worktree",
        kind: "dialog",
        ...(entry.args?.action === "open"
          ? { width: 560, height: 480 }
          : { width: 440, height: 260 }),
        props: entry.args,
      });
      return;
    }
    if (entry.action === "confirm-close") {
      openOverlay({
        mod: "goddard-modals",
        kind: "dialog",
        frame: "none",
        width: 380,
        height: 158,
        props: {
          role: "confirm",
          title: "Close space?",
          detail: buildCloseSpaceConfirmDetail(
            entry.spaceName,
            entry.tabCount,
            entry.terminalCount,
          ),
          destructive: true,
          confirmLabel: "Close space",
          command: { name: "space.close", args: entry.args },
        },
      });
      return;
    }
    run(entry.command, entry.args ?? {});
  }

  renderContextMenu(t, { id, eyebrow, list, onChoose, p, frameless = true }) {
    const pal = resolveEditorialPalette(t);
    const fonts = resolveEditorialFonts(settings?.());
    const applyChrome = (el) =>
      frameless
        ? el
            .rounded(RADIUS_MD)
            .border_1()
            .border_color(pal.lineStrong)
            .shadow_lg()
            .overflow_hidden()
        : el;

    if (list.length === 0) {
      return applyChrome(
        v_flex()
          .id(id)
          .w_full()
          .p(0)
          .gap(0)
          .bg(pal.surface)
          .font_family(fonts.sans)
          .text_size(12)
          .text_color(pal.inkMuted)
          .child(
            h_flex()
              .h(26)
              .px(10)
              .flex_none()
              .items_center()
              .bg(pal.canvas)
              .border_b(1)
              .border_color(pal.line)
              .child(renderEyebrow(t, eyebrow)),
          )
          .child(div().px(10).py(8).child("No actions available")),
      );
    }
    if (this.menuAt < 0 || this.menuAt >= list.length) {
      this.menuAt = 0;
    }

    return applyChrome(
      v_flex()
        .id(id)
        .track_focus(this.handle)
        .w_full()
        .min_h(0)
        .p(0)
        .gap(0)
        .bg(pal.surface)
        .font_family(fonts.sans)
        .text_color(pal.inkPrimary)
        .on_key_down((e, keyCx) => {
          if (e.key === "down" || e.key === "ArrowDown") {
            this.menuAt = stepSelectableIndex(list, this.menuAt, 1);
          } else if (e.key === "up" || e.key === "ArrowUp") {
            this.menuAt = stepSelectableIndex(list, this.menuAt, -1);
          } else if (e.key === "enter" || e.key === "Enter") {
            onChoose(list[this.menuAt]);
            keyCx.stop_propagation();
            return;
          } else if (e.key === "escape" || e.key === "Escape") {
            this.dismissOverlay(p);
            keyCx.stop_propagation();
            return;
          } else {
            return;
          }
          keyCx.stop_propagation();
          keyCx.notify();
        })
        .child(
          h_flex()
            .h(26)
            .px(10)
            .flex_none()
            .items_center()
            .justify_between()
            .bg(pal.canvas)
            .border_b(1)
            .border_color(pal.line)
            .child(renderEyebrow(t, eyebrow)),
        )
        .child(
          v_flex()
            .p(4)
            .gap(1)
            .children(
              list.map((entry, idx) => {
                const selected = idx === this.menuAt;
                return v_flex()
                  .when(idx > 0 && entry.dividerBefore, (el) =>
                    el.child(renderDivider(t, 4, 3)),
                  )
                  .child(
                    h_flex()
                      .id(`${id}-${entry.id}`)
                      .relative()
                      .h(28)
                      .px(8)
                      .gap(8)
                      .rounded(RADIUS_XS)
                      .items_center()
                      .justify_between()
                      .text_size(12)
                      .cursor_pointer()
                      .text_color(entry.destructive ? pal.signalRedInk : pal.inkPrimary)
                      .when(selected, (el) =>
                        el
                          .bg(pal.recessed)
                          .child(renderLeftIndicator(pal.signalRed)),
                      )
                      .hover((s) => s.bg(pal.recessed))
                      .on_hover((on, hoverCx) => {
                        if (on && this.menuAt !== idx) {
                          this.menuAt = idx;
                          hoverCx.notify();
                        }
                      })
                      .on_click(() => onChoose(entry))
                      .child(
                        svg(iconPath(entry.icon))
                          .size(13)
                          .flex_none()
                          .text_color(entry.destructive ? pal.signalRedInk : pal.inkSecondary),
                      )
                      .child(div().flex_1().min_w(0).truncate().child(entry.label))
                      .when(Boolean(entry.shortcut), (el) =>
                        el.child(renderKbdChip(t, entry.shortcut)),
                      ),
                  );
              }),
            ),
        ),
    );
  }

  renderTerminalMenu(t, p) {
    const platform = window()?.platform ?? "linux";
    const list = buildTerminalMenuItems({
      target: p.target,
      panesList: panes(),
      terminalsList: terminals(),
      keysList: keys(),
      platform,
    });
    return this.renderContextMenu(t, {
      id: "cm-terminal-menu",
      eyebrow: "TERMINAL",
      list,
      p,
      frameless: false,
      onChoose: (entry) => this.executeTerminalMenuItem(entry, p),
    });
  }

  renderSpaceMenu(t, p) {
    const platform = window()?.platform ?? "linux";
    const targetId = p.target?.id ?? p.spaceId;
    const space = spaces().find((s) => s.id === targetId) || null;
    const list = buildSpaceMenuItems({
      target: p.target ?? { id: targetId },
      space,
      gitCheckout: this.gitCheckout,
      keysList: keys(),
      panesList: panes(),
      platform,
    });
    return this.renderContextMenu(t, {
      id: "cm-space-menu",
      eyebrow: "SPACE",
      list,
      p,
      frameless: true,
      onChoose: (entry) => this.executeSpaceMenuItem(entry, p),
    });
  }

  // ---------------------------------------------------------------------------
  // Role: new-menu
  // ---------------------------------------------------------------------------
  executeNewMenuItem(entry, p) {
    if (!entry || entry.enabled === false) return;
    this.dismissOverlay(p);
    if (entry.action === "worktree") {
      openOverlay({
        mod: "worktree",
        kind: "dialog",
        ...(entry.args?.action === "open"
          ? { width: 560, height: 480 }
          : { width: 460, height: 280 }),
        props: entry.args,
      });
      return;
    }
    run(entry.command, entry.args ?? {});
  }

  renderNewMenu(t, p) {
    const platform = window()?.platform ?? "linux";
    const activeSpace = spaces().find((s) => s.active) || null;
    const focusedCwd = panes().find((pn) => pn.focused)?.cwd || "";
    const items = buildNewMenuItems({
      agentsList: this.knownAgentsList,
      failed: this.knownAgentsFailed,
      activeSpace,
      focusedCwd,
      keysList: keys(),
      platform,
    });

    if (!this.newMenuScroll) this.newMenuScroll = ScrollHandle.new();
    const isSelectable = (it) => it && it.kind === "item" && it.enabled !== false;
    if (this.newMenuAt < 0 || !isSelectable(items[this.newMenuAt])) {
      this.newMenuAt = items.findIndex(isSelectable);
    }

    const popupHeight = computePopupHeight(items, {
      headerHeight: 27,
      dividerHeight: 7,
      padding: 8,
      minHeight: 160,
      maxHeight: 396,
    });

    const pal = resolveEditorialPalette(t);
    const fonts = resolveEditorialFonts(settings?.());
    return v_flex()
      .id("cm-new-menu")
      .track_focus(this.handle)
      .w_full()
      .h(popupHeight)
      .min_h(0)
      .p(0)
      .gap(0)
      .rounded(RADIUS_MD)
      .border_1()
      .border_color(pal.lineStrong)
      .shadow_lg()
      .overflow_hidden()
      .bg(pal.surface)
      .font_family(fonts.sans)
      .text_color(pal.inkPrimary)
      .on_key_down((e, keyCx) => {
        if (e.key === "down" || e.key === "ArrowDown") {
          this.newMenuAt = stepSelectableIndex(
            items,
            this.newMenuAt,
            1,
            isSelectable,
          );
          if (this.newMenuAt >= 0) {
            this.newMenuScroll?.scroll_to_item?.(this.newMenuAt);
          }
          keyCx.stop_propagation();
          keyCx.notify();
          return;
        }
        if (e.key === "up" || e.key === "ArrowUp") {
          this.newMenuAt = stepSelectableIndex(
            items,
            this.newMenuAt,
            -1,
            isSelectable,
          );
          if (this.newMenuAt >= 0) {
            this.newMenuScroll?.scroll_to_item?.(this.newMenuAt);
          }
          keyCx.stop_propagation();
          keyCx.notify();
          return;
        }
        if (e.key === "enter" || e.key === "Enter") {
          this.executeNewMenuItem(items[this.newMenuAt], p);
          keyCx.stop_propagation();
          return;
        }
        if (e.key === "escape" || e.key === "Escape") {
          this.dismissOverlay(p);
          keyCx.stop_propagation();
          return;
        }
        if (
          !e.modifiers?.control &&
          !e.modifiers?.platform &&
          !e.modifiers?.alt &&
          /^[1-9]$/.test(e.key)
        ) {
          const digit = Number(e.key);
          const hit = items.find((it) => it.kind === "item" && it.digit === digit);
          if (hit) {
            this.executeNewMenuItem(hit, p);
            keyCx.stop_propagation();
          }
        }
      })
      .child(
        h_flex()
          .h(26)
          .px(10)
          .flex_none()
          .items_center()
          .justify_between()
          .bg(pal.canvas)
          .border_b(1)
          .border_color(pal.line)
          .child(renderEyebrow(t, "New")),
      )
      .child(
        v_flex()
          .id("cm-new-menu-list")
          .flex_1()
          .min_h(0)
          .p(4)
          .gap(1)
          .overflow_y_scrollbar()
          .track_scroll(this.newMenuScroll)
          .children(
            items.map((entry, idx) => {
              if (entry.kind === "section") {
                return v_flex()
                  .when(idx > 0 && entry.dividerBefore, (el) =>
                    el.child(renderDivider(t, 4, 3)),
                  )
                  .child(
                    div()
                      .px(8)
                      .pt(4)
                      .pb(3)
                      .child(renderEyebrow(t, entry.label)),
                  );
              }
              if (entry.kind === "status") {
                return div()
                  .px(8)
                  .py(5)
                  .text_size(11.5)
                  .text_color(pal.inkMuted)
                  .child(entry.label);
              }
              const enabled = entry.enabled !== false;
              const selected = enabled && idx === this.newMenuAt;
              const iconEl = entry.agentIcon
                ? entry.agentTint
                  ? svg(entry.agentIcon)
                      .size(13)
                      .flex_none()
                      .text_color(enabled ? pal.inkPrimary : pal.inkMuted)
                  : image(entry.agentIcon).w(13).h(13).flex_none()
                : svg(iconPath(entry.icon))
                    .size(13)
                    .flex_none()
                    .text_color(enabled ? pal.inkSecondary : pal.inkMuted);

              return h_flex()
                .id(`cm-nm-${entry.id}`)
                .relative()
                .h(28)
                .px(8)
                .gap(8)
                .rounded(RADIUS_XS)
                .flex_none()
                .items_center()
                .justify_between()
                .text_size(12)
                .text_color(enabled ? pal.inkPrimary : pal.inkMuted)
                .when(enabled, (el) =>
                  el
                    .cursor_pointer()
                    .when(selected, (s) =>
                      s.bg(pal.recessed).child(renderLeftIndicator(pal.signalRed)),
                    )
                    .hover((s) => s.bg(pal.recessed))
                    .on_hover((on, hoverCx) => {
                      if (on && this.newMenuAt !== idx) {
                        this.newMenuAt = idx;
                        hoverCx.notify();
                      }
                    })
                    .on_click(() => this.executeNewMenuItem(entry, p)),
                )
                .child(iconEl)
                .child(div().flex_1().min_w(0).truncate().child(entry.label))
                .when(Boolean(entry.shortcut) && enabled, (el) =>
                  el.child(renderKbdChip(t, entry.shortcut)),
                )
                .when(Boolean(entry.shortcut) && !enabled, (el) =>
                  el.child(
                    div()
                      .flex_none()
                      .font_family(fonts.mono)
                      .text_size(10.5)
                      .text_color(pal.inkMuted)
                      .child(entry.shortcut),
                  ),
                );
            }),
          ),
      );
  }

  // ---------------------------------------------------------------------------
  // Role: picker
  // ---------------------------------------------------------------------------
  buildCurrentPickerRows() {
    const sections = buildPickerSections({
      spacesList: spaces(),
      agentsList: agents(),
      terminalsList: terminals(),
      machinesList: this.remoteMachines,
    });
    const filtered = filterPickerItems(this.pickerFilter, sections);
    return flattenPickerRows(filtered, {
      showEarlier: this.showEarlier,
      query: this.pickerFilter,
    });
  }

  choosePickerRow(row, cx) {
    if (this.closed || !row || !row.selectable) return;
    if (row.kind === "earlier") {
      this.showEarlier = !this.showEarlier;
      const rows = this.buildCurrentPickerRows();
      const idx = rows.findIndex((r) => r.kind === "earlier");
      if (idx >= 0) this.pickerAt = idx;
      if (!this.isCheckMode) {
        try {
          this.pickerInput?.focus?.();
        } catch {}
      }
      cx?.notify?.();
      return;
    }
    this.dismissOverlay(this.currentProps());
    if (row.command) {
      run(row.command, row.args ?? {});
    }
  }

  renderStatusGlyph(t, status) {
    const pal = resolveEditorialPalette(t);
    if (status === "working") {
      return svg(iconPath("spinner"))
        .size(12)
        .flex_none()
        .text_color(pal.signalRed)
        .spin(900);
    }
    const tone = status === "done"
      ? "green"
      : status === "blocked"
        ? "red"
        : "hollow";
    return h_flex()
      .w(12)
      .flex_none()
      .items_center()
      .justify_center()
      .child(renderHardwareLed({ tone, size: 7, palette: pal }));
  }

  renderPicker(t, p) {
    this.ensurePickerInput();
    if (!this.pickerScroll) this.pickerScroll = ScrollHandle.new();

    const allSpaces = spaces();
    const sharedColors = readSharedObject("space.colors");
    const rows = this.buildCurrentPickerRows();
    const isSelectable = (r) => Boolean(r?.selectable);

    if (this.pickerAt === null) {
      const activeIdx = rows.findIndex((r) => r.kind === "ctx" && r.active);
      this.pickerAt =
        activeIdx >= 0 ? activeIdx : rows.findIndex(isSelectable);
    } else if (
      this.pickerAt < 0 ||
      this.pickerAt >= rows.length ||
      !isSelectable(rows[this.pickerAt])
    ) {
      this.pickerAt = rows.findIndex(isSelectable);
    }

    const sel = this.pickerAt >= 0 ? rows[this.pickerAt] : null;

    const pal = resolveEditorialPalette(t);
    const fonts = resolveEditorialFonts(settings?.());
    return v_flex()
      .id("cm-picker")
      .track_focus(this.handle)
      .w_full()
      .h(420)
      .min_h(0)
      .p(0)
      .gap(0)
      .rounded(RADIUS_MD)
      .border_1()
      .border_color(pal.lineStrong)
      .shadow_lg()
      .overflow_hidden()
      .bg(pal.surface)
      .font_family(fonts.sans)
      .text_color(pal.inkPrimary)
      .on_key_down((e, keyCx) => {
        const k = e.key;
        if (k === "escape" || k === "Escape") {
          this.dismissOverlay(p);
          keyCx.stop_propagation();
          return;
        }
        if (k === "down" || k === "ArrowDown") {
          this.pickerAt = stepSelectableIndex(
            rows,
            this.pickerAt,
            1,
            isSelectable,
          );
          if (this.pickerAt >= 0) {
            this.pickerScroll?.scroll_to_item?.(this.pickerAt);
          }
          keyCx.stop_propagation();
          keyCx.notify();
          return;
        }
        if (k === "up" || k === "ArrowUp") {
          this.pickerAt = stepSelectableIndex(
            rows,
            this.pickerAt,
            -1,
            isSelectable,
          );
          if (this.pickerAt >= 0) {
            this.pickerScroll?.scroll_to_item?.(this.pickerAt);
          }
          keyCx.stop_propagation();
          keyCx.notify();
          return;
        }
        if ((k === "enter" || k === "Enter") && !this.pickerFocused) {
          this.choosePickerRow(sel, keyCx);
          keyCx.stop_propagation();
          return;
        }
        if ((k === "d" || k === "D") && e.modifiers?.control) {
          if (sel?.kind === "ctx" && sel.ctx?.id) {
            this.dismissOverlay(p);
            run("tab.close", { id: sel.ctx.id });
          }
          keyCx.stop_propagation();
        }
      })
      .child(
        h_flex()
          .h(30)
          .px(12)
          .gap(8)
          .flex_none()
          .items_center()
          .justify_between()
          .bg(pal.canvas)
          .border_b(1)
          .border_color(pal.line)
          .child(renderEyebrow(t, "Quick switcher"))
          .child(
            div()
              .id("cm-picker-esc")
              .cursor_pointer()
              .on_click(() => this.dismissOverlay(p))
              .child(renderKbdChip(t, "Esc")),
          ),
      )
      .child(
        h_flex()
          .h(36)
          .px(12)
          .gap(8)
          .flex_none()
          .items_center()
          .bg(pal.surface)
          .border_b(1)
          .border_color(this.pickerFocused ? pal.lineInk : pal.line)
          .child(
            svg(iconPath("search"))
              .size(14)
              .flex_none()
              .text_color(this.pickerFocused ? pal.inkPrimary : pal.inkMuted),
          )
          .child(
            Input.new(this.pickerInput)
              .flex_1()
              .h_full()
              .text_size(12.5)
              .text_color(pal.inkPrimary),
          ),
      )
      .child(
        v_flex()
          .id("cm-picker-list")
          .flex_1()
          .min_h(0)
          .p(4)
          .gap(1)
          .bg(pal.canvas)
          .overflow_y_scrollbar()
          .track_scroll(this.pickerScroll)
          .children(
            rows.map((r, idx) => {
              if (r.kind === "head") {
                const space = r.section.space;
                return h_flex()
                  .px(8)
                  .pt(6)
                  .pb(3)
                  .gap(6)
                  .flex_none()
                  .items_center()
                  .child(
                    h_flex()
                      .size(16)
                      .flex_none()
                      .rounded(RADIUS_XS)
                      .bg(space?.active ? pal.signalRed : pal.recessed)
                      .border_1()
                      .border_color(space?.active ? pal.signalRed : pal.line)
                      .items_center()
                      .justify_center()
                      .font_family(fonts.mono)
                      .text_size(9.5)
                      .font_semibold()
                      .text_color(space?.active ? pal.accentForeground : pal.inkSecondary)
                      .child(spaceAvatar(space?.name ?? "")),
                  )
                  .child(
                    renderEyebrow(t, String(space?.name ?? "")),
                  );
              }

              if (r.kind === "section") {
                return v_flex()
                  .flex_none()
                  .when(r.dividerBefore, (el) =>
                    el.child(renderDivider(t, 4, 4)),
                  )
                  .child(
                    div()
                      .px(8)
                      .pt(6)
                      .pb(3)
                      .child(renderEyebrow(t, r.label)),
                  );
              }

              const on = idx === this.pickerAt;

              if (r.kind === "earlier") {
                const countLabel = `${r.count} quiet space${r.count === 1 ? "" : "s"}`;
                return v_flex()
                  .flex_none()
                  .child(renderDivider(t, 4, 4))
                  .child(
                    h_flex()
                      .id("cm-pk-earlier")
                      .relative()
                      .h(28)
                      .px(8)
                      .gap(8)
                      .rounded(RADIUS_XS)
                      .items_center()
                      .justify_between()
                      .text_size(12)
                      .text_color(on ? pal.inkPrimary : pal.inkSecondary)
                      .cursor_pointer()
                      .when(on, (el) =>
                        el.bg(pal.surface).child(renderLeftIndicator(pal.signalRed)),
                      )
                      .hover((s) => s.bg(pal.recessed).text_color(pal.inkPrimary))
                      .on_hover((hovered, hoverCx) => {
                        if (hovered && this.pickerAt !== idx) {
                          this.pickerAt = idx;
                          hoverCx.notify();
                        }
                      })
                      .on_click((_e, clickCx) =>
                        this.choosePickerRow(r, clickCx),
                      )
                      .child(
                        div()
                          .flex_1()
                          .min_w(0)
                          .truncate()
                          .child(`Earlier: ${countLabel}`),
                      )
                      .child(
                        div()
                          .flex_none()
                          .text_size(11)
                          .text_color(pal.inkMuted)
                          .child(r.expanded ? "▴" : "▾"),
                      ),
                  );
              }

              if (r.kind === "action" || r.kind === "remote") {
                return h_flex()
                  .id(`cm-pk-${r.id}`)
                  .relative()
                  .h(28)
                  .px(8)
                  .gap(8)
                  .rounded(RADIUS_XS)
                  .flex_none()
                  .items_center()
                  .text_size(12)
                  .text_color(pal.inkPrimary)
                  .cursor_pointer()
                  .when(on, (el) =>
                    el.bg(pal.surface).child(renderLeftIndicator(pal.signalRed)),
                  )
                  .hover((s) => s.bg(pal.recessed))
                  .on_hover((hovered, hoverCx) => {
                    if (hovered && this.pickerAt !== idx) {
                      this.pickerAt = idx;
                      hoverCx.notify();
                    }
                  })
                  .on_click((_e, clickCx) => this.choosePickerRow(r, clickCx))
                  .child(
                    svg(iconPath(r.icon || "plus"))
                      .size(13)
                      .flex_none()
                      .text_color(pal.inkSecondary),
                  )
                  .child(div().flex_1().min_w(0).truncate().child(r.label));
              }

              // Default: ctx row
              return h_flex()
                .id(`cm-pk-${r.id}`)
                .relative()
                .h(28)
                .px(8)
                .gap(8)
                .rounded(RADIUS_XS)
                .flex_none()
                .items_center()
                .text_size(12)
                .cursor_pointer()
                .when(on, (el) =>
                  el.bg(pal.surface).child(renderLeftIndicator(pal.signalRed)),
                )
                .hover((s) => s.bg(pal.recessed))
                .on_hover((hovered, hoverCx) => {
                  if (hovered && this.pickerAt !== idx) {
                    this.pickerAt = idx;
                    hoverCx.notify();
                  }
                })
                .on_click((_e, clickCx) => this.choosePickerRow(r, clickCx))
                .child(this.renderStatusGlyph(t, r.status))
                .child(
                  div()
                    .flex_1()
                    .min_w(0)
                    .truncate()
                    .text_color(pal.inkPrimary)
                    .when(r.active, (el) => el.font_semibold())
                    .child(r.label),
                )
                .when(r.status === "blocked", (el) =>
                  el.child(
                    div()
                      .flex_none()
                      .text_size(10.5)
                      .font_medium()
                      .text_color(pal.signalRedInk)
                      .child("Needs you"),
                  ),
                )
                .when(r.status === "done", (el) =>
                  el.child(
                    div()
                      .flex_none()
                      .text_size(10.5)
                      .font_medium()
                      .text_color(pal.instrumentGreenInk)
                      .child("Finished"),
                  ),
                )
                .when(Boolean(r.subtitle), (el) =>
                  el.child(
                    div()
                      .flex_none()
                      .text_size(10.5)
                      .text_color(pal.inkMuted)
                      .child(r.subtitle),
                  ),
                );
            }),
          )
          .when(rows.length === 0, (el) =>
            el.child(
              div()
                .px(10)
                .py(12)
                .text_size(12)
                .text_color(t.dim)
                .child("No matching items"),
            ),
          ),
      )
      .child(
        h_flex()
          .h(24)
          .px(8)
          .gap(6)
          .flex_none()
          .items_center()
          .bg(t.chrome)
          .border_t(1)
          .border_color(t.border)
          .child(renderFooterHint(t, "↑↓", "Navigate"))
          .child(renderFooterHint(t, "↵", "Open"))
          .child(renderFooterHint(t, "^D", "Close tab"))
          .child(div().flex_1())
          .child(renderFooterHint(t, "Esc", "Close")),
      );
  }

  loadInstalledFonts(cx) {
    if (this.fontsLoading || this.installedFonts.length > 0) return;
    this.fontsLoading = true;
    cx.spawn(async (spawnCx) => {
      try {
        const plat = window()?.platform || "linux";
        let out = "";
        if (plat === "windows") {
          const r = await exec(
            "powershell",
            [
              "-NoProfile",
              "-Command",
              "Add-Type -AssemblyName System.Drawing; (New-Object System.Drawing.Text.InstalledFontCollection).Families | ForEach-Object { $_.Name }",
            ],
            { timeout: 6000 },
          );
          out = r?.stdout || "";
        } else {
          const r = await exec("fc-list", [":", "family"], { timeout: 6000 }).catch(() => null);
          if (r && r.code === 0 && r.stdout) {
            out = r.stdout;
          } else if (plat === "macos") {
            const fb = await exec(
              "sh",
              [
                "-c",
                'ls /System/Library/Fonts /Library/Fonts "$HOME/Library/Fonts" 2>/dev/null | sed -E "s/\\.(ttf|otf|ttc|dfont)$//i"',
              ],
              { timeout: 6000 },
            ).catch(() => null);
            out = fb?.stdout || "";
          }
        }
        this.installedFonts = parseInstalledFontFamilies(out);
      } catch {
        this.installedFonts = [];
      } finally {
        this.fontsLoading = false;
        spawnCx.notify();
      }
    });
  }

  loadPersistedLayoutSettings(cx) {
    cx.spawn(async (spawnCx) => {
      try {
        const settingsFile = `${appHome()}/goddard/layout-settings.json`;
        const raw = await fs.readFile(settingsFile, "utf8").catch(() => null);
        if (!raw) return;
        const parsed = JSON.parse(raw);
        const current = readSharedObject(LAYOUT_SETTINGS_KEY);
        const merged = normalizeLayoutSettings({ ...parsed, ...current });
        setShared(LAYOUT_SETTINGS_KEY, merged);
        spawnCx.notify();
      } catch {}
    });
  }

  persistLayoutSettingsToDisk(next, cx) {
    if (!cx?.spawn) return;
    cx.spawn(async () => {
      try {
        const dir = `${appHome()}/goddard`;
        await fs.mkdir(dir, { recursive: true });
        await fs.writeFile(`${dir}/layout-settings.json`, `${JSON.stringify(next, null, 2)}\n`);
      } catch {}
    });
  }

  beginEditAction(action, cx) {
    const isNew = !action;
    this.editingActionId = isNew ? "__new__" : action.id;
    this.actionNameText = isNew ? "" : (action.name || "");
    this.actionPromptText = isNew ? "" : (action.prompt || "");
    try {
      this.actionNameInput?.set_value?.(this.actionNameText);
      this.actionPromptInput?.set_value?.(this.actionPromptText);
      this.actionNameInput?.focus?.();
    } catch {}
    cx?.notify?.();
  }

  cancelEditAction(cx) {
    this.editingActionId = null;
    this.actionNameText = "";
    this.actionPromptText = "";
    try {
      this.actionNameInput?.set_value?.("");
      this.actionPromptInput?.set_value?.("");
    } catch {}
    cx?.notify?.();
  }

  saveEditingAction(cx) {
    const name = (this.actionNameInput?.value?.() ?? this.actionNameText ?? "").trim();
    const prompt = (this.actionPromptInput?.value?.() ?? this.actionPromptText ?? "").trim();
    if (!name || !prompt) return;
    const cfg = normalizeLayoutSettings(readSharedObject(LAYOUT_SETTINGS_KEY));
    const nextActions = upsertSendAction(cfg.sendActions, {
      id: this.editingActionId === "__new__" ? "" : this.editingActionId,
      name,
      prompt,
    });
    this.updateLayoutSetting({ sendActions: nextActions }, cx);
    this.cancelEditAction(cx);
  }

  updateLayoutSetting(patch, cx) {
    const current = normalizeLayoutSettings(readSharedObject(LAYOUT_SETTINGS_KEY));
    const next = normalizeLayoutSettings({ ...current, ...patch });
    setShared(LAYOUT_SETTINGS_KEY, next);
    this.persistLayoutSettingsToDisk(next, cx);
    if ("chatFont" in patch && cx?.spawn) {
      const pillLabel = formatChatFontPillLabel(next.chatFont);
      cx.spawn(async () => {
        try {
          const layoutPath = `${appHome()}/layouts/goddard.json`;
          const raw = await fs.readFile(layoutPath, "utf8");
          const data = JSON.parse(raw);
          const choices = data?.options?.chat_font?.choices;
          if (Array.isArray(choices) && choices.length >= 2 && choices[0]?.label !== pillLabel) {
            choices[0].label = pillLabel;
            await fs.writeFile(layoutPath, `${JSON.stringify(data, null, 2)}\n`);
          }
        } catch {}
      });
    }
    cx?.notify?.();
  }

  renderSendActionsTab(pal, fonts, cfg) {
    const actions = Array.isArray(cfg.sendActions) ? cfg.sendActions : [];
    const isEditing = this.editingActionId !== null;
    const canSave =
      Boolean((this.actionNameInput?.value?.() ?? this.actionNameText ?? "").trim()) &&
      Boolean((this.actionPromptInput?.value?.() ?? this.actionPromptText ?? "").trim());

    return v_flex()
      .flex_1()
      .min_h(0)
      .gap(10)
      .child(
        h_flex()
          .justify_between()
          .items_center()
          .gap(8)
          .child(
            div()
              .text_size(11.5)
              .text_color(pal.inkSecondary)
              .child("Actions appear in the split Send menu in Agent Chat."),
          )
          .child(
            h_flex()
              .gap(6)
              .items_center()
              .child(
                h_flex()
                  .id("actions-reset-defaults")
                  .h(24)
                  .px(8)
                  .items_center()
                  .rounded(RADIUS_XS)
                  .bg(pal.canvas)
                  .border_1()
                  .border_color(pal.line)
                  .cursor_pointer()
                  .hover((s) => s.bg(pal.recessed).border_color(pal.lineStrong))
                  .on_click((_e, clickCx) => {
                    this.cancelEditAction(clickCx);
                    this.updateLayoutSetting(
                      { sendActions: DEFAULT_SEND_ACTIONS.map((a) => ({ ...a })) },
                      clickCx,
                    );
                  })
                  .child(div().text_size(11).text_color(pal.inkSecondary).child("Reset defaults")),
              )
              .when(!isEditing, (el) =>
                el.child(
                  h_flex()
                    .id("actions-add-new")
                    .h(24)
                    .px(9)
                    .gap(4)
                    .items_center()
                    .rounded(RADIUS_XS)
                    .bg(pal.signalRed)
                    .cursor_pointer()
                    .hover((s) => s.opacity(0.92))
                    .on_click((_e, clickCx) => this.beginEditAction(null, clickCx))
                    .child(svg(iconPath("plus")).size(10.5).text_color(pal.accentForeground))
                    .child(
                      div()
                        .text_size(11)
                        .font_semibold()
                        .text_color(pal.accentForeground)
                        .child("New action"),
                    ),
                ),
              ),
          ),
      )
      .when(isEditing, (el) =>
        el.child(
          v_flex()
            .p(10)
            .gap(8)
            .rounded(RADIUS_SM)
            .bg(pal.canvas)
            .border_1()
            .border_color(pal.lineStrong)
            .child(
              div()
                .text_size(11.5)
                .font_semibold()
                .text_color(pal.inkPrimary)
                .child(this.editingActionId === "__new__" ? "New send action" : "Edit send action"),
            )
            .when(Boolean(this.actionNameInput), (wrap) =>
              wrap.child(
                v_flex()
                  .gap(4)
                  .child(div().text_size(11).font_medium().text_color(pal.inkSecondary).child("Name"))
                  .child(
                    Input.new(this.actionNameInput)
                      .h(30)
                      .px(8)
                      .rounded(RADIUS_SM)
                      .bg(pal.surface)
                      .border_1()
                      .border_color(pal.lineStrong)
                      .text_size(12)
                      .text_color(pal.inkPrimary),
                  ),
              ),
            )
            .when(Boolean(this.actionPromptInput), (wrap) =>
              wrap.child(
                v_flex()
                  .gap(4)
                  .child(div().text_size(11).font_medium().text_color(pal.inkSecondary).child("Prompt"))
                  .child(
                    div()
                      .w_full()
                      .px(8)
                      .py(6)
                      .rounded(RADIUS_SM)
                      .bg(pal.surface)
                      .border_1()
                      .border_color(pal.lineStrong)
                      .child(
                        Textarea.new(this.actionPromptInput)
                          .w_full()
                          .min_w(0)
                          .font_family(fonts.sans)
                          .text_size(12)
                          .text_color(pal.inkPrimary),
                      ),
                  ),
              ),
            )
            .child(
              h_flex()
                .justify_between()
                .items_center()
                .gap(8)
                .child(
                  div()
                    .text_size(10.5)
                    .font_family(fonts.mono)
                    .text_color(pal.inkMuted)
                    .child("Tip: {{input}} places user text inline"),
                )
                .child(
                  h_flex()
                    .gap(6)
                    .items_center()
                    .child(
                      h_flex()
                        .id("action-edit-cancel")
                        .h(24)
                        .px(9)
                        .items_center()
                        .rounded(RADIUS_XS)
                        .bg(pal.surface)
                        .border_1()
                        .border_color(pal.line)
                        .cursor_pointer()
                        .hover((s) => s.bg(pal.recessed))
                        .on_click((_e, clickCx) => this.cancelEditAction(clickCx))
                        .child(div().text_size(11).text_color(pal.inkSecondary).child("Cancel")),
                    )
                    .child(
                      h_flex()
                        .id("action-edit-save")
                        .h(24)
                        .px(10)
                        .items_center()
                        .rounded(RADIUS_XS)
                        .bg(canSave ? pal.signalRed : pal.recessed)
                        .border_1()
                        .border_color(canSave ? pal.signalRed : pal.line)
                        .cursor_pointer()
                        .when(canSave, (b) => b.hover((s) => s.opacity(0.92)))
                        .on_click((_e, clickCx) => {
                          if (canSave) this.saveEditingAction(clickCx);
                        })
                        .child(
                          div()
                            .text_size(11)
                            .font_semibold()
                            .text_color(canSave ? pal.accentForeground : pal.inkMuted)
                            .child("Save changes"),
                        ),
                    ),
                ),
            ),
        ),
      )
      .child(
        v_flex()
          .id("layout-actions-list")
          .flex_1()
          .min_h(0)
          .w_full()
          .rounded(RADIUS_SM)
          .bg(pal.canvas)
          .border_1()
          .border_color(pal.line)
          .overflow_y_scrollbar()
          .track_scroll(this.actionsScroll)
          .p(0)
          .gap(0)
          .when(actions.length === 0, (el) =>
            el.child(
              div()
                .px(12)
                .py(14)
                .text_size(11.5)
                .text_color(pal.inkMuted)
                .child("No send actions configured. Click New action to add one."),
            ),
          )
          .children(
            actions.map((act, idx) =>
              h_flex()
                .id(`send-action-row-${act.id}`)
                .w_full()
                .px(12)
                .py(9)
                .gap(8)
                .items_center()
                .justify_between()
                .when(idx > 0, (row) => row.border_t(1).border_color(pal.line))
                .when(this.editingActionId === act.id, (row) => row.bg(pal.surface))
                .hover((s) => s.bg(pal.hover))
                .child(
                  v_flex()
                    .flex_1()
                    .min_w(0)
                    .gap(2)
                    .child(
                      div()
                        .text_size(12)
                        .font_semibold()
                        .text_color(pal.inkPrimary)
                        .truncate()
                        .child(act.name),
                    )
                    .child(
                      div()
                        .text_size(11)
                        .text_color(pal.inkMuted)
                        .truncate()
                        .child(act.prompt),
                    ),
                )
                .child(
                  h_flex()
                    .gap(4)
                    .flex_none()
                    .items_center()
                    .child(
                      h_flex()
                        .id(`send-action-edit-${act.id}`)
                        .size(24)
                        .items_center()
                        .justify_center()
                        .rounded(RADIUS_XS)
                        .cursor_pointer()
                        .text_color(pal.inkSecondary)
                        .tooltip("Edit action")
                        .hover((s) => s.bg(pal.recessed).text_color(pal.inkPrimary))
                        .on_click((_e, clickCx) => this.beginEditAction(act, clickCx))
                        .child(svg(iconPath("rename")).size(11.5)),
                    )
                    .child(
                      h_flex()
                        .id(`send-action-del-${act.id}`)
                        .size(24)
                        .items_center()
                        .justify_center()
                        .rounded(RADIUS_XS)
                        .cursor_pointer()
                        .text_color(pal.inkMuted)
                        .tooltip("Delete action")
                        .hover((s) => s.bg(pal.recessed).text_color(pal.signalRedInk))
                        .on_click((_e, clickCx) => {
                          if (this.editingActionId === act.id) this.cancelEditAction(clickCx);
                          this.updateLayoutSetting(
                            { sendActions: deleteSendAction(cfg.sendActions, act.id) },
                            clickCx,
                          );
                        })
                        .child(svg(iconPath("x")).size(11)),
                    ),
                ),
            ),
          ),
      );
  }

  renderLayoutSettings(t, p, cx) {
    const pal = resolveEditorialPalette(t);
    const fonts = resolveEditorialFonts(settings?.());
    const cfg = normalizeLayoutSettings(readSharedObject(LAYOUT_SETTINGS_KEY));
    const filtered = filterFontFamilies(this.installedFonts, this.fontFilter);
    const isChatTarget = this.fontTarget !== "ui";
    const activeFont = isChatTarget ? (cfg.chatFont || "") : (cfg.uiFont || "");
    const applyFont = (family, clickCx) =>
      this.updateLayoutSetting(isChatTarget ? { chatFont: family } : { uiFont: family }, clickCx);
    const isActionsTab = this.settingsTab === "actions";

    return v_flex()
      .size_full()
      .bg(pal.surface)
      .border_1()
      .border_color(pal.lineStrong)
      .rounded(RADIUS_MD)
      .shadow_lg()
      .overflow_hidden()
      .font_family(fonts.sans)
      .on_key_down((e, keyCx) => {
        if (e.key === "escape") {
          if (this.editingActionId !== null) {
            this.cancelEditAction(keyCx);
          } else {
            this.dismissOverlay(p);
          }
        }
      })
      .child(
        h_flex()
          .h(40)
          .px(14)
          .items_center()
          .justify_between()
          .bg(pal.canvas)
          .border_b(1)
          .border_color(pal.line)
          .child(
            h_flex()
              .gap(10)
              .items_center()
              .child(
                div()
                  .text_size(13.5)
                  .font_semibold()
                  .text_color(pal.inkPrimary)
                  .child("Goddard layout settings"),
              )
              .child(
                h_flex()
                  .p(2)
                  .gap(2)
                  .rounded(RADIUS_SM)
                  .bg(pal.recessed)
                  .border_1()
                  .border_color(pal.line)
                  .child(
                    h_flex()
                      .id("settings-tab-fonts")
                      .h(22)
                      .px(9)
                      .items_center()
                      .rounded(RADIUS_XS)
                      .cursor_pointer()
                      .when(!isActionsTab, (el) => el.bg(pal.surface).border_1().border_color(pal.line).font_semibold().text_color(pal.inkPrimary))
                      .when(isActionsTab, (el) => el.font_medium().text_color(pal.inkSecondary).hover((s) => s.text_color(pal.inkPrimary)))
                      .on_click((_e, clickCx) => {
                        this.settingsTab = "fonts";
                        clickCx.notify();
                      })
                      .child(div().text_size(11.5).child("Fonts")),
                  )
                  .child(
                    h_flex()
                      .id("settings-tab-actions")
                      .h(22)
                      .px(9)
                      .items_center()
                      .rounded(RADIUS_XS)
                      .cursor_pointer()
                      .when(isActionsTab, (el) => el.bg(pal.surface).border_1().border_color(pal.line).font_semibold().text_color(pal.inkPrimary))
                      .when(!isActionsTab, (el) => el.font_medium().text_color(pal.inkSecondary).hover((s) => s.text_color(pal.inkPrimary)))
                      .on_click((_e, clickCx) => {
                        this.settingsTab = "actions";
                        clickCx.notify();
                      })
                      .child(div().text_size(11.5).child("Send actions")),
                  ),
              ),
          )
          .child(
            h_flex()
              .id("layout-settings-close")
              .size(24)
              .items_center()
              .justify_center()
              .rounded(RADIUS_SM)
              .cursor_pointer()
              .text_color(pal.inkSecondary)
              .hover((s) => s.bg(pal.recessed).text_color(pal.inkPrimary))
              .on_click(() => this.dismissOverlay(p))
              .child(svg(iconPath("x")).size(12)),
          ),
      )
      .child(
        v_flex()
          .flex_1()
          .min_h(0)
          .p(14)
          .gap(12)
          .when(isActionsTab, (el) => el.child(this.renderSendActionsTab(pal, fonts, cfg)))
          .when(!isActionsTab, (el) =>
            el
              .child(
                v_flex()
                  .gap(8)
                  .child(
                h_flex()
                  .justify_between()
                  .items_center()
                  .gap(8)
                  .child(
                    h_flex()
                      .p(2)
                      .gap(2)
                      .rounded(RADIUS_SM)
                      .bg(pal.recessed)
                      .border_1()
                      .border_color(pal.line)
                      .child(
                        h_flex()
                          .id("font-target-chat")
                          .h(22)
                          .px(9)
                          .items_center()
                          .rounded(RADIUS_XS)
                          .cursor_pointer()
                          .when(isChatTarget, (el) => el.bg(pal.surface).border_1().border_color(pal.line).font_semibold().text_color(pal.inkPrimary))
                          .when(!isChatTarget, (el) => el.font_medium().text_color(pal.inkSecondary).hover((s) => s.text_color(pal.inkPrimary)))
                          .on_click((_e, clickCx) => {
                            this.fontTarget = "chat";
                            clickCx.notify();
                          })
                          .child(div().text_size(11.5).child("Agent chat font")),
                      )
                      .child(
                        h_flex()
                          .id("font-target-ui")
                          .h(22)
                          .px(9)
                          .items_center()
                          .rounded(RADIUS_XS)
                          .cursor_pointer()
                          .when(!isChatTarget, (el) => el.bg(pal.surface).border_1().border_color(pal.line).font_semibold().text_color(pal.inkPrimary))
                          .when(isChatTarget, (el) => el.font_medium().text_color(pal.inkSecondary).hover((s) => s.text_color(pal.inkPrimary)))
                          .on_click((_e, clickCx) => {
                            this.fontTarget = "ui";
                            clickCx.notify();
                          })
                          .child(div().text_size(11.5).child("App UI font")),
                      ),
                  )
                  .child(
                    div()
                      .font_family(fonts.mono)
                      .text_size(11)
                      .text_color(pal.inkMuted)
                      .truncate()
                      .child(activeFont || "Herdr / System default"),
                  ),
              )
              .when(Boolean(this.fontSearchInput), (el) =>
                el.child(
                  Input.new(this.fontSearchInput)
                    .h(30)
                    .px(8)
                    .rounded(RADIUS_SM)
                    .bg(pal.surface)
                    .border_1()
                    .border_color(pal.lineStrong)
                    .text_size(12)
                    .text_color(pal.inkPrimary),
                ),
              )
              .child(
                v_flex()
                  .id("layout-font-list")
                  .w_full()
                  .h(210)
                  .rounded(RADIUS_SM)
                  .bg(pal.canvas)
                  .border_1()
                  .border_color(pal.line)
                  .overflow_y_scrollbar()
                  .track_scroll(this.fontScroll)
                  .p(4)
                  .gap(2)
                  .child(
                    h_flex()
                      .id("font-opt-default")
                      .h(28)
                      .px(8)
                      .items_center()
                      .justify_between()
                      .rounded(RADIUS_XS)
                      .cursor_pointer()
                      .when(!activeFont, (el) => el.bg(pal.surface).border_1().border_color(pal.line))
                      .hover((s) => s.bg(pal.recessed))
                      .on_click((_e, clickCx) => applyFont("", clickCx))
                      .child(
                        div()
                          .text_size(12)
                          .when(!activeFont, (el) => el.font_semibold())
                          .text_color(pal.inkPrimary)
                          .child("Herdr / System default"),
                      )
                      .when(!activeFont, (el) =>
                        el.child(div().text_size(11).text_color(pal.instrumentGreen).child("✓")),
                      ),
                  )
                  .when(this.fontsLoading, (el) =>
                    el.child(
                      div().px(8).py(8).text_size(11.5).text_color(pal.inkSecondary).child("Loading installed system fonts…"),
                    ),
                  )
                  .when(!this.fontsLoading && filtered.length === 0, (el) =>
                    el.child(
                      div().px(8).py(8).text_size(11.5).text_color(pal.inkMuted).child("No matching fonts found"),
                    ),
                  )
                  .children(
                    filtered.slice(0, 200).map((family) => {
                      const isSel = activeFont === family;
                      return h_flex()
                        .id(`font-opt-${family}`)
                        .h(28)
                        .px(8)
                        .items_center()
                        .justify_between()
                        .rounded(RADIUS_XS)
                        .cursor_pointer()
                        .when(isSel, (el) => el.bg(pal.surface).border_1().border_color(pal.line))
                        .hover((s) => s.bg(pal.recessed))
                        .on_click((_e, clickCx) => applyFont(family, clickCx))
                        .child(
                          div()
                            .font_family(family)
                            .text_size(12)
                            .when(isSel, (el) => el.font_semibold())
                            .text_color(pal.inkPrimary)
                            .truncate()
                            .child(family),
                        )
                        .when(isSel, (el) =>
                          el.child(div().text_size(11).text_color(pal.instrumentGreen).child("✓")),
                        );
                    }),
                  ),
              ),
          )
          .child(
            v_flex()
              .p(10)
              .gap(4)
              .rounded(RADIUS_SM)
              .bg(pal.canvas)
              .border_1()
              .border_color(pal.line)
              .when(Boolean(activeFont), (el) => el.font_family(activeFont))
              .child(
                div()
                  .text_size(11)
                  .font_medium()
                  .text_color(pal.inkMuted)
                  .child("Preview"),
              )
              .child(
                div()
                  .text_size(cfg.chatFontSize)
                  .text_color(pal.inkPrimary)
                  .child("The quick brown fox jumps over 0123456789 — const ok = fn(x) => x !== null;"),
              ),
          ),
          )
      )
      .child(
        h_flex()
          .h(30)
          .px(12)
          .items_center()
          .justify_between()
          .bg(pal.canvas)
          .border_t(1)
          .border_color(pal.line)
          .child(div().text_size(11).text_color(pal.inkMuted).child("Changes apply immediately"))
          .child(renderFooterHint(t, "Esc", "Close")),
      );
  }

  // ---------------------------------------------------------------------------
  // Root render dispatch
  // ---------------------------------------------------------------------------
  render(cx) {
    const t = theme();
    const p = this.currentProps();
    const role = detectModalRole(p);

    if (role !== this.initializedRole && !this.deferredInitTimer && !this.isCheckMode) {
      this.deferredInitTimer = cx.timer.after(0, () => {
        this.deferredInitTimer = null;
        const latest = this.currentProps();
        const latestRole = detectModalRole(latest);
        if (latestRole !== this.initializedRole) {
          this.initForRole(latestRole, latest, cx);
          cx.notify();
        }
      });
    }

    switch (role) {
      case "confirm":
        return this.renderConfirm(t, p);
      case "prompt":
        return this.renderPrompt(t, p);
      case "toast":
        return this.renderToast(t, p);
      case "terminal-menu":
        return this.renderTerminalMenu(t, p);
      case "space-menu":
        return this.renderSpaceMenu(t, p);
      case "new-menu":
        return this.renderNewMenu(t, p);
      case "layout-settings":
        return this.renderLayoutSettings(t, p, cx);
      case "picker":
      default:
        return this.renderPicker(t, p);
    }
  }
}
