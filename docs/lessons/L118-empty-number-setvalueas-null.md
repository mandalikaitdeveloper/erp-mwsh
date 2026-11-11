# L118 — Map null to null in number setValueAs

Date: 2026-11-11 · Area: frontend · Source: browser · Status: active
Keywords: setValueAs, react-hook-form, reset, Number, null, lead_time, min_buy, edit

## Symptom

In the browser UIT, editing an RM whose supplier row had an empty lead time and clicking "Simpan" sent no request, showed no error, and moved focus to `suppliers.0.lead_time`. The unit and UI suites, gates, and four CODE review slices were green.

## Cause

`rm-supplier-table.tsx` registered `setValueAs: (v) => v === "" ? null : Number(v)`. `form.reset()` calls `setValueAs(null)`, and `Number(null)` is `0`, which fails `.positive()`. The tests built supplier rows with every number filled, so no test reset a form with a null number. The same pattern saved an empty MOQ or min stock as 0, also on main.

## Rule

In a number setValueAs, map null and empty string to null; reset passes null, and Number(null) is 0.

## Guard

Test `apps/web/src/test/inventory/rm/components/form/edit-supplier-links.test.tsx` (edit with empty lead time saves; 0 stays refused with a visible error). Follow-up: a `frontend-forms` line in the next lessons fold.

## Evidence

Fix b6f5ff02; `docs/testing/rm-supplier-currency-fe-uit.md` → Findings of the run.
