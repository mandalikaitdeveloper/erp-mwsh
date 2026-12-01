# L364 — Help text states the changed case

Date: 2026-12-01 · Area: frontend · Source: review · Status: active
Keywords: tooltip, help text, FormulaHint, ui.md, texts, review loop, multi-branch rule

## Symptom

DESIGN review ran seven rounds and CODE review fe four rounds on the rm-model-safety hints. Several
rounds found a tooltip sentence that was false for one case, for example T6 under a Percentage method (C2).

## Cause

The T1–T3 drafts restated more of the server rule than the changed case, and the owner limited them
to that case (Q13). On T6, CODE fe r2 (C2) found a statement that was false for a later month. CODE fe r3
(C2) found one that was false for a Model FG read as an anchor member. Each added clause could be
wrong for one reader context.

## Rule

Write a help tooltip for the changed case only, and say that every other case keeps its existing rule.

## Guard

User decision Q13 in `docs/modules/forecast/rm-model-safety/README.md` → Clarifications. It covers
T1–T3. `docs/modules/forecast/rm-model-safety/ui.md` → Texts: "A tooltip does not repeat it."
Follow-up: fold the rule into `frontend-design` → UX writing.

## Evidence

`docs/reviews/2026-11-30-rm-model-safety-design-r1.md` to `-design-r7.md`,
`docs/reviews/2026-11-30-rm-model-safety-code-fe-r1.md` to `-code-fe-r3.md` (C2).
