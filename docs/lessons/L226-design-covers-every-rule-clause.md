# L226 — A design that cites a rule ID covers every clause of the rule

Date: 2026-11-20 · Area: docs · Source: review · Status: active
Keywords: design, rule id, FS10, idempotency key, payload change, clause, ui.md

## Symptom

DESIGN review r2 of `arrival-sj-document` (F2): `ui.md` cited FS10 and stated one key per dialog open. FS10 also needs a new key when the payload changes.

## Cause

The author wrote the rule from memory and did not read its row in `frontend-dev-flow/references/rules.md`.

## Rule

When a design cites a rule ID, read the rule row and cover each of its clauses.

## Guard

None yet. Candidate checklist line for `feature-design` step 6 part B at the next fold.

## Evidence

`docs/reviews/2026-11-20-arrival-sj-document-design-r2.md`.
