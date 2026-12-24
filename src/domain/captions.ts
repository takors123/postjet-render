// Word-by-word captions: timed words grouped into short chunks, the chunk on
// screen while it is spoken and the word being said highlighted.

/** One spoken word and when it is said, in seconds from the start of the audio. */
export type TimedWord = { text: string; startS: number; endS: number };

/** A chunk's words as shown, and which one is being said: one row of the caption sheet. */
export type CaptionState = { words: string[]; current: number };

/** The most states one video's captions hold: one row each of the composer's sheet. */
export const CAPTION_MAX_STATES = 120;

/** One state on screen from `startMs` to `endMs` of the video. */
export type CaptionCue = CaptionState & { startMs: number; endMs: number };

export const CAPTION_CHUNK = {
  /** Words shown together. */
  maxWords: 3,
  /** Characters of a chunk with its spaces: one line at the caption's size. */
  maxChars: 20,
  /** A pause this long between two words starts a new chunk. */
  pauseMs: 600,
  /** The last word of a chunk stays this long after it is said, when the next waits. */
  holdMs: 400,
} as const;

/** Under one frame at 30 fps a state never shows: it is left out. */
const MIN_CUE_MS = 34;

/** A word as shown: as spoken, without the comma or full stop after it ("?" and "!" stay); "" for punctuation alone. */
export const shownWord = (text: string) => (/[\p{L}\p{N}]/u.test(text) ? text.trim().replace(/[.,;:…]+$/u, "") : "");

const endsClause = (text: string) => /[.!?;:…]["»”)]*$/u.test(text.trim());

/**
 * The words in chunks of at most 3 words and 20 characters; a new chunk after
 * a full stop, a question or a pause. Indices into `words`.
 */
export function captionChunks(words: readonly TimedWord[]): number[][] {
  const chunks: number[][] = [];
  let chunk: number[] = [];
  let chars = 0;
  words.forEach((word, i) => {
    const text = shownWord(word.text);
    const previous = words[i - 1];
    const breaks =
      chunk.length > 0 &&
      (chunk.length >= CAPTION_CHUNK.maxWords ||
        chars + 1 + text.length > CAPTION_CHUNK.maxChars ||
        (previous !== undefined && (endsClause(previous.text) || (word.startS - previous.endS) * 1000 >= CAPTION_CHUNK.pauseMs)));
    if (breaks) {
      chunks.push(chunk);
      chunk = [];
      chars = 0;
    }
    chars += (chunk.length > 0 ? 1 : 0) + text.length;
    chunk.push(i);
  });
  if (chunk.length > 0) chunks.push(chunk);
  return chunks;
}

const ms = (s: number) => Math.round(s * 1000);

/**
 * Every state of the captions over a video of `durationMs`: each word's chunk
 * from the word's start, with that word current, until the next word starts
 * (a chunk's last word: until the next chunk starts, at most `holdMs` after
 * it is said). Times only grow; nothing passes the end; a state shorter than
 * a frame is left out. Punctuation alone is skipped. When a word at a time
 * would take more than CAPTION_MAX_STATES states, each chunk is one state with no word highlighted, and
 * the captions stop at CAPTION_MAX_STATES chunks.
 */
export function captionCues(spoken: readonly TimedWord[], durationMs: number): CaptionCue[] {
  const words = spoken.filter((word) => shownWord(word.text) !== "");
  const chunks = captionChunks(words);
  const byWord = wordCues(words, chunks, durationMs);
  return byWord.length <= CAPTION_MAX_STATES ? byWord : chunkCues(words, chunks, durationMs).slice(0, CAPTION_MAX_STATES);
}

/** One state per chunk, from its first word's start to the next chunk's (its last word held at most `holdMs`). */
function chunkCues(words: readonly TimedWord[], chunks: readonly number[][], durationMs: number): CaptionCue[] {
  const cues: CaptionCue[] = [];
  let floor = 0;
  chunks.forEach((chunk, c) => {
    const first = words[chunk[0]!]!;
    const last = words[chunk[chunk.length - 1]!]!;
    const next = chunks[c + 1] ? words[chunks[c + 1]![0]!] : undefined;
    const startMs = Math.max(floor, ms(first.startS));
    const held = ms(Math.max(last.endS, last.startS)) + CAPTION_CHUNK.holdMs;
    const endMs = Math.min(durationMs, next === undefined ? held : Math.min(ms(next.startS), held));
    if (endMs - startMs < MIN_CUE_MS) return;
    cues.push({ words: chunk.map((i) => shownWord(words[i]!.text)), current: -1, startMs, endMs });
    floor = endMs;
  });
  return cues;
}

function wordCues(words: readonly TimedWord[], chunks: readonly number[][], durationMs: number): CaptionCue[] {
  const cues: CaptionCue[] = [];
  let floor = 0;
  for (const chunk of chunks) {
    const shown = chunk.map((i) => shownWord(words[i]!.text));
    chunk.forEach((i, current) => {
      const word = words[i]!;
      const next = words[i + 1];
      const last = current === chunk.length - 1;
      const startMs = Math.max(floor, ms(word.startS));
      const held = ms(Math.max(word.endS, word.startS)) + CAPTION_CHUNK.holdMs;
      const endMs = Math.min(durationMs, next === undefined ? held : last ? Math.min(ms(next.startS), held) : ms(next.startS));
      if (endMs - startMs < MIN_CUE_MS) return;
      cues.push({ words: shown, current, startMs, endMs });
      floor = endMs;
    });
  }
  return cues;
}

/** The state on screen at `atMs`, or null between chunks and after the last. */
export function cueAt(cues: readonly CaptionCue[], atMs: number): CaptionCue | null {
  return cues.find((cue) => cue.startMs <= atMs && atMs < cue.endMs) ?? null;
}
