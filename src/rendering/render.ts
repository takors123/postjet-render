// One slide as pixels: the background with sharp, the text laid out by
// layout.ts and drawn by Satori and resvg, then stickers and the JPEG with
// sharp. The same input always gives the same pixels.
import sharp, { type OverlayOptions, type Sharp } from "sharp";

import type { BoardFrame } from "../domain/board";
import type { CanvasSize, Language, TextBox, Tint } from "../types";
import { CANVAS, type Canvas, coverCrop, type Rect, SAFE_AREAS, textArea } from "./canvas";
import "./fonts";
import { encodeJpeg } from "./jpeg";
import { type BoxBounds, boxBounds, type BoxLayout, layoutSlide, type RenderWarning, type SlideLayout } from "./layout";
import { renderOverlay } from "./overlay";
import type { RenderTheme } from "./styles";

export type SlideBackground =
  | { kind: "image"; image: Buffer; focal?: { x: number; y: number }; blur?: number; tint?: Tint | null }
  | { kind: "solid"; color: string }
  /** A picture already the size of the canvas, used as it is: a board. */
  | { kind: "painted"; png: Buffer; tint?: Tint | null };

/** A picture over the text: its centre and width as fractions of the canvas, its rotation in degrees. */
export type SlideSticker = { png: Buffer; x: number; y: number; width: number; rotation: number };

export type SlideInput = {
  textBoxes: TextBox[];
  background: SlideBackground;
  layout: SlideLayout;
  language: Language;
  /** Drawn over the text, in order. */
  stickers?: SlideSticker[];
  /** Drawn over the stickers, at their own size (a QR code, whose modules must stay whole). */
  overlays?: Array<{ input: Buffer; left: number; top: number }>;
};

export type RenderedSlide = {
  jpeg: Buffer;
  width: number;
  height: number;
  warnings: RenderWarning[];
  layout: BoxLayout[];
};

export type RenderOptions = { debugSafeAreas?: boolean };

/** sharp rejects a blur sigma below this; a smaller blur is invisible anyway. */
const MIN_BLUR_SIGMA = 0.3;

/** A tint as sharp's background colour: its colour at its opacity. */
function tintColour(tint: Tint): { r: number; g: number; b: number; alpha: number } {
  const value = parseInt(tint.color.slice(1), 16);
  return { r: (value >> 16) & 255, g: (value >> 8) & 255, b: value & 255, alpha: tint.opacity };
}

/** A colour over the whole canvas at an opacity. */
function tintLayer(tint: Tint | null | undefined, canvas: Canvas): OverlayOptions[] {
  if (!tint || tint.opacity <= 0) return [];
  return [{ input: { create: { width: canvas.width, height: canvas.height, channels: 4, background: tintColour(tint) } } }];
}

/**
 * The background as an opaque sRGB image the size of the canvas, plus the
 * layers that belong on it under the text (the tint). They are handed back
 * rather than composited here: sharp's composite() replaces the list of an
 * earlier call, so renderSlide composites everything in one call.
 */
async function backgroundImage(background: SlideBackground, canvas: Canvas): Promise<{ image: Sharp; layers: OverlayOptions[] }> {
  if (background.kind === "solid") {
    const image = sharp({ create: { width: canvas.width, height: canvas.height, channels: 3, background: background.color } });
    return { image, layers: [] };
  }
  if (background.kind === "painted") {
    const image = sharp(background.png).resize(canvas.width, canvas.height, { fit: "cover" }).removeAlpha();
    return { image, layers: tintLayer(background.tint, canvas) };
  }
  // Rotate upright first, so the size below is the size after rotation.
  const upright = await sharp(background.image).rotate().toBuffer();
  const { width, height } = await sharp(upright).metadata();
  const crop = coverCrop({ width: width!, height: height! }, canvas, background.focal ?? { x: 0.5, y: 0.5 });
  let image = sharp(upright)
    .resize(crop.width, crop.height, { fit: "fill" })
    .extract({ left: crop.left, top: crop.top, width: canvas.width, height: canvas.height })
    .removeAlpha();
  if (background.blur) image = image.blur(Math.max(MIN_BLUR_SIGMA, background.blur));
  return { image, layers: tintLayer(background.tint, canvas) };
}

/** A picture cropped at its focal point into `area` of a black canvas, as a JPEG: what a fade-in holds. */
export async function framedImage(image: Buffer, look: { focal?: { x: number; y: number }; blur?: number }, area: Rect, canvas: Canvas): Promise<Buffer> {
  const { image: cropped } = await backgroundImage({ kind: "image", image, ...look }, area);
  return sharp({ create: { width: canvas.width, height: canvas.height, channels: 3, background: "#000000" } })
    .composite([{ input: await cropped.png().toBuffer(), left: area.x, top: area.y }])
    .jpeg({ quality: 92 })
    .toBuffer();
}

/** A slide's picture on a board: its image and its look. */
export type BoardPicture = { image: Buffer; focal?: { x: number; y: number }; blur?: number; tint?: Tint | null };

/**
 * A board: its SVG drawn at the canvas's size, each picture cropped at its
 * focal point into its rectangle, as a PNG that renderSlide paints under the text.
 */
export async function boardImage(svg: string, pictures: ReadonlyArray<BoardPicture & { rect: Rect }>, canvas: Canvas, radius = 0): Promise<Buffer> {
  const layers = await Promise.all(
    pictures.map(async ({ rect, ...picture }) => {
      // Each picture's own tint, over it only.
      const { image, layers: tint } = await backgroundImage({ kind: "image", ...picture }, rect);
      const flat = await image.png().toBuffer();
      const tinted = tint.length > 0 ? await sharp(flat).composite(tint).png().toBuffer() : flat;
      // Rounded corners: the picture kept inside a rounded rectangle of its size.
      const corner = `<svg xmlns="http://www.w3.org/2000/svg" width="${rect.width}" height="${rect.height}"><rect width="${rect.width}" height="${rect.height}" rx="${radius}"/></svg>`;
      const input = radius > 0 ? await sharp(tinted).ensureAlpha().composite([{ input: Buffer.from(corner), blend: "dest-in" }]).png().toBuffer() : tinted;
      return { input, left: rect.x, top: rect.y };
    }),
  );
  return sharp(Buffer.from(svg)).resize(canvas.width, canvas.height).composite(layers).removeAlpha().png().toBuffer();
}

/**
 * A whole 9:16 board: each slide's picture in its rectangle, the words and the
 * stickers over them. `pictureOf` gives a slide's picture, or null to leave it out.
 */
export async function renderBoardFrame(
  frame: BoardFrame,
  pictureOf: (slide: number) => BoardPicture | null,
  input: { language: Language; theme: RenderTheme; stickers?: SlideSticker[] },
): Promise<RenderedSlide> {
  const pictures = frame.pictures.flatMap(({ slide, rect }) => {
    const picture = pictureOf(slide);
    return picture ? [{ ...picture, rect }] : [];
  });
  const png = await boardImage(frame.svg, pictures, CANVAS["9:16"], frame.radius);
  return renderSlide({ textBoxes: frame.boxes, layout: "boxes", language: input.language, background: { kind: "painted", png }, stickers: input.stickers }, "9:16", input.theme);
}

/**
 * Each sticker sized, turned and placed on its centre. The part off the
 * canvas is cut away: sharp can't composite an image larger than the base.
 */
async function stickerLayers(stickers: readonly SlideSticker[], canvas: Canvas): Promise<OverlayOptions[]> {
  const layers: OverlayOptions[] = [];
  for (const sticker of stickers) {
    const sized = await sharp(sticker.png)
      .resize({ width: Math.max(1, Math.round(sticker.width * canvas.width)) })
      .ensureAlpha()
      .png()
      .toBuffer();
    const turned = sticker.rotation === 0 ? sharp(sized) : sharp(sized).rotate(sticker.rotation, { background: { r: 0, g: 0, b: 0, alpha: 0 } });
    const { data, info } = await turned.raw().toBuffer({ resolveWithObject: true });
    const left = Math.round(sticker.x * canvas.width - info.width / 2);
    const top = Math.round(sticker.y * canvas.height - info.height / 2);
    const x0 = Math.max(0, left);
    const y0 = Math.max(0, top);
    const x1 = Math.min(canvas.width, left + info.width);
    const y1 = Math.min(canvas.height, top + info.height);
    if (x1 <= x0 || y1 <= y0) continue;
    const visible = await sharp(data, { raw: { width: info.width, height: info.height, channels: info.channels } })
      .extract({ left: x0 - left, top: y0 - top, width: x1 - x0, height: y1 - y0 })
      .png()
      .toBuffer();
    layers.push({ input: visible, left: x0, top: y0 });
  }
  return layers;
}

/** Keep-clear areas in translucent red and the text area's outline, for checking on a phone. */
function debugSvg(size: CanvasSize): Buffer {
  const canvas = CANVAS[size];
  const safe = SAFE_AREAS[size];
  const area = textArea(size);
  const red = 'fill="rgba(255,0,0,0.35)"';
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${canvas.width}" height="${canvas.height}">` +
      `<rect x="0" y="0" width="${canvas.width}" height="${safe.top}" ${red}/>` +
      `<rect x="0" y="${canvas.height - safe.bottom}" width="${canvas.width}" height="${safe.bottom}" ${red}/>` +
      `<rect x="0" y="${safe.top}" width="${safe.side}" height="${area.height}" ${red}/>` +
      `<rect x="${canvas.width - safe.side}" y="${safe.top}" width="${safe.side}" height="${area.height}" ${red}/>` +
      `<rect x="${area.x + 1.5}" y="${area.y + 1.5}" width="${area.width - 3}" height="${area.height - 3}" fill="none" stroke="#7C3AED" stroke-width="3" stroke-dasharray="18 12"/>` +
      `</svg>`,
  );
}

/** Renders one slide: background, tint, text, stickers, JPEG. */
export async function renderSlide(slide: SlideInput, size: CanvasSize, theme: RenderTheme, opts: RenderOptions = {}): Promise<RenderedSlide> {
  const canvas = CANVAS[size];
  const laidOut = layoutSlide(slide.textBoxes, size, theme, slide.layout, slide.language);
  const [background, overlay, stickers] = await Promise.all([
    backgroundImage(slide.background, canvas),
    renderOverlay(laidOut.blocks, canvas, theme),
    stickerLayers(slide.stickers ?? [], canvas),
  ]);
  // One composite() call: the tint first, then the text, then the stickers.
  const layers: OverlayOptions[] = [...background.layers, { input: overlay }, ...stickers, ...(slide.overlays ?? [])];
  if (opts.debugSafeAreas) layers.push({ input: debugSvg(size) });

  const { data, info } = await background.image.composite(layers).toColourspace("srgb").raw().toBuffer({ resolveWithObject: true });
  const { jpeg } = await encodeJpeg(data, { width: info.width, height: info.height, channels: info.channels as 3 | 4 });
  return { jpeg, width: canvas.width, height: canvas.height, warnings: laidOut.warnings, layout: laidOut.layout };
}

/**
 * The text layer alone, for a video: a transparent PNG the size of the
 * canvas with the text and its stickers. Fonts, styles, auto-fit and safe
 * areas are renderSlide's own.
 */
export async function renderTextLayer(
  slide: Omit<SlideInput, "background">,
  size: CanvasSize,
  theme: RenderTheme,
): Promise<{ png: Buffer; warnings: RenderWarning[]; layout: BoxLayout[]; bounds: Map<string, BoxBounds> }> {
  const canvas = CANVAS[size];
  const laidOut = layoutSlide(slide.textBoxes, size, theme, slide.layout, slide.language);
  const [overlay, stickers] = await Promise.all([renderOverlay(laidOut.blocks, canvas, theme), stickerLayers(slide.stickers ?? [], canvas)]);
  const over = [...stickers, ...(slide.overlays ?? [])];
  const png = over.length > 0 ? await sharp(overlay).composite(over).png().toBuffer() : overlay;
  return { png, warnings: laidOut.warnings, layout: laidOut.layout, bounds: boxBounds(laidOut.blocks) };
}
