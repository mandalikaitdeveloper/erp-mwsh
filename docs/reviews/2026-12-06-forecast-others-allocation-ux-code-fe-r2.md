# CODE review fe r2 — forecast others allocation ux

Reviewer: claude:sonnet, effort medium (Orca worker, read-only)
Builder: codex:gpt-6.1-terra effort high
Reviewed commit: 20ba95f78 (delta `5a882a5d7..20ba95f78`)
Verdict: APPROVED

Process note: this round reused the r1 reviewer session (follow-up task). `prompt-review.md` rule 3 asks for a
new session for CODE review; the coordinator reported the deviation to the user.

## Check of r1 dispositions

- F1 fixed: `others-month-cell.tsx:35` display `div role="group" tabIndex={0}` with `aria-label` and focus ring; readOnly and FINALIZED use it; tests `columns.test.tsx:101-119`.
- F2 fixed: missing month shows a muted dash, no tooltip; test `columns.test.tsx:108-112`.
- F4 fixed: `TooltipTrigger asChild` wraps the focusable element itself.
- F6 fixed: per-case titles and a `final_forecast: null` case.

## Findings and dispositions

| # | Severity | Location | Finding | Disposition |
|---|---|---|---|---|
| F7 | low | `others-month-cell.tsx:22,36` | For a missing month with `forecast:adjust`, the edit button's name falls back to the read label and does not say it is an edit action. | ACCEPTED. Fixed in `8525024f5`; reviewed in r3. |
