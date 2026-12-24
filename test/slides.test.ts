// renderSlides, on real pixels.
import jsQR from "jsqr";
import sharp from "sharp";
import { describe, expect, it } from "vitest";

import { renderSlides, SpecError } from "../src/index";
import { TEXT_STYLES } from "../src/types";

const picture = (color: string, width = 400, height = 300) => sharp({ create: { width, height, channels: 3, background: color } }).png().toBuffer();
async function pixel(jpeg: Buffer, x: number, y: number) {
  const { data } = await sharp(jpeg).extract({ left: x, top: y, width: 1, height: 1 }).raw().toBuffer({ resolveWithObject: true });
  return [...data];
}
const near = (actual: number[], wanted: number[]) => actual.forEach((v, i) => expect(Math.abs(v - wanted[i]!)).toBeLessThanOrEqual(4));
/** How much of a picture isn't its corner's colour. */
async function ink(jpeg: Buffer) {
  const { data, info } = await sharp(jpeg).greyscale().raw().toBuffer({ resolveWithObject: true });
  return data.filter((v) => Math.abs(v - data[0]!) > 24).length / (info.width * info.height);
}

describe("renderSlides", () => {
  it("makes one JPEG per slide at the size asked", async () => {
    const tall = await renderSlides({ slides: [{ text: "One" }, { text: "Two" }] });
    const feed = await renderSlides({ size: "4:5", slides: [{ text: "One" }] });
    expect(tall.map((s) => [s.width, s.height])).toEqual([[1080, 1920], [1080, 1920]]);
    expect(await sharp(feed[0]!.jpeg).metadata()).toMatchObject({ format: "jpeg", width: 1080, height: 1350, space: "srgb" });
    expect(tall[0]!.warnings).toEqual([]);
  });

  it("gives the same bytes for the same JSON", async () => {
    const spec = { slides: [{ background: "#334455", text: "Same 🔥 every time" }] };
    const [a, b] = [await renderSlides(spec), await renderSlides(spec)];
    expect(a[0]!.jpeg.equals(b[0]!.jpeg)).toBe(true);
  });

  it.each(TEXT_STYLES)("draws the %s style", async (style) => {
    const [slide] = await renderSlides({ slides: [{ background: "#5588AA", text: [{ text: "A few words here", style }] }] });
    expect(await ink(slide!.jpeg)).toBeGreaterThan(0.001);
    expect(slide!.warnings).toEqual([]);
  });

  it("covers the canvas with a picture, and tints it", async () => {
    const [plain, tinted] = await renderSlides({
      slides: [{ background: { image: await picture("#C83C28") } }, { background: { image: await picture("#C83C28"), tint: { color: "#000000", opacity: 0.5 } } }],
    });
    for (const [x, y] of [[2, 2], [540, 960], [1077, 1917]] as const) near(await pixel(plain!.jpeg, x, y), [200, 60, 40]);
    near(await pixel(tinted!.jpeg, 540, 960), [100, 30, 20]);
  });

  it("puts a sticker where it is asked, and an unknown emoji in a warning", async () => {
    const [slide] = await renderSlides({
      slides: [{ background: "#000000", stickers: [{ image: await picture("#00FF00", 100, 100), x: 0.25, y: 0.5, width: 0.2 }, { emoji: "🛸", x: 0.5, y: 0.2 }] }],
    });
    near(await pixel(slide!.jpeg, 270, 960), [0, 255, 0]);
    near(await pixel(slide!.jpeg, 540, 960), [0, 0, 0]);
    expect(slide!.warnings).toEqual(["The emoji 🛸 isn't bundled, so it is left out."]);
  });

  it.each(["9:16", "4:5"] as const)("draws a QR code a phone reads on %s", async (size) => {
    const link = "https://example.com/a/long/enough/path?with=a&few=words";
    for (const place of ["top_left", "center", "bottom_right"] as const) {
      const [slide] = await renderSlides({ size, slides: [{ background: "#1B3B36", qr: { link, place, size: 0.3 } }] });
      const { data, info } = await sharp(slide!.jpeg).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      expect(jsQR(new Uint8ClampedArray(data), info.width, info.height)?.data).toBe(link);
    }
  });

  it("warns when a text is cut and when a letter has no glyph", async () => {
    const [cut, arabic] = await renderSlides({ slides: [{ text: "Far too many words for one slide. ".repeat(80) }, { text: "Hello مرحبا" }] });
    expect(cut!.warnings.length).toBeGreaterThan(0);
    expect(arabic!.warnings.join(" ")).toMatch(/left out/);
  });

  it("refuses a JSON it doesn't understand, and says where", async () => {
    const bad = { slides: [{ background: "red", text: [{ text: "a", styel: "hook" }] }], sise: "9:16" };
    const error = await renderSlides(bad as never).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(SpecError);
    expect((error as Error).message).toContain("slides[0]");
    expect((error as Error).message).toContain("sise");
    await expect(renderSlides({ slides: [] })).rejects.toThrow(SpecError);
  });
});
