# Plan: item stock S7c1 — transfer on items, GOOD only

Date: 2026-12-04 · Branch: `feature/item-stock-s7c-v2` (flow §2.0) · Tier: Full
Modules: [item stock](../modules/warehouse/item-stock/README.md), [transfer](../modules/warehouse/transfer/README.md) · ADR: [0025](../architecture/0025-item-stock-transfer-reservations-and-opname-shortage.md)

## Change brief

S7c1 moves warehouse transfer to item stock. Every new transfer is an item document (README BR49). A draft reserves its GOOD quantity at the source (BR50–BR52). Send posts the prepared quantity to "Dalam Perjalanan" and releases the rest (BR11). A cancel-permission holder can lower a reservation with a reason (BR54). Other outbound item postings check Tersedia (BR53). The Daftar and the Detail Gudang tab show Dipesan, Tersedia, and Kurang (BR55); the picker reads item stock (BR56).

Design: item-stock `ui.md` → S7c1 delta; item-stock `data.md`, `api.md`, `flow.md` → S7c1 sections; transfer `data.md`, `api.md`, `flow.md` → S7c1 sections; ADR 0025 (D3 narrowed to GOOD, D8 to item documents only). SOP decisions 40–47.

Non-goals: S7c2 (opname, Warehouse freeze, shortage hold; own branch after this one merges). REJECT transfers and the RETURN condition (Follow-up 3). New FG or RM documents; legacy draft stock validation SV1–SV4. Reservation expiry. Outlet stock.

## Per position

Hand-off order: SA → ARC → BE / FE → ARC (records) → QA (`docs/team.md` → Hand-offs).

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Mikael | T1–T3 | Ready (2026-12-04); SA hand-off note at `a4a2b8244` | ARC (Mikael) |
| ARC | Mikael | T4–T6, T23–T24 | Start bundle approved, `self-review ARC` row, contract SHA with `packages/shared gate` green. Records: module docs `implemented`, PRD row, Postman | BE (Mikael), FE (Mikael); later QA (Mikael) |
| BE | Mikael | T7–T15 | `be` tasks in the ledger, affected tests and API type check green, security self-review, track branch merged | ARC (Mikael) for records |
| FE | Mikael | T16–T22 | `fe` tasks in the ledger, affected tests and web type check green, security self-review, track branch merged | ARC (Mikael) for records |
| QA | Mikael | T25–T28 | CODE branch review `APPROVED`, QA report PASS, no open high or medium finding, sign-off | User (end stop) |

The full gate (`backend-verify`, `frontend-verify`) runs once on the final commit in `branch-finish` §2. It is not a task.

## Tasks

Task counts: docs T1–T3, T23–T24 (5); contract T4–T6 (3); be T7–T15 (9); fe T16–T22 (7); qa T25–T28 (4). Total 28.

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery, design part A | `docs/modules/warehouse/item-stock/README.md` (S7c v2 rows), `docs/modules/warehouse/item-stock/ui.md` (S7c1 delta), `docs/modules/warehouse/transfer/ui.md` (pointer) | `feature-discovery`, `module-documentation`, `frontend-design` | – | Ready 2026-12-04 (user, twice: `3d537e0a0`, `c78ac6ab9`); ui requirements `a4a2b8244` | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`, copied from the SA hand-off note (`a4a2b8244`) | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | SA hand-off note at `a4a2b8244`; issue #703 closed; #704 commented; boundary question answered "1" | T2 |
| T4 | contract | ARC | migration, shared contract | `apps/api/prisma/schema.prisma`; new `apps/api/prisma/migrations/<ts>_item_stock_s7c1_transfer/migration.sql`; new `apps/api/src/test/migration/item-stock-s7c1.migration.test.ts`; `apps/api/src/test/migration/item-stock.migration.test.ts` and `apps/api/src/test/migration/warehouse-transfer-scope-supply.migration.test.ts` (constraint lists, L148); `apps/api/src/test/setup.ts` (reset order); `packages/shared/src/enums.ts` (`STOCK_DOMAIN`, `StockDomainEnumSchema`); `packages/shared/src/warehouse/transfer/transfer.schema.ts` and its `.schema.test.ts`; `packages/shared/src/warehouse/item-stock/stock/stock.schema.ts`, `packages/shared/src/warehouse/item-stock/tab/tab.schema.ts` and their tests | `backend-database`, `backend-dev-flow` | D03, D11, D13, H06, C01–C04 | N1. `bun run --cwd apps/api test:migration` green with the new migration test (fails first: the identity CHECK refuses an ITEM line with `rm_id`; the reserved CHECK refuses `reserved_qty > 0` on LEGACY and on REJECT; every old row is LEGACY); `bun run --cwd packages/shared gate`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` (errors only in the callers listed in the T6 hand-off, L247) | T5 |
| T5 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: plan checklist; every endpoint has a consumer; every `ui.md` data name has a source | T3 |
| T6 | contract | ARC | hand-off | – | none (hand-off) | – | Contract SHA; caller type errors listed per track; PRD row `contract-locked`, `Next: BE, FE`; #704 closed, #705 and #706 commented. ARC stops | T4 |
| T7 | be | BE | lib (ledger reservations) | `apps/api/src/lib/item-stock-ledger.ts`; `apps/api/src/test/lib/item-stock-ledger.test.ts`; `apps/api/src/test/warehouse/item-stock/stock.adjust.test.ts`; `apps/api/src/test/warehouse/item-stock/reject/` (one new case file) | `backend-database`, `backend-testing` | A08, D03, D13, D14, S10, T07 | N2. `bun run --cwd apps/api test:serial src/test/lib/item-stock-ledger.test.ts src/test/warehouse/item-stock/stock.adjust.test.ts src/test/warehouse/item-stock/reject` (fails first: AC107, GOOD 10 Dipesan 8, adjust OUT 3 → 400 `STOCK_INSUFFICIENT` with `available_qty` 2, OUT 2 ok; reject 1 refused; a reservation entry writes no movement; Send-style entry with `consumes_reservation` releases the whole line); `bun run --cwd apps/api typecheck` | T6 |
| T8 | be | BE | service (item stock reads) | `apps/api/src/modules/application/warehouse/item-stock/stock/{stock-read.shared,stock-report.shared,stock.service}.ts`; `apps/api/src/modules/application/warehouse/item-stock/tab/tab.service.ts`; tests `apps/api/src/test/warehouse/item-stock/{stock.list,stock.report,stock.summary,tab}.test.ts` | `backend-database`, `backend-testing`, `export-csv`, `print-report` | D02, D09, H04, T09 | `bun run --cwd apps/api test:serial src/test/warehouse/item-stock/stock.list.test.ts src/test/warehouse/item-stock/stock.report.test.ts src/test/warehouse/item-stock/stock.summary.test.ts src/test/warehouse/item-stock/tab.test.ts` (fails first: AC110 GOOD 10 Dipesan 8 → reserved 8, Tersedia 2, Kurang 0 on list, tab, CSV, print; AC104 derived-value unit cases; the two-Warehouse sum of N4; Ringkasan Tersedia null for a past range); typecheck | T7 |
| T9 | be | BE | service (item transfer create, edit, options) | `apps/api/src/modules/application/warehouse/transfer/transfer.service.ts`; new `apps/api/src/modules/application/warehouse/transfer/internal/transfer-item.shared.ts`; `apps/api/src/modules/application/warehouse/transfer/internal/transfer.shared.ts`; `apps/api/src/test/fixtures/transfer.ts`; new tests `apps/api/src/test/warehouse/transfer/transfer.item-draft.service.test.ts` | `backend-module`, `backend-database`, `backend-testing` | A04, A05, D03, D09, D14, S10, S11, T07, T08 | N3. `bun run --cwd apps/api test:serial src/test/warehouse/transfer/transfer.item-draft.service.test.ts src/test/warehouse/transfer/transfer.draft.service.test.ts` (fails first: AC101 chain 6 → 8 → refused 11 → T2 3 refused, 2 ok; AC102 REJECT and HOLD lines refused with 422; AC14 RM item into FG-type Warehouse accepted, route invalid 400; AC33 FG item on RM document refused; AC111 options show GOOD 2, not the old 100; AC122 line holds `item_id`, old record unchanged; replay returns the stored response); typecheck | T7 |
| T10 | be | BE | service (item transfer lifecycle) | `transfer.service.ts` (submit, cancel, prepare, request-send, send, receipt, return, loss for ITEM); `transfer-item.shared.ts`; new tests `apps/api/src/test/warehouse/transfer/transfer.item-lifecycle.service.test.ts` | `backend-module`, `backend-database`, `backend-testing` | A04, D03, D12, D14, S10, S11, S13, T07, T08 | `bun run --cwd apps/api test:serial src/test/warehouse/transfer/transfer.item-lifecycle.service.test.ts src/test/warehouse/transfer/transfer.posting.service.test.ts` (fails first: AC12 send 6 → source 4, transit 6, transit Tersedia 0, receive → destination +6; AC105 prepare 5 of Dipesan 8, send → on hand 5, Dipesan 0, Tersedia 5, prepared 9 refused 422; AC106 cancel releases 8, no movement, second cancel refused; AC109 submit with Dipesan 0 → 409 `STOCK_TRANSFER_NOTHING_RESERVED`; movements carry `stock_transfer_id`); typecheck | T9 |
| T11 | be | BE | endpoint (reservation reduction) | `transfer.service.ts` (reduce); `transfer.controller.ts`; `transfer.route.ts`; `apps/api/src/modules/application/warehouse/transfer/transfer.schema.ts` (re-export); tests `apps/api/src/test/warehouse/transfer/transfer.reduction.service.test.ts`, `transfer.routes.test.ts` | `backend-endpoint`, `backend-auth`, `backend-testing` | A01, S01, S02, S05, S11, D12, H02, T02, T08 | `bun run --cwd apps/api test:serial src/test/warehouse/transfer/transfer.reduction.service.test.ts src/test/warehouse/transfer/transfer.routes.test.ts` (fails first: AC108 8 → 6 with reason, event `details`, activity log; 4 → 422 `STOCK_TRANSFER_RESERVATION_BELOW_PREPARED`; no reason → 422; prepare-only key → 403; no token → 401; out-of-scope source → 403 `STOCK_TRANSFER_SCOPE_FORBIDDEN`; LEGACY → 409 `STOCK_TRANSFER_DOMAIN_INVALID`; AC109 lower to 0; replay returns the stored response); typecheck | T10 |
| T12 | be | BE | service (legacy branch, guards) | `transfer.service.ts` and `transfer-next-steps.shared.ts` (LEGACY paths unchanged, ITEM next steps); `apps/api/src/modules/application/warehouse/warehouse.service.ts` (type guard filter, `:165-182`); `apps/api/src/modules/application/item/shared/item-trash.shared.ts` (reasons); tests `apps/api/src/test/warehouse/transfer/transfer.legacy.service.test.ts` (new), `apps/api/src/test/item/item-stock-delete-guard.test.ts` | `backend-module`, `backend-database`, `backend-testing` | A04, D11, H06, T01 | `bun run --cwd apps/api test:serial src/test/warehouse/transfer/transfer.legacy.service.test.ts src/test/warehouse/transfer/transfer.my-tasks.service.test.ts src/test/item/item-stock-delete-guard.test.ts` (fails first: AC100 a LEGACY document reads and sends through the old ledger; a LEGACY create is refused by the schema; soft Trash of an item in an open ITEM transfer → 409 `ITEM_HAS_ACTIVE_TRANSFER`; permanent delete skips an item with transfer history; a Warehouse type change ignores ITEM transfers); typecheck | T10 |
| T13 | be | BE | tests (race) | new `apps/api/src/test/warehouse/transfer/transfer.item-race.test.ts` | `backend-testing` | D12, D14, S11, T07, T08 | `bun run --cwd apps/api test:serial src/test/warehouse/transfer/transfer.item-race.test.ts` (RED by mutation, N5): AC103 and AB9, two drafts of 6 against Tersedia 10 → one wins; AB28, parallel cancel and reduce release once; one held-lock race on create versus adjust OUT (L381); typecheck | T11, T12 |
| T14 | be | BE | self-review | `docs/reviews/2026-12-04-item-stock-s7c1-be-security.md` | `backend-security-review` | – | Affected tests and `bun run --cwd apps/api typecheck` green; evidence file (`Skill`, `Scope` with `apps/api`, `Status: PASS`, L240); covers S05, S10, S11, S13, IDOR on `line_id` (lines of another transfer refused); ledger row `self-review BE` | T13, T8 |
| T15 | be | BE | hand-off | – | none (hand-off) | – | Track branch `feature/item-stock-s7c-v2-be` merged after its CODE track review is `APPROVED`; next ARC (Mikael). BE stops | T14 |
| T16 | fe | FE | api-client | `apps/web/src/features/warehouse/transfer/{transfer.service,transfer.queries,use.transfer,transfer-form.schema}.ts`; `apps/web/src/features/warehouse/item-stock/stock/stock.service.ts`, `apps/web/src/features/warehouse/item-stock/tab/tab.service.ts` (types only if needed); tests `apps/web/src/test/warehouse/transfer/{transfer.service,transfer-form.schema}.test.ts`, `use.transfer.test.tsx` | `frontend-api-client`, `frontend-forms`, `frontend-testing` | FA02, FA03, FT02, FF02, FS10, FQ01 | `bun run --cwd apps/web test:logic src/test/warehouse/transfer` (fails first: create sends `item_id` lines and the chosen `entity_type`, no default; item options query sends `entity_type` and source; the reduction hook `useActionReduceTransferReservation` posts `lines`, `reason`, `expected_version`, `idempotency_key` with one key per dialog open; exact `apiFetch` call list); typecheck | T6 |
| T17 | fe | FE | ui, form (create and edit wizard) | `apps/web/src/features/warehouse/transfer/components/{transfer-form,transfer-form-layout}.tsx`; tests `apps/web/src/test/warehouse/transfer/components/transfer-form*.test.tsx` | `frontend-forms`, `frontend-design`, `frontend-ui`, `frontend-testing` | DS-F05, DS-M03, DS-W01, FF01, FF06, FU04 | `bun run --cwd apps/web test:ui src/test/warehouse/transfer/components` (fails first: "Jenis barang" empty with placeholder, source and Barang disabled until chosen; fixed "Good" label; "Tersedia: n" under each quantity; a 400 `STOCK_INSUFFICIENT` maps to the quantity field "Melebihi stok tersedia (Tersedia: n)"; empty state texts); `visual: /warehouse/transfer/new` | T16 |
| T18 | fe | FE | ui, form (list, detail, dialog, prepare) | `apps/web/src/features/warehouse/transfer/components/{transfer-list-table,transfer-detail,transfer-detail-sections,transfer-prepare}.tsx`; new `apps/web/src/features/warehouse/transfer/components/transfer-reduce-dialog.tsx`; `transfer.labels.ts`; tests in `apps/web/src/test/warehouse/transfer/components/` | `frontend-forms`, `frontend-design`, `frontend-ui`, `frontend-testing` | DS-B01–DS-B05, DS-F04, DS-M03, DS-W01, FF01, FS10, FA08 | `bun run --cwd apps/web test:ui src/test/warehouse/transfer/components` (fails first: badge "Stok lama" on a LEGACY row and detail; "Dipesan" column; "Kurangi reservasi" hidden without the write key or after Send; dialog rows, required "Alasan", below-prepared field error, toast "Reservasi dikurangi"; prepare input capped at Dipesan); `visual: /warehouse/transfer/$slug` | T16 |
| T19 | fe | FE | ui (item stock screens) | `apps/web/src/features/warehouse/item-stock/stock/components/{stock-columns,stock-daftar,stock-adjust-form,stock-report-buttons}.tsx`; `apps/web/src/features/warehouse/item-stock/tab/components/` (columns file); `apps/web/src/features/warehouse/item-stock/reject/components/reject-form.tsx`; tests in `apps/web/src/test/warehouse/item-stock/{stock,tab,reject}/` | `frontend-ui`, `frontend-design`, `frontend-testing`, `export-csv` | DS-G02, DS-G03, DS-T02, FU04 | `bun run --cwd apps/web test:ui src/test/warehouse/item-stock` (fails first: AC110 group "Good" Saldo 10, Dipesan 8, Tersedia 2; red "Kurang 2" line when shortage 2; Detail Gudang tab same; adjust "Keluar" and reject show "Tersedia: n"); `visual: /warehouse/item-stock/rm` | T16 |
| T20 | fe | FE | tests (screen check) | – | `frontend-testing`, `frontend-design` | L230, L135 | Check each `ui.md` S7c1 Elements row, Screen design decision, and Permission matrix line (8 rows × 5 columns) against the components; one ledger line per row. `bun run --cwd apps/web gate` green. `bun scripts/check-parity.ts --strict` exit 0 after the BE merge | T17, T18, T19 |
| T21 | fe | FE | self-review | `docs/reviews/2026-12-04-item-stock-s7c1-fe-security.md` | `frontend-security-review` | – | Affected tests and `bun run --cwd apps/web typecheck` green; evidence file (`Status: PASS`, L240); covers the permission layers, the idempotency key lifecycle (FS10, FS12), no client authority on Tersedia; ledger row `self-review FE` | T20 |
| T22 | fe | FE | hand-off | – | none (hand-off) | – | Track branch `feature/item-stock-s7c-v2-fe` merged after its CODE track review is `APPROVED`; next ARC (Mikael). FE stops | T21 |
| T23 | docs | ARC | docs (records) | `docs/modules/warehouse/item-stock/{README,ui,data,api,flow}.md`, `docs/modules/warehouse/transfer/{data,api,flow}.md` (S7c1 `planned` → `implemented`), `docs/prd/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json`, `docs/lessons/` | `module-documentation`, `lessons-learned` | – | Links resolve; S7c1 rows `implemented`; PRD row `qa`, `Next: QA`; `bun run --cwd apps/api postman:validate`; `bun .agents/skills/lessons-learned/scripts/lessons.ts check` | T15, T22 |
| T24 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit; next QA (Mikael). ARC stops | T23 |
| T25 | qa | QA | black box | `docs/qa/2026-12-04-item-stock-s7c1.md` → Black box | `frontend-testing`, `backend-testing` | – | One BB case per AC12, AC14, AC33, AC99–AC111, AC122 and per AB9, AB25, AB27, AB28, with negative, boundary, and permission cases (the user with only the prepare key; an out-of-scope source); QA creates its own items and balances (weak point 5); every row PASS | T24 |
| T26 | qa | QA | white box | `docs/qa/2026-12-04-item-stock-s7c1.md` → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | One WB row per BR11, BR12, BR30 (create closure), BR31, BR49–BR56 and per SOP 40–47 with `path:line` and its test; security evidence files PASS; CODE branch review `APPROVED` | T24 |
| T27 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`; QA final review round `APPROVED` | T25, T26 |
| T28 | qa | QA | hand-off | `docs/qa/2026-12-04-item-stock-s7c1.md` → Sign-off | none (hand-off) | – | QA sign-off, then `branch-finish`, end stop to the user. QA stops | T27 |

T4 is the contract lock: one task and one commit (L111). It adds columns with defaults, one enum, and optional response fields; the create and edit request change is breaking by design (BR49) and its callers are listed in the T6 hand-off.

Notes (only decisions a skill template cannot show):

- N1 (contract content, T4): schema and CHECKs of transfer `data.md` → S7c1 and item-stock `data.md` → S7c1. The CHECK `stock_transfer_items_entity_check` (`migrations/20261122150100_stock_transfers/migration.sql:342`) is dropped and replaced by `stock_transfer_items_identity_check` (L261). Response fields are optional in the lock (L212). Shared request: `entity_type` required on create; ITEM lines `{ item_id, qty, stock_condition? }` with literal `GOOD`; `RequestStockTransferReservationReductionSchema` with an unrefined base export for the dialog form (L397).
- N2 (ledger, T7): present code checks only `qty >= 0` (`item-stock-ledger.ts:276-283`). T7 adds `reserve_delta`, `consumes_reservation`, `changeItemStockReservations`, and the per-key rule `qty_after >= reserved_after` (item-stock `flow.md` → S7c1). The error keeps 400 `STOCK_INSUFFICIENT` (`item-stock-ledger.ts:65`).
- N3 (transfer lock order, T9–T12): transfer row → scope → replay → status and version → Warehouses `FOR SHARE` sorted → `items` `FOR UPDATE` sorted → balances (transfer `flow.md` → S7c1). LEGACY documents keep the present code path (`transfer.service.ts:287-544`) until they end (A30).
- N4 (Daftar sums, T8): a row's Tersedia and Kurang add the value of each listed STANDARD Warehouse; they are not computed from summed totals (ui.md → S7c1 delta).
- N5 (race tests, T13): these cases cover code of T9–T11, so RED comes from a mutation (remove the balance row lock, then restore it).

## Coverage map

| Rule or AC | Task and test |
|---|---|
| BR11, AC12 | T10 `transfer.item-lifecycle.service.test.ts` |
| BR12, AC14, AC33 | T9 `transfer.item-draft.service.test.ts`; T17 form test |
| BR30 (create closure), BR49, AC99, AC100 | T4 schema test; T12 `transfer.legacy.service.test.ts`; T18 badge test |
| BR31, AC122 | T9 |
| BR50, AC101, AC102, AC103 | T9; T13 race |
| BR51, AC104 | T8 unit cases |
| BR52, AC105, AC106 | T10 |
| BR53, AC107 | T7 |
| BR54, AC108, AC109 | T10 (submit), T11; T18 dialog test |
| BR55, AC110 | T8; T19 |
| BR56, AC111 | T9; T17 |
| AB9, AB28 | T13 |
| AB25 | T25 black box |
| AB27 | T10 |
| SOP 40–47 | T26 white box rows |

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | ARC (Mikael); executor PENDING | `feature/item-stock-s7c-v2` | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`, `apps/api/src/test/setup.ts`, `apps/api/src/test/migration/`, `packages/shared/src/enums.ts`, `packages/shared/src/warehouse/transfer/`, `packages/shared/src/warehouse/item-stock/stock/`, `packages/shared/src/warehouse/item-stock/tab/` | routes, services, `apps/web/` |
| be | BE (Mikael); executor PENDING | `feature/item-stock-s7c-v2-be` | `apps/api/src/lib/item-stock-ledger.ts`, `apps/api/src/modules/application/warehouse/transfer/`, `apps/api/src/modules/application/warehouse/item-stock/stock/`, `apps/api/src/modules/application/warehouse/item-stock/tab/`, `apps/api/src/modules/application/warehouse/warehouse.service.ts`, `apps/api/src/modules/application/item/shared/item-trash.shared.ts`, `apps/api/src/test/lib/item-stock-ledger.test.ts`, `apps/api/src/test/warehouse/transfer/`, `apps/api/src/test/warehouse/item-stock/`, `apps/api/src/test/fixtures/transfer.ts`, `apps/api/src/test/item/item-stock-delete-guard.test.ts`, `docs/reviews/2026-12-04-item-stock-s7c1-be-security.md` | `apps/web/`, `packages/`, `apps/api/prisma/` |
| fe | FE (Mikael); executor PENDING | `feature/item-stock-s7c-v2-fe` | `apps/web/src/features/warehouse/transfer/`, `apps/web/src/features/warehouse/item-stock/stock/`, `apps/web/src/features/warehouse/item-stock/tab/`, `apps/web/src/features/warehouse/item-stock/reject/components/reject-form.tsx`, `apps/web/src/test/warehouse/transfer/`, `apps/web/src/test/warehouse/item-stock/`, `docs/reviews/2026-12-04-item-stock-s7c1-fe-security.md` | `apps/api/`, `packages/` |
| docs | ARC (Mikael), orchestrator session | `feature/item-stock-s7c-v2`, after the tracks merge | `docs/modules/warehouse/item-stock/`, `docs/modules/warehouse/transfer/`, `docs/prd/README.md`, Postman collection, `docs/lessons/`, the plan's ledger | `apps/*/src/`, `packages/` |
| qa | QA (Mikael) | `feature/item-stock-s7c-v2`, after the records commit | `docs/qa/2026-12-04-item-stock-s7c1.md`, its review records in `docs/reviews/`, the plan's ledger | `apps/`, `packages/`, `docs/modules/` |

No path is in two rows. The FE track reuses `DataTable`, the dialog pattern of `transfer-decision-dialog.tsx`, and the stock column helpers; a missing primitive stops the worker with `Outcome: checkpoint` (§6.3).

## Execution Context

- Tier: Full. Run shape: pipeline. Transport: orca. Orchestrator: claude:claude-opus-5-5 (medium).
- Team mode: team. Positions: SA=Mikael; ARC=Mikael; BE=Mikael; FE=Mikael; QA=Mikael.
- Doc author: claude:haiku (subagents). Doc reviewer: codex:gpt-6-luna medium.
- Execution mode: `PENDING`.
- Contract executor (ARC): `PENDING` (user roster 2026-12-04 proposes claude:sonnet-5.5). be executor (BE): `PENDING` (roster proposes claude:sonnet-5.5). fe executor (FE): `PENDING` (roster proposes codex:gpt-6.1-terra, short `$skill` specs, L391).
- Code reviewer: `PENDING` (roster proposes be codex:gpt-6-luna medium in slices of at most 5 files; fe claude:claude-opus-5-5 medium).
- QA executor: `PENDING` (roster proposes claude:haiku). QA final review: `PENDING` (roster proposes codex:gpt-6-luna medium).
- Review cap: 5 per stage (Full). Finish: `PENDING`. GitHub tracking: yes (milestone #62).
- QA report: `docs/qa/2026-12-04-item-stock-s7c1.md`. QA scope: black box AC12, AC14, AC33, AC99–AC111, AC122, AB9, AB25, AB27, AB28; white box BR11, BR12, BR30 (create closure), BR31, BR49–BR56, SOP 40–47. AC104 is a unit case.
- Contract SHA: `PENDING`. Fork SHA: `PENDING`. Base commit: `f8bfb412f`.
- Environment per track: `PENDING` (worktree databases and `.env` files are not set up yet).

## GitHub

- Milestone: #62 `item-stock-s7c-v2`
- Issues: SA #703 (closed), ARC #704, BE #705, FE #706, QA #707
- Branch cleanup: `PENDING`

## Ledger

Format and writer: `docs/ai-development-flow.md` §7.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:claude-opus-5-5 | `a4a2b8244` | `feature-design` step 6 part A | pass | SA hand-off note, README → Ready → "SA hand-off note, S7c1" |
| self-review ARC | – | claude:claude-opus-5-5 | `d80da47d4` | `feature-plan` checklist | pass | Every task has Owner, REQUIRED SKILL, Rules, Verification; groups end with self-review and hand-off; every endpoint has a consumer (`ui.md` S7c1 Elements); every `ui.md` data name has a source (item-stock and transfer `api.md` S7c1); no path in two ownership rows; contract first (T16 depends on T6); every S7c1 BR and AC maps to a task (Coverage map); 28 task rows with 9 cells each (L159) |
