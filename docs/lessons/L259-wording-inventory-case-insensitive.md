# L259 — Grep wording case-insensitively

Date: 2026-11-23 · Area: docs · Source: review · Status: active
Keywords: rename, wording, term, grep, rg, case-insensitive, inventory, alasan, catatan

## Symptom

AGY CODE review of the fe track (slice 1) found "Tidak ada usulan per baris, hanya alasan umum." (`po-corrections-table.tsx:85`) and "Jelaskan alasan perubahan PO..." (`amend-drawer.tsx:151`) unchanged after the approved "Catatan" design. A case-insensitive search then found 8 UI texts and 6 API messages that the design had missed.

## Cause

The discovery inventory and the AC11 completion grep used `rg "Alasan"`, which is case-sensitive. Lowercase uses inside sentences and placeholders were not listed, so the design, the plan, and both reviews worked from an incomplete map.

## Rule

Inventory a UI term rename with a case-insensitive search; lowercase uses inside sentences count too.

## Guard

AC11 and the plan N1 and T14 greps now use `rg -n -i "alasan"` (`docs/modules/purchase/catatan-term/README.md`, `docs/plans/2026-11-23-purchase-catatan-term.md`). Fold target: `feature-discovery` step 2 (inventory of a rename).

## Evidence

`docs/reviews/2026-11-23-purchase-catatan-term-code-fe-r1.md`; ui.md → "Lowercase texts"; deviation D2.
