# L063 — Run no database test while the full API suite runs

Date: 2026-11-02 · Area: tooling · Source: agent · Status: active
Keywords: bun test, preload, resetDatabase, flushRedis, serial, full suite, test database, parallel

## Symptom

The full API suite ran in the background. The agent ran one new test file in the foreground.
The result of the full run could no longer be trusted, and the agent stopped and restarted it.

## Cause

`apps/api/bunfig.toml` preloads `src/test/preload.ts` for every `bun test` call. Its `beforeAll`
and `afterAll` run `resetDatabase()` and `flushRedis()` on the shared `_test` database and Redis
DB. A second test process wipes the rows of the first.

## Rule

While a full API suite runs, start no other `bun test` in `apps/api` except an `ARCH_ONLY=1` run.

## Guard

- Before a single-file `bun test` in `apps/api`, run `pgrep -fl "bun test"`. Wait when it shows a run.
- Fold target: `.agents/skills/backend-testing/SKILL.md` → serial runs.

## Evidence

Branch `feature/wo-single-approval`, 2026-11-02: background task `bztfb1hqa` stopped, rerun as `bze8zz0t7`.
