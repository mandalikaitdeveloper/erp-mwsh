# RM and FG stock — period month rule

Status: implemented
Owner modules: backend `apps/api/src/modules/application/inventory/{rm,fg}/stock/`, `forecast/internal/forecast.stock.shared.ts`, `outlet/stock/`, `modules/integration/outlet-stock/`; contract `packages/shared/src/inventory/{rm,fg}/stock/`, `packages/shared/src/forecast/rm/rm-forecast.schema.ts`, `packages/shared/src/lib/ambiguous-number.ts`; frontend `apps/web/src/features/inventory/{rm,fg}/stock/`, `apps/web/src/features/inventory/stock-condition/stock-total-cell.tsx`, `apps/web/src/features/forecast/rm/components/recommendation-columns.tsx`
Base path: `/api/app/inventory/rm/stock`, `/api/app/inventory/fg/stock`, `/api/app/outlet/stock`, `/api/integration/v1/outlets/{code}/stock`
Plans: RM rule decided 2026-11-12 (PR #306, commit `b1870273`, PR #308). FG rule, marker, and import numbers: [2026-11-13-fg-stock-exact-month](../../../plans/2026-11-13-fg-stock-exact-month.md).

## Purpose

This document owns one rule: which month an RM or FG stock read uses. The warehouse runs a
stock count ("SO") at the start of every month (user decision, 2026-11-13). So every stock read
uses the rows of its own month: the RM and FG stock lists and summaries, the Forecast FG and RM,
the Recommendation, the outlet stock screen, and the Integration API. They show the same value.
A month without a stock count reads 0 and shows "Belum SO bulan ini" with the last balance.
The other stock behavior stays in the legacy docs (`apps/api/docs/application/inventory/{rm,fg}/stock/README.md`).

## Codebase findings

- Superseded by [item master](../item-master/README.md): the RM stock list, summary, and import now read and write `item_stocks` (one balance per item, IM8). `rm_stocks` is frozen (K9). Text below that names `rm_stocks` describes the state before the release.
- Exists (before the release): the RM stock list and summary read `rm_stocks` in `stock.service.ts` (`list`, `summary`).
- Exists: the forecast reads the operational RM stock in `loadOperationalRmStock`
  (`apps/api/src/modules/application/forecast/internal/forecast.stock.shared.ts`) and in
  `bufferedNeedProduceSql` (`forecast/rm/internal/rm-planning.scope.shared.ts`).
- Exists: the stock ledger opens a month from the latest earlier balance on the first movement
  of that month (`apps/api/src/lib/stock-ledger.ts`). The RM stock import uses the same baseline
  (`inventory/rm/stock/import/bulk/bulk.upsert.ts`, `resolveExactOrAsOf`).
- History: PR #301 changed the forecast read to the latest balance at or before the month. The
  user rejected that rule on the same day. PR #306 restored the exact month and moved the RM
  stock list to it. Plan 2026-11-13 moved every FG reader to the exact month.
- Dev database, November 2026: 82 of 337 RM and 37 of 257 FG read 0 without a November row.

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Inventory user | Read the RM stock list and summary | `inventory:rm-stock:read` | all warehouses | implemented |
| Inventory user | Adjust or import RM stock | `inventory:rm-stock:write` | all warehouses | implemented |
| Inventory user | Read, adjust, or import FG stock | `inventory:fg-stock:read`, `inventory:fg-stock:write` | all warehouses and outlets | implemented |
| Integration client | Read the outlet stock | scope `integration:outlet-stock:read` | its outlets | implemented |

This change adds no permission key.

## Scope

In scope:
- The month rule of every RM and FG stock read listed in Purpose.
- The "Belum SO bulan ini" marker on the RM and FG stock lists and the RM Recommendation.
- The period row that an RM or FG stock import writes for an unchanged quantity.
- Ambiguous numbers in the RM and FG stock import previews.

Out of scope:
- A month-opening job. The user chose the monthly stock count instead (2026-11-13).
- A marker on the Forecast FG, outlet stock, and summary screens.
- The stock ledger. A write still opens a month from the latest earlier balance.
- The issuance and master-data imports. They use the same parser and keep the ambiguity.
- "Di QC". It already reads the exact month (`docs/modules/qc/handover-to-fg/README.md` BR9).

## Business rules

| ID | Rule | Enforced in | Status |
|---|---|---|---|
| BR1 | The RM stock list reads the rows of the selected `period_month` only. A month without its own row shows 0. This replaces the carry-forward read of rule ST-09 for the RM stock list. | `stock.service.ts` `list` | implemented |
| BR2 | The RM stock summary reads, for each month of the range, the rows of that month only. | `stock.service.ts` `summary` | implemented |
| BR3 | The `stock_condition` filter of the RM stock list selects an RM with a positive balance in the selected month only. | `stock.service.ts` `list` | implemented |
| BR4 | The RM Forecast and Recommendation stock is GOOD of the exact read month, outside QC_INCOMING warehouses. | `loadOperationalRmStock`, `bufferedNeedProduceSql` | implemented |
| BR5 | A stock write keeps the ledger rule: the first movement of a month opens it from the latest earlier balance. An RM that shows 0 shows the carried balance plus the movement after its first movement of the month. | `stock-ledger.ts` | implemented |
| BR6 | A stock import row whose quantity equals the carried balance writes the period row of the target month, with no stock movement. It counts as `unchanged`. A second import of the same row writes nothing. Exception: QTY 0 on a carried balance of 0 (or no history) writes no row, because a month without a row already reads 0. After the item master release the writer decides this inside the row transaction, after the warehouse lock and the item lock: it opens one locked transaction per row, with no batched read before the lock (the batched `findNoOpZeroKeys` shortcut is gone). The result is the same as before. This applies to the RM and the FG import. | `bulk.upsert.ts` (RM, FG) | implemented ([item master](../item-master/README.md), IM4, IM8) |
| BR7 | The RM and FG stock import previews reject a QTY with two readings: a thousands dot ("1.000", "1.580") and a decimal comma ("12,5"). The parser reads them as 1, 1.58, and 125. A thousands comma ("1,580") stays valid. | `isAmbiguousNumberText`; `inventory/{rm,fg}/stock/import/import.service.ts` `preview` | implemented |
| BR8 | The RM and FG stock lists add `last_balance` for an item without a row in the selected month (inside the location filter): the latest earlier physical total per location and condition, and the newest month among those rows. An item whose earlier total is 0 gets none. The TOTAL cell shows "Belum SO bulan ini" and "Saldo terakhir <Mon YYYY>: <qty>". | `stock.service.ts` `loadLastBalances` (RM, FG); `StockTotalCell` | implemented |
| BR9 | The Forecast RM row adds `stock_last_balance` for an RM without an operational row (GOOD outside QC_INCOMING) in the read month: the latest earlier operational GOOD total. A Kertas Tester member row has none. The Recommendation Net Stock cell shows the same marker. | `loadLastOperationalRmStock`; `rm-forecast.read.shared.ts`; `StockCountNote` | implemented |
| BR10 | Every FG stock read uses the rows of its exact month: the FG stock list, condition filter, and summary; the Forecast FG stock (`loadOpeningFgStock`, also used by the recipe BOM and the Recommendation paired FG stock); the Others `need_produce` SQL; the outlet stock screen; the Integration API outlet stock (current Jakarta month). A month without a row reads 0. | `inventory/fg/stock/stock.service.ts`; `forecast.stock.shared.ts`; `forecast.mutation.shared.ts`; `outlet/stock/stock.service.ts`; `outlet-stock.service.ts` | implemented |

## Acceptance criteria

| ID | Given / when / then | Covered by |
|---|---|---|
| AC1 | Given rows in the previous month only, when the list reads the current month, then the previous-month quantity is not counted | `stock.service.test.ts` "list separates physical and available per location and per item" |
| AC2 | Given a row two months back, when the summary reads three months, then only that month shows the quantity | `stock.service.test.ts` "returns exactly the requested months, ascending, each with the balance of its own month" |
| AC3 | Given a previous-month row, when the summary reads the default range, then each month shows its own rows only | `stock.service.test.ts` "summary reads every condition from the rows of each exact month" |
| AC4 | Given a HOLD balance in the selected month, when the list filters HOLD, then the RM is listed; with HOLD 0 it is not | `stock.service.test.ts` "condition filter selects items with that balance and keeps the physical total" |
| AC5 | Given GOOD rows in several months, when the forecast reads a month, then it uses that month only | `forecast.stock.shared.test.ts` "RM operational stock uses GOOD on non-QC warehouses for the exact month" |
| AC6 | Given a carried balance of 12 and no row in the target month, when the import sets 12, then the month gets a row of 12 and no movement | `bulk.test.ts` (RM, FG) "writes the period row at the carried qty, with no movement; a second import writes nothing" |
| AC6a | Given a carried balance of 0 and no row in the target month, when the import sets 0, then no row and no movement are written and the row counts as `unchanged` | `bulk.test.ts` (RM, FG) "QTY 0 on a carried balance of 0 writes no period row" |
| AC7 | Given a QTY cell "1.580", when the RM preview runs, then the row has an error and is not valid | RM `service.test.ts` "rejects a QTY with a thousands dot and accepts a plain or decimal QTY" |
| AC7a | Given QTY cells "12,5" and "1,580", when the RM preview runs, then "12,5" is ambiguous and "1,580" reads 1580 | RM `service.test.ts` "rejects a QTY with a decimal comma and accepts a thousands comma (rm-stock BR7)" |
| AC7b | Given QTY cells "1.000", "12,5", and "1000", when the FG preview runs, then the first two are ambiguous and "1000" is valid | FG `service.test.ts` "rejects a QTY with a thousands dot or a decimal comma (rm-stock BR7)" |
| AC8 | Given an item with rows only in earlier months, when the list reads the current month, then TOTAL is 0 and `last_balance` holds the latest earlier total and month; a counted item or an earlier total of 0 has none | RM and FG `stock.service.test.ts` "a month without a row reads 0 and carries the latest earlier physical total with its month"; FG "the location filter limits the last balance to that location"; `columns.test.tsx` (RM, FG) "rm-stock BR8: TOTAL shows …" |
| AC9 | Given an RM with operational rows only in September, when the Recommendation reads October, then the stock is 0 and `stock_last_balance` is September's total; a member row has none | `forecast.stock.shared.test.ts` "an RM without an operational row in the month gets …"; `rm-planning.read.test.ts` "rm-stock BR9: …"; `rm-planning.anchor.test.ts` "rm-stock BR9: a member row has no RM last balance …"; `recommendation-columns.test.tsx` "rm-stock BR9: Net Stock shows …" |
| AC10 | Given FG rows in several months, when each FG reader reads a month, then it counts that month only | FG `stock.service.test.ts` "list reads the exact month …", "summary reads every condition …"; `forecast.stock.shared.test.ts` "loadOpeningFgStock — GOOD rows of the exact anchor month"; `forecast.service.test.ts` "reads each month's own GOOD rows only …"; `recipe-bom.shared.test.ts` "uses the stock of the exact anchor month …"; outlet `stock.service.test.ts` "P reads the rows of its own month only …"; `outlet-stock.routes.test.ts` "an FG with only a previous-month row is returned with qty 0" |

## Abuse cases

No new write path, permission, or scoped read. The existing RM stock abuse cases stay in the
legacy docs.

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| ST-09 | No RM or FG stock read carries a balance forward | User decisions of 2026-11-12 (RM) and 2026-11-13 (FG, outlet, integration): the warehouse counts stock at the start of every month |
| H06 | `last_balance` and `stock_last_balance` are optional and nullable | Additive contract change; an older response still parses |
| D09 | One batched last-balance query per page | No query per row |
| D12–D14 | No change to the ledger write order or locks | The read rule changed; the write path did not |

## Open questions

- Resolved 2026-11-13: FG, outlet, and integration read the exact month (BR10); the FG preview rejects ambiguous numbers (BR7); no month-opening job, the warehouse counts stock every month, and the marker shows the gap (BR8, BR9).
- An Integration API client reads qty 0 for an outlet FG from the first day of a month until the outlet has a row in that month. The user accepted this risk (plan 2026-11-13). — owner: user, blocks: nothing.
