> History note (S12b, 2026-12-18): this file uses terms of the old FG and RM masters ("Daftar Produk", "Daftar RM", RM barcode, FG code, paired RM). S12 removes those masters. Read each hit of these terms as history. Items replace them (`docs/modules/item/`).

# RM Recommendation on items — Flows

Status: S3b-1 implemented on `feature/item-s3b-rm-recommendation` ([plan S3b-1](../../../plans/2026-12-09-item-s3b1-rm-recommendation.md), PR #856); S3b-2 implemented on `feature/item-s3b2-rm-engine` ([plan S3b-2](../../../plans/2026-12-10-item-s3b2-rm-engine.md)). The forecast states (DRAFT, ADJUSTED, FINALIZED), the sign-off stages (DRAFT, DIAJUKAN, DIRILIS), the
Work Order statuses (DRAFT, APPROVED), the RM run queue and its lock, and the recommendation formula
(`calculatePlanning`, `rm-planning.utils.ts:21`) do not change (BR20). Only the planned items, their need source,
their stock, and their keys change.

## Read, FG mode (GET `/api/app/forecast/rm`, S3b-1)

```mermaid
sequenceDiagram
    actor P as Planner
    participant W as apps/web
    participant A as apps/api
    participant D as Postgres
    P->>W: open Master RM or a group tab (month, group?)
    W->>A: GET /forecast/rm?group&month&year
    A->>A: requirePerm forecast:rm:read, validate
    A->>D: scope: planned items (BR1), not FO-ALK (BR17), group per BR10/BR11
    A->>D: item FG forecast rows (forecasts.item_id) of ACTIVE FG items, FG safety rows
    A->>D: item recipes + lines (unit_id) + component unit conversions
    A->>A: BOM projection: FG stock allocation, × line converted to the component unit (BR4, BR7)
    A->>A: flagged FG items: + own gross forecast and own safety line (BR5, BR6)
    A->>D: live GOOD balance + HOLD in a QC Warehouse, per item over live Warehouses (BR8)
    A->>D: item overrides, visibility, notes, corrections, Work Orders (item_id IS NOT NULL)
    A->>A: calculatePlanning(need, overrides, horizon, safety, stock, covering = 0) (BR9)
    A-->>W: 200 rows (item_id, sku, name, item_type, …)
```

| Step | Old (RM) | New (item) | Rule |
|---|---|---|---|
| Planned set | `raw_materials` not deleted, paired RM included (`rm-planning.scope.shared.ts:216`) | `items` RM not in Trash + FG with `plan_purchase`, not in Trash, with a need source in FG mode | BR1 |
| FG forecast | `forecasts` with `item_id: null` (`recipe-bom.shared.ts:133-139`) | `forecasts` with `item_id` of ACTIVE FG items (S8) | BR4 |
| FG safety | `fg_safety_stocks` `item_id: null` (`:150-151`) | item rows; same Model and Percentage rules (rm-model-safety BR2–BR6) | BR6 |
| FG opening stock for the allocation | `loadOpeningFgStock` (`fg_stocks`) | live GOOD FG item balance over live Warehouses (S8 `loadLiveItemStock`) | BR4, BR8 |
| Recipe | `fg_recipe_items` (`quantity`, `use_size_calc`) | `production_recipe_lines` (`quantity`, `unit_id`, `use_size_calc`) of live recipes | BR4 |
| Unit | none (hidden decimals) | `quantityInItemUnit` (`packages/shared/src/lib/unit-ratio.ts:145`) through the component conversion; one shared helper, the recipe report copy (`recipe-report.shared.ts:119`) moves to it | BR7, ID6 |
| Flagged FG | paired RM through the 1:1 recipe line | own gross item FG forecast + own safety line | BR5, BR6, ID5 |
| Stock | GOOD `rm_stocks` month row outside QC; "Di QC"; PS1 paired FG stock | live GOOD balance over STANDARD, QC_INCOMING, IN_TRANSIT, plus HOLD in a QC Warehouse (QC back-merge BR16); one value | BR8, ID4 |
| Open PO, Prodev supply | `purchase_order_items.rm_id`; `prodevSupplySql` | 0 (not read) | BR9 |
| Group | preferred `supplier_materials`; TESTER = anchor membership | preferred `item_suppliers`; category `fragrance-oil`; TESTER = SKU prefix (BR11) | BR10, BR11 |
| Anchor | `loadValidAnchorGroups`, `calculateGroupPlanning`, member rounding | not read; regular `calculatePlanning` for every item | BR12 |
| Map keys | `rm_id|year|month`, `fg_id|year|month` | `item_id|year|month` | BR3 |
| Sementara | `temporary_view` threads to `loadBomProjection` | same threading on the item projection | BR18 |

FG Forecast inactive (S3b-2): the list reads the item rows of the RM engine (`rm_forecasts`, usage from item issuance and the item recipe, safety = the window average, buffer per BA1–BA10); old RM rows never count (BR3, AC32).

## Run, RM_ENGINE mode (POST `/api/app/forecast/rm/run`, S3b-2)

```mermaid
sequenceDiagram
    actor P as Planner
    participant A as apps/api
    participant Q as worker (BullMQ, RM_FORECAST_RUN)
    participant D as Postgres
    P->>A: POST /forecast/rm/run (item_id?)
    A->>A: requirePerm forecast:rm:run; FG Forecast active → 409 RM_RUN_FG_FORECAST_ACTIVE (new, AC33)
    A->>Q: enqueue {request with item_id?, actor}; lock as today
    Q->>D: planned items, not Others (BR22, BR26)
    Q->>D: usage: item_issuances (RM, every channel) + FG item issuance × item recipe (BR23, BR24)
    Q->>D: parameters: item parameter row or defaults (BR25)
    Q->>D: stock: live GOOD balance + HOLD in a QC Warehouse (BR8)
    Q->>D: write rm_forecasts, rm_safety_stocks, model decisions keyed by item_id; FINALIZED unchanged (BR27)
    Q->>A: release lock in finally
```

The job payload carries `item_id` instead of the RM slug. Rollout: drain `RM_FORECAST_RUN` before deploy (README).

## Work Order save and sign-off

```mermaid
stateDiagram-v2
    [*] --> DRAFT: PUT /workorder (item_id, month, year)
    DRAFT --> APPROVED: approve (unit DIAJUKAN)
    APPROVED --> DRAFT: quantity change (wo-signature BR13)
    DRAFT --> [*]: DELETE /workorder/:item_id
    APPROVED --> PO: allocation (S4; blocked for items until then, BR15)
```

- Save: `rm-forecast.service.ts:241` writes the item row (source GENERAL) and one change row with `item_id`. The
  existing atomic version guard and the P2002 mapping stay; the conflict key is the new item partial unique (AB3).
- Unit lock: `lockUnitsOfRmPeriod` and `unitsOfWorkOrders` (`recommendation-stage.shared.ts:86-99`) resolve the
  group of an item Work Order with the item group map (BR10, BR11). Old Work Orders keep the RM map (Prodev,
  Discontinue, Purchase).
- Fingerprint (`sign-off-content.shared.ts`): RM_GROUP `readRows` reads item Work Orders (`item_id IS NOT NULL`,
  excluded SKU per BR17) and hashes `["wo", id, item_id, qty]`. PRODEV and DISCONTINUE branches keep `rm_id`
  (BR14). Content tuples stay JSON (L267).

## Readers and writers that move in S3b

Each file changes from RM keys to item keys and filters `item_id IS NOT NULL` (BR3). Source: importer grep of the
planning helpers (2026-12-09).

| File | Moves to |
|---|---|
| `forecast/rm/rm-forecast.service.ts`, `.controller.ts`, `.route.ts`, `.schema.ts` | item paths and bodies (api.md) |
| `forecast/rm/internal/rm-planning.{scope,source,read,mutation,report,snapshot,utils}.shared.ts` | item scope, item BOM source, item planning rows |
| `forecast/rm/internal/rm-forecast.{read,mapper,db,types}.shared.ts`, `rm-note.read.shared.ts`, `rm-work-order*.shared.ts`, `rm-write-eligibility.shared.ts`, `rm-recommendation-settings.shared.ts` | item rows |
| `forecast/rm/internal/rm-forecast.{run,bom,issuance,mutation,reset}.shared.ts`, `rm-usage.shared.ts`, `run/*`, `model-history/*`, `history/*` | item rows (S3b-2) |
| `forecast/rm/note/*`, `forecast/rm/sign-off/*` | item paths |
| `forecast/internal/sign-off/{sign-off-content,recommendation-stage,recommendation-gate}.shared.ts` | RM_GROUP branch on items; PRODEV and DISCONTINUE unchanged |
| `forecast/recipe/recipe-bom.shared.ts`, `lib/planning/recipe-bom.utils.ts` | new item projection beside the legacy one (below) |
| `forecast/internal/forecast.stock.shared.ts` | item stock reader for any item type (BR8); `loadLiveItemStock` loses its FG-only filter or gets a typed sibling |
| `item/shared/item-trash.shared.ts` | `has_forecast` also checks the planning history tables (data.md) |
| web `features/forecast/rm/*`, `features/forecast/settings/*` (anchor section), `rm-tmp` copy | item fields, stock column, TESTER, anchor removal |
| `forecast/rm/anchor-group/*` (API), `packages/shared/src/forecast/rm/anchor-group.schema.ts`, web anchor section | removed (BR12) |

**Legacy helpers kept for modules that have not moved (S8 pattern).** `prodev/recommendation/recommendation.service.ts`,
`prodev/work-order`, `prodev/sign-off`, `forecast/discontinue/*`, and `purchase/po/candidates/candidates.units.shared.ts`
import `loadBomProjection`, `fetchPlanningGroupMap`, `EXCLUDED_FORECAST_RM_BARCODES`, and the RM stock readers. These
stay as RM- and FG-keyed legacy exports, unchanged, until S4 and S9. The item versions live beside them. An arch test
asserts that the S3b readers above do not import the legacy exports (plan task).

## Cross-module effects

| Module | Effect in S3b | Until |
|---|---|---|
| `purchase` (Kandidat WO, PO create, allocation, approval) | sees old RM Work Orders only; item Work Orders are dropped by the `raw_materials` join (BR15) | S4 |
| `prodev` (recommendation, Work Orders, sign-off) | legacy BOM projection on old rows; its sign-off fingerprint keeps `rm_id` | S9 |
| `forecast/discontinue` | legacy readers; old notes and anchor rows | S9 |
| `item` (Trash) | permanent delete refused with planning history | – |
| `inventory/rm` (old RM master) | unchanged; its note column reads old rows | S12 |

## SOP decisions

| Choice | Decision | Rule |
|---|---|---|
| Key change on legacy tables | Same table, nullable `item_id` + `item_type`, named CHECKs, readers filter; one migration, never edited after apply; FK columns indexed | ADR 0029, D01, D02, D13 |
| Raw SQL | Item scope and stock reads stay tagged templates | D04 |
| Sort | `sortBy` enum `sku`, `need_produce` in `@erp/shared` | D05 |
| Delete strategy | History Restrict, configuration Cascade; items soft delete | D11, L514 |
| Uniqueness and races | Mirror uniques on `item_id` (D13); Work Order upsert keeps its atomic guard; P2002 → 409 | D12, D13, D14 |
| Writes in one function | Work Order save + change row, note + revision stay in `prisma.$transaction` | D03 |
| Contract | `item_id` in paths and bodies; breaking for the web only, same PR | H06 |
| Permissions | No new key; every route keeps `requirePerm`; anchor key stays until S12 | S01 |
| Activity log | Every changed write keeps `logActivity` with the SKU | S02 |
| Background job | RM run payload carries `item_id`; queue and lock unchanged | J01–J03 |
| No N+1 | Item group, stock, recipe, and conversion reads are batched per page | D09 |
