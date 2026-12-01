# Plan: item stock live balance

Date: 2026-12-01 · Branch: `feature/live-stock` (flow §2.0) · Tier: Full
Approved: 2026-12-01, user (start bundle: module docs, ADR 0023, and this plan as one set; mode 1)
Modules: [item stock live balance](../modules/warehouse/item-stock-live/README.md) (delta of [item stock](../modules/warehouse/item-stock/README.md)); ADR [0023](../architecture/0023-live-stock-quantity-model.md)

## Change brief

Item stock keeps one balance row per item, Warehouse, condition, and month. This change keeps one live balance per
item, Warehouse, and condition (README BR1). The ledger is the history: a past balance is the sum of the signed
movements before that time (BR6, data.md → Data rules 3). The adjust loses its month (BR4). Daftar and the tab "Stok"
show the live balance (BR5). Ringkasan becomes a movement report: Saldo Awal, Masuk, Keluar, Saldo Akhir, Tersedia
(BR7, BR15). A new Kartu Stok page shows one item at one Warehouse and condition with the running balance (BR16–BR18).
The menu entries become "Stok Finish Goods" and "Stok Raw Material" (BR20), and the filter rows get a fixed layout
(BR21, L388). ADR 0023 fixes the stock quantity model (on hand, reserved, available) for the later modules (BR9, BR10).
One migration collapses the month rows on staging (BR8). Non-goals: the old FG and RM stock (BR14), a reserved column,
item opname (S7c), back-dated postings, a period lock (BR19), outlet stock, the removal of the old menus.

## Per position

Hand-off order: SA → ARC → BE / FE → ARC (records) → QA (`docs/team.md` → Hand-offs). One holder holds every position.

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Mikael | T1–T3 | Ready stop passed (2026-12-01); SA hand-off note with the self-review (`6af3fddd9`) | ARC (Mikael) |
| ARC | Mikael | T4–T6, T19–T20 | Start bundle approved, `self-review ARC` row, contract SHA with `packages/shared gate` green. Records: module docs `implemented`, parent docs merged, PRD row, Postman, the L388 rule | BE (Mikael), FE (Mikael); after T19: QA (Mikael) |
| BE | Mikael | T7–T12 | `be` tasks in the ledger, affected tests and API type check green, security self-review, track merged into `feature/live-stock` | ARC (Mikael) for records |
| FE | Mikael | T13–T18 | `fe` tasks in the ledger, affected tests and web type check green, security self-review, browser check, track merged | ARC (Mikael) for records |
| QA | Mikael | T21–T24 | CODE review `APPROVED`, QA report PASS, no open high or medium finding, sign-off | User (end stop) |

The full gate (`backend-verify`, `frontend-verify`) runs once on the final commit in `branch-finish` §2 (flow §1
principle 8). It is not a task.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/warehouse/item-stock-live/README.md`, `ui.md` | `feature-discovery`, `module-documentation` | – | Ready stop recorded (`810f09c3f`, `917b43180`); `ui.md` (`6af3fddd9`) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`, copied from README → Ready → SA hand-off | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | SA hand-off at `6af3fddd9`; issue #634 closed, #635 commented; boundary answer "Lanjutkan ke scope ARC" | T2 |
| T4 | contract | ARC | migration, shared contract | `apps/api/prisma/schema.prisma` (models `ItemStockBalance`, `ItemStockMovement`), `apps/api/prisma/migrations/20261201110538_item_stock_live/migration.sql`, `apps/api/src/test/migration/item-stock.migration.test.ts`, new `apps/api/src/test/migration/item-stock-live.migration.test.ts`, `packages/shared/src/warehouse/item-stock/stock/stock.schema.ts`, `stock.schema.test.ts`, `packages/shared/src/warehouse/item-stock/tab/tab.schema.ts`, `tab.schema.test.ts` | `backend-database`, `backend-endpoint`, `backend-testing` | D01, D11, D13, H01, H06, H07, S18 | One commit (L111), two phases (orchestrator O4, see N1, N2). From `apps/api`: `env DATABASE_URL=<contract dev db> bunx prisma migrate deploy`; same with `migrate status`; `bunx prisma generate`; `env DATABASE_URL=<contract test db> bunx prisma migrate deploy`; `bun run test:migration` (AC12, AC13 fail first). Then `cd packages/shared && bun test src/warehouse/item-stock` (fails first: AC4 body, summary and card shapes, range rules; BR19: a test asserts that no item stock request schema has a key named `period_month`, `occurred_on`, `posted_at`, or a date field); `bun run --cwd packages/shared gate`; `bun run check:parity`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` with errors only in the callers that N3 lists (flow §6.2 step 4) | T5 |
| T5 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: plan checklist; every endpoint has a consumer; every `ui.md` data name has a source | T3 |
| T6 | contract | ARC | hand-off | – | none (hand-off) | – | Contract SHA recorded; the N3 caller list with its type errors to BE and FE; PRD row `contract-locked`, `Next: BE, FE`. ARC stops until T12 and T18 | T4, T5 |
| T7 | be | BE | service (ledger) | `apps/api/src/lib/item-stock-ledger.ts`, `apps/api/src/test/lib/item-stock-ledger.test.ts`, `apps/api/src/test/warehouse/item-stock/stock.fixture.ts` | `backend-database`, `backend-testing` | D09, D12, D13, D14, S11, R013 | `bun run --cwd apps/api test:serial src/test/lib/item-stock-ledger.test.ts` (fails first: one live row per key, AC1, AC2, AC3, AC5 posting time, the `clock_timestamp` order of N4, the Data rules 2 sum check); `bun run --cwd apps/api typecheck` green for `src/lib/` | T6 |
| T8 | be | BE | endpoint (Daftar, tab, adjust, Daftar report, guards) | `apps/api/src/modules/application/warehouse/item-stock/stock/{stock-read.shared,stock-write.shared,stock-report.shared,stock.service,stock.controller}.ts`, `apps/api/src/modules/application/warehouse/item-stock/tab/tab.service.ts`, tests `apps/api/src/test/warehouse/item-stock/{stock.list,stock.adjust,stock.adjust.routes,stock.adjust.race,stock.report,stock.routes,tab,tab.routes,isolation}.test.ts`, `apps/api/src/test/item/{item-stock-delete-guard,item-stock-delete-guard.race}.test.ts`, `apps/api/src/test/item/retention/item-retention.test.ts`, `apps/api/src/test/warehouse/{warehouse.item-stock-guard,warehouse.item-stock-guard.race,warehouse.service}.test.ts` (the last three added after T7: they use the fixture `period` that T7 removed) | `backend-endpoint`, `backend-testing` | A01, S02, S11, D09, D05, T07 | `bun run --cwd apps/api test:serial src/test/warehouse/item-stock/ src/test/item/item-stock-delete-guard.test.ts src/test/item/item-stock-delete-guard.race.test.ts src/test/item/retention/item-retention.test.ts src/test/warehouse/warehouse.item-stock-guard.test.ts src/test/warehouse/warehouse.item-stock-guard.race.test.ts src/test/warehouse/warehouse.service.test.ts` (fails first: AC4, AC6, AC7, AC15, AC16, AB1, AB2, AB3); `bun run --cwd apps/api typecheck` green | T7 |
| T9 | be | BE | endpoint (Ringkasan movement report) | `stock-read.shared.ts`, `stock.service.ts`, `stock-report.shared.ts` (summary parts), tests `apps/api/src/test/warehouse/item-stock/{stock.summary,stock.report}.test.ts` | `backend-endpoint`, `backend-database`, `backend-testing`, `export-csv`, `print-report` | D09, D05, S18, T09 | `bun run --cwd apps/api test:serial src/test/warehouse/item-stock/stock.summary.test.ts src/test/warehouse/item-stock/stock.report.test.ts` (fails first: AC8, AC9, AC10, AC11, AC14, AC18, AC25 held-lock race between the statements, AB5, the statement count per request, see N5); `bun run --cwd apps/api typecheck` | T8 |
| T10 | be | BE | endpoint (Kartu Stok) | `stock-read.shared.ts` (card reads), `stock.service.ts`, `stock.controller.ts`, `stock.route.ts`, test `apps/api/src/test/warehouse/item-stock/stock.card.test.ts` | `backend-endpoint`, `backend-auth`, `backend-testing` | A01, S01, S02, S09, D09, D05, L389 | `bun run --cwd apps/api test:serial src/test/warehouse/item-stock/stock.card.test.ts` (fails first: AC19, AC20, AC21, AC22, AB4, 401, 403, 404, 422); `bun run --cwd apps/api typecheck`; `bun run --cwd apps/api build` (rpc types for the web) | T9 |
| T11 | be | BE | self-review | – | `backend-security-review` | – | Affected tests and `bun run --cwd apps/api typecheck` green; AC17: `git diff --stat <fork sha>..HEAD -- apps/api/src/lib/stock-ledger.ts apps/api/src/modules/application/inventory apps/api/src/modules/application/warehouse/stock apps/api/src/test/inventory` is empty (the old stock is untouched; its suites run in the full gate); evidence file `docs/reviews/2026-12-01-item-stock-live-be-security.md`; ledger row `self-review BE` | T10 |
| T12 | be | BE | hand-off | – | none (hand-off) | – | Track branch `feature/live-stock-be` merged into `feature/live-stock` after its CODE track review (codex:gpt-6-luna high) is `APPROVED`; next ARC (Mikael) for records. BE stops | T11 |
| T13 | fe | FE | api-client | `apps/web/src/features/warehouse/item-stock/stock/{stock.schema,stock.service,stock.queries,use.stock,stock-state,stock-report}.ts`, `apps/web/src/features/warehouse/item-stock/tab/{tab.service,tab.queries,use.tab}.ts`, new `apps/web/src/features/warehouse/item-stock/card/{card.service,card.queries,use.card,card-state}.ts`, tests `apps/web/src/test/warehouse/item-stock/stock/{stock.schema,stock.service,stock.queries,stock-state,stock-report,use.stock}.test.ts*`, `apps/web/src/test/warehouse/item-stock/tab/{tab.service,use.tab}.test.ts*`, new `apps/web/src/test/warehouse/item-stock/card/` | `frontend-api-client`, `frontend-route`, `frontend-testing` | FA02, FD04, FT02, FQ07 | `bun run --cwd apps/web test:logic src/test/warehouse/item-stock` (fails first: no `period_month` in Daftar, tab, adjust; summary fields; card query and the URL defaults of `ui.md` → URL state); `bun run --cwd apps/web typecheck` green | T6 |
| T14 | fe | FE | ui (Daftar, Ringkasan, tab, adjust, sidebar) | `apps/web/src/features/warehouse/item-stock/stock/components/{stock-daftar,stock-ringkasan,stock-columns,stock-adjust-form,stock-adjust-panel,stock-filter-dialog,stock-list-screen,stock-empty-state,stock-report-buttons}.tsx` (`stock-report-buttons` added after T13: it calls the changed report helpers), `apps/web/src/features/warehouse/item-stock/tab/components/{tab-section,tab-columns}.tsx`, `apps/web/src/components/layout/sidebar.config.ts`, tests `apps/web/src/test/warehouse/item-stock/stock/{stock-list,stock-adjust-panel,stock-load-error,stock-report-buttons}.test.tsx`, `apps/web/src/test/warehouse/item-stock/tab/tab-section.test.tsx`, `apps/web/src/test/layout/{sidebar-nav.test.tsx,sidebar.permissions.test.ts,warehouse-sidebar.test.ts}`, `apps/web/src/test/warehouse/components/detail.test.tsx` | `frontend-design`, `frontend-ui`, `frontend-forms`, `frontend-auth`, `frontend-testing` | DS-G01, DS-G02, DS-G04, DS-F04, DS-W01, F001, FU04, L388 | `bun run --cwd apps/web test:ui src/test/warehouse/item-stock src/test/layout src/test/warehouse/components/detail.test.tsx` (fails first: AC6, AC7, AC14 Ringkasan columns, AC23 labels, the SKU links, the tab link only with the read key); `bun run --cwd apps/web typecheck`; Fiori checklist of `frontend-design` per screen (Daftar, Ringkasan, tab, Adjust panel, sidebar) in the ledger row, each line with its reference section (N6); visual: `/warehouse/item-stock/fg` Daftar and Ringkasan at 390 px and 1280 px (AC24, browser check with the user's yes, FQ06) | T13 |
| T15 | fe | FE | route, ui (Kartu Stok) | new `apps/web/src/app/(application)/warehouse/item-stock/{fg,rm}/$itemId/kartu-stok.tsx`, new `apps/web/src/features/warehouse/item-stock/card/components/`, `apps/web/src/routeTree.gen.ts`, tests `apps/web/src/test/warehouse/item-stock/card/`, `apps/web/src/test/warehouse/item-stock/stock/item-stock-routes.test.ts` | `frontend-route`, `frontend-design`, `frontend-ui`, `frontend-auth`, `frontend-testing` | FD04, FR01, DS-F01, DS-G02, DS-G06, FU04 | `bun run --cwd apps/web test:ui src/test/warehouse/item-stock/card` and `test:logic` for the route guard (fails first: AC19, AC20, AC21 pager and range error, AC22 Warehouse choice, the 404 states); `bun run --cwd apps/web typecheck`; `bun run --cwd apps/web build`; Fiori checklist of `frontend-design` for the Kartu Stok page in the ledger row (N6); visual: the Kartu Stok page at 390 px and 1280 px | T14 |
| T16 | fe | FE | tests (screen check) | – | `frontend-testing`, `frontend-design` | L230, L390 | Check each `ui.md` Elements row, Screen design decision, Fiori reference row, and permission matrix line against the components; record the result in the ledger; `bun scripts/check-parity.ts` (warnings only before the merge, flow §6.2) | T15 |
| T17 | fe | FE | self-review | – | `frontend-security-review` | – | Affected tests and `bun run --cwd apps/web typecheck` green; evidence file `docs/reviews/2026-12-01-item-stock-live-fe-security.md`; ledger row `self-review FE` | T16 |
| T18 | fe | FE | hand-off | – | none (hand-off) | – | Track branch `feature/live-stock-fe` merged into `feature/live-stock` after its CODE track review (codex:gpt-6-luna high) is `APPROVED`; next ARC (Mikael) for records. FE stops | T17 |
| T19 | docs | ARC | docs | `docs/modules/warehouse/item-stock-live/`, `docs/modules/warehouse/item-stock/{README,ui,data,api,flow}.md` (rows of the banner), `docs/architecture/0023-live-stock-quantity-model.md` (Accepted), `docs/architecture/README.md`, `docs/prd/README.md`, `docs/product-context.md` (the "Stok item" vocabulary row: live balance, Kartu Stok), `apps/api/docs/postman/erp-flamboyan.postman_collection.json`, `.agents/skills/frontend-ui/SKILL.md` (filter row rule, L388 guard), `.agents/skills/backend-database/SKILL.md` (snapshot rule, L389 guard), `.agents/skills/orchestrator/references/worker-spec.md` (fe spec quotes the `frontend-design` checklist, L390 guard), `docs/lessons/L388-monthpicker-width-in-filter-row.md`, `docs/lessons/L389-snapshot-for-multi-statement-reads.md`, `docs/lessons/L390-fe-spec-quotes-frontend-design.md`, `docs/lessons/L391-probe-pass-not-builder.md` (Guard lines), `.agents/skills/orchestrator/references/transports.md` (§4 rows: claude sonnet and codex gpt-6.1-terra probes, L391) | `module-documentation`, `lessons-learned` | – | Links resolve; status `implemented`; BR11 and BR19: `rg -n -e 'carry job' -e 'Mulai hitung' docs/modules/warehouse/item-stock/README.md` shows the parent BR11 row in the live-model wording of README BR11, and ADR 0023 has `Status: Accepted` with decisions 3 and 6 unchanged (`rg -n -e '^Status: Accepted' -e 'period lock' -e 'cut-off time' docs/architecture/0023-live-stock-quantity-model.md`); `bun run --cwd apps/api postman:validate`; `bun .agents/skills/lessons-learned/scripts/lessons.ts check`; `bun run check:workflow`; committed before the CODE branch review | T12, T18 |
| T20 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit; PRD `qa`, `Next: QA`; next QA (Mikael). ARC stops | T19 |
| T21 | qa | QA | black box | `docs/qa/2026-12-01-item-stock-live.md` → Black box | `frontend-testing`, `backend-testing` | – | One BB case per AC1–AC25 with negative, boundary, and permission cases; every row PASS (`docs/qa/README.md`) | T20 |
| T22 | qa | QA | white box | `docs/qa/2026-12-01-item-stock-live.md` → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | One WB row per BR1–BR21 with `path:line` and its test; security evidence files PASS; CODE branch review `APPROVED` | T20 |
| T23 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`; QA final review round `APPROVED` (`.agents/prompt-review.md` → Team mode) | T21, T22 |
| T24 | qa | QA | hand-off | `docs/qa/2026-12-01-item-stock-live.md` → Sign-off | none (hand-off) | – | QA sign-off; the migration rehearsal on a staging clone recorded (flow.md → Migration and rollout 2); then `branch-finish`; end stop. QA stops | T23 |

Notes:

- N1 (migration): the worker edits `schema.prisma` and stops; the main session writes the SQL with
  `bunx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script` (`migrate dev` refuses a
  non-interactive session, orchestrator O4). The worker then puts the data check and the delete of data.md → Data rules
  4 steps 1 and 2 before the generated `DROP` and `CREATE` statements, and keeps only the statements of that rule. The
  check is a `DO` block that raises an exception with the first differing key.
- N2 (contract lock is breaking): L212 asks for an additive lock. This change removes `period_month` by design (README
  BR1, BR4, BR5), so the lock cannot be additive. Flow §6.2 step 4 allows type errors in the caller files that the
  hand-off lists (N3). Each owning track fixes them in its first task (T7, T8 for `be`; T13 for `fe`).
- N3 (callers broken by the lock): `apps/api/src/lib/item-stock-ledger.ts`; `apps/api/src/modules/application/warehouse/item-stock/stock/{stock-read.shared,stock-write.shared,stock-report.shared,stock.service,stock.controller}.ts`;
  `apps/api/src/modules/application/warehouse/item-stock/tab/tab.service.ts`; the API tests of T7 and T8;
  `apps/web/src/features/warehouse/item-stock/**`; the web tests of T13. T4 records the exact `tsc` errors in its ledger row.
- N4 (movement time): `created_at` defaults to `clock_timestamp() AT TIME ZONE 'UTC'` (data.md → Columns). T7 tests two
  postings of one key where the first transaction starts earlier and commits later: the history order follows the lock.
- N5 (read cost, flow.md → Reads): T9 adds a test with 2,000 movements on one key that asserts the fixed statement count
  and the Ringkasan result. The BE self-review records `EXPLAIN` of the as-of statement on the track test database; it
  must use the index `(item_id, warehouse_id, stock_condition, created_at, id)`.
- N6 (SAP Fiori behavior, user at the start bundle, L390): every `fe` worker spec quotes the Checklist of
  `.agents/skills/frontend-design/SKILL.md` and names these files to read before the first UI edit:
  `references/floorplans.md` (list report), `references/list-and-table.md` (Filter row, Search, Row actions and navigation,
  Empty and loading states), `references/actions-and-messages.md`, `references/ux-writing.md`, `docs/DESIGN.md` → Screen Patterns, and
  `docs/modules/warehouse/item-stock-live/ui.md` → Fiori references. The worker records the checklist per screen in its
  report; the FE CODE reviewer (codex:gpt-6-luna high) checks it with the DS rules.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | ARC (Mikael); executor claude:sonnet medium | `feature/live-stock` | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`, `apps/api/src/test/migration/item-stock.migration.test.ts`, `apps/api/src/test/migration/item-stock-live.migration.test.ts`, `packages/shared/src/warehouse/item-stock/`. ARC keeps these after the lock (team mode) | `apps/web/`, `apps/api/src/` except the migration test |
| be | BE (Mikael); executor claude:sonnet high | `feature/live-stock-be` | `apps/api/src/lib/item-stock-ledger.ts` (§6.3 backend wiring `src/lib/`: one writer), `apps/api/src/modules/application/warehouse/item-stock/`, `apps/api/src/test/lib/item-stock-ledger.test.ts`, `apps/api/src/test/warehouse/item-stock/`, `apps/api/src/test/item/item-stock-delete-guard.test.ts`, `apps/api/src/test/item/item-stock-delete-guard.race.test.ts`, `apps/api/src/test/item/retention/item-retention.test.ts`, `apps/api/src/test/warehouse/warehouse.item-stock-guard.test.ts`, `apps/api/src/test/warehouse/warehouse.item-stock-guard.race.test.ts`, `apps/api/src/test/warehouse/warehouse.service.test.ts`, `docs/reviews/2026-12-01-item-stock-live-be-security.md` | `apps/web/`, `packages/`, `apps/api/prisma/` |
| fe | FE (Mikael); executor claude:sonnet high | `feature/live-stock-fe` | `apps/web/src/features/warehouse/item-stock/`, `apps/web/src/app/(application)/warehouse/item-stock/`, `apps/web/src/test/warehouse/item-stock/`, `apps/web/src/components/layout/sidebar.config.ts` (§6.3 frontend wiring: one writer), `apps/web/src/test/layout/`, `apps/web/src/test/warehouse/components/detail.test.tsx`, `apps/web/src/routeTree.gen.ts`, `docs/reviews/2026-12-01-item-stock-live-fe-security.md` | `apps/api/`, `packages/` |
| docs | ARC (Mikael), orchestrator session | `feature/live-stock`, after the tracks merge | `docs/modules/warehouse/`, `docs/architecture/`, `docs/prd/README.md`, `docs/product-context.md`, Postman collection, `.agents/skills/frontend-ui/SKILL.md`, `.agents/skills/backend-database/SKILL.md`, `.agents/skills/orchestrator/references/worker-spec.md`, `docs/lessons/`, the plan's ledger | `apps/*/src/`, `packages/` |
| qa | QA (Mikael) | `feature/live-stock`, after the records commit | `docs/qa/2026-12-01-item-stock-live.md`, its review records in `docs/reviews/`, the plan's ledger | `apps/`, `packages/`, `docs/modules/` |

No path is in two rows. `apps/web/src/features/warehouse/components/detail.tsx` does not change: the tab component owns
the SKU link.

## Execution Context

- Execution mode: `1` (Full execution; user, start bundle 2026-12-01)
- Transport: `orca` (Orca chat session; `orca status` app running, 2026-12-01)
- Orchestrator: claude:opus-5-5 (this session)
- Doc author: claude:opus-5-5 (this session)
- Doc reviewer: codex:gpt-6-luna, effort high
- Main executor (contract): claude:sonnet, effort medium (user, start-feature step 4)
- Parallel executors: `be = claude:sonnet, effort high (user, changed from haiku); fe = claude:sonnet, effort high (user, 2026-12-01, after `codex:gpt-6.1-terra` failed T13 twice; L391)`
- Per-position fields: `SA executor = claude:opus-5-5 (this session); Contract executor = claude:sonnet medium; be run shape = Orca worker in its own worktree; fe run shape = Orca worker in its own worktree; Code reviewer (branch) = codex:gpt-6-luna high; QA final reviewer = codex:gpt-6-luna high (user, start bundle)`
- Code reviewer: every track → codex:gpt-6-luna high (the `fe` builder became claude:sonnet; the earlier `fe` reviewer claude:sonnet would review its own family)
- Review cap: until `APPROVED` (user, start bundle 2026-12-01). The loop still stops on `BLOCKED` or a reviewer failure twice (flow §5)
- Finish: push + draft PR + CI check
- GitHub tracking: yes
- Team mode: team (`docs/team.md` at `origin/staging`)
- Positions: `SA=Mikael; ARC=Mikael; BE=Mikael; FE=Mikael; QA=Mikael`
- QA report: `docs/qa/2026-12-01-item-stock-live.md` (black box AC1–AC25, white box BR1–BR21)
- Contract SHA: `e98750f2a` (T4, 2026-12-01)
- Fork SHA: `PENDING`
- Base commit: `36a396421` (the approval commit)
- Environment per track (O3, 2026-12-01; every Redis index 3–15 on 6379 held keys, so the tracks use the throwaway test Redis on 6380, `redis-cli -p 6380 -n <n> dbsize` 0 before use, L105):

  | Owner | Worktree | Development database (`.env`) | Test database (`.env.test`) | Redis `.env` / `.env.test` | Command scope |
  |---|---|---|---|---|---|
  | contract (ARC) and the orchestrator O7 | `feature/live-stock` (this worktree) | `flamboyan_live_stock_contract` | `flamboyan_live_stock_contract_test` | 6380/12 / 6380/15 | `test:migration`, `test:serial` of the contract files; O7 reuses the slot |
  | be | `feature/live-stock-be` | `flamboyan_live_stock_be` | `flamboyan_live_stock_be_test` | 6380/11 / 6380/14 | `test:serial` of the `be` files |
  | fe | `feature/live-stock-fe` | – | – | – | Vitest only |

## GitHub

- Milestone: #56
- Phase issues: SA #634 (closed), ARC #635, BE #636, FE #637, QA #638
- Issues: contract #639, be #640, fe #641, docs #642
- Branch cleanup: ask after merge (repo setting `delete_branch_on_merge` off, memory note; `POLICY.md`)

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:opus-5-5 | `6af3fddd9` | `feature-design` step 6 part A | PASS | README → Ready → SA hand-off (ARC reopened BR18 later, D4) |
| launch | DESIGN r1 | codex:gpt-6-luna high | `2c16a5c65` | Orca worker-start, run `run_dae98b8b234d`, dispatch `ctx_f42862e2183f`, detached review worktree | 0 | worker_done |
| review-DESIGN | r1 | codex:gpt-6-luna high | `2c16a5c65` | `.agents/prompt-review.md` DESIGN | REVISE, `2c16a5c65`, 1 high 1 medium open → fixed in `bc32d717e` | `docs/reviews/2026-12-01-item-stock-live-design-r1.md` |
| review-DESIGN | r2 | codex:gpt-6-luna high | `bc32d717e` | delta `2c16a5c65..bc32d717e`, dispatch `ctx_465a7ba15c8a` | REVISE, `bc32d717e`, 1 medium open → fixed in `879cc6adc` | `docs/reviews/2026-12-01-item-stock-live-design-r2.md` |
| review-DESIGN | r3 | codex:gpt-6-luna high | `879cc6adc` | delta `bc32d717e..879cc6adc`, dispatch `ctx_9d9f8f95f482` | APPROVED, `879cc6adc`, 0 open | `docs/reviews/2026-12-01-item-stock-live-design-r3.md` |
| self-review ARC | – | claude:opus-5-5 | `879cc6adc` | `feature-plan` checklist | PASS | Every task has Owner, REQUIRED SKILL, Rules, Verification; groups in hand-off order with self-review and hand-off rows; AC1–AC25 and BR1–BR21 map to T4, T7–T10, T13–T16, T21–T22 (AC17 by T11 and the full gate; BR11 by T19; BR19 by T4 and T19, after PLAN r1 F1); no path in two ownership rows; §6.3 files (`src/lib/`, `sidebar.config.ts`, `routeTree.gen.ts`, schema, migrations, shared module) have one owner; every endpoint of api.md has a ui.md consumer; Execution mode `PENDING` |
| review-PLAN | r1 | codex:gpt-6-luna high | `e9b9f47bf` | `.agents/prompt-review.md` PLAN, dispatch `ctx_8f7c52b6f288` | REVISE, `e9b9f47bf`, 1 medium open → fixed in `3d1e3b2af` | `docs/reviews/2026-12-01-item-stock-live-plan-r1.md` |
| review-PLAN | r2 | codex:gpt-6-luna high | `3d1e3b2af` | delta `e9b9f47bf..3d1e3b2af`, dispatch `ctx_b9cbf8d1b114` | APPROVED, `3d1e3b2af`, 0 open | `docs/reviews/2026-12-01-item-stock-live-plan-r2.md` |
| review-PLAN | r3 | codex:gpt-6-luna high | `b1e468c7f` | delta `e98b79f53..b1e468c7f` (user Fiori revision), dispatch `ctx_553dce2a25f3` | APPROVED, `b1e468c7f`, 0 open | `docs/reviews/2026-12-01-item-stock-live-plan-r3.md` |
| launch | O3 probe | claude:sonnet (Claude 2.1.326, Orca 1.4.284) | `36a396421` | worker probe spec (`transports.md` §4), dispatch `ctx_a4faf72118b8`, worktree `probe-live-sonnet` | pass | commits `a3f1e0413`, `d6664a745`; bun, git, pg_isready, redis-cli exit 0; no file left |
| launch | O3 probe | codex:terra (Codex 0.172.0, Orca 1.4.284) | `36a396421` | same, dispatch `ctx_f41f8b8c4095` | fail | `modelUnavailable`: "Codex couldn't use the selected model" |
| launch | O3 probe | codex:gpt-6.1-terra medium | `36a396421` | same, dispatch `ctx_c49d9bb9525a`, worktree `probe-live-terra` | pass | commits `7b76149eb`, `2245a9c77`; every command exit 0 |
| launch | T4 phase A | claude:sonnet medium | `0a307be6f` → uncommitted | schema edit, dispatch `ctx_51d926cc5ae1` | 0 | `prisma format` 0 (reverted: it reformatted 7 other models), `prisma validate` 0. Forbidden command used: `git checkout` on `schema.prisma` to undo the format (spec said `git apply -R`); scope was its own edit only |
| task | T4 migration SQL | claude:opus-5-5 (orchestrator) | – | `bunx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script` on `flamboyan_live_stock_contract` | 0 | `prisma/migrations/20261201110538_item_stock_live/migration.sql`; holds 3 unintended `DROP INDEX` (L014) for phase B to remove |
| task | T4 contract lock | claude:sonnet medium | `778ecec2c` → `e98750f2a` | migrate deploy dev and test 0; `test:migration` 529 pass; shared item-stock 62 pass; `packages/shared gate` 2497 pass; `check:parity` 0; `turbo typecheck` 2 (N3 callers only, 95 lines: `/tmp/live-stock/T4-tsc-errors.txt`) | 0 | orchestrator rerun: shared item-stock 62 pass, `item-stock-live.migration.test.ts` 5 pass (AC12, AC13), `item-stock.migration.test.ts` 21 pass, `migrate status` up to date on the contract test DB. Worker gaps: skill files not read in full (stated); `schema.prisma` default written as `'UTC'::text` to match the Postgres normal form; ledger `src/lib/item-stock-ledger.ts` still writes `period_month` in raw SQL (no tsc error; T7 fixes it); extra callers `isolation.test.ts`, `item-stock-delete-guard.race.test.ts` are in T8 |
| hand-off | T6 | claude:opus-5-5 (ARC) | `e98750f2a` | contract SHA to BE (Mikael) and FE (Mikael); N3 caller errors in `/tmp/live-stock/T4-tsc-errors.txt` | – | PRD `contract-locked`, `Next: BE, FE` |
| launch | T7 | claude:sonnet high | `81744a049` | Orca worker-start, worktree `live-stock-be`, dispatch `ctx_9fc199790d5d`, spec `/tmp/live-stock/t7-spec.md` | 0 | worker_done succeeded |
| task | T7 service (ledger) | claude:sonnet high | `81744a049` → `c9066f2e8` | `test:serial src/test/lib/item-stock-ledger.test.ts` RED 1 (27 fail) → GREEN 0 (36 pass, 3 reruns); typecheck (8 GB heap) 107 errors, 0 in `src/lib/`, the T7 test, and the fixture; `check:conventions` 0 | 0 | orchestrator rerun: 36 pass, `period_month` absent from the ledger. Worker deviation: a Python in-place rewrite of the ledger file (spec: Edit). Found callers outside T8 files: `item-retention.test.ts`, `warehouse.item-stock-guard.race.test.ts`, `item-stock-delete-guard.test.ts` → added to T8. Behavior: two entries of one key in one posting fail the posting-group unique key (`STOCK_POSTING_CONFLICT`), as flow.md → Ledger states |
| launch | T13 | codex:gpt-6.1-terra medium | `81744a049` | Orca worker-start, worktree `live-stock-fe`, dispatch `ctx_824c0a85521b`, spec `/tmp/live-stock/t13-spec.md` | failed | the worker read several SKILL.md files in one command, the output was cut, and it reported `failed` with no change (tree clean). User: retry terra with guidance |
| launch | T13 retry | codex:gpt-6.1-terra medium | `81744a049` | dispatch `ctx_0339e43612e0`, spec `/tmp/live-stock/t13-retry-spec.md` (one file per read, 150 lines, implement before any `failed`) | failed | no file changed again (tree clean); lesson L391. User: fe executor → claude:sonnet high; fe code reviewer → codex:gpt-6-luna high |
| launch | T13 | claude:sonnet high | `81744a049` | dispatch `ctx_f300d2684d0d`, spec `/tmp/live-stock/t13-sonnet-spec.md` | 0 | worker_done succeeded |
| task | T13 api-client | claude:sonnet high | `81744a049` → `2fef26df1` | `test:logic src/test/warehouse/item-stock` RED (24 fail, 4 card files not loading) → GREEN 13 files 187 pass; warehouse logic 371 pass; `check:conventions` 0 error; `check:arch` 10 pass; typecheck 57 → 28 errors, all in T14 components and tests | 0 | orchestrator rerun: 187 pass. Found caller outside T14 files: `stock-report-buttons.tsx` → added to T14. Worker deviation: one test block rewritten with a Python script. `STOCK_PERIOD_INVALID` kept in the adjust replay codes (`use.stock.ts`): code review item |
| launch | T8 | claude:sonnet high | `c9066f2e8` | dispatch `ctx_dffb059c3dfb`, spec `/tmp/live-stock/t8-spec.md` | 0 | worker_done succeeded |
| task | T8 endpoint (Daftar, tab, adjust, Daftar report, guards) | claude:sonnet high | `c9066f2e8` → `a24cc4cd0` | T8 test set 271 pass, 15 fail (all Ringkasan, T9); typecheck 15 errors in `stock.summary.test.ts` only; `check:conventions` 0; `check:arch` 80 pass | 0 | orchestrator rerun: `stock.list`, `stock.adjust`, `stock.adjust.race`, `tab`, `item-retention` 81 pass. RED was a load failure, not a behavior failure (weak RED, stated). T8 left `summary()` and the Ringkasan reports as 501 `STOCK_SUMMARY_PENDING` stubs for T9. The adjust reads `created_at` with one extra SELECT after the posting (code review item) |
| launch | T9 | claude:sonnet high | `a24cc4cd0` | dispatch `ctx_54439cb5ed8c`, spec `/tmp/live-stock/t9-spec.md` | 0 | worker_done succeeded |
| task | T9 Ringkasan movement report | claude:sonnet high | `a24cc4cd0` → `183ec3194` | `test:serial src/test/warehouse/item-stock/` 227 pass; typecheck 0; `check:conventions` 0; `check:arch` 80 pass | 0 | orchestrator rerun: `stock.summary.test.ts` 22 pass. RED 17 + 13 fail; AC25 mutation check (ReadCommitted makes both AC25 tests fail). Worker slip: code edited before the first RED run, then HEAD source restored with `git show` for the RED run (L107). EXPLAIN (N5): per-key LATERAL probe uses the composite index; an item with one key may pick `(item_id, created_at)`, so "always the composite index" is [Guessing] for production (code review and benchmark item). Low: the summary query schema checks the range only when both months are set; the service re-checks and answers 422 (code review item) |
| launch | T10 | claude:sonnet high | `183ec3194` | dispatch `ctx_dca78b2de160`, spec `/tmp/live-stock/t10-spec.md` | 0 | worker_done succeeded |
| task | T10 Kartu Stok endpoint | claude:sonnet high | `183ec3194` → `bb32adb02` | RED 22 of 24 fail → GREEN 24 pass; `test:serial src/test/warehouse/item-stock/` 251 pass; typecheck 0; `check:conventions` 0; `check:arch` 80 pass; `apps/api build` 0 | 0 | orchestrator rerun: `stock.card.test.ts` 24 pass; AC17 diff on the old stock paths empty. Decisions: AC20 tested in both readings; the default Warehouse uses the item total over all conditions; an empty range runs 4 statements, a range with rows 5. Deviation: one heredoc append to `stock-read.shared.ts` |
| launch | T11 | claude:sonnet high | `bb32adb02` | security checkpoint, dispatch pending, spec `/tmp/live-stock/t11-spec.md` | running | – |
| launch | T14 | claude:sonnet high | `2fef26df1` | dispatch `ctx_9d851df707cd`, spec `/tmp/live-stock/t14-spec.md` (Fiori checklist quoted, N6) | running | – |
