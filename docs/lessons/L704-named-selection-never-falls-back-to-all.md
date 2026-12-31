# L704 — A named selection without a match selected everything

Date: 2026-12-31 · Area: frontend · Source: review · Status: active
Keywords: selection, default, undefined, empty, fallback, select all, stale, line, panel

## Symptom

The item row button opened the panel "Ubah Supplier" with one line named. When that line had left the draft, every line started
checked. A save would then move the whole draft.

## Cause

`startMoveRows` treated "no named line matches" like "no line is named". A test asserted that fallback, so the suite was green.

## Rule

Select all only when the caller names nothing; a named selection without a match selects nothing.

## Guard

`supplier-change-form.schema.test.ts` → "a line that left the draft checks no other line".

## Evidence

CODE review r1 of track fe, finding F1: `docs/reviews/2026-12-31-draft-move-panel-fe-code-r1.md`.
