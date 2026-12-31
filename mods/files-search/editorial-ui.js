// Shared GPUI instrument UI primitives (Open Factory / Teenage Engineering Design System).
// Synced across consuming mods via scripts/sync-shared.mjs & install.sh.
import { div, svg, PathBuilder } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import {
  RADIUS_XS,
  RADIUS_SM,
  RADIUS_MD,
  GODDARD_MARK_ICON,
  resolveEditorialPalette,
  resolveEditorialFonts,
  resolveSignalPetFrame,
  resolveGoddardMascotFrame,
  computeGoddardMascotGeometry,
  formatSectionLabel,
} from "./editorial-ui-logic.js";

export {
  RADIUS_XS,
  RADIUS_SM,
  RADIUS_MD,
  GODDARD_MARK_ICON,
  GODDARD_MASCOT_ICON_FILES,
  MASCOT_FRAME_MS,
  MASCOT_CELEBRATE_MS,
  MASCOT_DOCK_DURATION_MS,
  MASCOT_DOCK_ENTER_MS,
  MASCOT_DOCK_EXIT_MS,
  MASCOT_DOCK_STRIP_HEIGHT,
  resolveEditorialPalette,
  resolveEditorialFonts,
  resolveSignalPetFrame,
  resolveGoddardMascotFrame,
  resolveNewSessionMascotState,
  resolveDockedMascotState,
  createGoddardMascotRig,
  stepGoddardMascotRig,
  computeGoddardMascotGeometry,
  computeMascotDockFlight,
  stepMascotDockPresence,
  computeMascotDockPresenceStyle,
  formatSectionLabel,
  withHexAlpha,
  nextEditorialThemeName,
  formatEditorialQueryTitle,
  extractSourceCardsFromTools,
  EDITORIAL_THEME_DARK,
  EDITORIAL_THEME_LIGHT,
} from "./editorial-ui-logic.js";

/**
 * Hardware circular LED indicator (8x8px default, 999px radius reserved strictly for LEDs).
 * Tones: 'green' (passed/ready), 'red' (attention/failed), 'pulse' (running), 'hollow' (queued/idle).
 */
export function renderHardwareLed({
  tone = "hollow",
  size = 8,
  palette,
  t,
} = {}) {
  const p = palette || resolveEditorialPalette(t);
  const dot = div().w(size).h(size).rounded_full().flex_shrink_0();
  if (tone === "green") return dot.bg(p.instrumentGreen);
  if (tone === "pulse") return dot.bg(p.working || p.signalRed);
  if (tone === "red") return dot.bg(p.faultRed || p.blocked || p.signalRed);
  return dot.border(1.5).border_color(p.lineStrong);
}

/**
 * Quiet status tag pairing a hardware LED with sentence-case text (never boxed neon pills).
 */
export function renderStateTag({
  label,
  tone = "hollow",
  palette,
  t,
  sansFont,
} = {}) {
  const p = palette || resolveEditorialPalette(t);
  const textColor = tone === "green"
    ? p.instrumentGreenInk
    : tone === "pulse"
      ? p.signalRedInk
      : tone === "red"
        ? (p.faultRedInk || p.error || p.signalRedInk)
        : p.inkSecondary;
  return h_flex()
    .items_center()
    .gap(6)
    .flex_shrink_0()
    .child(renderHardwareLed({ tone, size: 7, palette: p }))
    .child(
      div()
        .when(Boolean(sansFont), (el) => el.font_family(sansFont))
        .text_size(12)
        .font_medium()
        .text_color(textColor)
        .child(String(label || ""))
    );
}

/**
 * Tactile hardware-inspired key button (4px radius, crisp 1px border).
 * Variants: 'red' (primary create/start), 'green' (confirm/approve), 'neutral' (secondary), 'ghost' (quiet chrome).
 */
export function renderKeyButton({
  id,
  label,
  variant = "neutral",
  size = "sm",
  disabled = false,
  iconEl = null,
  rightEl = null,
  tooltip = null,
  palette,
  t,
  sansFont,
  onClick,
} = {}) {
  const p = palette || resolveEditorialPalette(t);
  const isIcon = size === "icon";
  const height = size === "md" ? 30 : isIcon ? 26 : 24;
  const padX = size === "md" ? 12 : isIcon ? 0 : 9;
  const textSize = size === "md" ? 12.5 : 11.5;

  let btn = h_flex()
    .items_center()
    .justify_center()
    .h(height)
    .when(isIcon, (el) => el.w(height))
    .when(!isIcon, (el) => el.px(padX).gap(6))
    .flex_shrink_0()
    .rounded(RADIUS_SM)
    .when(Boolean(sansFont), (el) => el.font_family(sansFont))
    .text_size(textSize);

  if (variant === "red") {
    btn = btn
      .bg(p.signalRed)
      .border_1()
      .border_color(p.signalRed)
      .font_semibold()
      .text_color(p.accentForeground);
  } else if (variant === "green") {
    btn = btn
      .bg(p.instrumentGreen)
      .border_1()
      .border_color(p.instrumentGreen)
      .font_semibold()
      .text_color(p.accentForeground);
  } else if (variant === "ghost") {
    btn = btn
      .font_medium()
      .text_color(p.inkSecondary);
  } else {
    btn = btn
      .bg(p.surface)
      .border_1()
      .border_color(p.lineStrong)
      .font_medium()
      .text_color(p.inkPrimary);
  }

  if (disabled) {
    btn = btn.opacity(0.4);
  } else {
    btn = btn.cursor_pointer();
    if (variant === "ghost") {
      btn = btn.hover((s) => s.bg(p.recessed).text_color(p.inkPrimary));
    } else if (variant === "neutral") {
      btn = btn.hover((s) => s.border_color(p.lineInk).bg(p.surface));
    } else {
      btn = btn.hover((s) => s.opacity(0.92));
    }
    if (typeof onClick === "function") btn = btn.on_click(onClick);
  }

  if (id) btn = btn.id(id);
  if (tooltip) btn = btn.tooltip(tooltip);
  if (iconEl) btn = btn.child(iconEl);
  if (label !== undefined && label !== null && label !== "") btn = btn.child(String(label));
  if (rightEl) btn = btn.child(rightEl);
  return btn;
}

/**
 * Recessed segmented rocker switch for 2-4 immediate mode choices.
 */
export function renderRocker({
  id,
  items = [],
  palette,
  t,
  sansFont,
  size = "sm",
} = {}) {
  const p = palette || resolveEditorialPalette(t);
  const itemH = size === "md" ? 24 : 20;
  const itemPx = size === "md" ? 10 : 8;
  const textSize = size === "md" ? 12 : 11;

  let tray = h_flex()
    .items_center()
    .p(2)
    .gap(2)
    .rounded(RADIUS_SM)
    .bg(p.recessed)
    .border_1()
    .border_color(p.line)
    .flex_shrink_0();
  if (id) tray = tray.id(id);

  for (const item of items) {
    if (!item) continue;
    const isActive = Boolean(item.active);
    let seg = h_flex()
      .items_center()
      .justify_center()
      .h(itemH)
      .px(itemPx)
      .gap(5)
      .rounded(RADIUS_XS)
      .when(Boolean(sansFont), (el) => el.font_family(sansFont))
      .text_size(textSize)
      .cursor_pointer()
      .when(isActive, (el) =>
        el
          .bg(p.surface)
          .border_1()
          .border_color(p.line)
          .font_semibold()
          .text_color(p.inkPrimary)
      )
      .when(!isActive, (el) =>
        el
          .font_medium()
          .text_color(p.inkSecondary)
          .hover((s) => s.text_color(p.inkPrimary))
      );
    if (item.id) seg = seg.id(item.id);
    if (item.tooltip) seg = seg.tooltip(item.tooltip);
    if (typeof item.onClick === "function") seg = seg.on_click(item.onClick);
    if (item.dotTone) seg = seg.child(renderHardwareLed({ tone: item.dotTone, size: 6, palette: p }));
    if (item.iconEl) seg = seg.child(item.iconEl);
    if (item.label) seg = seg.child(String(item.label));
    tray = tray.child(seg);
  }
  return tray;
}

/**
 * Calm 1px-bordered inline callout / approval strip (default | red | green).
 */
export function renderInstrumentBanner({
  tone = "default",
  title,
  subtitle,
  leftEl = null,
  rightEl = null,
  palette,
  t,
  sansFont,
} = {}) {
  const p = palette || resolveEditorialPalette(t);
  const bg = tone === "red"
    ? p.signalRedSoft
    : tone === "green"
      ? p.instrumentGreenSoft
      : p.canvas;
  const border = tone === "red"
    ? p.signalRedLine
    : tone === "green"
      ? p.instrumentGreenLine
      : p.line;

  return h_flex()
    .w_full()
    .items_center()
    .justify_between()
    .gap(12)
    .px(12)
    .py(9)
    .rounded(RADIUS_SM)
    .bg(bg)
    .border_1()
    .border_color(border)
    .child(
      h_flex()
        .flex_1()
        .min_w(0)
        .items_center()
        .gap(8)
        .when(Boolean(leftEl), (el) => el.child(leftEl))
        .child(
          v_flex()
            .flex_1()
            .min_w(0)
            .gap(2)
            .when(Boolean(title), (el) =>
              el.child(
                div()
                  .when(Boolean(sansFont), (d) => d.font_family(sansFont))
                  .text_size(12.5)
                  .font_semibold()
                  .text_color(p.inkPrimary)
                  .child(String(title))
              )
            )
            .when(Boolean(subtitle), (el) =>
              el.child(
                div()
                  .when(Boolean(sansFont), (d) => d.font_family(sansFont))
                  .text_size(11.5)
                  .text_color(p.inkSecondary)
                  .child(String(subtitle))
              )
            )
        )
    )
    .when(Boolean(rightEl), (el) => el.child(rightEl));
}

/**
 * Render the monochrome line-art mascot "Nodo Antena" (Signal Sprite)
 * with explicit 2-state synchronization ('idle' | 'thinking') and zero layout shift.
 */
export function renderSignalPet({
  modName,
  state = "idle",
  tick = 0,
  size = 28,
  palette,
  t,
}) {
  const p = palette || resolveEditorialPalette(t);
  const frame = resolveSignalPetFrame(state, tick);
  const iconPath = `mods/${modName}/icons/${frame.file}`;
  const color = frame.isThinking ? p.signalRed : p.inkPrimary;
  return div()
    .flex()
    .items_center()
    .justify_center()
    .w(size)
    .h(size)
    .flex_shrink_0()
    .child(svg(iconPath).size(size).text_color(color));
}

/**
 * Render the monochrome theme-adaptive Goddard UFO brand mark.
 */
export function renderGoddardMark({
  modName = "goddard-sidebar",
  size = 20,
  color,
  palette,
  t,
} = {}) {
  const p = palette || resolveEditorialPalette(t);
  return svg(`mods/${modName}/icons/${GODDARD_MARK_ICON}`)
    .size(size)
    .flex_none()
    .text_color(color || p.signalRed);
}

function buildGpuiPath(builder, paths) {
  for (let i = 0; i < paths.length; i += 1) {
    const cmds = paths[i];
    for (let j = 0; j < cmds.length; j += 1) {
      const cmd = cmds[j];
      if (cmd.op === "M") {
        builder.move_to(cmd.x, cmd.y);
      } else if (cmd.op === "L") {
        builder.line_to(cmd.x, cmd.y);
      } else if (cmd.op === "Q") {
        // GPUI curve_to takes (to_x, to_y, control_x, control_y)
        builder.curve_to(cmd.x, cmd.y, cmd.cx, cmd.cy);
      } else if (cmd.op === "C") {
        // GPUI cubic_bezier_to takes (to_x, to_y, control_a_x, control_a_y, control_b_x, control_b_y)
        builder.cubic_bezier_to(cmd.x, cmd.y, cmd.c1x, cmd.c1y, cmd.c2x, cmd.c2y);
      } else if (cmd.op === "Z") {
        builder.close();
      }
    }
  }
  return builder;
}

/**
 * Render the monochrome theme-adaptive Goddard UFO mascot
 * using a continuous parametric vector rig painted via GPUI PathBuilder + window.paint_path.
 * Keeps a single constant color across all actions (no abrupt state-based color shifts).
 */
export function renderGoddardMascot({
  modName = "agent-chat",
  state = "idle",
  tick = 0,
  rig = null,
  size = 72,
  color,
  palette,
  t,
} = {}) {
  const p = palette || resolveEditorialPalette(t);
  const resolvedColor = color || p.inkSecondary;
  const paintPath = globalThis.window?.paint_path;
  if (
    typeof paintPath === "function" &&
    typeof PathBuilder?.stroke === "function" &&
    typeof PathBuilder?.fill === "function"
  ) {
    const geom = computeGoddardMascotGeometry(rig || state, size);
    const strokePath = buildGpuiPath(PathBuilder.stroke(geom.strokeWidth), geom.strokePaths).build();
    const fillPath = buildGpuiPath(PathBuilder.fill(), geom.fillPaths).build();
    return div()
      .relative()
      .w(geom.size)
      .h(geom.size)
      .flex_shrink_0()
      .child(paintPath(strokePath, resolvedColor).absolute().inset_0())
      .child(paintPath(fillPath, resolvedColor).absolute().inset_0());
  }
  const frame = resolveGoddardMascotFrame(state, tick);
  return div()
    .flex()
    .items_center()
    .justify_center()
    .w(size)
    .h(size)
    .flex_shrink_0()
    .child(svg(`mods/${modName}/icons/${frame.file}`).size(size).text_color(resolvedColor));
}

/**
 * Calm sentence-case section label with compact tabular mono count chip.
 */
export function renderEditorialSectionLabel({
  text,
  count,
  palette,
  t,
  sansFont,
  monoFont,
  rightEl,
}) {
  const p = palette || resolveEditorialPalette(t);
  const row = h_flex()
    .items_center()
    .justify_between()
    .gap(8)
    .child(
      h_flex()
        .items_center()
        .gap(6)
        .min_w(0)
        .child(
          div()
            .when(Boolean(sansFont || monoFont), (el) => el.font_family(sansFont || monoFont))
            .text_size(12)
            .font_medium()
            .text_color(p.inkMuted)
            .child(formatSectionLabel(text))
        )
        .when(count !== undefined && count !== null && count !== "", (el) =>
          el.child(
            div()
              .when(Boolean(monoFont), (d) => d.font_family(monoFont))
              .text_size(10)
              .px(5)
              .py(0.5)
              .rounded(RADIUS_XS)
              .bg(p.recessed)
              .border_1()
              .border_color(p.line)
              .text_color(p.inkSecondary)
              .child(String(count))
          )
        )
    );
  if (rightEl) row.child(rightEl);
  return row;
}

/**
 * Machined verified source / tool tile (4px radius, 1px hairline, Four Voices status).
 */
export function renderSourceCard({
  id,
  index,
  title,
  domain,
  status = "done",
  palette,
  t,
  sansFont,
  monoFont,
  onClick,
}) {
  const p = palette || resolveEditorialPalette(t);
  const isRunning = status === "running";
  const isError = status === "error";
  const borderColor = isError || isRunning ? p.signalRedLine : p.line;

  let card = v_flex()
    .flex_1()
    .min_w(0)
    .px(10)
    .py(8)
    .gap(6)
    .rounded(RADIUS_SM)
    .bg(isError ? p.signalRedSoft : p.canvas)
    .border_1()
    .border_color(borderColor)
    .cursor_pointer()
    .hover((s) => s.bg(p.surface).border_color(isError || isRunning ? p.signalRed : p.lineInk))
    .child(
      div()
        .w_full()
        .min_w(0)
        .when(Boolean(sansFont), (el) => el.font_family(sansFont))
        .text_size(12)
        .font_medium()
        .text_color(p.inkPrimary)
        .truncate()
        .child(String(title || ""))
    )
    .child(
      h_flex()
        .items_center()
        .gap(6)
        .min_w(0)
        .child(
          div()
            .flex()
            .items_center()
            .justify_center()
            .w(16)
            .h(16)
            .rounded(RADIUS_XS)
            .bg(isRunning || isError ? p.signalRedSoft : p.recessed)
            .border_1()
            .border_color(isRunning || isError ? p.signalRedLine : p.line)
            .when(Boolean(monoFont), (el) => el.font_family(monoFont))
            .text_size(9.5)
            .text_color(isRunning || isError ? p.signalRedInk : p.inkPrimary)
            .flex_shrink_0()
            .child(String(index))
        )
        .child(
          div()
            .flex_1()
            .min_w(0)
            .when(Boolean(monoFont), (el) => el.font_family(monoFont))
            .text_size(10.5)
            .text_color(isError || isRunning ? p.signalRedInk : p.inkMuted)
            .truncate()
            .child(String(domain || ""))
        )
    );

  if (id) card = card.id(id);
  if (onClick) card = card.on_click(onClick);
  return card;
}

/**
 * Crisp inline citation square micro-tag (3px radius, never pill).
 */
export function renderCitationPill({
  id,
  index,
  palette,
  t,
  monoFont,
  onClick,
}) {
  const p = palette || resolveEditorialPalette(t);
  let tag = div()
    .flex()
    .items_center()
    .justify_center()
    .min_w(17)
    .h(17)
    .px(4)
    .rounded(RADIUS_XS)
    .bg(p.recessed)
    .border_1()
    .border_color(p.lineStrong)
    .when(Boolean(monoFont), (el) => el.font_family(monoFont))
    .text_size(10)
    .text_color(p.inkSecondary)
    .cursor_pointer()
    .hover((s) => s.border_color(p.lineInk).text_color(p.inkPrimary))
    .child(String(index));
  if (id) tag = tag.id(id);
  if (onClick) tag = tag.on_click(onClick);
  return tag;
}

/**
 * Calm industrial empty state with crisp sans heading, quiet subtitle, and optional CTA key.
 */
export function renderEditorialEmptyState({
  title,
  subtitle,
  mediaEl = null,
  palette,
  t,
  sansFont,
  actionEl,
}) {
  const p = palette || resolveEditorialPalette(t);
  return v_flex()
    .flex_1()
    .size_full()
    .items_center()
    .justify_center()
    .gap(6)
    .px(24)
    .when(Boolean(mediaEl), (el) => el.child(div().pb(6).child(mediaEl)))
    .child(
      div()
        .when(Boolean(sansFont), (el) => el.font_family(sansFont))
        .text_size(16)
        .font_semibold()
        .text_color(p.inkPrimary)
        .child(String(title || ""))
    )
    .when(Boolean(subtitle), (el) =>
      el.child(
        div()
          .when(Boolean(sansFont), (d) => d.font_family(sansFont))
          .text_size(12.5)
          .text_color(p.inkSecondary)
          .child(String(subtitle))
      )
    )
    .when(Boolean(actionEl), (el) => el.child(div().pt(8).child(actionEl)));
}
