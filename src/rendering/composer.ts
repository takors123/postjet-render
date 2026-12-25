// The video composer: segments joined with hard cuts under timed layers,
// word-by-word captions and a progress bar, in one ffmpeg run.
//
// - ffmpeg and ffprobe are run with an argument list, never through a shell,
//   and with a timeout.
// - Inputs are written to a temporary folder under names of our own, which is
//   deleted afterwards. ffmpeg is never given a URL or a caller's file name.
// - The result is checked before it is returned (composedProblems).
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import sharp from "sharp";

import { cornerWidth, onLeft, onTop } from "../domain/character";
import { KEY_BLEND, keySimilarity } from "../domain/green-screen";
import { energyStartMs, trackStartMs } from "../domain/track-start";
import type { Corner, Tint } from "../types";
import { PROGRESS_BAR_HEIGHT } from "./canvas";
import { readMp4Layout } from "./mp4";

export const CLIP_WIDTH = 1080;
export const CLIP_HEIGHT = 1920;
export const CLIP_FPS = 30;

/** YouTube's limit for a Short: no video is longer. */
export const MAX_VIDEO_MS = 180_000;
/** The most files one ffmpeg run opens: clips, pictures, text layers and sounds. */
export const MAX_COMPOSE_INPUTS = 40;
/** The most caption states one video holds: one row each of the caption sheet. */
export const MAX_CAPTION_CUES = 120;

const PROBE_TIMEOUT_MS = 30_000;
/** Put before every input: plain media files only. Playlists and concat lists, which open other files, are refused whatever they are named. */
const PLAIN_FILES = ["-protocol_whitelist", "file", "-format_whitelist", "mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,mp3,aac,wav,flac,ogg,image2,png_pipe,jpeg_pipe"];
const STDERR_TAIL_BYTES = 4_096;

/** ffmpeg or ffprobe can't be started. */
export class FfmpegMissingError extends Error {
  constructor(bin: string) {
    super(`${bin} can't be started. Install ffmpeg (with ffprobe and libx264), or set FFMPEG_PATH to it.`);
    this.name = "FfmpegMissingError";
  }
}

/** A file ffmpeg can't read, a composition that makes no sense, or a result that fails the output check. */
export class ComposeError extends Error {
  constructor(
    message: string,
    /** The last lines ffmpeg wrote. */
    readonly stderrTail?: string,
  ) {
    super(message);
    this.name = "ComposeError";
  }
}

// ---------------------------------------------------------------------------
// Running ffmpeg

/** ffprobe beside ffmpeg: `/usr/bin/ffmpeg` → `/usr/bin/ffprobe`; a bare `ffmpeg` → `ffprobe` on the PATH. */
export function ffprobePathFor(ffmpegPath: string): string {
  const base = path.basename(ffmpegPath);
  const probe = /ffmpeg/i.test(base) ? base.replace(/ffmpeg/i, "ffprobe") : `ffprobe${path.extname(base)}`;
  if (!ffmpegPath.includes("/") && !ffmpegPath.includes("\\")) return probe;
  return path.join(path.dirname(ffmpegPath), probe);
}

type RunResult = { code: number | null; signal: NodeJS.Signals | null; stdout: Buffer; stderrTail: string };

/** Runs a binary with an argument list, no shell. An aborted `signal` kills it and throws its AbortError. */
function run(bin: string, args: string[], timeoutMs: number, signal?: AbortSignal): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { stdio: ["ignore", "pipe", "pipe"], timeout: timeoutMs, signal, killSignal: "SIGKILL", windowsHide: true });
    const stdout: Buffer[] = [];
    let stderr = Buffer.alloc(0);
    child.stdout.on("data", (chunk: Buffer) => stdout.push(chunk));
    child.stderr.on("data", (chunk: Buffer) => {
      stderr = Buffer.concat([stderr, chunk]);
      if (stderr.length > STDERR_TAIL_BYTES * 2) stderr = stderr.subarray(stderr.length - STDERR_TAIL_BYTES);
    });
    child.once("error", (error: NodeJS.ErrnoException) => {
      reject(error.code === "ENOENT" || error.code === "EACCES" ? new FfmpegMissingError(bin) : error);
    });
    child.once("close", (code, killed) => {
      resolve({ code, signal: killed, stdout: Buffer.concat(stdout), stderrTail: stderr.subarray(Math.max(0, stderr.length - STDERR_TAIL_BYTES)).toString("utf8") });
    });
  });
}

const lastLine = (text: string): string => text.trim().split(/\r?\n/).filter(Boolean).at(-1)?.slice(0, 300) ?? "no output";

/** A temporary folder for one run, always deleted afterwards. */
async function withTempDir<T>(task: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(path.join(os.tmpdir(), "postjet-render-"));
  try {
    return await task(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

// ---------------------------------------------------------------------------
// ffprobe

export type ClipInfo = { width: number; height: number; durationMs: number; hasAudio: boolean };

/** What ffprobe and the MP4's boxes say about a composed video. */
export type VideoReport = {
  codec: string;
  profile: string;
  pixFmt: string;
  width: number;
  height: number;
  fps: number;
  durationMs: number;
  audio: { codec: string; sampleRate: number; channels: number } | null;
  audioStreams: number;
  moovFirst: boolean;
  editList: boolean;
  bytes: number;
};

type ProbeStream = {
  codec_type?: string;
  codec_name?: string;
  profile?: string;
  pix_fmt?: string;
  color_space?: string;
  sample_rate?: string;
  channels?: number;
  width?: number;
  height?: number;
  avg_frame_rate?: string;
  r_frame_rate?: string;
  duration?: string;
  disposition?: { attached_pic?: number };
  tags?: { rotate?: string };
  side_data_list?: Array<{ rotation?: number }>;
};
type ProbeOutput = { streams?: ProbeStream[]; format?: { duration?: string } };

async function probeJson(ffmpegPath: string, file: string): Promise<ProbeOutput> {
  const result = await run(ffprobePathFor(ffmpegPath), ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", ...PLAIN_FILES, file], PROBE_TIMEOUT_MS);
  if (result.code !== 0) throw new ComposeError(`ffprobe could not read this file: ${lastLine(result.stderrTail)}`, result.stderrTail);
  return JSON.parse(result.stdout.toString("utf8")) as ProbeOutput;
}

function rate(text: string | undefined): number | null {
  const [num, den] = (text ?? "").split("/").map(Number);
  if (!num || !Number.isFinite(num)) return null;
  const value = den ? num / den : num;
  return Number.isFinite(value) && value > 0 ? Math.round(value * 100) / 100 : null;
}

const millis = (text: string | undefined): number => {
  const seconds = Number(text ?? 0);
  return Number.isFinite(seconds) ? Math.round(seconds * 1000) : 0;
};

/** Whether a clip doesn't say which matrix its colours are in. */
const isUntagged = ({ streams = [] }: ProbeOutput) => {
  const matrix = streams.find((s) => s.codec_type === "video" && !s.disposition?.attached_pic)?.color_space;
  return !matrix || matrix === "unknown";
};

/** ffprobe's JSON as a ClipInfo, its sides as the clip is shown. Throws without a video stream. */
export function parseClip(output: ProbeOutput): ClipInfo {
  const streams = output.streams ?? [];
  const video = streams.find((s) => s.codec_type === "video" && !s.disposition?.attached_pic);
  if (!video?.width || !video.height) throw new ComposeError("This file has no video stream.");
  const rotation = Number(video.side_data_list?.find((d) => d.rotation !== undefined)?.rotation ?? video.tags?.rotate ?? 0);
  const turned = Math.abs(rotation) % 180 === 90;
  return {
    width: turned ? video.height : video.width,
    height: turned ? video.width : video.height,
    durationMs: millis(output.format?.duration ?? video.duration),
    hasAudio: streams.some((s) => s.codec_type === "audio"),
  };
}

/** A clip's shown size, its length and whether it has sound. */
export async function probeClip(file: Buffer, ffmpegPath: string): Promise<ClipInfo> {
  return withTempDir(async (dir) => {
    const input = path.join(dir, "input");
    await writeFile(input, file);
    return parseClip(await probeJson(ffmpegPath, input));
  });
}

/** Each half second's loudness, mono at 8 kHz: one `RMS_level=` line per window. */
const levelArgs = (input: string) => [
  "-hide_banner", "-nostats", "-v", "error", ...PLAIN_FILES, "-i", input, "-vn",
  "-af", "aformat=channel_layouts=mono,aresample=8000,asetnsamples=n=4000:p=0,astats=metadata=1:reset=1,ametadata=print:key=lavfi.astats.Overall.RMS_level:file=-",
  "-f", "null", "-",
];

/** A sound file's length, and where its energy starts (0 when that can't be measured). */
export async function probeSound(file: Buffer, ffmpegPath: string): Promise<{ durationMs: number; startMs: number }> {
  return withTempDir(async (dir) => {
    const input = path.join(dir, "input");
    await writeFile(input, file);
    const output = await probeJson(ffmpegPath, input);
    const audio = output.streams?.find((s) => s.codec_type === "audio");
    if (!audio) throw new ComposeError("This file has no sound.");
    const levels = await run(ffmpegPath, levelArgs(input), PROBE_TIMEOUT_MS);
    const measured = [...levels.stdout.toString("utf8").matchAll(/RMS_level=(\S+)/g)].map((m) => (m[1] === "-inf" ? -Infinity : Number(m[1])));
    return { durationMs: millis(output.format?.duration ?? audio.duration), startMs: levels.code === 0 ? energyStartMs(measured) : 0 };
  });
}

/** The frame shown `atMs` into a video, as a PNG. */
export async function videoFrame(video: Buffer, atMs: number, ffmpegPath: string): Promise<Buffer> {
  return withTempDir(async (dir) => {
    const input = path.join(dir, "input");
    const output = path.join(dir, "frame.png");
    await writeFile(input, video);
    const still = await run(ffmpegPath, ["-hide_banner", "-nostdin", "-y", "-ss", seconds(Math.max(0, atMs)), ...PLAIN_FILES, "-i", input, "-frames:v", "1", "-an", "-f", "image2", "-c:v", "png", output], PROBE_TIMEOUT_MS);
    if (still.code !== 0) throw new ComposeError(`ffmpeg could not take a frame of the video: ${lastLine(still.stderrTail)}`, still.stderrTail);
    return readFile(output);
  });
}

// ---------------------------------------------------------------------------
// A composition

/** A time on the composed video, in milliseconds from its start. */
export type ComposeWindow = { startMs: number; endMs: number };

/**
 * One part of the video: a clip played from `startMs` for `lengthMs` (looped
 * when it is shorter), or a still picture held for `lengthMs`.
 */
export type ComposeSegment = {
  kind: "clip" | "still";
  file: Buffer;
  /** Where in the clip it starts playing; 0 for a still. */
  startMs: number;
  lengthMs: number;
  blur?: number;
  tint?: Tint | null;
  /** Fades in from black over its first this many ms. */
  fadeInMs?: number;
  /** A split screen: this clip on the top part, `split.file` (a clip, looped) under it, the line at `split.line` of the height. */
  split?: { file: Buffer; startMs: number; line: number };
  /**
   * A green screen: this clip's backdrop of `key.color` keyed out, over
   * `key.file`, a picture or, with `video`, a clip (muted, looped) that fills
   * the frame. With `corner`, the person stands in that corner; without, the
   * keyed clip fills the frame.
   */
  key?: { file: Buffer; color: string; video?: boolean; corner?: { place: Corner; size: number } };
};

/** A transparent 1080 × 1920 PNG (renderTextLayer's) over the video during its window. */
export type ComposeLayer = ComposeWindow & { png: Buffer };

/**
 * Word-timed captions: `sheet` is a PNG 1080 px wide holding one row of
 * `rowHeight` px per cue, top to bottom; cue i shows row i at `top` during its
 * window. One input, split and cropped in the filter graph.
 */
export type ComposeCaptions = { sheet: Buffer; rowHeight: number; top: number; cues: ComposeWindow[] };

export type ProgressBar = { position: "top" | "bottom"; color: string };

export type ComposeInput = {
  /** Played in order, joined with hard cuts. */
  segments: ComposeSegment[];
  layers: ComposeLayer[];
  /** Music: from its energy start, padded with silence and faded out over the last second; under a voice or a clip's sound, quieter. */
  track?: { file: Buffer; startMs: number; durationMs: number } | null;
  /** A voice-over, from its start. */
  voice?: Buffer | null;
  /** The first segment's own sound, from where it starts playing, under the whole video. */
  clipSound?: boolean;
  progressBar?: ProgressBar | null;
  captions?: ComposeCaptions | null;
  /** Kills ffmpeg when aborted. */
  signal?: AbortSignal;
};

/** A composition without its bytes: what the ffmpeg arguments are built from. */
export type ComposePlan = {
  segments: Array<
    Omit<ComposeSegment, "file" | "split" | "key"> & {
      split?: { startMs: number; line: number };
      key?: { color: string; video?: boolean; corner?: { place: Corner; size: number } };
    }
  >;
  layers: ComposeWindow[];
  track: { startMs: number } | null;
  voice: boolean;
  clipSound: boolean;
  progressBar: ProgressBar | null;
  captions: Omit<ComposeCaptions, "sheet"> | null;
};

const HEX = /^#[0-9a-f]{6}$/i;
/** The frame a time falls on. */
const frameAt = (ms: number) => Math.round((ms * CLIP_FPS) / 1000);
const seconds = (ms: number) => (ms / 1000).toFixed(3);

/** The composition's length: its segments, one after the other. */
export const composeLength = (plan: { segments: readonly { lengthMs: number }[] }) => plan.segments.reduce((sum, s) => sum + s.lengthMs, 0);

/** The plan of a composition, checked, so nothing wrong reaches the filter graph. */
export function composePlan(input: ComposeInput): ComposePlan {
  const segments = input.segments.map(({ file: _file, split, key, ...s }) => ({
    ...s,
    startMs: s.kind === "still" ? 0 : s.startMs,
    ...(split ? { split: { startMs: split.startMs, line: split.line } } : {}),
    ...(key ? { key: { color: key.color.toLowerCase(), ...(key.video ? { video: true } : {}), ...(key.corner ? { corner: key.corner } : {}) } } : {}),
  }));
  const length = composeLength({ segments });
  const windows = [...input.layers, ...(input.captions?.cues ?? [])];
  const problem = (() => {
    if (segments.length === 0) return "A video needs at least one clip or picture.";
    if (segments.some((s) => !(s.lengthMs > 0) || !(s.startMs >= 0) || frameAt(s.lengthMs) < 1)) return "A part of the video has no length.";
    if (length > MAX_VIDEO_MS) return `A video can be at most ${MAX_VIDEO_MS / 60_000} minutes long.`;
    if (segments.some((s) => s.split && (s.kind !== "clip" || !(s.split.line >= 0.1 && s.split.line <= 0.9)))) return "A split screen needs two clips and its line between 10 % and 90 % of the height.";
    if (segments.some((s) => s.key && (s.kind !== "clip" || s.split || !HEX.test(s.key.color)))) return "A green screen needs a clip, what goes behind it and its backdrop's colour.";
    if (input.voice && input.clipSound) return "A video takes one voice: its clip's own or a file's.";
    if (input.clipSound && segments[0]!.kind !== "clip") return "Only a clip has a sound of its own.";
    if (windows.some((w) => !(w.startMs >= 0 && w.startMs < w.endMs && w.endMs <= length))) return "A text layer or a caption is timed outside the video.";
    const c = input.captions;
    if (c && (c.cues.length < 1 || c.cues.length > MAX_CAPTION_CUES || c.rowHeight % 2 !== 0 || c.top % 2 !== 0 || c.top < 0 || c.top + c.rowHeight > CLIP_HEIGHT)) return `Captions need 1 to ${MAX_CAPTION_CUES} states and an even row inside the frame.`;
    return null;
  })();
  if (problem) throw new ComposeError(problem);
  return {
    segments,
    layers: input.layers.map(({ startMs, endMs }) => ({ startMs, endMs })),
    track: input.track ? { startMs: trackStartMs(input.track.startMs, input.track.durationMs, length) } : null,
    voice: Boolean(input.voice),
    clipSound: input.clipSound === true,
    progressBar: input.progressBar ?? null,
    captions: input.captions ? { rowHeight: input.captions.rowHeight, top: input.captions.top, cues: input.captions.cues } : null,
  };
}

// ---------------------------------------------------------------------------
// The filter graph

/** A colour for ffmpeg: `0xRRGGBB`, optionally `@alpha`. Anything but `#rrggbb` is refused, so nothing reaches the filter graph unchecked. */
function ffmpegColour(hex: string, alpha?: number): string {
  if (!HEX.test(hex)) throw new ComposeError(`${hex} isn't a colour.`);
  return `0x${hex.slice(1).toUpperCase()}${alpha === undefined ? "" : `@${alpha.toFixed(3)}`}`;
}

/** The video's own colours. Everything is converted to them, so FINISH's tags are true and ffmpeg finds nothing left to match up. */
const BT709 = "out_color_matrix=bt709:out_range=tv";
/** Converts an RGBA layer, so a theme's colours stay true. */
const TO_BT709 = `scale=${BT709},format=yuva420p`;
/**
 * For a clip that doesn't say its matrix: BT.709, as nearly every HD clip is.
 * It only says so and converts nothing. ffmpeg would take BT.601, and since
 * 7.1 it would shift the clip to match a layer or the next segment.
 */
const ASSUME_BT709 = "setparams=colorspace=bt709,";
/**
 * Scaled to cover the frame and cropped about its centre. A picture (`still`)
 * is a JPEG or a PNG: without the two extra flags its greys lose up to 4
 * levels. A keyed person (`alpha`) keeps what is see-through.
 */
const fill = (height = CLIP_HEIGHT, { still = false, alpha = false } = {}) =>
  `scale=${CLIP_WIDTH}:${height}:force_original_aspect_ratio=increase:flags=lanczos${still ? "+accurate_rnd+full_chroma_int" : ""}:${BT709},format=${alpha ? "yuva420p" : "yuv420p"},crop=${CLIP_WIDTH}:${height},setsar=1`;
const FINISH = "format=yuv420p,setparams=range=tv:colorspace=bt709:color_primaries=bt709:color_trc=bt709[v]";

/** One layer over the picture so far, and where it goes. */
type Layer = { label: string; at: string };

/** `enable` for a window. Each end moves back half a frame, so the frame on a cut belongs to one segment only, whatever rounding `t` gets. */
function during(window: ComposeWindow): string {
  const edge = (ms: number) => (Math.max(0, frameAt(ms) - 0.5) / CLIP_FPS).toFixed(4);
  return `:enable='between(t,${edge(window.startMs)},${edge(window.endMs)})'`;
}

/** How loud a track plays under a voice: about 12 dB down, so the words stay clear. */
export const TRACK_UNDER_VOICE = 0.25;

/** The sound of the whole video as [a]; `-t` cuts it to length. */
function soundFilter(plan: ComposePlan, inputs: { track: number; voice: number }, durationMs: number): string {
  const fade = `apad,afade=t=out:st=${seconds(Math.max(0, durationMs - 1000))}:d=1`;
  const said = plan.voice
    ? `[${inputs.voice}:a:0]aresample=48000,aformat=channel_layouts=stereo,apad`
    : plan.clipSound
      ? `[0:a:0]atrim=start=${seconds(plan.segments[0]!.startMs)},asetpts=PTS-STARTPTS,aresample=48000,aformat=channel_layouts=stereo,apad`
      : null;
  if (said && plan.track) {
    // Mixed without amix's halving; both are padded, so `-t` sets the length.
    return `${said}[vo];[${inputs.track}:a:0]aresample=48000,aformat=channel_layouts=stereo,volume=${TRACK_UNDER_VOICE},${fade}[mu];[vo][mu]amix=inputs=2:duration=first:normalize=0[a]`;
  }
  if (said) return `${said}[a]`;
  if (plan.track) return `[${inputs.track}:a:0]aresample=48000,${fade}[a]`;
  return `anullsrc=r=48000:cl=stereo[a]`;
}

const ENCODE_ARGS = [
  "-c:v", "libx264", "-preset", "veryfast", "-crf", "21", "-profile:v", "high", "-level:v", "4.1", "-pix_fmt", "yuv420p",
  "-g", String(CLIP_FPS * 2), "-flags", "+cgop", "-maxrate", "10M", "-bufsize", "20M",
  "-c:a", "aac", "-b:a", "128k", "-ar", "48000", "-ac", "2",
  "-map_metadata", "-1", "-use_editlist", "0", "-movflags", "+faststart+negative_cts_offsets",
];

export type ComposeFiles = {
  segments: string[];
  /** The lower clip of each split screen, in the segments' order. */
  below: string[];
  /** What is behind each green screen, in the segments' order. */
  behind: string[];
  layers: string[];
  captions: string | null;
  track: string | null;
  voice: string | null;
  /** The clips above that don't say which matrix their colours are in: taken as BT.709. */
  untagged?: string[];
  output: string;
};

/**
 * The ffmpeg arguments of a composition. Each segment is cut to its frames,
 * scaled and cropped to 1080 × 1920 at 30 fps and joined by `concat`; then,
 * each during its window, the segments' tints, the text layers and the
 * captions, and the progress bar over the whole length. Segment edges fall on
 * whole frames, rounded from the running total, so the layers' windows meet
 * them exactly.
 */
export function composeArgs(files: ComposeFiles, plan: ComposePlan): string[] {
  const { segments, layers, captions } = plan;
  const loop = (file: string) => ["-stream_loop", "-1", "-i", file];
  const hold = (file: string) => ["-loop", "1", "-framerate", String(CLIP_FPS), "-i", file];
  const inputs: string[][] = [];
  const add = (args: string[]) => inputs.push(args) - 1;

  const clips = segments.map((s, i) => add(s.kind === "clip" ? loop(files.segments[i]!) : hold(files.segments[i]!)));
  const below = files.below.map((file) => add(loop(file)));
  const keyed = segments.filter((s) => s.key);
  const behind = files.behind.map((file, i) => add(keyed[i]!.key!.video ? loop(file) : hold(file)));
  const text = files.layers.map((file) => add(["-i", file]));
  const sheet = files.captions ? add(["-i", files.captions]) : -1;
  const track = files.track ? add(["-ss", seconds(plan.track!.startMs), "-i", files.track]) : -1;
  const voice = files.voice ? add(["-i", files.voice]) : -1;
  if (inputs.length > MAX_COMPOSE_INPUTS) throw new ComposeError(`This video opens ${inputs.length} files at once, and ${MAX_COMPOSE_INPUTS} is the most: use fewer parts.`);

  const durationMs = composeLength(plan);
  const dur = seconds(durationMs);
  const parts: string[] = [];
  const over: Layer[] = [];
  const windows: ComposeWindow[] = [];
  let at = 0;
  let splits = 0;
  let keys = 0;
  segments.forEach((segment, i) => {
    const frames = frameAt(at + segment.lengthMs) - frameAt(at);
    windows.push({ startMs: at, endMs: at + segment.lengthMs });
    at += segment.lengthMs;
    const blur = segment.blur ? `,gblur=sigma=${Math.min(40, segment.blur)}` : "";
    // From black over its first ms, timed from the segment's own start.
    const fade = segment.fadeInMs ? `,fade=t=in:st=0:d=${seconds(Math.min(segment.fadeInMs, segment.lengthMs))}` : "";
    const end = `${blur}${fade},format=yuv420p[c${i}]`;
    const cut = (input: number, file: string, startMs: number) => {
      const from = frameAt(startMs);
      return `[${input}:v]${files.untagged?.includes(file) ? ASSUME_BT709 : ""}fps=${CLIP_FPS},trim=start_frame=${from}:end_frame=${from + frames},setpts=PTS-STARTPTS`;
    };
    const file = files.segments[i]!;
    if (segment.split) {
      // Each clip scaled to fill its part and cropped about its centre, stacked at the line (even heights).
      const top = 2 * Math.round((segment.split.line * CLIP_HEIGHT) / 2);
      parts.push(`${cut(clips[i]!, file, segment.startMs)},${fill(top)}[t${i}]`, `${cut(below[splits]!, files.below[splits]!, segment.split.startMs)},${fill(CLIP_HEIGHT - top)}[b${i}]`);
      splits += 1;
      parts.push(`[t${i}][b${i}]vstack=inputs=2${end}`);
      return;
    }
    if (segment.key) {
      const { color, corner } = segment.key;
      const key = `chromakey=color=${ffmpegColour(color)}:similarity=${keySimilarity(color)}:blend=${KEY_BLEND},despill=type=green`;
      // Keyed at its own size, then scaled to its corner's width, or to fill the frame.
      parts.push(`${cut(clips[i]!, file, segment.startMs)},${key},${corner ? `scale=${cornerWidth(corner.size)}:-2:flags=lanczos:${BT709},format=yuva420p,setsar=1` : fill(CLIP_HEIGHT, { alpha: true })}[k${i}]`);
      parts.push(`${cut(behind[keys]!, files.behind[keys]!, 0)},${fill(CLIP_HEIGHT, { still: !segment.key.video })}[p${i}]`);
      keys += 1;
      const place = corner ? `x=${onLeft(corner.place) ? "0" : "W-w"}:y=${onTop(corner.place) ? "0" : "H-h"}` : "0:0";
      parts.push(`[p${i}][k${i}]overlay=${place}:format=auto${end}`);
      return;
    }
    parts.push(`${cut(clips[i]!, file, segment.startMs)},${fill(CLIP_HEIGHT, { still: segment.kind === "still" })}${end}`);
  });
  parts.push(`${segments.map((_, i) => `[c${i}]`).join("")}concat=n=${segments.length}:v=1:a=0[bg]`);
  segments.forEach(({ tint }, i) => {
    if (!tint || tint.opacity <= 0) return;
    parts.push(`color=c=${ffmpegColour(tint.color, Math.min(1, tint.opacity))}:s=${CLIP_WIDTH}x${CLIP_HEIGHT}:r=${CLIP_FPS},format=rgba,${TO_BT709}[tint${i}]`);
    over.push({ label: `tint${i}`, at: `x=0:y=0${during(windows[i]!)}` });
  });
  layers.forEach((layer, i) => {
    parts.push(`[${text[i]!}:v]${TO_BT709}[txt${i}]`);
    over.push({ label: `txt${i}`, at: `x=0:y=0${during(layer)}` });
  });
  if (captions) {
    const { cues, rowHeight, top } = captions;
    parts.push(`[${sheet}:v]${TO_BT709},split=${cues.length}${cues.map((_, i) => `[cs${i}]`).join("")}`);
    cues.forEach((cue, i) => {
      parts.push(`[cs${i}]crop=${CLIP_WIDTH}:${rowHeight}:0:${i * rowHeight}[cap${i}]`);
      over.push({ label: `cap${i}`, at: `x=0:y=${top}${during(cue)}` });
    });
  }
  if (plan.progressBar) {
    // A colour source whose x grows from -w to 0 over the length.
    parts.push(`color=c=${ffmpegColour(plan.progressBar.color)}:s=${CLIP_WIDTH}x${PROGRESS_BAR_HEIGHT}:r=${CLIP_FPS},format=rgba,${TO_BT709}[bar]`);
    over.push({ label: "bar", at: `x=-w+w*t/${dur}:y=${plan.progressBar.position === "top" ? "0" : "H-h"}` });
  }
  // Each layer over the picture so far; the last one ends in [v].
  if (over.length === 0) parts.push(`[bg]${FINISH}`);
  over.forEach((layer, i) => {
    parts.push(`[${i === 0 ? "bg" : `l${i}`}][${layer.label}]overlay=${layer.at}${i === over.length - 1 ? `,${FINISH}` : `[l${i + 1}]`}`);
  });
  parts.push(soundFilter(plan, { track, voice }, durationMs));
  return ["-hide_banner", "-nostdin", "-y", ...inputs.flatMap((args) => [...PLAIN_FILES, ...args]), "-filter_complex", parts.join(";"), "-map", "[v]", "-map", "[a]", "-t", dur, ...ENCODE_ARGS, files.output];
}

// ---------------------------------------------------------------------------
// The output check

/** How much longer than asked a video may be: AAC frames add a few hundredths of a second. */
export const LENGTH_TOLERANCE_MS = 150;

function videoReport(output: ProbeOutput, file: Buffer): VideoReport {
  const streams = output.streams ?? [];
  const video = streams.find((s) => s.codec_type === "video");
  const audios = streams.filter((s) => s.codec_type === "audio");
  const audio = audios[0];
  const layout = readMp4Layout(file);
  return {
    codec: video?.codec_name ?? "none",
    profile: video?.profile ?? "unknown",
    pixFmt: video?.pix_fmt ?? "unknown",
    width: video?.width ?? 0,
    height: video?.height ?? 0,
    // The stream's own rate: the average drifts on a short video.
    fps: rate(video?.r_frame_rate) ?? rate(video?.avg_frame_rate) ?? 0,
    durationMs: millis(output.format?.duration ?? video?.duration),
    audio: audio ? { codec: audio.codec_name ?? "unknown", sampleRate: Number(audio.sample_rate ?? 0), channels: audio.channels ?? 0 } : null,
    audioStreams: audios.length,
    moovFirst: layout?.moovFirst ?? false,
    editList: layout?.editList ?? true,
    bytes: file.length,
  };
}

/** Why Instagram, TikTok or YouTube might refuse a composed video, or an empty list. */
export function composedProblems(report: VideoReport, durationMs: number): string[] {
  const problems: string[] = [];
  if (report.codec !== "h264") problems.push(`it is ${report.codec}, not H.264`);
  if (report.profile !== "High") problems.push(`its profile is ${report.profile}, not High`);
  if (report.pixFmt !== "yuv420p") problems.push(`its pixels are ${report.pixFmt}, not yuv420p`);
  if (report.width !== CLIP_WIDTH || report.height !== CLIP_HEIGHT) problems.push(`it is ${report.width} × ${report.height}, not ${CLIP_WIDTH} × ${CLIP_HEIGHT}`);
  if (Math.abs(report.fps - CLIP_FPS) > 0.01) problems.push(`it runs at ${report.fps} fps, not ${CLIP_FPS}`);
  if (report.durationMs < durationMs - 50 || report.durationMs > durationMs + LENGTH_TOLERANCE_MS) problems.push(`it is ${report.durationMs} ms long, not ${durationMs}`);
  if (report.audioStreams !== 1 || report.audio?.codec !== "aac" || report.audio.sampleRate !== 48_000) problems.push("it needs one AAC sound stream at 48 kHz");
  if (!report.moovFirst) problems.push("its moov atom isn't at the front");
  if (report.editList) problems.push("it has an edit list");
  return problems;
}

/** Composes a video and checks it: an MP4 that breaks a rule of composedProblems is never returned. */
export async function compose(input: ComposeInput, ffmpegPath: string): Promise<{ video: Buffer; report: VideoReport }> {
  const plan = composePlan(input);
  const durationMs = composeLength(plan);
  return withTempDir(async (dir) => {
    const write = async (name: string, file: Buffer) => {
      const target = path.join(dir, name);
      await writeFile(target, file);
      return target;
    };
    // ffmpeg's -loop reads a still by its extension.
    const still = async (name: string, file: Buffer) => write(`${name}.${(await sharp(file).metadata()).format === "png" ? "png" : "jpg"}`, file);
    const each = <T>(items: readonly T[], save: (item: T, i: number) => Promise<string>) => Promise.all(items.map(save));
    const files: ComposeFiles = {
      segments: await each(input.segments, (s, i) => (s.kind === "clip" ? write(`segment-${i}.mp4`, s.file) : still(`segment-${i}`, s.file))),
      below: await each(input.segments.flatMap((s) => s.split ?? []), (s, i) => write(`below-${i}.mp4`, s.file)),
      behind: await each(input.segments.flatMap((s) => s.key ?? []), (k, i) => (k.video ? write(`behind-${i}.mp4`, k.file) : still(`behind-${i}`, k.file))),
      layers: await each(input.layers, (l, i) => write(`layer-${i}.png`, l.png)),
      captions: input.captions ? await write("captions.png", input.captions.sheet) : null,
      track: input.track ? await write("track", input.track.file) : null,
      voice: input.voice ? await write("voice", input.voice) : null,
      output: path.join(dir, "video.mp4"),
    };
    const clips = [...files.segments, ...files.below, ...files.behind].filter((file) => file.endsWith(".mp4"));
    const probed = await Promise.all(clips.map((file) => probeJson(ffmpegPath, file)));
    files.untagged = clips.filter((_, i) => isUntagged(probed[i]!));
    // Ten seconds of encoding for each second of video, three minutes at least.
    const timeoutMs = Math.max(180_000, 10 * durationMs);
    const encode = await run(ffmpegPath, composeArgs(files, plan), timeoutMs, input.signal);
    if (encode.signal === "SIGKILL") throw new ComposeError(`ffmpeg took longer than ${Math.round(timeoutMs / 60_000)} minutes on this video.`, encode.stderrTail);
    if (encode.code !== 0) throw new ComposeError(`ffmpeg could not make this video: ${lastLine(encode.stderrTail)}`, encode.stderrTail);
    const video = await readFile(files.output);
    const report = videoReport(await probeJson(ffmpegPath, files.output), video);
    const problems = composedProblems(report, durationMs);
    if (problems.length > 0) throw new ComposeError(`The video failed its check: ${problems.join("; ")}.`);
    return { video, report };
  });
}
