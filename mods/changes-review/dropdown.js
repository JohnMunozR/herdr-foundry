// Shared reusable GPUI dropdown trigger and adaptive shrink-wrapping popover component.
import { div, svg } from "gpui-kit";
import { v_flex, h_flex, Input, Scrollbar } from "gpui-base";
import {
  DEFAULT_REOPEN_GUARD_MS,
  DEFAULT_SEARCH_BAR_HEIGHT,
  computeDropdownMetrics,
  filterDropdownItems,
  shouldSuppressDropdownReopen,
} from "./dropdown-logic.js";
import {
  RADIUS_XS,
  RADIUS_SM,
  RADIUS_MD,
  resolveEditorialPalette,
  formatSectionLabel,
} from "./editorial-ui.js";

const dismissedAtByKey = new Map();
const MAX_DISMISS_TIMESTAMPS = 32;

function hasValue(val) {
  return val !== undefined && val !== null && val !== "";
}

function recordDropdownDismiss(guardKey) {
  if (!guardKey) return;
  const now = Date.now();
  dismissedAtByKey.set(guardKey, now);
  if (dismissedAtByKey.size > MAX_DISMISS_TIMESTAMPS) {
    for (const [k, ts] of dismissedAtByKey.entries()) {
      if (now - ts >= DEFAULT_REOPEN_GUARD_MS * 2 || dismissedAtByKey.size > MAX_DISMISS_TIMESTAMPS) {
        dismissedAtByKey.delete(k);
      }
      if (dismissedAtByKey.size <= MAX_DISMISS_TIMESTAMPS) break;
    }
  }
}

function consumeRecentDismiss(guardKey) {
  if (!guardKey || !dismissedAtByKey.has(guardKey)) return false;
  const closedAt = dismissedAtByKey.get(guardKey);
  dismissedAtByKey.delete(guardKey);
  return shouldSuppressDropdownReopen(closedAt, Date.now(), DEFAULT_REOPEN_GUARD_MS);
}

/**
 * Render a compact h(24) selector trigger button with optional icon, status LED,
 * truncated label, badge tag, and chevron.
 */
export function renderDropdownTrigger({
  id,
  isOpen = false,
  label = "",
  labelColor,
  fontMedium = true,
  badge,
  leftIcon,
  leftIconSize = 11,
  leftIconColor,
  dotColor,
  chevronIcon,
  maxW,
  flex1 = false,
  fullWidth = false,
  t,
  onClick,
} = {}) {
  const themeObj = t || {};
  const p = resolveEditorialPalette(themeObj);
  const hasBadge = hasValue(badge);
  const triggerKey = id || "dropdown-trigger";

  return h_flex()
    .when(Boolean(id), (el) => el.id(id))
    .when(!id && typeof onClick === "function", (el) => el.id("dropdown-trigger"))
    .h(24)
    .px(7)
    .gap(5)
    .min_w(0)
    .when(Boolean(flex1), (el) => el.flex_1())
    .when(Boolean(fullWidth), (el) => el.w_full())
    .when(typeof maxW === "number" && maxW > 0, (el) => el.max_w(maxW))
    .items_center()
    .rounded(RADIUS_SM)
    .border_1()
    .border_color(isOpen ? p.lineInk : p.lineStrong)
    .bg(p.surface)
    .cursor_pointer()
    .hover((s) => s.border_color(p.lineInk).bg(p.surface))
    .when(typeof onClick === "function", (el) =>
      el
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click((e, cx) => {
          cx.stop_propagation();
          if (!isOpen && consumeRecentDismiss(triggerKey)) return;
          onClick(e, cx);
        })
    )
    .when(Boolean(leftIcon), (el) =>
      el.child(
        svg(leftIcon)
          .size(leftIconSize)
          .flex_none()
          .text_color(leftIconColor || p.inkSecondary)
      )
    )
    .when(Boolean(dotColor), (el) =>
      el.child(div().w(6).h(6).rounded_full().flex_none().bg(dotColor))
    )
    .child(
      div()
        .flex_1()
        .min_w(0)
        .truncate()
        .text_size(11.5)
        .when(Boolean(fontMedium), (el) => el.font_medium())
        .text_color(labelColor || p.inkPrimary)
        .child(String(label ?? ""))
    )
    .when(hasBadge, (el) =>
      el.child(
        div()
          .flex_none()
          .px(4)
          .py(0.5)
          .rounded(RADIUS_XS)
          .bg(p.recessed)
          .border_1()
          .border_color(p.line)
          .text_size(9.5)
          .text_color(p.inkSecondary)
          .child(String(badge))
      )
    )
    .child(
      chevronIcon
        ? svg(chevronIcon).size(9).flex_none().text_color(p.inkMuted)
        : div().flex_none().text_size(9).text_color(p.inkMuted).child("▾")
    );
}

function renderDropdownItem(item, index, monoFont, themeObj, p) {
  if (!item || typeof item !== "object") return null;
  const kind = item.type || "option";

  if (kind === "divider") {
    return div()
      .when(Boolean(item.id), (el) => el.id(item.id))
      .h(1)
      .mx(4)
      .my(3)
      .bg(p.line)
      .flex_none();
  }

  if (kind === "section") {
    return div()
      .when(Boolean(item.id), (el) => el.id(item.id))
      .px(8)
      .pt(7)
      .pb(3)
      .flex_none()
      .text_size(11)
      .font_medium()
      .text_color(item.color || p.inkMuted)
      .truncate()
      .child(formatSectionLabel(item.label));
  }

  if (kind === "empty") {
    return h_flex()
      .when(Boolean(item.id), (el) => el.id(item.id))
      .min_h(item.height || 31)
      .px(8)
      .flex_none()
      .items_center()
      .text_size(12)
      .text_color(item.color || p.inkMuted)
      .child(div().flex_1().min_w(0).truncate().child(String(item.label ?? "No options")));
  }

  const hasSubline = hasValue(item.subline);
  const hasSublineBadge = hasValue(item.sublineBadge);
  const hasMeta = hasValue(item.meta);
  const hasBadge = hasValue(item.badge);
  const hasRightText = hasValue(item.rightText);
  const rowId = item.id || `dropdown-opt-${index}`;
  const isDisabled = Boolean(item.disabled);
  const isSelected = Boolean(item.selected);
  const rowMinH = item.height || (hasSubline ? 42 : 31);

  const primaryRow = h_flex()
    .min_w(0)
    .gap(6)
    .items_center()
    .child(
      div()
        .min_w(0)
        .truncate()
        .text_size(12)
        .when(isSelected, (el) => el.font_semibold())
        .when(!isSelected && Boolean(item.fontMedium), (el) => el.font_medium())
        .text_color(isDisabled ? p.inkMuted : (item.labelColor || p.inkPrimary))
        .child(String(item.label ?? ""))
    )
    .when(hasMeta, (el) =>
      el.child(
        div()
          .flex_none()
          .text_size(11)
          .text_color(item.metaColor || p.inkMuted)
          .child(String(item.meta))
      )
    );

  const centerNode = hasSubline
    ? v_flex()
        .flex_1()
        .min_w(0)
        .gap(1)
        .child(primaryRow)
        .child(
          h_flex()
            .min_w(0)
            .gap(5)
            .items_center()
            .child(
              div()
                .min_w(0)
                .truncate()
                .text_size(10.5)
                .text_color(item.sublineColor || p.inkMuted)
                .child(String(item.subline))
            )
            .when(hasSublineBadge, (el) =>
              el.child(
                div()
                  .flex_none()
                  .px(5)
                  .py(0.5)
                  .rounded(RADIUS_XS)
                  .bg(item.sublineBadgeBg || p.recessed)
                  .border_1()
                  .border_color(p.line)
                  .text_size(9.5)
                  .text_color(item.sublineBadgeColor || p.inkSecondary)
                  .child(String(item.sublineBadge))
              )
            )
        )
    : primaryRow.flex_1();

  return h_flex()
    .id(rowId)
    .flex_none()
    .min_h(rowMinH)
    .px(8)
    .py(hasSubline ? 4 : 0)
    .gap(8)
    .items_center()
    .rounded(RADIUS_XS)
    .when(!isDisabled, (el) =>
      el
        .cursor_pointer()
        .when(isSelected, (s) => s.bg(p.recessed))
        .hover((s) => s.bg(p.recessed))
        .when(typeof item.onSelect === "function", (s) =>
          s.on_click((e, cx) => {
            cx.stop_propagation();
            item.onSelect(e, cx);
          })
        )
    )
    .when(Boolean(item.dotColor), (el) =>
      el.child(div().w(6).h(6).rounded_full().flex_none().bg(item.dotColor))
    )
    .when(!item.dotColor && isSelected, (el) =>
      el.child(div().w(6).h(6).rounded_full().flex_none().bg(p.instrumentGreen))
    )
    .when(Boolean(item.icon), (el) =>
      el.child(
        svg(item.icon)
          .size(item.iconSize || 13)
          .flex_none()
          .text_color(item.iconColor || p.inkSecondary)
      )
    )
    .child(centerNode)
    .when(hasBadge, (el) =>
      el.child(
        div()
          .flex_none()
          .px(5)
          .py(0.5)
          .rounded(RADIUS_XS)
          .bg(item.badgeBg || p.recessed)
          .border_1()
          .border_color(p.line)
          .text_size(10)
          .text_color(item.badgeColor || p.inkSecondary)
          .child(String(item.badge))
      )
    )
    .when(hasRightText, (el) =>
      el.child(
        div()
          .flex_none()
          .when(item.rightMono !== false, (d) => d.font_family(monoFont))
          .text_size(11)
          .text_color(item.rightColor || p.inkMuted)
          .child(String(item.rightText))
      )
    );
}

/**
 * Render an overlay-backed floating dropdown popover that shrink-wraps cleanly
 * for short lists and activates bounded GPUI scrolling only when needed.
 */
export function renderDropdownPopover({
  overlayId = "dropdown-overlay",
  menuId = "dropdown-menu",
  triggerId,
  top = 40,
  left = 10,
  right = 10,
  anchor = "left",
  minWidth = 180,
  maxWidth = 340,
  maxHeight = 320,
  panelWidth = 420,
  marginX = 20,
  items = [],
  header = null,
  headerHeight = 34,
  headerTitle = "",
  search = null,
  scrollHandle = null,
  monoFont = "monospace",
  t,
  onClose,
} = {}) {
  const themeObj = t || {};
  const p = resolveEditorialPalette(themeObj);
  const resolvedMenuId = menuId || "dropdown-menu";
  const rawItems = Array.isArray(items) ? items : [];
  const hasSearch = Boolean(search && search.inputState);
  const searchQuery = hasSearch ? String(search.value ?? "") : "";
  const listItems = hasSearch
    ? filterDropdownItems(rawItems, searchQuery, {
        emptyId: `${resolvedMenuId}-empty`,
        emptyLabel: search.emptyLabel || "No matches",
      })
    : rawItems;
  const hasHeader = Boolean(header);
  const fixedHeaderH = hasHeader && Number.isFinite(headerHeight) && headerHeight > 0 ? headerHeight : 0;
  const searchBarH = hasSearch
    ? (Number.isFinite(Number(search.height)) && Number(search.height) > 0 ? Number(search.height) : DEFAULT_SEARCH_BAR_HEIGHT)
    : 0;
  const totalTopChromeH = fixedHeaderH + searchBarH;
  const guardKey = triggerId || menuId || overlayId || "dropdown-trigger";
  const metrics = computeDropdownMetrics({
    items: listItems,
    panelWidth,
    minWidth,
    maxWidth,
    maxHeight,
    marginX,
    chromeTopHeight: totalTopChromeH,
    headerTitle,
  });

  const children = [];
  if (listItems.length === 0) {
    children.push(
      renderDropdownItem({ type: "empty", id: `${resolvedMenuId}-empty`, label: "No options" }, 0, monoFont, themeObj, p)
    );
  } else {
    for (let i = 0; i < listItems.length; i += 1) {
      const node = renderDropdownItem(listItems[i], i, monoFont, themeObj, p);
      if (node) children.push(node);
    }
  }

  const hasTopChrome = hasHeader || hasSearch;
  const scrollAreaId = `${resolvedMenuId}-scroll`;
  const scrollViewportH = Math.max(48, metrics.bodyHeight - totalTopChromeH);
  const innerScrollViewportH = hasTopChrome ? scrollViewportH : Math.max(48, scrollViewportH - 8);
  const hasSearchText = Boolean(searchQuery.trim());

  const searchBarNode = hasSearch
    ? h_flex()
        .id(`${resolvedMenuId}-search-bar`)
        .h(searchBarH)
        .w_full()
        .flex_none()
        .px(5)
        .py(5)
        .items_center()
        .bg(p.canvas)
        .border_b(1)
        .border_color(p.line)
        .child(
          h_flex()
            .id(`${resolvedMenuId}-search-box`)
            .flex_1()
            .min_w(0)
            .h(Math.max(22, searchBarH - 12))
            .px(6)
            .gap(4)
            .items_center()
            .rounded(RADIUS_SM)
            .border_1()
            .border_color(search.focused ? p.lineInk : p.lineStrong)
            .bg(p.surface)
            .cursor_text()
            .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
            .child(
              Input.new(search.inputState)
                .flex_1()
                .min_w(0)
                .h_full()
                .text_size(11.5)
                .text_color(p.inkPrimary)
            )
            .when(hasSearchText && typeof search.onClear === "function", (el) =>
              el.child(
                h_flex()
                  .id(`${resolvedMenuId}-search-clear`)
                  .h(16)
                  .w(16)
                  .flex_none()
                  .items_center()
                  .justify_center()
                  .rounded(RADIUS_XS)
                  .text_size(11)
                  .text_color(p.inkMuted)
                  .cursor_pointer()
                  .hover((s) => s.bg(p.recessed).text_color(p.inkPrimary))
                  .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
                  .on_click((e, cx) => {
                    cx.stop_propagation();
                    search.onClear(e, cx);
                  })
                  .child("×")
              )
            )
        )
    : null;

  return div()
    .id(overlayId || "dropdown-overlay")
    .absolute()
    .inset_0()
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_scroll_wheel((_e, cx) => cx.stop_propagation())
    .on_click((e, cx) => {
      cx.stop_propagation();
      recordDropdownDismiss(guardKey);
      if (typeof onClose === "function") onClose(e, cx);
    })
    .child(
      v_flex()
        .id(resolvedMenuId)
        .absolute()
        .top(top)
        .when(anchor === "right", (el) => el.right(right))
        .when(anchor !== "right", (el) => el.left(left))
        .w(metrics.width)
        .rounded(RADIUS_MD)
        .bg(p.surface)
        .border_1()
        .border_color(p.lineStrong)
        .shadow_lg()
        .when(!hasTopChrome, (el) => el.p(4))
        .overflow_hidden()
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_scroll_wheel((_e, cx) => cx.stop_propagation())
        .on_click((_e, cx) => cx.stop_propagation())
        .when(hasHeader, (el) => el.child(header))
        .when(hasSearch, (el) => el.child(searchBarNode))
        .child(
          metrics.shouldScroll === true
            ? div()
                .relative()
                .w_full()
                .h(innerScrollViewportH)
                .overflow_hidden()
                .child(
                  v_flex()
                    .id(scrollAreaId)
                    .size_full()
                    .overflow_y_scroll()
                    .when(Boolean(scrollHandle), (s) => s.track_scroll(scrollHandle))
                    .when(hasTopChrome, (s) => s.pt(4).pb(4).pl(4).pr(13))
                    .when(!hasTopChrome, (s) => s.pr(9))
                    .gap(1)
                    .children(children)
                )
                .child(
                  div()
                    .absolute()
                    .when(hasTopChrome, (s) => s.top(4).bottom(4).right(3))
                    .when(!hasTopChrome, (s) => s.top(0).bottom(0).right(0))
                    .w(8)
                    .child(Scrollbar.vertical(scrollAreaId).absolute().inset_0())
                )
            : v_flex()
                .w_full()
                .when(hasTopChrome, (el) => el.p(4))
                .gap(1)
                .children(children)
        )
    );
}
