# Purchase Receipt/Reversal and Atomic RM Stock Posting Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `subagent-driven-development` (recommended) or `executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement immutable Purchase receipts and full-line reversals that atomically update monthly RM stock, create linked stock movements, enforce PO versioning and PO-scoped idempotency, and expose RBAC-protected Hono endpoints.

**Architecture:** Plan 1 is a committed hard dependency and already owns the canonical Purchase Order, Purchase Receipt, and Forecast RM Work Order shared contracts, RBAC keys, applied Prisma PO/receipt/reversal migration, generated Prisma Client, mounted PO routes, and tested PO lifecycle service. Plan 2 backend work starts only after that complete Plan 1 baseline passes; the frontend receipt track may start earlier, immediately after the shared contract commit. A normal receipt posts to its receipt month and propagates the same delta through every later existing `RMStock` snapshot; a reversal is an immutable compensating document posted only in the current active stock period.

**Tech Stack:** Bun, TypeScript 6, Zod 4, Hono, Prisma 7, PostgreSQL row locks and unique constraints, PASETO RBAC, real PostgreSQL tests.

---

## File Map

| Path | Action | Responsibility |
|---|---|---|
| `apps/api/src/modules/application/purchase/po/receipt/receipt.schema.ts` | Create | Re-export Plan 1's canonical `@erp/shared` receipt contract |
| `apps/api/src/modules/application/purchase/po/receipt/receipt.service.ts` | Create | Receipt/reversal transaction, locking, stock snapshots, movement linkage, idempotency, and PO status/version |
| `apps/api/src/modules/application/purchase/po/receipt/receipt.controller.ts` | Create | Thin validated handlers, actor extraction, activity logging, and explicit 201 responses |
| `apps/api/src/modules/application/purchase/po/receipt/receipt.route.ts` | Create | Receipt and reversal Hono routes with explicit permissions and validation |
| `apps/api/src/modules/application/purchase/po/po.route.ts` | Modify | Mount receipt routes before dynamic `/:slug` routes |
| `apps/api/src/test/purchase/receipt/receipt.fixtures.ts` | Create | Prefix-scoped real-DB PO, RM, supplier, warehouse, stock, and receipt fixtures |
| `apps/api/src/test/purchase/receipt/receipt.fixtures.test.ts` | Create | Real-DB fixture construction and cleanup test |
| `apps/api/src/test/purchase/receipt/receipt.service.test.ts` | Create | Real-DB lifecycle, stock, version, idempotency, rollback, and race tests |
| `apps/api/src/test/purchase/receipt/receipt.routes.test.ts` | Create | Full `app.request()` auth, validation, response-schema, status, and activity tests |
| `apps/api/docs/DATABASE.md` | Modify | Document committed receipt/reversal and stock movement relations |
| `apps/api/docs/application/purchase/po/README.md` | Modify | Receipt/reversal flow, persistence, errors, tests, and invariants |
| `apps/api/docs/application/purchase/po/frontend-integration.md` | Modify | Locked request/response contract and retry/version behavior |
| `apps/api/docs/postman/erp-flamboyan.postman_collection.json` | Modify | Upsert receipt and reversal requests under Purchase / PO |

## Plan 1 Dependency

Plan 2 starts only from a commit containing these definitive Plan 1 artifacts:

```text
packages/shared/src/purchase/po/po.schema.ts
packages/shared/src/purchase/receipt/receipt.schema.ts
packages/shared/src/rbac/permissions.ts

apps/api/prisma/schema.prisma:
  PurchaseOrder
  PurchaseOrderItem
  PurchaseReceipt
  PurchaseReceiptItem
  PurchaseDocumentSequence
  PurchaseOrderStatus
  PurchaseReceiptType
  PurchaseDocumentType
  PurchaseOrder.version
  PurchaseReceipt.request_hash
  PurchaseReceipt.po_version
  unique (PurchaseReceipt.po_id, PurchaseReceipt.idempotency_key)
  unique PurchaseReceiptItem.reversal_of_item_id
  unique PurchaseReceiptItem.stock_movement_id
  StockMovement correction and PurchaseReceiptItem relations

apps/api/src/modules/application/purchase/po/po.schema.ts
apps/api/src/modules/application/purchase/po/po.service.ts
apps/api/src/modules/application/purchase/po/po.controller.ts
apps/api/src/modules/application/purchase/po/po.route.ts
apps/api/src/modules/application/purchase/purchase.route.ts
apps/api/src/modules/application/app.routes.ts
apps/api/generated Prisma Client containing every Purchase delegate
applied Plan 1 Purchase migration in the real test database
```

Plan 2 does not edit `packages/shared/src/purchase/**`, `packages/shared/src/rbac/permissions.ts`, `apps/api/prisma/schema.prisma`, or a Prisma migration. A missing artifact is a failed baseline, not work to absorb into Plan 2.

### Dependency and Parallel Fork

The canonical Purchase and Forecast contracts create the FE fork, but they do not unlock Plan 2 backend execution by themselves:

```text
Plan 1 shared contracts committed
  └── Frontend receipt track may start:
      service/query/hooks -> UI -> frontend tests

Complete Plan 1 backend baseline committed and green
  (@erp/shared + Prisma migration applied + Prisma Client generated
   + PO lifecycle service/routes/tests)
  └── Plan 2 backend may start:
      receipt service -> controller/routes -> real-DB tests -> security/docs
```

The frontend imports `@erp/shared/purchase/receipt/receipt.schema` and does not wait for Plan 1 Prisma/PO lifecycle completion or the Plan 2 backend. Plan 2 backend does wait for the complete Plan 1 backend baseline because it consumes generated Purchase delegates, PO lifecycle invariants, receipt persistence, and mounted route structure.

## Global Constraints

- Run every command from the directory stated by its task.
- Prefix every command, including Git, Prisma, TypeScript, and Bun commands, with `rtk`.
- Use Bun only; do not invoke npm, pnpm, yarn, Node CLI, Jest, or Vitest.
- Follow TDD: add a focused failing test, prove the expected failure, implement the minimum behavior, prove it passes, then commit.
- Only `receipt.service.ts` imports `config/prisma` in the receipt feature.
- Do not import Inventory RM's `stock.service.ts` or Purchase PO's `po.service.ts`; receipt posting owns one transaction-local implementation.
- Receipt headers/items, reversal headers/items, and linked stock movements are immutable.
- Normal receipt stock period is the first UTC day of `receipt_date`'s month.
- Normal receipt date must be current month through six months back and never future.
- Backdated normal receipt adds its delta to the target snapshot and every later existing snapshot for the same RM and warehouse.
- Reversal document date, sequence period, and stock period are the server's current UTC date/month; reversal never rewrites the original historical snapshot.
- A reversal stores the original receipt date and period as audit metadata.
- A reversal targets exactly one normal receipt item, reverses its full quantity, and can occur once.
- Each successful receipt/reversal increments `PurchaseOrder.version` exactly once.
- An exact idempotent retry increments neither PO version nor stock and returns the original persisted response.
- Idempotency is resolved before `expected_version` validation.
- Reusing an idempotency key with a different canonical payload returns 409.
- PO version is guarded with `WHERE id = ? AND version = expected_version`; zero updated rows returns 409.
- Normal receipt lock order is PO, warehouse, sorted RM rows, sorted affected `RMStock` rows, then document sequence.
- Reversal may perform an initial unlocked lookup only to resolve `po_id`, `warehouse_id`, `rm_id`, and original item ID; its mutation lock order is strictly PO, warehouse, sorted RM rows, sorted affected `RMStock` rows, original receipt item, then document sequence. All values are revalidated after their ordered locks are acquired.
- Lock the stable existing warehouse row before checking possibly absent `RMStock` rows.
- No Prisma call is awaited inside a receipt-item loop; pre-read, calculate in memory, and batch writes.
- Decimal calculations use `Prisma.Decimal`; finite JSON-number conversion occurs only in the response mapper.
- Each normal receipt item creates one `StockMovement(type=IN)` through one parameterized `INSERT ... RETURNING` carrying a stable request ordinal; per-item Prisma `create` calls and `Promise.all` writes are forbidden.
- Each reversal item creates one `StockMovement(type=CORRECTION, correction_of_id=<original IN movement>)`.
- `PurchaseReceiptItem.stock_movement_id` is the authoritative one-to-one link; do not put receipt UUIDs in integer `StockMovement.ref_id`.
- `stock_movement_id` is persistence-only and never appears in `ResponsePurchaseReceiptSchema` or any public route response.
- The server infers over-receipt by comparing requested quantity with the current positive line remainder. The client sends only `qty` and optional `over_receipt_reason`; `is_over_receipt` is not a request field.
- Every receipt/reversal header persists the resulting `po_version`; exact retries map that persisted value and never read the PO's later current version.
- Controllers call `logActivity` after service success and before `sendSuccess`.
- Every route declares its own `requirePerm` and Zod validation middleware.
- Route 403 fixtures use `is_system: false`.
- Receipt permission keys remain ungranted to non-system positions until administrators explicitly assign them.
- Tests use real PostgreSQL through normal Bun preload; Prisma and Redis are not mocked.

## Error Contract

| HTTP | Code | Trigger |
|---|---|---|
| 400 | `PURCHASE_RECEIPT_DATE_OUTSIDE_CORRECTION_WINDOW` | Receipt month is future or more than six months back |
| 404 | `PURCHASE_PO_NOT_FOUND` | PO slug is absent |
| 404 | `PURCHASE_RECEIPT_NOT_FOUND` | Receipt slug is absent |
| 404 | `PURCHASE_RECEIPT_ITEM_NOT_FOUND` | Receipt item does not belong to the path receipt |
| 404 | `PURCHASE_RECEIPT_WAREHOUSE_NOT_FOUND` | Warehouse slug is absent or deleted |
| 409 | `PURCHASE_PO_STALE_VERSION` | Guarded PO version update matches zero rows |
| 409 | `PURCHASE_RECEIPT_IDEMPOTENCY_CONFLICT` | Same key is reused with a different canonical payload |
| 409 | `PURCHASE_RECEIPT_ALREADY_REVERSED` | Original item already has a reversal |
| 409 | `PURCHASE_DOCUMENT_SEQUENCE_EXHAUSTED` | Receipt sequence exceeds 9999 for the month |
| 422 | `VALIDATION_ERROR` | Invalid lifecycle, inactive source, invalid warehouse type, fully cancelled line, missing over-receipt reason, or negative reversal stock |

---

### Task 0: Verify the Committed Plan 1 Baseline

**REQUIRED SKILL:** `start-feature`, `feature-context-load`

**Files:**
- Inspect: `packages/shared/src/purchase/receipt/receipt.schema.ts`
- Inspect: `packages/shared/src/rbac/permissions.ts`
- Inspect: `apps/api/prisma/schema.prisma`
- Inspect: `apps/api/src/modules/application/purchase/po/po.service.ts`
- Inspect: `apps/api/src/modules/application/purchase/po/po.route.ts`
- Inspect: `apps/api/src/modules/application/purchase/purchase.route.ts`
- Inspect: `apps/api/src/modules/application/app.routes.ts`

- [ ] **Step 1: Verify branch and dependency commit**

Run from repository root:

```bash
rtk git branch --show-current
rtk git log --oneline -10
rtk git status --short
```

Expected:

```text
Current branch: feature/purchase-po-open
Recent history includes the committed Plan 1 PO/shared/Prisma base.
Status output is inspected without reverting unrelated changes.
```

- [ ] **Step 2: Verify the canonical four-pair receipt contract**

```bash
rtk grep "RequestPurchaseReceiptSchema|ResponsePurchaseReceiptSchema|QueryPurchaseReceiptSchema|ParamPurchaseReceiptSchema" packages/shared/src/purchase/receipt/receipt.schema.ts
rtk grep "RequestPurchaseReceiptDTO|ResponsePurchaseReceiptDTO|QueryPurchaseReceiptDTO|ParamPurchaseReceiptDTO" packages/shared/src/purchase/receipt/receipt.schema.ts
```

Expected:

```text
Exactly the canonical Request/Response/Query/Param schema and DTO pairs are present.
No derived RequestCreatePurchaseReceipt or RequestReversePurchaseReceipt export exists.
```

- [ ] **Step 3: Verify Plan 1 permissions and persistence**

```bash
rtk grep "purchase:receipt:create|purchase:receipt:reverse" packages/shared/src/rbac/permissions.ts
rtk grep "model PurchaseReceipt|model PurchaseReceiptItem|request_hash|po_version|idempotency_key|reversal_of_item_id|stock_movement_id" apps/api/prisma/schema.prisma
rtk grep "model PurchaseDocumentSequence|RECEIPT|version" apps/api/prisma/schema.prisma
rtk grep "rm_uom_snapshot" apps/api/prisma/schema.prisma
rtk grep "ForecastRmWorkOrderQuerySchema|ResponseForecastRmWorkOrderListItemSchema" packages/shared/src/forecast/rm/rm-forecast.schema.ts
```

Expected:

```text
Both receipt permissions are registered.
Receipt/reversal models, `request_hash`, persisted receipt `po_version`, PO-scoped idempotency, reversal uniqueness, movement linkage, `rm_uom_snapshot`, sequence, and PO version are present.
The exact Forecast contract exports are `ForecastRmWorkOrderQuerySchema` and `ResponseForecastRmWorkOrderListItemSchema`.
```

- [ ] **Step 4: Verify Plan 1 compiles and its shared tests pass**

Run from repository root:

```bash
rtk test bun test packages/shared/src/purchase
rtk tsc --noEmit
```

Run from `apps/api`:

```bash
rtk bunx prisma validate
rtk bunx prisma generate
rtk bunx prisma migrate status
rtk tsc --noEmit
```

Expected:

```text
All shared Purchase tests pass.
Repository TypeScript reports 0 errors.
Prisma schema is valid.
Prisma Client generation succeeds with all Purchase delegates.
Plan 1 migration is applied and the database is up to date.
API TypeScript reports 0 errors.
```

No commit is created by this verification task.

---

### Task 1: Create Receipt Schema Re-export and Real-DB Fixtures

**REQUIRED SKILL:** `backend-schema-dto`, `backend-testing`, `backend-type-safety`

**Files:**
- Create: `apps/api/src/modules/application/purchase/po/receipt/receipt.schema.ts`
- Create: `apps/api/src/test/purchase/receipt/receipt.fixtures.ts`
- Create: `apps/api/src/test/purchase/receipt/receipt.fixtures.test.ts`

- [ ] **Step 1: Write the failing fixture test**

Create `receipt.fixtures.test.ts` with the real fixture API used throughout this plan:

```ts
import { afterEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import {
  cleanupReceiptFixtures,
  seedOrderedPo,
} from "./receipt.fixtures.js";

afterEach(cleanupReceiptFixtures);

describe("purchase receipt fixtures", () => {
  test("creates and cleans an ordered PO with RM lines", async () => {
    const fixture = await seedOrderedPo({
      version: 3,
      ordered_quantities: [10, 20],
    });

    const po = await prisma.purchaseOrder.findUniqueOrThrow({
      where: { id: fixture.po_id },
      include: { items: { orderBy: { created_at: "asc" } } },
    });

    expect(po.status).toBe("ORDERED");
    expect(po.version).toBe(3);
    expect(po.items.map((item) => Number(item.ordered_qty))).toEqual([10, 20]);
    expect(fixture.po_item_slugs).toHaveLength(2);

    await cleanupReceiptFixtures();
    expect(
      await prisma.purchaseOrder.findUnique({ where: { id: fixture.po_id } }),
    ).toBeNull();
  });
});
```

- [ ] **Step 2: Run the test to verify the missing fixture failure**

Run from `apps/api`:

```bash
rtk test bun test --serial src/test/purchase/receipt/receipt.fixtures.test.ts
```

Expected:

```text
FAIL: receipt.fixtures.js cannot be resolved or seedOrderedPo is not exported.
```

- [ ] **Step 3: Add the backend schema re-export**

`receipt.schema.ts` contains exactly:

```ts
export * from "@erp/shared/purchase/receipt/receipt.schema";
```

- [ ] **Step 4: Implement prefix-scoped real-DB fixtures**

`receipt.fixtures.ts` must export these concrete helpers:

```ts
import { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";

export const RECEIPT_PREFIX = "PRCV-TST-";
const FIXTURE_ACTOR = "purchase-receipt-fixture@test.local";

export const currentTestPeriod = (): Date => {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
};

export const periodMonthsBack = (months: number): Date => {
  const current = currentTestPeriod();
  return new Date(Date.UTC(
    current.getUTCFullYear(),
    current.getUTCMonth() - months,
    1,
  ));
};

export const cleanupReceiptFixtures = async (): Promise<void> => {
  const receipts = await prisma.purchaseReceipt.findMany({
    where: { slug: { startsWith: RECEIPT_PREFIX.toLowerCase() } },
    select: { id: true },
  });
  const receiptIds = receipts.map(({ id }) => id);

  const receiptItems = receiptIds.length === 0
    ? []
    : await prisma.purchaseReceiptItem.findMany({
        where: { receipt_id: { in: receiptIds } },
        select: { stock_movement_id: true },
      });

  await prisma.purchaseReceiptItem.deleteMany({
    where: { receipt_id: { in: receiptIds } },
  });
  await prisma.purchaseReceipt.deleteMany({
    where: { id: { in: receiptIds } },
  });
  await prisma.stockMovement.deleteMany({
    where: {
      id: { in: receiptItems.map(({ stock_movement_id }) => stock_movement_id) },
    },
  });
  await prisma.rMStock.deleteMany({
    where: { updated_by: FIXTURE_ACTOR },
  });
  await prisma.purchaseOrderChange.deleteMany({
    where: { po: { slug: { startsWith: RECEIPT_PREFIX.toLowerCase() } } },
  });
  await prisma.pOWorkOrderAllocation.deleteMany({
    where: { po_item: { po: { slug: { startsWith: RECEIPT_PREFIX.toLowerCase() } } } },
  });
  await prisma.purchaseOrderItem.deleteMany({
    where: { po: { slug: { startsWith: RECEIPT_PREFIX.toLowerCase() } } },
  });
  await prisma.purchaseOrder.deleteMany({
    where: { slug: { startsWith: RECEIPT_PREFIX.toLowerCase() } },
  });
  await prisma.supplierMaterial.deleteMany({
    where: { raw_material: { barcode: { startsWith: RECEIPT_PREFIX } } },
  });
  await prisma.rawMaterial.deleteMany({
    where: { barcode: { startsWith: RECEIPT_PREFIX } },
  });
  await prisma.supplier.deleteMany({
    where: { code: { startsWith: RECEIPT_PREFIX } },
  });
  await prisma.warehouse.deleteMany({
    where: { slug: { startsWith: RECEIPT_PREFIX.toLowerCase() } },
  });
};

export type OrderedPoFixture = {
  po_id: string;
  po_slug: string;
  po_number: string;
  po_item_ids: string[];
  po_item_slugs: string[];
  rm_ids: string[];
  rm_slugs: string[];
  warehouse_id: string;
  warehouse_slug: string;
  version: number;
};

export const seedOrderedPo = async (input: {
  version: number;
  ordered_quantities: number[];
}): Promise<OrderedPoFixture> => {
  const tag = crypto.randomUUID().slice(0, 8);
  const supplier = await prisma.supplier.create({
    data: {
      code: `${RECEIPT_PREFIX}${tag}`,
      slug: `${RECEIPT_PREFIX}${tag}`.toLowerCase(),
      name: `Purchase Receipt Supplier ${tag}`,
      currency: "IDR",
      updated_by: FIXTURE_ACTOR,
    },
  });
  const warehouse = await prisma.warehouse.create({
    data: {
      slug: `${RECEIPT_PREFIX}WH-${tag}`.toLowerCase(),
      name: `Purchase Receipt Warehouse ${tag}`,
      type: ["RAW_MATERIAL"],
      updated_by: FIXTURE_ACTOR,
    },
  });

  const rms = await Promise.all(input.ordered_quantities.map((_, index) =>
    prisma.rawMaterial.create({
      data: {
        barcode: `${RECEIPT_PREFIX}${tag}-${index + 1}`,
        slug: `${RECEIPT_PREFIX}${tag}-${index + 1}`.toLowerCase(),
        name: `Purchase Receipt RM ${tag}-${index + 1}`,
        raw_mat_category: {
          connectOrCreate: {
            where: { slug: "purchase-receipt-test-category" },
            create: {
              slug: "purchase-receipt-test-category",
              name: "Purchase Receipt Test Category",
            },
          },
        },
        unit: {
          connectOrCreate: {
            where: { slug: "kg" },
            create: { slug: "kg", name: "KG" },
          },
        },
      },
    }),
  ));

  await prisma.supplierMaterial.createMany({
    data: rms.map((rm) => ({
      supplier_id: supplier.id,
      raw_material_id: rm.id,
      unit_price: new Prisma.Decimal(1000),
      is_preferred: true,
    })),
  });

  const po = await prisma.purchaseOrder.create({
    data: {
      slug: `${RECEIPT_PREFIX}PO-${tag}`.toLowerCase(),
      po_number: `PO-202608-${tag.slice(0, 4).toUpperCase()}`,
      supplier_id: supplier.id,
      source: "MANUAL",
      status: "ORDERED",
      currency: "IDR",
      exchange_rate: new Prisma.Decimal(1),
      version: input.version,
      po_date: currentTestPeriod(),
      total_amount: input.ordered_quantities.reduce((sum, qty) => sum + qty * 1000, 0),
      total_amount_idr: input.ordered_quantities.reduce((sum, qty) => sum + qty * 1000, 0),
      created_by: FIXTURE_ACTOR,
      updated_by: FIXTURE_ACTOR,
      ordered_by: FIXTURE_ACTOR,
      ordered_at: new Date(),
      items: {
        create: input.ordered_quantities.map((qty, index) => ({
          slug: `${RECEIPT_PREFIX}ITEM-${tag}-${index + 1}`.toLowerCase(),
          rm_id: rms[index]!.id,
          rm_code_snapshot: rms[index]!.barcode,
          rm_name_snapshot: rms[index]!.name,
          rm_uom_snapshot: "KG",
          ordered_qty: new Prisma.Decimal(qty),
          cancelled_qty: new Prisma.Decimal(0),
          manual_qty: new Prisma.Decimal(qty),
          unit_price: new Prisma.Decimal(1000),
        })),
      },
    },
    include: { items: { orderBy: { created_at: "asc" } } },
  });

  return {
    po_id: po.id,
    po_slug: po.slug,
    po_number: po.po_number!,
    po_item_ids: po.items.map(({ id }) => id),
    po_item_slugs: po.items.map(({ slug }) => slug),
    rm_ids: rms.map(({ id }) => id),
    rm_slugs: rms.map(({ slug }) => slug),
    warehouse_id: warehouse.id,
    warehouse_slug: warehouse.slug,
    version: po.version,
  };
};

export const seedSecondPoForSameStock = async (
  base: OrderedPoFixture,
  qty: number,
): Promise<OrderedPoFixture> => {
  const source = await prisma.purchaseOrder.findUniqueOrThrow({
    where: { id: base.po_id },
    include: { items: { orderBy: { created_at: "asc" } } },
  });
  const tag = crypto.randomUUID().slice(0, 8);
  const po = await prisma.purchaseOrder.create({
    data: {
      slug: `${RECEIPT_PREFIX}PO-${tag}`.toLowerCase(),
      po_number: `PO-202608-${tag.slice(0, 4).toUpperCase()}`,
      supplier_id: source.supplier_id,
      source: "MANUAL",
      status: "ORDERED",
      currency: source.currency,
      exchange_rate: source.exchange_rate,
      version: 1,
      po_date: currentTestPeriod(),
      total_amount: new Prisma.Decimal(qty).mul(source.items[0]!.unit_price),
      total_amount_idr: new Prisma.Decimal(qty).mul(source.items[0]!.unit_price),
      created_by: FIXTURE_ACTOR,
      updated_by: FIXTURE_ACTOR,
      ordered_by: FIXTURE_ACTOR,
      ordered_at: new Date(),
      items: {
        create: [{
          slug: `${RECEIPT_PREFIX}ITEM-${tag}`.toLowerCase(),
          rm_id: source.items[0]!.rm_id,
          rm_code_snapshot: source.items[0]!.rm_code_snapshot,
          rm_name_snapshot: source.items[0]!.rm_name_snapshot,
          rm_uom_snapshot: source.items[0]!.rm_uom_snapshot,
          ordered_qty: new Prisma.Decimal(qty),
          cancelled_qty: new Prisma.Decimal(0),
          manual_qty: new Prisma.Decimal(qty),
          unit_price: source.items[0]!.unit_price,
        }],
      },
    },
    include: { items: true },
  });
  return {
    po_id: po.id,
    po_slug: po.slug,
    po_number: po.po_number!,
    po_item_ids: [po.items[0]!.id],
    po_item_slugs: [po.items[0]!.slug],
    rm_ids: [po.items[0]!.rm_id],
    rm_slugs: [base.rm_slugs[0]!],
    warehouse_id: base.warehouse_id,
    warehouse_slug: base.warehouse_slug,
    version: po.version,
  };
};
```

Use the exact Plan 1 Prisma field names if generated names differ only in spelling; do not alter Plan 1 models to accommodate fixtures.

- [ ] **Step 5: Run the fixture test and typechecking**

Run from `apps/api`:

```bash
rtk test bun test --serial src/test/purchase/receipt/receipt.fixtures.test.ts
rtk tsc --noEmit
```

Expected:

```text
Fixture test passes.
API TypeScript reports 0 errors.
```

- [ ] **Step 6: Commit test foundation**

```bash
rtk git add src/modules/application/purchase/po/receipt/receipt.schema.ts src/test/purchase/receipt/receipt.fixtures.ts src/test/purchase/receipt/receipt.fixtures.test.ts
rtk git commit -m "test(purchase): add receipt service fixtures"
```

Expected:

```text
Commit created and pre-commit checks pass.
```

---

### Task 2: Implement Atomic Normal Receipt Posting

**REQUIRED SKILL:** `backend-service`, `backend-testing`, `backend-type-safety`

**Files:**
- Create: `apps/api/src/modules/application/purchase/po/receipt/receipt.service.ts`
- Create: `apps/api/src/test/purchase/receipt/receipt.service.test.ts`

- [ ] **Step 1: Write failing tests for normal receipt behavior**

Add tests with explicit persisted assertions for:

```text
partial receipt -> PARTIALLY_RECEIVED
full receipt -> RECEIVED
over-receipt without reason -> 422
over-receipt with a non-empty reason -> accepted
request containing client-only is_over_receipt -> 400 at the strict Zod boundary
server infers over-receipt from effective ordered remainder; no client flag participates
fully cancelled line -> 422
inactive/deleted RM -> 422
deleted supplier -> 422
unknown warehouse -> 404
warehouse without RAW_MATERIAL -> 422
receipt month six months back -> accepted
receipt month seven months back -> 400
future receipt month -> 400
stale expected_version -> 409
RequestPurchaseReceiptSchema create pick rejects duplicate po_item_slug with 400
RequestPurchaseReceiptSchema create pick rejects is_over_receipt with 400
service infers over-receipt and requires over_receipt_reason with 422 only when qty exceeds current positive remainder
one movement and one movement link per receipt item
public mapped item excludes stock_movement_id while persisted item retains its one-to-one link
normal response item maps over_receipt_reason and never substitutes reversal_reason
one PO version increment per successful request
exact retry returns persisted PurchaseReceipt.po_version after a later PO version change
failure leaves PO, receipt, movement, and stock unchanged
```

Use this atomicity assertion helper in the test file:

```ts
const snapshotPostingState = async (poId: string) => {
  const [po, receiptCount, itemCount, movementCount, stocks] = await Promise.all([
    prisma.purchaseOrder.findUniqueOrThrow({
      where: { id: poId },
      select: { status: true, version: true },
    }),
    prisma.purchaseReceipt.count({ where: { po_id: poId } }),
    prisma.purchaseReceiptItem.count({
      where: { receipt: { po_id: poId } },
    }),
    prisma.stockMovement.count({
      where: { created_by: ACTOR },
    }),
    prisma.rMStock.findMany({
      where: { updated_by: ACTOR },
      orderBy: [{ rm_id: "asc" }, { period_month: "asc" }],
      select: { rm_id: true, period_month: true, qty: true, qty_before: true },
    }),
  ]);

  return {
    po,
    receiptCount,
    itemCount,
    movementCount,
    stocks: stocks.map((stock) => ({
      ...stock,
      qty: Number(stock.qty),
      qty_before: Number(stock.qty_before),
    })),
  };
};
```

Add these named tests in this RED step; Task 5 reruns these exact names and does not create tests:

```ts
test("returns persisted po_version on exact retry after later PO mutation", async () => {
  const fixture = await seedOrderedPo({ version: 1, ordered_quantities: [20] });
  const request = {
    expected_version: 1,
    idempotency_key: crypto.randomUUID(),
    warehouse_slug: fixture.warehouse_slug,
    receipt_date: new Date(),
    items: [{ po_item_slug: fixture.po_item_slugs[0]!, qty: 4 }],
    notes: null,
  };
  const first = await receiptService.createReceipt(fixture.po_slug, request, ACTOR);
  await prisma.purchaseOrder.update({
    where: { id: fixture.po_id },
    data: { version: { increment: 1 } },
  });
  const beforeRetry = await snapshotPostingState(fixture.po_id);
  const retry = await receiptService.createReceipt(fixture.po_slug, request, ACTOR);
  const afterRetry = await snapshotPostingState(fixture.po_id);

  expect(retry.slug).toBe(first.slug);
  expect(retry.po_version).toBe(2);
  expect(afterRetry).toEqual(beforeRetry);
});

test("rejects same receipt key with changed canonical payload", async () => {
  const fixture = await seedOrderedPo({ version: 1, ordered_quantities: [20] });
  const idempotencyKey = crypto.randomUUID();
  const base = {
    expected_version: 1,
    idempotency_key: idempotencyKey,
    warehouse_slug: fixture.warehouse_slug,
    receipt_date: new Date(),
    items: [{ po_item_slug: fixture.po_item_slugs[0]!, qty: 4 }],
    notes: null,
  };
  await receiptService.createReceipt(fixture.po_slug, base, ACTOR);
  await expect(receiptService.createReceipt(fixture.po_slug, {
    ...base,
    items: [{ ...base.items[0]!, qty: 5 }],
  }, ACTOR)).rejects.toMatchObject({
    statusCode: 409,
    code: "PURCHASE_RECEIPT_IDEMPOTENCY_CONFLICT",
  });
});

test("rejects same receipt key with changed expected_version", async () => {
  const fixture = await seedOrderedPo({ version: 1, ordered_quantities: [20] });
  const request = {
    expected_version: 1, idempotency_key: crypto.randomUUID(),
    warehouse_slug: fixture.warehouse_slug, receipt_date: new Date(),
    items: [{ po_item_slug: fixture.po_item_slugs[0]!, qty: 4 }], notes: null,
  };
  await receiptService.createReceipt(fixture.po_slug, request, ACTOR);
  await expect(receiptService.createReceipt(fixture.po_slug, {
    ...request,
    expected_version: 2,
  }, ACTOR)).rejects.toMatchObject({
    statusCode: 409,
    code: "PURCHASE_RECEIPT_IDEMPOTENCY_CONFLICT",
  });
});

test("propagates a backdated receipt through every later stock snapshot", async () => {
  const fixture = await seedOrderedPo({ version: 1, ordered_quantities: [20] });
  const targetPeriod = periodMonthsBack(2);
  const nextPeriod = periodMonthsBack(1);
  const currentPeriod = currentTestPeriod();
  await prisma.rMStock.createMany({ data: [
    { rm_id: fixture.rm_ids[0]!, location_id: fixture.warehouse_id, period_month: targetPeriod, qty: 10, qty_before: 0, updated_by: ACTOR },
    { rm_id: fixture.rm_ids[0]!, location_id: fixture.warehouse_id, period_month: nextPeriod, qty: 15, qty_before: 10, updated_by: ACTOR },
    { rm_id: fixture.rm_ids[0]!, location_id: fixture.warehouse_id, period_month: currentPeriod, qty: 12, qty_before: 15, updated_by: ACTOR },
  ] });

  const result = await receiptService.createReceipt(fixture.po_slug, {
    expected_version: 1,
    idempotency_key: crypto.randomUUID(),
    warehouse_slug: fixture.warehouse_slug,
    receipt_date: targetPeriod,
    items: [{ po_item_slug: fixture.po_item_slugs[0]!, qty: 4 }],
    notes: null,
  }, ACTOR);

  const stocks = await prisma.rMStock.findMany({
    where: { rm_id: fixture.rm_ids[0], location_id: fixture.warehouse_id },
    orderBy: { period_month: "asc" },
  });
  expect(stocks.map((stock) => Number(stock.qty))).toEqual([14, 19, 16]);
  const persistedItem = await prisma.purchaseReceiptItem.findFirstOrThrow({
    where: { receipt: { slug: result.slug } },
  });
  const movement = await prisma.stockMovement.findUniqueOrThrow({
    where: { id: persistedItem.stock_movement_id },
  });
  expect(movement.period_month).toEqual(targetPeriod);
  expect(Number(movement.qty_before)).toBe(10);
  expect(Number(movement.qty_after)).toBe(14);
});

test("serializes concurrent first stock rows without losing either delta", async () => {
  const first = await seedOrderedPo({ version: 1, ordered_quantities: [20] });
  const second = await seedSecondPoForSameStock(first, 20);
  await Promise.all([
    receiptService.createReceipt(first.po_slug, {
      expected_version: 1, idempotency_key: crypto.randomUUID(),
      warehouse_slug: first.warehouse_slug, receipt_date: new Date(),
      items: [{ po_item_slug: first.po_item_slugs[0]!, qty: 4 }], notes: null,
    }, ACTOR),
    receiptService.createReceipt(second.po_slug, {
      expected_version: 1, idempotency_key: crypto.randomUUID(),
      warehouse_slug: second.warehouse_slug, receipt_date: new Date(),
      items: [{ po_item_slug: second.po_item_slugs[0]!, qty: 6 }], notes: null,
    }, ACTOR),
  ]);
  const stock = await prisma.rMStock.findUniqueOrThrow({
    where: { rm_stock_period_unique: {
      rm_id: first.rm_ids[0]!, location_id: first.warehouse_id,
      period_month: currentTestPeriod(),
    } },
  });
  expect(Number(stock.qty)).toBe(10);
  const movements = await prisma.stockMovement.findMany({
    where: { entity_id: first.rm_ids[0], location_id: first.warehouse_id, created_by: ACTOR },
    orderBy: { id: "asc" },
  });
  expect(movements).toHaveLength(2);
  expect(Number(movements[0]!.qty_after)).toBe(Number(movements[1]!.qty_before));
});

test("persists one effect for concurrent identical receipt retries", async () => {
  const fixture = await seedOrderedPo({ version: 1, ordered_quantities: [20] });
  const request = {
    expected_version: 1, idempotency_key: crypto.randomUUID(),
    warehouse_slug: fixture.warehouse_slug, receipt_date: new Date(),
    items: [{ po_item_slug: fixture.po_item_slugs[0]!, qty: 4 }], notes: null,
  };
  const results = await Promise.all([
    receiptService.createReceipt(fixture.po_slug, request, ACTOR),
    receiptService.createReceipt(fixture.po_slug, request, ACTOR),
  ]);
  expect(results[0]!.slug).toBe(results[1]!.slug);
  expect(await prisma.purchaseReceipt.count({ where: { po_id: fixture.po_id } })).toBe(1);
  expect(await prisma.purchaseReceiptItem.count({ where: { receipt: { po_id: fixture.po_id } } })).toBe(1);
  expect(await prisma.stockMovement.count({ where: { entity_id: fixture.rm_ids[0], created_by: ACTOR } })).toBe(1);
});

test("persists one effect for concurrent same-key different receipt payloads", async () => {
  const fixture = await seedOrderedPo({ version: 1, ordered_quantities: [20] });
  const key = crypto.randomUUID();
  const base = {
    expected_version: 1, idempotency_key: key,
    warehouse_slug: fixture.warehouse_slug, receipt_date: new Date(), notes: null,
  };
  const settled = await Promise.allSettled([
    receiptService.createReceipt(fixture.po_slug, {
      ...base, items: [{ po_item_slug: fixture.po_item_slugs[0]!, qty: 4 }],
    }, ACTOR),
    receiptService.createReceipt(fixture.po_slug, {
      ...base, items: [{ po_item_slug: fixture.po_item_slugs[0]!, qty: 5 }],
    }, ACTOR),
  ]);
  expect(settled.filter((result) => result.status === "fulfilled")).toHaveLength(1);
  expect(settled.filter((result) => result.status === "rejected")).toHaveLength(1);
  expect(await prisma.purchaseReceipt.count({ where: { po_id: fixture.po_id } })).toBe(1);
  expect(await prisma.stockMovement.count({ where: { entity_id: fixture.rm_ids[0], created_by: ACTOR } })).toBe(1);
});
```

- [ ] **Step 2: Run normal receipt tests and confirm failure**

```bash
rtk test bun test --serial src/test/purchase/receipt/receipt.service.test.ts --test-name-pattern "receipt|over-receipt|warehouse|version|window|atomic"
```

Expected:

```text
FAIL because createReceipt and its domain rules are not implemented.
```

- [ ] **Step 3: Define concrete service types and period helpers**

Start `receipt.service.ts` with concrete imports and helpers:

```ts
import { createHash } from "node:crypto";
import {
  Prisma,
  type PrismaClient,
  type PurchaseOrderStatus,
} from "@prisma/client";
import prisma from "../../../../../config/prisma.js";
import {
  BadRequestError,
  ConflictError,
  NotFoundError,
  ValidationError,
} from "../../../../../lib/errors.js";
import type {
  RequestPurchaseReceiptDTO,
  ResponsePurchaseReceiptDTO,
} from "./receipt.schema.js";

type CreateReceiptInput = Required<Pick<
  RequestPurchaseReceiptDTO,
  | "expected_version"
  | "idempotency_key"
  | "warehouse_slug"
  | "receipt_date"
  | "items"
>> & Pick<RequestPurchaseReceiptDTO, "notes">;

type ReverseReceiptInput = Required<Pick<
  RequestPurchaseReceiptDTO,
  | "expected_version"
  | "idempotency_key"
  | "receipt_item_slug"
  | "reason"
>>;

type ReversalTarget = {
  id: string;
  receipt: { po_id: string; warehouse_id: string };
  po_item: { rm_id: string };
};

// Consumer-derived action inputs stay local to the service; do not export them. Use these
// required types on hash helpers, transaction helpers, and service boundaries.

type LockedPoRow = {
  id: string;
  slug: string;
  status: PurchaseOrderStatus;
  version: number;
};

type LockedStockRow = {
  id: number;
  rm_id: string;
  period_month: Date;
  qty: Prisma.Decimal;
  qty_before: Prisma.Decimal;
};

const periodStartUtc = (value: Date): Date =>
  new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), 1));

const currentPeriodMonth = (): Date => periodStartUtc(new Date());

const assertWithinCorrectionWindow = (target: Date): void => {
  const current = currentPeriodMonth();
  const monthsBack =
    (current.getUTCFullYear() - target.getUTCFullYear()) * 12
    + current.getUTCMonth()
    - target.getUTCMonth();

  if (monthsBack < 0 || monthsBack > 6) {
    throw new BadRequestError(
      "Bulan di luar jangkauan koreksi (maks 6 bulan ke belakang, tidak boleh bulan depan)",
      "PURCHASE_RECEIPT_DATE_OUTSIDE_CORRECTION_WINDOW",
    );
  }
};
```

Use these non-exported transaction function contracts. Step 6 starts the `postReceiptTransaction` implementation and Step 9 ends it with the mapped return; Task 3 Steps 4-7 do the same for `postReversalTransaction`:

```ts
type PostReceiptTransaction = (
  tx: Prisma.TransactionClient,
  poId: string,
  poSlug: string,
  requestHash: string,
  receiptDate: Date,
  receiptPeriod: Date,
  data: CreateReceiptInput,
  actorEmail: string,
  ) => Promise<ResponsePurchaseReceiptDTO>;

type PostReversalTransaction = (
  tx: Prisma.TransactionClient,
  receiptSlug: string,
  reversalTarget: ReversalTarget,
  requestHash: string,
  data: ReverseReceiptInput,
  actorEmail: string,
  ) => Promise<ResponsePurchaseReceiptDTO>;
```

Define `const postReceiptTransaction: PostReceiptTransaction = async (...) => { ... }` from the contiguous code in Steps 6-9 and `const postReversalTransaction: PostReversalTransaction = async (...) => { ... }` from Task 3 Steps 4-7. These local required types are used consistently by hash helpers, transaction helpers, exported service signatures, and controllers so no optional action field is dereferenced.

- [ ] **Step 4: Implement canonical request hashing**

Persist the hash in Plan 1's `PurchaseReceipt.request_hash`:

```ts
const hashReceiptRequest = (
  poSlug: string,
  data: CreateReceiptInput,
): string => {
  const canonical = {
    action: "RECEIPT" as const,
    po_slug: poSlug,
    expected_version: Number(data.expected_version),
    warehouse_slug: data.warehouse_slug,
    receipt_date: new Date(data.receipt_date).toISOString(),
    notes: data.notes?.trim() || null,
    items: [...data.items]
      .map((item) => ({
        po_item_slug: item.po_item_slug,
        qty: new Prisma.Decimal(item.qty).toFixed(2),
        over_receipt_reason: item.over_receipt_reason?.trim() || null,
      }))
      .sort((left, right) =>
        left.po_item_slug.localeCompare(right.po_item_slug),
      ),
  };

  return createHash("sha256")
    .update(JSON.stringify(canonical))
    .digest("hex");
};
```

`expected_version` is part of the canonical payload. An exact network retry resends the original body; changing only its version while reusing the key returns 409.

- [ ] **Step 5: Resolve idempotency before version validation**

Resolve the internal PO ID from the public slug before the pre-transaction idempotency read or transaction lock:

```ts
const poIdentity = await prisma.purchaseOrder.findUnique({
  where: { slug: poSlug },
  select: { id: true },
});

if (!poIdentity) {
  throw new NotFoundError("PO tidak ditemukan", "PURCHASE_PO_NOT_FOUND");
}

const poId = poIdentity.id;
const requestHash = hashReceiptRequest(poSlug, data);
```

Plan 1 names `@@unique([po_id, idempotency_key], name: "purchase_receipt_po_idempotency_unique")`; use the exact generated compound selector `purchase_receipt_po_idempotency_unique`. Implement a pre-transaction read with `prisma`, and repeat the same lookup with `tx` after the PO lock:

```ts
const receiptResponseInclude = Prisma.validator<Prisma.PurchaseReceiptInclude>()({
  po: { select: { slug: true } },
  warehouse: { select: { slug: true, name: true } },
  items: {
    orderBy: { created_at: "asc" },
    include: {
      po_item: {
        include: {
          rm: { select: { slug: true } },
        },
      },
      reversal_of: { select: { slug: true } },
      reversed_by: { select: { slug: true } },
    },
  },
});

type ReceiptResponseRow = Prisma.PurchaseReceiptGetPayload<{
  include: typeof receiptResponseInclude;
}>;

const mapReceiptResponse = (
  row: ReceiptResponseRow,
  poVersion: number,
): ResponsePurchaseReceiptDTO => ({
  slug: row.slug,
  receipt_number: row.receipt_number,
  po_slug: row.po.slug,
  warehouse: { slug: row.warehouse.slug, name: row.warehouse.name },
  type: row.type,
  receipt_date: row.receipt_date,
  original_receipt_date: row.original_receipt_date,
  original_period_month: row.original_period_month,
  notes: row.notes,
  created_by: row.created_by,
  created_at: row.created_at,
  items: row.items.map((item) => ({
    slug: item.slug,
    po_item_slug: item.po_item.slug,
    rm: {
      slug: item.po_item.rm.slug,
      code: item.po_item.rm_code_snapshot,
      name: item.po_item.rm_name_snapshot,
      uom: item.po_item.rm_uom_snapshot,
    },
    type: item.type,
    qty: Number(item.qty),
    over_receipt_reason: item.over_receipt_reason,
    reversal_reason: item.reversal_reason,
    reversal_of_item_slug: item.reversal_of?.slug ?? null,
    reversed_by_item_slug: item.reversed_by?.slug ?? null,
    is_reversible: item.type === "RECEIPT" && item.reversed_by === null,
    created_by: item.created_by,
    created_at: item.created_at,
  })),
  po_version: poVersion,
});

const resolveExistingReceipt = async (
  db: PrismaClient | Prisma.TransactionClient,
  poId: string,
  idempotencyKey: string,
  requestHash: string,
): Promise<ResponsePurchaseReceiptDTO | null> => {
  const existing = await db.purchaseReceipt.findUnique({
    where: {
      purchase_receipt_po_idempotency_unique: {
        po_id: poId,
        idempotency_key: idempotencyKey,
      },
    },
    include: receiptResponseInclude,
  });

  if (!existing) return null;
  if (existing.request_hash !== requestHash) {
    throw new ConflictError(
      "Idempotency key sudah digunakan dengan payload berbeda",
      "PURCHASE_RECEIPT_IDEMPOTENCY_CONFLICT",
    );
  }

  return mapReceiptResponse(existing, existing.po_version);
};

const preTransactionRetry = await resolveExistingReceipt(
  prisma,
  poId,
  data.idempotency_key,
  requestHash,
);
if (preTransactionRetry) return preTransactionRetry;
```

The mapper exposes only Plan 1 `ResponsePurchaseReceiptSchema`. Normal items map `over_receipt_reason`; reversal items map `reversal_reason`; internal UUIDs, `request_hash`, `idempotency_key`, and `stock_movement_id` never cross the boundary.

- [ ] **Step 6: Implement deterministic row locking and lifecycle validation**

Before entering the transaction, derive and validate the normal receipt period:

```ts
const receiptDate = new Date(data.receipt_date);
const receiptPeriod = periodStartUtc(receiptDate);
assertWithinCorrectionWindow(receiptPeriod);
```

Inside one transaction, lock and validate in this order:

```ts
const [lockedPo] = await tx.$queryRaw<LockedPoRow[]>`
  SELECT id, slug, status, version
  FROM purchase_orders
  WHERE id = ${poId}
  FOR UPDATE
`;

if (!lockedPo) {
  throw new NotFoundError("PO tidak ditemukan", "PURCHASE_PO_NOT_FOUND");
}

const exactRetry = await resolveExistingReceipt(
  tx,
  lockedPo.id,
  data.idempotency_key,
  requestHash,
);
if (exactRetry) return exactRetry;

if (lockedPo.version !== Number(data.expected_version)) {
  throw new ConflictError(
    "Versi PO sudah berubah; muat ulang data",
    "PURCHASE_PO_STALE_VERSION",
  );
}

if (!new Set(["ORDERED", "PARTIALLY_RECEIVED"]).has(lockedPo.status)) {
  throw new ValidationError("Status PO tidak dapat menerima barang");
}

const lockedWarehouse = await tx.$queryRaw<Array<{
  id: string;
  slug: string;
  name: string;
  type: string[];
}>>`
  SELECT id, slug, name, type
  FROM warehouses
  WHERE slug = ${data.warehouse_slug}
    AND deleted_at IS NULL
  FOR UPDATE
`;

if (!lockedWarehouse[0]) {
  throw new NotFoundError(
    "Gudang tidak ditemukan atau sudah dihapus",
    "PURCHASE_RECEIPT_WAREHOUSE_NOT_FOUND",
  );
}
if (!lockedWarehouse[0].type.includes("RAW_MATERIAL")) {
  throw new ValidationError("Gudang tidak mendukung RAW_MATERIAL");
}

const warehouse = lockedWarehouse[0];
```

Define the selected row contract, batch-read requested PO items with current receipt totals, and validate supplier/RM state:

```ts
type SelectedPoItemRow = {
  id: string;
  slug: string;
  rm_id: string;
  rm_slug: string;
  rm_code_snapshot: string | null;
  rm_name_snapshot: string;
  rm_uom_snapshot: string | null;
  ordered_qty: Prisma.Decimal;
  cancelled_qty: Prisma.Decimal;
  net_received_qty: Prisma.Decimal;
  supplier_deleted_at: Date | null;
  rm_deleted_at: Date | null;
};

const requestedSlugs = data.items.map((item) => item.po_item_slug);
const selectedItems = await tx.$queryRaw<SelectedPoItemRow[]>`
  SELECT
    item.id,
    item.slug,
    item.rm_id,
    rm.slug AS rm_slug,
    item.rm_code_snapshot,
    item.rm_name_snapshot,
    item.rm_uom_snapshot,
    item.ordered_qty,
    item.cancelled_qty,
    COALESCE(SUM(
      CASE
        WHEN receipt_item.type = 'RECEIPT' THEN receipt_item.qty
        WHEN receipt_item.type = 'REVERSAL' THEN -receipt_item.qty
        ELSE 0
      END
    ), 0)::numeric AS net_received_qty,
    supplier.deleted_at AS supplier_deleted_at,
    rm.deleted_at AS rm_deleted_at
  FROM purchase_order_items AS item
  JOIN purchase_orders AS po ON po.id = item.po_id
  JOIN suppliers AS supplier ON supplier.id = po.supplier_id
  JOIN raw_materials AS rm ON rm.id = item.rm_id
  LEFT JOIN purchase_receipt_items AS receipt_item
    ON receipt_item.po_item_id = item.id
  WHERE item.po_id = ${lockedPo.id}
    AND item.slug IN (${Prisma.join(requestedSlugs)})
  GROUP BY item.id, rm.id, supplier.id
  ORDER BY item.id
`;

if (selectedItems.length !== requestedSlugs.length) {
  throw new NotFoundError(
    "Satu atau lebih item PO tidak ditemukan",
    "PURCHASE_PO_ITEM_NOT_FOUND",
  );
}
if (selectedItems.some((item) => item.supplier_deleted_at !== null)) {
  throw new ValidationError("Supplier PO sudah tidak aktif");
}
if (selectedItems.some((item) => item.rm_deleted_at !== null)) {
  throw new ValidationError("Raw Material PO sudah tidak aktif");
}

const requestBySlug = new Map(
  data.items.map((item) => [item.po_item_slug, item]),
);

for (const item of selectedItems) {
  const requestItem = requestBySlug.get(item.slug)!;
  const effectiveOrdered = item.ordered_qty.minus(item.cancelled_qty);
  const remainder = effectiveOrdered.minus(item.net_received_qty);
  if (effectiveOrdered.lte(0) || remainder.lte(0)) {
    throw new ValidationError("Item PO sudah tidak memiliki sisa yang dapat diterima");
  }
  if (
    new Prisma.Decimal(requestItem.qty).gt(remainder)
    && !requestItem.over_receipt_reason?.trim()
  ) {
    throw new ValidationError("Alasan over-receipt wajib diisi");
  }
}

const sortedRmIds = [...new Set(selectedItems.map((item) => item.rm_id))]
  .sort((left, right) => left.localeCompare(right));

await tx.$queryRaw<Array<{ id: string }>>`
  SELECT id
  FROM raw_materials
  WHERE id IN (${Prisma.join(sortedRmIds)})
  ORDER BY id
  FOR UPDATE
`;
```

- [ ] **Step 7: Implement backdated snapshot propagation**

Lock all affected stock rows from the receipt period forward:

```ts
const lockedStocks = await tx.$queryRaw<LockedStockRow[]>`
  SELECT id, rm_id, period_month, qty, qty_before
  FROM rm_stocks
  WHERE location_id = ${warehouse.id}
    AND rm_id IN (${Prisma.join(sortedRmIds)})
    AND period_month >= ${receiptPeriod}
  ORDER BY rm_id, period_month
  FOR UPDATE
`;

const priorStocks = await tx.$queryRaw<Array<{
  rm_id: string;
  qty: Prisma.Decimal;
}>>`
  SELECT DISTINCT ON (rm_id) rm_id, qty
  FROM rm_stocks
  WHERE location_id = ${warehouse.id}
    AND rm_id IN (${Prisma.join(sortedRmIds)})
    AND period_month < ${receiptPeriod}
  ORDER BY rm_id, period_month DESC
`;

type StockBalance = {
  rmId: string;
  before: Prisma.Decimal;
  after: Prisma.Decimal;
  hasExactTarget: boolean;
};

const deltaByRm = new Map<string, Prisma.Decimal>();
for (const item of selectedItems) {
  const qty = new Prisma.Decimal(requestBySlug.get(item.slug)!.qty);
  deltaByRm.set(item.rm_id, (deltaByRm.get(item.rm_id) ?? new Prisma.Decimal(0)).plus(qty));
}

const exactByRm = new Map(
  lockedStocks
    .filter((stock) => stock.period_month.getTime() === receiptPeriod.getTime())
    .map((stock) => [stock.rm_id, stock]),
);
const priorByRm = new Map(priorStocks.map((stock) => [stock.rm_id, stock.qty]));
const balances: StockBalance[] = sortedRmIds.map((rmId) => {
  const exact = exactByRm.get(rmId);
  const before = exact?.qty ?? priorByRm.get(rmId) ?? new Prisma.Decimal(0);
  return {
    rmId,
    before,
    after: before.plus(deltaByRm.get(rmId)!),
    hasExactTarget: exact !== undefined,
  };
});
```

For each RM, derive the target opening quantity from the exact target row, otherwise the latest prior snapshot, otherwise zero. Aggregate all requested lines by RM. Then update target and later snapshots in one parameterized batch:

```ts
const deltaRows = [...deltaByRm.entries()]
  .sort(([left], [right]) => left.localeCompare(right))
  .map(([rmId, delta]) =>
    Prisma.sql`(${rmId}, ${delta.toFixed(2)}::numeric)`,
  );

await tx.$executeRaw`
  UPDATE rm_stocks AS stock
  SET qty = stock.qty + delta.qty,
      qty_before = stock.qty,
      updated_by = ${actorEmail},
      updated_at = NOW()
  FROM (VALUES ${Prisma.join(deltaRows)}) AS delta(rm_id, qty)
  WHERE stock.rm_id = delta.rm_id
    AND stock.location_id = ${warehouse.id}
    AND stock.period_month >= ${receiptPeriod}
`;

const missingTargetRows = balances
  .filter((balance) => !balance.hasExactTarget)
  .map((balance) => Prisma.sql`(
    ${balance.rmId},
    ${warehouse.id},
    ${receiptPeriod},
    ${balance.after.toFixed(2)}::numeric,
    ${balance.before.toFixed(2)}::numeric,
    ${actorEmail},
    NOW()
  )`);

if (missingTargetRows.length > 0) {
  await tx.$executeRaw`
    INSERT INTO rm_stocks
      (rm_id, location_id, period_month, qty, qty_before, updated_by, updated_at)
    VALUES ${Prisma.join(missingTargetRows)}
  `;
}
```

The warehouse lock serializes first-time target rows. The unique `(rm_id, location_id, period_month)` constraint remains the final integrity guard.

Build deterministic movement preparation after balances are known. Multiple PO lines for one RM form a running before/after chain:

```ts
type PreparedReceiptItem = {
  receiptItemSlug: string;
  poItemId: string;
  rmId: string;
  qty: Prisma.Decimal;
  qtyBefore: Prisma.Decimal;
  qtyAfter: Prisma.Decimal;
  overReceiptReason: string | null;
};

const runningByRm = new Map(balances.map((balance) => [balance.rmId, balance.before]));
const preparedItems: PreparedReceiptItem[] = selectedItems.map((item) => {
  const requestItem = requestBySlug.get(item.slug)!;
  const qty = new Prisma.Decimal(requestItem.qty);
  const qtyBefore = runningByRm.get(item.rm_id)!;
  const qtyAfter = qtyBefore.plus(qty);
  runningByRm.set(item.rm_id, qtyAfter);
  return {
    receiptItemSlug: `receipt-item-${crypto.randomUUID()}`,
    poItemId: item.id,
    rmId: item.rm_id,
    qty,
    qtyBefore,
    qtyAfter,
    overReceiptReason: requestItem.over_receipt_reason?.trim() || null,
  };
});
```

- [ ] **Step 8: Create receipt, movements, and item links without loop-await**

Generate `RCV-YYYYMM-NNNN` by locking/updating Plan 1's `PurchaseDocumentSequence(document_type=RECEIPT, period_key=YYYYMM)` inside the transaction. Reject values above 9999 with `PURCHASE_DOCUMENT_SEQUENCE_EXHAUSTED`, then create the immutable header before movement/item rows:

```ts
const periodKey = `${receiptPeriod.getUTCFullYear()}${String(
  receiptPeriod.getUTCMonth() + 1,
).padStart(2, "0")}`;

const sequenceRows = await tx.$queryRaw<Array<{ sequence_value: number }>>`
  INSERT INTO purchase_document_sequences (
    document_type, period_key, next_value, updated_at
  )
  VALUES ('RECEIPT', ${periodKey}, 2, NOW())
  ON CONFLICT (document_type, period_key)
  DO UPDATE SET
    next_value = purchase_document_sequences.next_value + 1,
    updated_at = NOW()
  WHERE purchase_document_sequences.next_value <= 9999
  RETURNING next_value - 1 AS sequence_value
`;

if (!sequenceRows[0]) {
  throw new ConflictError(
    "Nomor receipt bulanan sudah habis",
    "PURCHASE_DOCUMENT_SEQUENCE_EXHAUSTED",
  );
}

const receiptNumber = `RCV-${periodKey}-${String(
  sequenceRows[0].sequence_value,
).padStart(4, "0")}`;
const resultingVersion = Number(data.expected_version) + 1;
const receipt = await tx.purchaseReceipt.create({
  data: {
    slug: `receipt-${crypto.randomUUID()}`,
    receipt_number: receiptNumber,
    po_id: lockedPo.id,
    warehouse_id: warehouse.id,
    type: "RECEIPT",
    receipt_date: receiptDate,
    original_receipt_date: null,
    original_period_month: null,
    idempotency_key: data.idempotency_key,
    request_hash: requestHash,
    po_version: resultingVersion,
    notes: data.notes?.trim() || null,
    created_by: actorEmail,
  },
  select: { id: true, slug: true },
});
```

Create every movement in one parameterized statement. Carry `ordinal` from sorted `preparedItems` through `INSERT ... RETURNING`, then use that stable ordinal to associate movements with receipt items:

```ts
const movementValues = preparedItems.map((item, ordinal) => Prisma.sql`(
  ${ordinal},
  'RM'::"MovementEntityType",
  ${item.rmId},
  ${warehouse.id},
  ${receiptPeriod},
  'IN'::"MovementType",
  ${item.qty.toFixed(2)}::numeric,
  ${item.qtyBefore.toFixed(2)}::numeric,
  ${item.qtyAfter.toFixed(2)}::numeric,
  ${`Purchase receipt ${receiptNumber}`},
  ${actorEmail},
  NOW()
)`);

const movements = await tx.$queryRaw<Array<{
  ordinal: number;
  id: number;
}>>`
  WITH input(
    ordinal, entity_type, entity_id, location_id, period_month,
    type, qty, qty_before, qty_after, reason, created_by, created_at
  ) AS (VALUES ${Prisma.join(movementValues)}),
  numbered AS (
    SELECT
      input.*,
      nextval(pg_get_serial_sequence('stock_movements', 'id'))::integer AS id
    FROM input
    ORDER BY ordinal
  ),
  inserted AS (
    INSERT INTO stock_movements (
      id, entity_type, entity_id, location_id, period_month, type,
      qty, qty_before, qty_after, reason, created_by, created_at
    )
    SELECT
      id, entity_type, entity_id, location_id, period_month, type,
      qty, qty_before, qty_after, reason, created_by, created_at
    FROM numbered
    ORDER BY ordinal
    RETURNING id
  )
  SELECT numbered.ordinal, inserted.id
  FROM numbered
  JOIN inserted USING (id)
  ORDER BY numbered.ordinal
`;

const movementIdByOrdinal = new Map(
  movements.map(({ ordinal, id }) => [ordinal, id]),
);

if (
  movementIdByOrdinal.size !== preparedItems.length
  || preparedItems.some((_, ordinal) => !movementIdByOrdinal.has(ordinal))
) {
  throw new ConflictError(
    "Gagal menghubungkan stock movement ke receipt item",
    "PURCHASE_RECEIPT_MOVEMENT_LINK_CONFLICT",
  );
}

await tx.purchaseReceiptItem.createMany({
  data: preparedItems.map((item, index) => ({
    slug: item.receiptItemSlug,
    receipt_id: receipt.id,
    po_item_id: item.poItemId,
    type: "RECEIPT",
    qty: item.qty,
    over_receipt_reason: item.overReceiptReason,
    reversal_of_item_id: null,
    reversal_reason: null,
    stock_movement_id: movementIdByOrdinal.get(index)!,
    created_by: actorEmail,
  })),
});
```

The static `pg_get_serial_sequence('stock_movements', 'id')` call allocates each movement ID beside its request ordinal before insertion, so no business-field join is used. Do not replace this with `Promise.all(tx.stockMovement.create(...))`.

- [ ] **Step 9: Recalculate PO status and increment version once**

Use Plan 1's approved derived status formula over all PO lines:

```text
net_received_qty = normal receipt sum - reversal sum
effective_ordered_qty = ordered_qty - cancelled_qty
open_qty = max(effective_ordered_qty - net_received_qty, 0)

total net receipt = 0 and every effective line = 0 -> CANCELLED
every open_qty = 0 -> RECEIVED
total net receipt > 0 -> PARTIALLY_RECEIVED
otherwise -> ORDERED
```

Guard the write:

```ts
const statusRows = await tx.$queryRaw<Array<{
  effective_ordered_qty: Prisma.Decimal;
  net_received_qty: Prisma.Decimal;
  open_qty: Prisma.Decimal;
}>>`
  SELECT
    item.ordered_qty - item.cancelled_qty AS effective_ordered_qty,
    COALESCE(SUM(
      CASE
        WHEN receipt_item.type = 'RECEIPT' THEN receipt_item.qty
        WHEN receipt_item.type = 'REVERSAL' THEN -receipt_item.qty
        ELSE 0
      END
    ), 0)::numeric AS net_received_qty,
    GREATEST(
      item.ordered_qty - item.cancelled_qty - COALESCE(SUM(
        CASE
          WHEN receipt_item.type = 'RECEIPT' THEN receipt_item.qty
          WHEN receipt_item.type = 'REVERSAL' THEN -receipt_item.qty
          ELSE 0
        END
      ), 0),
      0
    )::numeric AS open_qty
  FROM purchase_order_items AS item
  LEFT JOIN purchase_receipt_items AS receipt_item
    ON receipt_item.po_item_id = item.id
  WHERE item.po_id = ${lockedPo.id}
  GROUP BY item.id
  ORDER BY item.id
`;

const totalNetReceived = statusRows.reduce(
  (sum, row) => sum.plus(row.net_received_qty),
  new Prisma.Decimal(0),
);
const everyEffectiveZero = statusRows.every((row) => row.effective_ordered_qty.eq(0));
const everyOpenZero = statusRows.every((row) => row.open_qty.eq(0));
const derivedStatus: PurchaseOrderStatus =
  totalNetReceived.eq(0) && everyEffectiveZero
    ? "CANCELLED"
    : everyOpenZero
      ? "RECEIVED"
      : totalNetReceived.gt(0)
        ? "PARTIALLY_RECEIVED"
        : "ORDERED";

const versionUpdate = await tx.purchaseOrder.updateMany({
  where: {
    id: lockedPo.id,
    version: Number(data.expected_version),
  },
  data: {
    status: derivedStatus,
    version: { increment: 1 },
    updated_by: actorEmail,
  },
});

if (versionUpdate.count !== 1) {
  throw new ConflictError(
    "Versi PO sudah berubah; muat ulang data",
    "PURCHASE_PO_STALE_VERSION",
  );
}

const persisted = await tx.purchaseReceipt.findUniqueOrThrow({
  where: { id: receipt.id },
  include: receiptResponseInclude,
});
return mapReceiptResponse(persisted, resultingVersion);
```

Persist `po_version: Number(data.expected_version) + 1` on the new `PurchaseReceipt` header in the same transaction before mapping its response. Exact retries must return this persisted header value even if later PO mutations have advanced `PurchaseOrder.version`.

Export the service with the PO lookup, pre-transaction idempotency check, date/window validation, and transaction call in one concrete flow:

```ts
export const createReceipt = async (
  poSlug: string,
  data: CreateReceiptInput,
  actorEmail: string,
): Promise<ResponsePurchaseReceiptDTO> => {
  const poIdentity = await prisma.purchaseOrder.findUnique({
    where: { slug: poSlug },
    select: { id: true },
  });
  if (!poIdentity) {
    throw new NotFoundError("PO tidak ditemukan", "PURCHASE_PO_NOT_FOUND");
  }

  const poId = poIdentity.id;
  const requestHash = hashReceiptRequest(poSlug, data);
  const existing = await resolveExistingReceipt(
    prisma,
    poId,
    data.idempotency_key,
    requestHash,
  );
  if (existing) return existing;

  const receiptDate = new Date(data.receipt_date);
  const receiptPeriod = periodStartUtc(receiptDate);
  assertWithinCorrectionWindow(receiptPeriod);

  return prisma.$transaction(
    (tx) => postReceiptTransaction(
      tx,
      poId,
      poSlug,
      requestHash,
      receiptDate,
      receiptPeriod,
      data,
      actorEmail,
    ),
    {
      isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
      timeout: 30_000,
    },
  );
};
```

- [ ] **Step 10: Run normal receipt tests**

```bash
rtk test bun test --serial src/test/purchase/receipt/receipt.service.test.ts --test-name-pattern "receipt|over-receipt|warehouse|version|window|atomic"
rtk tsc --noEmit
```

Expected:

```text
All normal receipt tests pass.
API TypeScript reports 0 errors.
```

- [ ] **Step 11: Commit normal receipt posting**

```bash
rtk git add src/modules/application/purchase/po/receipt/receipt.service.ts src/test/purchase/receipt/receipt.service.test.ts
rtk git commit -m "feat(purchase): post receipts to RM stock"
```

Expected:

```text
Commit created and pre-commit checks pass.
```

---

### Task 3: Implement Immutable Full-Line Reversal

**REQUIRED SKILL:** `backend-service`, `backend-testing`, `backend-type-safety`

**Files:**
- Modify: `apps/api/src/modules/application/purchase/po/receipt/receipt.service.ts`
- Modify: `apps/api/src/test/purchase/receipt/receipt.service.test.ts`

- [ ] **Step 1: Write failing reversal tests**

Add tests proving:

```text
one reversal creates one REVERSAL header and one REVERSAL item
reversal quantity equals the original normal receipt item quantity
reversal document date, sequence month, and stock period use current UTC month
original receipt date and period are copied into reversal audit fields
original receipt/header/item remain unchanged
CORRECTION movement references the original IN movement
reversal item's stock_movement_id links the CORRECTION movement
public reversal item excludes stock_movement_id
public reversal item maps reversal_reason exactly and keeps over_receipt_reason null
current-period RMStock is decremented
negative current location stock returns 422 and rolls back
double reversal returns 409
a reversal item cannot be reversed
receipt path and item mismatch returns 404
stale expected_version returns 409
successful reversal increments PO version once
reversal reopens RECEIVED to PARTIALLY_RECEIVED or ORDERED
opposite-order concurrent reversal test completes without deadlock and persists one correct compensation per distinct item
```

Use this persisted linkage assertion; inspect the movement through Prisma rather than the public DTO:

```ts
test("reverses one receipt line in full and links correction movement", async () => {
  const fixture = await seedReceivedPo();

  const result = await receiptService.reverseReceipt(
    fixture.receipt_slug,
    {
      expected_version: fixture.po_version,
      idempotency_key: crypto.randomUUID(),
      receipt_item_slug: fixture.receipt_item_slug,
      reason: "Penerimaan tercatat dua kali",
    },
    ACTOR,
  );

  expect(result.type).toBe("REVERSAL");
  expect(result.items).toHaveLength(1);
  expect(result.items[0]!.qty).toBe(fixture.received_qty);
  expect(result.items[0]!.reversal_of_item_slug).toBe(
    fixture.receipt_item_slug,
  );
  expect(result.items[0]!.reversal_reason).toBe(
    "Penerimaan tercatat dua kali",
  );
  expect(result.items[0]!.over_receipt_reason).toBeNull();
  expect(result.items[0]).not.toHaveProperty("stock_movement_id");

  const reversalItem = await prisma.purchaseReceiptItem.findUniqueOrThrow({
    where: { slug: result.items[0]!.slug },
  });
  const correction = await prisma.stockMovement.findUniqueOrThrow({
    where: { id: reversalItem.stock_movement_id },
  });

  expect(correction.type).toBe("CORRECTION");
  expect(correction.correction_of_id).toBe(fixture.original_movement_id);
  expect(result.po_version).toBe(fixture.po_version + 1);
});
```

Add these named reversal/idempotency/current-period tests in the same RED step; Task 5 only reruns them:

```ts
test("returns one persisted reversal for concurrent identical reversal retries", async () => {
  const fixture = await seedReceivedPo();
  const request = {
    expected_version: fixture.po_version,
    idempotency_key: crypto.randomUUID(),
    receipt_item_slug: fixture.receipt_item_slug,
    reason: "Penerimaan tercatat dua kali",
  };
  const results = await Promise.all([
    receiptService.reverseReceipt(fixture.receipt_slug, request, ACTOR),
    receiptService.reverseReceipt(fixture.receipt_slug, request, ACTOR),
  ]);
  expect(results[0]!.slug).toBe(results[1]!.slug);
  expect(await prisma.purchaseReceipt.count({
    where: { po_id: fixture.po_id, type: "REVERSAL" },
  })).toBe(1);
  expect(await prisma.stockMovement.count({
    where: { correction_of_id: fixture.original_movement_id },
  })).toBe(1);
});

test("rejects same reversal key with changed reason", async () => {
  const fixture = await seedReceivedPo();
  const key = crypto.randomUUID();
  await receiptService.reverseReceipt(fixture.receipt_slug, {
    expected_version: fixture.po_version,
    idempotency_key: key,
    receipt_item_slug: fixture.receipt_item_slug,
    reason: "Koreksi pertama",
  }, ACTOR);
  await expect(receiptService.reverseReceipt(fixture.receipt_slug, {
    expected_version: fixture.po_version,
    idempotency_key: key,
    receipt_item_slug: fixture.receipt_item_slug,
    reason: "Koreksi berbeda",
  }, ACTOR)).rejects.toMatchObject({
    statusCode: 409,
    code: "PURCHASE_RECEIPT_IDEMPOTENCY_CONFLICT",
  });
});

test("rejects concurrent second reversal of one item", async () => {
  const fixture = await seedReceivedPo();
  const settled = await Promise.allSettled([
    receiptService.reverseReceipt(fixture.receipt_slug, {
      expected_version: fixture.po_version,
      idempotency_key: crypto.randomUUID(),
      receipt_item_slug: fixture.receipt_item_slug,
      reason: "Koreksi A",
    }, ACTOR),
    receiptService.reverseReceipt(fixture.receipt_slug, {
      expected_version: fixture.po_version,
      idempotency_key: crypto.randomUUID(),
      receipt_item_slug: fixture.receipt_item_slug,
      reason: "Koreksi B",
    }, ACTOR),
  ]);
  expect(settled.filter((result) => result.status === "fulfilled")).toHaveLength(1);
  expect(settled.filter((result) => result.status === "rejected")).toHaveLength(1);
  expect(await prisma.purchaseReceiptItem.count({
    where: { reversal_of_item_id: fixture.receipt_item_id },
  })).toBe(1);
});

test("keeps historical snapshots and posts reversal in current period", async () => {
  const fixture = await seedBackdatedReceivedPoWithLaterSnapshots();
  const result = await receiptService.reverseReceipt(fixture.receipt_slug, {
    expected_version: fixture.po_version,
    idempotency_key: crypto.randomUUID(),
    receipt_item_slug: fixture.receipt_item_slug,
    reason: "Koreksi periode aktif",
  }, ACTOR);
  const stocks = await prisma.rMStock.findMany({
    where: { rm_id: fixture.rm_id, location_id: fixture.warehouse_id },
    orderBy: { period_month: "asc" },
  });
  expect(stocks.map((stock) => Number(stock.qty))).toEqual([14, 19, 12]);
  const reversalItem = await prisma.purchaseReceiptItem.findFirstOrThrow({
    where: { receipt: { slug: result.slug } },
  });
  const movement = await prisma.stockMovement.findUniqueOrThrow({
    where: { id: reversalItem.stock_movement_id },
  });
  expect(movement.period_month).toEqual(currentTestPeriod());
});
```

Extend `receipt.fixtures.ts` with these concrete helpers after Task 2 is green:

```ts
import * as receiptService from "../../../modules/application/purchase/po/receipt/receipt.service.js";

export const seedReceivedPo = async () => {
  const po = await seedOrderedPo({ version: 1, ordered_quantities: [4] });
  const response = await receiptService.createReceipt(po.po_slug, {
    expected_version: 1,
    idempotency_key: crypto.randomUUID(),
    warehouse_slug: po.warehouse_slug,
    receipt_date: new Date(),
    items: [{ po_item_slug: po.po_item_slugs[0]!, qty: 4 }],
    notes: null,
  }, FIXTURE_ACTOR);
  const item = await prisma.purchaseReceiptItem.findFirstOrThrow({
    where: { receipt: { slug: response.slug } },
  });
  return {
    po_id: po.po_id,
    po_version: response.po_version,
    receipt_slug: response.slug,
    receipt_item_id: item.id,
    receipt_item_slug: item.slug,
    received_qty: Number(item.qty),
    original_movement_id: item.stock_movement_id,
    rm_id: po.rm_ids[0]!,
    warehouse_id: po.warehouse_id,
  };
};

export const seedBackdatedReceivedPoWithLaterSnapshots = async () => {
  const po = await seedOrderedPo({ version: 1, ordered_quantities: [20] });
  const target = periodMonthsBack(2);
  await prisma.rMStock.createMany({ data: [
    { rm_id: po.rm_ids[0]!, location_id: po.warehouse_id, period_month: target, qty: 10, qty_before: 0, updated_by: FIXTURE_ACTOR },
    { rm_id: po.rm_ids[0]!, location_id: po.warehouse_id, period_month: periodMonthsBack(1), qty: 15, qty_before: 10, updated_by: FIXTURE_ACTOR },
    { rm_id: po.rm_ids[0]!, location_id: po.warehouse_id, period_month: currentTestPeriod(), qty: 12, qty_before: 15, updated_by: FIXTURE_ACTOR },
  ] });
  const response = await receiptService.createReceipt(po.po_slug, {
    expected_version: 1,
    idempotency_key: crypto.randomUUID(),
    warehouse_slug: po.warehouse_slug,
    receipt_date: target,
    items: [{ po_item_slug: po.po_item_slugs[0]!, qty: 4 }],
    notes: null,
  }, FIXTURE_ACTOR);
  const item = await prisma.purchaseReceiptItem.findFirstOrThrow({
    where: { receipt: { slug: response.slug } },
  });
  return {
    po_id: po.po_id,
    po_version: response.po_version,
    receipt_slug: response.slug,
    receipt_item_id: item.id,
    receipt_item_slug: item.slug,
    original_movement_id: item.stock_movement_id,
    rm_id: po.rm_ids[0]!,
    warehouse_id: po.warehouse_id,
  };
};
```

- [ ] **Step 2: Run reversal tests and confirm failure**

```bash
rtk test bun test --serial src/test/purchase/receipt/receipt.service.test.ts --test-name-pattern "revers"
```

Expected:

```text
FAIL because reverseReceipt is not exported.
```

- [ ] **Step 3: Implement reversal canonical hashing**

```ts
const hashReversalRequest = (
  receiptSlug: string,
  data: ReverseReceiptInput,
): string => {
  const canonical = {
    action: "REVERSAL" as const,
    receipt_slug: receiptSlug,
    expected_version: Number(data.expected_version),
    idempotency_key: data.idempotency_key,
    receipt_item_slug: data.receipt_item_slug,
    reason: data.reason.trim(),
  };

  return createHash("sha256")
    .update(JSON.stringify(canonical))
    .digest("hex");
};
```

- [ ] **Step 4: Resolve IDs without locks, then acquire the deterministic reversal locks**

Perform one initial unlocked lookup before the transaction only to resolve identifiers needed for lock ordering:

```ts
const reversalTarget = await prisma.purchaseReceiptItem.findFirst({
  where: {
    slug: data.receipt_item_slug,
    receipt: { slug: receiptSlug },
  },
  select: {
    id: true,
    receipt: { select: { po_id: true, warehouse_id: true } },
    po_item: { select: { rm_id: true } },
  },
});

if (!reversalTarget) {
  throw new NotFoundError(
    "Receipt item tidak ditemukan pada receipt tersebut",
    "PURCHASE_RECEIPT_ITEM_NOT_FOUND",
  );
}

const requestHash = hashReversalRequest(receiptSlug, data);
const preTransactionRetry = await resolveExistingReceipt(
  prisma,
  reversalTarget.receipt.po_id,
  data.idempotency_key,
  requestHash,
);
if (preTransactionRetry) return preTransactionRetry;
```

This lookup confers no authority and no lifecycle decision. Acquire locks strictly in this order and re-read/revalidate each value under lock:

```text
1. PurchaseOrder row by reversalTarget.receipt.po_id
2. Warehouse row by reversalTarget.receipt.warehouse_id
3. RawMaterial rows by sorted unique RM IDs
4. RMStock rows by sorted (rm_id, period_month)
5. Original PurchaseReceiptItem row by reversalTarget.id
6. PurchaseDocumentSequence row for current YYYYMM
```

Inside `postReversalTransaction`, acquire the first four lock groups and define every later symbol:

```ts
const poId = reversalTarget.receipt.po_id;
const warehouseId = reversalTarget.receipt.warehouse_id;
const sortedRmIds = [reversalTarget.po_item.rm_id].sort();
const reversalDate = new Date();
const reversalPeriod = currentPeriodMonth();

const [lockedPo] = await tx.$queryRaw<LockedPoRow[]>`
  SELECT id, slug, status, version
  FROM purchase_orders
  WHERE id = ${poId}
  FOR UPDATE
`;
if (!lockedPo) {
  throw new NotFoundError("PO tidak ditemukan", "PURCHASE_PO_NOT_FOUND");
}

const exactRetry = await resolveExistingReceipt(
  tx,
  lockedPo.id,
  data.idempotency_key,
  requestHash,
);
if (exactRetry) return exactRetry;
if (lockedPo.version !== Number(data.expected_version)) {
  throw new ConflictError(
    "Versi PO sudah berubah; muat ulang data",
    "PURCHASE_PO_STALE_VERSION",
  );
}

const [warehouse] = await tx.$queryRaw<Array<{ id: string }>>`
  SELECT id FROM warehouses WHERE id = ${warehouseId} FOR UPDATE
`;
if (!warehouse) {
  throw new NotFoundError(
    "Gudang receipt tidak ditemukan",
    "PURCHASE_RECEIPT_WAREHOUSE_NOT_FOUND",
  );
}

await tx.$queryRaw<Array<{ id: string }>>`
  SELECT id FROM raw_materials
  WHERE id IN (${Prisma.join(sortedRmIds)})
  ORDER BY id
  FOR UPDATE
`;

const lockedStocks = await tx.$queryRaw<LockedStockRow[]>`
  SELECT id, rm_id, period_month, qty, qty_before
  FROM rm_stocks
  WHERE location_id = ${warehouse.id}
    AND rm_id IN (${Prisma.join(sortedRmIds)})
    AND period_month >= ${reversalPeriod}
  ORDER BY rm_id, period_month
  FOR UPDATE
`;

const [priorStock] = await tx.$queryRaw<Array<{ qty: Prisma.Decimal }>>`
  SELECT qty FROM rm_stocks
  WHERE location_id = ${warehouse.id}
    AND rm_id = ${sortedRmIds[0]!}
    AND period_month < ${reversalPeriod}
  ORDER BY period_month DESC
  LIMIT 1
`;
const exactStock = lockedStocks.find(
  (stock) => stock.period_month.getTime() === reversalPeriod.getTime(),
);
const currentBalance = exactStock?.qty ?? priorStock?.qty ?? new Prisma.Decimal(0);
```

After these stock locks, lock and validate the immutable original item:

```ts
const [originalItem] = await tx.$queryRaw<Array<{
  id: string;
  slug: string;
  receipt_id: string;
  po_item_id: string;
  type: "RECEIPT" | "REVERSAL";
  qty: Prisma.Decimal;
  stock_movement_id: number;
  rm_id: string;
  warehouse_id: string;
  po_id: string;
  original_receipt_date: Date;
  original_period_month: Date;
}>>`
  SELECT
    item.id,
    item.slug,
    item.receipt_id,
    item.po_item_id,
    item.type,
    item.qty,
    item.stock_movement_id,
    po_item.rm_id,
    receipt.warehouse_id,
    receipt.po_id,
    receipt.receipt_date AS original_receipt_date,
    movement.period_month AS original_period_month
  FROM purchase_receipt_items AS item
  JOIN purchase_receipts AS receipt ON receipt.id = item.receipt_id
  JOIN purchase_order_items AS po_item ON po_item.id = item.po_item_id
  JOIN stock_movements AS movement ON movement.id = item.stock_movement_id
  WHERE receipt.slug = ${receiptSlug}
    AND item.slug = ${data.receipt_item_slug}
    AND item.id = ${reversalTarget.id}
  FOR UPDATE OF item
`;

if (!originalItem) {
  throw new NotFoundError(
    "Receipt item tidak ditemukan pada receipt tersebut",
    "PURCHASE_RECEIPT_ITEM_NOT_FOUND",
  );
}
if (originalItem.type !== "RECEIPT") {
  throw new ValidationError("Reversal tidak dapat dibalik kembali");
}

const existingReversal = await tx.purchaseReceiptItem.findUnique({
  where: { reversal_of_item_id: originalItem.id },
});
if (existingReversal) {
  throw new ConflictError(
    "Receipt item sudah pernah direversal",
    "PURCHASE_RECEIPT_ALREADY_REVERSED",
  );
}
```

Re-assert under lock with executable comparisons:

```ts
if (
  originalItem.po_id !== poId
  || originalItem.warehouse_id !== warehouse.id
  || originalItem.rm_id !== sortedRmIds[0]
) {
  throw new ConflictError(
    "Target reversal berubah selama proses; coba lagi",
    "PURCHASE_RECEIPT_REVERSAL_TARGET_CHANGED",
  );
}
```

- [ ] **Step 5: Post compensation only in the current active period**

The warehouse, one sorted RM row, and current-period `RMStock` are already locked before the original item in Step 4. Resolve the current balance as of `reversalPeriod` and reject before any write:

```ts
if (currentBalance.lessThan(originalItem.qty)) {
  throw new ValidationError("Reversal membuat stok RM menjadi negatif");
}
```

Apply `-originalItem.qty` only to the current active snapshot. Do not modify the original receipt month's `RMStock`, even when the normal receipt was backdated.

```ts
const reversalBalance = currentBalance.minus(originalItem.qty);
await tx.rMStock.upsert({
  where: { rm_stock_period_unique: {
    rm_id: originalItem.rm_id,
    location_id: warehouse.id,
    period_month: reversalPeriod,
  } },
  create: {
    rm_id: originalItem.rm_id,
    location_id: warehouse.id,
    period_month: reversalPeriod,
    qty: reversalBalance,
    qty_before: currentBalance,
    updated_by: actorEmail,
  },
  update: {
    qty: reversalBalance,
    qty_before: currentBalance,
    updated_by: actorEmail,
  },
});
```

- [ ] **Step 6: Create the linked correction and immutable reversal**

```ts
const reversalPeriodKey = `${reversalPeriod.getUTCFullYear()}${String(
  reversalPeriod.getUTCMonth() + 1,
).padStart(2, "0")}`;
const reversalSequence = await tx.$queryRaw<Array<{ sequence_value: number }>>`
  INSERT INTO purchase_document_sequences (
    document_type, period_key, next_value, updated_at
  ) VALUES ('RECEIPT', ${reversalPeriodKey}, 2, NOW())
  ON CONFLICT (document_type, period_key)
  DO UPDATE SET next_value = purchase_document_sequences.next_value + 1,
                updated_at = NOW()
  WHERE purchase_document_sequences.next_value <= 9999
  RETURNING next_value - 1 AS sequence_value
`;
if (!reversalSequence[0]) {
  throw new ConflictError(
    "Nomor receipt bulanan sudah habis",
    "PURCHASE_DOCUMENT_SEQUENCE_EXHAUSTED",
  );
}
const reversalNumber = `RCV-${reversalPeriodKey}-${String(
  reversalSequence[0].sequence_value,
).padStart(4, "0")}`;
const reversalSlug = `receipt-${crypto.randomUUID()}`;
const reversalItemSlug = `receipt-item-${crypto.randomUUID()}`;

const correctionMovement = await tx.stockMovement.create({
  data: {
    entity_type: "RM",
    entity_id: originalItem.rm_id,
    location_id: originalItem.warehouse_id,
    period_month: reversalPeriod,
    type: "CORRECTION",
    qty: originalItem.qty,
    qty_before: currentBalance,
    qty_after: reversalBalance,
    reason: data.reason.trim(),
    correction_of_id: originalItem.stock_movement_id,
    created_by: actorEmail,
  },
});

const reversalReceipt = await tx.purchaseReceipt.create({
  data: {
    slug: reversalSlug,
    receipt_number: reversalNumber,
    po_id: lockedPo.id,
    warehouse_id: originalItem.warehouse_id,
    type: "REVERSAL",
    receipt_date: reversalDate,
    original_receipt_date: originalItem.original_receipt_date,
    original_period_month: originalItem.original_period_month,
    idempotency_key: data.idempotency_key,
    request_hash: requestHash,
    po_version: Number(data.expected_version) + 1,
    notes: data.reason.trim(),
    created_by: actorEmail,
  },
});

await tx.purchaseReceiptItem.create({
  data: {
    slug: reversalItemSlug,
    receipt_id: reversalReceipt.id,
    po_item_id: originalItem.po_item_id,
    type: "REVERSAL",
    qty: originalItem.qty,
    over_receipt_reason: null,
    reversal_of_item_id: originalItem.id,
    reversal_reason: data.reason.trim(),
    stock_movement_id: correctionMovement.id,
    created_by: actorEmail,
  },
});
```

The sequence statement is intentionally after the original-item lock, making it the final lock in the deterministic reversal order.

- [ ] **Step 7: Recalculate status and guard one version increment**

Reuse the normal receipt status derivation and guarded `updateMany`. Map a `P2002` on `reversal_of_item_id` to:

```ts
throw new ConflictError(
  "Receipt item sudah pernah direversal",
  "PURCHASE_RECEIPT_ALREADY_REVERSED",
);
```

Map a `P2002` on `(po_id, idempotency_key)` by re-reading the persisted receipt: matching `request_hash` returns the original response with persisted `po_version`; a different hash returns `PURCHASE_RECEIPT_IDEMPOTENCY_CONFLICT`.

After the reversal item is inserted, run the same concrete `statusRows` SQL and `derivedStatus` calculation shown in Task 2 Step 9, then finish with:

```ts
const reversalVersionUpdate = await tx.purchaseOrder.updateMany({
  where: { id: lockedPo.id, version: Number(data.expected_version) },
  data: {
    status: derivedStatus,
    version: { increment: 1 },
    updated_by: actorEmail,
  },
});
if (reversalVersionUpdate.count !== 1) {
  throw new ConflictError(
    "Versi PO sudah berubah; muat ulang data",
    "PURCHASE_PO_STALE_VERSION",
  );
}

const persistedReversal = await tx.purchaseReceipt.findUniqueOrThrow({
  where: { id: reversalReceipt.id },
  include: receiptResponseInclude,
});
return mapReceiptResponse(persistedReversal, reversalReceipt.po_version);
```

Export with the unlocked identifier lookup and pre-transaction idempotency check before the transaction:

```ts
export const reverseReceipt = async (
  receiptSlug: string,
  data: ReverseReceiptInput,
  actorEmail: string,
): Promise<ResponsePurchaseReceiptDTO> => {
  const reversalTarget = await prisma.purchaseReceiptItem.findFirst({
    where: {
      slug: data.receipt_item_slug,
      receipt: { slug: receiptSlug },
    },
    select: {
      id: true,
      receipt: { select: { po_id: true, warehouse_id: true } },
      po_item: { select: { rm_id: true } },
    },
  });
  if (!reversalTarget) {
    throw new NotFoundError(
      "Receipt item tidak ditemukan pada receipt tersebut",
      "PURCHASE_RECEIPT_ITEM_NOT_FOUND",
    );
  }
  const requestHash = hashReversalRequest(receiptSlug, data);
  const existing = await resolveExistingReceipt(
    prisma,
    reversalTarget.receipt.po_id,
    data.idempotency_key,
    requestHash,
  );
  if (existing) return existing;

  return prisma.$transaction(
    (tx) => postReversalTransaction(
      tx,
      receiptSlug,
      reversalTarget,
      requestHash,
      data,
      actorEmail,
    ),
    {
      isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
      timeout: 30_000,
    },
  );
};
```

- [ ] **Step 8: Run all receipt service tests**

```bash
rtk test bun test --serial src/test/purchase/receipt/receipt.service.test.ts
rtk tsc --noEmit
```

Expected:

```text
All normal receipt and reversal tests pass.
API TypeScript reports 0 errors.
```

- [ ] **Step 9: Commit reversal behavior**

```bash
rtk git add src/modules/application/purchase/po/receipt/receipt.service.ts src/test/purchase/receipt/receipt.service.test.ts
rtk git commit -m "feat(purchase): reverse receipt stock postings"
```

Expected:

```text
Commit created and pre-commit checks pass.
```

---

### Task 4: Add Receipt Controllers and Routes

**REQUIRED SKILL:** `backend-controller-routes`, `backend-testing`, `backend-type-safety`, `rbac-permissions`

**Files:**
- Create: `apps/api/src/modules/application/purchase/po/receipt/receipt.controller.ts`
- Create: `apps/api/src/modules/application/purchase/po/receipt/receipt.route.ts`
- Modify: `apps/api/src/modules/application/purchase/po/po.route.ts`
- Create: `apps/api/src/test/purchase/receipt/receipt.routes.test.ts`

- [ ] **Step 1: Write failing full-route tests**

Mint real PASETO tokens with fixed test account IDs:

```ts
const receiptCreateToken = await encryptAccess({
  sub: TEST_STAFF_ID,
  role: "staff",
  perms: ["purchase:receipt:create"],
  is_system: false,
  email: "staff@test.local",
});

const receiptReverseToken = await encryptAccess({
  sub: TEST_STAFF_ID,
  role: "staff",
  perms: ["purchase:receipt:reverse"],
  is_system: false,
  email: "staff@test.local",
});

const noPermToken = await encryptAccess({
  sub: TEST_STAFF_ID,
  role: "staff",
  perms: [],
  is_system: false,
  email: "staff@test.local",
});
```

For each endpoint add independent assertions for:

```text
401 without token
403 without the exact action permission
403 receipt:create token on reversal
403 receipt:reverse token on normal receipt
400 malformed request through Zod middleware
400 request containing client is_over_receipt
404 unknown path resource
409 stale version
409 changed payload with reused idempotency key
422 invalid lifecycle/domain rule
201 success
ResponsePurchaseReceiptSchema parses the real serialized response
successful mutation persists a LoggingActivity row
```

Use this shared-contract assertion:

```ts
const response = await app.request(
  `/api/app/purchase/po/${fixture.po_slug}/receipts`,
  {
    method: "POST",
    headers: {
      Authorization: `Bearer ${receiptCreateToken}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      expected_version: fixture.version,
      idempotency_key: crypto.randomUUID(),
      warehouse_slug: fixture.warehouse_slug,
      receipt_date: new Date().toISOString(),
      items: [{
        po_item_slug: fixture.po_item_slugs[0],
        qty: 5,
        over_receipt_reason: null,
      }],
      notes: null,
    }),
  },
);

expect(response.status).toBe(201);
const body = await response.json() as { data: object };
expect(ResponsePurchaseReceiptSchema.safeParse(body.data).success).toBe(true);
expect(body.data).not.toHaveProperty("stock_movement_id");
expect((body.data as { items: object[] }).items[0]).not.toHaveProperty(
  "stock_movement_id",
);
```

- [ ] **Step 2: Run route tests and confirm 404 failures**

Run from `apps/api`:

```bash
rtk test bun test --serial src/test/purchase/receipt/receipt.routes.test.ts
```

Expected:

```text
FAIL: receipt and reversal requests return 404 because routes are not mounted.
```

- [ ] **Step 3: Implement thin controllers**

```ts
import type { Context } from "hono";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { logActivity } from "../../../../../lib/activity-logger.js";
import { getValidated } from "../../../../../lib/validator.js";
import type { RequestUser } from "../../../../../types/index.js";
import type { ParamPurchaseOrderDTO } from "../po.schema.js";
import type {
  ParamPurchaseReceiptDTO,
  RequestPurchaseReceiptDTO,
} from "./receipt.schema.js";
import * as receiptService from "./receipt.service.js";

type CreateReceiptInput = Required<Pick<
  RequestPurchaseReceiptDTO,
  | "expected_version"
  | "idempotency_key"
  | "warehouse_slug"
  | "receipt_date"
  | "items"
>> & Pick<RequestPurchaseReceiptDTO, "notes">;

type ReverseReceiptInput = Required<Pick<
  RequestPurchaseReceiptDTO,
  | "expected_version"
  | "idempotency_key"
  | "receipt_item_slug"
  | "reason"
>>;

// Consumer-derived action inputs stay local to the controller; do not export them.

export const createReceiptHandler = async (c: Context) => {
  const { slug: poSlug } = getValidated<
    Pick<ParamPurchaseOrderDTO, "slug">
  >(c, "param");
  const body = getValidated<CreateReceiptInput>(c, "json");
  const actorEmail = (c.get("user") as RequestUser).email;
  const data = await receiptService.createReceipt(poSlug, body, actorEmail);

  await logActivity(
    c,
    "CREATE",
    `Posted purchase receipt ${data.receipt_number} for PO ${data.po_slug}`,
  );
  return sendSuccess(c, data, 201);
};

export const reverseReceiptHandler = async (c: Context) => {
  const { receipt_slug } = getValidated<
    Pick<ParamPurchaseReceiptDTO, "receipt_slug">
  >(c, "param");
  const body = getValidated<ReverseReceiptInput>(c, "json");
  const actorEmail = (c.get("user") as RequestUser).email;
  const data = await receiptService.reverseReceipt(
    receipt_slug,
    body,
    actorEmail,
  );

  await logActivity(
    c,
    "CREATE",
    `Reversed purchase receipt line as ${data.receipt_number} for PO ${data.po_slug}`,
  );
  return sendSuccess(c, data, 201);
};
```

- [ ] **Step 4: Implement action-derived route validation**

```ts
import { Hono } from "hono";
import { validate } from "../../../../../lib/validator.js";
import { requirePerm } from "../../../../../middleware/permission.js";
import type { RequestUser } from "../../../../../types/index.js";
import { ParamPurchaseOrderSchema } from "../po.schema.js";
import {
  ParamPurchaseReceiptSchema,
  RequestPurchaseReceiptSchema,
} from "./receipt.schema.js";
import {
  createReceiptHandler,
  reverseReceiptHandler,
} from "./receipt.controller.js";

const receiptRoute = new Hono<{ Variables: { user: RequestUser } }>();

const CreateReceiptSchema = RequestPurchaseReceiptSchema.pick({
  expected_version: true,
  idempotency_key: true,
  warehouse_slug: true,
  receipt_date: true,
  items: true,
  notes: true,
}).required({
  expected_version: true,
  idempotency_key: true,
  warehouse_slug: true,
  receipt_date: true,
  items: true,
}).strict().superRefine((value, ctx) => {
  const seen = new Set<string>();
  value.items.forEach((item, index) => {
    if (seen.has(item.po_item_slug)) {
      ctx.addIssue({
        code: "custom",
        path: ["items", index, "po_item_slug"],
        message: "PO item tidak boleh duplikat",
      });
    }
    seen.add(item.po_item_slug);
  });
});

const ReverseReceiptSchema = RequestPurchaseReceiptSchema.pick({
  expected_version: true,
  idempotency_key: true,
  receipt_item_slug: true,
  reason: true,
}).required({
  expected_version: true,
  idempotency_key: true,
  receipt_item_slug: true,
  reason: true,
}).strict();

receiptRoute.post(
  "/:slug/receipts",
  requirePerm("purchase:receipt:create"),
  validate(
    "param",
    ParamPurchaseOrderSchema.pick({ slug: true }).required({ slug: true }),
    400,
  ),
  validate("json", CreateReceiptSchema, 400),
  createReceiptHandler,
);

receiptRoute.post(
  "/receipts/:receipt_slug/reverse",
  requirePerm("purchase:receipt:reverse"),
  validate(
    "param",
    ParamPurchaseReceiptSchema.pick({ receipt_slug: true }).required({
      receipt_slug: true,
    }),
    400,
  ),
  validate("json", ReverseReceiptSchema, 400),
  reverseReceiptHandler,
);

export default receiptRoute;
```

Each action `.pick()` appends an explicit `.required({...})` and `.strict()`. The create action explicitly reattaches the canonical duplicate-item refinement after `.pick().required().strict()`; field-level quantity/date/reason refinements remain inside the picked child schemas. Strict action schemas reject `is_over_receipt` and every other unknown client field with 400. The client sends only `qty` and optional `over_receipt_reason`; the service determines whether that reason is required after reading the current remainder. Boundary parse failures return 400 through `validate(..., 400)`; lifecycle and business-rule failures from the service return 422. The route does not export derived DTO names.

- [ ] **Step 5: Mount receipt routes before PO dynamic routes**

At the top of `po.route.ts` imports:

```ts
import receiptRoute from "./receipt/receipt.route.js";
```

Before every `/:slug` registration:

```ts
poRoute.route("/", receiptRoute);
```

Effective paths must be exactly:

```text
POST /api/app/purchase/po/:slug/receipts
POST /api/app/purchase/po/receipts/:receipt_slug/reverse
```

- [ ] **Step 6: Run route, service, architecture, and type checks**

```bash
rtk test bun test --serial src/test/purchase/receipt/receipt.routes.test.ts
rtk test bun test --serial src/test/purchase/receipt/receipt.service.test.ts
rtk bun run check:arch
rtk tsc --noEmit
```

Expected:

```text
All receipt route tests pass.
All receipt service tests pass.
Architecture tests pass.
API TypeScript reports 0 errors.
```

- [ ] **Step 7: Commit HTTP integration**

```bash
rtk git add src/modules/application/purchase/po/receipt/receipt.controller.ts src/modules/application/purchase/po/receipt/receipt.route.ts src/modules/application/purchase/po/po.route.ts src/test/purchase/receipt/receipt.routes.test.ts
rtk git commit -m "feat(purchase): expose receipt endpoints"
```

Expected:

```text
Commit created and pre-commit checks pass.
```

---

### Task 5: Verify Idempotency, Snapshot Propagation, and Concurrency

**REQUIRED SKILL:** `backend-testing`, `verification-before-completion`

**Files:**
- Verify: `apps/api/src/test/purchase/receipt/receipt.service.test.ts`
- Verify: `apps/api/src/modules/application/purchase/po/receipt/receipt.service.ts`

- [ ] **Step 1: Verify exact-idempotency coverage exists**

Confirm Task 2 contains and Task 3 contains these exact named tests:

```text
returns persisted po_version on exact retry after later PO mutation
rejects same receipt key with changed canonical payload
rejects same receipt key with changed expected_version
persists one effect for concurrent identical receipt retries
persists one effect for concurrent same-key different receipt payloads
returns one persisted reversal for concurrent identical reversal retries
rejects same reversal key with changed reason
rejects concurrent second reversal of one item
```

The first test compares `snapshotPostingState` before/after retry; the receipt/reversal retry tests assert exact persisted header/item/movement counts.

- [ ] **Step 2: Verify the backdated propagation coverage exists**

Confirm these exact named tests exist:

```text
propagates a backdated receipt through every later stock snapshot
keeps historical snapshots and posts reversal in current period
```

The Task 2 test asserts `[14,19,16]` and target-period IN movement `10 -> 14`; the Task 3 test asserts `[14,19,12]` and current-period CORRECTION.

- [ ] **Step 3: Verify concurrent first-stock coverage exists**

Confirm Task 2 contains `serializes concurrent first stock rows without losing either delta`, asserting final stock `10`, exactly two movements, and movement 1 `qty_after` equals movement 2 `qty_before`.

- [ ] **Step 4: Verify same-key and reversal race coverage exists**

Confirm Task 2/3 named tests assert:

```text
persists one effect for concurrent identical receipt retries -> receipt/item/movement counts are each 1
persists one effect for concurrent same-key different receipt payloads -> one fulfilled, one rejected, receipt/movement counts each 1
returns one persisted reversal for concurrent identical reversal retries -> reversal/movement counts are each 1
rejects same reversal key with changed reason -> 409 idempotency conflict
rejects concurrent second reversal of one item -> one fulfilled, one rejected, reversal item count 1
```

- [ ] **Step 5: Run the focused verification suite**

```bash
rtk test bun test --serial src/test/purchase/receipt/receipt.service.test.ts --test-name-pattern "persisted po_version|changed canonical|changed expected_version|backdated receipt|historical snapshots|concurrent first stock|concurrent identical|same-key different|changed reason|concurrent second reversal"
```

Expected:

```text
All idempotency, backdated snapshot, and concurrency tests pass without edits.
```

- [ ] **Step 6: Run the race suite three times**

```bash
rtk test bun test --serial src/test/purchase/receipt/receipt.service.test.ts
rtk test bun test --serial src/test/purchase/receipt/receipt.service.test.ts
rtk test bun test --serial src/test/purchase/receipt/receipt.service.test.ts
```

Expected on all runs:

```text
All receipt service tests pass.
No deadlock, timeout, lost update, duplicate reversal, or intermittent unique error occurs.
```

- [ ] **Step 7: Run service and route suites together**

```bash
rtk test bun test --serial src/test/purchase/receipt/receipt.service.test.ts src/test/purchase/receipt/receipt.routes.test.ts
rtk tsc --noEmit
```

Expected:

```text
All Purchase receipt tests pass.
API TypeScript reports 0 errors.
```

- [ ] **Step 8: Confirm verification-only no-op**

```bash
rtk git status --short -- src/modules/application/purchase/po/receipt/receipt.service.ts src/test/purchase/receipt/receipt.service.test.ts
```

Expected:

```text
Task 5 creates no file changes and no commit.
If any verification fails, stop execution and create a new exact finding-specific task with the appropriate layer skill before editing.
```

---

### Task 6: Run the Backend Security Gate

**REQUIRED SKILL:** `backend-security-review`, `rbac-permissions`, `backend-type-safety`

**REVIEW SKILL:** `backend-security-review`

**Files:**
- Review: `apps/api/src/modules/application/purchase/po/receipt/receipt.service.ts`
- Review: `apps/api/src/modules/application/purchase/po/receipt/receipt.controller.ts`
- Review: `apps/api/src/modules/application/purchase/po/receipt/receipt.route.ts`
- Review: `apps/api/src/test/purchase/receipt/receipt.routes.test.ts`

This task is review-only. Do not edit or commit. Record each finding with severity, exact file/line, violated invariant, and exact regression test. Before any later edit, create a new exact finding-specific task under the correct layer skill: `backend-service` for service/transaction findings, `backend-controller-routes` plus `rbac-permissions` for HTTP/auth findings, `backend-testing` for test-only findings, or `module-documentation` for docs/Postman findings.

- [ ] **Step 1: Verify per-route authorization and validation**

Required matrix:

| Method and path | Permission | Param schema | JSON schema |
|---|---|---|---|
| `POST /purchase/po/:slug/receipts` | `purchase:receipt:create` | `ParamPurchaseOrderSchema.pick({ slug: true }).required({ slug: true })` | canonical create pick plus explicit required fields |
| `POST /purchase/po/receipts/:receipt_slug/reverse` | `purchase:receipt:reverse` | `ParamPurchaseReceiptSchema.pick({ receipt_slug: true }).required({ receipt_slug: true })` | canonical reversal pick plus explicit required fields |

- [ ] **Step 2: Verify independent auth coverage**

Run from `apps/api`:

```bash
rtk test bun test --serial src/test/purchase/receipt/receipt.routes.test.ts --test-name-pattern "401|403|permission"
```

Expected:

```text
Both endpoints reject unauthenticated requests with 401.
Both endpoints reject is_system=false tokens missing their exact action permission with 403.
Create-only permission does not authorize reversal, and reverse-only permission does not authorize creation.
```

- [ ] **Step 3: Scan SQL, input, and type safety**

```bash
rtk grep "\\$queryRawUnsafe|\\$executeRawUnsafe|c.req.json|c.req.param|as any|Record<string, any>|as unknown as" src/modules/application/purchase/po/receipt
```

Expected:

```text
No matches.
```

- [ ] **Step 4: Verify response exposure**

Real route responses must not expose:

```text
internal PO UUID
internal receipt UUID
warehouse UUID
RM UUID
request_hash
idempotency_key
stock_movement_id
raw Prisma Json
database exception text
```

Run:

```bash
rtk test bun test --serial src/test/purchase/receipt/receipt.routes.test.ts --test-name-pattern "schema|response|201"
```

Expected:

```text
Every successful real response passes ResponsePurchaseReceiptSchema.
Forbidden internal fields, including `stock_movement_id`, are absent.
```

- [ ] **Step 5: Verify permission grant policy**

```bash
rtk grep "purchase:receipt:create|purchase:receipt:reverse" prisma/migrations prisma/seed.ts
```

Expected:

```text
No migration appends receipt permissions to non-system positions.
System seed enumeration may receive the keys through getAllPermissionKeys().
```

- [ ] **Step 6: Run security-relevant conflict tests and gates**

```bash
rtk test bun test --serial src/test/purchase/receipt/receipt.service.test.ts --test-name-pattern "idempot|stale|negative|revers|concurrent"
rtk bun run check:conventions
rtk bun run check:arch
rtk tsc --noEmit
```

Expected:

```text
Conflict and stock-safety tests pass.
Convention checks pass.
Architecture checks pass.
API TypeScript reports 0 errors.
```

- [ ] **Step 7: Record exact findings and require a new layer-specific task**

For each finding, record exactly this structure in the execution session:

```text
severity: critical | high | medium | low
source: backend-security-review
file: exact repository-relative path
line: exact line number
invariant: exact violated rule from Global Constraints or Error Contract
regression_test_file: src/test/purchase/receipt/receipt.service.test.ts | src/test/purchase/receipt/receipt.routes.test.ts
regression_test_name: exact bun:test name
expected_red: exact failing status/code/persisted assertion
required_follow_up_skill: backend-service | backend-controller-routes | backend-testing | module-documentation
minimum_fix_file: exact receipt source or documentation path
```

Expected:

```text
No file changes and no commit are created by Task 6.
Each finding requires a newly written exact finding-specific task with its declared layer skill before any edit.
```

---

### Task 7: Update Purchase Documentation and Postman

**REQUIRED SKILL:** `module-documentation`

**Files:**
- Modify: `apps/api/docs/DATABASE.md`
- Modify: `apps/api/docs/application/purchase/po/README.md`
- Modify: `apps/api/docs/application/purchase/po/frontend-integration.md`
- Modify: `apps/api/docs/postman/erp-flamboyan.postman_collection.json`

- [ ] **Step 1: Add the committed receipt relations to the ERD**

Add this exact relation set to `DATABASE.md`:

```mermaid
erDiagram
    PurchaseOrder ||--o{ PurchaseReceipt : receives
    Warehouse ||--o{ PurchaseReceipt : receives_at
    PurchaseReceipt ||--|{ PurchaseReceiptItem : contains
    PurchaseOrderItem ||--o{ PurchaseReceiptItem : received_for
    PurchaseReceiptItem o|--o| PurchaseReceiptItem : reversed_by
    PurchaseReceiptItem ||--|| StockMovement : posts
    StockMovement o|--o{ StockMovement : corrected_by
    RawMaterial ||--o{ RMStock : balances
```

Document these integrity constraints:

```text
unique (PurchaseReceipt.po_id, PurchaseReceipt.idempotency_key)
unique PurchaseReceiptItem.reversal_of_item_id
unique PurchaseReceiptItem.stock_movement_id
PurchaseReceipt.request_hash is server-internal and never serialized
PurchaseReceipt.po_version persists the version produced by that receipt/reversal for exact retries
```

- [ ] **Step 2: Update the backend scope README**

Document exact endpoints and behavior:

```text
POST /api/app/purchase/po/:slug/receipts -> 201
permission: purchase:receipt:create
stock period: receipt month
date window: current month through six months back
backdated delta: target and every later RMStock snapshot

POST /api/app/purchase/po/receipts/:receipt_slug/reverse -> 201
permission: purchase:receipt:reverse
scope: exactly one normal receipt item, full quantity
stock period: current active month
historical original snapshot: unchanged
negative result: 422
double reversal: 409

exact retry: original 201 response data, no additional writes
same key with changed canonical payload: 409
public response excludes stock_movement_id
exact retry returns persisted receipt.po_version
```

Cross-reference `CONVENTIONS.md`, `ERROR_HANDLING.md`, and `AUTH.md` rather than duplicating global rules.

- [ ] **Step 3: Update frontend integration documentation**

Include the canonical import:

```ts
import {
  RequestPurchaseReceiptSchema,
  ResponsePurchaseReceiptSchema,
  type RequestPurchaseReceiptDTO,
  type ResponsePurchaseReceiptDTO,
} from "@erp/shared/purchase/receipt/receipt.schema";
```

Document mutation invalidation:

```text
purchase-po
purchase-receipt
forecast-rm
inventory-rm-stock
```

Document retry semantics exactly:

```text
A network retry reuses the original idempotency_key, expected_version,
and canonical payload. Changing expected_version under the same key is a
different payload and receives 409.
```

- [ ] **Step 4: Upsert Postman collection variables**

Add these variables only when their keys are absent:

```json
{ "key": "purchase_po_slug", "value": "", "type": "string" }
```

```json
{ "key": "purchase_receipt_slug", "value": "", "type": "string" }
```

```json
{ "key": "purchase_receipt_item_slug", "value": "", "type": "string" }
```

```json
{ "key": "warehouse_slug", "value": "", "type": "string" }
```

Preserve every unrelated root variable and folder.

- [ ] **Step 5: Add the Post Receipt request under Purchase / PO**

```http
POST {{base_url}}/api/app/purchase/po/{{purchase_po_slug}}/receipts
Authorization: Bearer {{access_token}}
Content-Type: application/json
```

Body:

```json
{
  "expected_version": 1,
  "idempotency_key": "8c487291-01e1-4f4b-85e0-c714f714d737",
  "warehouse_slug": "{{warehouse_slug}}",
  "receipt_date": "2026-08-11T00:00:00.000Z",
  "items": [
    {
      "po_item_slug": "po-item-rm-a",
      "qty": 10,
      "over_receipt_reason": null
    }
  ],
  "notes": "Surat jalan SJ-104"
}
```

Tests script:

```js
const body = pm.response.json();
pm.test("status is 201", () => pm.response.to.have.status(201));
if (pm.response.code === 201 && body?.data) {
  pm.collectionVariables.set("purchase_receipt_slug", body.data.slug);
  pm.collectionVariables.set(
    "purchase_receipt_item_slug",
    body.data.items[0].slug,
  );
}
```

- [ ] **Step 6: Add the Reverse Receipt Line request**

```http
POST {{base_url}}/api/app/purchase/po/receipts/{{purchase_receipt_slug}}/reverse
Authorization: Bearer {{access_token}}
Content-Type: application/json
```

Body:

```json
{
  "expected_version": 2,
  "idempotency_key": "01d06aab-bec6-4964-b021-b81867bc1594",
  "receipt_item_slug": "{{purchase_receipt_item_slug}}",
  "reason": "Penerimaan tercatat dua kali"
}
```

Tests script:

```js
pm.test("status is 201", () => pm.response.to.have.status(201));
const body = pm.response.json();
pm.test("response is a reversal", () => {
  pm.expect(body.data.type).to.eql("REVERSAL");
  pm.expect(body.data.items).to.have.length(1);
});
```

- [ ] **Step 7: Validate documentation and Postman JSON**

Run from `apps/api`:

```bash
rtk bun run postman:validate
rtk bun -e "JSON.parse(await Bun.file('docs/postman/erp-flamboyan.postman_collection.json').text()); console.log('valid')"
```

Expected:

```text
Postman collection validation passes.
valid
```

- [ ] **Step 8: Commit documentation**

```bash
rtk git add docs/DATABASE.md docs/application/purchase/po/README.md docs/application/purchase/po/frontend-integration.md docs/postman/erp-flamboyan.postman_collection.json
rtk git commit -m "docs(purchase): document receipt posting"
```

Expected:

```text
Commit created and pre-commit checks pass.
```

---

### Task 8: Final Backend Review and Verification

**REQUIRED SKILL:** `backend-code-review`, `requesting-code-review`, `verification-before-completion`

**REVIEW SKILL:** `backend-code-review`, `requesting-code-review`

**Files:**
- Review: `apps/api/src/modules/application/purchase/po/receipt/receipt.schema.ts`
- Review: `apps/api/src/modules/application/purchase/po/receipt/receipt.service.ts`
- Review: `apps/api/src/modules/application/purchase/po/receipt/receipt.controller.ts`
- Review: `apps/api/src/modules/application/purchase/po/receipt/receipt.route.ts`
- Review: `apps/api/src/modules/application/purchase/po/po.route.ts`
- Review: `apps/api/src/test/purchase/receipt/receipt.fixtures.ts`
- Review: `apps/api/src/test/purchase/receipt/receipt.fixtures.test.ts`
- Review: `apps/api/src/test/purchase/receipt/receipt.service.test.ts`
- Review: `apps/api/src/test/purchase/receipt/receipt.routes.test.ts`
- Review: `apps/api/docs/DATABASE.md`
- Review: `apps/api/docs/application/purchase/po/README.md`
- Review: `apps/api/docs/application/purchase/po/frontend-integration.md`
- Review: `apps/api/docs/postman/erp-flamboyan.postman_collection.json`

This task is review-only. Do not edit or commit. Any concrete finding uses the exact Task 6 structure and requires a newly written finding-specific task with the appropriate layer skill before any later edit.

- [ ] **Step 1: Run shared Purchase contract tests**

Run from repository root:

```bash
rtk test bun test packages/shared/src/purchase
rtk tsc --noEmit
```

Expected:

```text
All shared Purchase tests pass.
Repository TypeScript reports 0 errors.
```

- [ ] **Step 2: Validate committed Prisma state**

Run from `apps/api`:

```bash
rtk bunx prisma validate
rtk bunx prisma migrate status
```

Expected:

```text
Prisma schema is valid.
Database schema is up to date.
```

- [ ] **Step 3: Run focused real-DB receipt tests**

```bash
rtk test bun test --serial src/test/purchase/receipt/receipt.service.test.ts src/test/purchase/receipt/receipt.routes.test.ts
```

Expected:

```text
All receipt service and route tests pass with no skipped receipt/reversal test.
```

- [ ] **Step 4: Run architecture, conventions, and API gate**

```bash
rtk bun run check:conventions
rtk bun run check:arch
rtk tsc --noEmit
rtk bun run gate
```

Expected:

```text
Convention checks pass.
Architecture checks pass.
API TypeScript reports 0 errors.
API gate passes.
```

- [ ] **Step 5: Validate Postman**

```bash
rtk bun run postman:validate
```

Expected:

```text
Postman collection validation passes.
```

- [ ] **Step 6: Inspect the complete Plan 2 diff and commits**

Run from repository root:

```bash
rtk git status --short
rtk git diff
rtk git log --oneline -10
```

Expected:

```text
Only intended Plan 2 implementation, test, route, and documentation paths appear.
No shared contract, RBAC registry, Prisma schema, migration, secret, environment file, frontend implementation, or unrelated formatting is included.
```

- [ ] **Step 7: Complete the behavioral review checklist**

Verify from tests and persisted assertions:

```text
Normal receipt:
  immutable header and items
  one linked IN movement per item
  receipt-month target snapshot updated
  every later existing snapshot receives the same delta
  derived PO status recalculated
  PO version incremented once

Reversal:
  immutable REVERSAL header and exactly one item
  full original item quantity
  one linked CORRECTION movement
  correction_of_id references original IN movement
  only current active-period stock is decremented
  original historical stock snapshot is unchanged
  PO status may reopen
  PO version incremented once

Idempotency:
  exact retry returns original response
  exact retry creates no writes
  changed canonical payload returns 409
  concurrent same-key request creates one stock effect

Concurrency:
  warehouse lock protects absent stock rows
  RM IDs and stock rows use deterministic ordering
  stale version returns 409
  reversal uniqueness is database-enforced

Security:
  explicit permission and validation per route
  independent create/reverse permissions
  non-system missing-permission tokens receive 403
  no automatic non-system role grant
```

- [ ] **Step 8: Record exact final-review findings without editing**

Record every finding with the Task 6 finding structure. For documentation-only findings, use:

```text
regression_test_file: apps/api/docs/postman/erp-flamboyan.postman_collection.json
regression_test_name: postman:validate
expected_red: exact missing/mismatched endpoint, field, or JSON validation result
minimum_fix_file: exact documentation/Postman path
required_follow_up_skill: module-documentation
```

Expected:

```text
No file changes and no commit are created by Task 8.
Each finding requires a new exact finding-specific task with `backend-service`, `backend-controller-routes`, `backend-testing`, or `module-documentation` before any edit.
```

## SOP Compliance

| Rule (ID) | Applies? | Plan 2 compliance |
|---|---|---|
| Schema in `@erp/shared` only, BE re-exports (R005 / CS1) | Yes | Plan 1 owns the committed canonical receipt schema; Task 1 adds only the one-line backend re-export |
| Schema four-pair plus Iron Law (R005) | Yes | Routes derive strict create/reversal validators with `.pick().required().strict()`, explicitly reattach duplicate-item refinement, and introduce no derived DTO export |
| Mutation handler `logActivity` (R002) | Yes | Both 201 handlers log after service success; route tests assert persisted activity |
| Two or more mutations use `$transaction` (R003) | Yes | Header, items, sequence, movement, stock snapshots, status, and version share one transaction |
| Single mutation try/catch (R007) | N/A | Receipt and reversal are multi-table operations |
| `sendSuccess`, not raw `c.json` (R004) | Yes | Both controllers return `sendSuccess(c, data, 201)` |
| Route default export (R006) | Yes | `receipt.route.ts` default-exports its Hono instance |
| DB isolation, only service touches Prisma (D1) | Yes | Only `receipt.service.ts` imports Prisma in the receipt feature; tests import Prisma only for real-DB assertions |
| Layer direction/naming/cycles (L1-L3, N1/N2, B1, C1, C2, S1) | Yes | Nested leaf-prefix files follow route -> controller -> service -> schema, with no repository or cross-feature service import |
| Index design | Yes | Plan 1 supplies PO-scoped idempotency, receipt date, item, reversal, and movement-link indexes/uniques verified in Task 0 |
| Raw SQL safety | Yes | Locks and batch writes use tagged templates, `Prisma.join`, static identifiers, and concrete row types |
| HTTP status codes | Yes | 201 receipt/reversal; explicit 400, 404, 409, and 422 domain mappings |
| Type safety (R001/R008) | Yes | No `any`, double cast, bare `Function`, or exported lazy `unknown`; raw rows and exported returns are concrete |
| Real service and route tests | Yes | Tasks 1-4 implement real PostgreSQL/full `app.request()` tests; Task 5 verifies them without editing |
| Import pipeline | N/A | Purchase receipt V1 has no file import |
| Export CSV | N/A | Purchase receipt V1 has no export endpoint |
| Security review | Yes | Task 6 is review-only; each finding requires a newly written exact task under its appropriate layer skill before edits |
| Documentation/Postman | Yes | Task 7 updates ERD, scope docs, frontend integration, and the single Postman collection |
| Active correction window | Yes | Normal receipt accepts current through six months back; reversal always posts in the current active month |
| Atomic RM stock posting | Yes | Stable locks, later-snapshot propagation, movement linkage, status, and version writes share one bounded transaction |
| Idempotency/version ordering | Yes | Persisted idempotency is resolved before version validation; exact retries do not increment version or stock |

## Deliberate Simplification

No generic Inventory stock-posting abstraction is introduced. The receipt service owns the minimum transaction-local RM posting logic; extract a shared stock ledger only when a second external document type requires identical atomic posting and snapshot propagation.
