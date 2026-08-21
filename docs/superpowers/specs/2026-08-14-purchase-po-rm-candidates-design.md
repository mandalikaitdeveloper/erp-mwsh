# Purchase PO — RM Order Candidates & Add-to-Draft Design

**Date:** 2026-08-14
**Branch:** `feature/po-open-multi-rm`
**Status:** Approved for planning
**Scope:** New "RM Order Candidates" card on the PO Open list page, a supplier-comparison detail dialog, and an "Add to PO" action that creates or appends to a DRAFT Purchase Order.

## 1. Executive Summary

Purchase PO Open V1 (`docs/superpowers/specs/2026-08-11-purchase-po-open-design.md`) already ships PO create/edit, multiple RM lines per PO, and the "Dari Forecast Work Order" picker inside the PO create drawer. This design adds a second, list-first entry point on the PO Open page itself: a card showing which Raw Materials are approved for purchase this month, a detail view comparing every supplier that sells a given RM, and a one-click "Add to PO" action that drops the RM into the right DRAFT PO — creating one if none exists yet, or appending to the existing DRAFT for that supplier if it does.

The two read endpoints this feature needs (RM order candidates, supplier comparison) are built as a **new, self-contained feature** inside the `purchase/po` module, querying `RMWorkOrder` and `SupplierMaterial` directly. They deliberately do **not** call into `forecast/rm` (`rm-forecast.service.ts`) or `inventory/rm` (`rm.service.ts`) — those modules are slated for rework and Purchase should not couple to their current shape. The "Add to PO" write path reuses the existing, already-hardened PO create/replace-draft service and endpoints unchanged.

## 2. Problem Statement

Today a buyer who wants to see "what do I need to order this month" has to open **Buat PO → Dari Forecast Work Order**, which is a sub-step buried inside the PO create drawer and only shows one supplier's price per RM (the preferred one). There is no way to browse RM demand first, compare all suppliers for a given RM side by side, and build up draft POs incrementally across several RMs and multiple visits.

This causes two gaps:

1. Buyers can't compare supplier price/MOQ/lead-time for an RM without leaving the PO form and cross-referencing the RM master list separately.
2. There's no lightweight way to accumulate several RM lines into the right supplier's draft PO without manually finding or creating that draft each time.

## 3. Goals

1. Show, on the PO Open list page, which RMs are approved for purchase in the current month.
2. Let the buyer open a per-RM detail view comparing every supplier that sells it (price, MOQ, lead time, preferred flag).
3. Let the buyer add that RM (with an editable quantity) straight into a DRAFT PO for the chosen supplier — creating the draft if it doesn't exist, appending if it does.
4. Keep this feature decoupled from `forecast/rm` and `inventory/rm` read models so those modules can be reworked independently later.
5. Reuse the existing PO create/replace-draft write path unchanged — no new PO mutation logic.

### Non-Goals (Out of Scope)

- Editing/removing PO lines from this card (buyer uses the existing PO edit drawer for that).
- MOQ enforcement (hard block) — MOQ is shown, not enforced, since no such rule exists in the PO schema today.
- A month/year picker — the card always shows the current calendar month/year in V1.
- Any change to `forecast/rm` or `inventory/rm` services/endpoints.
- Any change to the existing "Dari Forecast Work Order" picker inside the PO create drawer — it keeps working as-is.

## 4. Scope Decisions

| Decision | Choice | Consequence |
|---|---|---|
| Data source for candidates | Fresh query on `RMWorkOrder` (status `APPROVED`, current month/year), owned by Purchase | No dependency on `rm-forecast.service.ts`; duplicates the "approved this period" filter logic in a Purchase-owned service |
| Data source for supplier comparison | Fresh query on `SupplierMaterial` + `Supplier`, owned by Purchase | No dependency on `rm.service.ts`; duplicates the supplier-mapping logic in a Purchase-owned service |
| Candidate quantity | `RMWorkOrder.quantity` (the approved qty), shown as-is in the list row | Not netted against existing PO allocations — this card is a demand browser, not the authoritative remaining-qty source (that's `WorkOrderPicker` inside the PO drawer, unchanged) |
| Add-to-PO quantity | Editable number input in the detail dialog, defaults to the candidate's `approved_qty` | Buyer can order more/less than approved; no validation beyond the existing `PurchaseQuantitySchema` positivity rule |
| Add-to-PO write path | Reuses existing `POST /purchase/po` (create) and `PUT /purchase/po/:slug` (replace-draft) unchanged | Zero new mutation/business logic for PO writes; inherits existing optimistic-locking, RBAC, and validation |
| Target draft selection | Most-recently-created `DRAFT` PO for the chosen supplier (`GET /purchase/po?status=DRAFT&supplier_slug=X&take=1&sort_by=created_at&sort_order=desc`) — `sort_by` has no `updated_at` option today, so "most recent" means most recently *created*, not edited | Deterministic single target; if none exists, a new draft is created with just this one line |
| Duplicate RM in target draft | Merge — increment `ordered_qty` on the existing line by the added qty instead of adding a second line for the same RM | Matches buyer intent ("add more of this RM"); avoids two lines for one RM in one PO |
| Conflict on append (409) | Show an error toast, no auto-retry | Consistent with the existing PO editor's stale-version handling; avoids silent overwrite |
| Permission | `purchase:po:read` for both new GET endpoints; `purchase:po:create` gates the "Add to PO" button/action (already enforced server-side by the reused create/replace endpoints) | No new permission key added, per explicit scope decision |

## 5. Data Model

No new Prisma models, columns, or migrations. This feature reads existing tables only:

- `RMWorkOrder` (`apps/api/prisma/schema.prisma:681`) — `rm_id`, `month`, `year`, `quantity`, `status`. Existing `@@unique([rm_id, month, year])` already supports the `(rm, month, year)` lookup; no new index needed.
- `RawMaterial` — joined for `slug`, `barcode`/code, `name`, `unit`.
- `SupplierMaterial` (`apps/api/prisma/schema.prisma:783`) — `raw_material_id`, `supplier_id`, `unit_price`, `min_buy`, `lead_time`, `is_preferred`. Existing indexes on `raw_material_id` and `supplier_id` already cover this query.
- `Supplier` — joined for `slug`, `code`, `name`, `currency`.
- `PurchaseOrder` / `PurchaseOrderItem` — read via the **existing** list/detail/create/replace endpoints for the Add-to-PO step; not queried directly by the new service.

**SOP Compliance — Database (backend-database):** N/A. No new column is used in a `where`/`orderBy`/join that lacks an index — every filter/join above already has a supporting `@@unique` or `@index` from the existing schema.

## 6. API Contract (New)

Both endpoints live under `apps/api/src/modules/application/purchase/po/rm-candidates/`, mounted at `purchase/po/rm-candidates` in `po.route.ts`.

### 6.1 `GET /purchase/po/rm-candidates`

Query: `QueryPurchaseRmCandidateSchema`
```ts
{
  month?: number;  // 1-12, default = current calendar month
  year?: number;   // default = current calendar year
}
```

Response: `Array<ResponsePurchaseRmCandidateDTO>`
```ts
{
  rm_slug: string;
  rm_code: string | null;
  rm_name: string;
  uom: string | null;
  month: number;
  year: number;
  approved_qty: number;
}
```

Query source: `RMWorkOrder.where({ status: "APPROVED", month, year })` joined to `RawMaterial`/`unit`, ordered by `rm.name asc`. Permission: `purchase:po:read`.

### 6.2 `GET /purchase/po/rm-candidates/:rm_slug/suppliers`

Param: `ParamPurchaseRmCandidateSchema { rm_slug: string }`

Response: `ResponsePurchaseRmSupplierCompareDTO`
```ts
{
  rm_slug: string;
  rm_code: string | null;
  rm_name: string;
  uom: string | null;
  suppliers: Array<{
    supplier_slug: string;
    supplier_code: string | null;
    supplier_name: string;
    currency: string;
    unit_price: number;
    min_buy: number | null;   // MOQ
    lead_time: number | null; // days
    is_preferred: boolean;
  }>;
}
```

Query source: `RawMaterial.findUnique({ slug }).supplier_materials.include(supplier)`, mapped and sorted by `unit_price asc`. 404 (`NotFoundError`) if the RM slug doesn't exist. Permission: `purchase:po:read`.

Both schemas live in `packages/shared/src/purchase/po/rm-candidates.schema.ts`; the BE module file re-exports them per SOP (no local `z.object` duplication).

## 7. Add-to-PO Flow (Frontend Orchestration, No New BE Mutation)

Triggered by the "Add to PO" button on a supplier row inside the compare dialog. Pure frontend orchestration over existing endpoints:

1. `GET /purchase/po?status=DRAFT&supplier_slug=<chosen supplier>&take=1&sort_by=created_at&sort_order=desc` (existing `poQueries.list`).
2. **No draft found** → `POST /purchase/po` (existing `create` mutation) with:
   ```ts
   {
     supplier_slug,
     po_date: new Date(),
     items: [{ rm_slug, ordered_qty: qty, manual_qty: 0, unit_price: supplierRow.unit_price, allocations: [] }],
   }
   ```
3. **Draft found** → fetch its detail (existing `poQueries.detail`, gives current `items[]` + `version`) →
   - If an item with the same `rm_slug` already exists in that draft: increment its `ordered_qty` by `qty`, keep other fields unchanged.
   - Else: append a new item `{ rm_slug, ordered_qty: qty, manual_qty: 0, unit_price: supplierRow.unit_price, allocations: [] }`.
   - Call `PUT /purchase/po/:slug` (existing `replace` mutation) with the full updated `items[]` and `expected_version: version`.
4. On success: toast confirmation ("RM ditambahkan ke draft PO-<supplier>") with a link to `/purchase/po/:slug`; dialog stays open so the buyer can add more RMs.
5. On `409` (stale version): error toast "Draft PO berubah, coba lagi" — no auto-retry, no auto-refetch-and-resubmit (avoids silently overwriting a concurrent edit).
6. On other errors: reuse `handleApiFormError`/`ApiClientError` pattern already used in `po-editor.tsx`.

This step adds **zero** new backend code — it is a new frontend mutation hook (`useActionAddRmCandidateToPo`) composing four already-existing, already-tested calls (list, detail, create, replace).

## 8. Frontend Design

New feature folder: `apps/web/src/features/purchase/po/rm-candidates/`
- `rm-candidates.service.ts` — `apiFetch` wrappers for the two new GET endpoints.
- `rm-candidates.queries.ts` — `queryOptions` factories + query key builders.
- `use.rm-candidates.ts` — `useRmCandidates(month?, year?)`, `useRmCandidateSuppliers(rmSlug)` (read hooks), `useActionAddRmCandidateToPo()` (the Section 7 orchestration, named `useAction*` per F002).
- `components/rm-candidates-card.tsx` — `RmOrderCandidatesCard`.
- `components/rm-supplier-compare-dialog.tsx` — `RmSupplierCompareDialog`.

Rendered in `apps/web/src/features/purchase/po/components/index.tsx`, `PurchaseOrderListPage`, inserted between the page header and the existing PO list `Card` (around line 90-92).

### 8.1 `RmOrderCandidatesCard`

- Gated on `has(PERMISSIONS.purchase.poRead)` — same permission that already gates the page; no new permission key.
- Fetches `useRmCandidates()` (current month/year, computed client-side via `new Date()`).
- Row: RM code + name, uom, `approved_qty`, "Detail" button. No price/supplier shown in the row (moved to the dialog).
- Loading: skeleton rows (reuse `TableSkeleton` pattern already used on the page).
- Error: inline retry, styled like `PurchaseOrderListError`.
- Empty (0 candidates this month): card still renders with an inline empty message — a positive "nothing pending" confirmation, not a hidden card.

### 8.2 `RmSupplierCompareDialog`

- Opens on Detail click with the row's `rm_slug`; fetches `useRmCandidateSuppliers(rmSlug)` lazily (`enabled: open`).
- Header: RM code/name/uom.
- Qty input: number field, default = the candidate's `approved_qty`, shared across all supplier rows in the dialog (qty is RM-level, not per-supplier).
- Table: one row per supplier, sorted `unit_price` asc — Supplier name/code, Harga (currency-aware), MoQ (`min_buy`), Lead time (`lead_time` hari), "Utama" badge on `is_preferred`, "Add to PO" button.
- "Add to PO" button gated on `has(PERMISSIONS.purchase.poCreate)` — hidden (not just disabled) if the buyer can't create POs.
- Loading: skeleton rows inside the dialog. Error: inline retry. Empty (`suppliers.length === 0`): "RM ini belum ada supplier terdaftar."
- "Add to PO" click: per-row pending state (spinner on that row's button only), success toast + link, error toast per Section 7 step 5-6.

## 9. RBAC

| Action | Permission | Enforcement |
|---|---|---|
| View RM candidates card | `purchase:po:read` | BE route guard + FE `has()` gate |
| View supplier compare dialog | `purchase:po:read` | BE route guard (same perm as the card; no separate check) |
| Add to PO (create new draft) | `purchase:po:create` | Already enforced by the existing `POST /purchase/po` route; FE hides the button without it |
| Add to PO (append to existing draft) | `purchase:po:create` | Already enforced by the existing `PUT /purchase/po/:slug` route |

No new permission key is introduced, per explicit scope decision.

## 10. Error Handling

| Surface | Case | Behavior |
|---|---|---|
| Card | Loading | Skeleton rows |
| Card | Fetch error | Inline message + retry button |
| Card | Empty (0 approved this month) | Inline empty message, card still visible |
| Dialog | Loading | Skeleton rows |
| Dialog | Fetch error | Inline message + retry button |
| Dialog | Empty (0 suppliers for RM) | Inline empty message |
| Add to PO | Validation error (400) | `handleApiFormError` → inline/toast per existing pattern |
| Add to PO | Stale draft version (409) | Error toast, no auto-retry |
| Add to PO | Other (5xx) | Error toast via `errorAtom`, same as `po-editor.tsx` |

## 11. Testing Plan

**Backend** (`backend-testing` — real Postgres/Redis, `bun test`):
- Unit (`rm-candidates.service.test.ts`): filters by `status=APPROVED` + `month`/`year` correctly; excludes DRAFT work orders; supplier list sorted by `unit_price` asc; 404 on unknown `rm_slug`; empty-suppliers RM returns `suppliers: []`.
- Integration (`rm-candidates.route.test.ts`, `app.request()`): 200 with `purchase:po:read`; 403 without it; 404 for unknown RM slug on the suppliers endpoint.

**Frontend** (`frontend-testing` — Vitest + RTL):
- `RmOrderCandidatesCard`: renders rows, empty state, error+retry, hidden without `purchase:po:read`.
- `RmSupplierCompareDialog`: renders supplier rows sorted by price, "Utama" badge on preferred, empty-suppliers state, qty input defaults to `approved_qty`.
- `useActionAddRmCandidateToPo`: create-branch (no existing draft), append-branch (existing draft, new RM), merge-branch (existing draft, same RM already present → qty increments), 409 handling (no auto-retry).

## 12. SOP Compliance — Backend (`docs/conventions/sop-design-rules.md`)

| Rule (ID) | Applies? | How the design satisfies it |
|---|---|---|
| Schema in `@erp/shared` only — BE re-exports (R005 / CS1) | Yes | `packages/shared/src/purchase/po/rm-candidates.schema.ts` owns `Query`/`Response`/`Param` schemas; `apps/api/.../rm-candidates.schema.ts` only re-exports |
| Schema 4-pair + Iron Law (R005) | Partial | Read-only feature, no request body: `Query`+DTO and `Response`+DTO for the list endpoint, `Param`+DTO and `Response`+DTO for the detail endpoint — no `Request` pair needed since there's no writable payload; no derived `RequestCreate*`/`RequestUpdate*` exports exist |
| Mutation handler logActivity (R002) | N/A | Both new endpoints are GET/read-only; no mutation handler added |
| ≥2 mutations → $transaction (R003) | N/A | No mutations in the new service; the reused PO create/replace mutations already satisfy this in their existing implementation |
| Single mutation try/catch (R007) | N/A | No mutation in the new service |
| ApiResponse not c.json (R004) | Yes | Both new controller handlers return `ApiResponse.sendSuccess(c, data, 200)` |
| Route default export (R006) | Yes | `rm-candidates.route.ts` exports the Hono instance as default, mounted via `poRoute.route("/rm-candidates", rmCandidatesRoute)` |
| DB-isolation — only service touches prisma (D1) | Yes | Only `rm-candidates.service.ts` imports `config/prisma`; controller/route stay thin |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | Yes | `route → controller → service → schema`; files named `rm-candidates.{schema,service,controller,route}.ts` inside `purchase/po/rm-candidates/`; service queries Prisma directly — no cross-feature import of `rm-forecast.service.ts` or `rm.service.ts` (the explicit point of this design) |
| Index design (backend-database) | N/A | See §5 — no new column/join lacks an existing index |
| Raw SQL safety (backend-service §B) | N/A | Plain Prisma Client queries (`findMany`/`findUnique`/`include`), no raw SQL |
| HTTP status codes (backend-controller-routes) | Yes | 200 for both reads; 404 (`NotFoundError`) for unknown `rm_slug` on the suppliers endpoint |
| Type safety — no any, Record<string, any>, bare Function (R001) | Yes | Prisma-generated types + Zod-inferred DTOs throughout; no `any`/`unknown` in exported signatures |
| Testing — unit + integration (backend-testing) | Yes | See §11 |
| Import pipeline (backend-import-pipeline) | N/A | No file import in this feature |
| Export CSV (backend-export-csv) | N/A | No export in this feature |

## 13. SOP Compliance — Frontend (`docs/conventions/frontend-sop-design-rules.md`)

| Rule (ID) | Applies? | How the design satisfies it |
|---|---|---|
| Type safety — no any, as any, Record<string, any>, bare Function (F001) | Yes | All new files use `@erp/shared` DTOs and Prisma/TanStack-Query generated types; no `any` |
| Return type `unknown` (F006) | Yes | `rm-candidates.service.ts` functions return typed DTOs, not `unknown` |
| Mutation-hook naming (F002) | Yes | `useActionAddRmCandidateToPo` follows `useAction*` naming (it composes existing `create`/`replace` mutations, itself exposed as an action hook) |
| Component ≤400 lines (F003, advisory) | Yes | `rm-candidates-card.tsx` and `rm-supplier-compare-dialog.tsx` are each a single focused component, expected well under 400 lines |
| useMutation explicit generic (F004) | N/A | No new `useMutation` call — reuses the existing `create`/`replace` mutations from `use.po.ts`, which already carry explicit generics |
| No schema mirror — import from @erp/shared (F005, BLOCKING) | Yes | FE imports `Query`/`Response`/`Param` DTOs for rm-candidates directly from `@erp/shared/purchase/po/rm-candidates.schema`; no local `z.object` |
| No cross-feature .service.ts import (FS1) | Yes | `rm-candidates` FE feature has its own `.service.ts`; it imports `poQueries`/`use.po` (hooks/queries, not `.service.ts`) from the sibling `po` feature for the Add-to-PO orchestration — allowed under FS1 |
| Layer direction (FL1-FL3) | Yes | `rm-candidates.schema (shared) → rm-candidates.service.ts → rm-candidates.queries.ts → use.rm-candidates.ts → components/*` |
| Leaf-prefix naming (FN1) | Yes | Files are `rm-candidates.{service,queries}.ts` / `use.rm-candidates.ts` inside `features/purchase/po/rm-candidates/` — no repeated ancestor segment (not `po.rm-candidates.service.ts`) |

## 14. Open Assumption

The candidate list's `approved_qty` is shown as-is (not netted against already-ordered PO quantity) per §4. If a buyer needs the netted "remaining to order" number, that's still only available via the existing `WorkOrderPicker` inside the PO create drawer — this card is a browse/compare/add-quickly surface, not a replacement for that allocation-aware flow.
