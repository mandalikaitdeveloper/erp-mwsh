# Manual PO draft idempotency — API

No new endpoint and no new permission key. The wire contract is `@erp/shared`
(`packages/shared/src/purchase/po/po.schema.ts`).

## Contract changes

| Item | Change | Status |
|---|---|---|
| `RequestPurchaseOrderSchema` | New optional field `idempotency_key` (UUID). Replace and cancel do not pick it | implemented |
| Manual draft create request | `idempotency_key` is required (README BR1, H06 breaking) | implemented |
| Response | No change. A replay returns `ResponsePurchaseOrderSchema` with the current draft | implemented |
| Error codes | No new server code. Reuses 409 `IDEMPOTENCY_CONFLICT`. `PURCHASE_ORDER_ERROR_CODE` gets `WORK_ORDER_ALLOCATION_OVERFLOW`, which the server already throws (`po.service.ts:1257`, `:1542`, `:1921`), so the web maps it by code (README BR11) | implemented |

## Endpoints with changed behavior

| Endpoint | Permission | Changed behavior | Errors |
|---|---|---|---|
| `POST /api/app/purchase/po` | `purchase:po:<category>:write`; a replay also needs `:read` | Needs `idempotency_key`. Same key and body → `201` with the current first draft, no second activity log (README BR5). Parallel calls with one key → one draft (BR7) | 400 missing or invalid key; 409 `IDEMPOTENCY_CONFLICT` (BR6); 403 on a replay without read permission (BR8); 409 `PURCHASE_PO_DRAFT_LOCK_TIMEOUT` when the key lock wait passes the transaction timeout (be security F1; Add To PO keeps `PURCHASE_PO_CANDIDATE_LOCK_TIMEOUT`) |

The Postman collection request for draft create gets an `idempotency_key` with `{{$guid}}`.
