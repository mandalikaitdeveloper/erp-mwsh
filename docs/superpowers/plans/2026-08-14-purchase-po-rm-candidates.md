# Purchase PO — RM Order Candidates & Add-to-Draft Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add an "RM Order Candidates" card to the PO Open list page showing RMs approved for purchase this month, a supplier-comparison detail dialog per RM, and an "Add to PO" action that creates or appends to a DRAFT Purchase Order for the chosen supplier.

**Architecture:** Two new read-only GET endpoints in a self-contained `purchase/po/rm-candidates` backend feature, querying `RMWorkOrder` and `SupplierMaterial` directly (no dependency on `forecast/rm` or `inventory/rm` services). The frontend adds a matching `rm-candidates` feature that renders the card + dialog and composes the **existing, unmodified** PO list/detail/create/replace calls to implement "Add to PO".

**Tech Stack:** Hono + Prisma + Bun (backend), TanStack Start + React 19 + TanStack Query + Zod (frontend), `bun test` / Vitest+RTL for tests.

**Spec:** `docs/superpowers/specs/2026-08-14-purchase-po-rm-candidates-design.md`

---

## Global Constraints

- **Contract-first fork point:** Task 1 (shared Zod schema in `@erp/shared`) is the only true fork point. Once it is committed, **Backend Track (Tasks 2-4) and Frontend Track (Tasks 5-10) run in parallel** — the frontend never waits for the backend service/controller/route to exist; it only imports DTOs from `@erp/shared` and mocks `apiFetch` in tests. Task 11 (final manual E2E) is the only step that needs both tracks merged.
- **No new permission key.** Both new GET endpoints use `purchase:po:read`. "Add to PO" reuses the existing `purchase:po:create`-gated create/replace endpoints unchanged.
- **No new Prisma model/migration.** All queries read `RMWorkOrder`, `RawMaterial`, `SupplierMaterial`, `Supplier` — already indexed for these lookups (see spec §5).
- **Do not import `rm-forecast.service.ts` or `rm.service.ts`** from the new backend service. Query Prisma directly. This is the explicit point of the design (spec §1, §4).
- Every backend task file cites its **REQUIRED SKILL** per root `CLAUDE.md`; same for frontend tasks.

---

## File Structure

**Shared contract:**
- Create: `packages/shared/src/purchase/po/rm-candidates.schema.ts`

**Backend** (`apps/api/src/modules/application/purchase/po/rm-candidates/`):
- Create: `rm-candidates.schema.ts` — re-exports from `@erp/shared`
- Create: `rm-candidates.service.ts` — `listCandidates`, `listSuppliersForRm`
- Create: `rm-candidates.controller.ts` — `listCandidatesHandler`, `listSuppliersHandler`
- Create: `rm-candidates.route.ts` — Hono sub-router, default export
- Modify: `apps/api/src/modules/application/purchase/po/po.route.ts` — mount at `/rm-candidates`
- Test: `apps/api/src/test/purchase/po/rm-candidates/rm-candidates.service.test.ts`
- Test: `apps/api/src/test/purchase/po/rm-candidates/rm-candidates.routes.test.ts`

**Frontend** (`apps/web/src/features/purchase/po/rm-candidates/`):
- Create: `rm-candidates.service.ts` — `apiFetch` wrappers
- Create: `rm-candidates.queries.ts` — `queryOptions` factories
- Create: `use.rm-candidates.ts` — `useRmCandidates`, `useRmCandidateSuppliers`, `useActionAddRmCandidateToPo`
- Create: `components/rm-candidates-card.tsx` — `RmOrderCandidatesCard`
- Create: `components/rm-supplier-compare-dialog.tsx` — `RmSupplierCompareDialog`
- Modify: `apps/web/src/features/purchase/po/components/index.tsx` — render the card
- Test: `apps/web/src/test/purchase/po/rm-candidates/rm-candidates.service.test.ts`
- Test: `apps/web/src/test/purchase/po/rm-candidates/use.rm-candidates.test.tsx`
- Test: `apps/web/src/test/purchase/po/rm-candidates/components/rm-candidates-card.test.tsx`
- Test: `apps/web/src/test/purchase/po/rm-candidates/components/rm-supplier-compare-dialog.test.tsx`

---

## Task 1: Shared Zod Contract

**REQUIRED SKILL:** `backend-schema-dto` (shared schema conventions apply regardless of which side authors the file)

**Files:**
- Create: `packages/shared/src/purchase/po/rm-candidates.schema.ts`
- Test: `packages/shared/src/purchase/po/rm-candidates.schema.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
// packages/shared/src/purchase/po/rm-candidates.schema.test.ts
import { describe, expect, test } from "bun:test";
import {
    ParamPurchaseRmCandidateSchema,
    QueryPurchaseRmCandidateSchema,
    ResponsePurchaseRmCandidateSchema,
    ResponsePurchaseRmSupplierCompareSchema,
} from "./rm-candidates.schema";

describe("rm-candidates schema", () => {
    test("QueryPurchaseRmCandidateSchema accepts empty query and coerces month/year", () => {
        expect(QueryPurchaseRmCandidateSchema.parse({})).toEqual({});
        expect(QueryPurchaseRmCandidateSchema.parse({ month: "8", year: "2026" })).toEqual({
            month: 8,
            year: 2026,
        });
    });

    test("QueryPurchaseRmCandidateSchema rejects month out of range", () => {
        expect(() => QueryPurchaseRmCandidateSchema.parse({ month: 13 })).toThrow();
    });

    test("ResponsePurchaseRmCandidateSchema parses a full row", () => {
        const row = {
            rm_slug: "rm-a",
            rm_code: "RM-A",
            rm_name: "RM A",
            uom: "KG",
            month: 8,
            year: 2026,
            approved_qty: 100,
        };
        expect(ResponsePurchaseRmCandidateSchema.parse(row)).toEqual(row);
    });

    test("ParamPurchaseRmCandidateSchema requires non-empty rm_slug", () => {
        expect(() => ParamPurchaseRmCandidateSchema.parse({ rm_slug: "" })).toThrow();
        expect(ParamPurchaseRmCandidateSchema.parse({ rm_slug: "rm-a" })).toEqual({ rm_slug: "rm-a" });
    });

    test("ResponsePurchaseRmSupplierCompareSchema parses suppliers array", () => {
        const payload = {
            rm_slug: "rm-a",
            rm_code: "RM-A",
            rm_name: "RM A",
            uom: "KG",
            suppliers: [
                {
                    supplier_slug: "sup-a",
                    supplier_code: "SUP-A",
                    supplier_name: "Supplier A",
                    currency: "IDR",
                    unit_price: 1000,
                    min_buy: 10,
                    lead_time: 7,
                    is_preferred: true,
                },
            ],
        };
        expect(ResponsePurchaseRmSupplierCompareSchema.parse(payload)).toEqual(payload);
    });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `bun test packages/shared/src/purchase/po/rm-candidates.schema.test.ts`
Expected: FAIL — `Cannot find module './rm-candidates.schema'`

- [ ] **Step 3: Write the schema**

```ts
// packages/shared/src/purchase/po/rm-candidates.schema.ts
import { z } from "zod";
import { SupplierCurrency } from "../../enums";

export const QueryPurchaseRmCandidateSchema = z.object({
    month: z.coerce.number().int().min(1).max(12).optional(),
    year: z.coerce.number().int().min(2000).max(2100).optional(),
});
export type QueryPurchaseRmCandidateDTO = z.input<typeof QueryPurchaseRmCandidateSchema>;

export const ResponsePurchaseRmCandidateSchema = z.object({
    rm_slug: z.string(),
    rm_code: z.string().nullable(),
    rm_name: z.string(),
    uom: z.string().nullable(),
    month: z.number().int(),
    year: z.number().int(),
    approved_qty: z.number(),
});
export type ResponsePurchaseRmCandidateDTO = z.infer<typeof ResponsePurchaseRmCandidateSchema>;

export const ParamPurchaseRmCandidateSchema = z.object({
    rm_slug: z.string().trim().min(1).max(255),
});
export type ParamPurchaseRmCandidateDTO = z.input<typeof ParamPurchaseRmCandidateSchema>;

export const ResponsePurchaseRmSupplierCompareItemSchema = z.object({
    supplier_slug: z.string(),
    supplier_code: z.string().nullable(),
    supplier_name: z.string(),
    currency: z.enum(SupplierCurrency),
    unit_price: z.number(),
    min_buy: z.number().nullable(),
    lead_time: z.number().nullable(),
    is_preferred: z.boolean(),
});
export type ResponsePurchaseRmSupplierCompareItemDTO = z.infer<typeof ResponsePurchaseRmSupplierCompareItemSchema>;

export const ResponsePurchaseRmSupplierCompareSchema = z.object({
    rm_slug: z.string(),
    rm_code: z.string().nullable(),
    rm_name: z.string(),
    uom: z.string().nullable(),
    suppliers: z.array(ResponsePurchaseRmSupplierCompareItemSchema),
});
export type ResponsePurchaseRmSupplierCompareDTO = z.infer<typeof ResponsePurchaseRmSupplierCompareSchema>;
```

- [ ] **Step 4: Run test to verify it passes**

Run: `bun test packages/shared/src/purchase/po/rm-candidates.schema.test.ts`
Expected: PASS (5 tests)

- [ ] **Step 5: Commit**

```bash
git add packages/shared/src/purchase/po/rm-candidates.schema.ts packages/shared/src/purchase/po/rm-candidates.schema.test.ts
git commit -m "feat(shared): add RM order-candidate + supplier-compare schema"
```

---

## BACKEND TRACK (Tasks 2-4) — parallel with Frontend Track once Task 1 is committed

## Task 2: Backend Schema Re-export

**REQUIRED SKILL:** `backend-schema-dto`

**Files:**
- Create: `apps/api/src/modules/application/purchase/po/rm-candidates/rm-candidates.schema.ts`

- [ ] **Step 1: Write the re-export file**

```ts
// apps/api/src/modules/application/purchase/po/rm-candidates/rm-candidates.schema.ts
export * from "@erp/shared/purchase/po/rm-candidates.schema";
```

- [ ] **Step 2: Verify it type-checks**

Run: `cd apps/api && bun run typecheck`
Expected: no new errors referencing `rm-candidates.schema.ts`

- [ ] **Step 3: Commit**

```bash
git add apps/api/src/modules/application/purchase/po/rm-candidates/rm-candidates.schema.ts
git commit -m "feat(api): re-export RM candidates schema from shared"
```

---

## Task 3: Backend Service

**REQUIRED SKILL:** `backend-service`, `backend-type-safety`

**Files:**
- Create: `apps/api/src/modules/application/purchase/po/rm-candidates/rm-candidates.service.ts`
- Test: `apps/api/src/test/purchase/po/rm-candidates/rm-candidates.service.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
// apps/api/src/test/purchase/po/rm-candidates/rm-candidates.service.test.ts
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../../config/prisma.js";
import {
    listCandidates,
    listSuppliersForRm,
} from "../../../../modules/application/purchase/po/rm-candidates/rm-candidates.service.js";
import { NotFoundError } from "../../../../lib/errors.js";

const RM_ID = "rm-cand-svc-001";
const RM_SLUG = "rm-cand-svc-001";
const ACTOR = "rm-candidates-svc@test.local";

let supplierIdA = 0;
let supplierIdB = 0;
let workOrderId = 0;

async function cleanup() {
    await prisma.supplierMaterial.deleteMany({ where: { raw_material_id: RM_ID } });
    if (workOrderId) {
        await prisma.rMWorkOrder.deleteMany({ where: { id: workOrderId } });
        workOrderId = 0;
    }
    await prisma.rawMaterial.deleteMany({ where: { id: RM_ID } });
    if (supplierIdA) {
        await prisma.supplier.delete({ where: { id: supplierIdA } });
        supplierIdA = 0;
    }
    if (supplierIdB) {
        await prisma.supplier.delete({ where: { id: supplierIdB } });
        supplierIdB = 0;
    }
}

beforeEach(async () => {
    await cleanup();
    const rm = await prisma.rawMaterial.create({
        data: { id: RM_ID, slug: RM_SLUG, barcode: "RM-CAND-SVC", name: "RM Candidate Svc", is_others: false, updated_by: ACTOR },
    });
    const supplierA = await prisma.supplier.create({
        data: { code: "CAND-SUP-A", slug: "cand-svc-supplier-a", name: "Candidate Supplier A", source: "LOCAL", currency: "IDR", updated_by: ACTOR },
    });
    const supplierB = await prisma.supplier.create({
        data: { code: "CAND-SUP-B", slug: "cand-svc-supplier-b", name: "Candidate Supplier B", source: "LOCAL", currency: "IDR", updated_by: ACTOR },
    });
    supplierIdA = supplierA.id;
    supplierIdB = supplierB.id;
    await prisma.supplierMaterial.create({
        data: { supplier_id: supplierA.id, raw_material_id: rm.id, unit_price: 1500, min_buy: 20, lead_time: 10, is_preferred: true },
    });
    await prisma.supplierMaterial.create({
        data: { supplier_id: supplierB.id, raw_material_id: rm.id, unit_price: 1200, min_buy: 5, lead_time: 3, is_preferred: false },
    });
    const wo = await prisma.rMWorkOrder.create({
        data: { rm_id: RM_ID, month: 8, year: 2026, quantity: 250, status: "APPROVED", approved_by: ACTOR, approved_at: new Date(), created_by: ACTOR },
    });
    workOrderId = wo.id;
});

afterEach(cleanup);

describe("rm-candidates.service", () => {
    test("listCandidates returns approved work orders for the given month/year", async () => {
        const rows = await listCandidates({ month: 8, year: 2026 });
        const row = rows.find((r) => r.rm_slug === RM_SLUG);
        expect(row).toBeDefined();
        expect(row?.approved_qty).toBe(250);
        expect(row?.rm_name).toBe("RM Candidate Svc");
    });

    test("listCandidates excludes a different month/year", async () => {
        const rows = await listCandidates({ month: 1, year: 2026 });
        expect(rows.find((r) => r.rm_slug === RM_SLUG)).toBeUndefined();
    });

    test("listSuppliersForRm sorts suppliers by unit_price ascending", async () => {
        const result = await listSuppliersForRm(RM_SLUG);
        expect(result.rm_slug).toBe(RM_SLUG);
        expect(result.suppliers.map((s) => s.supplier_slug)).toEqual([
            "cand-svc-supplier-b",
            "cand-svc-supplier-a",
        ]);
        expect(result.suppliers[0]?.unit_price).toBe(1200);
        expect(result.suppliers[1]?.is_preferred).toBe(true);
    });

    test("listSuppliersForRm throws NotFoundError for an unknown rm slug", async () => {
        await expect(listSuppliersForRm("no-such-rm")).rejects.toBeInstanceOf(NotFoundError);
    });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `bun test apps/api/src/test/purchase/po/rm-candidates/rm-candidates.service.test.ts`
Expected: FAIL — `Cannot find module '.../rm-candidates.service.js'`

- [ ] **Step 3: Write the service**

```ts
// apps/api/src/modules/application/purchase/po/rm-candidates/rm-candidates.service.ts
import prisma from "../../../../../config/prisma.js";
import { NotFoundError } from "../../../../../lib/errors.js";
import type {
    QueryPurchaseRmCandidateDTO,
    ResponsePurchaseRmCandidateDTO,
    ResponsePurchaseRmSupplierCompareDTO,
} from "./rm-candidates.schema.js";

export const listCandidates = async (
    query: QueryPurchaseRmCandidateDTO,
): Promise<ResponsePurchaseRmCandidateDTO[]> => {
    const now = new Date();
    const month = query.month ?? now.getMonth() + 1;
    const year = query.year ?? now.getFullYear();

    const rows = await prisma.rMWorkOrder.findMany({
        where: { status: "APPROVED", month, year, rm: { deleted_at: null } },
        include: { rm: { include: { unit: true } } },
        orderBy: { rm: { name: "asc" } },
    });

    return rows.map((row) => ({
        rm_slug: row.rm.slug,
        rm_code: row.rm.barcode,
        rm_name: row.rm.name,
        uom: row.rm.unit?.name ?? null,
        month: row.month,
        year: row.year,
        approved_qty: Number(row.quantity),
    }));
};

export const listSuppliersForRm = async (
    rmSlug: string,
): Promise<ResponsePurchaseRmSupplierCompareDTO> => {
    const rm = await prisma.rawMaterial.findFirst({
        where: { slug: rmSlug, deleted_at: null },
        include: {
            unit: true,
            supplier_materials: { include: { supplier: true } },
        },
    });
    if (!rm) throw new NotFoundError("Raw Material tidak ditemukan");

    const suppliers = rm.supplier_materials
        .filter((sm) => sm.supplier.deleted_at === null)
        .map((sm) => ({
            supplier_slug: sm.supplier.slug,
            supplier_code: sm.supplier.code,
            supplier_name: sm.supplier.name,
            currency: sm.supplier.currency,
            unit_price: Number(sm.unit_price),
            min_buy: sm.min_buy != null ? Number(sm.min_buy) : null,
            lead_time: sm.lead_time,
            is_preferred: sm.is_preferred,
        }))
        .sort((a, b) => a.unit_price - b.unit_price);

    return {
        rm_slug: rm.slug,
        rm_code: rm.barcode,
        rm_name: rm.name,
        uom: rm.unit?.name ?? null,
        suppliers,
    };
};
```

- [ ] **Step 4: Run test to verify it passes**

Run: `bun test apps/api/src/test/purchase/po/rm-candidates/rm-candidates.service.test.ts`
Expected: PASS (4 tests)

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/modules/application/purchase/po/rm-candidates/rm-candidates.service.ts apps/api/src/test/purchase/po/rm-candidates/rm-candidates.service.test.ts
git commit -m "feat(api): add RM candidates service (fresh query, no forecast/rm-inventory reuse)"
```

---

## Task 4: Backend Controller, Route, Mount + Integration Tests

**REQUIRED SKILL:** `backend-controller-routes`, `rbac-permissions`

**Files:**
- Create: `apps/api/src/modules/application/purchase/po/rm-candidates/rm-candidates.controller.ts`
- Create: `apps/api/src/modules/application/purchase/po/rm-candidates/rm-candidates.route.ts`
- Modify: `apps/api/src/modules/application/purchase/po/po.route.ts`
- Test: `apps/api/src/test/purchase/po/rm-candidates/rm-candidates.routes.test.ts`

- [ ] **Step 1: Write the failing integration test**

```ts
// apps/api/src/test/purchase/po/rm-candidates/rm-candidates.routes.test.ts
import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import app from "../../../../app.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import prisma from "../../../../config/prisma.js";
import { TEST_STAFF_ID } from "../../../setup.js";

const RM_ID = "rm-cand-route-001";
const RM_SLUG = "rm-cand-route-001";
const ACTOR = "rm-candidates-route@test.local";

let readToken: string;
let noPermToken: string;
let supplierId = 0;
let workOrderId = 0;

const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

async function cleanup() {
    await prisma.supplierMaterial.deleteMany({ where: { raw_material_id: RM_ID } });
    if (workOrderId) {
        await prisma.rMWorkOrder.deleteMany({ where: { id: workOrderId } });
        workOrderId = 0;
    }
    await prisma.rawMaterial.deleteMany({ where: { id: RM_ID } });
    if (supplierId) {
        await prisma.supplier.delete({ where: { id: supplierId } });
        supplierId = 0;
    }
}

beforeAll(async () => {
    readToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:read"], is_system: false, email: ACTOR });
    noPermToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: [], is_system: false, email: ACTOR });
});

beforeEach(async () => {
    await cleanup();
    const rm = await prisma.rawMaterial.create({
        data: { id: RM_ID, slug: RM_SLUG, barcode: "RM-CAND-RT", name: "RM Candidate Route", is_others: false, updated_by: ACTOR },
    });
    const supplier = await prisma.supplier.create({
        data: { code: "CAND-RT-SUP", slug: "cand-route-supplier", name: "Candidate Route Supplier", source: "LOCAL", currency: "IDR", updated_by: ACTOR },
    });
    supplierId = supplier.id;
    await prisma.supplierMaterial.create({
        data: { supplier_id: supplier.id, raw_material_id: rm.id, unit_price: 900, min_buy: 5, lead_time: 4, is_preferred: true },
    });
    const wo = await prisma.rMWorkOrder.create({
        data: { rm_id: RM_ID, month: 8, year: 2026, quantity: 60, status: "APPROVED", approved_by: ACTOR, approved_at: new Date(), created_by: ACTOR },
    });
    workOrderId = wo.id;
});

afterEach(cleanup);

describe("GET /purchase/po/rm-candidates", () => {
    test("200 with purchase:po:read, returns the seeded row", async () => {
        const res = await app.request("/api/app/purchase/po/rm-candidates?month=8&year=2026", { headers: auth(readToken) });
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(body.data.some((r: { rm_slug: string }) => r.rm_slug === RM_SLUG)).toBe(true);
    });

    test("403 without purchase:po:read", async () => {
        const res = await app.request("/api/app/purchase/po/rm-candidates", { headers: auth(noPermToken) });
        expect(res.status).toBe(403);
    });
});

describe("GET /purchase/po/rm-candidates/:rm_slug/suppliers", () => {
    test("200 with purchase:po:read, returns suppliers sorted by price", async () => {
        const res = await app.request(`/api/app/purchase/po/rm-candidates/${RM_SLUG}/suppliers`, { headers: auth(readToken) });
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(body.data.rm_slug).toBe(RM_SLUG);
        expect(body.data.suppliers).toHaveLength(1);
        expect(body.data.suppliers[0].supplier_slug).toBe("cand-route-supplier");
    });

    test("404 for an unknown rm_slug", async () => {
        const res = await app.request("/api/app/purchase/po/rm-candidates/no-such-rm/suppliers", { headers: auth(readToken) });
        expect(res.status).toBe(404);
    });

    test("403 without purchase:po:read", async () => {
        const res = await app.request(`/api/app/purchase/po/rm-candidates/${RM_SLUG}/suppliers`, { headers: auth(noPermToken) });
        expect(res.status).toBe(403);
    });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `bun test apps/api/src/test/purchase/po/rm-candidates/rm-candidates.routes.test.ts`
Expected: FAIL — 404 from the app router (route not mounted yet)

- [ ] **Step 3: Write the controller**

```ts
// apps/api/src/modules/application/purchase/po/rm-candidates/rm-candidates.controller.ts
import type { Context } from "hono";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { getValidated } from "../../../../../lib/validator.js";
import * as rmCandidatesService from "./rm-candidates.service.js";
import type { ParamPurchaseRmCandidateDTO, QueryPurchaseRmCandidateDTO } from "./rm-candidates.schema.js";

export const listCandidatesHandler = async (c: Context) => {
    const query = getValidated<QueryPurchaseRmCandidateDTO>(c, "query");
    const data = await rmCandidatesService.listCandidates(query);
    return sendSuccess(c, data, 200);
};

export const listSuppliersHandler = async (c: Context) => {
    const { rm_slug } = getValidated<ParamPurchaseRmCandidateDTO>(c, "param");
    const data = await rmCandidatesService.listSuppliersForRm(rm_slug);
    return sendSuccess(c, data, 200);
};
```

- [ ] **Step 4: Write the route**

```ts
// apps/api/src/modules/application/purchase/po/rm-candidates/rm-candidates.route.ts
import { Hono } from "hono";
import { requirePerm } from "../../../../../middleware/permission.js";
import { validate } from "../../../../../lib/validator.js";
import type { RequestUser } from "../../../../../types/index.js";
import { ParamPurchaseRmCandidateSchema, QueryPurchaseRmCandidateSchema } from "./rm-candidates.schema.js";
import { listCandidatesHandler, listSuppliersHandler } from "./rm-candidates.controller.js";

const rmCandidatesRoute = new Hono<{ Variables: { user: RequestUser } }>();

rmCandidatesRoute.get(
    "/",
    requirePerm("purchase:po:read"),
    validate("query", QueryPurchaseRmCandidateSchema, 400),
    listCandidatesHandler,
);

rmCandidatesRoute.get(
    "/:rm_slug/suppliers",
    requirePerm("purchase:po:read"),
    validate("param", ParamPurchaseRmCandidateSchema, 400),
    listSuppliersHandler,
);

export default rmCandidatesRoute;
```

- [ ] **Step 5: Mount the sub-router in `po.route.ts`**

In `apps/api/src/modules/application/purchase/po/po.route.ts`, add the import next to the existing `receiptRoute` import and mount it **before** the generic `poRoute.get("/:slug", ...)` line so the literal `/rm-candidates` segment isn't shadowed by the `:slug` param route:

```ts
// add near the top, alongside the receiptRoute import
import rmCandidatesRoute from "./rm-candidates/rm-candidates.route.js";
```

```ts
// add immediately after `poRoute.route("/", receiptRoute);`
poRoute.route("/rm-candidates", rmCandidatesRoute);
```

- [ ] **Step 6: Run test to verify it passes**

Run: `bun test apps/api/src/test/purchase/po/rm-candidates/rm-candidates.routes.test.ts`
Expected: PASS (5 tests)

- [ ] **Step 7: Run the full backend test suite to check for regressions**

Run: `cd apps/api && bun test`
Expected: PASS, including `apps/api/src/test/purchase/po/po.routes.test.ts` (unaffected — `/rm-candidates` mounted before `/:slug`)

- [ ] **Step 8: Commit**

```bash
git add apps/api/src/modules/application/purchase/po/rm-candidates/rm-candidates.controller.ts apps/api/src/modules/application/purchase/po/rm-candidates/rm-candidates.route.ts apps/api/src/modules/application/purchase/po/po.route.ts apps/api/src/test/purchase/po/rm-candidates/rm-candidates.routes.test.ts
git commit -m "feat(api): mount RM candidates routes under purchase/po"
```

---

## FRONTEND TRACK (Tasks 5-10) — parallel with Backend Track once Task 1 is committed

## Task 5: Frontend Service

**REQUIRED SKILL:** `frontend-service`, `frontend-type-safety`

**Files:**
- Create: `apps/web/src/features/purchase/po/rm-candidates/rm-candidates.service.ts`
- Test: `apps/web/src/test/purchase/po/rm-candidates/rm-candidates.service.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
// apps/web/src/test/purchase/po/rm-candidates/rm-candidates.service.test.ts
import { describe, test, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));

import { apiFetch } from "@/lib/api";
import * as rmCandidatesService from "@/features/purchase/po/rm-candidates/rm-candidates.service";

const apiFetchMock = vi.mocked(apiFetch);

beforeEach(() => {
    apiFetchMock.mockReset();
});

describe("rm-candidates.service", () => {
    test("listCandidates calls GET /purchase/po/rm-candidates with query params", async () => {
        apiFetchMock.mockResolvedValueOnce([
            { rm_slug: "rm-a", rm_code: "RM-A", rm_name: "RM A", uom: "KG", month: 8, year: 2026, approved_qty: 100 },
        ]);
        const result = await rmCandidatesService.listCandidates({ month: 8, year: 2026 });
        expect(apiFetchMock).toHaveBeenCalledWith("/purchase/po/rm-candidates", {
            searchParams: { month: 8, year: 2026 },
        });
        expect(result).toHaveLength(1);
        expect(result[0]?.rm_slug).toBe("rm-a");
    });

    test("listSuppliers calls GET /purchase/po/rm-candidates/:rm_slug/suppliers", async () => {
        apiFetchMock.mockResolvedValueOnce({
            rm_slug: "rm-a",
            rm_code: "RM-A",
            rm_name: "RM A",
            uom: "KG",
            suppliers: [
                { supplier_slug: "sup-a", supplier_code: "SUP-A", supplier_name: "Supplier A", currency: "IDR", unit_price: 1000, min_buy: 10, lead_time: 7, is_preferred: true },
            ],
        });
        const result = await rmCandidatesService.listSuppliers("rm-a");
        expect(apiFetchMock).toHaveBeenCalledWith("/purchase/po/rm-candidates/rm-a/suppliers");
        expect(result.suppliers[0]?.supplier_slug).toBe("sup-a");
    });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd apps/web && bunx vitest run src/test/purchase/po/rm-candidates/rm-candidates.service.test.ts`
Expected: FAIL — cannot find module `@/features/purchase/po/rm-candidates/rm-candidates.service`

- [ ] **Step 3: Write the service**

```ts
// apps/web/src/features/purchase/po/rm-candidates/rm-candidates.service.ts
import { apiFetch } from "@/lib/api";
import {
    ResponsePurchaseRmCandidateSchema,
    ResponsePurchaseRmSupplierCompareSchema,
    type QueryPurchaseRmCandidateDTO,
    type ResponsePurchaseRmCandidateDTO,
    type ResponsePurchaseRmSupplierCompareDTO,
} from "@erp/shared/purchase/po/rm-candidates.schema";

const BASE = "/purchase/po/rm-candidates";

export const listCandidates = (
    query: QueryPurchaseRmCandidateDTO,
): Promise<ResponsePurchaseRmCandidateDTO[]> =>
    apiFetch<ResponsePurchaseRmCandidateDTO[]>(BASE, {
        searchParams: { month: query.month, year: query.year },
    }).then((response) => ResponsePurchaseRmCandidateSchema.array().parse(response));

export const listSuppliers = (rmSlug: string): Promise<ResponsePurchaseRmSupplierCompareDTO> =>
    apiFetch<ResponsePurchaseRmSupplierCompareDTO>(`${BASE}/${encodeURIComponent(rmSlug)}/suppliers`)
        .then((response) => ResponsePurchaseRmSupplierCompareSchema.parse(response));
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd apps/web && bunx vitest run src/test/purchase/po/rm-candidates/rm-candidates.service.test.ts`
Expected: PASS (2 tests)

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/features/purchase/po/rm-candidates/rm-candidates.service.ts apps/web/src/test/purchase/po/rm-candidates/rm-candidates.service.test.ts
git commit -m "feat(web): add RM candidates service layer"
```

---

## Task 6: Frontend Query Options

**REQUIRED SKILL:** `frontend-query-hooks`

**Files:**
- Create: `apps/web/src/features/purchase/po/rm-candidates/rm-candidates.queries.ts`

- [ ] **Step 1: Write the queries file**

```ts
// apps/web/src/features/purchase/po/rm-candidates/rm-candidates.queries.ts
import { queryOptions } from "@tanstack/react-query";
import type { QueryPurchaseRmCandidateDTO } from "@erp/shared/purchase/po/rm-candidates.schema";
import * as rmCandidatesService from "./rm-candidates.service";

export const rmCandidatesKeys = {
    all: ["purchase-po-rm-candidates"] as const,
    list: (query: QueryPurchaseRmCandidateDTO) => [...rmCandidatesKeys.all, "list", query] as const,
    suppliers: (rmSlug: string) => [...rmCandidatesKeys.all, "suppliers", rmSlug] as const,
};

export const rmCandidatesQueries = {
    list: (query: QueryPurchaseRmCandidateDTO) =>
        queryOptions({
            queryKey: rmCandidatesKeys.list(query),
            queryFn: () => rmCandidatesService.listCandidates(query),
        }),
    suppliers: (rmSlug: string) =>
        queryOptions({
            queryKey: rmCandidatesKeys.suppliers(rmSlug),
            queryFn: () => rmCandidatesService.listSuppliers(rmSlug),
        }),
};
```

- [ ] **Step 2: Type-check**

Run: `cd apps/web && bun run typecheck`
Expected: no new errors referencing `rm-candidates.queries.ts`

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/features/purchase/po/rm-candidates/rm-candidates.queries.ts
git commit -m "feat(web): add RM candidates query options"
```

---

## Task 7: Frontend Read + Action Hooks

**REQUIRED SKILL:** `frontend-query-hooks`, `frontend-type-safety`

**Files:**
- Create: `apps/web/src/features/purchase/po/rm-candidates/use.rm-candidates.ts`
- Test: `apps/web/src/test/purchase/po/rm-candidates/use.rm-candidates.test.tsx`

- [ ] **Step 1: Write the failing test**

```tsx
// apps/web/src/test/purchase/po/rm-candidates/use.rm-candidates.test.tsx
import { describe, test, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));

import { apiFetch } from "@/lib/api";
import { useActionAddRmCandidateToPo, useRmCandidateSuppliers, useRmCandidates } from "@/features/purchase/po/rm-candidates/use.rm-candidates";

const apiFetchMock = vi.mocked(apiFetch);

function wrapper({ children }: { children: ReactNode }) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeEach(() => {
    apiFetchMock.mockReset();
});

describe("useRmCandidates / useRmCandidateSuppliers", () => {
    test("useRmCandidates fetches the current-month list", async () => {
        apiFetchMock.mockResolvedValueOnce([]);
        const { result } = renderHook(() => useRmCandidates(8, 2026), { wrapper });
        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        expect(apiFetchMock).toHaveBeenCalledWith("/purchase/po/rm-candidates", {
            searchParams: { month: 8, year: 2026 },
        });
    });

    test("useRmCandidateSuppliers is disabled until rmSlug is provided", async () => {
        const { result } = renderHook(() => useRmCandidateSuppliers(null), { wrapper });
        expect(result.current.fetchStatus).toBe("idle");
        expect(apiFetchMock).not.toHaveBeenCalled();
    });
});

describe("useActionAddRmCandidateToPo", () => {
    test("creates a new draft when no DRAFT PO exists for the supplier", async () => {
        apiFetchMock
            .mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 1, query: {} }) // list DRAFT check
            .mockResolvedValueOnce({ slug: "po-new", version: 1 }); // create response (partial, parsed loosely by mock)

        const { result } = renderHook(() => useActionAddRmCandidateToPo(), { wrapper });
        await result.current.mutateAsync({
            supplier_slug: "sup-a",
            rm_slug: "rm-a",
            qty: 50,
            unit_price: 1000,
        });

        expect(apiFetchMock).toHaveBeenNthCalledWith(
            1,
            "/purchase/po",
            expect.objectContaining({ searchParams: expect.objectContaining({ status: "DRAFT", supplier_slug: "sup-a" }) }),
        );
        expect(apiFetchMock).toHaveBeenNthCalledWith(
            2,
            "/purchase/po",
            expect.objectContaining({ method: "POST" }),
        );
    });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd apps/web && bunx vitest run src/test/purchase/po/rm-candidates/use.rm-candidates.test.tsx`
Expected: FAIL — cannot find module `@/features/purchase/po/rm-candidates/use.rm-candidates`

- [ ] **Step 3: Write the hooks**

`FS1` bans cross-feature `.service.ts` imports; even within the same `po` feature tree, the repo's own precedent (`po/receipt/use.receipt.ts`) only imports `../po.queries`, never `../po.service` directly. This hook follows that precedent: it composes `poQueries` (via `queryClient.fetchQuery`) and the existing `useFormPurchaseOrder()` mutations instead of calling `po.service.ts` functions itself.

```ts
// apps/web/src/features/purchase/po/rm-candidates/use.rm-candidates.ts
import { skipToken, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ApiClientError } from "@/lib/api";
import { rmCandidatesQueries } from "./rm-candidates.queries";
import { poQueries } from "../po.queries";
import { useFormPurchaseOrder } from "../use.po";
import type { RequestPurchaseOrderDTO, ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";

/** `@erp/shared` exports the array-level `RequestPurchaseOrderDTO["items"]` but no per-item DTO alias; derive one locally. */
type PurchaseOrderItemInputDTO = NonNullable<RequestPurchaseOrderDTO["items"]>[number];

/** RM approved-to-order rows for a given month/year; defaults to the current calendar period at the call site. */
export function useRmCandidates(month: number, year: number) {
    return useQuery(rmCandidatesQueries.list({ month, year }));
}

/** Supplier comparison for one RM; disabled until an `rmSlug` is selected. */
export function useRmCandidateSuppliers(rmSlug: string | null) {
    const options = rmCandidatesQueries.suppliers(rmSlug ?? "");
    return useQuery({
        queryKey: options.queryKey,
        queryFn: rmSlug === null ? skipToken : options.queryFn,
    });
}

export type AddRmCandidateToPoInput = {
    supplier_slug: string;
    rm_slug: string;
    qty: number;
    unit_price: number;
};

/**
 * Composes the existing PO list/detail/create/replace hooks: appends to the
 * most-recently-created DRAFT PO for the supplier if one exists (merging into
 * an existing line for the same RM, preserving every other item's existing
 * fields including Work Order allocations), otherwise creates a new draft.
 * `sort_by` has no `updated_at` option on `QueryPurchaseOrderSchema`, so
 * "most recent" here means most recently *created*.
 */
export function useActionAddRmCandidateToPo() {
    const queryClient = useQueryClient();
    const { create, replace } = useFormPurchaseOrder();

    return useMutation<ResponsePurchaseOrderDTO, ApiClientError, AddRmCandidateToPoInput>({
        mutationFn: async ({ supplier_slug, rm_slug, qty, unit_price }) => {
            const existing = await queryClient.fetchQuery(
                poQueries.list({ status: "DRAFT", supplier_slug, take: 1, sort_by: "created_at", sort_order: "desc" }),
            );
            const draftRow = existing.items[0];

            if (!draftRow) {
                return create.mutateAsync({
                    supplier_slug,
                    po_date: new Date().toISOString(),
                    items: [{ rm_slug, ordered_qty: qty, manual_qty: 0, unit_price, allocations: [] }],
                });
            }

            const detail = await queryClient.fetchQuery(poQueries.detail(draftRow.slug));
            const existingItem = detail.items.find((item) => item.rm.slug === rm_slug);

            const toRequestItem = (item: (typeof detail.items)[number]): PurchaseOrderItemInputDTO => ({
                item_slug: item.slug,
                rm_slug: item.rm.slug,
                ordered_qty: existingItem && item.rm.slug === rm_slug ? item.ordered_qty + qty : item.ordered_qty,
                manual_qty: item.manual_qty,
                unit_price: item.unit_price,
                allocations: item.allocations.map((a) => ({ work_order_id: a.work_order_id, allocated_qty: a.allocated_qty })),
            });

            const items: PurchaseOrderItemInputDTO[] = existingItem
                ? detail.items.map(toRequestItem)
                : [...detail.items.map(toRequestItem), { rm_slug, ordered_qty: qty, manual_qty: 0, unit_price, allocations: [] }];

            return replace.mutateAsync({
                slug: draftRow.slug,
                body: {
                    supplier_slug: detail.supplier.slug,
                    po_date: detail.po_date.toISOString(),
                    expected_version: detail.version,
                    items,
                },
            });
        },
    });
}
```

`create`/`replace` (from `useFormPurchaseOrder()`) already invalidate `purchasePoKeys.all` in their own `onSuccess` (see Task 7's file structure note referencing `apps/web/src/features/purchase/po/use.po.ts:137-167`), so this hook does not need its own cache invalidation.

- [ ] **Step 4: Run test to verify it passes**

Run: `cd apps/web && bunx vitest run src/test/purchase/po/rm-candidates/use.rm-candidates.test.tsx`
Expected: PASS (3 tests)

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/features/purchase/po/rm-candidates/use.rm-candidates.ts apps/web/src/test/purchase/po/rm-candidates/use.rm-candidates.test.tsx
git commit -m "feat(web): add RM candidates read hooks and add-to-PO action hook"
```

---

## Task 8: `RmOrderCandidatesCard` Component

**REQUIRED SKILL:** `frontend-ui-design`, `rbac-permissions`

**Files:**
- Create: `apps/web/src/features/purchase/po/rm-candidates/components/rm-candidates-card.tsx`
- Test: `apps/web/src/test/purchase/po/rm-candidates/components/rm-candidates-card.test.tsx`

- [ ] **Step 1: Write the failing test**

```tsx
// apps/web/src/test/purchase/po/rm-candidates/components/rm-candidates-card.test.tsx
import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: () => true }) }));

import { apiFetch } from "@/lib/api";
import { RmOrderCandidatesCard } from "@/features/purchase/po/rm-candidates/components/rm-candidates-card";

const apiFetchMock = vi.mocked(apiFetch);

function wrapper({ children }: { children: ReactNode }) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeEach(() => {
    apiFetchMock.mockReset();
});

describe("RmOrderCandidatesCard", () => {
    test("renders candidate rows", async () => {
        apiFetchMock.mockResolvedValueOnce([
            { rm_slug: "rm-a", rm_code: "RM-A", rm_name: "RM A", uom: "KG", month: 8, year: 2026, approved_qty: 120 },
        ]);
        render(<RmOrderCandidatesCard />, { wrapper });
        expect(await screen.findByText("RM A")).toBeInTheDocument();
        // qty renders inline as "RM-A · 120 KG" in one text node, not an
        // isolated "120" — match the substring instead of an exact string.
        expect(screen.getByText(/120/)).toBeInTheDocument();
    });

    test("renders empty state when there are no candidates", async () => {
        apiFetchMock.mockResolvedValueOnce([]);
        render(<RmOrderCandidatesCard />, { wrapper });
        expect(await screen.findByText(/tidak ada rm/i)).toBeInTheDocument();
    });

    test("renders error state with retry", async () => {
        apiFetchMock.mockRejectedValueOnce(new Error("network"));
        render(<RmOrderCandidatesCard />, { wrapper });
        expect(await screen.findByRole("button", { name: /coba lagi/i })).toBeInTheDocument();
    });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd apps/web && bunx vitest run src/test/purchase/po/rm-candidates/components/rm-candidates-card.test.tsx`
Expected: FAIL — cannot find module `.../rm-candidates-card`

- [ ] **Step 3: Write the component**

```tsx
// apps/web/src/features/purchase/po/rm-candidates/components/rm-candidates-card.tsx
import { useState } from "react";
import { AlertTriangle, PackageSearch } from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { useRmCandidates } from "../use.rm-candidates";
import { RmSupplierCompareDialog } from "./rm-supplier-compare-dialog";

export function RmOrderCandidatesCard() {
    const { has } = usePermissions();
    const now = new Date();
    const { data, isLoading, isError, refetch } = useRmCandidates(now.getMonth() + 1, now.getFullYear());
    const [selectedRm, setSelectedRm] = useState<{ slug: string; qty: number } | null>(null);

    if (!has(PERMISSIONS.purchase.poRead)) return null;

    return (
        <>
            <Card className="rounded-md border-border shadow-none">
                <CardHeader className="space-y-1 p-4 md:p-6">
                    <h2 className="text-sm font-bold text-foreground">RM Perlu Diorder Bulan Ini</h2>
                    <p className="text-xs text-muted-foreground">RM dengan Work Order disetujui periode berjalan.</p>
                </CardHeader>
                <CardContent className="border-t border-border p-4 md:p-6">
                    {isLoading ? (
                        <div className="flex flex-col gap-2">
                            <Skeleton className="h-10 w-full" />
                            <Skeleton className="h-10 w-full" />
                        </div>
                    ) : isError ? (
                        <div className="flex flex-col items-center gap-2 py-6 text-center">
                            <AlertTriangle className="h-8 w-8 text-destructive" aria-hidden />
                            <p className="text-sm font-semibold">Gagal memuat RM candidates</p>
                            <Button variant="outline" size="sm" onClick={() => refetch()}>
                                Coba lagi
                            </Button>
                        </div>
                    ) : data.length === 0 ? (
                        <div className="flex flex-col items-center gap-2 py-6 text-center">
                            <PackageSearch className="h-8 w-8 text-muted-foreground" aria-hidden />
                            <p className="text-sm text-muted-foreground">Tidak ada RM yang perlu di-order bulan ini.</p>
                        </div>
                    ) : (
                        <div className="flex flex-col gap-2">
                            {data.map((row) => (
                                <div
                                    key={row.rm_slug}
                                    className="flex items-center justify-between gap-3 rounded-md border border-border p-3"
                                >
                                    <div>
                                        <p className="text-sm font-semibold text-foreground">{row.rm_name}</p>
                                        <p className="text-xs text-muted-foreground">
                                            {row.rm_code ?? "-"} · {row.approved_qty} {row.uom ?? ""}
                                        </p>
                                    </div>
                                    <Button
                                        variant="outline"
                                        size="sm"
                                        onClick={() => setSelectedRm({ slug: row.rm_slug, qty: row.approved_qty })}
                                    >
                                        Detail
                                    </Button>
                                </div>
                            ))}
                        </div>
                    )}
                </CardContent>
            </Card>

            <RmSupplierCompareDialog
                rmSlug={selectedRm?.slug ?? null}
                defaultQty={selectedRm?.qty ?? 0}
                open={selectedRm !== null}
                onOpenChange={(open) => {
                    if (!open) setSelectedRm(null);
                }}
            />
        </>
    );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd apps/web && bunx vitest run src/test/purchase/po/rm-candidates/components/rm-candidates-card.test.tsx`
Expected: PASS (3 tests) — this step depends on `RmSupplierCompareDialog` existing (Task 9); if run before Task 9 is committed, stub it first (see Task 9 Step 0) or run this test after Task 9

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/features/purchase/po/rm-candidates/components/rm-candidates-card.tsx apps/web/src/test/purchase/po/rm-candidates/components/rm-candidates-card.test.tsx
git commit -m "feat(web): add RmOrderCandidatesCard component"
```

---

## Task 9: `RmSupplierCompareDialog` Component (with Add to PO)

**REQUIRED SKILL:** `frontend-ui-design`, `rbac-permissions`

**Files:**
- Create: `apps/web/src/features/purchase/po/rm-candidates/components/rm-supplier-compare-dialog.tsx`
- Test: `apps/web/src/test/purchase/po/rm-candidates/components/rm-supplier-compare-dialog.test.tsx`

**Note:** Task 8 imports this component. If executing Task 8 before this task, create a minimal placeholder first:
```tsx
// temporary stub so Task 8 compiles — replaced by Step 3 below
export function RmSupplierCompareDialog(_props: { rmSlug: string | null; defaultQty: number; open: boolean; onOpenChange: (open: boolean) => void }) {
    return null;
}
```

- [ ] **Step 1: Write the failing test**

```tsx
// apps/web/src/test/purchase/po/rm-candidates/components/rm-supplier-compare-dialog.test.tsx
import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: () => true }) }));

import { apiFetch } from "@/lib/api";
import { RmSupplierCompareDialog } from "@/features/purchase/po/rm-candidates/components/rm-supplier-compare-dialog";

const apiFetchMock = vi.mocked(apiFetch);

function wrapper({ children }: { children: ReactNode }) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeEach(() => {
    apiFetchMock.mockReset();
});

describe("RmSupplierCompareDialog", () => {
    test("renders suppliers sorted by price with a preferred badge", async () => {
        apiFetchMock.mockResolvedValueOnce({
            rm_slug: "rm-a",
            rm_code: "RM-A",
            rm_name: "RM A",
            uom: "KG",
            suppliers: [
                { supplier_slug: "sup-a", supplier_code: "SUP-A", supplier_name: "Supplier A", currency: "IDR", unit_price: 1500, min_buy: 20, lead_time: 10, is_preferred: true },
                { supplier_slug: "sup-b", supplier_code: "SUP-B", supplier_name: "Supplier B", currency: "IDR", unit_price: 1200, min_buy: 5, lead_time: 3, is_preferred: false },
            ],
        });
        render(<RmSupplierCompareDialog rmSlug="rm-a" defaultQty={50} open onOpenChange={() => {}} />, { wrapper });
        const rows = await screen.findAllByRole("row");
        // header row + 2 supplier rows, Supplier B (cheaper) listed before Supplier A
        expect(rows[1]).toHaveTextContent("Supplier B");
        expect(rows[2]).toHaveTextContent("Supplier A");
        expect(screen.getByText("Utama")).toBeInTheDocument();
    });

    test("renders empty state when the RM has no suppliers", async () => {
        apiFetchMock.mockResolvedValueOnce({ rm_slug: "rm-a", rm_code: "RM-A", rm_name: "RM A", uom: "KG", suppliers: [] });
        render(<RmSupplierCompareDialog rmSlug="rm-a" defaultQty={50} open onOpenChange={() => {}} />, { wrapper });
        expect(await screen.findByText(/belum ada supplier/i)).toBeInTheDocument();
    });

    test("Add to PO calls the action mutation with the qty input value", async () => {
        apiFetchMock
            .mockResolvedValueOnce({
                rm_slug: "rm-a", rm_code: "RM-A", rm_name: "RM A", uom: "KG",
                suppliers: [{ supplier_slug: "sup-a", supplier_code: "SUP-A", supplier_name: "Supplier A", currency: "IDR", unit_price: 1000, min_buy: 5, lead_time: 3, is_preferred: true }],
            })
            .mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 1, query: {} })
            .mockResolvedValueOnce({ slug: "po-new", version: 1 });

        render(<RmSupplierCompareDialog rmSlug="rm-a" defaultQty={30} open onOpenChange={() => {}} />, { wrapper });
        const addButton = await screen.findByRole("button", { name: /add to po/i });
        fireEvent.click(addButton);

        await waitFor(() => expect(apiFetchMock).toHaveBeenCalledTimes(3));
        expect(apiFetchMock).toHaveBeenNthCalledWith(3, "/purchase/po", expect.objectContaining({ method: "POST" }));
    });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd apps/web && bunx vitest run src/test/purchase/po/rm-candidates/components/rm-supplier-compare-dialog.test.tsx`
Expected: FAIL — placeholder returns `null` / real module missing

- [ ] **Step 3: Write the component**

```tsx
// apps/web/src/features/purchase/po/rm-candidates/components/rm-supplier-compare-dialog.tsx
import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { useSetAtom } from "jotai";
import { errorAtom, setNotificationAtom } from "@/shared/store";
import { ApiClientError } from "@/lib/api";
import { Link } from "@tanstack/react-router";
import { useRmCandidateSuppliers, useActionAddRmCandidateToPo } from "../use.rm-candidates";

export function RmSupplierCompareDialog({
    rmSlug,
    defaultQty,
    open,
    onOpenChange,
}: {
    rmSlug: string | null;
    defaultQty: number;
    open: boolean;
    onOpenChange: (open: boolean) => void;
}) {
    const { has } = usePermissions();
    const canCreate = has(PERMISSIONS.purchase.poCreate);
    const { data, isLoading, isError, refetch } = useRmCandidateSuppliers(rmSlug);
    const [qty, setQty] = useState(defaultQty);
    const addToPo = useActionAddRmCandidateToPo();
    const setError = useSetAtom(errorAtom);
    const setNotification = useSetAtom(setNotificationAtom);
    const [pendingSupplier, setPendingSupplier] = useState<string | null>(null);

    // The dialog stays mounted across RM selections (parent toggles `open`,
    // not conditional rendering), so `useState(defaultQty)` alone would keep
    // showing the previous RM's qty — resync whenever the target RM changes.
    useEffect(() => {
        setQty(defaultQty);
    }, [rmSlug, defaultQty]);

    const sortedSuppliers = data
        ? [...data.suppliers].sort((a, b) => a.unit_price - b.unit_price)
        : [];

    const handleAddToPo = async (supplierSlug: string, unitPrice: number) => {
        if (!rmSlug || qty <= 0) return;
        setPendingSupplier(supplierSlug);
        try {
            const po = await addToPo.mutateAsync({ supplier_slug: supplierSlug, rm_slug: rmSlug, qty, unit_price: unitPrice });
            setNotification({
                title: "RM ditambahkan ke draft PO",
                message: (
                    <Link to="/purchase/po/$slug" params={{ slug: po.slug }} className="underline">
                        Lihat draft {po.po_number ?? po.slug}
                    </Link>
                ),
            });
        } catch (error) {
            setError({
                message: error instanceof ApiClientError
                    ? (error.status === 409 ? "Draft PO berubah oleh proses lain, coba lagi" : error.message)
                    : "Gagal menambahkan RM ke PO",
            });
        } finally {
            setPendingSupplier(null);
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-2xl">
                <DialogHeader>
                    <DialogTitle>{data ? `${data.rm_name} (${data.rm_code ?? "-"})` : "Bandingkan Supplier"}</DialogTitle>
                    <DialogDescription>Bandingkan harga, MOQ, dan lead time semua supplier RM ini.</DialogDescription>
                </DialogHeader>

                {isLoading ? (
                    <div className="flex flex-col gap-2">
                        <Skeleton className="h-8 w-full" />
                        <Skeleton className="h-8 w-full" />
                    </div>
                ) : isError ? (
                    <div className="flex flex-col items-center gap-2 py-4">
                        <p className="text-sm font-semibold">Gagal memuat data supplier</p>
                        <Button variant="outline" size="sm" onClick={() => refetch()}>Coba lagi</Button>
                    </div>
                ) : data && data.suppliers.length === 0 ? (
                    <p className="py-4 text-center text-sm text-muted-foreground">RM ini belum ada supplier terdaftar.</p>
                ) : data ? (
                    <div className="flex flex-col gap-3">
                        <div className="flex items-center gap-2">
                            <label htmlFor="rm-candidate-qty" className="text-xs font-semibold uppercase text-muted-foreground">
                                Qty
                            </label>
                            <Input
                                id="rm-candidate-qty"
                                type="number"
                                min={0.01}
                                step="0.01"
                                value={qty}
                                onChange={(e) => setQty(Number(e.target.value))}
                                className="w-32"
                            />
                            <span className="text-xs text-muted-foreground">{data.uom ?? ""}</span>
                        </div>
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Supplier</TableHead>
                                    <TableHead>Harga</TableHead>
                                    <TableHead>MOQ</TableHead>
                                    <TableHead>Lead Time</TableHead>
                                    <TableHead />
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {sortedSuppliers.map((supplier) => (
                                    <TableRow key={supplier.supplier_slug}>
                                        <TableCell>
                                            {supplier.supplier_name}
                                            {supplier.is_preferred && <Badge className="ml-2">Utama</Badge>}
                                        </TableCell>
                                        <TableCell>{supplier.unit_price.toLocaleString("id-ID")} {supplier.currency}</TableCell>
                                        <TableCell>{supplier.min_buy ?? "-"}</TableCell>
                                        <TableCell>{supplier.lead_time != null ? `${supplier.lead_time} hari` : "-"}</TableCell>
                                        <TableCell>
                                            {canCreate && (
                                                <Button
                                                    size="sm"
                                                    disabled={pendingSupplier === supplier.supplier_slug || qty <= 0}
                                                    onClick={() => void handleAddToPo(supplier.supplier_slug, supplier.unit_price)}
                                                >
                                                    Add to PO
                                                </Button>
                                            )}
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </div>
                ) : null}
            </DialogContent>
        </Dialog>
    );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd apps/web && bunx vitest run src/test/purchase/po/rm-candidates/components/rm-supplier-compare-dialog.test.tsx`
Expected: PASS (3 tests)

- [ ] **Step 5: Re-run Task 8's test to confirm the stub replacement didn't break it**

Run: `cd apps/web && bunx vitest run src/test/purchase/po/rm-candidates/components/rm-candidates-card.test.tsx`
Expected: PASS (3 tests)

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/features/purchase/po/rm-candidates/components/rm-supplier-compare-dialog.tsx apps/web/src/test/purchase/po/rm-candidates/components/rm-supplier-compare-dialog.test.tsx
git commit -m "feat(web): add RmSupplierCompareDialog with Add to PO action"
```

---

## Task 10: Render the Card on the PO Open List Page

**REQUIRED SKILL:** `frontend-ui-design`

**Files:**
- Modify: `apps/web/src/features/purchase/po/components/index.tsx`
- Test: `apps/web/src/test/purchase/po/components/index.test.tsx` (existing file — add a case)

- [ ] **Step 1: Write the failing test case**

Add to the existing `apps/web/src/test/purchase/po/components/index.test.tsx` (check its current mocking setup for `apiFetch`/`usePermissions` first and match it — the new case only needs to assert the card renders above the PO table):

```tsx
test("renders the RM order candidates card above the PO list", async () => {
    // extend the existing apiFetchMock sequence in this file's beforeEach/test
    // setup with one extra resolved call for GET /purchase/po/rm-candidates
    // returning [] (empty candidates), placed before the existing PO list
    // mock response, then:
    render(<PurchaseOrderListPage />, { wrapper });
    expect(await screen.findByText(/RM Perlu Diorder Bulan Ini/i)).toBeInTheDocument();
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd apps/web && bunx vitest run src/test/purchase/po/components/index.test.tsx`
Expected: FAIL — text not found (card not rendered yet)

- [ ] **Step 3: Render the card in the page**

In `apps/web/src/features/purchase/po/components/index.tsx`, add the import:

```ts
import { RmOrderCandidatesCard } from "../rm-candidates/components/rm-candidates-card";
```

Insert `<RmOrderCandidatesCard />` between the page header block and the existing PO list `Card`, i.e. immediately after the closing `</div>` of the header block (around line 90) and before `<Card className="rounded-md border-border shadow-none">` that wraps the PO list table:

```tsx
                )}
            </div>

            <RmOrderCandidatesCard />

            <Card className="rounded-md border-border shadow-none">
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd apps/web && bunx vitest run src/test/purchase/po/components/index.test.tsx`
Expected: PASS (all cases, including the new one)

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/features/purchase/po/components/index.tsx apps/web/src/test/purchase/po/components/index.test.tsx
git commit -m "feat(web): render RM order candidates card on PO Open list page"
```

---

## Task 11: Full Suite + Manual Verification (needs both tracks merged)

**REQUIRED SKILL:** `backend-testing`, `frontend-testing`, `frontend-security-review`

- [ ] **Step 1: Run full backend suite**

Run: `cd apps/api && bun test`
Expected: PASS, no regressions in `purchase/po` or elsewhere

- [ ] **Step 2: Run full frontend suite**

Run: `cd apps/web && bunx vitest run`
Expected: PASS, no regressions

- [ ] **Step 3: Type-check both packages**

Run: `bun run typecheck` (from repo root — `turbo run typecheck` across all packages)
Expected: no new errors

- [ ] **Step 4: Manual E2E in the browser**

Run: `bun run dev` (from `apps/web`) with the API running.
1. Log in as a user with `purchase:po:read` + `purchase:po:create`.
2. Open `/purchase/po` — confirm the "RM Perlu Diorder Bulan Ini" card renders above the PO list.
3. Seed (or use existing) an `RMWorkOrder` with `status=APPROVED` for the current month/year, and at least two `SupplierMaterial` rows for that RM at different prices.
4. Click **Detail** on that RM row — confirm the dialog lists suppliers sorted cheapest-first, MOQ/lead-time/preferred badge shown, qty input pre-filled with the approved qty.
5. Click **Add to PO** on the cheaper supplier — confirm a success toast with a link appears, and following the link opens a new DRAFT PO with that one RM line.
6. Reopen the same RM's Detail dialog, click **Add to PO** on the *same* supplier again with a different qty — confirm it appends into the **same** draft PO, merging into the existing line (qty summed), not creating a second line or a second PO.
7. Repeat step 5 for the *other* supplier on a *different* RM candidate row — confirm it creates a second, separate DRAFT PO for that other supplier.
8. Log in as a user without `purchase:po:create` — confirm the "Add to PO" button is hidden in the dialog, but the card and Detail dialog still render.
9. Log in as a user without `purchase:po:read` — confirm the card does not render at all.

- [ ] **Step 5: Commit if any fixes were needed during manual verification**

```bash
git add -A
git commit -m "fix(purchase): address issues found in RM candidates manual verification"
```

---

## Self-Review Notes

- **Spec coverage:** §6.1/§6.2 (API contract) → Tasks 1-4. §7 (Add-to-PO flow) → Task 7 (`useActionAddRmCandidateToPo`) reusing existing create/replace, no new BE. §8.1/§8.2 (FE components) → Tasks 8-9. §9 (RBAC, no new perm) → Tasks 4/8/9 all gate on `purchase:po:read`/`purchase:po:create`. §10 (error handling) → card/dialog loading/error/empty states in Tasks 8-9, 409 handling in Task 9. §11 (testing) → every task's Test file. §12/§13 (SOP compliance) → naming/layering followed throughout (thin controller, service-only Prisma access, no local schema mirrors, `useAction*` naming).
- **Route-collision fix applied:** Task 4 Step 5 explicitly places the `/rm-candidates` mount before the generic `/:slug` GET route to avoid Hono treating "rm-candidates" as a PO slug.
- **Placeholder scan:** no TBD/TODO; the one deliberate stub (Task 9's note) is a real, compiling placeholder needed only if a worker executes Task 8 before Task 9, and is explicitly replaced in Task 9 Step 3.
- **Type consistency:** `AddRmCandidateToPoInput` (Task 7) fields (`supplier_slug`, `rm_slug`, `qty`, `unit_price`) match exactly what Task 9's `handleAddToPo` passes to `addToPo.mutateAsync`.
- **Post-write corrections (caught on external review before execution):**
  1. Task 7's hook originally imported `../po.service` directly — the repo's own precedent (`po/receipt/use.receipt.ts`) only imports `../po.queries` from a sibling sub-feature, never the raw `.service.ts`. Rewritten to use `queryClient.fetchQuery(poQueries.list/detail(...))` and the existing `useFormPurchaseOrder()` `create`/`replace` mutations instead — same observable `apiFetch` calls, but idiomatic and gets cache invalidation for free.
  2. Task 7's merge/append branch originally overwrote every existing item's `allocations: []`, which would have silently stripped real Work Order allocations from other lines on `PUT /purchase/po/:slug` (a full-replace endpoint). Fixed to map `item.allocations` from the response shape to the request shape (`{work_order_id, allocated_qty}`), matching `po-editor.tsx`'s own `buildDefaultValues` precedent.
  3. `sort_by: "created_at"` doesn't mean "most-recently-*updated*" — `QueryPurchaseOrderSchema.sort_by` has no `updated_at` option. Fixed the spec (§4) and this plan's docstring to say "most-recently-created," an accurate description of what the query actually does, rather than changing to an unsupported sort key.
  4. `po_date` is now sent as `.toISOString()` (matching `po-editor.tsx`'s convention) instead of a raw `Date`/coerced value, for both the create and append branches.
  5. Task 9's `useState(defaultQty)` didn't resync when the dialog's `rmSlug`/`defaultQty` props changed for a different RM (the dialog stays mounted, only `open` toggles) — added a `useEffect([rmSlug, defaultQty])` to reset `qty`.
  6. Task 9's catch block used an unchecked `error as ApiClientError` cast — changed to `error instanceof ApiClientError` narrowing (`ApiClientError` is a real exported class, so this is strictly better than a cast with no cost).
  7. Task 9's "Add to PO" button now also disables when `qty <= 0`, not just while a request is pending.
  8. Task 9's component now sorts `data.suppliers` client-side before rendering (`sortedSuppliers`) as a defense-in-depth measure, since the compare table's whole purpose is a reliable cheapest-first ordering — not solely dependent on the backend's sort staying correct.
  9. Task 8's test asserted `screen.getByText("120")`, but the row renders qty inline as `"RM-A · 120 KG"` in one text node — exact match would fail. Changed to `screen.getByText(/120/)`.
  10. Fixed three occurrences of a nonexistent `bun run tsc --noEmit` verification command (Tasks 2, 6, 11) to the actual repo script, `bun run typecheck`.
