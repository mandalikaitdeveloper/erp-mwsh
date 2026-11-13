# Inventory: RM Stock Monitoring

## 0. Meta

| | |
| --- | --- |
| **Base path** | `/api/app/inventory/rm/stock` |
| **Source** | `src/modules/application/inventory/rm/stock/` |
| **Tests** | `src/test/inventory/rm/stock/` |
| **Shared schema** | `packages/shared/src/inventory/rm/stock/stock.schema.ts`, `packages/shared/src/inventory/rm/stock/import/import.schema.ts` |
| **Prisma models** | `RMStock`, `StockMovement` (shared by RM and FG) |
| **Queue** | `QUEUES.RM_STOCK_IMPORT` (`rm-stock-import`) |
| **Worker** | `createRMStockImportWorker()` in `import/queue/rm-stock-import.worker.ts` |
| **Specs** | `docs/superpowers/specs/2026-07-16-fg-rm-stock-monitoring-design.md`, `docs/superpowers/specs/2026-07-20-fg-rm-stock-import-design.md`, `docs/superpowers/specs/2026-07-20-fg-rm-stock-monthly-history-design.md`, `docs/superpowers/specs/2026-10-16-inventory-stock-condition-design.md` |
| **Contract** | `docs/superpowers/contracts/2026-10-16-qc-stock-contract.md` |
| **Parent module** | [`../README.md`](../README.md) |

This scope shows the Raw Material stock per location and per month, and changes the `GOOD` balance with a manual adjust.
It also sets condition balances for one month from a CSV import.
Locations: Warehouses with the type `RAW_MATERIAL` only. RM has no outlet location.

---

## 1. Scope and features

| Feature | Endpoint |
| --- | --- |
| Stock list per location, as of one month | `GET /` |
| Stock summary, a month range per item (default 7 months, max 12) | `GET /summary` |
| Manual adjust of `GOOD` (IN/OUT) | `POST /adjust` |
| Import template download (CSV) | `GET /import/template` |
| Import preview (CSV) | `POST /import/preview` |
| Get the cached preview rows | `GET /import/preview/:import_id` |
| Import execute (async, BullMQ) | `POST /import/execute` |
| Import job status | `GET /import/status/:import_id` |

Out of scope:

- Stock card (movement history list) and movement correction.
- Stock transfer, goods receipt, and stock opname documents.
- Changes to `HOLD` or `REJECT` through adjust. The adjust always targets `GOOD`.
- Balances of a `QC_INCOMING` warehouse. Only QC documents change them.
- Sort by `total`. The total is a computed value, not a column.

---

## 2. Architecture and flow

### Balance model

- `rm_stocks` has one row for each RM item, location, `stock_condition`, and `period_month`.
- A write opens a month without its own row from the balance of the latest earlier month (carry-forward).
- A read takes the rows of the target `period_month` only; a month without its own row reads 0 (`docs/modules/inventory/rm-stock/README.md` BR1–BR5, since 2026-11-12). The list adds `last_balance` for that case (BR8).
- `physical_qty` is `GOOD + HOLD + REJECT`. `available_qty` is `GOOD` outside `QC_INCOMING` warehouses.
- `total`, `locations[].qty`, and `months[].total_qty` are the physical total.

### Adjust

```mermaid
sequenceDiagram
    actor FE
    participant Ctrl as stock.controller.ts
    participant Svc as stock.service.ts
    participant Ledger as lib/stock-ledger.ts
    participant DB as Postgres

    FE->>Ctrl: POST /inventory/rm/stock/adjust (idempotency_key)
    Ctrl->>Svc: adjust(body, { id, email })
    Svc->>DB: find the movement with the same scope and key
    alt same key and same payload
        Svc-->>Ctrl: first result, replayed true
        Ctrl-->>FE: 200 (no activity log)
    else same key and another payload
        Svc-->>FE: 409 IDEMPOTENCY_CONFLICT
    else new key
        Svc->>Svc: assertWithinCorrectionWindow(target month)
        Svc->>DB: BEGIN, find item and location
        Svc->>Ledger: lockStockWarehouse (QC_INCOMING returns 400)
        Svc->>Ledger: lockStockItem, then check the replay again
        Svc->>Ledger: postStockEntries(GOOD, delta)
        Ledger->>DB: update the target month and every later month, insert stock_movements
        DB-->>Svc: COMMIT
        Ctrl->>Ctrl: logActivity
        Ctrl-->>FE: 201, replayed false
    end
```

- The target month is `period_month`. If `period_month` is absent, the target month is the current UTC month.
- The target month must be the current month or one of the 6 months before it.
- `postStockEntries` adds the delta to the target month and to every later month of the same condition.
- A backdated adjust thus changes the `GOOD` balance of each later month too.
- If the target month or a later month becomes less than 0, the API returns 400 `STOCK_INSUFFICIENT`. Nothing changes.
- The idempotency scope is `RM_STOCK_ADJUST:<actor id>`. The same key from another actor is a new request.
- `request_hash` is a SHA-256 of `rm_slug`, `location_slug`, `period_month` (`null` if absent), `mode`, `qty`, and `reason`.
- An absent `period_month` and an explicit current month thus give two different payloads.
- The replay check runs before the correction window check. A retry of an old request returns 200 after its month leaves the window.
- A concurrent identical request that commits first gives its result to the second request.

### Import pipeline (BullMQ)

```mermaid
sequenceDiagram
    actor FE
    participant Svc as import.service.ts
    participant Redis
    participant Queue as BullMQ
    participant Worker as rm-stock-import.worker.ts
    participant DB as Postgres

    FE->>Svc: POST /import/preview (multipart file)
    Svc->>Svc: ParseCSV, header check, row check
    Svc->>Redis: save preview (rm:stock:import, TTL 300 s, owner = actor)
    Svc-->>FE: 201 { import_id, total, valid, invalid, rows, createdAt }
    FE->>Svc: POST /import/execute { import_id, period_month }
    Svc->>Svc: assertWithinCorrectionWindow(period_month)
    Svc->>Redis: SET lock NX EX 1800
    Svc->>Queue: add job (jobId = import_id, attempts 3)
    Svc-->>FE: 202 { import_id, jobId, state: queued }
    Queue->>Worker: process job
    Worker->>Redis: extend the cache TTL to 1800 s, read the preview
    Worker->>DB: one transaction for each row: set the condition balance of the target month
    Worker->>Redis: remove the cache and the lock
    FE->>Svc: GET /import/status/:import_id (poll)
    Svc-->>FE: 200 { state, progress, result }
```

- `QTY` sets the absolute balance of one condition at one location for the target `period_month`.
- The other conditions at that location do not change.
- The import writes the target month only. It does not change the rows of later months.
- The movement reason is `Stock Opname <month name> <year>`, for example `Stock Opname Oktober 2026`.
- If the new balance is equal to the current balance, the row counts as `unchanged`. No movement is written.
- `QTY 0` for a balance that is already 0, or that has no row, counts as `unchanged`.
- The worker parses each cached row again. A row that is not valid any more is skipped with a warning.
- The worker accepts only `STANDARD` warehouses. A warehouse that became `QC_INCOMING` after the preview is skipped with a warning.

### File map

```
src/modules/application/inventory/rm/stock/
├── stock.schema.ts              # re-export from @erp/shared
├── stock.service.ts             # list / summary / adjust
├── stock.controller.ts          # thin handlers, activity log
├── stock.route.ts               # Hono router
└── import/
    ├── import.schema.ts         # re-export from @erp/shared
    ├── import.service.ts        # preview / getPreview / execute / getStatus
    ├── import.controller.ts
    ├── import.route.ts          # mounted at rmStockRoute.route("/import", ...)
    ├── queue/
    │   ├── rm-stock-import.queue.ts   # enqueueRMStockImport, jobId = import_id
    │   └── rm-stock-import.worker.ts  # processRMStockImportJob, concurrency 1
    └── bulk/
        └── bulk.upsert.ts       # applyRMStockImport, one transaction for each row
src/lib/stock-ledger.ts          # lockStockWarehouse, lockStockItem, postStockEntries
```

---

## 3. DTO / schema (SSOT)

The source is `@erp/shared`. The backend file `stock.schema.ts` re-exports it.

```ts
// packages/shared/src/inventory/rm/stock/stock.schema.ts
import { z } from "zod";
import { zDate, zQueryNumber } from "../../../lib/boundary.js";
import { RMStockConditionEnumSchema } from "../../../enums.js";
import { RMStockBalanceQuantitySchema, RMStockQuantitySchema } from "../../stock-condition/stock-condition.schema.js";

const PeriodMonthSchema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Format YYYY-MM");

// ─── Query ────────────────────────────────────────────────────────────
export const QueryRMStockSchema = z.object({
    search: z.string().trim().optional(),
    location_slug: z.string().optional(),
    period_month: PeriodMonthSchema.optional(),
    stock_condition: RMStockConditionEnumSchema.optional(),
    page: zQueryNumber.pipe(z.number().int().min(1)).default(1),
    take: zQueryNumber.pipe(z.number().int().min(1).max(500)).default(25),
    sortBy: z.enum(["barcode", "name", "updated_at"]).default("updated_at"),
    sortOrder: z.enum(["asc", "desc"]).default("desc"),
});
export type QueryRMStockDTO = z.infer<typeof QueryRMStockSchema>;

// ─── Request: Adjust ───────────────────────────────────────────────────
// The server targets GOOD; the strict object rejects stock_condition.
export const RequestAdjustRMStockSchema = z.strictObject({
    rm_slug: z.string().min(1, "RM slug wajib diisi"),
    location_slug: z.string().min(1, "Lokasi slug wajib diisi"),
    period_month: PeriodMonthSchema.optional(),
    mode: z.enum(["IN", "OUT"]),
    qty: RMStockQuantitySchema,
    reason: z.string().min(1).max(255, "Reason wajib diisi (maks 255)"),
    idempotency_key: z.uuid("Idempotency key harus UUID"),
});
export type RequestAdjustRMStockDTO = z.input<typeof RequestAdjustRMStockSchema>;

// ─── Condition balances (contract §3) ──────────────────────────────────
// physical = GOOD + HOLD + REJECT. available = GOOD on an operational (STANDARD) warehouse.
const rmBalances = {
    good_qty: RMStockBalanceQuantitySchema,
    hold_qty: RMStockBalanceQuantitySchema,
    reject_qty: RMStockBalanceQuantitySchema,
    physical_qty: RMStockBalanceQuantitySchema,
    available_qty: RMStockBalanceQuantitySchema,
};

// ─── Response: List item ───────────────────────────────────────────────
// total and locations[].qty keep their meaning: the physical total.
export const ResponseRMStockSchema = z.object({
    slug: z.string(),
    barcode: z.string().nullable(),
    name: z.string(),
    total: z.number(),
    ...rmBalances,
    locations: z.array(
        z.object({
            location_code: z.string(),
            location_name: z.string(),
            qty: z.number(),
            ...rmBalances,
        }),
    ),
    updated_at: zDate.nullable(),
});
export type ResponseRMStockDTO = z.infer<typeof ResponseRMStockSchema>;

// ─── Response: Paginated list wrapper (shared BE↔FE contract) ──────────
export const ResponseRMStockListSchema = z.object({
    items: z.array(ResponseRMStockSchema),
    total: z.number().int(),
    page: z.number().int(),
    take: z.number().int(),
    query: QueryRMStockSchema,
});
export type ResponseRMStockListDTO = z.infer<typeof ResponseRMStockListSchema>;

// ─── Query: Summary ─────────────────────────────────────────────────────
export const QueryRMStockSummarySchema = z.object({
    search: z.string().trim().optional(),
    page: zQueryNumber.pipe(z.number().int().min(1)).default(1),
    take: zQueryNumber.pipe(z.number().int().min(1).max(500)).default(25),
    sortBy: z.enum(["barcode", "name"]).default("barcode"),
    sortOrder: z.enum(["asc", "desc"]).default("asc"),
    period_month: z.string().optional(),
    period_month_to: z.string().optional(),
});
export type QueryRMStockSummaryDTO = z.infer<typeof QueryRMStockSummarySchema>;

// ─── Response: Summary row (per SKU, 7 fixed month columns) ────────────
export const ResponseRMStockSummarySchema = z.object({
    slug: z.string(),
    barcode: z.string().nullable(),
    name: z.string(),
    months: z.array(
        z.object({
            period_month: z.string(),
            total_qty: z.number(),
            ...rmBalances,
        }),
    ),
});
export type ResponseRMStockSummaryDTO = z.infer<typeof ResponseRMStockSummarySchema>;

export const ResponseRMStockSummaryListSchema = z.object({
    items: z.array(ResponseRMStockSummarySchema),
    total: z.number().int(),
    page: z.number().int(),
    take: z.number().int(),
    query: QueryRMStockSummarySchema,
});
export type ResponseRMStockSummaryListDTO = z.infer<typeof ResponseRMStockSummaryListSchema>;

// ─── Response: Adjust result ───────────────────────────────────────────
export const ResponseRMStockAdjustSchema = z.object({
    rm_name: z.string(),
    location_code: z.string(),
    period_month: z.string(),
    qty: z.number(),
    qty_before: z.number(),
    movement_id: z.number().int(),
    replayed: z.boolean(),
});
export type ResponseRMStockAdjustDTO = z.infer<typeof ResponseRMStockAdjustSchema>;
```

### Field table

| Field | Meaning |
| --- | --- |
| `period_month` (query) | Target month `YYYY-MM` for the list. If absent, the current business month (Asia/Jakarta, #140). |
| `stock_condition` (query) | Keep the items with a balance more than 0 in this condition: `GOOD`, `HOLD`, `REJECT`. The totals still show all conditions. |
| `location_slug` (query) | Only this location. A `RAW_MATERIAL` warehouse slug. An unknown value does not filter. |
| `good_qty` | Latest `GOOD` balance. |
| `hold_qty` | Latest `HOLD` balance. |
| `reject_qty` | Latest `REJECT` balance. |
| `physical_qty` | `GOOD + HOLD + REJECT`. |
| `available_qty` | `GOOD` outside `QC_INCOMING` warehouses. |
| `total`, `locations[].qty`, `months[].total_qty` | Physical total. |
| `idempotency_key` (adjust) | Required UUID. |
| `qty` (adjust) | `RMStockQuantitySchema` (`PurchaseQuantitySchema`): 0.01 to 1,000,000,000, with a maximum of 2 decimals. |
| `period_month` (adjust) | Optional target month. If absent, the current business month (Asia/Jakarta). The correction window counts 6 months back from that month. |
| `replayed` (adjust response) | `false` on the first request. `true` on an identical retry. |
| `qty`, `qty_before` (adjust response) | `GOOD` balance of the target month after and before the adjust. |

- The adjust body is a strict object. `stock_condition` and other unknown fields return 422.
- `QueryRMStockSummarySchema` takes `period_month` (from) and `period_month_to` (to), both `YYYY-MM` (422 on another format).
- The summary returns the months from `from` to `to` inclusive, oldest first. Default `to` = the current business month (Asia/Jakarta); default `from` = `to` minus 6 months (7 columns).
- `from` after `to`, or a range above 12 months, returns 400. The service runs one balance query per month in the range.
- The business month is `currentPeriodMonth()` of `@erp/shared/lib/period-month` (issue #140).

### Import schema

```ts
// packages/shared/src/inventory/rm/stock/import/import.schema.ts
import { z } from "zod";

import { sanitizeNumber } from "../../../../lib/sanitize-number.js";
import { RMStockCondition } from "../../../../enums.js";
import { RMStockNonnegativeQuantitySchema } from "../../../stock-condition/stock-condition.schema.js";

export const RM_STOCK_IMPORT_HEADERS = {
  barcode: "BARCODE",
  location: "LOCATION",
  condition: "CONDITION",
  qty: "QTY",
} as const;

export const RMStockImportRowSchema = z.object({
  [RM_STOCK_IMPORT_HEADERS.barcode]: z
    .string()
    .min(1, "BARCODE wajib diisi")
    .max(50),
  [RM_STOCK_IMPORT_HEADERS.location]: z
    .string()
    .min(1, "LOCATION wajib diisi")
    .max(255),
  // QTY sets the absolute balance of this condition only; 0 sets it to zero.
  [RM_STOCK_IMPORT_HEADERS.condition]: z.enum(RMStockCondition, {
    error: "CONDITION wajib GOOD, HOLD, atau REJECT",
  }),
  [RM_STOCK_IMPORT_HEADERS.qty]: z.preprocess(
    sanitizeNumber,
    z.number({ error: "QTY wajib berupa angka" }).min(0, "QTY harus >= 0").pipe(RMStockNonnegativeQuantitySchema),
  ),
});
export type RMStockImportRowDTO = z.input<typeof RMStockImportRowSchema>;

export const RequestExecuteRMStockImportSchema = z.object({
  import_id: z.string().guid("Import ID tidak valid"),
  period_month: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Format YYYY-MM"),
});
export type RequestExecuteRMStockImportDTO = z.input<
  typeof RequestExecuteRMStockImportSchema
>;

export const ParamRMStockImportSchema = z.object({
  import_id: z.string().guid("Import ID tidak valid"),
});
export type ParamRMStockImportDTO = z.infer<typeof ParamRMStockImportSchema>;

export type RMStockImportPreviewRow = {
  barcode: string;
  location: string;
  condition: string;
  qty: number;
  errors: string[];
};

export const ResponseRMStockImportSchema = z.object({
  import_id: z.string(),
  total: z.number().int(),
  valid: z.number().int(),
  invalid: z.number().int(),
});
export type ResponseRMStockImportDTO = z.infer<
  typeof ResponseRMStockImportSchema
>;

export type ResponseRMStockImportPreviewDTO = ResponseRMStockImportDTO & {
  rows: RMStockImportPreviewRow[];
  createdAt: number;
};

export type ResponseEnqueueRMStockImportDTO = {
  import_id: string;
  jobId: string;
  state: "queued";
};

export type ImportJobState =
  | "queued"
  | "active"
  | "completed"
  | "failed"
  | "delayed"
  | "waiting-children"
  | "prioritized"
  | "unknown";

export type RMStockImportJobResult = {
  import_id: string;
  period_month: string;
  total: number;
  applied: number;
  unchanged: number;
  skipped: number;
  warnings: string[];
};

export type ResponseRMStockImportStatusDTO = {
  import_id: string;
  state: ImportJobState;
  progress: number;
  result?: RMStockImportJobResult;
  failedReason?: string;
  attemptsMade?: number;
};

export const RMStockImportJobPayloadSchema = z.object({
  import_id: z.string().guid(),
  actorEmail: z.string().email(),
  period_month: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Format YYYY-MM"),
});
export type RMStockImportJobPayloadDTO = z.infer<typeof RMStockImportJobPayloadSchema>;
export type RMStockImportJobPayload = z.infer<
  typeof RMStockImportJobPayloadSchema
>;
```

The CSV is the stock opname template: `BARCODE`, then one column for each `RAW_MATERIAL` warehouse code (one row for each material). Example: `BARCODE,GRM-PRD,GRM-KDN,GRM-MAN`.

| Column | Rule |
| --- | --- |
| `BARCODE` | Required, 1 to 50 characters. Must match an active Raw Material. |
| `<warehouse code>` | Header matches a `RAW_MATERIAL` warehouse slug, without case. Cell is QTY: 0 to 1,000,000,000, with a maximum of 2 decimals (`RMStockNonnegativeQuantitySchema`). `0` sets the balance to 0. An empty cell is skipped. |

- Every cell sets the `GOOD` balance of that material and warehouse. `HOLD` and `REJECT` balances do not change (user decision 2026-11-03).
- An unknown warehouse header, a duplicate warehouse header, or a file without `BARCODE` or without a warehouse column fails the preview with 400.
- The long formats (`BARCODE,LOCATION,QTY` and `BARCODE,LOCATION,CONDITION,QTY`) are not accepted.
- A cell for a `QC_INCOMING` warehouse is invalid.
- Two rows with the same `BARCODE` make the cells of both rows invalid for each shared warehouse.
- `execute` requires `period_month` (`YYYY-MM`) in the correction window.

---

## 4. Routing

| # | Method | Path | Permission | Body / query | Status | Errors |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | `GET` | `/api/app/inventory/rm/stock` | `inventory:rm-stock:read` | query `QueryRMStockSchema` | 200 | 401, 403, 422 |
| 2 | `GET` | `/api/app/inventory/rm/stock/summary` | `inventory:rm-stock:read` | query `QueryRMStockSummarySchema` | 200 | 400 (`from` after `to`, or a range above 12 months), 401, 403, 422 |
| 3 | `POST` | `/api/app/inventory/rm/stock/adjust` | `inventory:rm-stock:write` | json `RequestAdjustRMStockSchema` | 201, 200 (replay) | 400, 401, 403, 404, 409, 422 |
| 4a | `GET` | `/api/app/inventory/rm/stock/import/template` | `inventory:rm-stock:write` | none | 200 `text/csv` | 401, 403 |
| 4 | `POST` | `/api/app/inventory/rm/stock/import/preview` | `inventory:rm-stock:write` | multipart `file` (CSV) | 201 | 400, 401, 403, 413 |
| 5 | `GET` | `/api/app/inventory/rm/stock/import/preview/:import_id` | `inventory:rm-stock:read` | param `ParamRMStockImportSchema` | 200 | 401, 403, 404, 422 |
| 6 | `POST` | `/api/app/inventory/rm/stock/import/execute` | `inventory:rm-stock:write` | json `RequestExecuteRMStockImportSchema` | 202 | 400, 401, 403, 409, 422 |
| 7 | `GET` | `/api/app/inventory/rm/stock/import/status/:import_id` | `inventory:rm-stock:read` | param `ParamRMStockImportSchema` | 200 | 401, 403, 404, 422 |

- `GET /import/template` returns the stock opname template: `BARCODE`, then one column per active `RAW_MATERIAL` warehouse slugs that are not `QC_INCOMING`; one row per active item with a barcode; every qty cell is empty. UTF-8 BOM, CRLF, RFC 4180 quoting. An item id that starts with `=`, `+`, `-`, or `@` is written with a leading `'`; the preview strips that `'` again, so the file re-imports. Read only: no activity log.
- `importRoute` is mounted with `rmStockRoute.route("/import", importRoute)` before the stock paths.
- The adjust writes one activity log on 201: `Stock RM <rm_name> @<location_code> bulan <period_month>: <mode> <qty> (<reason>)`. A replay writes no log.
- `execute` writes the activity log `Import stock RM #<import_id> bulan <period_month>`.
- The import cache, the job status, and the preview belong to the actor that made the preview. Another actor gets 404.

---

## 5. Database and index

```prisma
model RMStock {
  id              Int            @id @default(autoincrement())
  rm_id           String         @db.VarChar(36)
  location_id     String         @db.VarChar(255)
  // Default GOOD keeps legacy rows and fixtures valid; writers set the condition explicitly.
  stock_condition StockCondition @default(GOOD)
  period_month    DateTime       @db.Date
  qty             Decimal        @default(0) @db.Decimal(18, 2)
  qty_before      Decimal        @default(0) @db.Decimal(18, 2)
  updated_by      String?        @db.VarChar(100)
  updated_at      DateTime       @updatedAt

  rm RawMaterial @relation(fields: [rm_id], references: [id], onDelete: Cascade)

  @@unique([rm_id, location_id, stock_condition, period_month], name: "rm_stock_period_unique")
  @@index([period_month, location_id, stock_condition, rm_id])
  @@index([period_month, rm_id])
  @@index([updated_at])
  @@index([location_id])
  @@map("rm_stocks")
}
```

```prisma
model StockMovement {
  id                    Int                @id @default(autoincrement())
  entity_type           MovementEntityType
  entity_id             String             @db.VarChar(36)
  location_id           String             @db.VarChar(255)
  period_month          DateTime           @db.Date
  type                  MovementType
  qty                   Decimal            @db.Decimal(18, 2)
  qty_before            Decimal            @db.Decimal(18, 2)
  qty_after             Decimal            @db.Decimal(18, 2)
  reason                String             @db.VarChar(255)
  correction_of_id      Int?
  // Legacy references stay as history; new postings use posting_group_id and condition_document_id.
  ref_type              String?            @db.VarChar(50)
  ref_id                Int?
  stock_condition       StockCondition     @default(GOOD)
  posting_group_id      String?            @db.Uuid
  condition_document_id String?            @db.Uuid
  // Idempotency for RM/FG adjustments without a document header; null on legacy movements.
  idempotency_scope     String?            @db.VarChar(64)
  idempotency_key       String?            @db.Uuid
  request_hash          String?            @db.VarChar(64)
  created_by            String             @db.VarChar(100)
  created_at            DateTime           @default(now())

  correction_of      StockMovement?          @relation("MovementCorrection", fields: [correction_of_id], references: [id])
  corrections        StockMovement[]         @relation("MovementCorrection")
  condition_document StockConditionDocument? @relation(fields: [condition_document_id], references: [id], onDelete: Restrict)

  purchase_receipt_item PurchaseReceiptItem?

  @@unique([idempotency_scope, idempotency_key])
  @@index([entity_type, entity_id])
  @@index([entity_type, entity_id, created_at])
  @@index([entity_type, entity_id, period_month])
  @@index([location_id])
  @@index([correction_of_id])
  @@index([posting_group_id])
  @@index([condition_document_id])
  @@map("stock_movements")
}
```

- `location_id` has no foreign key. The service resolves it from a `RAW_MATERIAL` warehouse slug.
- The adjust movement has `posting_group_id`, `idempotency_scope`, `idempotency_key`, and `request_hash`.
- The `@@unique([idempotency_scope, idempotency_key])` index stops a second movement for the same key.
- The import movement has no idempotency fields and no `posting_group_id`.
- The import adds no model. `MAX_ROWS = 5000` is a service constant.

---

## 6. Error catalog

All errors use the shape `{ success: false, error, message, code }`.

### Stock endpoints

| HTTP | Code | Message | Trigger |
| --- | --- | --- | --- |
| 422 | `VALIDATION_ERROR` | Zod message | Query or body not valid. Examples: no `idempotency_key`, `stock_condition` in the adjust body, a bad `qty`. |
| 400 | `BAD_REQUEST` | `Bulan di luar jangkauan koreksi (maks 6 bulan ke belakang, tidak boleh bulan depan)` | Adjust target month after the current month or more than 6 months back. |
| 400 | `BAD_REQUEST` | `RM tidak ditemukan / sudah dihapus` | `rm_slug` not found or deleted. |
| 404 | `NOT_FOUND` | `Lokasi tidak ditemukan` | `location_slug` is not a `RAW_MATERIAL` warehouse slug, or it is deleted. |
| 400 | `WAREHOUSE_STOCK_ROLE_INVALID` | `Saldo gudang QC_INCOMING hanya berubah melalui dokumen QC` | Adjust on a `QC_INCOMING` warehouse. |
| 400 | `STOCK_INSUFFICIENT` | `Saldo kondisi stok tidak mencukupi` | An OUT makes `GOOD` less than 0 in the target month or a later month. |
| 409 | `IDEMPOTENCY_CONFLICT` | `Idempotency key sudah dipakai untuk payload lain` | Same actor and key with another payload. |
| 409 | `STOCK_POSTING_CONFLICT` | `Posting stok bentrok, coba lagi` or `Saldo stok berubah bersamaan, coba lagi` | A concurrent posting changed the same balance. Send the request again. |
| 404 | `NOT_FOUND` | `Data tidak ditemukan` | A record was removed during the transaction. |

### Import endpoints

| HTTP | Code | Message | Trigger |
| --- | --- | --- | --- |
| 400 | `BAD_REQUEST` | `File CSV wajib dilampirkan` | No multipart body or no `file` field. |
| 400 | `BAD_REQUEST` | `Format file tidak valid. Hanya .csv yang diterima` | MIME type not in the CSV allowlist. |
| 400 | `BAD_REQUEST` | `Ukuran file melebihi batas 10 MB` | File larger than 10 MB. |
| 400 | `BAD_REQUEST` | `File kosong atau hanya berisi header` | No data row. |
| 400 | `BAD_REQUEST` | `Format file harus BARCODE diikuti kode gudang RM (<slugs>)` | `BARCODE` or every warehouse column is missing. |
| 400 | `BAD_REQUEST` | `Gudang '<slug>' tidak ditemukan. Kode gudang RM yang valid: <slugs>`, `Kolom gudang '<slug>' duplikat` | A warehouse header is invalid. |
| 413 | `PAYLOAD_TOO_LARGE` | `File melebihi batas maksimum 5000 baris` | More than 5000 data rows. |
| 404 | `NOT_FOUND` | `Import preview tidak ditemukan atau sudah kadaluarsa` | Get preview: cache expired, or another owner. |
| 400 | `BAD_REQUEST` | `Bulan di luar jangkauan koreksi (maks 6 bulan ke belakang, tidak boleh bulan depan)` | Execute: `period_month` outside the correction window. |
| 409 | `CONFLICT` | `Proses import sedang berjalan` | Execute: the lock for this `import_id` exists. |
| 400 | `BAD_REQUEST` | `Data preview tidak valid atau sudah kadaluarsa` | Execute: no cache, another owner, or no valid row. |
| 404 | `NOT_FOUND` | `Job import tidak ditemukan` | Status: no job, or another owner. |

Row errors in the preview (`rows[].errors`):

- Zod messages of `RMStockImportRowSchema`, for example `BARCODE wajib diisi`, `CONDITION wajib GOOD, HOLD, atau REJECT`, `QTY harus >= 0`.
- `Baris duplikat untuk BARCODE '<id>' di gudang '<location>'`
- `RM dengan BARCODE '<barcode>' tidak ditemukan`
- `Lokasi '<location>' tidak ditemukan`
- `Lokasi '<location>' adalah gudang QC_INCOMING; saldonya hanya berubah melalui dokumen QC`

Worker warnings (`result.warnings`) name rows that the worker skipped:

- `Baris BARCODE=<id> LOCATION=<location> dilewati — data cache tidak valid`
- `Baris BARCODE=<id> LOCATION=<location> dilewati — master hilang antara preview dan execute`
- `Lokasi <location_id> kini gudang QC_INCOMING — baris RM <id> (<condition>) dilewati`
- `Konflik pada RM <id> @ lokasi <location_id> (<condition>) — baris dilewati`

---

## 7. Testing

| File | Suites | Command |
| --- | --- | --- |
| `stock.service.test.ts` | `stockService.list`; `stockService.summary`; `stockService.adjust`; `stockService readers — condition balances (S04, ST-03/ST-09)`; `stockService.adjust — conditions and idempotency (S05, ST-05/ST-10)`; `stockService.adjust — races (review r1 F2/F3)` | `bun test src/test/inventory/rm/stock/stock.service.test.ts` |
| `stock.routes.test.ts` | `GET /api/app/inventory/rm/stock`; `GET /api/app/inventory/rm/stock/summary`; `POST /api/app/inventory/rm/stock/adjust` | `bun test src/test/inventory/rm/stock/stock.routes.test.ts` |
| `import/service.test.ts` | `rmStockImportService.preview`; `rmStockImportService.preview — BARCODE + warehouse columns, GOOD only`; `rmStockImportService.execute`; `rmStockImportService.getPreview / getStatus` | `bun test src/test/inventory/rm/stock/import/service.test.ts` |
| `import/bulk.test.ts` | `applyRMStockImport`; `applyRMStockImport zero rows`; `applyRMStockImport — CONDITION rows (S05, ST-15)`; `applyRMStockImport — target month only (spec §7.1, review r1 F1)` | `bun test src/test/inventory/rm/stock/import/bulk.test.ts` |
| `import/worker.test.ts` | `processRMStockImportJob — preview to worker to balance`; `processRMStockImportJob — cached rows are parsed again (SEC-BE-07)`; `processRMStockImportJob — stock_role race (review r1 F2)` | `bun test src/test/inventory/rm/stock/import/worker.test.ts` |
| `import/route.test.ts` | `POST /api/app/inventory/rm/stock/import/preview`; `POST /api/app/inventory/rm/stock/import/execute`; `GET /api/app/inventory/rm/stock/import/preview/:import_id`; `GET /api/app/inventory/rm/stock/import/status/:import_id` | `bun test src/test/inventory/rm/stock/import/route.test.ts` |

Run the suites from `apps/api` with the test database and Redis of `apps/api/.env.test`:

```bash
bun test src/test/inventory/rm/stock
```

---

## 8. Add-feature checklist

1. Change the shared schema in `packages/shared/src/inventory/rm/stock/` first. Add shared tests.
2. Write a failing service or route test, then change the service.
3. Post every balance change through `postStockEntries` or the import writer. Keep the lock order of `lib/stock-ledger.ts`.
4. Add a migration and an index only if a new query needs one.
5. Update this README, `frontend-integration.md`, and the Postman folder.
6. Run `bun run typecheck` and the tests in §7.

---

## 9. Cross-references

- Parent module: [`../README.md`](../README.md)
- Frontend contract: [`frontend-integration.md`](./frontend-integration.md)
- Condition balances and documents: [`../../stock-condition/README.md`](../../stock-condition/README.md)
- FG stock: [`../../fg/stock/README.md`](../../fg/stock/README.md)
- Conventions: [`../../../../CONVENTIONS.md`](../../../../CONVENTIONS.md)
- Error handling: [`../../../../ERROR_HANDLING.md`](../../../../ERROR_HANDLING.md)
- Database: [`../../../../DATABASE.md`](../../../../DATABASE.md)
- Postman: folders `Inventory` → `RM` → `Stock` and `Inventory` → `RM` → `Stock` → `Import` in `apps/api/docs/postman/erp-flamboyan.postman_collection.json`
- Skills: `backend-import-pipeline`, `backend-service`
