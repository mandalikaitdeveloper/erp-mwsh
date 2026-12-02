# L405 — Row numbers from the source line

Date: 2026-12-02 · Area: backend · Source: review · Status: active
Keywords: row_number, source-row, skip_empty_lines, csv-parse, import, TrackCsvSourceRows

## Symptom

The be CODE review r1 S1-F1 (medium): a recipe CSV with a blank line before a data row reported `row_number` 2 for a row on physical line 3.

## Cause

The recipe parser used `skip_empty_lines: true` and then `index + 2` of the filtered records. Skipped blank lines and quoted multiline cells moved every later row number. The bug predates this branch.

## Rule

Number import rows by the parser source line, never by the index of the filtered records.

## Guard

`TrackCsvSourceRows` in `apps/api/src/lib/csv.ts` serves `ParseCSV` and the recipe parser; tests in `apps/api/src/test/lib/csv.test.ts` and `apps/api/src/test/forecast/recipe/import/import.preview.test.ts`.

## Evidence

`docs/reviews/2026-12-02-csv-compat-code-be-r1.md` S1-F1, commits a33e0c440 and a3dbef18e.
