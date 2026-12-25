// renderVideo with the real ffmpeg, checked with ffprobe and on its frames.
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import sharp from "sharp";
import { describe, expect, it } from "vitest";

import { compose, composeArgs, composePlan, energyStartMs, keyColour, keySimilarity } from "../src/core";
import { ComposeError, FfmpegMissingError, renderVideo, SpecError } from "../src/index";
import { ffprobePathFor, probeSound, videoFrame } from "../src/rendering/composer";
import { readSound } from "../src/files";

const FFMPEG = process.env.FFMPEG_PATH ?? "ffmpeg";
const baseDir = path.resolve("examples/media");
const options = { baseDir };
async function at(mp4: Buffer, ms: number, x: number, y: number) {
  const { data } = await sharp(await videoFrame(mp4, ms, FFMPEG)).removeAlpha().extract({ left: x, top: y, width: 1, height: 1 }).raw().toBuffer({ resolveWithObject: true });
  return [...data];
}
const near = (actual: number[], wanted: number[], by = 14) => actual.forEach((v, i) => expect(Math.abs(v - wanted[i]!), `${actual} is not ${wanted}`).toBeLessThanOrEqual(by));

/** A second of #F2541B whose colours are in `matrix`, and whose file says `tag`. */
async function orangeClip(matrix: string, tag: string) {
  const dir = await mkdtemp(path.join(os.tmpdir(), "postjet-render-test-"));
  try {
    const file = path.join(dir, "orange.mp4");
    const tags = `setparams=colorspace=${tag}:color_primaries=${tag}:color_trc=${tag}`;
    execFileSync(FFMPEG, ["-v", "error", "-f", "lavfi", "-i", `color=c=0xF2541B:s=540x960:r=30:d=1,format=gbrp,scale=out_color_matrix=${matrix}:out_range=tv,format=yuv420p,${tags}`, "-c:v", "libx264", "-crf", "10", file]);
    return new Uint8Array(await readFile(file));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

describe("renderVideo", () => {
  it("joins colours, pictures and clips into one MP4 the platforms take", async () => {
    const { mp4, durationMs, report, warnings } = await renderVideo(
      { segments: [{ color: "#FF0000", durationMs: 500 }, { image: "sunrise.jpg", durationMs: 700 }, { clip: "glow.mp4", startMs: 1000, durationMs: 800, text: "Hi" }] },
      options,
    );
    expect(durationMs).toBe(2000);
    expect(warnings).toEqual([]);
    expect(report).toMatchObject({ codec: "h264", profile: "High", pixFmt: "yuv420p", width: 1080, height: 1920, fps: 30, audioStreams: 1, moovFirst: true, editList: false });
    near(await at(mp4, 200, 540, 960), [255, 0, 0]);
    near(await at(mp4, 800, 730, 830), [255, 233, 184]);
  });

  it("keys a green screen over a picture, and keeps the person", async () => {
    const { mp4 } = await renderVideo({ segments: [{ clip: "robot-green.mp4", durationMs: 600, greenScreen: { behind: "sunrise.jpg" } }] }, options);
    near(await at(mp4, 300, 730, 420), await at((await renderVideo({ segments: [{ image: "sunrise.jpg", durationMs: 600 }] }, options)).mp4, 300, 730, 420));
    // No green is left anywhere.
    const { data } = await sharp(await videoFrame(mp4, 300, FFMPEG)).removeAlpha().resize(108).raw().toBuffer({ resolveWithObject: true });
    let green = 0;
    for (let i = 0; i < data.length; i += 3) if (data[i + 1]! > 120 && data[i + 1]! > data[i]! * 1.6 && data[i + 1]! > data[i + 2]! * 1.6) green += 1;
    expect(green).toBe(0);
  });

  it("keeps a grey picture grey", async () => {
    const grey = await sharp({ create: { width: 1080, height: 1920, channels: 3, background: "#808080" } }).png().toBuffer();
    const { mp4 } = await renderVideo({ segments: [{ image: new Uint8Array(grey), durationMs: 400 }] }, options);
    near(await at(mp4, 200, 540, 960), [128, 128, 128], 1);
  });

  it.each([
    ["says BT.709", "bt709", "bt709"],
    ["says nothing", "bt709", "unknown"],
    ["says BT.601", "smpte170m", "smpte170m"],
  ])("keeps the colours of a clip that %s, under words and beside a picture", async (_, matrix, tag) => {
    const clip = await orangeClip(matrix, tag);
    const { mp4 } = await renderVideo({ segments: [{ color: "#808080", durationMs: 400 }, { clip, durationMs: 400, text: [{ text: "Hi", position: "bottom" }] }] }, options);
    near(await at(mp4, 600, 540, 300), [242, 84, 27], 5);
  });

  it("splits the screen, and shows each word while it is said", async () => {
    const spec = { segments: [{ clip: "robot-green.mp4", durationMs: 1500, split: { clip: "glow.mp4", line: 0.5 } }] };
    const plain = await renderVideo(spec, options);
    near(await at(plain.mp4, 300, 40, 40), [0, 177, 64], 20);
    const captioned = await renderVideo({ ...spec, captions: { position: "low", words: [{ word: "Hello", start: 0.5, end: 1 }] as never } }, options);
    const band = async (mp4: Buffer, ms: number) => Math.max(...(await sharp(await videoFrame(mp4, ms, FFMPEG)).extract({ left: 340, top: 1310, width: 400, height: 150 }).greyscale().raw().toBuffer()));
    expect(await band(captioned.mp4, 200)).toBeLessThan(200);
    expect(await band(captioned.mp4, 700)).toBeGreaterThan(230);
  });

  it("starts the music where it gets loud, and fades it out", async () => {
    const music = await probeSound(await readSound("beat.m4a", options), FFMPEG);
    expect(music.startMs).toBeGreaterThanOrEqual(2000);
    expect(music.startMs).toBeLessThanOrEqual(3000);
    const { report } = await renderVideo({ segments: [{ color: "#000000", durationMs: 1200 }], audio: { track: "beat.m4a", voice: "beat.m4a" } }, options);
    expect(report.audio).toEqual({ codec: "aac", sampleRate: 48_000, channels: 2 });
  });

  it("says plainly what is wrong", async () => {
    const color = { color: "#000000", durationMs: 1000 };
    await expect(renderVideo({ segments: [{ durationMs: 1000 }] } as never)).rejects.toThrow(SpecError);
    await expect(renderVideo({ segments: Array.from({ length: 4 }, () => ({ color: "#000000", durationMs: 60_000 })) })).rejects.toThrow(/at most 3 minutes/);
    await expect(renderVideo({ segments: [{ clip: "glow.mp4", startMs: 60_000 }] }, options)).rejects.toThrow(/starts after its end/);
    await expect(renderVideo({ segments: [{ clip: "glow.mp4", greenScreen: { behind: "sunrise.jpg" } }] }, options)).rejects.toThrow(/green screen/);
    await expect(renderVideo({ segments: [{ clip: "glow.mp4" }], audio: { clipSound: true } }, options)).rejects.toThrow(/clip with sound/);
    await expect(renderVideo({ segments: [color] }, { ffmpegPath: "/no/such/ffmpeg" })).rejects.toThrow(FfmpegMissingError);
  });

  it("stops when it is aborted", async () => {
    await expect(renderVideo({ segments: [{ color: "#000000", durationMs: 20_000 }] }, { signal: AbortSignal.timeout(300) })).rejects.toThrow(/abort/i);
  });
});

describe("composer", () => {
  const segment = { kind: "still" as const, file: Buffer.alloc(0), startMs: 0, lengthMs: 1000 };

  it("puts nothing unchecked in the filter graph", () => {
    const files = { segments: ["a.png"], below: [], behind: [], layers: [], captions: null, track: null, voice: null, output: "o.mp4" };
    const evil = "#000000;movie=/etc/passwd";
    expect(() => composeArgs(files, composePlan({ segments: [{ ...segment, tint: { color: evil, opacity: 0.5 } }], layers: [] }))).toThrow(ComposeError);
    expect(() => composeArgs(files, composePlan({ segments: [segment], layers: [], progressBar: { position: "top", color: evil } }))).toThrow(ComposeError);
    expect(() => composePlan({ segments: [{ ...segment, kind: "clip", key: { file: Buffer.alloc(0), color: evil } }], layers: [] })).toThrow(ComposeError);
  });

  it("refuses a playlist dressed as a clip", async () => {
    // An ID3 tag, then an HLS playlist: ffmpeg skips the tag and would follow the list.
    const list = Buffer.concat([Buffer.from("ID3\x04\x00\x00\x00\x00\x00\x00", "latin1"), Buffer.from("#EXTM3U\n#EXT-X-TARGETDURATION:1\n#EXTINF:1,\n/etc/hostname\n#EXT-X-ENDLIST\n")]);
    await expect(compose({ segments: [{ ...segment, kind: "clip", file: list }], layers: [] }, FFMPEG)).rejects.toThrow(ComposeError);
    expect(() => execFileSync(ffprobePathFor(FFMPEG), ["-v", "error", "-protocol_whitelist", "file", "-format_whitelist", "mov", "-i", "examples/media/sunrise.jpg"], { stdio: "pipe" })).toThrow(/whitelist/i);
  });

  it("reads a backdrop's own green, and nothing on another picture", () => {
    const frame = (r: number, g: number, b: number) => new Uint8Array(Array.from({ length: 64 * 64 }, () => [r, g, b]).flat());
    expect(keyColour(frame(0, 177, 64), 64, 64, 3)).toBe("#00b140");
    expect(keyColour(frame(180, 170, 160), 64, 64, 3)).toBeNull();
    expect(keySimilarity("#00b140")).toBeGreaterThan(keySimilarity("#4a7a55"));
  });

  it("finds where a quiet intro ends", () => {
    expect(energyStartMs([...Array.from({ length: 8 }, () => -40), ...Array.from({ length: 20 }, () => -12)])).toBe(4000);
    expect(energyStartMs(Array.from({ length: 20 }, () => -12))).toBe(0);
  });
});
