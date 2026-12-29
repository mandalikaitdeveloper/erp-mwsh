# Forecast

Status: implemented (legacy docs), with new features designed here
Owner modules: backend `apps/api/src/modules/application/forecast/`, contract `packages/shared/src/forecast/`, frontend `apps/web/src/features/forecast/`

The forecast module existed before this flow. Its legacy docs stay in
`apps/api/docs/application/forecast/` and `docs/superpowers/specs/`. New features of the module
write one subfolder here (`module-documentation` → split rule).

| Feature | Status | Docs |
|---|---|---|
| FG and RM forecast runs, settings, recipes, percentages, Recommendation | implemented | legacy: `apps/api/docs/application/forecast/` |
| Forecast Model label on FG and RM lists and PDFs | implemented on the feature branch | [Model label](model-label/README.md) |
| Issuance mode: RM Issuance and RM usage follow FG Forecast (inactive: every RM, RM Issuance + BOM; active: RM Issuance off, FG + BOM only) | implemented on the feature branch | [Issuance mode](issuance-mode/README.md) |
| Forecast method scope: Toko and Gudang per M1 method, no safety for FG Others, Settings inputs per method, the Model label for every Model calculation | implemented on the feature branch | [Method scope](method-scope/README.md) |
| Anchor groups (Kertas Tester and Kertas Absorb) | implemented | [`anchor-group/`](anchor-group/README.md) |
| Work Order approval and correction in Recommendation | implemented | legacy: `apps/api/docs/application/forecast/rm/README.md` → Work Order review from Recommendation; plan [`2026-10-23-recommendation-approval`](../../plans/2026-10-23-recommendation-approval.md) |
| RM forecast buffer: named buffers, one active (CRUD) | implemented ([plan](../../plans/2026-11-03-forecast-buffer.md)) | [`buffer/`](buffer/README.md) |
| RM forecast buffer applied to the RM forecast M1–Mn while FG Forecast is inactive | implemented ([plan](../../plans/2026-11-04-forecast-buffer-apply.md)) | [`buffer/apply.md`](buffer/apply.md) |
| FAVOURITE FG counted like ACTIVE in BOM and RM planning | implemented ([plan](../../plans/2026-11-05-favourite-rm-planning.md)) | legacy: `apps/api/docs/application/forecast/recipe/README.md` |
| Prodev integration: Prodev reservation in the General Recommendation, Work Order source, settings hide Prodev groups, seed history after finish | implemented ([plan](../../plans/2026-11-05-prodev-new-launching.md)) | [`../prodev/`](../prodev/README.md) (BR8–BR14) |
| Work Order PO gap marker on the Open PO cell of the General Recommendation | implemented ([plan](../../plans/2026-11-06-po-wo-qty-gap.md)) | this README → Decisions |
| FG safety stock: Safety Stock Gudang, Toko and Gudang in Forecast M1, RM safety per FG Forecast mode, Sales History display filter and MoM, shared Forecast FG horizon | implemented (2026-11-10, inline build without a plan) | [`fg-safety-stock/`](fg-safety-stock/README.md) |
| RM safety for Model FG: the safety part of a Model Forecast M1 moves to the RM Safety Stock line of the BOM projection; Forecast FG does not change | implemented ([plan](../../plans/2026-11-30-rm-model-safety.md)) | [`rm-model-safety/`](rm-model-safety/README.md) |
| Forecast Discontinue: anchor per Discontinue FG and month, loss check, material view, Discontinue Work Order as the third Work Order source, material CSV | implemented ([plan](../../plans/2026-11-11-forecast-discontinue.md)) | this README → Decisions; the plan holds the design note, BR1–BR12, and the API contract |
| Paired FG stock in RM planning: a per-FG setting counts the paired FG stock as stock of the paired RM in the Recommendation | history: removed in item S12b ([plan](../../plans/2026-12-18-item-s12b-removal.md)); was implemented ([plan](../../plans/2026-11-12-rm-paired-fg-stock.md)) | [`paired-fg-stock/`](paired-fg-stock/README.md) (history) |
| RM category filter: `category_slugs` on every Forecast RM list, report, and planning query; a "Kategori RM" multi-select on `/forecast/rm` | implemented ([plan](../../plans/2026-11-13-wo-bulk-approve-selection.md)) | [`rm-category-filter/`](rm-category-filter/README.md) |
| RM notes per month: one "Catatan" per RM and month on Master RM, the Recommendation groups, and the Discontinue material view, with a revision history | implemented ([plan](../../plans/2026-11-11-rm-notes.md)) | [`rm-notes/`](rm-notes/README.md) |
| Sales Analytics: FG issuance per month with MoM, tabs Semua FG and Hampers (legacy port) | implemented ([plan](../../plans/2026-11-16-forecast-sales-analytics.md)) | [`sales-analytics/`](sales-analytics/README.md) |
| Signatures: sign-off per Recommendation unit (RM group, Prodev Projection, Discontinue month) with the stored signature, approver signature snapshot on each WO, signature blocks on screen and print (also Prodev and candidates) | implemented ([plan](../../plans/2026-11-23-wo-recommendation-signature.md)) | [`wo-signature/`](wo-signature/README.md) |
| Model switch margin: the Forecast RM run with Auto keeps the previous model unless the margin or the threshold says otherwise (FG Forecast inactive), 6-month MAPE window, model history per RM | implemented on the feature branch ([plan](../../plans/2026-11-30-forecast-model-switch-margin.md)) | [`model-switch-margin/`](model-switch-margin/README.md) |
| PERCENTAGE settings per scope: Top 6 and Lainnya each get % Safety Gudang, a sales window, and application months of Toko and Gudang; regrouped settings card | implemented ([plan](../../plans/2026-12-05-forecast-percentage-settings.md)) | [`percentage-settings/`](percentage-settings/README.md) |
| Item slice S8: Forecast FG on FG items in place (`item_id` on the forecast tables, old FG rows kept), Forecast step on the FG item, integration `forecast-groups` from items, old recipe screens removed | implemented on the feature branch ([plan](../../plans/2026-12-08-item-s8-forecast-fg.md)) | [`fg-items/`](fg-items/README.md); ADR 0029 |
| Item slice S3b: RM Recommendation on items in place (`item_id` on the RM planning tables, old RM rows kept), BOM projection on the item recipe with unit conversion, live item stock, Kertas Tester by SKU prefix, anchor group removed; S3b-1 FG mode, S3b-2 RM_ENGINE mode | S3b-1 implemented on the feature branch ([plan](../../plans/2026-12-09-item-s3b1-rm-recommendation.md)); S3b-2 planned | [`rm-items/`](rm-items/README.md); ADR 0029 |
| Estimasi Pembelian: estimated purchase value per RM Recommendation unit at the main supplier price, new read key, move of open legacy units to the new flow at release, take-down of the old candidates page and its six keys | implemented on the feature branch ([plan](../../plans/2026-12-29-ppic-purchase-estimate.md)) | [`purchase-estimate/`](purchase-estimate/README.md) |

## Decisions

- RM run period range (2026-11-14, SOP review): `POST /forecast/rm/run` refuses a run whose last
  period passes year 2100, with 422 `FORECAST_PERIOD_RANGE_ERROR`, like the FG run. The RM run also
  asserts the range, and `rm_forecasts` has `rm_forecasts_month_check` and `rm_forecasts_year_check`
  (migration `20261114102523_rm_forecast_period_check`). Plan:
  [`2026-11-14-sop-review-findings`](../../plans/2026-11-14-sop-review-findings.md).
- FG eligibility (user, 2026-11-05): Forecast FG, BOM, and RM planning count `ACTIVE` and
  `FAVOURITE` FG (`FORECAST_ELIGIBLE_FG_STATUSES`). `NEW_LAUNCHING` FG stay outside Forecast and RM
  planning until the Prodev module plans them with their own forecast. Purchasing keeps one PO
  flow for both. Prodev: [`../prodev/`](../prodev/README.md) (implemented).
- FG Grouping alerts (user, 2026-12-08): the FG Grouping screen hides all group alerts. It hides
  the diagnostics panel, the warning count in the group list, and the "Tidak eligible" label. The
  API still returns `diagnostics` and `warning_count`. Plan:
  [`2026-12-08-forecast-group-alerts`](../../plans/2026-12-08-forecast-group-alerts.md).
- FG Grouping member percentages (user, 2026-12-08): ACUAN, EDAR, and Safety of a group member
  accept 0–999.99 (`FORECAST_MEMBER_PERCENTAGE_MAX`). This is the `Decimal(5,2)` column limit and
  the limit of the Forecast Others % Safety, which writes the same column.
- Work Order PO gap (user, 2026-11-06): the General Recommendation marks the Open PO cell of month M with
  "≠ WO" when the PO quantity of the General Work Order of month M differs from the Work Order quantity.
  The tooltip and the cell label read "PO <po> · WO <wo> · selisih <po − wo>".
  - Work Order: `APPROVED`, `prodev_projection_id IS NULL`, month inside the Open PO window.
  - PO quantity: Σ (`allocated_qty` − `cancelled_qty`) of the allocations whose PO status is `ORDERED`,
    `PARTIALLY_RECEIVED`, or `RECEIVED`. `DRAFT`, `PENDING_APPROVAL`, and `CANCELLED` do not count.
  - No marker when the PO quantity is 0: "no PO yet" already shows as "Perlu beli" and as a PO candidate.
    **Change by PU2** ([draft-flexibility BR25–BR27](../purchase/draft-flexibility/README.md), user 2026-12-29): a General
    WO of a month before the current business month whose ordered PO quantity is below its quantity (0 included) gets a
    separate chip "WO belum dibelikan" in the Open PO column of the RM row, before the month entries; the chip belongs to
    no month. Its tooltip lists per month the WO quantity, the
    PO quantity, and "Selisih". The "≠ WO" marker above does not change. Status: implemented
    (`docs/plans/2026-12-29-purchase-draft-flexibility.md`).
  - The Work Order of month M is ordered by the POs of month M. The code does not enforce it; a PO of another
    month still counts for the Work Order month.
  - Contract: optional `work_order_po_gaps` on `ResponseForecastRmSchema` (sparse, max 36). CSV and print
    reports do not include it.
- FG safety stock (user, 2026-11-10; implemented): Safety Stock Toko and Safety Stock Gudang go into
  Forecast M1 before the stock allocation, live on read. The RM safety follows the FG Forecast mode.
  RM screens show one Safety Stock column. The Sales History has a per-browser display filter that
  reports follow. The Forecast FG horizon is one shared value with the key
  `forecast:horizon-settings`. Rules: [`fg-safety-stock/`](fg-safety-stock/README.md).
- Forecast Discontinue (user, 2026-11-11; implemented): sub-module `forecast/discontinue` next to `forecast/rm`
  (backend `apps/api/src/modules/application/forecast/discontinue/`, contract `packages/shared/src/forecast/discontinue/`,
  web `apps/web/src/features/forecast/discontinue/`, route `/forecast/discontinue`, API `/api/app/forecast/discontinue`).
  It ports the legacy "Discontinue Recommendation" (erp-v0.1.1). Rules: the plan, BR1–BR12 and notes N1–N10.
  - Work Order source: `rm_work_orders.source` `GENERAL | PRODEV | DISCONTINUE` (D1). A CHECK ties `PRODEV` to
    `prodev_projection_id`. One Work Order per RM and month and source; Prodev also per Projection. Every General
    reader and writer selects `source = 'GENERAL'` through `forecast/rm/internal/rm-work-order-source.shared.ts`
    (purchase reads the `source` column). A Discontinue Work Order never shows as General (BR10).
  - Anchor: `discontinue_anchors` per FG and month (D2). The PIC picks one counted recipe RM and its quantity:
    > 0, ≤ 999,999,999, at most 6 decimals (BR4, N10; CHECK `discontinue_anchors_quantity_check`). Reset is a hard
    delete. Anchor save and reset have no period guard; the period lock snapshot is the next release.
  - Effective recipe quantity (BR2): quantity × FG size when `use_size_calc` × `stock_per_anchor_unit` when the RM is
    the `ANCHOR` item of an anchor group. Known gap (N7): the General Recommendation does not convert that line for a
    non-member FG, so a KA quantity can differ in unit between the two views.
  - Equivalent FG = anchor quantity ÷ effective quantity of the anchor RM; need per RM = equivalent FG × its
    effective quantity, rounded to 8 decimals at the end only (BR5).
  - Loss check per FG and RM (BR6): stock, Open PO, need, need to buy, remaining, remaining value, purchase value.
    Values are in IDR with the latest valid exchange-rate snapshot; a missing preferred price or rate gives null and
    counts in `missing_prices` (BR7).
  - Material view (BR8): Σ need per RM; recommendation = max(0, total need − stock − Open PO), 2 decimals. Paged (D5).
  - Page size (user, 2026-11-11): the FG list and the Material view take `take` 1–500, default 20, the same cap
    as the inventory FG list ([plan](../../plans/2026-11-11-discontinue-page-size.md)). The forecast-discontinue plan
    said ≤ 100.
  - Discontinue Work Order save (BR9): one month at a time with an `idempotency_key`; DRAFT create, update, or delete
    at 0; an `APPROVED` or PO-allocated Work Order never changes; a finalized RM period refuses its row. A month-scoped
    advisory lock orders it with anchor writes (N3). Approval and PO Candidate follow the General rules; the PO
    Candidate labels the bucket "Discontinue" and offers no correction (BR11).
  - Stock and Open PO are one shared pool (D3, as in legacy). The General Recommendation code does not change, so a PO
    of a Discontinue Work Order also counts as Open PO there (N6). A reservation is a follow-up.
  - Permissions (D4): read `forecast:rm:read`; anchor save and reset `forecast:rm:adjust`; Work Order save
    `forecast:rm:workorder-write`; approval the existing PO Candidate keys. No new key.
  - Follow-ups (accepted low risks, be security review): a testable rate limiter for the CSV route (S15); a trigram
    index for the FG search (S22); a narrower RM lock in the Work Order save (D14). The Discontinue period lock snapshot
    and a Discontinue reservation in the General Recommendation are the next release.
