# Inventory Stock Condition — Condition Balances and Condition Documents

## 0. Meta

- Base: `/api/app/inventory/stock-condition`. Source: `src/modules/application/inventory/stock-condition/`.
- Contract: `packages/shared/src/inventory/stock-condition/stock-condition.schema.ts`. The BE file `stock-condition.schema.ts` re-exports it.
- Shared enums: `packages/shared/src/enums.ts`. Permission registry: `packages/shared/src/rbac/permissions.ts`.
- Posting helper: `src/lib/stock-ledger.ts` (`postStockEntries`, `lockStockWarehouse`, `lockStockItem`, `stockRequestHash`).
- Spec: `docs/superpowers/specs/2026-10-16-inventory-stock-condition-design.md`. Contract: `docs/superpowers/contracts/2026-10-16-qc-stock-contract.md`.
- Plan: `docs/superpowers/plans/2026-10-16-inventory-stock-condition-plan.md`.
- Prisma models: `RMStock`, `FGStock`, `StockMovement`, `StockConditionDocument`, `StockDocumentAttachment`, `Warehouse.stock_role`.
- Migrations: `20261016043000_inventory_stock_condition`, `20261016050000_stock_condition_indexes`.

Each RM and FG balance row now has a stock condition. RM uses `GOOD`, `HOLD`, and `REJECT`. FG uses `GOOD` and `REJECT` only.
A condition document records one move of qty between two conditions at one location.
This scope gives read-only access to these documents. The owning modules create them: FG reject (`../fg/stock/reject/README.md`) and the later QC plan.

## 1. Scope and features

| Feature | Endpoint or behavior |
| --- | --- |
| List condition documents (RM and FG) | `GET /inventory/stock-condition` |
| Detail of one condition document | `GET /inventory/stock-condition/:slug` |
| Condition balances on RM and FG stock reads | §7.1 (changed existing endpoints) |
| `idempotency_key` on RM and FG adjust | §7.2 |
| Import format with `CONDITION` | §7.3 |
| Warehouse `stock_role` | §7.4 |
| Condition balances on outlet stock | §7.5 |

Out of scope:

- Create, reverse, or attachment routes on this base path. FG reject owns them. QC owns RM `HOLD` postings.
- A frontend page for this endpoint. The FE track has no consumer of `GET /inventory/stock-condition` (see `frontend-integration.md`).
- Physical transfer between locations. A condition document keeps the qty at the same location.
- Price and PO document references. The response is an inventory-only projection.

## 2. Architecture and flow

| Layer | File |
| --- | --- |
| Route | `stock-condition.route.ts`: two GET routes, each with `requirePerm(inventory:stock-condition:read)` and `validate` |
| Controller | `stock-condition.controller.ts`: `listHandler`, `detailHandler`, both `sendSuccess(..., 200)` |
| Service | `stock-condition.service.ts`: `list`, `detail`, `toResponses` (batch lookup of item and location identity) |
| Schema | `stock-condition.schema.ts`: re-export of the shared contract |

```mermaid
flowchart LR
    A[Owning module: FG reject or QC] -->|one transaction| B[StockConditionDocument]
    A -->|postStockEntries| C[(rm_stocks / fg_stocks per condition)]
    A -->|postStockEntries| D[(stock_movements with condition_document_id)]
    E[GET /inventory/stock-condition] --> F[stock-condition.service list/detail]
    F --> B
    F --> D
```

Posting rules in `postStockEntries` (`src/lib/stock-ledger.ts`):

- Each entry is a signed delta for one `(entity, location, condition, period_month)`.
- A month without its own row opens at the latest earlier balance of the same condition. Every later row of that condition moves by the same delta.
- The current balance and every later balance must stay at 0 or more. If not, the full posting fails with `STOCK_INSUFFICIENT`.
- FG entries with `HOLD` fail with `STOCK_CONDITION_INVALID`.
- Lock order: document locks, then the warehouse row (`FOR SHARE`), then the item row (`FOR UPDATE`), then the balance rows in a stable order.

## 3. DTO / schema (SSOT)

Source: `packages/shared/src/inventory/stock-condition/stock-condition.schema.ts` (verbatim).

```ts
import { z } from "zod";
import { zDate, zQueryNumber } from "../../lib/boundary.js";
import { PurchaseNonnegativeDecimalSchema, PurchaseQuantitySchema } from "../../purchase/po/po.schema.js";
import {
  ConditionDocumentOperationEnumSchema,
  ConditionDocumentStatusEnumSchema,
  FGStockConditionEnumSchema,
  MOVEMENT_LOCATION_TYPE,
  MOVEMENT_TYPE,
  RMStockConditionEnumSchema,
} from "../../enums.js";

// ─── Shared stock primitives (contract §2) ─────────────────────────────
// RM command quantities reuse the Purchase quantity rules (Decimal(18,2)).
export const RMStockQuantitySchema = PurchaseQuantitySchema;
export type RMStockQuantityDTO = z.infer<typeof RMStockQuantitySchema>;
export const RMStockNonnegativeQuantitySchema = PurchaseNonnegativeDecimalSchema;
export type RMStockNonnegativeQuantityDTO = z.infer<typeof RMStockNonnegativeQuantitySchema>;

export const FGStockQuantitySchema = z.number().int("Qty FG harus bilangan bulat").positive("Qty harus > 0").max(1_000_000_000);
export type FGStockQuantityDTO = z.infer<typeof FGStockQuantitySchema>;
export const FGStockNonnegativeQuantitySchema = z.number().int("Qty FG harus bilangan bulat").min(0).max(1_000_000_000);
export type FGStockNonnegativeQuantityDTO = z.infer<typeof FGStockNonnegativeQuantitySchema>;

// Response balances (one balance row or an aggregate such as a location sum or an outlet total)
// do not have the 1,000,000,000 command cap. They stop at the safe integer limit of a JS number.
// The two-decimal check uses toFixed: the multiply-and-round check rejects valid values above 10,000,000.
const hasTwoDecimals = (value: number): boolean => Number(value.toFixed(2)) === value;
export const RMStockBalanceQuantitySchema = z
  .number()
  .finite()
  .min(0)
  .max(Number.MAX_SAFE_INTEGER)
  .refine(hasTwoDecimals, "Maksimal 2 angka desimal");
export type RMStockBalanceQuantityDTO = z.infer<typeof RMStockBalanceQuantitySchema>;
export const FGStockBalanceQuantitySchema = z.number().int("Qty FG harus bilangan bulat").min(0).max(Number.MAX_SAFE_INTEGER);
export type FGStockBalanceQuantityDTO = z.infer<typeof FGStockBalanceQuantitySchema>;

const isCalendarDate = (value: string): boolean => {
  const [year, month, day] = value.split("-").map(Number);
  if (year === undefined || month === undefined || day === undefined) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
};

// Business date: YYYY-MM-DD calendar date; the service checks the correction window.
export const StockBusinessDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal YYYY-MM-DD")
  .refine(isCalendarDate, "Tanggal tidak valid");
export type StockBusinessDateDTO = z.infer<typeof StockBusinessDateSchema>;

export const StockReasonSchema = z.string().trim().min(1, "Alasan wajib diisi").max(500, "Alasan maksimal 500 karakter");
export type StockReasonDTO = z.infer<typeof StockReasonSchema>;
export const StockNotesSchema = z.string().trim().max(2000, "Catatan maksimal 2.000 karakter");
export type StockNotesDTO = z.infer<typeof StockNotesSchema>;

export const StockSlugSchema = z.string().trim().min(1, "Slug wajib diisi").max(255, "Slug maksimal 255 karakter");
export type StockSlugDTO = z.infer<typeof StockSlugSchema>;

// Location identity: server resolves location_type + slug; responses carry both.
export const StockConditionLocationSchema = z.object({
  type: z.enum(MOVEMENT_LOCATION_TYPE),
  slug: z.string(),
  name: z.string(),
});
export type StockConditionLocationDTO = z.infer<typeof StockConditionLocationSchema>;

export const StockConditionDocumentReferenceSchema = z.object({
  slug: z.string(),
  document_number: z.string(),
});
export type StockConditionDocumentReferenceDTO = z.infer<typeof StockConditionDocumentReferenceSchema>;

// ─── Response: condition document (inventory-only projection) ──────────
const balance = (qty: z.ZodType<number>) => z.object({ before: qty, after: qty });

const documentFields = {
  slug: z.string(),
  document_number: z.string(),
  version: z.number().int().positive(),
  status: ConditionDocumentStatusEnumSchema,
  operation: ConditionDocumentOperationEnumSchema,
  item: z.object({ slug: z.string(), code: z.string().nullable(), name: z.string() }),
  location: StockConditionLocationSchema,
  occurred_on: StockBusinessDateSchema,
  reason: z.string(),
  notes: z.string().nullable(),
  posting_group_id: z.uuid(),
  reversal_of: StockConditionDocumentReferenceSchema.nullable(),
  reversed_by: StockConditionDocumentReferenceSchema.nullable(),
  created_by: z.string(),
  created_at: zDate,
};

const movement = <C extends typeof RMStockConditionEnumSchema | typeof FGStockConditionEnumSchema>(
  condition: C,
  qty: z.ZodType<number>,
  balanceQty: z.ZodType<number>,
) => z.object({ stock_condition: condition, type: z.enum(MOVEMENT_TYPE), qty, qty_before: balanceQty, qty_after: balanceQty });

export const ResponseStockConditionSchema = z.discriminatedUnion("entity_type", [
  z.object({
    ...documentFields,
    entity_type: z.literal("RM"),
    from_condition: RMStockConditionEnumSchema,
    to_condition: RMStockConditionEnumSchema,
    qty: RMStockQuantitySchema,
    balances: z.object({ from: balance(RMStockBalanceQuantitySchema), to: balance(RMStockBalanceQuantitySchema) }),
    movements: z.array(movement(RMStockConditionEnumSchema, RMStockNonnegativeQuantitySchema, RMStockBalanceQuantitySchema)),
  }),
  z.object({
    ...documentFields,
    entity_type: z.literal("FG"),
    from_condition: FGStockConditionEnumSchema,
    to_condition: FGStockConditionEnumSchema,
    qty: FGStockQuantitySchema,
    balances: z.object({ from: balance(FGStockBalanceQuantitySchema), to: balance(FGStockBalanceQuantitySchema) }),
    movements: z.array(movement(FGStockConditionEnumSchema, FGStockNonnegativeQuantitySchema, FGStockBalanceQuantitySchema)),
  }),
]);
export type ResponseStockConditionDTO = z.infer<typeof ResponseStockConditionSchema>;

// ─── Query / Param ──────────────────────────────────────────────────────
export const STOCK_CONDITION_SORT_KEYS = ["created_at", "occurred_on", "document_number"] as const;

export const QueryStockConditionSchema = z.object({
  search: z.string().trim().max(100, "Pencarian maksimal 100 karakter").transform((value) => value || undefined).optional(),
  entity_type: z.enum(["RM", "FG"]).optional(),
  status: ConditionDocumentStatusEnumSchema.optional(),
  operation: ConditionDocumentOperationEnumSchema.optional(),
  location_type: z.enum(MOVEMENT_LOCATION_TYPE).optional(),
  location_slug: StockSlugSchema.optional(),
  item_slug: StockSlugSchema.optional(),
  date_from: StockBusinessDateSchema.optional(),
  date_to: StockBusinessDateSchema.optional(),
  page: zQueryNumber.pipe(z.number().int().min(1, "Halaman minimal 1")).default(1),
  take: zQueryNumber.pipe(z.number().int().min(1, "Jumlah per halaman minimal 1").max(100, "Jumlah per halaman maksimal 100")).default(25),
  sortBy: z.enum(STOCK_CONDITION_SORT_KEYS).default("created_at"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
});
export type QueryStockConditionDTO = z.infer<typeof QueryStockConditionSchema>;

export const ParamStockConditionSchema = z.object({
  slug: StockSlugSchema,
});
export type ParamStockConditionDTO = z.infer<typeof ParamStockConditionSchema>;
```

### 3.1 Response fields

| Field | Type | Meaning |
| --- | --- | --- |
| `slug` | string | Public identifier (`scd-<uuid>`). The URL uses it. |
| `document_number` | string | `RJF-YYYYMM-NNNNN` for an FG reject, `RJR-YYYYMM-NNNNN` for its reversal. The month is the UTC month of the create. |
| `version` | integer > 0 | Optimistic-lock version. A reversal or an attachment change adds 1. |
| `status` | `POSTED` or `REVERSED` | `REVERSED` after a reversal document exists. |
| `operation` | `RECLASSIFY` or `REVERSAL` | A reversal has `reversal_of`. |
| `entity_type` | `RM` or `FG` | Discriminator of the union. |
| `item` | `{ slug, code, name }` | RM: `code` is the barcode (can be `null`). FG: `code` is the FG code. |
| `location` | `{ type, slug, name }` | `type` is `WAREHOUSE` or `OUTLET`. |
| `from_condition`, `to_condition` | condition | FG never has `HOLD`. The two values are never equal (database CHECK). |
| `qty` | number > 0 | RM: 2 decimals. FG: integer. |
| `occurred_on` | `YYYY-MM-DD` | Business date. |
| `reason`, `notes` | string, string or `null` | Reason has 1–500 characters. Notes have at most 2,000 characters. |
| `balances.from`, `balances.to` | `{ before, after }` | Balance of each condition before and after the posting, from the movement rows. |
| `movements[]` | `{ stock_condition, type, qty, qty_before, qty_after }` | Movement rows of the posting, in id order. |
| `posting_group_id` | UUID | Shared by the document and its movements. |
| `reversal_of`, `reversed_by` | `{ slug, document_number }` or `null` | Link between an original and its reversal. |
| `created_by` | string | Actor email. |
| `created_at` | Date | ISO string on the wire. `zDate` changes it to `Date`. |

The response does not include internal IDs, `idempotency_key`, `request_hash`, `source_type`, or `source_id`.

### 3.2 Enums from `@erp/shared/enums`

| Constant | Values | Use |
| --- | --- | --- |
| `StockCondition` | `GOOD`, `HOLD`, `REJECT` | Database enum |
| `RMStockCondition` | `GOOD`, `HOLD`, `REJECT` | RM wire subset |
| `FGStockCondition` | `GOOD`, `REJECT` | FG wire subset |
| `WarehouseStockRole` | `STANDARD`, `QC_INCOMING` | `Warehouse.stock_role` |
| `ConditionDocumentStatus` | `POSTED`, `REVERSED` | Document status |
| `ConditionDocumentOperation` | `RECLASSIFY`, `REVERSAL` | Document operation |

The `*EnumSchema` wrappers and `*DTO` types for these constants are in the same file.

## 4. Routing

| Method | Path | Permission | Input | Success | Main errors |
| --- | --- | --- | --- | --- | --- |
| GET | `/inventory/stock-condition` | `inventory:stock-condition:read` | Query `QueryStockConditionSchema` | 200 `PaginatedResponse<ResponseStockConditionDTO, QueryStockConditionDTO>` | 401, 403, 422 |
| GET | `/inventory/stock-condition/:slug` | `inventory:stock-condition:read` | Param `ParamStockConditionSchema` | 200 `ResponseStockConditionDTO` | 401, 403, 404, 422 |

Query rules (service `list`):

- `search` matches the start of `document_number`. The service changes it to upper case.
- `location_slug` matches a warehouse slug or an outlet slug. `location_type` limits the match to one of them.
- `item_slug` matches an RM slug or an FG slug. An unknown slug returns an empty list.
- `date_from` and `date_to` filter `occurred_on`, both inclusive.
- The sort has a second key `created_at` in the same direction.

## 5. Database and index

See `apps/api/docs/DATABASE.md` §Stock Condition for the full models, CHECK constraints, and indexes. Main points:

- `rm_stocks` and `fg_stocks` have `stock_condition` (default `GOOD`). The unique key is `(item, location_id, stock_condition, period_month)`.
- `stock_movements` has `stock_condition`, `posting_group_id`, `condition_document_id`, and the adjust idempotency columns.
- `stock_condition_documents` has `@@unique([idempotency_scope, idempotency_key])`, `reversal_of_id @unique`, and indexes on `occurred_on` and `(entity_type, occurred_on)`.
- The migration backfills all legacy rows as `GOOD`. The CHECK `qty >= 0` fails the migration when a legacy balance is negative.

## 6. Error catalog

| HTTP | Code | Message | Trigger |
| --- | --- | --- | --- |
| 401 | `UNAUTHORIZED` | `Bearer token required`, `Invalid or expired access token`, or `Account not found` | No token, a token that is not valid, or an unknown account |
| 403 | `FORBIDDEN` | `Permission required: inventory:stock-condition:read` | The user does not have the key, or the account is not `ACTIVE` |
| 404 | `STOCK_DOCUMENT_NOT_FOUND` | `Dokumen kondisi stok tidak ditemukan` | Detail slug does not exist |
| 422 | `VALIDATION_ERROR` | `Validasi gagal` | Query or param does not match the schema (for example `take=101`) |

Errors of the changed endpoints are in §7.

## 7. Changes to existing endpoints

This section is a summary of the changes. The full current behavior is in the RM and FG stock scope documents:

- [`../rm/stock/README.md`](../rm/stock/README.md) and [`../fg/stock/README.md`](../fg/stock/README.md): stock read, adjust, and the stock import (section "Import pipeline (BullMQ)").
- [`../rm/stock/frontend-integration.md`](../rm/stock/frontend-integration.md) and [`../fg/stock/frontend-integration.md`](../fg/stock/frontend-integration.md): the FE contract for the same endpoints.

`../rm/import/README.md` and `../fg/import/README.md` document the RM and FG master-data import. They do not document the stock import.

### 7.1 RM and FG stock reads

`GET /inventory/rm/stock`, `GET /inventory/rm/stock/summary`, `GET /inventory/fg/stock`, and `GET /inventory/fg/stock/summary`:

| Field | RM | FG |
| --- | --- | --- |
| `good_qty` | yes | yes |
| `hold_qty` | yes | no (FG has no `HOLD`) |
| `reject_qty` | yes | yes |
| `physical_qty` | `GOOD + HOLD + REJECT` | `GOOD + REJECT` |
| `available_qty` | `GOOD` outside `QC_INCOMING` warehouses | `GOOD` outside `QC_INCOMING` warehouses |

- The fields are on each item, on each `locations[]` entry, and on each `months[]` entry of the summary.
- `total` (item), `locations[].qty`, and `months[].total_qty` keep their names. Their value is the physical total.
- `GOOD` in a `QC_INCOMING` warehouse counts in `good_qty` and `physical_qty`, but not in `available_qty`. Outlets are operational locations.
- New query `stock_condition`: RM accepts `GOOD`, `HOLD`, `REJECT`. FG accepts `GOOD`, `REJECT`. FG `HOLD` returns 422.
- The filter keeps items with a positive latest balance in that condition. The totals still show all conditions.

### 7.2 RM and FG adjust

`POST /inventory/rm/stock/adjust` and `POST /inventory/fg/stock/adjust`:

- `idempotency_key` (UUID) is required. A request without it returns 422 `VALIDATION_ERROR`.
- The body is a strict object. `stock_condition` and other unknown fields return 422. The adjust always targets `GOOD`.
- RM `qty` follows `PurchaseQuantitySchema`: 0.01 to 1,000,000,000, with a maximum of 2 decimals. FG `qty` is an integer more than 0.
- Response balances do not have the 1,000,000,000 command cap. RM balances use `RMStockBalanceQuantitySchema` (0 or more, a maximum of 2 decimals). FG balances use `FGStockBalanceQuantitySchema` (an integer of 0 or more). Both stop at `Number.MAX_SAFE_INTEGER`.
- The response has `replayed: boolean`.
- The first request returns 201 with `replayed: false` and writes one activity log.
- A retry with the same key and the same payload returns 200 with `replayed: true` and the first result. It does not write a second log.
- The same key with another payload returns 409 `IDEMPOTENCY_CONFLICT`. The key scope is per actor.
- A `QC_INCOMING` warehouse returns 400 `WAREHOUSE_STOCK_ROLE_INVALID`.
- An OUT that makes `GOOD` less than 0 now or in a later month returns 400 `STOCK_INSUFFICIENT`.
- FG `location_slug` is an FG warehouse slug or an outlet `code`.

### 7.3 Import format with CONDITION

`POST /inventory/{rm|fg}/stock/import/preview`, `GET .../preview/:import_id`, `POST .../execute`, `GET .../status/:import_id`:

| Kind | Required header | CONDITION values |
| --- | --- | --- |
| RM | `BARCODE`, `LOCATION`, `CONDITION`, `QTY` | `GOOD`, `HOLD`, `REJECT` |
| FG | `CODE`, `LOCATION`, `CONDITION`, `QTY` | `GOOD`, `REJECT` |

- A file without one of the four headers returns 400 `BAD_REQUEST`. The message is `Format file harus BARCODE/LOCATION/CONDITION/QTY. Kolom tidak ditemukan: CONDITION` (FG: `CODE/...`).
- The old long format (`BARCODE,LOCATION,QTY`) and the old wide format (one column per location) are not accepted.
- `QTY` sets the absolute balance of that condition only. Other conditions at the same location do not change.
- `QTY 0` sets the condition balance to 0. An empty `QTY` cell skips the row.
- A row for a `QC_INCOMING` warehouse is invalid in the preview. The worker also skips such a row with a warning.
- A duplicate item, location, and condition in one file makes both rows invalid.
- FG `CONDITION HOLD` is invalid (`CONDITION wajib GOOD atau REJECT`).
- `execute` writes the balance of the target `period_month` only. It does not change the snapshots of later months.
- Status codes stay the same: preview 201, get preview 200, execute 202, status 200.

### 7.4 Warehouse `stock_role`

`/api/app/warehouse` (`RequestWarehouseSchema`, `ResponseWarehouseSchema`, `QueryWarehouseSchema`):

- Request: optional `stock_role` (`STANDARD` or `QC_INCOMING`). On create, the default is `STANDARD`.
- Response: `stock_role` is always present.
- Query: optional `stock_role` filter on the list.
- `QC_INCOMING` requires the type `RAW_MATERIAL`. If not, the service returns 400 `WAREHOUSE_STOCK_ROLE_INVALID` (`Gudang QC_INCOMING wajib bertipe RAW_MATERIAL`). The database CHECK `warehouses_qc_incoming_type_check` has the same rule.
- A role change after stock rows, movements, a PO destination, or a receipt exist returns 400 `WAREHOUSE_STOCK_ROLE_LOCKED`.
- The routes do not call `validateWarehouseStockRole`. The service check gives the 400 response.

### 7.5 Outlet stock

`GET /outlet/stock` and `GET /outlet/stock/:slug` add `good_qty`, `reject_qty`, `physical_qty`, and `available_qty` to each summary row, to `summary`, and to each detail item. `total_qty` and `qty` are the physical total (`GOOD + REJECT`). `available_qty` is `GOOD`.

## 8. Testing

| File | Scope |
| --- | --- |
| `packages/shared/src/inventory/stock-condition/stock-condition.schema.test.ts` | Enums, qty rules, text and date rules, response union, query and param |
| `src/test/inventory/stock-condition/stock-condition.routes.test.ts` | 401, 403, 200 with `safeParse` of the shared schema, RM projection |
| `src/test/inventory/stock-condition/stock-ledger.test.ts` | `postStockEntries`: reclassify, guards and rollback, periods, concurrency, first-row conflict |
| `src/test/migration/stock-condition.migration.test.ts` | Both migrations: schema, legacy data backfill, indexes |
| `src/test/forecast/stock-condition-availability.test.ts` | Forecast and planning readers use available `GOOD` |
| `src/test/inventory/{rm,fg}/stock/stock.service.test.ts`, `stock.routes.test.ts` | Condition balances, adjust idempotency |
| `src/test/inventory/{rm,fg}/stock/import/{service,bulk,worker}.test.ts` | CONDITION import |
| `src/test/warehouse/warehouse.service.test.ts` | `stock_role` rules |

Run from `apps/api` with the explicit test-slot environment (see `docs/conventions/testing-policy.md`):
`bun test --serial src/test/inventory/stock-condition src/test/migration/stock-condition.migration.test.ts`.

## 9. Add-feature checklist

1. Change the shared schema in `packages/shared` first, and add a schema test.
2. Write the failing service or route test (TDD), then change the service.
3. Post every balance change through `postStockEntries` in one transaction with its document.
4. Add a migration and an index for a new filter or sort column.
5. Update this README, `frontend-integration.md`, `DATABASE.md`, and the Postman folder.
6. Run `bun run typecheck` and the affected tests on the assigned test slot.

## 10. Cross-references

- FE contract: [frontend-integration.md](./frontend-integration.md).
- FG reject: [../fg/stock/reject/README.md](../fg/stock/reject/README.md).
- Database: [../../../DATABASE.md](../../../DATABASE.md).
- Global: [CONVENTIONS](../../../CONVENTIONS.md), [ERROR_HANDLING](../../../ERROR_HANDLING.md), [AUTH](../../../AUTH.md).
- UIT: [inventory stock condition FE UIT](../../../../../../docs/testing/inventory-stock-condition-fe-uit.md).
- Postman: folder `Inventory → Stock Condition`.
