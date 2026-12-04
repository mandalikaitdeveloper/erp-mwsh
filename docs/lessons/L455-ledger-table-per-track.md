# L455 — One ledger table per track

Date: 2026-12-04 · Area: process · Source: review · Status: active
Keywords: ledger, merge conflict, track PR, worktree, append, plan, team mode, N14

## Symptom

The PLAN reviewer found F8 (medium). Both track branches would append their ledger rows to the end of one table. The second track merge would then conflict in the plan file.

## Cause

The plan promised ledger rows on each track branch, as flow §7 asks. It did not check where two branches write in one file.

## Rule

When two track branches carry ledger rows, give each track its own ledger table in the plan.

## Guard

None yet. Follow-up for the next lessons fold: add the line to `.agents/skills/feature-plan/templates/plan.md`. A skill edit needs its own `docs/` branch and review (flow §2.0). The template gets one ledger table per track.

## Evidence

Review `docs/reviews/2026-12-04-qc-sampling-standard-plan-r2.md` finding F8. The fix is plan note N14 and the three tables under `## Ledger`.
