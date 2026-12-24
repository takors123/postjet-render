// The JSON the package reads, checked before anything is drawn. Unknown fields
// are refused, so a typo is an error and not a silent default.
import { z } from "zod";

import { MAX_VIDEO_MS } from "./rendering/composer";
import { CAPTION_TOPS, type CaptionPlace } from "./rendering/captions";
import { CORNER_SIZE, CORNERS, FONT_IDS, QR_PLACES, QR_SIZE, SIZES_OF_CANVAS, TEXT_ALIGNS, TEXT_BACKGROUNDS, TEXT_CASES, TEXT_POSITIONS, TEXT_SIZES, TEXT_STYLES } from "./types";

const colour = z.string().regex(/^#[0-9a-fA-F]{6}$/, "a colour is #rrggbb");
const fraction = z.number().min(0).max(1);
const ms = z.number().int().min(0).max(MAX_VIDEO_MS);
/** A path (from the JSON's folder), a `data:` URI, or, in code, the bytes themselves. */
export const FileSpec = z.union([z.string().min(1), z.instanceof(Uint8Array)]);

const Point = z.strictObject({ x: fraction, y: fraction });
const TintSpec = z.strictObject({ color: colour.default("#000000"), opacity: z.number().min(0).max(0.9) });

export const TextSpec = z.strictObject({
  /** `*a phrase*` takes the theme's accent colour in the `hook` style. A blank line starts a new paragraph. */
  text: z.string().max(5_000),
  style: z.enum(TEXT_STYLES).default("tiktok"),
  size: z.enum(TEXT_SIZES).default("m"),
  position: z.enum(TEXT_POSITIONS).default("middle"),
  align: z.enum(TEXT_ALIGNS).default("center"),
  font: z.enum(FONT_IDS).optional(),
  weight: z.number().int().min(100).max(900).optional(),
  fontSize: z.number().min(16).max(300).optional(),
  width: z.number().min(0.1).max(1.2).optional(),
  color: colour.optional(),
  background: z.enum(TEXT_BACKGROUNDS).optional(),
  backgroundColor: colour.optional(),
  backgroundOpacity: fraction.optional(),
  opacity: fraction.optional(),
  strokeColor: colour.optional(),
  strokeWidth: z.number().min(0).max(40).optional(),
  lineHeight: z.number().min(0.7).max(3).optional(),
  letterSpacing: z.number().min(-10).max(60).optional(),
  rotation: z.number().min(-180).max(180).optional(),
  skewX: z.number().min(-45).max(45).optional(),
  skewY: z.number().min(-45).max(45).optional(),
  textCase: z.enum(TEXT_CASES).optional(),
  header: z.string().max(60).optional(),
  gapAbove: z.number().min(0).max(400).optional(),
  badge: z.string().min(1).max(3).optional(),
  x: fraction.optional(),
  y: fraction.optional(),
});

const StickerSpec = z
  .strictObject({ emoji: z.string().min(1).max(40).optional(), image: FileSpec.optional(), x: fraction, y: fraction, width: z.number().min(0.02).max(1).default(0.2), rotation: z.number().min(-180).max(180).default(0) })
  .refine((s) => (s.emoji === undefined) !== (s.image === undefined), "a sticker is an emoji or an image");

const QrSpec = z.strictObject({ link: z.url({ protocol: /^https?$/ }).max(500), size: z.number().min(QR_SIZE.min).max(QR_SIZE.max).default(QR_SIZE.default), place: z.enum(QR_PLACES).default("bottom") });

/** What is written over a slide or a part of a video. */
const words = {
  text: z.union([z.string(), z.array(TextSpec).max(12)]).default([]),
  /** `wall`: one long text, its lines close together, shrunk until it fits. */
  layout: z.enum(["boxes", "wall"]).default("boxes"),
  stickers: z.array(StickerSpec).max(20).default([]),
  qr: QrSpec.optional(),
};
const look = { focal: Point.optional(), blur: z.number().min(0).max(40).default(0), tint: TintSpec.optional() };

const common = {
  theme: z
    .strictObject({ primary: colour.optional(), accent: colour.optional(), font: z.enum(["sans", "serif"]).default("sans") })
    .default({ font: "sans" }),
  language: z.string().regex(/^[a-zA-Z]{2,3}(-[a-zA-Z0-9]+)*$/, "a language is a tag such as en or fr-CA").default("en"),
};

export const SlidesSpec = z.strictObject({
  $schema: z.string().optional(),
  size: z.enum(SIZES_OF_CANVAS).default("9:16"),
  ...common,
  slides: z
    .array(z.strictObject({ background: z.union([colour, z.strictObject({ color: colour }), z.strictObject({ image: FileSpec, ...look })]).default("#111111"), ...words }))
    .min(1)
    .max(50),
});
export type SlidesSpec = z.infer<typeof SlidesSpec>;
/** What you write: every field with a default may be left out. */
export type SlidesInput = z.input<typeof SlidesSpec>;

const timing = { durationMs: ms.min(100), ...words };
const SegmentSpec = z.union(
  [
    z.strictObject({ color: colour, ...timing }),
    z.strictObject({ image: FileSpec, ...look, /** Fades in from black. */ fadeInMs: ms.optional(), ...timing }),
    z.strictObject({
      clip: FileSpec,
      /** Where in the clip it starts. */
      startMs: ms.default(0),
      ...look,
      fadeInMs: ms.optional(),
      /** A second clip under this one, the line between them at `line` of the height. */
      split: z.strictObject({ clip: FileSpec, startMs: ms.default(0), line: z.number().min(0.1).max(0.9).default(0.5) }).optional(),
      /** This clip's green backdrop goes, over a picture or a clip. `corner`: the person stands there, `size` of the width. */
      greenScreen: z
        .strictObject({ behind: FileSpec, color: colour.optional(), corner: z.enum(CORNERS).optional(), size: z.number().min(CORNER_SIZE.min).max(CORNER_SIZE.max).default(CORNER_SIZE.default) })
        .optional(),
      ...timing,
      /** Left out: the clip's own length, from `startMs`. */
      durationMs: ms.min(100).optional(),
    }),
  ],
  { error: "a part of a video has one of: clip, image or color, with a durationMs (a clip may leave it out)" },
);

/** A word and when it is said, in seconds: what speech-to-text tools give (`word` is read as `text`). */
export const WordSpec = z.preprocess(
  (value) => (value && typeof value === "object" && "word" in value && !("text" in value) ? { text: value.word, start: (value as { start?: unknown }).start, end: (value as { end?: unknown }).end } : value),
  z.object({ text: z.string().max(200), start: z.number().min(0), end: z.number().min(0) }),
);

export const VideoSpec = z.strictObject({
  $schema: z.string().optional(),
  ...common,
  segments: z.array(SegmentSpec).min(1).max(40),
  audio: z
    .strictObject({
      /** Music, MP3, M4A or WAV: from where its energy starts, faded out at the end, quieter under a voice. */
      track: FileSpec.optional(),
      /** Where the music starts, in place of its measured energy start. */
      trackStartMs: ms.optional(),
      voice: FileSpec.optional(),
      /** The first clip's own sound, under the whole video. */
      clipSound: z.boolean().default(false),
    })
    .default({ clipSound: false }),
  captions: z.strictObject({ words: z.array(WordSpec).min(1).max(3_000), position: z.enum(Object.keys(CAPTION_TOPS) as [CaptionPlace, ...CaptionPlace[]]).default("low") }).optional(),
  progressBar: z.strictObject({ position: z.enum(["top", "bottom"]).default("bottom"), color: colour.optional() }).optional(),
});
export type VideoSpec = z.infer<typeof VideoSpec>;
export type VideoInput = z.input<typeof VideoSpec>;

/** The JSON isn't what the package reads: every problem, with where it is. */
export class SpecError extends Error {
  constructor(readonly problems: string[]) {
    super(problems.length === 1 ? problems[0]! : `${problems.length} problems:\n${problems.map((p) => `- ${p}`).join("\n")}`);
    this.name = "SpecError";
  }
}

export function parseSpec<T extends z.ZodType>(schema: T, value: unknown): z.infer<T> {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  throw new SpecError(result.error.issues.slice(0, 20).map((issue) => `${issue.path.map((p, i) => (typeof p === "number" ? `[${p}]` : i ? `.${String(p)}` : String(p))).join("") || "the file"}: ${issue.message}`));
}
