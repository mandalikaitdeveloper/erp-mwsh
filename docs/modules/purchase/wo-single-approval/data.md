# One approval at the WO — data

No new model. Source of columns: `apps/api/prisma/schema.prisma`.

## Changes

| Model | Change | Reason | Status |
|---|---|---|---|
| `PurchaseOrder` | Add `no_additional_charges` (bool, default false) | Explicit "tanpa biaya tambahan" for the gate | planned |
| `PurchaseOrder` | Add `vat_exempt` (bool, default false) | Explicit "non-PPN" for the gate | planned |
| `PurchaseApproval` | Add `auto_published` (bool, default false) | Set `true` only by submit with the flag off ([flow.md](flow.md#submit-with-the-flag-off)); the timeline shows "Terbit tanpa approval" for it | planned |
| `Role.permissions` | Data migration: append `purchase:po:<category>:amend` where `purchase:po:<category>:order` is held | README BR8 | planned |

`PurchaseOrderItem.manual_reason` already exists. Only its rule changes (README BR6).

## Migration notes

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
