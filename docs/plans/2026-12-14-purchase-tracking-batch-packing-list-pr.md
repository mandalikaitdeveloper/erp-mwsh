# Plan: one PR for the PO Tracking cards, the production batches, and the Packing List

Date: 2026-12-14 · Branch: `feature/purchase-tracking-batch-packing-list` (flow §2.0) · Tier: Fast (integration of three reviewed branches, plan mini) · Job: feature
Modules: [purchase/tracking](../modules/purchase/tracking/README.md), [purchase/shipment-arrival](../modules/purchase/shipment-arrival/README.md)

## Brief

- Goal: push the three local branches as one PR to `main`: `feature/purchase-tracking-inline-production` (item cards, plan `2026-12-14-purchase-tracking-inline-production.md`), `feature/purchase-production-batch` (batches, stacked on the cards, plan `2026-12-14-purchase-production-batch.md`), and `feature/purchase-shipment-packing-list` (plan `2026-12-14-purchase-shipment-packing-list.md`).
- Expected result: `main` gets the three changes on top of PR #924 and PR #925. No new behavior.
- Non-goals: no new feature; change only what the merge needs. Each source branch keeps its own CODE review, security evidence, and QA report.
- Input: user, 2026-12-14: "push jadi 1 PR".

## Design

1. Merge the batch branch (it contains the cards) into a branch from `origin/main` 826486538, then merge the packing list branch. The only conflict is `docs/prd/README.md` (two rows): keep main's `Purchase orders` row (it has the #924 note) and take the batch branch's `Purchase Order Tracking` row (it links the two plans).
2. Migration order (L138): the batch migration `20261214080123_tracking_production_batches` sorts before main's newest migration `20261214120000_remove_handover_role_permissions`. Rename it to `20261214130000_tracking_production_batches` and update every reference (its migration test, the QA report, the security evidence).
3. The three branches changed no lesson and no ADR, so there is no id collision.
4. UI bug reports of the user, 2026-12-14, fixed in this PR (user choice: "Di PR #927"): (a) the `Biaya dan Termin` sheet (from PR #924) cut its charge row: five fixed columns do not fit the 544px inside the 576px sheet, so the label input collapsed to 0px and the amount and the delete button were clipped. Each charge is now a labeled panel that follows the width of its container (two columns in the sheet, one row from `@3xl`). (b) The `Minta Koreksi PO` dialog used a native `<input type="date">` for `Jatuh tempo usulan`, against `frontend-ui` DS-N: it now uses a calendar picker. The shared `DatePickerField` is the standalone form of `DatePickerForm`, which now delegates to it. The same native input exists in `features/outlet/view/components/view-filters.tsx` and stays out of this PR (another module).
5. Full live QA of the Purchase module on this PR (2026-12-14, segments S1 to S7 on a clone database) found defects and one business rule (T3, fixed in this PR): (a) **user rule: a finished batch whose quantity is in a PO Delivery shipment is read only** (PB-BR7 revised: shipped quantity fills the finished batches in batch number order; such a batch refuses days, quantity, note, and `Batalkan Selesai` with 422 `QUANTITY_ALREADY_SHIPPED`; the batch response gets `in_delivery`; the card hides the actions and shows `Sudah masuk pengiriman`); (b) the Delivery card shows `Siap kirim` beside `Sisa Kirim`; (c) the history titles tell `Batch ditandai selesai` and `Selesai batch dibatalkan` apart, and `check_required` has a label; (d) the batch date line has no run of dashes; the delete button has room; (e) PO detail: quantities of the lines table and the receipt history have thousand separators, the totals are split into `Total kuantitas` and `Total kas keluar`, approval decisions are in Indonesian, the term hint says `dari tagihan supplier`, the payment banner closes when a cancel starts; (f) `Draft Logs` has its page title in the breadcrumb; (g) QC incoming list: `SJ belum diisi`, `Per item` for a missing header destination, and the search finds the PO number. Not changed on purpose: the shipment note stays out of the edit form (the note belongs to one save, tracking BR12), editable number inputs keep raw digits (`type=number` across the app), the history filter narrows the loaded page, a negative OUTSTANDING and `HAMPIR SELESAI` follow the workbook formulas, and `Tutup kurang` leaves coverage unchanged (receipt-flow).
6. Live QA ran on a build that held the batch and the packing list together (2026-12-14). The base moved since (#924, #925); this plan re-runs the gates, not the live QA.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | be | BE | migration | rename `apps/api/prisma/migrations/20261214080123_tracking_production_batches` to `20261214130000_tracking_production_batches`; `apps/api/src/test/migration/purchase-production-batches.migration.test.ts`; two review and QA docs | `backend-database` | `NODE_ENV=test bun test --serial src/test/migration/purchase-production-batches.migration.test.ts`; `migrate deploy` on a fresh database; `test:migration` | – |

| T2 | fe | FE | ui | `apps/web/src/features/purchase/po/components/form/po-charges-editor.tsx`, `apps/web/src/components/ui/form/date-picker.tsx`, `apps/web/src/features/purchase/po/components/actions/request-correction-rows.tsx`, `apps/web/src/test/components/ui/form/date-picker.test.tsx`, `apps/web/src/test/purchase/po/components/request-correction-dialog.test.tsx` | `frontend-ui`, `frontend-design`, `frontend-testing` | `bun run --cwd apps/web gate`; `test:ui`; web build; visual: the open sheet and the dialog in the browser (screenshots `FIX-*.png` under `.design-board/qa/onepr/shots/`) | – |

| T3 | be, fe | BE, FE | contract, service, ui | `packages/shared/src/purchase/tracking/tracking.schema.ts`, `apps/api/src/modules/application/purchase/tracking/{tracking.service,tracking.shared}.ts`, `internal/production-batch.shared.ts`, `apps/api/src/modules/application/qc/incoming/incoming.service.ts`, the files of the fixes (a) to (g) under `apps/web/src/features/purchase/` and `apps/web/src/features/qc/incoming/`, and their tests | `backend-endpoint`, `backend-testing`, `frontend-ui`, `frontend-testing` | tests first (RED for the lock and the search); API gate; shared gate; web gate; `test:ui`; build; live QA again (S1 to S7) until every step passes | – |

Finish: push + PR to `main`.

## Execution Context

- Plan approved: user, 2026-12-14 ("push jadi 1 PR")
- Execution mode: 1
- Transport: inline (this session)
- GitHub tracking: no
- Executor: claude:sonnet-5-5 (this session)
- Code reviewer: none for the integration (each source branch had a Codex CODE review APPROVED)
- Finish: push + PR to `main`
- Team mode: team
- Positions: SA=n/a; ARC=Mikael Aditya N; BE=Mikael Aditya N; FE=Mikael Aditya N; QA=n/a

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| task | T1 | claude:sonnet-5-5 | 9404e4b47 → branch head | `migrate deploy` on two fresh databases (order ok); `test:migration` 627 pass; 7 changed API test files and 39 fixture-user files (tracking, payment, term-document, amend) all pass one by one | 0 | batch migration renamed to `20261214130000` (L138); references updated in its test, the QA report, and the security evidence |
| verify | – | claude:sonnet-5-5 | branch head | `check:bun`; shared gate 2462 pass; `check:parity --strict` 0 error; API gate 0 fail; web gate 4827 pass; `test:ui` 4200 pass; web build ok; `typecheck:scripts` 0 error; `test:scripts` 260 pass; `check:workflow` 0 error; `check:security` PASS (76 changed files, 2 security scopes) | 0 | merges conflict only in `docs/prd/README.md`; the PRD termin-tracking row got the status prefix `implemented;` (the same fix as staging PR #926; it made `test:scripts` fail on main) |
| task | T2 | claude:sonnet-5-5 | c9be60371 → cf08e862c | `bun run --cwd apps/web gate` (4827 logic tests, arch, typecheck); `test:ui` 4203 pass; web build ok; new tests: `DatePickerField` (2) and the correction dialog without a native date input (1); `check:security` PASS (82 changed files) | 0 | visual check in the browser on the QA clone: the sheet row is 543px wide with four labeled fields in two columns and no overflow; the correction dialog shows `Pilih tanggal` (0 native date inputs). Evidence: `.design-board/qa/onepr/shots/FIX-after.png`, `FIX-charges-panel.png`, `FIX-correction-date.png`. The outlet view filter keeps its native date input (another module, not in this PR). no lesson |

| task | T3 | claude:sonnet-5-5 | 3cdec0913 → 991fe9107 | RED then GREEN: batch in delivery (service 33 pass, helpers 20 pass), QC incoming PO search (16 pass), UI tests for the locked row, Siap kirim, titles, approval labels, quantity formats; API gate 0 fail; shared gate 2462 pass; web gate 4829 pass; `test:ui` 4211 pass; web build ok; `check:parity --strict` 0 error; `test:migration` 627 pass; live QA round 2 S2 to S7 on a clone database: every step PASS (locked batch seen in the UI and refused 422 by the API), findings left on purpose are listed in the Record | no lesson: one rule from the user (shipped production is read only), no incident |
