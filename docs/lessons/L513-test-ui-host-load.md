# L513 — Run test:ui with two workers and report the load

Date: 2026-12-09 · Area: frontend · Source: verify · Status: active
Keywords: test:ui, vitest, maxWorkers, timeout, host load, parallel, rerun, flaky

## Symptom

Web `test:ui` runs timed out at host load 15–25, 12–84, and 16–23 with about 56 MB of free memory. The timed-out files passed alone or in a later run.

## Cause

Two tracks ran their gates and suites on one host at the same time. Locally `apps/web/vitest.config.ts` sets no worker limit (`maxWorkers` is 2 only on CI), so each run starts one jsdom worker per CPU. Under that load, UI cases pass their timeout without a defect.

## Rule

Run web test:ui with --maxWorkers=2, report the host load, and rerun only a pure timeout once.

## Guard

None yet in `frontend-verify`. FE-fix-r2 to FE-fix-r4 ran `test:ui --maxWorkers=2` and reported the load. Follow-up: add the rule to the `frontend-verify` test step.

## Evidence

Plan `docs/plans/2026-12-09-qc-sampling-standard-simplify.md`, ledger rows FE continuation (load 15–25, run 3 green), FE-fix-r1 (load 12–84, the file alone 65 pass), and FE-fix-r2 (load 16–23, about 56 MB free).
