# L213 — Nullable column voids composite FK

Date: 2026-11-22 · Area: database · Source: execution · Status: active
Keywords: MATCH SIMPLE, composite foreign key, nullable, FK, qc_lots, handover items

## Symptom

Phase A of the N6 migration: the worker reported that `qc_handover_items_lot_warehouses_fkey` (lot_id, source_warehouse_id, destination_warehouse_id) points at a lot column that becomes nullable; for a null lot destination Postgres skips the whole key.

## Cause

Postgres checks a composite foreign key with MATCH SIMPLE: one null column disables the check of every column. data.md had assumed that the key "stays" and only skips the null part.

## Rule

When a column of a composite foreign key becomes nullable, move the key off that column; MATCH SIMPLE skips it.

## Guard

Migration test `purchase-receipt-flow.test.ts` (the lot and handover item keys on the non-null columns) and the updated `qc-incoming.migration.test.ts`. Owner skill line: none yet (next lessons fold into `backend-database` schema design).

## Evidence

Migration `20261122014036_qc_destination_nullable` in `71d91f6b8`; data.md commits `b06361df7`, `5af0deaa1`.
