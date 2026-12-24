// Where the package's own files are, from the sources and from dist/ alike.
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

function findAssets(): string {
  let folder = path.dirname(fileURLToPath(import.meta.url));
  for (;;) {
    const assets = path.join(folder, "assets");
    if (existsSync(path.join(assets, "fonts")) && existsSync(path.join(assets, "emoji"))) return assets;
    const parent = path.dirname(folder);
    if (parent === folder) throw new Error("postjet-render: its assets folder is missing; install the package again.");
    folder = parent;
  }
}

let assets: string | undefined;

/** A file of the package's assets folder. */
export const assetPath = (...parts: string[]): string => path.join((assets ??= findAssets()), ...parts);
