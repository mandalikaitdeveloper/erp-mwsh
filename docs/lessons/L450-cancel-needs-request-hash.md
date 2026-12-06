# L450 — A designed cancel or reversal stores its request hash

Date: 2026-12-06 · Area: database · Source: review · Status: active
Keywords: S11, idempotency, request_hash, cancel, reversal, replay, design, data.md, migration after lock

## Symptom

S7g `data.md` gave the sales import cancel an idempotency scope and key but no request hash. The worker compared the stored reason and version on replay. The CODE review (contract+be r1, c-F1) found the S11 gap. The fix needed a second migration after the contract lock (`20261206061657_item_stock_s7g_cancel_request_hash`) and a seventh column in the status CHECK.

## Cause

The design copied the cancel fields from the disposal (`cancelled_by`, `cancel_reason`) and not from the S7e outlet return reversal, which has `reversal_request_hash`. Discovery and the DESIGN review did not check S11 per write.

## Rule

Give every designed cancel or reversal a scope, a key, and a request hash column before the contract lock.

## Guard

ARC self-review (`feature-design` step 6 part B): for each write in `api.md`, check the S11 row (scope + key + `request_hash`) in `data.md`. Fold into that checklist in a skills job.

## Evidence

Plan ledger rows `review-CODE contract+be r1` and `arc-fix1`, `docs/plans/2026-12-06-item-stock-s7g-outlet-sales.md`.
