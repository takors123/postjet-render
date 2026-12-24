// Slide layout: the font size, line breaks and place of every text box.
import type { Language, CanvasSize, TextPosition } from "../types";
import type { TextBox } from "../types";
import { blockRoom, blockTop, BOX_GAP, CANVAS, type Rect, textArea } from "./canvas";
import { fitText, fitWall } from "./fit";
import { fontFile, FONTS, type FontWeight } from "./font-registry";
import { defaultFontBook, type FontBook } from "./measure";
import { normaliseSlideText } from "./normalise";
import type { OverlayBlock, OverlayLine } from "./overlay-tree";
import { applyTextCase, type ResolvedTextBox, resolveTextBox } from "./resolve";
import { badgeRoom, blockPadding, BOXED_WALL, boxGap, CARD, linePitch, pillPadding, resolveSize, type RenderTheme, STYLES, WALL } from "./styles";

export type SlideLayout = "boxes" | "wall";

export type RenderWarning = { kind: "text_overflow"; box: string; message: string };

export type BoxLayout = { box: string; fontSize: number; lines: string[]; overflow: boolean };

export type FitCheck = { overflow: boolean; boxes: Array<{ box: string; overflow: boolean; fontSize: number }> };

export type SlideLayoutResult = { blocks: OverlayBlock[]; layout: BoxLayout[]; warnings: RenderWarning[] };

/** One text box laid out, before it is placed on the canvas. */
type Piece = {
  file: string;
  weight: FontWeight;
  fontSize: number;
  lineHeight: number;
  lines: string[];
  /** The normalised text the lines were cut from (asterisks removed). */
  source: string;
  accent: [number, number] | null;
  /** A card's header line has its own colour; the box's otherwise. */
  color?: string;
};
type LaidOutBox = {
  box: ResolvedTextBox;
  /** The text box it came from: a caption's title and paragraph share it. */
  group: string;
  pieces: Piece[];
  gaps: number[];
  height: number;
  /** Cut with "…" at the smallest size. */
  overflow: boolean;
  /** Its group of boxes is taller than the text area, so it runs into the keep-clear margin. */
  spill: boolean;
};

/** `*phrase*` marks the accent phrase. Only the first pair counts; the asterisks are removed. */
export function extractAccent(text: string): { text: string; range: [number, number] | null } {
  const match = /\*([^*\n]+)\*/.exec(text);
  if (!match || match.index === undefined) return { text, range: null };
  const start = match.index;
  const phrase = match[1] ?? "";
  const stripped = text.slice(0, start) + phrase + text.slice(start + match[0].length);
  return { text: stripped, range: [start, start + phrase.length] };
}

/** Splits each line into plain and accent segments by finding the line in the source text. */
function segmentLines(lines: string[], source: string, range: [number, number] | null): OverlayLine[] {
  let cursor = 0;
  return lines.map((line) => {
    if (line === "") return { segments: [] };
    const core = line.endsWith("…") && !source.startsWith(line, cursor) ? line.slice(0, -1) : line;
    const start = core === "" ? -1 : source.indexOf(core, cursor);
    if (range === null || start < 0) {
      if (start >= 0) cursor = start + core.length;
      return { segments: [{ text: line, accent: false }] };
    }
    cursor = start + core.length;
    const end = start + line.length;
    const [a, b] = range;
    const from = Math.max(start, a);
    const to = Math.min(end, b);
    if (from >= to) return { segments: [{ text: line, accent: false }] };
    const segments: OverlayLine["segments"] = [];
    if (from > start) segments.push({ text: line.slice(0, from - start), accent: false });
    segments.push({ text: line.slice(from - start, to - start), accent: true });
    if (to < end) segments.push({ text: line.slice(to - start), accent: false });
    return { segments };
  });
}

/**
 * A joined caption's paragraphs (split at a blank line) are laid out as boxes
 * of their own, so a title and its paragraph sit apart like separate captions.
 */
function splitJoined(box: ResolvedTextBox): ResolvedTextBox[] {
  if (!box.joined) return [box];
  const parts = box.text.split(/\n\s*\n/).map((part) => part.trim()).filter(Boolean);
  return parts.length < 2 ? [box] : parts.map((text, i) => ({ ...box, id: `${box.id}#${i}`, text, badge: i === 0 ? box.badge : null }));
}

/** What a wall draws with: the box's own weight, line height and column, or its style's. */
export function wallLook(raw: TextBox, box: ResolvedTextBox): { weight: number; lineHeight: number; width: number } {
  return {
    weight: raw.weight ?? STYLES[raw.style].wallWeight ?? WALL.bodyWeight,
    lineHeight: raw.lineHeight ?? (box.joined ? BOXED_WALL.lineHeight : WALL.bodyLineHeight),
    width: raw.width ?? (box.joined ? BOXED_WALL.width : box.width),
  };
}

/** The font files a slide draws with. */
export function slideFontFiles(textBoxes: TextBox[], theme: RenderTheme, layout: SlideLayout): string[] {
  const files = new Set<string>();
  for (const box of layout === "wall" ? textBoxes.slice(0, 1) : textBoxes) {
    const resolved = resolveTextBox(box, theme);
    const weights = layout === "wall" ? [wallLook(box, resolved).weight] : resolved.header ? [resolved.weight, CARD.headerWeight] : [resolved.weight];
    for (const weight of weights) files.add(fontFile(resolved.font, weight).file);
  }
  return [...files];
}

function pieceHeight(box: ResolvedTextBox, piece: Piece): number {
  return piece.lines.length * linePitch(box.background.mode, piece.fontSize, piece.lineHeight, box.joined);
}

/** The height a block may take: a box with its own centre may use the whole text area's height. */
function room(box: ResolvedTextBox, area: Rect): number {
  return box.x === null ? blockRoom(area, box.position) : area.height;
}

function prepare(box: ResolvedTextBox, files: string[], language: Language, fonts: FontBook): { text: string; range: [number, number] | null } {
  const cased = applyTextCase(normaliseSlideText(box.text, language, files, fonts), box.textCase, language);
  return extractAccent(cased);
}

/**
 * A card's header line: its own small size, weight and colour, at the
 * size of the words the box starts from, broken to the card's inner width.
 */
function cardHeader(box: ResolvedTextBox, width: number, language: Language, fonts: FontBook): { piece: Piece; gap: number } | null {
  if (!box.header) return null;
  const start = box.fontSize ?? resolveSize(box.style, box.size).fontSize;
  const font = fontFile(box.font, CARD.headerWeight);
  const header = { ...box, text: box.header, weight: font.weight, fontSize: Math.round(start * CARD.headerScale), lineHeight: 1.2 };
  const { text } = prepare(header, [font.file], language, fonts);
  const fit = fitText({ text, box: header, area: { width, height: Number.POSITIVE_INFINITY }, fonts });
  const piece: Piece = { file: font.file, weight: font.weight, fontSize: fit.fontSize, lineHeight: fit.lineHeight, lines: fit.lines, source: text, accent: null, color: CARD.headerColor };
  return { piece, gap: Math.round(CARD.headerGap * start) };
}

function layoutBox(box: ResolvedTextBox, group: string, area: Rect, language: Language, fonts: FontBook): LaidOutBox {
  const font = fontFile(box.font, box.weight);
  const { text, range } = prepare(box, [font.file], language, fonts);
  const mode = box.background.mode;
  // A card's words keep off its sides; its header line sits above them, inside it. A pill's ends
  // stay inside the column too. A badge takes its room before the words.
  const start = box.fontSize ?? resolveSize(box.style, box.size).fontSize;
  const inset = 2 * pillPadding(mode, start).x;
  const width = area.width * box.width - (mode === "card" || mode === "pill" ? inset : 0) - (box.badge ? badgeRoom(start) : 0);
  const header = cardHeader(box, width, language, fonts);
  const above = header ? pieceHeight(box, header.piece) + header.gap : 0;
  const fit = fitText({ text, box, area: { width, height: room(box, area) - above }, fonts });
  const piece: Piece = {
    file: font.file,
    weight: font.weight,
    fontSize: fit.fontSize,
    lineHeight: fit.lineHeight,
    lines: fit.lines,
    source: text,
    accent: box.accent ? range : null,
  };
  const pieces = header ? [header.piece, piece] : [piece];
  // The padding above follows the first piece's size and below the last's, as place() and boxBounds() put them.
  const height = above + pieceHeight(box, piece) + blockPadding(mode, pieces[0]!.fontSize, box.joined) + blockPadding(mode, fit.fontSize, box.joined);
  return { box, group, pieces, gaps: header ? [header.gap] : [], height, overflow: fit.overflow, spill: false };
}

function layoutWallBox(raw: TextBox, box: ResolvedTextBox, area: Rect, language: Language, fonts: FontBook): LaidOutBox {
  const look = wallLook(raw, box);
  const files = [fontFile(box.font, look.weight).file];
  // A blank line draws nothing: paragraphs are consecutive lines.
  const text = applyTextCase(normaliseSlideText(box.text, language, files, fonts), box.textCase, language).replace(/\n+/g, "\n");
  const cut = text.indexOf("\n");
  const hookRaw = cut < 0 ? text : text.slice(0, cut);
  const body = cut < 0 ? "" : text.slice(cut + 1);
  const { text: hook, range } = extractAccent(hookRaw);
  const fit = fitWall({
    hook,
    body,
    box,
    // White boxes stay inside the column, as layoutBox's pills.
    area: { width: area.width * look.width - (box.joined ? 2 * pillPadding(box.background.mode, raw.fontSize ?? WALL.bodyStart).x : 0), height: room(box, area) },
    weight: look.weight,
    lineHeight: look.lineHeight,
    fontSize: raw.fontSize ?? null,
    fonts,
  });
  const piece = (part: typeof fit.hook, source: string, accent: [number, number] | null): Piece => ({
    file: part.file,
    weight: part.weight,
    fontSize: part.fontSize,
    lineHeight: part.lineHeight,
    lines: part.lines,
    source,
    accent,
  });
  const hookPiece = piece(fit.hook, hook, box.accent ? range : null);
  const bodyPiece = piece(fit.body, body, null);
  const pieces = bodyPiece.lines.length > 0 ? [hookPiece, bodyPiece] : [hookPiece];
  const gaps = pieces.length === 2 ? [fit.gap] : [];
  const height =
    pieces.reduce((sum, p) => sum + pieceHeight(box, p), 0) +
    gaps.reduce((sum, gap) => sum + gap, 0) +
    2 * blockPadding(box.background.mode, fit.hook.fontSize, box.joined, true);
  return { box: { ...box, width: look.width }, group: box.id, pieces, gaps, height, overflow: fit.overflow, spill: false };
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

/**
 * Top edge of a group of boxes that share a position. Each box was fitted to
 * its position's room, but several boxes together can be taller: the 40 px
 * inset then gives way so the group stays inside the text area. A group
 * taller than the whole area starts at the area's top (or ends at its
 * bottom, or is centred on the canvas) and is reported as an overflow.
 */
function placeGroup(area: Rect, position: TextPosition, groupHeight: number, canvasHeight: number): number {
  const wanted = blockTop(area, position, groupHeight, canvasHeight);
  if (groupHeight <= area.height) return clamp(wanted, area.y, area.y + area.height - groupHeight);
  if (position === "top") return area.y;
  if (position === "bottom") return area.y + area.height - groupHeight;
  return wanted;
}

/** Left edge of a box's column: aligned in the text area, or centred on its own point. */
function columnLeft(box: ResolvedTextBox, area: Rect, width: number, canvasWidth: number): number {
  if (box.x !== null) return box.x * canvasWidth - width / 2;
  if (box.align === "left") return area.x;
  if (box.align === "right") return area.x + area.width - width;
  return area.x + (area.width - width) / 2;
}

function strokeOf(box: ResolvedTextBox, fontSize: number): OverlayBlock["stroke"] {
  const width = box.stroke.unit === "em" ? Math.round(box.stroke.width * fontSize * 100) / 100 : box.stroke.width;
  return width > 0 ? { width, color: box.stroke.color } : null;
}

export type BoxBounds = { x: number; y: number; width: number; height: number };

/**
 * Where each text box sits on the canvas, by box ID: its column and the
 * height of its blocks, bars included, before any rotation.
 */
export function boxBounds(blocks: OverlayBlock[]): Map<string, BoxBounds> {
  const bounds = new Map<string, BoxBounds>();
  for (const b of blocks) {
    const pad = blockPadding(b.background.mode, b.fontSize, b.joined, b.wall);
    const top = b.y - pad;
    const bottom = b.y + b.lines.length * linePitch(b.background.mode, b.fontSize, b.lineHeight, b.joined) + pad;
    const seen = bounds.get(b.group);
    const y = seen ? Math.min(seen.y, top) : top;
    const end = seen ? Math.max(seen.y + seen.height, bottom) : bottom;
    bounds.set(b.group, { x: b.x, y, width: b.width, height: end - y });
  }
  return bounds;
}

/** Rotation and slant turn around the centre of the box's blocks (all its parts, bars included). */
function addTransforms(blocks: OverlayBlock[], boxes: ResolvedTextBox[]): void {
  const bounds = boxBounds(blocks);
  for (const box of boxes) {
    const at = bounds.get(box.id);
    if (!at || (box.rotation === 0 && box.skewX === 0 && box.skewY === 0)) continue;
    const transform = {
      rotate: box.rotation,
      skewX: box.skewX,
      skewY: box.skewY,
      originX: at.x + at.width / 2,
      originY: at.y + at.height / 2,
    };
    for (const block of blocks) if (block.group === box.id) block.transform = transform;
  }
}

/**
 * Lays out every text box: font sizes, line breaks and positions. Boxes that
 * share a position stack with a gap; a box with `x` and `y` is centred on that
 * point instead. In `wall` layout only the first box is used.
 */
export function layoutSlide(
  textBoxes: TextBox[],
  size: CanvasSize,
  theme: RenderTheme,
  layout: SlideLayout,
  language: Language,
  fonts: FontBook = defaultFontBook(),
): SlideLayoutResult {
  const area = textArea(size);
  const canvas = CANVAS[size];
  const raws = layout === "wall" ? textBoxes.slice(0, 1) : textBoxes;
  const resolved = raws.map((box) => resolveTextBox(box, theme));
  const laidOut: LaidOutBox[] =
    layout === "wall"
      ? raws.map((raw, i) => layoutWallBox(raw, resolved[i]!, area, language, fonts))
      : resolved.flatMap((box) => splitJoined(box).map((part) => layoutBox(part, box.id, area, language, fonts)));

  const blocks: OverlayBlock[] = [];
  const place = (item: LaidOutBox, top: number) => {
    const { box } = item;
    const width = Math.round(area.width * box.width);
    const x = Math.round(columnLeft(box, area, width, canvas.width));
    let pieceTop = top + blockPadding(box.background.mode, item.pieces[0]?.fontSize ?? 0, box.joined, layout === "wall");
    item.pieces.forEach((piece, index) => {
      blocks.push({
        group: item.group,
        file: piece.file,
        font: FONTS[box.font].name,
        weight: piece.weight,
        fontSize: piece.fontSize,
        lineHeight: piece.lineHeight,
        x,
        width,
        y: Math.round(pieceTop),
        align: box.align,
        lines: segmentLines(piece.lines, piece.source, piece.accent),
        color: piece.color ?? box.color,
        stroke: strokeOf(box, piece.fontSize),
        background: box.background,
        radius: box.radius,
        joined: box.joined,
        wall: layout === "wall",
        shadow: box.shadow,
        letterSpacing: box.letterSpacing,
        opacity: box.opacity,
        transform: null,
        // The words' piece carries the badge (a card's header line comes first).
        ...(box.badge && index === item.pieces.length - 1 ? { badge: box.badge } : {}),
      });
      pieceTop += pieceHeight(box, piece) + (item.gaps[index] ?? 0);
    });
  };

  /** Stacks boxes from `top` down, the gap wider between joined captions or the box's own; returns the stack's height first. */
  const stack = (group: LaidOutBox[]) => {
    const gaps = group.map((item, i) =>
      i === 0 ? 0 : (item.box.gapAbove ?? boxGap(group[i - 1]!.box.joined, item.box.joined, item.pieces[0]?.fontSize ?? 0, BOX_GAP)),
    );
    const height = group.reduce((sum, item, i) => sum + item.height + gaps[i]!, 0);
    const placeAt = (top: number) => {
      let y = top;
      group.forEach((item, i) => {
        y += gaps[i]!;
        place(item, y);
        y += item.height;
      });
    };
    return { height, placeAt };
  };

  for (const position of ["top", "middle", "bottom"] as const satisfies readonly TextPosition[]) {
    const group = laidOut.filter((item) => item.box.x === null && item.box.position === position);
    if (group.length === 0) continue;
    const { height, placeAt } = stack(group);
    const spill = height > area.height;
    for (const item of group) item.spill = spill;
    placeAt(placeGroup(area, position, height, canvas.height));
  }
  // Boxes with a centre of their own (a caption's title and paragraph together).
  for (const box of resolved) {
    if (box.x === null || box.y === null) continue;
    const { height, placeAt } = stack(laidOut.filter((item) => item.group === box.id && item.box.x !== null));
    placeAt(box.y * canvas.height - height / 2);
  }
  addTransforms(blocks, resolved);

  const warnings: RenderWarning[] = laidOut
    .filter((item) => item.overflow || item.spill)
    .map((item) => ({
      kind: "text_overflow",
      box: item.box.id,
      message: item.overflow
        ? `Text box ${item.box.id} does not fit at the smallest size on ${size}; it was cut with …`
        : `Text boxes at the ${item.box.position} are too tall together for the text area on ${size}; box ${item.box.id} runs into the keep-clear margin`,
    }));
  const summary: BoxLayout[] = laidOut.map((item) => ({
    box: item.box.id,
    fontSize: item.pieces[0]?.fontSize ?? 0,
    lines: item.pieces.flatMap((piece) => piece.lines),
    overflow: item.overflow || item.spill,
  }));
  return { blocks, layout: summary, warnings };
}

/** Runs the layout with no image: a cheap way to check that a text fits before rendering. */
export function checkFit(
  textBoxes: TextBox[],
  size: CanvasSize,
  theme: RenderTheme,
  layout: SlideLayout,
  language: Language,
  fonts?: FontBook,
): FitCheck {
  const result = layoutSlide(textBoxes, size, theme, layout, language, fonts);
  return {
    overflow: result.layout.some((box) => box.overflow),
    boxes: result.layout.map((box) => ({ box: box.box, overflow: box.overflow, fontSize: box.fontSize })),
  };
}
