// Text measurement with the font's own metrics (opentype.js), kerning on.
// Satori can't say how wide a text is, so the layout measures it here.
// Widths are cached per font and string, so a fit that tries many sizes is cheap.
// The ESM build itself: bundlers pick it for "opentype.js" and find no default
// export, while Node picks the CommonJS build, which has no named ones.
import { type Font, parse as parseFont } from "opentype.js/dist/opentype.mjs";

import { emojiCodeOf, encodeEmoji } from "./emoji";

type Entry = {
  font: Font;
  kerning: unknown;
  widths: Map<string, number>;
};

/** Parsed fonts by file name; `read` gives the bytes of one that isn't parsed yet. */
export type FontBook = { entries: Map<string, Entry>; read: (file: string) => ArrayBuffer };

const CACHE_LIMIT = 50_000;

export const createFontBook = (read: (file: string) => ArrayBuffer): FontBook => ({ entries: new Map(), read });

let fallback: FontBook | undefined;

/** The book used when none is passed: the package's own fonts (fonts.ts). */
export function setDefaultFontBook(book: FontBook): void {
  fallback = book;
}

export function defaultFontBook(): FontBook {
  if (!fallback) throw new Error("No font book: import ./fonts first, or pass one.");
  return fallback;
}

function entry(file: string, book: FontBook): Entry {
  let made = book.entries.get(file);
  if (!made) {
    const font = parseFont(book.read(file));
    made = { font, kerning: font.position.getKerningTables(), widths: new Map() };
    book.entries.set(file, made);
  }
  return made;
}

/** The parsed font, for glyph coverage checks. */
export function parsedFont(file: string, book: FontBook = defaultFontBook()): Font {
  return entry(file, book).font;
}

/** Advance width of `text` in font units, kerning applied between neighbours. */
function unitsWidth(e: Entry, text: string): number {
  const cached = e.widths.get(text);
  if (cached !== undefined) return cached;
  let width = 0;
  let previous: number | null = null;
  for (const character of encodeEmoji(text)) {
    // An emoji is drawn as a square picture one em wide.
    if (emojiCodeOf(character) !== null) {
      width += e.font.unitsPerEm;
      previous = null;
      continue;
    }
    const index = e.font.charToGlyphIndex(character);
    const glyph = e.font.glyphs.get(index);
    if (previous !== null) width += e.font.position.getKerningValue(e.kerning, previous, index) || 0;
    width += glyph.advanceWidth || 0;
    previous = index;
  }
  if (e.widths.size >= CACHE_LIMIT) e.widths.clear();
  e.widths.set(text, width);
  return width;
}

/**
 * A measurer bound to one font file and size, for the fitter's inner loop:
 * the width of a text in pixels. Letter spacing goes between characters, as
 * Satori draws it.
 */
export function measurer(file: string, fontSize: number, letterSpacing = 0, book: FontBook = defaultFontBook()): (text: string) => number {
  const e = entry(file, book);
  const scale = fontSize / e.font.unitsPerEm;
  if (letterSpacing === 0) return (text) => unitsWidth(e, text) * scale;
  return (text) => unitsWidth(e, text) * scale + letterSpacing * Math.max(0, [...encodeEmoji(text)].length - 1);
}

/** Width of `text` in pixels at `fontSize`. */
export function measureText(text: string, file: string, fontSize: number, letterSpacing = 0, book?: FontBook): number {
  return measurer(file, fontSize, letterSpacing, book)(text);
}
