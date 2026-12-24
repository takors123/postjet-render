// The building blocks of postjet-render/core.
import sharp from "sharp";
import { describe, expect, it } from "vitest";

import { answerBox, bandBottom, type BoardFrame, boxBounds, CANVAS, captionBox, fadeArea, framedImage, layoutSlide, placeBox, questionBox, renderBoardFrame, revealFrame, svgOpen, svgRect } from "../src/core";

const theme = { fontFamily: "sans" } as const;
const picture = (color: string) => sharp({ create: { width: 300, height: 200, channels: 3, background: color } }).png().toBuffer();
async function pixel(image: Buffer, x: number, y: number) {
  return [...(await sharp(image).extract({ left: x, top: y, width: 1, height: 1 }).raw().toBuffer())];
}
const near = (actual: number[], wanted: number[]) => actual.forEach((v, i) => expect(Math.abs(v - wanted[i]!)).toBeLessThanOrEqual(5));

describe("core", () => {
  it("draws a board of several pictures, its rounded corners and its words", async () => {
    const frame: BoardFrame = {
      svg: `${svgOpen}${svgRect({ x: 0, y: 0, width: 1080, height: 1920 }, "#FFFFFF")}</svg>`,
      pictures: [{ slide: 0, rect: { x: 40, y: 400, width: 480, height: 600 } }, { slide: 1, rect: { x: 560, y: 400, width: 480, height: 600 } }],
      boxes: [placeBox({ id: "t", text: "Pick one", style: "black_text", size: "l", position: "top" }, { x: 540, y: 250 }, 800)],
      radius: 60,
    };
    const images = [await picture("#C83C28"), await picture("#2850C8")];
    const { jpeg, warnings } = await renderBoardFrame(frame, (i) => ({ image: images[i]! }), { language: "en", theme });
    near(await pixel(jpeg, 280, 700), [200, 60, 40]);
    near(await pixel(jpeg, 800, 700), [40, 80, 200]);
    near(await pixel(jpeg, 42, 402), [255, 255, 255]);
    expect(warnings).toEqual([]);
  });

  it("keeps a question on screen while its answer comes", () => {
    const parts = [{ text: [questionBox("q", "How do you start?")] }, { text: [answerBox("a", "Badly. Then again the next day.")] }];
    expect(revealFrame(parts, 0).map((b) => b.id)).toEqual(["q"]);
    const both = layoutSlide(revealFrame(parts, 1), "9:16", theme, "boxes", "en");
    const bounds = boxBounds(both.blocks);
    expect(both.warnings).toEqual([]);
    expect(bounds.get("q")!.y + bounds.get("q")!.height).toBeLessThan(bounds.get("a")!.y);
  });

  it("puts a fade-in's picture right under its caption", async () => {
    const { blocks } = layoutSlide([captionBox("c", "Wait for it")], "9:16", theme, "boxes", "en");
    const area = fadeArea(CANVAS["9:16"], bandBottom(boxBounds(blocks).values()));
    const framed = await framedImage(await picture("#C83C28"), {}, area, CANVAS["9:16"]);
    near(await pixel(framed, 540, area.y + 10), [200, 60, 40]);
    near(await pixel(framed, 540, area.y + area.height + 10), [0, 0, 0]);
  });
});
