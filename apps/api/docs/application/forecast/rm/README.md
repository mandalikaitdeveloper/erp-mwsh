# Forecast RM — Backend Scope

Development prerequisite: deploy migration `20261006090000_rm_recommendation_planning`
before reading the planning list. It adds `rm_work_orders.hidden_at` and
`rm_need_overrides`; an older database otherwise returns HTTP 500 for the list.
Use the existing migration deployment procedure against the intended target.

Frontend categories use sidebar entries for FFO / FP Import / FP Local and
category-specific headings. Views share `/forecast/rm` with canonical `group`
query values; supplier-priority classification remains unchanged. Master RM
is available only when FG Forecast is inactive. While FG Forecast is active,
an ungrouped URL redirects to FFO, preserving period and filters. Global Forecast
settings GET accepts `forecast:rm:read` for resolving this mode.

Recommendation table follows Material → MOQ → Safety Stock → Net Stock →
Stock + Open PO → Sales History → LT → Needs Buy → Total Need → Recommendation →
Open PO → Total Open PO → Work Order (group header over Qty WO, Koreksi, Status WO). Identity combines material name and code.
Monthly Needs Buy cells open existing planning override controls; Total Need
opens the existing horizon mutation for one material, initialized from its saved
effective horizon. The two-month comparison is secondary information within
Total Need. Master table and recommendation table retain separate preferences.
Bulk controls can open a current-page material picker without table selection;
the existing selected-row controls remain available. Hide/Show RM follows Legacy:
it updates visibility only for existing Work Orders in the selected month/year.
Materials without a Work Order remain visible and are excluded from the Hide
picker. No implicit Work Order or global material hiding is introduced.

Master RM uses the original engine table renderer with engine monthly
forecasts without Total Need, recommendation, work order, Net Stock or Open PO
columns. These columns and associated planning actions belong to grouped pages.
Master CSV/PDF filters stale preferences to the same supported columns. Its PDF prints engine monthly
forecasts and Need Purchase semantics; grouped PDFs print effective planning
needs. All four reports reuse Forecast FG document framing with category titles,
compact month headers and preparer signatures. Filter/selection scope is retained
across all fetched report rows. Numeric PDF values use whole-number rounding
with dot thousands separators; calculation precision remains unchanged.
PDF rendering changes do not alter API contracts.
MOQ/LT remain read-only; Tester/Discontinue, ranking, unit/special-paper conversion
and unsupported material links are not introduced by this frontend refinement.

## Recommendation review corrections (2026-10-06)

Planning list, detail, report and both CSV modes read source, stock, overrides and
all pages from a bounded RepeatableRead snapshot. FG-active monthly `need_buy`
is recalculated from cumulative effective FG needs and effective net stock; the
independent RM engine retains its monthly source; its shortage flags now also
reserve Total Safety Stock, as described below. No endpoint or request changes.


- Table-mode `GET /export` maps Recipe Safety Stock to `planning.safety_stock` (the base reserve)
  and Stock + Open PO to `available_stock`, matching the table/PDF quantities.
- Open PO CSV columns include deduplicated historical buckets across all
  exported rows followed by `po_months` months from `start_month`/`start_year`.
  Empty rows still produce horizon headers; future buckets outside the selected
  horizon are excluded. FE and BE use the same shared period helper.
- In FG-active mode, `sortBy=need_produce` uses the effective anchor override
  when present (including zero), otherwise FG/BOM source, before pagination.
- Planning override quantity accepts valid large two-decimal numeric JSON
  values without multiplication-rounding errors. Negative/nonfinite values,
  extra decimal precision and quantities above the safe numeric bound remain
  invalid (400). No endpoint, permission or response-shape changes.

- **Base path:** `/api/app/forecast/rm`
- **Source folder:** `apps/api/src/modules/application/forecast/rm/`
- **Tests path:** `apps/api/src/test/forecast/rm/`
- **Prisma model:** `RMForecast`, `RMSafetyStock`, `RMNeedOverride`, `RMWorkOrder`, `RawMaterial`, `RMStock`, `PurchaseOrder`, `PurchaseOrderItem`, `POWorkOrderAllocation`, `PurchaseReceipt`, `PurchaseReceiptItem`
- **Description:** Forecast RM owns RM forecast list/detail/run/adjust flows, the Work Order list endpoint used by Purchase PO allocation, and server-owned Open PO integration fields on Forecast RM responses.

## Scope & Features

| Feature                          | Endpoint                               | Permission           | Success |
| -------------------------------- | -------------------------------------- | -------------------- | ------- |
| Forecast RM list                 | `GET /forecast/rm`                     | `forecast:rm:read`   | 200     |
| Forecast RM detail               | `GET /forecast/rm/:rm_slug`            | `forecast:rm:read`   | 200     |
| Work Order picker list           | `GET /forecast/rm/workorders`          | `forecast:rm:read`   | 200     |
| RM forecast run / adjust / reset | Existing Forecast RM mutation routes   | `forecast:rm:adjust` | 200/202 |
| Finalize RM period               | `PATCH /forecast/rm/finalize`          | `forecast:rm:finalize` | 200   |
| Unfinalize (reopen) RM period    | `PATCH /forecast/rm/unfinalize`        | `forecast:rm:unfinalize` | 200 |
| Purchase Open PO drill-down      | `GET /purchase/po/open/by-rm/:rm_slug` | `purchase:po:read`   | 200     |

**Out of scope:** Purchase PO persistence, PO receipt/reversal persistence, RFQ/AP/payment, import/export, Purchase matrix. Purchase owns the Open-by-RM drill-down endpoint; Forecast owns how its aggregate affects Forecast RM formulas.

## Architecture & Flow

```mermaid
flowchart LR
    RMF[Forecast RM list/detail] --> WOL[GET /forecast/rm/workorders]
    WOL -->|OPEN / RESERVED / COVERED| POP[Purchase PO Work Order picker]
    PO[Purchase PO + receipts] -->|one batched page aggregate| AGG[Open PO quantity by RM]
    AGG --> MAP[Pure Forecast RM mapper]
    MAP --> RESP[open_po_quantity + available_stock + recommendation_quantity]
    RESP --> DRILL[Purchase-owned Open PO drill-down when purchase:po:read]
```

- `GET /forecast/rm/workorders` is Forecast-owned. It returns Work Orders with coverage semantics for Purchase allocation UI.
- Forecast read helpers fetch one page-wide Purchase Open PO aggregate for list responses and one aggregate for detail, then pass numbers into pure mapper utilities. No Prisma call is allowed inside an RM row loop.
- `open_po_quantity`, `available_stock`, and `recommendation_quantity` are server-owned. FE renders them; it does not recalculate recommendation formulas.
- The list and detail row carry an optional `uom` (RM unit name, for example `KG`); null when the RM has no unit.

## DTO / Schema (SSOT)

Wire contracts live in `@erp/shared/forecast/rm/rm-forecast.schema.ts` and are re-exported by the API schema layer.

Key Plan 3 symbols:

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
```

`ResponseForecastRmSchema` includes Plan 3 fields: `net_stock`, `open_po_quantity`, `available_stock`, `recommendation_quantity`, `work_order_status`, and `work_order_quantity`.

### Work Order review from Recommendation (2026-10-23)

`planning.purchase_category` (`FRAGRANCE` | `IMPORT` | `LOCAL` | `null`) is the bucket of the
single preferred, non-deleted supplier. It ignores the `TESTER` group and the category fallback
of `planning.group`. It is `null` when the RM has no valid preferred supplier.

The Recommendation table uses it to call the Purchase candidate endpoints:
`POST /purchase/po/candidates/<category>/:rm_slug/work-order/approve` and
`PUT|DELETE /purchase/po/candidates/<category>/:rm_slug/correction`. The permissions stay
`purchase:po:<category>:candidate-approve` and `purchase:po:<category>:candidate-correction`.
No Forecast endpoint or permission was added. The Purchase Draft panel keeps the same actions.

Status WO per row: `Belum ada` (no Work Order, no correction quantity), `Pending` (DRAFT, no
correction quantity), `Koreksi` (a correction quantity and no APPROVED Work Order, red row strip),
`Approved` (green row strip).

A correction no longer needs a Work Order (2026-10-23): `PUT|DELETE .../correction` accept a period
without a Work Order or with a DRAFT one, and answer 400 once it is APPROVED. A Work Order created
later keeps the correction of its period. Without a Work Order the Review dialog shows only the
correction step, gated by `purchase:po:<category>:candidate-correction`.

`GET /forecast/rm` accepts `work_order_review` = `EMPTY` | `PENDING` | `CORRECTION` | `APPROVED`
(the Status WO states above, anchor period). The filter runs in SQL before paging, so CSV and print
follow it. The Recommendation filter panel shows it as "Status WO".
Plan: `docs/plans/2026-10-23-recommendation-approval.md`.

## Routing

| Method + Path                          | Permission         | Status | Notes                                                                             |
| -------------------------------------- | ------------------ | ------ | --------------------------------------------------------------------------------- |
| `GET /forecast/rm/workorders`          | `forecast:rm:read` | 200    | Query: `status`, `coverage`, `rm_slug`, `page`, `take`, `month`, `year`, `search` |
| `GET /forecast/rm`                     | `forecast:rm:read` | 200    | Includes server-owned Open PO aggregate per RM row                                |
| `GET /forecast/rm/:rm_slug`            | `forecast:rm:read` | 200    | Includes server-owned Open PO aggregate for one RM                                |
| `GET /purchase/po/open/by-rm/:rm_slug` | `purchase:po:read` | 200    | Purchase-owned drill-down, linked from Forecast UI                                |
| `GET /forecast/rm/settings`            | `forecast:rm:read` | 200    | Shared horizon settings, one row per planning group (missing rows created with defaults 4 / 3) |
| `PUT /forecast/rm/settings/:group`     | `forecast:rm:horizon-settings` | 200 | Body `{ need_horizon, open_po_months }` (int 1–12 each); 400 unknown group / out of range; 409 on a primary-key race; activity-logged |

Static `/workorders`, `/run` and `/settings` are registered before `/:rm_slug`.

### Recommendation horizon settings (2026-10-12)

`rm_recommendation_settings` (`group` = `RmPlanningGroup` enum PK, `need_horizon`,
`open_po_months`, `updated_by`, `updated_at`) stores the Recommendation page's
"Horizon kebutuhan" / "Horizon Open PO" per group so every viewer sees the same
periods. Contract: `@erp/shared/forecast/rm/recommendation-settings.schema`
(`Param` / `Request` / `Response` pairs). Module:
`forecast/rm/recommendation-settings/` (schema re-export, service, controller,
route) mounted at `/settings`. `applyRecommendationSettings` in
`internal/rm-recommendation-settings.shared.ts` overrides the request's
`horizon` / `po_months` with the stored values whenever `group` is set — applied
in `get` (list), `exportCsv`, `planningReport` (bulk-material scope) and
`reportRows` (print / CSV). Master RM and Others (no group) keep the request
values. Migration `20261012160000_rm_recommendation_settings` seeds the three
rows and appends `forecast:rm:horizon-settings` to positions holding
`forecast:rm:adjust`.

## Database / Index

See `apps/api/docs/DATABASE.md` Purchase Order section for Purchase tables and relation/index notes. Forecast Work Order relies on `RMWorkOrder @@unique([rm_id, month, year])`, `@@index([year, month])`, and `POWorkOrderAllocation` indexes on `work_order_id` and `po_item_id`.

## Error Catalog

| HTTP | Trigger                                                                                |
| ---- | -------------------------------------------------------------------------------------- |
| 400  | Invalid Work Order query / invalid RM param                                            |
| 403  | Missing `forecast:rm:read`, `forecast:rm:adjust`, or `purchase:po:read` for drill-down |
| 404  | RM not found/inactive or Forecast period not run for detail                            |
| 409  | `Periode M/YYYY sudah di-finalize, reopen dulu`: need override on a finalized RM period, or on a member whose anchor period is finalized; Work Order save, approve (also from Purchase candidates, code `RM_PERIOD_FINALIZED`), or reset on a finalized RM period |
| 422  | Forecast adjustment/reset domain rule failure                                          |

## Testing

```bash
rtk bun test --cwd apps/api src/test/forecast/rm/rm-forecast.mapper.test.ts src/test/forecast/rm/rm-forecast.read.shared.test.ts src/test/forecast/rm/rm-forecast.routes.test.ts
```

Coverage must prove one batched Open PO aggregate for list/detail and shared-schema parsing for non-zero Open PO responses.

## Add-feature Checklist

- Keep schema in `@erp/shared`; API re-export only.
- Keep Forecast and Purchase ownership separate: Forecast computes aggregate effects; Purchase owns drill-down source lines.
- Do not call Prisma inside RM/member/page loops.
- Update docs and Postman for any route/field change.
- Run focused tests plus `rtk bun run --cwd apps/api typecheck`.

## Cross-references

- Purchase PO: `../../purchase/po/README.md`
- Purchase frontend contract: `../../purchase/po/frontend-integration.md`
- Forecast frontend contract: `frontend-integration.md`
- Global docs: `apps/api/docs/CONVENTIONS.md`, `apps/api/docs/AUTH.md`, `apps/api/docs/ERROR_HANDLING.md`, `apps/api/docs/DATABASE.md`

## Unfinalize (reopen) RM period

`PATCH /forecast/rm/unfinalize` with `{ month, year }` locks the period's
FINALIZED `rm_forecasts` rows (`FOR UPDATE`, ordered by `rm_id`) and returns them
to `ADJUSTED` when `adjusted_at` is set, otherwise `DRAFT`, so manual edits,
planning overrides and re-runs are accepted again. Response `{ count }`.
Requires the dedicated `forecast:rm:unfinalize` permission (not implied by
`forecast:rm:finalize`); no automatic grant. Activity log `UPDATE`
"Forecast RM Unfinalize:".


## Outlet reserve and Total Safety Stock (2026-10-09)

Regular RM list/detail, Forecast RM and grouped Recommendations expose:

- `safety_stock_outlet`: M−1 Outlet Sales reserve at fixed 80%, converted through
  eligible FG recipes into RM units. Size-flag and per-line flooring follow the
  same Recipes BOM helpers.
- `total_safety_stock`: base reserve from the current planning source plus the
  converted Outlet reserve. `planning.safety_stock` remains the base;
  `planning.safety_stock_outlet` and `planning.total_safety_stock` show both parts.
- `effective_safety_stock`: compatibility alias of the combined Total SS.

Net Stock = physical stock − Total SS. Available Stock = Net Stock + Open PO.
Recommendation = max(0, effective horizon need + Total SS − stock − Open PO).
The reserve is added once, not once per forecast month. Total Demand and shortage
flags use the combined reserve. Monthly FG_BOM allocation, RM_ENGINE source,
override-zero semantics, horizon, Open PO and Work Order rules are preserved.
The engine's stored SS remains available in `safety_stock_summary`; presentation
and reports use `planning.safety_stock` for the base of the combined calculation.

Reports accept `safety_stock_outlet` and `total_safety_stock` column IDs. Values
are server-projected in RM units. JSON Outlet totals are captured once for each
regular RM list/report, then reused across result chunks. No persisted snapshots
or migrations are introduced; finalized reads remain live. RM Others retains
its independent existing calculation and is outside this regular-RM extension.

## Forecast buffer on reads (2026-11-04)

While FG Forecast is inactive, every RM in `RM_ENGINE` mode (Others RM included, anchor group RM
excluded) reads its monthly final forecast with the active forecast buffer added:
`round(final + base × percentage ÷ 100)`. Total Need, the Recommendation, `need_produce`, the
`need_produce` sort, the reports, and the CSV follow. A FINALIZED month uses
`rm_forecasts.buffer_percentage_snapshot`, which finalize copies from the active buffer and
unfinalize clears. The engine run and the stored `final_forecast` do not change. New response
fields: row `forecast_buffer`, month `buffer_percentage` and `buffer_quantity`. Design and rules:
`docs/modules/forecast/buffer/apply.md`; plan `docs/plans/2026-11-04-forecast-buffer-apply.md`.
