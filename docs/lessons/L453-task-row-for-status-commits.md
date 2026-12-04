# L453 — A task row for each status commit

Date: 2026-12-04 · Area: process · Source: review · Status: active
Keywords: plan, approval commit, PRD, contract-locked, built, hand-off SHA, track merge, ledger, team mode

## Symptom

The PLAN reviewer found F16 (medium). The plan had no row for the approval commit. It wrote the PRD status `contract-locked` in a hand-off row without files. It named no commit for the track merges and the status `built`.

## Cause

The author treated these commits as side effects of other rows. `feature-plan` steps 9 and 10 and `docs/team.md` → Hand-offs bind each status to one commit. A row without `Files` cannot show the writer.

## Rule

Give the approval commit, each PRD status write, and each track merge a task row with its files.

## Guard

None yet. Follow-up for the next lessons fold: add the line to `.agents/skills/feature-plan/SKILL.md`. A skill edit needs its own `docs/` branch and review (flow §2.0).

## Evidence

Review `docs/reviews/2026-12-04-qc-sampling-standard-plan-r1.md` finding F16. The fix is tasks T34, T6, and T35 of the plan.

2026-12-04, PLAN review r2: findings F5, F6, and F9. The fork SHA is the contract commit (`orchestrator` O5); a later `ARC` commit reaches the worktrees by a fast-forward. The PRD file is outside every track row, and its `Next` changes at the first track merge. The QA sign-off is in the report commit that the final review reads.

2026-12-04, PLAN review r3: findings F2 and F12. A status write at the first track hand-off needs its own task and its own ARC PR. Without them it waits for the last track. A SHA record in the plan is a metadata commit with its own row.

2026-12-04, PLAN review r4: finding F3. The last track hand-off needs its own ARC PR too. The records start only after that merge.
