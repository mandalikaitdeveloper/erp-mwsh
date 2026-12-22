# L627 — Track worktrees fork at the contract SHA

Date: 2026-12-21 · Area: process · Source: review · Status: active
Keywords: hand-off, contract-sha, fork, worktree, team-mode, setup.ts, plan

## Symptom

The PLAN r2 reviewer found F1, F2, and F3 (medium). The plan made a later `ARC` commit (the test reset) the hand-off SHA. It also gave `setup.reset.test.ts` to `ARC` and set up the track worktrees before they existed.

## Cause

The plan needed the test reset before the `be` tests, so it moved the hand-off past the lock. `docs/team.md` fixes the hand-off SHA at the contract commit. Its first matching path row gives each `apps/api` test file except `setup.ts` to `BE`.

## Rule

Fork both track worktrees at the contract SHA; a later ARC commit reaches a track by a named merge.

## Guard

Plan note N9 of this change names the merge order. None yet in `feature-plan`; follow-up for the next lessons fold: a `plan-checks.md` line.

## Evidence

Review `docs/reviews/2026-12-21-qc-receive-quantity-difference-plan-r2.md` findings F1, F2, F3. `docs/team.md` → Path ownership and Hand-offs.
