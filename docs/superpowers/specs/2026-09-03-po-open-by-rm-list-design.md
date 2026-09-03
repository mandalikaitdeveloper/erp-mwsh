# Purchase → PO Open as a Flat RM+PO List

**Date:** 2026-09-03
**Branch:** `feature/po-open-by-rm-list`
**Status:** Approved design
**Scope:** Backend (new module) + Frontend. Replaces the row shape of the
Open PO list (`/purchase/po/{fragrance,import,local}`) from "1 row = 1 PO
(+ item count)" to "1 row = 1 open (RM, PO) line". Purchase Draft
(`/purchase/draft/*`) and the existing per-PO `list()` endpoint are untouched.

## 1. Decision Summary

Today, Open PO shows one row per Purchase Order with an `item_count` column
("berapa item"). Since a PO can hold many RM lines, and the user's actual
interest is "which RM currently has an open PO", this hides the thing they
actually look for behind a count they then have to click through.

The list becomes **flat**: one row = one (RM, PO-line) combination. If one
RM has 2 open POs, it appears as 2 separate rows, each with its own PO code
— this is normal since POs can be created manually and not only from Work
Order candidates, so one RM legitimately having multiple concurrent open POs
is expected, not an edge case.

"Open" is no longer a filter the user picks — it is always PO status
`ORDERED` or `PARTIALLY_RECEIVED` **and** `open_qty > 0`, computed the same
way `getOpenByRm` already computes it
(`GREATEST(ordered_qty - cancelled_qty - net_received_qty - net_missing_qty, 0) > 0`).
Every row still shows its specific status (ORDERED vs PARTIALLY_RECEIVED) as
an informational column, but there is no status filter control.

**Columns:** Kode PO · RM (Kode + Nama) · Supplier · Status · Tanggal PO ·
Order/Terima/Open (one combined column, format `"120 / 40 / 80 KG"`).

**Filters retained:** search (RM code/name or PO number), supplier, PO
month/year. The status filter dropdown is removed — it only ever applied to
Open mode, and Open no longer has a status choice to make.

This generalizes `getOpenByRm`'s existing per-RM CTE (already used by the
Forecast RM open-PO dialog) from "one RM, all readable categories" to
"one category (page-scoped, like the existing Open list), all RMs,
paginated and filtered" — same open-qty math, wider scope.

## 2. Backend: New `open-lines` Module

New module, structured like the existing `open-by-rm/` module (not an
addition to `po.service.ts::list()`, which stays exactly as-is for Draft):

```
apps/api/src/modules/application/purchase/po/open-lines/
  open-lines.schema.ts     — re-exports the @erp/shared contract (SOP: no local z.object)
  open-lines.service.ts    — listOpenLines(query, actor)
  open-lines.controller.ts — thin handler
  open-lines.route.ts      — export default Hono instance, validate("query", ...)
```

**Route:** `GET /purchase/po/open-lines`, mounted the same way
`open-by-rm.route.ts` is mounted today (same aggregator, sibling entry).

**Permission:** same pattern as `listSupplierOptions` — resolve
`PURCHASE_ORDER_PERMISSIONS[query.category].read` and throw `ForbiddenError`
if the actor lacks it (`is_system` bypasses). No category union like
`getOpenByRm` — the caller always passes one category, exactly like the
existing Open list already does today via `validatePurchaseOrderOpenSearch`.

**Service — `listOpenLines`:**

Generalizes `getOpenByRm`'s CTE: drop the `rm_id` scope, add a `raw_materials`
join for RM identity, add category/supplier/date/search filters, split into
a count query + a paginated query (mirrors `po.service.ts::list()`'s
`Promise.all([count, findMany])` shape, adapted to raw SQL since this join
needs the same open-qty computation `getOpenByRm` uses).

```sql
WITH scoped_items AS (
    SELECT poi.id, poi.po_id, poi.rm_id, poi.ordered_qty, poi.cancelled_qty, poi.rm_uom_snapshot
    FROM purchase_order_items poi
    JOIN purchase_orders po ON po.id = poi.po_id
    JOIN suppliers supplier ON supplier.id = po.supplier_id
    WHERE po.status IN ('ORDERED', 'PARTIALLY_RECEIVED')
      AND (
        -- exactly one branch, picked by query.category — same boolean logic
        -- derivePurchaseOrderCategory / getOpenByRm already use per category:
        -- FRAGRANCE: supplier.is_fragrance = TRUE
        -- IMPORT:    supplier.is_fragrance = FALSE AND supplier.source = 'IMPORT'
        -- LOCAL:     supplier.is_fragrance = FALSE AND supplier.source = 'LOCAL'
        ${categoryPredicate}
      )
      AND (${supplier_slug}::text IS NULL OR supplier.slug = ${supplier_slug})
      AND (${po_month}::int IS NULL OR EXTRACT(MONTH FROM po.po_date) = ${po_month})
      AND (${po_year}::int IS NULL OR EXTRACT(YEAR FROM po.po_date) = ${po_year})
),
receipt_totals AS (
    -- identical to getOpenByRm: net_received_qty / net_missing_qty per po_item_id
    SELECT ...
),
eligible_lines AS (
    SELECT
        si.id AS line_id, po.slug AS po_slug, po.po_number, po.po_date, po.status,
        supplier.slug AS supplier_slug, supplier.name AS supplier_name,
        rm.slug AS rm_slug, rm.barcode AS rm_code, rm.name AS rm_name,
        si.ordered_qty, COALESCE(rt.net_received_qty, 0) AS net_received_qty,
        si.cancelled_qty,
        GREATEST(si.ordered_qty - si.cancelled_qty - COALESCE(rt.net_received_qty, 0)
                 - COALESCE(rt.net_missing_qty, 0), 0) AS open_qty,
        si.rm_uom_snapshot AS uom
    FROM scoped_items si
    JOIN purchase_orders po ON po.id = si.po_id
    JOIN suppliers supplier ON supplier.id = po.supplier_id
    JOIN raw_materials rm ON rm.id = si.rm_id AND rm.deleted_at IS NULL
    LEFT JOIN receipt_totals rt ON rt.po_item_id = si.id
    WHERE GREATEST(si.ordered_qty - si.cancelled_qty - COALESCE(rt.net_received_qty, 0)
                   - COALESCE(rt.net_missing_qty, 0), 0) > 0
      AND (${search}::text IS NULL OR rm.name ILIKE ${'%' + search + '%'}
           OR rm.barcode ILIKE ${'%' + search + '%'} OR po.po_number ILIKE ${'%' + search + '%'})
)
-- query A: SELECT COUNT(*) FROM eligible_lines
-- query B: SELECT * FROM eligible_lines ORDER BY <sort_by whitelisted column> <sort_order>
--          LIMIT ${take} OFFSET ${skip}
```

`sort_by` is restricted to `"po_date" | "po_number"` (validated by the
shared Zod enum before it ever reaches SQL — identifier whitelist, no raw
interpolation of the column name), default `"po_date"`, `sort_order`
default `"desc"` — matching the default `validatePurchaseOrderOpenSearch`
already forces for Open today.

`GetPagination(page, take)` (existing helper) drives skip/take, same as
`po.service.ts::list()`.

Return shape: `PaginatedResponse<ResponsePurchaseOrderOpenLineDTO, QueryPurchaseOrderOpenLinesDTO>`
— `total` is the row count (RM+PO lines), not PO count.

## 3. Shared Contract (`@erp/shared`)

New file `packages/shared/src/purchase/po/open-lines.schema.ts`:

```ts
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

No `status` in the query schema (open-ness is implicit, not filterable); no
`cancelled_qty` in the response (not rendered anywhere in this design — the
service still uses it internally to compute `open_qty`, it just isn't part
of the wire contract since nothing consumes it).

## 4. Frontend

**Scope:** only `PurchaseOrderListPage`'s `mode === "open"` branch changes.
`mode === "draft"` keeps using `po-list-table.tsx` / `usePurchaseOrderQuery`
exactly as today.

- **New query hook**, alongside the existing ones in `use.po.ts`:
  `usePurchaseOrderOpenLinesQuery(query: QueryPurchaseOrderOpenLinesDTO)` —
  same `data/meta/isLoading/isError/isFetching/refetch` shape as
  `usePurchaseOrderQuery`, backed by a new `poQueries.openLines(query)`
  entry in `po.queries.ts` (`purchasePoKeys.openLines(query)` key) and a new
  `poService.listOpenLines(query)` fetch function in `po.service.ts`.
- **New table component** `po-open-lines-table.tsx` (+ mobile card
  `po-open-lines-card.tsx`, mirroring `PurchaseOrderListCard`'s breakpoint
  pattern) — columns: Kode PO (`Link` to `/purchase/po/$slug`, reusing
  `po_slug`) · RM (`{rm.name}` / `{rm.code}` stacked, same compact pattern
  already used in `candidates-list.tsx`) · Supplier name · Status
  (`PurchaseOrderStatusBadge`, reused as-is — it already handles ORDERED/
  PARTIALLY_RECEIVED) · Tanggal PO · combined qty column rendered as
  `` `${ordered_qty} / ${net_received_qty} / ${open_qty} ${uom ?? ""}` ``.
- **`PurchaseOrderListPage`** (`components/index.tsx`): for
  `mode === "open"`, call `usePurchaseOrderOpenLinesQuery` and render
  `PurchaseOrderOpenLinesTable`/`Card` instead of the PO-row table; for
  `mode === "draft"`, unchanged. `LIST_COPY`, skeleton/error/empty-state
  components stay shared (generic enough already).
- **`open-route.tsx`**: `validatePurchaseOrderOpenSearch` switches from
  parsing `QueryPurchaseOrderSchema` to `QueryPurchaseOrderOpenLinesSchema`
  for the Open page's search params (Draft's own route file is untouched —
  it still uses `QueryPurchaseOrderSchema`).
- **`usePurchaseOrderTableState`** (`use.po.ts`): the open-mode branch drops
  `status` from its tracked state entirely (there's nothing to strip
  anymore — it was already being stripped for non-draft modes per the
  existing `// Draft mode pins DRAFT... strip it` comment; now it's simply
  never part of Open's state).
- **`po-filter-dialog.tsx`**: delete the status `<Select>` block. It was
  gated to `table.mode === "open"` only, and Open no longer has a status
  filter — so the block has no remaining caller. Supplier dropdown and
  `MonthPicker` (`po-filters.tsx`) stay untouched, wired to the same
  `supplier_slug`/`po_month`/`po_year` fields, now sourced from
  `QueryPurchaseOrderOpenLinesDTO` instead of `QueryPurchaseOrderDTO`.

## 5. Error Handling

- 403 (`ForbiddenError`) when the actor lacks `purchase:{category}:read` —
  same shape as every other PO endpoint.
- 400 via `validate("query", QueryPurchaseOrderOpenLinesSchema)` for bad
  query params (e.g. `po_month` out of 1-12 range).
- Empty result (no RM currently has an open PO in this category/filter
  combination) renders the existing `PurchaseOrderListEmptyState`, message
  adjusted to "Tidak ada RM dengan PO Open".

## 6. Tests

- **Backend** (`apps/api/src/test/purchase/po/open-lines/open-lines.service.test.ts`):
  only rows with `status IN (ORDERED, PARTIALLY_RECEIVED)` and
  `open_qty > 0` are returned (a fully-received or draft PO's items are
  excluded); category scoping (a FRAGRANCE-only actor never sees IMPORT/
  LOCAL rows, 403 if actor can't read the requested category); search
  matches RM code, RM name, and PO number independently; `supplier_slug`
  filter; `po_month`/`po_year` filter; pagination (`total` counts lines,
  not POs); one RM with two open POs yields two rows.
- **Frontend** (`apps/web/src/test/purchase/po/open-lines/...`):
  `po-open-lines-table.tsx` renders the 6 columns correctly including the
  combined qty format; `po-filter-dialog.tsx` no longer renders a status
  control in Open mode (and Draft mode is unaffected — it never had one to
  begin with, so no regression to check there beyond "still absent").

## 7. Non-goals

- No change to Purchase Draft (`/purchase/draft/*`) or `po.service.ts::list()`.
- No change to `open-by-rm/` (still used by the Forecast RM dialog) — this
  design reuses its SQL *pattern*, not its code, since the row shape and
  scope (all RMs in a category vs. one specific RM) differ enough that
  sharing the CTE directly would need the same generalization this design
  already makes standalone.
- No new permission key — reuses the existing `purchase:{category}:read`.
- No drill-down/dialog — superseded by the flat-row decision; a PO's own
  detail page (`/purchase/po/$slug`, linked from Kode PO) already shows
  everything a per-PO breakdown would.

## 8. Monorepo Development Flow — Contract-First Fork Point

The fork point is `packages/shared/src/purchase/po/open-lines.schema.ts`
(§3). Once committed:
- **BE track** (independent): DB — no migration needed, no new column, `getOpenByRm`'s
  existing index usage applies (`purchase_order_items.rm_id`, `purchase_orders.status`,
  `.po_date` — already indexed for the existing Open/Draft list and
  `getOpenByRm`) → `open-lines.service.ts` → `.controller.ts` → `.route.ts`.
- **FE track** (starts immediately, does not wait for BE): `po.queries.ts`/
  `po.service.ts` additions → `use.po.ts` hook → `po-open-lines-table.tsx`/
  `-card.tsx` → `open-route.tsx` / `PurchaseOrderListPage` wiring →
  `po-filter-dialog.tsx` status-block removal. FE only imports from
  `@erp/shared`, never from `apps/api`.

## 9. Backend SOP Compliance

| Rule (ID) | Applies? | How the design satisfies it |
|---|---|---|
| Schema in `@erp/shared` only — BE re-exports (R005 / CS1) | yes | `open-lines.schema.ts` in `apps/api` only re-exports `@erp/shared/purchase/po/open-lines.schema`; the real `z.object` lives in `packages/shared`. |
| Schema 4-pair + Iron Law (R005) | N/A | This endpoint is read-only (list) — only Query+Response are needed, mirroring `open-by-rm.schema.ts` (Param+Response) and the existing `list()` (Query+Response). No Request/Param pair since there's no body and no single-resource param. |
| Mutation handler logActivity (R002) | N/A | Read-only GET endpoint, no mutation. |
| ≥2 mutations → $transaction (R003) | N/A | No mutations. |
| Single mutation try/catch (R007) | N/A | No mutations. |
| ApiResponse not c.json (R004) | yes | `open-lines.controller.ts` returns `ApiResponse.sendSuccess(c, data, 200)`, same as `open-by-rm.controller.ts`. |
| Route default export (R006) | yes | `open-lines.route.ts` exports the Hono instance as `export default`, mirroring `open-by-rm.route.ts`. |
| DB-isolation — only service touches prisma (D1) | yes | Only `open-lines.service.ts` imports `config/prisma`; controller/route don't. |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | yes | `route → controller → service → schema`, files named `open-lines.{schema,service,controller,route}.ts`, no repository layer, no cross-feature service import — `purchaseOrderCategoriesForAction`/`PURCHASE_ORDER_PERMISSIONS` are imported from the sibling `po.service.ts` within the same `purchase/po` feature (same pattern `open-by-rm.service.ts` already uses today). |
| Index design (backend-database) | yes | No new column, so no new index. Query filters on `purchase_orders.status`/`.po_date`, `purchase_order_items.rm_id`, `suppliers.slug` — all already indexed/used by the existing Open list and `getOpenByRm`; no new `@@index` needed. |
| Raw SQL safety (backend-service §B) | yes | Parametrized `Prisma.sql` tagged templates (no `$queryRawUnsafe`); `sort_by` is validated against a `z.enum(["po_date","po_number"])` before being mapped to a column name (never interpolated as a raw identifier); typed row interface for the raw query result. |
| HTTP status codes (backend-controller-routes) | yes | 200 for the list read; 403 via `ForbiddenError` for missing read permission; 400 via Zod query validation. No manual 500. |
| Type safety — no any, Record<string, any>, bare Function (R001) | yes | Raw query row type explicitly typed (mirrors `OpenPoLineRow` in `open-by-rm.service.ts`); no `any`. |
| No z.coerce.* — strict contract + shared validated boundary helpers (R009/F007) | yes | `page`/`take`/`po_month`/`po_year` use `zQueryNumber.pipe(...)` from `@erp/shared`, not `z.coerce.number()`. |
| Testing — unit + integration (backend-testing) | yes | §6 — unit coverage for `listOpenLines`'s filtering/scoping/pagination logic in `open-lines.service.test.ts`. |
| Import pipeline (backend-import-pipeline) | N/A | Not an import/export feature. |
| Export CSV (backend-export-csv) | N/A | Not an export feature. |

## 10. Frontend SOP Compliance

| Rule (ID) | Applies? | How the design satisfies it |
|---|---|---|
| Type safety — no any, as any, Record<string, any>, bare Function (F001) | yes | New table/hook/service code is typed against `ResponsePurchaseOrderOpenLineDTO`/`QueryPurchaseOrderOpenLinesDTO`; no `any`. |
| Return type `unknown` — use specific DTO (F006) | yes | `usePurchaseOrderOpenLinesQuery` returns the same shaped object as `usePurchaseOrderQuery` (`data`/`meta`/etc. typed via `PaginatedResponse<ResponsePurchaseOrderOpenLineDTO, ...>`), not `unknown`. |
| Mutation-hook naming (F002) | N/A | No new `useMutation` — this is a read-only list hook, named `use[X]Query` like its sibling `usePurchaseOrderQuery`. |
| Component ≤400 lines (F003, advisory) | yes | `po-open-lines-table.tsx` is a focused single-table component, expected well under 400 lines (comparable to `po-list-table.tsx`). |
| useMutation explicit generic (F004) | N/A | No new mutations. |
| No schema mirror — import from @erp/shared (F005, BLOCKING) | yes | FE imports `QueryPurchaseOrderOpenLinesSchema`/`ResponsePurchaseOrderOpenLineDTO` directly from `@erp/shared`; no local `z.object` re-declaration. |
| No z.coerce.* — strict contract, FE converts at form boundary (F007, BLOCKING) | yes | No FE-local coercion introduced; filter inputs (search/supplier/month-year) already convert via existing `po-filters.tsx`/`MonthPicker` patterns before hitting the query. |
| No cross-feature .service.ts import (FS1) | yes | All new files stay inside `features/purchase/po/`. |
| Layer direction (FL1-FL3) | yes | `po.queries.ts` (uses `@erp/shared` schema) → `po.service.ts` (fetch fn) → `use.po.ts` (hook) → `po-open-lines-table.tsx`/`open-route.tsx` (components) — no upward imports. |
| Leaf-prefix naming (FN1) | yes | `po-open-lines-table.tsx`/`po-open-lines-card.tsx` follow the existing `po-list-table.tsx`/`po-filter-dialog.tsx` naming convention inside `features/purchase/po/components/`; no dotted-compound repeats. |
