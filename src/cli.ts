#!/usr/bin/env node
// npx postjet-render slides.json
import path from "node:path";
import { parseArgs } from "node:util";

import { FileError } from "./files";
import { readSpec, writeRender } from "./output";
import { ComposeError, FfmpegMissingError } from "./rendering/composer";
import { SpecError } from "./spec";
import { version } from "./version";

const HELP = `postjet-render ${version}
Turns a JSON file into slides (JPEG) or a video (MP4).

  postjet-render <file.json> [options]
  postjet-render mcp            start the MCP server on stdin and stdout

Options
  -o, --out <folder>    where the files go (default: out)
  -n, --name <name>     their name (default: the JSON file's)
      --safe-areas      draw the platforms' keep-clear areas on slides
      --ffmpeg <path>   the ffmpeg to use for a video (default: FFMPEG_PATH, then ffmpeg)
  -h, --help
  -v, --version

Paths inside the JSON start at the JSON file's folder.`;

async function main(): Promise<void> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      out: { type: "string", short: "o", default: "out" },
      name: { type: "string", short: "n" },
      "safe-areas": { type: "boolean", default: false },
      ffmpeg: { type: "string" },
      help: { type: "boolean", short: "h", default: false },
      version: { type: "boolean", short: "v", default: false },
    },
  });
  if (values.version) return console.log(version);
  const [input, ...rest] = positionals;
  if (values.help || !input) {
    console.log(HELP);
    if (!values.help) process.exitCode = 2;
    return;
  }
  if (rest.length > 0) throw new SpecError([`one file at a time: ${rest.join(" ")} is left over`]);
  if (input === "mcp") {
    const { serve } = await import("./mcp-server");
    return serve();
  }
  const name = path.basename(values.name ?? path.basename(input, path.extname(input)));
  const { files, warnings } = await writeRender(await readSpec(input), values.out, name, {
    baseDir: path.dirname(path.resolve(input)),
    debugSafeAreas: values["safe-areas"],
    ffmpegPath: values.ffmpeg,
  });
  for (const warning of warnings) console.warn(`! ${warning}`);
  for (const file of files) console.log(file);
}

main().catch((error: NodeJS.ErrnoException) => {
  // Something to put right in the command or the JSON: its message is enough.
  const expected = error instanceof SpecError || error instanceof FileError || error instanceof ComposeError || error instanceof FfmpegMissingError || error.code === "ENOENT" || error.code?.startsWith("ERR_PARSE_ARGS");
  console.error(expected ? error.message : error);
  process.exitCode = 1;
});
