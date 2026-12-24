// The command and the MCP server, as someone uses them.
import { execFile } from "node:child_process";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createServer } from "../src/mcp-server";
import { SlidesSpec, VideoSpec } from "../src/index";

let dir: string;
beforeAll(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), "cli-test-"));
});
afterAll(() => rm(dir, { recursive: true, force: true }));

const cli = (...args: string[]) =>
  promisify(execFile)(process.execPath, ["--import", "tsx", "src/cli.ts", ...args]).then(
    ({ stdout, stderr }) => ({ code: 0, stdout, stderr }),
    (error: { code: number; stdout: string; stderr: string }) => error,
  );

describe("command", () => {
  it("writes the slides of a JSON file", async () => {
    await writeFile(path.join(dir, "post.json"), JSON.stringify({ slides: [{ text: "One" }, { text: "Two" }] }));
    const out = path.join(dir, "out");
    const { code, stdout } = await cli(path.join(dir, "post.json"), "--out", out);
    expect(code).toBe(0);
    expect(stdout.trim().split("\n")).toEqual([path.join(out, "post-01.jpg"), path.join(out, "post-02.jpg")]);
    expect(await sharp(path.join(out, "post-02.jpg")).metadata()).toMatchObject({ format: "jpeg", width: 1080, height: 1920 });
  });

  it("explains a mistake in one line, without a stack", async () => {
    await writeFile(path.join(dir, "bad.json"), "{ nope");
    for (const args of [[path.join(dir, "bad.json")], [path.join(dir, "missing.json")], ["--wat"]]) {
      const { code, stderr } = await cli(...args);
      expect(code).toBe(1);
      expect(stderr).not.toMatch(/\n\s+at /);
    }
  });
});

describe("examples", () => {
  it("are valid", async () => {
    const files = (await readdir("examples")).filter((f) => f.endsWith(".json"));
    expect(files.length).toBeGreaterThanOrEqual(3);
    for (const file of files) {
      const spec = JSON.parse(await readFile(path.join("examples", file), "utf8")) as object;
      expect(("slides" in spec ? SlidesSpec : VideoSpec).safeParse(spec).error, file).toBeUndefined();
    }
  });
});

describe("README", () => {
  it("shows JSON the package reads", async () => {
    const blocks = [...(await readFile("README.md", "utf8")).matchAll(/```json\n([\s\S]*?)```/g)].map((m) => JSON.parse(m[1]!) as object);
    const specs = blocks.filter((b) => "slides" in b || "segments" in b);
    expect(specs.length).toBe(2);
    for (const spec of specs) expect(("slides" in spec ? SlidesSpec : VideoSpec).safeParse(spec).error).toBeUndefined();
  });
});

describe("MCP server", () => {
  let client: Client;
  beforeAll(async () => {
    const [a, b] = InMemoryTransport.createLinkedPair();
    client = new Client({ name: "test", version: "0" });
    await Promise.all([createServer(dir).connect(a), client.connect(b)]);
  });
  afterAll(() => client.close());
  const call = async (name: string, args: Record<string, unknown>) => {
    const result = await client.callTool({ name, arguments: args });
    const content = result.content as Array<{ type: string; text?: string }>;
    return { isError: result.isError === true, text: content[0]?.text ?? "", kinds: content.map((c) => c.type) };
  };

  it("offers three tools", async () => {
    expect((await client.listTools()).tools.map((t) => t.name).sort()).toEqual(["list_styles", "render_slides", "render_video"]);
    expect((await call("list_styles", {})).text).toContain("bold_caps");
  });

  it("renders into its folder and shows a small copy", async () => {
    const result = await call("render_slides", { spec: { slides: [{ text: "From an agent" }] }, name: "agent" });
    expect(result).toEqual({ isError: false, text: path.join("out", "agent-01.jpg"), kinds: ["text", "image"] });
    expect(await readdir(path.join(dir, "out"))).toContain("agent-01.jpg");
  });

  it("neither writes nor reads outside its folder", async () => {
    expect(await call("render_slides", { spec: { slides: [{ text: "x" }] }, output: "../elsewhere" })).toMatchObject({ isError: true, text: expect.stringContaining("outside") });
    expect(await call("render_slides", { spec: { slides: [{ background: { image: "/etc/hostname" } }] } })).toMatchObject({ isError: true, text: expect.stringContaining("outside") });
    expect((await call("render_slides", { spec: { slides: [{ text: "x" }] }, name: "../x" })).isError).toBe(true);
  });

  it("gives a wrong spec back as an error to correct", async () => {
    expect(await call("render_slides", { spec: { slides: [{ txt: "x" }] } })).toMatchObject({ isError: true, text: expect.stringContaining("txt") });
  });
});
