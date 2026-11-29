# L354 — FOR KEY SHARE does not wait for a soft delete

Date: 2026-11-29 · Area: database · Source: review · Status: active
Keywords: FOR KEY SHARE, FOR SHARE, soft delete, deleted_at, race, supplier, lock

## Symptom

PLAN review r1 F3 of S2B found it on 2026-11-29. The import design locked suppliers `FOR KEY SHARE`. It read `deleted_at` before the lock. A soft delete is `UPDATE … SET deleted_at` (`apps/api/src/modules/application/suppliers/supplier.service.ts:193-195`). That update did not wait, so a row could link a trashed supplier. The S2 form writer `resolveItemSuppliers` had the same race.

## Cause

`FOR KEY SHARE` conflicts only with a delete or a key update. A soft delete is a plain `UPDATE` of a non-key column, so it runs beside the lock. The check read the column before the lock, so it saw the old value.

## Rule

Lock a referenced row FOR SHARE and re-read deleted_at when a check depends on that column.

## Guard

The rule line is in `.agents/skills/backend-database/references/queries.md` (row locks, L354). A held-lock race test is in `apps/api/src/test/item/purchase/item-supplier.write.test.ts` ("purchase BR7 … supplier trashed meanwhile"). A second one is in `apps/api/src/test/item/import/import.purchase-worker.test.ts` ("N9: a supplier trashed while the batch waits").

## Evidence

`docs/reviews/2026-11-29-item-purchase-csv-plan-r1.md` (F3); fixes `c71e0d633` (S2 writer) and `671559c16` (import worker).
