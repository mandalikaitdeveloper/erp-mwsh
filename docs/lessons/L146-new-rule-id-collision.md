# L146 — Plan names a rule ID that already exists

Date: 2026-11-12 · Area: process · Source: review · Status: active
Keywords: rule-id, AC, plan, module-docs, collision, README

## Symptom

PLAN review r2 F2 (low) of `fg-import-revive-paired-rm`: the plan named the new business rule T6. The FG README already used T6 for the paired RM stock and PO risk.

## Cause

The author read only the T1–T5 rows near the change and assumed T6 was free. The plan did not grep the README for the last used ID.

## Rule

Before a plan names a new rule or AC ID, grep the module README for the last used ID.

## Guard

none yet. Follow-up: add the step to `.agents/skills/feature-plan/SKILL.md` step 2 in a `docs/` branch.

## Evidence

`docs/reviews/2026-11-12-fg-import-revive-paired-rm-plan-r2.md` F2. Fix: commit `91064ed2` renames the rule to T7.
