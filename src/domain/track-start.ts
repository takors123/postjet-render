// Where a track's energy starts, so a 10-second video never plays a quiet intro.

/** The length of one measured window, in ms: ffmpeg's astats over 4000 samples at 8 kHz. */
export const LEVEL_WINDOW_MS = 500;
/** A track whose energy comes this early starts at 0: nothing worth cutting. */
const EARLY_MS = 1_500;
/** How many windows are averaged: 2 s, so one drum hit doesn't count as the energy. */
const SPAN = 4;
/** How close to the track's loud parts (its 80th percentile) the energy must come, in dB. */
const WITHIN_DB = 3;

/**
 * The first moment, in ms, where two seconds of the track are about as loud as its loud parts.
 * `levels` are RMS levels in dB, one per LEVEL_WINDOW_MS; silence may be -Infinity or NaN.
 */
export function energyStartMs(levels: readonly number[]): number {
  const db = levels.map((l) => (Number.isFinite(l) ? l : -120));
  if (db.length < SPAN * 2) return 0;
  const sorted = [...db].sort((a, b) => a - b);
  const loud = sorted[Math.floor(sorted.length * 0.8)]!;
  for (let i = 0; i + SPAN <= db.length; i++) {
    const mean = db.slice(i, i + SPAN).reduce((a, b) => a + b, 0) / SPAN;
    if (mean >= loud - WITHIN_DB) {
      const at = i * LEVEL_WINDOW_MS;
      return at < EARLY_MS ? 0 : at;
    }
  }
  return 0;
}

/** Where a video's sound starts in its track: the energy start, moved earlier when the track would end before the video does. */
export function trackStartMs(startMs: number, trackMs: number, videoMs: number): number {
  return Math.max(0, Math.min(startMs, trackMs - videoMs));
}
