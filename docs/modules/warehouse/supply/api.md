# Warehouse supply — API

After the contract lock, the source of truth is `@erp/shared` (`packages/shared/src/warehouse/`)
and `apps/api/src/modules/application/warehouse/warehouse.route.ts`. Error envelope and codes:
`apps/api/docs/ERROR_HANDLING.md`. Every row is implemented
(plan `docs/plans/2026-11-22-warehouse-transfer-scope-supply.md`), except [Main mark (S4-2)](#main-mark-s4-2).

The relation adds no route (README SOP H06). It extends the Warehouse master endpoints of
[access-scope/api.md](../access-scope/api.md).

| Method | Path | Change | Permission | Success | Errors | Status |
|---|---|---|---|---|---|---|
| PUT | `/api/app/warehouse/:slug` | Optional `supplied_from_warehouse_slugs` (the Warehouses this one is supplied from) and `supplies_to_warehouse_slugs` (the Warehouses this one supplies), on a new shared `UpdateWarehouseSchema` (`RequestWarehouseSchema.partial()` plus the two fields). Each field present replaces every relation of its side. The checks use the state after the request: a request may also change `stock_role` or `type`, and a removed type no longer refuses (decision l, 2026-12-04; [flow.md](flow.md) → Relation save). Consumers: the dialogs "Dipasok dari" and "Gudang yang Dipasok" of Detail Gudang | `warehouse:update` and `warehouse:read` (unchanged) | 200 | 400, 401, 403, 404, 409, 422 | implemented (docs/plans/2026-12-04-item-stock-s7c1.md, T29 `85c5f0b87`) |
| POST | `/api/app/warehouse` | No change. The create keeps `RequestWarehouseSchema`, which has no relation field; Zod drops the two fields like any unknown key, so a create never makes a relation (ASSUMPTION A7). The relation is set in Detail Gudang after the create | `warehouse:create` and `warehouse:read` (unchanged) | 201 | unchanged | implemented |
| GET | `/api/app/warehouse/:slug` | Optional response fields `supplied_from` and `supplies_to`: per related Warehouse `slug`, `name`, `type`; at most 500 per side, sorted by name. Consumer: the two sections of Detail Gudang | warehouse read access (unchanged) | 200 | 401, 403, 404 | implemented |
| GET | `/api/app/warehouse` | No change; the list response has no relation fields. Consumer: the options of the two dialogs (`stock_role=STANDARD`, `take=500`) | unchanged | 200 | unchanged | implemented |
| DELETE | `/api/app/warehouse/:slug`, `/api/app/warehouse/clean` | New refusal while a relation names the Warehouse | unchanged | 200 | adds 409 | implemented |
| GET | `/api/app/warehouse/transfer/warehouse-options?purpose=destination&source_warehouse` | Reads the relation ([transfer/api.md](../transfer/api.md) → Warehouse options) | any transfer key | 200 | 401, 403, 422 | implemented |

Request rules of each field: an array of 0–50 Warehouse slugs, no duplicate (422 otherwise). An
empty array removes every relation of that side.

## Error cases

| Status | `code` | When | Status |
|---|---|---|---|
| 400 | `WAREHOUSE_SUPPLY_INVALID` | BR2: a slug names the Warehouse itself, a missing or trashed Warehouse, the system Warehouse, or a Warehouse whose role is not `STANDARD`; or a relation field is not empty and the edited Warehouse is in the trash or its next `stock_role` is not `STANDARD`. "Next" means the value of the request, else the locked value. The message names the slugs. No type rule applies (decision l, 2026-12-04) | implemented (docs/plans/2026-12-04-item-stock-s7c1.md, T29 `85c5f0b87`) |
| 409 | `WAREHOUSE_HAS_SUPPLY` | BR5, BR6: a soft delete or a trash clean while a relation names the Warehouse (BR5); a stock role change away from `STANDARD` while a relation remains (BR6). For a role change, the check reads the relations that remain after the relation fields of the same request; it also runs for a request without a relation field. The message names the related Warehouses and says to remove the relation first. The type case (BR8) is retired (decision l, 2026-12-04) | implemented |
| 409 | `CONFLICT` (exists) | The relation rows changed three times while the save locked them ("Relasi gudang sedang berubah, coba lagi"), or the Warehouse has more than 1000 relation rows ([flow.md](flow.md) → Lock set check) | implemented |
| 422 | `VALIDATION_ERROR` (exists) | More than 50 slugs, a duplicate slug, or a blank slug | implemented |
| 403 | `FORBIDDEN` (exists) | No `warehouse:update`, or no all-Warehouse access (access-scope BR6) | implemented |

## Contract changes

| Date | Change | Breaking (H06) | Plan |
|---|---|---|---|
| 2026-11-22 | New `UpdateWarehouseSchema` (`RequestWarehouseSchema.partial()` plus the optional `supplied_from_warehouse_slugs` and `supplies_to_warehouse_slugs`) for `PUT` only; `RequestWarehouseSchema` does not change; `ResponseWarehouseSchema` gains the optional `supplied_from` and `supplies_to` (new schema of one related Warehouse) | no (additive, optional) | [plan](../../../plans/2026-11-22-warehouse-transfer-scope-supply.md) |
| 2026-11-22 | New error codes `WAREHOUSE_SUPPLY_INVALID` (400) and `WAREHOUSE_HAS_SUPPLY` (409) | no | [plan](../../../plans/2026-11-22-warehouse-transfer-scope-supply.md) |
| 2026-11-22 | The integration Warehouse API does not change: its own schemas (`packages/shared/src/integration/warehouse/warehouse.schema.ts`) get no relation field | no | [plan](../../../plans/2026-11-22-warehouse-transfer-scope-supply.md) |
| 2026-12-04 | Decision l: `WAREHOUSE_SUPPLY_INVALID` no longer answers the type rule, and `WAREHOUSE_HAS_SUPPLY` no longer answers a type removal (BR8). No field and no code is removed | no (a refusal is removed; no field changes) | [plan](../../../plans/2026-12-04-item-stock-s7c1.md) |

## Main mark (S4-2)

Status: planned (S4-2), phase P1. README BR9–BR13. One new route; the other rows change existing endpoints.
Consumers: Detail Gudang header ("Jadikan Gudang Utama" dialog, badge), the Gudang list badge
([ui.md](ui.md) → Revision 2026-12-15), and the destination readers of Purchase and QC
([po-qc-items api.md](../../purchase/po-qc-items/api.md#changed-endpoints-s4-2)).

| Method | Path | Change | Permission | Success | Errors | Status |
|---|---|---|---|---|---|---|
| POST | `/api/app/warehouse/:slug/main` | New. Body `{ main_kind: "RAW_MATERIAL" \| "FINISH_GOODS" }` (required, not null; a `null` answers 422 `VALIDATION_ERROR`, so no request clears a mark, BR10). Moves the mark of `main_kind` to this Warehouse in one transaction ([flow.md](flow.md#main-mark-move-s4-2)). A request for the mark that the Warehouse already holds returns 200 and changes nothing. Writes the activity log of the old and the new holder | `warehouse:update` and `warehouse:read` (the all scope, access-scope BR6), `forbidActAs` | 200, the Warehouse detail | 401, 403, 404; 422 `WAREHOUSE_MAIN_INVALID` (trashed, not `STANDARD`, type list lacks the type, or the Warehouse holds the other mark, BR9); 409 `WAREHOUSE_HAS_SUPPLY` (the Warehouse has "Dipasok dari" rows; the message names the suppliers, BR12); 409 `CONFLICT` (the holder changed three times during the lock, "Gudang utama sedang berubah, coba lagi") | planned (S4-2) |
| GET | `/api/app/warehouse`, `/api/app/warehouse/:slug` | Additive response field `main_kind` (null or the type). The list is unchanged otherwise | unchanged | 200 | unchanged | planned (S4-2) |
| PUT | `/api/app/warehouse/:slug` | (1) `supplies_to_warehouse_slugs` that names a holder as a receiver answers 400 `WAREHOUSE_SUPPLY_INVALID` (BR12). (2) A holder that removes the type of its mark or changes its `stock_role` answers 409 `WAREHOUSE_MAIN_LOCKED` (BR13). (3) A change of `stock_role` to `QC_INCOMING` while another QC_INCOMING row exists answers 409 `WAREHOUSE_QC_INCOMING_EXISTS` (po-qc-items BR35). The body takes no `main_kind`: the update schema strips it, as it does any unknown key | unchanged | 200 | adds 409 | planned (S4-2) |
| POST | `/api/app/warehouse` | A create with `stock_role` `QC_INCOMING` while one exists answers 409 `WAREHOUSE_QC_INCOMING_EXISTS` (BR35, AC47). The create takes no `main_kind` | unchanged | 201 | adds 409 | planned (S4-2) |
| DELETE | `/api/app/warehouse/:slug` | A holder answers 409 `WAREHOUSE_MAIN_LOCKED` "Pindahkan gudang utama dulu" (BR13) | unchanged | 200 | adds 409 | planned (S4-2) |
| PATCH | `/api/app/warehouse/restore/:slug` | No change. The partial unique counts trashed rows, so a restored QC_INCOMING row is still the only one. A restored row has no mark | unchanged | unchanged | unchanged | planned (S4-2, no change) |
| GET | `/api/app/warehouse/transfer/warehouse-options?purpose=destination` | No code change: a holder has no "Dipasok dari" row, so it is never a GOOD destination; the REVERSE route of REJECT and RETURN stays (item-stock BR71) | unchanged | unchanged | unchanged | planned (S4-2, no change) |

Error cases (S4-2):

| Status | `code` | When | Status |
|---|---|---|---|
| 422 | `WAREHOUSE_MAIN_INVALID` | BR9: the target is trashed, not `STANDARD`, lacks the type of the mark, or holds the other mark | planned (S4-2) |
| 409 | `WAREHOUSE_MAIN_LOCKED` | BR13: soft delete, type removal, or `stock_role` change of a holder | planned (S4-2) |
| 409 | `WAREHOUSE_HAS_SUPPLY` (exists) | BR12: a mark set on a Warehouse with "Dipasok dari" rows | planned (S4-2) |
| 400 | `WAREHOUSE_SUPPLY_INVALID` (exists) | BR12: a relation save names a holder as the receiver | planned (S4-2) |
| 409 | `WAREHOUSE_QC_INCOMING_EXISTS` | po-qc-items BR35: a create or a role change to `QC_INCOMING` while one exists; also the mapped P2002 of `warehouses_one_qc_incoming_key` | planned (S4-2) |
| 409 | `WAREHOUSE_MAIN_NOT_SET` | po-qc-items BR34, answered by the Purchase and QC saves, not by this module | planned (S4-2) |

Contract changes (S4-2): `ResponseWarehouseSchema` adds `main_kind` (optional nullable, additive, no H06 break); a new
request schema `RequestWarehouseMainSchema`; the error codes above. The integration Warehouse API does not change.
