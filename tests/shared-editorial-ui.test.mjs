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
  withHexAlpha,
  computeHexLuma,
  resolveEditorialFonts,
  resolveEditorialPalette,
  nextEditorialThemeName,
  resolveSignalPetFrame,
  formatSectionLabel,
  formatEditorialQueryTitle,
  extractSourceCardsFromTools,
} from "../shared/editorial-ui-logic.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..");

const ALL_MODS = [
  "files-search",
  "changes-review",
  "pr-review",
  "git-history",
  "foundry-tabs",
  "foundry-status",
  "foundry-sidebar",
  "foundry-modals",
  "agent-chat",
];

const PET_MODS = [
  "agent-chat",
  "foundry-sidebar",
  "foundry-status",
  "files-search",
  "changes-review",
  "pr-review",
  "git-history",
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
});

test("foundry themes match Open Factory Obsidian Chassis Dark & Field Chalk Light specification", () => {
  const dark = JSON.parse(readFileSync(resolve(ROOT, "themes/foundry-editorial-dark.json"), "utf8"));
  const light = JSON.parse(readFileSync(resolve(ROOT, "themes/foundry-editorial-light.json"), "utf8"));

  assert.equal(dark.colors.canvas, "#111110");
  assert.equal(dark.colors.background, "#191918");
  assert.equal(dark.colors.surface, "#191918");
  assert.equal(dark.colors.raised, "#222220");
  assert.equal(dark.colors.foreground, "#F3F3EE");
  assert.equal(dark.colors.accent, "#FF4D1A");
  assert.equal(dark.colors.done, "#18C964");

  assert.equal(light.colors.canvas, "#F5F5F2");
  assert.equal(light.colors.background, "#FFFFFF");
  assert.equal(light.colors.surface, "#FFFFFF");
  assert.equal(light.colors.raised, "#EAEAE4");
  assert.equal(light.colors.foreground, "#141413");
  assert.equal(light.colors.accent, "#FF3B00");
  assert.equal(light.colors.done, "#009E4F");

  assert.equal(dark.selection, "#326699");
  assert.equal(dark.colors.selection, "#326699");
  assert.equal(light.selection, "#B8D8F8");
  assert.equal(light.colors.selection, "#B8D8F8");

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
    ansi9: dark.ansi[9],
    ansi10: dark.ansi[10],
  });
  assert.equal(darkPalette.isDark, true);
  assert.equal(darkPalette.canvas, "#111110");
  assert.equal(darkPalette.surface, "#191918");
  assert.equal(darkPalette.recessed, "#222220");
  assert.equal(darkPalette.screenBg, "#0A0A09");
  assert.equal(darkPalette.screenFg, "#F3F3EE");
  assert.equal(darkPalette.line, "#2B2B28");
  assert.equal(darkPalette.lineInk, "#F3F3EE");
  assert.equal(darkPalette.signalRed, "#FF4D1A");
  assert.equal(darkPalette.signalRedInk, "#FF7A52");
  assert.equal(darkPalette.instrumentGreen, "#18C964");
  assert.equal(darkPalette.instrumentGreenInk, "#4BE38A");
  assert.equal(darkPalette.diffAddFg, "#4BE38A");
  assert.equal(darkPalette.diffDelFg, "#FF7A52");
  assert.equal(nextEditorialThemeName(dark.colors), EDITORIAL_THEME_LIGHT);

  const lightPalette = resolveEditorialPalette({
    ...light.colors,
    ansi0: light.ansi[0],
    ansi1: light.ansi[1],
    ansi2: light.ansi[2],
    ansi9: light.ansi[9],
    ansi10: light.ansi[10],
  });
  assert.equal(lightPalette.isDark, false);
  assert.equal(lightPalette.canvas, "#F5F5F2");
  assert.equal(lightPalette.surface, "#FFFFFF");
  assert.equal(lightPalette.recessed, "#EAEAE4");
  assert.equal(lightPalette.screenBg, "#151514");
  assert.equal(lightPalette.screenFg, "#FFFFFF");
  assert.equal(lightPalette.line, "#DCDCD5");
  assert.equal(lightPalette.lineInk, "#141413");
  assert.equal(lightPalette.signalRed, "#FF3B00");
  assert.equal(lightPalette.signalRedInk, "#C72E00");
  assert.equal(lightPalette.instrumentGreen, "#009E4F");
  assert.equal(lightPalette.instrumentGreenInk, "#00753A");
  assert.equal(lightPalette.diffAddFg, "#00753A");
  assert.equal(lightPalette.diffDelFg, "#C72E00");
  assert.equal(nextEditorialThemeName(light.colors), EDITORIAL_THEME_DARK);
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
  assert.ok(computeHexLuma("#F5F5F2") > 0.9);
  assert.ok(computeHexLuma("#111110") < 0.15);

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
    "mods/foundry-tabs/main.js",
    "mods/foundry-sidebar/main.js",
    "mods/foundry-status/main.js",
    "mods/foundry-modals/main.js",
    "mods/agent-chat/main.js",
    "mods/files-search/overlay-controller.js",
    "mods/files-search/panel-controller.js",
    "mods/files-search/viewer-controller.js",
    "mods/files-search/code-viewer.js",
    "mods/changes-review/main.js",
    "mods/pr-review/main.js",
    "mods/git-history/main.js",
  ];
  for (const rel of uiFiles) {
    const src = readFileSync(resolve(ROOT, rel), "utf8");
    assert.equal(/["']transparent["']/.test(src), false, `${rel} must not use invalid GPUI color string "transparent"`);
  }
});
