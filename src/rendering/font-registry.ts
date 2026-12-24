// The bundled font families: static TTF files in assets/fonts, each family with its licence beside it.
import type { FontId } from "../types";

export type FontWeight = 100 | 200 | 300 | 400 | 500 | 600 | 700 | 800 | 900;
/** A theme's kind of letter. */
export type FontFamily = "sans" | "serif";

export type BundledFont = {
  id: FontId;
  /** The family name, which Satori matches `fontFamily` against. */
  name: string;
  files: Partial<Record<FontWeight, string>>;
};

const WEIGHT_NAMES: Partial<Record<FontWeight, string>> = {
  400: "Regular",
  500: "Medium",
  600: "SemiBold",
  700: "Bold",
  800: "ExtraBold",
  900: "Black",
};
const ALL: FontWeight[] = [400, 500, 600, 700, 800, 900];
const UP_TO_700: FontWeight[] = [400, 500, 600, 700];

function face(id: FontId, name: string, prefix: string, weights: FontWeight[]): BundledFont {
  return { id, name, files: Object.fromEntries(weights.map((w) => [w, `${prefix}-${WEIGHT_NAMES[w]}.ttf`])) };
}

export const FONTS: Record<FontId, BundledFont> = {
  tiktok_sans: face("tiktok_sans", "TikTok Sans", "TikTokSans", ALL),
  inter: face("inter", "Inter", "Inter", ALL),
  montserrat: face("montserrat", "Montserrat", "Montserrat", ALL),
  poppins: face("poppins", "Poppins", "Poppins", ALL),
  oswald: face("oswald", "Oswald", "Oswald", UP_TO_700),
  bebas_neue: face("bebas_neue", "Bebas Neue", "BebasNeue", [400]),
  anton: face("anton", "Anton", "Anton", [400]),
  display_serif: face("display_serif", "Display Serif", "DisplaySerif", ALL),
  text_serif: face("text_serif", "Text Serif", "TextSerif", [400, 600, 700]),
  caveat: face("caveat", "Caveat", "Caveat", UP_TO_700),
};

/** The family a theme draws with when neither the box nor its style names one. */
export const THEME_FONTS: Record<FontFamily, FontId> = { sans: "tiktok_sans", serif: "text_serif" };

export type FontFileInfo = { id: FontId; name: string; weight: FontWeight; file: string };

const BY_FILE = new Map<string, FontFileInfo>(
  Object.values(FONTS).flatMap((f) =>
    Object.entries(f.files).map(([weight, file]) => [file, { id: f.id, name: f.name, weight: Number(weight) as FontWeight, file }]),
  ),
);

/** Every bundled font file. */
export const FONT_FILES: readonly string[] = [...BY_FILE.keys()];

/** The family and weight of a bundled file, or undefined for any other name. */
export function fontFileInfo(file: string): FontFileInfo | undefined {
  return BY_FILE.get(file);
}

/** The file a family draws `weight` with: the nearest weight it has, the heavier one on a tie. */
export function fontFile(id: FontId, weight: number): FontFileInfo {
  const files = FONTS[id].files;
  let best: FontWeight | undefined;
  for (const key of Object.keys(files)) {
    const w = Number(key) as FontWeight;
    if (best === undefined || Math.abs(w - weight) < Math.abs(best - weight) || (Math.abs(w - weight) === Math.abs(best - weight) && w > best)) {
      best = w;
    }
  }
  return BY_FILE.get(files[best!]!)!;
}
