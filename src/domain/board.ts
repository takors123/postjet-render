// A board: an SVG drawn under several pictures, and the text boxes placed on
// it. A 2 × 2 grid, a ranking or any other split of the canvas is one.
import type { TextBox } from "../types";

/** Pixels of the 1080 × 1920 canvas. */
export type BoardRect = { x: number; y: number; width: number; height: number };

export const BOARD_CANVAS = { width: 1080, height: 1920 } as const;

export type BoardFrame = {
  /** The board, an SVG of the canvas's size, drawn under the pictures. */
  svg: string;
  /** Each picture: the slide whose image fills `rect`, cropped at its focal point. */
  pictures: Array<{ slide: number; rect: BoardRect }>;
  /** The words, each box placed by its centre (x, y) and width. */
  boxes: TextBox[];
  /** The pictures' rounded corners, in pixels; square without. */
  radius?: number;
};

/** Where a box goes: its centre on the canvas and its width in pixels (the text area is 880 px wide). */
export function placeBox(box: TextBox, centre: { x: number; y: number }, widthPx: number): TextBox {
  const round = (n: number) => Math.round(n * 10_000) / 10_000;
  return { ...box, x: round(centre.x / BOARD_CANVAS.width), y: round(centre.y / BOARD_CANVAS.height), width: round(Math.min(1, widthPx / 880)) };
}

export const svgOpen = `<svg xmlns="http://www.w3.org/2000/svg" width="${BOARD_CANVAS.width}" height="${BOARD_CANVAS.height}" viewBox="0 0 ${BOARD_CANVAS.width} ${BOARD_CANVAS.height}">`;

export const svgRect = (rect: BoardRect, fill: string, extra = "") =>
  `<rect x="${rect.x}" y="${rect.y}" width="${rect.width}" height="${rect.height}" fill="${fill}"${extra ? ` ${extra}` : ""}/>`;
