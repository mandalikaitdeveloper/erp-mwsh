# CODE review fe r1 — forecast others allocation ux

Reviewer: claude:sonnet, effort medium (Orca worker, read-only; user roster 2026-12-06)
Builder: codex:gpt-6.1-terra effort high
Reviewed commit: 5a882a5d7 (diff `07b9ab43b..5a882a5d7`)
Verdict: REVISE

## Findings and dispositions

| # | Severity | Location | Finding | Disposition |
|---|---|---|---|---|
| F1 | medium | `others-month-cell.tsx:167,172-176` | The read-only and no-permission display is a `span` with `aria-label`, no role, no `tabIndex`; the tooltip is not reachable by keyboard. A FINALIZED cell is a disabled `Button`, so its note shows on hover only (FU05). | ACCEPTED. Display element gets `tabIndex={0}` and `role="group"`; a FINALIZED cell uses the focusable display element, not a disabled button; keyboard-focus test. |
| F2 | low | `others-month-cell.tsx:162-163` | A month missing from `monthly_data` shows `0`; the old read-only cell showed "—". | ACCEPTED. Missing month shows "—" (muted), no tooltip; test. |
| F3 | low | `others-month-cell.tsx:185-188` | `−Stok` in `text-success` at 8 px may have weak contrast. | REJECTED. `success` #167249 on `card` #ffffff is 5.94:1 (≥ 4.5:1); the text carries the meaning (DS-A05). |
| F4 | low | `others-month-cell.tsx:173-174` | `TooltipTrigger` wraps a `span`, so `aria-describedby` lands on the wrapper. | ACCEPTED. The focusable element (button or display) is the trigger. |
| F5 | low | `columns.tsx:106` | `FormulaHint` in the header may lack a `TooltipProvider`. | REJECTED. `Tooltip` renders its own `TooltipProvider` (`apps/web/src/components/ui/tooltip.tsx:22`); the Total Demand header used `FormulaHint` the same way before this change. |
| F6 | low | `others-cell-values.test.ts` | All cases share one title; no `final_forecast: null` case. | ACCEPTED. Per-case titles and a null-final case. |

Candidate lessons: the reviewer's terminal reply was truncated; the report came complete only through `worker_done` (Orca reviewer specs: ask for the report in `worker_done`).
