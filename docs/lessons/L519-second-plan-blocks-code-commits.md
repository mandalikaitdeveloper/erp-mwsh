# L519 — A second plan on the branch blocks code commits until it is approved

Date: 2026-12-09 · Area: process · Source: verify · Status: active
Keywords: check:plan-gate, escalation, second-plan, plan-mini, merge-fix, branch-finish

## Symptom

`bun run check:plan-gate` failed on `e838ab4 test(api): drop the forecast fields of the bulk FG slug fixture after the S8 merge`.
The commit changed a test file after the Full plan `2026-12-08-stock-module-refactor.md` had a Discovery section, but before its start bundle.

## Cause

The branch escalated from a Bug plan mini (approved) to a second, Full plan on the same branch. The orchestrator treated the merge fixture fix as slice 1 work.
The gate needs every plan file of the branch approved, so the unapproved Full plan blocked the commit.

## Rule

After a branch gets a second unapproved plan, commit no work file until it is approved; check:plan-gate reads every plan.

## Guard

`check:plan-gate` itself, run before the start bundle on an escalated branch. The fix moved the commit after the approval on the unpushed branch (ADR 0018 → Limit).

## Evidence

Rewritten commit `e2a098e5b` (was `e838ab43f`); the SHA map row in the plan ledger of `docs/plans/2026-12-08-stock-module-refactor.md`.
