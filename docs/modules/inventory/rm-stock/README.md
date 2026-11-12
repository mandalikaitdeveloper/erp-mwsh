# RM stock — period month rule

Status: implemented
Owner modules: backend `apps/api/src/modules/application/inventory/rm/stock/`, contract `packages/shared/src/inventory/rm/stock/`, frontend `apps/web/src/features/inventory/rm/stock/`
Base path: `/api/app/inventory/rm/stock`
Plans: none. The user decided the rule on 2026-11-12 and the change shipped as a bug fix (PR #306, commit `b1870273`).

## Purpose

This document owns one rule: which month an RM stock read uses. The RM stock list, the RM stock
summary, and the RM Forecast and Recommendation read the same month, so they show the same
value. The other RM stock behavior stays in the legacy docs
(`apps/api/docs/application/inventory/rm/stock/README.md`).

## Codebase findings

- Exists: the RM stock list and summary read `rm_stocks` in `stock.service.ts` (`list`, `summary`).
- Exists: the forecast reads the operational RM stock in `loadOperationalRmStock`
  (`apps/api/src/modules/application/forecast/internal/forecast.stock.shared.ts`) and in
  `bufferedNeedProduceSql` (`forecast/rm/internal/rm-planning.scope.shared.ts`).
- Exists: the stock ledger opens a month from the latest earlier balance on the first movement
  of that month (`apps/api/src/lib/stock-ledger.ts`). The RM stock import uses the same baseline
  (`inventory/rm/stock/import/bulk/bulk.upsert.ts`, `resolveExactOrAsOf`).
- History: PR #301 changed the forecast read to the latest balance at or before the month. The
  user rejected that rule on the same day. PR #306 restored the exact month and moved the RM
  stock list to it.

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Inventory user | Read the RM stock list and summary | `inventory:rm-stock:read` | all warehouses | implemented |
| Inventory user | Adjust or import RM stock | `inventory:rm-stock:write` | all warehouses | implemented |

This change adds no permission key.

## Scope

In scope:
- The month rule of the RM stock list, the RM stock summary, and the RM Forecast and Recommendation stock.
- The period row that an RM or FG stock import writes for an unchanged quantity.

Out of scope:
- The FG stock list and the outlet stock. They still read the latest balance at or before the month. See Open questions.
- The stock ledger. A write still opens a month from the latest earlier balance.
- "Di QC". It already reads the exact month (`docs/modules/qc/handover-to-fg/README.md` BR9).

## Business rules

| ID | Rule | Enforced in | Status |
|---|---|---|---|
| BR1 | The RM stock list reads the rows of the selected `period_month` only. A month without its own row shows 0. This replaces the carry-forward read of rule ST-09 for the RM stock list. | `stock.service.ts` `list` | implemented |
| BR2 | The RM stock summary reads, for each month of the range, the rows of that month only. | `stock.service.ts` `summary` | implemented |
| BR3 | The `stock_condition` filter of the RM stock list selects an RM with a positive balance in the selected month only. | `stock.service.ts` `list` | implemented |
| BR4 | The RM Forecast and Recommendation stock is GOOD of the exact read month, outside QC_INCOMING warehouses. | `loadOperationalRmStock`, `bufferedNeedProduceSql` | implemented |
| BR5 | A stock write keeps the ledger rule: the first movement of a month opens it from the latest earlier balance. An RM that shows 0 shows the carried balance plus the movement after its first movement of the month. | `stock-ledger.ts` | implemented |
| BR6 | A stock import row whose quantity equals the carried balance writes the period row of the target month, with no stock movement. It counts as `unchanged`. A second import of the same row writes nothing. Exception: QTY 0 on a carried balance of 0 (or no history) writes no row, because a month without a row already reads 0 (the batched no-op shortcut `findNoOpZeroKeys`, since 2026-10-12). This applies to the RM and the FG import. | `bulk.upsert.ts` (RM, FG) | implemented |
| BR7 | The RM stock import preview rejects a QTY with a thousands dot ("1.580"), because the parser reads it as 1.58. | `inventory/rm/stock/import/import.service.ts` `preview` | implemented |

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
| AC7 | Given a QTY cell "1.580", when the preview runs, then the row has an error and is not valid | `service.test.ts` "rejects a QTY with a thousands dot and accepts a plain or decimal QTY" |

## Abuse cases

No new write path, permission, or scoped read. The existing RM stock abuse cases stay in the
legacy docs.

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| ST-09 | The RM stock list and summary no longer carry a balance forward on read | User decision of 2026-11-12: the stock of a month is the stock recorded in that month |
| D12–D14 | No change to the ledger write order or locks | The read rule changed; the write path did not |

## Open questions

- Must the FG stock list and the outlet stock also read the exact month? — owner: user, blocks: a consistent rule for FG.
- Must the FG stock import preview also reject a thousands dot? Only the RM preview has the check. — owner: user, blocks: nothing.
- An RM without a movement or an import in a month shows 0 until its first write (BR5). Is a month-opening step needed? — owner: user, blocks: nothing.
