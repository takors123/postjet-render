// The files a spec names, read and checked: a path or a `data:` URI becomes
// bytes, and only bytes of a kind we expect go any further. The network is
// never used: a web address is refused.
import { readFile, realpath, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import sharp from "sharp";

export type FileRef = string | Uint8Array;
export type FileOptions = {
  /** Where relative paths start. The working directory unless set. */
  baseDir?: string;
  /** Files outside this folder are refused, symbolic links followed. Set it when the spec comes from someone else. */
  root?: string;
};

/** A file that can't be used, and which. */
export class FileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FileError";
  }
}

const MAX_BYTES = 500 * 1024 * 1024;
const MAX_PIXELS = 100_000_000;
const IMAGE_FORMATS = new Set(["jpeg", "png", "webp", "gif", "avif", "heif", "tiff"]);

const shown = (ref: FileRef) => (typeof ref === "string" ? (ref.startsWith("data:") ? "a data: URI" : ref) : "the bytes given");

/** Whether `target` is `root` or inside it. */
export function isInside(root: string, target: string): boolean {
  const relative = path.relative(root, target);
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}

export async function readRef(ref: FileRef, options: FileOptions = {}): Promise<Buffer> {
  if (typeof ref !== "string") return Buffer.from(ref.buffer, ref.byteOffset, ref.byteLength);
  if (ref.startsWith("data:")) {
    const match = /^data:[^,]*;base64,(.*)$/s.exec(ref);
    if (!match) throw new FileError("A data: URI must be base64.");
    return Buffer.from(match[1]!, "base64");
  }
  if (/^[a-z][a-z0-9+.-]+:\/\//i.test(ref) && !ref.startsWith("file://")) throw new FileError(`${ref} is a web address: download the file first, and give its path.`);
  const target = path.resolve(options.baseDir ?? process.cwd(), ref.startsWith("file://") ? fileURLToPath(ref) : ref);
  const real = await realpath(target).catch(() => null);
  if (options.root && !isInside(await realpath(options.root), real ?? target)) throw new FileError(`${ref} is outside ${options.root}.`);
  const info = real ? await stat(real) : null;
  if (!real || !info?.isFile()) throw new FileError(`${ref} isn't there (looked for ${target}).`);
  if (info.size > MAX_BYTES) throw new FileError(`${ref} is over 500 MB.`);
  return readFile(real);
}

/** A picture's bytes. An SVG is refused: it can name other files. */
export async function readImage(ref: FileRef, options?: FileOptions): Promise<Buffer> {
  const bytes = await readRef(ref, options);
  const meta = await sharp(bytes, { limitInputPixels: MAX_PIXELS }).metadata().catch(() => null);
  if (!meta?.format || !IMAGE_FORMATS.has(meta.format)) throw new FileError(`${shown(ref)} isn't a picture we read: use a JPEG, PNG, WebP, GIF or AVIF.`);
  if ((meta.width ?? 0) * (meta.height ?? 0) > MAX_PIXELS) throw new FileError(`${shown(ref)} is over 100 megapixels.`);
  return bytes;
}

const starts = (bytes: Buffer, at: number, text: string) => bytes.toString("latin1", at, at + text.length) === text;
/** MP4, MOV and M4A; WebM and Matroska. */
const isVideo = (b: Buffer) => starts(b, 4, "ftyp") || starts(b, 4, "moov") || starts(b, 4, "wide") || starts(b, 4, "mdat") || b.readUInt32BE(0) === 0x1a45dfa3;
/** MP3 with or without its tag, AAC, WAV, FLAC, Ogg; and the sound of any video above. */
const isSound = (b: Buffer) => starts(b, 0, "ID3") || (b[0] === 0xff && (b[1]! & 0xe0) === 0xe0) || (starts(b, 0, "RIFF") && starts(b, 8, "WAVE")) || starts(b, 0, "fLaC") || starts(b, 0, "OggS") || isVideo(b);

// ffmpeg picks a reader by a file's content, and some of them (playlists, concat
// lists) open other files and addresses: only plain media reaches it.
async function readMedia(ref: FileRef, options: FileOptions | undefined, fits: (b: Buffer) => boolean, message: string): Promise<Buffer> {
  const bytes = await readRef(ref, options);
  if (bytes.length < 16 || !fits(bytes)) throw new FileError(`${shown(ref)} ${message}`);
  return bytes;
}
export const readClip = (ref: FileRef, options?: FileOptions) => readMedia(ref, options, isVideo, "isn't a video we read: use an MP4, MOV or WebM.");
export const readSound = (ref: FileRef, options?: FileOptions) => readMedia(ref, options, isSound, "isn't a sound we read: use an MP3, M4A, WAV, FLAC or Ogg.");

/** A picture, or a video when it isn't one. */
export async function readPictureOrClip(ref: FileRef, options?: FileOptions): Promise<{ file: Buffer; video: boolean }> {
  const bytes = await readRef(ref, options);
  if (bytes.length >= 16 && isVideo(bytes) && !(await sharp(bytes).metadata().catch(() => null))) return { file: bytes, video: true };
  return { file: await readImage(bytes), video: false };
}
