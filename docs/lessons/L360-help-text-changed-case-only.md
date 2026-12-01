# L360 — Help text states the changed case

Date: 2026-12-01 · Area: frontend · Source: review · Status: active
Keywords: tooltip, help text, FormulaHint, ui.md, texts, review loop, multi-branch rule

## Symptom

DESIGN review ran seven rounds and CODE review fe four rounds on the rm-model-safety hints. Several
rounds found a tooltip sentence that was false for one case, for example T6 under a Percentage method (C2).

## Cause

Each draft restated the server rule BR1–BR10 in the tooltip. Every branch of the rule added a
clause, and each clause could be wrong for one reader context.

## Rule

Write a help tooltip for the changed case only, and say that every other case keeps its existing rule.

## Guard

User decision Q13 in `docs/modules/forecast/rm-model-safety/README.md` → Clarifications.
`docs/modules/forecast/rm-model-safety/ui.md` → Texts: "A tooltip does not repeat it."
Follow-up: fold the rule into `frontend-design` → UX writing.

## Evidence

`docs/reviews/2026-11-30-rm-model-safety-design-r1.md` to `-design-r7.md`,
`docs/reviews/2026-11-30-rm-model-safety-code-fe-r1.md` to `-code-fe-r3.md` (C2).
