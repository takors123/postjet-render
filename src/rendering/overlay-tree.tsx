// The text layer as an element tree: one absolutely positioned element per
// line, so pills hug each line. Lines arrive already broken from the layout
// because Satori cannot measure text.
import type { CSSProperties, ReactElement } from "react";

import type { TextAlign, TextBackground } from "../types";
import type { Canvas } from "./canvas";
import { emojiParts } from "./emoji";
import { BADGE, blockPadding, CARD, linePitch, pillPadding, SHADOW } from "./styles";

export type OverlaySegment = { text: string; accent: boolean };
export type OverlayLine = { segments: OverlaySegment[] };

export type OverlayTransform = {
  rotate: number;
  skewX: number;
  skewY: number;
  /** The box's centre on the canvas, in px: rotation and slant turn around it. */
  originX: number;
  originY: number;
};

export type OverlayBlock = {
  /** The text box the block belongs to: a box's blocks share its opacity and transform. */
  group: string;
  /** The font file; `font` (family name) and `weight` select it in Satori. */
  file: string;
  font: string;
  weight: number;
  fontSize: number;
  lineHeight: number;
  /** Left edge and width of the column the lines sit in, aligned per `align`. */
  x: number;
  width: number;
  /** Top of the first line's box (a bar's padding sits above it). */
  y: number;
  align: TextAlign;
  lines: OverlayLine[];
  color: string;
  /** Outline in px, drawn under the fill. */
  stroke: { width: number; color: string } | null;
  background: { mode: TextBackground; color: string; opacity: number };
  /** Pill corner radius, as a factor of the font size. */
  radius: number;
  joined: boolean;
  /** A wall of text's block: its joined fills reach further. */
  wall?: boolean;
  shadow: "none" | "dark" | "light";
  letterSpacing: number;
  opacity: number;
  transform: OverlayTransform | null;
  /** A round badge before the first line. */
  badge?: string;
};

export type OverlayTheme = { primary?: string; accent?: string };

export type OverlayTreeOptions = {
  /** Where an emoji's picture is read from: a data URI. */
  emojiSrc: (code: string) => string;
};

export const DEFAULT_ACCENT_COLOR = "#8B5CF6";

const JUSTIFY: Record<TextAlign, CSSProperties["justifyContent"]> = { left: "flex-start", center: "center", right: "flex-end" };

function rgba(hex: string, alpha: number): string {
  const value = hex.replace("#", "");
  const r = parseInt(value.slice(0, 2), 16);
  const g = parseInt(value.slice(2, 4), 16);
  const b = parseInt(value.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function textStyle(block: OverlayBlock): CSSProperties {
  const style: CSSProperties = {
    fontFamily: block.font,
    fontWeight: block.weight,
    fontSize: block.fontSize,
    lineHeight: block.lineHeight,
    color: block.color,
    whiteSpace: "pre",
  };
  if (block.stroke) {
    style.WebkitTextStrokeWidth = block.stroke.width;
    style.WebkitTextStrokeColor = block.stroke.color;
  }
  if (block.letterSpacing !== 0) style.letterSpacing = block.letterSpacing;
  return style;
}

/** The marks drawn as strokes, not letters, so every font shows them alike. */
const BADGE_ICONS: Record<string, string> = { "→": "M5 12h13M12.5 6.5 18 12l-5.5 5.5", "✓": "M5.5 12.5l4 4 9-9" };

/** What reads on a circle of `hex`: BADGE.ink on a light one, white on a dark one. */
function inkOn(hex: string): string {
  const v = parseInt(hex.replace("#", "").slice(0, 6), 16);
  return 0.299 * (v >> 16) + 0.587 * ((v >> 8) & 255) + 0.114 * (v & 255) > 140 ? BADGE.ink : "#FFFFFF";
}

/**
 * A round badge before its first line: a circle in the words' colour, the mark on
 * it. The next lines, and a joined caption's fill, get an empty space as wide, so the words hang aligned.
 */
function badgeElement(block: OverlayBlock, drawn: boolean): ReactElement {
  const size = Math.round(BADGE.size * block.fontSize);
  const gap = Math.round(BADGE.gap * block.fontSize);
  if (!drawn) return <div key="badge" style={{ display: "flex", width: size + gap, height: 1, flexShrink: 0 }} />;
  const ink = inkOn(block.color);
  const mark = Math.round(BADGE.mark * size);
  const icon = BADGE_ICONS[block.badge!];
  return (
    <div
      key="badge"
      style={{ display: "flex", alignItems: "center", justifyContent: "center", width: size, height: size, marginRight: gap, flexShrink: 0, borderRadius: size / 2, backgroundColor: block.color }}
    >
      {icon ? (
        <svg width={mark} height={mark} viewBox="0 0 24 24">
          <path d={icon} fill="none" stroke={ink} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ) : (
        <span style={{ fontSize: mark, lineHeight: 1, color: ink, letterSpacing: 0, WebkitTextStrokeWidth: 0 }}>{block.badge}</span>
      )}
    </div>
  );
}

/**
 * One line of a block. A joined caption draws in two layers: its `fill`s first, each the
 * line's own width (the same words, unseen) and reaching the stack padding above and below the
 * line, so neighbours overlap into one shape with no notches; then its `text`, with no fill.
 * Every other block draws a line whole (`all`).
 */
function lineElement(
  block: OverlayBlock,
  line: OverlayLine,
  index: number,
  accent: string,
  key: string,
  opts: OverlayTreeOptions,
  layer: "all" | "fill" | "text" = "all",
): ReactElement {
  const mode = block.background.mode;
  const pad = pillPadding(mode, block.fontSize, block.joined);
  const pitch = linePitch(mode, block.fontSize, block.lineHeight, block.joined);
  const reach = layer === "fill" ? blockPadding(mode, block.fontSize, true, block.wall) : 0;
  const top = block.y + index * pitch - reach;
  const inner: CSSProperties = {
    ...textStyle(layer === "fill" ? { ...block, color: "transparent", stroke: null } : block),
    display: "flex",
    alignItems: "center",
    boxSizing: "border-box",
    height: pitch + 2 * reach,
    padding: `${pad.y + reach}px ${pad.x}px`,
  };
  // A translucent joined fill is darker where neighbours overlap.
  if (layer !== "text" && mode === "pill") {
    inner.backgroundColor = rgba(block.background.color, block.background.opacity);
    inner.borderRadius = Math.round(block.radius * block.fontSize);
  }
  const text = line.segments.map((segment) => segment.text).join("");
  return (
    <div
      key={key}
      style={{
        position: "absolute",
        left: block.x,
        top,
        width: block.width,
        display: "flex",
        justifyContent: JUSTIFY[block.align],
      }}
    >
      {text === "" ? null : (
        <div style={inner}>
          {block.badge ? badgeElement(block, index === 0 && layer !== "fill") : null}
          {line.segments.flatMap((segment, i) =>
            emojiParts(segment.text).map((part, j) =>
              "emoji" in part ? (
                <img key={`${i}-${j}`} src={opts.emojiSrc(part.emoji)} alt="" width={block.fontSize} height={block.fontSize} style={{ width: block.fontSize, height: block.fontSize }} />
              ) : (
                <span key={`${i}-${j}`} style={segment.accent ? { color: accent } : undefined}>
                  {part.text}
                </span>
              ),
            ),
          )}
        </div>
      )}
    </div>
  );
}

/** A bar behind a block, across the whole width of the canvas. */
function barElement(block: OverlayBlock, canvas: Canvas, key: string): ReactElement {
  const pad = blockPadding("bar", block.fontSize);
  const pitch = linePitch("bar", block.fontSize, block.lineHeight);
  const { color, opacity } = block.background;
  return (
    <div
      key={key}
      style={{
        position: "absolute",
        left: 0,
        top: block.y - pad,
        width: canvas.width,
        height: block.lines.length * pitch + 2 * pad,
        display: "flex",
        backgroundColor: opacity >= 1 ? color : rgba(color, opacity),
      }}
    />
  );
}

function hasBar(block: OverlayBlock): boolean {
  return block.background.mode === "bar" && block.lines.length > 0;
}

/** A card: one rounded rectangle behind all of a box's blocks (its header line and its words), across its column. */
function cardElement(blocks: OverlayBlock[], key: string): ReactElement {
  const top = Math.min(...blocks.map((b) => b.y - blockPadding("card", b.fontSize)));
  const bottom = Math.max(...blocks.map((b) => b.y + b.lines.length * linePitch("card", b.fontSize, b.lineHeight) + blockPadding("card", b.fontSize)));
  const { x, width, background } = blocks[0]!;
  return (
    <div
      key={key}
      style={{
        position: "absolute",
        left: x,
        top,
        width,
        height: bottom - top,
        display: "flex",
        borderRadius: Math.round(CARD.radius * Math.max(...blocks.map((b) => b.fontSize))),
        backgroundColor: background.opacity >= 1 ? background.color : rgba(background.color, background.opacity),
      }}
    />
  );
}

/** The blocks of each box drawn on a card, by box. */
function cardGroups(blocks: OverlayBlock[]): Map<string, OverlayBlock[]> {
  const groups = new Map<string, OverlayBlock[]>();
  for (const block of blocks) {
    if (block.background.mode === "card" && block.lines.length > 0) groups.set(block.group, [...(groups.get(block.group) ?? []), block]);
  }
  return groups;
}

/** The wrapper of a turned or slanted box: the size of the canvas, its bar and lines inside. */
function boxElement(block: OverlayBlock, canvas: Canvas, children: ReactElement[]): ReactElement {
  const t = block.transform;
  return (
    <div
      key={`box-${block.group}`}
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        width: canvas.width,
        height: canvas.height,
        display: "flex",
        ...(t && {
          transform: `rotate(${t.rotate}deg) skewX(${t.skewX}deg) skewY(${t.skewY}deg)`,
          transformOrigin: `${t.originX}px ${t.originY}px`,
        }),
      }}
    >
      {children}
    </div>
  );
}

/**
 * The element tree of the whole text layer. Bars, cards and joined captions'
 * fills come first, under every line, except a turned or slanted box's, which
 * sit first in its wrapper.
 */
export function overlayTree(blocks: OverlayBlock[], canvas: Canvas, theme: OverlayTheme, opts: OverlayTreeOptions): ReactElement {
  const accent = theme.accent ?? DEFAULT_ACCENT_COLOR;
  const wrapped = (block: OverlayBlock) => block.transform !== null;
  const fills = (block: OverlayBlock, b: number) =>
    block.joined ? block.lines.map((line, i) => lineElement(block, line, i, "transparent", `fill-${b}-${i}`, opts, "fill")) : [];
  const items: Array<ReactElement | string> = [];
  const boxes = new Map<string, { block: OverlayBlock; fills: ReactElement[]; children: ReactElement[] }>();
  const cards = cardGroups(blocks);
  blocks.forEach((block, b) => {
    if (!wrapped(block) && hasBar(block)) items.push(barElement(block, canvas, `band-${b}`));
  });
  for (const [group, members] of cards) if (!wrapped(members[0]!)) items.push(cardElement(members, `card-${group}`));
  blocks.forEach((block, b) => {
    if (!wrapped(block)) items.push(...fills(block, b));
  });
  blocks.forEach((block, b) => {
    const lines = block.lines.map((line, i) => lineElement(block, line, i, accent, `line-${b}-${i}`, opts, block.joined ? "text" : "all"));
    if (!wrapped(block)) {
      items.push(...lines);
      return;
    }
    let box = boxes.get(block.group);
    if (!box) {
      box = { block, fills: [], children: [] };
      boxes.set(block.group, box);
      items.push(block.group);
      const card = cards.get(block.group);
      if (card) box.children.push(cardElement(card, `card-${block.group}`));
    }
    box.fills.push(...fills(block, b));
    if (hasBar(block)) box.children.push(barElement(block, canvas, `band-${b}`));
    box.children.push(...lines);
  });
  const children = items.map((item) => {
    if (typeof item !== "string") return item;
    const box = boxes.get(item)!;
    return boxElement(box.block, canvas, [...box.fills, ...box.children]);
  });
  return (
    <div style={{ display: "flex", position: "relative", width: canvas.width, height: canvas.height }}>
      {children}
    </div>
  );
}
