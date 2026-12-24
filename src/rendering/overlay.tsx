// The text layer as pixels: Satori paints the element tree of
// overlay-tree.tsx as SVG with the glyphs as paths; resvg turns the SVG into a
// transparent PNG the size of the canvas; sharp adds the soft shadows and a
// translucent box's opacity.
import { readFileSync } from "node:fs";

import { Resvg } from "@resvg/resvg-js";
import satori from "satori";
import sharp, { type OverlayOptions } from "sharp";

import { assetPath } from "../paths";
import type { Canvas } from "./canvas";
import { satoriFonts } from "./fonts";
import { type OverlayBlock, type OverlayTheme, overlayTree } from "./overlay-tree";
import { SHADOW } from "./styles";

const emojiUris = new Map<string, string>();

/** A bundled emoji's SVG as a data URI, for Satori. Codes come from the bundled list only (emoji.ts). */
function emojiDataUri(code: string): string {
  let uri = emojiUris.get(code);
  if (uri === undefined) {
    uri = `data:image/svg+xml;base64,${readFileSync(assetPath("emoji", "static", `${code}.svg`)).toString("base64")}`;
    emojiUris.set(code, uri);
  }
  return uri;
}

/** The text layer as SVG (what Satori produced), with exactly the fonts its blocks use. */
export async function overlaySvg(blocks: OverlayBlock[], canvas: Canvas, theme: OverlayTheme): Promise<string> {
  return satori(overlayTree(blocks, canvas, theme, { emojiSrc: emojiDataUri }), {
    width: canvas.width,
    height: canvas.height,
    fonts: satoriFonts(blocks.map((block) => block.file)),
  });
}

type Raw = { data: Buffer; width: number; height: number };

/** Satori then resvg: the blocks as raw RGBA pixels the size of the canvas. */
async function rasterise(blocks: OverlayBlock[], canvas: Canvas, theme: OverlayTheme): Promise<Raw> {
  const svg = await overlaySvg(blocks, canvas, theme);
  // Satori emits glyphs as paths, so resvg needs no fonts at all. System fonts
  // stay off so a render never depends on the machine.
  const resvg = new Resvg(svg, {
    font: { loadSystemFonts: false },
    fitTo: { mode: "original" },
  });
  const rendered = resvg.render();
  return { data: Buffer.from(rendered.pixels), width: rendered.width, height: rendered.height };
}

/**
 * The soft shadow of `white_text` and `black_text`, painted with sharp rather
 * than an SVG filter: the same look, several times faster on a wall of text.
 * The shadow is the text's own alpha, tinted, blurred and moved down a little.
 */
function shadowOf(text: Raw, kind: "dark" | "light", fontSize: number): { data: Buffer; top: number } {
  const value = kind === "dark" ? 0 : 255;
  const alpha = kind === "dark" ? SHADOW.darkAlpha : SHADOW.lightAlpha;
  const out = Buffer.alloc(text.data.length);
  for (let i = 0; i < out.length; i += 4) {
    out[i] = value;
    out[i + 1] = value;
    out[i + 2] = value;
    out[i + 3] = Math.round((text.data[i + 3] ?? 0) * alpha);
  }
  return { data: out, top: Math.round(SHADOW.offsetY * fontSize) };
}

function rawInput(raw: Raw): { raw: { width: number; height: number; channels: 4 } } {
  return { raw: { width: raw.width, height: raw.height, channels: 4 } };
}

/** Blocks rasterised together: one shadow kind, one opacity. */
type Layer = { blocks: OverlayBlock[]; shadow: OverlayBlock["shadow"]; opacity: number };

/**
 * Opaque blocks go in three layers by shadow. A translucent box is a layer of
 * its own, faded as a whole (its background and text together), then shadowed.
 */
function layersOf(blocks: OverlayBlock[]): Layer[] {
  const opaque = blocks.filter((block) => block.opacity >= 1);
  const layers: Layer[] = (["dark", "light", "none"] as const).map((shadow) => ({
    blocks: opaque.filter((block) => block.shadow === shadow),
    shadow,
    opacity: 1,
  }));
  const faded = new Map<string, OverlayBlock[]>();
  for (const block of blocks) {
    if (block.opacity < 1) faded.set(block.group, [...(faded.get(block.group) ?? []), block]);
  }
  for (const group of faded.values()) layers.push({ blocks: group, shadow: group[0]!.shadow, opacity: group[0]!.opacity });
  return layers.filter((layer) => layer.blocks.length > 0);
}

/** The text layer as a transparent PNG the size of the canvas. */
export async function renderOverlay(blocks: OverlayBlock[], canvas: Canvas, theme: OverlayTheme): Promise<Buffer> {
  const base = sharp({
    create: { width: canvas.width, height: canvas.height, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  });
  // A box at opacity 0 holds its place in the layout but is never drawn.
  const drawn = blocks.filter((block) => block.lines.length > 0 && block.opacity > 0);
  if (drawn.length === 0) return base.png({ compressionLevel: 1 }).toBuffer();

  const composites: OverlayOptions[] = [];
  for (const layer of layersOf(drawn)) {
    const text = await rasterise(layer.blocks, canvas, theme);
    if (layer.opacity < 1) {
      for (let i = 3; i < text.data.length; i += 4) text.data[i] = Math.round(text.data[i]! * layer.opacity);
    }
    if (layer.shadow !== "none") {
      const fontSize = Math.max(...layer.blocks.map((block) => block.fontSize));
      const shadow = shadowOf(text, layer.shadow, fontSize);
      const blurred = await sharp(shadow.data, rawInput(text))
        .blur(Math.max(0.3, SHADOW.blur * fontSize * 0.5))
        .png({ compressionLevel: 0 })
        .toBuffer();
      composites.push({ input: blurred, top: shadow.top, left: 0 });
    }
    composites.push({ input: text.data, ...rawInput(text) });
  }
  return base.composite(composites).png({ compressionLevel: 1 }).toBuffer();
}
