# L152 — Edit only after the baseline ends

Date: 2026-11-13 · Area: process · Source: verify · Status: active
Keywords: baseline, background, working-tree, edit, typecheck, feature-execute, L115

## Symptom

The `feature-execute` baseline ran in the background (`bun run --cwd apps/web typecheck` among others) while the T1 edits started. The web typecheck reported `planning-report.ts(29,7): error TS2741: Property 'recommendation_base' is missing`. That error came from the half-done T1 change, not from the base commit.

## Cause

The baseline reads the working tree, not a commit. An edit during the run mixes the change into the baseline. The baseline then cannot show that the base commit was green (`feature-execute` §2 step 3).

## Rule

Start the first task edit only after the baseline run has ended; a baseline reads the working tree.

## Guard

None yet. Read-only work (context load, reading code) may run beside the baseline; file edits wait for its exit lines.

## Evidence

Plan `docs/plans/2026-11-13-tester-recommendation-rounding.md` ledger row `verify` (baseline) and the T1 commit; log `/tmp/tester-rounding/baseline.log`.
