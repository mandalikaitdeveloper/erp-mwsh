# L370 — A layout fix audits every region of the screen

Date: 2026-12-02 · Area: frontend · Source: user · Status: active
Keywords: layout, filter bar, fiori, consistency, height, segmented, list report, screen audit

## Symptom

The PO list bugfix removed "Semua kategori" and split the tabs. It passed review and was pushed. The user then showed the untouched filter bar. It had a box in the card, stacked controls, a full-width Filter button, and a repeated "DRAF" label. After the first filter fix, the user showed mixed control heights, two segmented styles, and mixed font weights.

## Cause

The design check covered only the region in the bug report: category and tabs. The other regions were not checked against `frontend-design` (list-and-table.md → Filter row). They were also not checked against DESIGN.md:826: 36 px controls, 44 px only on touch. The first filter brief also listed single defects, not one rule for the whole bar.

## Rule

On a list screen change, check every region against frontend-design: one control height, one segmented style.

## Guard

None yet. Fold candidate: a `frontend-design` checklist line "every region of a touched screen, one control height and one segmented style". The bar contract has tests in `po-filters.test.tsx` (no bare `min-h-11`, active segment `bg-primary`).

## Evidence

Commit 2c92b9c77; `docs/reviews/2026-12-02-purchase-po-list-layout-t4-code.md`; `docs/plans/2026-12-02-purchase-po-list-layout.md` → Amendment 2026-12-02 (T4).
