# L540 — A screen that starts to show another module's data stays stale after its write

Date: 2026-12-16 · Area: frontend · Source: review · Status: active
Keywords: invalidateQueries, query key, cross-module, stale, staleTime, count result, PO Delivery, FD05

## Symptom

PO Delivery got the count result of each shipment (BR32). After QC saved a count, PO Delivery still showed "Belum dihitung". The shipment query stays fresh for 15 minutes.

## Cause

The task added the new field to the read and to the table. The write lives in the QC module, and its list of query keys had no key of PO Tracking. The hook test compared the list with itself, so it passed.

## Rule

When a screen starts to show data that another module writes, add its query key to those writes.

## Guard

`INCOMING_PURCHASE_KEYS` in `use.incoming.ts` holds `purchaseTrackingKeys.all`. A hook test puts a shipment page in the cache and checks that a count makes it stale.

## Evidence

CODE review round 1 of `docs/plans/2026-12-16-qc-lot-quantity.md` (fe1-1); test `apps/web/src/test/qc/incoming/use.incoming-count.test.tsx`.
