// The bundled fonts, read from the package's assets/fonts. Importing this
// module makes them the default font book.
import { readFileSync } from "node:fs";

import { assetPath } from "../paths";
import { fontFileInfo, type FontWeight } from "./font-registry";
import { createFontBook, setDefaultFontBook } from "./measure";

export type SatoriFont = { name: string; data: Buffer; weight: FontWeight; style: "normal" };

const bytes = new Map<string, Buffer>();

/** One bundled font file, read once and kept in memory. */
export function fontBytes(file: string): Buffer {
  if (!fontFileInfo(file)) throw new Error(`${file} isn't a bundled font`);
  let data = bytes.get(file);
  if (!data) {
    data = readFileSync(assetPath("fonts", file));
    bytes.set(file, data);
  }
  return data;
}

setDefaultFontBook(
  createFontBook((file) => {
    const data = fontBytes(file);
    return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
  }),
);

/** The fonts Satori needs for these files, in the shape it wants. The same Buffers each time, so Satori's cache holds. */
export function satoriFonts(files: Iterable<string>): SatoriFont[] {
  return [...new Set(files)].sort().map((file) => {
    const info = fontFileInfo(file)!;
    return { name: info.name, data: fontBytes(file), weight: info.weight, style: "normal" };
  });
}
