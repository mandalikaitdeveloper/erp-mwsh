# Purchase PO Open RM-Line List Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace each category-scoped Open PO page with a paginated flat list where one row represents one still-open RM line on one PO, while leaving Purchase Draft and the existing PO-document list endpoint unchanged.

**Architecture:** Add a shared Query+Response contract, then fork into independent backend and frontend tracks. The backend adds a sibling `open-lines` Hono module whose service runs parameterized count/data CTEs using the existing Open-by-RM receipt netting formula; the frontend adds one transport/query/hook path and dedicated desktop/mobile renderers, while Draft continues through `poQueries.list` and the existing PO-row components.

**Tech Stack:** Bun, TypeScript 6, Zod 4 (`@erp/shared`), Hono, Prisma 7/PostgreSQL, TanStack Start/Router/Query, React 19, TanStack Table, Vitest + React Testing Library, `bun:test`.

**Source spec:** `docs/superpowers/specs/2026-09-03-po-open-by-rm-list-design.md`

---

## File Map

| File | Responsibility |
|---|---|
| `packages/shared/src/purchase/po/open-lines.schema.ts` | Single-source query and row response contract. |
| `packages/shared/src/purchase/po/open-lines.schema.test.ts` | Contract defaults, boundary validation, and response parsing. |
| `apps/api/src/modules/application/purchase/po/open-lines/open-lines.schema.ts` | Backend-only re-export of the shared contract. |
| `apps/api/src/modules/application/purchase/po/open-lines/open-lines.service.ts` | Exact-category authorization, open-quantity SQL, filters, sorting, and pagination. |
| `apps/api/src/modules/application/purchase/po/open-lines/open-lines.controller.ts` | Thin validated-query handler. |
| `apps/api/src/modules/application/purchase/po/open-lines/open-lines.route.ts` | `GET /open-lines` route and query validation. |
| `apps/api/src/modules/application/purchase/po/po.service.ts` | Export the existing category permission registry for the sibling service. |
| `apps/api/src/modules/application/purchase/po/po.route.ts` | Mount `open-lines` before the dynamic `/:slug` route. |
| `apps/api/src/test/purchase/po/open-lines/open-lines.service.test.ts` | Real-DB service coverage for eligibility, category/auth, filters, and line pagination. |
| `apps/api/src/test/purchase/po/po.routes.test.ts` | HTTP authorization, validation, static-route ordering, and real-response parse coverage. |
| `apps/web/src/features/purchase/po/po.service.ts` | Fetch and parse the new paginated endpoint. |
| `apps/web/src/features/purchase/po/po.queries.ts` | Stable Open-line key and shared query option for loaders/hooks. |
| `apps/web/src/features/purchase/po/use.po.ts` | Open-line query wrapper and URL-backed state without status. |
| `apps/web/src/features/purchase/po/components/po-open-lines-table.tsx` | Six-column desktop table. |
| `apps/web/src/features/purchase/po/components/po-open-lines-card.tsx` | Mobile representation of one RM+PO line. |
| `apps/web/src/features/purchase/po/components/index.tsx` | Route Open mode to the new data/rendering path; preserve Draft path. |
| `apps/web/src/features/purchase/po/components/open-route.tsx` | Validate/navigate Open search with the new shared query schema. |
| `apps/web/src/app/(application)/purchase/po/{fragrance,import,local}/index.tsx` | Prefetch `poQueries.openLines`, not the PO-document list. |
| `apps/web/src/features/purchase/po/components/po-filter-dialog.tsx` | Remove the obsolete status filter and status count/reset logic. |
| `apps/web/src/features/purchase/po/components/po-filters.tsx` | Describe the Open scope as RM lines with open POs. |
| `apps/web/src/test/purchase/po/{po.service,po.queries,use.po}.test.*` | Frontend data-layer regression coverage. |
| `apps/web/src/test/purchase/po/components/{po-open-lines,index,po-filters}.test.tsx` | Table/card/page/filter behavior. |
| `apps/web/src/test/purchase/po/routes.test.ts` | Open search schema and loader wiring. |
| `apps/api/docs/application/purchase/po/{README,frontend-integration}.md` | New endpoint and authoritative BE→FE contract. |
| `apps/api/docs/postman/erp-flamboyan.postman_collection.json` | New Open RM Lines request in the existing Purchase → PO folder. |

## Global Constraints and Execution Order

- **Active branch:** `feature/po-open-by-rm-list` (confirmed before this plan was written).
- **Contract-first fork:** Task 1 is the only cross-track gate and must be committed first. After it lands, Backend Tasks 2–4 and Frontend Tasks 5–7 are independent tracks. Do not wait for backend service/routes before starting frontend work. Task 8 joins both tracks for final verification.
- Backend sequence: Task 2 (service TDD) → Task 3 (HTTP route TDD) → Task 4 (backend gate/docs).
- Frontend sequence: Task 5 (transport/query/hook TDD) → Task 6 (table/card TDD) → Task 7 (page/route/filter TDD).
- Backend and frontend tasks that modify disjoint files may be dispatched in parallel; tests that share the real backend test database run serially.
- **No migration:** the feature adds no table/column. Use existing indexed PO/item/supplier/RM relations; do not modify `schema.prisma`.
- **R005/F005:** the wire schema exists only in `packages/shared`; backend re-exports it and frontend imports it directly.
- **R009/F007:** no `z.coerce.*`; URL numbers use `zQueryNumber`, response dates use `zDate`.
- **R001/F001/F006:** no production `any`, unchecked double-casts, lazy `unknown`, or exported unknown return types. Raw rows and all exported functions use explicit types.
- **Raw SQL:** only `open-lines.service.ts` imports Prisma; use `Prisma.sql` parameters, a Zod-whitelisted sort field, and SQL fragments for direction. Never use `$queryRawUnsafe` or interpolate an unchecked identifier/string.
- **Authorization:** the route has an explicit any-category read middleware; the service enforces the requested category's exact existing `purchase:po:{category}:read` permission with `is_system` bypass.
- **Open invariant:** statuses are exactly `ORDERED`/`PARTIALLY_RECEIVED`, and `open_qty = GREATEST(ordered - cancelled - net_received - net_missing, 0) > 0`.
- **Draft non-regression:** do not change backend `po.service.ts::list()`, its endpoint contract, `draft-route.tsx`, `po-list-table.tsx`, or `po-list-card.tsx` beyond exporting the already-existing permission registry from `po.service.ts`.
- No new package or abstraction. Keep the standalone CTE rather than generalizing `open-by-rm`; their scope and response shapes differ.

---

### Task 1: Shared Open-Line Contract (Fork Point)

**REQUIRED SKILL:** `backend-schema-dto`, `frontend-schema-dto`, `backend-type-safety`, `frontend-type-safety`

**Files:**
- Create: `packages/shared/src/purchase/po/open-lines.schema.ts`
- Create: `packages/shared/src/purchase/po/open-lines.schema.test.ts`

- [ ] **Step 1: Write the failing contract tests**

Create `packages/shared/src/purchase/po/open-lines.schema.test.ts`:

```ts
import { describe, expect, test } from "bun:test";
import {
  QueryPurchaseOrderOpenLinesSchema,
  ResponsePurchaseOrderOpenLineSchema,
} from "./open-lines.schema.js";

describe("Purchase Order open-lines contract", () => {
  test("applies list defaults and converts validated URL numbers", () => {
    expect(QueryPurchaseOrderOpenLinesSchema.parse({ category: "LOCAL" })).toEqual({
      category: "LOCAL",
      page: 1,
      take: 25,
      sort_by: "po_date",
      sort_order: "desc",
    });
    expect(QueryPurchaseOrderOpenLinesSchema.parse({
      category: "IMPORT",
      po_month: "8",
      po_year: "2026",
      page: "2",
      take: "10",
    })).toMatchObject({ po_month: 8, po_year: 2026, page: 2, take: 10 });
  });

  test("strips obsolete status and rejects invalid month and unsupported sort fields", () => {
    expect(QueryPurchaseOrderOpenLinesSchema.parse({ category: "LOCAL", status: "ORDERED" })).toEqual({
      category: "LOCAL",
      page: 1,
      take: 25,
      sort_by: "po_date",
      sort_order: "desc",
    });
    expect(QueryPurchaseOrderOpenLinesSchema.safeParse({ category: "LOCAL", po_month: "13" }).success).toBe(false);
    expect(QueryPurchaseOrderOpenLinesSchema.safeParse({ category: "LOCAL", sort_by: "supplier" }).success).toBe(false);
  });

  test("parses one RM+PO response row and normalizes the wire date", () => {
    const parsed = ResponsePurchaseOrderOpenLineSchema.parse({
      po_slug: "po-202608-0001",
      po_number: "PO-202608-0001",
      po_date: "2026-08-11T00:00:00.000Z",
      status: "PARTIALLY_RECEIVED",
      supplier: { slug: "supplier-a", name: "Supplier A" },
      rm: { slug: "rm-a", code: "RM-A", name: "RM A" },
      uom: "KG",
      ordered_qty: 120,
      net_received_qty: 40,
      open_qty: 80,
    });
    expect(parsed.po_date).toBeInstanceOf(Date);
    expect(parsed.open_qty).toBe(80);
    expect("cancelled_qty" in parsed).toBe(false);
  });
});
```

- [ ] **Step 2: Run the contract test and verify RED**

Run: `bun test --cwd packages/shared src/purchase/po/open-lines.schema.test.ts`

Expected: FAIL because `./open-lines.schema.js` does not exist.

- [ ] **Step 3: Add the minimum shared contract**

Create `packages/shared/src/purchase/po/open-lines.schema.ts`:

```ts
import { z } from "zod";
import { PurchaseOrderCategory } from "../../enums.js";
import { zDate, zQueryNumber } from "../../lib/boundary.js";

export const QueryPurchaseOrderOpenLinesSchema = z.object({
  category: z.enum(PurchaseOrderCategory),
  search: z.string().optional(),
  supplier_slug: z.string().optional(),
  po_month: zQueryNumber.pipe(z.number().int().min(1).max(12)).optional(),
  po_year: zQueryNumber.pipe(z.number().int().min(2000)).optional(),
  page: zQueryNumber.pipe(z.number().int().min(1)).default(1).optional(),
  take: zQueryNumber.pipe(z.number().int().min(1).max(100)).default(25).optional(),
  sort_by: z.enum(["po_date", "po_number"]).default("po_date").optional(),
  sort_order: z.enum(["asc", "desc"]).default("desc").optional(),
});
export type QueryPurchaseOrderOpenLinesDTO = z.infer<typeof QueryPurchaseOrderOpenLinesSchema>;

export const ResponsePurchaseOrderOpenLineSchema = z.object({
  po_slug: z.string(),
  po_number: z.string(),
  po_date: zDate,
  status: z.enum(["ORDERED", "PARTIALLY_RECEIVED"]),
  supplier: z.object({ slug: z.string(), name: z.string() }),
  rm: z.object({ slug: z.string(), code: z.string().nullable(), name: z.string() }),
  uom: z.string().nullable(),
  ordered_qty: z.number(),
  net_received_qty: z.number(),
  open_qty: z.number(),
});
export type ResponsePurchaseOrderOpenLineDTO = z.infer<typeof ResponsePurchaseOrderOpenLineSchema>;
```

Zod's normal object behavior strips the obsolete `status` key from old bookmarks instead of rejecting the whole navigation; `status` is still absent from the validated DTO and backend request.

- [ ] **Step 4: Run shared verification and verify GREEN**

Run: `bun test --cwd packages/shared src/purchase/po/open-lines.schema.test.ts && bun run --cwd packages/shared check`

Expected: contract tests PASS; shared convention and TypeScript checks exit 0.

- [ ] **Step 5: Commit the contract fork point**

```bash
git add packages/shared/src/purchase/po/open-lines.schema.ts packages/shared/src/purchase/po/open-lines.schema.test.ts
git commit -m "feat(shared): add purchase PO open-line contract"
```

After this commit, dispatch Backend Task 2 and Frontend Task 5 in parallel.

---

### Task 2: Backend Open-Line Service

**REQUIRED SKILL:** `backend-service`, `backend-testing`, `backend-type-safety`

**Files:**
- Create: `apps/api/src/modules/application/purchase/po/open-lines/open-lines.schema.ts`
- Create: `apps/api/src/modules/application/purchase/po/open-lines/open-lines.service.ts`
- Modify: `apps/api/src/modules/application/purchase/po/po.service.ts:39`
- Create: `apps/api/src/test/purchase/po/open-lines/open-lines.service.test.ts`

- [ ] **Step 1: Write the failing real-DB service suite**

Create `apps/api/src/test/purchase/po/open-lines/open-lines.service.test.ts`. Use a unique `OPEN-LINES-` prefix, create three suppliers (`is_fragrance=true`, general IMPORT, general LOCAL), two RMs, and these lines in `beforeEach`: two LOCAL active/open lines for the same RM on different POs; one fully received LOCAL line; one DRAFT LOCAL line; one FRAGRANCE open line; and one IMPORT open line. Create receipt and reversal rows with the same `PurchaseReceipt`/`PurchaseReceiptItem` shape used by `open-by-rm.service.test.ts`. Cleanup only prefixed fixtures in FK order in `afterEach`.

Add these exact assertions (the fixture names below must be used by the seed helper):

```ts
describe("listOpenLines", () => {
  test("returns only active lines with positive open quantity and nets receipt missing/reversal quantities", async () => {
    const result = await listOpenLines({ category: "LOCAL", page: 1, take: 25 }, SYSTEM_ACTOR);
    expect(result.items.map((line) => line.po_number)).toEqual(["PO-LOCAL-B", "PO-LOCAL-A"]);
    expect(result.items.every((line) => ["ORDERED", "PARTIALLY_RECEIVED"].includes(line.status))).toBe(true);
    expect(result.items.every((line) => line.open_qty > 0)).toBe(true);
    expect(result.items.find((line) => line.po_number === "PO-LOCAL-A")).toMatchObject({
      ordered_qty: 100,
      net_received_qty: 25,
      open_qty: 60,
    });
  });

  test("enforces the exact requested category read permission", async () => {
    await expect(listOpenLines(
      { category: "LOCAL", page: 1, take: 25 },
      { ...SYSTEM_ACTOR, is_system: false, perms: ["purchase:po:fragrance:read"] },
    )).rejects.toThrow("purchase:po:local:read");
    const allowed = await listOpenLines(
      { category: "FRAGRANCE", page: 1, take: 25 },
      { ...SYSTEM_ACTOR, is_system: false, perms: ["purchase:po:fragrance:read"] },
    );
    expect(allowed.items.map((line) => line.po_number)).toEqual(["PO-FRAGRANCE-A"]);
  });

  test.each([
    ["RM-OPEN-A", ["PO-LOCAL-B", "PO-LOCAL-A"]],
    ["Open Material A", ["PO-LOCAL-B", "PO-LOCAL-A"]],
    ["PO-LOCAL-B", ["PO-LOCAL-B"]],
  ])("searches RM code, RM name, and PO number: %s", async (search, expected) => {
    const result = await listOpenLines({ category: "LOCAL", search, page: 1, take: 25 }, SYSTEM_ACTOR);
    expect(result.items.map((line) => line.po_number)).toEqual(expected);
  });

  test("filters supplier and PO month/year", async () => {
    const result = await listOpenLines({
      category: "LOCAL",
      supplier_slug: "open-lines-local-a",
      po_month: 7,
      po_year: 2026,
      page: 1,
      take: 25,
    }, SYSTEM_ACTOR);
    expect(result.items.map((line) => line.po_number)).toEqual(["PO-LOCAL-A"]);
  });

  test("paginates RM+PO lines and reports line count rather than PO count", async () => {
    const first = await listOpenLines({ category: "LOCAL", page: 1, take: 1 }, SYSTEM_ACTOR);
    const second = await listOpenLines({ category: "LOCAL", page: 2, take: 1 }, SYSTEM_ACTOR);
    expect(first.total).toBe(2);
    expect(first.items).toHaveLength(1);
    expect(second.items).toHaveLength(1);
    expect(new Set([...first.items, ...second.items].map((line) => line.po_slug)).size).toBe(2);
    expect(first.items[0]?.rm.slug).toBe(second.items[0]?.rm.slug);
  });
});
```

Fixture arithmetic for `PO-LOCAL-A`: ordered 100, cancelled 10, receipt 30 with missing 5, reversal qty 5 with missing 0 → net received 25, net missing 5, open 60. Set PO A date to July 15 and PO B date to August 1, 2026, so default descending order and date filters are deterministic.

- [ ] **Step 2: Run the service suite and verify RED**

Run: `bun test --cwd apps/api src/test/purchase/po/open-lines/open-lines.service.test.ts`

Expected: FAIL because `open-lines.service.js` does not exist.

- [ ] **Step 3: Add the backend schema re-export and permission export**

Create `apps/api/src/modules/application/purchase/po/open-lines/open-lines.schema.ts`:

```ts
export * from "@erp/shared/purchase/po/open-lines.schema";
```

In `apps/api/src/modules/application/purchase/po/po.service.ts`, change only the declaration at line 39:

```ts
export const PURCHASE_ORDER_PERMISSIONS: Record<PurchaseOrderCategoryDTO, Record<PurchaseOrderAction, PermissionKey>> = {
```

Do not alter the registry values or `po.service.ts::list()`.

- [ ] **Step 4: Implement the parameterized service**

Create `apps/api/src/modules/application/purchase/po/open-lines/open-lines.service.ts`:

```ts
import { Prisma } from "@prisma/client";
import prisma from "../../../../../config/prisma.js";
import { ForbiddenError } from "../../../../../lib/errors.js";
import { GetPagination } from "../../../../../lib/utils/pagination.js";
import type { PaginatedResponse, RequestUser } from "../../../../../types/index.js";
import {
  ResponsePurchaseOrderOpenLineSchema,
  type QueryPurchaseOrderOpenLinesDTO,
  type ResponsePurchaseOrderOpenLineDTO,
} from "./open-lines.schema.js";
import { PURCHASE_ORDER_PERMISSIONS } from "../po.service.js";

type OpenLineRow = {
  po_slug: string;
  po_number: string | null;
  po_date: Date;
  status: "ORDERED" | "PARTIALLY_RECEIVED";
  supplier_slug: string;
  supplier_name: string;
  rm_slug: string;
  rm_code: string | null;
  rm_name: string;
  ordered_qty: Prisma.Decimal;
  net_received_qty: Prisma.Decimal;
  open_qty: Prisma.Decimal;
  uom: string | null;
};

type CountRow = { total: bigint };

const categoryPredicate = (category: QueryPurchaseOrderOpenLinesDTO["category"]): Prisma.Sql =>
  category === "FRAGRANCE"
    ? Prisma.sql`supplier.is_fragrance = TRUE`
    : category === "IMPORT"
      ? Prisma.sql`supplier.is_fragrance = FALSE AND supplier.source = 'IMPORT'`
      : Prisma.sql`supplier.is_fragrance = FALSE AND supplier.source = 'LOCAL'`;

const eligibleLinesCte = (query: QueryPurchaseOrderOpenLinesDTO): Prisma.Sql => {
  const search = query.search ? `%${query.search}%` : null;
  return Prisma.sql`
    WITH scoped_items AS (
      SELECT poi.id, poi.po_id, poi.rm_id, poi.ordered_qty, poi.cancelled_qty, poi.rm_uom_snapshot
      FROM purchase_order_items poi
      JOIN purchase_orders po ON po.id = poi.po_id
      JOIN suppliers supplier ON supplier.id = po.supplier_id
      WHERE po.status IN ('ORDERED', 'PARTIALLY_RECEIVED')
        AND ${categoryPredicate(query.category)}
        AND (${query.supplier_slug ?? null}::text IS NULL OR supplier.slug = ${query.supplier_slug ?? null})
        AND (${query.po_month ?? null}::int IS NULL OR EXTRACT(MONTH FROM po.po_date) = ${query.po_month ?? null})
        AND (${query.po_year ?? null}::int IS NULL OR EXTRACT(YEAR FROM po.po_date) = ${query.po_year ?? null})
    ),
    receipt_totals AS (
      SELECT
        pri.po_item_id,
        COALESCE(SUM(CASE WHEN pri.type = 'RECEIPT' THEN pri.qty WHEN pri.type = 'REVERSAL' THEN -pri.qty ELSE 0 END), 0) AS net_received_qty,
        COALESCE(SUM(CASE WHEN pri.type = 'RECEIPT' THEN pri.missing_qty WHEN pri.type = 'REVERSAL' THEN -pri.missing_qty ELSE 0 END), 0) AS net_missing_qty
      FROM purchase_receipt_items pri
      JOIN scoped_items si ON si.id = pri.po_item_id
      GROUP BY pri.po_item_id
    ),
    eligible_lines AS (
      SELECT
        si.id AS line_id,
        po.slug AS po_slug,
        po.po_number,
        po.po_date,
        po.status,
        supplier.slug AS supplier_slug,
        supplier.name AS supplier_name,
        rm.slug AS rm_slug,
        rm.barcode AS rm_code,
        rm.name AS rm_name,
        si.ordered_qty,
        COALESCE(rt.net_received_qty, 0) AS net_received_qty,
        GREATEST(si.ordered_qty - si.cancelled_qty - COALESCE(rt.net_received_qty, 0) - COALESCE(rt.net_missing_qty, 0), 0) AS open_qty,
        si.rm_uom_snapshot AS uom
      FROM scoped_items si
      JOIN purchase_orders po ON po.id = si.po_id
      JOIN suppliers supplier ON supplier.id = po.supplier_id
      JOIN raw_materials rm ON rm.id = si.rm_id AND rm.deleted_at IS NULL
      LEFT JOIN receipt_totals rt ON rt.po_item_id = si.id
      WHERE GREATEST(si.ordered_qty - si.cancelled_qty - COALESCE(rt.net_received_qty, 0) - COALESCE(rt.net_missing_qty, 0), 0) > 0
        AND (${search}::text IS NULL OR rm.name ILIKE ${search} OR rm.barcode ILIKE ${search} OR po.po_number ILIKE ${search})
    )
  `;
};

const mapRow = (row: OpenLineRow): ResponsePurchaseOrderOpenLineDTO => {
  if (row.po_number === null) throw new Error("Invariant violation: PO aktif tanpa nomor PO");
  return ResponsePurchaseOrderOpenLineSchema.parse({
    po_slug: row.po_slug,
    po_number: row.po_number,
    po_date: row.po_date,
    status: row.status,
    supplier: { slug: row.supplier_slug, name: row.supplier_name },
    rm: { slug: row.rm_slug, code: row.rm_code, name: row.rm_name },
    uom: row.uom,
    ordered_qty: Number(row.ordered_qty.toFixed()),
    net_received_qty: Number(row.net_received_qty.toFixed()),
    open_qty: Number(row.open_qty.toFixed()),
  });
};

export const listOpenLines = async (
  query: QueryPurchaseOrderOpenLinesDTO,
  actor: RequestUser,
): Promise<PaginatedResponse<ResponsePurchaseOrderOpenLineDTO, QueryPurchaseOrderOpenLinesDTO>> => {
  const permission = PURCHASE_ORDER_PERMISSIONS[query.category].read;
  if (!actor.is_system && !actor.perms.includes(permission)) {
    throw new ForbiddenError(`Permission required: ${permission}`);
  }

  const page = Number(query.page ?? 1);
  const { skip, take } = GetPagination(page, Number(query.take ?? 25));
  const cte = eligibleLinesCte(query);
  const sortColumn = query.sort_by === "po_number" ? Prisma.sql`po_number` : Prisma.sql`po_date`;
  const sortDirection = query.sort_order === "asc" ? Prisma.sql`ASC` : Prisma.sql`DESC`;

  const [rows, counts] = await Promise.all([
    prisma.$queryRaw<OpenLineRow[]>(Prisma.sql`
      ${cte}
      SELECT po_slug, po_number, po_date, status, supplier_slug, supplier_name,
             rm_slug, rm_code, rm_name, ordered_qty, net_received_qty, open_qty, uom
      FROM eligible_lines
      ORDER BY ${sortColumn} ${sortDirection}, line_id ASC
      LIMIT ${take} OFFSET ${skip}
    `),
    prisma.$queryRaw<CountRow[]>(Prisma.sql`${cte} SELECT COUNT(*) AS total FROM eligible_lines`),
  ]);

  return {
    items: rows.map(mapRow),
    total: Number(counts[0]?.total ?? 0n),
    page,
    take,
    query,
  };
};
```

- [ ] **Step 5: Run service tests and backend typecheck**

Run: `bun test --cwd apps/api src/test/purchase/po/open-lines/open-lines.service.test.ts && bun run --cwd apps/api typecheck`

Expected: all Open-line service tests PASS and TypeScript exits 0. If Prisma returns count as `bigint`, the explicit `CountRow` conversion keeps the response numeric.

- [ ] **Step 6: Commit the backend read model**

```bash
git add apps/api/src/modules/application/purchase/po/open-lines apps/api/src/modules/application/purchase/po/po.service.ts apps/api/src/test/purchase/po/open-lines/open-lines.service.test.ts
git commit -m "feat(purchase): add PO open-line read service"
```

---

### Task 3: Backend Controller, Route, and HTTP Contract

**REQUIRED SKILL:** `backend-controller-routes`, `backend-testing`, `backend-type-safety`, `backend-security-review`

**Files:**
- Create: `apps/api/src/modules/application/purchase/po/open-lines/open-lines.controller.ts`
- Create: `apps/api/src/modules/application/purchase/po/open-lines/open-lines.route.ts`
- Modify: `apps/api/src/modules/application/purchase/po/po.route.ts:20-82`
- Modify: `apps/api/src/test/purchase/po/po.routes.test.ts`

- [ ] **Step 1: Add failing HTTP tests**

In `apps/api/src/test/purchase/po/po.routes.test.ts`, import the new schemas:

```ts
import {
  QueryPurchaseOrderOpenLinesSchema,
  ResponsePurchaseOrderOpenLineSchema,
} from "@erp/shared/purchase/po/open-lines.schema";
```

Add this endpoint to `endpointAuthCases`:

```ts
{ name: "open-lines", path: "/api/app/purchase/po/open-lines?category=LOCAL", method: "GET" as const, denied: () => noPermToken },
```

After the existing Open-by-RM route test, add:

```ts
test("Open lines validates category, enforces exact read permission, and returns a schema-valid page", async () => {
  const malformed = await app.request(
    "/api/app/purchase/po/open-lines?category=LOCAL&po_month=13",
    { headers: auth(readToken) },
  );
  expect(malformed.status).toBe(400);

  const wrongCategory = await app.request(
    "/api/app/purchase/po/open-lines?category=IMPORT",
    { headers: auth(readToken) },
  );
  expect(wrongCategory.status).toBe(403);

  const ok = await app.request(
    "/api/app/purchase/po/open-lines?category=LOCAL&page=1&take=25",
    { headers: auth(readToken) },
  );
  expect(ok.status).toBe(200);
  const parsed = z.object({
    data: z.object({
      items: ResponsePurchaseOrderOpenLineSchema.array(),
      total: z.number().int().nonnegative(),
      page: z.number().int().positive(),
      take: z.number().int().positive(),
      query: QueryPurchaseOrderOpenLinesSchema,
    }),
  }).safeParse(await ok.json());
  expect(parsed.success).toBe(true);

  const staticBeforeDetail = await app.request(
    "/api/app/purchase/po/open-lines?category=LOCAL",
    { headers: auth(readToken) },
  );
  expect(staticBeforeDetail.status).toBe(200);
});
```

- [ ] **Step 2: Run the route test and verify RED**

Run: `bun test --cwd apps/api src/test/purchase/po/po.routes.test.ts --test-name-pattern="open-lines|Open lines"`

Expected: FAIL with 404 because `/open-lines` is not mounted.

- [ ] **Step 3: Add the thin controller**

Create `apps/api/src/modules/application/purchase/po/open-lines/open-lines.controller.ts`:

```ts
import type { Context } from "hono";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { getValidated } from "../../../../../lib/validator.js";
import type { RequestUser } from "../../../../../types/index.js";
import type { QueryPurchaseOrderOpenLinesDTO } from "./open-lines.schema.js";
import * as openLinesService from "./open-lines.service.js";

type PurchaseContext = Context<{ Variables: { user: RequestUser } }>;

export const listOpenLinesHandler = async (c: PurchaseContext) => {
  const query = getValidated<QueryPurchaseOrderOpenLinesDTO>(c, "query");
  return sendSuccess(c, await openLinesService.listOpenLines(query, c.get("user")), 200);
};
```

- [ ] **Step 4: Add and mount the static route**

Create `apps/api/src/modules/application/purchase/po/open-lines/open-lines.route.ts`:

```ts
import { Hono } from "hono";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { validate } from "../../../../../lib/validator.js";
import { requireAnyPerm } from "../../../../../middleware/permission.js";
import type { RequestUser } from "../../../../../types/index.js";
import { listOpenLinesHandler } from "./open-lines.controller.js";
import { QueryPurchaseOrderOpenLinesSchema } from "./open-lines.schema.js";

const openLinesRoute = new Hono<{ Variables: { user: RequestUser } }>();

openLinesRoute.get(
  "/open-lines",
  requireAnyPerm(
    PERMISSIONS.purchase.fragranceRead,
    PERMISSIONS.purchase.importRead,
    PERMISSIONS.purchase.localRead,
  ),
  validate("query", QueryPurchaseOrderOpenLinesSchema, 400),
  listOpenLinesHandler,
);

export default openLinesRoute;
```

In `apps/api/src/modules/application/purchase/po/po.route.ts`, add:

```ts
import openLinesRoute from "./open-lines/open-lines.route.js";
```

Mount it immediately before `poRoute.route("/", openByRmRoute);`:

```ts
poRoute.route("/", openLinesRoute);
poRoute.route("/", openByRmRoute);
```

This keeps `/open-lines` ahead of `GET /:slug`.

- [ ] **Step 5: Run HTTP, service, and architecture checks**

Run: `bun test --cwd apps/api src/test/purchase/po/open-lines/open-lines.service.test.ts src/test/purchase/po/po.routes.test.ts && bun run --cwd apps/api check`

Expected: both suites PASS; convention and architecture checks exit 0.

- [ ] **Step 6: Perform the backend security gate**

Confirm from the diff that: every new route has `requireAnyPerm` and validation; the service checks the exact category permission; all SQL values are parameters; sort column/direction are closed fragments derived from Zod enums; the response omits `cancelled_qty` and raw IDs; and no request body/logging is needed for this GET.

- [ ] **Step 7: Commit the backend HTTP surface**

```bash
git add apps/api/src/modules/application/purchase/po/open-lines apps/api/src/modules/application/purchase/po/po.route.ts apps/api/src/test/purchase/po/po.routes.test.ts
git commit -m "feat(purchase): expose PO open-line endpoint"
```

---

### Task 4: Backend Contract Documentation and Postman

**REQUIRED SKILL:** `module-documentation`, `backend-controller-routes`, `backend-testing`

**Files:**
- Modify: `apps/api/docs/application/purchase/po/README.md`
- Modify: `apps/api/docs/application/purchase/po/frontend-integration.md`
- Modify: `apps/api/docs/postman/erp-flamboyan.postman_collection.json`

- [ ] **Step 1: Update the backend scope inventory**

In `README.md`, add the endpoint row:

```md
| Flat Open PO RM lines | `GET /purchase/po/open-lines` | exact `purchase:po:{category}:read` | 200 |
```

Add this behavior below the Open-by-RM description:

```md
- Open Lines is the category-scoped, paginated Purchase-page read model: one row per still-open `(RM, PO item)` line. It uses the same receipt/reversal/missing netting formula as Open-by-RM, supports RM/PO search plus supplier and PO-month filters, and never changes the document-oriented `GET /purchase/po` used by Draft.
```

Add `GET /purchase/po/open-lines` to Routing, document 400/403/200 behavior in Error Catalog, and add these commands under Testing:

```bash
bun test --cwd apps/api src/test/purchase/po/open-lines/open-lines.service.test.ts
bun test --cwd apps/api src/test/purchase/po/po.routes.test.ts --test-name-pattern="open-lines|Open lines"
```

- [ ] **Step 2: Add the frontend integration contract**

In `frontend-integration.md`, add `@erp/shared/purchase/po/open-lines.schema` to the SSOT list and add this section before Cache Invalidation:

```md
## Flat Open-Line Contract

`GET /purchase/po/open-lines` accepts `QueryPurchaseOrderOpenLinesDTO` and returns `PaginatedResponse<ResponsePurchaseOrderOpenLineDTO, QueryPurchaseOrderOpenLinesDTO>`.

| Query field | Rules |
|---|---|
| `category` | required `FRAGRANCE \| IMPORT \| LOCAL`; exact read permission enforced |
| `search` | optional RM name/code or PO number |
| `supplier_slug` | optional exact supplier slug |
| `po_month`, `po_year` | optional validated URL integers; month `1..12`, year `>=2000` |
| `page`, `take` | defaults `1`/`25`; take max `100` |
| `sort_by`, `sort_order` | `po_date \| po_number`, `asc \| desc`; defaults `po_date desc` |

Each response item is `{ po_slug, po_number, po_date, status, supplier: { slug, name }, rm: { slug, code, name }, uom, ordered_qty, net_received_qty, open_qty }`. Status is always `ORDERED` or `PARTIALLY_RECEIVED`; only rows with `open_qty > 0` are emitted. `cancelled_qty`, `net_missing_qty`, item IDs, and database foreign keys are internal and not sent.

Frontend mapping:

| Endpoint | Service | Query option | Hook |
|---|---|---|---|
| `GET /purchase/po/open-lines` | `poService.listOpenLines` | `poQueries.openLines` | `usePurchaseOrderOpenLinesQuery` |

The three Open category route loaders and their page hooks consume the same `poQueries.openLines` option. Draft routes continue to use `poQueries.list`.
```

- [ ] **Step 3: Add one Postman request without replacing the collection root**

Insert this complete item in the existing `Purchase` → `PO` `item` array:

```json
{
  "name": "List Open PO RM Lines",
  "request": {
    "method": "GET",
    "header": [
      {
        "key": "Authorization",
        "value": "Bearer {{access_token}}",
        "type": "text"
      }
    ],
    "url": {
      "raw": "{{base_url}}/api/app/purchase/po/open-lines?category=LOCAL&page=1&take=25&sort_by=po_date&sort_order=desc",
      "host": ["{{base_url}}"],
      "path": ["api", "app", "purchase", "po", "open-lines"],
      "query": [
        { "key": "category", "value": "LOCAL" },
        { "key": "page", "value": "1" },
        { "key": "take", "value": "25" },
        { "key": "sort_by", "value": "po_date" },
        { "key": "sort_order", "value": "desc" },
        { "key": "search", "value": "", "disabled": true },
        { "key": "supplier_slug", "value": "", "disabled": true },
        { "key": "po_month", "value": "8", "disabled": true },
        { "key": "po_year", "value": "2026", "disabled": true }
      ]
    },
    "description": "Satu row per RM+PO line yang masih open dalam satu kategori. Memerlukan permission read kategori yang sama."
  },
  "response": []
}
```

- [ ] **Step 4: Validate docs/Postman and run the backend gate**

Run: `bun run --cwd apps/api postman:validate && bun run --cwd apps/api gate`

Expected: Postman validation and backend convention/architecture/type checks all exit 0.

- [ ] **Step 5: Commit backend documentation**

```bash
git add apps/api/docs/application/purchase/po/README.md apps/api/docs/application/purchase/po/frontend-integration.md apps/api/docs/postman/erp-flamboyan.postman_collection.json
git commit -m "docs(purchase): document PO open-line contract"
```

---

### Task 5: Frontend Open-Line Transport, Query Option, and Hook

**REQUIRED SKILL:** `frontend-service`, `frontend-query-hooks`, `frontend-testing`, `frontend-type-safety`

**Files:**
- Modify: `apps/web/src/features/purchase/po/po.service.ts`
- Modify: `apps/web/src/features/purchase/po/po.queries.ts`
- Modify: `apps/web/src/features/purchase/po/use.po.ts`
- Modify: `apps/web/src/test/purchase/po/po.service.test.ts`
- Modify: `apps/web/src/test/purchase/po/po.queries.test.ts`
- Modify: `apps/web/src/test/purchase/po/use.po.test.tsx`

- [ ] **Step 1: Write failing service/query/hook tests**

Add to `po.service.test.ts`:

```ts
test("listOpenLines() calls the category-scoped endpoint and parses rows", async () => {
  apiFetchMock.mockResolvedValue({
    items: [{
      po_slug: "po-a", po_number: "PO-A", po_date: "2026-08-11T00:00:00.000Z",
      status: "ORDERED", supplier: { slug: "sup-a", name: "Supplier A" },
      rm: { slug: "rm-a", code: "RM-A", name: "RM A" }, uom: "KG",
      ordered_qty: 120, net_received_qty: 40, open_qty: 80,
    }],
    total: 1, page: 1, take: 25, query: { category: "LOCAL", page: 1, take: 25 },
  } as never);
  const result = await poService.listOpenLines({ category: "LOCAL", page: 1, take: 25 });
  expect(result.items[0]?.po_date).toBeInstanceOf(Date);
  expect(apiFetchMock).toHaveBeenCalledWith("/purchase/po/open-lines", {
    searchParams: expect.objectContaining({ category: "LOCAL", page: 1, take: 25 }),
  });
});
```

Extend the service mock in `po.queries.test.ts` with `listOpenLines: vi.fn()`, then add:

```ts
it("builds and delegates the stable open-line query option", async () => {
  const query = { category: "LOCAL" as const, page: 1, take: 25 };
  vi.mocked(poService.listOpenLines).mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 25, query });
  expect(purchasePoKeys.openLines(query)).toEqual(["purchase-po", "open-lines", query]);
  expect(poQueries.openLines(query).placeholderData).toBeTypeOf("function");
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await qc.fetchQuery(poQueries.openLines(query));
  expect(poService.listOpenLines).toHaveBeenCalledWith(query);
});
```

Extend the service mock in `use.po.test.tsx` with `listOpenLines`, import `usePurchaseOrderOpenLinesQuery`, and add:

```tsx
test("usePurchaseOrderOpenLinesQuery exposes rows and pagination through the shared option", async () => {
  listOpenLinesMock.mockResolvedValue({
    items: [{ po_slug: "po-a", rm: { slug: "rm-a" } }],
    total: 1, page: 1, take: 25, query: { category: "LOCAL" },
  });
  const { result } = renderHook(
    () => usePurchaseOrderOpenLinesQuery({ category: "LOCAL", page: 1, take: 25 }),
    { wrapper },
  );
  await waitFor(() => expect(result.current.data).toHaveLength(1));
  expect(result.current.meta?.total).toBe(1);
  expect(listOpenLinesMock).toHaveBeenCalledWith({ category: "LOCAL", page: 1, take: 25 });
});
```

- [ ] **Step 2: Run focused frontend tests and verify RED**

Run: `bunx --cwd apps/web vitest run src/test/purchase/po/po.service.test.ts src/test/purchase/po/po.queries.test.ts src/test/purchase/po/use.po.test.tsx`

Expected: FAIL because `listOpenLines`, `openLines`, and `usePurchaseOrderOpenLinesQuery` do not exist.

- [ ] **Step 3: Add the service function**

In `po.service.ts`, import the Open-line contract and add a typed query serializer:

```ts
import {
  QueryPurchaseOrderOpenLinesSchema,
  ResponsePurchaseOrderOpenLineSchema,
  type QueryPurchaseOrderOpenLinesDTO,
  type ResponsePurchaseOrderOpenLineDTO,
} from "@erp/shared/purchase/po/open-lines.schema";

const toOpenLineParams = (query: QueryPurchaseOrderOpenLinesDTO): QueryParams => {
  const parsed = QueryPurchaseOrderOpenLinesSchema.parse(query);
  return {
    category: parsed.category,
    search: parsed.search,
    supplier_slug: parsed.supplier_slug,
    po_month: parsed.po_month,
    po_year: parsed.po_year,
    page: parsed.page,
    take: parsed.take,
    sort_by: parsed.sort_by,
    sort_order: parsed.sort_order,
  };
};

export const listOpenLines = (
  query: QueryPurchaseOrderOpenLinesDTO,
): Promise<PaginatedResponse<ResponsePurchaseOrderOpenLineDTO, QueryPurchaseOrderOpenLinesDTO>> =>
  apiFetch<PaginatedResponse<ResponsePurchaseOrderOpenLineDTO, QueryPurchaseOrderOpenLinesDTO>>(`${BASE}/open-lines`, {
    searchParams: toOpenLineParams(query),
  }).then((response) => ({
    ...response,
    items: ResponsePurchaseOrderOpenLineSchema.array().parse(response.items),
  }));
```

- [ ] **Step 4: Add the query key/option and wrapper hook**

In `po.queries.ts`, import the two Open-line DTOs, then add:

```ts
openLines: (query: QueryPurchaseOrderOpenLinesDTO) =>
  [...purchasePoKeys.all, "open-lines", query] as const,
```

to `purchasePoKeys`, and:

```ts
openLines: (query: QueryPurchaseOrderOpenLinesDTO) =>
  queryOptions({
    queryKey: purchasePoKeys.openLines(query),
    queryFn: () => poService.listOpenLines(query),
    placeholderData: keepPreviousData,
  }),
```

to `poQueries`. Add this exported data alias:

```ts
export type PurchasePoOpenLinesData = PaginatedResponse<
  ResponsePurchaseOrderOpenLineDTO,
  QueryPurchaseOrderOpenLinesDTO
>;
```

In `use.po.ts`, import `QueryPurchaseOrderOpenLinesDTO` and add after `usePurchaseOrderQuery`:

```ts
export function usePurchaseOrderOpenLinesQuery(query: QueryPurchaseOrderOpenLinesDTO) {
  const queryResult = useQuery(poQueries.openLines(query));
  return {
    data: queryResult.data?.items ?? [],
    meta: queryResult.data,
    isLoading: queryResult.isLoading,
    isError: queryResult.isError,
    isFetching: queryResult.isFetching,
    refetch: queryResult.refetch,
  };
}
```

- [ ] **Step 5: Run focused tests and typecheck**

Run: `bunx --cwd apps/web vitest run src/test/purchase/po/po.service.test.ts src/test/purchase/po/po.queries.test.ts src/test/purchase/po/use.po.test.tsx && bun run --cwd apps/web typecheck`

Expected: all three files PASS and TypeScript exits 0.

- [ ] **Step 6: Commit the frontend data path**

```bash
git add apps/web/src/features/purchase/po/po.service.ts apps/web/src/features/purchase/po/po.queries.ts apps/web/src/features/purchase/po/use.po.ts apps/web/src/test/purchase/po/po.service.test.ts apps/web/src/test/purchase/po/po.queries.test.ts apps/web/src/test/purchase/po/use.po.test.tsx
git commit -m "feat(purchase): add PO open-line frontend query"
```

---

### Task 6: Open-Line Desktop Table and Mobile Card

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-testing`, `frontend-type-safety`

**Files:**
- Create: `apps/web/src/features/purchase/po/components/po-open-lines-table.tsx`
- Create: `apps/web/src/features/purchase/po/components/po-open-lines-card.tsx`
- Create: `apps/web/src/test/purchase/po/components/po-open-lines.test.tsx`

- [ ] **Step 1: Write failing renderer tests**

Create `apps/web/src/test/purchase/po/components/po-open-lines.test.tsx`:

```tsx
// @vitest-environment jsdom
import { describe, expect, test, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { PurchaseOrderOpenLinesCard } from "@/features/purchase/po/components/po-open-lines-card";
import { PurchaseOrderOpenLinesTable } from "@/features/purchase/po/components/po-open-lines-table";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, params }: { children: ReactNode; params: { slug: string } }) =>
    <a href={`/purchase/po/${params.slug}`}>{children}</a>,
}));

const line = {
  po_slug: "po-a",
  po_number: "PO-202608-0001",
  po_date: new Date("2026-08-11T00:00:00.000Z"),
  status: "PARTIALLY_RECEIVED" as const,
  supplier: { slug: "sup-a", name: "Supplier A" },
  rm: { slug: "rm-a", code: "RM-001", name: "Alcohol" },
  uom: "KG",
  ordered_qty: 120,
  net_received_qty: 40,
  open_qty: 80,
};

describe("PO open-line renderers", () => {
  test("desktop table renders all six columns and the combined quantity", () => {
    render(<PurchaseOrderOpenLinesTable rows={[line]} total={1} page={1} pageSize={25} onPageChange={vi.fn()} onPageSizeChange={vi.fn()} />);
    for (const heading of ["Kode PO", "RM", "Supplier", "Status", "Tanggal PO", "Order / Terima / Open"]) {
      expect(screen.getByText(heading)).toBeDefined();
    }
    expect(screen.getByText("Alcohol")).toBeDefined();
    expect(screen.getByText("RM-001")).toBeDefined();
    expect(screen.getByText("120 / 40 / 80 KG")).toBeDefined();
    expect(screen.getByRole("link", { name: "PO-202608-0001" }).getAttribute("href")).toBe("/purchase/po/po-a");
  });

  test("mobile card exposes the same row identity and quantity", () => {
    render(<PurchaseOrderOpenLinesCard line={line} />);
    expect(screen.getByText("Alcohol")).toBeDefined();
    expect(screen.getByText("Supplier A")).toBeDefined();
    expect(screen.getByText("120 / 40 / 80 KG")).toBeDefined();
  });
});
```

- [ ] **Step 2: Run the renderer test and verify RED**

Run: `bunx --cwd apps/web vitest run src/test/purchase/po/components/po-open-lines.test.tsx`

Expected: FAIL because both renderer modules are missing.

- [ ] **Step 3: Implement the desktop table**

Create `apps/web/src/features/purchase/po/components/po-open-lines-table.tsx`:

```tsx
import { useMemo } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { Link } from "@tanstack/react-router";
import { DataTable } from "@/components/ui/table/data";
import type { ResponsePurchaseOrderOpenLineDTO } from "@erp/shared/purchase/po/open-lines.schema";
import { PurchaseOrderStatusBadge } from "./po-status-badge";

type Row = ResponsePurchaseOrderOpenLineDTO;

const quantityText = (row: Row): string =>
  `${row.ordered_qty} / ${row.net_received_qty} / ${row.open_qty}${row.uom ? ` ${row.uom}` : ""}`;

export function PurchaseOrderOpenLinesTable({ rows, total, page, pageSize, onPageChange, onPageSizeChange }: {
  rows: Row[];
  total: number;
  page: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
}) {
  const columns = useMemo<ColumnDef<Row>[]>(() => [
    {
      id: "po_number",
      header: "Kode PO",
      cell: ({ row }) => <Link to="/purchase/po/$slug" params={{ slug: row.original.po_slug }} className="font-mono text-sm font-bold text-info hover:underline">{row.original.po_number}</Link>,
    },
    {
      id: "rm",
      header: "RM",
      cell: ({ row }) => <div className="flex flex-col"><span className="text-sm font-bold text-foreground">{row.original.rm.name}</span><span className="text-[9px] text-muted-foreground">{row.original.rm.code ?? "-"}</span></div>,
    },
    { id: "supplier", header: "Supplier", cell: ({ row }) => <span className="text-sm font-bold text-foreground">{row.original.supplier.name}</span> },
    { id: "status", header: "Status", cell: ({ row }) => <PurchaseOrderStatusBadge status={row.original.status} /> },
    { id: "po_date", header: "Tanggal PO", cell: ({ row }) => <span className="text-[9px] font-semibold text-muted-foreground">{row.original.po_date.toLocaleDateString("id-ID")}</span> },
    { id: "quantity", header: "Order / Terima / Open", cell: ({ row }) => <span className="font-mono text-sm font-bold text-info">{quantityText(row.original)}</span> },
  ], []);

  return <DataTable columns={columns} data={rows} page={page} pageSize={pageSize} total={total} onPageChange={onPageChange} onPageSizeChange={onPageSizeChange} persistState={false} />;
}
```

- [ ] **Step 4: Implement the mobile card**

Create `apps/web/src/features/purchase/po/components/po-open-lines-card.tsx`:

```tsx
import { Link } from "@tanstack/react-router";
import type { ResponsePurchaseOrderOpenLineDTO } from "@erp/shared/purchase/po/open-lines.schema";
import { PurchaseOrderStatusBadge } from "./po-status-badge";

export function PurchaseOrderOpenLinesCard({ line }: { line: ResponsePurchaseOrderOpenLineDTO }) {
  const quantity = `${line.ordered_qty} / ${line.net_received_qty} / ${line.open_qty}${line.uom ? ` ${line.uom}` : ""}`;
  return (
    <article className="rounded-md border border-border bg-card p-4 shadow-none">
      <div className="flex items-center justify-between gap-2">
        <Link to="/purchase/po/$slug" params={{ slug: line.po_slug }} className="font-mono text-sm font-bold text-info hover:underline">{line.po_number}</Link>
        <PurchaseOrderStatusBadge status={line.status} />
      </div>
      <p className="mt-2 text-sm font-bold text-foreground">{line.rm.name}</p>
      <p className="text-[9px] text-muted-foreground">{line.rm.code ?? "-"}</p>
      <p className="mt-2 text-xs font-semibold text-foreground">{line.supplier.name}</p>
      <p className="text-[9px] text-muted-foreground">{line.po_date.toLocaleDateString("id-ID")}</p>
      <div className="mt-3 rounded-md border border-info/25 bg-info/10 p-2">
        <p className="text-[10px] font-black uppercase tracking-widest text-info">Order / Terima / Open</p>
        <p className="font-mono text-sm font-bold text-info">{quantity}</p>
      </div>
    </article>
  );
}
```

- [ ] **Step 5: Run renderer and palette checks**

Run: `bunx --cwd apps/web vitest run src/test/purchase/po/components/po-open-lines.test.tsx src/test/arch/palette.arch.test.ts && bun run --cwd apps/web typecheck`

Expected: renderer and palette tests PASS; TypeScript exits 0.

- [ ] **Step 6: Commit the responsive renderers**

```bash
git add apps/web/src/features/purchase/po/components/po-open-lines-table.tsx apps/web/src/features/purchase/po/components/po-open-lines-card.tsx apps/web/src/test/purchase/po/components/po-open-lines.test.tsx
git commit -m "feat(purchase): render flat PO open-line list"
```

---

### Task 7: Wire Open Pages and Remove Status Filtering

**REQUIRED SKILL:** `frontend-query-hooks`, `frontend-ui-design`, `frontend-testing`, `frontend-type-safety`, `frontend-security-review`

**Files:**
- Modify: `apps/web/src/features/purchase/po/use.po.ts`
- Modify: `apps/web/src/features/purchase/po/components/index.tsx`
- Modify: `apps/web/src/features/purchase/po/components/open-route.tsx`
- Modify: `apps/web/src/app/(application)/purchase/po/fragrance/index.tsx`
- Modify: `apps/web/src/app/(application)/purchase/po/import/index.tsx`
- Modify: `apps/web/src/app/(application)/purchase/po/local/index.tsx`
- Modify: `apps/web/src/features/purchase/po/components/po-filter-dialog.tsx`
- Modify: `apps/web/src/features/purchase/po/components/po-filters.tsx`
- Modify: `apps/web/src/test/purchase/po/use.po.test.tsx`
- Modify: `apps/web/src/test/purchase/po/components/index.test.tsx`
- Modify: `apps/web/src/test/purchase/po/components/po-filters.test.tsx`
- Modify: `apps/web/src/test/purchase/po/routes.test.ts`

- [ ] **Step 1: Change tests to state the new behavior**

In `routes.test.ts`, mock `poQueries.openLines` alongside `list`, replace the Open route expectations with:

```ts
expect(validateSearch({ status: "RECEIVED", category: "LOCAL" })).toEqual({
  category,
  page: 1,
  take: 25,
  sort_by: "po_date",
  sort_order: "desc",
});
```

and replace the loader assertion with:

```ts
expect(openLinesQueryMock).toHaveBeenCalledWith({
  category: "FRAGRANCE",
  page: 1,
  take: 25,
  sort_by: "po_date",
  sort_order: "desc",
});
expect(listQueryMock).not.toHaveBeenCalled();
```

In `po-filters.test.tsx`, delete the three status-interaction tests and the status-options test, remove `status`/`setStatus` from `buildTable`, and add:

```tsx
test("status control is absent in both Open and Draft modes", () => {
  const { unmount } = render(<PurchaseOrderFilters table={buildTable({ mode: "open" })} />, { wrapper });
  openFilterDialog();
  expect(screen.queryByRole("combobox", { name: /status/i })).toBeNull();
  unmount();
  render(<PurchaseOrderFilters table={buildTable({ mode: "draft" })} />, { wrapper });
  openFilterDialog();
  expect(screen.queryByRole("combobox", { name: /status/i })).toBeNull();
});
```

Update the Open scope copy assertion from `/semua po non-draft/i` to `/rm dengan po open/i`.

In `use.po.test.tsx`, replace the Open status tests with:

```tsx
test("open mode builds the Open-line query without a status field", () => {
  const { result } = renderHook(
    () => usePurchaseOrderTableState({ mode: "open", searchValues: { category: "LOCAL", page: 2 }, onPatch: vi.fn() }),
    { wrapper },
  );
  expect(result.current.queryParams).toMatchObject({ category: "LOCAL", page: 2, take: 25 });
  expect("status" in result.current.queryParams).toBe(false);
});
```

In `index.test.tsx`, mock `listOpenLines` separately and update Open fixtures to the Open-line shape. Assert that Open calls `listOpenLines`, renders `Alcohol`, `RM-001`, and `120 / 40 / 80 KG`, while Draft calls `list` and still renders the PO-row table/create button.

- [ ] **Step 2: Run affected tests and verify RED**

Run: `bunx --cwd apps/web vitest run src/test/purchase/po/routes.test.ts src/test/purchase/po/use.po.test.tsx src/test/purchase/po/components/index.test.tsx src/test/purchase/po/components/po-filters.test.tsx`

Expected: FAIL because Open routes still validate `QueryPurchaseOrderSchema`, loaders still call `poQueries.list`, page rendering still uses PO rows, and the status control remains.

- [ ] **Step 3: Make table state query-type-aware and remove status state**

In `use.po.ts`, import `QueryPurchaseOrderOpenLinesDTO`. Remove `status`, `setStatus`, and `applyFilters.status` from the table state. Replace the single table-state type with this discriminated union so callers never cast the query:

```ts
type PurchaseOrderTableStateBase = {
  search: string;
  setSearch: (value: string) => void;
  supplierSlug: string | undefined;
  setSupplierSlug: (slug: string | null) => void;
  poMonth: number | undefined;
  poYear: number | undefined;
  period: { month: number; year: number } | undefined;
  setPoPeriod: (month: number | null, year: number | null) => void;
  applyFilters: (next: {
    supplierSlug?: string | null;
    poMonth?: number | null;
    poYear?: number | null;
  }) => void;
  page: number;
  setPage: (page: number) => void;
  take: number;
  setTake: (take: number) => void;
};

export type PurchaseOrderTableState = PurchaseOrderTableStateBase & (
  | { mode: "open"; queryParams: QueryPurchaseOrderOpenLinesDTO }
  | { mode: "draft"; queryParams: QueryPurchaseOrderDTO }
);

type PurchaseOrderTableStateParams =
  | {
      mode: "open";
      searchValues: QueryPurchaseOrderOpenLinesDTO;
      onPatch: (next: Partial<QueryPurchaseOrderOpenLinesDTO>) => void;
    }
  | {
      mode: "draft";
      searchValues: Partial<QueryPurchaseOrderDTO>;
      onPatch: (next: Partial<QueryPurchaseOrderDTO>) => void;
    };
```

Change `usePurchaseOrderTableState` to accept `PurchaseOrderTableStateParams`. Keep the existing debounce, period, supplier, and pagination implementation, but move the final return into explicit mode branches. In both branches, `patch` calls `params.onPatch({ ...next, page: 1 })` with the branch's own DTO type. Remove status from `applyFilters`, then return these exact branch-specific query shapes:

```ts
if (params.mode === "open") {
  return {
    ...commonState,
    mode: "open",
    queryParams: {
      category: params.searchValues.category,
      search: params.searchValues.search,
      supplier_slug: params.searchValues.supplier_slug,
      po_month: poMonth,
      po_year: poYear,
      page,
      take,
      sort_by: params.searchValues.sort_by ?? "po_date",
      sort_order: params.searchValues.sort_order ?? "desc",
    },
  };
}

return {
  ...commonState,
  mode: "draft",
  queryParams: {
    ...params.searchValues,
    page,
    take,
    po_month: poMonth,
    po_year: poYear,
    status: "DRAFT",
    sort_by: params.searchValues.sort_by ?? "po_date",
    sort_order: params.searchValues.sort_order ?? "desc",
  },
};
```

Every Open route's `validateSearch` supplies required `category`; there is no fallback category and therefore no accidental cross-category request. Update `PurchaseOrderListPage` props to a discriminated union as well:

```ts
type PurchaseOrderListPageProps =
  | {
      mode: "open";
      category: PurchaseOrderCategory;
      onPatchSearch: (next: Partial<QueryPurchaseOrderOpenLinesDTO>) => void;
    }
  | {
      mode: "draft";
      category: PurchaseOrderCategory;
      onPatchSearch: (next: Partial<QueryPurchaseOrderDTO>) => void;
    };
```

Keep hook order unconditional by making `PurchaseOrderListPage` a hook-free dispatcher:

```tsx
export function PurchaseOrderListPage(props: PurchaseOrderListPageProps) {
  return props.mode === "open"
    ? <PurchaseOrderOpenListPage {...props} />
    : <PurchaseOrderDraftListPage {...props} />;
}
```

`PurchaseOrderOpenListPage` calls `useSearch({ strict: false })` as `QueryPurchaseOrderOpenLinesDTO`, then calls `usePurchaseOrderTableState` with `mode: "open"`. `PurchaseOrderDraftListPage` does the same with `QueryPurchaseOrderDTO` and `mode: "draft"`. Both pass their table state into a private shared `PurchaseOrderListLayout` containing the existing heading/filter/card shell. Do not make Open `category` optional; update Open tests to pass `category="LOCAL"`.

- [ ] **Step 4: Route Open and Draft through separate query components**

In `components/index.tsx`, import `usePurchaseOrderOpenLinesQuery`, both new renderers, and the Open-line query DTO. Extract the current data/render block to `PurchaseOrderDocumentList` for Draft, and add this Open branch:

```tsx
function PurchaseOrderOpenLineList({
  query,
  table,
}: {
  query: QueryPurchaseOrderOpenLinesDTO;
  table: PurchaseOrderTableState;
}) {
  const { data, meta, isLoading, isError, refetch } = usePurchaseOrderOpenLinesQuery(query);
  if (isLoading && data.length === 0) return <PurchaseOrderListSkeleton />;
  if (isError) return <PurchaseOrderListError onRetry={refetch} />;
  if (data.length === 0) return <PurchaseOrderEmptyState title="Tidak ada RM dengan PO Open" hint="Sesuaikan pencarian atau filter." />;
  return (
    <>
      <div className="hidden lg:block">
        <PurchaseOrderOpenLinesTable rows={data} total={meta?.total ?? 0} page={table.page} pageSize={table.take} onPageChange={table.setPage} onPageSizeChange={table.setTake} />
      </div>
      <div className="grid gap-3 lg:hidden">
        {data.map((line) => <PurchaseOrderOpenLinesCard key={`${line.po_slug}:${line.rm.slug}`} line={line} />)}
      </div>
    </>
  );
}
```

Inside `PurchaseOrderListPage`, remove the unconditional `usePurchaseOrderQuery` call and old `rows` memo. In `CardContent`, render:

```tsx
{table.mode === "open" ? (
  <PurchaseOrderOpenLineList
    query={table.queryParams}
    table={table}
  />
) : (
  <PurchaseOrderDocumentList
    query={table.queryParams}
    table={table}
  />
)}
```

- [ ] **Step 5: Switch Open search parsing and loaders**

Replace `open-route.tsx` imports/validation/navigation with:

```tsx
import { useNavigate } from "@tanstack/react-router";
import {
  QueryPurchaseOrderOpenLinesSchema,
  type QueryPurchaseOrderOpenLinesDTO,
} from "@erp/shared/purchase/po/open-lines.schema";
import { PurchaseOrderListPage } from ".";
import { purchaseOrderOpenRoute, type PurchaseOrderCategory } from "../po-permissions";

export const validatePurchaseOrderOpenSearch = (category: PurchaseOrderCategory, search: Record<string, unknown>) =>
  QueryPurchaseOrderOpenLinesSchema.parse({ page: 1, take: 25, sort_by: "po_date", sort_order: "desc", ...search, category });

export function PurchaseOrderOpenPage({ category }: { category: PurchaseOrderCategory }) {
  const navigate = useNavigate();
  return <PurchaseOrderListPage mode="open" category={category} onPatchSearch={(next) => void navigate({
    to: purchaseOrderOpenRoute[category],
    search: (current) => QueryPurchaseOrderOpenLinesSchema.parse({ ...current, ...next, category }) satisfies QueryPurchaseOrderOpenLinesDTO,
  })} />;
}
```

In all three category route files, replace:

```ts
poQueries.list(deps.search)
```

with:

```ts
poQueries.openLines(deps.search)
```

- [ ] **Step 6: Delete status UI and correct Open copy**

In `po-filter-dialog.tsx`, delete imports `SelectFilter`, `PurchaseOrderStatus`, all status constants/type guards, the status JSX block, `table.setStatus(null)`, and the status entry in `activeCount`. Change the subtitle to `Saring berdasarkan supplier`; retain supplier and period behavior unchanged.

In `po-filters.tsx`, change only the mode label:

```tsx
{table.mode === "draft" ? "Hanya draft" : "RM dengan PO open"}
```

- [ ] **Step 7: Run frontend tests, typecheck, and security review**

Run: `bunx --cwd apps/web vitest run src/test/purchase/po/routes.test.ts src/test/purchase/po/use.po.test.tsx src/test/purchase/po/components/index.test.tsx src/test/purchase/po/components/po-filters.test.tsx src/test/purchase/po/components/po-open-lines.test.tsx && bun run --cwd apps/web check`

Expected: all focused tests PASS and frontend convention/architecture/type checks exit 0.

Security gate: confirm no token/storage/redirect/env/HTML changes; existing route `beforeLoad` guards remain unchanged; PO links are built from typed `po_slug` through TanStack Router; backend remains the authorization boundary.

- [ ] **Step 8: Commit Open-page wiring**

```bash
git add apps/web/src/features/purchase/po/use.po.ts apps/web/src/features/purchase/po/components/index.tsx apps/web/src/features/purchase/po/components/open-route.tsx apps/web/src/features/purchase/po/components/po-filter-dialog.tsx apps/web/src/features/purchase/po/components/po-filters.tsx "apps/web/src/app/(application)/purchase/po/fragrance/index.tsx" "apps/web/src/app/(application)/purchase/po/import/index.tsx" "apps/web/src/app/(application)/purchase/po/local/index.tsx" apps/web/src/test/purchase/po
git commit -m "feat(purchase): use RM-line rows on Open PO pages"
```

---

### Task 8: Full Verification and Manual Acceptance

**REQUIRED SKILL:** `verification-before-completion`, `requesting-code-review`, `backend-code-review`, `frontend-code-review`, `backend-security-review`, `frontend-security-review`

**Files:** none unless verification exposes a defect; fix defects in their owning task files and rerun the failing gate.

- [ ] **Step 1: Verify the shared package**

Run: `bun run --cwd packages/shared gate`

Expected: convention checks, typecheck, and all shared tests PASS.

- [ ] **Step 2: Verify focused backend behavior**

Run: `bun test --cwd apps/api src/test/purchase/po/open-lines/open-lines.service.test.ts src/test/purchase/po/po.routes.test.ts && bun run --cwd apps/api gate`

Expected: Open-line service/HTTP suites PASS; backend convention, architecture, and type checks PASS.

- [ ] **Step 3: Verify focused and full frontend behavior**

Run: `bunx --cwd apps/web vitest run src/test/purchase/po/po.service.test.ts src/test/purchase/po/po.queries.test.ts src/test/purchase/po/use.po.test.tsx src/test/purchase/po/routes.test.ts src/test/purchase/po/components/po-open-lines.test.tsx src/test/purchase/po/components/index.test.tsx src/test/purchase/po/components/po-filters.test.tsx && bun run --cwd apps/web gate`

Expected: focused Purchase tests and the full frontend gate PASS.

- [ ] **Step 4: Verify the monorepo gate**

Run: `bun run gate`

Expected: Turbo reports successful gates for all affected workspaces.

- [ ] **Step 5: Perform manual browser acceptance**

Run API and web development processes with the repository's existing dev commands. For each `/purchase/po/{fragrance,import,local}` page, verify:

1. Only the requested category appears.
2. Each open RM+PO line is a separate row; the same RM on two POs appears twice.
3. Columns are Kode PO, RM, Supplier, Status, Tanggal PO, and Order/Terima/Open.
4. Kode PO opens `/purchase/po/$slug`.
5. Search independently matches RM code, RM name, and PO number.
6. Supplier and PO month/year filters work; no status selector appears.
7. Pagination counts lines, not PO documents.
8. Mobile width shows cards with the same identity/status/quantity content.
9. Empty filters show `Tidak ada RM dengan PO Open`.
10. `/purchase/draft/{fragrance,import,local}` still uses the old PO-document rows, candidate card, and create action.

- [ ] **Step 6: Review the complete branch diff**

Run: `git status --short && git diff --check && git diff dev...HEAD --stat`

Expected: no whitespace errors; only files listed in this plan (plus generated route-tree output if the existing Vite/TanStack command updates it) are changed. Run backend and frontend code-review skills against the complete branch and resolve blocking findings before completion.

No final commit is prescribed here: commit only concrete fixes discovered by verification, using a scoped Conventional Commit message.

---

## Backend SOP Compliance

| Rule (ID) | Applies? | Plan enforcement |
|---|---|---|
| Schema in `@erp/shared` only — BE re-exports (R005 / CS1) | yes | Task 1 owns the only `z.object`; Task 2 backend schema is one re-export. |
| Schema 4-pair + Iron Law (R005) | N/A | GET list needs only Query+Response base pairs; there is no body or route param. |
| Mutation handler logActivity (R002) | N/A | Read-only GET. |
| ≥2 mutations → `$transaction` (R003) | N/A | No mutations. |
| Single mutation try/catch (R007) | N/A | No mutations. |
| ApiResponse not `c.json` (R004) | yes | Task 3 uses named `sendSuccess(..., 200)`. |
| Route default export (R006) | yes | Task 3 default-exports `openLinesRoute`. |
| DB-isolation — only service touches prisma (D1) | yes | Prisma is imported only by `open-lines.service.ts`. |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | yes | New sibling follows schema/service/controller/route naming and route→controller→service direction; only existing same-feature permission registry is shared. |
| Index design (backend-database) | yes | No schema change; existing indexed relation/filter columns are reused. |
| Raw SQL safety (backend-service §B) | yes | Task 2 uses typed `$queryRaw`, `Prisma.sql` values, and closed enum-derived sort fragments. |
| HTTP status codes (backend-controller-routes) | yes | 200 read, 400 Zod, 403 permission; no manual 500. |
| Type safety — no any, `Record<string, any>`, bare `Function` (R001) | yes | Explicit DTO/pagination/raw row types throughout. |
| No `z.coerce.*` — strict contract + shared validated boundary helpers (R009/F007) | yes | Task 1 uses `zQueryNumber`/`zDate`. |
| Testing — unit + integration (backend-testing) | yes | Tasks 2 and 3 add real-DB service and HTTP parse tests. |
| Import pipeline (backend-import-pipeline) | N/A | No import. |
| Export CSV (backend-export-csv) | N/A | No export. |

## Frontend SOP Compliance

| Rule (ID) | Applies? | Plan enforcement |
|---|---|---|
| Type safety — no any, as any, `Record<string, any>`, bare `Function` (F001) | yes | Shared DTOs type every service/query/hook/component boundary; tests may use normal mock casts only. |
| Return type `unknown` — use specific DTO (F006) | yes | Service returns exact generic `PaginatedResponse`; no exported unknown. |
| Mutation-hook naming (F002) | N/A | Read-only `usePurchaseOrderOpenLinesQuery`. |
| Component ≤400 lines (F003, advisory) | yes | Table/card are focused files; existing page stays below ceiling after extraction. |
| `useMutation` explicit generic (F004) | N/A | No mutation added. |
| No schema mirror — import from `@erp/shared` (F005, BLOCKING) | yes | All FE files import `open-lines.schema`; no local schema file. |
| No `z.coerce.*` — strict contract, FE converts at form boundary (F007, BLOCKING) | yes | Open URL state parses through the shared boundary schema. |
| No cross-feature `.service.ts` import (FS1) | yes | New transport stays in Purchase PO service. Existing supplier query reuse remains unchanged. |
| Layer direction (FL1-FL3) | yes | Shared schema → service → query options → hook → component/route. |
| Leaf-prefix naming (FN1) | yes | New files use `po-open-lines-*` beside existing `po-list-*` files. |

## Self-Review

**Spec coverage:** §1–4 map to Tasks 1–3 and 5–7; §5 error states are covered by route/page tests; §6 test matrix is covered by shared/service/HTTP/data/UI suites; §7 non-goals are explicit Global Constraints; §8 fork point is explicit; §9–10 are carried into both SOP tables and task skills.

**Placeholder scan:** no deferred implementation markers or repeat-by-reference steps. Fixture construction in Task 2 is anchored to exact named rows and arithmetic while deliberately reusing the repository's established real-DB shape rather than introducing test scaffolding.

**Type consistency:** `QueryPurchaseOrderOpenLinesDTO`, `ResponsePurchaseOrderOpenLineDTO`, `listOpenLines`, `purchasePoKeys.openLines`, `poQueries.openLines`, and `usePurchaseOrderOpenLinesQuery` use identical names and row fields in every task. `po_slug`/`rm.slug` form the UI key; pagination always counts eligible lines.

**Deliberate simplification:** no shared CTE abstraction with Open-by-RM and no new database index/migration. Add either only when query plans or a third consumer demonstrate the need.

---

## Execution Handoff

Plan complete and saved to `docs/superpowers/plans/2026-09-03-po-open-by-rm-list.md`. Two execution options:

1. **Subagent-Driven (recommended)** — dispatch Task 1 first, then backend and frontend tracks in parallel with a fresh worker and review between tasks.
2. **Inline Execution** — execute in this session with `executing-plans`, using checkpoints after the contract, each track, and final gates.

Which approach?
