# L024 — Build the API declarations in a fresh worktree

Date: 2026-10-22 · Area: tooling · Source: verify · Status: active
Keywords: typecheck, worktree, dist, rpc, baseline

## Symptom

The web typecheck in a new worktree showed about 30 errors in `../api/src` (unused locals, `verbatimModuleSyntax`). They were reported as a "baseline" of `main` all day; in the main checkout the same commit had 0 errors.

## Cause

`apps/web` reads the API route types from `@erp/api/client` → `apps/api/dist/rpc.d.ts`. `dist/` is gitignored, so a fresh worktree has none and `tsc` checks the API sources under the web rules. Missing web packages added more false errors.

## Rule

Run the API build in a new worktree before the web typecheck; missing dist gives false errors.

## Guard

`orchestrator` O5 step 6 and `references/transports.md` §2 → "Web typecheck needs the API declarations": run `bun install`, `prisma generate`, then `bun run --cwd apps/api build` before any web typecheck.

## Evidence

`chore/pipeline-review-heap-heartbeat` commit `96123f21`; web heap typecheck went from 30 errors to 0 after the API build.
