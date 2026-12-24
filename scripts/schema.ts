// Writes the JSON Schemas editors use for completion and checks, from the
// package's own (src/spec.ts). `--check` fails when the files are out of date.
import { readFileSync, writeFileSync } from "node:fs";

import { z } from "zod";

import { FileSpec, SlidesSpec, VideoSpec, WordSpec } from "../src/spec";

const schemaOf = (schema: z.ZodType, title: string) => ({
  ...z.toJSONSchema(schema, {
    io: "input",
    unrepresentable: "any",
    override: ({ zodSchema, jsonSchema }) => {
      if ((zodSchema as unknown) === FileSpec) Object.assign(jsonSchema, { anyOf: undefined, type: "string", minLength: 1, description: "A path from this file's folder, or a base64 data: URI." });
      if ((zodSchema as unknown) === WordSpec)
        Object.assign(jsonSchema, {
          type: "object",
          description: "A word and when it is said, in seconds.",
          properties: { text: { type: "string" }, word: { type: "string" }, start: { type: "number", minimum: 0 }, end: { type: "number", minimum: 0 } },
          required: ["start", "end"],
        });
    },
  }),
  title,
});

let stale = false;
for (const [file, schema] of [
  ["schema/slides.schema.json", schemaOf(SlidesSpec, "postjet-render slides")],
  ["schema/video.schema.json", schemaOf(VideoSpec, "postjet-render video")],
] as const) {
  const text = `${JSON.stringify(schema, null, 2)}\n`;
  if (!process.argv.includes("--check")) writeFileSync(file, text);
  else if (readFileSync(file, "utf8") !== text) {
    console.error(`${file} is out of date: run pnpm schema`);
    stale = true;
  }
}
if (stale) process.exitCode = 1;
