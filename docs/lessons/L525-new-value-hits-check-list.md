# L525 — A new value of a text column can hit a CHECK list

Date: 2026-12-11 · Area: backend · Source: worker checkpoint (T10, qc-arrival-single-form) · Status: active
Keywords: CHECK, IN list, varchar, enum value, target, migration, purchase_tracking_changes, design, contract lock

## Symptom

The first save of the PO remark answered 500. The change journal row with `target = 'REMARK'` broke `purchase_tracking_changes_target_valid`.

## Cause

`docs/modules/purchase/shipment-arrival/data.md` said the new `target` value needs no schema change, because the column is `VARCHAR(20)`. `schema.prisma` does not show the CHECK `target IN ('PRODUCTION', 'SHIPMENT')` of `apps/api/prisma/migrations/20261120130100_purchase_tracking_change_checks/migration.sql:3`.

## Rule

Before a design adds a new value to a text column, grep `apps/api/prisma/migrations/` for a CHECK on that column; a CHECK `IN (...)` list needs a migration in the contract lock.

## Guard

`apps/api/src/test/migration/shipment-arrival.migration.test.ts` accepts a REMARK change row and refuses an unknown target. `feature-design` step 1 already asks for this grep when a rule loosens (L261); this lesson extends it to a new value.

## Evidence

T10 report `/tmp/qc-arrival-single-form/report-T10.md`; fix migration `20261211090100_tracking_change_target_remark`.
