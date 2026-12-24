// Where a render is written: the CLI and the MCP server share it.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import type { FileOptions } from "./files";
import { renderSlides } from "./slides";
import { SpecError } from "./spec";
import { renderVideo } from "./video";

export type Written = { files: string[]; warnings: string[]; durationMs?: number };

/** Slides or a video, told apart by the field each must have. */
export function kindOf(spec: unknown): "slides" | "video" {
  if (spec && typeof spec === "object") {
    if ("slides" in spec) return "slides";
    if ("segments" in spec) return "video";
  }
  throw new SpecError(['the file: it needs "slides" (pictures) or "segments" (a video)']);
}

export async function readSpec(file: string): Promise<unknown> {
  const text = await readFile(file, "utf8");
  try {
    return JSON.parse(text) as unknown;
  } catch (error) {
    throw new SpecError([`${file}: it isn't valid JSON (${(error as Error).message})`]);
  }
}

/** Renders `spec` into `folder`: `<name>-01.jpg`, `<name>-02.jpg`… or `<name>.mp4`. */
export async function writeRender(spec: unknown, folder: string, name: string, options: FileOptions & { debugSafeAreas?: boolean; ffmpegPath?: string } = {}): Promise<Written> {
  if (kindOf(spec) === "video") {
    const { mp4, warnings, durationMs } = await renderVideo(spec as Parameters<typeof renderVideo>[0], options);
    await mkdir(folder, { recursive: true });
    const file = path.join(folder, `${name}.mp4`);
    await writeFile(file, mp4);
    return { files: [file], warnings, durationMs };
  }
  const images = await renderSlides(spec as Parameters<typeof renderSlides>[0], options);
  await mkdir(folder, { recursive: true });
  const files = images.map((_, i) => path.join(folder, `${name}-${String(i + 1).padStart(2, "0")}.jpg`));
  await Promise.all(images.map((image, i) => writeFile(files[i]!, image.jpeg)));
  return { files, warnings: images.flatMap((image, i) => image.warnings.map((w) => `slide ${i + 1}: ${w}`)) };
}
