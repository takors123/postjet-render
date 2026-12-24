// renderVideo: a JSON of clips, pictures, words and sounds to an MP4.
import sharp from "sharp";

import { captionTopAbove } from "./domain/character";
import type { TimedWord } from "./domain/captions";
import { keyColour } from "./domain/green-screen";
import { type FileOptions, FileError, readClip, readImage, readPictureOrClip, readSound } from "./files";
import { CAPTION_LOOK, CAPTION_TOPS, captionTrack } from "./rendering/captions";
import { compose, type ComposeLayer, ComposeError, type ComposeSegment, composeLength, probeClip, probeSound, videoFrame, type VideoReport } from "./rendering/composer";
import { renderSlide, renderTextLayer } from "./rendering/render";
import type { RenderTheme } from "./rendering/styles";
import { readWords, themeOf } from "./slides";
import { parseSpec, type VideoInput, VideoSpec } from "./spec";

export type VideoOptions = FileOptions & {
  /** The ffmpeg to run, with ffprobe beside it. FFMPEG_PATH, or `ffmpeg` on the PATH, unless set. */
  ffmpegPath?: string;
  /** Stops the render when aborted. */
  signal?: AbortSignal;
};

export type RenderedVideo = {
  mp4: Buffer;
  durationMs: number;
  /** What ffprobe says about the file. */
  report: VideoReport;
  /** What didn't fit or couldn't be drawn, in plain words. */
  warnings: string[];
};

type Segment = VideoSpec["segments"][number];

const hasWords = (part: Segment) => part.text.length > 0 || part.stickers.length > 0 || part.qr !== undefined;

/** The backdrop's own colour, read on the first frame shown. */
async function backdropOf(clip: Buffer, startMs: number, ffmpegPath: string): Promise<string> {
  const { data, info } = await sharp(await videoFrame(clip, startMs, ffmpegPath)).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const colour = keyColour(data, info.width, info.height, info.channels);
  if (!colour) throw new FileError("This clip isn't filmed on a green screen: most of its first frame's edge should be green. Set greenScreen.color if you know the colour.");
  return colour;
}

/** One part of the video: its composer segment, and its words as a layer when they can't be painted on it. */
async function readSegment(part: Segment, theme: RenderTheme, language: string, options: VideoOptions, ffmpegPath: string) {
  const words = await readWords(part, "9:16", theme, options);
  const text = { textBoxes: words.textBoxes, stickers: words.stickers, overlays: words.overlays, layout: part.layout, language };
  const { warnings } = words;
  // A held picture carries its own words: one file fewer for ffmpeg. One that fades in has them over it, still.
  if (!("clip" in part) && !("fadeInMs" in part && part.fadeInMs)) {
    const background = "color" in part ? ({ kind: "solid", color: part.color } as const) : ({ ...part, kind: "image", image: await readImage(part.image, options) } as const);
    const still = await renderSlide({ ...text, background }, "9:16", theme);
    warnings.push(...still.warnings.map((w) => w.message));
    return { segment: { kind: "still", file: still.jpeg, startMs: 0, lengthMs: part.durationMs } satisfies ComposeSegment as ComposeSegment, layer: null, warnings, keyedAspect: null };
  }
  let layer: Buffer | null = null;
  if (hasWords(part)) {
    const drawn = await renderTextLayer(text, "9:16", theme);
    layer = drawn.png;
    warnings.push(...drawn.warnings.map((w) => w.message));
  }
  if (!("clip" in part)) {
    const { image, durationMs, fadeInMs, tint, ...look } = part as Extract<Segment, { image: unknown }>;
    const still = await renderSlide({ textBoxes: [], layout: "boxes", language, background: { ...look, kind: "image", image: await readImage(image, options) } }, "9:16", theme);
    return { segment: { kind: "still", file: still.jpeg, startMs: 0, lengthMs: durationMs, fadeInMs, tint } as ComposeSegment, layer, warnings, keyedAspect: null };
  }
  const file = await readClip(part.clip, options);
  const info = await probeClip(file, ffmpegPath);
  const lengthMs = part.durationMs ?? info.durationMs - part.startMs;
  if (!(lengthMs > 0)) throw new ComposeError("A clip starts after its end: lower its startMs, or give it a durationMs.");
  if (part.split && part.greenScreen) throw new ComposeError("A clip is a split screen or a green screen, not both.");
  const segment: ComposeSegment = { kind: "clip", file, startMs: part.startMs, lengthMs, blur: part.blur, tint: part.tint ?? null, fadeInMs: part.fadeInMs };
  if (part.split) segment.split = { file: await readClip(part.split.clip, options), startMs: part.split.startMs, line: part.split.line };
  if (part.greenScreen) {
    const { behind, color, corner, size } = part.greenScreen;
    segment.key = { ...(await readPictureOrClip(behind, options)), color: color ?? (await backdropOf(file, part.startMs, ffmpegPath)), ...(corner ? { corner: { place: corner, size } } : {}) };
  }
  return { segment, layer, warnings, keyedAspect: info.width / info.height };
}

/** The video of `spec`: an H.264 MP4, 1080 × 1920 at 30 fps, with AAC sound. Needs ffmpeg and ffprobe. */
export async function renderVideo(spec: VideoInput, options: VideoOptions = {}): Promise<RenderedVideo> {
  const { segments: wanted, audio, captions, progressBar, language, theme: look } = parseSpec(VideoSpec, spec);
  const ffmpegPath = options.ffmpegPath ?? process.env.FFMPEG_PATH ?? "ffmpeg";
  const theme = themeOf(look);
  const parts = [];
  for (const part of wanted) parts.push(await readSegment(part, theme, language, options, ffmpegPath));

  const segments = parts.map((p) => p.segment);
  const durationMs = composeLength({ segments });
  const layers: ComposeLayer[] = [];
  let at = 0;
  for (const { segment, layer } of parts) {
    if (layer) layers.push({ png: layer, startMs: at, endMs: at + segment.lengthMs });
    at += segment.lengthMs;
  }

  const warnings = parts.flatMap((p) => p.warnings);
  let track = null;
  if (audio.track) {
    const file = await readSound(audio.track, options);
    const sound = await probeSound(file, ffmpegPath);
    track = { file, durationMs: sound.durationMs, startMs: audio.trackStartMs ?? sound.startMs };
  }
  if (audio.clipSound && !(segments[0]!.kind === "clip" && (await probeClip(segments[0]!.file, ffmpegPath)).hasAudio)) throw new ComposeError("audio.clipSound needs a first clip with sound.");

  let sheet = null;
  if (captions) {
    const words: TimedWord[] = captions.words.map((w) => ({ text: w.text, startS: w.start, endS: Math.max(w.start, w.end) }));
    // Above whoever stands in a bottom corner, so no word crosses their face.
    const top = parts.reduce((y, { segment, keyedAspect }) => (segment.key?.corner ? captionTopAbove(segment.key.corner.place, segment.key.corner.size, y, CAPTION_LOOK.rowHeight, keyedAspect!) : y), CAPTION_TOPS[captions.position] as number);
    sheet = await captionTrack(words, durationMs, top);
    if (!sheet) warnings.push("No caption is shown: every word is said after the video's end.");
  }
  const { video, report } = await compose(
    {
      segments,
      layers,
      track,
      voice: audio.voice ? await readSound(audio.voice, options) : null,
      clipSound: audio.clipSound,
      captions: sheet,
      progressBar: progressBar ? { position: progressBar.position, color: progressBar.color ?? look.accent ?? "#FFFFFF" } : null,
      signal: options.signal,
    },
    ffmpegPath,
  );
  return { mp4: video, durationMs, report, warnings };
}
