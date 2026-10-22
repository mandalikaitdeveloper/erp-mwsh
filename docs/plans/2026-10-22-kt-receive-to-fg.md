# Plan: Kertas Tester received to FG, and stock in QC on the Recommendation

Date: 2026-10-22 · Branch: `feature/kt-receive-to-fg` (on `bugfix/forecast-guards`, PR #158 held and merged together) · Tier: Full
Modules: [qc / handover-to-fg](../modules/qc/handover-to-fg/README.md), [forecast / anchor-group](../modules/forecast/anchor-group/README.md)

## Change brief

A KT purchase order may go to an FG warehouse when every item is a paired RM (README BR1, BR2). QC Incoming keeps the FG destination and holds FG lots to whole quantities (BR3, BR6). A handover of FG lots posts RM out of QC and the paired FG in, 1:1, and stores the FG it posted; reverse posts the stored FG back (BR4, BR5, BR7, BR8). The Recommendation shows "Di QC" (HOLD + GOOD in QC warehouses, exact month) and subtracts it; Kertas Tester member stock counts its RM in QC as FG units (BR9–BR11). CSV and print gain the column (BR12).

Non-goals: a conversion other than 1:1, direct PO receipt, warehouses that are RM and FG at once (stay RM), new permission keys.

## Tasks

| # | Track | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | contract | migration | `apps/api/prisma/schema.prisma` (enum `QCDestinationKind`, `QCIncoming.destination_kind`, `QCHandover.destination_kind` NOT NULL default RM, `QCHandoverItem.fg_id` nullable FK), migration `<ts>_qc_destination_kind` + migration test | `backend-database` | D13, L021 | `bunx prisma migrate dev --create-only`, review SQL, `test:migration` | – |
| T2 | contract | shared contract | `packages/shared/src/enums.ts` (`QCDestinationKind`), `purchase/po/po.schema.ts` (item `rm.paired_fg`), `inventory/rm/rm.schema.ts` (`paired_fg`), `qc/incoming/incoming.schema.ts` (`destination_kind`, lot `fg`), `qc/handover/handover.schema.ts` (`destination_kind`, item `fg`), `forecast/rm/rm-forecast.schema.ts` (`in_qc_quantity`), `forecast/rm/rm-planning.schema.ts` (`in_qc` column, anchor unchanged); `.schema.test.ts` of each | `backend-endpoint` | H01, H06 | `bun run --cwd packages/shared gate`, `check:parity` | – |
| T3 | be | service | `apps/api/src/lib/warehouse-destination.ts` (destination kind of a warehouse: RM, FG, or invalid) + test | `backend-module` | A08, BR1 | `bun run --cwd apps/api test src/test/lib/warehouse-destination.test.ts` (RED first) | T2 |
| T4 | be | service | `purchase/po/po.service.ts` (`resolveDestinationWarehouseId`, BR2 on create/replace/submit), `po/candidates/candidates.service.ts` (add to draft), item `rm.paired_fg` mapper; tests `test/purchase/po/po.destination-warehouse.test.ts` | `backend-endpoint` | S10, D12, BR1, BR2, AC1, AB1 | `test src/test/purchase` (RED first) | T3 |
| T5 | be | service | `qc/incoming/incoming.service.ts` (`resolveWarehouses`, store `destination_kind`, whole quantities for FG lots at receive/count/correction/decision, lot `fg`), `qc/issue/issue.service.ts` (whole quantities for FG lots), `inventory/rm` mapper (`paired_fg`); tests `test/qc/incoming/*`, `test/qc/issue/*` | `backend-endpoint` | BR3, BR6, AC2, AC5, AB7 | `test src/test/qc` (RED first) | T1, T3 |
| T6 | be | service | `qc/handover/handover.service.ts` (kind copied at create, FG receive with `fg_id`, reverse from stored kind and `fg_id`, print data `fg`); tests `test/qc/handover/*` | `backend-endpoint`, `backend-testing` | D12, S13, BR4, BR5, BR7, BR8, AC3, AC4, AB2, AB4, AB5, AB6, AB8 | `test src/test/qc/handover` (RED first) | T1, T5 |
| T7 | be | service | `forecast/internal/forecast.stock.shared.ts` (`loadQcRmStock`, exact month, HOLD+GOOD), `forecast/rm/internal/rm-forecast.read.shared.ts`, `rm-planning.read.shared.ts`, `rm-planning.utils.ts` (recommendation − Di QC), `rm-planning.source.shared.ts` (member RM in QC as FG units), `rm-planning.report.shared.ts` (`in_qc`), `rm-forecast.service.ts` (legacy CSV); tests `test/forecast/rm/*` | `backend-endpoint`, `export-csv`, `print-report` | BR9, BR10, BR11, BR12, AC6, AC7, AC8, N+1 | `test src/test/forecast` (RED first) | T2 |
| T8 | fe | ui | `apps/web/src/features/purchase/po/components/form/po-editor.tsx`, `po-line-editor.tsx` + form schema (track `paired_fg` per line from the RM picker or the saved item; FG warehouses when every line is paired; label "Gudang Tujuan"); tests `test/purchase/po/*` | `frontend-forms`, `frontend-ui` | FU01, FF06 | `test:ui src/test/purchase/po` | T2, T4 |
| T9 | fe | ui | `apps/web/src/features/qc/handover/*` (kind badge, FG per lot, whole qty input, receive dialog, print), `features/qc/incoming/*` (FG lot whole qty); tests `test/qc/*` | `frontend-forms`, `frontend-ui`, `print-report` | FU01, AC9 | `test:ui src/test/qc`, `test:logic src/test/qc` | T2, T6 |
| T10 | fe | ui | `apps/web/src/features/forecast/rm/components/recommendation-columns.tsx`, `planning-columns.tsx`, `planning-report.ts` (column, hint, CSV/print labels) | `frontend-ui`, `export-csv`, `print-report` | FU01, BR12, AC8 | `test:ui src/test/forecast/rm`, `test:logic src/test/forecast/rm` | T2, T7 |
| T11 | docs | docs | `docs/modules/qc/handover-to-fg/*` (implemented), `docs/modules/forecast/anchor-group/README.md` BR8, `docs/modules/README.md`, `docs/prd/README.md`, `apps/api/docs/application/{qc,purchase/po,forecast/rm}/README.md`, Postman, `docs/superpowers/specs/2026-10-16-inventory-stock-condition-design.md` is history (ST-08 note goes in the module README) | `module-documentation` | – | review of the diff | T1–T10 |

Notes:
- N1 (T6): FG receive posts `[RM −qty @QC GOOD, FG +qty @destination GOOD]` per item in one `postStockEntries` call; the pair lookup is one query for all lots, after the lot locks.
- N2 (T7): `in_qc` is one batched `rm_stocks` query per page (`period_month` = read month, `stock_condition IN (HOLD, GOOD)`, warehouse `stock_role = QC_INCOMING`).

## Ownership

| Track | May write |
|---|---|
| contract | `apps/api/prisma/`, `packages/shared/src/` (until the contract commit) |
| be | `apps/api/src/`, `apps/api/src/test/` |
| fe | `apps/web/src/` |
| docs | `docs/`, `apps/api/docs/` |

## Execution Context

- Transport: inline · Orchestrator: none · Main executor: claude:opus-5.5 · Parallel executors: none · Doc author: claude:opus-5.5
- Doc reviewer: codex:gpt-6.1-sol (low) · Code reviewer: codex:gpt-6.1-sol (low) · Review cap: 2
- Finish: push + PR (merges PR #158) · GitHub tracking: no · Team mode: solo
- Execution mode: 1 (full execution; user "lanjut sampai selesai", 2026-10-22)
- Base commit: PENDING · Environment: local `flamboyan_test`, `REDIS_DB=1`, tests run alone

## Ledger

| Stage | Task | Commit | Command | Exit | Evidence |
|---|---|---|---|---|---|
| DESIGN r1 | – | `7024e9e4` | codex read-only | 0 | REVISE F1–F8, dispositions in `docs/reviews/2026-10-22-kt-receive-to-fg-design-r1.md` |
| DESIGN r2 | – | `6b878bfb` | codex read-only | 0 | REVISE F1–F5, applied; cap reached |
| BUILD | T1 | `da2265d3` | migration test, test:migration | 0 | 2 pass; suite 151 pass + 3 skip |
| BUILD | T2 | `e101635d` | shared gate, parity | 0 | 893 pass |
| BUILD | T3, T4 | `6d3f5d18` | inventory/rm + purchase tests | 0 | 825 pass |
| BUILD | T5 | `ab1db1dc` | qc + inventory tests | 0 | 1167 pass |
| BUILD | T6 | `7d483774` | qc + inventory + purchase tests | 0 | 1683 pass |
| MERGE | main #159 | `63dc3154` | merge origin/main | 0 | one conflict in rm-forecast.read.shared.ts resolved |
| BUILD | T7 | `0bba7a73` | forecast tests, api gate | 0 | in-QC loaders, report column |
| FIX | #159 tests | `572f9331` | forecast tests | 0 | 1112 pass (four tests aligned to PR #159 rules, user request) |
| CODE r1 | – | `6e3914b9` | codex read-only | 0 | REVISE BE F1–F2, FE F1–F2; fixed in `dfc0e749`, `docs/reviews/2026-10-22-kt-receive-to-fg-code-r1.md` |
| CODE r2 | – | `dfc0e749` | codex read-only | 0 | REVISE F1 (past-month snapshot); fixed after cap, `docs/reviews/2026-10-22-kt-receive-to-fg-code-r2.md` |
