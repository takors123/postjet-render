// Text clean-up before layout.
import type { Language } from "../types";
import { decodeEmoji, encodeEmoji } from "./emoji";
import { fontFile, THEME_FONTS } from "./font-registry";
import { type FontBook, parsedFont } from "./measure";

export const NNBSP = " ";
const NBSP = " ";

// Emoji outside the bundled set (emoji.ts), which are removed: characters shown as emoji by default, a pictograph turned into one by
// variation selector 16 or joined to another by the zero-width joiner, skin
// tones, flags (regional indicators), keycap combiners, the joiner, both
// variation selectors and tag characters. A keycap's digit stays.
const EMOJI = new RegExp(
  [
    "\\p{Emoji_Presentation}",
    "\\p{Extended_Pictographic}\\uFE0F",
    "\\p{Extended_Pictographic}(?=\\u200D)",
    "(?<=\\u200D)\\p{Extended_Pictographic}",
    "\\p{Emoji_Modifier}",
    "[\\u{1F1E6}-\\u{1F1FF}]",
    "\\u20E3",
    "\\u200D",
    "[\\uFE0E\\uFE0F]",
    "[\\u{E0020}-\\u{E007F}]",
  ].join("|"),
  "gu",
);

// What is left are text symbols such as © ® ™ ★ ↔. They stay when the fonts
// can draw them and go otherwise, so a slide never shows an empty box.
// The Miscellaneous Symbols and Dingbats blocks are named too: newer Unicode data
// (Node 22.23) no longer counts some of them, ★ for one, as pictographic.
// The arrow (→) is named too: Bebas Neue has none.
const PICTOGRAPH = /[\p{Extended_Pictographic}\u2600-\u27BF→]/gu;
// A tick some families lack is drawn as √, or as a bullet where that is missing too; an arrow as a chevron.
const STAND_INS: Record<string, readonly string[]> = { "✓": ["√", "•"], "→": ["›", ">"] };
// Letters of scripts other than Latin (Arabic, Hebrew, CJK…) the font has no glyph for go too.
const OTHER_SCRIPT = /(?=\p{L})\P{Script=Latin}/gu;
// With no font named: the theme families' (the weights of a family cover the same characters).
const THEME_FILES = Object.values(THEME_FONTS).map((id) => fontFile(id, 700).file);
const drawable = new Map<string, boolean>();

/** Every one of `files` has a glyph for the character; with no files, either theme family does. */
function canDraw(character: string, files: readonly string[] | undefined, book: FontBook | undefined): boolean {
  const key = `${files?.join(",") ?? "any"}:${character}`;
  const cached = drawable.get(key);
  if (cached !== undefined) return cached;
  const has = (file: string) => parsedFont(file, book).charToGlyphIndex(character) !== 0;
  const result = files ? files.every(has) : THEME_FILES.some(has);
  drawable.set(key, result);
  return result;
}

/** A straight double quote opens when nothing, a space or an opening bracket comes before it. */
function opensQuote(text: string, index: number): boolean {
  if (index === 0) return true;
  const before = text[index - 1] ?? "";
  return /[\s([{«‘“\-–—]/.test(before);
}

const isFrench = (language: Language) => /^fr\b/i.test(language);

function typographicQuotes(text: string, language: Language): string {
  const open = isFrench(language) ? "«" : "“";
  const close = isFrench(language) ? "»" : "”";
  let out = "";
  for (let i = 0; i < text.length; i++) {
    const character = text[i] ?? "";
    if (character === '"') {
      out += opensQuote(text, i) ? open : close;
    } else if (character === "'" || character === "`" || character === "´") {
      out += "’";
    } else {
      out += character;
    }
  }
  return out;
}

/**
 * Cleans one text box's text: typographic apostrophes and quotes, French
 * narrow no-break spaces before `; : ! ?` and inside « », emoji outside the bundled set removed,
 * runs of spaces collapsed, ends trimmed. Forced line breaks (`\n`) are kept.
 * Text symbols (© ® ™ ★) and letters of other scripts stay when every font
 * file in `files` has them, or, with no files, when either theme family has
 * them; a tick the font lacks becomes one it has.
 */
export function normaliseSlideText(text: string, language: Language, files?: readonly string[], book?: FontBook): string {
  // A bundled emoji is kept, drawn as a picture; the rest go.
  let out = encodeEmoji(text.replace(/\r\n?/g, "\n"))
    .replace(EMOJI, "")
    .replace(PICTOGRAPH, (character) => [character, ...(STAND_INS[character] ?? [])].find((c) => canDraw(c, files, book)) ?? "")
    .replace(OTHER_SCRIPT, (character) => (canDraw(character, files, book) ? character : ""));
  out = typographicQuotes(out, language);
  out = out.replace(/\.{3}/g, "…");
  // Collapse runs of ordinary spaces (tabs and no-break spaces count as spaces).
  out = out.replace(/[ \t ]{2,}/g, " ");
  // A name after a middle dot (" · Name") stays with its dot, so no line starts or ends on a lone "·".
  out = out.replace(/ · /g, `${NBSP}·${NBSP}`);
  if (isFrench(language)) {
    out = out.replace(/[   ]+([;:!?])/g, `${NNBSP}$1`);
    out = out.replace(/«[   ]*/g, `«${NNBSP}`);
    out = out.replace(/[   ]*»/g, `${NNBSP}»`);
  }
  // Most bundled families have no narrow no-break space: they get a no-break space.
  if (out.includes(NNBSP) && !canDraw(NNBSP, files, book)) out = out.replaceAll(NNBSP, NBSP);
  // Strip spaces around forced breaks and cap blank lines at one.
  out = out.replace(/[ \t  ]*\n[ \t  ]*/g, "\n").replace(/\n{3,}/g, "\n\n");
  return decodeEmoji(out.replace(new RegExp(`^[ \\t${NBSP}\\n]+|[ \\t${NBSP}\\n]+$`, "g"), ""));
}

/** The letters of `text` that its font can't draw and that normaliseSlideText leaves out, each once. */
export function undrawnLetters(text: string, files: readonly string[], book?: FontBook): string[] {
  return [...new Set(text.match(OTHER_SCRIPT) ?? [])].filter((character) => !canDraw(character, files, book));
}
