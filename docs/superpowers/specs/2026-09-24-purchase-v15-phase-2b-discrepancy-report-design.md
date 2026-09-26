# Purchase V1.5 — Phase 2b: Delivery Discrepancy Report (Design)

**Date:** 2026-09-24
**Branch:** `feature/purchase-v15-phase2`
**Source requirement:** `docs/App/purchase/Purchase_Module_V1.5_Adjustment_Plan.md` §8.2
**Classification:** architectural (new backend module + new frontend module)
**Sibling spec:** `2026-09-24-purchase-v15-phase-2a-payment-unpay-design.md`

---

## 1. Purpose and scope

Add a read-only report listing purchase order lines that were short-delivered,
i.e. lines whose **net missing quantity is greater than zero**. The report gives
operators one place to see which supplier owes which raw material, in what
quantity, and at what rupiah value.

`Adjustment_Plan.md` §8.2 states the condition literally:

```text
net_missing > 0
```

and the minimal output columns:

```text
Supplier · PO Number · PO Item · Raw Material · Ordered Qty · Received Qty
Missing Qty · Missing Value IDR · Receipt Date · Destination Warehouse
```

### 1.1 Not in scope

- **Supplier Claim workflow.** §8.2 states explicitly "Belum ada Supplier Claim
  workflow." This report records the fact; it does not open, track, or close a
  claim.
- **CSV / Excel export.** No export surface is specified. Deferred.
- **Any mutation.** This sub-phase writes nothing: no lock, no transaction, no
  version bump, no audit row, no activity log.
- **Extracting approval into its own module.** Raised during design and
  deliberately deferred to a separate spec (see §6 R7).
- **Changing `po.service.ts` or `po.route.ts`.** Enforced as acceptance
  criterion 10.

---

## 2. Current behavior (verified in code)

| Fact | Evidence |
|---|---|
| `net_missing` already has a canonical definition | `derivePurchaseOrderStatusFromDb`, `apps/api/src/modules/application/purchase/po/po.service.ts:216-254` — sums `missing_qty` as `+` for `RECEIPT` rows and `-` for `REVERSAL` rows, grouped per PO item |
| `missing_qty` lives on receipt items, not PO items | `purchase_receipt_items.missing_qty Decimal(18,2)`, `apps/api/prisma/schema.prisma:1089` |
| A PO has exactly one destination warehouse, and every receipt uses it | Receipt posting rejects a PO without `destination_warehouse_id` (`receipt.service.ts:303`), locks that warehouse (`:305-314`), and stores it as the receipt's `warehouse_id` (`:567`). Reversal reuses the original receipt's warehouse (`:789`, `:1023`). There is no path where a receiver picks a different warehouse. |
| A receipt can only be posted while the PO is `ORDERED` / `PARTIALLY_RECEIVED` | `receipt.service.ts:298` — therefore any row in this report belongs to a PO that was ordered, so `po_number` and `destination_warehouse` are both populated |
| Category-scoped reads are a hard pattern | `po.service.ts:1359-1365` — `purchaseOrderCategoriesForAction(actor, "read")` → empty page when the user has no readable category, and an empty page when the requested `category` is not readable |
| The RBAC helpers this module needs are already exported | `purchaseOrderCategoriesForAction` (`po.service.ts:88`), `supplierCategoryWhere` (`po.service.ts:95`) |
| Raw-SQL category predicates already have a precedent | `po.service.ts:1411-1416` builds an OR-joined `Prisma.sql` category fragment for the search branch of the PO list |
| `PaginatedResponse` requires a `query` field | `packages/shared/src/types.ts:1-7` — `{ items, total, page, take, query }` |
| Module parity is a pre-commit gate keyed on directory **leaf name** | `scripts/parity/module-parity.ts:52-75`; the only escape hatch is `FE_ALLOWLIST` (`scripts/parity/allowlist.ts:3`), whose own comment says additions require review |
| Sibling submodules exist under `purchase/po/` | `po/receipt/`, `po/candidates/` — each with `*.schema.ts` (one-line re-export), `*.service.ts`, `*.controller.ts`, `*.route.ts` |

---

## 3. Design decisions

| # | Decision | Rationale |
|---|---|---|
| **D1** | **Grain: one row per PO item**, aggregated across all its receipts | `net_missing > 0` is the literal documented condition, and "net" only has meaning after reversals are subtracted. A per-receipt grain would surface lines whose missing was already reversed. |
| **D2** | `last_receipt_date` = `MAX(receipt_date)` over `RECEIPT` rows with `missing_qty > 0` | A reversal corrects a shortfall; it does not cause one. Using a reversal date as "the date the shortfall happened" would mislead. Non-null because `HAVING net_missing > 0` cannot hold without at least one such RECEIPT row. |
| **D3** | `missing_value_idr` computed in **JS** as `missing_qty × unit_price × exchange_rate`, using `Prisma.Decimal` | Three-Decimal multiplication needs an explicit rounding rule. In JS the rounding is visible and testable; in SQL it hides inside a `numeric` cast. |
| **D4** | `sort_by=missing_value_idr` translated to `ORDER BY (net_missing * unit_price * exchange_rate)` in SQL | Direct consequence of D3: the value is computed in JS but the ordering must happen in SQL or pagination breaks. **The formula is therefore written twice.** This is acknowledged debt, guarded by test T11 and by cross-referencing comments on both sides. |
| **D5** | **Warehouse comes from the PO header**, not from receipts | Verified in §2: one PO = one destination warehouse. No JOIN through receipts is needed, and the column is non-nullable. |
| **D6** | **No PO-status filter** — every line with `net_missing > 0` is listed, including POs whose remainder was cancelled | §8.2 writes the condition literally and states there is no claim workflow, so the report has no concept of a "closed case". Filtering would invent a business rule nobody has decided. Accepted risk R4. |
| **D7** | Filters: `search`, `category`, `supplier_slug`, `po_month`, `po_year`, plus `page`/`take`/`sort_by`/`sort_order` | §8.2 names no filters — this is a genuine gap, filled by user decision. Free-text `search` alone cannot answer "which supplier under-delivered most this month", which is the report's reason to exist. `rm_slug` and `warehouse_slug` were rejected as unrequested flexibility. |
| **D8** | **Own module `purchase/discrepancy/`**, a sibling of `purchase/po/`, on both BE and FE | User decision, for architectural consistency. It also removes a real hazard: mounting under `poRoute` would have made registration order relative to `/:slug` load-bearing. As a sibling, that problem disappears entirely. |
| **D9** | **Singular naming throughout**: module `discrepancy`, URL `/purchase/discrepancy`, page `/purchase/discrepancy` | Forced by the parity gate (`module-parity.ts:52-75`), which matches FE directories to BE modules by leaf name. A plural FE directory would be an orphan and would fail `--strict`, recoverable only by abusing `FE_ALLOWLIST`. |
| **D10** | `po.service.ts` is **not modified at all** | The helpers this module needs are already exported (§2). Zero lines change. |
| **D11** | Route guard is `requireAnyPerm(fragranceRead, importRead, localRead)`; the real narrowing happens in the service | Two-layer pattern, same as `/approvals` (`po.route.ts:102`). The report is cross-category, so a per-category `requirePerm` (as in `candidates.route.ts`) does not apply. |
| **D12** | **No new permission key, no migration** | §8.2 calls this a "read-only view", not a new capability. A new key would mean an RBAC migration plus role reseeding — large cost, no request. |
| **D13** | Response carries `po_slug` and `category` beyond the ten §8.2 columns | Without `po_slug` the report is a dead end (no link to the PO); `category` is needed for per-category UI gating. Both are structural, not display columns. |
| **D14** | `net_received_qty`, not a raw "Received Qty" | Matches `PurchaseOrderItemResponseSchema:274` and the canonical aggregation. "Received" without "net" is ambiguous once reversals exist. |

---

## 4. Design

### 4.1 Shared schema — `packages/shared/src/purchase/discrepancy/discrepancy.schema.ts` (new)

```ts
import { z } from "zod";
import { zDate, zQueryNumber } from "../../lib/boundary.js";
import { PurchaseOrderCategory } from "../../enums.js";

export const QueryPurchaseOrderDiscrepancySchema = z.object({
  search: z.string().trim().max(100).optional(),
  category: z.enum(PurchaseOrderCategory).optional(),
  supplier_slug: z.string().trim().min(1).max(255).optional(),
  po_month: zQueryNumber.pipe(z.number().int().min(1).max(12)).optional(),
  po_year: zQueryNumber.pipe(z.number().int().min(2000).max(2100)).optional(),
  page: zQueryNumber.pipe(z.number().int().positive()).default(1).optional(),
  take: zQueryNumber.pipe(z.number().int().positive().max(100)).default(25).optional(),
  sort_by: z.enum(["missing_value_idr", "receipt_date", "po_date"])
    .default("missing_value_idr").optional(),
  sort_order: z.enum(["asc", "desc"]).default("desc").optional(),
}).strict();
export type QueryPurchaseOrderDiscrepancyDTO =
  z.infer<typeof QueryPurchaseOrderDiscrepancySchema>;

export const ResponsePurchaseOrderDiscrepancySchema = z.object({
  po_item_slug: z.string(),
  po_slug: z.string(),
  po_number: z.string(),
  po_date: zDate,
  category: z.enum(PurchaseOrderCategory),
  supplier: z.object({ slug: z.string(), code: z.string(), name: z.string() }),
  rm: z.object({
    slug: z.string(), code: z.string().nullable(),
    name: z.string(), uom: z.string().nullable(),
  }),
  destination_warehouse: z.object({ slug: z.string(), name: z.string() }),
  ordered_qty: z.number().positive(),
  net_received_qty: z.number().nonnegative(),
  missing_qty: z.number().positive(),
  missing_value_idr: z.number().nonnegative(),
  last_receipt_date: zDate,
}).strict();
export type ResponsePurchaseOrderDiscrepancyDTO =
  z.infer<typeof ResponsePurchaseOrderDiscrepancySchema>;
```

**Schema notes**

| Choice | Reason |
|---|---|
| `.strict()` on the Query schema | Follows `QueryPurchaseOrderApprovalSchema` (`po.schema.ts:225`), the most recent read endpoint. The non-strict `QueryPurchaseOrderSchema` is legacy. |
| `zQueryNumber.pipe(...)`, never `z.coerce` | R009 / F007. |
| `po_number` non-nullable | Any row here has a receipt, so the PO reached `ORDERED` and has a number (§2). |
| `destination_warehouse` non-nullable | `receipt.service.ts:303` rejects a receipt without it (§2). |
| `missing_qty: positive()` | The `HAVING` clause guarantees it; the type states the query's invariant. |
| `po_item_slug` as row identity | D1 grain; unique and stable, used as the React key. |
| No `expected_version` | Read-only. |

**Ten §8.2 columns → schema mapping**

| §8.2 column | Field |
|---|---|
| Supplier | `supplier.code` + `supplier.name` |
| PO Number | `po_number` (linked via `po_slug`) |
| PO Item | `po_item_slug` |
| Raw Material | `rm.code` + `rm.name` (+ `rm.uom`) |
| Ordered Qty | `ordered_qty` |
| Received Qty | `net_received_qty` |
| Missing Qty | `missing_qty` |
| Missing Value IDR | `missing_value_idr` |
| Receipt Date | `last_receipt_date` |
| Destination Warehouse | `destination_warehouse.name` |

### 4.2 Database

**No migration.** No new table, column, enum value, or constraint. See R1 for
the index question, which is resolved with `EXPLAIN ANALYZE` at implementation
time rather than speculatively here.

### 4.3 Backend module — `apps/api/src/modules/application/purchase/discrepancy/`

```
discrepancy.schema.ts       export * from "@erp/shared/purchase/discrepancy/discrepancy.schema";
discrepancy.service.ts      listPurchaseOrderDiscrepancies
discrepancy.controller.ts   listDiscrepanciesHandler
discrepancy.route.ts        default export discrepancyRoute
```

Note the relative depth: this module sits one level shallower than
`po/candidates/`, so library imports are `../../../../lib/...` (four levels),
not five.

### 4.4 Service — `discrepancy.service.ts`

```ts
export const listPurchaseOrderDiscrepancies = async (
  query: QueryPurchaseOrderDiscrepancyDTO,
  actor: RequestUser,
): Promise<PaginatedResponse<ResponsePurchaseOrderDiscrepancyDTO, QueryPurchaseOrderDiscrepancyDTO>> => {
  const page = query.page ?? 1;
  const take = query.take ?? 25;
  const readableCategories = purchaseOrderCategoriesForAction(actor, "read");
  if (readableCategories.length === 0) return { items: [], total: 0, page, take, query };
  if (query.category && !readableCategories.includes(query.category)) {
    return { items: [], total: 0, page, take, query };
  }
  const categories = query.category ? [query.category] : readableCategories;
  // ... single $queryRaw (below), then map rows to DTO
};
```

`purchaseOrderCategoriesForAction` is imported from `../po/po.service.js`.
`supplierCategoryWhere` is **not** reusable here — it returns a
`Prisma.SupplierWhereInput`, and this query is raw. The category predicate is
built as an OR-joined `Prisma.sql` fragment, copying the existing pattern at
`po.service.ts:1411-1416`.

**Why raw SQL is mandatory, not stylistic:** `net_missing > 0` is an aggregate
condition, i.e. `HAVING`, not `WHERE`. Prisma's `findMany` can neither filter
nor paginate on a cross-relation aggregate. Computing it in JS would require
loading the entire matching receipt history before knowing the row count, which
makes pagination a lie and costs grow linearly with data.

**Query shape — one `$queryRaw`, three CTEs:**

```sql
WITH aggregated AS (
  SELECT
    item.id AS po_item_id,
    -- Formula copied verbatim from derivePurchaseOrderStatusFromDb
    -- (po.service.ts:216-254). Keep in sync; see spec §6 R3.
    COALESCE(SUM(CASE WHEN ri.type = 'RECEIPT'  THEN ri.qty
                      WHEN ri.type = 'REVERSAL' THEN -ri.qty ELSE 0 END), 0)::numeric
      AS net_received,
    COALESCE(SUM(CASE WHEN ri.type = 'RECEIPT'  THEN ri.missing_qty
                      WHEN ri.type = 'REVERSAL' THEN -ri.missing_qty ELSE 0 END), 0)::numeric
      AS net_missing,
    MAX(CASE WHEN ri.type = 'RECEIPT' AND ri.missing_qty > 0
             THEN r.receipt_date END) AS last_receipt_date
  FROM purchase_order_items AS item
  JOIN purchase_orders      AS po       ON po.id = item.po_id
  JOIN suppliers            AS supplier ON supplier.id = po.supplier_id
  LEFT JOIN purchase_receipt_items AS ri ON ri.po_item_id = item.id
  LEFT JOIN purchase_receipts      AS r  ON r.id = ri.receipt_id
  WHERE po.status <> 'DRAFT'
    AND (<categorySql>)
    <supplierFilter> <dateFilter> <searchFilter>
  GROUP BY item.id
  HAVING COALESCE(SUM(CASE WHEN ri.type = 'RECEIPT'  THEN ri.missing_qty
                           WHEN ri.type = 'REVERSAL' THEN -ri.missing_qty
                           ELSE 0 END), 0) > 0
),
counted AS (SELECT COUNT(*)::bigint AS total FROM aggregated),
page AS (
  SELECT a.*, (SELECT total FROM counted) AS total,
         item.slug AS po_item_slug, item.ordered_qty, item.unit_price,
         po.slug AS po_slug, po.po_number, po.po_date, po.exchange_rate,
         supplier.slug AS supplier_slug, supplier.code AS supplier_code,
         supplier.name AS supplier_name,
         supplier.is_fragrance, supplier.source AS supplier_source,
         rm.slug AS rm_slug, rm.code AS rm_code, rm.name AS rm_name, rm.uom AS rm_uom,
         w.slug AS warehouse_slug, w.name AS warehouse_name
  FROM aggregated AS a
  JOIN purchase_order_items AS item     ON item.id = a.po_item_id
  JOIN purchase_orders      AS po       ON po.id = item.po_id
  JOIN suppliers            AS supplier ON supplier.id = po.supplier_id
  JOIN raw_materials        AS rm       ON rm.id = item.rm_id
  JOIN warehouses           AS w        ON w.id = po.destination_warehouse_id
  ORDER BY <sortColumn> <sortOrder>, item.id ASC
  LIMIT ${take} OFFSET ${(page - 1) * take}
)
SELECT * FROM page
```

| Aspect | Decision |
|---|---|
| `<categorySql>` | OR-joined `Prisma.sql` fragments: `supplier.is_fragrance = TRUE` / `(is_fragrance = FALSE AND source = 'IMPORT')` / `(... 'LOCAL')` — same construction as `po.service.ts:1411-1416` |
| `<searchFilter>` | `ILIKE %…%` against `po.po_number`, `supplier.code`, `supplier.name`, `rm.code`, `rm.name`; the pattern is passed as a `${}` parameter (tagged template ⇒ prepared statement, never string interpolation) |
| `<dateFilter>` | Half-open `po_date >= … AND po_date < …`, mirroring `po.service.ts:1374-1388`; `po_month` requires `po_year` |
| `<sortColumn>` | `missing_value_idr` → `(a.net_missing * item.unit_price * po.exchange_rate)`; `receipt_date` → `a.last_receipt_date`; `po_date` → `po.po_date` |
| Tie-breaker | `item.id ASC` always appended — without it pagination can skip or duplicate rows (mirrors `{ id: "asc" }` at `po.service.ts:1402`) |
| Total | Sub-select from the materialized `aggregated` CTE, **not** `COUNT(*) OVER ()` — a window function alongside `HAVING` in the same CTE forces Postgres into a second scan with a different plan shape |
| `po.status <> 'DRAFT'` | Theoretically redundant (a draft cannot have receipts) but cheap, and it aligns with the PO list default at `po.service.ts:1367` |
| No `$transaction`, no lock, no `logActivity` | R002/R003 govern mutations only; this is a pure read |
| No service-level `try/catch` | R007 requires handling Prisma errors that are *reachable*. This query raises no P2025/P2002. Database errors propagate to the global error handler, exactly as `listPurchaseOrders` does. |

**Row mapping (JS):** `missing_value_idr` is computed with `Prisma.Decimal` as
`net_missing × unit_price × exchange_rate`, rounded to 2 decimals, then
converted with `.toNumber()`. All other Decimals are converted the same way.
A comment here points at the SQL `ORDER BY` expression, and vice versa (D4/R2).

### 4.5 Controller — `discrepancy.controller.ts`

```ts
type PurchaseContext = Context<{ Variables: { user: RequestUser } }>;

export const listDiscrepanciesHandler = async (c: PurchaseContext) => {
  const query = getValidated<QueryPurchaseOrderDiscrepancyDTO>(c, "query");
  return sendSuccess(c, await discrepancyService.listPurchaseOrderDiscrepancies(query, c.get("user")), 200);
};
```

No `logActivity`: R002 covers mutations, and no read handler in
`po.controller.ts:22-35` calls it.

### 4.6 Route — `discrepancy.route.ts`

```ts
const discrepancyRoute = new Hono<{ Variables: { user: RequestUser } }>();

discrepancyRoute.get(
  "/",
  requireAnyPerm(
    PERMISSIONS.purchase.fragranceRead,
    PERMISSIONS.purchase.importRead,
    PERMISSIONS.purchase.localRead,
  ),
  validate("query", QueryPurchaseOrderDiscrepancySchema, 400),
  listDiscrepanciesHandler,
);

export default discrepancyRoute;
```

Mounted in `apps/api/src/modules/application/purchase/purchase.route.ts` — the
only existing backend file touched, two lines:

```ts
import discrepancyRoute from "./discrepancy/discrepancy.route.js";
purchaseRoute.route("/discrepancy", discrepancyRoute);
```

Final URL: **`GET /purchase/discrepancy`**.

**HTTP status matrix**

| Situation | Status |
|---|---|
| Success (including zero rows) | 200 |
| Unknown or malformed query param | 400 |
| No read permission in any category | 403 (route guard) |
| Read permission in some category, filtered to a non-readable one | 200 with `items: []` — see R5 |

### 4.7 Frontend module — `apps/web/src/features/purchase/discrepancy/`

```
discrepancy.service.ts      listDiscrepancies
discrepancy.queries.ts      purchaseDiscrepancyKeys + discrepancyQueries
use.discrepancy.ts          usePurchaseDiscrepancyQuery
components/
  discrepancy-route.tsx       validatePurchaseOrderDiscrepancySearch + Page
  discrepancy-filter-bar.tsx
  discrepancy-table.tsx
```

Route file: `apps/web/src/app/(application)/purchase/discrepancy/index.tsx`.

**Service** (`BASE = "/purchase/discrepancy"`), validating the response against
the shared schema:

```ts
export const listDiscrepancies = (
  query: QueryPurchaseOrderDiscrepancyDTO,
): Promise<PaginatedResponse<ResponsePurchaseOrderDiscrepancyDTO, QueryPurchaseOrderDiscrepancyDTO>> =>
  apiFetch<PaginatedResponse<ResponsePurchaseOrderDiscrepancyDTO, QueryPurchaseOrderDiscrepancyDTO>>(BASE, {
    searchParams: toParams(query),
  }).then((response) => ({
    ...response,
    items: ResponsePurchaseOrderDiscrepancySchema.array().parse(response.items),
  }));
```

**Route file**, copying the structure of `purchase/po/approvals/index.tsx`:

```ts
export const Route = createFileRoute("/(application)/purchase/discrepancy/")({
  validateSearch: validatePurchaseOrderDiscrepancySearch,
  loaderDeps: ({ search }) => ({ search }),
  beforeLoad: ({ context }) => requirePermission(context.store, PURCHASE_ORDER_READ_PERMISSIONS),
  loader: ({ context, deps }) => context.queryClient.ensureQueryData(discrepancyQueries.list(deps.search)),
  pendingComponent: PurchaseOrderRoutePending,
  errorComponent: PurchaseOrderRouteError,
  component: () => <PurchaseOrderDiscrepancyPage search={Route.useSearch()} />,
});
```

| # | Frontend decision | Rationale |
|---|---|---|
| F-a | Import `PURCHASE_ORDER_READ_PERMISSIONS` from `features/purchase/po/po-permissions` | Already exported (`po-permissions.ts:40`). Copying the RBAC table into a second module would be a far worse violation than one cross-feature import of a constant. |
| F-b | Reuse `PurchaseOrderRoutePending` / `PurchaseOrderRouteError` from `po/components/po-route-boundary` | Generic boundary components; duplicating them has no upside. |
| F-c | Own filter bar, not a generalized `po-approval-filter-bar` | The filter sets differ (`supplier_slug`, `po_month`/`po_year` vs none). Generalizing one bar across two contracts is exactly the speculative flexibility the guidelines forbid. |
| F-d | Own query-key namespace `["purchase-discrepancy"]`, not nested under `purchasePoKeys` | PO invalidation must not clear this cache and vice versa. The module has no mutations at all. |
| F-e | Only `usePurchaseDiscrepancyQuery` — no `useForm*` / `useAction*` | F002 governs mutation hooks; there are none. |
| F-f | Debounced search + `batchSet` pattern copied from `approval-route.tsx:16-34` | House pattern for TanStack Router search params. Copied, not extracted — a cross-feature extraction is a separate refactor. |
| F-g | `po_number` rendered as `<Link to="/purchase/po/$slug">` using `po_slug` | The reason `po_slug` is in the schema (D13). Without it the report is a dead end. |
| F-h | Sidebar entry "Laporan Selisih Terima" in the Purchase group, `perm: PURCHASE_ORDER_READ_PERMISSIONS`, alongside "Approval PO" (`sidebar.config.ts:340`) | User decision. |
| F-i | No component unit tests for the table / filter bar | `docs/conventions/testing-policy.md` — presentation is verified in the browser. |

**Existing frontend files touched:** `sidebar.config.ts` (one entry) and
`routeTree.gen.ts` (regenerated). Nothing inside `features/purchase/po/` is
modified.

---

## 5. Testing

### 5.1 Backend (TDD mandatory)

New file `apps/api/src/test/purchase/discrepancy/discrepancy.test.ts`,
following the structure of `apps/api/src/test/purchase/po/candidates/`.

| # | Case | Why this one |
|---|---|---|
| T1 | A line with `missing_qty > 0` appears; a line without missing does not | The §8.2 base condition |
| T2 | Missing fully reversed (`RECEIPT 5`, then `REVERSAL 5`) does **not** appear | The heart of "net". If this is wrong, the report bills a supplier for a shortfall that was already corrected |
| T3 | Partially reversed (`RECEIPT 5` + `REVERSAL 2`) appears with `missing_qty = 3` | Net arithmetic, not a mere filter |
| T4 | A user with only `localRead` sees no `IMPORT` / `FRAGRANCE` rows | Cross-category leakage — the endpoint's highest security risk |
| T5 | `category=IMPORT` for a `localRead`-only user → `200` with `items: []`, not `403` | Locks in D11's deliberately weak semantics (R5) |
| T6 | `is_system: true` sees every category | Mirrors the RBAC bypass rule; 403 fixtures stay `is_system: false` |
| T7 | `missing_value_idr` equals `missing_qty × unit_price × exchange_rate`, correctly rounded | D3. Exercised with a non-1 `exchange_rate` (e.g. 15750.123456) so rounding is genuinely tested |
| T8 | `last_receipt_date` is the last receipt **with missing**, not the last receipt | D2. Fixture: receipt-3 with no missing after receipt-2 with missing |
| T9 | Pagination: `total` is correct when `take` is smaller than the row count | `HAVING` + separate count (D8) is the likeliest place to get this wrong |
| T10 | Ordering is stable across pages (`item.id` tie-breaker) | D5 |
| T11 | `sort_by=missing_value_idr` desc orders correctly | D4 — the formula exists twice; this test keeps the two in sync |
| T12 | `supplier_slug`, `po_month`/`po_year`, and `search` each filter correctly | The filter set from D7 |
| T13 | An unknown query param returns `400` | `.strict()` |

### 5.2 Shared schema

`packages/shared/src/purchase/discrepancy/discrepancy.schema.test.ts`:
`.strict()` rejects unknown keys; `zQueryNumber` accepts `"3"` and rejects
`"abc"`; the response schema rejects `missing_qty: 0`.

### 5.3 Frontend

Per `docs/conventions/testing-policy.md`: unit tests for
`discrepancy.service.ts` (URL, search params, response parsing) and
`use.discrepancy.ts`. No component unit tests for the table or filter bar —
verified in the browser with recorded visual evidence, following the precedent
in §5.2/§5.3 of the Phase 1 approval spec.

### 5.4 Gates

- Module parity passes with **no** new `FE_ALLOWLIST` entry (D9).
- Existing purchase test suites stay green — in particular nothing under
  `apps/api/src/test/purchase/po/` needs to change.

---

## 6. Risks

| # | Risk | Impact | Mitigation |
|---|---|---|---|
| **R1** | The query groups over every matching `purchase_order_items` row with no upper bound before aggregation, and `purchase_orders.po_date` has no index | The report slows as data grows; period filters seq-scan | `EXPLAIN ANALYZE` against realistic data is required during implementation. An index is added **only if measured to be needed** — not speculatively. **[Likely]** |
| **R2** | `missing_value_idr` is expressed twice (SQL for `ORDER BY`, JS for the value) | Sort and value can diverge if one side changes | T11 pins both. Cross-referencing comments on each side. |
| **R3** | The `net_missing` formula is copied from `derivePurchaseOrderStatusFromDb` | If the canonical definition changes, the report drifts silently | Comment points at the canonical function. **Not extracted** — that function returns a status, not rows; extracting it would touch the mutation paths this report has nothing to do with. |
| **R4** | The report accumulates dead cases (D6) | Within months it may be crowded with shortfalls that were long since written off, with no column distinguishing them | Accepted deliberately. `po_month`/`po_year` dampens it. A status column or a claim workflow is a Phase 3 candidate, not a defect here. |
| **R5** | `200` + `items: []` is indistinguishable from `403` (D11) | A client cannot tell "no data" from "not allowed" | Accepted for consistency with `listPurchaseOrders` (`po.service.ts:1361-1363`). T5 locks it in as intended behavior rather than an accident. |
| **R6** | The FE module imports RBAC constants and boundary components from `features/purchase/po/` | The frontend separation is weaker than the backend's; parity only checks directory structure, not dependencies | Accepted. Duplicating the permission table would be far more dangerous. Promoting these to `features/purchase/shared/` is a separate refactor. |
| **R7** | Approval currently lives inside `purchase/po/` rather than its own module | Architectural inconsistency with the module introduced here | Deliberately deferred to its own spec. Extraction only makes sense if `approve` / `request-correction` move too, which means splitting `po.service.ts` along a deeper line than "approval" — a decision that deserves its own design, not a rider on this one. |

---

## 7. Acceptance criteria

1. `GET /purchase/discrepancy` returns `200` with `{ items, total, page, take, query }`, and every row has `missing_qty > 0`.
2. A line whose missing was fully reversed does not appear; a partially reversed line appears with its net remainder.
3. Rows are limited to categories the actor may read; `is_system` sees all of them.
4. `missing_value_idr` equals `missing_qty × unit_price × exchange_rate` of the PO, consistently rounded and covered by a test.
5. `last_receipt_date` points at the last receipt that carried missing quantity, not simply the last receipt.
6. All ten §8.2 columns are present, and `po_number` links through to the PO detail page.
7. `search`, `category`, `supplier_slug`, `po_month`, and `po_year` all filter correctly; an unknown query param returns `400`.
8. Pagination is consistent: `total` is correct and no row is dropped or duplicated across pages.
9. `/purchase/discrepancy` is reachable by any holder of a PO read permission, appears in the sidebar, and is verified with browser evidence.
10. `po.service.ts` and `po.route.ts` are **unchanged**, and module parity passes with no new allowlist entry.
11. No new permission key and no database migration.

Criteria 10 and 11 are scope fences: they are how we verify this sub-phase did
not quietly drag in the approval extraction or an RBAC change.

---

## 8. Backend SOP Compliance

| Rule (ID) | Applies? | How the design satisfies it |
|-----------|----------|-----------------------------|
| Schema in `@erp/shared` only — BE re-exports (R005 / CS1) | Yes | `QueryPurchaseOrderDiscrepancySchema` and `ResponsePurchaseOrderDiscrepancySchema` live in `packages/shared/src/purchase/discrepancy/`; `apps/api/.../discrepancy/discrepancy.schema.ts` is a one-line re-export, same as `candidates.schema.ts`. |
| Schema 4-pair + Iron Law (R005) | Yes | Query + Response only; no Param (no path param) and no Request (read-only). No derived `RequestCreate*` / `RequestUpdate*` export. |
| Mutation handler logActivity (R002) | N/A | No mutation handler exists in this module; no read handler in `po.controller.ts:22-35` logs activity either. |
| ≥2 mutations → $transaction (R003) | N/A | Zero mutations. |
| Single mutation try/catch (R007) | N/A | Zero mutations. The read raises no reachable P2025/P2002; database errors go to the global error handler, exactly as in `listPurchaseOrders`. |
| ApiResponse not c.json (R004) | Yes | `sendSuccess(c, data, 200)` (§4.5). |
| Route default export (R006) | Yes | `export default discrepancyRoute` (§4.6). |
| DB-isolation — only service touches prisma (D1) | Yes | Every Prisma call is inside `discrepancy.service.ts`; the controller only calls the service. |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | Yes | route → controller → service, no upward import. The single cross-module import is `purchaseOrderCategoriesForAction` from `../po/po.service.js` (already exported, `po.service.ts:88`), which introduces no cycle because `po` does not import `discrepancy`. Filenames carry the `discrepancy.` leaf prefix. |
| Index design (backend-database) | Yes | No new column, so no new index is designed here. The existing `purchase_receipt_items.po_item_id` index (`schema.prisma:1103`) serves the join. The absence of an index on `purchase_orders.po_date` is recorded as R1 and resolved with `EXPLAIN ANALYZE` at implementation time rather than by speculative addition. |
| Raw SQL safety (backend-service §B) | Yes | One `$queryRaw` tagged template with an explicit row type. Every user-supplied value (`search` pattern, `supplier_slug`, dates, `limit`, `offset`) is passed as a `${}` parameter; only the category predicate and the sort column are composed from `Prisma.sql` fragments chosen by a closed enum — the same construction already in use at `po.service.ts:1411-1416`. |
| HTTP status codes (backend-controller-routes) | Yes | Matrix in §4.6: 200 read, 400 validation, 403 route guard, no manual 500. |
| Type safety — no any, Record<string, any>, bare Function (R001) | Yes | Explicit row type on `$queryRaw`; typed DTOs at every boundary; `Prisma.Decimal` for money arithmetic; the return type is `PaginatedResponse<ResponsePurchaseOrderDiscrepancyDTO, QueryPurchaseOrderDiscrepancyDTO>`. |
| No z.coerce.* — strict contract + shared validated boundary helpers (R009/F007) | Yes | All URL numerics go through `zQueryNumber.pipe(...)`; dates use the shared `zDate`. No `z.coerce` anywhere. |
| Testing — unit + integration (backend-testing) | Yes | §5.1 T1-T13 covers net arithmetic, RBAC scoping, money rounding, pagination, sorting, filters, and strict-query rejection. |
| Import pipeline (backend-import-pipeline) | N/A | No queue, worker, or bulk import. |
| Export CSV (backend-export-csv) | N/A | No export surface in this sub-phase (§1.1). |

## 9. Frontend SOP Compliance

| Rule (ID) | Applies? | How the design satisfies it |
|-----------|----------|-----------------------------|
| Type safety — no any, as any, Record<string, any>, bare Function (F001) | Yes | The service, queries, hook, and components all use the shared DTOs; the response is parsed with `ResponsePurchaseOrderDiscrepancySchema`. |
| Return type `unknown` — use specific DTO (F006) | Yes | `listDiscrepancies` returns `Promise<PaginatedResponse<ResponsePurchaseOrderDiscrepancyDTO, QueryPurchaseOrderDiscrepancyDTO>>`. |
| Mutation-hook naming (F002) | N/A | The module has no mutations; the only hook is the query hook `usePurchaseDiscrepancyQuery` (F-e). |
| Component ≤400 lines (F003, advisory) | Yes (advisory) | Three small presentation components — route page, filter bar, table — each far below the limit. |
| useMutation explicit generic (F004) | N/A | No `useMutation` in this module. |
| No schema mirror — import from @erp/shared (F005, BLOCKING) | Yes | `validatePurchaseOrderDiscrepancySearch` calls `QueryPurchaseOrderDiscrepancySchema.parse` directly, mirroring `approval-route.tsx:11-13`. No local `z.object`, no `.extend()`. |
| No z.coerce.* — strict contract, FE converts at form boundary (F007, BLOCKING) | Yes | Search params pass through the shared `zQueryNumber` pipe; the FE adds no coercion of its own. |
| No cross-feature .service.ts import (FS1) | Yes | `features/purchase/discrepancy/` imports no `.service.ts` from another feature. The two cross-feature imports are a permission constant (`po-permissions.ts`) and two boundary components (`po-route-boundary.tsx`) — neither is a service. Recorded as R6. |
| Layer direction (FL1-FL3) | Yes | shared schema → `discrepancy.service.ts` → `discrepancy.queries.ts` → `use.discrepancy.ts` → components; no upward import. |
| Leaf-prefix naming (FN1) | Yes | `discrepancy.service.ts`, `discrepancy.queries.ts`, `use.discrepancy.ts`, and `components/discrepancy-*.tsx` all carry the module leaf prefix with no dotted compound repeating an ancestor folder. |

---

## 10. Handoff

This design is complete and ready for `superpowers:writing-plans`. The plan
must annotate each task with its REQUIRED SKILL from the canonical layer maps:

| Layer | Skill |
|---|---|
| Shared schema | `frontend-schema-dto` + `backend-schema-dto` |
| Backend service | `backend-service` (+ `backend-type-safety`) |
| Backend controller / route | `backend-controller-routes` (+ `rbac-permissions`) |
| Backend tests | `backend-testing` |
| Frontend service | `frontend-service` |
| Frontend queries / hook | `frontend-query-hooks` |
| Frontend components / route | `frontend-ui-design` (+ `frontend-type-safety`) |
| Frontend tests | `frontend-testing` |
| Review gate | `backend-code-review` / `frontend-code-review` |

Global constraints to carry into the plan: no change to `po.service.ts` or
`po.route.ts`; no new permission key; no migration; module parity must pass
without an allowlist entry; `EXPLAIN ANALYZE` evidence is required before the
query is considered done (R1).
