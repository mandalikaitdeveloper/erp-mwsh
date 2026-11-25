#!/usr/bin/env bun
/**
 * `bun run --cwd apps/api bench:large -- --size 1000000` — manual large-data benchmark (ADR 0014).
 * No CI job and no `bun test` run starts it (BR12). The guard runs first; nothing that opens a
 * connection is imported before it passes.
 */
import { guardFromEnvironment } from "./guard.js";

try {
    await guardFromEnvironment();
} catch (error) {
    console.error(`Benchmark refused: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
}
