# L520 — Model a multi-read recovery as one state machine

Date: 2026-12-09 · Area: frontend · Source: review · Status: active
Keywords: recovery, 409, refresh, state machine, response order, table test, snapshot, dialog, review rounds

## Symptom

The 409 recovery and the version choice of "Keputusan Kualitas" took four CODE review rounds. Each round found a new response order that the last fix missed. Findings: fe r1 F2, r2 F1, r2 F3, r3 F1, r3 F2, r4 F1.

## Cause

The dialog read the Incoming detail and each chosen version on its own. Each fix patched one order of answers. No single state owned the refresh cycle, and no single point applied a confirmed snapshot.

## Rule

Model a multi-read recovery as one state machine, and test its response orders as one table.

## Guard

`apps/web/src/features/qc/incoming/use.incoming-decision-refresh.ts` owns the refresh cycle. Its test `use.incoming-decision-refresh.test.ts` has a 12-row response-order group. No skill line asks for this design yet. Follow-up: add the rule to `.agents/skills/frontend-forms/SKILL.md`.

## Evidence

Reviews `docs/reviews/2026-12-09-qc-sampling-standard-simplify-code-fe-r1.md` to `-r4.md`. Structural fix `79b547dac` (CODE fe r3); the r4 fix `d8758b5b7` added the page recovery hook.
