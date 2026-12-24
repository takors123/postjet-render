// The text styles and the size table. A text box's own fields override its
// style's (resolve.ts).
import type { FontId, TextBackground, TextCase, TextSize, TextStyle } from "../types";
import type { FontFamily, FontWeight } from "./font-registry";

export type { FontFamily, FontWeight };

/** The theme tokens the renderer reads. */
export type RenderTheme = { primary?: string; accent?: string; fontFamily: FontFamily };

export type Fill =
  | { kind: "none" }
  | { kind: "pill"; color: string; alpha: number }
  | { kind: "band" };

export type StyleSpec = {
  color: string;
  weight: FontWeight;
  fill: Fill;
  /** Outline width as a factor of the font size. 0 for none. */
  outline: number;
  outlineColor: string;
  shadow: "none" | "dark" | "light";
  /** Pill corner radius as a factor of the font size. */
  radius: number;
  /** Renders one size larger than requested, with tighter lines. */
  sizeBump: boolean;
  /** A `*phrase*` may take the theme's accent colour. */
  accent: boolean;
  /** Line pills touch, so a box reads as one shape; boxes of a group sit further apart. */
  joined?: boolean;
  /** A look with its own font and case: a box's own font or case still wins; otherwise the theme's family. */
  font?: FontId;
  textCase?: TextCase;
  /** The weight a wall of text draws with (WALL's otherwise). */
  wallWeight?: FontWeight;
  /** Its own size table (bold_caps' large capitals); SIZES otherwise. */
  sizes?: Record<TextSize, SizeSpec>;
  /** Tracking in px, and the share of the text area's width the lines may use, when the box sets neither. */
  letterSpacing?: number;
  width?: number;
  /** Lines before auto-fit shrinks (MAX_LINES, or JOINED_MAX_LINES for a joined caption, otherwise). */
  maxLines?: number;
};

const none: Fill = { kind: "none" };

export const STYLES: Record<TextStyle, StyleSpec> = {
  outline: {
    color: "#FFFFFF",
    weight: 800,
    fill: none,
    outline: 0.12,
    outlineColor: "#000000",
    shadow: "none",
    radius: 0,
    sizeBump: false,
    accent: false,
  },
  white_text: {
    color: "#FFFFFF",
    weight: 700,
    fill: none,
    outline: 0,
    outlineColor: "#000000",
    shadow: "dark",
    radius: 0,
    sizeBump: false,
    accent: false,
  },
  black_text: {
    color: "#000000",
    weight: 700,
    fill: none,
    outline: 0,
    outlineColor: "#000000",
    shadow: "light",
    radius: 0,
    sizeBump: false,
    accent: false,
  },
  yellow_text: {
    color: "#FFE600",
    weight: 800,
    fill: none,
    outline: 0.1,
    outlineColor: "#000000",
    shadow: "none",
    radius: 0,
    sizeBump: false,
    accent: false,
  },
  white_bg: {
    color: "#171717",
    weight: 700,
    fill: { kind: "pill", color: "#FFFFFF", alpha: 1 },
    outline: 0,
    outlineColor: "#000000",
    shadow: "none",
    radius: 0.3,
    sizeBump: false,
    accent: false,
  },
  black_bg: {
    color: "#FFFFFF",
    weight: 700,
    fill: { kind: "pill", color: "#000000", alpha: 1 },
    outline: 0,
    outlineColor: "#000000",
    shadow: "none",
    radius: 0.3,
    sizeBump: false,
    accent: false,
  },
  white_50: {
    color: "#000000",
    weight: 700,
    fill: { kind: "pill", color: "#FFFFFF", alpha: 0.5 },
    outline: 0,
    outlineColor: "#000000",
    shadow: "none",
    radius: 0.3,
    sizeBump: false,
    accent: false,
  },
  black_50: {
    color: "#FFFFFF",
    weight: 700,
    fill: { kind: "pill", color: "#000000", alpha: 0.5 },
    outline: 0,
    outlineColor: "#000000",
    shadow: "none",
    radius: 0.3,
    sizeBump: false,
    accent: false,
  },
  band: {
    color: "#FFFFFF",
    weight: 700,
    fill: { kind: "band" },
    outline: 0,
    outlineColor: "#000000",
    shadow: "none",
    radius: 0,
    sizeBump: false,
    accent: false,
  },
  // White boxes that touch, so a few lines read as one shape.
  caption: {
    color: "#171717",
    weight: 600,
    fill: { kind: "pill", color: "#FFFFFF", alpha: 1 },
    outline: 0,
    outlineColor: "#000000",
    shadow: "none",
    radius: 0.24,
    sizeBump: false,
    accent: false,
    joined: true,
    font: "tiktok_sans",
    wallWeight: 500,
    sizes: {
      s: { fontSize: 49, lineHeight: 1.28 },
      m: { fontSize: 55, lineHeight: 1.28 },
      l: { fontSize: 72, lineHeight: 1.26 },
      xl: { fontSize: 88, lineHeight: 1.24 },
    },
  },
  hook: {
    color: "#FFFFFF",
    weight: 800,
    fill: none,
    outline: 0.14,
    outlineColor: "#000000",
    shadow: "none",
    radius: 0,
    sizeBump: true,
    accent: true,
  },
  outline_dark: {
    color: "#000000",
    weight: 800,
    fill: none,
    outline: 0.12,
    outlineColor: "#FFFFFF",
    shadow: "none",
    radius: 0,
    sizeBump: false,
    accent: false,
  },
  light_pink: {
    color: "#F9C6D3",
    weight: 800,
    fill: none,
    outline: 0.1,
    outlineColor: "#000000",
    shadow: "none",
    radius: 0,
    sizeBump: false,
    accent: false,
  },
  muted_red: {
    color: "#E25555",
    weight: 700,
    fill: none,
    outline: 0,
    outlineColor: "#000000",
    shadow: "light",
    radius: 0,
    sizeBump: false,
    accent: false,
  },
  navy_blue: {
    color: "#1E3A8A",
    weight: 700,
    fill: none,
    outline: 0,
    outlineColor: "#000000",
    shadow: "light",
    radius: 0,
    sizeBump: false,
    accent: false,
  },
  // Bold white TikTok Sans, no edge and no shadow: tint the picture to keep it readable.
  tiktok: {
    color: "#FFFFFF",
    weight: 700,
    fill: none,
    outline: 0,
    outlineColor: "#000000",
    shadow: "none",
    radius: 0,
    sizeBump: false,
    accent: false,
    font: "tiktok_sans",
    wallWeight: 700,
    letterSpacing: -1.1,
    width: 1.06,
    maxLines: 12,
    sizes: {
      s: { fontSize: 49, lineHeight: 1.28 },
      m: { fontSize: 55, lineHeight: 1.27 },
      l: { fontSize: 72, lineHeight: 1.18 },
      xl: { fontSize: 88, lineHeight: 1.12 },
    },
  },
  // Condensed capitals in pale yellow, for a cover. The stroke of the same colour makes Bebas Neue bolder.
  bold_caps: {
    color: "#FFF29E",
    weight: 400,
    fill: none,
    outline: 0.0333,
    outlineColor: "#FFF29E",
    shadow: "none",
    radius: 0,
    sizeBump: false,
    accent: false,
    font: "bebas_neue",
    textCase: "upper",
    width: 0.97,
    sizes: {
      s: { fontSize: 80, lineHeight: 1.3 },
      m: { fontSize: 86, lineHeight: 1.3 },
      l: { fontSize: 90, lineHeight: 1.3 },
      xl: { fontSize: 96, lineHeight: 1.28 },
    },
  },
};

export type SizeSpec = { fontSize: number; lineHeight: number };

export const SIZES: Record<TextSize, SizeSpec> = {
  s: { fontSize: 49, lineHeight: 1.28 },
  m: { fontSize: 58, lineHeight: 1.22 },
  l: { fontSize: 72, lineHeight: 1.18 },
  xl: { fontSize: 88, lineHeight: 1.12 },
};

/** `hook`: one size larger than requested, tighter lines. `xl` stays `xl`, at 96 px. */
export const HOOK_SIZES: Record<TextSize, SizeSpec> = {
  s: { fontSize: 58, lineHeight: 1.14 },
  m: { fontSize: 72, lineHeight: 1.1 },
  l: { fontSize: 88, lineHeight: 1.04 },
  xl: { fontSize: 96, lineHeight: 1.04 },
};

/** Auto-fit never goes below these. */
export const SMALLEST_FONT_SIZE = 40;
export const SMALLEST_WALL_FONT_SIZE = 34;
/** Auto-fit shrinks in steps of this many pixels. */
export const SHRINK_STEP = 2;
/** Boxes have at most this many lines before shrinking (wall of text has no limit). */
export const MAX_LINES = 4;
/** A joined caption paragraph may run longer before it shrinks. */
export const JOINED_MAX_LINES = 6;
/** Lines break at this share of the text area's width. */
export const BREAK_WIDTH_FACTOR = 0.97;

/** Pill padding as factors of the font size: above and below each line, and at each end. */
export const PILL_PAD_Y = 0.22;
export const PILL_PAD_X = 0.6;
/**
 * A joined caption's lines have no padding above and below each: its fills reach this far above
 * the first line and below the last, and as far around each line, so they overlap into one stack
 *.
 */
export const JOINED_PAD_Y = 0.17;
/** A bar extends this far above and below the text block, as a factor of the font size. */
export const BAND_PAD_Y = 0.16;
/** A card's padding and corner radius, and its header line's size, weight, colour and gap: factors of the words' font size. */
export const CARD = { padY: 0.55, padX: 0.6, radius: 0.45, headerScale: 0.65, headerWeight: 600, headerColor: "#6B7280", headerGap: 0.3 } as const;
/**
 * A round badge: its width, the gap after it and its mark's size, as factors
 * of the words' font size; the circle in the words' colour, the mark in BADGE.ink or white on it.
 */
export const BADGE = { size: 1.05, gap: 0.35, mark: 0.62, ink: "#171717" } as const;
/** The room a badge takes before its line's words, in px. */
export const badgeRoom = (fontSize: number) => Math.round(BADGE.size * fontSize) + Math.round(BADGE.gap * fontSize);
/** Dark shadow of `white_text` and light shadow of `black_text`, as factors of the font size. */
export const SHADOW = { offsetY: 0.035, blur: 0.16, darkAlpha: 0.55, lightAlpha: 0.7 };

/** A wall of text: its first line and its body at one size, set nearly solid. */
export const WALL = {
  bodyStart: 55,
  hookScale: 1,
  gapScale: 0,
  hookWeight: 700,
  bodyWeight: 700,
  hookLineHeight: 1.02,
  bodyLineHeight: 1.02,
};

/** A wall in white boxes: lines set solid inside one white shape that reaches past the first and last. */
export const BOXED_WALL = { lineHeight: 1, padY: 0.27, width: 1.06 } as const;

/** Font size and line height a style renders at for a requested size. */
export function resolveSize(style: TextStyle, size: TextSize): SizeSpec {
  const spec = STYLES[style];
  return spec.sizes?.[size] ?? (spec.sizeBump ? HOOK_SIZES[size] : SIZES[size]);
}

/** Pill padding in pixels; a card's lines keep off its sides. Zero otherwise. A joined caption's lines have none above and below. */
export function pillPadding(mode: TextBackground, fontSize: number, joined = false): { x: number; y: number } {
  if (mode === "card") return { x: Math.round(CARD.padX * fontSize), y: 0 };
  if (mode !== "pill") return { x: 0, y: 0 };
  return { x: Math.round(PILL_PAD_X * fontSize), y: joined ? 0 : Math.round(PILL_PAD_Y * fontSize) };
}

/** Space between two boxes of one position: wider when both are joined captions. */
export function boxGap(aboveJoined: boolean, belowJoined: boolean, fontSize: number, base: number): number {
  return aboveJoined && belowJoined ? Math.round(JOINED_BOX_GAP * fontSize) : base;
}
export const JOINED_BOX_GAP = 1.6;

/** Padding above and below the whole block. Only a bar, a card and a joined caption's stack have one. */
export function blockPadding(mode: TextBackground, fontSize: number, joined = false, wall = false): number {
  if (mode === "bar") return Math.round(BAND_PAD_Y * fontSize);
  if (mode === "card") return Math.round(CARD.padY * fontSize);
  return mode === "pill" && joined ? Math.round((wall ? BOXED_WALL.padY : JOINED_PAD_Y) * fontSize) : 0;
}

/** Vertical distance from one line's top to the next: the line box plus the pill padding. */
export function linePitch(mode: TextBackground, fontSize: number, lineHeight: number, joined = false): number {
  return Math.round(fontSize * lineHeight) + 2 * pillPadding(mode, fontSize, joined).y;
}
