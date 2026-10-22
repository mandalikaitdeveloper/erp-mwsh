# Plan: Forecast → Recommendation → PO Draft audit fixes

Date: 2026-10-22 · Branch: `bugfix/forecast-guards` (from `main`, flow §2.0) · Tier: Standard (escalated from Bug: additive `@erp/shared` fields)
Modules: forecast (FG, RM, anchor-group), purchase / po / candidates

## Change brief

The 2026-10-22 audit of Forecast FG → RM Recommendation → Work Order → PO Draft found 19 items. The user asked to fix every item, low included, in order, with execution mode 1 (full execution) and one Codex `gpt-6.1-sol` (low) CODE review of the whole branch, cap 2.

Non-goals: a migration, a new endpoint, a new permission key, a change of the Kertas Tester formulas beyond the listed items.

## Tasks

| # | Track | Layer | Files | REQUIRED SKILL | Rules | Verification | Status |
|---|---|---|---|---|---|---|---|
| A | be | service | `forecast/internal/forecast.formula.utils.ts`, `forecast.run.shared.ts`, `forecast.mutation.shared.ts`, `recipe/recipe-bom.shared.ts`, `rm/internal/rm-planning.mutation.shared.ts`, `rm-work-order.shared.ts`, `rm-forecast.service.ts`; shared skip reason `FG_NOT_ELIGIBLE`; web run-dialog label | `bug-fix` | D12, D14, T01 | RED per item, `test src/test/forecast src/test/purchase` | done `0e7ee622` (#1, #2, #3, #9, #10, #16) |
| B | be + fe | service + ui | `rm/internal/rm-planning.{source,read}.shared.ts`, `anchor-group/*`, mapper + types (`uom`), web `forecast/rm` labels | `bug-fix`, `frontend-dev-flow` | BR8, BR12, FU01 | RED per item, rm suite, web forecast suites | done `46d81473` (#4, #11, #12, #13, #14, #15) |
| C1 | contract | shared | `purchase/po/candidates/candidates.schema.ts` `remaining_qty` (optional); `forecast/rm/rm-planning.schema.ts` anchor `stock_per_pack` (optional) | `backend-endpoint` | H01, H02 | shared gate | done |
| C2 | be | service | `purchase/po/candidates/candidates.service.ts`: candidate while `remaining_qty > 0` (one batched query); anchor `stock_per_pack` | `backend-testing` | D04, N1 | RED 5 fail → purchase 499 pass | done (#6) |
| C3 | fe | ui | compare dialog: qty cap = remainder, reason text, 409 overflow message (`apiErrorCode` moved to `src/lib/api.ts`); WO dialog: pack conversion and "Bulatkan ke N pack"; rate estimate note in list, panel, print | `frontend-forms`, `frontend-ui` | FA02, FU01 | RED → purchase UI 269 pass, forecast UI | done (#5, #7) |
| D | docs | docs | purchase PRD + business-flow (#17), PO API docs, forecast API docs, anchor-group README/flow/ui, lessons L021–L025 from `25882393` (#19) | `module-documentation` | – | review of the diff | done |
| R | review | CODE | whole branch against `main` | `backend-code-review`, `frontend-code-review` | – | Codex read-only, cap 2 | pending |

## Execution Context

Mode: 1 (full execution, user 2026-10-22). Roster: builder Claude (this session); reviewer Codex `gpt-6.1-sol` effort low, read-only; review cap 2; finish: push and PR after the review. Tests run alone on local `flamboyan_test` (`DATABASE_URL=postgresql://…@127.0.0.1:5432/flamboyan_test`, `REDIS_DB=1`).

## Ledger

| Stage | Task | Commit | Command | Exit | Evidence |
|---|---|---|---|---|---|
| BUILD | A | `0e7ee622` | forecast + purchase tests | 0 | 1586 pass |
| BUILD | B | `46d81473` | api test (full), web gate | 0 | 3911 pass; web ui 1128/1129 (`qc/handover/handover-receive-dialog` fails on `main` too) |
| BUILD | D (#19) | `32b992fa` | lessons check | 0 | 26 entries |
| BUILD | C1–C3, D | (this commit) | all gates; api test (full); web ui | 0 except web ui | api 3915 pass; web ui 1132/1133 (same `qc/handover` failure as `main`) |
