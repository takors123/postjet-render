// A picture that fades in from black under a caption in a white band.
import type { TextBox } from "../types";

/** Where the picture sits, as fractions of the canvas height (full width), under the caption band. */
export const FADE_AREA = { top: 0.215, height: 0.565 } as const;

/**
 * The picture's area in pixels: full width, from right under the caption's
 * band (`bandBottom`, once laid out) to its fixed bottom, so a caption of one
 * line or of two touches the picture.
 */
export function fadeArea(canvas: { width: number; height: number }, bandBottom: number | null = null) {
  const bottom = Math.round((FADE_AREA.top + FADE_AREA.height) * canvas.height);
  const y = bandBottom === null ? Math.round(FADE_AREA.top * canvas.height) : Math.min(bottom - 1, Math.max(0, Math.round(bandBottom)));
  return { x: 0, y, width: canvas.width, height: bottom - y };
}

/** The bottom of the laid-out boxes, in canvas pixels; null when there is none. */
export const bandBottom = (boxes: Iterable<{ y: number; height: number }>) => {
  const ends = [...boxes].map((b) => b.y + b.height);
  return ends.length > 0 ? Math.max(...ends) : null;
};

/** The caption: black words in a full-width white band at the top. */
export function captionBox(id: string, text: string): TextBox {
  return { id, text, style: "white_bg", size: "s", position: "top", align: "center", background: "bar", backgroundColor: "#FFFFFF", backgroundOpacity: 1, weight: 600, width: 0.95 };
}
