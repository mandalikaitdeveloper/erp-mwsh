# L120 — Check sticky table dividers

Date: 2026-11-11 · Area: frontend · Source: user · Status: active
Keywords: DataTable, sticky header, collapsed border, filter reset, divider, display scale

## Symptom

Several vertical dividers in the product table header faded after the user reset the filters.

## Cause

Chrome painted the collapsed borders separately from the sticky cells. The header background covered some dividers at a fractional display scale.

## Rule

Check sticky table dividers at fractional display scales after resetting filters and scrolling the table.

## Guard

See the checklist in `.agents/skills/frontend-ui/references/data-table.md`.

## Evidence

The local browser check reproduced faded dividers at 1.25×. Separate cell borders kept each visible divider after reset and scroll.
