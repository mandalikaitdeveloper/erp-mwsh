# QC Handover — GOOD from QC to RM with Two-Stage Approval

## 0. Meta

- Base: `/api/app/qc/handover`. Source: `src/modules/application/qc/handover/`.
- Contract: `packages/shared/src/qc/handover/handover.schema.ts`. It reuses QC primitives from `qc/incoming/incoming.schema.ts`. The BE file `handover.schema.ts` re-exports it.
- Mount: `qc/qc.route.ts` mounts `/handover`.
- Tests: `src/test/qc/handover/` (service, approval, receive, print, routes).
- Prisma models: `QCHandover`, `QCHandoverItem`, `QCApproval`, `QCLot`, `QCAuditEvent`.
- Related scopes: [Incoming](../incoming/README.md), [attachment](../attachment/README.md).

A handover moves GOOD lots from one QC warehouse to one RM warehouse, or, for Kertas Tester, to one FG warehouse where the receive posts the paired FG stock 1:1 ([handover to FG](../../../../../../docs/modules/qc/handover-to-fg/README.md)). It is a direct handover with no `IN_TRANSIT` state.
The draft reserves GOOD on the lots. The Kepala QC approves first, then the Kepala Gudang RM. The RM officer confirms the physical receipt, and the stock moves in one posting group.

## 1. Scope and features

| Feature | Endpoint |
| --- | --- |
| List handovers (also the approval queue) | `GET /` |
| Create a draft (reserve GOOD) | `POST /` |
| Detail of one handover | `GET /:slug` |
| Revise before receive | `PATCH /:slug` |
| Submit a draft for approval | `POST /:slug/submit` |
| Cancel before receive | `POST /:slug/cancel` |
| Approve at the QC stage | `POST /:slug/approve-qc` |
| Approve at the RM stage | `POST /:slug/approve-rm` |
| Reject at the active stage | `POST /:slug/reject` |
| Confirm the physical receipt in RM | `POST /:slug/receive` |
| Reverse a received handover | `POST /:slug/reverse` |
| Print data of the current revision | `GET /:slug/print-data` |

Attachments of a handover use the [attachment scope](../attachment/README.md) with `owner_type = HANDOVER`.

Out of scope:

- An `IN_TRANSIT` state or a partial receipt. A different physical quantity needs a revision and new approvals. A partial handover uses another document.
- HOLD or REJECT. Only GOOD can go to RM.
- A change of the supplier coverage of the PO.
- Proof of a physical print. A GET of the print data is not a print record.

## 2. Architecture and flow

| Layer | File |
| --- | --- |
| Route | `handover.route.ts`: `requirePerm` per route (`requireAnyPerm` on reject), `validate` for json/query/param. Each route picks fields from `RequestQCHandoverSchema`. |
| Controller | `handover.controller.ts`: create, receive, and reverse return 201 for a new result and 200 for a replay. Revise, submit, cancel, approve, and reject return 200. Print data returns 200 without an activity log. |
| Service | `handover.service.ts`: `list`, `detail`, `create`, `revise`, `submit`, `cancel`, `approveQc`, `approveRm`, `reject`, `receive`, `reverse`, `printData` |
| QC helpers | `qc/internal/qc.shared.ts`: `lockLots`, `assertPermission`, `resolveActorName`, `assertWarehouseNotArchived` |
| Ledger | `src/lib/stock-ledger.ts`: `postStockEntries`, `lockStockWarehouse` |

Lock order: lots, the handover row, the number lock, the warehouse share lock, then the ledger. All writes use `ReadCommitted` and a 30 s timeout.

```mermaid
stateDiagram-v2
    [*] --> DRAFT: POST /
    DRAFT --> PENDING_QC_APPROVAL: submit
    PENDING_QC_APPROVAL --> PENDING_RM_APPROVAL: approve-qc
    PENDING_RM_APPROVAL --> APPROVED: approve-rm
    PENDING_QC_APPROVAL --> REJECTED: reject
    PENDING_RM_APPROVAL --> REJECTED: reject
    APPROVED --> RECEIVED: receive
    RECEIVED --> REVERSED: reverse
    DRAFT --> DRAFT: material revise (revision + 1)
    PENDING_QC_APPROVAL --> DRAFT: material revise
    PENDING_RM_APPROVAL --> DRAFT: material revise
    APPROVED --> DRAFT: material revise
    REJECTED --> DRAFT: revise
    DRAFT --> CANCELLED: cancel
    PENDING_QC_APPROVAL --> CANCELLED: cancel
    PENDING_RM_APPROVAL --> CANCELLED: cancel
    APPROVED --> CANCELLED: cancel
    REJECTED --> CANCELLED: cancel
```

GOOD allocation (`qc_lots.allocated_good_qty`):

| Status change | Allocation |
| --- | --- |
| Create | Reserve the item quantities |
| Material revise of `DRAFT`, `PENDING_*`, or `APPROVED` | Release the own allocation, reserve the new plan |
| Revise of `REJECTED` | Reserve the new plan |
| Reject, or cancel of an allocating status | Release |
| Receive | Consume: `good_qty` −qty, `allocated_good_qty` −qty, `handed_over_qty` +qty |
| Reverse | `good_qty` +qty, `handed_over_qty` −qty |

```mermaid
sequenceDiagram
    participant C as RM officer
    participant S as handover.service.receive
    participant DB as PostgreSQL
    C->>S: expected_version, expected_revision, surrendered_by_user_slug, items (optional), key
    S->>DB: find replay (QC_HANDOVER_RECEIVE:actor, key)
    S->>DB: lock lots, handover; category read; status APPROVED; versions
    S->>S: optional items must match the document exactly
    S->>DB: allocation and GOOD per lot; active surrendering account
    S->>DB: share locks on both warehouses
    S->>DB: postStockEntries RM GOOD −qty at QC, RM GOOD +qty at RM (one posting group)
    S->>DB: lots consume the allocation; handover RECEIVED with receiver snapshot
    S-->>C: 201 (200 for a replay)
```

## 3. DTO / schema (SSOT)

Source: `packages/shared/src/qc/handover/handover.schema.ts` (verbatim).

```ts
import { z } from "zod";
import { zDate, zQueryNumber } from "../../lib/boundary.js";
import {
  QCApprovalDecisionEnumSchema,
  QCApprovalStageEnumSchema,
  QCHandoverStatusEnumSchema,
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

// Print signature positions, in print order: three on the first row, two on the second row.
export const QC_HANDOVER_SIGNATURE_POSITIONS = ["CREATED_BY", "QC_APPROVER", "RM_APPROVER", "SURRENDERED_BY", "RECEIVED_BY"] as const;
// NOT_APPROVED prints the BELUM DISETUJUI mark before APPROVED.
export const QC_HANDOVER_WATERMARKS = ["NOT_APPROVED", "REJECTED", "CANCELLED", "REVERSED"] as const;

// ─── Request items ───────────────────────────────────────────────────────────
export const QCHandoverItemInputSchema = z.strictObject({
  lot_slug: StockSlugSchema,
  expected_lot_version: QCVersionSchema,
  qty: RMStockQuantitySchema,
});
export type QCHandoverItemInputDTO = z.input<typeof QCHandoverItemInputSchema>;

// ─── Request: base for draft, revise, submit, approve, reject, cancel, receive, reverse ──
// Server sets status, revision, approvals, and actors (received_by is the server actor).
// Routes pick and require the fields of one operation, then apply .superRefine(validateQCHandoverRequest).
export const RequestQCHandoverSchema = z.strictObject({
  source_warehouse_slug: StockSlugSchema.optional(),
  destination_warehouse_slug: StockSlugSchema.optional(),
  occurred_on: StockBusinessDateSchema.optional(),
  notes: StockNotesSchema.optional(),
  idempotency_key: QCIdempotencyKeySchema,
  expected_version: QCVersionSchema.optional(),
  // Approve, reject, and receive act on one revision; a newer revision rejects the action.
  expected_revision: QCVersionSchema.optional(),
  items: z.array(QCHandoverItemInputSchema).min(1, "Minimal 1 lot").max(100, "Maksimal 100 lot").optional(),
  reason: StockReasonSchema.optional(),
  // Reverse only: the officer confirms that the goods of the lots came back physically.
  physical_return_confirmed: z.literal(true, { error: "Konfirmasi barang kembali fisik wajib dicentang" }).optional(),
  // Receive only: account id of the active user who surrenders the goods (users have no slug).
  surrendered_by_user_slug: z.guid("Petugas penyerah tidak valid").optional(),
});
export type RequestQCHandoverDTO = z.input<typeof RequestQCHandoverSchema>;

type QCHandoverRequestRules = {
  source_warehouse_slug?: string | undefined;
  destination_warehouse_slug?: string | undefined;
  items?: ReadonlyArray<{ lot_slug: string }> | undefined;
};

// Cross-field rules. Zod rejects .pick()/.partial() on a refined object, so the base stays unrefined.
export function validateQCHandoverRequest(value: QCHandoverRequestRules, ctx: z.RefinementCtx): void {
  if (value.source_warehouse_slug !== undefined && value.source_warehouse_slug === value.destination_warehouse_slug) {
    ctx.addIssue({ code: "custom", path: ["destination_warehouse_slug"], message: "Gudang tujuan harus berbeda dari gudang QC" });
  }
  const seen = new Set<string>();
  value.items?.forEach((item, index) => {
    if (seen.has(item.lot_slug)) ctx.addIssue({ code: "custom", path: ["items", index], message: "Lot tidak boleh duplikat" });
    seen.add(item.lot_slug);
  });
}

// ─── Response ────────────────────────────────────────────────────────────────
export const QCActorSchema = z.object({ id: z.string(), email: z.string(), name: z.string() });
export type QCActorDTO = z.infer<typeof QCActorSchema>;

// Immutable approval record. effective is false for older revisions; history stays visible.
const QCHandoverApprovalResponseSchema = z.object({
  slug: z.string(),
  revision: QCVersionSchema,
  stage: QCApprovalStageEnumSchema,
  decision: QCApprovalDecisionEnumSchema,
  reason: z.string().nullable(),
  actor: QCActorSchema,
  created_at: zDate,
  effective: z.boolean(),
});

const QCHandoverItemResponseSchema = z.object({
  slug: z.string(),
  lot: QCLotReferenceSchema,
  qty: RMStockBalanceQuantitySchema,
});

// One projection for list and detail. Detail adds items, approvals, timeline, and attachments.
export const ResponseQCHandoverSchema = z.object({
  slug: z.string(),
  handover_number: z.string(),
  status: QCHandoverStatusEnumSchema,
  version: QCVersionSchema,
  revision: QCVersionSchema,
  source_warehouse: QCWarehouseReferenceSchema,
  destination_warehouse: QCWarehouseReferenceSchema,
  occurred_on: StockBusinessDateSchema,
  notes: z.string().nullable(),
  created_by: z.string(),
  created_at: zDate,
  updated_at: zDate,
  cancel_reason: z.string().nullable(),
  cancelled_by: z.string().nullable(),
  cancelled_at: zDate.nullable(),
  surrendered_by: z.object({ id: z.string(), name: z.string() }).nullable(),
  received_by: QCActorSchema.nullable(),
  received_at: zDate.nullable(),
  receive_posting_group_id: z.uuid().nullable(),
  reversed_by: QCActorSchema.nullable(),
  reversed_at: zDate.nullable(),
  reverse_reason: z.string().nullable(),
  reverse_posting_group_id: z.uuid().nullable(),
  // Active approval stage for the queue; null outside PENDING_QC_APPROVAL and PENDING_RM_APPROVAL.
  pending_stage: QCApprovalStageEnumSchema.nullable(),
  summary: z.object({
    item_count: z.number().int().nonnegative(),
    total_qty: RMStockBalanceQuantitySchema,
  }),
  items: z.array(QCHandoverItemResponseSchema).optional(),
  approvals: z.array(QCHandoverApprovalResponseSchema).optional(),
  timeline: z.array(QCTimelineEventSchema).optional(),
  attachments: z.array(ResponseQCAttachmentSchema).optional(),
  // Mutation responses: true when an idempotent replay returns the first result.
  replayed: z.boolean().optional(),
});
export type ResponseQCHandoverDTO = z.infer<typeof ResponseQCHandoverSchema>;

const QCHandoverSignatureSchema = z.object({
  position: z.enum(QC_HANDOVER_SIGNATURE_POSITIONS),
  name: z.string().nullable(),
  email: z.string().nullable(),
  signed_at: zDate.nullable(),
});

// Server print data for the current revision. A GET of this data is not proof of a physical print.
export const ResponseQCHandoverPrintDataSchema = z.object({
  handover: ResponseQCHandoverSchema,
  suppliers: z.array(z.object({ slug: z.string(), code: z.string(), name: z.string() })),
  references: z.array(z.object({
    po_slug: z.string(),
    po_number: z.string().nullable(),
    incoming_slug: z.string(),
    incoming_number: z.string(),
    sj_number: z.string(),
    sj_date: StockBusinessDateSchema,
  })),
  signatures: z.array(QCHandoverSignatureSchema)
    .length(QC_HANDOVER_SIGNATURE_POSITIONS.length, "Print memuat lima posisi TTD")
    .refine(
      (rows) => rows.every((row, index) => row.position === QC_HANDOVER_SIGNATURE_POSITIONS[index]),
      "Urutan posisi TTD tidak sesuai",
    ),
  watermark: z.enum(QC_HANDOVER_WATERMARKS).nullable(),
  generated_at: zDate,
});
export type ResponseQCHandoverPrintDataDTO = z.infer<typeof ResponseQCHandoverPrintDataSchema>;

// ─── Query / Param ───────────────────────────────────────────────────────────
export const QC_HANDOVER_SORT_KEYS = ["created_at", "occurred_on", "handover_number"] as const;

export const QueryQCHandoverSchema = z.object({
  // Prefix search on the handover number.
  search: z.string().trim().max(100, "Pencarian maksimal 100 karakter").transform((value) => value || undefined).optional(),
  status: QCHandoverStatusEnumSchema.optional(),
  pending_stage: QCApprovalStageEnumSchema.optional(),
  source_warehouse_slug: StockSlugSchema.optional(),
  destination_warehouse_slug: StockSlugSchema.optional(),
  date_from: StockBusinessDateSchema.optional(),
  date_to: StockBusinessDateSchema.optional(),
  page: zQueryNumber.pipe(z.number().int().min(1, "Halaman minimal 1")).default(1),
  take: zQueryNumber.pipe(z.number().int().min(1, "Jumlah per halaman minimal 1").max(100, "Jumlah per halaman maksimal 100")).default(25),
  sortBy: z.enum(QC_HANDOVER_SORT_KEYS).default("created_at"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
});
export type QueryQCHandoverDTO = z.infer<typeof QueryQCHandoverSchema>;

// ─── Response: Paginated list wrapper (shared BE↔FE contract) ────────────────
// The list endpoint returns PaginatedResponse<ResponseQCHandoverDTO, QueryQCHandoverDTO>.
export const ResponseQCHandoverListSchema = z.object({
  items: z.array(ResponseQCHandoverSchema),
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  take: z.number().int().positive(),
  query: QueryQCHandoverSchema,
});
export type ResponseQCHandoverListDTO = z.infer<typeof ResponseQCHandoverListSchema>;

export const ParamQCHandoverSchema = z.object({
  slug: StockSlugSchema,
});
export type ParamQCHandoverDTO = z.infer<typeof ParamQCHandoverSchema>;
```

Enums from `@erp/shared/enums`: `QCHandoverStatus`, `QCApprovalStage` (`QC`, `RM`), `QCApprovalDecision` (`APPROVED`, `REJECTED`).

### 3.1 Route request schemas

| Route | Required fields | Optional fields |
| --- | --- | --- |
| `POST /` | `source_warehouse_slug`, `destination_warehouse_slug`, `occurred_on`, `idempotency_key`, `items[]` (`lot_slug`, `expected_lot_version`, `qty`) | `notes` |
| `PATCH /:slug` | `expected_version`, `idempotency_key` | `source_warehouse_slug`, `destination_warehouse_slug`, `occurred_on`, `notes`, `items[]` |
| `POST /:slug/submit` | `expected_version`, `idempotency_key` | — |
| `POST /:slug/cancel` | `expected_version`, `idempotency_key`, `reason` | — |
| `POST /:slug/approve-qc`, `POST /:slug/approve-rm` | `expected_version`, `expected_revision`, `idempotency_key` | — |
| `POST /:slug/reject` | `expected_version`, `expected_revision`, `idempotency_key`, `reason` | — |
| `POST /:slug/receive` | `expected_version`, `expected_revision`, `idempotency_key`, `surrendered_by_user_slug` | `items[]` (physical check) |
| `POST /:slug/reverse` | `expected_version`, `idempotency_key`, `reason`, `physical_return_confirmed: true` | — |

All request objects are strict. An unknown field returns 422. `validateQCHandoverRequest`:

- `destination_warehouse_slug` must differ from `source_warehouse_slug`.
- One `lot_slug` at most one time in `items`.

`surrendered_by_user_slug` holds the account id (GUID) of an active user. Users have no slug. `received_by` is always the server actor.

### 3.2 Response fields

| Field | Meaning |
| --- | --- |
| `slug`, `handover_number` | `qch-<uuid>`. `QCH-YYYYMM-NNNNN`. |
| `status`, `version` | `QCHandoverStatus`. Each write and each attachment change adds 1 to `version`. |
| `revision` | Starts at 1. A material revision adds 1. Approve, reject, and receive act on one revision. |
| `source_warehouse`, `destination_warehouse` | `{ slug, name }` of the QC warehouse and the RM or FG warehouse |
| `destination_kind` | Optional `RM` or `FG`; stored at create from the lots' incoming. Receive and reverse use it |
| `items[].fg` | Optional `{ code, name } \| null`: the paired FG the lot becomes; after receive, the FG it posted (`qc_handover_items.fg_id`) |
| `occurred_on` | Document date. The ledger posts on the server date. |
| `cancel_reason`, `cancelled_by`, `cancelled_at` | Set by cancel |
| `surrendered_by` | `{ id, name }` snapshot of the surrendering officer |
| `received_by`, `received_at`, `receive_posting_group_id` | Receiver snapshot `{ id, email, name }` and the posting group |
| `reversed_by`, `reversed_at`, `reverse_reason`, `reverse_posting_group_id` | Reversal data. `reversed_by.name` is the actor email. |
| `pending_stage` | `QC` for `PENDING_QC_APPROVAL`, `RM` for `PENDING_RM_APPROVAL`, else `null` |
| `summary` | `item_count`, `total_qty` |
| `items[]` | Detail only. `lot` (`QCLotReferenceSchema`) and `qty` |
| `approvals[]` | Detail only. Immutable records with `revision`, `stage`, `decision`, `reason`, `actor`, `created_at`, `effective` (`true` only for the current revision) |
| `timeline[]`, `attachments[]` | Detail only |
| `replayed` | Mutation responses only |

Print data (`ResponseQCHandoverPrintDataSchema`):

- `handover`: the detail projection.
- `suppliers[]`, `references[]` (`po_slug`, `po_number`, `incoming_slug`, `incoming_number`, `sj_number`, `sj_date`): distinct values from the lots.
- `signatures[]`: five positions in print order `CREATED_BY`, `QC_APPROVER`, `RM_APPROVER`, `SURRENDERED_BY`, `RECEIVED_BY`. Each has `name`, `email`, `signed_at` from server actors and times, or `null`.
- `QC_APPROVER` and `RM_APPROVER` use only the `APPROVED` record of the current revision.
- `watermark`: `NOT_APPROVED` for `DRAFT` and `PENDING_*`, `REJECTED`, `CANCELLED`, `REVERSED`. `APPROVED` and `RECEIVED` have `null`.
- `generated_at`: server time.

## 4. Routing

| Method | Path | Route permission | Success | Main errors |
| --- | --- | --- | --- | --- |
| GET | `/` | `qc:handover:read` | 200 `PaginatedResponse<ResponseQCHandoverDTO, QueryQCHandoverDTO>` | 401, 403, 422 |
| POST | `/` | `qc:handover:write` | 201 new, 200 replay | 400, 401, 403, 404, 409, 422 |
| GET | `/:slug` | `qc:handover:read` | 200 detail | 401, 403, 404, 422 |
| PATCH | `/:slug` | `qc:handover:write` | 200 | 400, 401, 403, 404, 409, 422 |
| POST | `/:slug/submit` | `qc:handover:submit` | 200 | 400, 401, 403, 404, 409, 422 |
| POST | `/:slug/cancel` | `qc:handover:cancel` | 200 | 400, 401, 403, 404, 409, 422 |
| POST | `/:slug/approve-qc` | `qc:handover:approve-qc` | 200 | 400, 401, 403, 404, 409, 422 |
| POST | `/:slug/approve-rm` | `qc:handover:approve-rm` | 200 | 400, 401, 403, 404, 409, 422 |
| POST | `/:slug/reject` | route: `qc:handover:approve-qc` or `qc:handover:approve-rm`. Service: the key of the active stage. | 200 | 400, 401, 403, 404, 409, 422 |
| POST | `/:slug/receive` | `qc:handover:receive` | 201 new, 200 replay | 400, 401, 403, 404, 409, 422 |
| POST | `/:slug/reverse` | `qc:handover:reverse` | 201 new, 200 replay | 400, 401, 403, 404, 409, 422 |
| GET | `/:slug/print-data` | `qc:handover:read` and `qc:handover:print` | 200 `ResponseQCHandoverPrintDataDTO` | 401, 403, 404, 422 |

Every route except the list also needs the Purchase category read key (`purchase:po:<category>:read`) of every lot. A revise checks the current lots and the new lots.

Rules:

- A system position (`is_system`) passes every permission key check. It does not pass the maker-checker guards.
- The list returns only handovers whose lots all belong to categories that the actor can read.
- List filters: `status`, `pending_stage` (`QC` or `RM`, the approval queue), `source_warehouse_slug`, `destination_warehouse_slug`, `date_from` and `date_to` (`occurred_on`). `search` is a prefix match on `handover_number`.
- `occurred_on` must not be after today and must be in the correction window (current month and 6 months back, Asia/Jakarta).
- Source warehouse: `stock_role = QC_INCOMING`, type `RAW_MATERIAL`, not in the trash. Destination: `STANDARD`, type `RAW_MATERIAL`, not in the trash.
- Each lot must be in the source warehouse and must have the destination of its PO. A lot with a RECEIVE correction is refused.
- `qty` must not be more than the free GOOD of the lot: `good_qty − allocated_good_qty` + the own allocation of this document.
- Revise is allowed in `DRAFT`, `PENDING_QC_APPROVAL`, `PENDING_RM_APPROVAL`, `APPROVED`, and `REJECTED`.
- A material revise (new `items`, a new warehouse, or any revise of a `REJECTED` document) sets `DRAFT`, adds 1 to `revision`, and allocates again. Older approvals stay as history with `effective = false`.
- A revise of `notes` or `occurred_on` only keeps the status and the revision.
- A material revise without `items` keeps the current items and does not check their lot versions.
- Submit: only `DRAFT`.
- Approve QC: only `PENDING_QC_APPROVAL`. Approve RM: only `PENDING_RM_APPROVAL`. Reject: only a `PENDING_*` status, and `reason` is required.
- Approve and reject need the current `version` and `revision`.
- The maker of the document cannot approve or reject it. The author of the current material revision cannot approve or reject that revision.
- The RM approver must differ from the QC approver of the same revision.
- Each approval writes one immutable `QCApproval` with an actor name snapshot and the server time. Approval moves no stock.
- Receive: only `APPROVED`, with the current `version` and `revision`.
- Receive with `items`: the set of lots and the quantities must match the document exactly. A mismatch returns `QC_QUANTITY_MISMATCH`.
- Receive: the surrendering account must exist, be `ACTIVE`, and have no deleted user profile.
- Receive posts QC GOOD −qty and RM GOOD +qty in one posting group. If one side fails, the transaction rolls back.
- Reverse: only `RECEIVED`, one time. `physical_return_confirmed` must be `true`. The QC warehouse must not be in the trash.
- Reverse posts RM GOOD −qty and QC GOOD +qty. The ledger refuses the reversal when the RM balance is already used. `REVERSED` is terminal.

### 4.1 Idempotency

| Operation | Scope | Hash fields |
| --- | --- | --- |
| Create | `QC_HANDOVER_CREATE:<account id>` | `source_warehouse_slug`, `destination_warehouse_slug`, `occurred_on`, trimmed `notes`, sorted items (`lot_slug`, `expected_lot_version`, `qty`) |
| Revise | `QC_HANDOVER_REVISE:<account id>` | `slug`, `expected_version`, both warehouse slugs, `occurred_on`, `notes`, sorted items |
| Submit | `QC_HANDOVER_SUBMIT:<account id>` | `slug`, `expected_version` |
| Cancel | `QC_HANDOVER_CANCEL:<account id>` | `slug`, `expected_version`, trimmed `reason` |
| Approve QC | `QC_HANDOVER_APPROVE_QC:<account id>` | `slug`, `expected_version`, `expected_revision`, `reason` |
| Approve RM | `QC_HANDOVER_APPROVE_RM:<account id>` | `slug`, `expected_version`, `expected_revision`, `reason` |
| Reject | `QC_HANDOVER_REJECT:<account id>` | `slug`, `expected_version`, `expected_revision`, trimmed `reason` |
| Receive | `QC_HANDOVER_RECEIVE:<account id>` | `slug`, `expected_version`, `expected_revision`, `surrendered_by_user_slug`, sorted items |
| Reverse | `QC_HANDOVER_REVERSE:<account id>` | `slug`, `expected_version`, trimmed `reason`, `physical_return_confirmed` |

The replay rules are the same as in [Incoming README](../incoming/README.md) §4.1.
A handover replay checks the category read key of the current lots and of the lots in the stored result, because a revision can replace the lots.

## 5. Database and index

Models: see `apps/api/docs/DATABASE.md` §QC Incoming.

- `qc_handovers`: `slug @unique`, `handover_number @unique`, `receive_posting_group_id @unique`, `reverse_posting_group_id @unique`. Indexes `(status, created_at)`, `(source_warehouse_id, created_at)`, `(destination_warehouse_id, created_at)`, `occurred_on`, `created_at`, GIN trigram on `handover_number`.
- `qc_handover_items`: `@@unique([handover_id, lot_id])`. Composite foreign keys keep the item, the handover, and the lot on the same source and destination.
- `qc_approvals`: `@@unique([handover_id, revision, stage])`. One decision per stage and revision.
- CHECK constraints: version and revision > 0, source ≠ destination, receive and reverse fields set by status, `CANCELLED` needs `cancelled_at` and `cancel_reason`, positive item quantity, `REJECTED` approval needs `reason`.

## 6. Error catalog

| HTTP | Code | Message | Trigger |
| --- | --- | --- | --- |
| 400 | `QC_STATE_INVALID` | `Lot <code> sudah dikoreksi penerimaannya` | Lot with a RECEIVE correction |
| 400 | `QC_STATE_INVALID` | `Lot <code> tidak berada di gudang QC asal` | Lot outside the source warehouse |
| 400 | `QC_STATE_INVALID` | `Dokumen penyerahan tidak dapat direvisi pada status ini`, `Dokumen penyerahan tidak dapat dibatalkan pada status ini` | Revise or cancel of `RECEIVED`, `CANCELLED`, or `REVERSED` |
| 400 | `QC_STATE_INVALID` | `Hanya draft yang dapat diajukan` | Submit outside `DRAFT` |
| 400 | `QC_STATE_INVALID` | `Dokumen tidak menunggu approval Kepala QC` | Approve QC outside `PENDING_QC_APPROVAL` |
| 400 | `QC_STATE_INVALID` | `Approval Kepala Gudang RM menunggu approval Kepala QC` | Approve RM outside `PENDING_RM_APPROVAL` |
| 400 | `QC_STATE_INVALID` | `Dokumen tidak berada pada tahap approval` | Reject outside a `PENDING_*` status |
| 400 | `QC_STATE_INVALID` | `Alasan penolakan wajib diisi` | Reject with an empty reason after trim |
| 400 | `QC_STATE_INVALID` | `Hanya dokumen yang sudah disetujui dua tahap yang dapat diterima` | Receive outside `APPROVED` |
| 400 | `QC_STATE_INVALID` | `Petugas penyerah tidak ditemukan atau tidak aktif` | Unknown, inactive, or deleted surrendering account |
| 400 | `QC_STATE_INVALID` | `Hanya dokumen yang sudah diterima yang dapat dibalik, satu kali` | Reverse outside `RECEIVED` |
| 400 | `QC_APPROVAL_ACTOR_INVALID` | `Pembuat dokumen tidak dapat memutuskan dokumennya sendiri` | Maker approves or rejects |
| 400 | `QC_APPROVAL_ACTOR_INVALID` | `Penyusun revisi tidak dapat memutuskan revisinya sendiri` | Author of the current revision approves or rejects |
| 400 | `QC_APPROVAL_ACTOR_INVALID` | `Actor tahap QC dan RM harus berbeda` | RM approver is the QC approver |
| 400 | `QC_QUANTITY_MISMATCH` | `Jumlah fisik berbeda dari dokumen; revisi dokumen dan ajukan approval ulang` | Receive `items` differ from the document |
| 400 | `QC_DESTINATION_MISMATCH` | `Gudang tujuan wajib gudang STANDARD bertipe RAW_MATERIAL atau FG`, `Tujuan lot <code> tidak sesuai gudang tujuan PO`, `Satu penyerahan hanya memuat lot dengan jenis tujuan yang sama` | Destination not valid, a lot of another PO destination, or RM and FG lots mixed |
| 400 | `WAREHOUSE_STOCK_ROLE_INVALID` | `Gudang asal wajib gudang QC_INCOMING bertipe RAW_MATERIAL` | Source warehouse not valid or in the trash |
| 400 | `STOCK_INSUFFICIENT` | `GOOD bebas lot <code> tidak mencukupi`, `Alokasi GOOD lot <code> tidak mencukupi`, `Saldo kondisi stok tidak mencukupi` | Free GOOD too low, allocation too low at receive, or RM or FG balance already used at reverse |
| 409 | `HANDOVER_FG_PAIR_INVALID` | `RM Kertas Tester tidak lagi punya FG pasangan yang aktif; perbaiki pasangannya dulu` | FG receive of a lot whose RM lost its pair, or whose FG is deleted |
| 422 | `QC_FG_QTY_NOT_WHOLE` | `Lot Kertas Tester ke gudang FG wajib berjumlah bulat` | Fractional handover qty on an FG lot |
| 400 | `STOCK_DATE_INVALID` | `Tanggal tidak boleh melewati hari ini`, `Bulan di luar jangkauan koreksi (maks 6 bulan ke belakang, tidak boleh bulan depan)` | `occurred_on` not valid |
| 401 | `UNAUTHORIZED` | `Bearer token required`, `Invalid or expired access token`, `Account not found` | Authentication failure |
| 403 | `FORBIDDEN` | `Permission required: <key>`, `One permission required: <keys>` | Missing route key, stage key on reject, or category read key |
| 404 | `QC_DOCUMENT_NOT_FOUND` | `Dokumen penyerahan tidak ditemukan`, `Lot tidak ditemukan`, `Gudang penyerahan tidak ditemukan` | Unknown reference |
| 409 | `WAREHOUSE_ARCHIVED` | `Gudang tujuan stok sudah diarsipkan; pulihkan gudang terlebih dahulu` | Reverse when the QC warehouse is in the trash |
| 409 | `IDEMPOTENCY_CONFLICT` | `Idempotency key sudah dipakai untuk payload lain` | Same key with another payload |
| 409 | `STALE_VERSION` | `Versi dokumen sudah berubah, muat ulang data` | `expected_version`, `expected_revision`, or `expected_lot_version` is not current |
| 409 | `STOCK_POSTING_CONFLICT` | `Posting QC bentrok, coba lagi`, `Saldo stok berubah bersamaan, coba lagi` | Concurrent write or balance change |
| 422 | `VALIDATION_ERROR` | `Validasi gagal`, `Konfirmasi barang kembali fisik wajib dicentang` | Schema failure, unknown field, or reverse without the physical return confirmation |

The error body is `{ success: false, error, message, code, requestId }`. A `VALIDATION_ERROR` also has `details`.

## 7. Testing

| File | Scope |
| --- | --- |
| `packages/shared/src/qc/handover/handover.schema.test.ts` | Request picks, signature order, print data, query |
| `src/test/qc/handover/handover.service.test.ts` | Draft and GOOD allocation (QC-14, QC-17, QC-24) |
| `src/test/qc/handover/handover.approval.test.ts` | Sequential approvals and maker-checker (QC-15, QC-16), rejection and revision (QC-17, QC-18) |
| `src/test/qc/handover/handover.receive.test.ts` | Receive into RM (QC-18, QC-19, QC-22, QC-25), reverse |
| `src/test/qc/handover/handover.print.test.ts` | Print data (QC-19) and its route |
| `src/test/qc/handover/handover.routes.test.ts` | Draft, approval, receive, and reverse routes with `safeParse` of the shared schema |

Run from `apps/api` on the assigned test slot: `bun test --serial src/test/qc/handover`.

## 8. Add-feature checklist

1. Change `handover.schema.ts` in `packages/shared` first, with a schema test.
2. Write the failing service or route test, then change the service.
3. Keep the GOOD allocation and the stock change inside the handover transaction, in the lock order of §2.
4. Keep the maker-checker guards for `is_system` actors.
5. Update this README, `frontend-integration.md`, the UIT document, and the Postman folder `QC → Handover`.
6. Run `bun run typecheck` and the affected tests on the assigned test slot.

## 9. Cross-references

- FE contract: [frontend-integration.md](./frontend-integration.md).
- Incoming: [../incoming/README.md](../incoming/README.md). Attachment: [../attachment/README.md](../attachment/README.md).
- Database: [../../../DATABASE.md](../../../DATABASE.md).
- Global: [ERROR_HANDLING](../../../ERROR_HANDLING.md), [AUTH](../../../AUTH.md).
- UIT: [QC Incoming FE UIT](../../../../../../docs/testing/qc-incoming-fe-uit.md).
