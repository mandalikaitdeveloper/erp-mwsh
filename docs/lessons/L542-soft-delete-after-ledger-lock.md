# L542 — A soft-deleted FG took stock, because the check ran before the lock

Date: 2026-12-16 · Area: database · Source: review · Status: active
Keywords: deleted_at, soft delete, FG, postStockEntries, D14, check-then-act, stock ledger

## Symptom

A Penyerahan and a posting of the direct flow could put stock on an FG that another transaction deleted at the same time.

## Cause

The service read `deleted_at` before the ledger locked the FG row. The ledger checks only that the row exists, so it posted after the delete committed.

## Rule

After the ledger locks a stock item, check its deleted_at again; the ledger itself does not.

## Guard

`assertPostedFgsActive` in `fg-pair.shared.ts` runs after the posting. Two tests hold the delete open while the posting waits for the FG.

## Evidence

`docs/reviews/2026-12-16-qc-lot-quality-release-code-be-r1.md` (be5-1); tests `penyerahan.create.test.ts` and `release-qc-lots.test.ts`.
