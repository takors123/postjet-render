// Renders the examples into out/.
import { readdirSync } from "node:fs";
import path from "node:path";

import { readSpec, writeRender } from "../src/output";

const names = readdirSync("examples").filter((f) => f.endsWith(".json")).map((f) => path.basename(f, ".json"));
for (const name of names) {
  const { files, warnings } = await writeRender(await readSpec(`examples/${name}.json`), "out", name, { baseDir: path.resolve("examples") });
  for (const warning of warnings) console.warn(`! ${name}: ${warning}`);
  console.log(files.join("\n"));
}
