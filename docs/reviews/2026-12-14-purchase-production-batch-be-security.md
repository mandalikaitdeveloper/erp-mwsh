# Backend security review: PO Tracking production batches

Scope: apps/api (modules/application/purchase/tracking, modules/application/purchase/internal/tracking-auto-start.shared.ts, prisma/migrations/20261214080123_tracking_production_batches), packages/shared/src/purchase/tracking
Skill: backend-security-review
Findings: none
Remediation: none needed
Re-review: all checklist items below checked on the committed diff. Scan: `bun run check:security -- --base 0f476e92f --head HEAD` (result in the ledger of the plan)
Status: PASS

## Entry points reviewed: 4

1. `POST /api/app/purchase/tracking/:poSlug/items/:poItemSlug/batches` → `createBatchHandler` → `createBatch` (`requirePerm` tracking read and tracking write, `limitBody`, `validate` param 400 and json 422).
2. `PUT .../batches/:batchSlug` → `setBatch` (same guards).
3. `DELETE .../batches/:batchSlug` (JSON body) → `deleteBatch` (same guards).
4. The shipment save (`POST` and `PATCH .../shipments`) → `assertShippable` with the batch rule, and the first payment auto start (`startProductionOnFirstPayment`) → batch 1.

## Checked, no issue

- **Authorization (S01, S05).** Every write names `requirePerm` for tracking read, then tracking write, before the body limit and the validators. The service applies the PO category scope per PO under the PO row lock (`executeCommand`): an unknown PO, a PO outside the category, and a child outside the PO answer 404. A reader and a PO read only user get 403 (route tests).
- **Input validation (S03, S04).** The shared strict schemas refuse unknown keys (a date, a stage, the revision on create). Quantity bounds and two decimals, days 1 to 999, note 500 characters. The server owns the start, the finish, and the stage.
- **Injection (A05).** Prisma calls and one tagged template only. The migration SQL has no dynamic part.
- **Idempotency (S11).** One key per command, scoped to the PO and the actor, with the request hash; the same key and body replays, the same key with another body is 409 `IDEMPOTENCY_CONFLICT` (service tests).
- **Races (D11 to D14).** The PO row lock serializes every batch command and every shipment save. The item row is locked again inside the trigger. The quantity sum is checked in the service and in a trigger (D13). The shipped quantity gate runs under the same lock.
- **Integrity (S10, S12).** The sum of the batches is at most the net quantity; a shipment is at most the BR31 room minus the unfinished quantity; an undo is refused when shipments use the quantity. A completed PO accepts only a correction with a reason and refuses add and remove.
- **Data migration.** Data preserving: one new table, new constraints, and an `INSERT ... SELECT ... WHERE NOT EXISTS`. The `DROP INDEX` lines that `migrate dev` printed for indexes that Prisma does not model were removed from the file, so no existing index is dropped. The migration test checks counts, copied fields, a zero net row, a second run, and the trigger.
- **Audit (S02).** Each command writes one `PurchaseTrackingChange` row (target `PRODUCTION_BATCH`) and one activity log event that names the PO and the item, not the note text.
- **Errors (S06).** `AppError` subclasses with codes; no stack or internal detail in a response.
- **Rate and size.** `limitBody` on all three writes (256 KiB); the response of a batch is small.
