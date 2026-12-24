// What an MP4's boxes say (ISO/IEC 14496-12): whether it starts playing before
// it is all downloaded, and whether a player must apply an edit list.

type Box = { type: string; start: number; end: number; body: number };

function boxes(data: Buffer, from: number, to: number): Box[] {
  const out: Box[] = [];
  let at = from;
  while (at + 8 <= to) {
    let size = data.readUInt32BE(at);
    const type = data.toString("latin1", at + 4, at + 8);
    let header = 8;
    if (size === 1) {
      if (at + 16 > to) break;
      size = Number(data.readBigUInt64BE(at + 8));
      header = 16;
    } else if (size === 0) {
      size = to - at;
    }
    if (size < header || at + size > to) break;
    out.push({ type, start: at, end: at + size, body: at + header });
    at += size;
  }
  return out;
}

const child = (data: Buffer, box: Box, type: string) => boxes(data, box.body, box.end).find((b) => b.type === type);

/** The moov box before the media data, and no edit list in any track. Null when the file isn't a readable MP4. */
export function readMp4Layout(data: Buffer): { moovFirst: boolean; editList: boolean } | null {
  try {
    const top = boxes(data, 0, data.length);
    const moov = top.findIndex((b) => b.type === "moov");
    if (moov === -1) return null;
    const mdat = top.findIndex((b) => b.type === "mdat");
    const traks = boxes(data, top[moov]!.body, top[moov]!.end).filter((b) => b.type === "trak");
    const editList = traks.some((trak) => {
      const edts = child(data, trak, "edts");
      return !!edts && !!child(data, edts, "elst");
    });
    return { moovFirst: mdat === -1 || moov < mdat, editList };
  } catch {
    return null;
  }
}
