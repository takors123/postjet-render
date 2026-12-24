import { defineConfig } from "vitest/config";

// Real renders and real ffmpeg runs: seconds, not milliseconds.
export default defineConfig({ test: { include: ["test/**/*.test.ts"], testTimeout: 60_000 } });
