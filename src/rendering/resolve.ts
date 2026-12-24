// A text box merged with its style: one fully specified record that fit,
// layout and the overlay tree read.
import type { FontId, Language, TextAlign, TextBackground, TextCase, TextPosition, TextSize, TextStyle } from "../types";
import type { TextBox } from "../types";
import { THEME_FONTS } from "./font-registry";
import { type RenderTheme, resolveSize, STYLES, type StyleSpec } from "./styles";

export type ResolvedBackground = { mode: TextBackground; color: string; opacity: number };

export type ResolvedTextBox = {
  id: string;
  text: string;
  style: TextStyle;
  size: TextSize;
  font: FontId;
  /** Requested weight; the font file snaps it to the nearest weight the family has. */
  weight: number;
  /** Pixels on the canvas; null means auto-fit from the preset's size table. */
  fontSize: number | null;
  lineHeight: number;
  /** Share of the text area's width the lines may use. */
  width: number;
  color: string;
  background: ResolvedBackground;
  /** Pill corner radius, as a factor of the font size. */
  radius: number;
  /** Line pills touch (the classic caption). */
  joined: boolean;
  opacity: number;
  /** `em`: a factor of the final font size (the styles); `px`: the box's own width. 0 is none. */
  stroke: { width: number; color: string; unit: "em" | "px" };
  shadow: StyleSpec["shadow"];
  /** A card's header line; null without a card or a header. */
  header: string | null;
  letterSpacing: number;
  /** Pixels above the box in its position's stack, in place of the usual gap; null for the usual. */
  gapAbove: number | null;
  /** A round badge before the first line; null for none. */
  badge: string | null;
  rotation: number;
  skewX: number;
  skewY: number;
  textCase: TextCase;
  align: TextAlign;
  position: TextPosition;
  /** The box's centre as fractions of the canvas when it has one; null when placed by `position`. */
  x: number | null;
  y: number | null;
  /** A `*phrase*` takes the theme's accent colour. */
  accent: boolean;
};

export const DEFAULT_BAND_COLOR = "#000000";
/** What a background looks like on a style that has none of its own. */
const BACKGROUND_DEFAULTS: Record<TextBackground, { color: string; opacity: number }> = {
  none: { color: "#000000", opacity: 0 },
  pill: { color: "#FFFFFF", opacity: 1 },
  bar: { color: "#000000", opacity: 0.6 },
  card: { color: "#FFFFFF", opacity: 1 },
};
const PILL_RADIUS = 0.3;

function presetBackground(spec: StyleSpec, theme: Pick<RenderTheme, "primary">): ResolvedBackground {
  switch (spec.fill.kind) {
    case "pill":
      return { mode: "pill", color: spec.fill.color, opacity: spec.fill.alpha };
    case "band":
      return { mode: "bar", color: theme.primary ?? DEFAULT_BAND_COLOR, opacity: 1 };
    case "none":
      return { mode: "none", ...BACKGROUND_DEFAULTS.none };
  }
}

export function resolveTextBox(box: TextBox, theme: Pick<RenderTheme, "primary" | "fontFamily">): ResolvedTextBox {
  const spec = STYLES[box.style];
  const preset = presetBackground(spec, theme);
  const mode = box.background ?? preset.mode;
  const base = mode === preset.mode ? preset : BACKGROUND_DEFAULTS[mode];
  const placed = box.x !== undefined && box.y !== undefined;
  const strokeColor = box.strokeColor ?? spec.outlineColor;
  return {
    id: box.id,
    text: box.text,
    style: box.style,
    size: box.size,
    font: box.font ?? spec.font ?? THEME_FONTS[theme.fontFamily],
    weight: box.weight ?? spec.weight,
    fontSize: box.fontSize ?? null,
    lineHeight: box.lineHeight ?? resolveSize(box.style, box.size).lineHeight,
    width: box.width ?? spec.width ?? 1,
    color: box.color ?? spec.color,
    background: { mode, color: box.backgroundColor ?? base.color, opacity: box.backgroundOpacity ?? base.opacity },
    radius: spec.fill.kind === "pill" ? spec.radius : PILL_RADIUS,
    joined: spec.joined === true && mode === "pill",
    opacity: box.opacity ?? 1,
    stroke:
      box.strokeWidth !== undefined
        ? { width: box.strokeWidth, color: strokeColor, unit: "px" }
        : { width: spec.outline, color: strokeColor, unit: "em" },
    // A card is opaque: its words need no shadow (and a card's blocks then share one layer).
    shadow: mode === "card" ? "none" : spec.shadow,
    header: mode === "card" && box.header?.trim() ? box.header.trim() : null,
    letterSpacing: box.letterSpacing ?? spec.letterSpacing ?? 0,
    gapAbove: box.gapAbove ?? null,
    badge: box.badge ?? null,
    rotation: box.rotation ?? 0,
    skewX: box.skewX ?? 0,
    skewY: box.skewY ?? 0,
    textCase: box.textCase ?? spec.textCase ?? "default",
    align: box.align ?? "center",
    position: box.position,
    x: placed ? box.x! : null,
    y: placed ? box.y! : null,
    accent: spec.accent,
  };
}

/** Text case, applied before layout. Title case capitalises each word's first letter, as CSS `capitalize` does. */
export function applyTextCase(text: string, textCase: TextCase, language: Language): string {
  switch (textCase) {
    case "upper":
      return text.toLocaleUpperCase(language);
    case "lower":
      return text.toLocaleLowerCase(language);
    case "title":
      return text.replace(/(^|[\s«“‘"(\[¿¡*])(\p{L})/gu, (_, before: string, letter: string) => before + letter.toLocaleUpperCase(language));
    case "default":
      return text;
  }
}
