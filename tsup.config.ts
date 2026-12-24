import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/index.ts", "src/core.ts", "src/cli.ts", "src/mcp.ts"],
  format: "esm",
  target: "node22",
  dts: { entry: ["src/index.ts", "src/core.ts"] },
  splitting: true,
  clean: true,
});
