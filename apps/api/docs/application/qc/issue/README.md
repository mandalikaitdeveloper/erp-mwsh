# QC Goods Issue — Consumption, Loan, Return, Settlement, Reversal

> 2026-12-14: the QC handover (Penyerahan RM) was removed from the code ([plan](../../../../../../docs/plans/2026-12-14-remove-qc-handover.md)). Text below about the handover is history. The tables stay dormant until a later cleanup.

## 0. Meta

- Base: `/api/app/qc/issue`. Source: `src/modules/application/qc/issue/`.
- Contract: `packages/shared/src/qc/issue/issue.schema.ts`. It reuses QC primitives from `qc/incoming/incoming.schema.ts`. The BE file `issue.schema.ts` re-exports it.
- Mount: `qc/qc.route.ts` mounts `/issue`.
- Tests: `src/test/qc/issue/` (service, routes).
- Prisma models: `QCIssue`, `QCIssueItem`, `QCReturn`, `QCLoanSettlement`, `QCIssueCorrection`, `QCLot`, `QCAuditEvent`.
- Related scopes: [Incoming](../incoming/README.md), [attachment](../attachment/README.md).

A Goods Issue takes quantity out of QC custody without an approval. `CONSUMPTION` is a permanent issue. `LOAN` is a temporary issue that comes back or becomes consumption.
The `purpose` (`SAMPLING`, `CUSTOMS`, `OTHER`) is a separate choice from the `type`. A Goods Issue does not change the supplier coverage of the PO.

## 1. Scope and features

| Feature | Endpoint |
| --- | --- |
| List Goods Issue documents | `GET /` |
| Post a consumption or a loan | `POST /` |
| Detail of one Goods Issue | `GET /:slug` |
| Record a loan return into HOLD | `POST /:slug/returns` |
| Settle an outstanding loan as consumption | `POST /:slug/settlements` |
| Reverse the whole Goods Issue | `POST /:slug/reverse` |
| Reverse one return | `POST /:slug/returns/:event_slug/reverse` |
| Reverse one settlement | `POST /:slug/settlements/:event_slug/reverse` |

Attachments of a Goods Issue use the [attachment scope](../attachment/README.md) with `owner_type = ISSUE`.

Out of scope:

- An approval step. A Goods Issue posts at once.
- A Goods Issue before the count. Only a counted lot can go out.
- A change of the supplier coverage. A sample never looks like a supplier shortage.
- A partial reversal of the issue. The reversal always uses the full issued quantity of each item.
- A delete of a document.

## 2. Architecture and flow

| Layer | File |
| --- | --- |
| Route | `issue.route.ts`: `requirePerm` per route, `validate` for json/query/param. Each route picks fields from `RequestQCIssueSchema` and applies `validateQCIssueRequest`. |
| Controller | `issue.controller.ts`: every write returns 201 for a new result and 200 for a replay. `logActivity` runs only for a new result. |
| Service | `issue.service.ts`: `list`, `detail`, `create`, `recordReturns`, `recordSettlements`, `reverse`, `reverseReturn`, `reverseSettlement` |
| QC helpers | `qc/internal/qc.shared.ts`: `lockLotsWithIncomings`, `refreshIncomingStatuses`, `assertWarehouseNotArchived` |
| Ledger | `src/lib/stock-ledger.ts`: `postStockEntries`, `lockStockWarehouse` |

Lock order: Incoming documents of the lots, lots, the issue row, the number lock, the warehouse share lock, then the ledger.
All writes use `ReadCommitted` and a 30 s transaction timeout. QC debits post on the server date (today, Asia/Jakarta).

```mermaid
stateDiagram-v2
    [*] --> POSTED: POST / (CONSUMPTION or LOAN)
    POSTED --> PARTIALLY_RETURNED: LOAN return or settlement, outstanding > 0
    POSTED --> RETURNED: LOAN fully returned
    POSTED --> SETTLED: LOAN closed, settled > 0
    PARTIALLY_RETURNED --> RETURNED
    PARTIALLY_RETURNED --> SETTLED
    RETURNED --> PARTIALLY_RETURNED: return reversal
    SETTLED --> PARTIALLY_RETURNED: settlement reversal
    POSTED --> REVERSED: POST /:slug/reverse (no active return or settlement)
```

A return reversal or a settlement reversal recomputes the status from the item quantities. The result can also be `POSTED`.

`deriveIssueStatus` for a `LOAN`: outstanding = issued − returned − settled. Outstanding = issued gives `POSTED`. Outstanding > 0 gives `PARTIALLY_RETURNED`.
Outstanding = 0 gives `SETTLED` if a settlement exists, else `RETURNED`. A `CONSUMPTION` stays `POSTED` until a reversal.

| Operation | QC ledger | Lot balance change |
| --- | --- | --- |
| Create `CONSUMPTION` | source condition −qty | source condition −qty, `issued_permanent_qty` +qty |
| Create `LOAN` | source condition −qty | source condition −qty, `loan_outstanding_qty` +qty |
| Return | HOLD +qty | HOLD +qty, `loan_outstanding_qty` −qty |
| Settlement | none | `issued_permanent_qty` +qty, `loan_outstanding_qty` −qty |
| Reverse issue | source condition +issued | source condition +issued, loan or permanent −issued |
| Reverse return | HOLD −qty | HOLD −qty, `loan_outstanding_qty` +qty |
| Reverse settlement | none | `issued_permanent_qty` −qty, `loan_outstanding_qty` +qty |

A return goes to HOLD, so its release needs an explicit quality decision on the Incoming. Each write recomputes the status of the Incoming documents of the lots.

## 3. DTO / schema (SSOT)

Source: `packages/shared/src/qc/issue/issue.schema.ts` (verbatim).

```ts
import { z } from "zod";
import { zDate, zQueryNumber } from "../../lib/boundary.js";
import {
  QCIssueCorrectionKindEnumSchema,
  QCIssuePurposeEnumSchema,
  QCIssueStatusEnumSchema,
  QCIssueTypeEnumSchema,
  RMStockConditionEnumSchema,
} from "../../enums.js";
import {
  RMStockBalanceQuantitySchema,
  RMStockQuantitySchema,
  StockBusinessDateSchema,
  StockNotesSchema,
  StockReasonSchema,
  StockSlugSchema,
} from "../../inventory/stock-condition/stock-condition.schema.js";
import { ResponseQCAttachmentSchema } from "../attachment/attachment.schema.js";
import {
  QCIdempotencyKeySchema,
  QCLotReferenceSchema,
  QCTimelineEventSchema,
  QCVersionSchema,
  QCWarehouseReferenceSchema,
} from "../incoming/incoming.schema.js";

// ─── Request items ───────────────────────────────────────────────────────────
// Goods Issue takes GOOD or HOLD stock only. REJECT stock stays in QC custody (user decision 19 October 2026).
// Responses keep RMStockConditionEnumSchema, so historic REJECT items still parse.
export const QCIssueSourceConditionSchema = RMStockConditionEnumSchema.extract(["GOOD", "HOLD"], {
  error: "Kondisi sumber Goods Issue harus GOOD atau HOLD",
});
export type QCIssueSourceConditionDTO = z.infer<typeof QCIssueSourceConditionSchema>;

export const QCIssueItemInputSchema = z.strictObject({
  lot_slug: StockSlugSchema,
  expected_lot_version: QCVersionSchema,
  source_condition: QCIssueSourceConditionSchema,
  qty: RMStockQuantitySchema,
});
export type QCIssueItemInputDTO = z.input<typeof QCIssueItemInputSchema>;

// Return or settlement of one issue item (LOAN only).
export const QCIssueEventItemInputSchema = z.strictObject({
  issue_item_slug: StockSlugSchema,
  qty: RMStockQuantitySchema,
  expected_lot_version: QCVersionSchema,
});
export type QCIssueEventItemInputDTO = z.input<typeof QCIssueEventItemInputSchema>;

// ─── Request: base for create, returns, settlements, and reversals ───────────
// type (CONSUMPTION/LOAN) and purpose (SAMPLING/CUSTOMS/OTHER) are separate choices.
// Server sets status, actors, and outstanding quantities; the strict object rejects those fields.
// Routes pick and require the fields of one operation, then apply .superRefine(validateQCIssueRequest).
export const RequestQCIssueSchema = z.strictObject({
  type: QCIssueTypeEnumSchema.optional(),
  purpose: QCIssuePurposeEnumSchema.optional(),
  purpose_detail: z.string().trim().min(1, "Detail tujuan wajib diisi").max(500, "Detail tujuan maksimal 500 karakter").optional(),
  occurred_on: StockBusinessDateSchema.optional(),
  recipient_name: z.string().trim().min(1, "Penerima wajib diisi").max(255, "Penerima maksimal 255 karakter").optional(),
  custodian_location: z.string().trim().min(1, "Lokasi penguasaan wajib diisi").max(255, "Lokasi penguasaan maksimal 255 karakter").optional(),
  due_date: StockBusinessDateSchema.optional(),
  reason: StockReasonSchema.optional(),
  notes: StockNotesSchema.optional(),
  idempotency_key: QCIdempotencyKeySchema,
  expected_version: QCVersionSchema.optional(),
  items: z.array(QCIssueItemInputSchema).min(1, "Minimal 1 item").max(100, "Maksimal 100 item").optional(),
  event_items: z.array(QCIssueEventItemInputSchema).min(1, "Minimal 1 item").max(100, "Maksimal 100 item").optional(),
});
export type RequestQCIssueDTO = z.input<typeof RequestQCIssueSchema>;

type QCIssueRequestRules = {
  type?: string | undefined;
  purpose?: string | undefined;
  purpose_detail?: string | undefined;
  occurred_on?: string | undefined;
  due_date?: string | undefined;
  reason?: string | undefined;
  items?: ReadonlyArray<{ lot_slug: string; source_condition: string }> | undefined;
  event_items?: ReadonlyArray<{ issue_item_slug: string }> | undefined;
};

// Cross-field rules. Zod rejects .pick()/.partial() on a refined object, so the base stays unrefined.
export function validateQCIssueRequest(value: QCIssueRequestRules, ctx: z.RefinementCtx): void {
  if (value.purpose === "OTHER" && value.purpose_detail === undefined) {
    ctx.addIssue({ code: "custom", path: ["purpose_detail"], message: "Detail tujuan wajib diisi untuk tujuan OTHER" });
  }
  if (value.type === "CONSUMPTION" && value.reason === undefined) {
    ctx.addIssue({ code: "custom", path: ["reason"], message: "Alasan wajib diisi untuk pengeluaran permanen" });
  }
  if (value.type === "CONSUMPTION" && value.due_date !== undefined) {
    ctx.addIssue({ code: "custom", path: ["due_date"], message: "Tanggal kembali hanya untuk pinjaman" });
  }
  // YYYY-MM-DD strings compare in calendar order.
  if (value.due_date !== undefined && value.occurred_on !== undefined && value.due_date < value.occurred_on) {
    ctx.addIssue({ code: "custom", path: ["due_date"], message: "Tanggal kembali tidak boleh sebelum tanggal keluar" });
  }
  const items = value.items;
  const seenItems = new Set<string>();
  items?.forEach((item, index) => {
    const key = `${item.lot_slug}\u0000${item.source_condition}`;
    if (seenItems.has(key)) ctx.addIssue({ code: "custom", path: ["items", index], message: "Lot dan kondisi sumber tidak boleh duplikat" });
    seenItems.add(key);
  });
  const seenEvents = new Set<string>();
  value.event_items?.forEach((item, index) => {
    if (seenEvents.has(item.issue_item_slug)) {
      ctx.addIssue({ code: "custom", path: ["event_items", index], message: "Item pengeluaran tidak boleh duplikat" });
    }
    seenEvents.add(item.issue_item_slug);
  });
}

// ─── Response ────────────────────────────────────────────────────────────────
const QCIssueReturnResponseSchema = z.object({
  slug: z.string(),
  qty: RMStockBalanceQuantitySchema,
  notes: z.string().nullable(),
  occurred_on: StockBusinessDateSchema,
  created_by: z.string(),
  created_at: zDate,
  reversed: z.boolean(),
});

const QCIssueSettlementResponseSchema = z.object({
  slug: z.string(),
  qty: RMStockBalanceQuantitySchema,
  reason: z.string(),
  occurred_on: StockBusinessDateSchema,
  created_by: z.string(),
  created_at: zDate,
  reversed: z.boolean(),
});

// outstanding = issued − returned − settled (LOAN); CONSUMPTION has no outstanding quantity.
const QCIssueItemResponseSchema = z.object({
  slug: z.string(),
  lot: QCLotReferenceSchema,
  source_condition: RMStockConditionEnumSchema,
  issued_qty: RMStockBalanceQuantitySchema,
  returned_qty: RMStockBalanceQuantitySchema,
  settled_qty: RMStockBalanceQuantitySchema,
  outstanding_qty: RMStockBalanceQuantitySchema,
  returns: z.array(QCIssueReturnResponseSchema),
  settlements: z.array(QCIssueSettlementResponseSchema),
});

const QCIssueCorrectionResponseSchema = z.object({
  slug: z.string(),
  kind: QCIssueCorrectionKindEnumSchema,
  // Return or settlement slug; null for the reversal of the whole issue.
  source_event_slug: z.string().nullable(),
  reason: z.string(),
  occurred_on: StockBusinessDateSchema,
  created_by: z.string(),
  created_at: zDate,
});

// One projection for list and detail. Detail adds items, corrections, timeline, and attachments.
export const ResponseQCIssueSchema = z.object({
  slug: z.string(),
  issue_number: z.string(),
  type: QCIssueTypeEnumSchema,
  purpose: QCIssuePurposeEnumSchema,
  purpose_detail: z.string().nullable(),
  status: QCIssueStatusEnumSchema,
  version: QCVersionSchema,
  qc_warehouse: QCWarehouseReferenceSchema,
  occurred_on: StockBusinessDateSchema,
  recipient_name: z.string(),
  custodian_location: z.string().nullable(),
  due_date: StockBusinessDateSchema.nullable(),
  reason: z.string().nullable(),
  notes: z.string().nullable(),
  reversed_by: z.string().nullable(),
  reversed_at: zDate.nullable(),
  reverse_reason: z.string().nullable(),
  created_by: z.string(),
  created_at: zDate,
  updated_at: zDate,
  summary: z.object({
    issued_qty: RMStockBalanceQuantitySchema,
    returned_qty: RMStockBalanceQuantitySchema,
    settled_qty: RMStockBalanceQuantitySchema,
    outstanding_qty: RMStockBalanceQuantitySchema,
    item_count: z.number().int().nonnegative(),
  }),
  items: z.array(QCIssueItemResponseSchema).optional(),
  corrections: z.array(QCIssueCorrectionResponseSchema).optional(),
  timeline: z.array(QCTimelineEventSchema).optional(),
  attachments: z.array(ResponseQCAttachmentSchema).optional(),
  // Mutation responses: true when an idempotent replay returns the first result.
  replayed: z.boolean().optional(),
});
export type ResponseQCIssueDTO = z.infer<typeof ResponseQCIssueSchema>;

// ─── Query / Param ───────────────────────────────────────────────────────────
export const QC_ISSUE_SORT_KEYS = ["created_at", "occurred_on", "issue_number", "due_date"] as const;

export const QueryQCIssueSchema = z.object({
  // Prefix search on the issue number.
  search: z.string().trim().max(100, "Pencarian maksimal 100 karakter").transform((value) => value || undefined).optional(),
  type: QCIssueTypeEnumSchema.optional(),
  purpose: QCIssuePurposeEnumSchema.optional(),
  status: QCIssueStatusEnumSchema.optional(),
  qc_warehouse_slug: StockSlugSchema.optional(),
  incoming_slug: StockSlugSchema.optional(),
  lot_slug: StockSlugSchema.optional(),
  due_before: StockBusinessDateSchema.optional(),
  date_from: StockBusinessDateSchema.optional(),
  date_to: StockBusinessDateSchema.optional(),
  page: zQueryNumber.pipe(z.number().int().min(1, "Halaman minimal 1")).default(1),
  take: zQueryNumber.pipe(z.number().int().min(1, "Jumlah per halaman minimal 1").max(100, "Jumlah per halaman maksimal 100")).default(25),
  sortBy: z.enum(QC_ISSUE_SORT_KEYS).default("created_at"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
});
export type QueryQCIssueDTO = z.infer<typeof QueryQCIssueSchema>;

// ─── Response: Paginated list wrapper (shared BE↔FE contract) ────────────────
// The list endpoint returns PaginatedResponse<ResponseQCIssueDTO, QueryQCIssueDTO>.
export const ResponseQCIssueListSchema = z.object({
  items: z.array(ResponseQCIssueSchema),
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  take: z.number().int().positive(),
  query: QueryQCIssueSchema,
});
export type ResponseQCIssueListDTO = z.infer<typeof ResponseQCIssueListSchema>;

// event_slug: return or settlement slug on the event reverse routes.
export const ParamQCIssueSchema = z.object({
  slug: StockSlugSchema,
  event_slug: StockSlugSchema.optional(),
});
export type ParamQCIssueDTO = z.infer<typeof ParamQCIssueSchema>;
```

Enums from `@erp/shared/enums`: `QCIssueType`, `QCIssuePurpose`, `QCIssueStatus`, `QCIssueCorrectionKind`, `RMStockCondition` (`GOOD`, `HOLD`, `REJECT`).
A request item uses `QCIssueSourceConditionSchema` (`GOOD`, `HOLD`). A response item uses `RMStockCondition`, so a historic `REJECT` item still parses.
`QCLotReferenceSchema`, `QCTimelineEventSchema`, `QCVersionSchema`, and `QCIdempotencyKeySchema` are in [Incoming README](../incoming/README.md) §3.

### 3.1 Route request schemas

| Route | Required fields | Optional fields |
| --- | --- | --- |
| `POST /` | `type`, `purpose`, `occurred_on`, `recipient_name`, `idempotency_key`, `items[]` (`lot_slug`, `expected_lot_version`, `source_condition`, `qty`) | `purpose_detail`, `custodian_location`, `due_date`, `reason`, `notes` |
| `POST /:slug/returns` | `expected_version`, `idempotency_key`, `event_items[]` (`issue_item_slug`, `qty`, `expected_lot_version`) | `notes` |
| `POST /:slug/settlements` | `expected_version`, `idempotency_key`, `reason`, `event_items[]` | — |
| `POST /:slug/reverse` | `expected_version`, `idempotency_key`, `reason` | — |
| `POST /:slug/returns/:event_slug/reverse` | `expected_version`, `idempotency_key`, `reason` | — |
| `POST /:slug/settlements/:event_slug/reverse` | `expected_version`, `idempotency_key`, `reason` | — |

All request objects are strict. An unknown field returns 422. Cross-field rules (`validateQCIssueRequest`):

- `purpose = OTHER` needs `purpose_detail`.
- `type = CONSUMPTION` needs `reason` and refuses `due_date`.
- `due_date` must not be before `occurred_on`.
- `source_condition` is `GOOD` or `HOLD`. `REJECT` returns 422, because REJECT stock stays in QC custody (user decision 19 October 2026).
- One `lot_slug` and `source_condition` pair at most one time. One lot can go out from two conditions in one issue.
- One `issue_item_slug` at most one time in `event_items`.

### 3.2 Response fields

| Field | Meaning |
| --- | --- |
| `slug`, `issue_number` | `qcg-<uuid>`. `QCG-YYYYMM-NNNNN`. |
| `type`, `purpose`, `purpose_detail` | Issue type and purpose |
| `status`, `version` | `QCIssueStatus`. Each write and each attachment change adds 1 to `version`. |
| `qc_warehouse` | `{ slug, name }`. All lots of one issue are in one QC warehouse. |
| `occurred_on` | Document date from the request. The ledger posts on the server date. |
| `recipient_name`, `custodian_location`, `due_date` | Who holds the goods, where, and the loan due date (`LOAN` only) |
| `reason`, `notes` | `reason` is required for `CONSUMPTION` |
| `reversed_by`, `reversed_at`, `reverse_reason` | Set by the reversal of the whole issue |
| `summary` | `issued_qty`, `returned_qty`, `settled_qty`, `outstanding_qty`, `item_count`. A `REVERSED` issue has `outstanding_qty = 0`. |
| `items[]` | Detail only. `lot` (`QCLotReferenceSchema`), `source_condition`, `issued_qty`, `returned_qty`, `settled_qty`, `outstanding_qty`, `returns[]`, `settlements[]` (each with `reversed`) |
| `corrections[]` | Detail only. `kind` (`ISSUE`, `RETURN`, `SETTLEMENT`), `source_event_slug` (`null` for `ISSUE`), `reason`, `occurred_on` |
| `timeline[]`, `attachments[]` | Detail only |
| `replayed` | Mutation responses only |

## 4. Routing

| Method | Path | Route permission | Purchase category key | Success | Main errors |
| --- | --- | --- | --- | --- | --- |
| GET | `/` | `qc:issue:read` | read (filter, no 403) | 200 `PaginatedResponse<ResponseQCIssueDTO, QueryQCIssueDTO>` | 401, 403, 422 |
| POST | `/` | `qc:issue:write` | read of every lot | 201 new, 200 replay | 400, 401, 403, 404, 409, 422 |
| GET | `/:slug` | `qc:issue:read` | read of every lot | 200 detail | 401, 403, 404, 422 |
| POST | `/:slug/returns` | `qc:issue:return` | read of every lot | 201 new, 200 replay | 400, 401, 403, 404, 409, 422 |
| POST | `/:slug/settlements` | `qc:issue:settle` | read of every lot | 201 new, 200 replay | 400, 401, 403, 404, 409, 422 |
| POST | `/:slug/reverse` | `qc:issue:reverse` | read of every lot | 201 new, 200 replay | 400, 401, 403, 404, 409, 422 |
| POST | `/:slug/returns/:event_slug/reverse` | `qc:issue:reverse` | read of every lot | 201 new, 200 replay | 400, 401, 403, 404, 409, 422 |
| POST | `/:slug/settlements/:event_slug/reverse` | `qc:issue:reverse` | read of every lot | 201 new, 200 replay | 400, 401, 403, 404, 409, 422 |

Rules:

- A system position (`is_system`) passes every permission check. The category keys are `purchase:po:<category>:read`.
- The list returns only issues whose lots all belong to categories that the actor can read.
- List filters: `type`, `purpose`, `status`, `qc_warehouse_slug`, `incoming_slug`, `lot_slug`, `due_before` (`due_date ≤`), `date_from` and `date_to` (`occurred_on`). `search` is a prefix match on `issue_number` (upper case).
- `occurred_on` must not be after today and must be in the correction window (current month and 6 months back, Asia/Jakarta).
- Create: each lot must have a count, must have no RECEIVE correction, and must have the expected version.
- Create: `qty` must not be more than the free quantity of the source condition. Free GOOD = `good_qty − allocated_good_qty`. GOOD reserved by an active handover is not free.
- Create: all lots must be in one QC warehouse with `stock_role = QC_INCOMING`.
- Return and settlement: only a `LOAN` with status `POSTED` or `PARTIALLY_RETURNED`. `qty` must not be more than the outstanding quantity of the item.
- Reverse issue: the issue must not be `REVERSED`. All returns and settlements must be reversed first. The QC warehouse must not be in the trash.
- Reverse return: the returned quantity must still be in the lot HOLD. Reverse settlement moves no stock.
- Each return or settlement can be reversed one time. The issue can be reversed one time (partial unique index `qc_issue_corrections_one_issue_reversal`).

### 4.1 Idempotency

| Operation | Scope | Hash fields |
| --- | --- | --- |
| Create | `QC_ISSUE_CREATE:<account id>` | `type`, `purpose`, trimmed `purpose_detail`, `occurred_on`, trimmed `recipient_name`, trimmed `custodian_location`, `due_date`, trimmed `reason`, trimmed `notes`, sorted items (`lot_slug`, `expected_lot_version`, `source_condition`, `qty` with two decimals) |
| Return | `QC_ISSUE_RETURN:<account id>` | `slug`, `expected_version`, `notes`, sorted event items (`issue_item_slug`, `qty`, `expected_lot_version`) |
| Settlement | `QC_ISSUE_SETTLE:<account id>` | `slug`, `expected_version`, trimmed `reason`, sorted event items |
| Reverse issue | `QC_ISSUE_REVERSE:<account id>` | `slug`, `expected_version`, trimmed `reason` |
| Reverse return | `QC_ISSUE_RETURN_REVERSE:<account id>` | `slug`, `event_slug`, `expected_version`, trimmed `reason` |
| Reverse settlement | `QC_ISSUE_SETTLE_REVERSE:<account id>` | `slug`, `event_slug`, `expected_version`, trimmed `reason` |

The replay rules are the same as in [Incoming README](../incoming/README.md) §4.1:

- The scope, the key, and the hash are on the primary `QCAuditEvent`. The replay check runs before the date, version, and balance checks.
- A replay returns the stored first response with `replayed: true` and status 200. It checks the category read key of the lots again.
- The same key with another payload returns 409 `IDEMPOTENCY_CONFLICT`.
- A concurrent identical request becomes a replay, or returns 409 `STOCK_POSTING_CONFLICT` when no stored result exists.

## 5. Database and index

Models: see `apps/api/docs/DATABASE.md` §QC Incoming.

- `qc_issues`: `slug @unique`, `issue_number @unique`. Indexes `(type, status, created_at)`, `(status, created_at)`, `(qc_warehouse_id, created_at)`, `recipient_name`, `due_date`, `occurred_on`, `created_at`, GIN trigram on `issue_number`. Migration `20261019110000_qc_list_indexes` adds `occurred_on` and `created_at`.
- `qc_issue_items`: `@@unique([issue_id, lot_id, source_condition])`. Composite foreign keys keep the item, its issue, and its lot in one QC warehouse.
- `qc_returns`, `qc_loan_settlements`: indexes `issue_item_id` and `(issue_id, created_at)`.
- `qc_issue_corrections`: `return_id @unique`, `settlement_id @unique`, partial unique `issue_id WHERE kind = 'ISSUE'`.
- CHECK constraints: `OTHER` needs `purpose_detail`; `CONSUMPTION` has no `due_date`, has a `reason`, and is `POSTED` or `REVERSED`; `due_date ≥ occurred_on`; `REVERSED` exactly when `reversed_at` and `reverse_reason` are set; item quantities; positive return and settlement quantities.

## 6. Error catalog

| HTTP | Code | Message | Trigger |
| --- | --- | --- | --- |
| 400 | `QC_STATE_INVALID` | `Alasan wajib diisi untuk pengeluaran permanen` | `CONSUMPTION` with an empty reason after trim |
| 400 | `QC_STATE_INVALID` | `Lot <code> sudah dikoreksi penerimaannya` | Lot with a RECEIVE correction |
| 400 | `QC_STATE_INVALID` | `Lot <code> belum selesai dihitung` | Lot without a count |
| 400 | `QC_STATE_INVALID` | `Satu Goods Issue hanya memakai lot dari satu gudang QC` | Lots from two QC warehouses |
| 400 | `QC_STATE_INVALID` | `Pengembalian dan penyelesaian hanya berlaku untuk pinjaman` | Return or settlement on a `CONSUMPTION` |
| 400 | `QC_STATE_INVALID` | `Pinjaman sudah selesai atau dibalik` | Return or settlement on a closed or reversed loan |
| 400 | `QC_STATE_INVALID` | `Goods Issue sudah dibalik` | Reversal on a `REVERSED` issue |
| 400 | `QC_STATE_INVALID` | `Event sudah dibalik` | Second reversal of one return or settlement |
| 400 | `QC_ISSUE_CONDITION_INVALID` | `Goods Issue hanya mengambil stok GOOD atau HOLD` | A `REJECT` item from a caller that skips the route schema. The route returns 422 first. |
| 400 | `QC_QUANTITY_MISMATCH` | `Jumlah melebihi sisa pinjaman yang belum kembali` | Return or settlement above the outstanding quantity |
| 400 | `QC_DOWNSTREAM_EXISTS` | `Balik pengembalian dan penyelesaian pinjaman terlebih dahulu` | Reverse issue with an active return or settlement |
| 400 | `STOCK_INSUFFICIENT` | `Saldo <condition> bebas lot <code> tidak mencukupi` | Create above the free quantity |
| 400 | `STOCK_INSUFFICIENT` | `HOLD hasil pengembalian sudah dipakai atau diputuskan` | Reverse return when the HOLD is used |
| 400 | `STOCK_INSUFFICIENT` | `Saldo kondisi stok tidak mencukupi` | Ledger balance too low now or in a later month |
| 400 | `STOCK_DATE_INVALID` | `Tanggal tidak boleh melewati hari ini`, `Bulan di luar jangkauan koreksi (maks 6 bulan ke belakang, tidak boleh bulan depan)` | `occurred_on` not valid |
| 400 | `WAREHOUSE_STOCK_ROLE_INVALID` | `Gudang Goods Issue wajib gudang QC_INCOMING` | The QC warehouse has another role |
| 401 | `UNAUTHORIZED` | `Bearer token required`, `Invalid or expired access token`, `Account not found` | Authentication failure |
| 403 | `FORBIDDEN` | `Permission required: <key>` | Missing QC route key or category read key of a lot |
| 404 | `QC_DOCUMENT_NOT_FOUND` | `Goods Issue tidak ditemukan`, `Lot tidak ditemukan`, `Item Goods Issue tidak ditemukan`, `Pengembalian tidak ditemukan`, `Penyelesaian tidak ditemukan` | Unknown reference |
| 409 | `WAREHOUSE_ARCHIVED` | `Gudang tujuan stok sudah diarsipkan; pulihkan gudang terlebih dahulu` | Reverse issue when the QC warehouse is in the trash |
| 409 | `IDEMPOTENCY_CONFLICT` | `Idempotency key sudah dipakai untuk payload lain` | Same key with another payload |
| 409 | `STALE_VERSION` | `Versi dokumen sudah berubah, muat ulang data` | `expected_version` or `expected_lot_version` is not current |
| 409 | `STOCK_POSTING_CONFLICT` | `Posting QC bentrok, coba lagi`, `Saldo stok berubah bersamaan, coba lagi` | Concurrent write or balance change |
| 422 | `VALIDATION_ERROR` | `Validasi gagal` | Schema failure, unknown field, or cross-field rule |

The error body is `{ success: false, error, message, code, requestId }`. A `VALIDATION_ERROR` also has `details`.

## 7. Testing

| File | Scope |
| --- | --- |
| `packages/shared/src/qc/issue/issue.schema.test.ts` | Request picks, cross-field rules, response, query |
| `src/test/qc/issue/issue.service.test.ts` | `CONSUMPTION` (QC-10), `LOAN` with returns and settlements (QC-11 to QC-13), reversals, refused `REJECT` source, two conditions of one lot, idempotency and access |
| `src/test/qc/issue/issue.routes.test.ts` | 401, 403, 201/200 with `safeParse` of the shared schema, event routes |

Run from `apps/api` on the assigned test slot: `bun test --serial src/test/qc/issue`.

## 8. Add-feature checklist

1. Change `issue.schema.ts` in `packages/shared` first, with a schema test.
2. Write the failing service or route test, then change the service.
3. Keep each stock change in `postStockEntries` inside the issue transaction, in the lock order of §2.
4. Keep the replay check before the date, version, and balance checks.
5. Do not change the supplier coverage from a Goods Issue.
6. Update this README, `frontend-integration.md`, the UIT document, and the Postman folder `QC → Goods Issue`.
7. Run `bun run typecheck` and the affected tests on the assigned test slot.

## 9. Cross-references

- FE contract: [frontend-integration.md](./frontend-integration.md).
- Incoming: [../incoming/README.md](../incoming/README.md). Attachment: [../attachment/README.md](../attachment/README.md).
- Database: [../../../DATABASE.md](../../../DATABASE.md).
- Global: [ERROR_HANDLING](../../../ERROR_HANDLING.md), [AUTH](../../../AUTH.md).
- UIT: [QC Incoming FE UIT](../../../../../../docs/testing/qc-incoming-fe-uit.md).
