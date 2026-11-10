# Forecast

Status: implemented (legacy docs), with new features designed here
Owner modules: backend `apps/api/src/modules/application/forecast/`, contract `packages/shared/src/forecast/`, frontend `apps/web/src/features/forecast/`

The forecast module existed before this flow. Its legacy docs stay in
`apps/api/docs/application/forecast/` and `docs/superpowers/specs/`. New features of the module
write one subfolder here (`module-documentation` → split rule).

| Feature | Status | Docs |
|---|---|---|
| FG and RM forecast runs, settings, recipes, percentages, Recommendation | implemented | legacy: `apps/api/docs/application/forecast/` |
| Anchor groups (Kertas Tester and Kertas Absorb) | implemented | [`anchor-group/`](anchor-group/README.md) |
| Work Order approval and correction in Recommendation | implemented | legacy: `apps/api/docs/application/forecast/rm/README.md` → Work Order review from Recommendation; plan [`2026-10-23-recommendation-approval`](../../plans/2026-10-23-recommendation-approval.md) |
| RM forecast buffer: named buffers, one active (CRUD) | implemented ([plan](../../plans/2026-11-03-forecast-buffer.md)) | [`buffer/`](buffer/README.md) |
| RM forecast buffer applied to the RM forecast M1–Mn while FG Forecast is inactive | implemented ([plan](../../plans/2026-11-04-forecast-buffer-apply.md)) | [`buffer/apply.md`](buffer/apply.md) |
| FAVOURITE FG counted like ACTIVE in BOM and RM planning | implemented ([plan](../../plans/2026-11-05-favourite-rm-planning.md)) | legacy: `apps/api/docs/application/forecast/recipe/README.md` |
| Prodev integration: Prodev reservation in the General Recommendation, Work Order source, settings hide Prodev groups, seed history after finish | implemented ([plan](../../plans/2026-11-05-prodev-new-launching.md)) | [`../prodev/`](../prodev/README.md) (BR8–BR14) |
| Work Order PO gap marker on the Open PO cell of the General Recommendation | implemented ([plan](../../plans/2026-11-06-po-wo-qty-gap.md)) | this README → Decisions |
| FG safety stock: Safety Stock Gudang, Toko and Gudang in Forecast M1 before the stock allocation, BOM safety per FG Forecast mode, Sales History display filter and MoM | implemented (2026-11-10, inline build without a plan) | [`fg-safety-stock/`](fg-safety-stock/README.md) |

## Decisions

- FG eligibility (user, 2026-11-05): Forecast FG, BOM, and RM planning count `ACTIVE` and
  `FAVOURITE` FG (`FORECAST_ELIGIBLE_FG_STATUSES`). `NEW_LAUNCHING` FG stay outside Forecast and RM
  planning until the Prodev module plans them with their own forecast. Purchasing keeps one PO
  flow for both. Prodev: [`../prodev/`](../prodev/README.md) (implemented).
- Work Order PO gap (user, 2026-11-06): the General Recommendation marks the Open PO cell of month M with
  "≠ WO" when the PO quantity of the General Work Order of month M differs from the Work Order quantity.
  The tooltip and the cell label read "PO <po> · WO <wo> · selisih <po − wo>".
  - Work Order: `APPROVED`, `prodev_projection_id IS NULL`, month inside the Open PO window.
  - PO quantity: Σ (`allocated_qty` − `cancelled_qty`) of the allocations whose PO status is `ORDERED`,
    `PARTIALLY_RECEIVED`, or `RECEIVED`. `DRAFT`, `PENDING_APPROVAL`, and `CANCELLED` do not count.
  - No marker when the PO quantity is 0: "no PO yet" already shows as "Perlu beli" and as a PO candidate.
  - The Work Order of month M is ordered by the POs of month M. The code does not enforce it; a PO of another
    month still counts for the Work Order month.
  - Contract: optional `work_order_po_gaps` on `ResponseForecastRmSchema` (sparse, max 36). CSV and print
    reports do not include it.
- Forecast FG horizon (user, 2026-11-10; implemented): one shared horizon for every viewer in
  `forecast_settings.fg_horizon_months`, changed with `forecast:horizon-settings` through
  `PUT /api/app/forecast/settings/horizon`. Rules: [`fg-safety-stock/`](fg-safety-stock/README.md) →
  Implementation record → Shared Forecast FG horizon.
- FG safety stock (user, 2026-11-10; implemented): Safety Stock Toko and Safety Stock Gudang go into Forecast M1
  before the stock allocation. They reach RM only through Forecast M1 × BOM. The separate SS Outlet line of
  RM planning, Recipe BOM, and materials is removed. Rules: [`fg-safety-stock/`](fg-safety-stock/README.md).
- FG and RM safety stock source (user, 2026-11-10; planned): the Safety Stock column of Forecast FG shows FC
  Safety only. `fg_forecast_active` picks the BOM safety line. Active: FC Safety × BOM. Inactive: FG issuance
  mean of the Window Safety Stock months × safety percentage × BOM. The fixed 3 months leaves the code. RM
  screens and reports show one Safety Stock column. Help texts state the formula that the code runs. Rules:
  [`fg-safety-stock/`](fg-safety-stock/README.md) BR7, BR8, BR8a, BR8b, BR18, BR19.
