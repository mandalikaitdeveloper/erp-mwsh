# L097 — Keep print quantities intact

Date: 2026-11-10 · Area: frontend · Source: browser · Status: active
Keywords: print, PDF, forecast, quantity, overflow-wrap, A4

## Symptom

Chrome split the quantity `493.392` across two lines in the A4 FFO recommendation report.

## Cause

The `overflow-wrap: anywhere` rule let the table shrink columns below the width of their quantities.

## Rule

Keep quantities on one line when increasing font size in a wide print table.

## Guard

The wide recommendation test checks that cells use normal wrapping.
The print acceptance case checks the rendered PDF.

## Evidence

See RM-PRINT-01 in `docs/testing/table-export-print-fe-uit.md`.
