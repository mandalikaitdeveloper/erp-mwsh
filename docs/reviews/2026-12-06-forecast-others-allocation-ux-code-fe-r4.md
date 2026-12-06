# CODE review fe r4 — forecast others allocation ux

Reviewer: claude:sonnet, effort medium (Orca worker, read-only); scope-limited round on the fix diff
Builder: codex:gpt-6.1-terra effort high
Reviewed commit: a1064ee96 (delta `8525024f5..a1064ee96`)
Verdict: APPROVED

Cap note: rounds r1–r3 used the cap of 3. The user approved this extra round on 2026-12-06 for a low
issue that live QA found after r3: the tooltip line "Alokasi stok −0" for a month without allocation.

## Check of the fix

- `others-month-cell.tsx:33` prints the minus sign only when `allocated > 0`; test `columns.test.tsx:129-138`
  focuses the cell and asserts "Alokasi stok 0" and not "−0".

## Findings and dispositions

| # | Severity | Location | Finding | Disposition |
|---|---|---|---|---|
| F8 | nit | `others-month-cell.tsx:33` | A positive allocation below 0.5 rounds to "0" in `formatForecastQty`, so "−0" can still show. | REJECTED. `fg_stocks.qty` is `integer`, so a fractional allocation needs a fractional input below 0.5. The input itself then shows "0": `formatForecastQty` rounds every forecast quantity on the screen (`period-label.tsx:22`). |
