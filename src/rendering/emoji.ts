// Emoji in on-image text: drawn from the bundled Noto SVGs of
// assets/emoji/static; one outside that set is removed. Inside the layout each
// emoji is one private-use character, one em wide, so measuring and line
// breaking never split it; the tree draws it as an image.
import codes from "../../assets/emoji/codes.json";

const CODES: readonly string[] = codes;
const INDEX = new Map(CODES.map((code, i) => [code, i]));
/** Plane 15's private use area: no font has these, so they never clash with text. */
const BASE = 0xf0000;
// Emoji presentation only: a bare ♥ or ★ is a text symbol the fonts may draw (normalise.ts).
const PICTURE = /\p{Emoji_Presentation}|\uFE0F|\u200D|\p{Regional_Indicator}/u;
const segmenter = typeof Intl !== "undefined" && "Segmenter" in Intl ? new Intl.Segmenter(undefined, { granularity: "grapheme" }) : null;

const hex = (grapheme: string) => [...grapheme].map((c) => c.codePointAt(0)!.toString(16)).join("_");

/** The bundled code of an emoji grapheme (with or without its variation selector), or null. */
export function bundledCode(grapheme: string): string | null {
  const code = hex(grapheme);
  for (const candidate of [code, code.replaceAll("_fe0f", ""), `${code}_fe0f`]) if (INDEX.has(candidate)) return candidate;
  return null;
}

/** Each bundled emoji of `text` as its one private-use character. */
export function encodeEmoji(text: string): string {
  if (!segmenter || !PICTURE.test(text)) return text;
  let out = "";
  for (const { segment } of segmenter.segment(text)) {
    const code = PICTURE.test(segment) ? bundledCode(segment) : null;
    out += code === null ? segment : String.fromCodePoint(BASE + INDEX.get(code)!);
  }
  return out;
}

/** The emoji code of a private-use character from encodeEmoji, or null for any other character. */
export function emojiCodeOf(character: string): string | null {
  const point = character.codePointAt(0)! - BASE;
  return point >= 0 && point < CODES.length ? CODES[point]! : null;
}

/** encodeEmoji undone: each private-use character back to its emoji. */
export function decodeEmoji(text: string): string {
  return text.replace(/[\u{F0000}-\u{FFFFD}]/gu, (c) => {
    const code = emojiCodeOf(c);
    return code === null ? "" : String.fromCodePoint(...code.split("_").map((h) => parseInt(h, 16)));
  });
}

/** Splits a run of text into text and emoji parts, for drawing. */
export function emojiParts(text: string): Array<{ text: string } | { emoji: string }> {
  const parts: Array<{ text: string } | { emoji: string }> = [];
  let run = "";
  for (const character of encodeEmoji(text)) {
    const code = emojiCodeOf(character);
    if (code === null) {
      run += character;
      continue;
    }
    if (run) parts.push({ text: run });
    run = "";
    parts.push({ emoji: code });
  }
  if (run) parts.push({ text: run });
  return parts;
}
