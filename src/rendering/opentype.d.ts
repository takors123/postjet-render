// opentype.js 2.0.0 ships no type declarations. Only what src/rendering uses,
// from its ESM build (measure.ts says why).
declare module "opentype.js/dist/opentype.mjs" {
  export interface Glyph {
    index: number;
    advanceWidth: number;
    unicode?: number;
  }
  export interface GlyphSet {
    length: number;
    get(index: number): Glyph;
  }
  export interface Position {
    getKerningTables(): unknown;
    getKerningValue(tables: unknown, leftIndex: number, rightIndex: number): number;
  }
  export interface Font {
    unitsPerEm: number;
    ascender: number;
    descender: number;
    glyphs: GlyphSet;
    position: Position;
    charToGlyphIndex(character: string): number;
  }
  export function parse(buffer: ArrayBuffer): Font;
}
