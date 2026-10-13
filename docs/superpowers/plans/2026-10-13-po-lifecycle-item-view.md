# PO Lifecycle Item View Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a "Per Item" view to the Purchase Order lifecycle list. It shows one row per PO line, groups rows per PO with alternating backgrounds, and saves the user's view choice in `localStorage`.

**Architecture:** A new read-only endpoint `GET /purchase/po/lines` lives in the existing `po.service.ts`. It shares the PO-level `where` builder with `list` (no parallel module; the retired `/open-lines` tombstone stays). The contract is added to `@erp/shared/purchase/po/po.schema.ts`. The frontend adds a per-user view-mode preference, a lines query/hook, a toggle, and a `DataTable` that colors rows by PO group.

**Tech Stack:** Bun, Hono, Prisma 7 (`@prisma/adapter-pg`), Zod 4 (`@erp/shared`), TanStack Start/Router/Query, React 19, jotai, Vitest, `bun test`.

**Spec:** [`docs/superpowers/specs/2026-10-13-po-lifecycle-item-view-design.md`](../specs/2026-10-13-po-lifecycle-item-view-design.md) (commit `c2a03289`)

---

## Execution Context

- Execution mode: `1 = FULL EXECUTION` (dipilih user 2026-10-13)
- Executor: `inline (executing-plans), Claude Code session ini`
- Branch: `feature/po-open-item-view`, base `main` @ `dd54f512`
- Contract commit: `f9848a4f` (Task 2, shared line contract)

## Global Constraints

Carried from the spec's SOP Compliance sections (§10, §11). Every task must keep these:

- **R005 / CS1 / F005:** wire schemas live only in `packages/shared/src/purchase/po/po.schema.ts`. Every exported `*Schema` has a matching exported `*DTO`. `apps/api/.../po/po.schema.ts` stays a re-export. No local frontend mirror of the line contract.
- **R009 / F007:** no `z.coerce.*` anywhere. Query numbers use the inherited `zQueryNumber`; response dates use `zDate`.
- **R004:** handlers return `sendSuccess(c, data, 200)`, never `c.json`.
- **R006:** `poRoute` stays the default export.
- **D1 / L1–L3 / S1 / FS1 / FL1–FL3:** Prisma only in `po.service.ts`. No new backend module folder. No frontend import of another feature's `.service.ts`.
- **R001 / F001 / F006:** no `any`, no `as any`, no `Record<string, any>`. Raw SQL rows have explicit types. Exported functions return concrete DTO types.
- **Raw SQL:** tagged templates only, with `Prisma.join` for ID lists and no dynamic identifiers.
- **No Prisma schema or migration change.** `/open-lines` and `/open/by-rm/:rm_slug` remain 404 tombstones. `src/test/arch/purchase-po-contract-boundary.test.ts` is not edited.
- **Testing policy:** RED → GREEN for shared, backend, and frontend service/query/hook/logic. Presentation components get browser evidence, not component unit tests.
- **Commits:** Conventional Commits, ending with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Hooks stay enabled; never `--no-verify`.
- **Pre-commit gotcha:** an unrelated dirty `bun.lock` exists in the working tree. With it present, the hook checks every package and the `@erp/api` B1 arch test times out on this 2-CPU host. Before each commit, run `git stash push bun.lock`, commit with `TURBO_CONCURRENCY=1 git commit ...` (serializes turbo inside the hook; B1 then passes in ~31s), then `git stash pop`. Never commit `bun.lock` as part of this feature.

## Shared Test Resources

- API tests use the PostgreSQL/Redis pair from `apps/api/.env.test` (DB `mandalika_test_recommendation_20261009`, Redis db 15). There is one controller-assigned slot. Record owner, command, and session ID in the verification ledger (end of this plan) before each API runner, and release it only after the process exits.
- If API tests fail en masse with Prisma `P1003`, the test DB is missing. Create it and run `DATABASE_URL="<.env.test url>" NODE_ENV=test bunx prisma migrate deploy` from `apps/api`. Never target the development DB.
- Serialize memory-heavy gates (api `check:arch`, typecheck, full suites) on this 2-CPU host.

## File Structure

| File | Action | Responsibility |
|---|---|---|
| `packages/shared/src/purchase/po/po.schema.ts` | Modify | `QueryPurchaseOrderLineSchema`/`DTO`, `ResponsePurchaseOrderLineSchema`/`DTO` |
| `packages/shared/src/purchase/po/po.schema.test.ts` | Modify | Contract tests |
| `apps/api/src/modules/application/purchase/po/po.service.ts` | Modify | `buildPurchaseOrderListWhere` (private), `listLines` |
| `apps/api/src/modules/application/purchase/po/po.controller.ts` | Modify | `listLinesHandler` |
| `apps/api/src/modules/application/purchase/po/po.route.ts` | Modify | `GET /lines` registration |
| `apps/api/src/test/purchase/po/po.lines.service.test.ts` | Create | `listLines` service tests (direct Prisma fixtures) |
| `apps/api/src/test/purchase/po/po.routes.test.ts` | Modify | `/lines` route tests |
| `apps/web/src/features/purchase/po/po-view-mode.ts` | Create | View-mode storage read/write (per userId) |
| `apps/web/src/features/purchase/po/po-line-groups.ts` | Create | Group start + tone per row |
| `apps/web/src/features/purchase/po/po.service.ts` | Modify | `listLines` |
| `apps/web/src/features/purchase/po/po.queries.ts` | Modify | `purchasePoKeys.lines`, `poQueries.lines` |
| `apps/web/src/features/purchase/po/use.po.ts` | Modify | `toPurchaseOrderLineQuery`, `usePurchaseOrderLinesQuery`, `usePurchaseOrderViewMode` |
| `apps/web/src/features/purchase/po/components/po-view-mode-toggle.tsx` | Create | Segmented "Per PO / Per Item" control |
| `apps/web/src/features/purchase/po/components/po-line-table.tsx` | Create | Per-item `DataTable` |
| `apps/web/src/features/purchase/po/components/index.tsx` | Modify | Toolbar slot, mode switch, `PurchaseOrderLineList` |
| `apps/web/src/test/purchase/po/po-view-mode.test.ts` | Create | Storage logic tests |
| `apps/web/src/test/purchase/po/po-line-groups.test.ts` | Create | Grouping logic tests |
| `apps/web/src/test/purchase/po/po.service.test.ts` | Modify | `listLines` transport tests |
| `apps/web/src/test/purchase/po/po.queries.test.ts` | Modify | Lines key/factory tests |
| `apps/web/src/test/purchase/po/use.po-view.test.tsx` | Create | Lines query mapping + view-mode hook tests |

## Dependency Order

```text
Task 0 (baseline) → Task 1 (DB gate: no-change) → Task 2 (shared contract, COMMIT = contract commit)
                                                      ├─ BE track: Task 3 → Task 4 → Task 5 → Task 11
                                                      └─ FE track: Task 6, Task 7, Task 8 (independent)
                                                                   → Task 9 → Task 10 → Task 12
Both tracks → Task 13 (whole-branch review, gates, verification report)
```

The BE and FE tracks may run in parallel after Task 2; they touch disjoint files. The FE does not wait for the BE endpoint: its tests mock `apiFetch`/the service, and browser verification in Task 10 needs the BE endpoint only at that point.

---

### Task 0: Baseline

**REQUIRED SKILL:** `verification-before-completion`, `feature-context-load`

**Files:** none (evidence only, recorded in the Verification Ledger)

**Verification:** commands below → all exit 0 (record counts)

- [x] **Step 1: Confirm branch and clean scope**

Run: `git -C /home/ubuntu/erp-mandalika status --short && git -C /home/ubuntu/erp-mandalika symbolic-ref --short HEAD`
Expected: branch `feature/po-open-item-view`; only ` M bun.lock` (pre-existing, not ours) plus plan/spec files.

- [x] **Step 2: Shared baseline**

Run: `cd packages/shared && bun test src/purchase/po/po.schema.test.ts`
Expected: all pass.

- [x] **Step 3: Frontend PO logic baseline**

Run: `cd apps/web && bunx vitest run --config vitest.logic.config.ts src/test/purchase/po`
Expected: all pass.

- [x] **Step 4: API PO baseline (claim the test slot first)**

Run: `cd apps/api && NODE_ENV=test bun test --serial --timeout 60000 src/test/purchase/po/po.service.test.ts src/test/purchase/po/po.routes.test.ts`
Expected: all pass. A failing baseline stops the task (`docs/ai-development-flow.md` §13).

---

### Task 1: Database gate — no-change decision

**REQUIRED SKILL:** `backend-database`

**Files:** none (decision recorded in the Verification Ledger)

**Verification:** `grep -n "@@index\|@@unique" -A0 apps/api/prisma/schema.prisma | grep -n "rm_code_snapshot\|rm_name_snapshot\|rm_id, po_id"` → the three existing indexes are listed

- [x] **Step 1: Inspect `PurchaseOrderItem`**

Confirm that `apps/api/prisma/schema.prisma` `model PurchaseOrderItem` already has:
- `@@index([rm_id, po_id])`
- the GIN trigram indexes `purchase_order_items_rm_code_snapshot_trgm_idx` and `purchase_order_items_rm_name_snapshot_trgm_idx`
- FK `po_id`

New predicates use only `po_id`, `rm_id` (via `rm.slug`), `rm_*_snapshot`, `created_at`, `id`, plus the PO columns `list` already filters and sorts by.

- [x] **Step 2: Record the decision**

Add the ledger row "DB gate: no schema change, no migration, no `prisma generate`". Cite the model inspected and the reason (all filter/order columns already covered).

---

### Task 2: Shared contract — line query and response

**REQUIRED SKILL:** `backend-schema-dto`, `frontend-schema-dto`, `backend-type-safety`, `frontend-type-safety`, `test-driven-development`

**Files:**
- Modify: `packages/shared/src/purchase/po/po.schema.ts` (append after `ResponsePurchaseOrderDTO`)
- Test: `packages/shared/src/purchase/po/po.schema.test.ts`

**Verification:** `cd packages/shared && bun test src/purchase/po/po.schema.test.ts && bun run check` → all pass, 0 convention errors

- [x] **Step 1: Write the failing tests**

In `packages/shared/src/purchase/po/po.schema.test.ts`, add `QueryPurchaseOrderLineSchema` and `ResponsePurchaseOrderLineSchema` to the existing `./po.schema.js` import list, then append:

```ts
describe("Purchase Order line contract", () => {
  const validLine = {
    po: {
      slug: "po-a",
      po_number: "PO-202609-0001",
      category: "LOCAL",
      status: "ORDERED",
      currency: "IDR",
      po_date: "2026-09-10T00:00:00.000Z",
      supplier: { slug: "sup-a", code: "SUP-A", name: "Supplier A" },
    },
    line: {
      slug: "poi-a",
      rm: { slug: "rm-a", code: "RM-A", name: "RM A", uom: "KG" },
      ordered_qty: 100,
      net_received_qty: 40,
      missing_qty: 10,
      cancelled_qty: 0,
      open_qty: 50,
      unit_price: 1000,
      unit_price_idr: 1000,
      line_total: 100000,
      line_total_idr: 100000,
      expected_delivery_date: null,
      estimated_arrival_date: "2026-09-17T00:00:00.000Z",
      notes: null,
    },
    continues_from_previous: false,
    continues_on_next: true,
  };

  test("requires a lifecycle status and parses URL numbers", () => {
    expect(QueryPurchaseOrderLineSchema.parse({ status: "ORDERED", page: "2", take: "50" }))
      .toMatchObject({ status: "ORDERED", page: 2, take: 50 });
    expect(QueryPurchaseOrderLineSchema.safeParse({}).success).toBe(false);
  });

  test.each(["DRAFT", "PENDING_APPROVAL"])("rejects non-lifecycle status %p", (status) => {
    expect(QueryPurchaseOrderLineSchema.safeParse({ status }).success).toBe(false);
  });

  test("rejects scope, unknown fields and take above 100", () => {
    expect(QueryPurchaseOrderLineSchema.safeParse({ status: "ORDERED", scope: "draft" }).success).toBe(false);
    expect(QueryPurchaseOrderLineSchema.safeParse({ status: "ORDERED", foo: "bar" }).success).toBe(false);
    expect(QueryPurchaseOrderLineSchema.safeParse({ status: "ORDERED", take: "101" }).success).toBe(false);
  });

  test("parses a valid line row into dates", () => {
    const parsed = ResponsePurchaseOrderLineSchema.parse(validLine);
    expect(parsed.po.po_date).toBeInstanceOf(Date);
    expect(parsed.line.estimated_arrival_date).toBeInstanceOf(Date);
  });

  test("rejects unknown fields and detail-only line fields", () => {
    expect(ResponsePurchaseOrderLineSchema.safeParse({ ...validLine, extra: 1 }).success).toBe(false);
    expect(ResponsePurchaseOrderLineSchema.safeParse({ ...validLine, line: { ...validLine.line, allocations: [] } }).success).toBe(false);
    expect(ResponsePurchaseOrderLineSchema.safeParse({ ...validLine, po: { ...validLine.po, total_amount: 1 } }).success).toBe(false);
  });
});
```

- [x] **Step 2: Run the tests to verify they fail**

Run: `cd packages/shared && bun test src/purchase/po/po.schema.test.ts`
Expected: FAIL. The new imports are `undefined` ("QueryPurchaseOrderLineSchema is undefined" / "Export named ... not found").

- [x] **Step 3: Implement the contract**

Append to `packages/shared/src/purchase/po/po.schema.ts` after the `ResponsePurchaseOrderDTO` type export:

```ts
const LifecyclePurchaseOrderStatusSchema = z.enum(["ORDERED", "PARTIALLY_RECEIVED", "RECEIVED", "CANCELLED"]);

// Lifecycle per-item list: same filters as the PO list, one exact lifecycle status, no draft scope.
export const QueryPurchaseOrderLineSchema = QueryPurchaseOrderSchema
  .omit({ scope: true, status: true })
  .extend({ status: LifecyclePurchaseOrderStatusSchema })
  .strict();
export type QueryPurchaseOrderLineDTO = z.infer<typeof QueryPurchaseOrderLineSchema>;

export const ResponsePurchaseOrderLineSchema = z.object({
  po: z.object({
    slug: z.string(),
    po_number: z.string().nullable(),
    category: z.enum(PurchaseOrderCategory),
    status: z.enum(PurchaseOrderStatus),
    currency: z.enum(SupplierCurrency),
    po_date: zDate,
    supplier: z.object({ slug: z.string(), code: z.string(), name: z.string() }),
  }).strict(),
  // Detail-only fields (allocations, manual/override reasons) are intentionally excluded.
  line: PurchaseOrderItemResponseSchema.pick({
    slug: true,
    rm: true,
    ordered_qty: true,
    net_received_qty: true,
    missing_qty: true,
    cancelled_qty: true,
    open_qty: true,
    unit_price: true,
    unit_price_idr: true,
    line_total: true,
    line_total_idr: true,
    expected_delivery_date: true,
    estimated_arrival_date: true,
    notes: true,
  }).strict(),
  // True only on the first page row whose PO started on the previous page.
  continues_from_previous: z.boolean(),
  // True only on the last page row whose PO continues on the next page.
  continues_on_next: z.boolean(),
}).strict();
export type ResponsePurchaseOrderLineDTO = z.infer<typeof ResponsePurchaseOrderLineSchema>;
```

`PurchaseOrderItemResponseSchema` stays a private `const`. Do not export it (R005 would then require a DTO pair).

> **Execution deviation (recorded during Task 2):** implemented as standalone `z.object` schemas with identical fields, types and `.strict()` instead of `.omit()/.extend()/.pick()`. Reason: the `backend-schema-dto` Iron Law forbids `.pick()`/`.omit()` in schema files, and `packages/shared` has no such usage. The wire contract is unchanged. An extra test covers that every list filter except `scope` is accepted.

- [x] **Step 4: Run the tests and conventions to verify they pass**

Run: `cd packages/shared && bun test src/purchase/po/po.schema.test.ts && bun run check`
Expected: PASS; `0 error, 0 warn`; `tsc --noEmit` clean.

- [x] **Step 5: Commit (this is the contract commit)**

```bash
cd /home/ubuntu/erp-mandalika
git stash push bun.lock
git add packages/shared/src/purchase/po/po.schema.ts packages/shared/src/purchase/po/po.schema.test.ts
git commit -m "feat(shared): add purchase order line list contract

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git stash pop
```

Record the commit SHA as **Contract commit** in Execution Context. Both tracks start from it.

---

### Task 3: Backend — extract the shared PO list `where` builder (refactor)

**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-testing`

**Files:**
- Modify: `apps/api/src/modules/application/purchase/po/po.service.ts` (the `list` body around lines 1419–1447; add a helper right above `export const list`)

**Verification:** `cd apps/api && NODE_ENV=test bun test --serial --timeout 60000 src/test/purchase/po/po.service.test.ts src/test/purchase/po/po.routes.test.ts` → same pass count as the Task 0 baseline

- [x] **Step 1: Confirm the regression baseline is green**

Use the Task 0 Step 4 result (unchanged code). If stale, re-run the same command.

- [x] **Step 2: Add the helper above `export const list = async (`**

```ts
type PurchaseOrderListFilters = Pick<
    QueryPurchaseOrderDTO,
    "status" | "scope" | "supplier_slug" | "rm_slug" | "po_month" | "po_year" | "payment_status"
>;

/** PO-level filters shared by the PO list and the per-item line list. */
function buildPurchaseOrderListWhere(
    query: PurchaseOrderListFilters,
    categories: readonly PurchaseOrderCategoryDTO[],
    options: { includeRmFilter: boolean } = { includeRmFilter: true },
): Prisma.PurchaseOrderWhereInput {
    const poMonth = query.po_month !== undefined ? Number(query.po_month) : undefined;
    const poYear = query.po_year !== undefined ? Number(query.po_year) : undefined;
    const categoryWhere = supplierCategoryWhere(categories);
    const listStatusFilter = query.status !== undefined
        ? query.status
        : query.scope === "draft"
            ? { in: ["DRAFT", "PENDING_APPROVAL"] as PurchaseOrderStatus[] }
            : { notIn: ["DRAFT", "PENDING_APPROVAL"] as PurchaseOrderStatus[] };
    return {
        status: listStatusFilter,
        ...(query.supplier_slug
            ? { supplier: { is: { AND: [{ slug: query.supplier_slug }, categoryWhere] } } }
            : { supplier: { is: categoryWhere } }),
        ...(options.includeRmFilter && query.rm_slug
            ? { items: { some: { rm: { slug: query.rm_slug } } } }
            : {}),
        ...(poMonth !== undefined && poYear !== undefined
            ? {
                  po_date: {
                      gte: new Date(Date.UTC(poYear, poMonth - 1, 1)),
                      lt: new Date(Date.UTC(poYear, poMonth, 1)),
                  },
              }
            : poYear !== undefined
              ? {
                    po_date: {
                        gte: new Date(Date.UTC(poYear, 0, 1)),
                        lt: new Date(Date.UTC(poYear + 1, 0, 1)),
                    },
                }
              : {}),
        ...(query.payment_status === undefined ? {} : { payment_status: query.payment_status }),
    };
}
```

- [x] **Step 3: Replace the inline `where` in `list`**

In `list`, delete the `const categoryWhere = ...`, `const listStatusFilter = ...` and `const where: Prisma.PurchaseOrderWhereInput = { ... };` blocks and replace them with:

```ts
    const where = buildPurchaseOrderListWhere(query, categories);
```

Keep `poMonth`/`poYear` and everything from `const sortBy = ...` onward unchanged. The raw SQL search branch still uses them.

- [x] **Step 4: Typecheck and run the regression suites**

Run: `cd apps/api && bun run typecheck && NODE_ENV=test bun test --serial --timeout 60000 src/test/purchase/po/po.service.test.ts src/test/purchase/po/po.routes.test.ts`
Expected: typecheck clean; same pass count as baseline, 0 fail.

- [x] **Step 5: Commit**

```bash
cd /home/ubuntu/erp-mandalika
git stash push bun.lock
git add apps/api/src/modules/application/purchase/po/po.service.ts
git commit -m "refactor(purchase): share the PO list where builder

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git stash pop
```

---

### Task 4: Backend — `listLines` service

**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-testing`, `test-driven-development`

**Files:**
- Create: `apps/api/src/test/purchase/po/po.lines.service.test.ts`
- Modify: `apps/api/src/modules/application/purchase/po/po.service.ts` (import types; add `listLines` right after `list`)

**Verification:** `cd apps/api && NODE_ENV=test bun test --serial --timeout 60000 src/test/purchase/po/po.lines.service.test.ts` → all pass

- [x] **Step 1: Write the failing tests**

Create `apps/api/src/test/purchase/po/po.lines.service.test.ts`:

```ts
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { listLines } from "../../../modules/application/purchase/po/po.service.js";
import type { RequestUser } from "../../../types/index.js";

const PREFIX = "po-lines-svc-";
const ACTOR = "po-lines@test.local";
const RM_A = `${PREFIX}rm-a`;
const RM_B = `${PREFIX}rm-b`;
const LOCAL_SUP = `${PREFIX}local`;
const actorWith = (...perms: string[]): RequestUser => ({ id: "po-lines-actor", role: "staff", perms, email: ACTOR, is_system: false });
const systemActor: RequestUser = { ...actorWith(), is_system: true };

let localSupplierId = 0;
let importSupplierId = 0;
let warehouseId = "";

async function cleanup() {
    await prisma.purchaseReceiptItem.deleteMany({ where: { po_item: { rm_id: { in: [RM_A, RM_B] } } } });
    await prisma.purchaseReceipt.deleteMany({ where: { slug: { startsWith: PREFIX } } });
    await prisma.purchaseOrderItem.deleteMany({ where: { rm_id: { in: [RM_A, RM_B] } } });
    await prisma.purchaseOrder.deleteMany({ where: { slug: { startsWith: PREFIX } } });
    await prisma.supplierMaterial.deleteMany({ where: { raw_material_id: { in: [RM_A, RM_B] } } });
    await prisma.supplier.deleteMany({ where: { slug: { startsWith: PREFIX } } });
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: PREFIX } } });
    await prisma.rawMaterial.deleteMany({ where: { id: { in: [RM_A, RM_B] } } });
}

type Line = { rm: string; ordered: number; cancelled?: number; price: number; snapshots?: boolean; notes?: string };
async function seedPo(slug: string, poNumber: string | null, status: "DRAFT" | "ORDERED" | "PARTIALLY_RECEIVED", poDate: string, supplierId: number, lines: Line[]) {
    const po = await prisma.purchaseOrder.create({ data: {
        slug: `${PREFIX}${slug}`, po_number: poNumber, supplier_id: supplierId, source: "MANUAL", status,
        currency: "IDR", exchange_rate: 1, po_date: new Date(`${poDate}T00:00:00.000Z`),
        total_amount: 0, total_amount_idr: 0, created_by: ACTOR, updated_by: ACTOR,
    } });
    const items = [];
    for (const [index, line] of lines.entries()) {
        const rm = await prisma.rawMaterial.findUniqueOrThrow({ where: { id: line.rm } });
        items.push(await prisma.purchaseOrderItem.create({ data: {
            slug: `${PREFIX}${slug}-${index}`, po_id: po.id, rm_id: rm.id,
            rm_code_snapshot: rm.barcode, rm_name_snapshot: rm.name,
            ordered_qty: line.ordered, cancelled_qty: line.cancelled ?? 0, manual_qty: 0, unit_price: line.price,
            ...(line.snapshots === false ? {} : {
                unit_price_idr: line.price, line_total: line.ordered * line.price, line_total_idr: line.ordered * line.price,
            }),
            notes: line.notes ?? null,
            // Distinct created_at keeps line order deterministic inside a PO.
            created_at: new Date(Date.UTC(2026, 8, 1, 0, 0, index)),
        } }));
    }
    return { po, items };
}

beforeEach(async () => {
    await cleanup();
    localSupplierId = (await prisma.supplier.create({ data: { code: "PO-LINES-L", slug: `${PREFIX}local`, name: "Lines Local", source: "LOCAL", currency: "IDR", updated_by: ACTOR } })).id;
    importSupplierId = (await prisma.supplier.create({ data: { code: "PO-LINES-I", slug: `${PREFIX}import`, name: "Lines Import", source: "IMPORT", currency: "IDR", updated_by: ACTOR } })).id;
    await prisma.rawMaterial.create({ data: { id: RM_A, slug: RM_A, barcode: "PLS-RM-A", name: "Lines Alcohol", is_others: false, updated_by: ACTOR } });
    await prisma.rawMaterial.create({ data: { id: RM_B, slug: RM_B, barcode: "PLS-RM-B", name: "Lines Bottle", is_others: false, updated_by: ACTOR } });
    // Only RM A has a lead time for the local supplier, so RM B's ETA is null.
    await prisma.supplierMaterial.create({ data: { supplier_id: localSupplierId, raw_material_id: RM_A, unit_price: 1000, min_buy: 1, lead_time: 7, is_preferred: true } });
    warehouseId = (await prisma.warehouse.create({ data: { slug: `${PREFIX}wh`, name: "Lines WH", type: ["RAW_MATERIAL"], updated_by: ACTOR } })).id;
});
afterEach(cleanup);

const seedTwoOrderedPos = async () => {
    const po1 = await seedPo("po1", "PO-LINES-0001", "ORDERED", "2026-09-10", localSupplierId, [
        { rm: RM_A, ordered: 100, price: 1000, notes: "Kirim pagi" },
        { rm: RM_B, ordered: 50, cancelled: 5, price: 2000, snapshots: false },
    ]);
    const po2 = await seedPo("po2", "PO-LINES-0002", "ORDERED", "2026-09-05", localSupplierId, [
        { rm: RM_A, ordered: 10, price: 1000 },
        { rm: RM_B, ordered: 20, price: 1000 },
    ]);
    return { po1, po2 };
};

describe("listLines", () => {
    test("returns lines grouped by PO in PO sort order, then line order", async () => {
        await seedTwoOrderedPos();
        await seedPo("draft", null, "DRAFT", "2026-09-11", localSupplierId, [{ rm: RM_A, ordered: 1, price: 1 }]);

        const result = await listLines({ status: "ORDERED", category: "LOCAL", supplier_slug: LOCAL_SUP, sort_by: "po_date", sort_order: "desc", page: 1, take: 25 }, systemActor);

        expect(result.total).toBe(4);
        expect(result.items.map((row) => [row.po.po_number, row.line.rm.slug])).toEqual([
            ["PO-LINES-0001", RM_A], ["PO-LINES-0001", RM_B],
            ["PO-LINES-0002", RM_A], ["PO-LINES-0002", RM_B],
        ]);
        expect(result.items[0]).toMatchObject({
            po: { category: "LOCAL", status: "ORDERED", currency: "IDR", supplier: { slug: `${PREFIX}local`, code: "PO-LINES-L", name: "Lines Local" } },
            line: { rm: { code: "PLS-RM-A", name: "Lines Alcohol", uom: null }, notes: "Kirim pagi" },
        });

        const asc = await listLines({ status: "ORDERED", category: "LOCAL", supplier_slug: LOCAL_SUP, sort_by: "po_date", sort_order: "asc", page: 1, take: 25 }, systemActor);
        expect(asc.items.map((row) => row.po.po_number)).toEqual(["PO-LINES-0002", "PO-LINES-0002", "PO-LINES-0001", "PO-LINES-0001"]);
    });

    test("flags PO groups split across page boundaries", async () => {
        await seedTwoOrderedPos();
        const query = { status: "ORDERED", category: "LOCAL", supplier_slug: LOCAL_SUP, sort_by: "po_date", sort_order: "desc", take: 3 } as const;

        const page1 = await listLines({ ...query, page: 1 }, systemActor);
        expect(page1.items.map((row) => [row.continues_from_previous, row.continues_on_next])).toEqual([
            [false, false], [false, false], [false, true],
        ]);

        const page2 = await listLines({ ...query, page: 2 }, systemActor);
        expect(page2.items).toHaveLength(1);
        expect(page2.items[0]).toMatchObject({ po: { po_number: "PO-LINES-0002" }, continues_from_previous: true, continues_on_next: false });
    });

    test("filters rows by RM and by search on RM or PO number", async () => {
        await seedTwoOrderedPos();
        const base = { status: "ORDERED", category: "LOCAL", supplier_slug: LOCAL_SUP, page: 1, take: 25 } as const;

        const byRm = await listLines({ ...base, rm_slug: RM_B }, systemActor);
        expect(byRm.items.map((row) => row.line.rm.slug)).toEqual([RM_B, RM_B]);

        const byRmName = await listLines({ ...base, search: "bottle" }, systemActor);
        expect(byRmName.items.map((row) => row.line.rm.slug)).toEqual([RM_B, RM_B]);

        const byPoNumber = await listLines({ ...base, search: "lines-0002" }, systemActor);
        expect(byPoNumber.items.map((row) => [row.po.po_number, row.line.rm.slug])).toEqual([
            ["PO-LINES-0002", RM_A], ["PO-LINES-0002", RM_B],
        ]);
    });

    test("applies PO-level status and period filters", async () => {
        await seedTwoOrderedPos();
        await seedPo("partial", "PO-LINES-0003", "PARTIALLY_RECEIVED", "2026-08-20", localSupplierId, [{ rm: RM_A, ordered: 5, price: 1 }]);

        const partial = await listLines({ status: "PARTIALLY_RECEIVED", supplier_slug: LOCAL_SUP, page: 1, take: 25 }, systemActor);
        expect(partial.items.map((row) => row.po.po_number)).toEqual(["PO-LINES-0003"]);

        const august = await listLines({ status: "ORDERED", supplier_slug: LOCAL_SUP, po_month: 8, po_year: 2026, page: 1, take: 25 }, systemActor);
        expect(august.items).toHaveLength(0);
    });

    test("computes received, missing and open per line including reversals", async () => {
        const { po1 } = await seedTwoOrderedPos();
        const lineA = po1.items[0]!;
        const receipt = await prisma.purchaseReceipt.create({ data: {
            slug: `${PREFIX}rc1`, receipt_number: "PLS-RC-0001", po_id: po1.po.id, warehouse_id: warehouseId, type: "RECEIPT",
            receipt_date: new Date("2026-09-12T00:00:00.000Z"), idempotency_key: crypto.randomUUID(), request_hash: "a".repeat(64),
            po_version: 1, created_by: ACTOR,
        } });
        await prisma.purchaseReceiptItem.create({ data: { slug: `${PREFIX}rci1`, receipt_id: receipt.id, po_id: po1.po.id, po_item_id: lineA.id, type: "RECEIPT", qty: 40, missing_qty: 10, created_by: ACTOR } });
        const reversible = await prisma.purchaseReceiptItem.create({ data: { slug: `${PREFIX}rci2`, receipt_id: receipt.id, po_id: po1.po.id, po_item_id: lineA.id, type: "RECEIPT", qty: 5, missing_qty: 0, created_by: ACTOR } });
        const reversal = await prisma.purchaseReceipt.create({ data: {
            slug: `${PREFIX}rc2`, receipt_number: "PLS-RC-0002", po_id: po1.po.id, warehouse_id: warehouseId, type: "REVERSAL",
            receipt_date: new Date("2026-09-13T00:00:00.000Z"), idempotency_key: crypto.randomUUID(), request_hash: "b".repeat(64),
            po_version: 1, created_by: ACTOR,
        } });
        await prisma.purchaseReceiptItem.create({ data: { slug: `${PREFIX}rci3`, receipt_id: reversal.id, po_id: po1.po.id, po_item_id: lineA.id, type: "REVERSAL", qty: 5, missing_qty: 0, reversal_of_item_id: reversible.id, created_by: ACTOR } });

        const result = await listLines({ status: "ORDERED", category: "LOCAL", supplier_slug: LOCAL_SUP, sort_by: "po_date", sort_order: "desc", page: 1, take: 25 }, systemActor);
        expect(result.items[0]!.line).toMatchObject({ ordered_qty: 100, net_received_qty: 40, missing_qty: 10, cancelled_qty: 0, open_qty: 50 });
        expect(result.items[1]!.line).toMatchObject({ ordered_qty: 50, net_received_qty: 0, missing_qty: 0, cancelled_qty: 5, open_qty: 45 });
    });

    test("derives ETA from supplier lead time and falls back for null money snapshots", async () => {
        await seedTwoOrderedPos();
        const result = await listLines({ status: "ORDERED", category: "LOCAL", supplier_slug: LOCAL_SUP, sort_by: "po_date", sort_order: "desc", page: 1, take: 25 }, systemActor);

        expect(result.items[0]!.line.estimated_arrival_date?.toISOString()).toBe("2026-09-17T00:00:00.000Z");
        expect(result.items[1]!.line.estimated_arrival_date).toBeNull();
        expect(result.items[1]!.line).toMatchObject({ unit_price: 2000, unit_price_idr: 2000, line_total: 100000, line_total_idr: 100000 });
    });

    test("only returns readable categories", async () => {
        await seedTwoOrderedPos();
        await seedPo("import", "PO-LINES-IMP", "ORDERED", "2026-09-10", importSupplierId, [{ rm: RM_A, ordered: 3, price: 1 }]);

        const localOnly = await listLines({ status: "ORDERED", page: 1, take: 25 }, actorWith("purchase:po:local:read"));
        expect(localOnly.items.filter((row) => row.po.slug.startsWith(PREFIX)).every((row) => row.po.category === "LOCAL")).toBe(true);

        const deniedCategory = await listLines({ status: "ORDERED", category: "IMPORT", page: 1, take: 25 }, actorWith("purchase:po:local:read"));
        expect(deniedCategory).toMatchObject({ items: [], total: 0 });

        const none = await listLines({ status: "ORDERED", page: 1, take: 25 }, actorWith());
        expect(none).toMatchObject({ items: [], total: 0 });
    });
});
```

- [x] **Step 2: Run the tests to verify they fail**

Run: `cd apps/api && NODE_ENV=test bun test --serial --timeout 60000 src/test/purchase/po/po.lines.service.test.ts`
Expected: FAIL. `listLines` is not exported ("Export named 'listLines' not found").

- [x] **Step 3: Implement `listLines`**

In `po.service.ts`, extend the `@erp/shared/purchase/po/po.schema` type import with `QueryPurchaseOrderLineDTO` and `ResponsePurchaseOrderLineDTO`. Then add directly after the closing `};` of `export const list`:

```ts
type PurchaseOrderLineReceiptRow = {
    po_item_id: string;
    net_received_qty: Prisma.Decimal;
    missing_qty: Prisma.Decimal;
};

/**
 * Lifecycle per-item list. PO-level filters come from the shared list builder;
 * rm_slug and search filter individual lines. One extra row on each side of the
 * page tells whether the first/last PO group continues across the page boundary.
 */
export const listLines = async (
    query: QueryPurchaseOrderLineDTO,
    actor: RequestUser,
): Promise<PaginatedResponse<ResponsePurchaseOrderLineDTO, QueryPurchaseOrderLineDTO>> => {
    const page = Number(query.page ?? 1);
    const take = Number(query.take ?? 25);
    const { skip, take: limit } = GetPagination(page, take);

    const readableCategories = purchaseOrderCategoriesForAction(actor, "read");
    if (readableCategories.length === 0) return { items: [], total: 0, page, take: limit, query };
    if (query.category && !readableCategories.includes(query.category)) {
        return { items: [], total: 0, page, take: limit, query };
    }
    const categories = query.category ? [query.category] : readableCategories;

    const where: Prisma.PurchaseOrderItemWhereInput = {
        po: buildPurchaseOrderListWhere(query, categories, { includeRmFilter: false }),
        ...(query.rm_slug ? { rm: { slug: query.rm_slug } } : {}),
        ...(query.search
            ? {
                  OR: [
                      { po: { po_number: { contains: query.search, mode: "insensitive" } } },
                      { po: { slug: { contains: query.search, mode: "insensitive" } } },
                      { rm_code_snapshot: { contains: query.search, mode: "insensitive" } },
                      { rm_name_snapshot: { contains: query.search, mode: "insensitive" } },
                  ],
              }
            : {}),
    };

    const sortOrder = query.sort_order ?? "desc";
    const sortBy = query.sort_by ?? "created_at";
    const poOrder: Prisma.PurchaseOrderItemOrderByWithRelationInput =
        sortBy === "po_date"
            ? { po: { po_date: sortOrder } }
            : sortBy === "po_number"
              ? { po: { po_number: { sort: sortOrder, nulls: "last" } } }
              : sortBy === "total_amount"
                ? { po: { total_amount: sortOrder } }
                : { po: { created_at: sortOrder } };

    const lookBehind = skip > 0 ? 1 : 0;
    const [windowRows, total] = await Promise.all([
        prisma.purchaseOrderItem.findMany({
            where,
            orderBy: [poOrder, { po_id: "asc" }, { created_at: "asc" }, { id: "asc" }],
            skip: skip - lookBehind,
            take: limit + lookBehind + 1,
            include: {
                po: {
                    select: {
                        slug: true,
                        po_number: true,
                        status: true,
                        currency: true,
                        exchange_rate: true,
                        po_date: true,
                        supplier_id: true,
                        supplier: { select: { slug: true, code: true, name: true, source: true, is_fragrance: true } },
                    },
                },
                rm: { select: { slug: true, barcode: true, name: true, unit: { select: { name: true } } } },
            },
        }),
        prisma.purchaseOrderItem.count({ where }),
    ]);

    const previous = lookBehind === 1 ? windowRows[0] : undefined;
    const rows = windowRows.slice(lookBehind, lookBehind + limit);
    const next = windowRows[lookBehind + limit];
    if (rows.length === 0) return { items: [], total, page, take: limit, query };

    const [receiptTotals, supplierMaterials] = await Promise.all([
        prisma.$queryRaw<PurchaseOrderLineReceiptRow[]>(Prisma.sql`
            SELECT
                pri.po_item_id,
                COALESCE(SUM(CASE WHEN pri.type = 'RECEIPT' THEN pri.qty WHEN pri.type = 'REVERSAL' THEN -pri.qty ELSE 0 END), 0) AS net_received_qty,
                COALESCE(SUM(CASE WHEN pri.type = 'RECEIPT' THEN pri.missing_qty WHEN pri.type = 'REVERSAL' THEN -pri.missing_qty ELSE 0 END), 0) AS missing_qty
            FROM purchase_receipt_items AS pri
            WHERE pri.po_item_id IN (${Prisma.join(rows.map((row) => row.id))})
            GROUP BY pri.po_item_id
        `),
        prisma.supplierMaterial.findMany({
            where: {
                supplier_id: { in: [...new Set(rows.map((row) => row.po.supplier_id))] },
                raw_material_id: { in: [...new Set(rows.map((row) => row.rm_id))] },
            },
            select: { supplier_id: true, raw_material_id: true, lead_time: true },
        }),
    ]);
    const receiptByItemId = new Map(receiptTotals.map((row) => [row.po_item_id, row]));
    const leadTimeByPair = new Map(
        supplierMaterials.map((material) => [`${material.supplier_id}:${material.raw_material_id}`, material.lead_time]),
    );
    const zero = new Prisma.Decimal(0);

    const items = rows.map((row, index): ResponsePurchaseOrderLineDTO => {
        const receipt = receiptByItemId.get(row.id);
        const netReceivedQty = new Prisma.Decimal(receipt?.net_received_qty ?? zero);
        const missingQty = new Prisma.Decimal(receipt?.missing_qty ?? zero);
        const openQty = Prisma.Decimal.max(
            row.ordered_qty.minus(row.cancelled_qty).minus(netReceivedQty).minus(missingQty),
            zero,
        );
        // Rows written by the previous API during rollout have null snapshots.
        const fallback = lineSnapshot(row.ordered_qty, row.unit_price, new Prisma.Decimal(row.po.exchange_rate));
        const leadTime = leadTimeByPair.get(`${row.po.supplier_id}:${row.rm_id}`) ?? null;
        return {
            po: {
                slug: row.po.slug,
                po_number: row.po.po_number,
                category: derivePurchaseOrderCategory(row.po.supplier),
                status: row.po.status,
                currency: row.po.currency,
                po_date: row.po.po_date,
                supplier: { slug: row.po.supplier.slug, code: row.po.supplier.code, name: row.po.supplier.name },
            },
            line: {
                slug: row.slug,
                rm: { slug: row.rm.slug, code: row.rm.barcode, name: row.rm.name, uom: row.rm.unit?.name ?? null },
                ordered_qty: toNumber(row.ordered_qty),
                net_received_qty: toNumber(netReceivedQty),
                missing_qty: toNumber(missingQty),
                cancelled_qty: toNumber(row.cancelled_qty),
                open_qty: toNumber(openQty),
                unit_price: toNumber(row.unit_price),
                unit_price_idr: toMoneyNumber(row.unit_price_idr ?? fallback.unit_price_idr),
                line_total: toMoneyNumber(row.line_total ?? fallback.line_total),
                line_total_idr: toMoneyNumber(row.line_total_idr ?? fallback.line_total_idr),
                expected_delivery_date: toDate(row.expected_delivery_date),
                estimated_arrival_date: leadTime === null ? null : new Date(row.po.po_date.getTime() + leadTime * MS_PER_DAY),
                notes: row.notes,
            },
            continues_from_previous: index === 0 && previous?.po_id === row.po_id,
            continues_on_next: index === rows.length - 1 && next?.po_id === row.po_id,
        };
    });

    return { items, total, page, take: limit, query };
};
```

`new Prisma.Decimal(receipt?.net_received_qty ?? zero)` normalizes driver values that some adapters return as strings for `numeric` aggregates.

- [x] **Step 4: Run the tests and typecheck to verify they pass**

Run: `cd apps/api && bun run typecheck && NODE_ENV=test bun test --serial --timeout 60000 src/test/purchase/po/po.lines.service.test.ts`
Expected: typecheck clean; 7 pass, 0 fail.

- [x] **Step 5: Commit**

```bash
cd /home/ubuntu/erp-mandalika
git stash push bun.lock
git add apps/api/src/modules/application/purchase/po/po.service.ts apps/api/src/test/purchase/po/po.lines.service.test.ts
git commit -m "feat(purchase): list lifecycle PO lines per item

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git stash pop
```

---

### Task 5: Backend — controller handler and `/lines` route

**REQUIRED SKILL:** `backend-controller-routes`, `backend-type-safety`, `backend-testing`, `rbac-permissions`, `test-driven-development`

**Files:**
- Modify: `apps/api/src/modules/application/purchase/po/po.controller.ts`
- Modify: `apps/api/src/modules/application/purchase/po/po.route.ts`
- Test: `apps/api/src/test/purchase/po/po.routes.test.ts`

**Verification:** `cd apps/api && NODE_ENV=test bun test --serial --timeout 60000 src/test/purchase/po/po.routes.test.ts` → all pass

- [x] **Step 1: Write the failing route tests**

In `po.routes.test.ts`, extend the `@erp/shared/purchase/po/po.schema` import with `QueryPurchaseOrderLineSchema` and `ResponsePurchaseOrderLineSchema`. Then append:

```ts
describe("purchase PO lines route", () => {
    const PurchaseOrderLineEnvelopeSchema = z.object({
        status: z.literal("success"),
        data: z.object({
            items: ResponsePurchaseOrderLineSchema.array(),
            total: z.number().int().nonnegative(),
            page: z.number().int().positive(),
            take: z.number().int().positive(),
            query: QueryPurchaseOrderLineSchema,
        }),
    });

    test("resolves /lines before /:slug and returns a paginated line envelope", async () => {
        const response = await app.request("/api/app/purchase/po/lines?status=ORDERED&category=LOCAL", { headers: auth(readToken) });
        expect(response.status).toBe(200);
        const body = PurchaseOrderLineEnvelopeSchema.parse(await response.json());
        expect(body.data).toMatchObject({ page: 1, take: 25 });
    });

    test("validates the strict lifecycle query", async () => {
        for (const query of ["", "?status=DRAFT", "?status=ORDERED&scope=draft", "?status=ORDERED&take=101", "?status=ORDERED&foo=bar"]) {
            expect((await app.request(`/api/app/purchase/po/lines${query}`, { headers: auth(readToken) })).status).toBe(400);
        }
    });

    test("requires authentication and a PO read permission", async () => {
        expect((await app.request("/api/app/purchase/po/lines?status=ORDERED")).status).toBe(401);
        expect((await app.request("/api/app/purchase/po/lines?status=ORDERED", { headers: auth(noPermToken) })).status).toBe(403);
        expect((await app.request("/api/app/purchase/po/lines?status=ORDERED", { headers: auth(forecastOnlyToken) })).status).toBe(403);
    });

    test("returns an empty page for an unreadable category", async () => {
        const response = await app.request("/api/app/purchase/po/lines?status=ORDERED&category=FRAGRANCE", { headers: auth(readToken) });
        expect(response.status).toBe(200);
        expect(PurchaseOrderLineEnvelopeSchema.parse(await response.json()).data).toMatchObject({ items: [], total: 0 });
    });
});
```

The existing test "retired open endpoints require read permission before returning 404" already guards `/open-lines` and `/open/by-rm/*`. Keep it unchanged.

- [x] **Step 2: Run the tests to verify they fail**

Run: `cd apps/api && NODE_ENV=test bun test --serial --timeout 60000 src/test/purchase/po/po.routes.test.ts -t "purchase PO lines route"`
Expected: FAIL. `/lines` falls through to `/:slug` (404 or 403, not 200/400).

- [x] **Step 3: Add the controller handler**

In `po.controller.ts`, add `QueryPurchaseOrderLineDTO` to the `./po.schema.js` type import, then add after `listHandler`:

```ts
export const listLinesHandler = async (c: PurchaseContext) => {
    const query = getValidated<QueryPurchaseOrderLineDTO>(c, "query");
    return sendSuccess(c, await poService.listLines(query, c.get("user")), 200);
};
```

- [x] **Step 4: Register the route**

In `po.route.ts`:
- Add `QueryPurchaseOrderLineSchema` to the `./po.schema.js` import.
- Add `listLinesHandler` to the `./po.controller.js` import.
- Insert directly after the `poRoute.get("/open/by-rm/:rm_slug", ...)` tombstone line, before `poRoute.post("/", ...)`:

```ts
poRoute.get("/lines", requireAnyPerm(...readPermissions), validate("query", QueryPurchaseOrderLineSchema, 400), listLinesHandler);
```

- [x] **Step 5: Run the tests, typecheck and conventions to verify they pass**

Run: `cd apps/api && bun run typecheck && bun run check:conventions && NODE_ENV=test bun test --serial --timeout 60000 src/test/purchase/po/po.routes.test.ts`
Expected: typecheck clean; `0 error`; all route tests pass, including the retired-endpoint tombstone test.

- [x] **Step 6: Commit**

```bash
cd /home/ubuntu/erp-mandalika
git stash push bun.lock
git add apps/api/src/modules/application/purchase/po/po.controller.ts apps/api/src/modules/application/purchase/po/po.route.ts apps/api/src/test/purchase/po/po.routes.test.ts
git commit -m "feat(purchase): expose GET /purchase/po/lines

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git stash pop
```

---

### Task 6: Frontend — view-mode preference storage

**REQUIRED SKILL:** `frontend-type-safety`, `frontend-testing`, `test-driven-development`

**Files:**
- Create: `apps/web/src/features/purchase/po/po-view-mode.ts`
- Test: `apps/web/src/test/purchase/po/po-view-mode.test.ts`

**Verification:** `cd apps/web && bunx vitest run --config vitest.logic.config.ts src/test/purchase/po/po-view-mode.test.ts` → all pass

- [x] **Step 1: Write the failing tests**

```ts
import { describe, expect, test } from "vitest";
import {
    DEFAULT_PURCHASE_ORDER_VIEW_MODE,
    PO_VIEW_MODE_KEY,
    readPurchaseOrderViewMode,
    writePurchaseOrderViewMode,
} from "@/features/purchase/po/po-view-mode";

const memoryStorage = () => {
    const values = new Map<string, string>();
    return {
        values,
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => void values.set(key, value),
    };
};

describe("purchase order view mode preference", () => {
    test("defaults to the per-PO view", () => {
        expect(DEFAULT_PURCHASE_ORDER_VIEW_MODE).toBe("po");
        expect(readPurchaseOrderViewMode("u-a", memoryStorage())).toBe("po");
        expect(readPurchaseOrderViewMode(null, memoryStorage())).toBe("po");
    });

    test("stores the choice under a per-user key", () => {
        const storage = memoryStorage();
        writePurchaseOrderViewMode("u-a", "item", storage);

        expect(storage.values.get(`${PO_VIEW_MODE_KEY}:u-a`)).toBe(JSON.stringify("item"));
        expect(readPurchaseOrderViewMode("u-a", storage)).toBe("item");
        expect(readPurchaseOrderViewMode("u-b", storage)).toBe("po");
    });

    test("never writes without a user", () => {
        const storage = memoryStorage();
        writePurchaseOrderViewMode(null, "item", storage);
        expect(storage.values.size).toBe(0);
    });

    test.each(["not-json", JSON.stringify("grid"), JSON.stringify(1)])("falls back to default for stored %p", (raw) => {
        const storage = memoryStorage();
        storage.values.set(`${PO_VIEW_MODE_KEY}:u-a`, raw);
        expect(readPurchaseOrderViewMode("u-a", storage)).toBe("po");
    });

    test("survives blocked storage", () => {
        const blocked = {
            getItem: () => { throw new Error("blocked"); },
            setItem: () => { throw new Error("blocked"); },
        };
        expect(readPurchaseOrderViewMode("u-a", blocked)).toBe("po");
        expect(() => writePurchaseOrderViewMode("u-a", "item", blocked)).not.toThrow();
    });
});
```

- [x] **Step 2: Run the tests to verify they fail**

Run: `cd apps/web && bunx vitest run --config vitest.logic.config.ts src/test/purchase/po/po-view-mode.test.ts`
Expected: FAIL with "Failed to resolve import '@/features/purchase/po/po-view-mode'".

- [x] **Step 3: Implement the module**

```ts
import { z } from "zod";

// Browser-local UI preference only; never sent to the API.
export const PO_VIEW_MODE_KEY = "purchase.po.view-mode.v1";

const PurchaseOrderViewModeSchema = z.enum(["po", "item"]);
export type PurchaseOrderViewMode = z.infer<typeof PurchaseOrderViewModeSchema>;

export const DEFAULT_PURCHASE_ORDER_VIEW_MODE: PurchaseOrderViewMode = "po";

const browserStorage = (): Storage | undefined => {
    try {
        return typeof window === "undefined" ? undefined : window.localStorage;
    } catch {
        return undefined;
    }
};

const storageKey = (userId: string): string => `${PO_VIEW_MODE_KEY}:${userId}`;

export function readPurchaseOrderViewMode(
    userId: string | null,
    storage: Pick<Storage, "getItem"> | undefined = browserStorage(),
): PurchaseOrderViewMode {
    if (userId === null) return DEFAULT_PURCHASE_ORDER_VIEW_MODE;
    try {
        const raw = storage?.getItem(storageKey(userId));
        if (!raw) return DEFAULT_PURCHASE_ORDER_VIEW_MODE;
        const parsed = PurchaseOrderViewModeSchema.safeParse(JSON.parse(raw));
        return parsed.success ? parsed.data : DEFAULT_PURCHASE_ORDER_VIEW_MODE;
    } catch {
        return DEFAULT_PURCHASE_ORDER_VIEW_MODE;
    }
}

export function writePurchaseOrderViewMode(
    userId: string | null,
    mode: PurchaseOrderViewMode,
    storage: Pick<Storage, "setItem"> | undefined = browserStorage(),
): void {
    if (userId === null) return;
    try {
        storage?.setItem(storageKey(userId), JSON.stringify(mode));
    } catch {
        // Storage may be blocked; the choice still applies in memory for this page.
    }
}
```

`PurchaseOrderViewModeSchema` is a UI-only enum, not a wire contract (F005 allows local UI constants).

- [x] **Step 4: Run the tests to verify they pass**

Run: `cd apps/web && bunx vitest run --config vitest.logic.config.ts src/test/purchase/po/po-view-mode.test.ts`
Expected: PASS (7 tests).

- [x] **Step 5: Commit**

```bash
cd /home/ubuntu/erp-mandalika
git stash push bun.lock
git add apps/web/src/features/purchase/po/po-view-mode.ts apps/web/src/test/purchase/po/po-view-mode.test.ts
git commit -m "feat(web): store the PO list view mode per user

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git stash pop
```

---

### Task 7: Frontend — line grouping logic

**REQUIRED SKILL:** `frontend-type-safety`, `frontend-testing`, `test-driven-development`

**Files:**
- Create: `apps/web/src/features/purchase/po/po-line-groups.ts`
- Test: `apps/web/src/test/purchase/po/po-line-groups.test.ts`

**Verification:** `cd apps/web && bunx vitest run --config vitest.logic.config.ts src/test/purchase/po/po-line-groups.test.ts` → all pass

- [x] **Step 1: Write the failing tests**

```ts
import { describe, expect, test } from "vitest";
import { getPurchaseOrderLineGroups, PURCHASE_ORDER_LINE_GROUP_TONES } from "@/features/purchase/po/po-line-groups";

const row = (poSlug: string, lineSlug: string) => ({ po: { slug: poSlug }, line: { slug: lineSlug } });

describe("getPurchaseOrderLineGroups", () => {
    test("marks the first row of each PO and alternates two tones", () => {
        const groups = getPurchaseOrderLineGroups([row("a", "a1"), row("a", "a2"), row("b", "b1"), row("c", "c1"), row("c", "c2")]);
        const [even, odd] = PURCHASE_ORDER_LINE_GROUP_TONES;

        expect([...groups.entries()]).toEqual([
            ["a1", { isGroupStart: true, tone: even }],
            ["a2", { isGroupStart: false, tone: even }],
            ["b1", { isGroupStart: true, tone: odd }],
            ["c1", { isGroupStart: true, tone: even }],
            ["c2", { isGroupStart: false, tone: even }],
        ]);
    });

    test("returns an empty map for no rows", () => {
        expect(getPurchaseOrderLineGroups([]).size).toBe(0);
    });

    test("uses the first two Forecast group tones", () => {
        expect(PURCHASE_ORDER_LINE_GROUP_TONES).toEqual(["bg-primary/5", "bg-info/10"]);
    });
});
```

- [x] **Step 2: Run the tests to verify they fail**

Run: `cd apps/web && bunx vitest run --config vitest.logic.config.ts src/test/purchase/po/po-line-groups.test.ts`
Expected: FAIL with "Failed to resolve import '@/features/purchase/po/po-line-groups'".

- [x] **Step 3: Implement the module**

```ts
// Same first two tones as the Forecast group palette; PO groups are contiguous, so two alternate cleanly.
export const PURCHASE_ORDER_LINE_GROUP_TONES = ["bg-primary/5", "bg-info/10"] as const;

export type PurchaseOrderLineGroup = {
    isGroupStart: boolean;
    tone: (typeof PURCHASE_ORDER_LINE_GROUP_TONES)[number];
};

/** Keyed by line slug: whether the row opens its PO group on this page, and the group's tone. */
export function getPurchaseOrderLineGroups(
    rows: ReadonlyArray<{ po: { slug: string }; line: { slug: string } }>,
): ReadonlyMap<string, PurchaseOrderLineGroup> {
    const groups = new Map<string, PurchaseOrderLineGroup>();
    let groupIndex = -1;
    rows.forEach((row, index) => {
        const isGroupStart = rows[index - 1]?.po.slug !== row.po.slug;
        if (isGroupStart) groupIndex += 1;
        groups.set(row.line.slug, {
            isGroupStart,
            tone: PURCHASE_ORDER_LINE_GROUP_TONES[groupIndex % PURCHASE_ORDER_LINE_GROUP_TONES.length] ?? PURCHASE_ORDER_LINE_GROUP_TONES[0],
        });
    });
    return groups;
}
```

- [x] **Step 4: Run the tests to verify they pass**

Run: `cd apps/web && bunx vitest run --config vitest.logic.config.ts src/test/purchase/po/po-line-groups.test.ts`
Expected: PASS (3 tests).

- [x] **Step 5: Commit**

```bash
cd /home/ubuntu/erp-mandalika
git stash push bun.lock
git add apps/web/src/features/purchase/po/po-line-groups.ts apps/web/src/test/purchase/po/po-line-groups.test.ts
git commit -m "feat(web): group PO lines with alternating tones

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git stash pop
```

---

### Task 8: Frontend — `listLines` service

**REQUIRED SKILL:** `frontend-service`, `frontend-schema-dto`, `frontend-type-safety`, `frontend-testing`, `test-driven-development`

**Files:**
- Modify: `apps/web/src/features/purchase/po/po.service.ts`
- Test: `apps/web/src/test/purchase/po/po.service.test.ts`

**Verification:** `cd apps/web && bunx vitest run --config vitest.logic.config.ts src/test/purchase/po/po.service.test.ts` → all pass

- [x] **Step 1: Write the failing tests**

Append inside `describe("purchasePoService", () => { ... })` in `po.service.test.ts`:

```ts
    const lineRow = {
        po: {
            slug: "po-a", po_number: "PO-202609-0001", category: "LOCAL", status: "ORDERED", currency: "IDR",
            po_date: "2026-09-10T00:00:00.000Z", supplier: { slug: "sup-a", code: "SUP-A", name: "Supplier A" },
        },
        line: {
            slug: "poi-a", rm: { slug: "rm-a", code: "RM-A", name: "RM A", uom: "KG" },
            ordered_qty: 100, net_received_qty: 40, missing_qty: 10, cancelled_qty: 0, open_qty: 50,
            unit_price: 1000, unit_price_idr: 1000, line_total: 100000, line_total_idr: 100000,
            expected_delivery_date: null, estimated_arrival_date: null, notes: null,
        },
        continues_from_previous: false,
        continues_on_next: false,
    };

    test("listLines() calls GET /purchase/po/lines with the strict line query", async () => {
        apiFetchMock.mockResolvedValue({ items: [lineRow], total: 1, page: 1, take: 25, query: {} } as never);

        const result = await poService.listLines({ status: "ORDERED", category: "LOCAL", rm_slug: "rm-a", page: 1, take: 25, sort_by: "po_date", sort_order: "desc" });

        expect(apiFetchMock).toHaveBeenCalledWith("/purchase/po/lines", {
            searchParams: expect.objectContaining({ status: "ORDERED", category: "LOCAL", rm_slug: "rm-a", sort_by: "po_date", sort_order: "desc" }),
        });
        const [, options] = apiFetchMock.mock.lastCall!;
        expect(options?.searchParams).not.toHaveProperty("scope");
        expect(result.items[0]!.po.po_date).toBeInstanceOf(Date);
    });

    test("listLines() rejects rows that violate the shared line schema", async () => {
        apiFetchMock.mockResolvedValue({ items: [{ ...lineRow, continues_on_next: "yes" }], total: 1, page: 1, take: 25, query: {} } as never);
        await expect(poService.listLines({ status: "ORDERED", page: 1, take: 25 })).rejects.toThrow();
    });
```

If `apiFetchMock` is reset per test in this file's `beforeEach`, these tests need no extra reset. Otherwise add `apiFetchMock.mockReset()` as the first line of each new test.

- [x] **Step 2: Run the tests to verify they fail**

Run: `cd apps/web && bunx vitest run --config vitest.logic.config.ts src/test/purchase/po/po.service.test.ts`
Expected: FAIL with "poService.listLines is not a function".

- [x] **Step 3: Implement `listLines`**

In `po.service.ts`, extend the `@erp/shared/purchase/po/po.schema` import with `QueryPurchaseOrderLineSchema`, `ResponsePurchaseOrderLineSchema`, `type QueryPurchaseOrderLineDTO` and `type ResponsePurchaseOrderLineDTO`. Then add after `export const list = ...`:

```ts
const toLineParams = (query: QueryPurchaseOrderLineDTO): QueryParams => {
    const parsed = QueryPurchaseOrderLineSchema.parse(query);
    return {
        search: parsed.search,
        status: parsed.status,
        category: parsed.category,
        supplier_slug: parsed.supplier_slug,
        rm_slug: parsed.rm_slug,
        po_month: parsed.po_month,
        po_year: parsed.po_year,
        page: parsed.page,
        take: parsed.take,
        sort_by: parsed.sort_by,
        sort_order: parsed.sort_order,
        payment_status: parsed.payment_status,
    };
};

export const listLines = (
    query: QueryPurchaseOrderLineDTO,
): Promise<PaginatedResponse<ResponsePurchaseOrderLineDTO, QueryPurchaseOrderLineDTO>> =>
    apiFetch<PaginatedResponse<ResponsePurchaseOrderLineDTO, QueryPurchaseOrderLineDTO>>(`${BASE}/lines`, {
        searchParams: toLineParams(query),
    }).then((response) => ({
        ...response,
        items: ResponsePurchaseOrderLineSchema.array().parse(response.items),
    }));
```

- [x] **Step 4: Run the tests to verify they pass**

Run: `cd apps/web && bunx vitest run --config vitest.logic.config.ts src/test/purchase/po/po.service.test.ts`
Expected: PASS (existing + 2 new).

- [x] **Step 5: Commit**

```bash
cd /home/ubuntu/erp-mandalika
git stash push bun.lock
git add apps/web/src/features/purchase/po/po.service.ts apps/web/src/test/purchase/po/po.service.test.ts
git commit -m "feat(web): add PO lines service

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git stash pop
```

---

### Task 9: Frontend — lines query, query mapping and view-mode hook

**REQUIRED SKILL:** `frontend-query-hooks`, `frontend-type-safety`, `frontend-testing`, `test-driven-development`

**Depends on:** Tasks 6 and 8.

**Files:**
- Modify: `apps/web/src/features/purchase/po/po.queries.ts`
- Modify: `apps/web/src/features/purchase/po/use.po.ts`
- Modify: `apps/web/src/test/purchase/po/po.queries.test.ts`
- Create: `apps/web/src/test/purchase/po/use.po-view.test.tsx`

**Verification:** `cd apps/web && bunx vitest run --config vitest.logic.config.ts src/test/purchase/po/po.queries.test.ts src/test/purchase/po/use.po-view.test.tsx src/test/purchase/po/use.po.test.tsx` → all pass

- [x] **Step 1: Write the failing query tests**

In `po.queries.test.ts`, add `listLines: vi.fn(),` to the `vi.mock("@/features/purchase/po/po.service", ...)` object. Add `const listLinesMock = vi.mocked(poService.listLines);` and `listLinesMock.mockReset();` in `beforeEach`. Append:

```ts
describe("purchase PO line queries", () => {
    it("keys lines under the purchase-po root so PO mutations invalidate them", () => {
        const query = { status: "ORDERED" as const, page: 1, take: 25 };
        expect(purchasePoKeys.lines(query)).toEqual(["purchase-po", "lines", query]);
        expect(poQueries.lines(query).queryKey).toEqual(purchasePoKeys.lines(query));
    });

    it("delegates lines to the service", async () => {
        listLinesMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 25, query: { status: "ORDERED" } } as never);
        const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        await qc.fetchQuery(poQueries.lines({ status: "ORDERED", page: 1, take: 25 }));
        expect(listLinesMock).toHaveBeenCalledWith({ status: "ORDERED", page: 1, take: 25 });
    });
});
```

- [x] **Step 2: Write the failing hook tests**

Create `apps/web/src/test/purchase/po/use.po-view.test.tsx`:

```tsx
/** @vitest-environment jsdom */
import { beforeEach, describe, expect, test, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";

const listLinesMock = vi.fn();
vi.mock("@/features/purchase/po/po.service", () => ({
    listLines: (...args: unknown[]) => listLinesMock(...args),
}));

import { currentUserAtom } from "@/features/auth/auth.store";
import type { AuthUser } from "@/features/auth/auth.schema";
import { PO_VIEW_MODE_KEY } from "@/features/purchase/po/po-view-mode";
import {
    toPurchaseOrderLineQuery,
    usePurchaseOrderLinesQuery,
    usePurchaseOrderViewMode,
} from "@/features/purchase/po/use.po";

const user = (id: string): AuthUser => ({
    id, email: `${id}@test.local`, status: "ACTIVE", role: "STAFF", permissions: [],
    profile: { first_name: id, last_name: null, photo: null },
});

const makeWrapper = (store = createStore()) => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return function Wrapper({ children }: { children: ReactNode }) {
        return <Provider store={store}><QueryClientProvider client={qc}>{children}</QueryClientProvider></Provider>;
    };
};

beforeEach(() => {
    window.localStorage.clear();
    listLinesMock.mockReset();
});

describe("toPurchaseOrderLineQuery", () => {
    test("drops draft scope and pins the lifecycle status", () => {
        expect(toPurchaseOrderLineQuery(
            { scope: "draft", status: "RECEIVED", category: "LOCAL", search: "abc", page: 2, take: 50, sort_by: "po_date", sort_order: "desc" },
            "ORDERED",
        )).toEqual({ status: "ORDERED", category: "LOCAL", search: "abc", page: 2, take: 50, sort_by: "po_date", sort_order: "desc" });
    });
});

describe("usePurchaseOrderLinesQuery", () => {
    test("returns rows and pagination meta from the lines service", async () => {
        listLinesMock.mockResolvedValue({ items: [], total: 7, page: 1, take: 25, query: { status: "ORDERED" } });
        const { result } = renderHook(() => usePurchaseOrderLinesQuery({ status: "ORDERED", page: 1, take: 25 }), { wrapper: makeWrapper() });

        await waitFor(() => expect(result.current.meta?.total).toBe(7));
        expect(result.current.data).toEqual([]);
        expect(listLinesMock).toHaveBeenCalledWith({ status: "ORDERED", page: 1, take: 25 });
    });
});

describe("usePurchaseOrderViewMode", () => {
    test("persists per user and follows a user switch", () => {
        const store = createStore();
        store.set(currentUserAtom, user("u-a"));
        const { result } = renderHook(() => usePurchaseOrderViewMode(), { wrapper: makeWrapper(store) });

        expect(result.current[0]).toBe("po");
        act(() => result.current[1]("item"));
        expect(result.current[0]).toBe("item");
        expect(window.localStorage.getItem(`${PO_VIEW_MODE_KEY}:u-a`)).toBe(JSON.stringify("item"));

        act(() => store.set(currentUserAtom, user("u-b")));
        expect(result.current[0]).toBe("po");

        act(() => store.set(currentUserAtom, user("u-a")));
        expect(result.current[0]).toBe("item");
    });

    test("keeps the choice in memory without a user", () => {
        const { result } = renderHook(() => usePurchaseOrderViewMode(), { wrapper: makeWrapper() });
        act(() => result.current[1]("item"));
        expect(result.current[0]).toBe("item");
        expect(window.localStorage.length).toBe(0);
    });
});
```

- [x] **Step 3: Run the tests to verify they fail**

Run: `cd apps/web && bunx vitest run --config vitest.logic.config.ts src/test/purchase/po/po.queries.test.ts src/test/purchase/po/use.po-view.test.tsx`
Expected: FAIL. `purchasePoKeys.lines is not a function`; `toPurchaseOrderLineQuery`/`usePurchaseOrderLinesQuery`/`usePurchaseOrderViewMode` are not exported.

- [x] **Step 4: Implement the queries**

In `po.queries.ts`, extend the type import with `QueryPurchaseOrderLineDTO`. Add to `purchasePoKeys` after `list`:

```ts
    lines: (query: QueryPurchaseOrderLineDTO) => [...purchasePoKeys.all, "lines", query] as const,
```

Add to `poQueries` after `list`:

```ts
    lines: (query: QueryPurchaseOrderLineDTO) =>
        queryOptions({
            queryKey: purchasePoKeys.lines(query),
            queryFn: () => poService.listLines(query),
            placeholderData: keepPreviousData,
        }),
```

- [x] **Step 5: Implement the hooks**

In `use.po.ts`:
- Add `import { useAtomValue } from "jotai";`.
- Add `import { currentUserAtom } from "@/features/auth/auth.store";`.
- Add `import { readPurchaseOrderViewMode, writePurchaseOrderViewMode, type PurchaseOrderViewMode } from "./po-view-mode";`.
- Extend the `@erp/shared/purchase/po/po.schema` type import with `QueryPurchaseOrderLineDTO`.

Then add after `usePurchaseOrderApprovalQuery`:

```ts
/** Lifecycle per-item rows + pagination envelope. Mounted only in the item view. */
export function usePurchaseOrderLinesQuery(query: QueryPurchaseOrderLineDTO) {
    const queryResult = useQuery(poQueries.lines(query));
    return {
        data: queryResult.data?.items ?? [],
        meta: queryResult.data,
        isLoading: queryResult.isLoading,
        isError: queryResult.isError,
        isFetching: queryResult.isFetching,
        refetch: queryResult.refetch,
    };
}

/** Per-user list view preference ("po" | "item"), persisted in localStorage. */
export function usePurchaseOrderViewMode(): readonly [PurchaseOrderViewMode, (mode: PurchaseOrderViewMode) => void] {
    const userId = useAtomValue(currentUserAtom)?.id ?? null;
    const [state, setState] = useState(() => ({ userId, mode: readPurchaseOrderViewMode(userId) }));
    if (state.userId !== userId) {
        // Another user signed in on this browser: adopt their stored preference.
        setState({ userId, mode: readPurchaseOrderViewMode(userId) });
    }
    const setMode = useCallback((mode: PurchaseOrderViewMode) => {
        writePurchaseOrderViewMode(userId, mode);
        setState({ userId, mode });
    }, [userId]);
    return [state.userId === userId ? state.mode : readPurchaseOrderViewMode(userId), setMode] as const;
}
```

Add after the `type LifecycleStatus = ...` declaration:

```ts
/** Lifecycle list query → strict line query (drops draft scope, pins the exact lifecycle status). */
export const toPurchaseOrderLineQuery = (
    query: QueryPurchaseOrderDTO,
    status: LifecycleStatus,
): QueryPurchaseOrderLineDTO => ({
    ...(query.search === undefined ? {} : { search: query.search }),
    status,
    ...(query.category === undefined ? {} : { category: query.category }),
    ...(query.supplier_slug === undefined ? {} : { supplier_slug: query.supplier_slug }),
    ...(query.rm_slug === undefined ? {} : { rm_slug: query.rm_slug }),
    ...(query.po_month === undefined ? {} : { po_month: query.po_month }),
    ...(query.po_year === undefined ? {} : { po_year: query.po_year }),
    ...(query.page === undefined ? {} : { page: query.page }),
    ...(query.take === undefined ? {} : { take: query.take }),
    ...(query.sort_by === undefined ? {} : { sort_by: query.sort_by }),
    ...(query.sort_order === undefined ? {} : { sort_order: query.sort_order }),
    ...(query.payment_status === undefined ? {} : { payment_status: query.payment_status }),
});
```

Undefined keys are omitted so the TanStack query key stays stable and the expected `toEqual` holds.

- [x] **Step 6: Run the tests to verify they pass**

Run: `cd apps/web && bunx vitest run --config vitest.logic.config.ts src/test/purchase/po/po.queries.test.ts src/test/purchase/po/use.po-view.test.tsx src/test/purchase/po/use.po.test.tsx && bun run typecheck`
Expected: all pass (existing `use.po.test.tsx` included as regression); typecheck clean.

- [x] **Step 7: Commit**

```bash
cd /home/ubuntu/erp-mandalika
git stash push bun.lock
git add apps/web/src/features/purchase/po/po.queries.ts apps/web/src/features/purchase/po/use.po.ts apps/web/src/test/purchase/po/po.queries.test.ts apps/web/src/test/purchase/po/use.po-view.test.tsx
git commit -m "feat(web): add PO lines query and view mode hook

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git stash pop
```

---

### Task 10: Frontend UI — toggle, line table, list integration

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-type-safety`, `rbac-permissions` (reuses the existing `hasAll(purchaseCapabilityPermissions(category, "read"))` gate for links), `webapp-testing` (browser evidence)

**Depends on:** Tasks 7 and 9. Browser verification also needs Task 5 merged into the running API.

**Files:**
- Create: `apps/web/src/features/purchase/po/components/po-view-mode-toggle.tsx`
- Create: `apps/web/src/features/purchase/po/components/po-line-table.tsx`
- Modify: `apps/web/src/features/purchase/po/components/index.tsx`

**Testing scope:** presentation-only, so browser/visual evidence replaces component unit tests (testing policy). Read `docs/DESIGN.md` first; its rules are pending, so use `apps/web/src/styles.css` + `frontend-ui-design` as the baseline.

**Verification:** `cd apps/web && bun run typecheck && bun run check:conventions` → clean; browser checklist in Step 5 recorded with screenshots

- [x] **Step 1: Create the toggle**

`apps/web/src/features/purchase/po/components/po-view-mode-toggle.tsx`:

```tsx
import { FileText, Rows3 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { PurchaseOrderViewMode } from "../po-view-mode";

const OPTIONS = [
    { value: "po", label: "Per PO", icon: FileText },
    { value: "item", label: "Per Item", icon: Rows3 },
] as const satisfies ReadonlyArray<{ value: PurchaseOrderViewMode; label: string; icon: typeof FileText }>;

export function PurchaseOrderViewModeToggle({
    mode,
    onModeChange,
}: {
    mode: PurchaseOrderViewMode;
    onModeChange: (mode: PurchaseOrderViewMode) => void;
}) {
    return (
        <div role="group" aria-label="Tampilan daftar Purchase Order" className="inline-flex w-fit gap-1 rounded-md border border-border bg-card p-1">
            {OPTIONS.map((option) => {
                const active = mode === option.value;
                const Icon = option.icon;
                return (
                    <Button
                        key={option.value}
                        type="button"
                        size="sm"
                        variant={active ? "secondary" : "ghost"}
                        aria-pressed={active}
                        onClick={() => onModeChange(option.value)}
                        className={cn("min-h-11 gap-1.5 px-3 text-xs font-bold", active && "text-foreground")}
                    >
                        <Icon className="size-3.5" aria-hidden />
                        {option.label}
                    </Button>
                );
            })}
        </div>
    );
}
```

- [x] **Step 2: Create the line table**

`apps/web/src/features/purchase/po/components/po-line-table.tsx`:

```tsx
import { useMemo } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { Link } from "@tanstack/react-router";
import { Eye } from "lucide-react";
import type { ResponsePurchaseOrderLineDTO } from "@erp/shared/purchase/po/po.schema";
import { purchaseCapabilityPermissions } from "@erp/shared/rbac/purchase-capabilities";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/table/data";
import { usePermissions } from "@/features/auth/use.permissions";
import { cn, formatCurrencyAmount, formatIdr } from "@/lib/utils";
import { formatPoNumberLabel } from "../po-number-label";
import { getPurchaseOrderLineGroups } from "../po-line-groups";
import { PurchaseOrderStatusBadge } from "./po-status-badge";

type Row = ResponsePurchaseOrderLineDTO;

const formatDate = (value: Date | null): string => (value ? value.toLocaleDateString("id-ID") : "—");
const qty = (value: number, tone = "text-foreground") => <span className={cn("font-mono text-sm font-bold", tone)}>{value}</span>;

export function PurchaseOrderLineTable({
    rows,
    total,
    page,
    pageSize,
    onPageChange,
    onPageSizeChange,
}: {
    rows: Row[];
    total: number;
    page: number;
    pageSize: number;
    onPageChange: (page: number) => void;
    onPageSizeChange: (size: number) => void;
}) {
    const { hasAll } = usePermissions();
    const groups = useMemo(() => getPurchaseOrderLineGroups(rows), [rows]);

    const columns = useMemo<ColumnDef<Row>[]>(() => {
        const isStart = (row: Row): boolean => groups.get(row.line.slug)?.isGroupStart ?? true;
        const canRead = (row: Row): boolean => hasAll(purchaseCapabilityPermissions(row.po.category, "read"));
        const base: ColumnDef<Row>[] = [
            {
                id: "po_number",
                header: "Nomor",
                cell: ({ row }) => isStart(row.original) ? (
                    <div className="flex flex-col items-start gap-1">
                        {canRead(row.original) ? (
                            <Link to="/purchase/po/$slug" params={{ slug: row.original.po.slug }} className="font-mono text-sm font-bold text-info hover:underline">
                                {formatPoNumberLabel(row.original.po)}
                            </Link>
                        ) : <span className="font-mono text-sm font-bold text-foreground">{formatPoNumberLabel(row.original.po)}</span>}
                        {row.original.continues_from_previous && (
                            <Badge variant="outline" className="px-1.5 py-0 text-[10px] font-bold text-muted-foreground">Lanjutan</Badge>
                        )}
                    </div>
                ) : null,
            },
            {
                id: "supplier",
                header: "Supplier",
                cell: ({ row }) => isStart(row.original) ? (
                    <div className="flex flex-col">
                        <span className="text-sm font-bold text-foreground">{row.original.po.supplier.name}</span>
                        <span className="text-[9px] text-muted-foreground">{row.original.po.supplier.code}</span>
                    </div>
                ) : null,
            },
            {
                id: "po_date",
                header: "Tanggal PO",
                cell: ({ row }) => isStart(row.original)
                    ? <span className="text-[9px] font-semibold text-muted-foreground">{formatDate(row.original.po.po_date)}</span>
                    : null,
            },
            {
                id: "status",
                header: "Status",
                cell: ({ row }) => isStart(row.original) ? <PurchaseOrderStatusBadge status={row.original.po.status} /> : null,
            },
            {
                id: "rm",
                header: "Material",
                cell: ({ row }) => (
                    <div className="flex min-w-40 flex-col">
                        <span className="text-sm font-bold text-foreground">{row.original.line.rm.name}</span>
                        <span className="text-[9px] text-muted-foreground">
                            {[row.original.line.rm.code, row.original.line.rm.uom].filter(Boolean).join(" · ") || "—"}
                        </span>
                    </div>
                ),
            },
            { id: "ordered_qty", header: "Order", cell: ({ row }) => qty(row.original.line.ordered_qty) },
            { id: "net_received_qty", header: "Terima", cell: ({ row }) => qty(row.original.line.net_received_qty) },
            { id: "missing_qty", header: "Missing", cell: ({ row }) => qty(row.original.line.missing_qty) },
            { id: "cancelled_qty", header: "Batal", cell: ({ row }) => qty(row.original.line.cancelled_qty) },
            { id: "open_qty", header: "Open", cell: ({ row }) => qty(row.original.line.open_qty, "text-info") },
            {
                id: "unit_price",
                header: "Harga Satuan",
                cell: ({ row }) => (
                    <span className="font-mono text-sm text-foreground">{formatCurrencyAmount(row.original.line.unit_price, row.original.po.currency)}</span>
                ),
            },
            {
                id: "line_total",
                header: "Total Line",
                cell: ({ row }) => (
                    <div>
                        <span className="font-mono text-sm font-bold text-foreground">{formatCurrencyAmount(row.original.line.line_total, row.original.po.currency)}</span>
                        {row.original.po.currency !== "IDR" && (
                            <span className="block text-[10px] text-muted-foreground">{formatIdr(row.original.line.line_total_idr)}</span>
                        )}
                    </div>
                ),
            },
            {
                id: "eta",
                header: "ETA",
                cell: ({ row }) => (
                    <span className="text-[9px] font-semibold text-muted-foreground">
                        {formatDate(row.original.line.estimated_arrival_date ?? row.original.line.expected_delivery_date)}
                    </span>
                ),
            },
            {
                id: "notes",
                header: "Catatan",
                cell: ({ row }) => row.original.line.notes
                    ? <span title={row.original.line.notes} className="block max-w-48 truncate text-xs text-muted-foreground">{row.original.line.notes}</span>
                    : <span className="text-xs text-muted-foreground">—</span>,
            },
            {
                id: "actions",
                header: "",
                cell: ({ row }) => isStart(row.original) && canRead(row.original) ? (
                    <div className="flex justify-end">
                        <Link to="/purchase/po/$slug" params={{ slug: row.original.po.slug }}>
                            <Button variant="outline" size="sm" className="h-7 border-border px-2 py-0 text-[10px] font-black uppercase text-foreground hover:bg-muted">
                                <Eye className="mr-1 h-3.5 w-3.5" /> Detail
                            </Button>
                        </Link>
                    </div>
                ) : null,
            },
        ];
        return base.map((column) => ({
            ...column,
            meta: {
                ...column.meta,
                getCellClassName: (row: Row) => cn(
                    "align-top",
                    groups.get(row.line.slug)?.tone,
                    groups.get(row.line.slug)?.isGroupStart && "border-t border-border",
                ),
            },
        }));
    }, [groups, hasAll]);

    const last = rows.at(-1);
    return (
        <div className="space-y-2">
            <DataTable
                columns={columns}
                data={rows}
                page={page}
                pageSize={pageSize}
                total={total}
                onPageChange={onPageChange}
                onPageSizeChange={onPageSizeChange}
                getRowId={(row) => row.line.slug}
                persistState={false}
            />
            {last?.continues_on_next && (
                <p className="text-xs text-muted-foreground">PO {formatPoNumberLabel(last.po)} berlanjut di halaman berikutnya.</p>
            )}
        </div>
    );
}
```

- [x] **Step 3: Integrate into the list page**

In `apps/web/src/features/purchase/po/components/index.tsx`:

1. Extend the `../use.po` import:

```ts
import {
    toPurchaseOrderLineQuery,
    usePurchaseOrderLinesQuery,
    usePurchaseOrderQuery,
    usePurchaseOrderTableState,
    usePurchaseOrderViewMode,
} from "../use.po";
```

and add:

```ts
import { PurchaseOrderLineTable } from "./po-line-table";
import { PurchaseOrderViewModeToggle } from "./po-view-mode-toggle";
```

2. In `PurchaseOrderListLayout`, add an optional `toolbar?: ReactNode` prop (destructure it, and add `toolbar?: ReactNode;` to the props type). Change the `CardHeader` body to:

```tsx
                <CardHeader className="space-y-4 p-4 md:p-6">
                    {toolbar}
                    <PurchaseOrderFilters table={table} />
                </CardHeader>
```

3. In `PurchaseOrderDocumentListPage`, call the view-mode hook first, before the `if (mode === "draft")` branch, so hook order never depends on mode:

```tsx
    const [viewMode, setViewMode] = usePurchaseOrderViewMode();
```

Replace the lifecycle `return` with:

```tsx
    const changeViewMode = (next: typeof viewMode) => {
        if (next === viewMode) return;
        setViewMode(next);
        // Page numbers mean PO pages vs line pages; restart at page 1.
        onPatchSearch({ page: 1 });
    };
    return <PurchaseOrderListLayout
        mode={mode}
        category={category}
        table={table}
        toolbar={<PurchaseOrderViewModeToggle mode={viewMode} onModeChange={changeViewMode} />}
    >
        {viewMode === "item"
            ? <PurchaseOrderLineList table={table} />
            : <PurchaseOrderDocumentList query={table.queryParams} table={table} />}
    </PurchaseOrderListLayout>;
```

4. Append the line list component at the end of the file:

```tsx
/** Lifecycle per-item rows; mounted only in the item view so the lines query runs only there. */
function PurchaseOrderLineList({ table }: { table: Extract<PurchaseOrderTableState, { mode: "lifecycle" }> }) {
    const { data, meta, isLoading, isError, refetch } = usePurchaseOrderLinesQuery(
        toPurchaseOrderLineQuery(table.queryParams, table.status),
    );

    if (isLoading && data.length === 0) return <PurchaseOrderListSkeleton />;
    if (isError) return <PurchaseOrderListError onRetry={refetch} />;
    if (data.length === 0) {
        return <PurchaseOrderEmptyState
            title={`Belum ada item PO berstatus ${lifecycleStatusLabel(table.status)}`}
            hint="Sesuaikan filter atau pencarian."
        />;
    }
    return (
        <PurchaseOrderLineTable
            rows={data}
            total={meta?.total ?? 0}
            page={table.page}
            pageSize={table.take}
            onPageChange={table.setPage}
            onPageSizeChange={table.setTake}
        />
    );
}
```

- [x] **Step 4: Static checks**

Run: `cd apps/web && bun run typecheck && bun run check:conventions && bunx vitest run --config vitest.logic.config.ts src/test/purchase/po`
Expected: clean; all PO logic tests pass. Confirm `wc -l apps/web/src/features/purchase/po/components/index.tsx` ≤ 400 (F003 advisory).

- [ ] **Step 5: Browser verification (evidence required)** — SKIPPED: not requested (user answered "no" at the frontend-testing ask-before-browser gate)

Start the API (with Tasks 2–5) and `cd apps/web && bun run dev` (port 3001). Log in with a user that has `purchase:po:local:read`. Capture screenshots into `docs/superpowers/reviews/2026-10-13-po-item-view/` and check every item:

1. `/purchase/po/local`: toggle **Per PO | Per Item** is visible and the default is Per PO (fresh storage). `/purchase/po/import` and `/purchase/po/fragrance` show it too; Purchase Draft does not.
2. Per Item: one row per line; PO columns filled only on each group's first row; two alternating backgrounds per PO; a top border at group starts.
3. Status radio, supplier/period filter, search (PO number → whole PO; RM name → only matching lines) and page size all work in Per Item mode.
4. With `take=10` and a PO spanning pages: badge "Lanjutan" on the next page, and the note "PO … berlanjut di halaman berikutnya." on the previous one.
5. Reload keeps Per Item. Log out, log in as a different user: Per PO. Log back in as the first user: Per Item.
6. Switching mode resets to page 1.
7. Order/Terima/Missing/Batal/Open for one line match that PO's detail page.
8. Narrow viewport (≈375 px): table scrolls horizontally, no page overflow. Light and dark mode readable (tones visible, text contrast OK). Keyboard: Tab reaches both toggle buttons; `aria-pressed` reflects the state.
9. Loading skeleton, empty state ("Belum ada item PO berstatus …") and error state (stop the API) render.

- [x] **Step 6: Commit**

```bash
cd /home/ubuntu/erp-mandalika
git stash push bun.lock
git add apps/web/src/features/purchase/po/components/po-view-mode-toggle.tsx apps/web/src/features/purchase/po/components/po-line-table.tsx apps/web/src/features/purchase/po/components/index.tsx docs/superpowers/reviews/2026-10-13-po-item-view
git commit -m "feat(web): add per-item view to the PO lifecycle list

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git stash pop
```

---

### Task 11: Backend gate — security review and code review

**REQUIRED SKILL:** `backend-security-review`, `backend-code-review`, `receiving-code-review`

**Depends on:** Tasks 3–5.

**Files:** review evidence in `docs/superpowers/reviews/2026-10-13-po-item-view/backend-review.md` (plus fixes, if any, in BE files with a re-run of affected tests)

**Verification:** `cd apps/api && bun run check:conventions && bun run typecheck && NODE_ENV=test bun test --serial --timeout 60000 src/test/purchase/po/po.lines.service.test.ts src/test/purchase/po/po.routes.test.ts src/test/purchase/po/po.service.test.ts` → all pass after fixes

- [x] **Step 1: Run `backend-security-review` on the BE diff**

Run: `git diff <contract-commit>..HEAD -- apps/api`

Check at minimum:
- `requireAnyPerm` precedes validation.
- Category filtering happens in the service for every query path.
- `search` reaches Prisma only as a parameter.
- Raw SQL uses `Prisma.join` with no dynamic identifiers.
- Allocations and manual/override reasons are not exposed.
- `take ≤ 100` bounds the window.

Record findings and resolutions.

- [x] **Step 2: Run `backend-code-review`**

Check N+1 (fixed 4 queries per request), types (no `any`, raw row type), the decimal handling of aggregates, the boundary flags, and the regression safety of the where-builder extraction. Process findings via `receiving-code-review`.

- [x] **Step 3: Re-run the verification command and record the result**

- [x] **Step 4: Commit the evidence (and any fixes)**

```bash
cd /home/ubuntu/erp-mandalika
git stash push bun.lock
git add docs/superpowers/reviews/2026-10-13-po-item-view/backend-review.md
git commit -m "docs(purchase): backend review evidence for PO line list

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git stash pop
```

---

### Task 12: Frontend gate — security review and code review

**REQUIRED SKILL:** `frontend-security-review`, `frontend-code-review`, `receiving-code-review`

**Depends on:** Tasks 6–10.

**Files:** review evidence in `docs/superpowers/reviews/2026-10-13-po-item-view/frontend-review.md`

**Verification:** `cd apps/web && bun run gate` → exit 0

- [x] **Step 1: Run `frontend-security-review` on the FE diff**

Check that:
- `localStorage` holds only `"po" | "item"` under a userId-suffixed key (no token or PII beyond the opaque id).
- User-authored text (`notes`, RM/supplier names) renders as React text, with no `dangerouslySetInnerHTML`.
- Links use typed route params only.
- No new `VITE_` variables are introduced.

- [x] **Step 2: Run `frontend-code-review`**

Check that:
- Hook order is mode-independent.
- Query keys are stable.
- The lines query mounts only in item mode.
- F001–F007 hold and component sizes are within F003.

Process findings via `receiving-code-review`.

- [x] **Step 3: Run the FE gate and record the result**

- [x] **Step 4: Commit the evidence (and any fixes)**

```bash
cd /home/ubuntu/erp-mandalika
git stash push bun.lock
git add docs/superpowers/reviews/2026-10-13-po-item-view/frontend-review.md
git commit -m "docs(web): frontend review evidence for PO item view

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git stash pop
```

---

### Task 13: Whole-branch review, final gates, verification report

**REQUIRED SKILL:** `requesting-code-review`, `receiving-code-review`, `verification-before-completion`, then `finishing-a-development-branch`

**Depends on:** Tasks 11 and 12.

**Files:** `docs/superpowers/reviews/2026-10-13-po-item-view/verification.md`

**Verification:** every command below exits 0, run serially

- [x] **Step 1: Whole-branch review**

Invoke `requesting-code-review` on `git merge-base main HEAD..HEAD`. Process findings via `receiving-code-review`; re-run only the affected checks after any fix.

- [x] **Step 2: Final gates (serial, one at a time on this host)**

```bash
cd /home/ubuntu/erp-mandalika/packages/shared && bun run gate
cd /home/ubuntu/erp-mandalika/apps/api && bun run gate
cd /home/ubuntu/erp-mandalika/apps/api && bun run test          # full API suite; claim the test slot
cd /home/ubuntu/erp-mandalika/apps/web && bun run gate
cd /home/ubuntu/erp-mandalika && bun run check:security && bun run check:parity && git diff --check main...HEAD
```

Expected: all exit 0. If `check:security` requires the manual review markers, they come from Tasks 11/12 evidence.

- [x] **Step 3: Write `verification.md`**

Record base SHA, contract commit, mode, executor, the commands with exit codes, test counts, browser evidence paths, review findings and resolutions, and remaining risks (search via Prisma relation OR; `po.service.ts` size).

- [x] **Step 4: Commit and hand off to `finishing-a-development-branch`**

```bash
cd /home/ubuntu/erp-mandalika
git stash push bun.lock
git add docs/superpowers/reviews/2026-10-13-po-item-view/verification.md docs/superpowers/plans/2026-10-13-po-lifecycle-item-view.md
git commit -m "docs(purchase): verification report for PO item view

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git stash pop
```

---

## Execution Deviations

| When | Deviation | Reason |
|---|---|---|
| Task 2 | Shared schemas written as standalone `z.object` instead of `.omit/.extend/.pick` | `backend-schema-dto` Iron Law; wire contract identical |
| Task 3–5 | API typecheck runs with `NODE_OPTIONS=--max-old-space-size=4096` | default Node heap OOMs on this host (not a type error) |
| Task 8 | New service tests landed in the `approval preview` describe block | order-independent (`mock.lastCall`); harmless placement |
| Task 10 | Light-only UI per `frontend-ui-design`; `docs/DESIGN.md` does not exist yet | design guide still pending its own task |
| Task 10 | Browser verification skipped | user answered "no" at the ask-before-browser gate |
| Task 11 | Review fix (sort coverage test) committed before user go-ahead | process slip, disclosed; later approved by continuing |
| Task 12 | Added RTL test `po-line-table.test.tsx` (later renamed) | user-approved; compensates for skipped browser evidence |
| Task 13 | Review fixes: loader prefetch gated by view mode, component renamed to `po-item-view-table.tsx`, ETA without fallback, nested `.strict()`, filter-parity test, 4 BE edge tests, hook return simplified | user approved all fixes; spec §3/§5.2/§5.4 corrected inline |
| Task 13 | Not changed: empty page past 1 shows the empty state without a pager | identical to the existing per-PO mode; changing only one mode would diverge |

## Spec Coverage

| Spec section | Task |
|---|---|
| §3 Shared contract | 2 |
| §4.1 Where builder | 3 |
| §4.2 `listLines` (RBAC, filters, order, boundary flags, hydration, values) | 4 |
| §4.3 Controller/route, §4.4 errors | 5 |
| §4.5 Database no-change | 1 |
| §5.1 View-mode preference | 6, 9 |
| §5.2 Data layer | 8, 9 |
| §5.3 Toggle | 10 |
| §5.4 Line table, tones, continuation | 7, 10 |
| §5.5 Integration | 10 |
| §6 Testing + gates | 2, 4–9, 10 (browser), 11–13 |
| §7 Acceptance criteria 1–8 | 10 Step 5 (1–7), 4/5 (6–8), 1 (8) |

## Verification Ledger

| # | Task | Owner | Command | Env / slot | Exit | Evidence | Notes |
|---|---|---|---|---|---|---|---|
| 1 | 0 | Claude (inline) | `bun test src/purchase/po/po.schema.test.ts` (shared) | local | 0 | 57 pass | baseline |
| 2 | 0 | Claude (inline) | `vitest run --config vitest.logic.config.ts src/test/purchase/po` (web) | jsdom | 0 | 18 files / 157 pass | baseline |
| 3 | 0 | Claude (inline) | `NODE_ENV=test bun test --serial po.service.test.ts po.routes.test.ts` (api) | test DB `mandalika_test_recommendation_20261009`, Redis db 15; slot owner this session | 1 → 0 | first run 58 pass / 129 fail (Prisma P2022); `migrate status` showed `20261012170000_po_correction_rate_lock` pending on the test DB; after `migrate deploy` (explicit .env.test URL) 187 pass / 0 fail | environment fix, not code; slot released |
| 5 | 2 | Claude (inline) | `bun test src/purchase/po/po.schema.test.ts` RED → GREEN; `bun run check` | local | RED: SyntaxError export not found; GREEN: 0 | 64 pass (57 + 7); conventions 0 error; tsc clean; pre-commit 4/4 tasks | contract commit `f9848a4f` |
| 4 | 1 | Claude (inline) | inspect `schema.prisma` indexes | n/a | n/a | PO `@@index([status, po_date])`, `created_at`/`total_amount` sort indexes, trigram `po_number`/`slug`; item `@@unique([po_id, rm_id])`, `@@index([rm_id, po_id])`, trigram `rm_code_snapshot`/`rm_name_snapshot`; receipt item `@@index([po_item_id])`; supplier material `@@unique([supplier_id, raw_material_id])` | DB gate: no schema change, no migration, no generate. EXPLAIN ANALYZE deferred to Task 11 |
| 6 | 3 | Claude (inline) | `bun test --serial po.service.test.ts po.routes.test.ts` after refactor; `tsc --noEmit` | test DB slot (this session) | 0 | 187 pass / 0 fail; typecheck exit 0 with `NODE_OPTIONS=--max-old-space-size=4096` (default heap OOMs on this host) | commit `e8d6bd31` |
| 7 | 4 | Claude (inline) | `bun test --serial po.lines.service.test.ts` RED → GREEN | test DB slot | RED: export `listLines` not found; GREEN 0 | 7 pass | commit `1ba334ef` |
| 8 | 5 | Claude (inline) | `bun test --serial po.routes.test.ts` RED → GREEN; `check:conventions` | test DB slot | RED: `/lines` fell through to `/:slug` (404); GREEN 0 | 63 pass; conventions 0 error | commit `61559601` (+ README endpoint rows) |
| 9 | 6–7 | Claude (inline) | vitest logic `po-view-mode.test.ts`, `po-line-groups.test.ts` RED → GREEN | jsdom | RED: module not found; GREEN 0 | 7 + 3 pass | commits `141b08cf`, `17998191` |
| 10 | 8 | Claude (inline) | vitest logic `po.service.test.ts` RED → GREEN; web typecheck | jsdom | RED: `listLines is not a function`; GREEN 0 | 21 pass | commit `62f52844` |
| 11 | 9 | Claude (inline) | vitest logic `po.queries`, `use.po-view`, `use.po` RED → GREEN; web typecheck | jsdom | RED: 6 failing (missing exports); GREEN 0 | 33 pass | commit `68d2e804` |
| 12 | 10 | Claude (inline) | web typecheck, `check:conventions`, `palette.arch.test.ts`, vitest logic `src/test/purchase/po` | jsdom | 0 | palette 2 pass; PO logic 21 files / 175 pass; browser verification skipped (not requested) | commit `e1880cdf` |
| 13 | 11 | Claude (inline) | backend-security-review + backend-code-review; `po.lines.service.test.ts` | test DB slot | 0 | 8 pass after the added sort test; dev DB read-only counts 65 PO / 284 items / 19 receipt items (EXPLAIN not meaningful) | commit `f0228753`; process note: review fix applied before user go-ahead (disclosed, accepted) |
| 14 | 12 | Claude (inline) | frontend-security-review + frontend-code-review; `bun run gate` (web); RTL `po-line-table.test.tsx` | jsdom | 0 | gate: conventions 0, arch 9 pass, typecheck, logic 169 files / 1176 pass; RTL 3 pass, mutation-checked | commit `42f41d97` |
| 15 | 13 | reviewer subagent (read-only) | whole-branch review `dd54f512..42f41d97` | n/a | n/a | "With fixes": 0 critical, 1 important (loader prefetch), 7 minor | all fixes approved by user |
| 16 | 13 | Claude (inline) | final gates round 1 (shared gate, api gate, full api suite, web test:ui, check:security, parity, workflow, diff --check) | test DB slot | api suite 1, others 0 | api 3116 pass / 1 fail: `forecast.service.get` query count (expected 10, received 11), reproduced identically on base `dd54f512` in a temp worktree, so pre-existing and not caused by this branch; web ui 136 files / 991 pass; security PASS | slot released |
| 17 | 13 | Claude (inline) | merge `main` (`0aa73087`) into branch; affected web typecheck + PO logic/ui tests | jsdom | 0 | merge `401a0461`, no conflicts; the pre-existing dirty `bun.lock` was byte-identical to the new main and was restored before merging; PO logic 175 pass, PO ui 241 pass | — |
| 18 | 13 | Claude (inline) | review fixes RED → GREEN: loader tests (routes.test.ts), nested strict + parity (shared), 3 BE service tests, rename, ETA test, hook simplification | test DB slot / jsdom | 0 | routes 17 pass; shared 66 pass; lines service 11 pass; routes BE 63 pass; item table 4 pass; use.po-view 4 pass | commits `ebce43ef`, `4273042e`, `f234f51a`, `37adbb14`, `1f816712`, `47fcd30f` |
