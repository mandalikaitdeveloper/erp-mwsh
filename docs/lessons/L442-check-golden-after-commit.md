# L442 — check:golden reads the committed fixture

Date: 2026-12-04 · Area: tooling · Source: review · Status: active
Keywords: golden, check:golden, T13, HEAD, fixture, label, golden-fixture-approved, plan

## Symptom

The PLAN reviewer found F18 (medium). The plan ran `bun run check:golden` in the Verification of the task that writes the fixture, before its commit. The script would not see the new file.

## Cause

`scripts/check-golden-fixtures.ts:100-140` reads each fixture with `git show <rev>:<path>`. The author assumed that it reads the working tree. The plan also named no PR for the CI label.

## Rule

Run check:golden after the commit of the fixture; it reads the committed files, not the working tree.

## Guard

None yet. Follow-up for the next lessons fold: add the line to `.agents/skills/feature-plan/SKILL.md`. A skill edit needs its own `docs/` branch and review (flow §2.0).

## Evidence

Review `docs/reviews/2026-12-04-qc-sampling-standard-plan-r1.md` finding F18. The fix is plan note N8 and the Verification of T10.
