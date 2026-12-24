// What a spec may read: no network, no file outside the root, no playlist.
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { FileError, readClip, readImage, readRef, readSound } from "../src/files";

let dir: string;
let png: Buffer;
beforeAll(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), "files-test-"));
  png = await sharp({ create: { width: 4, height: 4, channels: 3, background: "#123456" } }).png().toBuffer();
  await mkdir(path.join(dir, "root"));
  await writeFile(path.join(dir, "secret.png"), png);
  await writeFile(path.join(dir, "root", "in.png"), png);
  await symlink(path.join(dir, "secret.png"), path.join(dir, "root", "link.png"));
});
afterAll(() => rm(dir, { recursive: true, force: true }));

describe("files", () => {
  it("reads a path from its folder, a data: URI and bytes", async () => {
    expect(await readImage("in.png", { baseDir: path.join(dir, "root") })).toEqual(png);
    expect(await readImage(`data:image/png;base64,${png.toString("base64")}`)).toEqual(png);
    expect(await readImage(new Uint8Array(png))).toEqual(png);
  });

  it.each(["https://example.com/a.png", "http://127.0.0.1/a.png", "ftp://example.com/a.png"])("never opens %s", async (url) => {
    await expect(readRef(url)).rejects.toThrow(/web address/);
  });

  it("stays inside its root, through .. and symbolic links alike", async () => {
    const options = { baseDir: path.join(dir, "root"), root: path.join(dir, "root") };
    expect(await readImage("in.png", options)).toEqual(png);
    for (const ref of ["../secret.png", "link.png", path.join(dir, "secret.png"), `file://${dir}/secret.png`, "../missing.png"]) await expect(readImage(ref, options)).rejects.toThrow(/outside/);
  });

  it("refuses files of another kind, whatever their name", async () => {
    const text = (content: string) => new Uint8Array(Buffer.from(content.padEnd(64)));
    await expect(readImage(text('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>'))).rejects.toThrow(FileError);
    for (const list of ["#EXTM3U\n#EXTINF:1,\n/etc/passwd", "ffconcat version 1.0\nfile /etc/passwd"]) {
      await expect(readClip(text(list))).rejects.toThrow(FileError);
      await expect(readSound(text(list))).rejects.toThrow(FileError);
    }
    await expect(readImage("no-such-file.png")).rejects.toThrow(/isn't there/);
  });
});
