// The vocabulary of a slide: text styles, sizes, places and colours.

/** A BCP 47 tag ("en", "fr-CA"). French gets French quotes and narrow no-break spaces. */
export type Language = string;

/** The two canvases: 1080 × 1920 (TikTok, Reels, Shorts, Stories) and 1080 × 1350 (Instagram's feed). */
export const SIZES_OF_CANVAS = ["9:16", "4:5"] as const;
export type CanvasSize = (typeof SIZES_OF_CANVAS)[number];

export const TEXT_STYLES = [
  "outline",
  "white_text",
  "black_text",
  "yellow_text",
  "white_bg",
  "black_bg",
  "white_50",
  "black_50",
  "band",
  "hook",
  "caption",
  "outline_dark",
  "light_pink",
  "muted_red",
  "navy_blue",
  "tiktok",
  "bold_caps",
] as const;
export type TextStyle = (typeof TEXT_STYLES)[number];

export const TEXT_SIZES = ["s", "m", "l", "xl"] as const;
export type TextSize = (typeof TEXT_SIZES)[number];
export const TEXT_POSITIONS = ["top", "middle", "bottom"] as const;
export type TextPosition = (typeof TEXT_POSITIONS)[number];
export const TEXT_ALIGNS = ["left", "center", "right"] as const;
export type TextAlign = (typeof TEXT_ALIGNS)[number];
export const TEXT_CASES = ["default", "upper", "lower", "title"] as const;
export type TextCase = (typeof TEXT_CASES)[number];
/** `pill`: a box behind each line. `bar`: a strip across the whole width. `card`: one rounded card behind the whole box. */
export const TEXT_BACKGROUNDS = ["none", "pill", "bar", "card"] as const;
export type TextBackground = (typeof TEXT_BACKGROUNDS)[number];

/** The bundled font families. */
export const FONT_IDS = ["tiktok_sans", "inter", "montserrat", "poppins", "oswald", "bebas_neue", "anton", "display_serif", "text_serif", "caveat"] as const;
export type FontId = (typeof FONT_IDS)[number];

export const QR_PLACES = ["top_left", "top_right", "center", "bottom_left", "bottom", "bottom_right"] as const;
export type QrPlace = (typeof QR_PLACES)[number];
/** A QR code's width with its quiet zone, as a share of the canvas width. */
export const QR_SIZE = { min: 0.25, max: 0.6, default: 0.4 } as const;

export const CORNERS = ["bottom_left", "bottom_right", "top_left", "top_right"] as const;
export type Corner = (typeof CORNERS)[number];
/** The width of a person keyed into a corner, as a share of the canvas width. */
export const CORNER_SIZE = { min: 0.3, max: 0.6, default: 0.45 } as const;

/** One text box. Everything but its words, style, size and place comes from the style unless it is set here. */
export type TextBox = {
  id: string;
  text: string;
  style: TextStyle;
  size: TextSize;
  /** Where the box stands when it has no `x` and `y`. */
  position: TextPosition;
  align?: TextAlign;
  font?: FontId;
  /** 100 to 900; the nearest weight the family has is drawn. */
  weight?: number;
  /** Pixels on the 1080-wide canvas. Set, the text is never shrunk to fit. */
  fontSize?: number;
  /** Share of the text area's width the lines may use. */
  width?: number;
  color?: string;
  background?: TextBackground;
  backgroundColor?: string;
  backgroundOpacity?: number;
  opacity?: number;
  strokeColor?: string;
  strokeWidth?: number;
  lineHeight?: number;
  letterSpacing?: number;
  rotation?: number;
  skewX?: number;
  skewY?: number;
  textCase?: TextCase;
  /** A `card` box's small line above its words. */
  header?: string;
  /** Pixels above the box in its stack, in place of the usual gap. */
  gapAbove?: number;
  /** A round badge before the first line: a number, → or ✓. */
  badge?: string;
  /** The box's centre, as fractions of the canvas. */
  x?: number;
  y?: number;
};

/** A colour over the picture, under the text. */
export type Tint = { color: string; opacity: number };
