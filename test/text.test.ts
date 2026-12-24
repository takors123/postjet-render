// Words: clean-up, line breaking, fit and layout, with the real fonts.
import { describe, expect, it } from "vitest";

import { boxBounds, checkFit, layoutSlide, measureText, textArea } from "../src/core";
import { FONTS } from "../src/rendering/font-registry";
import { bundledCode } from "../src/rendering/emoji";
import { normaliseSlideText, undrawnLetters } from "../src/rendering/normalise";
import type { CanvasSize, TextBox } from "../src/types";

const box = (over: Partial<TextBox> = {}): TextBox => ({ id: "a", text: "Hello there", style: "tiktok", size: "m", position: "middle", ...over });
const theme = { fontFamily: "sans" } as const;
const lay = (boxes: TextBox[], size: CanvasSize = "9:16", layout: "boxes" | "wall" = "boxes") => layoutSlide(boxes, size, theme, layout, "en");
const LONG = "This is a sentence that says quite a lot about very little. ".repeat(12);

describe("clean-up", () => {
  it("sets typographic quotes, and French ones in French", () => {
    expect(normaliseSlideText('It\'s "fine"', "en")).toBe("It’s “fine”");
    for (const language of ["fr", "fr-CA"]) expect(normaliseSlideText('"Oui" !', language)).toMatch(/^«\s?Oui\s?»\s?!$/u);
  });

  it("keeps bundled emoji and removes the rest", () => {
    expect(bundledCode("🔥")).toBe("1f525");
    expect(normaliseSlideText("Hot 🔥 stuff 🛸", "en")).toBe("Hot 🔥 stuff");
  });

  it("names the letters a font can't draw", () => {
    expect(undrawnLetters("Bonjour", ["Inter-Bold.ttf"])).toEqual([]);
    expect(undrawnLetters("مرحبا", ["Inter-Bold.ttf"]).length).toBeGreaterThan(0);
  });
});

describe("layout", () => {
  it.each(["9:16", "4:5"] as const)("keeps text in the safe area on %s", (size) => {
    const area = textArea(size);
    for (const position of ["top", "middle", "bottom"] as const) {
      const { blocks, warnings } = lay([box({ text: LONG, position })], size);
      const bounds = boxBounds(blocks).get("a")!;
      expect(bounds.y).toBeGreaterThanOrEqual(area.y - 1);
      expect(bounds.y + bounds.height).toBeLessThanOrEqual(area.y + area.height + 1);
      expect(warnings.every((w) => w.box === "a")).toBe(true);
    }
  });

  it("shrinks a long text, then cuts it and says so", () => {
    const short = lay([box()]).layout[0]!;
    const long = lay([box({ text: LONG })]).layout[0]!;
    expect(long.fontSize).toBeLessThan(short.fontSize);
    expect(checkFit([box({ text: LONG.repeat(6) })], "9:16", theme, "boxes", "en").overflow).toBe(true);
    expect(checkFit([box()], "9:16", theme, "boxes", "en").overflow).toBe(false);
  });

  it("never draws a line wider than its column", () => {
    for (const { id } of Object.values(FONTS)) {
      const { blocks } = lay([box({ text: LONG, font: id })]);
      for (const block of blocks) for (const line of block.lines) expect(measureText(line.segments.map((s) => s.text).join(""), block.file, block.fontSize, block.letterSpacing)).toBeLessThanOrEqual(textArea("9:16").width * 1.07);
    }
  });

  it("stacks boxes that share a position without overlap", () => {
    const { blocks } = lay([box({ id: "a", style: "white_bg" }), box({ id: "b", style: "white_bg" }), box({ id: "c", style: "white_bg" })]);
    const bounds = boxBounds(blocks);
    expect(bounds.get("a")!.y + bounds.get("a")!.height).toBeLessThanOrEqual(bounds.get("b")!.y);
    expect(bounds.get("b")!.y + bounds.get("b")!.height).toBeLessThanOrEqual(bounds.get("c")!.y);
  });

  it("fits a wall of text at a smaller size, with no line limit", () => {
    const { layout, warnings } = lay([box({ text: `A first line\n\n${LONG}` })], "9:16", "wall");
    expect(layout.flatMap((l) => l.lines).length).toBeGreaterThan(8);
    expect(warnings).toEqual([]);
  });
});
