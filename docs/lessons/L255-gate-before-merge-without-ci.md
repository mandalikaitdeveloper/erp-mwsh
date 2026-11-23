# L255 — Gate locally while CI is off

Date: 2026-11-23 · Area: process · Source: verify · Status: active
Keywords: CI, tsc, TS6133, gate, merge, main, baseline, billing

## Symptom

`bunx tsc --noEmit` in `apps/web` on `main` (`5aa776b0c`) failed with four `TS6133` errors in `apps/api`: `approval.service.ts:3`, `incoming.service.ts:9` and `:46`, and `decision.service.ts:1`. No change on the bugfix branch caused them.

## Cause

CI has not run since the billing block, so PRs merged to `main` without the typecheck gate. Unused imports from several feature branches stayed undetected.

## Rule

While CI does not run, run the full tsc gate locally before merging to main.

## Guard

none yet. The full gate in `AGENTS.md` → Definition of done must run locally before a merge while CI is off. Fold target: `branch-finish` §2 or `POLICY.md` → Manual merge rule.

## Evidence

Fix `219cc99b5` (`chore(api): drop unused declarations flagged by tsc`); typecheck output recorded in `docs/plans/2026-11-23-po-list-infinite-autoload.md`.
