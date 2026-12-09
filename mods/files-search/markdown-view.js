// Shared reusable GPUI Markdown rendered toggle button and TextView.markdown viewer surface.
import { div, svg } from "gpui-kit";
import { v_flex, h_flex, TextView, Scrollbar } from "gpui-base";
import {
  DEFAULT_MARKDOWN_MAX_CHARS,
  classifyMarkdownLink,
  prepareMarkdownForRender,
} from "./markdown-view-logic.js";
import {
  RADIUS_XS,
  RADIUS_SM,
  resolveEditorialPalette,
} from "./editorial-ui.js";

/**
 * Bounded LRU cache of prepareMarkdownForRender results keyed by file/revision/maxChars.
 */
export function createMarkdownRenderCache(maxEntries = 16) {
  const cap = Number.isFinite(maxEntries) && maxEntries > 0 ? Math.floor(maxEntries) : 16;
  const map = new Map();

  return {
    getOrPrepare(key, rawText, options) {
      if (key && map.has(key)) {
        const hit = map.get(key);
        map.delete(key);
        map.set(key, hit);
        return hit;
      }
      const prepared = prepareMarkdownForRender(rawText, options);
      if (key) {
        if (map.size >= cap) {
          const oldest = map.keys().next().value;
          if (oldest !== undefined) map.delete(oldest);
        }
        map.set(key, prepared);
      }
      return prepared;
    },
    clear() {
      map.clear();
    },
    size() {
      return map.size;
    },
  };
}

/**
 * Render a compact tactile toggle key for switching between raw/diff view and formatted Markdown view.
 */
export function renderMarkdownToggleButton({
  id = "markdown-render-toggle",
  active = false,
  compact = false,
  disabled = false,
  height = 24,
  px,
  rounded = RADIUS_SM,
  icon = "",
  iconSize = 11,
  label,
  activeLabel,
  tooltip,
  t,
  onClick,
} = {}) {
  const p = resolveEditorialPalette(t || {});
  const resolvedPx = typeof px === "number" ? px : compact ? 7 : 9;
  const resolvedLabel = active
    ? (activeLabel ?? (compact ? "MD" : "Rendered"))
    : (label ?? (compact ? "MD" : "Render"));
  const resolvedTooltip = tooltip || (active ? "Switch back to raw source view" : "Render formatted Markdown");

  return h_flex()
    .id(id)
    .h(height)
    .px(resolvedPx)
    .gap(5)
    .flex_none()
    .items_center()
    .justify_center()
    .rounded(rounded)
    .border_1()
    .tooltip(resolvedTooltip)
    .when(disabled, (el) =>
      el
        .border_color(p.line)
        .bg(p.canvas)
        .text_color(p.inkMuted)
        .opacity(0.45)
    )
    .when(!disabled && active, (el) =>
      el
        .cursor_pointer()
        .border_color(p.lineInk)
        .bg(p.recessed)
        .text_color(p.inkPrimary)
        .hover((s) => s.bg(p.recessed).border_color(p.lineInk))
    )
    .when(!disabled && !active, (el) =>
      el
        .cursor_pointer()
        .border_color(p.lineStrong)
        .bg(p.surface)
        .text_color(p.inkSecondary)
        .hover((s) => s.border_color(p.lineInk).text_color(p.inkPrimary))
    )
    .when(!disabled && typeof onClick === "function", (el) =>
      el
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click((e, cx) => {
          cx.stop_propagation();
          onClick(e, cx);
        })
    )
    .when(Boolean(icon), (el) =>
      el.child(
        svg(icon)
          .size(iconSize)
          .flex_none()
          .text_color(active ? p.instrumentGreen : p.inkSecondary)
      )
    )
    .when(!icon && active, (el) =>
      el.child(div().w(6).h(6).rounded_full().flex_none().bg(p.instrumentGreen))
    )
    .child(
      div()
        .text_size(11)
        .when(Boolean(active), (el) => el.font_semibold())
        .when(!active, (el) => el.font_medium())
        .child(String(resolvedLabel))
    );
}

function renderFrontmatterCard(prepared, monoFont, p) {
  const entries = Array.isArray(prepared?.frontmatterEntries) ? prepared.frontmatterEntries : [];
  if (!prepared?.hasFrontmatter) return null;

  return v_flex()
    .flex_none()
    .w_full()
    .rounded(RADIUS_SM)
    .border_1()
    .border_color(p.line)
    .bg(p.canvas)
    .px(10)
    .py(8)
    .gap(6)
    .child(
      h_flex()
        .gap(6)
        .items_center()
        .child(
          div()
            .text_size(11.5)
            .font_medium()
            .text_color(p.inkMuted)
            .child("Frontmatter")
        )
        .when(prepared.extraEntriesCount > 0, (el) =>
          el.child(
            div()
              .font_family(monoFont)
              .text_size(10)
              .text_color(p.inkMuted)
              .child(`+${prepared.extraEntriesCount} more`)
          )
        )
    )
    .when(entries.length > 0, (el) =>
      el.child(
        h_flex()
          .flex_wrap()
          .gap(6)
          .children(
            entries.map((entry) =>
              h_flex()
                .max_w_full()
                .px(6)
                .py(2)
                .gap(4)
                .rounded(RADIUS_XS)
                .border_1()
                .border_color(p.line)
                .bg(p.surface)
                .items_center()
                .child(
                  div()
                    .flex_none()
                    .font_family(monoFont)
                    .text_size(10.5)
                    .font_medium()
                    .text_color(p.inkPrimary)
                    .child(`${entry.key}:`)
                )
                .child(
                  div()
                    .min_w(0)
                    .truncate()
                    .font_family(monoFont)
                    .text_size(10.5)
                    .text_color(p.inkSecondary)
                    .child(entry.value)
                )
            )
          )
      )
    );
}

function renderNoticePill(text, isWarning, p) {
  return h_flex()
    .flex_none()
    .w_full()
    .px(10)
    .py(7)
    .rounded(RADIUS_SM)
    .border_1()
    .border_color(isWarning ? p.signalRedLine : p.line)
    .bg(isWarning ? p.signalRedSoft : p.canvas)
    .items_center()
    .gap(8)
    .child(
      div()
        .w(6)
        .h(6)
        .rounded_full()
        .flex_none()
        .when(isWarning, (el) => el.bg(p.signalRed))
        .when(!isWarning, (el) => el.border(1.5).border_color(p.lineStrong))
    )
    .child(
      div()
        .flex_1()
        .min_w(0)
        .text_size(11.5)
        .text_color(isWarning ? p.inkPrimary : p.inkSecondary)
        .child(text)
    );
}

function formatCharCount(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return "0";
  return String(Math.max(0, Math.floor(num))).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/**
 * Render an adaptive scrollable TextView.markdown surface with safe link handling,
 * compact YAML frontmatter badges, and truncation/MDX/diff banners.
 */
export function renderMarkdownViewer({
  id = "markdown-text-view",
  scrollId = "markdown-scroll-view",
  prepared = null,
  rawText,
  filePath = "",
  maxChars = DEFAULT_MARKDOWN_MAX_CHARS,
  loading = false,
  error = "",
  noticeBanner = "",
  emptyText = "Empty Markdown file",
  monoFont = "monospace",
  paddingX = 18,
  paddingY = 14,
  t,
  onRelativeLink = null,
  onLinkClick = null,
} = {}) {
  const p = resolveEditorialPalette(t || {});
  const effectiveMaxChars = Number.isFinite(maxChars) && maxChars > 0 ? Math.floor(maxChars) : DEFAULT_MARKDOWN_MAX_CHARS;
  const data = prepared || (typeof rawText === "string"
    ? prepareMarkdownForRender(rawText, { filePath, maxChars: effectiveMaxChars })
    : null);

  if (loading && !data) {
    return v_flex()
      .flex_1()
      .min_h(0)
      .w_full()
      .items_center()
      .justify_center()
      .child(div().text_size(12).text_color(p.inkMuted).child("Loading Markdown…"));
  }

  if (error) {
    return v_flex()
      .flex_1()
      .min_h(0)
      .w_full()
      .p(20)
      .gap(6)
      .child(
        div()
          .text_size(12.5)
          .text_color(p.signalRedInk)
          .child(String(error))
      );
  }

  if (!data || data.isEmpty) {
    return v_flex()
      .flex_1()
      .min_h(0)
      .w_full()
      .items_center()
      .justify_center()
      .child(div().text_size(12.5).text_color(p.inkMuted).child(emptyText));
  }

  const notices = [];
  if (noticeBanner) notices.push({ text: String(noticeBanner), warn: true });
  if (data.truncated) {
    notices.push({
      text: `Rendered preview capped at ${formatCharCount(effectiveMaxChars)} chars (${formatCharCount(data.omittedChars)} omitted) — switch to raw view for full content.`,
      warn: true,
    });
  }
  if (data.hasMdxSyntax) {
    notices.push({
      text: "MDX file detected: ESM imports/exports and JSX tags are shown as plain text.",
      warn: false,
    });
  }

  const frontmatterCard = renderFrontmatterCard(data, monoFont, p);
  const bodyMarkdown = data.markdown || "";

  return v_flex()
    .relative()
    .flex_1()
    .min_h(0)
    .w_full()
    .overflow_hidden()
    .child(
      v_flex()
        .id(scrollId)
        .size_full()
        .overflow_y_scroll()
        .px(paddingX)
        .py(paddingY)
        .gap(10)
        .children(notices.map((n) => renderNoticePill(n.text, n.warn, p)))
        .when(Boolean(frontmatterCard), (el) => el.child(frontmatterCard))
        .when(Boolean(bodyMarkdown.trim()), (el) =>
          el.child(
            TextView.markdown(id, bodyMarkdown)
              .selectable(true)
              .scrollable(false)
              .w_full()
              .on_link_click((url, cx) => {
                if (typeof onLinkClick === "function") {
                  try {
                    if (onLinkClick(url, cx) === true) return;
                  } catch {}
                }
                const classified = classifyMarkdownLink(url);
                if (classified.kind === "external") {
                  try {
                    cx?.open_url?.(classified.url);
                  } catch {}
                  return;
                }
                if (classified.kind === "relative" && typeof onRelativeLink === "function") {
                  try {
                    onRelativeLink(classified.url, cx);
                  } catch {}
                }
              })
          )
        )
    )
    .child(Scrollbar.vertical(scrollId).absolute().inset_0());
}
