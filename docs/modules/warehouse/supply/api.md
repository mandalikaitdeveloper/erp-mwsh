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

Status: implemented ([S4-2a](../../../plans/2026-12-15-item-s4-2a-warehouse-main.md)), phase P1. README BR9–BR13. One new route; the other rows change existing endpoints.
Consumers: Detail Gudang header ("Jadikan Gudang Utama" dialog, badge), the Gudang list badge
([ui.md](ui.md) → Revision 2026-12-15), and the destination readers of Purchase and QC
([po-qc-items api.md](../../purchase/po-qc-items/api.md#changed-endpoints-s4-2)). Data: [data.md](data.md#main-mark-s4-2);
lock order: [flow.md](flow.md#main-mark-move-s4-2).

### `POST /api/app/warehouse/:slug/main`

| Part | Contract |
|---|---|
| Purpose | Move the mark of one type to this Warehouse in one transaction (BR10). The design uses one action route, not a `main_kind` field on `PUT`: the move also writes the old holder, and it has its own lock set and errors |
| Route chain | `requirePerm("warehouse:read")` (not scoped), `requirePerm("warehouse:update")`, `forbidActAs`, `validate("param", ParamWarehouseSchema)`, `validate("json", RequestWarehouseMainSchema)`, handler |
| Permission | The existing `warehouse:update` with `warehouse:read` and the all scope (access-scope BR6), as the type and role edits of `PUT`. No new key: the mark is master data of the Warehouse, and the same administrator edits the type and the role that BR9 checks. The all scope is needed because the move also changes the old holder, which can be outside a scoped list. An act-as session sets no mark (S14) |
| Request body | `RequestWarehouseMainSchema` = strict object `{ main_kind: "RAW_MATERIAL" \| "FINISH_GOODS" }` (`WarehouseType` values; the UI labels RM and FG). Required, not null. An unknown key, a `null`, or another value answers 422 `VALIDATION_ERROR`, so no request clears a mark (BR10) |
| Version and idempotency | No `expected_version` and no `idempotency_key`. The Warehouse master has neither (`warehouse.schema.ts`). The move is idempotent by state: a repeat of a committed request finds the target already holding the mark and returns 200 with no write. A parallel move is serialized by the lock retry (flow.md step 3) |
| Response | 200, `sendSuccess` with `ResponseWarehouseSchema` of the target (with `main_kind`), the same shape as `GET /api/app/warehouse/:slug` |
| Activity log | One entry for the new holder and one for the old holder (none when the mark had no holder), with `main_kind` before and after (S02) |

Validation order (flow.md → Main mark move):

1. Body: 422 `VALIDATION_ERROR`.
2. Target in scope and not the system row: else 404.
3. Lock the target and the current holder; the holder changed three times: 409 `CONFLICT` "Gudang utama sedang berubah, coba lagi".
4. Target already holds this mark: 200, no write.
5. Target is trashed, not `STANDARD`, lacks the type in its type list, or holds the other mark: 422 `WAREHOUSE_MAIN_INVALID` (BR9).
6. Target has "Dipasok dari" rows (a `warehouse_supplies` row as the receiver): 409 `WAREHOUSE_HAS_SUPPLY`, the message names the suppliers (BR12).
7. Clear the old holder, set the target. A P2002 of `warehouses_one_main_per_kind_key` maps to 409 `CONFLICT`.

### Changed endpoints

| Method | Path | Change | Permission | Success | Errors | Status |
|---|---|---|---|---|---|---|
| GET | `/api/app/warehouse`, `/api/app/warehouse/:slug` | Additive response field `main_kind` (null or the type). The list is unchanged otherwise | unchanged | 200 | unchanged | implemented ([S4-2a](../../../plans/2026-12-15-item-s4-2a-warehouse-main.md)) |
| PUT | `/api/app/warehouse/:slug` | Guards on a holder (BR13), checked under the existing row lock with the next values of the request: (1) a `type` list without the type of its mark: 409 `WAREHOUSE_MAIN_LOCKED`; (2) a `stock_role` change: 409 `WAREHOUSE_MAIN_LOCKED`. Relation guard (BR12): `supplies_to_warehouse_slugs` of another Warehouse that names a holder, or `supplied_from_warehouse_slugs` of a holder that is not empty: 400 `WAREHOUSE_SUPPLY_INVALID`, the message names the holder. Role guard (po-qc-items BR35): a change of `stock_role` to `QC_INCOMING` while another QC_INCOMING row exists, live or trashed: 409 `WAREHOUSE_QC_INCOMING_EXISTS`. The body takes no `main_kind`: `UpdateWarehouseSchema` is not strict and drops it, as any unknown key, so `PUT` never sets or clears a mark | unchanged (`warehouse:update` and `warehouse:read`) | 200 | adds 409 `WAREHOUSE_MAIN_LOCKED`, 409 `WAREHOUSE_QC_INCOMING_EXISTS`; 400 `WAREHOUSE_SUPPLY_INVALID` gets the holder case | implemented ([S4-2a](../../../plans/2026-12-15-item-s4-2a-warehouse-main.md)) |
| POST | `/api/app/warehouse` | A create with `stock_role` `QC_INCOMING` while one exists answers 409 `WAREHOUSE_QC_INCOMING_EXISTS` (BR35, AC47). The create takes no `main_kind` (dropped as an unknown key) | unchanged | 201 | adds 409 | implemented ([S4-2a](../../../plans/2026-12-15-item-s4-2a-warehouse-main.md)) |
| DELETE | `/api/app/warehouse/:slug` | Trash guard: a holder answers 409 `WAREHOUSE_MAIN_LOCKED` "Pindahkan gudang utama dulu" (BR13). `/api/app/warehouse/clean` needs no change: a holder is never in the trash | unchanged | 200 | adds 409 | implemented ([S4-2a](../../../plans/2026-12-15-item-s4-2a-warehouse-main.md)) |
| PATCH | `/api/app/warehouse/restore/:slug` | No change. The partial unique counts trashed rows, so a restored QC_INCOMING row is still the only one. A restored row has no mark | unchanged | unchanged | unchanged | implemented ([S4-2a](../../../plans/2026-12-15-item-s4-2a-warehouse-main.md), no change) |
| GET | `/api/app/purchase/tracking/destination-warehouses`, `/api/app/qc/incoming/destination-warehouses` | Owned by po-qc-items. The shared reader (`qc/internal/destination-warehouse.shared.ts:10-23`) returns only the live holders of a mark, at most two rows `{ slug, name, kind }`, `kind` from `main_kind` (RAW_MATERIAL → `RM`, FINISH_GOODS → `FG`). No holder: an empty list. Same keys and row shape | unchanged (`purchase:tracking:read`; `qc:incoming:read`) | 200 | unchanged | implemented ([S4-2a](../../../plans/2026-12-15-item-s4-2a-warehouse-main.md)) |
| GET | `/api/app/warehouse/transfer/warehouse-options?purpose=destination` | No code change: a holder has no "Dipasok dari" row, so it is never a GOOD destination; the REVERSE route of REJECT and RETURN stays (item-stock BR71) | unchanged | unchanged | unchanged | implemented ([S4-2a](../../../plans/2026-12-15-item-s4-2a-warehouse-main.md), no change) |

### Error cases (S4-2)

| Status | `code` | Message | When | Status |
|---|---|---|---|---|
| 422 | `WAREHOUSE_MAIN_INVALID` | "Gudang ini tidak dapat menjadi gudang utama untuk tipe ini" | BR9: the target is trashed, not `STANDARD`, lacks the type of the mark, or holds the other mark | implemented ([S4-2a](../../../plans/2026-12-15-item-s4-2a-warehouse-main.md)) |
| 409 | `WAREHOUSE_MAIN_LOCKED` | "Pindahkan gudang utama dulu" | BR13: soft delete, type removal, or `stock_role` change of a holder | implemented ([S4-2a](../../../plans/2026-12-15-item-s4-2a-warehouse-main.md)) |
| 409 | `WAREHOUSE_HAS_SUPPLY` (exists) | names the suppliers | BR12: a mark set on a Warehouse with "Dipasok dari" rows | implemented ([S4-2a](../../../plans/2026-12-15-item-s4-2a-warehouse-main.md)) |
| 400 | `WAREHOUSE_SUPPLY_INVALID` (exists) | names the holder | BR12: a relation save names a holder as the receiver, from either side | implemented ([S4-2a](../../../plans/2026-12-15-item-s4-2a-warehouse-main.md)) |
| 409 | `WAREHOUSE_QC_INCOMING_EXISTS` | "Gudang QC sudah ada" | po-qc-items BR35: a create or a role change to `QC_INCOMING` while one exists; also the mapped P2002 of `warehouses_one_qc_incoming_key` | implemented ([S4-2a](../../../plans/2026-12-15-item-s4-2a-warehouse-main.md)) |
| 409 | `CONFLICT` (exists) | "Gudang utama sedang berubah, coba lagi" | The holder changed three times during the move lock, or the P2002 of `warehouses_one_main_per_kind_key` | implemented ([S4-2a](../../../plans/2026-12-15-item-s4-2a-warehouse-main.md)) |
| 409 | `WAREHOUSE_MAIN_NOT_SET` | "Gudang utama belum diatur" | po-qc-items BR34, answered by the shipment save and the `Penyerahan` submit, not by this module and not by `Terima Fisik` | implemented ([S4-2b](../../../plans/2026-12-15-item-s4-2b-qc-warehouse.md)) |

Contract changes (S4-2): `ResponseWarehouseSchema` adds `main_kind` (optional nullable, additive, no H06 break); a new
request schema `RequestWarehouseMainSchema`; the error codes above. The integration Warehouse API does not change.
