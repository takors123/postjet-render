// Canvas sizes and safe areas, the picture crop and the progress bar. Pixels on the canvas.
import type { CanvasSize, TextPosition } from "../types";

export type Canvas = { width: number; height: number };
export type SafeArea = { top: number; bottom: number; side: number };
export type Rect = { x: number; y: number; width: number; height: number };

export const CANVAS: Record<CanvasSize, Canvas> = {
  "9:16": { width: 1080, height: 1920 },
  "4:5": { width: 1080, height: 1350 },
};

/** Keep-clear margins: the platforms' tabs, buttons, caption, counters and grid crops. */
export const SAFE_AREAS: Record<CanvasSize, SafeArea> = {
  "9:16": { top: 200, bottom: 480, side: 100 },
  "4:5": { top: 110, bottom: 110, side: 90 },
};

/** `top` and `bottom` blocks sit this far inside the text area. */
export const POSITION_INSET = 40;
/** Gap between two text boxes that share a position. */
export const BOX_GAP = 24;

/** Where text may go: the canvas minus the safe areas. */
export function textArea(size: CanvasSize): Rect {
  const canvas = CANVAS[size];
  const safe = SAFE_AREAS[size];
  return {
    x: safe.side,
    y: safe.top,
    width: canvas.width - 2 * safe.side,
    height: canvas.height - safe.top - safe.bottom,
  };
}

/**
 * The height a block may take at a position: the whole text area in the
 * middle, the area less the inset at the top and the bottom. Auto-fit uses
 * it, so a tall block never runs into the keep-clear margin.
 */
export function blockRoom(area: Rect, position: TextPosition): number {
  return position === "middle" ? area.height : area.height - POSITION_INSET;
}

/**
 * Top edge of a block of `blockHeight` px at a position: `top` and `bottom`
 * inside the text area, `middle` centred on the canvas.
 */
export function blockTop(area: Rect, position: TextPosition, blockHeight: number, canvasHeight: number): number {
  switch (position) {
    case "top":
      return area.y + POSITION_INSET;
    case "middle":
      return (canvasHeight - blockHeight) / 2;
    case "bottom":
      return area.y + area.height - POSITION_INSET - blockHeight;
  }
}

/**
 * How a picture fills a frame: scaled to cover it (`width` × `height`), then
 * cut at `left`, `top` so the focal point sits as near the middle as the
 * picture's edges allow.
 */
export function coverCrop(image: Canvas, frame: Canvas, focal: { x: number; y: number }): Canvas & { left: number; top: number } {
  const scale = Math.max(frame.width / image.width, frame.height / image.height);
  const width = Math.max(frame.width, Math.ceil(image.width * scale));
  const height = Math.max(frame.height, Math.ceil(image.height * scale));
  const cut = (at: number, room: number) => Math.min(room, Math.max(0, Math.round(at)));
  return {
    width,
    height,
    left: cut(focal.x * width - frame.width / 2, width - frame.width),
    top: cut(focal.y * height - frame.height / 2, height - frame.height),
  };
}

/** A video's progress bar: its height on the 1080-wide canvas, in px. */
export const PROGRESS_BAR_HEIGHT = 8;
