# L069 — Run the API arch test alone

Date: 2026-11-03 · Area: tooling · Source: verify · Status: active
Keywords: N1, check:arch, timeout, arch, parallel, approved-suffix, full-suite

## Symptom

The full `bun run --cwd apps/api test` reported `(fail) N1: files in src/modules/** use an approved suffix [138879.33ms]`.
The worker run of `check:arch` failed the same way while other checks ran beside it.

## Cause

N1 scans every module file and is CPU heavy. The orchestrator ran `apps/web test:ui` at the same time as the full API
suite, and the worker ran checks in parallel. Under that load N1 passed its time limit. The code was correct:
`bun run --cwd apps/api check:arch` alone gave 23 pass, 0 fail.

## Rule

Never run another suite beside the full API test; arch N1 times out under parallel load.

## Guard

none yet. Follow-up: add "run alone, never beside another suite" to the full-test step of `backend-verify`.
The commit gate already uses `TURBO_CONCURRENCY=1` for the same reason.

## Evidence

Branch `bugfix/stock-import-wide-format`, 2026-11-03: `/tmp/stock-import-wide/api-full.log` (4388 pass, 1 fail N1);
the rerun of `check:arch` alone passed. Ledger row `verify | O7 baseline` in `docs/plans/2026-11-03-stock-import-template.md`.
