# One approval at the WO — data

One new model, `PurchaseOrderDecisionRequest`. Source of columns: `apps/api/prisma/schema.prisma`.

## Changes

| Model | Change | Reason | Status |
|---|---|---|---|
| `PurchaseOrder` | Add `no_additional_charges` (bool, default false) | Explicit "tanpa biaya tambahan" for the gate | implemented |
| `PurchaseOrder` | Add `vat_exempt` (bool, default false) | Explicit "non-PPN" for the gate | implemented |
| `PurchaseApproval` | Add `auto_published` (bool, default false) | Set `true` only by submit with the flag off ([flow.md](flow.md#submit-with-the-flag-off)); the timeline shows "Terbit tanpa approval" for it | implemented |
| `PurchaseOrderDecisionRequest` (new) | `idempotency_scope` (`VarChar(100)`: `po:<po_id>:<action>:<actor_id>`, action `submit` or `approve` is at most 84 characters with UUID ids), `idempotency_key` (UUID), `request_hash`, `po_id`, `response` (JSON: the PO detail returned by the first call), `created_at`; `@@unique([idempotency_scope, idempotency_key])`, `@@index([po_id])`; cascade with the PO. Pattern of `PurchaseCandidateDraftRequest` (`schema.prisma`) | README BR13 (S11) | implemented |
| Trigger `purchase_order_charge_choice_check` | Deferred constraint trigger on `purchase_orders` and `purchase_order_charges`: at commit, it locks the PO row (`SELECT … FOR UPDATE`), then refuses a PO with `no_additional_charges` and any charge row, or `vat_exempt` and an `INPUT_VAT` charge. The lock serializes two transactions that change the flag and the charges of one PO | README BR11 (D13) | implemented |
| `Role.permissions` | Data migration: append `purchase:po:<category>:amend` and `purchase:po:<category>:publish` where `purchase:po:<category>:order` is held | README BR8, BR16 | implemented |

`PurchaseOrderItem.manual_reason` already exists. Its rule changes (README BR6), and its read path
is added: the detail returns it in `item_extras`, and the mapper and the candidate add-to-draft rebuild keep it
(README Codebase findings, AC30).

## Migration notes

- The first call builds the PO detail with the transaction client, before commit, and stores it
  in `response` in the same transaction. Today `resolveDetail` runs after the transaction
  (`po/approval/approval.service.ts:114-115`); it gets a client parameter so the stored detail is
  the committed state.
- A replay returns `response` as stored, also after a later amend, receipt, or cancel. The
  service checks the category key of the actor again before it returns it (pattern of the receipt
  replay, `docs/modules/purchase/simplify/README.md` → AB2).
- Every service writer of these columns already takes the PO row lock first (`lockPurchaseOrder`),
  so the service check sees committed state; the trigger lock covers a writer outside the services.
- The trigger is SQL in the migration (`--create-only`), `DEFERRABLE INITIALLY DEFERRED`, so a
  replace that deletes and recreates charges in one transaction is checked once at commit.
- Rollout in two deploys (README BR15). The API is down from the stop of the old instances to the
  start of the new ones, so no request reaches an API without the gate after the release starts (BR5).
  1. Deploy 1, stop-start: stop every old API instance and drain then stop every old worker process
     (`src/worker.ts`; the supplier import workers write supplier categories), confirm that none
     runs (release check), run `migrate deploy`, then start the new API, worker, and web with
     `PURCHASE_PO_APPROVAL_ENABLED=true`.
     The deployment topology is not in this repo; the deployer confirms the stop and the release
     check before deploy 1 (plan release task).
  2. Deploy 2: set the flag to `false` and restart the API.
- The Role migration is idempotent SQL (append only when absent) for each of the three
  categories `fragrance`, `import`, `local`.
- Existing DRAFT POs get `false` for both flags, so their next submit asks for the choice.

## Normalization

| Fact | Stored once in | Note |
|---|---|---|
| "No additional charges" choice | `PurchaseOrder.no_additional_charges` | Not derived: zero charges can mean "forgotten" |
| "Non-VAT" choice | `PurchaseOrder.vat_exempt` | Not derived for the same reason |
| Auto publish | `PurchaseApproval.auto_published` | The timeline reads it; the flag value at that time is not stored elsewhere |
