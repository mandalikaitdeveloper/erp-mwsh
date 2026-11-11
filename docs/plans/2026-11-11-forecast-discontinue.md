# Plan: Forecast Discontinue

Date: 2026-11-11 · Branch: `feature/forecast-discontinue` (flow §2.0) · Tier: Full, short form (user decision: a plan with a design note; no full module docs set) · Status: approved 2026-11-11 (user), mode 1; PLAN review r6 APPROVED at `eab278ca`
Modules: [forecast](../modules/forecast/README.md) → new sub-module `forecast/discontinue`

## Change brief

FG with status `DISCONTINUE` are outside the FG Forecast and the General Recommendation
(`FORECAST_ELIGIBLE_FG_STATUSES`). Their leftover RM must still be used up or written off. This
plan ports the core of the legacy "Discontinue Recommendation" (erp-v0.1.1
`api/src/module/application/recomendation-v2/discontinue/`, 8 files) into a new sub-module
`forecast/discontinue`. It sits next to `forecast/rm`, not inside it (user, 2026-11-11):

1. **Anchor** per Discontinue FG and month: the PIC picks one RM of the FG recipe (anchor RM) and
   the quantity of that RM to use up. Equivalent FG = anchor quantity ÷ effective recipe quantity
   of the anchor RM. The need of every recipe RM = equivalent FG × its effective recipe quantity.
2. **Loss check** per FG, per RM: stock, Open PO, need, need to buy, remaining stock after the
   need, remaining value, purchase value.
3. **Material view**: the needs of all Discontinue FG summed per RM. Recommendation =
   max(0, total need − stock − Open PO). The PIC saves it as **Discontinue Work Orders** (DRAFT).
4. **Discontinue Work Order** = a third Work Order source next to General and Prodev. It uses the same
   approval and PO Candidate flow. The PO Candidate shows the source label "Discontinue".
5. **CSV export** of the material view.

Non-goals: a period lock snapshot of the Discontinue views (next release); Discontinue production
capacity; any change to the General Recommendation numbers; a reservation of stock or Open PO for
Discontinue (see Design note → D3); full module docs (`data.md`, `flow.md`, `api.md`, `ui.md`).

### Design note

**Codebase findings** (`docs/conventions/discovery.md` §5):

- Exists: `RMWorkOrder` (`apps/api/prisma/schema.prisma:878`). The column `prodev_projection_id`
  is the only source marker: null = General, set = Prodev. It has the partial uniques
  `rm_work_orders_general_period_key` and `rm_work_orders_prodev_period_key` (`:905-906`).
- Risk: every General reader or writer selects General with `prodev_projection_id IS NULL` (or
  `: null`). Without a new marker, a Discontinue Work Order becomes General. All hits
  (grep `prodev_projection_id|rm_work_orders|rMWorkOrder`, production code):
  - `forecast/rm/rm-forecast.service.ts:243` (save lock), `:309` (reset lock), `:366` (Work Order list)
  - `forecast/rm/internal/rm-forecast.read.shared.ts:166` (PO gap), `:552` (list), `:750` (detail)
  - `forecast/rm/internal/rm-forecast.reset.shared.ts:22` (reset allocation guard)
  - `forecast/rm/internal/rm-planning.scope.shared.ts:243` (review filter and scope)
  - `forecast/rm/internal/rm-work-order.shared.ts:135` (correction lock); `:93` (Prodev self-approval, unchanged)
  - `purchase/po/candidates/candidates.service.ts:213` (Prodev self-approval, unchanged), `:366-394` (`generalRows`, correction, `sourceOf`)
  - `purchase/po/candidates/candidates.service.ts:308` (candidate list): has no source filter. A Discontinue
    Work Order shows as a candidate, which is correct. Its label and correction are wrong today.
  - Prodev-only readers (`= projectionId`, `IS NOT NULL`) stay correct: `prodev/**`, `rm-open-po.shared.ts:59,91,98`,
    `purchase/po/prodev-source/prodev-source.service.ts:34`.
  - Source-neutral by id: `purchase/internal/purchase-order.shared.ts:633,657`, `purchase/po/approval/approval.service.ts:87`,
    `candidates.service.ts:179,200,522`, `rm-work-order.shared.ts:86` (approve by id).
  - `forecast/rm/history/history.service.ts:24` reads `RMWorkOrderChange` by RM and month for every
    source. Prodev changes show there today. Discontinue changes will show there too (unchanged behavior).
- Writer that must set the marker: `prodev/work-order/work-order.service.ts:134-140` (`createManyAndReturn`).
  Test fixtures that create Prodev Work Orders: `apps/api/src/test/prodev/prodev.seed.ts` (`createProdevWorkOrder`),
  plus direct creates in `apps/api/src/test/prodev/**`, `apps/api/src/test/forecast/rm/work-order-source.test.ts`,
  `apps/api/src/test/forecast/rm/rm-forecast.read.shared.test.ts`, and `apps/api/src/test/migration/prodev.test.ts` (L055).
- Reuse: `loadOperationalRmStock` and `loadQcRmStock` (`forecast/internal/forecast.stock.shared.ts:42,68`),
  `fetchOpenPoQuantityMap` (`forecast/rm/internal/rm-open-po.shared.ts:16`), and the barcode exclusion
  `EXCLUDED_FORECAST_RM_BARCODES` (`rm-planning.scope.shared.ts:95`, today not exported). Anchor groups:
  `RmAnchorGroup.stock_per_anchor_unit` (`schema.prisma:1985`) with the anchor item
  (`RmAnchorGroupItem.role = ANCHOR`). Approval rate snapshot: `findApprovalRateSnapshot` (`rm-work-order.shared.ts`).
- Exists: recipes of `DISCONTINUE` FG stay in `fg_recipe_items`. The recipe screens hide and lock them
  (`recipe-read.shared.ts:37`, `recipe.service.ts:152`). `FGRecipeItem` has no `is_active` column.
- Exists: PO Candidate source contract `ResponsePurchaseRmCandidateWorkOrderSourceSchema`
  (`packages/shared/src/purchase/po/candidates/candidates.schema.ts:33`) with `GENERAL | PRODEV`. The web label
  `candidateSourceLabel` and `prodevRmSlugs` (`apps/web/src/features/purchase/po/candidates/candidates.source.ts`) show a
  label only when the RM has a Prodev bucket.
- Legacy (erp-v0.1.1, read only): the Work Order table has the enum discriminator `product_status ACTIVE|PENDING` in
  its unique key (`prisma/schema.prisma:564,576`). The anchor is `discontinue_need_anchors (product_id, month, year)
  unique, quantity Decimal(24,8)` (`:540`). The KA sheet→KG factors are literals (`recomendation-v2.service.ts:565-570`).
  General and Discontinue read the same stock and the same Open PO (`recommendation-stock.ts:93-104`). General sets
  `discontinue_recommendation_quantity = 0`. `DiscontinueService.purchases()` has no caller (dead code).
- Not found: erp-v1.0.0 has no Discontinue code (case-insensitive search over 1,778 TS/TSX files, docs, and Prisma).

**Decisions** (user, 2026-11-11, unless marked):

| ID | Decision |
|---|---|
| D1 | Work Order marker: new enum `RMWorkOrderSource { GENERAL PRODEV DISCONTINUE }`, column `rm_work_orders.source` default `GENERAL`. Backfill `PRODEV` where `prodev_projection_id IS NOT NULL`. CHECK `(source = 'PRODEV') = (prodev_projection_id IS NOT NULL)`. Partial uniques: General `(rm_id, month, year) WHERE source = 'GENERAL'`, Discontinue `(rm_id, month, year) WHERE source = 'DISCONTINUE'`, Prodev unchanged in columns with `WHERE source = 'PRODEV'`. Every General reader uses `source = 'GENERAL'` (see N1). Legacy has the same shape. |
| D2 | Anchor: new table `discontinue_anchors` (`fg_id`, `month`, `year`, `anchor_rm_id`, `quantity Decimal(24,8)`, `created_by`, `updated_by`, timestamps), unique `(fg_id, month, year)`, CHECK `quantity > 0 AND quantity <= 999999999` (N10). Reset = hard delete. The activity log keeps the audit. Idempotency of the Work Order save (S11): new table `discontinue_work_order_batches` (`id`, `month`, `year`, `idempotency_scope`, `idempotency_key uuid`, `request_hash`, `result jsonb`, `created_by`, `created_at`), unique `(idempotency_scope, idempotency_key)`, the same shape as `ProdevWorkOrderBatch` (`schema.prisma`). |
| D3 | Stock and Open PO: one shared pool, as in legacy. The Discontinue views read the full operational stock and the full Open PO. The General Recommendation code does not change. A PO of a Discontinue Work Order therefore also counts as Open PO in the General Recommendation. The forecast README records this. |
| D4 | No new permission key. Read: `forecast:rm:read`. Anchor save and reset: `forecast:rm:adjust`. Discontinue Work Order save: `forecast:rm:workorder-write`. Approval: the existing PO Candidate keys. |
| D5 | List loading mode: paged for both lists of `/forecast/discontinue` (FG tab, Material tab). |
| D6 | Sub-module: backend `apps/api/src/modules/application/forecast/discontinue/`, contract `packages/shared/src/forecast/discontinue/`, frontend `apps/web/src/features/forecast/discontinue/`, route `/forecast/discontinue`, API base `/api/app/forecast/discontinue`. |

**Business rules** (each maps to a `Verification`, L007):

| ID | Rule | Task |
|---|---|---|
| BR1 | A Discontinue FG = `FinishGood.status = 'DISCONTINUE'`, not deleted, with one recipe line or more after the exclusions of BR3. | T4 |
| BR2 | Effective recipe quantity of a line = `quantity` × (FG size when `use_size_calc`, else 1) × (`stock_per_anchor_unit` when the RM is the `ANCHOR` item of an anchor group, else 1). Lines of one RM in one FG are summed. | T4 |
| BR3 | Recipe lines of a deleted RM, an Others RM (`is_others`), or a barcode in `EXCLUDED_FORECAST_RM_BARCODES` are not counted. | T4 |
| BR4 | Anchor save: the FG matches BR1. The anchor RM is a counted recipe RM of that FG with effective quantity > 0. Quantity > 0 and ≤ 999,999,999 with at most 6 decimals (N10; the column stays `Decimal(24,8)`). An upsert on `(fg_id, month, year)`. Anchor save and reset have no period guard in this release: the legacy guard is the Recommendation period lock snapshot (`RecommendationPeriodLockService.assertPeriodUnlocked`), which is a non-goal. The per-RM `FINALIZED` guard applies to the Work Order save (BR9). | T4, T5 |
| BR5 | Equivalent FG = anchor quantity ÷ effective quantity of the anchor RM. Need per RM = equivalent FG × its effective quantity. Decimal math; round only the final need to 8 decimals. An anchor whose RM is no longer a counted recipe RM is invalid: every need of that FG is 0 and the row shows "Anchor tidak valid". | T4 |
| BR6 | Loss row per RM: stock = max(0, operational stock); Open PO = max(0, Open PO); need = BR5; need to buy = max(0, need − stock − Open PO); remaining = max(0, stock − need); remaining value = remaining × unit price; purchase value = need to buy × unit price. Totals sum the values. | T4 |
| BR7 | Unit price = the active preferred supplier `unit_price`, converted to IDR with the latest valid exchange-rate snapshot when the supplier currency is not IDR. No preferred supplier, or no valid rate for a foreign currency → the values are null and the row counts in `missing_prices` (see N4, author decision). | T4 |
| BR8 | Material row per RM = Σ need of every valid anchor (BR5) of the month. Recommendation = max(0, total need − stock − Open PO), rounded half-up to 2 decimals (the Work Order scale). Each row lists the FG breakdown and the Discontinue Work Order of the month (status, quantity, version). | T6 |
| BR9 | Save Discontinue Work Orders (one month): for each material row, create or update the `DISCONTINUE` Work Order as DRAFT with the recommendation; skip an `APPROVED` one; delete a DRAFT one with recommendation 0. A Work Order with a PO allocation is never changed or deleted: the row is skipped with the code `WORK_ORDER_HAS_PURCHASE_ALLOCATIONS`, as the General save (`rm-forecast.service.ts:249-251`). The result lists created, updated, deleted, and skipped rows with their codes. The body carries an `idempotency_key` (UUID); scope `DISCONTINUE_WORK_ORDER_SAVE:<actor id>`; a replay returns the first result with `replayed: true`; the same key with another payload is 409 `IDEMPOTENCY_CONFLICT` (S11). Change rows (`CREATED`, `QUANTITY_UPDATED`, `RESET`) per row, one transaction, RM rows locked in id order. A finalized RM period refuses the row (same guard as General). See N3. | T7 |
| BR10 | A Discontinue Work Order never appears as General: not in the General Recommendation list, detail, review filter, PO gap, Work Order list, save, reset, correction, or forecast reset. | T2 |
| BR11 | PO Candidate: a Discontinue Work Order is a candidate like any other. Its source is `{ kind: "DISCONTINUE" }`, it carries no General correction, the web offers no correction action for it, and the web shows the label "Discontinue". Approval follows the General rules (no Prodev self-approval rule). | T3, T11 |
| BR12 | CSV export of the material view, through the table-report pattern, gated by `forecast:rm:read`. | T8, T10 |

### API contract

Base path `/api/app/forecast/discontinue` (mounted in `forecast.route.ts`). Every route has `validate(...)` and
`requirePerm(...)`. Schemas live in `packages/shared/src/forecast/discontinue/` (T1); the names below are the
shared schema names. T9 builds its `apiFetch` calls and tests from this table.

| Method | Path | Input | Response | Permission | Task |
|---|---|---|---|---|---|
| GET | `/fg` | query `QueryDiscontinueFgSchema`: `month`, `year`, `page`, `take` ≤ 100, `search`, `sortBy` (`code` \| `name`), `order` | paged `ResponseDiscontinueFgSchema`: `fg_slug`, `fg_code`, `fg_name`, `anchor` (`rm_slug`, `rm_name`, `quantity`, `equivalent_fg`, `valid`) or null, `recipe_rms` (`rm_slug`, `rm_code`, `rm_name`, `uom`, `effective_quantity`; the anchor picker options) | `forecast:rm:read` | T5 |
| GET | `/fg/:fg_slug/loss` | param `fg_slug`; query `month`, `year` | `ResponseDiscontinueLossSchema`: `rows[]` (BR6), `remaining_value`, `purchase_value`, `missing_prices`, `anchor_valid` | `forecast:rm:read` | T5 |
| PUT | `/anchors` | body `RequestDiscontinueAnchorSaveSchema`: `fg_slug`, `month`, `year`, `anchor_rm_slug`, `quantity` | the FG row of `/fg` | `forecast:rm:adjust` | T5 |
| DELETE | `/anchors/:fg_slug` | param `fg_slug`; query `month`, `year` | `{ reset: true }`; 404 when no anchor | `forecast:rm:adjust` | T5 |
| GET | `/materials` | query `QueryDiscontinueMaterialSchema`: `month`, `year`, `page`, `take` ≤ 100, `search`, `sortBy` (`code` \| `name` \| `total_need` \| `recommendation`), `order` | paged `ResponseDiscontinueMaterialSchema`: `rm_slug`, `rm_code`, `rm_name`, `uom`, `stock`, `open_po`, `total_need`, `recommendation`, `breakdown[]` (`fg_slug`, `fg_code`, `fg_name`, `need`), `work_order` (`id`, `status`, `quantity`, `version`) or null | `forecast:rm:read` | T8 |
| POST | `/materials/work-orders` | body `RequestDiscontinueWorkOrderSaveSchema`: `month`, `year`, `idempotency_key` | `ResponseDiscontinueWorkOrderSaveSchema`: `created`, `updated`, `deleted`, `skipped[]` (`rm_slug`, `code`), `replayed` | `forecast:rm:workorder-write` | T8 |
| POST | `/materials/report/csv` | body `RequestDiscontinueMaterialReportSchema` (`createReportRequestSchema`: `scope` ALL with `QueryDiscontinueMaterialReportSchema` = `month`, `year`, `search`, `sortBy`, `order`, no `page` or `take` (ALL exports every row up to the cap), or SELECTED with `selected_ids` = `rm_slug`; `columns` from `DISCONTINUE_MATERIAL_REPORT_COLUMN_KEYS`) | `text/csv` (BOM, CRLF) | `forecast:rm:read` | T8 |

## Tasks

| # | Track | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | contract | migration, shared contract | `apps/api/prisma/schema.prisma` (enum `RMWorkOrderSource`, `RMWorkOrder.source`, partial uniques, models `DiscontinueAnchor` with relations to `FinishGood` and `RawMaterial`, and `DiscontinueWorkOrderBatch`), `apps/api/prisma/migrations/<ts>_forecast_discontinue/migration.sql` (backfill, CHECKs, index swap, see N1, N2), `apps/api/src/test/migration/forecast-discontinue.test.ts`, `apps/api/src/test/migration/prodev.test.ts` (fixture `INSERT_WORK_ORDER` `:68-70` sets `source = 'PRODEV'`; index predicate assertions `:162-166` read `source`), `apps/api/src/test/setup.ts` (`resetDatabase` order for both new tables), `packages/shared/src/forecast/discontinue/discontinue.schema.ts` + `discontinue.schema.test.ts` + `index.ts` (FG list query and row, anchor save and reset bodies, loss response, material query and row, Work Order save body with `idempotency_key` UUID and result with `replayed`, report column keys and request), `packages/shared/src/enums.ts` (`RM_WORK_ORDER_SOURCE`), `packages/shared/src/purchase/po/candidates/candidates.schema.ts` + test (`DISCONTINUE` kind), `packages/shared/src/forecast/rm/work-order.schema.ts` (only when a DTO exposes `source`), `apps/web/src/features/purchase/po/candidates/candidates.source.ts` (one `DISCONTINUE` branch in `candidateSourceLabel` only, so the web typecheck stays green at the contract SHA, H06; see N8) | `backend-database`, `backend-module`, `export-csv` | D01, D02, D07, D11, D13, H01, H02, H06, H07, S10, S22 | One contract-lock commit (L111). Two phases (`orchestrator` O4): schema edit → main session `migrate dev --create-only` (or `migrate diff`, L085) → worker adds the backfill, CHECK, and partial uniques by hand and removes unintended `DROP`. From `apps/api`: `env DATABASE_URL=<contract dev db> bunx prisma migrate deploy`; same with `migrate status`; `bunx prisma generate`; `env DATABASE_URL=<contract test db> bunx prisma migrate deploy`; `bun run test:migration` (new test fails first: existing Prodev rows become `PRODEV`, General rows stay `GENERAL` with data unchanged; one General + one Discontinue + one Prodev per RM and month allowed; a second Discontinue refused; `source = 'PRODEV'` without projection refused and the reverse refused; anchor unique per FG and month; anchor quantity ≤ 0 and > 999,999,999,999 refused by CHECK; a second batch row with the same scope and key refused; `bun run test:migration` also passes `prodev.test.ts` with the new predicates). Then `cd packages/shared && bun test src/forecast/discontinue src/purchase/po/candidates` (fails first: strict bodies, month 1–12, year bounds, quantity > 0 and ≤ 999,999,999,999 with ≤ 8 decimals, slugs `.max()`, `take` ≤ 100, sort whitelist, `{ kind: "DISCONTINUE" }` parses and `GENERAL`/`PRODEV` still parse); `bun run --cwd packages/shared gate`; `bun run check:parity`; at the contract SHA `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` and `bun run --cwd apps/web typecheck` pass | – |
| T2 | be | service (General guard) | `forecast/rm/rm-forecast.service.ts`, `forecast/rm/internal/rm-forecast.read.shared.ts`, `forecast/rm/internal/rm-forecast.reset.shared.ts`, `forecast/rm/internal/rm-planning.scope.shared.ts`, `forecast/rm/internal/rm-work-order.shared.ts`, new `forecast/rm/internal/rm-work-order-source.shared.ts` (one General predicate, N1), `prodev/work-order/work-order.service.ts` (sets `PRODEV`), tests `apps/api/src/test/forecast/rm/work-order-source.test.ts` (Discontinue cases), Prodev fixtures in `apps/api/src/test/prodev/**`, `apps/api/src/test/forecast/rm/rm-forecast.read.shared.test.ts` | `backend-database`, `backend-testing` | D03, D04, D06, T01, T04 | `bun run --cwd apps/api test src/test/forecast/rm/work-order-source.test.ts` (fails first: a DRAFT and an APPROVED Discontinue row of the period do not show in list, detail, review filter, PO gap, or Work Order list; General save creates its own row beside it; General reset and forecast reset leave it; a correction is not blocked by an APPROVED Discontinue row — BR10); `bun run --cwd apps/api test src/test/prodev src/test/forecast/rm` green; `grep -rn -e "prodev_projection_id IS NULL" -e "prodev_projection_id: null" apps/api/src/modules` returns no hit | T1 |
| T3 | be | service (PO Candidate) | `apps/api/src/modules/application/purchase/po/candidates/candidates.service.ts`, `apps/api/src/test/purchase/po/candidates/` (Discontinue source case) | `backend-database`, `backend-testing` | D03, H06, T01 | `bun run --cwd apps/api test src/test/purchase/po/candidates` (fails first: a Discontinue Work Order lists with `{ kind: "DISCONTINUE" }` and `correction: null` while a General correction exists for the RM and month; its creator may approve it, single and bulk — BR11) | T2 |
| T4 | be | service (anchor, loss) | `apps/api/src/modules/application/forecast/discontinue/discontinue.{schema,service}.ts`, `discontinue.calc.utils.ts` (pure BR2, BR5, BR6 math), `forecast/rm/internal/rm-planning.scope.shared.ts` (export `EXCLUDED_FORECAST_RM_BARCODES` only), `apps/api/src/test/forecast/discontinue/discontinue.calc.utils.test.ts`, `discontinue.service.test.ts` | `backend-module`, `backend-database`, `backend-testing` | A02, A04, A05, D03, D04, D09, D10, D14, S22 | `bun run --cwd apps/api test src/test/forecast/discontinue` (fails first: BR1 FG list paged, search by code and name, FG of other status excluded; BR2 size and anchor-group factor, two lines of one RM summed; BR3 FO-ALK, Others, deleted RM excluded; BR4 save upsert, a non-recipe RM 400, a DISCONTINUE-less FG 404; BR5 worked example with 8-decimal rounding, invalid anchor → needs 0; BR6 loss rows and totals; BR7 IDR, USD with snapshot, missing price, missing rate; reset deletes and a second reset is 404; anchor save and reset take the month lock of N3); N5 batching evidence (no query per FG or per RM) | T1 |
| T5 | be | endpoint (FG, anchor, loss) | `forecast/discontinue/discontinue.{controller,route}.ts`, `forecast/forecast.route.ts` (mount `/discontinue`), `apps/api/src/test/forecast/discontinue/discontinue.routes.test.ts` | `backend-endpoint`, `backend-auth`, `backend-testing` | A01, S01, S02, S06, H05, T02 | `bun run --cwd apps/api test src/test/forecast/discontinue/discontinue.routes.test.ts` (fails first: 401 each route; 403 read without `forecast:rm:read`, anchor save and reset without `forecast:rm:adjust`; 400 invalid body; activity log on save and reset); `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` | T4 |
| T6 | be | service (material view) | `forecast/discontinue/material/material.{schema,service}.ts`, `apps/api/src/test/forecast/discontinue/material.service.test.ts` | `backend-module`, `backend-database`, `backend-testing` | A02, A05, D03, D09, D10, T09 | `bun run --cwd apps/api test src/test/forecast/discontinue/material.service.test.ts` (fails first: BR8 two FG sharing an RM sum; invalid anchors skipped; recommendation rounding; breakdown per FG; Work Order of the month shown; paged with stable sort; search by RM code and name; batching (D09, T09): the query count is the same for 1 FG with 1 RM and for 5 FG with 12 RM, and each read is one batched statement (recipes, anchors, stock, Open PO, Work Orders), see N5) | T4 |
| T7 | be | service (Work Order save) | `forecast/discontinue/material/material.service.ts` (save), `apps/api/src/test/forecast/discontinue/material-work-order.service.test.ts` | `backend-database`, `backend-testing` | D04, D06, D07, D08, D14, S11, T04, T07, T08 | `bun run --cwd apps/api test src/test/forecast/discontinue/material-work-order.service.test.ts` (fails first: BR9 create DRAFT, update DRAFT quantity with version + 1, skip APPROVED, delete DRAFT at 0 without allocation; a Work Order with an allocation stays unchanged and is reported `WORK_ORDER_HAS_PURCHASE_ALLOCATIONS`, both when the recommendation changes to another positive value and when it is 0; finalized period refused per row, change rows written; a General row of the same RM and month untouched; two parallel saves with different keys → no unique error leaks, N3; held-lock race (D14, T07): an anchor save holds the month lock, a parallel Work Order save waits and then saves the recommendation of the new anchor; a Work Order save holds the lock, a parallel anchor save waits and commits after it; idempotency (T08): a replay with the same key → one effect, no new version or change row, `replayed: true`, and the result tells the controller to skip the activity log; the same key with another month → 409 `IDEMPOTENCY_CONFLICT`; two parallel calls with one key → one effect; the key is scoped per actor) | T6 |
| T8 | be | endpoint (material, CSV) | `forecast/discontinue/material/material.{controller,route}.ts` (list, save Work Orders, `/report/csv`), `forecast/discontinue/discontinue.route.ts` (mount `/materials`), `apps/api/src/test/forecast/discontinue/material.routes.test.ts`, `material-report.service.test.ts` | `backend-endpoint`, `backend-auth`, `backend-testing`, `export-csv` | A01, S01, S02, S06, S15, S18, H05, C05, T02 | `bun run --cwd apps/api test src/test/forecast/discontinue/material` (fails first: 401 each; 403 list and CSV without `forecast:rm:read`, save without `forecast:rm:workorder-write`; activity log on save, and no second activity log on a replay (`replayed: true` skips `logActivity`, S11); CSV columns, BOM, CRLF, formula escaping, ALL and SELECTED — BR12; S18: the row count runs before any row read and a count over 50,000 is 400 without a row read; a SELECTED `rm_slug` that is no longer a material row is 409 "Pilihan data berubah. Refresh dan pilih ulang."; a body over 16 MiB is 413; the CSV handler writes the activity log); `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate`; `bun run --cwd apps/api build` | T7, T5 |
| T9 | fe | api-client | `apps/web/src/features/forecast/discontinue/discontinue.{service,queries}.ts`, `use.discontinue.ts`, `use.discontinue-material.ts`, `apps/web/src/test/forecast/discontinue/` | `frontend-api-client`, `frontend-testing`, `export-csv` | FA01, FA02, FT02, FT03, FQ01, FQ07, FS10 | `bun run --cwd apps/web test:logic src/test/forecast/discontinue` for the `.test.ts` files (fails first: exact `apiFetch` calls with the method and path of each row of the API contract table, query keys per month and page); `bun run --cwd apps/web test:ui src/test/forecast/discontinue` for the hook `.test.tsx` files (fails first: the Work Order save sends one `idempotency_key` per confirm-dialog open and the same key on a retry (FS10); invalidation of FG list, loss, and material list after anchor save, reset, and Work Order save) (L102) | T1 |
| T10 | fe | route + ui | `apps/web/src/app/(application)/forecast/discontinue.tsx`, `apps/web/src/features/forecast/discontinue/components/` (FG tab table, anchor dialog form, loss check panel, material tab table with breakdown, save confirm, report actions), `apps/web/src/components/layout/sidebar.config.ts` (entry under "Forecast RM"), `apps/web/src/routeTree.gen.ts`, `apps/web/src/test/forecast/discontinue/` (UI tests) | `frontend-route`, `frontend-forms`, `frontend-ui`, `frontend-auth`, `frontend-testing`, `export-csv` | FT01, FF01, FF03, FU01, FU04, FU06, FU09, FS01, DS-N01 | `bun run --cwd apps/web test:ui src/test/forecast/discontinue` (anchor dialog validation and server error mapping; save button hidden without `forecast:rm:workorder-write`; invalid anchor label); `bun run --cwd apps/web build`; `visual: /forecast/discontinue` (FG tab, loss panel, Material tab, empty, error, no permission) | T9 |
| T11 | fe | ui (PO Candidate label) | `apps/web/src/features/purchase/po/candidates/candidates.source.ts`, `components/table/columns.tsx`, `components/candidates-list.tsx` (`canCorrect` false for a Discontinue bucket, `:240`), `apps/web/src/test/purchase/po/candidates/candidates.source.test.ts`, `apps/web/src/test/purchase/po/candidates/components/candidates-list.prodev.test.tsx` (Discontinue case) | `frontend-ui`, `frontend-testing` | FU01, FT02 | `bun run --cwd apps/web test:logic src/test/purchase/po/candidates` (fails first: `DISCONTINUE` → "Discontinue"; the label set holds every RM with a non-General bucket; a Discontinue-only RM shows "Discontinue"; an RM with a General and a Discontinue bucket shows both labels; a General-only list still shows none); `bun run --cwd apps/web test:ui src/test/purchase/po/candidates/components` (fails first: the correction action is off for a Discontinue bucket) | T1 |
| T12 | docs | docs | `docs/modules/forecast/README.md` (feature row, Decisions D1–D6, BR1–BR12, D3 note), `docs/prd/README.md` (row), `apps/api/docs/postman/erp-flamboyan.postman_collection.json`, `docs/testing/forecast-discontinue-fe-uit.md`, `docs/modules/table-reports.md` (dataset row) | `module-documentation` | – | links resolve; status `implemented`; `bun run --cwd apps/api postman:validate`; runs before the last CODE review | T8, T10, T11 |

Notes (decisions a skill template cannot show):

- N1 — General predicate: one exported SQL fragment and one Prisma `where` object for "General" in
  `forecast/rm/internal/rm-work-order-source.shared.ts`. Every hit of the Design note list uses it. The
  candidate service (purchase) compares the selected `source` column, because A02 forbids an import
  from `forecast`.
- N2 — Migration order: add the enum and the column with default `GENERAL` → backfill `PRODEV` →
  add the CHECK → drop `rm_work_orders_general_period_key` and `rm_work_orders_prodev_period_key` →
  create the three source-scoped partial uniques. Declare the partial uniques in `schema.prisma`
  (L014). The test proves data on existing rows is unchanged (production DB is never reset).
- N3 — Period lock (F12, D14): anchor save, anchor reset, and the Work Order save each run in one
  transaction and first take `pg_advisory_xact_lock(hashtextextended('forecast-discontinue:<year>-<month>', 0))`,
  the per-key pattern of `integration/stock-document/stock-document.service.ts:152`. So a Work Order save
  never reads anchors that an open anchor write of the same month will change, and an anchor write waits
  for a running save. `src/lib/locks.ts` does not change. Work Order save lock order after it: RM rows `FOR UPDATE` in id order, then the period guard
  (`assertWorkOrderPeriodOpen`), then the Discontinue rows `FOR UPDATE` in id order, then one
  `createMany` and one guarded set-based `UPDATE ... FROM unnest(...)`. The save recomputes the
  material view inside the transaction from the anchors; the client sends `month`, `year`, and
  `idempotency_key`. The batch row is written in the same transaction as the effect; reuse
  `hashRequest` and `assertSameRequest` (`apps/api/src/lib/idempotency.ts`). Catch P2002 on the batch
  insert of a parallel call with the same key and return the stored result.
- N4 — Values in IDR (author decision, flagged for review): legacy priced in IDR only. This ERP has
  foreign-currency suppliers. Convert with the latest valid snapshot (`findApprovalRateSnapshot`),
  never with a hard-coded rate.
- N5 — Reads batch per page: one recipe query for all FG of the page, one anchor query, one stock,
  one Open PO, one price query. The material view loads every valid anchor of the month (bounded by the
  Discontinue FG count), aggregates in memory, then pages; record the FG and RM counts in the evidence.
- N6 — D3 consequence: the General Recommendation counts a PO of a Discontinue Work Order as Open PO.
  The README names it; a reservation is a follow-up, not this plan.
- N7 — `effective recipe quantity` differs from the General Recommendation for an anchor RM in a
  non-member FG recipe: General does not apply `stock_per_anchor_unit` to that line
  (`rm-planning.source.shared.ts:308`). This plan applies it (user instruction). The README records the gap.
- N8 — Contract-lock web fix (orchestrator, 2026-11-11, after the T1 phase B report): the new `DISCONTINUE` kind
  breaks the `kind` narrowing in `candidateSourceLabel` (`candidates.source.ts:11-14`, TS2339 x4). It is the only
  narrowing of the Work Order source in `apps/web`. T1 adds one branch that returns "Discontinue"; T11 keeps the
  label set, `canCorrect`, and the tests.
- N9 — fe checkpoint corrections (orchestrator, 2026-11-11): (a) the sidebar entry "Discontinue" is a sibling of
  "Forecast RM" in the PPIC group, not a child: the page is not an RM planning group of `/forecast/rm`. (b) `fe` also
  owns `apps/web/src/test/layout/sidebar.permissions.test.ts` (it pins the PPIC titles; L055 miss of this plan).
  (c) Hook tests `use.*.test.tsx` run with `test:logic` (`apps/web/vitest.logic.config.ts:9`), not `test:ui`; the T9
  Verification reads that way.
- N10 — Anchor quantity precision (user, 2026-11-11, after CODE review fe r1 F1): the wire contract uses a JSON number,
  which holds about 15 significant digits. BR4 now allows > 0 and ≤ 999,999,999 with at most 6 decimals (15 digits).
  The shared schema, the web form, and CHECK `discontinue_anchors_quantity_check` follow it. The migration is not
  merged or pushed, so its file changes in place and the track databases are recreated; the user's databases were
  never migrated.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | claude:opus (main executor) | `feature/forecast-discontinue` | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`, `apps/api/src/test/migration/forecast-discontinue.test.ts`, `apps/api/src/test/migration/prodev.test.ts`, `apps/api/src/test/setup.ts`, `packages/shared/src/forecast/discontinue/`, `packages/shared/src/enums.ts`, `packages/shared/src/purchase/po/candidates/candidates.schema.ts` + test, `packages/shared/src/forecast/rm/work-order.schema.ts`, `apps/web/src/features/purchase/po/candidates/candidates.source.ts` (one branch, N8; `fe` owns it after the contract SHA) (no route, flow §6.2) | the rest of `apps/web/`, `apps/api/src/modules/` |
| be | claude:opus | `feature/forecast-discontinue-be` | `apps/api/src/modules/application/forecast/discontinue/`, `apps/api/src/modules/application/forecast/forecast.route.ts`, `apps/api/src/modules/application/forecast/rm/rm-forecast.service.ts`, `apps/api/src/modules/application/forecast/rm/internal/`, `apps/api/src/modules/application/prodev/work-order/work-order.service.ts`, `apps/api/src/modules/application/purchase/po/candidates/candidates.service.ts`, `apps/api/src/test/forecast/discontinue/`, `apps/api/src/test/forecast/rm/`, `apps/api/src/test/prodev/`, `apps/api/src/test/purchase/po/candidates/`; after the contract SHA also the contract paths | `apps/web/` |
| fe | claude:sonnet | `feature/forecast-discontinue-fe` | `apps/web/src/features/forecast/discontinue/`, `apps/web/src/app/(application)/forecast/discontinue.tsx`, `apps/web/src/test/forecast/discontinue/`, `apps/web/src/features/purchase/po/candidates/`, `apps/web/src/test/purchase/po/candidates/`, `apps/web/src/components/layout/sidebar.config.ts`, `apps/web/src/test/layout/sidebar.permissions.test.ts` (N9), `apps/web/src/routeTree.gen.ts` | `apps/api/`, `packages/` |
| docs | orchestrator (claude:opus-5-5) | `feature/forecast-discontinue`, after the tracks merge | `docs/modules/forecast/README.md`, `docs/prd/README.md`, Postman collection, `docs/testing/forecast-discontinue-fe-uit.md`, `docs/modules/table-reports.md`, the plan's ledger | `apps/*/src/`, `packages/` |

The migration test of Prodev (`apps/api/src/test/migration/prodev.test.ts`) belongs to `contract` (T1).

## Execution Context

- Execution mode: 1 = Full execution (user, 2026-11-11)
- Transport: `cli` (`ORCA_TERMINAL_HANDLE` unset in this session)
- Orchestrator: `claude:opus-5-5` (this session)
- Doc author: `claude:opus-5-5` (this session)
- Doc reviewer: `codex:gpt-6-luna`, effort high
- Main executor (contract + be): `claude:opus`
- Parallel executors (fe, be-<module>, or `none`): fe = `claude:sonnet` (orchestrator reads every test file it writes)
- Code reviewer: `codex:gpt-6-luna`, effort medium
- Review cap: 5 per stage (Full)
- Cost cap per Claude worker launch: USD 25 (`--max-budget-usd`)
- Finish: stop before push (no push, no PR until the user says so)
- GitHub tracking: no
- Team mode: solo (`docs/team.md`)
- Migrations: local development and test databases only (user)
- Contract SHA: `c689459f` (T1, one commit, L111)
- Fork SHA (track worktrees start here): `0d8b1623` (contract `c689459f` + plan note N8 + L115)
- Base commit: `3f282785` (main at the sync); plan approved at `152533a5`
- Environment per track (development database, test database, `REDIS_DB` index, API port, Vite port):

  | Owner | Worktree | Dev database | Test database | `REDIS_DB` (test) | Command scope |
  |---|---|---|---|---|---|
  | contract (claude:opus) | `/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/Prompt-1-Forecast-Discontinue` | `flamboyan_fdisc_contract` | `flamboyan_fdisc_contract_test` | 10 | migrate deploy/status, `test:migration`, shared gate, api gate, web typecheck |
  | be (claude:opus) | `/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/ERP-FLAMBOYAN-forecast-discontinue-be` | `flamboyan_fdisc_be` | `flamboyan_fdisc_be_test` | 11 | api gate, `apps/api` tests; the orchestrator reuses this slot in O7 after be settles |
  | fe (claude:sonnet) | `/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/ERP-FLAMBOYAN-forecast-discontinue-fe` | – | – | – | Vitest only (`test:logic`, `test:ui`), web gate |

  Redis indexes 10 and 11 had `dbsize` 0 before assignment (L105). Development `.env` keeps `REDIS_DB=1`. API port 3000, Vite port 3001 only for the orchestrator's visual checks.

## Ledger

Format and writer: `docs/ai-development-flow.md` §7.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| roster | – | claude:opus-5-5 | `94d93237` | start-feature step 0 + orchestrator O0; CLIs claude 2.1.311, codex 0.167.0, agy 1.5.4, opencode 2.0.27 | 0 | roster answers 2026-11-11 |
| review-PLAN-r1 | – | codex:gpt-6-luna (high) | `6bbbae65` | `codex exec -s read-only` | REVISE, 1 medium open | `docs/reviews/2026-11-11-forecast-discontinue-plan-r1.md` (F1, F2 accepted) |
| review-PLAN-r2 | – | codex:gpt-6-luna (high) | `6ec27a32` | `codex exec -s read-only` | REVISE, 3 medium open | `docs/reviews/2026-11-11-forecast-discontinue-plan-r2.md` (F3, F4, F5 accepted) |
| review-PLAN-r3 | – | codex:gpt-6-luna (high) | `d89d8876` | `codex exec -s read-only` | REVISE, 3 medium open | `docs/reviews/2026-11-11-forecast-discontinue-plan-r3.md` (F6, F7, F8 accepted) |
| review-PLAN-r4 | – | codex:gpt-6-luna (high) | `ad6a5915` | `codex exec -s read-only` | REVISE, 3 medium open | `docs/reviews/2026-11-11-forecast-discontinue-plan-r4.md` (F9 rejected with evidence, F10, F11 accepted) |
| review-PLAN-r5 | – | codex:gpt-6-luna (high) | `8d0cd763` | `codex exec -s read-only` | REVISE, 1 medium open (cap reached) | `docs/reviews/2026-11-11-forecast-discontinue-plan-r5.md` (F9 rejection confirmed; F12 accepted) |
| review-PLAN-r6 | – | codex:gpt-6-luna (high) | `6f01bd51` | `codex exec -s read-only` (fix-only) | APPROVED, 0 open | `docs/reviews/2026-11-11-forecast-discontinue-plan-r6.md` |
| approval | – | user | `5525f905` | plan approval + execution mode | approved, mode 1 | this plan (Status line) |
| smoke | – | claude:opus (Claude 2.1.311, cli) | `152533a5` | §4 worker probe in a throwaway worktree, `--max-budget-usd 2` | pass | two commits `67962fdf`, `db02726e` on `probe/opus-fdisc` (removed); `bun` 1.3.14, Postgres and Redis reachable, no prompt, no file left. sonnet and the codex reviewer have passing rows in `transports.md` (2026-11-06) |
| O3 | – | claude:opus-5-5 | `152533a5` | `createdb` x4; contract `.env`/`.env.test`; `migrate deploy` dev + test; `prisma generate`; `apps/api build` | 0 | environment table above |
| T1 phase A | T1 | claude:opus (cli, `--max-budget-usd 25`) | `c53abdc7` → uncommitted | edit `schema.prisma` only; `bunx prisma generate` | 0, checkpoint | enum `RMWorkOrderSource`, `RMWorkOrder.source`, 3 source-scoped partial uniques, `DiscontinueAnchor`, `DiscontinueWorkOrderBatch`; report `/tmp/forecast-discontinue/contract-a.out` |
| T1 migrate diff | T1 | claude:opus-5-5 (orchestrator) | uncommitted | `env DATABASE_URL=<contract dev db> bunx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script` → `20261111080000_forecast_discontinue/migration.sql` | 0 | no unintended `DROP`; backfill and CHECKs left to phase B (L085) |
| T1 phase B | T1 | claude:opus (cli, `--max-budget-usd 25`) | `e644d1d5` → uncommitted | migrate deploy dev + test, migrate status, drift diff, generate, `test:migration`, shared gate, parity, api gate, api build, web typecheck | 2 (web typecheck), failed | migration 221 pass / 0 fail, contract 64 / 0, drift diff empty; web TS2339 x4 at `candidates.source.ts:12-14`; report `/tmp/forecast-discontinue/contract-b.out`; plan gap closed by N8 |
| T1 continuation (N8) | T1 | claude:opus (cli, `--max-budget-usd 25`) | `4ab914cc` → `c689459f` | one `DISCONTINUE` branch in `candidates.source.ts`; web `typecheck:heap`; web `test:logic src/test/purchase/po/candidates`; commit | 0, succeeded | web typecheck green; candidates logic 93 pass / 0 fail; report `/tmp/forecast-discontinue/contract-c.out` |
| T1 accept | T1 | claude:opus-5-5 (orchestrator) | `c689459f` | `shasum -a 256` of the migration vs `_prisma_migrations.checksum` on both contract databases; rerun `bun test src/forecast/discontinue src/purchase/po/candidates` in `packages/shared`; read the SQL order and the migration test names | 0 | checksum `7e39e59e…` equal on file, dev, and test; 64 pass / 0 fail; SQL order matches N2 |
| lesson | – | claude:opus-5-5 (orchestrator) | `570e5b93` | `lessons.ts new` + `check` | 0 | L115 (union member broke a web narrowing); guard line in `.agents/skills/feature-plan/SKILL.md` |
| O5 | – | claude:opus-5-5 (orchestrator) | `0d8b1623` | `git worktree add` be + fe; be `.env`/`.env.test` → `flamboyan_fdisc_be(_test)`, `REDIS_DB` 11; `bun install`, `migrate deploy` (be dev + test), `prisma generate`, `apps/api build`, `codegraph init` in both | 0 | worktrees `ERP-FLAMBOYAN-forecast-discontinue-be`, `-fe` |
| launch be | T2–T8 | claude:opus (cli, `--max-budget-usd 25`) | `0d8b1623` → running | spec `/tmp/forecast-discontinue/be-1.spec`, out `be-1.out` | – | Orca tab "Claude worker opus — be T2–T8" |
| launch fe | T9–T11 | claude:sonnet (cli, `--max-budget-usd 25`) | `0d8b1623` → running | spec `/tmp/forecast-discontinue/fe-1.spec`, out `fe-1.out` | – | Orca tab "Claude worker sonnet — fe T9–T11" |
| fe checkpoint | T9–T11 | claude:sonnet (cli, `--max-budget-usd 25`) | `0d8b1623` → `341b3974` | typecheck, conventions, build, `test:ui` 133, `test:logic` 72 + 98, verify-greps, parity, web gate | gate 1, failed | commits `e1cce07d` T9, `96e3b9f5` T10, `0e6427cc` sidebar, `ab79f89d` T11, `440796d2` period fix, `341b3974` security (3 low, OPEN); gate red only at `sidebar.permissions.test.ts:114` (outside ownership, N9); report `/tmp/forecast-discontinue/fe-1.out` |
| fe continuation | T9–T11 | claude:sonnet (cli, `--max-budget-usd 25`) | `341b3974` → `3579a3a8` | S3 `3eef8395`, sidebar test `bdd203de` (N9), S1+S2 `c230e07e`, evidence PASS `3579a3a8`; web gate, `test:ui` 191, verify-greps, parity, `check:security` | 0, succeeded | fe track settled; report `/tmp/forecast-discontinue/fe-2.out` |
| fe accept | T9–T11 | claude:opus-5-5 (orchestrator) | `3579a3a8` | rerun `bun run --cwd apps/web test:logic src/test/forecast/discontinue` | 0 | 74 pass / 0 fail |
| review-CODE-fe-r1 | T9–T11 | codex:gpt-6-luna (medium) | `3579a3a8` | 2 slices (w1 source 22 files, w2 tests 18 files), `codex exec -s read-only` | running | `/tmp/forecast-discontinue/code-fe-r1-w{1,2}.out` |
| be checkpoint | T2–T8 | claude:opus (cli, `--max-budget-usd 25`) | `0d8b1623` → `5a489c39` | per task RED → GREEN; api gate; tests forecast + prodev + candidates; parity; `check:security` | 0 (`check:security` 1: the contract web file needs the fe evidence, expected before O7) | T2 `fe2c4a6c`, T3 `28aa3bf3`, T4 `fcdcf4d3`, T5 `2cf78387`, T6 `e74b1321`, T7 `b7aea409`, T8 `ad045eec`, security `5a489c39`; 1748 pass / 0 fail; report `/tmp/forecast-discontinue/be-1.out` |
| be security disposition | – | claude:opus-5-5 (orchestrator) | `5a489c39` | F1 S15, F2 S22, F3 D14: accepted low risks, follow-ups; BR2 any-group choice accepted | – | dispositions in `/tmp/forecast-discontinue/be-2.spec` |
| be continuation | – | claude:opus (cli, `--max-budget-usd 5`) | `5a489c39` → `687df379` | evidence Remediation and Re-review | 0, succeeded | be track settled |
| be accept | T2–T8 | claude:opus-5-5 (orchestrator) | `687df379` | rerun `bun run --cwd apps/api test src/test/forecast/discontinue` | 0 | 76 pass / 0 fail |
| lesson check | – | claude:opus-5-5 (orchestrator) | – | be incidents: limiter off under test (code states it, `rate.limit.ts:111`), `afterAll` restore order in two old tests (fixed in `fe2c4a6c`, the tests now guard it) | – | no lesson: a fact the code states / fixed with a guarding test |
| review-CODE-be-r1 | T2–T8 | codex:gpt-6-luna (medium) | `687df379` | 2 slices (w1 source 19 files, w2 tests 15 files), `codex exec -s read-only` | running | `/tmp/forecast-discontinue/code-be-r1-w{1,2}.out` |
| review-CODE-fe-r1 | T9–T11 | codex:gpt-6-luna (medium) | `3579a3a8` | 2 slices | w1 REVISE (1 medium, 1 low), w2 APPROVED | `docs/reviews/2026-11-11-forecast-discontinue-code-fe-r1-w{1,2}.md`: F1 accepted (N10, user), F2 rejected with evidence |
| review-CODE-be-r1 | T2–T8 | codex:gpt-6-luna (medium) | `687df379` | 2 slices | w1 APPROVED (1 low), w2 REVISE (1 medium, 1 low) | `docs/reviews/2026-11-11-forecast-discontinue-code-be-r1-w{1,2}.md`: F1, F4, F5 accepted |
| be fix r1 | N10, be F1, F4, F5 | claude:opus (cli, `--max-budget-usd 25`) | `687df379` → `6e89e298` | A `3633d834`, B `6bc07c4f`, C `6e89e298`; migrate deploy on recreated be databases; `test:migration` 221/0; shared gate 1207/0; api gate; tests 1749/0; parity; web typecheck | 0, succeeded | report `be-3.out`; L086 repeated once (`COMMAND_MOVED` from the root, nothing applied): no new lesson, the spec already named it |
| cherry-pick | N10 | claude:opus-5-5 (orchestrator) | fe `3579a3a8` → `9a2c1055` | `git cherry-pick 3633d834` | 0 | contract change into the fe branch |
| fe fix r1 | fe F1 (N10) | claude:sonnet (cli, `--max-budget-usd 10`) | `9a2c1055` → `7f440265` | RED `1.1234567` → GREEN; logic 76, ui 26, web gate 2512, greps, `check:security` | 0, succeeded | report `fe-3.out` |
| review-CODE-be-r2 | fix diff | codex:gpt-6-luna (medium) | `6e89e298` | `codex exec -s read-only` | REVISE, 1 medium (F6) | `docs/reviews/2026-11-11-forecast-discontinue-code-be-r2.md` |
| review-CODE-fe-r2 | fix diff | codex:gpt-6-luna (medium) | `7f440265` | `codex exec -s read-only` | APPROVED, 0 open | `docs/reviews/2026-11-11-forecast-discontinue-code-fe-r2.md`; fe code review gate closed |
| lesson | – | claude:opus-5-5 (orchestrator) | `82868a44` | `lessons.ts new` + `check` | 0 | L116 (CHECK without the decimal scale); guard row in `backend-database/references/schema-design.md` |
| be fix r2 | be F6 | claude:opus (cli) | `6e89e298` → `b4414561` | RED `test:migration` 1 (launch `be-4`, stopped: the RED run applied the old CHECK to the test database); orchestrator recreated the be databases; GREEN `test:migration` 221/0, discontinue 77/0 (`be-5`) | 0, succeeded | reports `be-4.out`, `be-5.out` |
| review-CODE-be-r3 | fix-only (F6) | codex:gpt-6-luna (medium) | `b4414561` | `codex exec -s read-only` | APPROVED, 0 open | `docs/reviews/2026-11-11-forecast-discontinue-code-be-r3.md`; be code review gate closed |
| cherry-pick | be F6 | claude:opus-5-5 (orchestrator) | fe `7f440265` → `a2a4224e` | `git cherry-pick b4414561` | 0 | the contract and migration files are identical on both track heads before O7 |
| O7 merge | – | claude:opus-5-5 (orchestrator) | `127b0fa1` → `679100b6` | `git merge --no-ff feature/forecast-discontinue-be` (`ab0a7fc1`), then `-fe` (`679100b6`) | 0, no conflict | contract files identical on both heads before the merge |
| O7 env | – | claude:opus-5-5 (orchestrator) | `679100b6` | feature `.env`/`.env.test` → be slot (`flamboyan_fdisc_be(_test)`, `REDIS_DB` 11); migration checksum `70448916…` equal on file, dev, and test | 0 | the contract databases hold an older migration file and are not used again |
| O7 backend-verify | – | claude:opus-5-5 (orchestrator) | `679100b6` | `backend-verify.ts` (11 steps) + `--only migration-test` | 0 | bun, prisma, migrate, conventions (0 error), arch, typecheck, shared, test 5083 pass / 0 fail, parity strict, web, security PASS (105 files); migration-test pass; log `/tmp/forecast-discontinue/o7-backend-verify.log` |
| O7 frontend-verify | – | claude:opus-5-5 (orchestrator) | `679100b6` | web `check`, `test:logic`, `test:ui`, `build`, route tree, `verify-greps` (steps 0 and 7 reused from backend-verify, same inputs) | 0 | conventions 0 error / 1 old warn (F003 `forecast/components/columns.tsx`); logic 2512, ui 1620; build ok; route tree clean; greps no hit (2765 lines) |
| T12 | T12 | claude:opus-5-5 (orchestrator) | `679100b6` → next | README forecast row and Decisions; PRD row `implemented`; `table-reports.md` CSV row; Postman folder Forecast → Discontinue (7 requests); UIT `docs/testing/forecast-discontinue-fe-uit.md` | `postman:validate` 0 | browser cases not run (needs the user, FQ06) |
| review-CODE-branch-r1 | all | codex:gpt-6-luna (medium) | `4a7d3fbe` | 6 slices + s4 re-run as s4a, s4b | REVISE, 1 medium open (s5 F1) | `docs/reviews/2026-11-11-forecast-discontinue-code-branch-r1.md`; s2 F1 low accepted risk |
| lesson | – | claude:opus-5-5 (orchestrator) | – | `lessons.ts new` + `check` | 0 | L117 (heavy slice brief → BLOCKED); guard line in `lessons-learned/references/review-lessons.md` |
| fe fix branch r1 | s5 F1 | claude:sonnet (cli, `--max-budget-usd 5`) | fe `a2a4224e` → `159cb667` | RED inverted assertion 1 fail → GREEN 4 pass | 0, succeeded | report `fe-4.out`; merged as `7f6224ab`; orchestrator rerun `test:logic src/test/forecast/discontinue` 77 pass |
| review-CODE-branch-r2 | fix-only | codex:gpt-6-luna (medium) | `7f6224ab` | `codex exec -s read-only` | APPROVED, 0 open | `docs/reviews/2026-11-11-forecast-discontinue-code-branch-r2.md`; approved commit `7f6224ab` |
| main sync | – | claude:opus-5-5 (orchestrator) | `06f5d715` → `6b99a74b` | `git merge origin/main` (PR #257); conflict in `docs/lessons/README.md` resolved by renumbering this branch lessons L112–L114 → L115–L117 with every citation | 0 | lesson file truncation by the orchestrator script was restored from HEAD at once (one-step fix, no lesson) |
| lesson | – | claude:opus-5-5 (orchestrator) | `5070f02c` | `lessons.ts new` + `check` | 0 | L118 (lesson id collision on a main merge); guard line in `branch-finish/SKILL.md` §3 |
| review-CODE-branch-r3 | post-merge fix-only | codex:gpt-6-luna (medium) | `5070f02c` | `codex exec -s read-only` | REVISE, 1 medium | `docs/reviews/2026-11-11-forecast-discontinue-code-branch-r3.md`; F1, F2 accepted and fixed |
| review-CODE-branch-r4 | fix-only | codex:gpt-6-luna (medium) | `46b58f28` | `codex exec -s read-only` | APPROVED, 0 open | `docs/reviews/2026-11-11-forecast-discontinue-code-branch-r4.md`; approved commit `46b58f28` |
| O8 verify | – | claude:opus-5-5 (orchestrator) | `5070f02c` (code equal to `46b58f28`: later commits change one skill line, one lesson title, and records) | backend-verify 11 steps; migration-test; web check, test:logic, test:ui, build, route tree, verify-greps; parity strict; postman:validate; lessons check; API arch without env files (L065) | 0 | API test 5117/0, shared 1221/0, arch 23/0, security PASS (158 files); migration 221/0; web logic 2520, ui 1627; greps no hit (2771 lines); parity 0/0; arch without env 23/0; log `/tmp/forecast-discontinue/o8-verify.log` |
| O8 readiness | – | claude:opus-5-5 (orchestrator) | `46b58f28` | branch-finish §1–§4 | Ready for PR | not pushed (Finish: stop before push); browser UIT U-01–U-11 not run (needs the user, FQ06); migration applied only to pipeline databases |
| browser UIT | U-01–U-11 | claude:opus-5-5 (orchestrator) | `6063920c` → `d9351550` | Playwright on `flamboyan_fdisc_be` (seed + `UIT-` fixture), API :3000, Vite :3001 | 8 pass, 3 not run (user) | `docs/testing/forecast-discontinue-fe-uit.md`; a script login race timed out once (scratch helper waits for hydration now; no lesson: scratch script, one-step fix) |
| review-CODE-branch-r5 | UIT record | codex:gpt-6-luna (medium) | `d9351550` | `codex exec -s read-only` | APPROVED, 0 open | `docs/reviews/2026-11-11-forecast-discontinue-code-branch-r5.md`; approved commit `d9351550` |
| migrate user databases | – | claude:opus-5-5 (orchestrator) | `d9351550` | `env DATABASE_URL=<flamboyan, flamboyan_test> bunx prisma migrate deploy` (user go-ahead) | 0 | also applied the main migrations `20261111040118_po_discount_treatment`, `20261111050000_po_discount_constraints`; `rm_work_orders` empty in both; status up to date |
| finish | – | claude:opus-5-5 (orchestrator) | `bcdf5321` | `git push -u origin feature/forecast-discontinue`; draft PR #262 | 0 | CI: all five SOP Gate jobs not started (billing annotation: "recent account payments have failed"); local verify is the evidence |
| cleanup | – | claude:opus-5-5 (orchestrator) | – | worktrees `-be`, `-fe` removed, local track branches deleted (merged); `flamboyan_fdisc_*` x4 dropped; Redis 10, 11 flushed; feature `.env` back to the user databases (user go-ahead) | 0 | – |
