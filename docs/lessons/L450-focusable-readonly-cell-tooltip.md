# L450 — Read-only cell is the focusable tooltip trigger

Date: 2026-12-06 · Area: frontend · Source: review · Status: active
Keywords: tooltip, keyboard, disabled, tabindex, FU05, cell

## Symptom

CODE review fe r1 F1 (medium): the Forecast Others read-only and no-permission cell was a `span` with `aria-label` and no `tabIndex`; a FINALIZED cell was a disabled `Button`. The allocation tooltip opened on hover only (FU05).

## Cause

The builder wrapped the cell in a tooltip trigger but did not give every non-editable variant a focusable element. A disabled button cannot take focus, so its tooltip never opens from the keyboard.

## Rule

Make a read-only value cell focusable with role group as its tooltip trigger; never a disabled button.

## Guard

`apps/web/src/test/forecast/components/columns.test.tsx` → "opens the allocation tooltip on keyboard focus without permission" and "makes a finalized month focusable without an edit button". Fold candidate: `frontend-ui` → Accessibility (FU05); the FG pattern is `forecast-month-cell.tsx` (read-only cell with `tabIndex={0}`).

## Evidence

`docs/reviews/2026-12-06-forecast-others-allocation-ux-code-fe-r1.md` F1; fix `20ba95f78`.
