# Estimasi Pembelian — API

After the contract lock, the source of truth is `@erp/shared` (`packages/shared/src/forecast/recommendation/`) and
`apps/api/src/modules/application/forecast/recommendation/recommendation.route.ts`. This file lists the endpoint, the
key, the error cases, and the removed endpoints. It does not copy Zod fields. Error envelope:
`apps/api/docs/ERROR_HANDLING.md`. Rules: [README](README.md). Screen: [ui.md](ui.md).

Status of every item: `implemented (docs/plans/2026-12-29-ppic-purchase-estimate.md)`.

## Owner

The read lives in the existing folder `apps/api/src/modules/application/forecast/recommendation/`, which owns the
Recommendation units (base path `/api/app/forecast/recommendation`). It reuses the unit state, the unit read, and the
snapshot wrapper of that folder (`recommendation.service.ts:93-99,131-136`), so it needs no new cross-feature edge
(A02). The new code is one file `recommendation.purchase-estimate.shared.ts` beside `recommendation.purchase-totals.shared.ts`.
`forecast/` may not import `purchase/` (A02), so the price, rate, and rounding rules are written here or moved to
`src/lib/` ([Money rules](#money-rules)).

## Keys

| Key | Leaf | Label (Indonesian) | Level | Depends on | Scope entry (web) |
|---|---|---|---|---|---|
| `forecast:rm:purchase-estimate:read` | `forecastRm.purchaseEstimateRead` | Lihat Estimasi Pembelian per unit Rekomendasi (harga supplier dan total) | `view` (default rule: last segment `read`, `permission-levels.ts:12`) | `forecast:rm:read` (`permission-dependencies.ts`, as `submit` and `approve` at `:75-76`) | new entry `forecast-rm-purchase-estimate`, label "Forecast — Estimasi Pembelian", `exact` the key, placed before the Forecast catch-all (`permission-scopes.ts:53-56`) |

The key reads every unit and every price on this page (README BR10, AB4). It opens nothing else: no other forecast
read returns a price (AB1). Files of the key (L339): `permissions.ts`, `permission-levels.ts`,
`permission-dependencies.ts`, web `permission-scopes.ts`, the grant migration and its test.

**Provisioning.** The grant migration ([data.md](data.md#migrations)) adds the key to each role that holds
`forecast:rm:submit` or `forecast:rm:approve`. Production roles hold neither key before the release runbook grants them
(README ASSUMPTION-A1), so the runbook line of the recommendation release
([recommendation api.md](../recommendation-approval/api.md) → Keys, Provisioning) gains the new key: grant
`forecast:rm:purchase-estimate:read` to the PPIC role and to the Manager SC role together with `forecast:rm:submit` and
`forecast:rm:approve` in the RBAC editor. The key depends on `forecast:rm:read`, which both roles already get.

## Endpoints

| Method | Path | Purpose | Permission | Success | Errors | Status |
|---|---|---|---|---|---|---|
| GET | `/api/app/forecast/recommendation/unit/purchase-estimate?kind&key&month&year` | The priced estimate of one unit and month: unit identity, stage, flow, signatures, all rows, totals, and the unit options of the month. Consumer: the page `/forecast/purchase-estimate` (read, CSV, print) | `requirePerm(forecast:rm:purchase-estimate:read)`, then `requireReleased`, then `validate("query", …, 400)` (the order of `recommendation.route.ts:29-35`) | 200 | 400, 401, 403, 404, 503 | implemented |

### Query

The four fields of the unit query of `GET unit` (`kind`, `key`, `month`, `year`) with the same key check
(`checkRecommendationUnitKey`, `recommendation.schema.ts:135-138`). No `page` and no `take` (README C7, SOP D10). The
schema is strict: an unknown field answers 400.

### Response

Names only; `@erp/shared` holds the types after the contract lock.

| Group | Fields | Empty form (L482) |
|---|---|---|
| Unit | `unit` (`kind`, `key`, `month`, `year`), `label` (from the unit read, as `GET unit`) | never empty |
| Options | `unit_options[]`: `unit`, `label`, `kind_group` (`RM_GROUP`, `PRODEV`, `DISCONTINUE`). The four planning groups, Discontinue, and the Prodev units of the month by `enumerateUnits` (`recommendation.read.shared.ts:221-250`) | always 5 or more entries |
| Flow and stage | `flow` (`RECOMMENDATION`, `LEGACY`), `stage` (the approval stage for `RECOMMENDATION`, `null` for `LEGACY`), `legacy_finished` (boolean for `LEGACY`, `null` otherwise) | – |
| Row state | `rows_state`: `AVAILABLE` (APPROVED new-flow unit, or finished legacy unit), `NOT_APPROVED` (new-flow unit in another stage, BR9), `LEGACY_OPEN` (unfinished legacy unit; none exists after the move, [flow.md](flow.md#move-algorithm)) | – |
| Signatures | `maker`, `approver` (the shapes of `GET unit`, `recommendation.schema.ts:252-253`), `maker_stale` (true when the content fingerprint differs from the active level-1 row, the `SIGN_OFF_STALE` rule) | `maker: null`, `approver: null` for `LEGACY` (BR7) and for a unit without the row; `maker_stale: false` then |
| Rows | `rows[]`: `work_order_id`, `item_id`, `sku`, `name`, `quantity`, `unit_name`, `allocated_qty`, `remaining_qty`, `supplier_name`, `unit_price`, `currency`, `min_buy`, `estimate`, `rate`, `idr_value` | `rows: []` when `rows_state` is not `AVAILABLE` |
| Row price | `supplier_name`, `unit_price`, `currency`, `estimate` | all `null` when the item has no preferred supplier ("Belum ada harga", BR4); `min_buy: null` when the supplier row has none |
| Row rate | `rate`: `value`, `source` (`SNAPSHOT`, `LIVE`), `fetched_at`, `stale` | `rate: null` for an IDR row, a row without price, and a foreign row without a usable rate |
| Row IDR | `idr_value` | the estimate for an IDR row; `null` for a row without price or without rate |
| Totals | `totals`: `by_currency[]` (`currency`, `amount`), `idr_total`, `missing_rate_currencies[]`, `rate_sources[]` (`currency`, `value`, `source`, `fetched_at`, `stale`), `row_count`, `priced_count`, `unpriced_count` | `by_currency: []` and `idr_total: 0` when no row has a price; `idr_total: null` when `missing_rate_currencies` is not empty |

Rows are ordered by `sku`, then `work_order_id` (the order of `recommendation.purchase-totals.shared.ts:104`).

### Row set

The rows are the WOs of the unit content (`computeRecommendationStates`, `recommendation-stage.shared.ts:112-140`,
which reads `loadUnitContents`, `sign-off-content.shared.ts:218-224`) with status `APPROVED` and quantity above 0
(README BR3). `allocated_qty` is the sum of (allocated − cancelled) over every allocation of the WO, any PO status, in
the item unit; `remaining_qty` is the WO quantity minus that sum, never below 0 (the rule of
`recommendation.purchase-totals.shared.ts:44-47`). The rows exist only when `rows_state` is `AVAILABLE`.

### Money rules

The server computes every amount (S10, D07). The browser formats only (FD09).

| Value | Rule | Source |
|---|---|---|
| Price | The preferred `item_suppliers` row of the item whose supplier is not deleted: `unit_price`, `currency`, `min_buy`, and the supplier name. At most one row per item (`item_suppliers_one_preferred_per_item`, `schema.prisma:5457`) | `candidates.service.ts:434-439` |
| Row estimate | `quantity × unit_price`, `Prisma.Decimal`, rounded half up to 2 decimals, in the supplier currency | `candidates.totals.ts:49-50`; D07 |
| Snapshot rate | `rm_work_orders.exchange_rate_history_id` (`schema.prisma:1161`) when the row of that id has a positive rate for the currency | `candidates.totals.ts:64-68` |
| Live rate | Else the latest master row by the rule of `getLatest` (`jpy_sell` not null, newest `fetched_at`, `apps/api/src/lib/exchange-rate.ts:49-58`) when its rate for the currency is positive. `stale` = older than `RATE_STALE_MS` (`exchange-rate.ts:16`). No master row is no error here: every foreign row has no rate | `candidates.totals.ts:74-86` |
| Row IDR value | IDR row: the estimate. Foreign row: estimate × rate, rounded half up to 2 decimals | D07 |
| Totals | `by_currency`: the sum of the row estimates per currency, IDR first, then by currency code. `idr_total`: the sum of the row IDR values; `null` when a priced foreign row has no rate | `candidates.totals.ts:119-159` |
| Wire | JSON numbers with at most 2 decimals (the module precedent, `recommendation.purchase-totals.shared.ts:125-127`). Exception: `unit_price` keeps the 4 decimals of `item_suppliers.unit_price` (`Decimal(20, 4)`, `schema.prisma:2124`); it is a stored price, not a computed amount (T8 finding). The service checks each `Decimal` against the safe-integer bound before `toNumber()` (L373, D07) | – |

`round2` lives in `purchase/internal/purchase-order.shared.ts:295-296`. The plan moves it to `apps/api/src/lib/` (A08,
Coding guideline 3), and `purchase-order.shared.ts` re-exports it so its importers do not change.

### Error cases

| Status | `code` | When |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Month outside 1–12, year outside the unit range, `kind` outside the enum, `key` that does not fit `kind`, an unknown field (AB2) |
| 401 | `UNAUTHORIZED` | No or expired token |
| 403 | `FORBIDDEN` | The token lacks `forecast:rm:purchase-estimate:read`, also with `forecast:rm:read` (AC2, AB1) |
| 404 | `NOT_FOUND` | `kind` = `PRODEV` and the Projection does not exist (read inside the snapshot, as `assertProjectionExists`, `recommendation.service.ts:139-144`) |
| 422 | `PURCHASE_ESTIMATE_TOO_LARGE` | The unit holds more than `PURCHASE_ESTIMATE_MAX_ROWS` (2,000) APPROVED WOs (Limits; S22, D10). Message "Unit ini punya lebih dari 2.000 WO yang disetujui; estimasi tidak dapat dimuat." The page shows its load-failed state (ui.md) |
| 503 | `RECOMMENDATION_NOT_RELEASED` | `approval_released_at` is null (`requireReleased`, recommendation BR20) |

A unit that is not APPROVED is not an error: 200 with `rows_state` = `NOT_APPROVED` (README BR9).

### Limits

- One read-only `RepeatableRead` transaction (`readOnly`, `recommendation.service.ts:93-99`): statement timeout 10 s,
  transaction timeout 45 s (S22).
- A fixed number of statements, whatever the row count (D09): the unit state, the unit read (label and signers), the
  unit options, the WO rows with item, unit, and preferred supplier, the allocation sums, the snapshot rows by id, and
  the latest master row.
- Hard row bound (S22, D10; be-estimate CODE review c1be-s1-F1): at most `PURCHASE_ESTIMATE_MAX_ROWS` = 2,000 WOs per read. The
  service counts the WO ids of the unit from the snapshot before it loads any row; above the bound it answers 422
  `PURCHASE_ESTIMATE_TOO_LARGE` and loads nothing. A unit holds at most one WO per item, period, and source (unique indexes
  `rm_work_orders_*_item_period_key`), so the bound is far above a real unit (development data: 163 for the largest period).
- No paging (SOP D10): the rows of one unit only. No server CSV or print endpoint: the browser builds both from this
  read ([ui.md](ui.md#screen-design-decisions) U11, U12).

## Removed endpoints

All of these answer 404 after the release (README BR14, AC20, AB6). Each one is a recommendation BR27 old endpoint or
the read `GET candidates/<category>`. The old guard (`assertLegacyUnitsOpen`, `recommendation-legacy-guard.shared.ts:50-58`)
lets them act only on an unfinished legacy unit, and none is left after the move.

| Method | Path (`/api/app` prefix) | Key today | Route | Status |
|---|---|---|---|---|
| GET | `/purchase/po/candidates/fragrance`, `/general/local`, `/general/import` | `forecast:rm:submit`, `forecast:rm:approve`, or a candidate key | `candidates.route.ts:58,65,72` | removed |
| GET | `/purchase/po/candidates/<category>/:item_id/suppliers` | `purchase:po:<category>:read` | `candidates.route.ts:59,66,73` | removed |
| POST | `/purchase/po/candidates/<category>/:item_id/add-to-draft` | `purchase:po:<category>:write` | `candidates.route.ts:60,67,74` | removed |
| POST | `/purchase/po/candidates/<category>/:item_id/work-order/approve` | `purchase:po:<category>:candidate-approve` | `candidates.route.ts:61,68,75` | removed |
| PUT, DELETE | `/purchase/po/candidates/<category>/:item_id/correction` | `purchase:po:<category>:candidate-correction` | `candidates.route.ts:62-63,69-70,76-77` | removed |
| POST | `/purchase/po/candidates/<category>/work-order/approve-bulk` | `purchase:po:<category>:candidate-approve` | `candidates.route.ts:47-49` | removed |
| GET | `/purchase/po/candidates/<category>/approvers` | `purchase:po:<category>:read` | `candidates.route.ts:52-54` | removed |
| POST | `/forecast/rm/workorder/:item_id/approve` | any candidate-approve key | `rm-forecast.route.ts:113-120` | removed |
| PUT, DELETE | `/forecast/rm/workorder/:item_id/correction` | any candidate-correction key | `rm-forecast.route.ts:121-134` | removed |
| POST | `/forecast/rm/sign-off`, `/forecast/rm/sign-off/revoke` | `forecast:rm:finalize` | `forecast/rm/sign-off/sign-off.route.ts:14-15` | removed |
| POST | `/forecast/rm/sign-off/approver`, `/approver/revoke` | any candidate-approve key | `forecast/rm/sign-off/sign-off.route.ts:19-20` | removed |
| POST | `/prodev/projections/:id/sign-off`, `/sign-off/revoke` | `prodev:manage` | `prodev/sign-off/sign-off.route.ts:15-16` | removed |
| POST | `/prodev/projections/:id/sign-off/approver`, `/sign-off/approver/revoke` | any candidate-approve key | `prodev/sign-off/sign-off.route.ts:20-21` | removed |
| POST | `/forecast/discontinue/sign-off`, `/forecast/discontinue/sign-off/revoke` | `forecast:rm:finalize` | `forecast/discontinue/sign-off/sign-off.route.ts:14-15` | removed |
| POST | `/forecast/discontinue/sign-off/approver`, `/approver/revoke` | any candidate-approve key | `forecast/discontinue/sign-off/sign-off.route.ts:19-20` | removed |

`<category>` is `fragrance`, `general/local`, or `general/import`. The mount is `candidates.route.ts` under
`/purchase/po/candidates` (`po.route.ts`), the RM sign-off under `/forecast/rm/sign-off` (`rm-forecast.route.ts:76`),
the Discontinue sign-off under `/forecast/discontinue/sign-off` (`discontinue.route.ts:18`), and the Prodev sign-off under
`/prodev/projections/:id` (`prodev.route.ts:16`).

**Kept.** The three sign-off view reads stay, because the finished legacy display reads them:
`GET /forecast/rm/sign-off` (`forecast/rm/sign-off/sign-off.route.ts:13`), `GET /prodev/projections/:id/sign-off`
(`prodev/sign-off/sign-off.route.ts:14`), and `GET /forecast/discontinue/sign-off`
(`forecast/discontinue/sign-off/sign-off.route.ts:13`). `GET unit/purchase-totals` (the tab "Total Pembelian") is unchanged.

## Consumers

| Endpoint | Consumer |
|---|---|
| `GET unit/purchase-estimate` | `/forecast/purchase-estimate`: summary, table, CSV, print ([ui.md](ui.md#page-forecastpurchase-estimate)) |
| `GET unit/history` (new event value) | the tab "Riwayat" of the unit panel ([ui.md](ui.md#recommendation-unit-panel-finished-legacy-unit-touched)) |

No endpoint lacks a consumer.

## Contract changes

| Date | Change | Breaking (H06) | Plan |
|---|---|---|---|
| 2026-12-29 | New `GET unit/purchase-estimate` and its query and response schemas in `@erp/shared` | no (new route) | docs/plans/2026-12-29-ppic-purchase-estimate.md |
| 2026-12-29 | New key `forecast:rm:purchase-estimate:read` | no | docs/plans/2026-12-29-ppic-purchase-estimate.md |
| 2026-12-29 | `RECOMMENDATION_HISTORY_EVENT` (`recommendation.schema.ts:73-81`) gains `LEGACY_MOVED` | yes for a deployed web build that parses the history of a moved unit. Deploy API and web together | docs/plans/2026-12-29-ppic-purchase-estimate.md |
| 2026-12-29 | `RECOMMENDATION_SIGN_OFF_END_REASON` (`enums.ts:427`) and `RECOMMENDATION_UNIT_EVENT_TYPE` (`enums.ts:433`) gain `LEGACY_MOVED` (enum parity, D06) | no on the wire beyond the history event | docs/plans/2026-12-29-ppic-purchase-estimate.md |
| 2026-12-29 | The endpoints of [Removed endpoints](#removed-endpoints) answer 404; the six candidate keys leave the registry | yes: an old web build calls them. Deploy API and web together | docs/plans/2026-12-29-ppic-purchase-estimate.md |
| 2026-12-29 | The request schemas of the removed routes leave `packages/shared/src/purchase/po/candidates/candidates.schema.ts`; the file keeps only what a live importer uses ([flow.md](flow.md#take-down-impact-map)) | yes for the removed routes only | docs/plans/2026-12-29-ppic-purchase-estimate.md |
