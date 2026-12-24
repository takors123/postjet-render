// JPEG output: sRGB, baseline, 4:4:4, quality 88,
// at most 1,000,000 bytes with a fallback ladder.
import sharp from "sharp";

export const JPEG_SIZE_LIMIT = 1_000_000;

export type ChromaSubsampling = "4:4:4" | "4:2:0";
export type EncodedJpeg = { jpeg: Buffer; quality: number; bytes: number; chromaSubsampling: ChromaSubsampling };
export type RawInput = { width: number; height: number; channels: 3 | 4 };

const LADDER: ReadonlyArray<{ quality: number; chromaSubsampling: ChromaSubsampling }> = [
  { quality: 88, chromaSubsampling: "4:4:4" },
  { quality: 82, chromaSubsampling: "4:4:4" },
  { quality: 76, chromaSubsampling: "4:4:4" },
  { quality: 70, chromaSubsampling: "4:4:4" },
  { quality: 70, chromaSubsampling: "4:2:0" },
];

/**
 * Encodes an image (a PNG, or raw pixels when `raw` is given) as a baseline
 * sRGB JPEG with no metadata. The first step of the ladder under the size
 * limit is kept; the last step is returned even when it is still over.
 */
export async function encodeJpeg(input: Buffer, raw?: RawInput): Promise<EncodedJpeg> {
  const base = sharp(input, raw ? { raw } : undefined).removeAlpha().toColourspace("srgb");
  let last: EncodedJpeg | undefined;
  for (const step of LADDER) {
    const jpeg = await base
      .clone()
      .jpeg({
        quality: step.quality,
        chromaSubsampling: step.chromaSubsampling,
        progressive: false,
        mozjpeg: false,
        optimiseCoding: true,
      })
      .toBuffer();
    last = { jpeg, quality: step.quality, bytes: jpeg.length, chromaSubsampling: step.chromaSubsampling };
    if (jpeg.length <= JPEG_SIZE_LIMIT) return last;
  }
  if (!last) throw new Error("JPEG ladder is empty");
  return last;
}
