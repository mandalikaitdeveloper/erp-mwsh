# L350 — A twin-file grep misses the gate that names the changed step

Date: 2026-11-29 · Area: process · Source: review · Status: active
Keywords: twin, grep, gate, roster, start-feature, step 4, skill, workflow docs

## Symptom

Branch `docs/team-flow-handoff` changed `start-feature` step 4: in team mode it asks only
`Positions` and `GitHub tracking`. The CODE branch review r1 found three skill gates that still
said "Run `start-feature` steps 0–4, the roster included" (F1, medium).

## Cause

T6 and T7 grepped the phrases of the old rules ("continues only into", "the plan mini
included", "a second track"). No grep searched for other files that name the changed step
("steps 0–4") and repeat what it produces.

## Rule

When a step changes what it produces, grep every file that names that step, not only the old rule text.

## Guard

`.agents/prompt-review.md` → Workflow docs self-check item 2 (twin files) covers the rule text;
this lesson adds the step name. Review record: `docs/reviews/2026-11-29-team-flow-handoff-code-branch-r1.md`.

## Evidence

Fix commit `44af798ab`; plan `docs/plans/2026-11-29-team-flow-handoff.md`.
