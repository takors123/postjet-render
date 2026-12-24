// renderSlides: a JSON of slides to JPEGs.
import sharp from "sharp";

import { type FileOptions, readImage } from "./files";
import { assetPath } from "./paths";
import { bundledCode } from "./rendering/emoji";
import { slideFontFiles } from "./rendering/layout";
import { undrawnLetters } from "./rendering/normalise";
import { qrOverlay } from "./rendering/qr";
import { type RenderOptions, renderSlide, type SlideBackground, type SlideSticker } from "./rendering/render";
import type { RenderTheme } from "./rendering/styles";
import { parseSpec, type SlidesInput, SlidesSpec, type TextSpec } from "./spec";
import type { CanvasSize, TextBox } from "./types";
import type { z } from "zod";

export type SlideImage = {
  jpeg: Buffer;
  width: number;
  height: number;
  /** What didn't fit or couldn't be drawn, in plain words. */
  warnings: string[];
};

type Words = Pick<SlidesSpec["slides"][number], "text" | "layout" | "stickers" | "qr">;

export const themeOf = (theme: SlidesSpec["theme"]): RenderTheme => ({ fontFamily: theme.font, ...(theme.primary ? { primary: theme.primary } : {}), ...(theme.accent ? { accent: theme.accent } : {}) });

const boxesOf = (text: Words["text"]): TextBox[] =>
  (typeof text === "string" ? (text.trim() ? [{ text, style: "tiktok", size: "m", position: "middle", align: "center" } as z.infer<typeof TextSpec>] : []) : text).map((box, i) => ({ id: `text ${i + 1}`, ...box }));

/** An emoji as a picture `width` px wide. */
async function emojiPicture(emoji: string, width: number): Promise<Buffer | null> {
  const code = bundledCode(emoji);
  if (!code) return null;
  // Noto's SVGs are 128 units wide: drawn at least as large as asked, then sized exactly.
  const density = Math.min(2400, Math.max(72, Math.ceil((72 * width) / 100)));
  return sharp(assetPath("emoji", "static", `${code}.svg`), { density }).resize({ width }).png().toBuffer();
}

/** The words, stickers and QR code of a slide or a part of a video, ready to draw. */
export async function readWords(input: Words, size: CanvasSize, theme: RenderTheme, files?: FileOptions) {
  const warnings: string[] = [];
  const textBoxes = boxesOf(input.text);
  for (const box of textBoxes) {
    const lost = undrawnLetters(box.text, slideFontFiles([box], theme, input.layout));
    if (lost.length > 0) warnings.push(`${box.id}: its font has no ${lost.slice(0, 8).join(" ")}, so ${lost.length === 1 ? "that letter is" : "those letters are"} left out.`);
  }
  const stickers: SlideSticker[] = [];
  for (const { emoji, image, ...place } of input.stickers) {
    const png = emoji !== undefined ? await emojiPicture(emoji, Math.round(place.width * 1080)) : await readImage(image!, files);
    if (png) stickers.push({ png, ...place });
    else warnings.push(`The emoji ${emoji} isn't bundled, so it is left out.`);
  }
  const overlays = input.qr ? [await qrOverlay(input.qr, size)] : [];
  return { textBoxes, stickers, overlays, warnings };
}

/** Each slide of `spec` as a JPEG: 1080 × 1920, or 1080 × 1350 with `size: "4:5"`. */
export async function renderSlides(spec: SlidesInput, options: FileOptions & RenderOptions = {}): Promise<SlideImage[]> {
  const { slides, size, language, theme: look } = parseSpec(SlidesSpec, spec);
  const theme = themeOf(look);
  const images: SlideImage[] = [];
  for (const slide of slides) {
    const { textBoxes, stickers, overlays, warnings } = await readWords(slide, size, theme, options);
    const background: SlideBackground =
      typeof slide.background === "string"
        ? { kind: "solid", color: slide.background }
        : "color" in slide.background
          ? { kind: "solid", color: slide.background.color }
          : { ...slide.background, kind: "image", image: await readImage(slide.background.image, options) };
    const rendered = await renderSlide({ textBoxes, stickers, overlays, background, layout: slide.layout, language }, size, theme, options);
    images.push({ jpeg: rendered.jpeg, width: rendered.width, height: rendered.height, warnings: [...warnings, ...rendered.warnings.map((w) => w.message)] });
  }
  return images;
}
