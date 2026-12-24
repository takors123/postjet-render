// Auto-fit: wrap at the requested size, shrink only when the block is too
// tall, wrap further at the smallest size, then cut. A size the box sets is
// never shrunk: it wraps, and is cut when too tall.
import { fontFile, type FontWeight } from "./font-registry";
import { type FontBook, measurer } from "./measure";
import type { ResolvedTextBox } from "./resolve";
import {
  blockPadding,
  BREAK_WIDTH_FACTOR,
  linePitch,
  JOINED_MAX_LINES,
  MAX_LINES,
  resolveSize,
  SHRINK_STEP,
  SMALLEST_FONT_SIZE,
  SMALLEST_WALL_FONT_SIZE,
  STYLES,
  WALL,
} from "./styles";

export const ELLIPSIS = "…";

export type FitInput = {
  text: string;
  /** Font, size, line height, letter spacing and background of the box. */
  box: ResolvedTextBox;
  /** The column the lines break in, and the room the whole block may take (a bar's padding included). */
  area: { width: number; height: number };
  /** Wall of text: no line limit, smallest size 34. */
  wall?: boolean;
  fonts?: FontBook;
};

export type FitResult = {
  fontSize: number;
  lineHeight: number;
  lines: string[];
  overflow: boolean;
};

type Broken = { lines: string[]; tooWide: boolean };

/** Words are split on ordinary spaces only; no-break spaces keep words together. */
function words(paragraph: string): string[] {
  return paragraph.split(" ").filter((word) => word !== "");
}

/** Cuts one word that is wider than the line into pieces that fit. */
function splitWord(word: string, maxWidth: number, width: (text: string) => number): string[] {
  const pieces: string[] = [];
  let current = "";
  for (const character of word) {
    const candidate = current + character;
    if (current !== "" && width(candidate) > maxWidth) {
      pieces.push(current);
      current = character;
    } else {
      current = candidate;
    }
  }
  if (current !== "") pieces.push(current);
  return pieces;
}

/**
 * Greedy line breaking at `maxWidth`. Forced breaks are kept; an empty
 * paragraph gives an empty line. A word wider than the line marks the result
 * `tooWide` unless `splitWords` is set, in which case it is cut.
 */
export function breakLines(
  text: string,
  maxWidth: number,
  width: (text: string) => number,
  splitWords: boolean,
): Broken {
  const lines: string[] = [];
  let tooWide = false;
  for (const paragraph of text.split("\n")) {
    const list = words(paragraph);
    if (list.length === 0) {
      lines.push("");
      continue;
    }
    let current = "";
    const push = (word: string) => {
      const candidate = current === "" ? word : `${current} ${word}`;
      if (current !== "" && width(candidate) > maxWidth) {
        lines.push(current);
        current = word;
      } else {
        current = candidate;
      }
    };
    for (const word of list) {
      if (width(word) > maxWidth) {
        if (!splitWords) {
          tooWide = true;
          push(word);
          continue;
        }
        if (current !== "") {
          lines.push(current);
          current = "";
        }
        const pieces = splitWord(word, maxWidth, width);
        const last = pieces.pop() ?? "";
        lines.push(...pieces);
        current = last;
        continue;
      }
      push(word);
    }
    lines.push(current);
  }
  return { lines, tooWide };
}

/** Cuts `lines` to `keep` lines, the last one ending in an ellipsis that still fits. */
export function cutWithEllipsis(lines: string[], keep: number, maxWidth: number, width: (text: string) => number): string[] {
  const kept = lines.slice(0, Math.max(1, keep));
  let last = kept[kept.length - 1] ?? "";
  last = last.replace(/[\s.,;:!?…]+$/u, "");
  while (width(last + ELLIPSIS) > maxWidth) {
    const cut = last.lastIndexOf(" ");
    if (cut > 0) {
      last = last.slice(0, cut).replace(/[\s.,;:!?…]+$/u, "");
    } else if (last.length > 1) {
      last = last.slice(0, -1);
    } else {
      break;
    }
  }
  kept[kept.length - 1] = last + ELLIPSIS;
  return kept;
}

/**
 * Fits one text box in an area. Wraps at the requested size, shrinks by 2 px
 * while the block is too tall or has more than 4 lines, accepts more lines at the smallest size, and finally cuts the text
 * with "…" (`overflow: true`). Lines break greedily.
 */
export function fitText(input: FitInput): FitResult {
  const { text, box, area } = input;
  const wall = input.wall === true;
  const file = fontFile(box.font, box.weight).file;
  const mode = box.background.mode;
  const lineHeight = box.lineHeight;
  const start = box.fontSize ?? resolveSize(box.style, box.size).fontSize;
  // A size the box sets is the only size tried.
  const smallest = box.fontSize ?? (wall ? SMALLEST_WALL_FONT_SIZE : SMALLEST_FONT_SIZE);
  const maxWidth = area.width * BREAK_WIDTH_FACTOR;
  const maxLines = wall ? Number.POSITIVE_INFINITY : (STYLES[box.style].maxLines ?? (box.joined ? JOINED_MAX_LINES : MAX_LINES));

  let fontSize = Math.max(start, smallest);
  for (;;) {
    const atSmallest = fontSize <= smallest;
    const width = measurer(file, fontSize, box.letterSpacing, input.fonts);
    const broken = breakLines(text, maxWidth, width, atSmallest);
    const pitch = linePitch(mode, fontSize, lineHeight, box.joined);
    // The bar (or a joined caption's stack padding) reaches above and below the lines; it must fit too.
    const room = area.height - 2 * blockPadding(mode, fontSize, box.joined);
    const fitsHeight = broken.lines.length * pitch <= room;
    if (!broken.tooWide && fitsHeight && (broken.lines.length <= maxLines || atSmallest)) {
      return {
        fontSize,
        lineHeight,
        lines: broken.lines,
        overflow: false,
      };
    }
    if (atSmallest) {
      const keep = Math.floor(room / pitch);
      return {
        fontSize,
        lineHeight,
        lines: cutWithEllipsis(broken.lines, keep, maxWidth, width),
        overflow: true,
      };
    }
    fontSize = Math.max(smallest, fontSize - SHRINK_STEP);
  }
}

export type WallPart = { fontSize: number; lineHeight: number; weight: FontWeight; file: string; lines: string[] };

export type WallFit = {
  bodyFontSize: number;
  hook: WallPart;
  /** Pixels between the hook block and the body block. */
  gap: number;
  body: WallPart;
  overflow: boolean;
};

export type WallInput = {
  hook: string;
  body: string;
  /** Font, letter spacing and background of the box. */
  box: ResolvedTextBox;
  /** The room the whole block may take. Its height includes the bar's padding. */
  area: { width: number; height: number };
  /** The box's weight, line height and size; null keeps the wall's own. */
  weight?: number | null;
  lineHeight?: number | null;
  fontSize?: number | null;
  fonts?: FontBook;
};

/** Fits a wall of text: its first line, then its body, shrinking together with no line limit; at the smallest size the body is cut with "…". */
export function fitWall(input: WallInput): WallFit {
  const { hook, body, box, area } = input;
  const mode = box.background.mode;
  const maxWidth = area.width * BREAK_WIDTH_FACTOR;
  const hookFont = fontFile(box.font, input.weight ?? WALL.hookWeight);
  const bodyFont = fontFile(box.font, input.weight ?? WALL.bodyWeight);
  const hookLineHeight = input.lineHeight ?? WALL.hookLineHeight;
  const bodyLineHeight = input.lineHeight ?? WALL.bodyLineHeight;
  const smallest = input.fontSize ?? SMALLEST_WALL_FONT_SIZE;

  let bodySize = input.fontSize ?? WALL.bodyStart;
  for (;;) {
    const atSmallest = bodySize <= smallest;
    const hookSize = Math.round(bodySize * WALL.hookScale);
    const gap = Math.round(bodySize * WALL.gapScale);
    const hookWidth = measurer(hookFont.file, hookSize, box.letterSpacing, input.fonts);
    const bodyWidth = measurer(bodyFont.file, bodySize, box.letterSpacing, input.fonts);
    const hookLines = breakLines(hook, maxWidth, hookWidth, atSmallest);
    const bodyLines = breakLines(body, maxWidth, bodyWidth, atSmallest);
    const hookPitch = linePitch(mode, hookSize, hookLineHeight, box.joined);
    const bodyPitch = linePitch(mode, bodySize, bodyLineHeight, box.joined);
    const hookHeight = hookLines.lines.length * hookPitch;
    const bodyHeight = body === "" ? 0 : bodyLines.lines.length * bodyPitch;
    const total = hookHeight + (body === "" ? 0 : gap) + bodyHeight;
    // The bar's padding follows the hook's size (the block's first line).
    const room = area.height - 2 * blockPadding(mode, hookSize, box.joined, true);
    const tooWide = hookLines.tooWide || bodyLines.tooWide;
    const hookPart = (lines: string[]): WallPart => ({
      fontSize: hookSize,
      lineHeight: hookLineHeight,
      weight: hookFont.weight,
      file: hookFont.file,
      lines,
    });
    const bodyPart = (lines: string[]): WallPart => ({
      fontSize: bodySize,
      lineHeight: bodyLineHeight,
      weight: bodyFont.weight,
      file: bodyFont.file,
      lines,
    });
    if (!tooWide && total <= room) {
      return {
        bodyFontSize: bodySize,
        hook: hookPart(hookLines.lines),
        gap,
        body: bodyPart(body === "" ? [] : bodyLines.lines),
        overflow: false,
      };
    }
    if (atSmallest) {
      const hookKeep = Math.min(hookLines.lines.length, Math.max(1, Math.floor(room / hookPitch)));
      const hookCut =
        hookKeep < hookLines.lines.length
          ? cutWithEllipsis(hookLines.lines, hookKeep, maxWidth, hookWidth)
          : hookLines.lines;
      const left = room - hookKeep * hookPitch - gap;
      const bodyKeep = Math.floor(left / bodyPitch);
      const bodyCut =
        body === "" || bodyKeep <= 0
          ? []
          : bodyKeep < bodyLines.lines.length
            ? cutWithEllipsis(bodyLines.lines, bodyKeep, maxWidth, bodyWidth)
            : bodyLines.lines;
      return { bodyFontSize: bodySize, hook: hookPart(hookCut), gap, body: bodyPart(bodyCut), overflow: true };
    }
    bodySize = Math.max(smallest, bodySize - SHRINK_STEP);
  }
}
