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

export const GODDARD_MARK_ICON = "goddard-mark.svg";

export const GODDARD_MASCOT_IDLE_FRAMES = Object.freeze([
  "goddard-mascot-idle.svg",
  "goddard-mascot-idle.svg",
  "goddard-mascot-idle-float.svg",
  "goddard-mascot-idle-float.svg",
  "goddard-mascot-idle.svg",
  "goddard-mascot-idle-blink.svg",
]);

export const GODDARD_MASCOT_THINKING_FRAMES = Object.freeze([
  "goddard-mascot-thinking.svg",
  "goddard-mascot-thinking-float.svg",
]);

export const GODDARD_MASCOT_ICON_FILES = Object.freeze([
  "goddard-mark.svg",
  "goddard-mascot-idle.svg",
  "goddard-mascot-idle-float.svg",
  "goddard-mascot-idle-blink.svg",
  "goddard-mascot-thinking.svg",
  "goddard-mascot-thinking-float.svg",
  "goddard-mascot-reading.svg",
  "goddard-mascot-celebrating.svg",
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

export const MASCOT_FRAME_MS = 32;
export const MASCOT_CELEBRATE_MS = 1800;
export const MASCOT_DOCK_DURATION_MS = 520;
export const MASCOT_DOCK_ENTER_MS = 380;
export const MASCOT_DOCK_EXIT_MS = 420;
export const MASCOT_DOCK_STRIP_HEIGHT = 36;

function normalizeMascotState(state) {
  if (state === "reading" || state === "thinking" || state === "celebrating") {
    return state;
  }
  return "idle";
}

function approachValue(current, goal, dtMs, tauMs) {
  const next = current + (goal - current) * (1 - Math.exp(-dtMs / tauMs));
  return Math.abs(goal - next) < 0.0005 ? goal : next;
}

function lerpNum(a, b, t) {
  return a + (b - a) * t;
}

const MASCOT_EYE_POSES = Object.freeze({
  idle: Object.freeze({
    upper: Object.freeze([25.8, 30.4, 25.8, 26.98, 28.58, 24.2, 32.0, 24.2, 35.42, 24.2, 38.2, 26.98, 38.2, 30.4]),
    lower: Object.freeze([25.8, 30.4, 25.8, 33.82, 28.58, 36.6, 32.0, 36.6, 35.42, 36.6, 38.2, 33.82, 38.2, 30.4]),
  }),
  reading: Object.freeze({
    upper: Object.freeze([24.4, 27.6, 26.9, 28.9, 29.4, 29.6, 32.0, 29.7, 34.6, 29.6, 37.1, 28.9, 39.6, 27.6]),
    lower: Object.freeze([25.8, 28.7, 25.8, 32.6, 28.5, 36.0, 32.0, 36.0, 35.5, 36.0, 38.2, 32.6, 38.2, 28.7]),
  }),
  thinking: Object.freeze({
    upper: Object.freeze([24.6, 29.6, 27.2, 29.8, 29.4, 27.5, 32.0, 25.9, 34.6, 24.3, 36.8, 24.6, 38.8, 25.5]),
    lower: Object.freeze([25.8, 29.5, 25.8, 33.2, 28.5, 36.1, 32.0, 36.1, 35.5, 36.1, 38.2, 32.6, 38.2, 28.0]),
  }),
  blink: Object.freeze([25.8, 30.8, 27.9, 32.2, 30.0, 33.4, 32.0, 33.4, 34.0, 33.4, 36.1, 32.2, 38.2, 30.8]),
});

/**
 * Create a continuous parametric animation rig for the Goddard UFO mascot.
 */
export function createGoddardMascotRig(initialState = "idle", now = 0) {
  const targetState = normalizeMascotState(initialState);
  return {
    targetState,
    lastNow: Number.isFinite(now) ? now : 0,
    phaseMs: 0,
    readingWeight: targetState === "reading" ? 1 : 0,
    thinkingWeight: targetState === "thinking" ? 1 : 0,
    celebratingWeight: targetState === "celebrating" ? 1 : 0,
    floatX: 0,
    floatY: 0,
    tiltDeg: targetState === "thinking" ? -10.5 : targetState === "celebrating" ? -11.0 : 0,
    blinkAmount: 0,
    pupilX: targetState === "thinking" ? 34.2 : 32.0,
    pupilY: targetState === "reading" ? 32.5 : targetState === "thinking" ? 29.5 : targetState === "celebrating" ? 30.1 : 30.4,
    pupilScale: 1,
  };
}

/**
 * Advance the parametric mascot rig with critically-damped state blending,
 * continuous zero-gravity hover/tilt motion, smooth blinking, and pupil gaze.
 */
export function stepGoddardMascotRig(rig, targetState = "idle", now = 0) {
  const dt = rig.lastNow > 0 && Number.isFinite(now)
    ? Math.max(0, Math.min(64, now - rig.lastNow))
    : MASCOT_FRAME_MS;
  rig.lastNow = Number.isFinite(now) ? now : rig.lastNow + dt;
  rig.phaseMs = (rig.phaseMs + dt) % 3600000;

  const target = normalizeMascotState(targetState);
  rig.targetState = target;

  rig.readingWeight = approachValue(rig.readingWeight, target === "reading" ? 1 : 0, dt, 105);
  rig.thinkingWeight = approachValue(rig.thinkingWeight, target === "thinking" ? 1 : 0, dt, 125);
  rig.celebratingWeight = approachValue(rig.celebratingWeight, target === "celebrating" ? 1 : 0, dt, 115);

  const rw = rig.readingWeight;
  const tw = rig.thinkingWeight;
  const cw = rig.celebratingWeight;
  const iw = Math.max(0, 1 - Math.min(1, rw + tw + cw));
  const wSum = iw + rw + tw + cw || 1;
  const t = rig.phaseMs / 1000;

  const ambientY = Math.sin(t * 2.2) * 2.5 + Math.sin(t * 1.1 + 0.7) * 0.55;
  const celebrateBounce = -Math.abs(Math.sin(t * 5.0)) * 2.4 * cw;
  rig.floatY = ambientY * (1 - 0.35 * rw) + 0.8 * rw + celebrateBounce;
  rig.floatX = Math.sin(t * 1.35) * 1.15 * (1 - 0.55 * rw);

  const ambientTilt = Math.sin(t * 1.35 + 0.4) * 2.4;
  rig.tiltDeg = ambientTilt * (1 - 0.55 * rw) - 10.5 * tw - 11.0 * cw;

  const cycle = t % 4.2;
  let rawBlink = 0;
  if (cycle >= 3.88 && cycle <= 4.10) {
    const u = (cycle - 3.88) / 0.22;
    rawBlink = 0.5 - 0.5 * Math.cos(2 * Math.PI * u);
  }
  const blinkAtten = Math.max(0, Math.min(1, (1 - 0.75 * tw) * (1 - 0.45 * rw)));
  rig.blinkAmount = Math.max(0, Math.min(1, rawBlink * blinkAtten));

  const idleX = 32.0 + Math.sin(t * 0.9) * 0.45;
  const idleY = 30.4 + Math.cos(t * 0.7) * 0.25;
  const readX = 32.0 + Math.sin(t * 2.6) * 1.15;
  const readY = 32.5;
  const thinkX = 34.2 + Math.sin(t * 1.8) * 0.45;
  const thinkY = 29.5 + Math.cos(t * 1.4) * 0.25;
  const celebX = 32.0;
  const celebY = 30.1;

  rig.pupilX = (idleX * iw + readX * rw + thinkX * tw + celebX * cw) / wSum;
  rig.pupilY = (idleY * iw + readY * rw + thinkY * tw + celebY * cw) / wSum;
  rig.pupilScale = Math.max(0, 1 - rig.blinkAmount * 1.45);
  return rig;
}

function buildEllipseArcCubics(cx, cy, rx, ry, startDeg, endDeg, segments = 4) {
  const startRad = (startDeg * Math.PI) / 180;
  const endRad = (endDeg * Math.PI) / 180;
  const dTheta = (endRad - startRad) / segments;
  const alpha = (4 / 3) * Math.tan(dTheta / 4);
  const segs = [];
  for (let i = 0; i < segments; i += 1) {
    const a0 = startRad + i * dTheta;
    const a1 = a0 + dTheta;
    const cos0 = Math.cos(a0);
    const sin0 = Math.sin(a0);
    const cos1 = Math.cos(a1);
    const sin1 = Math.sin(a1);
    const x0 = cx + rx * cos0;
    const y0 = cy + ry * sin0;
    const x1 = cx + rx * cos1;
    const y1 = cy + ry * sin1;
    const c1x = x0 - alpha * rx * sin0;
    const c1y = y0 + alpha * ry * cos0;
    const c2x = x1 + alpha * rx * sin1;
    const c2y = y1 - alpha * ry * cos1;
    segs.push({ x0, y0, c1x, c1y, c2x, c2y, x1, y1 });
  }
  return segs;
}

function buildCircleCubics(cx, cy, r) {
  const k = 0.55228475 * r;
  return [
    { op: "M", x: cx, y: cy - r },
    { op: "C", c1x: cx + k, c1y: cy - r, c2x: cx + r, c2y: cy - k, x: cx + r, y: cy },
    { op: "C", c1x: cx + r, c1y: cy + k, c2x: cx + k, c2y: cy + r, x: cx, y: cy + r },
    { op: "C", c1x: cx - k, c1y: cy + r, c2x: cx - r, c2y: cy + k, x: cx - r, y: cy },
    { op: "C", c1x: cx - r, c1y: cy - k, c2x: cx - k, c2y: cy - r, x: cx, y: cy - r },
    { op: "Z" },
  ];
}

function lidCmdsFromArr(arr) {
  return [
    { op: "M", x: arr[0], y: arr[1] },
    { op: "C", c1x: arr[2], c1y: arr[3], c2x: arr[4], c2y: arr[5], x: arr[6], y: arr[7] },
    { op: "C", c1x: arr[8], c1y: arr[9], c2x: arr[10], c2y: arr[11], x: arr[12], y: arr[13] },
  ];
}

/**
 * Compute transformed vector stroke & fill paths for the Goddard UFO mascot
 * in pixel coordinates scaled to `size`.
 */
export function computeGoddardMascotGeometry(rigOrState = "idle", size = 76) {
  const rig = typeof rigOrState === "string"
    ? createGoddardMascotRig(rigOrState, 0)
    : (rigOrState && typeof rigOrState === "object" ? rigOrState : createGoddardMascotRig("idle", 0));

  const safeSize = Number.isFinite(size) && size > 0 ? size : 76;
  const s = safeSize / 64;
  const pivotX = 32;
  const pivotY = 36;
  const rad = ((Number(rig.tiltDeg) || 0) * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const fx = Number(rig.floatX) || 0;
  const fy = Number(rig.floatY) || 0;

  const tx = (x, y) => {
    const dx = x - pivotX;
    const dy = y - pivotY;
    return (pivotX + dx * cos - dy * sin + fx) * s;
  };
  const ty = (x, y) => {
    const dx = x - pivotX;
    const dy = y - pivotY;
    return (pivotY + dx * sin + dy * cos + fy) * s;
  };
  const transformPath = (cmds) => cmds.map((cmd) => {
    if (cmd.op === "Z") return { op: "Z" };
    if (cmd.op === "M" || cmd.op === "L") {
      return { op: cmd.op, x: tx(cmd.x, cmd.y), y: ty(cmd.x, cmd.y) };
    }
    if (cmd.op === "Q") {
      return {
        op: "Q",
        cx: tx(cmd.cx, cmd.cy),
        cy: ty(cmd.cx, cmd.cy),
        x: tx(cmd.x, cmd.y),
        y: ty(cmd.x, cmd.y),
      };
    }
    return {
      op: "C",
      c1x: tx(cmd.c1x, cmd.c1y),
      c1y: ty(cmd.c1x, cmd.c1y),
      c2x: tx(cmd.c2x, cmd.c2y),
      c2y: ty(cmd.c2x, cmd.c2y),
      x: tx(cmd.x, cmd.y),
      y: ty(cmd.x, cmd.y),
    };
  });

  const rw = Math.max(0, Math.min(1, Number(rig.readingWeight) || 0));
  const tw = Math.max(0, Math.min(1, Number(rig.thinkingWeight) || 0));
  const cw = Math.max(0, Math.min(1, Number(rig.celebratingWeight) || 0));
  const iw = Math.max(0, 1 - Math.min(1, rw + tw + cw));
  const wSum = iw + rw + tw + cw || 1;
  const blink = Math.max(0, Math.min(1, Number(rig.blinkAmount) || 0));

  // Saucer rim: matches SVG arc from left dome wall (17.4, 31.6) around front bottom to right (46.6, 31.6)
  // On ellipse centered at (32, 38.5) with rx=26, ry=8.6:
  // x = 32 + 26*cos(a) = 17.4 => cos(a) = -0.5615 => sin(a) = -0.8275 => a = 235.8 deg
  // Sweep counter-clockwise (235.8 -> -55.8 deg) passes through 180 deg (left tip), 90 deg (front bottom), 0 deg (right tip).
  const rimSegs = buildEllipseArcCubics(32, 38.5, 26, 8.6, 235.8, -55.8, 4);
  const rimCmds = [{ op: "M", x: rimSegs[0].x0, y: rimSegs[0].y0 }];
  for (let i = 0; i < rimSegs.length; i += 1) {
    const seg = rimSegs[i];
    rimCmds.push({
      op: "C",
      c1x: seg.c1x,
      c1y: seg.c1y,
      c2x: seg.c2x,
      c2y: seg.c2y,
      x: seg.x1,
      y: seg.y1,
    });
  }

  // Blend upper and lower eyelids smoothly across active poses and blink closure.
  const idleU = MASCOT_EYE_POSES.idle.upper;
  const idleL = MASCOT_EYE_POSES.idle.lower;
  const readU = MASCOT_EYE_POSES.reading.upper;
  const readL = MASCOT_EYE_POSES.reading.lower;
  const thinkU = MASCOT_EYE_POSES.thinking.upper;
  const thinkL = MASCOT_EYE_POSES.thinking.lower;
  const blinkCurve = MASCOT_EYE_POSES.blink;

  const upperArr = new Array(14);
  const lowerArr = new Array(14);
  const baseIdleW = iw + cw;
  for (let i = 0; i < 14; i += 1) {
    const poseU = (idleU[i] * baseIdleW + readU[i] * rw + thinkU[i] * tw) / wSum;
    const poseL = (idleL[i] * baseIdleW + readL[i] * rw + thinkL[i] * tw) / wSum;
    upperArr[i] = lerpNum(poseU, blinkCurve[i], blink);
    lowerArr[i] = lerpNum(poseL, blinkCurve[i], blink);
  }

  const strokePaths = [
    // Antenna stem
    transformPath([
      { op: "M", x: 32, y: 14.0 },
      { op: "L", x: 32, y: 19.8 },
    ]),
    // Upper dome + inner dome-base curve
    transformPath([
      { op: "M", x: 16.5, y: 37.0 },
      { op: "C", c1x: 16.5, c1y: 25.8, c2x: 23.2, c2y: 19.8, x: 32.0, y: 19.8 },
      { op: "C", c1x: 40.8, c1y: 19.8, c2x: 47.5, c2y: 25.8, x: 47.5, y: 37.0 },
      { op: "Q", cx: 32.0, cy: 43.2, x: 16.5, y: 37.0 },
      { op: "Z" },
    ]),
    // Wide saucer outer rim
    transformPath(rimCmds),
    // Underside belly curve
    transformPath([
      { op: "M", x: 19.5, y: 46.0 },
      { op: "C", c1x: 23.2, c1y: 53.4, c2x: 40.8, c2y: 53.4, x: 44.5, y: 46.0 },
    ]),
    // Upper eyelid / brow
    transformPath(lidCmdsFromArr(upperArr)),
  ];
  if (blink <= 0.96) {
    strokePaths.push(transformPath(lidCmdsFromArr(lowerArr)));
  }

  const fillPaths = [
    // Antenna ball
    transformPath(buildCircleCubics(32.0, 11.5, 2.7)),
  ];

  // Solid pupil
  const pupilScale = Number.isFinite(rig.pupilScale) ? Math.max(0, rig.pupilScale) : 1;
  const pupilR = 2.7 * (1 - 0.07 * (rw + tw)) * pupilScale;
  if (pupilR > 0.25) {
    const px = Number.isFinite(rig.pupilX) ? rig.pupilX : 32.0;
    const py = Number.isFinite(rig.pupilY) ? rig.pupilY : 30.4;
    fillPaths.push(transformPath(buildCircleCubics(px, py, pupilR)));
  }

  // Round endcap dots for open eyelid corners
  const strokeWidth = Math.max(1.5, Math.min(3.8, 2.2 * s));
  const capR = Math.max(1.0, Math.min(1.8, strokeWidth / (2 * s)));
  if (rw > 0.05 || tw > 0.05 || blink > 0.05) {
    fillPaths.push(transformPath(buildCircleCubics(upperArr[0], upperArr[1], capR)));
    fillPaths.push(transformPath(buildCircleCubics(upperArr[12], upperArr[13], capR)));
  }

  return {
    size: safeSize,
    strokeWidth,
    strokePaths,
    fillPaths,
  };
}

/**
 * Determine the docked mascot state above the composer once a conversation has messages.
 */
export function resolveDockedMascotState({
  activity = null,
  composerHasText = false,
  celebratingUntil = 0,
  now = 0,
} = {}) {
  if (activity) {
    const label = String(activity.shimmerText || activity.label || "").trim().toLowerCase();
    if (!label || label === "working" || label === "thinking" || label === "sending") {
      return "thinking";
    }
    return "reading";
  }
  if (composerHasText) return "reading";
  if (Number.isFinite(celebratingUntil) && Number.isFinite(now) && now < celebratingUntil) {
    return "celebrating";
  }
  return "idle";
}

/**
 * Compute a smooth curved flight-and-shrink frame for docking the Goddard UFO mascot
 * from the empty-chat hero center (120px) down to the working strip dock (28px).
 */
export function computeMascotDockFlight(progress = 0, layout = {}) {
  const t = Math.max(0, Math.min(1, Number.isFinite(progress) ? progress : 0));
  const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

  const startCenterX = Number.isFinite(layout.startCenterX) ? layout.startCenterX : 360;
  const startCenterY = Number.isFinite(layout.startCenterY) ? layout.startCenterY : 240;
  const endCenterX = Number.isFinite(layout.endCenterX) ? layout.endCenterX : 38;
  const endCenterY = Number.isFinite(layout.endCenterY) ? layout.endCenterY : 420;
  const startSize = Number.isFinite(layout.startSize) && layout.startSize > 0 ? layout.startSize : 120;
  const endSize = Number.isFinite(layout.endSize) && layout.endSize > 0 ? layout.endSize : 28;

  const ctrlX = startCenterX * 0.72 + endCenterX * 0.28;
  const ctrlY = Math.max(startCenterY, endCenterY - 28);
  const inv = 1 - eased;

  const centerX = inv * inv * startCenterX + 2 * inv * eased * ctrlX + eased * eased * endCenterX;
  const centerY = inv * inv * startCenterY + 2 * inv * eased * ctrlY + eased * eased * endCenterY;
  const size = startSize + (endSize - startSize) * eased;

  const dirSign = endCenterX < startCenterX ? -1 : 1;
  const bankTiltDeg = t <= 0 || t >= 1 ? 0 : dirSign * 14 * Math.sin(Math.PI * eased);

  return {
    active: t < 1,
    progress: t,
    eased,
    centerX,
    centerY,
    size,
    left: centerX - size / 2,
    top: centerY - size / 2,
    bankTiltDeg,
  };
}

/**
 * Advance the docked working-strip presence [0..1] smoothly over dtMs.
 */
export function stepMascotDockPresence(current = 0, targetVisible = false, dtMs = MASCOT_FRAME_MS) {
  const cur = Math.max(0, Math.min(1, Number.isFinite(current) ? current : 0));
  const dt = Math.max(0, Math.min(64, Number.isFinite(dtMs) ? dtMs : MASCOT_FRAME_MS));
  if (targetVisible) {
    const next = Math.min(1, cur + dt / MASCOT_DOCK_ENTER_MS);
    return next >= 0.999 ? 1 : next;
  }
  const next = Math.max(0, cur - dt / MASCOT_DOCK_EXIT_MS);
  return next <= 0.001 ? 0 : next;
}

/**
 * Compute smooth symmetrical slide-up / slide-down elevator metrics
 * for the docked UFO and #agent-chat-working strip behind the composer.
 */
export function computeMascotDockPresenceStyle(presence = 0, exiting = false) {
  const p = Math.max(0, Math.min(1, Number.isFinite(presence) ? presence : 0));
  const eased = exiting
    ? (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2)
    : (1 - Math.pow(1 - p, 3));
  const stripHeight = Math.round(MASCOT_DOCK_STRIP_HEIGHT * eased);
  const slideY = Math.round((1 - eased) * 4);
  const scale = 0.88 + 0.12 * eased;
  const ufoSize = Math.max(16, Math.round(28 * scale * 10) / 10);
  const offsetY = 0;
  const tiltOffsetDeg = p <= 0 || p >= 1 ? 0 : (exiting ? (1 - eased) * 4 : -(1 - eased) * 4);
  const opacity = Math.max(0, Math.min(1, eased));
  return {
    visible: p > 0,
    presence: p,
    eased,
    stripHeight,
    slideY,
    scale,
    ufoSize,
    offsetY,
    tiltOffsetDeg,
    opacity,
  };
}

/**
 * Resolve Goddard UFO mascot SVG filename and neutral tone metadata.
 * Supports: 'idle' | 'thinking' | 'reading' | 'celebrating'.
 */
export function resolveGoddardMascotFrame(state = "idle", tick = 0) {
  const safeTick = Number.isFinite(tick) && tick >= 0 ? Math.floor(tick) : 0;
  if (state === "thinking") {
    const file = GODDARD_MASCOT_THINKING_FRAMES[safeTick % GODDARD_MASCOT_THINKING_FRAMES.length];
    return { state: "thinking", file, tone: "muted" };
  }
  if (state === "reading") {
    return { state: "reading", file: "goddard-mascot-reading.svg", tone: "muted" };
  }
  if (state === "celebrating") {
    return { state: "celebrating", file: "goddard-mascot-celebrating.svg", tone: "muted" };
  }
  const file = GODDARD_MASCOT_IDLE_FRAMES[safeTick % GODDARD_MASCOT_IDLE_FRAMES.length];
  return { state: "idle", file, tone: "muted" };
}

/**
 * Determine the interactive new-session mascot state from viewport and composer activity.
 */
export function resolveNewSessionMascotState({
  emptyState = "ready",
  composerHasText = false,
  isWorking = false,
  isSending = false,
} = {}) {
  if (emptyState === "loading_indicator" || isWorking || isSending) return "thinking";
  if (composerHasText) return "reading";
  return "idle";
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
