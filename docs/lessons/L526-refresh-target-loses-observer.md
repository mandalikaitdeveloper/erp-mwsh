# L526 — A refresh target whose observer unmounts reads as a failed refresh

Date: 2026-12-11 · Area: frontend · Source: live QA (qc-arrival-single-form, finding Q5) · Status: active
Keywords: refetchQueries, outcome layer, refreshQueryKeys, signal, cancel, gcTime, sheet, dialog, stale notice, FS12

## Symptom

After a successful shipment edit (PATCH 200), the PO Tracking detail showed "Pengiriman tersimpan. Data terbaru gagal dimuat." Every refresh read in the API log answered 200.

## Cause

The confirmed-save refresh of `apps/web/src/features/purchase/tracking/use.tracking.ts` (`useShipmentCommandReads` → `refreshQueryKeys`) targeted the shipment read of the sheet. The sheet closes on success, its last observer leaves, and the query function passes `context.signal` (`tracking.queries.ts`), so TanStack Query cancels the fetch. The outcome layer counts the cancelled read as not fresh.

## Rule

A save refresh targets only reads that stay mounted after the dialog or sheet closes; a read owned by the closing dialog gets `gcTime: 0` instead, so its next open reads fresh.

## Guard

`apps/web/src/test/purchase/tracking/use.tracking.test.tsx` → the edit refresh with all reads green reports fresh (fails with the shipment read in the refresh targets).

## Evidence

`docs/qa/2026-12-11-qc-arrival-single-form.md` → finding Q5; fix commit 14c4e631e.
