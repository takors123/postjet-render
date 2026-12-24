// A QR code as pixels: the exact code made from a link, whole pixels per
// module, on white with its quiet zone, on a transparent layer of the canvas.
import sharp from "sharp";

import type { CanvasSize, QrPlace } from "../types";
import { qrDrawnRect, qrModules, qrRect, QR_QUIET } from "../domain/qr";

/** The code made from `link`, `side` pixels at most, on its white square. */
export async function qrBox(link: string, side: number): Promise<{ png: Buffer; side: number }> {
  const { size, dark } = qrModules(link);
  const total = size + 2 * QR_QUIET;
  const unit = Math.max(1, Math.floor(side / total));
  const width = unit * total;
  const pixels = Buffer.alloc(width * width, 255);
  dark.forEach((on, i) => {
    if (!on) return;
    const left = ((i % size) + QR_QUIET) * unit;
    const top = (Math.floor(i / size) + QR_QUIET) * unit;
    for (let y = top; y < top + unit; y += 1) pixels.fill(0, y * width + left, y * width + left + unit);
  });
  return { png: await sharp(pixels, { raw: { width, height: width, channels: 1 } }).png().toBuffer(), side: width };
}

/** The code and its place on the canvas, for a composite. */
export async function qrOverlay(qr: { link: string; size: number; place: QrPlace }, size: CanvasSize): Promise<{ input: Buffer; left: number; top: number }> {
  const at = qrDrawnRect(qr.place, qr.size, qr.link, size);
  const box = await qrBox(qr.link, qrRect(qr.place, qr.size, size).width);
  return { input: box.png, left: at.x, top: at.y };
}
