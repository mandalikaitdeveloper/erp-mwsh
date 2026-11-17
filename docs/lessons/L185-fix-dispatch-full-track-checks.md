# L185 — A fix dispatch ran fewer checks than the track

Date: 2026-11-17 · Area: process · Source: verify · Status: active
Keywords: fix-dispatch, worker-spec, verify-greps, FA02, orchestrator, track-checks

## Symptom

The final verify of `branch-finish` §2 failed in `verify-greps`: `[6e] FA02 API calls only in *.service.ts` at `apps/web/src/features/auth/auth.bridge.ts:28`. The line came in with the whole-branch r1 fix of group A. It stayed through the r2 and r3 fixes and four CODE rounds.

## Cause

The orchestrator wrote the fix dispatches with a short check list: tests, typecheck, and `check:security`. It left out `verify-greps`, which the `worker-spec.md` track checks name for `fe`. The worker avoided a cross-feature service import (FS1) and called `apiFetch` in the bridge instead. No step that ran after the fix looked for FA02.

## Rule

Give every fix dispatch the full check set of its track, verify-greps included, not only the tests.

## Guard

None yet as a check. The FA02 fix dispatch carries the full fe check set. A line in `orchestrator/references/worker-spec.md` (Fix variant: run the track checks) needs its own `docs/` branch and a reviewer.

## Evidence

`/tmp/act-as/final-verify.txt` (branch-finish §2 on `285c1f9ba`, 2026-11-17). The fix is the fe commit "fix(web): FA02 end the act-as session through the auth service".
