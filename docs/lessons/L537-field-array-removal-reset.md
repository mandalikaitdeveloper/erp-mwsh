# L537 — A setValue per field array leaves an empty row

Date: 2026-12-16 · Area: frontend · Source: execution · Status: active
Keywords: react-hook-form, useFieldArray, setValue, reset, remove, ghost, row

## Symptom

QC removed the middle line of three in "Hitung Kuantitas". The form then held a third, empty row `{}`. Reading that row crashed the dialog with `Cannot read properties of undefined (reading 'trim')`.

## Cause

The remove button wrote the shorter lists with `form.setValue("box_lines", …)`, not with `remove` of `useFieldArray`. The form then held an empty row at the removed index. React Hook Form 7.85 [Likely]: a field of the removed row registers once more and creates its index again.

## Rule

Remove a row that other field arrays refer to with one form.reset of all lists, never with setValue per list.

## Guard

`remove` in `count-box-lines.tsx` resets the form once with `keepDefaultValues`. Two tests check the sent lines after a removal.

## Evidence

Plan `docs/plans/2026-12-16-qc-lot-quantity.md` T24; tests `apps/web/src/test/qc/incoming/incoming-count-weights.test.tsx` and `incoming-count-dialog.test.tsx`.
