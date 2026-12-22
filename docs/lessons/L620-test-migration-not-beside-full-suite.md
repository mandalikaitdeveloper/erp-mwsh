# L620 — test:migration beside the full suites fails on hook timeouts

Date: 2026-12-22 · Area: tooling · Source: verify · Status: active
Keywords: test:migration, parallel, timeout, hook, load, contention, verify

## Symptom

With `backend-verify`, the web gate with `test:ui`, and `test:migration` running at the same time, `test:migration` gave 1138 pass, 11 fail (hook timeouts at 5000 ms, then FK and unique errors from skipped cleanups). The API suite had 3 timeouts (100 s report cap, 4 s parallel replay) and `test:ui` had 1 (`AC15` row not found).

## Cause

Host load, not code: the failing files are outside the branch. Alone, `test:migration` gave 1195 pass, 0 fail, and the API suite with the web gate beside it gave 0 fail. A timed-out hook skips its cleanup, so later files of the serial migration run fail on leftover rows.

## Rule

Run test:migration after the API suite, never at the same time; rerun a hook timeout alone.

## Guard

None yet. Candidate line for `backend-verify` → `migration-test`: start it after the `test` step ends.

## Evidence

`/tmp/item-s12f/test-migration.log` (11 fail) and `test-migration2.log` (0 fail) on head `1280a7018`; plan ledger row `verify O7`.
