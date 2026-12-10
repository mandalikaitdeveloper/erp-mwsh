# L537 — Run one migration test file with bun test

Date: 2026-12-09 · Area: tooling · Source: execution · Status: active
Keywords: migration test, src/test/migration, path-ignore-patterns, test:migration, serial, single file, bun test

## Symptom

In T14, `bun run --cwd apps/api test src/test/migration/qc-sampling-standard.migration.test.ts` exited 1 and ran no test. The worker reported that the runner found no test file for a migration path.

## Cause

`test` and `test:serial` pass `--path-ignore-patterns '**/migration/**'` (`apps/api/package.json`, `scripts/test-parallel.ts:42`). `test:migration` runs the whole folder, so neither script runs one file.

## Rule

Run one migration test file with `NODE_ENV=test bun test --serial ./src/test/migration/<file>`; `test` ignores that folder.

## Guard

None yet. Follow-up: add the command to the run table of `.agents/skills/backend-testing/SKILL.md`, next to `bun run test:migration`.

## Evidence

`/tmp/qcss-be/t14-worker-done.txt` lines 11–12: the `test <path>` run exit 1 with no test, and the `bun test --serial ./src/test/migration/...` run exit 0 with 10 pass. Plan ledger row BE-continuation ran the file the same way.
