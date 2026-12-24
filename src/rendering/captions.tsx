// Word-timed captions as pixels: every caption state is one row of a sheet,
// the words on screen white with a black outline and the word being said in
// white on a dark box. The composer lays row i over the video during cue i,
// from one input, whatever the number of words.
import { Resvg } from "@resvg/resvg-js";
import satori from "satori";

import { type CaptionState, captionCues, type TimedWord } from "../domain/captions";
import { fontFile } from "./font-registry";
import { satoriFonts } from "./fonts";
import { CLIP_WIDTH, type ComposeCaptions } from "./composer";

const FONT = fontFile("tiktok_sans", 800);

/** The look of a caption row. */
export const CAPTION_LOOK = {
  fontSize: 66,
  rowHeight: 130,
  stroke: 7,
  box: "#111111",
  boxRadius: 16,
} as const;

function row(state: CaptionState, key: number) {
  return (
    <div key={key} style={{ display: "flex", width: CLIP_WIDTH, height: CAPTION_LOOK.rowHeight, alignItems: "center", justifyContent: "center", gap: 6 }}>
      {state.words.map((word, i) =>
        i === state.current ? (
          <div key={i} style={{ display: "flex", color: "#FFFFFF", backgroundColor: CAPTION_LOOK.box, borderRadius: CAPTION_LOOK.boxRadius, padding: "2px 18px 8px" }}>
            {word}
          </div>
        ) : (
          <div key={i} style={{ display: "flex", color: "#FFFFFF", padding: "2px 10px 8px", WebkitTextStrokeWidth: CAPTION_LOOK.stroke, WebkitTextStrokeColor: "#000000" }}>
            {word}
          </div>
        ),
      )}
    </div>
  );
}

/** The states as a transparent PNG 1080 px wide, one `rowHeight` row each, top to bottom. */
export async function renderCaptionSheet(states: readonly CaptionState[]): Promise<Buffer> {
  const height = states.length * CAPTION_LOOK.rowHeight;
  const svg = await satori(
    <div style={{ display: "flex", flexDirection: "column", width: CLIP_WIDTH, height, fontFamily: FONT.name, fontWeight: FONT.weight, fontSize: CAPTION_LOOK.fontSize, lineHeight: 1.1 }}>
      {states.map((state, i) => row(state, i))}
    </div>,
    { width: CLIP_WIDTH, height, fonts: satoriFonts([FONT.file]) },
  );
  // Glyphs are paths, so resvg needs no fonts; system fonts stay off (as the text layer).
  return Buffer.from(new Resvg(svg, { font: { loadSystemFonts: false }, fitTo: { mode: "original" } }).render().asPng());
}

/** Where a caption band may stand: the top of its row on the 1080 × 1920 canvas, clear of the platforms' own text. */
export const CAPTION_TOPS = { top: 240, middle: 1180, low: 1310 } as const;
export type CaptionPlace = keyof typeof CAPTION_TOPS;

/**
 * The captions of a video of `durationMs` from its timed words, ready for
 * the composer; null when nothing is said.
 */
export async function captionTrack(words: readonly TimedWord[], durationMs: number, top: number): Promise<ComposeCaptions | null> {
  const cues = captionCues(words, durationMs);
  if (cues.length === 0) return null;
  return {
    sheet: await renderCaptionSheet(cues),
    rowHeight: CAPTION_LOOK.rowHeight,
    top,
    cues: cues.map(({ startMs, endMs }) => ({ startMs, endMs })),
  };
}
