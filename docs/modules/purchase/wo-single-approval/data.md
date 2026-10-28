# One approval at the WO — data

One new model, `PurchaseOrderDecisionRequest`. Source of columns: `apps/api/prisma/schema.prisma`.

## Changes

| Model | Change | Reason | Status |
|---|---|---|---|
| `PurchaseOrder` | Add `no_additional_charges` (bool, default false) | Explicit "tanpa biaya tambahan" for the gate | planned |
| `PurchaseOrder` | Add `vat_exempt` (bool, default false) | Explicit "non-PPN" for the gate | planned |
| `PurchaseApproval` | Add `auto_published` (bool, default false) | Set `true` only by submit with the flag off ([flow.md](flow.md#submit-with-the-flag-off)); the timeline shows "Terbit tanpa approval" for it | planned |
| `PurchaseOrderDecisionRequest` (new) | `idempotency_scope` (`po:<po_id>:submit` or `po:<po_id>:approve`), `idempotency_key` (UUID), `request_hash`, `po_id`, `response` (JSON: the PO detail returned by the first call), `created_at`; `@@unique([idempotency_scope, idempotency_key])`; cascade with the PO. Pattern of `PurchaseCandidateDraftRequest` (`schema.prisma`) | README BR13 (S11) | planned |
| Trigger `purchase_order_charge_choice_check` | Deferred constraint trigger on `purchase_orders` and `purchase_order_charges`: at commit, refuse a PO with `no_additional_charges` and any charge row, or `vat_exempt` and an `INPUT_VAT` charge | README BR11 (D13) | planned |
| `Role.permissions` | Data migration: append `purchase:po:<category>:amend` where `purchase:po:<category>:order` is held | README BR8 | planned |

`PurchaseOrderItem.manual_reason` already exists. Only its rule changes (README BR6).

## Migration notes

- A replay returns `response` as stored, also after a later amend, receipt, or cancel. The
  service checks the category key of the actor again before it returns it (pattern of the receipt
  replay, `docs/modules/purchase/simplify/README.md` → AB2).
- The trigger is SQL in the migration (`--create-only`), `DEFERRABLE INITIALLY DEFERRED`, so a
  replace that deletes and recreates charges in one transaction is checked once at commit.
- Additive columns with defaults; old API versions keep writing during `migrate deploy`.
- The Role migration is idempotent SQL (append only when absent) for each of the three
  categories `fragrance`, `import`, `local`.
- Existing DRAFT POs get `false` for both flags, so their next submit asks for the choice.

## Normalization

| Fact | Stored once in | Note |
|---|---|---|
| "No additional charges" choice | `PurchaseOrder.no_additional_charges` | Not derived: zero charges can mean "forgotten" |
| "Non-VAT" choice | `PurchaseOrder.vat_exempt` | Not derived for the same reason |
| Auto publish | `PurchaseApproval.auto_published` | The timeline reads it; the flag value at that time is not stored elsewhere |
