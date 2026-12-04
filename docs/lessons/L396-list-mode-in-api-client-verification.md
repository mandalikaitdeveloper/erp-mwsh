# L396 — Copy the list loading mode row into the api-client task

Date: 2026-12-01 · Area: process · Source: execution · Status: active
Keywords: staleTime, maxPages, page-size, list-loading-mode, api-client, queries, plan

## Symptom

The fe-2 worker of the unit conversion plan stopped before T15. The T14 infinite list query had no `staleTime`. It inherited 15 minutes from `apps/web/src/lib/query.ts:15`, while `ui.md` sets 30 s.

## Cause

The T14 Verification of the plan named page size 20 and `maxPages` 10 but not the `staleTime` of the same `ui.md` row. The worker and the orchestrator checked only the values the task named.

## Rule

Copy each ui.md list loading mode value, staleTime included, into the api-client task Verification.

## Guard

The T14 fix adds a `staleTime` assertion to `use.unit-conversion.test.tsx`. The rule line in `.agents/skills/feature-plan/SKILL.md` → Task rules, rule 7 (records task T21).

## Evidence

fe-2 report (dispatch ctx_cdae5c929b52, Outcome failed) in the plan ledger of `docs/plans/2026-12-01-uom-conversion.md`.
