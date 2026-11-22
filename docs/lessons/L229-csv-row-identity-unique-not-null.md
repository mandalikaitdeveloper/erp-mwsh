# L229 — Match a CSV row by a unique, non-null identity

Date: 2026-11-22 · Area: backend · Source: review · Status: active
Keywords: csv, import, identity, barcode, nullable, match, template, preview

## Symptom

The CODE review r1 of the stock opname `be` track found S2 F3 (medium). The count CSV used the RM
barcode as the row code, with `barcode ?? ""`. Two RM without a barcode would collide in the preview map.

## Cause

The design named the row match "`entity_type` + `code`" and did not check the column. `raw_materials.barcode`
is unique but nullable (`apps/api/prisma/schema.prisma:887`).

## Rule

Match an imported CSV row by a unique, non-null column; add the record id when the business code can be null.

## Guard

`import-pipeline` → Checklist: a row matches its record by a unique, non-null column.

## Evidence

Review file `docs/reviews/2026-11-22-stock-opname-code-be-r1.md` (S2 F3). Branch `feature/stock-opname-gudang`.
