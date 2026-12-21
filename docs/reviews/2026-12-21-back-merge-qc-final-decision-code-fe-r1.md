# CODE review r1 — fe track, back-merge QC final decision (#995)

Reviewed SHA: ef498ee4f (fe branch; diff 013311696..ef498ee4f -- apps/web, 156 files, 14 slices of at most 10 files)
Reviewer: codex:gpt-6-luna via `codex exec -s read-only` (cli row, L449). Effort: medium first (user roster); 11 of 14 slices answered BLOCKED without reading files (L557), so the user set effort high for CODE reviews (2026-12-21) and those 11 slices ran again at high.
Builder: claude:sonnet-5-5 (T15, T15b, continuation).

## Verdicts per slice

- saa: APPROVED
- sab: APPROVED
- sac: APPROVED
- sad: REVISE
- sae: APPROVED
- saf: REVISE
- sag: REVISE
- sah: APPROVED
- sai: APPROVED
- saj: APPROVED
- sak: APPROVED
- sal: APPROVED
- sam: APPROVED
- san: APPROVED

## Findings

### sad
- id: sad-F1
  severity: medium
  rule: -
  path: apps/web/src/features/qc/incoming/components/incoming-lot-quantities.tsx:79
  evidence: `lot.good_qty` dikirim ke `qcQty(item, ...)` lalu label unit ditambahkan dari `qcItemUnitText(item, ...)`. `good_qty` adalah sisa GOOD di Gudang QC; bila item memakai konversi unit, tampilan bisa mengubah nilai ke unit barang, sementara konteks nilainya mengikuti kuantitas lot QC.
  fix: Verifikasi kontrak unit `good_qty`; gunakan formatter/unit yang sama dengan kuantitas lot QC, atau konversi nilainya sebelum menampilkan unit item.


### saf
- id: saf-F1
  severity: medium
  rule: -
  path: apps/web/src/features/qc/incoming/prints/arrival-print.ts:45
  evidence: `qty(item.delivery_note_qty, item.unit.name)` dan `qty(item.received_qty, item.unit.name)` memakai unit item; kuantitas line PO dapat memakai unit berbeda.
  fix: Format kedua jumlah dengan unit line PO yang menjadi basis kuantitas, sesuai DTO dan kontrak.
- id: saf-F2
  severity: medium
  rule: -
  path: apps/web/src/features/qc/incoming/prints/count-report-print.ts:18
  evidence: `const uom = item.unit.name` lalu unit itu dipakai untuk `lot.received_qty`, `count.actual_qty`, dan jumlah turunan. Jika line PO memakai unit berbeda, laporan salah unit.
  fix: Ambil dan tampilkan unit yang sama dengan basis kuantitas lot/count.


### sag
- id: sag-F1
  severity: medium
  rule: BR5 / R1
  path: apps/web/src/features/qc/issue/components/issue-dialog.tsx:59,258
  evidence: `countedLots` assigns `uom: item.unit.name`, then the available balance renders `qty(issueLotAvailable(lot, condition), lot.uom)`. Lot balances are in PO line unit; item unit and line unit can differ under the frozen PO factor.
  fix: Format balances with the lot’s line unit, and show item-unit equivalent through the shared QC item quantity helper.


## Dispositions

- sad-F1, saf-F1, saf-F2, sag-F1 rejected. They assume `item.unit` is the item unit. In the contract, `purchaseItemLineFields` spreads `purchaseItemIdentityFields` and adds `unit: PurchaseUnitRefSchema`, the line unit (`packages/shared/src/purchase/po/item-options.schema.ts:36-40`); the item unit is `item_unit` (`:32`), and `item_unit_ratio` is the frozen factor (`:30-31`). QC lot, count, and issue quantities are in the line unit (staging BR9, plan N8 a; T15b decision a), so `item.unit.name` is the right label, and `qcItemUnitText` adds the item-unit equivalent.
- No finding is accepted, so no fix round runs. The fe track CODE review closes at ef498ee4f.

## Raw outputs

The full replies of each slice: /private/tmp/claude-501/s/314768547219/scratchpad/fe-review/<slice>.out (session scratch).
