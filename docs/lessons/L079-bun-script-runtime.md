# L079 — Check package script runtimes

Date: 2026-11-04 · Area: tooling · Source: execution · Status: active
Keywords: bun, shebang, runtime, prisma, build, vitest

## Symptom

The API declaration build failed with a WebAssembly externref error under an incompatible system Node runtime.
Forcing Bun resolved Prisma generation, but Vitest then failed while importing Zod and comparing FormData values.

## Cause

Bun's launcher did not override executable shebangs.
Vitest's execution behavior also differed when its worker processes ran under Bun.
The installed Vitest package declares supported Node versions in its engines field.

## Rule

Use a supported child runtime for each package script; Bun's launcher does not override executable shebangs.

## Guard

Record package-script runtime requirements in the plan environment before running verification.
Keep Bun as the package manager and script launcher.
Select an installed supported child runtime through the command environment when a tool requires it.
Do not apply --bun to every tool without checking compatibility.

## Evidence

`bun run --help` documents --bun as the runtime override for Node executable shebangs.
The layout baseline passed 167 tests with Bun launching Vitest under installed Node 22.19.0.
`docs/plans/2026-11-04-menu-search.md` records the failed setup and corrected environment.
