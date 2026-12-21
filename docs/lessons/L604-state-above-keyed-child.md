# L604 — Keep dialog-wide state above a child keyed per row

Date: 2026-12-19 · Area: frontend · Source: review · Status: active
Keywords: key, remount, useState, lot, dialog, readAt, refusal, keyed

## Symptom

The CODE branch review found the same gap twice in "Keputusan Akhir". The trigger was a failed read (r3 F1) or a 422 `QC_SUPPLIER_BATCH_REQUIRED` refusal (r4 F1). A change to lot B and back to lot A then dropped the batch Alert. In the r4 case "Simpan" turned on for a lot that still showed its old batch.

## Cause

`OpenFinalDialog` renders `FinalLotDialog` with `key={row.lot.slug}`, so React mounts a new child per lot. The failed-read and refusal states were `useState` in that child, so they reset to null on each lot change. Both describe the Incoming read, not the lot entries. The new tests stayed on one lot, so they passed.

## Rule

Keep state that outlives a row change in the parent above the keyed child; test a change away and back.

## Guard

Two tests in `incoming-final-dialog.test.tsx` change the lot away and back: "a failed Muat Ulang stays through a lot change…" and "a 422 whose read fails keeps lot A refused…". No lint or skill line yet. Fold this rule into `frontend-ui` (component state).

## Evidence

`docs/reviews/2026-12-19-qc-supplier-batch-code-branch-r3.md` F1 and `-r4.md` F1. Fixes `2f0b25664` and `464a6c578`. RED logs `/tmp/qc-supplier-batch/fe/br3-f1-red.txt`, `br4-f1-red.txt`.
