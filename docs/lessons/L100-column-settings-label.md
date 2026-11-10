# L100 — A renderer header needs meta.label, or the column settings panel shows the raw id

Date: 2026-11-10 · Area: frontend · Source: user · Status: active
Keywords: column, label, header, meta.label, column settings, Kolom, id, F008, FU09, DataTable

## Symptom

The user reported the column settings panel ("Kolom" → "Urutan & Visibilitas") on Forecast RM. It listed
raw column ids (`recipe_safety_stock_avg`, `in_qc`, `sales-history`), while the table header showed readable
text. The same happened on 190 columns in 33 files.

## Cause

`apps/web/src/components/ui/table/column-settings.tsx` used `columnDef.header` only when it was a string.
A header with a sort button, a tooltip, or a badge is a renderer function, so the panel fell back to
`column.id`. No rule, skill line, or test named the panel label, and agents copied neighbor columns.

## Rule

Set meta.label on every table column whose header is a renderer.

## Guard

- Machine: convention rule `F008` (error; function, helper-call, spread, and empty string headers) in `apps/web/scripts/conventions/f008-column-label.ts`, registered
  in `conventions/index.ts`; `apps/web/src/test/conventions/f008.test.ts` also checks the registration.
- Catalog: `FU09` in `.agents/skills/frontend-dev-flow/references/rules.md`.
- Skill: `.agents/skills/frontend-ui/references/data-table.md` → "Column settings label" and its checklist.
- Component test: `apps/web/src/test/components/table/column-settings.test.tsx`.

## Evidence

Plan `docs/plans/2026-11-10-column-settings-label.md` (T1–T6). PLAN review records
`docs/reviews/2026-11-10-column-settings-label-plan-r1.md` to `-r3.md`. During the backfill, a script took a
tooltip `title` instead of the header text: "Total Fc" became "Total Forecast". The label is the header
text that the table shows. It is never the tooltip title.

CODE review r1 (`docs/reviews/2026-11-10-column-settings-label-code-branch-r1.md`) found 18 columns that the
backfill and the first `F008` both missed. Both matched only `header: () => ...` on an object with a direct
`id`. A checker that shares its pattern with the fix proves nothing. Search each other header form by hand:
`grep -rn "header: [a-zA-Z_]*("` for helper calls, and `{ ...column, header` for spreads.
