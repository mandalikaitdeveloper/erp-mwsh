# L314 — Keep the ledger last

Date: 2026-11-26 · Area: process · Source: execution · Status: active
Keywords: ledger, plan, section, Discovery, append, POLICY, manual-merge

## Symptom

At `branch-finish` §1, eighteen ledger rows (from `self-review ARC` to `self-review QA`) sat after the `## Discovery` text, outside the ledger table. `POLICY.md` → Manual merge rule item 3.2 expects `## Ledger` as the last section.

## Cause

The platform plan kept `## Discovery` (written first by `feature-discovery`) below `## Ledger`. The orchestrator then added each row with `cat >> <plan>`, which writes at the end of the file.

## Rule

Keep ## Ledger the last section of a plan, so appended rows land in its table.

## Guard

`feature-plan` → Gate (L314 line): place `## Discovery` above `## Ledger`. The plan of #435 was reordered in the commit of this lesson.

## Evidence

`docs/plans/2026-11-25-rounding-primitives-guard.md` before and after the reorder commit; CODE branch review r2.
