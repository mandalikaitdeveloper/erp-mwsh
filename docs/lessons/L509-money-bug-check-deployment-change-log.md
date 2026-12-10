# L509 — A PO total bug that did not reproduce came from an old snapshot in production

Date: 2026-12-10 · Area: process · Source: user · Status: active
Keywords: discount, charge, treatment, snapshot, production, change log, amend, reproduce, po

## Symptom

The user reported that a PO discount sometimes added to the total. Nine live sequences and 44 backend tests on the local database subtracted it every time. The report closed as "not reproduced" until the user found the PO again.

## Cause

The case lived only in production data. PO-202611-0007 was ordered before the category "Diskon" became `DISCOUNT`, so its row kept the snapshot `LANDED_COST` (BR9). The amend drawer sends `charges` only when they change, so the row stayed wrong until an amend changed its label. A local database has no such old rows.

## Rule

When a PO money bug does not reproduce locally, read the deployment's `purchase_order_changes` and charge snapshots (read-only) before closing it.

## Guard

po-discount README → Rollout step 4 holds the read-only query for stale rows. No check runs it: none yet.

## Evidence

`docs/plans/2026-12-10-po-discount-summary-sign.md` → Record → Related risks; production change log of PO-202611-0007 (AMENDED 2026-12-10 10:24, `treatment` LANDED_COST → DISCOUNT).
