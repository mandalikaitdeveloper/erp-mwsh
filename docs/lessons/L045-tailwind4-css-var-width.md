# L045 — Tailwind 4 reads w-[--x] as a literal, not a CSS variable

Date: 2026-10-26 · Area: frontend · Source: execution · Status: active
Keywords: tailwind 4, popover, radix-popover-trigger-width, arbitrary value, width, css variable

## Symptom

Plan 2 browser check U-06: the outlet picker list was narrower than its trigger (332 px vs 308 px on mobile, content width on desktop). Unit tests and the CODE review did not see it.

## Cause

`stock-outlet-picker.tsx` copied `className="w-[--radix-popover-trigger-width]"` from `user-select.tsx` and `supplier-picker.tsx`. Tailwind 4 needs `w-(--x)` or `w-[var(--x)]`; the shared form components use an inline style.

## Rule

For a Radix size variable, use style={{ width: "var(--radix-...)" }} like the shared form components, not w-[--x].

## Guard

None yet. `user-select.tsx` and `supplier-picker.tsx` still hold the old class. A grep in `frontend-verify` (`w-\[--`) follows at the next fold.

## Evidence

`docs/testing/integration-stock-document-fe-uit.md` U-06; the picker width fix commit.
