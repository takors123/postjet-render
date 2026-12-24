// The MCP server: render_slides, render_video and list_styles over stdin and
// stdout. It reads and writes inside one folder only: POSTJET_RENDER_ROOT, or
// the folder it is started in.
import path from "node:path";

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import sharp from "sharp";
import { z } from "zod";

import { FileError, isInside } from "./files";
import { writeRender } from "./output";
import { FONTS } from "./rendering/font-registry";
import { STYLES } from "./rendering/styles";
import { SpecError } from "./spec";
import { CORNERS, QR_PLACES, SIZES_OF_CANVAS, TEXT_BACKGROUNDS, TEXT_POSITIONS, TEXT_SIZES, TEXT_STYLES } from "./types";
import { version } from "./version";

const NAME = z.string().regex(/^[\w-]{1,60}$/, "letters, digits, - and _ only").describe("The files' name, without a folder or an extension");

const SLIDES_HELP = `Renders slides (JPEG, 1080 × 1920 or 1080 × 1350) for TikTok, Instagram or a Story.
spec: { size?: "9:16" | "4:5", theme?: { primary?, accent?, font?: "sans" | "serif" }, language?, slides: [ {
  background: "#111111" | { image: "photo.jpg", focal?: {x, y}, blur?, tint?: { color, opacity } },
  text: "words" | [ { text, style?, size?, position?, align?, color?, … } ],
  layout?: "boxes" | "wall", stickers?: [ { emoji | image, x, y, width?, rotation? } ], qr?: { link, place? }
} ] }
Keep a slide under about 40 words. Call list_styles for the text styles.`;

const VIDEO_HELP = `Renders a video (MP4, 1080 × 1920, 30 fps, 3 minutes at most). Needs ffmpeg.
spec: { theme?, language?, segments: [
  { color, durationMs, text? } | { image, durationMs, fadeInMs?, text? } |
  { clip: "a.mp4", startMs?, durationMs?, text?, split?: { clip, line? }, greenScreen?: { behind, corner?, size? } }
], audio?: { track?, voice?, clipSound? }, captions?: { words: [ { text, start, end } ], position?: "top" | "middle" | "low" }, progressBar?: { position?, color? } }
Times of segments are milliseconds; caption words are in seconds, as speech-to-text tools give them.`;

export function createServer(rootFolder: string): McpServer {
  const root = path.resolve(rootFolder);
  const server = new McpServer({ name: "postjet-render", version });

  const render = async (spec: Record<string, unknown>, field: "slides" | "segments", output: string, name: string): Promise<CallToolResult> => {
    try {
      if (!(field in spec)) throw new SpecError([`the spec: it needs "${field}"`]);
      const folder = path.resolve(root, output);
      if (!isInside(root, folder)) throw new FileError(`${output} is outside ${root}.`);
      const { files, warnings, durationMs } = await writeRender(spec, folder, name, { baseDir: root, root });
      const lines = [...files.map((f) => path.relative(root, f)), ...(durationMs ? [`${(durationMs / 1000).toFixed(1)} s`] : []), ...warnings.map((w) => `Warning: ${w}`)];
      const content: CallToolResult["content"] = [{ type: "text", text: lines.join("\n") }];
      // Small copies, so the model sees what it made.
      for (const file of files.filter((f) => f.endsWith(".jpg")).slice(0, 4)) {
        content.push({ type: "image", mimeType: "image/jpeg", data: (await sharp(file).resize({ width: 360 }).jpeg({ quality: 75 }).toBuffer()).toString("base64") });
      }
      return { content };
    } catch (error) {
      return { isError: true, content: [{ type: "text", text: error instanceof Error ? error.message : String(error) }] };
    }
  };

  const input = {
    spec: z.record(z.string(), z.unknown()).describe("The JSON described above. File paths start at the server's folder."),
    output: z.string().default("out").describe("The folder the files go in, inside the server's folder"),
    name: NAME,
  };
  const writes = { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false };
  server.registerTool("render_slides", { title: "Render slides", description: SLIDES_HELP, inputSchema: { ...input, name: NAME.default("slides") }, annotations: writes }, ({ spec, output, name }) => render(spec, "slides", output, name));
  server.registerTool("render_video", { title: "Render a video", description: VIDEO_HELP, inputSchema: { ...input, name: NAME.default("video") }, annotations: writes }, ({ spec, output, name }) => render(spec, "segments", output, name));
  server.registerTool(
    "list_styles",
    { title: "List text styles", description: "The text styles, fonts, sizes and places a spec may use.", inputSchema: {}, annotations: { readOnlyHint: true, openWorldHint: false } },
    () => ({
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              styles: TEXT_STYLES.map((id) => ({ id, color: STYLES[id].color, background: STYLES[id].fill.kind, weight: STYLES[id].weight })),
              fonts: Object.values(FONTS).map(({ id, name }) => ({ id, name })),
              sizes: TEXT_SIZES,
              positions: TEXT_POSITIONS,
              backgrounds: TEXT_BACKGROUNDS,
              canvas: SIZES_OF_CANVAS,
              qrPlaces: QR_PLACES,
              greenScreenCorners: CORNERS,
            },
            null,
            1,
          ),
        },
      ],
    }),
  );
  return server;
}

/** Serves until the client closes stdin. Nothing but the protocol goes to stdout. */
export async function serve(): Promise<void> {
  await createServer(process.env.POSTJET_RENDER_ROOT ?? process.cwd()).connect(new StdioServerTransport());
}
