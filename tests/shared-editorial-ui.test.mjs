import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

import {
  EDITORIAL_THEME_DARK,
  EDITORIAL_THEME_LIGHT,
  RADIUS_XS,
  RADIUS_SM,
  RADIUS_MD,
  SIGNAL_PET_ICON_FILES,
  GODDARD_MARK_ICON,
  GODDARD_MASCOT_ICON_FILES,
  MASCOT_FRAME_MS,
  MASCOT_CELEBRATE_MS,
  MASCOT_DOCK_DURATION_MS,
  MASCOT_DOCK_ENTER_MS,
  MASCOT_DOCK_EXIT_MS,
  MASCOT_DOCK_STRIP_HEIGHT,
  withHexAlpha,
  computeHexLuma,
  resolveEditorialFonts,
  resolveEditorialPalette,
  nextEditorialThemeName,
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
  formatEditorialQueryTitle,
  extractSourceCardsFromTools,
} from "../shared/editorial-ui-logic.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..");

const ALL_MODS = [
  "files-search",
  "changes-review",
  "git-history",
  "goddard-tabs",
  "goddard-status",
  "goddard-sidebar",
  "goddard-modals",
  "agent-chat",
];

const PET_MODS = [
  "agent-chat",
  "goddard-sidebar",
  "goddard-status",
  "files-search",
  "changes-review",
  "git-history",
];

const MASCOT_MODS = [
  "goddard-sidebar",
  "agent-chat",
];

test("shared editorial-ui modules and Nodo Antena SVGs stay byte-identical across mods", () => {
  for (const file of ["editorial-ui-logic.js", "editorial-ui.js"]) {
    const canonical = readFileSync(resolve(ROOT, "shared", file), "utf8");
    assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(canonical), false, `${file} must not hardcode hex colors`);
    for (const mod of ALL_MODS) {
      const copy = readFileSync(resolve(ROOT, "mods", mod, file), "utf8");
      assert.equal(copy, canonical, `mods/${mod}/${file} drifted from shared/${file}`);
    }
  }

  for (const icon of SIGNAL_PET_ICON_FILES) {
    const canonicalSvg = readFileSync(resolve(ROOT, "shared/icons", icon), "utf8");
    assert.match(canonicalSvg, /stroke="currentColor"/);
    assert.match(canonicalSvg, /stroke-width="1\.75"/);
    for (const mod of PET_MODS) {
      const copySvg = readFileSync(resolve(ROOT, "mods", mod, "icons", icon), "utf8");
      assert.equal(copySvg, canonicalSvg, `mods/${mod}/icons/${icon} drifted from shared/icons/${icon}`);
    }
  }

  assert.equal(GODDARD_MARK_ICON, "goddard-mark.svg");
  for (const icon of GODDARD_MASCOT_ICON_FILES) {
    const canonicalSvg = readFileSync(resolve(ROOT, "shared/icons", icon), "utf8");
    assert.match(canonicalSvg, /stroke="currentColor"/);
    assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(canonicalSvg), false, `shared/icons/${icon} must not hardcode hex colors`);
    for (const mod of MASCOT_MODS) {
      const copySvg = readFileSync(resolve(ROOT, "mods", mod, "icons", icon), "utf8");
      assert.equal(copySvg, canonicalSvg, `mods/${mod}/icons/${icon} drifted from shared/icons/${icon}`);
    }
  }
});

test("goddard themes match Orbital Carbon Dark & Fairing Ceramic Light specification", () => {
  const dark = JSON.parse(readFileSync(resolve(ROOT, "themes/goddard-editorial-dark.json"), "utf8"));
  const light = JSON.parse(readFileSync(resolve(ROOT, "themes/goddard-editorial-light.json"), "utf8"));

  assert.equal(dark.colors.canvas, "#0C0F14");
  assert.equal(dark.colors.background, "#12161E");
  assert.equal(dark.colors.surface, "#12161E");
  assert.equal(dark.colors.raised, "#1B212C");
  assert.equal(dark.colors.foreground, "#ECF0F5");
  assert.equal(dark.colors.accent, "#5B9CF6");
  assert.equal(dark.colors.blocked, "#DF5A62");
  assert.equal(dark.colors.done, "#2CC98A");

  assert.equal(light.colors.canvas, "#F1F4F8");
  assert.equal(light.colors.background, "#FFFFFF");
  assert.equal(light.colors.surface, "#FFFFFF");
  assert.equal(light.colors.raised, "#E6EBF2");
  assert.equal(light.colors.foreground, "#101622");
  assert.equal(light.colors.accent, "#2563EB");
  assert.equal(light.colors.blocked, "#C93B44");
  assert.equal(light.colors.done, "#0E9460");

  assert.equal(dark.selection, "#2E609C");
  assert.equal(dark.colors.selection, "#2E609C");
  assert.equal(light.selection, "#B8D6FA");
  assert.equal(light.colors.selection, "#B8D6FA");

  const srgbLuminance = (hex) => {
    const [r, g, b] = [1, 3, 5]
      .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrastRatio = (a, b) => {
    const la = srgbLuminance(a);
    const lb = srgbLuminance(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  };

  assert.ok(contrastRatio(dark.colors.selection, dark.colors.background) >= 2.5);
  assert.ok(contrastRatio(dark.colors.selection, dark.colors.raised) >= 2.2);
  assert.ok(contrastRatio(dark.colors.foreground, dark.colors.selection) >= 4.5);
  assert.ok(contrastRatio(light.colors.selection, light.colors.background) >= 1.4);
  assert.ok(contrastRatio(light.colors.foreground, light.colors.selection) >= 7.0);

  const darkPalette = resolveEditorialPalette({
    ...dark.colors,
    ansi0: dark.ansi[0],
    ansi1: dark.ansi[1],
    ansi2: dark.ansi[2],
    ansi4: dark.ansi[4],
    ansi9: dark.ansi[9],
    ansi10: dark.ansi[10],
    ansi12: dark.ansi[12],
  });
  assert.equal(darkPalette.isDark, true);
  assert.equal(darkPalette.canvas, "#0C0F14");
  assert.equal(darkPalette.surface, "#12161E");
  assert.equal(darkPalette.recessed, "#1B212C");
  assert.equal(darkPalette.screenBg, "#080A0E");
  assert.equal(darkPalette.screenFg, "#ECF0F5");
  assert.equal(darkPalette.line, "#262E3D");
  assert.equal(darkPalette.lineInk, "#ECF0F5");
  assert.equal(darkPalette.signalRed, "#5B9CF6");
  assert.equal(darkPalette.signalRedInk, "#85B8FF");
  assert.equal(darkPalette.faultRed, "#DF5A62");
  assert.equal(darkPalette.faultRedInk, "#F2848B");
  assert.equal(darkPalette.instrumentGreen, "#2CC98A");
  assert.equal(darkPalette.instrumentGreenInk, "#5CE0AA");
  assert.equal(darkPalette.diffAddFg, "#5CE0AA");
  assert.equal(darkPalette.diffDelFg, "#F2848B");
  assert.equal(nextEditorialThemeName(dark.colors), EDITORIAL_THEME_LIGHT);

  const lightPalette = resolveEditorialPalette({
    ...light.colors,
    ansi0: light.ansi[0],
    ansi1: light.ansi[1],
    ansi2: light.ansi[2],
    ansi4: light.ansi[4],
    ansi9: light.ansi[9],
    ansi10: light.ansi[10],
    ansi12: light.ansi[12],
  });
  assert.equal(lightPalette.isDark, false);
  assert.equal(lightPalette.canvas, "#F1F4F8");
  assert.equal(lightPalette.surface, "#FFFFFF");
  assert.equal(lightPalette.recessed, "#E6EBF2");
  assert.equal(lightPalette.screenBg, "#101622");
  assert.equal(lightPalette.screenFg, "#FFFFFF");
  assert.equal(lightPalette.line, "#D3DBE6");
  assert.equal(lightPalette.lineInk, "#101622");
  assert.equal(lightPalette.signalRed, "#2563EB");
  assert.equal(lightPalette.signalRedInk, "#1D4ED8");
  assert.equal(lightPalette.faultRed, "#C93B44");
  assert.equal(lightPalette.faultRedInk, "#C93B44");
  assert.equal(lightPalette.instrumentGreen, "#0E9460");
  assert.equal(lightPalette.instrumentGreenInk, "#0A7A4E");
  assert.equal(lightPalette.diffAddFg, "#0A7A4E");
  assert.equal(lightPalette.diffDelFg, "#C93B44");
  assert.equal(nextEditorialThemeName(light.colors), EDITORIAL_THEME_DARK);
});

test("additional Goddard aerospace dark themes meet contrast and decoupled palette invariants", () => {
  const srgbLuminance = (hex) => {
    const [r, g, b] = [1, 3, 5]
      .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrastRatio = (a, b) => {
    const la = srgbLuminance(a);
    const lb = srgbLuminance(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  };

  for (const file of ["themes/goddard-titanium.json", "themes/goddard-horizon.json"]) {
    const theme = JSON.parse(readFileSync(resolve(ROOT, file), "utf8"));
    assert.ok(Array.isArray(theme.ansi) && theme.ansi.length === 16, `${file} must define 16 ansi colors`);
    assert.equal(theme.selection, theme.colors.selection, `${file} selection must match colors.selection`);
    assert.ok(contrastRatio(theme.colors.selection, theme.colors.background) >= 2.5, `${file} selection vs background`);
    assert.ok(contrastRatio(theme.colors.selection, theme.colors.raised) >= 2.2, `${file} selection vs raised`);
    assert.ok(contrastRatio(theme.colors.foreground, theme.colors.selection) >= 4.5, `${file} foreground on selection`);
    assert.ok(contrastRatio(theme.colors.accent_foreground, theme.colors.accent) >= 7.0, `${file} accent_foreground on accent`);

    const palette = resolveEditorialPalette({
      ...theme.colors,
      ansi0: theme.ansi[0],
      ansi1: theme.ansi[1],
      ansi2: theme.ansi[2],
      ansi4: theme.ansi[4],
      ansi9: theme.ansi[9],
      ansi10: theme.ansi[10],
      ansi12: theme.ansi[12],
    });
    assert.equal(palette.isDark, true);
    assert.equal(palette.signalRed, theme.colors.accent);
    assert.equal(palette.faultRed, theme.colors.blocked);
    assert.notEqual(palette.faultRed, palette.signalRed);
    assert.equal(palette.instrumentGreen, theme.colors.done);
    assert.equal(palette.diffDelFg, theme.ansi[9]);
    assert.equal(palette.diffAddFg, theme.ansi[10]);
  }
});

test("resolveSignalPetFrame handles idle and thinking 2-state animation cleanly", () => {
  const idle0 = resolveSignalPetFrame("idle", 0);
  assert.equal(idle0.state, "idle");
  assert.equal(idle0.isThinking, false);
  assert.equal(idle0.file, "signal-pet-idle.svg");

  const idleBlink = resolveSignalPetFrame("idle", 5);
  assert.equal(idleBlink.file, "signal-pet-idle-blink.svg");

  const think0 = resolveSignalPetFrame("thinking", 0);
  const think1 = resolveSignalPetFrame("thinking", 1);
  assert.equal(think0.state, "thinking");
  assert.equal(think0.isThinking, true);
  assert.equal(think0.file, "signal-pet-thinking-1.svg");
  assert.equal(think1.file, "signal-pet-thinking-2.svg");

  const fallback = resolveSignalPetFrame("unknown", -5);
  assert.equal(fallback.state, "idle");
  assert.equal(fallback.file, "signal-pet-idle.svg");
});

test("resolveGoddardMascotFrame and resolveNewSessionMascotState handle all interactive states cleanly", () => {
  const idle0 = resolveGoddardMascotFrame("idle", 0);
  assert.equal(idle0.state, "idle");
  assert.equal(idle0.file, "goddard-mascot-idle.svg");
  assert.equal(idle0.tone, "muted");

  assert.equal(resolveGoddardMascotFrame("idle", 2).file, "goddard-mascot-idle-float.svg");
  assert.equal(resolveGoddardMascotFrame("idle", 5).file, "goddard-mascot-idle-blink.svg");

  const think0 = resolveGoddardMascotFrame("thinking", 0);
  assert.equal(think0.state, "thinking");
  assert.equal(think0.file, "goddard-mascot-thinking.svg");
  assert.equal(think0.tone, "muted");
  assert.equal(resolveGoddardMascotFrame("thinking", 1).file, "goddard-mascot-thinking-float.svg");

  const reading = resolveGoddardMascotFrame("reading", 3);
  assert.equal(reading.state, "reading");
  assert.equal(reading.file, "goddard-mascot-reading.svg");
  assert.equal(reading.tone, "muted");

  const celebrating = resolveGoddardMascotFrame("celebrating", 0);
  assert.equal(celebrating.state, "celebrating");
  assert.equal(celebrating.file, "goddard-mascot-celebrating.svg");
  assert.equal(celebrating.tone, "muted");

  const fallback = resolveGoddardMascotFrame("unknown", -7);
  assert.equal(fallback.state, "idle");
  assert.equal(fallback.file, "goddard-mascot-idle.svg");
  assert.equal(fallback.tone, "muted");

  assert.equal(resolveNewSessionMascotState({ emptyState: "loading_indicator", composerHasText: true }), "thinking");
  assert.equal(resolveNewSessionMascotState({ emptyState: "ready", isWorking: true }), "thinking");
  assert.equal(resolveNewSessionMascotState({ emptyState: "ready", isSending: true }), "thinking");
  assert.equal(resolveNewSessionMascotState({ emptyState: "ready", composerHasText: true }), "reading");
  assert.equal(resolveNewSessionMascotState({ emptyState: "ready", composerHasText: false }), "idle");

  assert.equal(MASCOT_CELEBRATE_MS, 1800);
  assert.equal(resolveDockedMascotState({ activity: { shimmerText: "Working" } }), "thinking");
  assert.equal(resolveDockedMascotState({ activity: { shimmerText: "Thinking" } }), "thinking");
  assert.equal(resolveDockedMascotState({ activity: { shimmerText: "Sending" } }), "thinking");
  assert.equal(resolveDockedMascotState({ activity: { shimmerText: "Editing main.js" } }), "reading");
  assert.equal(resolveDockedMascotState({ activity: { shimmerText: "Writing" } }), "reading");
  assert.equal(resolveDockedMascotState({ activity: null, composerHasText: true, celebratingUntil: 5000, now: 1000 }), "reading");
  assert.equal(resolveDockedMascotState({ activity: null, composerHasText: false, celebratingUntil: 5000, now: 1000 }), "celebrating");
  assert.equal(resolveDockedMascotState({ activity: null, composerHasText: false, celebratingUntil: 5000, now: 6000 }), "idle");
});

test("computeMascotDockFlight smoothly swoops and shrinks UFO from hero center to dock slot", () => {
  assert.ok(MASCOT_DOCK_DURATION_MS >= 350 && MASCOT_DOCK_DURATION_MS <= 800);
  const layout = {
    startCenterX: 360,
    startCenterY: 220,
    endCenterX: 44,
    endCenterY: 500,
    startSize: 120,
    endSize: 28,
  };

  const start = computeMascotDockFlight(0, layout);
  assert.equal(start.active, true);
  assert.equal(start.centerX, 360);
  assert.equal(start.centerY, 220);
  assert.equal(start.size, 120);
  assert.equal(start.bankTiltDeg, 0);

  const mid = computeMascotDockFlight(0.5, layout);
  assert.equal(mid.active, true);
  assert.equal(mid.size, 74);
  assert.ok(mid.centerX < layout.startCenterX && mid.centerX > layout.endCenterX);
  assert.ok(mid.centerY > layout.startCenterY && mid.centerY < layout.endCenterY);
  assert.ok(mid.bankTiltDeg < 0, "flying left should bank negatively into the turn");

  const end = computeMascotDockFlight(1, layout);
  assert.equal(end.active, false);
  assert.equal(end.centerX, 44);
  assert.equal(end.centerY, 500);
  assert.equal(end.size, 28);
  assert.equal(end.bankTiltDeg, 0);
});

test("stepMascotDockPresence and computeMascotDockPresenceStyle animate smooth enter/exit to 0px", () => {
  assert.equal(MASCOT_DOCK_ENTER_MS, 380);
  assert.equal(MASCOT_DOCK_EXIT_MS, 420);
  assert.equal(MASCOT_DOCK_STRIP_HEIGHT, 36);

  // Monotonic enter 0 -> 1
  let p = 0;
  for (let i = 0; i < 13; i += 1) {
    const next = stepMascotDockPresence(p, true, 32);
    assert.ok(next >= p, "enter should increase monotonically");
    p = next;
  }
  assert.equal(p, 1);

  // Smooth mid-transition exit 1 -> 0
  p = stepMascotDockPresence(1, false, 32);
  assert.ok(p > 0.8 && p < 1);
  // Clamping across sleep gaps
  const afterSleep = stepMascotDockPresence(p, false, 60000);
  assert.ok(afterSleep > 0.5, "dt must clamp to 64ms");
  for (let i = 0; i < 16; i += 1) {
    p = stepMascotDockPresence(p, false, 32);
  }
  assert.equal(p, 0);

  // Style endpoints and symmetrical slide-up / slide-down mid states
  const hidden = computeMascotDockPresenceStyle(0, true);
  assert.equal(hidden.visible, false);
  assert.equal(hidden.stripHeight, 0);
  assert.equal(hidden.slideY, 4);
  assert.equal(hidden.opacity, 0);
  assert.equal(hidden.tiltOffsetDeg, 0);

  const midEnter = computeMascotDockPresenceStyle(0.4, false);
  assert.ok(midEnter.stripHeight > 0 && midEnter.stripHeight < 36);
  assert.ok(midEnter.slideY > 0 && midEnter.slideY <= 4);
  assert.ok(midEnter.ufoSize >= 24 && midEnter.ufoSize < 28);

  const midExit = computeMascotDockPresenceStyle(0.5, true);
  assert.ok(midExit.stripHeight > 0 && midExit.stripHeight < 36);
  assert.ok(midExit.slideY > 0 && midExit.slideY <= 4);
  assert.ok(midExit.opacity > 0 && midExit.opacity < 1);

  const shown = computeMascotDockPresenceStyle(1, false);
  assert.equal(shown.stripHeight, 36);
  assert.equal(shown.slideY, 0);
  assert.equal(shown.ufoSize, 28);
  assert.equal(shown.opacity, 1);
  assert.equal(shown.tiltOffsetDeg, 0);
});

test("continuous parametric Goddard UFO rig animates at >= 30 FPS with smooth transitions", () => {
  assert.ok(MASCOT_FRAME_MS <= 33, "frame interval must deliver at least 30 FPS");

  let now = 1000;
  const rig = createGoddardMascotRig("idle", now);
  const initialY = rig.floatY;

  // Continuous hover float during idle
  for (let i = 0; i < 12; i += 1) {
    now += MASCOT_FRAME_MS;
    stepGoddardMascotRig(rig, "idle", now);
  }
  assert.ok(Math.abs(rig.floatY - initialY) > 0.5, "idle UFO should float continuously");

  // Smooth ramp idle -> reading (no instant snap)
  now += MASCOT_FRAME_MS;
  stepGoddardMascotRig(rig, "reading", now);
  assert.ok(rig.readingWeight > 0 && rig.readingWeight < 0.5, "first frame must ease smoothly into reading");
  const midReadingPupilY = rig.pupilY;
  for (let i = 0; i < 20; i += 1) {
    now += MASCOT_FRAME_MS;
    stepGoddardMascotRig(rig, "reading", now);
  }
  assert.ok(rig.readingWeight > 0.99, "readingWeight should settle cleanly near 1");
  assert.ok(rig.pupilY > midReadingPupilY, "reading gaze should lower smoothly toward composer");

  // Smooth ramp reading -> thinking
  now += MASCOT_FRAME_MS;
  stepGoddardMascotRig(rig, "thinking", now);
  assert.ok(rig.thinkingWeight > 0 && rig.thinkingWeight < 0.5, "first frame must ease smoothly into thinking");
  for (let i = 0; i < 25; i += 1) {
    now += MASCOT_FRAME_MS;
    stepGoddardMascotRig(rig, "thinking", now);
  }
  assert.ok(rig.thinkingWeight > 0.99, "thinkingWeight should settle cleanly near 1");
  assert.ok(rig.tiltDeg < -7.5, "thinking saucer should tilt negatively");
  assert.ok(rig.pupilX > 33, "thinking pupil should look up-right");

  // Sleep gap dt clamping prevents teleport jump
  const phaseBeforeSleep = rig.phaseMs;
  stepGoddardMascotRig(rig, "thinking", now + 60000);
  assert.equal(rig.phaseMs - phaseBeforeSleep, 64, "dt must clamp to 64ms across long pauses");

  // Periodic blink pulse closes eye smoothly and scales pupil down
  const blinkRig = createGoddardMascotRig("idle", 1000);
  blinkRig.phaseMs = 3958;
  stepGoddardMascotRig(blinkRig, "idle", 1032);
  assert.ok(blinkRig.blinkAmount > 0.85, "blink pulse should close eyelid smoothly");
  assert.ok(blinkRig.pupilScale < 0.1, "pupil should scale down while blinking");

  // Geometry validity & bounded coordinates across all states and hero/docked sizes
  for (const sz of [28, 78, 120]) {
    for (const state of ["idle", "reading", "thinking", "celebrating", blinkRig]) {
      const geom = computeGoddardMascotGeometry(state, sz);
      assert.equal(geom.size, sz);
      assert.ok(geom.strokeWidth >= 1.5 && geom.strokeWidth <= 3.8, `unexpected strokeWidth=${geom.strokeWidth} for size=${sz}`);
      assert.ok(geom.strokePaths.length >= 5);
      assert.ok(geom.fillPaths.length >= 1);
      for (const path of [...geom.strokePaths, ...geom.fillPaths]) {
        for (const cmd of path) {
          if (cmd.op === "Z") continue;
          for (const key of ["x", "y", "cx", "cy", "c1x", "c1y", "c2x", "c2y"]) {
            if (key in cmd) {
              assert.ok(Number.isFinite(cmd[key]), `non-finite coordinate ${key}`);
              assert.ok(cmd[key] >= -12 && cmd[key] <= sz + 12, `out-of-bounds coordinate ${key}=${cmd[key]} for size=${sz}`);
            }
          }
        }
      }
    }
  }
});

test("radii, typography, hex alpha, sentence-case section labels, and source card helpers work cleanly", () => {
  assert.equal(RADIUS_XS, 3);
  assert.equal(RADIUS_SM, 4);
  assert.equal(RADIUS_MD, 6);

  const defaultFonts = resolveEditorialFonts();
  assert.equal(defaultFonts.sans, "IBM Plex Sans");
  assert.equal(defaultFonts.mono, "IBM Plex Mono");
  assert.equal(defaultFonts.serif, "IBM Plex Sans");

  const fonts = resolveEditorialFonts({ ui_font: "Inter", font_family: "JetBrains Mono" });
  assert.equal(fonts.sans, "Inter");
  assert.equal(fonts.mono, "JetBrains Mono");
  assert.equal(fonts.serif, "Inter");

  assert.equal(withHexAlpha("#FF3B00", "1a"), "#FF3B001a");
  assert.equal(withHexAlpha("#abc", "20"), "#aabbcc20");
  assert.equal(withHexAlpha("#FF4D1A", 0.14), "#FF4D1A24");
  assert.equal(withHexAlpha("#FF4D1A", 0.42), "#FF4D1A6b");
  assert.equal(withHexAlpha("#FF4D1A", 0.12), "#FF4D1A1f");
  assert.equal(withHexAlpha("#FF4D1A", 0), "#FF4D1A00");
  assert.equal(withHexAlpha("#FF4D1A", 1), "#FF4D1Aff");
  assert.equal(withHexAlpha("#FF4D1A", -0.5), "#FF4D1A00");
  assert.equal(withHexAlpha("#FF4D1A", 2), "#FF4D1Aff");
  assert.equal(withHexAlpha("#FF4D1A", "0.14"), "#FF4D1A24");
  assert.equal(withHexAlpha("#FF4D1A", "not-alpha"), "#FF4D1A");
  assert.equal(withHexAlpha("#FF4D1A", Number.NaN), "#FF4D1A");
  assert.match(withHexAlpha("#FF4D1A", 0.14), /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/);
  assert.ok(computeHexLuma("#F1F4F8") > 0.9);
  assert.ok(computeHexLuma("#0C0F14") < 0.15);

  assert.equal(formatSectionLabel("  Sources & Activity "), "Sources & Activity");
  assert.equal(formatSectionLabel("ACTIONS"), "Actions");
  assert.equal(formatSectionLabel("REMOTE MACHINES"), "Remote machines");
  assert.equal(formatSectionLabel("PR Review"), "PR Review");
  assert.equal(formatEditorialQueryTitle("  Hello   world  ", 20), "Hello world");
  assert.equal(formatEditorialQueryTitle("abcdefghij", 5), "abcd…");

  const cards = extractSourceCardsFromTools([
    { name: "read_file", target: "mods/agent-chat/main.js", status: "done" },
    { name: "run_command", target: "npm test", status: "running" },
  ], 3);
  assert.equal(cards.length, 2);
  assert.equal(cards[0].index, 1);
  assert.equal(cards[0].title, "main.js");
  assert.equal(cards[0].domain, "mods/agent-chat");
  assert.equal(cards[1].status, "running");
});

test("regression: no mod or shared UI file passes CSS transparent string to GPUI color setters", () => {
  const uiFiles = [
    "shared/editorial-ui.js",
    "shared/dropdown.js",
    "shared/markdown-view.js",
    "shared/diagnostics.js",
    "mods/goddard-tabs/main.js",
    "mods/goddard-sidebar/main.js",
    "mods/goddard-status/main.js",
    "mods/goddard-modals/main.js",
    "mods/agent-chat/main.js",
    "mods/files-search/overlay-controller.js",
    "mods/files-search/panel-controller.js",
    "mods/files-search/viewer-controller.js",
    "mods/files-search/code-viewer.js",
    "mods/changes-review/main.js",
    "mods/git-history/main.js",
  ];
  for (const rel of uiFiles) {
    const src = readFileSync(resolve(ROOT, rel), "utf8");
    assert.equal(/["']transparent["']/.test(src), false, `${rel} must not use invalid GPUI color string "transparent"`);
  }
});
