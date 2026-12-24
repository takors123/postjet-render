// Where a QR code stands on the canvas, and its modules.
import QRCode from "qrcode";

import { CANVAS, SAFE_AREAS } from "../rendering/canvas";
import { type CanvasSize, QR_SIZE, type QrPlace } from "../types";

/** The white quiet zone around the code, in modules (the standard's four). */
export const QR_QUIET = 4;

/** The code's box on the canvas, in pixels: a square of `size` of the width at its place, inside the safe area. */
export function qrRect(place: QrPlace, size: number, canvasSize: CanvasSize) {
  const canvas = CANVAS[canvasSize];
  const safe = SAFE_AREAS[canvasSize];
  const side = Math.round(Math.min(QR_SIZE.max, Math.max(QR_SIZE.min, size)) * canvas.width);
  const x = place.endsWith("left") ? safe.side + 40 : place.endsWith("right") ? canvas.width - safe.side - 40 - side : Math.round((canvas.width - side) / 2);
  const y = place.startsWith("top") ? safe.top + 30 : place === "center" ? Math.round((canvas.height - side) / 2) : canvas.height - safe.bottom - side;
  return { x, y, width: side, height: side };
}

/** The code's dark modules: `size` × `size`, read row by row (medium error correction). */
export function qrModules(link: string): { size: number; dark: boolean[] } {
  const { modules } = QRCode.create(link, { errorCorrectionLevel: "M" });
  return { size: modules.size, dark: Array.from(modules.data, (bit) => bit === 1) };
}

/** Where the code is drawn inside its box: whole pixels per module, so a little smaller than the box and centred in it. */
export function qrDrawnRect(place: QrPlace, size: number, link: string, canvasSize: CanvasSize) {
  const rect = qrRect(place, size, canvasSize);
  const total = qrModules(link).size + 2 * QR_QUIET;
  const side = Math.max(1, Math.floor(rect.width / total)) * total;
  const offset = Math.floor((rect.width - side) / 2);
  return { x: rect.x + offset, y: rect.y + offset, width: side, height: side };
}
