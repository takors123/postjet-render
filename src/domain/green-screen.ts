// Reading a green screen: the backdrop's own colour, and how close to it a
// pixel must be to go clear.

/** A pixel of a green backdrop: bright enough, and much greener than red and blue. */
const isGreen = (r: number, g: number, b: number) => g >= 90 && g > r * 1.3 && g > b * 1.3;

/** The share of the frame's edge that must be green for a clip to count as filmed on a green screen. */
export const GREEN_EDGE_SHARE = 0.6;

/**
 * The colour of a frame's green backdrop, read on its edges (the outer 4 %
 * all round, where a person rarely reaches), as `#rrggbb`: the median of its
 * green pixels. Null when under 60 % of the edge is green: the clip has a
 * real background. `pixels` are interleaved RGB or RGBA, `channels` per pixel.
 */
export function keyColour(pixels: Uint8Array, width: number, height: number, channels: number): string | null {
  const band = Math.max(1, Math.round(Math.min(width, height) * 0.04));
  const reds: number[] = [];
  const greens: number[] = [];
  const blues: number[] = [];
  let seen = 0;
  // Every other pixel is plenty, and keeps a 1080 × 1920 frame quick.
  for (let y = 0; y < height; y += 2) {
    const edgeRow = y < band || y >= height - band;
    for (let x = 0; x < width; x += edgeRow ? 2 : 1) {
      if (!edgeRow && x >= band && x < width - band) {
        x = width - band - 1;
        continue;
      }
      const at = (y * width + x) * channels;
      const r = pixels[at]!;
      const g = pixels[at + 1]!;
      const b = pixels[at + 2]!;
      seen += 1;
      if (!isGreen(r, g, b)) continue;
      reds.push(r);
      greens.push(g);
      blues.push(b);
    }
  }
  if (seen === 0 || greens.length / seen < GREEN_EDGE_SHARE) return null;
  const median = (values: number[]) => values.sort((a, b) => a - b)[values.length >> 1]!;
  const hex = (n: number) => n.toString(16).padStart(2, "0");
  return `#${hex(median(reds))}${hex(median(greens))}${hex(median(blues))}`;
}

/** A `#rrggbb` colour's red, green and blue. */
const rgbOf = (color: string) => [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16)) as [number, number, number];
/** A colour's chroma (U, V) at full range, as ffmpeg's chromakey compares them. */
const chroma = (r: number, g: number, b: number) => [-0.169 * r - 0.331 * g + 0.5 * b, 0.5 * r - 0.419 * g - 0.081 * b] as const;

/** How soft the key's edge is (ffmpeg's chromakey `blend`). */
export const KEY_BLEND = 0.05;

/**
 * How close to the backdrop a pixel must be to go clear (ffmpeg's chromakey
 * `similarity`): half the key's own distance from grey, 0.03 to 0.13. A dull
 * green screen then keeps black, grey, white, skin and navy whole, where a
 * fixed 0.13 makes them clear.
 */
export function keySimilarity(color: string): number {
  const [u, v] = chroma(...rgbOf(color));
  return Math.round(Math.min(0.13, Math.max(0.03, (0.5 * Math.hypot(u, v)) / (255 * Math.SQRT2))) * 1000) / 1000;
}
