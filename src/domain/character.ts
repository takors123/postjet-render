// A person keyed off a green screen, standing in a corner of another picture.
import { type Corner, CORNER_SIZE } from "../types";

const FRAME = { width: 1080, height: 1920 } as const;

const clampSize = (size: number) => Math.min(CORNER_SIZE.max, Math.max(CORNER_SIZE.min, size));

/** The person's width on the 1080-wide frame, in even pixels (the height follows the clip). */
export const cornerWidth = (size: number) => 2 * Math.round((clampSize(size) * FRAME.width) / 2);

export const onLeft = (corner: Corner) => corner.endsWith("left");
export const onTop = (corner: Corner) => corner.startsWith("top");

/** Where the person's box sits on the frame, for a clip of `aspect` (width ÷ height): flush with its corner's two edges. */
export function cornerBox(corner: Corner, size: number, aspect = 9 / 16): { x: number; y: number; width: number; height: number } {
  const width = cornerWidth(size);
  const height = 2 * Math.round(width / aspect / 2);
  return { x: onLeft(corner) ? 0 : FRAME.width - width, y: onTop(corner) ? 0 : FRAME.height - height, width, height };
}

/** Where captions go: above a person standing at the bottom, so the words never cross their face; at `top` otherwise. Even pixels. */
export function captionTopAbove(corner: Corner, size: number, top: number, rowHeight: number, aspect = 9 / 16): number {
  if (onTop(corner)) return top;
  return Math.max(0, Math.min(top, 2 * Math.floor((cornerBox(corner, size, aspect).y - rowHeight - 24) / 2)));
}
