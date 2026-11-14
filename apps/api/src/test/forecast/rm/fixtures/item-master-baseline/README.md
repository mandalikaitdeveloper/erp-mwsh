# Item master baseline: RM Recommendation

Task T0 of `docs/plans/2026-11-15-item-master.md` (IM-RMF-C03). These files record the RM
Recommendation rows before the item master change. T13 compares the new rows with them, and lists
every difference with its rule in the ledger (IM-RMF-W05).

- Base commit: `56cf3460c` (schema and code before T1).
- Database: the test slot `flamboyan_item_master_be_test`, migrated by the orchestrator (O3) to the base commit schema.
- Capture date: 2026-11-15.

## Files

| File | Read | Parameters |
|---|---|---|
| `rm-recommendation.json` | `GET /api/app/forecast/rm` (`rm-forecast.service.ts` → `get`) | `start_month=10`, `start_year=2026`, `month=10`, `year=2026`, `horizon=4`, `sortBy=code`, `sortOrder=asc`, `visibility=ALL`, `take=500`, every page |
| `rm-recommendation-others.json` | same | the same, with `is_others=true` (the Others list) |

Each file holds `total` and every row in `items`, as wire JSON with keys sorted at every depth.

## Fixture dataset

The rows come from the seed of the Integration API baseline. The full table is in
`../../../../integration/fixtures/item-master-baseline/README.md`. The parts that the RM rows read:

| Rows | Values |
|---|---|
| Mode | `forecast_settings.fg_forecast_active = true` (FG_BOM source for recipe RMs) |
| Recipes | `IMB-FG-01`: `IMB-RM-01` × 2, `IMB-RM-02` × 1. `IMB-FG-02`: `IMB-RM-01` × 0.5. `IMB-FG-P`: `IMB-RM-P` × 1 |
| FG forecasts (2026-10 … 2027-01) | FG-01: 100, 120, 90, 80. FG-02: 40, 40, 50, 60. FG-P: 10, 12, 14, 16. Status DRAFT, model PERCENTAGE. Forecast param z 1.65, lead time 30, safety 10 %. FG safety stock 2026-10 = 9 |
| Warehouse stock (2026-10) | FG-01 150 and FG-P 6 at `IMB-WH-FG`. RM-01 30, RM-02 500, RM-P 3, RM-O 12.5 at `IMB-WH-RM` |
| Paired FG stock | `IMB-FG-P` counts its FG stock for its paired RM `IMB-RM-P` (current stock 3 + 6 = 9) |
| Issuance | FG-01 2026-07 60, 08 90, 09 120. Others RM-O 2026-08 7.5, 09 11. Channel `IMB-CH` |
| Open PO | `imb-po-01` (RM-01 100; RM-02 50 − 10 cancelled), `imb-po-02` (RM-P 20). Draft `imb-po-03` and received `imb-po-04` do not count |
| Suppliers | `IMB-SUP-L` preferred for RM-01 and RM-02; `IMB-SUP-F` (fragrance) preferred for RM-P |

## Regenerate

Use the steps in `../../../../integration/fixtures/item-master-baseline/README.md` → Regenerate.
Copy `<out dir>/forecast-rm/*.json` to this folder. Use `--period 2026-10` (the default).
