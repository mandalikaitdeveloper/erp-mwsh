# L541 — A server error of a whole list stayed invisible in the form

Date: 2026-12-16 · Area: frontend · Source: review · Status: active
Keywords: mapPath, setError, array error, field array, 422, details, hidden section, FF06, countFormPath

## Symptom

The server refused a count above 1.000.000.000 with an error at `count_items.0.box_lines`. The dialog showed nothing. A `KG` lot with more than 500 opened boxes also did not save, and showed no reason.

## Cause

`countFormPath` accepted each path that starts with a form section. The sections show only errors of one row. An error of the whole list had no element, and `setError` reports no problem for that.

## Rule

Map a form error path only to an element that shows it; send every other path to the form message.

## Guard

The `countFormPath` test lists the whole-list paths with the result `null`. A dialog test sends such an error and reads the alert text.

## Evidence

Whole-branch CODE review of `docs/plans/2026-12-16-qc-lot-quantity.md` (branch-1); tests `incoming-count-form.schema.test.ts` and `incoming-count-dialog.test.tsx`.
