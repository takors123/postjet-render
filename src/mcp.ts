#!/usr/bin/env node
import { serve } from "./mcp-server";

serve().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
