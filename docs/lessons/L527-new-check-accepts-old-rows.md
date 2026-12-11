# L527 — A new CHECK must accept every row that the old CHECK allowed

Date: 2026-12-11 · Area: backend · Source: orchestrator review (termin-tracking S1, T4) · Status: active
Keywords: CHECK, migration, backfill, zero amount, existing rows, contract lock, production data, deploy

## Symptom

The first contract commit of the payment ledger (`7e1326b65`) added a term CHECK
`status = 'UNPAID' AND paid_amount < amount` and a LEGACY payment for every `PAID` term with a CHECK
`amount > 0`. The old term CHECK allows `amount >= 0`. An `UNPAID` term or a `PAID` term with amount 0 would
fail the production deploy. The development clone had no such row, so every test passed.

## Cause

The design wrote the new invariant for the normal case. Nobody compared it with the domain of the old
CHECK (`apps/api/prisma/migrations/20260907090000_harden_purchase_database/migration.sql:32`).

## Rule

Before a new CHECK on an existing table, prove it accepts every value the old CHECK allowed.

## Guard

`apps/api/src/test/migration/po-payment-ledger.migration.test.ts` migrates an `UNPAID` and a `PAID` term with
amount 0. Fix in the amended contract commit `250939525`.

## Evidence

`/tmp/purchase-termin-tracking/spec-contract-fix1.txt`; worker report `/tmp/purchase-termin-tracking/report-T4-fix1.txt`.
