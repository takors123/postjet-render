// Renders the examples into out/, and with `--demo` the README's GIF from them.
import { execFileSync } from "node:child_process";
import { readdirSync } from "node:fs";
import path from "node:path";

import { readSpec, writeRender } from "../src/output";

const names = readdirSync("examples").filter((f) => f.endsWith(".json")).map((f) => path.basename(f, ".json"));
for (const name of names) {
  const { files, warnings } = await writeRender(await readSpec(`examples/${name}.json`), "out", name, { baseDir: path.resolve("examples") });
  for (const warning of warnings) console.warn(`! ${name}: ${warning}`);
  console.log(files.join("\n"));
}

if (process.argv.includes("--demo")) {
  // The slideshow beside the two videos, on a loop.
  const size = "scale=240:-2:flags=lanczos,setsar=1,fps=12";
  execFileSync(
    process.env.FFMPEG_PATH ?? "ffmpeg",
    [
      "-v", "error", "-y", "-framerate", "1/1.75", "-i", "out/slideshow-%02d.jpg", "-i", "out/captions.mp4", "-i", "out/green-screen.mp4",
      "-filter_complex",
      `[0:v]${size}[a];[1:v]${size}[b];[2:v]${size}[c];[a][b][c]xstack=inputs=3:layout=0_0|w0+12_0|w0+w1+24_0:fill=white,trim=duration=7,split[x][y];[x]palettegen=max_colors=160:stats_mode=diff[p];[y][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle`,
      "docs/demo.gif",
    ],
    { stdio: "inherit" },
  );
  console.log("docs/demo.gif");
}
