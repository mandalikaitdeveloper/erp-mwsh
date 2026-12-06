# L461 — A confirming submit sends what the dialog showed

Date: 2026-12-04 · Area: frontend · Source: review · Status: active
Keywords: dialog, refetch, confirm, plan key, fingerprint, stale, submit, BR12, background reload, unit rename

## Symptom

The DESIGN reviewer found F4 (high). The decision dialog read the plan and the version slug from the live detail. A background reload changed the plan after the operator checked it, and the submit sent the new slug.

## Cause

The round 1 fix compared one parent value, the version slug. It did not bind the submit to what the dialog showed. The existing dialog follows each reload (`incoming-decision-dialog.tsx:74-91`). A unit rename changes the plan under the same slug.

## Rule

Bind a confirming submit to the values the dialog showed at its open, not to the live query.

## Guard

None yet. Follow-up for the next lessons fold: add the line to `.agents/skills/frontend-forms/SKILL.md`, in the dialog section. A skill edit needs its own `docs/` branch and review (flow §2.0).

## Evidence

Review `docs/reviews/2026-12-04-qc-sampling-standard-design-r2.md` finding F4, and the user answer of 2026-12-04 (refuse when the plan of a lot differs). The fix is the plan key in `docs/modules/qc/sampling-standard/api.md` and the confirmed plans in `ui.md`. Round 3 (F4, F31) found the residue. The key did not hold the unit text that the line shows (L267). The list of lots was not part of the confirmed state. Round 4 (F36) found one more: the new list used another rule than the dialog (HOLD alone, not counted lots with HOLD).
