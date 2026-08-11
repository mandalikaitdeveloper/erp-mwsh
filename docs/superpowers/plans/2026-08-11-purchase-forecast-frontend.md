# Purchase/Forecast Frontend and Open PO Integration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `subagent-driven-development` (recommended) or `executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver the Purchase PO frontend and connect authoritative Purchase Open PO balances and drill-down data to Forecast RM.

**Architecture:** The committed `@erp/shared` Purchase and Forecast Work Order contract is the frontend fork point. Plan 1 owns `GET /forecast/rm/workorders`, PO persistence, and the PO lifecycle; Plan 2 owns receipt/reversal persistence and endpoints; Plan 3 owns `GET /purchase/po/open/by-rm/:rm_slug`, the batched Forecast RM Open PO aggregate, and all Purchase/Forecast frontend integration. The frontend track starts immediately after the shared contract commit and never waits for migration, Prisma generation, or backend completion; the Plan 3 backend track starts only after Plan 1 PO persistence and Plan 2 receipt persistence are committed.

**Tech Stack:** Bun, Hono, Prisma 7, PostgreSQL, Zod 4 in `@erp/shared`, TanStack Start, TanStack Router, TanStack Query 5, React 19, React Hook Form, shadcn/Radix UI, Vitest, React Testing Library, and jsdom.

**Approved design:** `docs/superpowers/specs/2026-08-11-purchase-po-open-design.md`

**Branch:** `feature/purchase-po-open`

---

## Fixed Dependencies and Ownership

- Plan 1 has committed the canonical shared contract, `GET /forecast/rm/workorders`, PO persistence, PO draft/list/detail/order/amend/cancel lifecycle, Purchase RBAC keys, Prisma models, and Purchase route registration.
- Plan 2 has committed receipt and receipt-reversal persistence, services, and endpoints.
- Plan 3 does not recreate Plan 1 or Plan 2 functionality.
- Plan 3 backend owns `GET /purchase/po/open/by-rm/:rm_slug` and the Forecast RM page-level Open PO aggregate, and starts only when both persistence prerequisites above are committed.
- Plan 3 frontend consumes all Plan 1 and Plan 2 endpoints through the committed shared schemas.
- The frontend track begins immediately from the committed shared contract. It must not wait for a migration, `prisma generate`, backend tests, backend routes, or a live API.
- Frontend tests use shared-schema-valid fixtures until Task 15 runs real serialized response gates.

```text
Committed @erp/shared Purchase + Forecast Work Order contract
|
+-- Frontend track, starts immediately and in parallel
|   +-- Task 3: services
|   +-- Task 4: query options/hooks
|   +-- Task 5: routes/RBAC/sidebar
|   +-- Task 6: responsive PO list
|   +-- Task 7: create/edit editor
|   +-- Task 8: detail/order/amend/cancel
|   +-- Task 9: receipt/reversal
|   +-- Task 10: Forecast drill-down
|   +-- Task 11: responsive/accessibility verification
|   +-- Task 12: frontend security/review gate
|
+-- Plan 1 PO persistence + Plan 2 receipt persistence committed
|   +-- Backend track starts
|       +-- Task 1: Open-by-RM endpoint
|       +-- Task 2: batched Forecast Open PO aggregate and mapper
|       +-- Task 13: backend security/review gate
|
+-- Task 14: documentation/Postman
+-- Task 15: real-response and monorepo integration gate
```

Task numbers describe review order, not a global sequential dependency. Tasks 3-12 may begin from the shared contract while Tasks 1-2 remain blocked on committed Plan 1 and Plan 2 persistence.

## Global Constraints

- Every command in this plan is prefixed with `rtk`.
- Use Bun only: `rtk bun` and `rtk bun run`; frontend tests run through the verified `apps/web/package.json` `test` script as `rtk bun run --cwd apps/web test -- <test paths>`. Never npm, pnpm, yarn, or node.
- Boundary casing remains `snake_case`; date-only values are ISO strings normalized by the server.
- Shared schemas are imported directly from `@erp/shared`; no BE or FE wire-schema mirror is permitted.
- Open-by-RM consumers use the exact Plan 1 symbols `ResponsePurchaseOrderOpenByRmSchema` and `ResponsePurchaseOrderOpenByRmDTO`.
- Work Order consumers use the exact Plan 1 symbols `ForecastRmWorkOrderQueryDTO`, `ResponseForecastRmWorkOrderListItemSchema`, and `ResponseForecastRmWorkOrderListItemDTO`.
- PO quantities use the committed names `ordered_qty`, `net_received_qty`, `cancelled_qty`, and `open_qty`; form quantities use `ordered_qty`, `manual_qty`, and `allocated_qty`.
- Receipt history/reversal renders only committed public receipt fields: item `slug`, `po_item_slug`, RM snapshot, `type`, `qty`, `over_receipt_reason`, `reversal_reason`, `reversal_of_item_slug`, `reversed_by_item_slug`, `is_reversible`, `created_by`, and `created_at`. `stock_movement_id` is persistence-internal and never consumed by FE.
- Only service/read-helper code touches Prisma. Controllers and routes remain thin.
- No cross-feature service import. Forecast UI may import `po.queries.ts`; Purchase UI may import Forecast/Supplier/RM/Warehouse query options.
- No Prisma call inside an RM, Work Order, PO-line, or candidate loop.
- Raw SQL uses `Prisma.sql`, typed rows, and parameterized values; `$queryRawUnsafe` is forbidden.
- Every Purchase/receipt lifecycle mutation invalidates both `purchase-po` and `forecast-rm` query namespaces.
- Backend owns status, totals, Open PO, Work Order coverage, stock effects, and recommendation formulas.
- New frontend components stay under 400 lines; split by the responsibilities in the file map before crossing that ceiling.
- Screen UI uses semantic palette tokens only and remains full-width, mobile-first, and light-only.
- No import/export/PDF/print/Purchase matrix/new selector endpoint is added in Plan 3.

## File Responsibility Map

### Backend

| File | Responsibility |
|---|---|
| `apps/api/src/modules/application/purchase/po/po.service.ts` | Add authoritative Open-by-RM aggregate and source-line mapping. |
| `apps/api/src/modules/application/purchase/po/po.controller.ts` | Add thin Open-by-RM handler. |
| `apps/api/src/modules/application/purchase/po/po.route.ts` | Register static Open-by-RM route before generic `/:slug`. |
| `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.db.shared.ts` | Expose typed raw-query capability to the Forecast read path. |
| `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts` | Fetch one Open PO aggregate for all RM IDs on a page and one for detail. |
| `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.mapper.utils.ts` | Accept `openPoQuantity` and derive available stock/recommendation without DB access. |
| `apps/api/src/test/purchase/po/po.open.service.test.ts` | Test status filtering, receipt/reversal netting, all-period aggregate, and breakdown. |
| `apps/api/src/test/purchase/po/po.routes.test.ts` | Test Open-by-RM validation, route order, RBAC, status, and shared response parsing. |
| `apps/api/src/test/purchase/receipt/receipt.routes.test.ts` | Plan 2 real serialized receipt/reversal response gate consumed by Plan 3 FE. |
| `apps/api/src/test/forecast/rm/rm-forecast.mapper.test.ts` | Test zero/non-zero mapper formulas. |
| `apps/api/src/test/forecast/rm/rm-forecast.read.shared.test.ts` | Test batched list/detail Open PO integration and query count. |
| `apps/api/src/test/forecast/rm/rm-forecast.routes.test.ts` | Test real serialized Forecast response parsing with non-zero Open PO. |

### Frontend Data and Routes

| File | Responsibility |
|---|---|
| `apps/web/src/features/purchase/po/po.service.ts` | PO list/detail/draft/lifecycle/Open-by-RM transport and shared response parsing. |
| `apps/web/src/features/purchase/po/po.queries.ts` | Single-source PO list/detail/Open-by-RM query options. |
| `apps/web/src/features/purchase/po/use.po.ts` | PO reads, mutations, lifecycle actions, URL table state, and dual invalidation. |
| `apps/web/src/features/purchase/po/receipt/receipt.service.ts` | Receipt/reversal transport and response parsing. |
| `apps/web/src/features/purchase/po/receipt/use.receipt.ts` | Receipt/reversal actions and dual invalidation. |
| `apps/web/src/features/forecast/rm/rm.service.ts` | Consume Plan 1 Work Order list endpoint. |
| `apps/web/src/features/forecast/rm/rm.queries.ts` | Add Work Order query option while preserving existing keys. |
| `apps/web/src/features/forecast/rm/use.rm.ts` | Add Work Order read hook; retain existing mutations. |
| `apps/web/src/app/(application)/purchase/po/index.tsx` | Guarded list route and loader prefetch. |
| `apps/web/src/app/(application)/purchase/po/create.tsx` | Guarded create route. |
| `apps/web/src/app/(application)/purchase/po/$slug/index.tsx` | Guarded detail route and loader prefetch. |
| `apps/web/src/app/(application)/purchase/po/$slug/edit.tsx` | Guarded draft edit route and loader prefetch. |
| `apps/web/src/components/layout/sidebar.config.ts` | Permission-filtered Purchase navigation. |
| `apps/web/src/routeTree.gen.ts` | Generated TanStack route tree; never edit manually. |

### Frontend UI

| File | Responsibility |
|---|---|
| `apps/web/src/features/purchase/po/components/index.tsx` | PO list composition and explicit loading/error/empty/data states. |
| `apps/web/src/features/purchase/po/components/po-list-table.tsx` | Desktop PO table. |
| `apps/web/src/features/purchase/po/components/po-list-card.tsx` | Mobile PO cards and overflow actions. |
| `apps/web/src/features/purchase/po/components/po-filters.tsx` | Search, supplier, status, Bulan PO, and Open-only filters. |
| `apps/web/src/features/purchase/po/components/po-status-badge.tsx` | Semantic PO status rendering. |
| `apps/web/src/features/purchase/po/components/form/po.form.schema.ts` | UI-only refinement of the shared PO request schema. |
| `apps/web/src/features/purchase/po/components/form/po-editor.tsx` | Shared create/edit form orchestration. |
| `apps/web/src/features/purchase/po/components/form/source-choice.tsx` | Forecast Work Order versus Manual mode. |
| `apps/web/src/features/purchase/po/components/form/work-order-picker.tsx` | Plan 1 Work Order list and coverage selection. |
| `apps/web/src/features/purchase/po/components/form/po-line-editor.tsx` | One-supplier/currency line editor and override controls. |
| `apps/web/src/features/purchase/po/components/po-detail.tsx` | Detail page composition and contextual actions. |
| `apps/web/src/features/purchase/po/components/po-lines-table.tsx` | Ordered/received/cancelled/open balances and allocations. |
| `apps/web/src/features/purchase/po/components/po-timeline.tsx` | Typed audit timeline rendering. |
| `apps/web/src/features/purchase/po/components/actions/order-dialog.tsx` | Publish action. |
| `apps/web/src/features/purchase/po/components/actions/amend-dialog.tsx` | Audited amendment. |
| `apps/web/src/features/purchase/po/components/actions/cancel-dialog.tsx` | Explicit allocation/manual cancellation deltas. |
| `apps/web/src/features/purchase/po/receipt/components/receipt-dialog.tsx` | Receipt posting with stable idempotency key. |
| `apps/web/src/features/purchase/po/receipt/components/reversal-dialog.tsx` | Full receipt-line reversal. |
| `apps/web/src/features/forecast/rm/components/open-po-dialog.tsx` | Permission-aware Open PO source-line drill-down. |
| `apps/web/src/features/forecast/rm/components/planning-columns.tsx` | Interactive Open PO value only when authorized. |

### Frontend Tests

| File | Responsibility |
|---|---|
| `apps/web/src/test/purchase/po/po.service.test.ts` | URL/body/query/response parsing. |
| `apps/web/src/test/purchase/po/po.queries.test.ts` | Query keys and query-function reuse. |
| `apps/web/src/test/purchase/po/use.po.test.tsx` | Mutation typing behavior, conflict handling, and invalidation. |
| `apps/web/src/test/purchase/po/receipt/receipt.service.test.ts` | Receipt/reversal paths and response parsing. |
| `apps/web/src/test/purchase/po/receipt/use.receipt.test.tsx` | Idempotent variables and invalidation. |
| `apps/web/src/test/purchase/po/routes.test.ts` | Route guards and loader/query-option reuse. |
| `apps/web/src/test/purchase/po/rbac.test.tsx` | Permission/action/source-picker matrix. |
| `apps/web/src/test/purchase/po/components/index.test.tsx` | List states, filters, desktop table, mobile cards. |
| `apps/web/src/test/purchase/po/components/po-editor.test.tsx` | Forecast/manual flows and override validation. |
| `apps/web/src/test/purchase/po/components/po-detail.test.tsx` | Balances, allocations, receipts, reversals, and timeline. |
| `apps/web/src/test/purchase/po/components/po-actions.test.tsx` | Order/amend/cancel permission and stale-version UX. |
| `apps/web/src/test/purchase/po/receipt/receipt-dialog.test.tsx` | Receipt validation, retry, accessibility, and focus. |
| `apps/web/src/test/purchase/po/receipt/reversal-dialog.test.tsx` | Full-line reversal and accessibility. |
| `apps/web/src/test/forecast/rm/rm.service.test.ts` | Work Order list service. |
| `apps/web/src/test/forecast/rm/rm.queries.test.ts` | Work Order query option. |
| `apps/web/src/test/forecast/rm/components/open-po-dialog.test.tsx` | Drill-down states, links, permission, and accessibility. |
| `apps/web/src/test/forecast/rm/components/planning-columns.test.tsx` | Interactive/non-interactive aggregate behavior. |
| `apps/web/src/test/layout/sidebar.permissions.test.ts` | Purchase sidebar visibility. |

### Documentation

| File | Responsibility |
|---|---|
| `apps/api/docs/DATABASE.md` | Purchase ERD and index/relationship notes. |
| `apps/api/docs/application/purchase/po/README.md` | Upsert Plan 3 scope/endpoints/tests into documentation created by prior plans. |
| `apps/api/docs/application/purchase/po/frontend-integration.md` | Upsert FE contract, query ownership, permissions, and flows while preserving prior-plan content. |
| `apps/api/docs/application/forecast/rm/README.md` | Upsert Work Order/Open PO integration ownership while preserving existing Forecast documentation. |
| `apps/api/docs/application/forecast/rm/frontend-integration.md` | Upsert Work Order picker and Open PO drill-down integration while preserving existing content. |
| `apps/api/docs/postman/erp-flamboyan.postman_collection.json` | Purchase/PO and Forecast Work Order requests. |

---

### Task 1: Implement Purchase Open-by-RM Backend Read

**REQUIRED SKILL:** `backend-service`, `backend-controller-routes`, `backend-testing`, `backend-type-safety`, `rbac-permissions`

**Dependency:** Start only after Plan 1 PO persistence and Plan 2 receipt persistence are committed. This task reads both persisted domains.

**Files:**
- Modify: `apps/api/src/modules/application/purchase/po/po.service.ts`
- Modify: `apps/api/src/modules/application/purchase/po/po.controller.ts`
- Modify: `apps/api/src/modules/application/purchase/po/po.route.ts`
- Create: `apps/api/src/test/purchase/po/po.open.service.test.ts`
- Modify: `apps/api/src/test/purchase/po/po.routes.test.ts`

- [ ] **Step 1: Write failing service tests**

Create fixtures for DRAFT, ORDERED, PARTIALLY_RECEIVED, RECEIVED, and CANCELLED POs in at least two PO months. Include a normal receipt, a reversed receipt line, cancellation, and over-receipt. Assert:

```ts
const result = await poService.getOpenByRm("rm-plan3-open");

expect(result).toEqual({
    rm: {
        slug: "rm-plan3-open",
        code: "RM-PLAN3",
        name: "RM Plan 3",
        uom: "L",
    },
    ordered_qty: 175,
    net_received_qty: 50,
    cancelled_qty: 10,
    open_qty: 115,
    lines: expect.any(Array),
});
expect(result.lines).toEqual([
    {
        po_slug: "po-202607-0001",
        po_number: "PO-202607-0001",
        po_date: new Date("2026-07-15T00:00:00.000Z"),
        status: "PARTIALLY_RECEIVED",
        supplier: { slug: "supplier-a", name: "Supplier A" },
        ordered_qty: 100,
        net_received_qty: 25,
        cancelled_qty: 10,
        open_qty: 65,
        uom: "L",
    },
    {
        po_slug: "po-202608-0001",
        po_number: "PO-202608-0001",
        po_date: new Date("2026-08-01T00:00:00.000Z"),
        status: "PARTIALLY_RECEIVED",
        supplier: { slug: "supplier-b", name: "Supplier B" },
        ordered_qty: 75,
        net_received_qty: 25,
        cancelled_qty: 0,
        open_qty: 50,
        uom: "L",
    },
]);
```

The same test file must prove DRAFT/RECEIVED/CANCELLED exclusion, reversal subtraction from net received, non-negative Open PO after over-receipt, and inclusion of old still-open PO periods.

- [ ] **Step 2: Run the service test and verify failure**

Run:

```bash
rtk bun test --cwd apps/api src/test/purchase/po/po.open.service.test.ts
```

Expected: FAIL because `poService.getOpenByRm` does not exist.

- [ ] **Step 3: Implement one authoritative aggregate query**

Add a typed, parameterized query to `po.service.ts`:

```ts
type OpenPoLineRow = {
    po_slug: string;
    po_number: string;
    po_date: Date;
    status: "ORDERED" | "PARTIALLY_RECEIVED";
    supplier_slug: string;
    supplier_name: string;
    ordered_qty: Prisma.Decimal;
    net_received_qty: Prisma.Decimal;
    cancelled_qty: Prisma.Decimal;
    open_qty: Prisma.Decimal;
    uom: string | null;
};

const mapOpenPoLine = (
    row: OpenPoLineRow,
): ResponsePurchaseOrderOpenByRmDTO["lines"][number] => ({
    po_slug: row.po_slug,
    po_number: row.po_number,
    po_date: row.po_date,
    status: row.status,
    supplier: {
        slug: row.supplier_slug,
        name: row.supplier_name,
    },
    ordered_qty: Number(row.ordered_qty),
    net_received_qty: Number(row.net_received_qty),
    cancelled_qty: Number(row.cancelled_qty),
    open_qty: Number(row.open_qty),
    uom: row.uom,
});

export const getOpenByRm = async (
    rmSlug: string,
): Promise<ResponsePurchaseOrderOpenByRmDTO> => {
    const rm = await prisma.rawMaterial.findFirst({
        where: { slug: rmSlug, deleted_at: null },
        select: {
            id: true,
            slug: true,
            barcode: true,
            name: true,
            unit: { select: { name: true } },
        },
    });
    if (!rm) throw new NotFoundError("RM tidak ditemukan");

    const lines = await prisma.$queryRaw<OpenPoLineRow[]>(Prisma.sql`
        WITH receipt_totals AS (
            SELECT
                pri.po_item_id,
                COALESCE(SUM(
                    CASE
                        WHEN pri.type = 'RECEIPT' THEN pri.qty
                        WHEN pri.type = 'REVERSAL' THEN -pri.qty
                        ELSE 0
                    END
                ), 0) AS net_received_qty
            FROM purchase_receipt_items pri
            GROUP BY pri.po_item_id
        )
        SELECT
            po.slug AS po_slug,
            po.po_number,
            po.po_date,
            po.status,
            supplier.slug AS supplier_slug,
            supplier.name AS supplier_name,
            poi.ordered_qty,
            COALESCE(rt.net_received_qty, 0) AS net_received_qty,
            poi.cancelled_qty,
            GREATEST(
                poi.ordered_qty - poi.cancelled_qty - COALESCE(rt.net_received_qty, 0),
                0
            ) AS open_qty,
            poi.rm_uom_snapshot AS uom
        FROM purchase_order_items poi
        JOIN purchase_orders po ON po.id = poi.po_id
        JOIN suppliers supplier ON supplier.id = po.supplier_id
        LEFT JOIN receipt_totals rt ON rt.po_item_id = poi.id
        WHERE poi.rm_id = ${rm.id}
          AND po.status IN ('ORDERED', 'PARTIALLY_RECEIVED')
          AND GREATEST(
              poi.ordered_qty - poi.cancelled_qty - COALESCE(rt.net_received_qty, 0),
              0
          ) > 0
        ORDER BY po.po_date ASC, po.po_number ASC, poi.id ASC
    `);

    const mappedLines = lines.map(mapOpenPoLine);
    return {
        rm: {
            slug: rm.slug,
            code: rm.barcode,
            name: rm.name,
            uom: rm.unit?.name ?? null,
        },
        ordered_qty: mappedLines.reduce((sum, line) => sum + line.ordered_qty, 0),
        net_received_qty: mappedLines.reduce((sum, line) => sum + line.net_received_qty, 0),
        cancelled_qty: mappedLines.reduce((sum, line) => sum + line.cancelled_qty, 0),
        open_qty: mappedLines.reduce((sum, line) => sum + line.open_qty, 0),
        lines: mappedLines,
    };
};
```

- [ ] **Step 4: Add the thin controller and collision-safe route**

Add to `po.controller.ts`:

```ts
export const getOpenByRmHandler = async (c: Context) => {
    const { rm_slug } = getValidated<ParamPurchaseOrderDTO>(c, "param");
    return sendSuccess(c, await poService.getOpenByRm(rm_slug), 200);
};
```

Register before generic `/:slug` in `po.route.ts`:

```ts
poRoute.get(
    "/open/by-rm/:rm_slug",
    requirePerm("purchase:po:read"),
    validate(
        "param",
        ParamPurchaseOrderSchema.pick({ rm_slug: true }).required({ rm_slug: true }),
        400,
    ),
    getOpenByRmHandler,
);
```

- [ ] **Step 5: Add route, RBAC, and response-contract tests**

Add tests for unauthenticated 401, `is_system=false` no-permission 403, a token holding only `forecast:rm:read` receiving 403, malformed RM slug returning boundary-validation 400, unknown valid RM returning 404, success 200, static route ordering, and:

```ts
expect(
    ResponsePurchaseOrderOpenByRmSchema.safeParse(body.data).success,
).toBe(true);
```

- [ ] **Step 6: Run focused backend tests**

Run:

```bash
rtk bun test --cwd apps/api src/test/purchase/po/po.open.service.test.ts src/test/purchase/po/po.routes.test.ts
```

Expected: PASS; all Open-by-RM service and route tests are green.

- [ ] **Step 7: Commit Open-by-RM**

```bash
rtk git add apps/api/src/modules/application/purchase/po/po.service.ts apps/api/src/modules/application/purchase/po/po.controller.ts apps/api/src/modules/application/purchase/po/po.route.ts apps/api/src/test/purchase/po/po.open.service.test.ts apps/api/src/test/purchase/po/po.routes.test.ts
rtk git commit -m "feat(purchase): expose Open PO breakdown by RM"
```

---

### Task 2: Batch Open PO into Forecast RM List and Detail

**REQUIRED SKILL:** `backend-service`, `backend-testing`, `backend-type-safety`

**Dependency:** Start only after Plan 1 PO persistence and Plan 2 receipt persistence are committed. It may run in parallel with Task 1 because both are read-only and edit different service/read files.

**Files:**
- Modify: `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.db.shared.ts`
- Modify: `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts`
- Modify: `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.mapper.utils.ts`
- Modify: `apps/api/src/test/forecast/rm/rm-forecast.mapper.test.ts`
- Modify: `apps/api/src/test/forecast/rm/rm-forecast.read.shared.test.ts`
- Modify: `apps/api/src/test/forecast/rm/rm-forecast.routes.test.ts`

- [ ] **Step 1: Write failing mapper tests**

Add zero and non-zero cases using the existing mapper fixture:

```ts
expect(zero.open_po_quantity).toBe(0);
expect(zero.available_stock).toBe(zero.net_stock);
expect(zero.recommendation_quantity).toBe(
    Math.max(0, zero.total_need - zero.net_stock),
);

expect(withOpenPo.open_po_quantity).toBe(35);
expect(withOpenPo.available_stock).toBe(withOpenPo.net_stock + 35);
expect(withOpenPo.recommendation_quantity).toBe(
    Math.max(0, withOpenPo.total_need - withOpenPo.net_stock - 35),
);
```

- [ ] **Step 2: Write failing batched read tests**

Seed two RMs on one page. RM A has `100 - 20 received - 10 cancelled = 70` open; RM B has `50 - 15 received = 35` open. Add excluded DRAFT/RECEIVED/CANCELLED rows and an older still-open PO. Assert list and detail values and one aggregate invocation for the page:

```ts
expect(rowsBySlug.get(rmA.slug)?.open_po_quantity).toBe(70);
expect(rowsBySlug.get(rmB.slug)?.open_po_quantity).toBe(35);
expect(openPoAggregateCalls).toBe(1);
```

- [ ] **Step 3: Run tests and verify failure**

```bash
rtk bun test --cwd apps/api src/test/forecast/rm/rm-forecast.mapper.test.ts src/test/forecast/rm/rm-forecast.read.shared.test.ts
```

Expected: FAIL because the mapper still hardcodes zero and the read path does not query Purchase.

- [ ] **Step 4: Add one page-wide aggregate helper**

Add `"$queryRaw"` to `ForecastRmReadDb`, then add this helper to `rm-forecast.read.shared.ts`:

```ts
type OpenPoAggregateRow = {
    rm_id: string;
    open_po_quantity: Prisma.Decimal;
};

const fetchOpenPoQuantityMap = async (
    db: ForecastRmReadDb,
    rmIds: string[],
): Promise<Map<string, number>> => {
    if (rmIds.length === 0) return new Map();

    const rows = await db.$queryRaw<OpenPoAggregateRow[]>(Prisma.sql`
        WITH receipt_totals AS (
            SELECT
                pri.po_item_id,
                COALESCE(SUM(
                    CASE
                        WHEN pri.type = 'RECEIPT' THEN pri.qty
                        WHEN pri.type = 'REVERSAL' THEN -pri.qty
                        ELSE 0
                    END
                ), 0) AS net_received_qty
            FROM purchase_receipt_items pri
            GROUP BY pri.po_item_id
        )
        SELECT
            poi.rm_id,
            COALESCE(SUM(GREATEST(
                poi.ordered_qty - poi.cancelled_qty - COALESCE(rt.net_received_qty, 0),
                0
            )), 0) AS open_po_quantity
        FROM purchase_order_items poi
        JOIN purchase_orders po ON po.id = poi.po_id
        LEFT JOIN receipt_totals rt ON rt.po_item_id = poi.id
        WHERE poi.rm_id IN (${Prisma.join(rmIds)})
          AND po.status IN ('ORDERED', 'PARTIALLY_RECEIVED')
        GROUP BY poi.rm_id
    `);

    return new Map(
        rows.map((row) => [row.rm_id, Number(row.open_po_quantity)]),
    );
};
```

Call it once in the existing list `Promise.all` and once with `[rm_id]` in detail. Do not put an `await` inside `orderedRms.map`.

- [ ] **Step 5: Pass Open PO into the pure mapper**

Append this parameter to `buildForecastRmResponse`:

```ts
openPoQuantity = 0,
```

Delete `const openPoQuantity = 0;`, preserve:

```ts
const availableStock = netStock + openPoQuantity;
recommendation_quantity: Math.max(0, totalNeed - availableStock),
```

Pass `openPoByRm.get(rm.id) ?? 0` from list and detail call sites.

- [ ] **Step 6: Run mapper/read/route tests**

```bash
rtk bun test --cwd apps/api src/test/forecast/rm/rm-forecast.mapper.test.ts src/test/forecast/rm/rm-forecast.read.shared.test.ts src/test/forecast/rm/rm-forecast.routes.test.ts
```

Expected: PASS; list and detail serialize schema-valid zero/non-zero Open PO values with one page aggregate.

- [ ] **Step 7: Commit the Forecast aggregate**

```bash
rtk git add apps/api/src/modules/application/forecast/rm/internal/rm-forecast.db.shared.ts apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts apps/api/src/modules/application/forecast/rm/internal/rm-forecast.mapper.utils.ts apps/api/src/test/forecast/rm/rm-forecast.mapper.test.ts apps/api/src/test/forecast/rm/rm-forecast.read.shared.test.ts apps/api/src/test/forecast/rm/rm-forecast.routes.test.ts
rtk git commit -m "feat(forecast-rm): include batched Open PO balances"
```

---

### Task 3: Implement Purchase and Work Order Frontend Services

**REQUIRED SKILL:** `frontend-service`, `frontend-schema-dto`, `frontend-testing`, `frontend-type-safety`

**Dependency:** Start immediately after the shared contract commit. Do not wait for Task 1, Task 2, migration, Prisma generation, or a running backend.

**Files:**
- Create: `apps/web/src/features/purchase/po/po.service.ts`
- Create: `apps/web/src/features/purchase/po/receipt/receipt.service.ts`
- Modify: `apps/web/src/features/forecast/rm/rm.service.ts`
- Create: `apps/web/src/test/purchase/po/po.service.test.ts`
- Create: `apps/web/src/test/purchase/po/receipt/receipt.service.test.ts`
- Modify: `apps/web/src/test/forecast/rm/rm.service.test.ts`

- [ ] **Step 1: Write failing transport tests**

Mock `global.fetch` and assert exact method/path/body/query plus shared parsing for all Plan 1/2/3 endpoints:

```text
GET    /purchase/po
POST   /purchase/po
GET    /purchase/po/:slug
PUT    /purchase/po/:slug
DELETE /purchase/po/:slug
PATCH  /purchase/po/:slug/order
PATCH  /purchase/po/:slug/amend
PATCH  /purchase/po/:slug/cancel
GET    /purchase/po/open/by-rm/:rm_slug
POST   /purchase/po/:slug/receipts
POST   /purchase/po/receipts/:receipt_slug/reverse
GET    /forecast/rm/workorders
```

Each suite must include one malformed success payload that its shared response schema rejects.

- [ ] **Step 2: Run tests and verify failure**

```bash
rtk bun run --cwd apps/web test -- src/test/purchase/po/po.service.test.ts src/test/purchase/po/receipt/receipt.service.test.ts src/test/forecast/rm/rm.service.test.ts
```

Expected: FAIL because Purchase services and Work Order list transport do not exist.

- [ ] **Step 3: Implement functional PO transport**

Use direct shared imports and explicit return types:

```ts
export const detail = (slug: string): Promise<ResponsePurchaseOrderDTO> =>
    apiFetch<ResponsePurchaseOrderDTO>(
        `${BASE}/${encodeURIComponent(slug)}`,
    ).then((response) => ResponsePurchaseOrderSchema.parse(response));

export const openByRm = (
    rmSlug: string,
): Promise<ResponsePurchaseOrderOpenByRmDTO> =>
    apiFetch<ResponsePurchaseOrderOpenByRmDTO>(
        `${BASE}/open/by-rm/${encodeURIComponent(rmSlug)}`,
    ).then((response) =>
        ResponsePurchaseOrderOpenByRmSchema.parse(response),
    );
```

Implement list/create/update/delete/order/amend/cancel with consumer-derived request types inline. Do not export action-specific DTO aliases.

- [ ] **Step 4: Implement receipt/reversal transport**

```ts
export const create = (
    poSlug: string,
    body: RequestPurchaseReceiptDTO,
): Promise<ResponsePurchaseReceiptDTO> =>
    apiFetch<ResponsePurchaseReceiptDTO>(
        `/purchase/po/${encodeURIComponent(poSlug)}/receipts`,
        { method: "POST", json: body },
    ).then((response) => ResponsePurchaseReceiptSchema.parse(response));

export const reverse = (
    receiptSlug: string,
    body: RequestPurchaseReceiptDTO,
): Promise<ResponsePurchaseReceiptDTO> =>
    apiFetch<ResponsePurchaseReceiptDTO>(
        `/purchase/po/receipts/${encodeURIComponent(receiptSlug)}/reverse`,
        { method: "POST", json: body },
    ).then((response) => ResponsePurchaseReceiptSchema.parse(response));
```

The caller supplies and retains `idempotency_key`; the service never creates one.

- [ ] **Step 5: Add Work Order list transport**

```ts
export const listWorkOrders = (
    params: ForecastRmWorkOrderQueryDTO,
): Promise<PaginatedResponse<ResponseForecastRmWorkOrderListItemDTO, ForecastRmWorkOrderQueryDTO>> =>
    apiFetch<PaginatedResponse<ResponseForecastRmWorkOrderListItemDTO, ForecastRmWorkOrderQueryDTO>>(
        `${BASE}/workorders`,
        { searchParams: toParams(params) },
    ).then((response) => ({
        ...response,
        items: ResponseForecastRmWorkOrderListItemSchema.array().parse(response.items),
    }));
```

- [ ] **Step 6: Run frontend service tests**

```bash
rtk bun run --cwd apps/web test -- src/test/purchase/po/po.service.test.ts src/test/purchase/po/receipt/receipt.service.test.ts src/test/forecast/rm/rm.service.test.ts
```

Expected: PASS; exact paths, methods, bodies, query serialization, and malformed-response rejection are green.

- [ ] **Step 7: Commit services**

```bash
rtk git add apps/web/src/features/purchase/po/po.service.ts apps/web/src/features/purchase/po/receipt/receipt.service.ts apps/web/src/features/forecast/rm/rm.service.ts apps/web/src/test/purchase/po/po.service.test.ts apps/web/src/test/purchase/po/receipt/receipt.service.test.ts apps/web/src/test/forecast/rm/rm.service.test.ts
rtk git commit -m "feat(web): add Purchase PO transport services"
```

---

### Task 4: Implement Query Options and Hooks

**REQUIRED SKILL:** `frontend-query-hooks`, `frontend-testing`, `frontend-type-safety`

**Files:**
- Create: `apps/web/src/features/purchase/po/po.queries.ts`
- Create: `apps/web/src/features/purchase/po/use.po.ts`
- Create: `apps/web/src/features/purchase/po/receipt/use.receipt.ts`
- Modify: `apps/web/src/features/forecast/rm/rm.queries.ts`
- Modify: `apps/web/src/features/forecast/rm/use.rm.ts`
- Create: `apps/web/src/test/purchase/po/po.queries.test.ts`
- Create: `apps/web/src/test/purchase/po/use.po.test.tsx`
- Create: `apps/web/src/test/purchase/po/receipt/use.receipt.test.tsx`
- Modify: `apps/web/src/test/forecast/rm/rm.queries.test.ts`

- [ ] **Step 1: Write failing query-key and query-function tests**

```ts
expect(poQueries.list(query).queryKey).toEqual(["purchase-po", "list", query]);
expect(poQueries.detail("po-a").queryKey).toEqual(["purchase-po", "detail", "po-a"]);
expect(poQueries.openByRm("rm-a").queryKey).toEqual(["purchase-po", "open-by-rm", "rm-a"]);
expect(forecastRmQueries.workOrders(workOrderQuery).queryKey).toEqual([
    "forecast-rm",
    "workorders",
    workOrderQuery,
]);
```

Invoke every `queryFn` and assert exactly one matching service call.

- [ ] **Step 2: Write failing mutation/invalidation tests**

For create/update/delete/order/amend/cancel/receipt/reversal, assert successful mutations invalidate both root keys. Assert a 409 invalidates current detail while preserving submitted variables, and receipt retry uses the same `idempotency_key`.

- [ ] **Step 3: Run tests and verify failure**

```bash
rtk bun run --cwd apps/web test -- src/test/purchase/po/po.queries.test.ts src/test/purchase/po/use.po.test.tsx src/test/purchase/po/receipt/use.receipt.test.tsx src/test/forecast/rm/rm.queries.test.ts
```

Expected: FAIL because query options and hooks do not exist.

- [ ] **Step 4: Implement query options**

```ts
export const purchasePoKeys = {
    all: ["purchase-po"] as const,
    list: (query: QueryPurchaseOrderDTO) =>
        [...purchasePoKeys.all, "list", query] as const,
    detail: (slug: string) =>
        [...purchasePoKeys.all, "detail", slug] as const,
    openByRm: (rmSlug: string) =>
        [...purchasePoKeys.all, "open-by-rm", rmSlug] as const,
};

export const poQueries = {
    list: (query: QueryPurchaseOrderDTO) => queryOptions({
        queryKey: purchasePoKeys.list(query),
        queryFn: () => poService.list(query),
    }),
    detail: (slug: string) => queryOptions({
        queryKey: purchasePoKeys.detail(slug),
        queryFn: () => poService.detail(slug),
    }),
    openByRm: (rmSlug: string) => queryOptions({
        queryKey: purchasePoKeys.openByRm(rmSlug),
        queryFn: () => poService.openByRm(rmSlug),
    }),
};
```

- [ ] **Step 5: Implement five-way PO hooks and receipt actions**

Export `usePurchaseOrder`, `useFormPurchaseOrder`, `useActionPurchaseOrder`, `usePurchaseOrderTableState`, and `usePurchaseOrderQuery`. Use `skipToken` for inactive list/detail branches and explicit mutation generics.

Use one shared invalidator:

```ts
const invalidatePurchaseAndForecast = async (
    queryClient: QueryClient,
): Promise<void> => {
    await Promise.all([
        queryClient.invalidateQueries({ queryKey: purchasePoKeys.all, type: "all" }),
        queryClient.invalidateQueries({ queryKey: forecastRmKeys.all, type: "all" }),
    ]);
};
```

`useActionPurchaseReceipt` exposes `create` and `reverse`; mutation functions accept an existing UUID and never replace it.

- [ ] **Step 6: Add Forecast Work Order query option and read hook**

```ts
workOrders: (params: ForecastRmWorkOrderQueryDTO) => queryOptions({
    queryKey: [...forecastRmKeys.all, "workorders", params] as const,
    queryFn: () => forecastRmService.listWorkOrders(params),
}),
```

Export `useForecastRmWorkOrders(params)` consuming this option. Purchase components may import the query option/hook, never `rm.service.ts`.

- [ ] **Step 7: Run hook/query tests**

```bash
rtk bun run --cwd apps/web test -- src/test/purchase/po/po.queries.test.ts src/test/purchase/po/use.po.test.tsx src/test/purchase/po/receipt/use.receipt.test.tsx src/test/forecast/rm/rm.queries.test.ts
```

Expected: PASS; shared query functions, explicit invalidation, conflict, and stable-idempotency behavior are green.

- [ ] **Step 8: Commit data hooks**

```bash
rtk git add apps/web/src/features/purchase/po/po.queries.ts apps/web/src/features/purchase/po/use.po.ts apps/web/src/features/purchase/po/receipt/use.receipt.ts apps/web/src/features/forecast/rm/rm.queries.ts apps/web/src/features/forecast/rm/use.rm.ts apps/web/src/test/purchase/po/po.queries.test.ts apps/web/src/test/purchase/po/use.po.test.tsx apps/web/src/test/purchase/po/receipt/use.receipt.test.tsx apps/web/src/test/forecast/rm/rm.queries.test.ts
rtk git commit -m "feat(web): add Purchase PO queries and actions"
```

---

### Task 5: Add Purchase Routes, RBAC, Sidebar, and Role Decision

**REQUIRED SKILL:** `frontend-dev-flow`, `rbac-permissions`, `frontend-testing`, `frontend-type-safety`

**Files:**
- Create: `apps/web/src/app/(application)/purchase/po/index.tsx`
- Create: `apps/web/src/app/(application)/purchase/po/create.tsx`
- Create: `apps/web/src/app/(application)/purchase/po/$slug/index.tsx`
- Create: `apps/web/src/app/(application)/purchase/po/$slug/edit.tsx`
- Modify: `apps/web/src/components/layout/sidebar.config.ts`
- Generated: `apps/web/src/routeTree.gen.ts`
- Create: `apps/web/src/test/purchase/po/routes.test.ts`
- Create: `apps/web/src/test/purchase/po/rbac.test.tsx`
- Modify: `apps/web/src/test/layout/sidebar.permissions.test.ts`

- [ ] **Step 1: Write failing route/sidebar tests**

Prove index/detail require `purchase:po:read`; create requires `purchase:po:create`; edit requires create plus read; system positions bypass; sidebar requires Purchase read; Forecast read alone does not reveal Purchase navigation; and loaders consume exported `poQueries` options.

- [ ] **Step 2: Record the non-system role behavior in tests**

The fixed V1 decision is: no production non-system role receives Purchase keys automatically. System positions use `is_system`; non-system positions receive backend 403 until an administrator grants keys through position permission management. Do not add Purchase keys to every seeded role.

- [ ] **Step 3: Run tests and verify failure**

```bash
rtk bun run --cwd apps/web test -- src/test/purchase/po/routes.test.ts src/test/purchase/po/rbac.test.tsx src/test/layout/sidebar.permissions.test.ts
```

Expected: FAIL because routes/sidebar entries do not exist.

- [ ] **Step 4: Implement thin routes**

List route:

```tsx
export const Route = createFileRoute("/(application)/purchase/po/")({
    validateSearch: (search) => QueryPurchaseOrderSchema.parse({
        open_only: true,
        page: 1,
        take: 25,
        sort_by: "po_date",
        sort_order: "desc",
        ...search,
    }),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) =>
        context.queryClient.ensureQueryData(poQueries.list(deps.search)),
    beforeLoad: ({ context }) =>
        requirePermission(context.store, PERMISSIONS.purchase.poRead),
    component: PurchaseOrderListPage,
});
```

Detail prefetches `poQueries.detail(params.slug)`. Create/edit use the required permission combination. Route guards remain UX; backend `requirePerm` remains authoritative.

- [ ] **Step 5: Add Purchase navigation**

```ts
{
    title: "Purchase",
    icon: ShoppingCart,
    perm: PERMISSIONS.purchase.poRead,
    items: [{
        title: "Purchase Order",
        url: "/purchase/po",
        icon: ClipboardList,
        perm: PERMISSIONS.purchase.poRead,
    }],
},
```

- [ ] **Step 6: Run route and navigation tests**

```bash
rtk bun run --cwd apps/web test -- src/test/purchase/po/routes.test.ts src/test/purchase/po/rbac.test.tsx src/test/layout/sidebar.permissions.test.ts
```

Expected: PASS; all four route guards, loader/query-option reuse, system bypass, and sidebar visibility assertions are green. Task 10 generates and commits `routeTree.gen.ts` after all route component imports exist; Tasks 11-12 verify it without editing.

- [ ] **Step 7: Commit routes/navigation**

```bash
rtk git add 'apps/web/src/app/(application)/purchase/po/index.tsx' 'apps/web/src/app/(application)/purchase/po/create.tsx' 'apps/web/src/app/(application)/purchase/po/$slug/index.tsx' 'apps/web/src/app/(application)/purchase/po/$slug/edit.tsx' apps/web/src/components/layout/sidebar.config.ts apps/web/src/test/purchase/po/routes.test.ts apps/web/src/test/purchase/po/rbac.test.tsx apps/web/src/test/layout/sidebar.permissions.test.ts
rtk git commit -m "feat(web): add Purchase routes and navigation"
```

---

### Task 6: Build the Responsive PO List

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-testing`, `frontend-type-safety`

**Files:**
- Create: `apps/web/src/features/purchase/po/components/index.tsx`
- Create: `apps/web/src/features/purchase/po/components/po-list-table.tsx`
- Create: `apps/web/src/features/purchase/po/components/po-list-card.tsx`
- Create: `apps/web/src/features/purchase/po/components/po-filters.tsx`
- Create: `apps/web/src/features/purchase/po/components/po-status-badge.tsx`
- Create: `apps/web/src/test/purchase/po/components/index.test.tsx`

- [ ] **Step 1: Write failing list tests**

Test loading, error/retry, empty Open PO, data, server pagination, all filters, draft reference, hidden create action, semantic desktop table, and mobile articles/cards.

- [ ] **Step 2: Run and verify failure**

```bash
rtk bun run --cwd apps/web test -- src/test/purchase/po/components/index.test.tsx
```

Expected: FAIL because list components do not exist.

- [ ] **Step 3: Implement explicit states and responsive surfaces**

```tsx
if (isLoading) return <PurchaseOrderListSkeleton />;
if (isError) return <PurchaseOrderListError onRetry={refetch} />;
if (data.length === 0) return <PurchaseOrderEmptyState />;

return (
    <div className="flex w-full flex-col gap-5">
        <PurchaseOrderFilters />
        <div className="hidden lg:block">
            <PurchaseOrderListTable rows={data} />
        </div>
        <div className="grid gap-3 lg:hidden">
            {data.map((po) => <PurchaseOrderListCard key={po.slug} po={po} />)}
        </div>
    </div>
);
```

Render PO/draft reference, supplier, PO date, status, item count, ordered/received/open, total/currency, and actions. Label the month filter `Bulan PO`. Use semantic tokens only.

- [ ] **Step 4: Run list and palette tests**

```bash
rtk bun run --cwd apps/web test -- src/test/purchase/po/components/index.test.tsx src/test/arch/palette.arch.test.ts
```

Expected: PASS.

- [ ] **Step 5: Commit list UI**

```bash
rtk git add apps/web/src/features/purchase/po/components/index.tsx apps/web/src/features/purchase/po/components/po-list-table.tsx apps/web/src/features/purchase/po/components/po-list-card.tsx apps/web/src/features/purchase/po/components/po-filters.tsx apps/web/src/features/purchase/po/components/po-status-badge.tsx apps/web/src/test/purchase/po/components/index.test.tsx
rtk git commit -m "feat(web): build responsive Purchase PO list"
```

---

### Task 7: Build Forecast and Manual Create/Edit Flows

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-query-hooks`, `frontend-testing`, `frontend-type-safety`, `rbac-permissions`

**Files:**
- Create: `apps/web/src/features/purchase/po/components/form/po.form.schema.ts`
- Create: `apps/web/src/features/purchase/po/components/form/po-editor.tsx`
- Create: `apps/web/src/features/purchase/po/components/form/source-choice.tsx`
- Create: `apps/web/src/features/purchase/po/components/form/work-order-picker.tsx`
- Create: `apps/web/src/features/purchase/po/components/form/po-line-editor.tsx`
- Create: `apps/web/src/test/purchase/po/components/po-editor.test.tsx`

- [ ] **Step 1: Write failing editor tests**

Test exact source labels, permission-gated selectors, approved/reserved/ordered-covered/remaining display, one supplier/currency, preferred supplier/price/MOQ/lead time, MOQ warning, override reason, valid split, distinct save/order actions, `expected_version`, and 409 refresh/reapply behavior.

- [ ] **Step 2: Run and verify failure**

```bash
rtk bun run --cwd apps/web test -- src/test/purchase/po/components/po-editor.test.tsx
```

Expected: FAIL because editor components do not exist.

- [ ] **Step 3: Add only a UI refinement schema**

```ts
export const PurchaseOrderFormItemSchema = PurchaseOrderItemInputSchema.extend({
    supplier_overridden: z.boolean(),
    price_overridden: z.boolean(),
});

export const PurchaseOrderFormSchema = RequestPurchaseOrderSchema.extend({
    items: z.array(PurchaseOrderFormItemSchema).min(1).max(100),
}).superRefine(
    (value, ctx) => {
        value.items.forEach((item, index) => {
            const allocated = item.allocations.reduce(
                (sum, allocation) => sum + allocation.allocated_qty,
                0,
            );
            const changed = item.supplier_overridden
                || item.price_overridden
                || item.ordered_qty !== allocated + item.manual_qty;
            if (changed && !(item.override_reason ?? "").trim()) {
                ctx.addIssue({
                    code: "custom",
                    path: ["items", index, "override_reason"],
                    message: "Alasan override wajib diisi",
                });
            }
        });
    },
);
```

Import `z`, `PurchaseOrderItemInputSchema`, and `RequestPurchaseOrderSchema` directly. The `.extend({ items: ... })` makes `items` required before `superRefine`, so `value.items`, `item.allocations`, `item.ordered_qty`, `item.manual_qty`, and both UI booleans are concrete and require no optional chaining or access to nonexistent fields. Before transport, map each item explicitly to `PurchaseOrderItemInputSchema.parse({ item_slug, rm_slug, ordered_qty, manual_qty, unit_price, expected_delivery_date, notes, override_reason, allocations })`; `supplier_overridden` and `price_overridden` never cross the HTTP boundary.

- [ ] **Step 4: Implement source/query ownership**

Forecast mode requires `purchase:po:create` plus `forecast:rm:read` and consumes `forecastRmQueries.workOrders`. Manual mode requires Purchase create plus existing Supplier and Inventory RM read permissions and reuses `supplier.queries.ts` and `rm-picker.queries.ts`. Receipt warehouse selection is not mounted here. No Purchase selector endpoint is added.

- [ ] **Step 5: Implement stale-version reapply UX**

```ts
if (error.status === 409) {
    setConflictSnapshot(form.getValues());
    await queryClient.invalidateQueries({
        queryKey: purchasePoKeys.detail(slug),
    });
    setConflictOpen(true);
    return;
}
handleApiFormError(error, form.setError);
```

The conflict dialog states that server data was refreshed and provides an explicit `Terapkan ulang perubahan` action. Never overwrite automatically.

- [ ] **Step 6: Run editor tests**

```bash
rtk bun run --cwd apps/web test -- src/test/purchase/po/components/po-editor.test.tsx
```

Expected: PASS.

- [ ] **Step 7: Commit editor**

```bash
rtk git add apps/web/src/features/purchase/po/components/form/po.form.schema.ts apps/web/src/features/purchase/po/components/form/po-editor.tsx apps/web/src/features/purchase/po/components/form/source-choice.tsx apps/web/src/features/purchase/po/components/form/work-order-picker.tsx apps/web/src/features/purchase/po/components/form/po-line-editor.tsx apps/web/src/test/purchase/po/components/po-editor.test.tsx
rtk git commit -m "feat(web): add Purchase PO draft editor"
```

---

### Task 8: Build PO Detail and Lifecycle Actions

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-testing`, `frontend-type-safety`, `rbac-permissions`

**Files:**
- Create: `apps/web/src/features/purchase/po/components/po-detail.tsx`
- Create: `apps/web/src/features/purchase/po/components/po-lines-table.tsx`
- Create: `apps/web/src/features/purchase/po/components/po-timeline.tsx`
- Create: `apps/web/src/features/purchase/po/components/actions/order-dialog.tsx`
- Create: `apps/web/src/features/purchase/po/components/actions/amend-dialog.tsx`
- Create: `apps/web/src/features/purchase/po/components/actions/cancel-dialog.tsx`
- Create: `apps/web/src/test/purchase/po/components/po-detail.test.tsx`
- Create: `apps/web/src/test/purchase/po/components/po-actions.test.tsx`

- [ ] **Step 1: Write failing detail/action tests**

Test commercial snapshot/version, line `ordered_qty`/`net_received_qty`/`cancelled_qty`/`open_qty`, Work Order `allocated_qty` and `manual_qty`, receipt/reversal history, typed timeline, no raw JSON, lifecycle validity, permission-hidden actions, cancellation delta equality, and stale action reapply. Receipt history consumes exactly nested public item fields `slug`, `po_item_slug`, RM snapshot, `type`, `qty`, `over_receipt_reason`, `reversal_reason`, `reversal_of_item_slug`, `reversed_by_item_slug`, `is_reversible`, `created_by`, and `created_at`; assert `stock_movement_id` is absent from FE fixtures and rendering.

- [ ] **Step 2: Run and verify failure**

```bash
rtk bun run --cwd apps/web test -- src/test/purchase/po/components/po-detail.test.tsx src/test/purchase/po/components/po-actions.test.tsx
```

Expected: FAIL.

- [ ] **Step 3: Render the typed timeline**

```tsx
switch (entry.type) {
    case "ORDERED":
        return <OrderedTimelineEntry entry={entry} />;
    case "AMENDED":
        return <AmendedTimelineEntry entry={entry} />;
    case "REMAINDER_CANCELLED":
        return <CancelledTimelineEntry entry={entry} />;
}
```

Never stringify raw `before`/`after` JSON.

- [ ] **Step 4: Implement lifecycle permission matrix**

```text
DRAFT + purchase:po:create -> edit/delete
DRAFT + purchase:po:order -> order
ORDERED/PARTIALLY_RECEIVED + purchase:po:order -> amend/cancel
ORDERED/PARTIALLY_RECEIVED + purchase:receipt:create -> receive
reversible line + purchase:receipt:reverse -> reverse
```

All action requests send displayed `version` as `expected_version`. Cancellation requires item delta = allocation deltas + manual delta and a trimmed reason.

- [ ] **Step 5: Run detail/action tests**

```bash
rtk bun run --cwd apps/web test -- src/test/purchase/po/components/po-detail.test.tsx src/test/purchase/po/components/po-actions.test.tsx
```

Expected: PASS.

- [ ] **Step 6: Commit detail/actions**

```bash
rtk git add apps/web/src/features/purchase/po/components/po-detail.tsx apps/web/src/features/purchase/po/components/po-lines-table.tsx apps/web/src/features/purchase/po/components/po-timeline.tsx apps/web/src/features/purchase/po/components/actions/order-dialog.tsx apps/web/src/features/purchase/po/components/actions/amend-dialog.tsx apps/web/src/features/purchase/po/components/actions/cancel-dialog.tsx apps/web/src/test/purchase/po/components/po-detail.test.tsx apps/web/src/test/purchase/po/components/po-actions.test.tsx
rtk git commit -m "feat(web): add Purchase PO detail lifecycle"
```

---

### Task 9: Build Receipt and Full-Line Reversal UI

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-testing`, `frontend-type-safety`, `rbac-permissions`

**Files:**
- Create: `apps/web/src/features/purchase/po/receipt/components/receipt-dialog.tsx`
- Create: `apps/web/src/features/purchase/po/receipt/components/reversal-dialog.tsx`
- Create: `apps/web/src/test/purchase/po/receipt/receipt-dialog.test.tsx`
- Create: `apps/web/src/test/purchase/po/receipt/reversal-dialog.test.tsx`

- [ ] **Step 1: Write failing receipt/reversal tests**

Test action/source-picker permissions, PO lifecycle, RAW_MATERIAL warehouse, receipt window/error mapping, positive quantities, over-receipt reason, cancelled-line exclusion, one UUID per open cycle, pending submit lock, same-key retry, 409 preservation, full-line-only reversal, double-reversal marker, dialog description, Escape, and focus return.

- [ ] **Step 2: Run and verify failure**

```bash
rtk bun run --cwd apps/web test -- src/test/purchase/po/receipt/receipt-dialog.test.tsx src/test/purchase/po/receipt/reversal-dialog.test.tsx
```

Expected: FAIL.

- [ ] **Step 3: Implement stable receipt idempotency**

```ts
const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());

useEffect(() => {
    if (open) setIdempotencyKey(crypto.randomUUID());
}, [open]);
```

Pass the same key to every retry during that open cycle. Reuse `warehouse.queries.ts` only when the user has `warehouse:read`.

- [ ] **Step 4: Implement full-line reversal**

Read exactly the selected nested public receipt item fields `slug`, `po_item_slug`, RM snapshot, `type`, `qty`, `over_receipt_reason`, `reversal_reason`, `reversal_of_item_slug`, `reversed_by_item_slug`, `is_reversible`, `created_by`, and `created_at`. Display receipt number, RM, warehouse, original date, and immutable `qty`; render reversal only when `is_reversible`; mark a reversed original through `reversed_by_item_slug`; submit item `slug` as `receipt_item_slug`, current `expected_version`, unchanged UUID, and trimmed reason. Do not read/render `stock_movement_id` and do not render a partial reversal quantity input.

- [ ] **Step 5: Run receipt/reversal tests**

```bash
rtk bun run --cwd apps/web test -- src/test/purchase/po/receipt/receipt-dialog.test.tsx src/test/purchase/po/receipt/reversal-dialog.test.tsx
```

Expected: PASS.

- [ ] **Step 6: Commit receipt UI**

```bash
rtk git add apps/web/src/features/purchase/po/receipt/components/receipt-dialog.tsx apps/web/src/features/purchase/po/receipt/components/reversal-dialog.tsx apps/web/src/test/purchase/po/receipt/receipt-dialog.test.tsx apps/web/src/test/purchase/po/receipt/reversal-dialog.test.tsx
rtk git commit -m "feat(web): add PO receipt and reversal flows"
```

---

### Task 10: Add Permission-Aware Forecast Open PO Drill-down

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-query-hooks`, `frontend-testing`, `frontend-type-safety`, `rbac-permissions`

**Files:**
- Create: `apps/web/src/features/forecast/rm/components/open-po-dialog.tsx`
- Modify: `apps/web/src/features/forecast/rm/components/planning-columns.tsx`
- Create: `apps/web/src/test/forecast/rm/components/open-po-dialog.test.tsx`
- Create: `apps/web/src/test/forecast/rm/components/planning-columns.test.tsx`
- Generated: `apps/web/src/routeTree.gen.ts`

- [ ] **Step 1: Write failing permission and dialog tests**

Prove the Forecast aggregate remains visible with `forecast:rm:read`; zero is non-interactive; positive without Purchase read is non-interactive and mounts no Purchase query; positive with Purchase read is a button; and the dialog handles loading/error/empty/data, Bulan PO, balances, UOM, detail link, Escape, description, and focus return. The populated dialog assertion must read the Open-by-RM aggregate from `open_qty` and must fail if the component looks for `open_po_quantity` on that response.

- [ ] **Step 2: Run and verify failure**

```bash
rtk bun run --cwd apps/web test -- src/test/forecast/rm/components/open-po-dialog.test.tsx src/test/forecast/rm/components/planning-columns.test.tsx
```

Expected: FAIL.

- [ ] **Step 3: Make the existing cell permission-aware**

```tsx
return canReadPurchasePo && quantity > 0 ? (
    <Button
        type="button"
        variant="link"
        className="h-auto p-0 font-mono text-[10px] tabular-nums text-info"
        aria-label={`Lihat rincian Open PO ${row.original.rm_name}`}
        onClick={() => onOpenPo(row.original)}
    >
        {formatQty(quantity)}
    </Button>
) : (
    <span aria-label={`Open PO ${row.original.rm_name}: ${formatQty(quantity)}`}>
        {formatQty(quantity)}
    </span>
);
```

Pass permission/callback into the column factory; do not call hooks in the factory. Preserve backend `available_stock` and `recommendation_quantity` unchanged.

- [ ] **Step 4: Implement drill-down with Purchase query options**

Import `poQueries`, never `po.service.ts`. Gate inactive/unauthorized fetch with `skipToken`. The dialog summary reads `query.data.open_qty`; it does not read `open_po_quantity` from the Open-by-RM response. Its line table reads `line.ordered_qty`, `line.net_received_qty`, `line.cancelled_qty`, and `line.open_qty`. Render a TanStack `<Link to="/purchase/po/$slug" params={{ slug: line.po_slug }}>` and never use a server-supplied external URL.

- [ ] **Step 5: Run Forecast UI tests**

```bash
rtk bun run --cwd apps/web test -- src/test/forecast/rm/components/open-po-dialog.test.tsx src/test/forecast/rm/components/planning-columns.test.tsx src/test/forecast/rm/components/index.test.tsx
```

Expected: PASS.

- [ ] **Step 6: Commit drill-down**

```bash
rtk bun run --cwd apps/web build
rtk git add apps/web/src/features/forecast/rm/components/open-po-dialog.tsx apps/web/src/features/forecast/rm/components/planning-columns.tsx apps/web/src/test/forecast/rm/components/open-po-dialog.test.tsx apps/web/src/test/forecast/rm/components/planning-columns.test.tsx apps/web/src/test/forecast/rm/components/index.test.tsx apps/web/src/routeTree.gen.ts
rtk git commit -m "feat(forecast-rm): add Open PO drill-down"
```

Expected: production build exits 0, the generated route tree contains all four Purchase routes, and the scoped commit succeeds.

---

### Task 11: Verify Responsive and Accessibility Coverage

**REQUIRED SKILL:** `frontend-testing`, `frontend-ui-design`, `frontend-type-safety`, `verification-before-completion`

**Files:**
- Verify: `apps/web/src/test/purchase/po/components/index.test.tsx`
- Verify: `apps/web/src/test/purchase/po/components/po-editor.test.tsx`
- Verify: `apps/web/src/test/purchase/po/components/po-detail.test.tsx`
- Verify: `apps/web/src/test/purchase/po/receipt/receipt-dialog.test.tsx`
- Verify: `apps/web/src/test/purchase/po/receipt/reversal-dialog.test.tsx`
- Verify: `apps/web/src/test/forecast/rm/components/open-po-dialog.test.tsx`
- Verify: `apps/web/src/routeTree.gen.ts`

- [ ] **Step 1: Verify required assertions already exist**

Confirm the committed tests assert desktop table/mobile cards, one-column mobile forms, viewport-safe dialogs, accessible icon/overflow actions, `DialogTitle`/`DialogDescription`, field-associated errors, pending submit lock, Escape close, focus return, real Open PO button, and meaningful PO detail links. Do not add assertions in this task.

- [ ] **Step 2: Run responsive/accessibility verification**

```bash
rtk bun run --cwd apps/web test -- src/test/purchase/po/components/index.test.tsx src/test/purchase/po/components/po-editor.test.tsx src/test/purchase/po/components/po-detail.test.tsx src/test/purchase/po/receipt/receipt-dialog.test.tsx src/test/purchase/po/receipt/reversal-dialog.test.tsx src/test/forecast/rm/components/open-po-dialog.test.tsx src/test/arch/palette.arch.test.ts
rtk bun run --cwd apps/web build
rtk git diff --exit-code -- apps/web/src/routeTree.gen.ts
```

Expected: GREEN; all tests/build pass and the route tree is unchanged. Task 11 is verification-only: do not edit, stage, or commit files.

- [ ] **Step 3: Handle RED without editing this task**

If any assertion is absent or any command is RED, stop and insert one concrete focused coding task immediately after Task 11 before editing. Name the observed responsive/accessibility defect; list only its exact component and mirrored test file; add the actual UI/testing/type-safety skills; write one failing assertion; run the exact focused frontend test command; apply the minimum fix; rerun focused test/check/build; and commit only those exact files. Then rerun Task 11 from Step 1. Broad corrections or staging are forbidden.

---

### Task 12: Run Frontend Security and Code Review Gate

**REQUIRED SKILL:** `frontend-security-review`, `frontend-code-review`, `rbac-permissions`, `verification-before-completion`

**Files:**
- Review: `apps/web/src/features/purchase/po/`
- Review: `apps/web/src/features/forecast/rm/components/open-po-dialog.tsx`
- Review: `apps/web/src/features/forecast/rm/components/planning-columns.tsx`
- Review: `apps/web/src/app/(application)/purchase/po/`
- Review: `apps/web/src/components/layout/sidebar.config.ts`

- [ ] **Step 1: Audit authorization and source-query behavior**

Confirm route guards, `<Can>`/permission-aware action visibility, sidebar gating, backend `requirePerm` correspondence, and that unauthorized Work Order/Supplier/RM/Warehouse/Open-PO queries never mount.

- [ ] **Step 2: Audit client security boundaries**

Confirm no token storage, no new secret `VITE_*`, no `dangerouslySetInnerHTML`, no user-controlled external redirect, notes/reasons render as text, 401/403/429 use existing `apiFetch`, and client Zod remains UX rather than trusted authorization.

- [ ] **Step 3: Audit frontend SOP and type safety**

Confirm no `any`, unchecked cast, local wire-schema mirror, cross-feature service import, implicit mutation generic, component over 400 lines, named palette class, or route-level duplicate query function.

- [ ] **Step 4: Run frontend gates**

```bash
rtk bun run --cwd apps/web check
rtk bun run --cwd apps/web test
rtk bun run --cwd apps/web build
rtk git diff --exit-code -- apps/web/src/routeTree.gen.ts
```

Expected: all commands exit 0; all tests pass; production build succeeds; the final command confirms Task 10 committed the current generated route tree. This review task does not stage it.

- [ ] **Step 5: Record review result without editing**

If every review item and command passes, mark Task 12 complete. Task 12 is review-only: do not edit, stage, or commit application files.

If a finding exists, stop this gate and insert one concrete follow-up coding task immediately after Task 12 before editing. Its heading names the observed defect; its `REQUIRED SKILL` selects the actual affected frontend layer plus `frontend-testing` and `frontend-type-safety`; its file map lists only the observed source and regression-test paths; its TDD steps state the exact failing assertion and exact `rtk bun run --cwd apps/web test -- ...` command; and its commit stages only those listed paths with a defect-specific message. Re-run Task 12 after that task passes. Do not use broad staging or an unspecified review-fixes commit.

---

### Task 13: Run Backend Security and Code Review Gate

**REQUIRED SKILL:** `backend-security-review`, `backend-code-review`, `backend-testing`, `verification-before-completion`

**Files:**
- Review: `apps/api/src/modules/application/purchase/po/po.service.ts`
- Review: `apps/api/src/modules/application/purchase/po/po.controller.ts`
- Review: `apps/api/src/modules/application/purchase/po/po.route.ts`
- Review: `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts`
- Review: `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.mapper.utils.ts`

- [ ] **Step 1: Audit route authorization and validation**

Confirm Open-by-RM requires `purchase:po:read`, Forecast permission is not substituted, static route precedes `/:slug`, param validation runs before the handler, and 403 fixtures use `is_system=false`.

- [ ] **Step 2: Audit DB and response safety**

Confirm typed `Prisma.sql`, no unsafe interpolation, no N+1, no internal ID/raw audit JSON leakage, no manually manufactured 500, pure mapper, and no cross-feature service import.

- [ ] **Step 3: Run focused and architecture tests**

```bash
rtk bun test --cwd apps/api src/test/purchase/po/po.open.service.test.ts src/test/purchase/po/po.routes.test.ts src/test/forecast/rm/rm-forecast.mapper.test.ts src/test/forecast/rm/rm-forecast.read.shared.test.ts src/test/forecast/rm/rm-forecast.routes.test.ts
rtk bun run --cwd apps/api check
rtk bun run --cwd apps/api typecheck
```

Expected: all commands exit 0.

- [ ] **Step 4: Record review result without editing**

If every review item and command passes, mark Task 13 complete. Task 13 is review-only: do not edit, stage, or commit backend files.

If a finding exists, stop this gate and insert one concrete follow-up coding task immediately after Task 13 before editing. Its heading names the observed defect; its `REQUIRED SKILL` is `backend-service` or `backend-controller-routes` according to the affected layer, plus `backend-testing` and `backend-type-safety`; its file map lists only the observed source and regression-test paths; its TDD steps state the exact failing assertion and exact `rtk bun test --cwd apps/api ...` command; and its commit stages only those listed paths with a defect-specific message. Re-run Task 13 after that task passes. Do not use broad staging or an unspecified review-findings commit.

---

### Task 14: Complete Documentation and Postman Integration

**REQUIRED SKILL:** `module-documentation`

**Files:**
- Modify: `apps/api/docs/DATABASE.md`
- Modify: `apps/api/docs/application/purchase/po/README.md`
- Modify: `apps/api/docs/application/purchase/po/frontend-integration.md`
- Modify: `apps/api/docs/application/forecast/rm/README.md`
- Modify: `apps/api/docs/application/forecast/rm/frontend-integration.md`
- Modify: `apps/api/docs/postman/erp-flamboyan.postman_collection.json`

- [ ] **Step 1: Update database documentation**

Document PurchaseOrder, items, allocations, receipts, receipt items, changes, sequence, RMWorkOrder/Supplier/RawMaterial/Warehouse/StockMovement/RMStock relations, and the exact indexes from the approved design. Link global conventions instead of copying them.

- [ ] **Step 2: Write Purchase scope and frontend integration docs**

Upsert Plan 3 sections without replacing Plan 1/2 content. Include base/source/test paths, scope/out-of-scope, Mermaid flow, canonical shared schema paths, all Plan 1/2/3 endpoints and permissions/status/errors, Open PO formula, Bulan PO definition, test commands, FE services/query options/hooks, selector reuse, dual invalidation, stale-version/idempotency UX, route/action/sidebar RBAC, and the explicit no-automatic-non-system-role-grant decision.

- [ ] **Step 3: Write Forecast integration docs**

Upsert into existing Forecast docs, preserving prior content. Document Forecast ownership of `GET /forecast/rm/workorders`, OPEN/RESERVED/COVERED semantics, one page-wide Purchase aggregate, pure mapper, server-owned `open_po_quantity`, Forecast-owned available/recommendation formulas, Work Order picker reuse, and Purchase-read drill-down permission.

- [ ] **Step 4: Upsert Postman requests without replacing root folders**

Upsert Purchase/PO requests for list/create/detail/update/delete/order/amend/cancel/Open-by-RM/receipt/reversal and Forecast/RM/List Work Orders. Use `Authorization: Bearer {{access_token}}` and preserve all existing items/variables.

- [ ] **Step 5: Validate documentation artifacts**

```bash
rtk bun run --cwd apps/api postman:validate
rtk bun -e "JSON.parse(await Bun.file('apps/api/docs/postman/erp-flamboyan.postman_collection.json').text()); console.log('valid')"
```

Expected: Postman validator passes and the JSON command prints `valid`.

- [ ] **Step 6: Commit documentation**

```bash
rtk git add apps/api/docs/DATABASE.md apps/api/docs/application/purchase/po/README.md apps/api/docs/application/purchase/po/frontend-integration.md apps/api/docs/application/forecast/rm/README.md apps/api/docs/application/forecast/rm/frontend-integration.md apps/api/docs/postman/erp-flamboyan.postman_collection.json
rtk git commit -m "docs(purchase): complete PO frontend integration contract"
```

---

### Task 15: Run Real-Response and Monorepo Integration Gate

**REQUIRED SKILL:** `backend-testing`, `frontend-testing`, `requesting-code-review`, `verification-before-completion`

**Files:**
- Verify: `packages/shared/src/purchase/po/po.schema.ts`
- Verify: `packages/shared/src/purchase/receipt/receipt.schema.ts`
- Verify: `packages/shared/src/forecast/rm/rm-forecast.schema.ts`
- Verify: `apps/api/src/test/purchase/po/po.routes.test.ts`
- Verify: `apps/api/src/test/purchase/receipt/receipt.routes.test.ts`
- Verify: `apps/api/src/test/forecast/rm/rm-forecast.routes.test.ts`

- [ ] **Step 1: Run real serialized response parse tests**

```bash
rtk bun test --cwd apps/api src/test/purchase/po/po.routes.test.ts src/test/purchase/receipt/receipt.routes.test.ts src/test/forecast/rm/rm-forecast.routes.test.ts
```

Expected: real PostgreSQL PO list/detail/Open-by-RM passes `ResponsePurchaseOrderSchema`/`ResponsePurchaseOrderOpenByRmSchema`; receipt and reversal responses from `receipt.routes.test.ts` pass `ResponsePurchaseReceiptSchema`; Forecast Work Order pagination passes `ResponseForecastRmWorkOrderListItemSchema.array()` with `ForecastRmWorkOrderQueryDTO`; and non-zero Forecast Open PO responses pass `ResponseForecastRmSchema`.

- [ ] **Step 2: Run package gates**

```bash
rtk bun run --cwd packages/shared typecheck
rtk bun run --cwd apps/api gate
rtk bun run --cwd apps/web gate
rtk bun run --cwd apps/web build
```

Expected: every command exits 0; all tests, architecture checks, typechecks, and production build pass.

- [ ] **Step 3: Verify only intended files and commits**

```bash
rtk git status --short
rtk git diff --check
rtk git log --oneline -15
```

Expected: no whitespace errors, no untracked generated artifacts, no shared-contract duplication, and commits are scoped to the tasks above.

- [ ] **Step 4: Record final gate result without editing**

If every command passes, mark Task 15 complete. Task 15 is verification-only: do not edit, stage, or commit files.

If a command fails, stop and insert one concrete follow-up coding task immediately after Task 15 before editing. Name it after the observed failing gate, list only the files identified by that failure, select only the affected implementation-layer skill plus its testing/type-safety skills, record the exact failing command/output, add the minimum correction and focused pass command, then commit only the listed files with a failure-specific message. After it passes, rerun Task 12 or Task 13 for the affected layer and then rerun Task 15. Broad staging and unspecified final-fix commits are forbidden.

---

## Backend SOP Compliance

| Rule (ID) | Applies? | Plan 3 compliance |
|---|---|---|
| Schema in `@erp/shared` only (R005 / CS1) | Yes | Plan 3 consumes the committed schemas; BE does not define a wire schema. |
| Schema 4-pair + Iron Law (R005) | Yes | Consumer-derived action schemas/types remain inline; no action DTO export is added. |
| Mutation handler `logActivity` (R002) | N/A | Plan 3 adds one GET; Plan 1/2 mutations retain their existing activity logging. |
| At least 2 mutations use transaction (R003) | N/A | Plan 3 backend additions are reads. |
| Single mutation try/catch (R007) | N/A | Plan 3 backend additions are reads. |
| ApiResponse not `c.json` (R004) | Yes | Open-by-RM controller uses `sendSuccess(..., 200)`. |
| Route default export (R006) | Yes | Existing default-exported Purchase router is extended. |
| DB isolation (D1) | Yes | Prisma/raw SQL remains in service/read helpers only. |
| Layer direction/naming/cycles | Yes | Route -> controller -> service; Forecast reads Purchase tables without importing Purchase service. |
| Index design | Yes | Plan 1 indexes `status/po_date`, PO item RM, and receipt item PO item fields used by Plan 3 reads. |
| Raw SQL safety | Yes | Typed `Prisma.sql`, `Prisma.join`, static identifiers, and parameterized values only. |
| HTTP status codes | Yes | GET endpoints return 200 with validated 400/401/403/404 paths. |
| Type safety (R001) | Yes | Concrete DTO/raw-row types; no `any`, lazy `unknown`, or double cast. |
| Backend testing | Yes | Real PostgreSQL service/route/auth/contract/query-count tests in Tasks 1-2 and 13-15. |
| Import pipeline | N/A | Import is out of V1 scope. |
| Export CSV | N/A | Export is out of V1 scope. |

## Frontend SOP Compliance

| Rule (ID) | Applies? | Plan 3 compliance |
|---|---|---|
| Type safety (F001) | Yes | Concrete shared DTOs and `ApiClientError`; no `any`, index-signature escape, or bare Function. |
| Specific return type (F006) | Yes | Every exported service/query/helper returns a named Purchase/Receipt/Forecast DTO or pagination envelope. |
| Mutation-hook naming (F002) | Yes | Writes use `useFormPurchaseOrder`; actions use `useActionPurchaseOrder`/`useActionPurchaseReceipt`. |
| Component <=400 lines (F003 advisory) | Yes | List/editor/detail/actions/receipt/drill-down responsibilities are split by the file map. |
| Explicit mutation generic (F004) | Yes | Every mutation specifies response, `ApiClientError`, and variables. |
| No schema mirror (F005 blocking) | Yes | Direct `@erp/shared` imports; only `po.form.schema.ts` adds UI refinement. |
| No cross-feature service import (FS1) | Yes | Cross-feature reuse is query options/hooks only. |
| Layer direction (FL1-FL3) | Yes | Shared schema -> service -> queries -> hooks -> components/routes. |
| Leaf-prefix naming (FN1) | Yes | `po.*`, `use.po.ts`, nested `receipt.*`, and `use.receipt.ts` follow leaf naming. |

## Acceptance Matrix

| Requirement | Owning task |
|---|---|
| Open-by-RM backend and Purchase-only permission | Task 1 |
| Batched Forecast Open PO aggregate and mapper tests | Task 2 |
| PO/receipt/Work Order frontend services | Task 3 |
| Query options/hooks and dual invalidation | Task 4 |
| Routes/sidebar/RBAC/role decision | Task 5 |
| Responsive PO list | Task 6 |
| Forecast/manual create and draft edit | Task 7 |
| Detail/order/amend/cancel/timeline | Task 8 |
| Receipt/reversal/idempotency | Task 9 |
| Forecast permission-aware drill-down | Task 10 |
| Responsive/accessibility verification and focused RED follow-up rule | Task 11 |
| Frontend security/code review | Task 12 |
| Backend security/code review | Task 13 |
| ERD/scope/frontend/Postman docs | Task 14 |
| Real response parse and full gates | Task 15 |

**Deliberate simplification:** Open PO remains an indexed aggregate rather than a materialized projection. Add a maintained projection only after measured query latency demonstrates the indexed aggregate is insufficient.
