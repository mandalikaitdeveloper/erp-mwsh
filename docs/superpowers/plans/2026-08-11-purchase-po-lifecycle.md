# Purchase PO Open Plan 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `subagent-driven-development` (recommended) or `executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Lock the complete Purchase PO/receipt baseline contract and persistence, then deliver Forecast Work Order purchasing reads and the Purchase Order lifecycle through draft, order, amend, and cancel without implementing receipt posting or Open-by-RM.

**Architecture:** `@erp/shared` is the only wire-contract source. Its first commit is the official BE/FE fork; after that commit frontend work may start while the backend proceeds through Prisma, service, controller/routes, and tests. The backend owns a transactional `PurchaseOrder` aggregate with explicit Work Order allocations, optimistic versions, monthly document sequences, typed audit history, and permission checks on every route.

**Tech Stack:** Bun 1.3, TypeScript 6, Zod 4, Hono, Prisma 7 with PostgreSQL, PASETO Bearer RBAC, Bun Test.

**Approved design:** `docs/superpowers/specs/2026-08-11-purchase-po-open-design.md`

---

## Scope Boundary

Plan 1 definitively creates both PO and receipt shared contracts and every Purchase Prisma enum/model. This is the one database and contract baseline consumed by Plan 2.

Plan 1 implements:

- Canonical PO and receipt Request/Response/Query/Param contracts in `@erp/shared`.
- Canonical Forecast RM Work Order list contract.
- Five shared Purchase permission keys.
- All Purchase persistence: PO, items, allocations, changes, receipts, receipt items, and document sequences.
- `GET /api/app/forecast/rm/workorders` with reservation and coverage quantities.
- A 409 reset guard whenever any Purchase allocation references a Work Order.
- PO list/detail, draft create/replace/delete, order, amend, and remainder cancel.
- Module mount, route/service tests, security review, database/module docs, and active Plan 1 Postman requests.

Plan 1 must not implement:

- A receipt schema/service/controller/route inside `apps/api`; only the shared receipt contract and Prisma receipt models are created.
- `POST /api/app/purchase/po/:slug/receipts`.
- `POST /api/app/purchase/po/receipts/:receipt_slug/reverse`.
- Receipt stock posting, `RMStock` mutation, or receipt-linked `StockMovement` creation.
- `GET /api/app/purchase/po/open/by-rm/:rm_slug`.
- Forecast `open_po_quantity` persistence query or aggregate integration.
- Purchase or Forecast frontend implementation.
- Import, export, PDF, or legacy migration.

## Official Contract Fork

```text
Task 1: @erp/shared PO + receipt + Forecast Work Order + RBAC
  |
  | commit: feat(shared): add purchase order contracts
  |
  +------------------------- OFFICIAL BE/FE FORK -------------------------+
  |                                                                      |
  v                                                                      v
Backend Plan 1: Tasks 2-12                                  Frontend may start immediately
```

Task numbers after Task 1 describe backend readability and dependencies; they do not gate frontend work. Frontend does not wait for Prisma migration, generation, backend routes, or a running API.

## Global Constraints

- Execute on `feature/purchase-po-open`.
- Use Bun only. Prefix every command, including each command in a chain, with `rtk`.
- All base wire schemas live in `packages/shared/src/**`; backend schema files only re-export.
- PO and receipt each export exactly Request/Response/Query/Param Schema+DTO pairs. Do not export `RequestCreate*`, `RequestUpdate*`, `RequestOrder*`, `RequestAmend*`, `RequestCancel*`, `RequestReceive*`, or `RequestReverse*`.
- Request/Query/Param DTOs use `z.input`; response DTOs use `z.infer`.
- Action validators derive from canonical requests using `.pick()`, `.omit()`, `.partial()`, `.required()`, and `.superRefine()` at the route consumer.
- Boundary casing remains `snake_case`; business dates normalize to UTC midnight; Decimal values serialize as finite JSON numbers.
- Every new Plan 1 route calls `validate(target, schema, 400)` explicitly. Boundary query/param/json parse failures are 400; service domain failures remain 422.
- Receipt retry persistence uses the single field name `request_hash` plus persisted `po_version`; no alternate hash field name is allowed. The PO-scoped idempotency unique is named exactly `purchase_receipt_po_idempotency_unique` in Prisma, migration SQL, and database tests.
- `ParamPurchaseReceiptSchema` owns only `receipt_slug`. Plan 2's normal receipt route uses `ParamPurchaseOrderSchema` for the parent PO slug.
- Normal receipt line input has optional `over_receipt_reason` and no `is_over_receipt`; Plan 2 infers over-receipt against locked server state. Top-level `reason` is reserved for the reversal action.
- Public receipt and PO-detail receipt responses omit `stock_movement_id`, while Prisma and database tests retain the internal one-to-one relation.
- Public Purchase identifiers are slugs. Only the existing numeric `RMWorkOrder.id` crosses the boundary as `work_order_id`.
- Quantity and unit price are `0.01..1_000_000_000.00`, maximum two decimals.
- Non-IDR exchange rate is `0.000001..1_000_000.000000`, maximum six decimals.
- Original-currency and IDR totals are each at most `90_000_000_000_000.00`; reject 422 before persistence, never clamp.
- Use `Prisma.Decimal` for currency/quantity calculations, never JavaScript floating-point arithmetic.
- Client input never authoritatively sets source, status, totals, coverage, receipt balances, open quantity, or stock delta.
- Purchase may query Forecast/Supplier/RM relations through Prisma but must not import another feature service. Forecast must not import `po.service.ts`.
- Only service-layer files import Prisma. Controllers remain thin; routes validate and authorize.
- Every POST/PUT/PATCH/DELETE handler calls `logActivity` after service success.
- Every route has an explicit exact `requirePerm`; parent auth is not an action permission.
- Non-system production positions receive no automatic Purchase grant. Permission assignment remains an explicit Position management operation after deployment.
- `is_system=true` remains the authoritative bypass; seed enumeration through `getAllPermissionKeys()` remains belt-and-braces.
- One PO has one supplier and one supplier currency. Active means `deleted_at IS NULL` for Supplier and RM; `SupplierMaterial` must exist.
- Active DRAFT allocations reserve Work Order quantity. Ordered non-cancelled allocations provide coverage. Reservations never exceed approved quantity.
- Any allocation, including DRAFT or fully cancelled historical allocation, blocks destructive Forecast Work Order reset with 409 and PO references.
- Purchase never creates, approves, resets, or changes `RMWorkOrder.status`.
- No Prisma `await` inside item/allocation/candidate loops. Pre-read and persist in batches.
- Lock Work Orders in ascending numeric ID and process PO lines/allocations in stable order.
- Every multi-table mutation is one bounded transaction. Raw SQL uses tagged templates, static identifiers, explicit row types, and `Prisma.join` for arrays.
- Every lifecycle request uses `expected_version`; guarded update/delete matching zero rows returns 409.
- PO number is assigned only on order as `PO-YYYYMM-NNNN`; sequence follows `po_date`; values above 9999 return 409.
- Order/amend/cancel write `PurchaseOrderChange` atomically. Amend/cancel require a non-empty reason.
- Amend may increase ordered quantity but cannot reduce it. Reduction occurs only through explicit monotonic cancellation deltas.
- Cancellation allocation deltas plus manual delta must exactly equal each item cancellation delta; never distribute implicitly.
- DRAFT may be hard-deleted in allocation-item-header order. Published Purchase records use `Restrict` and are never hard-deleted by Plan 1 routes.
- No `any`, `as any`, `Record<string, any>`, bare `Function`, lazy `unknown`, or double assertion in module code.
- Tests use real PostgreSQL and Redis via preload, scoped fixture prefixes, `TEST_SUPERADMIN_ID`/`TEST_STAFF_ID`, and `is_system=false` for 403 tokens.
- Static/action routes precede `/:slug` routes.
- Receipt service/routes and Open-by-RM must remain absent and are verified in Tasks 9, 10, and 12.
- `ResponsePurchaseOrderOpenByRmSchema` is nevertheless part of the Task 1 shared fork so Plan 3 consumes the locked contract without changing Plan 1 routes.
- Use frequent Conventional Commits; do not push or create a PR while executing this plan unless separately requested.

## File Responsibility Map

| File                                                                             | Action | Responsibility                                           |
| -------------------------------------------------------------------------------- | ------ | -------------------------------------------------------- |
| `packages/shared/src/purchase/po/po.schema.ts`                                   | Create | Canonical PO four-pair contract and named nested schemas |
| `packages/shared/src/purchase/po/po.schema.test.ts`                              | Create | PO request/response/query/param contract tests           |
| `packages/shared/src/purchase/po/index.ts`                                       | Create | PO contract re-export                                    |
| `packages/shared/src/purchase/receipt/receipt.schema.ts`                         | Create | Canonical receipt four-pair contract for Plan 2          |
| `packages/shared/src/purchase/receipt/receipt.schema.test.ts`                    | Create | Receipt and reversal contract tests                      |
| `packages/shared/src/purchase/receipt/index.ts`                                  | Create | Receipt contract re-export                               |
| `packages/shared/src/purchase/index.ts`                                          | Create | Purchase package re-export                               |
| `packages/shared/src/forecast/rm/rm-forecast.schema.ts`                          | Modify | Work Order list/query nested contract                    |
| `packages/shared/src/forecast/rm/rm-forecast.schema.test.ts`                     | Modify | Work Order contract parsing tests                        |
| `packages/shared/src/rbac/permissions.ts`                                        | Modify | Five Purchase permission keys                            |
| `apps/api/prisma/schema.prisma`                                                  | Modify | All Purchase enums/models and existing model relations   |
| `apps/api/prisma/migrations/20260811160000_purchase_po_open_plan1/migration.sql` | Create | Complete Purchase baseline migration and checks          |
| `apps/api/src/test/setup.ts`                                                     | Modify | FK-safe Purchase cleanup                                 |
| `apps/api/src/test/purchase/po/po.database.test.ts`                              | Create | Persistence constraints and defaults                     |
| `apps/api/src/modules/application/forecast/rm/rm-forecast.service.ts`            | Modify | Work Order list and reset guard                          |
| `apps/api/src/modules/application/forecast/rm/rm-forecast.controller.ts`         | Modify | Work Order list handler and reset actor                  |
| `apps/api/src/modules/application/forecast/rm/rm-forecast.route.ts`              | Modify | Work Order list route                                    |
| `apps/api/src/test/forecast/rm/rm-forecast.work-order.service.test.ts`           | Modify | Coverage and reset guard service tests                   |
| `apps/api/src/test/forecast/rm/rm-forecast.routes.test.ts`                       | Modify | Work Order list/reset route tests                        |
| `apps/api/src/modules/application/purchase/purchase.route.ts`                    | Create | Purchase router mounting `/po`                           |
| `apps/api/src/modules/application/purchase/po/po.schema.ts`                      | Create | Shared PO contract re-export only                        |
| `apps/api/src/modules/application/purchase/po/internal/po-invariants.shared.ts`  | Create | Decimal, source, status, and cancellation rules          |
| `apps/api/src/modules/application/purchase/po/internal/po-lock.shared.ts`        | Create | Typed PO/Work Order/sequence row locks                   |
| `apps/api/src/modules/application/purchase/po/internal/po-map.shared.ts`         | Create | Prisma-to-wire and typed timeline mapping                |
| `apps/api/src/modules/application/purchase/po/po.service.ts`                     | Create | PO reads and lifecycle business logic                    |
| `apps/api/src/modules/application/purchase/po/po.controller.ts`                  | Create | Thin handlers, statuses, and activity logs               |
| `apps/api/src/modules/application/purchase/po/po.route.ts`                       | Create | PO validators and explicit permissions                   |
| `apps/api/src/modules/application/app.routes.ts`                                 | Modify | Mount `/purchase` under `/api/app`                       |
| `apps/api/src/test/purchase/po/po.service.test.ts`                               | Create | Real-DB lifecycle and concurrency tests                  |
| `apps/api/src/test/purchase/po/po.routes.test.ts`                                | Create | HTTP, auth, activity, and contract tests                 |
| `apps/api/docs/DATABASE.md`                                                      | Modify | Purchase ERD/enums/indexes                               |
| `apps/api/docs/application/purchase/po/README.md`                                | Create | Backend module documentation                             |
| `apps/api/docs/application/purchase/po/frontend-integration.md`                  | Create | BE/FE contract and future gates                          |
| `apps/api/docs/postman/erp-flamboyan.postman_collection.json`                    | Modify | Active Plan 1 Purchase/PO requests                       |

### Task 1: Lock Shared PO, Receipt, Forecast Work Order, And RBAC Contracts

**REQUIRED SKILL:** `backend-schema-dto`, `frontend-schema-dto`, `backend-type-safety`, `rbac-permissions`

**Files:**

- Create: `packages/shared/src/purchase/po/po.schema.ts`
- Create: `packages/shared/src/purchase/po/po.schema.test.ts`
- Create: `packages/shared/src/purchase/po/index.ts`
- Create: `packages/shared/src/purchase/receipt/receipt.schema.ts`
- Create: `packages/shared/src/purchase/receipt/receipt.schema.test.ts`
- Create: `packages/shared/src/purchase/receipt/index.ts`
- Create: `packages/shared/src/purchase/index.ts`
- Modify: `packages/shared/src/forecast/rm/rm-forecast.schema.ts`
- Modify: `packages/shared/src/forecast/rm/rm-forecast.schema.test.ts`
- Modify: `packages/shared/src/rbac/permissions.ts`

- [ ] **Step 1: Write failing PO contract tests**

Create tests that import all four canonical pairs and assert a manual draft, derived order/cancel requests, bounds, and a detail response:

```ts
import { describe, expect, test } from "bun:test";
import {
  ParamPurchaseOrderSchema,
  QueryPurchaseOrderSchema,
  RequestPurchaseOrderSchema,
  PurchaseOrderReceiptSummarySchema,
  ResponsePurchaseOrderOpenByRmLineSchema,
  ResponsePurchaseOrderOpenByRmSchema,
  type ResponsePurchaseOrderOpenByRmDTO,
  ResponsePurchaseOrderSchema,
} from "./po.schema";

const manualDraft = {
  supplier_slug: "supplier-idr",
  po_date: "2026-08-11",
  exchange_rate: 1,
  items: [
    {
      rm_slug: "alcohol-denatured-96p",
      ordered_qty: 100,
      manual_qty: 100,
      unit_price: 45_000,
      allocations: [],
    },
  ],
};

describe("Purchase Order shared contract", () => {
  test("accepts an IDR manual draft", () => {
    expect(RequestPurchaseOrderSchema.safeParse(manualDraft).success).toBe(
      true,
    );
  });

  test("rejects quantity precision above two decimals", () => {
    expect(
      RequestPurchaseOrderSchema.safeParse({
        ...manualDraft,
        items: [{ ...manualDraft.items[0], ordered_qty: 10.001 }],
      }).success,
    ).toBe(false);
  });

  test("derives order and explicit cancellation requests", () => {
    const order = RequestPurchaseOrderSchema.pick({
      expected_version: true,
    }).required({ expected_version: true });
    const cancel = RequestPurchaseOrderSchema.pick({
      expected_version: true,
      reason: true,
      cancellations: true,
    }).required({ expected_version: true, reason: true, cancellations: true });
    expect(order.parse({ expected_version: 1 })).toEqual({
      expected_version: 1,
    });
    expect(
      cancel.safeParse({
        expected_version: 4,
        reason: "Supplier tidak dapat memenuhi sisa pesanan",
        cancellations: [
          {
            item_slug: "po-item-a",
            cancel_qty: 20,
            allocation_cancellations: [{ work_order_id: 42, cancel_qty: 15 }],
            manual_cancel_qty: 5,
          },
        ],
      }).success,
    ).toBe(true);
  });

  test("validates list query and public slug", () => {
    expect(
      QueryPurchaseOrderSchema.safeParse({
        open_only: true,
        page: 1,
        take: 25,
        sort_by: "created_at",
        sort_order: "desc",
      }).success,
    ).toBe(true);
    expect(
      ParamPurchaseOrderSchema.safeParse({ slug: "draft-po-a" }).success,
    ).toBe(true);
  });

  test("PO detail receipt history exposes reversal and reversibility links", () => {
    const receipt = {
      slug: "receipt-a",
      receipt_number: "RCV-202608-0001",
      type: "RECEIPT" as const,
      warehouse: { slug: "gudang-rm", name: "Gudang RM" },
      receipt_date: new Date("2026-08-11T00:00:00.000Z"),
      original_receipt_slug: null,
      created_by: "warehouse@test.local",
      created_at: new Date("2026-08-11T08:00:00.000Z"),
      items: [
        {
          slug: "receipt-item-a",
          po_item_slug: "po-item-a",
          rm: {
            slug: "alcohol-denatured-96p",
            code: "RM00001",
            name: "Alcohol Denatured 96%",
            uom: "L",
          },
          type: "RECEIPT" as const,
          qty: 10,
          over_receipt_reason: "Kelebihan kirim dari supplier",
          reversal_reason: null,
          reversal_of_item_slug: null,
          reversed_by_item_slug: "receipt-item-reversal-a",
          is_reversible: false,
          created_by: "warehouse@test.local",
          created_at: new Date("2026-08-11T08:00:00.000Z"),
        },
      ],
    };
    expect(
      PurchaseOrderReceiptSummarySchema.parse(receipt).items[0],
    ).toMatchObject({
      slug: "receipt-item-a",
      po_item_slug: "po-item-a",
      type: "RECEIPT",
      over_receipt_reason: "Kelebihan kirim dari supplier",
      reversal_reason: null,
      reversed_by_item_slug: "receipt-item-reversal-a",
      is_reversible: false,
      created_by: "warehouse@test.local",
    });
  });
});
```

- [ ] **Step 2: Write failing receipt baseline contract tests**

```ts
import { describe, expect, test } from "bun:test";
import {
  ParamPurchaseReceiptSchema,
  RequestPurchaseReceiptSchema,
  ResponsePurchaseReceiptSchema,
} from "./receipt.schema";

describe("Purchase Receipt shared contract", () => {
  test("accepts an idempotent receipt request", () => {
    expect(
      RequestPurchaseReceiptSchema.safeParse({
        expected_version: 3,
        idempotency_key: "4f42e875-6912-4239-a98e-e589e9240564",
        warehouse_slug: "gudang-rm",
        receipt_date: "2026-08-11",
        items: [{ po_item_slug: "po-item-a", qty: 10 }],
      }).success,
    ).toBe(true);
  });

  test("accepts an optional over-receipt reason without a client over-receipt flag", () => {
    const parsed = RequestPurchaseReceiptSchema.parse({
      expected_version: 3,
      idempotency_key: "4f42e875-6912-4239-a98e-e589e9240564",
      warehouse_slug: "gudang-rm",
      receipt_date: "2026-08-11",
      items: [
        {
          po_item_slug: "po-item-a",
          qty: 10,
          over_receipt_reason: "Kelebihan kirim dari supplier",
        },
      ],
    });
    expect(parsed.items?.[0]).toEqual({
      po_item_slug: "po-item-a",
      qty: 10,
      over_receipt_reason: "Kelebihan kirim dari supplier",
    });
  });

  test("rejects the removed nested is_over_receipt flag", () => {
    expect(
      RequestPurchaseReceiptSchema.safeParse({
        expected_version: 3,
        idempotency_key: "4f42e875-6912-4239-a98e-e589e9240564",
        warehouse_slug: "gudang-rm",
        receipt_date: "2026-08-11",
        items: [
          {
            po_item_slug: "po-item-a",
            qty: 10,
            is_over_receipt: true,
          },
        ],
      }).success,
    ).toBe(false);
  });

  test("derives a full-line reversal request", () => {
    const reverse = RequestPurchaseReceiptSchema.pick({
      expected_version: true,
      idempotency_key: true,
      receipt_item_slug: true,
      reason: true,
    }).required({
      expected_version: true,
      idempotency_key: true,
      receipt_item_slug: true,
      reason: true,
    });
    expect(
      reverse.safeParse({
        expected_version: 5,
        idempotency_key: "86a46dba-096c-4edc-b7bf-c62053fd8d99",
        receipt_item_slug: "receipt-item-a",
        reason: "Barang dicatat pada gudang yang salah",
      }).success,
    ).toBe(true);
  });

  test("validates the immutable receipt response and public param", () => {
    expect(
      ResponsePurchaseReceiptSchema.safeParse({
        slug: "receipt-a",
        receipt_number: "RCV-202608-0001",
        po_slug: "po-a",
        warehouse: { slug: "gudang-rm", name: "Gudang RM" },
        type: "RECEIPT",
        receipt_date: new Date("2026-08-11T00:00:00.000Z"),
        original_receipt_date: null,
        original_period_month: null,
        notes: null,
        created_by: "warehouse@test.local",
        created_at: new Date("2026-08-11T08:00:00.000Z"),
        items: [
          {
            slug: "receipt-item-a",
            po_item_slug: "po-item-a",
            rm: {
              slug: "alcohol-denatured-96p",
              code: "RM00001",
              name: "Alcohol Denatured 96%",
              uom: "L",
            },
            type: "RECEIPT",
            qty: 10,
            over_receipt_reason: "Kelebihan kirim dari supplier",
            reversal_reason: null,
            reversal_of_item_slug: null,
            reversed_by_item_slug: null,
            is_reversible: true,
            created_by: "warehouse@test.local",
            created_at: new Date("2026-08-11T08:00:00.000Z"),
          },
        ],
        po_version: 4,
      }).success,
    ).toBe(true);
    expect(
      ParamPurchaseReceiptSchema.safeParse({ receipt_slug: "receipt-a" })
        .success,
    ).toBe(true);
    expect(ParamPurchaseReceiptSchema.safeParse({ slug: "po-a" }).success).toBe(
      false,
    );
  });
});
```

- [ ] **Step 3: Add failing Forecast Work Order contract assertions**

```ts
test("Work Order list exposes reservation and coverage", () => {
  expect(
    ResponseForecastRmWorkOrderListItemSchema.safeParse({
      work_order_id: 42,
      rm_slug: "alcohol-denatured-96p",
      rm_code: "RM00001",
      rm_name: "Alcohol Denatured 96%",
      uom: "L",
      month: 8,
      year: 2026,
      status: "APPROVED",
      approved_qty: 100,
      draft_reserved_qty: 20,
      ordered_covered_qty: 50,
      reserved_qty: 70,
      remaining_qty: 30,
      coverage: "RESERVED",
      preferred_supplier: {
        slug: "supplier-idr",
        code: "SUP-010",
        name: "PT Borregaard Indonesia",
        currency: "IDR",
        unit_price: 45_000,
        min_buy: 100,
        lead_time: 7,
      },
    }).success,
  ).toBe(true);
});

test("Work Order query accepts status, period, RM, and coverage", () => {
  expect(
    ForecastRmWorkOrderQuerySchema.safeParse({
      page: 1,
      take: 25,
      search: "Alcohol",
      status: "APPROVED",
      month: 8,
      year: 2026,
      coverage: "OPEN",
    }).success,
  ).toBe(true);
  expect(
    ForecastRmWorkOrderQuerySchema.safeParse({ coverage: "INVALID" }).success,
  ).toBe(false);
});

test("Open-by-RM uses the canonical quantity names", () => {
  const line = ResponsePurchaseOrderOpenByRmLineSchema.parse({
    po_slug: "po-a",
    po_number: "PO-202608-0001",
    po_date: new Date("2026-08-11T00:00:00.000Z"),
    status: "PARTIALLY_RECEIVED",
    supplier: { slug: "supplier-a", name: "Supplier A" },
    ordered_qty: 100,
    net_received_qty: 30,
    cancelled_qty: 10,
    open_qty: 60,
    uom: "L",
  });
  const parsed: ResponsePurchaseOrderOpenByRmDTO =
    ResponsePurchaseOrderOpenByRmSchema.parse({
      rm: {
        slug: "alcohol-denatured-96p",
        code: "RM00001",
        name: "Alcohol Denatured 96%",
        uom: "L",
      },
      ordered_qty: 100,
      net_received_qty: 30,
      cancelled_qty: 10,
      open_qty: 60,
      lines: [line],
    });
  expect(line.net_received_qty).toBe(30);
  expect(parsed.open_qty).toBe(60);
});
```

- [ ] **Step 4: Run the shared tests and verify RED**

Run from repository root:

```bash
rtk bun test packages/shared/src/purchase/po/po.schema.test.ts packages/shared/src/purchase/receipt/receipt.schema.test.ts packages/shared/src/forecast/rm/rm-forecast.schema.test.ts
```

Expected: FAIL because both Purchase schema modules and Forecast Work Order list exports do not exist.

- [ ] **Step 5: Implement the canonical PO contract**

Create exactly the four base pairs and named nested schemas. The key definitions are:

```ts
export const PURCHASE_ORDER_STATUS = [
  "DRAFT",
  "ORDERED",
  "PARTIALLY_RECEIVED",
  "RECEIVED",
  "CANCELLED",
] as const;
export const PURCHASE_ORDER_SOURCE = [
  "FORECAST_WORK_ORDER",
  "MANUAL",
  "MIXED",
] as const;
export const PURCHASE_ORDER_CHANGE_TYPE = [
  "ORDERED",
  "AMENDED",
  "REMAINDER_CANCELLED",
] as const;
export const PURCHASE_CURRENCY = ["IDR", "USD", "CNY", "EUR"] as const;

export const PurchaseQuantitySchema = z
  .number()
  .finite()
  .min(0.01)
  .max(1_000_000_000)
  .refine(
    (value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-8,
    "Maksimal 2 angka desimal",
  );
export const PurchaseExchangeRateSchema = z
  .number()
  .finite()
  .min(0.000001)
  .max(1_000_000)
  .refine(
    (value) =>
      Math.abs(value * 1_000_000 - Math.round(value * 1_000_000)) < 1e-6,
    "Maksimal 6 angka desimal",
  );

export const PurchaseOrderItemInputSchema = z.object({
  item_slug: z.string().trim().min(1).max(255).optional(),
  rm_slug: z.string().trim().min(1).max(255),
  ordered_qty: PurchaseQuantitySchema,
  manual_qty: z.number().finite().min(0).max(1_000_000_000),
  unit_price: PurchaseQuantitySchema,
  expected_delivery_date: z.date().nullable().optional(),
  notes: z.string().trim().max(1_000).nullable().optional(),
  override_reason: z.string().trim().min(1).max(500).nullable().optional(),
  allocations: z
    .array(
      z.object({
        work_order_id: z.number().int().positive(),
        allocated_qty: PurchaseQuantitySchema,
      }),
    )
    .max(100),
});

export const PurchaseOrderCancellationSchema = z.object({
  item_slug: z.string().trim().min(1).max(255),
  cancel_qty: PurchaseQuantitySchema,
  allocation_cancellations: z
    .array(
      z.object({
        work_order_id: z.number().int().positive(),
        cancel_qty: PurchaseQuantitySchema,
      }),
    )
    .max(100),
  manual_cancel_qty: z.number().finite().min(0).max(1_000_000_000),
});

export const RequestPurchaseOrderSchema = z.object({
  supplier_slug: z.string().trim().min(1).max(255).optional(),
  po_date: z.date().optional(),
  expected_delivery_date: z.date().nullable().optional(),
  currency: z.enum(PURCHASE_CURRENCY).optional(),
  exchange_rate: PurchaseExchangeRateSchema.optional(),
  exchange_rate_date: z.date().nullable().optional(),
  notes: z.string().trim().max(2_000).nullable().optional(),
  expected_version: z.number().int().positive().optional(),
  reason: z.string().trim().min(1).max(500).optional(),
  items: z.array(PurchaseOrderItemInputSchema).min(1).max(100).optional(),
  cancellations: z
    .array(PurchaseOrderCancellationSchema)
    .min(1)
    .max(100)
    .optional(),
});
export type RequestPurchaseOrderDTO = z.input<
  typeof RequestPurchaseOrderSchema
>;

export const QueryPurchaseOrderSchema = z.object({
  search: z.string().trim().max(100).optional(),
  status: z.enum(PURCHASE_ORDER_STATUS).optional(),
  supplier_slug: z.string().trim().min(1).max(255).optional(),
  rm_slug: z.string().trim().min(1).max(255).optional(),
  po_month: z.number().int().min(1).max(12).optional(),
  po_year: z.number().int().min(2000).max(2100).optional(),
  open_only: z.boolean().optional(),
  page: z.number().int().positive().default(1).optional(),
  take: z.number().int().positive().max(100).default(25).optional(),
  sort_by: z
    .enum(["created_at", "po_date", "po_number", "total_amount"])
    .default("created_at")
    .optional(),
  sort_order: z.enum(["asc", "desc"]).default("desc").optional(),
});
export type QueryPurchaseOrderDTO = z.input<typeof QueryPurchaseOrderSchema>;

export const ParamPurchaseOrderSchema = z.object({
  slug: z.string().trim().min(1).max(255),
  rm_slug: z.string().trim().min(1).max(255).optional(),
});
export type ParamPurchaseOrderDTO = z.input<typeof ParamPurchaseOrderSchema>;
```

Add the named nested schemas in the same file:

```ts
export const PurchaseOrderItemResponseSchema = z.object({
  slug: z.string(),
  rm: z.object({
    slug: z.string(),
    code: z.string().nullable(),
    name: z.string(),
    uom: z.string().nullable(),
  }),
  ordered_qty: z.number().positive(),
  net_received_qty: z.number().nonnegative(),
  cancelled_qty: z.number().nonnegative(),
  open_qty: z.number().nonnegative(),
  manual_qty: z.number().nonnegative(),
  unit_price: z.number().positive(),
  line_total: z.number().nonnegative(),
  line_total_idr: z.number().nonnegative(),
  expected_delivery_date: z.date().nullable(),
  notes: z.string().nullable(),
  override_reason: z.string().nullable(),
  allocations: z.array(
    z.object({
      work_order_id: z.number().int().positive(),
      month: z.number().int().min(1).max(12),
      year: z.number().int().min(2000).max(2100),
      approved_qty: z.number().nonnegative(),
      allocated_qty: z.number().positive(),
      cancelled_qty: z.number().nonnegative(),
      active_qty: z.number().nonnegative(),
    }),
  ),
});

export const PurchaseOrderTimelineEntrySchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("ORDERED"),
    reason: z.null(),
    actor: z.string(),
    created_at: z.date(),
    before: z.object({
      status: z.literal("DRAFT"),
      version: z.number().int().positive(),
    }),
    after: z.object({
      status: z.literal("ORDERED"),
      version: z.number().int().positive(),
      po_number: z.string(),
    }),
  }),
  z.object({
    type: z.literal("AMENDED"),
    reason: z.string().min(1),
    actor: z.string(),
    created_at: z.date(),
    before: z.object({
      version: z.number().int().positive(),
      total_amount: z.number().nonnegative(),
      total_amount_idr: z.number().nonnegative(),
    }),
    after: z.object({
      version: z.number().int().positive(),
      total_amount: z.number().nonnegative(),
      total_amount_idr: z.number().nonnegative(),
    }),
  }),
  z.object({
    type: z.literal("REMAINDER_CANCELLED"),
    reason: z.string().min(1),
    actor: z.string(),
    created_at: z.date(),
    before: z.object({
      version: z.number().int().positive(),
      status: z.enum(PURCHASE_ORDER_STATUS),
    }),
    after: z.object({
      version: z.number().int().positive(),
      status: z.enum(PURCHASE_ORDER_STATUS),
    }),
  }),
]);

export const PurchaseOrderReceiptSummarySchema = z.object({
  slug: z.string(),
  receipt_number: z.string(),
  type: z.enum(["RECEIPT", "REVERSAL"]),
  warehouse: z.object({ slug: z.string(), name: z.string() }),
  receipt_date: z.date(),
  original_receipt_slug: z.string().nullable(),
  created_by: z.string(),
  created_at: z.date(),
  items: z.array(
    z.object({
      slug: z.string(),
      po_item_slug: z.string(),
      rm: z.object({
        slug: z.string(),
        code: z.string().nullable(),
        name: z.string(),
        uom: z.string().nullable(),
      }),
      type: z.enum(["RECEIPT", "REVERSAL"]),
      qty: z.number().positive(),
      over_receipt_reason: z.string().nullable(),
      reversal_reason: z.string().nullable(),
      reversal_of_item_slug: z.string().nullable(),
      reversed_by_item_slug: z.string().nullable(),
      is_reversible: z.boolean(),
      created_by: z.string(),
      created_at: z.date(),
    }),
  ),
});

// Declare every nested response const above the parent that references it.
// This order is required: JS const bindings are in the temporal dead zone until initialized.
export const ResponsePurchaseOrderSchema = z.object({
  slug: z.string(),
  po_number: z.string().nullable(),
  supplier: z.object({ slug: z.string(), code: z.string(), name: z.string() }),
  source: z.enum(PURCHASE_ORDER_SOURCE),
  status: z.enum(PURCHASE_ORDER_STATUS),
  currency: z.enum(PURCHASE_CURRENCY),
  exchange_rate: z.number().positive(),
  exchange_rate_date: z.date().nullable(),
  version: z.number().int().positive(),
  po_date: z.date(),
  expected_delivery_date: z.date().nullable(),
  notes: z.string().nullable(),
  total_amount: z.number().nonnegative(),
  total_amount_idr: z.number().nonnegative(),
  ordered_by: z.string().nullable(),
  ordered_at: z.date().nullable(),
  cancelled_by: z.string().nullable(),
  cancelled_at: z.date().nullable(),
  created_by: z.string(),
  updated_by: z.string(),
  created_at: z.date(),
  updated_at: z.date(),
  items: z.array(PurchaseOrderItemResponseSchema),
  receipts: z.array(PurchaseOrderReceiptSummarySchema),
  timeline: z.array(PurchaseOrderTimelineEntrySchema),
});
export type ResponsePurchaseOrderDTO = z.infer<
  typeof ResponsePurchaseOrderSchema
>;

export const ResponsePurchaseOrderListRowSchema =
  ResponsePurchaseOrderSchema.pick({
    slug: true,
    po_number: true,
    supplier: true,
    source: true,
    status: true,
    currency: true,
    version: true,
    po_date: true,
    expected_delivery_date: true,
    total_amount: true,
    total_amount_idr: true,
    created_at: true,
    updated_at: true,
  }).extend({
    item_count: z.number().int().nonnegative(),
    ordered_qty: z.number().nonnegative(),
    net_received_qty: z.number().nonnegative(),
    cancelled_qty: z.number().nonnegative(),
    open_qty: z.number().nonnegative(),
  });

export const ResponsePurchaseOrderDeleteSchema = z.object({
  deleted_slug: z.string(),
  matched_version: z.number().int().positive(),
});

export const ResponsePurchaseOrderOpenByRmLineSchema = z.object({
  po_slug: z.string(),
  po_number: z.string(),
  po_date: z.date(),
  status: z.enum(["ORDERED", "PARTIALLY_RECEIVED"]),
  supplier: z.object({ slug: z.string(), name: z.string() }),
  ordered_qty: z.number().positive(),
  net_received_qty: z.number().nonnegative(),
  cancelled_qty: z.number().nonnegative(),
  open_qty: z.number().positive(),
  uom: z.string().nullable(),
});

export const ResponsePurchaseOrderOpenByRmSchema = z.object({
  rm: z.object({
    slug: z.string(),
    code: z.string().nullable(),
    name: z.string(),
    uom: z.string().nullable(),
  }),
  ordered_qty: z.number().nonnegative(),
  net_received_qty: z.number().nonnegative(),
  cancelled_qty: z.number().nonnegative(),
  open_qty: z.number().nonnegative(),
  lines: z.array(ResponsePurchaseOrderOpenByRmLineSchema),
});
export type ResponsePurchaseOrderOpenByRmDTO = z.infer<
  typeof ResponsePurchaseOrderOpenByRmSchema
>;
```

- [ ] **Step 6: Implement the canonical receipt contract**

Create exactly four receipt pairs. The canonical request includes receipt and reversal fields so Plan 2 derives both actions:

```ts
export const PurchaseReceiptItemInputSchema = z
  .object({
    po_item_slug: z.string().trim().min(1).max(255),
    qty: PurchaseQuantitySchema,
    over_receipt_reason: z.string().trim().min(1).max(500).optional(),
  })
  .strict();

export const PurchaseReceiptItemResponseSchema = z.object({
  slug: z.string(),
  po_item_slug: z.string(),
  rm: z.object({
    slug: z.string(),
    code: z.string().nullable(),
    name: z.string(),
    uom: z.string().nullable(),
  }),
  type: z.enum(["RECEIPT", "REVERSAL"]),
  qty: z.number().positive(),
  over_receipt_reason: z.string().nullable(),
  reversal_reason: z.string().nullable(),
  reversal_of_item_slug: z.string().nullable(),
  reversed_by_item_slug: z.string().nullable(),
  is_reversible: z.boolean(),
  created_by: z.string(),
  created_at: z.date(),
});

export const RequestPurchaseReceiptSchema = z.object({
  expected_version: z.number().int().positive().optional(),
  idempotency_key: z.string().uuid().optional(),
  warehouse_slug: z.string().trim().min(1).max(255).optional(),
  receipt_date: z.date().optional(),
  receipt_item_slug: z.string().trim().min(1).max(255).optional(),
  reason: z.string().trim().min(1).max(500).optional(),
  notes: z.string().trim().max(2_000).nullable().optional(),
  items: z.array(PurchaseReceiptItemInputSchema).min(1).max(100).optional(),
});
export type RequestPurchaseReceiptDTO = z.input<
  typeof RequestPurchaseReceiptSchema
>;

export const ResponsePurchaseReceiptSchema = z.object({
  slug: z.string(),
  receipt_number: z.string(),
  po_slug: z.string(),
  warehouse: z.object({ slug: z.string(), name: z.string() }),
  type: z.enum(["RECEIPT", "REVERSAL"]),
  receipt_date: z.date(),
  original_receipt_date: z.date().nullable(),
  original_period_month: z.date().nullable(),
  notes: z.string().nullable(),
  created_by: z.string(),
  created_at: z.date(),
  items: z.array(PurchaseReceiptItemResponseSchema),
  po_version: z.number().int().positive(),
});
export type ResponsePurchaseReceiptDTO = z.infer<
  typeof ResponsePurchaseReceiptSchema
>;

export const QueryPurchaseReceiptSchema = z.object({
  page: z.number().int().positive().default(1).optional(),
  take: z.number().int().positive().max(100).default(25).optional(),
  type: z.enum(["RECEIPT", "REVERSAL"]).optional(),
});
export type QueryPurchaseReceiptDTO = z.input<
  typeof QueryPurchaseReceiptSchema
>;

export const ParamPurchaseReceiptSchema = z.object({
  receipt_slug: z.string().trim().min(1).max(255),
});
export type ParamPurchaseReceiptDTO = z.input<
  typeof ParamPurchaseReceiptSchema
>;
```

`RequestPurchaseReceiptSchema` never accepts `is_over_receipt`. A normal receipt item may supply optional `over_receipt_reason`; Plan 2 compares `qty` with the locked server-owned remainder and requires that field only when the server infers an over-receipt. The top-level optional `reason` remains canonical for the reversal action and is required by the derived reversal validator. `ParamPurchaseReceiptSchema` remains exactly `{ receipt_slug }`; the later normal receipt route `/purchase/po/:slug/receipts` validates its PO slug with `ParamPurchaseOrderSchema.pick({ slug: true })`, not with the receipt param schema. Public receipt responses never expose `stock_movement_id`; the database relation remains internal and is asserted in Task 2.

Because `PurchaseReceiptItemInputSchema` is `.strict()`, a legacy nested `is_over_receipt` key fails boundary parsing. Plan 2's future normal receipt route must derive its body from this canonical request and call `validate("json", schema, 400)`, so that rejected key returns HTTP 400 rather than being silently stripped.

- [ ] **Step 7: Extend the canonical Forecast RM contract**

```ts
export const RMWorkOrderStatusSchema = z.enum(["DRAFT", "APPROVED"]);
export const RMWorkOrderCoverageSchema = z.enum([
  "OPEN",
  "RESERVED",
  "COVERED",
]);
export const ForecastRmWorkOrderQuerySchema = QueryForecastRmSchema.omit({
  status: true,
  sortBy: true,
}).extend({
  status: RMWorkOrderStatusSchema.optional(),
  coverage: RMWorkOrderCoverageSchema.optional(),
  rm_slug: z.string().trim().min(1).max(150).optional(),
  take: z.number().int().positive().max(100).default(25).optional(),
});
export type ForecastRmWorkOrderQueryDTO = z.input<
  typeof ForecastRmWorkOrderQuerySchema
>;
export const ResponseForecastRmWorkOrderListItemSchema = z.object({
  work_order_id: z.number().int().positive(),
  rm_slug: z.string(),
  rm_code: z.string().nullable(),
  rm_name: z.string(),
  uom: z.string().nullable(),
  month: z.number().int().min(1).max(12),
  year: z.number().int().min(2000).max(2100),
  status: RMWorkOrderStatusSchema,
  approved_qty: z.number().nonnegative(),
  draft_reserved_qty: z.number().nonnegative(),
  ordered_covered_qty: z.number().nonnegative(),
  reserved_qty: z.number().nonnegative(),
  remaining_qty: z.number().nonnegative(),
  coverage: RMWorkOrderCoverageSchema,
  preferred_supplier: z
    .object({
      slug: z.string(),
      code: z.string(),
      name: z.string(),
      currency: z.enum(["IDR", "USD", "CNY", "EUR"]),
      unit_price: z.number().nonnegative(),
      min_buy: z.number().nonnegative().nullable(),
      lead_time: z.number().int().nonnegative().nullable(),
    })
    .nullable(),
});
export type ResponseForecastRmWorkOrderListItemDTO = z.infer<
  typeof ResponseForecastRmWorkOrderListItemSchema
>;
```

- [ ] **Step 8: Add all five Purchase permissions**

```ts
purchase: {
  poRead: { key: "purchase:po:read", description: "Lihat daftar, detail, dan Open PO" },
  poCreate: { key: "purchase:po:create", description: "Buat, edit, dan hapus draft Purchase Order" },
  poOrder: { key: "purchase:po:order", description: "Order, amend, dan cancel Purchase Order" },
  receiptCreate: { key: "purchase:receipt:create", description: "Catat penerimaan Purchase Order" },
  receiptReverse: { key: "purchase:receipt:reverse", description: "Reverse penerimaan Purchase Order" },
},
```

- [ ] **Step 9: Add package re-exports**

```ts
// packages/shared/src/purchase/po/index.ts
export * from "./po.schema";
// packages/shared/src/purchase/receipt/index.ts
export * from "./receipt.schema";
// packages/shared/src/purchase/index.ts
export * from "./po/po.schema";
export * from "./receipt/receipt.schema";
```

- [ ] **Step 10: Verify shared contracts GREEN**

```bash
rtk bun test packages/shared/src/purchase/po/po.schema.test.ts packages/shared/src/purchase/receipt/receipt.schema.test.ts packages/shared/src/forecast/rm/rm-forecast.schema.test.ts
rtk bun run --filter @erp/shared typecheck
rtk bun -e 'import { getAllPermissionKeys } from "./packages/shared/src/rbac/permissions.ts"; const keys = getAllPermissionKeys().filter((key) => key.startsWith("purchase:")); if (keys.length !== 5) throw new Error(JSON.stringify(keys)); console.log(keys.join("\n"));'
```

Expected: all tests PASS; typecheck exits 0; exactly the five specified Purchase keys print.

- [ ] **Step 11: Commit the official BE/FE fork**

```bash
rtk git add packages/shared/src/purchase packages/shared/src/forecast/rm/rm-forecast.schema.ts packages/shared/src/forecast/rm/rm-forecast.schema.test.ts packages/shared/src/rbac/permissions.ts
rtk git commit -m "feat(shared): add purchase order contracts"
```

Expected: commit succeeds. This commit, and no backend commit, is the official BE/FE fork.

### Task 2: Create The Complete Purchase Prisma Baseline

**REQUIRED SKILL:** `backend-database`, `backend-testing`

**Files:**

- Modify: `apps/api/prisma/schema.prisma`
- Create: `apps/api/prisma/migrations/20260811160000_purchase_po_open_plan1/migration.sql`
- Create: `apps/api/src/test/purchase/po/po.database.test.ts`
- Modify: `apps/api/src/test/setup.ts`

- [ ] **Step 1: Write failing persistence tests**

```ts
import { afterEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";

const PREFIX = "PO-DB-";
async function cleanup(): Promise<void> {
  await prisma.purchaseReceiptItem.deleteMany({
    where: { receipt: { po: { slug: { startsWith: PREFIX } } } },
  });
  await prisma.purchaseReceipt.deleteMany({
    where: { po: { slug: { startsWith: PREFIX } } },
  });
  await prisma.purchaseOrderChange.deleteMany({
    where: { po: { slug: { startsWith: PREFIX } } },
  });
  await prisma.pOWorkOrderAllocation.deleteMany({
    where: { po_item: { po: { slug: { startsWith: PREFIX } } } },
  });
  await prisma.purchaseOrderItem.deleteMany({
    where: { po: { slug: { startsWith: PREFIX } } },
  });
  await prisma.purchaseOrder.deleteMany({
    where: { slug: { startsWith: PREFIX } },
  });
}
afterEach(cleanup);

describe("Purchase persistence", () => {
  test("creates a DRAFT PO at version one", async () => {
    const supplier = await prisma.supplier.findFirstOrThrow({
      where: { deleted_at: null },
    });
    const po = await prisma.purchaseOrder.create({
      data: {
        slug: `${PREFIX}defaults`,
        supplier_id: supplier.id,
        source: "MANUAL",
        currency: supplier.currency,
        exchange_rate: 1,
        po_date: new Date("2026-08-11T00:00:00.000Z"),
        total_amount: 0,
        total_amount_idr: 0,
        created_by: "po-db@test.local",
        updated_by: "po-db@test.local",
      },
    });
    expect(po).toMatchObject({ status: "DRAFT", version: 1, po_number: null });
  });

  test("uses a composite sequence identity", async () => {
    await prisma.purchaseDocumentSequence.create({
      data: { document_type: "PO", period_key: "202608", next_value: 1 },
    });
    await expect(
      prisma.purchaseDocumentSequence.create({
        data: {
          document_type: "PO",
          period_key: "202608",
          next_value: 1,
        },
      }),
    ).rejects.toThrow();
  });

  test("creates retry columns and keeps the stock movement relation internal", async () => {
    const columns = await prisma.$queryRaw<
      Array<{ column_name: string; is_nullable: string }>
    >`
      SELECT column_name, is_nullable
      FROM information_schema.columns
      WHERE table_name = 'purchase_receipts'
        AND column_name IN ('request_hash', 'po_version')
      ORDER BY column_name
    `;
    expect(columns).toEqual([
      { column_name: "po_version", is_nullable: "NO" },
      { column_name: "request_hash", is_nullable: "NO" },
    ]);
    const retryConstraint = await prisma.$queryRaw<
      Array<{ constraint_name: string }>
    >`
      SELECT constraint_name
      FROM information_schema.table_constraints
      WHERE table_name = 'purchase_receipts'
        AND constraint_type = 'CHECK'
        AND constraint_name = 'purchase_receipts_po_version_check'
    `;
    expect(retryConstraint).toHaveLength(1);
    const idempotencyIndex = await prisma.$queryRaw<
      Array<{ indexname: string }>
    >`
      SELECT indexname
      FROM pg_indexes
      WHERE tablename = 'purchase_receipts'
        AND indexname = 'purchase_receipt_po_idempotency_unique'
    `;
    expect(idempotencyIndex).toEqual([
      { indexname: "purchase_receipt_po_idempotency_unique" },
    ]);
    const movementFk = await prisma.$queryRaw<
      Array<{ constraint_name: string }>
    >`
      SELECT constraint_name
      FROM information_schema.table_constraints
      WHERE table_name = 'purchase_receipt_items'
        AND constraint_type = 'FOREIGN KEY'
        AND constraint_name = 'purchase_receipt_items_stock_movement_id_fkey'
    `;
    expect(movementFk).toHaveLength(1);
  });
});
```

- [ ] **Step 2: Run the database test and verify RED**

Run from `apps/api`:

```bash
rtk bun test src/test/purchase/po/po.database.test.ts
```

Expected: FAIL because generated Prisma has no Purchase delegates.

- [ ] **Step 3: Add every Purchase enum and model to Prisma**

Add enums `PurchaseOrderStatus`, `PurchaseOrderSource`, `PurchaseOrderChangeType`, `PurchaseReceiptType`, and `PurchaseDocumentType` with values from the approved spec. Add models `PurchaseOrder`, `PurchaseOrderItem`, `POWorkOrderAllocation`, `PurchaseOrderChange`, `PurchaseReceipt`, `PurchaseReceiptItem`, and `PurchaseDocumentSequence` with exact fields and indexes from spec section 9.

The critical signatures are:

```prisma
model PurchaseOrder {
  id String @id @default(uuid())
  slug String @unique @db.VarChar(255)
  po_number String? @unique @db.VarChar(20)
  supplier_id Int
  source PurchaseOrderSource
  status PurchaseOrderStatus @default(DRAFT)
  currency SupplierCurrency
  exchange_rate Decimal @db.Decimal(18, 6)
  exchange_rate_date DateTime? @db.Date
  version Int @default(1)
  po_date DateTime @db.Date
  expected_delivery_date DateTime? @db.Date
  notes String? @db.Text
  total_amount Decimal @db.Decimal(18, 2)
  total_amount_idr Decimal @db.Decimal(18, 2)
  created_by String @db.VarChar(100)
  updated_by String @db.VarChar(100)
  ordered_by String? @db.VarChar(100)
  ordered_at DateTime?
  cancelled_by String? @db.VarChar(100)
  cancelled_at DateTime?
  created_at DateTime @default(now())
  updated_at DateTime @updatedAt
  supplier Supplier @relation(fields: [supplier_id], references: [id], onDelete: Restrict)
  items PurchaseOrderItem[]
  changes PurchaseOrderChange[]
  receipts PurchaseReceipt[]
  @@index([status, po_date])
  @@index([supplier_id, po_date])
  @@index([created_at])
  @@map("purchase_orders")
}

model POWorkOrderAllocation {
  id String @id @default(uuid())
  work_order_id Int
  po_item_id String
  allocated_qty Decimal @db.Decimal(18, 2)
  cancelled_qty Decimal @default(0) @db.Decimal(18, 2)
  created_by String @db.VarChar(100)
  updated_by String? @db.VarChar(100)
  created_at DateTime @default(now())
  updated_at DateTime @updatedAt
  work_order RMWorkOrder @relation(fields: [work_order_id], references: [id], onDelete: Restrict)
  po_item PurchaseOrderItem @relation(fields: [po_item_id], references: [id], onDelete: Restrict)
  @@unique([work_order_id, po_item_id])
  @@index([work_order_id])
  @@index([po_item_id])
  @@map("po_work_order_allocations")
}

model PurchaseDocumentSequence {
  document_type PurchaseDocumentType
  period_key String @db.VarChar(6)
  next_value Int
  updated_at DateTime @updatedAt
  @@id([document_type, period_key])
  @@map("purchase_document_sequences")
}
```

Add the remaining models exactly as follows:

```prisma
model PurchaseOrderItem {
  id                     String   @id @default(uuid())
  slug                   String   @unique @db.VarChar(255)
  po_id                  String
  rm_id                  String   @db.VarChar(36)
  rm_code_snapshot       String?  @db.VarChar(50)
  rm_name_snapshot       String   @db.VarChar(255)
  rm_uom_snapshot        String?  @db.VarChar(100)
  ordered_qty            Decimal  @db.Decimal(18, 2)
  cancelled_qty          Decimal  @default(0) @db.Decimal(18, 2)
  manual_qty             Decimal  @default(0) @db.Decimal(18, 2)
  unit_price             Decimal  @db.Decimal(18, 2)
  expected_delivery_date DateTime? @db.Date
  notes                  String?  @db.Text
  override_reason        String?  @db.VarChar(500)
  created_at             DateTime @default(now())
  updated_at             DateTime @updatedAt
  po          PurchaseOrder            @relation(fields: [po_id], references: [id], onDelete: Restrict)
  rm          RawMaterial              @relation(fields: [rm_id], references: [id], onDelete: Restrict)
  allocations POWorkOrderAllocation[]
  receipts    PurchaseReceiptItem[]
  changes     PurchaseOrderChange[]
  @@index([po_id])
  @@index([rm_id, po_id])
  @@index([rm_id])
  @@map("purchase_order_items")
}

model PurchaseOrderChange {
  id         String                  @id @default(uuid())
  po_id      String
  po_item_id String?
  type       PurchaseOrderChangeType
  reason     String?                 @db.VarChar(500)
  before     Json
  after      Json
  created_by String                  @db.VarChar(100)
  created_at DateTime                @default(now())
  po      PurchaseOrder      @relation(fields: [po_id], references: [id], onDelete: Restrict)
  po_item PurchaseOrderItem? @relation(fields: [po_item_id], references: [id], onDelete: Restrict)
  @@index([po_id, created_at])
  @@index([po_item_id, created_at])
  @@map("purchase_order_changes")
}

model PurchaseReceipt {
  id                       String              @id @default(uuid())
  slug                     String              @unique @db.VarChar(255)
  receipt_number           String              @unique @db.VarChar(20)
  po_id                    String
  warehouse_id             String              @db.VarChar(255)
  type                     PurchaseReceiptType
  receipt_date             DateTime            @db.Date
  original_receipt_date    DateTime?           @db.Date
  original_period_month    DateTime?           @db.Date
  idempotency_key          String              @db.Uuid
  request_hash             String              @db.VarChar(64)
  po_version               Int
  notes                    String?             @db.Text
  created_by               String              @db.VarChar(100)
  created_at               DateTime            @default(now())
  po        PurchaseOrder         @relation(fields: [po_id], references: [id], onDelete: Restrict)
  warehouse Warehouse             @relation(fields: [warehouse_id], references: [id], onDelete: Restrict)
  items     PurchaseReceiptItem[]
  @@unique([po_id, idempotency_key], name: "purchase_receipt_po_idempotency_unique")
  @@index([po_id, receipt_date])
  @@index([warehouse_id, receipt_date])
  @@map("purchase_receipts")
}

model PurchaseReceiptItem {
  id                  String              @id @default(uuid())
  slug                String              @unique @db.VarChar(255)
  receipt_id          String
  po_item_id           String
  type                 PurchaseReceiptType
  qty                  Decimal             @db.Decimal(18, 2)
  over_receipt_reason  String?             @db.VarChar(500)
  reversal_of_item_id  String?             @unique
  reversal_reason      String?             @db.VarChar(500)
  stock_movement_id    Int                 @unique
  created_by           String              @db.VarChar(100)
  created_at           DateTime            @default(now())
  receipt        PurchaseReceipt      @relation(fields: [receipt_id], references: [id], onDelete: Restrict)
  po_item        PurchaseOrderItem    @relation(fields: [po_item_id], references: [id], onDelete: Restrict)
  reversal_of    PurchaseReceiptItem? @relation("PurchaseReceiptItemReversal", fields: [reversal_of_item_id], references: [id], onDelete: Restrict)
  reversed_by    PurchaseReceiptItem? @relation("PurchaseReceiptItemReversal")
  stock_movement StockMovement        @relation(fields: [stock_movement_id], references: [id], onDelete: Restrict)
  @@index([po_item_id])
  @@index([receipt_id])
  @@map("purchase_receipt_items")
}
```

Add reverse relation fields to `Supplier`, `RawMaterial`, `RMWorkOrder`, `Warehouse`, and `StockMovement`. Change `RMWorkOrder.rm` delete behavior from Cascade to Restrict.

- [ ] **Step 4: Create the exact migration with database checks**

Create all enums/tables/indexes/FKs and these checks:

```sql
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_version_check" CHECK ("version" >= 1);
ALTER TABLE "purchase_order_items" ADD CONSTRAINT "purchase_order_items_quantity_check" CHECK (
  "ordered_qty" > 0 AND "cancelled_qty" >= 0 AND "cancelled_qty" <= "ordered_qty"
  AND "manual_qty" >= 0 AND "manual_qty" <= "ordered_qty" AND "unit_price" > 0
);
ALTER TABLE "po_work_order_allocations" ADD CONSTRAINT "po_work_order_allocations_quantity_check" CHECK (
  "allocated_qty" > 0 AND "cancelled_qty" >= 0 AND "cancelled_qty" <= "allocated_qty"
);
ALTER TABLE "purchase_receipt_items" ADD CONSTRAINT "purchase_receipt_items_quantity_check" CHECK ("qty" > 0);
ALTER TABLE "purchase_receipts" ADD CONSTRAINT "purchase_receipts_po_version_check" CHECK ("po_version" >= 1);
ALTER TABLE "purchase_document_sequences" ADD CONSTRAINT "purchase_document_sequences_next_value_check"
CHECK ("next_value" BETWEEN 1 AND 10000);

CREATE UNIQUE INDEX "purchase_receipt_po_idempotency_unique"
ON "purchase_receipts"("po_id", "idempotency_key");
```

Drop/recreate `rm_work_orders_rm_id_fkey` with `ON DELETE RESTRICT`. The Prisma named unique and migration index must both be exactly `purchase_receipt_po_idempotency_unique`; do not accept Prisma's generated default name. The migration creates `purchase_receipts.request_hash VARCHAR(64) NOT NULL` and `purchase_receipts.po_version INTEGER NOT NULL`. Plan 2 uses `(po_id,idempotency_key,request_hash,po_version)` to return the exact persisted response before stale-version validation. Do not update `positions.permissions`.

- [ ] **Step 5: Update FK-safe global test cleanup**

Insert before existing Work Order/RM/Supplier cleanup:

```ts
await prisma.purchaseReceiptItem.deleteMany();
await prisma.purchaseReceipt.deleteMany();
await prisma.purchaseOrderChange.deleteMany();
await prisma.pOWorkOrderAllocation.deleteMany();
await prisma.purchaseOrderItem.deleteMany();
await prisma.purchaseOrder.deleteMany();
await prisma.purchaseDocumentSequence.deleteMany();
```

- [ ] **Step 6: Validate, deploy, generate, and verify GREEN**

Run from `apps/api`:

```bash
rtk bunx prisma validate
rtk bunx prisma migrate deploy
rtk bunx prisma generate
rtk bun test src/test/purchase/po/po.database.test.ts
```

Expected: schema valid; migration applied; client generated; persistence tests PASS.

- [ ] **Step 7: Verify migration does not grant Purchase permissions**

```bash
rtk grep 'purchase:' prisma/migrations/20260811160000_purchase_po_open_plan1/migration.sql
```

Expected: no output.

- [ ] **Step 8: Commit the complete persistence baseline**

```bash
rtk git add prisma/schema.prisma prisma/migrations/20260811160000_purchase_po_open_plan1/migration.sql src/test/purchase/po/po.database.test.ts src/test/setup.ts
rtk git commit -m "feat(api): add purchase order persistence"
```

Expected: commit succeeds.

### Task 3: Add Forecast Work Order List And Reset Guard

**REQUIRED SKILL:** `backend-service`, `backend-controller-routes`, `backend-testing`, `backend-type-safety`, `rbac-permissions`

**Files:**

- Modify: `apps/api/src/modules/application/forecast/rm/rm-forecast.service.ts`
- Modify: `apps/api/src/modules/application/forecast/rm/rm-forecast.controller.ts`
- Modify: `apps/api/src/modules/application/forecast/rm/rm-forecast.route.ts`
- Modify: `apps/api/src/test/forecast/rm/rm-forecast.work-order.service.test.ts`
- Modify: `apps/api/src/test/forecast/rm/rm-forecast.routes.test.ts`

- [ ] **Step 1: Write failing service tests for coverage and reset blocking**

```ts
test("lists approved Work Orders with draft reservation and ordered coverage", async () => {
  const result = await listWorkOrders({
    status: "APPROVED",
    month: 8,
    year: 2026,
    page: 1,
    take: 25,
  });
  expect(
    result.items.find((item) => item.work_order_id === workOrder.id),
  ).toMatchObject({
    approved_qty: 100,
    draft_reserved_qty: 20,
    ordered_covered_qty: 50,
    reserved_qty: 70,
    remaining_qty: 30,
    coverage: "RESERVED",
  });
});

test("rejects reset when any Purchase allocation exists", async () => {
  await expect(resetWorkOrder(RM_SLUG, 8, 2026, ACTOR)).rejects.toMatchObject({
    statusCode: 409,
    code: "WORK_ORDER_HAS_PURCHASE_ALLOCATIONS",
  });
  await expect(resetWorkOrder(RM_SLUG, 8, 2026, ACTOR)).rejects.toThrow(
    "DRAFT:PO-WO-BLOCK-A",
  );
});
```

- [ ] **Step 2: Add failing route auth and response tests**

Add `/api/app/forecast/rm/workorders?status=APPROVED&page=1&take=25` to the existing 401/403 table, then assert its real envelope parses through `ResponseForecastRmWorkOrderListItemSchema.array()` and `ForecastRmWorkOrderQuerySchema`. Assert allocated reset returns status 409 and a message containing the draft slug or official number.

Also assert the new list route's boundary parser returns 400:

```ts
const invalid = await app.request(
  "/api/app/forecast/rm/workorders?coverage=INVALID",
  { headers: auth(readToken) },
);
expect(invalid.status).toBe(400);
```

- [ ] **Step 3: Run tests and verify RED**

```bash
rtk bun test src/test/forecast/rm/rm-forecast.work-order.service.test.ts src/test/forecast/rm/rm-forecast.routes.test.ts --test-name-pattern="Work Order|workorder|reset"
```

Expected: FAIL because `listWorkOrders` does not exist and reset lacks the explicit conflict response.

- [ ] **Step 4: Implement the paginated Work Order read**

```ts
export const listWorkOrders = async (
  query: ForecastRmWorkOrderQueryDTO,
): Promise<PaginatedResponse<ResponseForecastRmWorkOrderListItemDTO, ForecastRmWorkOrderQueryDTO>>;
```

Page/filter Work Orders by status/month/year/RM/search. Use one aggregate CTE or one grouped query for page Work Order IDs; no Prisma call in the mapper loop. Compute `draft_reserved_qty`, `ordered_covered_qty`, `reserved_qty`, `remaining_qty`, and `OPEN|RESERVED|COVERED` exactly as the spec defines. Include the deterministic preferred supplier row and make coverage filtering consistent with pagination totals.

- [ ] **Step 5: Implement the transaction-scoped reset guard**

```ts
export const resetWorkOrder = async (
  rm_slug: string,
  month: number,
  year: number,
  actorEmail: string,
): Promise<ResponseForecastRmWorkOrderDTO>;
```

Lock the Work Order `FOR UPDATE`, query every allocation and PO reference, and throw:

```ts
throw new ConflictError(
  `Workorder tidak dapat direset karena digunakan Purchase Order: ${references.join(", ")}`,
  "WORK_ORDER_HAS_PURCHASE_ALLOCATIONS",
);
```

References use `DRAFT:<slug>` or `<STATUS>:<po_number>`. Any allocation blocks reset, including fully cancelled historical allocation.

- [ ] **Step 6: Add controller and collision-safe route**

Register before `/workorder/:rm_slug` and `/:rm_slug`:

```ts
rmForecastRoute.get(
  "/workorders",
  requirePerm("forecast:rm:read"),
  validate("query", ForecastRmWorkOrderQuerySchema, 400),
  listWorkOrdersHandler,
);
```

The reset controller passes the authenticated actor email to the new service signature.

- [ ] **Step 7: Verify GREEN and commit**

```bash
rtk bun test src/test/forecast/rm/rm-forecast.work-order.service.test.ts src/test/forecast/rm/rm-forecast.routes.test.ts --test-name-pattern="Work Order|workorder|reset"
rtk bun run typecheck
rtk git add src/modules/application/forecast/rm src/test/forecast/rm/rm-forecast.work-order.service.test.ts src/test/forecast/rm/rm-forecast.routes.test.ts
rtk git commit -m "feat(api): expose purchase-ready work orders"
```

Expected: targeted tests PASS; typecheck exits 0; commit succeeds.

### Task 4: Add PO Domain Invariants, Locks, And Mappers

**REQUIRED SKILL:** `backend-service`, `backend-testing`, `backend-type-safety`

**Files:**

- Create: `apps/api/src/modules/application/purchase/po/po.schema.ts`
- Create: `apps/api/src/modules/application/purchase/po/internal/po-invariants.shared.ts`
- Create: `apps/api/src/modules/application/purchase/po/internal/po-lock.shared.ts`
- Create: `apps/api/src/modules/application/purchase/po/internal/po-map.shared.ts`
- Create: `apps/api/src/test/purchase/po/po.service.test.ts`

- [ ] **Step 1: Write failing invariant tests**

```ts
test("derives source and lifecycle status", () => {
  expect(derivePurchaseOrderSource([{ ordered: "10", allocated: "10" }])).toBe(
    "FORECAST_WORK_ORDER",
  );
  expect(derivePurchaseOrderSource([{ ordered: "10", allocated: "0" }])).toBe(
    "MANUAL",
  );
  expect(derivePurchaseOrderSource([{ ordered: "10", allocated: "6" }])).toBe(
    "MIXED",
  );
  expect(
    derivePurchaseOrderStatus([
      { ordered: "10", cancelled: "10", netReceived: "0" },
    ]),
  ).toBe("CANCELLED");
  expect(
    derivePurchaseOrderStatus([
      { ordered: "10", cancelled: "0", netReceived: "4" },
    ]),
  ).toBe("PARTIALLY_RECEIVED");
});

test("requires exact cancellation distribution", () => {
  expect(() =>
    assertCancellationDistribution({
      itemCancelQty: new Prisma.Decimal(10),
      allocationCancelQty: new Prisma.Decimal(6),
      manualCancelQty: new Prisma.Decimal(3),
    }),
  ).toThrow("Distribusi pembatalan harus sama dengan pembatalan item");
});
```

- [ ] **Step 2: Run and verify RED**

```bash
rtk bun test src/test/purchase/po/po.service.test.ts --test-name-pattern="derives|distribution"
```

Expected: FAIL because the internal modules do not exist.

- [ ] **Step 3: Add the backend schema re-export**

```ts
export * from "@erp/shared/purchase/po/po.schema";
```

- [ ] **Step 4: Implement concrete invariant signatures**

```ts
export function derivePurchaseOrderSource(
  lines: ReadonlyArray<{
    ordered: Prisma.Decimal.Value;
    allocated: Prisma.Decimal.Value;
  }>,
): PurchaseOrderSource;
export function derivePurchaseOrderStatus(
  lines: ReadonlyArray<{
    ordered: Prisma.Decimal.Value;
    cancelled: Prisma.Decimal.Value;
    netReceived: Prisma.Decimal.Value;
  }>,
): Exclude<PurchaseOrderStatus, "DRAFT">;
export function assertCancellationDistribution(input: {
  itemCancelQty: Prisma.Decimal;
  allocationCancelQty: Prisma.Decimal;
  manualCancelQty: Prisma.Decimal;
}): void;
export function calculatePurchaseOrderTotals(
  lines: ReadonlyArray<{
    orderedQty: Prisma.Decimal;
    unitPrice: Prisma.Decimal;
  }>,
  exchangeRate: Prisma.Decimal,
): { totalAmount: Prisma.Decimal; totalAmountIdr: Prisma.Decimal };
export function assertPurchaseDecimalBounds(input: {
  lines: ReadonlyArray<{
    orderedQty: Prisma.Decimal;
    unitPrice: Prisma.Decimal;
  }>;
  exchangeRate: Prisma.Decimal;
  currency: SupplierCurrency;
}): void;
```

Throw `ValidationError` for 422 domain violations and never clamp.

- [ ] **Step 5: Implement typed lock helpers**

```ts
export async function lockPurchaseOrder(
  tx: Prisma.TransactionClient,
  slug: string,
): Promise<LockedPurchaseOrderRow>;
export async function lockWorkOrders(
  tx: Prisma.TransactionClient,
  workOrderIds: readonly number[],
): Promise<LockedWorkOrderRow[]>;
export async function lockPurchaseOrderItems(
  tx: Prisma.TransactionClient,
  poId: string,
): Promise<LockedPurchaseOrderItemRow[]>;
export async function lockPurchaseDocumentSequence(
  tx: Prisma.TransactionClient,
  documentType: PurchaseDocumentType,
  periodKey: string,
): Promise<number>;
```

Sort/deduplicate Work Order IDs. Sequence helper upserts, locks, rejects values over 9999, and increments atomically.

- [ ] **Step 6: Implement typed response mappers**

```ts
export function mapPurchaseOrderDetail(
  row: PurchaseOrderDetailPayload,
): ResponsePurchaseOrderDTO;
export function mapPurchaseOrderListRow(
  row: PurchaseOrderListPayload,
): z.infer<typeof ResponsePurchaseOrderListRowSchema>;
export function mapPurchaseOrderTimeline(
  rows: readonly PurchaseOrderChangePayload[],
): Array<z.infer<typeof PurchaseOrderTimelineEntrySchema>>;
```

Convert Decimal to finite numbers, expose no internal IDs, and parse change JSON through concrete schemas/type guards.

- [ ] **Step 7: Verify GREEN and commit**

```bash
rtk bun test src/test/purchase/po/po.service.test.ts --test-name-pattern="derives|distribution"
rtk bun run typecheck
rtk git add src/modules/application/purchase/po/po.schema.ts src/modules/application/purchase/po/internal src/test/purchase/po/po.service.test.ts
rtk git commit -m "feat(api): add purchase order domain foundations"
```

Expected: targeted tests PASS; typecheck exits 0; commit succeeds.

### Task 5: Implement PO Reads And Draft CRUD

**REQUIRED SKILL:** `backend-service`, `backend-testing`, `backend-type-safety`

**Files:**

- Create: `apps/api/src/modules/application/purchase/po/po.service.ts`
- Modify: `apps/api/src/test/purchase/po/po.service.test.ts`

- [ ] **Step 1: Write failing draft/read tests**

Test manual, Forecast, and mixed drafts; preferred defaults; supplier/price/quantity override reasons; active source rules; Work Order approval/RM match; split allocation; concurrent over-reservation; list/detail; stale replace/delete; validation rollback; reservation release; and published delete rejection.

Use this race assertion:

```ts
const results = await Promise.allSettled([
  createDraft(forecastDraft(60), ACTOR),
  createDraft(forecastDraft(60), ACTOR),
]);
expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(
  1,
);
expect(results.filter((result) => result.status === "rejected")).toHaveLength(
  1,
);
const reserved = await prisma.pOWorkOrderAllocation.aggregate({
  where: { work_order_id: workOrder.id, po_item: { po: { status: "DRAFT" } } },
  _sum: { allocated_qty: true },
});
expect(reserved._sum.allocated_qty?.toNumber()).toBe(60);
```

- [ ] **Step 2: Run and verify RED**

```bash
rtk bun test src/test/purchase/po/po.service.test.ts --test-name-pattern="draft|reservation|list|detail|delete"
```

Expected: FAIL because PO service exports do not exist.

- [ ] **Step 3: Implement the exact service API**

```ts
export const list = async (query: QueryPurchaseOrderDTO): Promise<PaginatedResponse<z.infer<typeof ResponsePurchaseOrderListRowSchema>, QueryPurchaseOrderDTO>>;
export const detail = async (slug: string): Promise<ResponsePurchaseOrderDTO>;
export const createDraft = async (body: PurchaseOrderDraftInput, actorEmail: string): Promise<ResponsePurchaseOrderDTO>;
export const replaceDraft = async (slug: string, body: PurchaseOrderDraftInput & { expected_version: number }, actorEmail: string): Promise<ResponsePurchaseOrderDTO>;
export const deleteDraft = async (slug: string, body: Required<Pick<RequestPurchaseOrderDTO, "expected_version">>, actorEmail: string): Promise<z.infer<typeof ResponsePurchaseOrderDeleteSchema>>;
```

Define the input exactly once beside the service exports:

```ts
type PurchaseOrderDraftInput = Required<
  Pick<RequestPurchaseOrderDTO, "supplier_slug" | "po_date" | "items">
> &
  Pick<
    RequestPurchaseOrderDTO,
    "expected_delivery_date" | "exchange_rate" | "exchange_rate_date" | "notes"
  >;
```

- [ ] **Step 4: Implement batched transactional draft writes**

Batch-fetch supplier, RMs with units, SupplierMaterial rows, and Work Orders. Lock sorted Work Orders, aggregate existing active reservation once, validate complete input, generate IDs/slugs in memory, persist without looped Prisma awaits, calculate source/totals server-side, and return mapped detail. Replace validates before deleting old rows and increments version exactly once. Delete removes allocations/items/header and returns `{ deleted_slug, matched_version }`.

- [ ] **Step 5: Implement indexed list/detail reads**

Use defaults `page=1`, `take=25`, `sort_by=created_at`, `sort_order=desc`; `open_only=true` means ORDERED/PARTIALLY_RECEIVED. Search PO number/draft slug/RM code/RM name. Aggregate item and quantity summaries without N+1 and use stable ID as secondary ordering.

- [ ] **Step 6: Verify GREEN and commit**

```bash
rtk bun test src/test/purchase/po/po.service.test.ts --test-name-pattern="draft|reservation|list|detail|delete"
rtk bun run typecheck
rtk git add src/modules/application/purchase/po/po.service.ts src/test/purchase/po/po.service.test.ts
rtk git commit -m "feat(api): add purchase order draft lifecycle"
```

Expected: targeted tests PASS; typecheck exits 0; commit succeeds.

### Task 6: Implement PO Publication

**REQUIRED SKILL:** `backend-service`, `backend-testing`, `backend-type-safety`

**Files:**

- Modify: `apps/api/src/modules/application/purchase/po/po.service.ts`
- Modify: `apps/api/src/test/purchase/po/po.service.test.ts`

- [ ] **Step 1: Write failing order and sequence tests**

Test DRAFT->ORDERED, `PO-YYYYMM-NNNN`, PO-date month, independent months, concurrent unique numbers, exhaustion 409, stale 409, invalid transition 422, source revalidation, version increment, and `PurchaseOrderChange(ORDERED)`.

```ts
const ordered = await orderPurchaseOrder(
  draft.slug,
  { expected_version: 1 },
  ACTOR,
);
expect(ordered).toMatchObject({
  po_number: "PO-202608-0001",
  status: "ORDERED",
  version: 2,
  ordered_by: ACTOR,
});
const change = await prisma.purchaseOrderChange.findFirstOrThrow({
  where: { po_id: draft.id, type: "ORDERED" },
});
expect(change).toMatchObject({ reason: null, created_by: ACTOR });
```

- [ ] **Step 2: Run and verify RED**

```bash
rtk bun test src/test/purchase/po/po.service.test.ts --test-name-pattern="order|publication|sequence"
```

Expected: FAIL because `orderPurchaseOrder` does not exist.

- [ ] **Step 3: Implement publication**

```ts
export const orderPurchaseOrder = async (
  slug: string,
  body: Required<Pick<RequestPurchaseOrderDTO, "expected_version">>,
  actorEmail: string,
): Promise<ResponsePurchaseOrderDTO>;
```

In one transaction lock PO/items/Work Orders/sequence, require DRAFT and matching version, revalidate sources/rates/reservations/totals, allocate the number, guard update by status+version, increment once, and write typed ORDERED history. A zero-row guard throws `ConflictError("Purchase Order telah berubah; muat ulang data terbaru", "STALE_PURCHASE_ORDER_VERSION")`.

- [ ] **Step 4: Verify GREEN and commit**

```bash
rtk bun test src/test/purchase/po/po.service.test.ts --test-name-pattern="order|publication|sequence"
rtk bun run typecheck
rtk git add src/modules/application/purchase/po/po.service.ts src/test/purchase/po/po.service.test.ts
rtk git commit -m "feat(api): publish purchase orders"
```

Expected: targeted tests PASS; typecheck exits 0; commit succeeds.

### Task 7: Implement Ordered Amend And Remainder Cancel

**REQUIRED SKILL:** `backend-service`, `backend-testing`, `backend-type-safety`

**Files:**

- Modify: `apps/api/src/modules/application/purchase/po/po.service.ts`
- Modify: `apps/api/src/test/purchase/po/po.service.test.ts`

- [ ] **Step 1: Write failing amend tests**

Test required reason, price/quantity increase, ordered-quantity reduction rejection, supplier/currency change only with zero net receipts, received-line RM immutability, reservation limits, stale version, recalculated source/totals/status, and typed AMENDED history.

- [ ] **Step 2: Write failing cancellation tests**

Test partial manual/allocation cancel, full cancel, monotonic deltas, outstanding bounds, exact distribution, reservation release, derived status, header cancellation actor only for final CANCELLED, stale version, and REMAINDER_CANCELLED history.

```ts
await expect(
  cancelPurchaseOrder(
    ordered.slug,
    {
      expected_version: ordered.version,
      reason: "Supplier hanya dapat memenuhi sebagian",
      cancellations: [
        {
          item_slug: ordered.items[0]!.slug,
          cancel_qty: 20,
          allocation_cancellations: [
            { work_order_id: workOrder.id, cancel_qty: 15 },
          ],
          manual_cancel_qty: 4,
        },
      ],
    },
    ACTOR,
  ),
).rejects.toThrow("Distribusi pembatalan harus sama dengan pembatalan item");
```

- [ ] **Step 3: Run and verify RED**

```bash
rtk bun test src/test/purchase/po/po.service.test.ts --test-name-pattern="amend|cancel"
```

Expected: FAIL because amend/cancel exports do not exist.

- [ ] **Step 4: Implement exact action signatures**

```ts
export const amendPurchaseOrder = async (slug: string, body: PurchaseOrderAmendInput, actorEmail: string): Promise<ResponsePurchaseOrderDTO>;
export const cancelPurchaseOrder = async (slug: string, body: Required<Pick<RequestPurchaseOrderDTO, "expected_version" | "reason" | "cancellations">>, actorEmail: string): Promise<ResponsePurchaseOrderDTO>;
```

Define the amend input exactly once beside the action exports:

```ts
type PurchaseOrderAmendInput = Required<
  Pick<RequestPurchaseOrderDTO, "expected_version" | "reason" | "items">
> &
  Pick<
    RequestPurchaseOrderDTO,
    | "supplier_slug"
    | "expected_delivery_date"
    | "exchange_rate"
    | "exchange_rate_date"
    | "notes"
  >;
```

- [ ] **Step 5: Implement locked amend/cancel transactions**

Amend permits equal/increased ordered quantity, locks affected Work Orders, rejects supplier/currency changes after net receipt, and writes typed before/after history. Cancel computes net receipt from receipt/reversal rows, applies explicit allocation/manual deltas, never distributes implicitly, recalculates status, sets header cancellation actor only for CANCELLED, increments version once, and writes one typed change record.

- [ ] **Step 6: Verify GREEN and commit**

```bash
rtk bun test src/test/purchase/po/po.service.test.ts --test-name-pattern="amend|cancel"
rtk bun run typecheck
rtk git add src/modules/application/purchase/po/po.service.ts src/test/purchase/po/po.service.test.ts
rtk git commit -m "feat(api): amend and cancel purchase orders"
```

Expected: targeted tests PASS; typecheck exits 0; commit succeeds.

### Task 8: Add PO Controllers, Routes, And Module Mount

**REQUIRED SKILL:** `backend-controller-routes`, `backend-type-safety`, `rbac-permissions`

**Files:**

- Create: `apps/api/src/modules/application/purchase/purchase.route.ts`
- Create: `apps/api/src/modules/application/purchase/po/po.controller.ts`
- Create: `apps/api/src/modules/application/purchase/po/po.route.ts`
- Modify: `apps/api/src/modules/application/app.routes.ts`

- [ ] **Step 1: Add thin handlers with exact statuses and logs**

Create `listHandler`, `detailHandler`, `createDraftHandler`, `replaceDraftHandler`, `deleteDraftHandler`, `orderHandler`, `amendHandler`, and `cancelHandler`. Use 201 only for create; all other successes use 200. Log CREATE for create, DELETE for draft delete, and UPDATE for replace/order/amend/cancel after service success.

- [ ] **Step 2: Register validated, authorized routes**

```ts
poRoute.get(
  "/",
  requirePerm("purchase:po:read"),
  validate("query", QueryPurchaseOrderSchema, 400),
  listHandler,
);
poRoute.post(
  "/",
  requirePerm("purchase:po:create"),
  validate("json", createDraftSchema, 400),
  createDraftHandler,
);
poRoute.patch(
  "/:slug/order",
  requirePerm("purchase:po:order"),
  validate("param", slugSchema, 400),
  validate("json", versionSchema, 400),
  orderHandler,
);
poRoute.patch(
  "/:slug/amend",
  requirePerm("purchase:po:order"),
  validate("param", slugSchema, 400),
  validate("json", amendSchema, 400),
  amendHandler,
);
poRoute.patch(
  "/:slug/cancel",
  requirePerm("purchase:po:order"),
  validate("param", slugSchema, 400),
  validate("json", cancelSchema, 400),
  cancelHandler,
);
poRoute.get(
  "/:slug",
  requirePerm("purchase:po:read"),
  validate("param", slugSchema, 400),
  detailHandler,
);
poRoute.put(
  "/:slug",
  requirePerm("purchase:po:create"),
  validate("param", slugSchema, 400),
  validate("json", replaceDraftSchema, 400),
  replaceDraftHandler,
);
poRoute.delete(
  "/:slug",
  requirePerm("purchase:po:create"),
  validate("param", slugSchema, 400),
  validate("json", versionSchema, 400),
  deleteDraftHandler,
);
export default poRoute;
```

Every new Plan 1 `validate("query"|"param"|"json", schema, 400)` explicitly requests boundary status 400; no new route relies on the validator's default 422. Service-thrown domain invariant/transition errors remain 422.

Derive every local validator from `RequestPurchaseOrderSchema`; export no action DTO. Do not register receipt or Open-by-RM routes.

- [ ] **Step 3: Mount Purchase once**

```ts
const purchaseRoute = new Hono();
purchaseRoute.route("/po", poRoute);
export default purchaseRoute;
```

Import it in `apps/api/src/modules/application/app.routes.ts` and add `appRoutes.route("/purchase", purchaseRoute)`.

- [ ] **Step 4: Run structural gates and commit**

Run from `apps/api`:

```bash
rtk bun run check:conventions
rtk bun run check:arch
rtk bun run typecheck
rtk git add src/modules/application/purchase src/modules/application/app.routes.ts
rtk git commit -m "feat(api): expose purchase order routes"
```

Expected: all gates exit 0; commit succeeds; no receipt/Open-by-RM route exists.

### Task 9: Add Full PO Route, RBAC, Activity, And Contract Tests

**REQUIRED SKILL:** `backend-testing`, `backend-type-safety`, `rbac-permissions`

**Files:**

- Create: `apps/api/src/test/purchase/po/po.routes.test.ts`

- [ ] **Step 1: Write the exact 401/403 endpoint matrix**

Cover list, create, detail, replace, delete, order, amend, and cancel separately. Mint denied tokens with `TEST_STAFF_ID`, empty or wrong permissions, and `is_system:false`. Prove `purchase:po:create` cannot order/amend/cancel.

- [ ] **Step 2: Write the real HTTP lifecycle and shared parse assertions**

Assert create 201 and every other action 200. Parse detail/action data through `ResponsePurchaseOrderSchema` and list through:

```ts
const PurchaseOrderListEnvelopeSchema = z.object({
  status: z.literal("success"),
  data: z.object({
    items: ResponsePurchaseOrderListRowSchema.array(),
    total: z.number().int().nonnegative(),
    page: z.number().int().positive(),
    take: z.number().int().positive(),
    query: QueryPurchaseOrderSchema,
  }),
});
```

- [ ] **Step 3: Write error, race, activity, and scope-exclusion assertions**

Assert invalid query/param/body/rate boundary parsing -> 400 because every new route passes status 400 to `validate`; unknown -> 404; stale lifecycle -> 409; service-detected inactive source, invalid transition, total overflow, and cancellation distribution -> 422; concurrent reservation -> one 201 and one 409. Query `LoggingActivity` and assert CREATE/UPDATE/DELETE records.

Use explicit boundary/domain assertions:

```ts
expect(
  (
    await app.request("/api/app/purchase/po?take=101", {
      headers: auth(readToken),
    })
  ).status,
).toBe(400);
expect(
  (await app.request("/api/app/purchase/po/%20", { headers: auth(readToken) }))
    .status,
).toBe(400);
expect(
  (
    await app.request("/api/app/purchase/po", {
      method: "POST",
      headers: json(createToken),
      body: JSON.stringify({ supplier_slug: "supplier-a" }),
    })
  ).status,
).toBe(400);

const domain = await app.request(
  `/api/app/purchase/po/${ordered.slug}/cancel`,
  {
    method: "PATCH",
    headers: json(orderToken),
    body: JSON.stringify({
      expected_version: ordered.version,
      reason: "Supplier hanya memenuhi sebagian",
      cancellations: [
        {
          item_slug: ordered.items[0]!.slug,
          cancel_qty: 20,
          allocation_cancellations: [],
          manual_cancel_qty: 19,
        },
      ],
    }),
  },
);
expect(domain.status).toBe(422);
```

Prove exclusions:

```ts
test("receipt routes are not mounted in Plan 1", async () => {
  const create = await app.request("/api/app/purchase/po/example/receipts", {
    method: "POST",
    headers: json(superToken),
    body: JSON.stringify({}),
  });
  const reverse = await app.request(
    "/api/app/purchase/po/receipts/example/reverse",
    {
      method: "POST",
      headers: json(superToken),
      body: JSON.stringify({}),
    },
  );
  expect(create.status).toBe(404);
  expect(reverse.status).toBe(404);
});

test("Open-by-RM remains a Plan 3 gate", async () => {
  const res = await app.request(
    "/api/app/purchase/po/open/by-rm/alcohol-denatured-96p",
    { headers: auth(superToken) },
  );
  expect(res.status).toBe(404);
});
```

- [ ] **Step 4: Run the completed HTTP contract suite**

```bash
rtk bun test src/test/purchase/po/po.routes.test.ts
```

Expected: all route, authorization, boundary-400, domain-422, activity, race, shared-parse, and exclusion tests PASS. A failure blocks this task.

- [ ] **Step 5: Stop and create an exact owning-layer follow-up task for every failure**

Do not edit implementation from this test task. If Step 4 failed, insert a new task immediately before Task 10 with one owning layer, exact files, REQUIRED SKILL, the exact failing assertion, RED command, minimal implementation snippet, GREEN command, and Conventional Commit. Route/validation/status/log failures are owned by `backend-controller-routes`; service/error/Decimal mapping failures by `backend-service`; fixture/assertion failures by `backend-testing`. A failure must not be grouped into broad cleanup. The follow-up task must preserve the receipt-route and Open-by-RM exclusions. If Step 4 passed, record that no follow-up task is required.

- [ ] **Step 6: Verify Purchase and Forecast suites GREEN**

```bash
rtk bun test src/test/purchase/po/po.database.test.ts src/test/purchase/po/po.service.test.ts src/test/purchase/po/po.routes.test.ts
rtk bun test src/test/forecast/rm/rm-forecast.work-order.service.test.ts src/test/forecast/rm/rm-forecast.routes.test.ts
```

Expected: all targeted tests PASS.

- [ ] **Step 7: Commit integration coverage**

```bash
rtk git add src/test/purchase/po src/modules/application/purchase src/test/forecast/rm/rm-forecast.work-order.service.test.ts src/test/forecast/rm/rm-forecast.routes.test.ts
rtk git commit -m "test(api): cover purchase order routes"
```

Expected: commit succeeds.

### Task 10: Run Backend Security Review Gate

**REQUIRED SKILL:** `backend-security-review`, `backend-code-review`, `backend-type-safety`, `rbac-permissions`

**Files:**

- Review: `apps/api/src/modules/application/purchase/po/po.service.ts`
- Review: `apps/api/src/modules/application/purchase/po/po.controller.ts`
- Review: `apps/api/src/modules/application/purchase/po/po.route.ts`
- Review: `apps/api/src/modules/application/forecast/rm/rm-forecast.service.ts`
- Review: `apps/api/src/modules/application/forecast/rm/rm-forecast.route.ts`
- Review: `apps/api/src/test/purchase/po/po.routes.test.ts`
- Review: `apps/api/src/test/forecast/rm/rm-forecast.routes.test.ts`

- [ ] **Step 1: Audit exact authorization and validation**

Verify all eight PO routes and Forecast Work Order list/reset have the exact permissions and query/param/json validation defined in Tasks 3 and 8. Parent auth is not accepted as a substitute.

- [ ] **Step 2: Audit database and type safety**

```bash
rtk grep '\$queryRawUnsafe|\$executeRawUnsafe|as any|Record<string, any>|Promise<unknown>' src/modules/application/purchase src/modules/application/forecast/rm
```

Expected: no output. Also inspect locks, sorted IDs, atomic version guards, sequence allocation, transaction timeouts, and absence of looped Prisma awaits.

- [ ] **Step 3: Audit sensitive response exposure**

Confirm no PO UUID, PO item UUID, supplier integer ID, RM UUID, allocation UUID, `stock_movement_id`, raw change JSON, raw Prisma error, stack, or permission claim crosses the wire. `work_order_id` is the sole allowed internal numeric source identifier.

- [ ] **Step 4: Prove forbidden implementation remains absent**

```bash
rtk grep 'postReceipt|reverseReceipt|stockMovement.create|rMStock.upsert|open/by-rm' src/modules/application/purchase
```

Expected: no output.

- [ ] **Step 5: Run security-focused tests**

```bash
rtk bun test src/test/purchase/po/po.routes.test.ts --test-name-pattern="401|403|permission|stale|reservation|not mounted|Plan 3"
rtk bun test src/test/forecast/rm/rm-forecast.routes.test.ts --test-name-pattern="workorder|403|reset"
```

Expected: all selected tests PASS.

- [ ] **Step 6: Record a review-only PASS or create exact follow-up tasks**

This task edits no source or test file and creates no commit. If every audit and command passes, record the evidence in the executor's task log and continue. If any finding fails, insert a new task immediately after Task 10 with one owning layer, exact files, REQUIRED SKILL, a failing security assertion, RED command, minimal correction snippet, GREEN command, and Conventional Commit. Authorization/validation findings belong to `backend-controller-routes` + `rbac-permissions`; transaction/SQL/exposure findings belong to `backend-service` + `backend-type-safety`; missing security coverage belongs to `backend-testing`. Do not combine unrelated findings and do not proceed to Task 11 until every inserted follow-up task is green.

### Task 11: Document Plan 1 And Update Postman

**REQUIRED SKILL:** `module-documentation`

**Files:**

- Modify: `apps/api/docs/DATABASE.md`
- Create: `apps/api/docs/application/purchase/po/README.md`
- Create: `apps/api/docs/application/purchase/po/frontend-integration.md`
- Modify: `apps/api/docs/postman/erp-flamboyan.postman_collection.json`

- [ ] **Step 1: Update database enums, models, relations, and ERD**

Document all Purchase enums/models/indexes/checks, historical Restrict FKs, draft deletion order, receipt persistence baseline (`request_hash`, `po_version`, named unique `purchase_receipt_po_idempotency_unique`), `RMWorkOrder` Restrict behavior, and internal `PurchaseReceiptItem.stock_movement_id` authority. Public receipt DTOs omit the movement ID. Add the approved Purchase ERD relationships verbatim from spec section 9.

- [ ] **Step 2: Write the backend scope README**

Use required sections Meta; Scope/Features; Out of Scope; Architecture/Flow; DTO/Schema SSOT; Routing; Database/Index; Error Catalog; Transactions/Concurrency; Testing; Add-feature Checklist; Cross-references. Document exactly these active successes: list/detail 200, create 201, replace/delete/order/amend/cancel 200, Forecast Work Order list 200. Mark receipt/reversal as Plan 2 and Open-by-RM/Forecast aggregate as Plan 3.

- [ ] **Step 3: Write frontend integration contract**

Document direct imports from `@erp/shared/purchase/po/po.schema`, `@erp/shared/purchase/receipt/receipt.schema`, and `@erp/shared/forecast/rm/rm-forecast.schema`; no local mirror; the official shared commit fork; `ResponsePurchaseOrderOpenByRmSchema` as the locked Plan 3 contract; receipt history fields (`type`, `over_receipt_reason`, `reversal_reason`, reversal links, reversibility); normal item `over_receipt_reason` versus reversal top-level `reason`; `ParamPurchaseReceiptSchema={receipt_slug}` while normal receipt later uses PO `slug`; boundary 400 versus domain 422; 409 refresh/reapply behavior; future cache invalidation; and explicit non-system role grants. State that receipt and Open-by-RM calls are prohibited until their later plans mount routes.

- [ ] **Step 4: Upsert exactly ten active Postman requests**

Under root `Purchase` -> `PO`, add list, manual create, Forecast create, detail, replace, delete, order, amend, cancel, and Forecast Work Order list. Use Bearer `{{access_token}}` and variables `{{purchase_po_slug}}`, `{{purchase_po_version}}`, and `{{forecast_work_order_id}}`. Do not add receipt, reversal, or Open-by-RM requests.

- [ ] **Step 5: Validate docs contract and Postman JSON**

Run from `apps/api`:

```bash
rtk bun run postman:validate
rtk bun -e 'const c = await Bun.file("docs/postman/erp-flamboyan.postman_collection.json").json(); const purchase = c.item.find((item) => item.name === "Purchase"); if (!purchase) throw new Error("Purchase folder missing"); const po = purchase.item.find((item) => item.name === "PO"); if (!po || po.item.length !== 10) throw new Error(`Expected 10 PO items, got ${po?.item.length ?? 0}`); console.log("Purchase/PO: 10 requests");'
```

Expected: Postman validation succeeds and prints `Purchase/PO: 10 requests`.

- [ ] **Step 6: Commit documentation**

```bash
rtk git add docs/DATABASE.md docs/application/purchase/po docs/postman/erp-flamboyan.postman_collection.json
rtk git commit -m "docs(api): document purchase order contract"
```

Expected: commit succeeds.

### Task 12: Run Final Verification And Review Gates

**REQUIRED SKILL:** `verification-before-completion`, `requesting-code-review`, `backend-code-review`

**Files:**

- Verify: `packages/shared/src/purchase/**`
- Verify: `packages/shared/src/forecast/rm/**`
- Verify: `packages/shared/src/rbac/permissions.ts`
- Verify: `apps/api/prisma/**`
- Verify: `apps/api/src/modules/application/purchase/**`
- Verify: `apps/api/src/modules/application/forecast/rm/**`
- Verify: `apps/api/src/test/purchase/po/**`
- Verify: `apps/api/src/test/forecast/rm/**`
- Verify: `apps/api/docs/application/purchase/po/**`
- Verify: `apps/api/docs/DATABASE.md`
- Verify: `apps/api/docs/postman/erp-flamboyan.postman_collection.json`

- [ ] **Step 1: Verify shared package contracts**

Run from repository root:

```bash
rtk bun test packages/shared/src/purchase/po/po.schema.test.ts packages/shared/src/purchase/receipt/receipt.schema.test.ts packages/shared/src/forecast/rm/rm-forecast.schema.test.ts
rtk bun run --filter @erp/shared gate
```

Expected: all shared tests PASS and gate exits 0.

- [ ] **Step 2: Verify Prisma baseline**

Run from `apps/api`:

```bash
rtk bunx prisma validate
rtk bunx prisma migrate status
rtk bunx prisma generate
```

Expected: schema valid, database up to date, generation succeeds.

- [ ] **Step 3: Run all Plan 1 backend tests**

```bash
rtk bun test src/test/purchase/po/po.database.test.ts src/test/purchase/po/po.service.test.ts src/test/purchase/po/po.routes.test.ts src/test/forecast/rm/rm-forecast.work-order.service.test.ts src/test/forecast/rm/rm-forecast.routes.test.ts
```

Expected: all targeted tests PASS with zero failures.

- [ ] **Step 4: Run API architecture, type, and Postman gates**

```bash
rtk bun run check:conventions
rtk bun run check:arch
rtk bun run typecheck
rtk bun run postman:validate
```

Expected: every command exits 0.

- [ ] **Step 5: Run monorepo gates**

Run from repository root:

```bash
rtk bun run check
rtk bun run gate
```

Expected: Turbo checks/gates exit 0.

- [ ] **Step 6: Re-prove exclusions**

```bash
rtk grep 'postReceipt|reverseReceipt|stockMovement.create|rMStock.upsert|open/by-rm' apps/api/src/modules/application/purchase
```

Expected: no output.

- [ ] **Step 7: Inspect final state and commit history**

```bash
rtk git status
rtk git diff
rtk git log --oneline -12
```

Expected: no uncommitted Plan 1 changes; no receipt/Open-by-RM implementation; history contains the shared fork, persistence, Work Order, domain, draft, publication, amend/cancel, routes, tests, optional hardening, and docs commits from this plan.

- [ ] **Step 8: Record final code-review evidence**

Confirm all shared schemas are SSOT; the Task 1 commit is the BE/FE fork; all models exist; all active routes have exact permission gates; all mutations log activity; reservation/version races are tested; no unsafe SQL/type escape exists; no production role is silently granted Purchase permissions; and docs/Postman contain only active Plan 1 endpoints. This final gate is review-only and edits no source, test, schema, migration, or documentation file. Any finding must become a new exact owning-layer task with REQUIRED SKILL, exact files, failing assertion, RED command, implementation snippet, GREEN command, and Conventional Commit; execute that task, then rerun Steps 1-6. Do not amend prior commits.

## SOP Compliance

| Rule (ID)                                              | Applies?      | Enforcement                                                                                    |
| ------------------------------------------------------ | ------------- | ---------------------------------------------------------------------------------------------- |
| Shared schema only (R005/CS1)                          | Yes           | Task 1 owns PO/receipt/Forecast contracts; backend PO schema re-exports only                   |
| Four pairs and Iron Law (R005)                         | Yes           | Exactly canonical pairs; actions derive at routes                                              |
| Mutation activity log (R002)                           | Yes           | Task 8 logs; Task 9 asserts persisted activities                                               |
| Two or more mutations use transaction (R003)           | Yes           | Every draft/lifecycle operation is one bounded transaction                                     |
| Single mutation mapping (R007)                         | Yes           | Guarded writes and project Prisma helpers map known failures                                   |
| `sendSuccess`, not raw `c.json` (R004)                 | Yes           | Thin controllers use explicit 200/201 responses                                                |
| Route default export (R006)                            | Yes           | Purchase and PO routers default-export Hono instances                                          |
| Service-only Prisma (D1)                               | Yes           | Controllers/routes never import Prisma                                                         |
| Direction/naming/cycles (L1-L3, N1/N2, B1, C1, C2, S1) | Yes           | Canonical files, approved internal `.shared.ts`, no repository/cross-service import            |
| Index design                                           | Yes           | Task 2 creates every filter/join/order index from spec                                         |
| Raw SQL safety                                         | Yes           | Tagged templates, explicit rows, static identifiers, sorted arrays                             |
| HTTP status codes                                      | Yes           | 201 create, 200 reads/actions, explicit boundary 400 and domain 422 plus 401/403/404/409 tests |
| Type safety (R001/R008)                                | Yes           | Concrete DTO/Prisma/raw row types; no escape hatches                                           |
| Unit/integration testing                               | Yes           | Real DB service/race tests and full `app.request()` tests                                      |
| Import pipeline                                        | N/A           | Explicitly outside V1                                                                          |
| Export CSV                                             | N/A           | Explicitly outside V1                                                                          |
| Security review                                        | Yes           | Task 10 audits authorization, SQL, validation, exposure, and exclusions                        |
| Receipt implementation                                 | N/A in Plan 1 | Shared contract and models only; absent services/routes are tested                             |
| Open-by-RM implementation                              | N/A in Plan 1 | Reserved for Plan 3; route absence is tested                                                   |

## Completion Definition

Plan 1 is complete only when the shared fork commit exists; both PO and receipt contracts pass; every Purchase model/migration exists; five permissions are catalogued without implicit non-system grants; Work Order list/reset guard works; manual/Forecast/mixed drafts and reservation races work; draft replace/delete, order numbering, amend, and explicit cancel work; every active route has auth/activity/contract coverage; receipt service/routes and Open-by-RM remain absent; docs/Postman match active endpoints; and all shared/API/Prisma/monorepo gates pass.

`Plan 1 -> skipped: receipt posting/reversal and Forecast Open PO integration; add only through approved Plans 2 and 3.`
