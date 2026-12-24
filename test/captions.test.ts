import sharp from "sharp";
import { describe, expect, it } from "vitest";

import { CAPTION_LOOK, captionTrack } from "../src/core";
import { captionCues, type TimedWord } from "../src/index";

const said = (text: string, step = 0.4): TimedWord[] => text.split(" ").map((word, i) => ({ text: word, startS: i * step, endS: i * step + step * 0.9 }));

describe("captions", () => {
  it("lights each word up while it is said, three words at a time", () => {
    const cues = captionCues(said("one two three four"), 10_000);
    expect(cues.map((c) => [c.words.join(" "), c.words[c.current]])).toEqual([
      ["one two three", "one"],
      ["one two three", "two"],
      ["one two three", "three"],
      ["four", "four"],
    ]);
    expect(cues[1]).toMatchObject({ startMs: 400, endMs: 800 });
  });

  it("starts a new line after a sentence, and drops its full stop", () => {
    expect(captionCues(said("Stop. Now go"), 10_000).map((c) => c.words.join(" "))).toEqual(["Stop", "Now go", "Now go"]);
  });

  it("only moves forward, and never past the end of the video", () => {
    const cues = captionCues(said("word ".repeat(80).trim(), 0.31), 12_000);
    cues.forEach((cue, i) => {
      expect(cue.endMs).toBeGreaterThan(cue.startMs);
      expect(cue.endMs).toBeLessThanOrEqual(12_000);
      if (i > 0) expect(cue.startMs).toBeGreaterThanOrEqual(cues[i - 1]!.endMs);
    });
  });

  it("holds a long speech in 120 states at most", () => {
    expect(captionCues(said("word ".repeat(300).trim(), 0.3), 180_000).length).toBeLessThanOrEqual(120);
  });

  it("draws one row for each state", async () => {
    const track = await captionTrack(said("one two three four"), 10_000, 1180);
    const { width, height } = await sharp(track!.sheet).metadata();
    expect([width, height]).toEqual([1080, 4 * CAPTION_LOOK.rowHeight]);
    expect(await captionTrack([], 10_000, 1180)).toBeNull();
  });
});
