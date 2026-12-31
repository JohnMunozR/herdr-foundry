// Pure design-system logic for Herdr Goddard (Orbital Carbon / Fairing Ceramic Instrument System).
// Neutral aerospace graphite & ceramic surfaces with steel-blue action accent, decoupled telemetry crimson, and nominal emerald.
// Zero host imports (no gpui-kit, gpui-base, or herdr) so Node --test exercises it cleanly.
// Zero hardcoded hex colors: all palette tones derive from Herdr's active theme() tokens.

export const EDITORIAL_THEME_DARK = "goddard-editorial-dark";
export const EDITORIAL_THEME_LIGHT = "goddard-editorial-light";

export const RADIUS_XS = 3;
export const RADIUS_SM = 4;
export const RADIUS_MD = 6;

export const EDITORIAL_SERIF_FONT = "IBM Plex Sans";
export const EDITORIAL_SANS_FALLBACK = "IBM Plex Sans";
export const EDITORIAL_MONO_FALLBACK = "IBM Plex Mono";

export const SIGNAL_PET_IDLE_FRAMES = Object.freeze([
  "signal-pet-idle.svg",
  "signal-pet-idle.svg",
  "signal-pet-idle-float.svg",
  "signal-pet-idle-float.svg",
  "signal-pet-idle.svg",
  "signal-pet-idle-blink.svg",
]);

export const SIGNAL_PET_THINKING_FRAMES = Object.freeze([
  "signal-pet-thinking-1.svg",
  "signal-pet-thinking-2.svg",
  "signal-pet-thinking-3.svg",
  "signal-pet-thinking-4.svg",
]);

export const SIGNAL_PET_ICON_FILES = Object.freeze([
  "signal-pet-idle.svg",
  "signal-pet-idle-float.svg",
  "signal-pet-idle-blink.svg",
  "signal-pet-thinking-1.svg",
  "signal-pet-thinking-2.svg",
  "signal-pet-thinking-3.svg",
  "signal-pet-thinking-4.svg",
]);

/**
 * Normalize an alpha value (2-digit hex byte or numeric opacity 0..1) into a 2-digit hex byte.
 * Returns null if the alpha value is not a valid hex byte or finite opacity.
 */
function normalizeAlphaHex(alpha) {
  if (typeof alpha === "number") {
    if (!Number.isFinite(alpha)) return null;
    const clamped = Math.max(0, Math.min(1, alpha));
    return Math.round(clamped * 255).toString(16).padStart(2, "0");
  }
  if (typeof alpha !== "string") return null;
  const trimmed = alpha.trim();
  if (/^[0-9a-fA-F]{2}$/.test(trimmed)) return trimmed;
  if (/^[0-9a-fA-F]$/.test(trimmed)) return trimmed + trimmed;
  if (/^(?:0?\.\d+|1(?:\.0+)?)$/.test(trimmed)) {
    const clamped = Math.max(0, Math.min(1, Number(trimmed)));
    return Math.round(clamped * 255).toString(16).padStart(2, "0");
  }
  return null;
}

/**
 * Append an 8-digit hex alpha suffix cleanly to any RGB / RRGGBB / RRGGBBAA color token.
 * Accepts either a 2-digit hex alpha byte (e.g. "24") or a numeric opacity in 0..1 (e.g. 0.14).
 * Returns the input unchanged if the color is not a hex color or the alpha is invalid.
 */
export function withHexAlpha(color, alphaHex) {
  if (typeof color !== "string" || !color.startsWith("#")) return color;
  const hexByte = normalizeAlphaHex(alphaHex);
  if (!hexByte) return color;
  const raw = color.slice(1);
  if (raw.length === 3) {
    const r = raw[0] + raw[0];
    const g = raw[1] + raw[1];
    const b = raw[2] + raw[2];
    return `#${r}${g}${b}${hexByte}`;
  }
  if (raw.length === 6) return `#${raw}${hexByte}`;
  if (raw.length === 8) return `#${raw.slice(0, 6)}${hexByte}`;
  return color;
}

/**
 * Compute perceived luminance [0..1] of a hex color token.
 */
export function computeHexLuma(hex) {
  if (typeof hex !== "string" || !hex.startsWith("#")) return 0;
  let raw = hex.slice(1);
  if (raw.length === 3) {
    raw = raw[0] + raw[0] + raw[1] + raw[1] + raw[2] + raw[2];
  }
  if (raw.length < 6) return 0;
  const r = parseInt(raw.slice(0, 2), 16) / 255;
  const g = parseInt(raw.slice(2, 4), 16) / 255;
  const b = parseInt(raw.slice(4, 6), 16) / 255;
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return 0;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Resolve industrial dual typography: sans for UI/headings, mono strictly for code/logs/numbers.
 * Preserves `serif` property aliased to `sans` for backward compatibility.
 */
export function resolveEditorialFonts(settingsObj = {}, overrides = {}) {
  const s = settingsObj && typeof settingsObj === "object" ? settingsObj : {};
  const o = overrides && typeof overrides === "object" ? overrides : {};
  const sans = (typeof o.sans === "string" && o.sans.trim())
    || (typeof s.ui_font === "string" && s.ui_font.trim())
    || EDITORIAL_SANS_FALLBACK;
  const mono = (typeof o.mono === "string" && o.mono.trim())
    || (typeof s.font_family === "string" && s.font_family.trim())
    || EDITORIAL_MONO_FALLBACK;
  const serif = (typeof o.serif === "string" && o.serif.trim())
    || sans;
  return { serif, sans, mono };
}

/**
 * Derive semantic Open Factory instrument palette tokens strictly from Herdr's live theme() object.
 */
export function resolveEditorialPalette(t = {}) {
  const src = t && typeof t === "object" ? t : {};
  const canvas = src.canvas || src.chrome || src.background;
  const surface = src.surface || src.background || canvas;
  const recessed = src.raised || src.hover || canvas;
  const elevated = recessed;
  const popover = src.popover || surface;
  const hover = src.hover || recessed;
  const selected = src.selected || recessed;
  const inkPrimary = src.foreground;
  const inkBody = src.foreground;
  const inkSecondary = src.muted || inkPrimary;
  const inkMuted = src.dim || inkSecondary;

  const isDark = typeof src.is_dark === "boolean"
    ? src.is_dark
    : computeHexLuma(surface || canvas) < 0.5;

  const screenBg = src.ansi0 || (isDark ? canvas : inkPrimary);
  const screenFg = isDark ? inkPrimary : surface;

  const line = src.border || withHexAlpha(inkPrimary, isDark ? "18" : "1a");
  const borderHairline = line;
  const lineStrong = withHexAlpha(inkPrimary, isDark ? "38" : "36");
  const borderStrong = lineStrong;
  const lineInk = inkPrimary;

  const signalRed = src.accent || src.working || inkPrimary;
  const signalRedInk = isDark ? (src.ansi12 || signalRed) : (src.ansi12 || src.ansi4 || signalRed);
  const signalRedSoft = withHexAlpha(signalRed, isDark ? "22" : "14");
  const signalRedLine = withHexAlpha(signalRed, isDark ? "55" : "4d");

  const faultRed = src.blocked || src.ansi1 || signalRed;
  const faultRedInk = isDark ? (src.ansi9 || faultRed) : (src.ansi1 || faultRed);
  const faultRedSoft = withHexAlpha(faultRed, isDark ? "22" : "14");
  const faultRedLine = withHexAlpha(faultRed, isDark ? "55" : "4d");

  const instrumentGreen = src.done || src.ansi2 || inkPrimary;
  const instrumentGreenInk = src.ansi10 || instrumentGreen;
  const instrumentGreenSoft = withHexAlpha(instrumentGreen, isDark ? "20" : "14");
  const instrumentGreenLine = withHexAlpha(instrumentGreen, isDark ? "55" : "4d");

  const diffAddBg = instrumentGreenSoft;
  const diffAddFg = instrumentGreenInk;
  const diffDelBg = faultRedSoft;
  const diffDelFg = faultRedInk;

  const accent = signalRed;
  const accentForeground = src.accent_foreground || src.solid_foreground || surface;
  const accentSoft = signalRedSoft;
  const accentBorder = signalRedLine;
  const working = src.working || signalRed;
  const blocked = faultRed;
  const done = instrumentGreen;
  const error = faultRedInk;

  return {
    isDark,
    canvas,
    surface,
    recessed,
    elevated,
    popover,
    hover,
    selected,
    screenBg,
    screenFg,
    inkPrimary,
    inkBody,
    inkSecondary,
    inkMuted,
    line,
    lineStrong,
    lineInk,
    borderHairline,
    borderStrong,
    signalRed,
    signalRedInk,
    signalRedSoft,
    signalRedLine,
    faultRed,
    faultRedInk,
    faultRedSoft,
    faultRedLine,
    instrumentGreen,
    instrumentGreenInk,
    instrumentGreenSoft,
    instrumentGreenLine,
    diffAddBg,
    diffAddFg,
    diffDelBg,
    diffDelFg,
    accent,
    accentForeground,
    accentSoft,
    accentBorder,
    working,
    blocked,
    done,
    error,
  };
}

/**
 * Determine the next Goddard theme when toggling between Field Chalk (Light) and Obsidian Chassis (Dark).
 */
export function nextEditorialThemeName(t = {}) {
  const isDark = typeof t?.is_dark === "boolean"
    ? t.is_dark
    : computeHexLuma(t?.surface || t?.background) < 0.5;
  return isDark ? EDITORIAL_THEME_LIGHT : EDITORIAL_THEME_DARK;
}

/**
 * Resolve Nodo Antena (Signal Sprite) SVG filename and state metadata.
 * Explicit 2-state contract: 'idle' | 'thinking'.
 */
export function resolveSignalPetFrame(state = "idle", tick = 0) {
  const normalized = state === "thinking" ? "thinking" : "idle";
  const safeTick = Number.isFinite(tick) && tick >= 0 ? Math.floor(tick) : 0;
  if (normalized === "thinking") {
    const file = SIGNAL_PET_THINKING_FRAMES[safeTick % SIGNAL_PET_THINKING_FRAMES.length];
    return { state: "thinking", file, isThinking: true };
  }
  const file = SIGNAL_PET_IDLE_FRAMES[safeTick % SIGNAL_PET_IDLE_FRAMES.length];
  return { state: "idle", file, isThinking: false };
}

/**
 * Format a calm sentence-case section label (no tracked-out ALL-CAPS eyebrows).
 * Pure ALL-CAPS inputs (e.g. "ACTIONS", "REMOTE MACHINES") are normalized to sentence case;
 * mixed-case inputs preserve intentional casing cleanly.
 */
export function formatSectionLabel(text) {
  const cleaned = String(text || "").replace(/\s+/g, " ").trim();
  if (!cleaned) return "";
  const hasLetters = /[A-Za-z]/.test(cleaned);
  if (hasLetters && cleaned === cleaned.toUpperCase()) {
    return cleaned.charAt(0).toUpperCase() + cleaned.slice(1).toLowerCase();
  }
  return cleaned;
}

/**
 * Format a compact query title cleanly on a single or multi-line display.
 */
export function formatEditorialQueryTitle(text, maxChars = 240) {
  const cleaned = String(text || "").replace(/\s+/g, " ").trim();
  if (!cleaned) return "";
  if (cleaned.length <= maxChars) return cleaned;
  return `${cleaned.slice(0, Math.max(1, maxChars - 1)).trimEnd()}…`;
}

/**
 * Extract compact verified source / tool card descriptors from a tool group's items.
 */
export function extractSourceCardsFromTools(tools = [], maxCards = 6) {
  if (!Array.isArray(tools) || tools.length === 0) return [];
  const cards = [];
  for (let i = 0; i < tools.length && cards.length < maxCards; i += 1) {
    const tool = tools[i];
    if (!tool || typeof tool !== "object") continue;
    const rawName = String(tool.name || "tool");
    const target = String(tool.target || "").trim();
    const summary = String(tool.summary || "").trim();
    const segments = target ? target.split(/[\\/]/).filter(Boolean) : [];
    const lastSeg = segments.length > 0 ? segments[segments.length - 1] : "";
    const looksLikeUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(lastSeg);
    const title = summary && (looksLikeUuid || !lastSeg || target.includes(" "))
      ? summary
      : (lastSeg || summary || rawName);
    const domain = segments.length > 1
      ? segments.slice(0, -1).slice(-2).join("/")
      : rawName;
    cards.push({
      index: cards.length + 1,
      title,
      domain,
      status: tool.status || "done",
      toolName: rawName,
      path: tool.path || target || "",
    });
  }
  return cards;
}
