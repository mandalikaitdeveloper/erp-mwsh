# L615 — Give each field error id its own React.useId

Date: 2026-12-22 · Area: frontend · Source: review · Status: active
Keywords: useId, aria-describedby, error-id, DatePickerForm, duplicate-id, a11y, form

## Symptom

CODE fe r2 C15 (low): two mounted forms with a date field `sj_date` both rendered the id `sj_date-error`.

## Cause

`DatePickerForm` built the id from the field name. A field name is unique in one form, not in the document.

## Rule

In a shared field component, build the error id with React.useId, never from the field name.

## Guard

The test with two same-name pickers in `apps/web/src/test/components/ui/form/date-picker.test.tsx`.

## Evidence

`docs/reviews/2026-12-22-qc-auto-sj-code-fe-r2.md`; the test failed with "expected 'date-error' not to be 'date-error'" before the fix `2353745dc`.
