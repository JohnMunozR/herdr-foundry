// Interactive GPUI code viewer and symbol-navigation rendering components.
import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { syntaxTokenStyle } from "./code-syntax.js";
import { BLAME_GUTTER_WIDTH, formatBlameGutterEntry } from "./git-blame-logic.js";
import { renderDropdownPopover } from "./dropdown.js";
import { computeDropdownMetrics, computeAnchoredPopoverPosition } from "./dropdown-logic.js";
import {
  isNavModifierActive,
  buildDisambiguationDropdownItems,
  buildDisambiguationHeaderMeta,
  computeWindowedViewerSlice,
  computeScrollbarMetrics,
  resolveWheelLineDelta,
} from "./search-logic.js";
import {
  RADIUS_XS,
  RADIUS_SM,
  RADIUS_MD,
  resolveEditorialPalette,
  resolveEditorialFonts,
  formatSectionLabel,
} from "./editorial-ui.js";

export const CODE_VIEWER_LINE_HEIGHT = 20;
let pendingTokenPointerDown = null;

/**
 * Compute responsive monospace line-number gutter width from logical line count.
 */
export function computeCodeGutterWidth(totalLines = 1) {
  const digits = Math.max(2, String(Math.max(1, Number(totalLines) || 1)).length);
  return Math.max(40, digits * 8 + 18);
}

function appendQueryMatchedChunks(targetChildren, text, query, style, t, monoFont, isTargetSymbolMatch, palette = null) {
  const p = palette || resolveEditorialPalette(t);
  if (!query || !text) {
    targetChildren.push(
      div()
        .flex_none()
        .whitespace_nowrap()
        .text_size(11.5)
        .font_family(monoFont)
        .when(Boolean(style.bold), el => el.font_semibold())
        .text_color(style.color)
        .when(isTargetSymbolMatch, el => el.bg(p.signalRed).text_color(p.accentForeground).rounded(2).px(1).font_semibold())
        .child(text)
    );
    return;
  }

  const lowerText = text.toLowerCase();
  const lowerQuery = String(query).toLowerCase();
  if (!lowerQuery) {
    targetChildren.push(
      div()
        .flex_none()
        .whitespace_nowrap()
        .text_size(11.5)
        .font_family(monoFont)
        .when(Boolean(style.bold), el => el.font_semibold())
        .text_color(style.color)
        .child(text)
    );
    return;
  }

  let cursor = 0;
  let matchIdx = lowerText.indexOf(lowerQuery, cursor);
  if (matchIdx === -1) {
    targetChildren.push(
      div()
        .flex_none()
        .whitespace_nowrap()
        .text_size(11.5)
        .font_family(monoFont)
        .when(Boolean(style.bold), el => el.font_semibold())
        .text_color(style.color)
        .when(isTargetSymbolMatch, el => el.bg(p.signalRed).text_color(p.accentForeground).rounded(2).px(1).font_semibold())
        .child(text)
    );
    return;
  }

  while (matchIdx !== -1) {
    if (matchIdx > cursor) {
      targetChildren.push(
        div()
          .flex_none()
          .whitespace_nowrap()
          .text_size(11.5)
          .font_family(monoFont)
          .when(Boolean(style.bold), el => el.font_semibold())
          .text_color(style.color)
          .child(text.slice(cursor, matchIdx))
      );
    }
    targetChildren.push(
      div()
        .flex_none()
        .whitespace_nowrap()
        .text_size(11.5)
        .font_family(monoFont)
        .font_semibold()
        .rounded(2)
        .bg(p.signalRed)
        .text_color(p.accentForeground)
        .child(text.slice(matchIdx, matchIdx + lowerQuery.length))
    );
    cursor = matchIdx + lowerQuery.length;
    matchIdx = lowerText.indexOf(lowerQuery, cursor);
  }

  if (cursor < text.length) {
    targetChildren.push(
      div()
        .flex_none()
        .whitespace_nowrap()
        .text_size(11.5)
        .font_family(monoFont)
        .when(Boolean(style.bold), el => el.font_semibold())
        .text_color(style.color)
        .child(text.slice(cursor))
    );
  }
}

/**
 * Render wrapped syntax segments with optional `Ctrl/Cmd+Hover` underline and `Ctrl/Cmd+Click` symbol navigation.
 */
export function renderInteractiveTokenSegments({
  t,
  segments,
  query = "",
  isTargetLine = false,
  baseTarget = true,
  highlightSymbol = "",
  targetCol = null,
  monoFont = "monospace",
  ctrlHeld = false,
  hoveredTokenKey = null,
  idPrefix = "cv",
  lineNum = 1,
  wrapIdx = 0,
  fillWidth = false,
  onTokenHover = null,
  onTokenClick = null,
}) {
  const p = resolveEditorialPalette(t);
  const rowChildren = [];
  if (!Array.isArray(segments) || segments.length === 0) {
    rowChildren.push(div().flex_none().whitespace_nowrap().text_size(11.5).font_family(monoFont).child("\u00a0"));
  } else {
    for (let idx = 0; idx < segments.length; idx += 1) {
      const seg = segments[idx];
      const kind = seg?.[0] || "plain";
      const segText = seg?.[1] || "";
      const meta = seg?.[2] || null;
      if (!segText) continue;

      const style = syntaxTokenStyle(kind, t, baseTarget);
      const isNavigable = Boolean(meta?.nav && typeof onTokenClick === "function");
      const isCandidateTarget = Boolean(isTargetLine && highlightSymbol && segText === highlightSymbol);
      const tokenCol = (isNavigable || isCandidateTarget) && Number.isFinite(Number(meta?.col))
        ? Number(meta.col)
        : 1;
      const tokenKey = isNavigable ? `${idPrefix}:${lineNum}:${tokenCol}:${segText}` : "";
      const isHoveredNav = Boolean(isNavigable && ctrlHeld && hoveredTokenKey === tokenKey);
      const isNavTargetMatch = Boolean(
        isCandidateTarget &&
        (!targetCol || tokenCol === Number(targetCol))
      );

      if (!isNavigable) {
        appendQueryMatchedChunks(rowChildren, segText, query, style, t, monoFont, isNavTargetMatch, p);
        continue;
      }

      const tokenEl = h_flex()
        .id(`${idPrefix}-tok-${lineNum}-${wrapIdx}-${idx}`)
        .flex_none()
        .items_center()
        .whitespace_nowrap()
        .text_size(11.5)
        .font_family(monoFont)
        .when(Boolean(style.bold) && !isNavTargetMatch, el => el.font_semibold())
        .when(isNavTargetMatch && !isHoveredNav, el =>
          el
            .bg(p.signalRed)
            .text_color(p.accentForeground)
            .rounded(2)
            .font_semibold()
        )
        .when(isHoveredNav, el =>
          el
            .cursor_pointer()
            .underline()
            .text_color(p.signalRedInk)
        )
        .on_hover((hovered, cx) => {
          onTokenHover?.(hovered ? tokenKey : null, tokenKey, cx);
        })
        .on_mouse_down("left", (e, _cx) => {
          pendingTokenPointerDown = {
            key: tokenKey,
            bounds: e?.bounds || null,
            position: e?.position || null,
          };
        })
        .on_click((e, cx) => {
          const mods = e?.modifiers || e;
          if (!isNavModifierActive(mods) && !ctrlHeld) return;
          cx?.stop_propagation?.();
          const downMeta = pendingTokenPointerDown?.key === tokenKey ? pendingTokenPointerDown : null;
          pendingTokenPointerDown = null;
          onTokenClick(
            {
              line: lineNum,
              col: tokenCol,
              symbol: segText,
              tokenKey,
              bounds: downMeta?.bounds || e?.bounds || null,
              position: downMeta?.position || null,
            },
            e,
            cx,
          );
        });

      const innerStyle = isHoveredNav
        ? { ...style, color: p.signalRedInk }
        : isNavTargetMatch
          ? { ...style, color: p.accentForeground, bold: true }
          : style;
      const innerChunks = [];
      appendQueryMatchedChunks(innerChunks, segText, query, innerStyle, t, monoFont, false, p);
      rowChildren.push(tokenEl.children(innerChunks));
    }
  }

  return h_flex()
    .when(fillWidth, el => el.flex_1().min_w(0).overflow_hidden())
    .items_center()
    .children(rowChildren);
}

/**
 * Render `#main` code-viewer navigation controls (`<-`, `->`, `Copy`, `Select Text`).
 */
export function renderViewerNavToolbar({
  t,
  canBack = false,
  canForward = false,
  selectTextMode = false,
  copiedFile = false,
  hasFile = false,
  onBack = null,
  onForward = null,
  onCopyFile = null,
  onToggleSelectText = null,
}) {
  const p = resolveEditorialPalette(t);
  return h_flex()
    .flex_none()
    .items_center()
    .gap(5)
    .child(
      h_flex()
        .items_center()
        .gap(3)
        .child(
          div()
            .id("viewer-nav-back")
            .h(22)
            .px(7)
            .rounded(RADIUS_SM)
            .flex()
            .items_center()
            .justify_center()
            .border_1()
            .border_color(p.lineStrong)
            .bg(p.surface)
            .text_size(11.5)
            .text_color(canBack ? p.inkPrimary : p.inkMuted)
            .when(!canBack, el => el.opacity(0.45))
            .when(canBack && typeof onBack === "function", el =>
              el
                .cursor_pointer()
                .hover(s => s.border_color(p.lineInk).bg(p.surface))
                .on_click((_e, cx) => onBack(cx))
            )
            .child("←")
        )
        .child(
          div()
            .id("viewer-nav-forward")
            .h(22)
            .px(7)
            .rounded(RADIUS_SM)
            .flex()
            .items_center()
            .justify_center()
            .border_1()
            .border_color(p.lineStrong)
            .bg(p.surface)
            .text_size(11.5)
            .text_color(canForward ? p.inkPrimary : p.inkMuted)
            .when(!canForward, el => el.opacity(0.45))
            .when(canForward && typeof onForward === "function", el =>
              el
                .cursor_pointer()
                .hover(s => s.border_color(p.lineInk).bg(p.surface))
                .on_click((_e, cx) => onForward(cx))
            )
            .child("→")
        )
    )
    .when(hasFile, el =>
      el
        .child(
          div()
            .id("viewer-copy-file-btn")
            .h(22)
            .px(8)
            .rounded(RADIUS_SM)
            .flex()
            .items_center()
            .border_1()
            .border_color(copiedFile ? p.instrumentGreenLine : p.lineStrong)
            .bg(copiedFile ? p.instrumentGreenSoft : p.surface)
            .text_size(11)
            .font_medium()
            .text_color(copiedFile ? p.instrumentGreenInk : p.inkPrimary)
            .cursor_pointer()
            .hover(s => s.border_color(copiedFile ? p.instrumentGreen : p.lineInk))
            .on_click((_e, cx) => onCopyFile?.(cx))
            .child(copiedFile ? "Copied ✓" : "Copy")
        )
        .child(
          div()
            .id("viewer-select-text-toggle")
            .h(22)
            .px(8)
            .rounded(RADIUS_SM)
            .flex()
            .items_center()
            .border_1()
            .border_color(selectTextMode ? p.lineInk : p.lineStrong)
            .bg(selectTextMode ? p.recessed : p.surface)
            .text_size(11)
            .when(selectTextMode, b => b.font_semibold())
            .when(!selectTextMode, b => b.font_medium())
            .text_color(p.inkPrimary)
            .cursor_pointer()
            .hover(s => s.border_color(p.lineInk))
            .on_click((_e, cx) => onToggleSelectText?.(cx))
            .child("Select Text")
        )
    );
}

/**
 * Render windowed, soft-wrapped interactive code lines inside `#main` File Viewer.
 * Uses bounded slice rendering instead of `v_virtual_list` because GPUI prohibits child
 * `.on_click` / `.on_hover` handlers inside `v_virtual_list` `range =>` item renderers.
 */
export function renderCodeViewerBody({
  listId = "viewer-code-lines",
  idPrefix = "main-cv",
  t,
  monoFont = "monospace",
  doc,
  scrollTop = 0,
  viewportHeight = 560,
  targetLine = null,
  targetCol = null,
  highlightSymbol = "",
  hoveredTokenKey = null,
  ctrlHeld = false,
  copiedLineNum = null,
  blameEnabled = false,
  blameMap = null,
  blameLoading = false,
  onTokenHover = null,
  onTokenClick = null,
  onCopyLine = null,
  onScrollDelta = null,
  onSizeChange = null,
}) {
  const p = resolveEditorialPalette(t);
  const rows = doc?.rows || [];
  const gutterW = computeCodeGutterWidth(doc?.totalLines || 1);
  const vpH = Math.max(120, Number(viewportHeight) || 560);
  const slice = computeWindowedViewerSlice(rows.length, scrollTop, vpH - 8, CODE_VIEWER_LINE_HEIGHT);
  const scrollbar = computeScrollbarMetrics(rows.length, slice.scrollTop, slice.visibleCount, Math.max(48, vpH - 8));

  const visibleRowEls = [];
  for (let i = slice.start; i < slice.end; i += 1) {
    const row = rows[i];
    if (!row) continue;
    const isTargetLine = Boolean(targetLine && row.lineNum === targetLine);
    const isCopiedLine = Boolean(copiedLineNum && copiedLineNum === row.lineNum);
    const wrapIdx = row.isFirstWrap ? 0 : row.rowIndex;

    visibleRowEls.push(
      h_flex()
        .id(`${idPrefix}-vrow-${row.rowIndex}`)
        .w_full()
        .min_w(0)
        .h(CODE_VIEWER_LINE_HEIGHT)
        .flex_none()
        .items_center()
        .pr(16)
        .when(isTargetLine, el => el.bg(p.signalRedSoft).border_l(2).border_color(p.signalRed))
        .when(!isTargetLine, el => el.pl(2))
        .child(
          div()
            .id(`${idPrefix}-lnum-${row.rowIndex}`)
            .w(gutterW)
            .h_full()
            .flex_none()
            .flex()
            .items_center()
            .justify_end()
            .pr(10)
            .when(!blameEnabled, el => el.mr(10))
            .border_r(1)
            .border_color(p.line)
            .text_size(11)
            .font_family(monoFont)
            .text_right()
            .text_color(isCopiedLine ? p.instrumentGreenInk : (isTargetLine ? p.signalRedInk : p.inkMuted))
            .when(row.isFirstWrap && typeof onCopyLine === "function", el =>
              el
                .cursor_pointer()
                .hover(s => s.text_color(p.inkPrimary))
                .on_click((_e, cx) => {
                  cx?.stop_propagation?.();
                  onCopyLine(row.lineNum, cx);
                })
            )
            .child(row.isFirstWrap ? (isCopiedLine ? "✓" : String(row.lineNum)) : "")
        )
        .when(Boolean(blameEnabled), el => {
          const entry = row.isFirstWrap && blameMap ? blameMap.get(row.lineNum) : null;
          const formatted = entry ? formatBlameGutterEntry(entry) : null;
          return el.child(
            h_flex()
              .id(`${idPrefix}-blame-${row.rowIndex}`)
              .w(BLAME_GUTTER_WIDTH)
              .flex_none()
              .h_full()
              .px(6)
              .mr(8)
              .gap(4)
              .items_center()
              .border_r(1)
              .border_color(p.line)
              .font_family(monoFont)
              .text_size(10.5)
              .when(row.isFirstWrap && Boolean(formatted), bEl =>
                bEl
                  .child(
                    div()
                      .flex_1()
                      .min_w(0)
                      .truncate()
                      .text_color(formatted.uncommitted ? p.signalRedInk : p.inkSecondary)
                      .child(formatted.author)
                  )
                  .child(
                    div()
                      .flex_none()
                      .text_color(p.inkMuted)
                      .child(formatted.date)
                  )
              )
              .when(row.isFirstWrap && !formatted && Boolean(blameLoading), bEl =>
                bEl.child(div().text_color(p.inkMuted).child("…"))
              )
          );
        })
        .child(
          renderInteractiveTokenSegments({
            t,
            segments: row.segments,
            isTargetLine,
            baseTarget: true,
            highlightSymbol,
            targetCol,
            monoFont,
            ctrlHeld,
            hoveredTokenKey,
            idPrefix,
            lineNum: row.lineNum,
            wrapIdx,
            fillWidth: true,
            onTokenHover,
            onTokenClick,
          })
        )
    );
  }

  const pageStep = Math.max(1, slice.visibleCount - 2);

  return div()
    .id(listId)
    .flex_1()
    .min_h(0)
    .w_full()
    .min_w(0)
    .relative()
    .bg(p.surface)
    .overflow_hidden()
    .when(typeof onSizeChange === "function", el =>
      el.on_size_change((size, cx) => onSizeChange(size?.width || 0, size?.height || 0, cx))
    )
    .when(rows.length > 0 && typeof onScrollDelta === "function", el =>
      el.on_scroll_wheel((e, cx) => {
        const dx = Math.abs(e.delta?.x || 0);
        const dy = Math.abs(e.delta?.y || 0);
        const dlY = Number(e.delta_lines?.y || 0);
        if (dlY !== 0 || (dy > 0 && dy >= dx && !e.modifiers?.shift)) {
          const delta = resolveWheelLineDelta(e.delta?.y || 0, dlY);
          if (delta !== 0) {
            onScrollDelta(delta, cx);
            cx?.stop_propagation?.();
          }
        }
      })
    )
    .when(visibleRowEls.length > 0, container =>
      container.child(
        v_flex()
          .size_full()
          .min_w(0)
          .py(4)
          .overflow_hidden()
          .children(visibleRowEls)
      )
    )
    .when(scrollbar.visible, container =>
      container.child(
        v_flex()
          .id(`${listId}-scrollbar-track`)
          .absolute()
          .top(4)
          .bottom(4)
          .right(2)
          .w(8)
          .items_center()
          .on_mouse_down("left", (_e, cx) => cx?.stop_propagation?.())
          .child(
            div()
              .id(`${listId}-sb-up`)
              .w_full()
              .h(scrollbar.thumbTop)
              .flex_none()
              .when(scrollbar.thumbTop > 0 && typeof onScrollDelta === "function", el =>
                el
                  .cursor_pointer()
                  .on_click((_e, cx) => {
                    cx?.stop_propagation?.();
                    onScrollDelta(-pageStep, cx);
                  })
              )
          )
          .child(
            div()
              .id(`${listId}-sb-thumb`)
              .w(6)
              .h(scrollbar.thumbHeight)
              .flex_none()
              .rounded(RADIUS_XS)
              .bg(p.lineStrong)
              .hover(s => s.bg(p.inkMuted))
          )
          .child(
            div()
              .id(`${listId}-sb-down`)
              .w_full()
              .flex_1()
              .min_h(0)
              .when(typeof onScrollDelta === "function", el =>
                el
                  .cursor_pointer()
                  .on_click((_e, cx) => {
                    cx?.stop_propagation?.();
                    onScrollDelta(pageStep, cx);
                  })
              )
          )
      )
    );
}

/**
 * Render subtle non-blocking loading indicator when async symbol resolution exceeds 300ms.
 */
export function renderNavLoadingIndicator({
  id = "viewer-nav-loading",
  t,
  loading = null,
  containerWidth = 760,
  containerHeight = 560,
}) {
  if (!loading) return null;
  const p = resolveEditorialPalette(t);
  const label = loading.symbol ? `Resolving ${loading.symbol}…` : "Resolving symbol…";
  const anchor = loading.anchorRect || null;
  const pillWidth = Math.min(260, Math.max(150, label.length * 7 + 44));
  const pillHeight = 28;
  const hasAnchor = Boolean(anchor && Number.isFinite(Number(anchor.x)) && Number.isFinite(Number(anchor.y)));
  const left = hasAnchor
    ? Math.max(10, Math.min(Math.max(10, containerWidth - pillWidth - 12), Math.round(Number(anchor.x))))
    : null;
  const top = hasAnchor
    ? Math.max(
        38,
        Math.min(
          Math.max(38, containerHeight - pillHeight - 12),
          Math.round(Number(anchor.bottomY || (Number(anchor.y) + 20)) + 4)
        )
      )
    : null;

  const pill = h_flex()
    .id(id)
    .px(10)
    .py(5)
    .gap(7)
    .items_center()
    .rounded(RADIUS_SM)
    .bg(p.surface)
    .border_1()
    .border_color(p.lineStrong)
    .shadow_md()
    .text_size(11)
    .text_color(p.inkSecondary)
    .child(svg("mods/files-search/spinner.svg").size(11).flex_none().spin(900))
    .child(div().flex_1().min_w(0).truncate().child(label));

  if (hasAnchor && left !== null && top !== null) {
    return div().absolute().left(left).top(top).child(pill);
  }
  return div().absolute().bottom(14).right(18).child(pill);
}

/**
 * Render non-blocking code-navigation feedback pill inside viewer or preview surfaces.
 */
export function renderNavToastBanner({
  id = "viewer-nav-toast",
  t,
  notice = null,
  onDismiss = null,
}) {
  if (!notice || !notice.message) return null;
  const p = resolveEditorialPalette(t);
  const isWarn = notice.level === "warn";
  return h_flex()
    .id(id)
    .px(10)
    .py(5)
    .gap(8)
    .items_center()
    .rounded(RADIUS_SM)
    .bg(p.screenBg)
    .border_1()
    .border_color(p.lineStrong)
    .text_size(11.5)
    .text_color(p.screenFg)
    .child(
      div()
        .w(6)
        .h(6)
        .rounded_full()
        .flex_none()
        .bg(isWarn ? p.signalRed : p.instrumentGreen)
    )
    .child(div().flex_1().min_w(0).truncate().child(notice.message))
    .when(typeof onDismiss === "function", el =>
      el.child(
        div()
          .text_size(11)
          .text_color(p.screenFg)
          .opacity(0.75)
          .cursor_pointer()
          .hover(s => s.opacity(1))
          .on_click((_e, cx) => {
            cx?.stop_propagation?.();
            onDismiss(cx);
          })
          .child("✕")
      )
    );
}

/**
 * Render adaptive implementation disambiguation popover backed by `shared/dropdown.js`.
 */
export function renderNavDisambiguationPopover({
  overlayId = "viewer-nav-disambig-overlay",
  menuId = "viewer-nav-disambig-menu",
  triggerId,
  t,
  monoFont = "monospace",
  disambig = null,
  currentRoot = "",
  currentServiceName = "",
  scrollHandle = null,
  anchorRect = null,
  containerWidth = 520,
  containerHeight = 420,
  minWidth = 280,
  maxWidth = 460,
  maxHeight = 280,
  marginX = 12,
  marginTop = 44,
  marginBottom = 14,
  onSelectCandidate = null,
  onClose = null,
}) {
  if (!disambig || !Array.isArray(disambig.candidates) || disambig.candidates.length === 0) {
    return null;
  }

  const rawItems = buildDisambiguationDropdownItems(
    disambig.candidates,
    currentRoot,
    currentServiceName,
  );
  const selectedIndex = Math.max(0, Math.min(rawItems.length - 1, Number(disambig.selectedIndex) || 0));
  const items = rawItems.map((item, idx) => ({
    ...item,
    selected: idx === selectedIndex,
    onSelect: (_e, cx) => onSelectCandidate?.(item.candidate, cx),
  }));

  const headerMeta = buildDisambiguationHeaderMeta({
    symbol: disambig.symbol || disambig.origin?.symbol || "",
    mode: disambig.mode || "",
    count: items.length,
  });
  const headerHeight = 28;
  const safeContainerW = Number.isFinite(Number(containerWidth)) && Number(containerWidth) > 0 ? Number(containerWidth) : 520;
  const safeContainerH = Number.isFinite(Number(containerHeight)) && Number(containerHeight) > 0 ? Number(containerHeight) : 420;
  const effectiveMinW = Math.min(minWidth, Math.max(180, safeContainerW - marginX * 2));
  const effectiveMaxH = Math.max(120, Math.min(maxHeight, safeContainerH - marginTop - marginBottom));

  const metrics = computeDropdownMetrics({
    items,
    panelWidth: safeContainerW,
    minWidth: effectiveMinW,
    maxWidth,
    maxHeight: effectiveMaxH,
    marginX: marginX * 2,
    chromeTopHeight: headerHeight,
    headerTitle: headerMeta.title,
  });

  const rect = anchorRect ?? disambig.anchorRect ?? null;
  const pos = computeAnchoredPopoverPosition({
    anchorX: rect?.x ?? null,
    anchorY: rect?.y ?? null,
    anchorBottomY: rect?.bottomY ?? null,
    popoverWidth: metrics.width,
    popoverHeight: metrics.bodyHeight,
    containerWidth: safeContainerW,
    containerHeight: safeContainerH,
    marginX,
    marginTop,
    marginBottom,
    gapY: 6,
    alignOffsetX: 12,
  });

  const handleClose = (e, cx) => {
    if (typeof onClose !== "function") return;
    if (onClose.length >= 2) {
      onClose(e, cx);
    } else {
      onClose(cx);
    }
  };

  const p = resolveEditorialPalette(t);
  const fonts = resolveEditorialFonts();
  const headerEl = h_flex()
    .h(headerHeight)
    .w_full()
    .flex_none()
    .px(8)
    .gap(6)
    .items_center()
    .bg(p.canvas)
    .border_b(1)
    .border_color(p.line)
    .child(div().w(6).h(6).rounded_full().flex_none().bg(p.signalRed))
    .child(
      div()
        .flex_1()
        .min_w(0)
        .truncate()
        .font_family(fonts.sans)
        .text_size(11.5)
        .font_semibold()
        .text_color(p.inkPrimary)
        .child(formatSectionLabel(headerMeta.title || ""))
    )
    .child(
      div()
        .flex_none()
        .px(5)
        .py(0.5)
        .rounded(RADIUS_XS)
        .bg(p.recessed)
        .border_1()
        .border_color(p.line)
        .font_family(monoFont)
        .text_size(10)
        .text_color(p.inkSecondary)
        .child(headerMeta.countText)
    )
    .child(
      div()
        .flex_none()
        .px(5)
        .py(1)
        .rounded(RADIUS_XS)
        .bg(p.recessed)
        .border_1()
        .border_color(p.lineStrong)
        .font_family(monoFont)
        .text_size(10)
        .text_color(p.inkSecondary)
        .cursor_pointer()
        .hover((s) => s.border_color(p.lineInk).text_color(p.inkPrimary))
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click((e, cx) => {
          cx.stop_propagation();
          handleClose(e, cx);
        })
        .child("Esc")
    );

  return renderDropdownPopover({
    overlayId,
    menuId,
    triggerId,
    top: pos.top,
    left: pos.left,
    anchor: "left",
    minWidth: effectiveMinW,
    maxWidth,
    maxHeight: effectiveMaxH,
    panelWidth: safeContainerW,
    marginX: marginX * 2,
    items,
    header: headerEl,
    headerHeight,
    headerTitle: headerMeta.title,
    scrollHandle,
    monoFont,
    t,
    onClose: handleClose,
  });
}
