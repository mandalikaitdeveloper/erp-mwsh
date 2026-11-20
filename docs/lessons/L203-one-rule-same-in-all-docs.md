# L203 — One permission or status rule reads the same in every module doc

Date: 2026-11-20 · Area: docs · Source: review · Status: active
Keywords: design, permission matrix, status, CANCELLED, planned, implemented, ui.md, flow.md

## Symptom

DESIGN review r1 of `arrival-sj-document` (F1, F4, F5): the permission matrix denied an action the README allowed, `ui.md` and `flow.md` disagreed on `CANCELLED`, and changed error rows said `implemented`.

## Cause

The author wrote each file in one pass and did not compare the same rule across the files.

## Rule

Before the design commit, grep each permission key and each status name in the module folder, and make every hit agree. Mark changed behavior `planned`.

## Guard

None yet. Candidate checklist line for `feature-design` step 6 at the next fold.

## Evidence

`docs/reviews/2026-11-20-arrival-sj-document-design-r1.md`.
