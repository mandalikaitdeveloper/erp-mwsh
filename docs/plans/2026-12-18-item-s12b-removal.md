# Plan: Item S12b — removal of the FG and RM code

Date: 2026-12-18 · Branch: `feature/item-s12b-removal` (flow §2.0) · Tier: Full
Modules: [item release](../modules/item/release/README.md) ([data](../modules/item/release/data.md) §5, §6; [flow](../modules/item/release/flow.md) §5), [ADR 0031](../architecture/0031-item-release-migration.md)

## Change brief

S12b removes every reader and writer of the legacy FG and RM tables from the API, the web app, `@erp/shared`, queues,
scripts, seeds, and tests (README BR14), removes the legacy permission keys (BR15), converts the development seed to items
(BR16), marks the pair docs as history (BR18), and removes the old-master terms (BR19). The legacy tables and their
Prisma models stay, frozen; an arch test refuses new references (BR14). S12a scripts `apps/api/scripts/item-migration/`
and `apps/api/scripts/item-gate/` stay exempt readers.

Inventory (read-only agent on `ada7210c5`, 2026-12-18): about 118 API files (~11.6k lines), 43 shared files (~4.6k),
189 web files (~18.6k), 190 legacy test files (~33k), 149 other test files and 14 fixtures that seed legacy rows, seeds
and scripts. Decisions: Q23 (legacy document history keeps names, three allowlisted readers), Q24 (a pre-cutover receipt
reversal is refused), Q25 (benchmark and repair scripts deleted), data.md §5 correction (`forecast_config_histories` and
`purchase_approval_corrections` stay live). Kept on purpose: `MOVEMENT_ENTITY_TYPE` (item transfers and opnames use it),
`finish_good_sizes`, `issuance_channels` with key `inventory:issuance-channel:manage`, the supplier sheet sync, the
integration stock document id check against the old ledger (no reuse of a pre-cutover id), the old-row filters
`item_id IS NOT NULL` (they go in S12d). Fixed on the way: the Forecast RM category filter loads legacy RM categories
while the API filters by item category slugs (`apps/web/src/features/forecast/rm/components/rm-category-filter.tsx:6`,
`apps/api/src/modules/application/forecast/rm/internal/rm-planning.scope.shared.ts:78-80`).

Breaking (H06, Rollout note): every `/api/app/inventory/*` route and `/master/fg-category`, `/master/rm-category` go;
the web menus "Daftar Produk", "Daftar RM", FG/RM stock, and FG/RM issuance go; the issuance channel page moves to
`/item/issuance/channels`. Non-goals: S12c (gate), S12d (contract migration), dropping frozen tables, an item benchmark.

## Per position

Hand-off order: SA → ARC (contract) → BE / FE → ARC (records) → QA.

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Mikael | T1–T3 | Ready 2026-12-17 (`3e89b3eeb`); Q23–Q25 recorded (`b8ef9b5ff`) | ARC (Mikael) |
| ARC | Mikael | T4–T6, T8, T26–T28 | Start bundle approved; contract SHA (T6); final shared removal (T26); records | BE, FE (Mikael); after T27: QA |
| BE | Mikael | T7, T9–T19 | `be` tasks in the ledger, affected tests and API type check green, security self-review, track merged | ARC (Mikael) |
| FE | Mikael | T20–T25 | `fe` tasks in the ledger, web gate green, security self-review, track merged | ARC (Mikael) |
| QA | Mikael | T29–T32 | CODE branch review `APPROVED`, QA report PASS, sign-off | User (end stop) |

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/item/release/README.md` | `feature-discovery` | – | Ready 2026-12-17; Q23–Q25 in Clarifications | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA` | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Next ARC | T2 |
| T4 | docs | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC`: plan checklist, plan-checks greps (N1) | T3 |
| T5 | docs | ARC | hand-off | `docs/plans/2026-12-18-item-s12b-removal.md`, `docs/prd/README.md` | none (hand-off) | – | Approval commit `docs(plan): item S12b approved` | T4 |
| T6 | contract | ARC | shared contract, migration | `packages/shared/src/warehouse/stock/` (stock-condition and document-attachment schemas), `packages/shared/src/item/issuance/channel/`, `packages/shared/src/forecast/rm/` (`DEFAULT_RM_Z_VALUE`), the item issuance quantity schema, the prodev FG code field, the integration catalog FG fields; old paths become re-exports; shared importers re-pointed (N2); `apps/api/prisma/migrations/<ts>_remove_legacy_permission_keys/migration.sql` (data only, hand-made folder; no test file in this commit, flow §6.2) | `backend-module`, `backend-database`, `backend-auth`, `frontend-api-client` | H01, H06, S01 | One contract-lock commit (L111): `bun run --cwd packages/shared gate`; `env DATABASE_URL=<contract dev db> bunx prisma migrate deploy` and the same on the contract test DB; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web`; no behavior change outside the key removal | T5 |
| T7 | be | BE | migration test | `apps/api/src/test/migration/remove-legacy-permission-keys.migration.test.ts` | `backend-database`, `backend-auth`, `backend-testing` | S01, D13 | AC25, AC26, AB4 (every ADR 0031 Key map legacy key removed except `inventory:issuance-channel:manage`; no key added; the pre-check lists roles that would lose access without their item key); RED first by running the test against the T6 SQL with the removal statement commented out in a scratch copy under `/tmp/item-s12b/`; `bun run --cwd apps/api test:migration`; `bun run --cwd apps/api typecheck:heap` | T8 |
| T8 | contract | ARC | hand-off | – | none (hand-off) | – | Contract SHA recorded (T6); next BE and FE | T6 |
| T9 | be | BE | issuance channel | `apps/api/src/modules/application/inventory/issuance/channel/` → `apps/api/src/modules/application/item/issuance/channel/`, mount in `item/issuance/issuance.route.ts`; drop the `inventory:fg/rm-issuance:read` read keys; test moved | `backend-endpoint`, `backend-auth`, `backend-testing` | A01, S01 | Moved route tests pass at the new path (401, 403, 200); old path gone; `typecheck:heap` | T8 |
| T10 | be | BE | forecast, prodev | dead legacy readers of N3 (forecast stock, safety scope, recipe BOM, RM BOM, RM issuance, RM usage, buffer legacy, sign-off gate lock), `rm-write-eligibility` and `rm-planning.legacy` old-row paths | `backend-dev-flow`, `backend-testing` | D09 | Forecast, RM, prodev, discontinue test folders green; a Work Order or sign-off ref with an old `rm_id` gets a clear refusal or no unit (test); `typecheck:heap` | T8 |
| T11 | be | BE | warehouse | `apps/api/src/lib/stock-ledger.ts` → `apps/api/src/lib/stock-lock.ts` (locks, frozen check, request hash) and its 8 re-pointed importers; delete LEGACY posting paths (transfer send, opname decision, opname count SQL), the transfer carry job (worker, queue), the legacy reads of the Warehouse role guard; keep the Q23 history readers | `backend-database`, `backend-jobs`, `backend-testing` | D09, D14, J01 | Warehouse, transfer, stock-opname, stock folders green; Q23: a legacy opname detail still shows names (test); `typecheck:heap` | T8 |
| T12 | be | BE | purchase, integration | `purchase/po/po.service.ts` (rm locks and supplier reads → item only), `purchase/po/receipt/receipt.service.ts` (Q24 refusal of a pre-cutover reversal), integration stock document id check kept (allowlist) | `backend-endpoint`, `backend-testing` | D12, D14, S11 | Test fails first: Q24 reversal of a receipt with a legacy movement → 409 with the message; PO paths item-only; purchase and integration folders green; `typecheck:heap` | T8 |
| T13 | be | BE | delete API legacy | `apps/api/src/modules/application/inventory/` (minus the moved channel), `master/fg-category/`, `master/rm-category/`, mounts, `queues/fg-sheet.queue.ts`, FG/RM queues in `config/queue.ts`, `worker.ts`, `config/env.ts`, `.env.example`, `STOCK_ATTACHMENT_PURGE`, fg/rm part of sheet-failure cleanup: the bootstrap in `apps/api/src/queues/sheet-failure-cleanup.processor.ts` calls `removeRepeatableByKey` for every stored repeatable job whose name is `fg` or `rm` (adding a name list does not remove stored jobs), `lib/fg-slug.ts`, FG/RM functions of `lib/get-or-create.ts`, `src/test/inventory/`, `test/lib/fg-slug.test.ts` | `backend-dev-flow`, `backend-jobs` | A08, J01 | Test fails first: after the bootstrap, the sheet-failure queue holds no `fg` or `rm` repeatable job (`bun run --cwd apps/api test src/test/sheet-failure-cleanup/`); `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate`; the API suite minus the tests T14–T16c convert | T9–T12 |
| T14 | be | BE | seed, scripts | `apps/api/prisma/seed.ts`, `prisma/seed-data/forecast-groups.ts`, legacy JSON files (deleted after the item seed reads the same data), `prisma/seed-data/extract-production.ts`, delete `scripts/backfill-paired-rm.ts`, `scripts/repair-forecast-percentage-data.ts`, `scripts/benchmark/` and their tests and `package.json` lines | `backend-database`, `backend-testing` | – | AC27: `apps/api/src/test/seed/item-seed.test.ts` (new) runs the seed on an empty test database: items, item stock, item issuance, recipes, item suppliers hold rows and `finish_goods` is empty (fails first on the old seed); `bun run --cwd apps/api test src/test/seed/ src/test/forecast/settings/`; `bun run --cwd apps/api typecheck:heap` | T13 |
| T15 | be | BE | tests: forecast, prodev | fixtures and tests of N4 group A (forecast 31, prodev 8, production recipe, integration forecast group) | `backend-testing` | T06 | `bun run --cwd apps/api test src/test/forecast/ src/test/prodev/ src/test/production/ src/test/integration/`; `bun run --cwd apps/api typecheck:heap`; `rg -l -e "finishGood\b" -e "rawMaterial\b" -e "fGStock" -e "rMStock" apps/api/src/test/forecast apps/api/src/test/prodev` returns no file (positive control: the same rg on `apps/api/src/test/scripts/item-migration` returns files) | T13 |
| T16a | be | BE | tests: warehouse | fixtures and tests of N4 group B1 (warehouse 22, `src/test/fixtures/transfer.ts`, `fixtures/pair-unit.ts`) | `backend-testing` | T06 | `bun run --cwd apps/api test src/test/warehouse/`; `bun run --cwd apps/api typecheck:heap` | T13 |
| T16b | be | BE | tests: purchase, qc | fixtures and tests of N4 group B2 (purchase 19, qc) | `backend-testing` | T06 | `bun run --cwd apps/api test src/test/purchase/ src/test/qc/`; `bun run --cwd apps/api typecheck:heap` | T13 |
| T16c | be | BE | tests: other | fixtures and tests of N4 group B3 (reports, outlet, suppliers, master, lib, golden, lists, item issuance mode fixture) | `backend-testing` | T06 | `bun run --cwd apps/api test src/test/reports/ src/test/outlet/ src/test/suppliers/ src/test/master/ src/test/lib/ src/test/golden/ src/test/lists/ src/test/item/`; `bun run --cwd apps/api typecheck:heap` | T13 |
| T17 | be | BE | arch test | `apps/api/src/test/arch/frozen-legacy-tables.arch.test.ts`; retire the legacy hosts of `forecast-item-readers.arch.test.ts` and `rm-item-readers.arch.test.ts` | `backend-testing` | – | AC24 and BR14 outside the API (N7): one constant lists every frozen table name of data.md §5 and its Prisma delegate plus the `anchor_rm` relation; the test scans `apps/api/src`, `apps/api/scripts`, `packages/shared/src`, and `apps/web/src`; a reference outside the N5 allowlist fails with its path; a positive control test feeds a fixture text with each name and expects a hit; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` | T14, T15, T16a, T16b, T16c |
| T18 | be | BE | self-review | – | `backend-security-review` | – | Full API suite green; `typecheck:heap`; security evidence `docs/reviews/2026-12-18-item-s12b-be-security.md`; ledger row `self-review BE` | T17 |
| T19 | be | BE | hand-off | – | none (hand-off) | – | Track merged; CODE track review `APPROVED`; next ARC | T18 |
| T20 | fe | FE | issuance channel | `apps/web/src/features/inventory/issuance/channel/` and its shell and guard → `apps/web/src/features/item/issuance/channel/`; route `apps/web/src/app/(application)/item/issuance/channels/`; sidebar entry; tests | `frontend-route`, `frontend-api-client`, `frontend-testing` | F001 | Route test at the new path; `bun run --cwd apps/web test:logic src/test/item`; `bun run --cwd apps/web typecheck` | T8, T9 |
| T21 | fe | FE | rewire | dashboard, forecast settings, qc incoming and issue, warehouse stock-opname and transfer hooks (N6); RM category filter on item categories (bug); drop `isPairUnitLocked` | `frontend-api-client`, `frontend-testing` | – | Test fails first for the RM category filter (item category slugs sent): `bun run --cwd apps/web test:logic src/test/forecast src/test/dashboard src/test/qc src/test/warehouse`; `bun run --cwd apps/web typecheck` | T8 |
| T22 | fe | FE | delete web legacy | `apps/web/src/features/inventory/`, `features/master/fg-category/`, `features/master/rm-category/`, `app/(application)/inventory/`, sidebar entries, permission scopes, `use.permission.ts` legacy keys, `src/test/inventory/`, `test/layout/sidebar.permissions.test.ts` cases; regenerate `routeTree.gen.ts` | `frontend-dev-flow`, `frontend-route` | F001 | `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate`; `bun run --cwd apps/web test:ui`; `bun run --cwd apps/web build` | T20, T21 |
| T23 | fe | FE | UI check | – | `frontend-testing` | – | visual: sidebar without legacy menus; `/item/issuance/channels` works for a role with the channel key; `/inventory/fg` gives the not-found page | T22 |
| T24 | fe | FE | self-review | – | `frontend-security-review` | – | Web gate green; security evidence `docs/reviews/2026-12-18-item-s12b-fe-security.md`; ledger row `self-review FE` | T23 |
| T25 | fe | FE | hand-off | – | none (hand-off) | – | Track merged; CODE track review `APPROVED`; next ARC | T24 |
| T26 | contract | ARC | shared removal | delete `packages/shared/src/inventory/`, `master/fg-category/`, `master/rm-category/`, the re-exports of T6, legacy keys in `rbac/permissions.ts` (keep `inventory:issuance-channel:manage`), `permission-levels.ts`, `permission-dependencies.ts`, `purchase-capabilities.ts` | `backend-auth`, `frontend-auth` | S01, H06 | `bun run --cwd packages/shared gate`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web`; `bun scripts/check-parity.ts --strict`; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` (T17 arch scan incl. shared and web) | T19, T25 |
| T27 | docs | ARC | docs | BR18 pair docs history (`docs/modules/forecast/paired-fg-stock/`, `docs/modules/qc/handover-to-fg/`, `docs/testing/fg-paired-rm-fe-uit.md`), BR19 `docs/product-context.md` and module docs (old-master terms), `docs/modules/inventory/` marked history, Rollout note (H06), `docs/modules/item/release/` statuses, `slices-todo.md`, `docs/prd/README.md` row `qa` | `module-documentation` | – | AC32, AC33 checks pass: `rg -i -n -e "daftar produk" -e "barcode rm" -e "paired rm" -e "kode fg" docs/product-context.md docs/modules --glob '!docs/modules/inventory/**'` lists only lines inside a history note (each hit reviewed in the records commit; positive control: the same rg on `docs/modules/inventory` returns hits); links resolve | T26 |
| T28 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit; next QA | T27 |
| T29 | qa | QA | black box | `docs/qa/2026-12-18-item-s12b.md` → Black box | `frontend-testing`, `backend-testing` | – | AC24–AC27, AC32, AC33, AB4; Q23 history names; Q24 refusal; old routes 404; channel page by role; sidebar per role; dev seed result | T28 |
| T30 | qa | QA | white box | same file → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | One WB row per BR14–BR16, BR18, BR19; security evidence PASS; CODE branch review `APPROVED` | T28 |
| T31 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`; QA final review `APPROVED` | T29, T30 |
| T32 | qa | QA | hand-off | same file → Sign-off | none (hand-off) | – | QA sign-off; `branch-finish` (push + draft PR to `staging`); end stop | T31 |

Notes:
- N1: The removal map (agent, 2026-12-18) is saved at `/tmp/item-s12b/removal-map.md`; every task quotes its section.
  `references/plan-checks.md` greps: permission keys (T7, T26 own `permission-levels.ts` and `permission-dependencies.ts`;
  T22 owns `permission-scopes.ts`), shared removals after both tracks merge (L246: T26), parity allowlist untouched.
- N2: T6 keeps every old import path working through re-exports, so tracks build while they delete. T26 removes them.
- N3: Dead forecast and prodev readers (no outside caller on `ada7210c5`): `forecast/internal/forecast.stock.shared.ts`
  legacy loaders, `forecast.safety-scope.shared.ts:42-130`, `forecast/recipe/recipe-bom.shared.ts:94-264` (keep
  `resolveModelSafety`, `BomPeriod`, `FcSafetyRow`), `rm/internal/rm-forecast.bom.shared.ts`, `rm-forecast.issuance.shared.ts`,
  `rm-usage.shared.ts`, `rm-planning.buffer.legacy.shared.ts`, `sign-off/recommendation-gate.shared.ts:93-104`.
- N4: Test files outside `src/test/inventory/` that seed or read legacy rows: 149 (group A forecast, prodev, production,
  integration; group B warehouse, purchase, qc, reports, outlet, suppliers, master, lib, golden, lists). Migration tests
  and `src/test/scripts/item-*` stay as they are (exempt).
- N5: Frozen-table arch allowlist: `apps/api/prisma/`, `apps/api/scripts/item-migration/`, `apps/api/scripts/item-gate/`,
  `apps/api/src/test/setup.ts`, `apps/api/src/test/migration/`, `apps/api/src/test/scripts/item-*`, the three Q23 history
  readers, `integration/stock-document/stock-document.service.ts` (id check), `warehouse/warehouse.service.ts` (role-change guard keeps legacy history, T18 finding 4), `src/test/fixtures/legacy-rows.ts` (N8), the two ARC-approved exact paths of T17 (`settings.migration.test.ts`, `warehouse.schema.test.ts`), and the arch test file itself
  (`apps/api/src/test/arch/frozen-legacy-tables.arch.test.ts`, which holds the name list; its positive control feeds a
  fixture text, not a repo file). The test bans the delegates of the frozen
  tables (data.md §5) and the relation `anchor_rm` of `purchase_approval_corrections`.
- N8 (ARC, 2026-12-18, during T16b): a test that guards a rule still in force after S12b (old-row filters until S12d;
  Restrict FKs from frozen tables) may use legacy rows only through a helper for seed, cleanup, and read-back assertions of tests that guard a rule still in force; every use marked OLD-ROW or FK-GUARD:
  `apps/api/src/test/fixtures/legacy-rows.ts` or a per-folder `legacy-rows.fixture.ts` that a worker reports. T17
  allowlists these exact paths with the comment "remove with the old-row filters in S12d; FK guards stay until the frozen
  tables are dropped". The S12d plan deletes them with the filters.
- N7: BR14 outside `apps/api/src/`: the web app, `@erp/shared`, and `apps/api/scripts/` (minus the S12a exempt folders)
  hold no legacy table name or delegate after T22 and T26; the T17 arch test scans them with the full data.md §5 list
  and a positive control. T17 runs again in T26's Verification through the API gate.
- N6: Web item-world files that import legacy features: `features/dashboard/components/dashboard-page.tsx`,
  `forecast/rm/components/rm-category-filter.tsx`, `forecast/settings/use.settings.ts`, `qc/incoming/use.incoming.ts`,
  `qc/issue/use.issue.ts`, `warehouse/stock-opname/use.stock-opname.ts`, `warehouse/transfer/use.transfer.ts`.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | claude:sonnet (Orca) | `feature/item-s12b-removal` | `packages/shared/src/`, `apps/api/prisma/migrations/` | `apps/api/src/`, `apps/web/` |
| be | claude:sonnet (Orca) | `feature/item-s12b-removal-be` | `apps/api/src/`, `apps/api/prisma/seed.ts`, `apps/api/prisma/seed-data/`, `apps/api/scripts/` (not `item-migration/`, `item-gate/`), `apps/api/package.json`, `apps/api/.env.example`, `docs/reviews/2026-12-18-item-s12b-be-security.md` | `apps/web/`, `packages/`, `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/` |
| fe | claude:sonnet (Orca) | `feature/item-s12b-removal-fe` | `apps/web/`, `docs/reviews/2026-12-18-item-s12b-fe-security.md` | `apps/api/`, `packages/` |
| docs | ARC (orchestrator) | `feature/item-s12b-removal` | `docs/modules/`, `docs/product-context.md`, `docs/testing/fg-paired-rm-fe-uit.md`, `docs/prd/README.md`, this plan's ledger | `apps/`, `packages/` |
| qa | QA (Mikael) | `feature/item-s12b-removal` | `docs/qa/2026-12-18-item-s12b.md`, its review records, the ledger | `apps/`, `packages/`, `docs/modules/` |

## Execution Context

- Execution mode: `1` (user start bundle 2026-12-18, one bundle with S12c-1)
- Transport: `orca`
- Orchestrator: `claude:claude-opus-5-5` (this session)
- Doc author: `claude:claude-opus-5-5`
- Doc reviewer: `codex:gpt-6-luna`, `codex exec -s read-only`, parallel slices
- Main executor (contract): `claude:sonnet (Orca worker)`
- Parallel executors: `be = claude:sonnet (Orca worker); fe = claude:sonnet (Orca worker)`
- Per-position fields: `SA executor = claude:claude-opus-5-5; Contract executor = claude:sonnet (Orca); be run shape = one task per launch (L215); fe run shape = one task per launch; Code reviewer (branch) = codex:gpt-6-luna high; QA final reviewer = codex:gpt-6-luna high`
- Code reviewer: `codex:gpt-6-luna`, effort high, slices of at most 10 files, chunks of at most 140 lines; a pure deletion is reviewed as a file list plus the grep evidence, not line by line
- Review cap: 5 (Full)
- Finish: push + draft PR to `staging` + CI check
- GitHub tracking: yes
- Team mode: team
- Positions: `SA=Mikael; ARC=Mikael; BE=Mikael; FE=Mikael; QA=Mikael`
- QA report: `docs/qa/2026-12-18-item-s12b.md` (black box AC24–AC27, AC32, AC33, AB4, Q23, Q24; white box BR14–BR16, BR18, BR19)
- Contract SHA: `24b23a7ad` (T6, the contract lock)
- Fork SHA: `24b23a7ad` (the be and fe tracks forked here)
- Base commit: `ada7210c5` (merge base with `staging`: the S12a merge, #1004)
- Environment per track: be: dev DB `flamboyan_s12b` and test DB `flamboyan_s12b_test`, Redis 6382 indexes 4, 5 · fe: no database (Vitest) · contract and QA: dev DB `flamboyan_s12b_contract`, test DB `flamboyan_s12b_contract_test`, Redis 6382 index 3 (test) and index 9 (QA worker), API port 3201, web port 3202

## GitHub

- Milestone: #86
- Issues: contract #1005, be #1006, fe #1007, QA #1008
- Branch cleanup: ask after merge (`POLICY.md`: auto-delete off)

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:claude-opus-5-5 | `3e89b3eeb`, `b8ef9b5ff` | S12 SA hand-off note; Q23–Q25 | pass | README → SA hand-off note, Clarifications |
| self-review ARC | T4 | claude:claude-opus-5-5 | plan commit | plan checklist; plan-checks greps | pass | BR14–BR16, BR18, BR19, AC24–AC27, AC32, AC33, AB4, Q23, Q24 map to T7, T12–T17, T27, T29, T30 |
| review-PLAN | r1 | codex:gpt-6-luna high | `b24eb0289` | 2 slices | REVISE, 9 medium (all accepted) | `docs/reviews/2026-12-18-item-s12b-plan-r1.md` |
| review-PLAN | r2 | codex:gpt-6-luna high | `e985143cf` | delta | REVISE, 1 medium (T17 name list) → fixed | `docs/reviews/2026-12-18-item-s12b-plan-r2.md` |
| review-PLAN | r3 | codex:gpt-6-luna high | `59f3b3aab` | delta | REVISE, 1 medium (scanner finds its own list) → fixed | `docs/reviews/2026-12-18-item-s12b-plan-r3.md` |
| review-PLAN | r4 | codex:gpt-6-luna high | `b492984db` | delta | APPROVED, 0 open | `docs/reviews/2026-12-18-item-s12b-plan-r4.md` |
| task | T6 | claude:sonnet (Orca) | `07626455b` → `24b23a7ad` | shared gate; migrate deploy (contract dev, test); typecheck API + web | 0; 0; 0 | contract lock: shared moves with re-exports, 24 importers re-pointed, migration `20261218120000_remove_legacy_permission_keys` (29 keys, channel key kept); orchestrator: only contract paths changed, checksum `137ecf71…` equal on file and both DBs, shared gate 3302 pass, typecheck 0. Contract SHA `24b23a7ad` |
| task | T7, T9 | claude:sonnet (Orca) | `24b23a7ad` → `d4f4afc65`, `4d734c836` | migration test; item and inventory issuance tests; `typecheck:heap` | 0 | T7 RED 7/9 fail on a scratch copy → GREEN 9/9; AC25 covered in the state where a role holds both keys (the copy migrations already ran); T9 channel API at `/item/issuance/channels`, old path 404; orchestrator rerun: item issuance 0 fail, `test:migration` 1109 pass |
| task | T21 | claude:sonnet (Orca) | `24b23a7ad` → `2ad337e4c` | web logic and UI scoped; conventions; arch; typecheck | 0 | item-world web rewired; RM category filter on item categories (max 100 per request; dev has 60 item categories); 16 tests outside `test/inventory` still import legacy features (T22) |
| task | T20 | claude:sonnet (Orca) | `2ad337e4c` → `6f5467666` | item logic; wider logic; scoped UI; typecheck; build; conventions; arch | 0 | channel page at `/item/issuance/channels`, sidebar entry moved, key kept; orchestrator rerun item logic 580 pass, web typecheck 0; the worker read the frontend skills only in part (noted) |
| task | T10 | claude:sonnet (Orca) | `4d734c836` → `a5fc0564e`, fix `050868a7b` | forecast and prodev tests; `typecheck:heap`; `check:golden` | 0 after fix | dead legacy readers removed; old `rm_id` Work Order refs refused (404 "RM lama tidak didukung lagi") or no unit, with a test (RED 3/4); typecheck went red on 4 tests of later tasks → fix dispatch moved them to the item path or deleted legacy-only ones; orchestrator: typecheck 0, golden ok. Open low: `apps/api/src/test/golden/rm-model-safety.json` still names `subject: loadBomProjection` (a fixture edit needs golden approval, T13) |
| task | T22 | claude:sonnet (Orca) | `6f5467666` → `51e18d1a5` | web gate; full UI suite; build | 0 | 287 files deleted (~32.6k lines); legacy cases removed or ported (PO editor rule kept); orchestrator rerun web gate 6257 pass; left for T26: shared legacy keys (role editor shows them under "Lainnya"), skip in the static registry test, `RM_ISSUANCE_KEY_PREFIXES` in web `permission-selection.ts` and API `rbac/role/role.service.ts:189`. T23 visual check moves to the QA black box (browser needs the user go-ahead, FQ06) |
| self-review FE | T24 | claude:sonnet (Orca) | `51e18d1a5` → `b3ead4479` | `frontend-security-review` | pass | `docs/reviews/2026-12-18-item-s12b-fe-security.md` Status PASS; orchestrator confirmed on the be branch: channel GET `requireAnyPerm` (item issuance keys + manage), writes `requirePerm(inventory:issuance-channel:manage)` |
| review-CODE fe | r1 | codex:gpt-6-luna high | `b3ead4479` | 8 slices | REVISE, 2 medium + 1 low accepted | `docs/reviews/2026-12-18-item-s12b-code-fe-r1.md` |
| fix | fe r1 | claude:sonnet (Orca) | `b3ead4479` → `67f034117` | web gate; item UI | 0 | FT01 double assertion removed, commented JSX removed, fe evidence Re-review with the backend permission check |
| review-CODE fe | r2 | codex:gpt-6-luna high | `67f034117` | delta | APPROVED, 0 open | `docs/reviews/2026-12-18-item-s12b-code-fe-r2.md` |
| hand-off | T25 | orchestrator | merge `747297869` | – | – | fe track merged into the feature branch after fe CODE review r2 APPROVED; next ARC |
| task | T13 | claude:sonnet (Orca) | `a5fc0564e` → `bb3a1dce0`, tests `a77d263e9` | scoped API tests; `typecheck:heap` | 0 | legacy inventory API, `/master/fg-category` and `/master/rm-category`, FG/RM queues, and env entries deleted (commit history; orchestrator reran the gate after the BE merge) |
| task | T11 | claude:sonnet (Orca) | `050868a7b` → `c350ae63e` | warehouse and lib tests; `typecheck:heap`; arch; conventions | 0 | `lib/stock-lock.ts` (8 importers), carry job removed, LEGACY send/post/count refused (409), Q23 history readers kept with tests; orchestrator rerun 2798 pass, tc 0. To T13: delete `lib/stock-ledger.ts` with its last users, the unreachable LEGACY count code, and a bootstrap that removes stale repeatable jobs (carry, attachment purge, FG/RM sheet sync, fg/rm sheet-failure cleanup) plus a Rollout note |
| task | T12 | claude:sonnet (Orca) | `26bb0ece4` → `6af764407` | purchase and integration tests; `typecheck:heap` | 0 | PO publish locks items only; RM-only helpers removed (item guards already exist); Q24 reversal of a legacy-ledger receipt → 409 `PURCHASE_RECEIPT_LEGACY_REVERSAL_REFUSED` (RED 2/4 → GREEN); `receipt.service.test.ts` deleted (legacy reversal only); integration id check kept; orchestrator rerun 2163 pass, 0 fail. For review: receipt still filters `po_item.rm_id` (old-row filter until S12d) |
| decision | N8 | orchestrator (ARC) | – | worker question during T16b | – | legacy-rows helper approved with conditions; all parallel test workers told |
| task | T14 + fix | claude:sonnet (Orca) | `a77d263e9` → `ce02c34b3`, `4f88a3b7e` | seed and forecast-settings tests; `typecheck:heap` | 0 | seed writes items only (BR16, AC27 RED → GREEN); benchmark, backfill, repair scripts deleted (Q25); typecheck green again; fix: seed builds items with `buildIdentityMap` of the S12a script (paired RM merged into the FG item, no `-RM` SKU, plan purchase on paired FGs); orchestrator rerun seed tests pass. Notes for S12d: the seed imports `apps/api/scripts/item-migration/identity-map.ts`; the seed detects a pair by barcode = FG code (rm.json has no `paired_fg_id`) |
| task | T15, T16a, T16b, T16c + integration | claude:sonnet (Orca) | `a77d263e9` → `e4406a12e`, `773c56cbf`, `b1a330f1f`, `b73d28588`; merge `9d83fd6af`; integration `39c23789c` | scoped folder suites; full API suite; gate; typecheck | 0 | four parallel test worktrees merged without conflict; integration fixed one import, merged four legacy-row helpers into `src/test/fixtures/legacy-rows.ts` (N8), deleted `fixtures/pair-unit.ts`; full parallel suite 11968 pass, 0 fail; worker spec breaches noted (sed, node -e, partial skill reads) |
| task | T17 | claude:sonnet (Orca) | `39c23789c` → `cd06d8b8a` | API gate (128 arch) | 0 | frozen-table arch test (18 tables, delegates, `anchor_rm`), allowlist exact paths + positive controls; first run found 10 files: 7 fixed, 2 allowlisted by ARC (`settings.migration.test.ts`, `warehouse.schema.test.ts`); legacy-reader arch hosts retired except `forecast.types.shared.ts` (dead-code cleanup next) |
| task | T27 | claude:sonnet (Orca) | `baa0648e2` | AC32/AC33 rg checks; links; check:workflow; lessons check | 0 | 36 doc files: BR18 history banners, BR19 notes, inventory history README, Rollout notes (S12b) incl. drain list (T18 finding 3) and frozen readers incl. the role-change guard; worker ended without worker_done, orchestrator checked the commit |
| self-review BE | T18 | claude:sonnet (Orca) | `2cdd0def6`, fixes `9f1097ec3`, `8a80d0981`, `05a853a91`, `18fa97961`, `4d4580c01`; PASS `d3503e370` | backend-security-review; gate; full API suite 11974 pass | pass | 4 low: 1, 2, 4 fixed; 3 Rollout note (T27); evidence status set to exact PASS by the orchestrator; check:security PASS (311 files) |
| review-CODE be | r1 | codex:gpt-6-luna high | `d3503e370` | 11 slices | REVISE, 1 high + 6 medium accepted, 1 medium deferred (user follow-up group) | `docs/reviews/2026-12-18-item-s12b-code-be-r1.md` |
| task | fix r1 | claude:sonnet (Orca) | `1597035e1`, `266e702a6`, `37957b256`, `259b33332` | API gate; full suite | 0 | helper limited to seed and cleanup; same-SKU legacy RM restored; 413 CSV test; opname replay 403 after key removal; AB16 replay half; each guard proven by a temporary mutation; full suite 11976 pass |
| review-CODE be | r2 | codex:gpt-6-luna high | `259b33332` | delta | APPROVED | `docs/reviews/2026-12-18-item-s12b-code-be-r2.md` |
| hand-off | T19 | orchestrator | merge | – | – | be merged into the feature branch; next ARC (T26) |
| task | T26 | claude:sonnet (Orca) | `5e161c903` → `6df4d2ea7` | shared gate 2995; parity 0; API gate (128 arch); web gate 6238; test:ui 5321; rbac API 169; turbo typecheck (heap) | 0 | shared legacy contract, folders, and 29 keys removed; channel key kept |
| review-CODE contract | r1 | agy:gemini high | `6df4d2ea7` | 2 slices | REVISE, all accepted | `docs/reviews/2026-12-18-item-s12b-code-contract-r1.md` |
| task | T26 fix r1 | claude:sonnet (Orca) | `207377954` | shared gate 2996; web gate 6239; test:ui 5321; security script test 33 | 0 | all r1 findings fixed; heredoc append against the Edit rule noted |
| review-CODE contract | r2 | agy:gemini high | `207377954` | delta | APPROVED | `docs/reviews/2026-12-18-item-s12b-code-contract-r2.md` |
| hand-off | T28 | orchestrator | – | – | – | records (T27) and contract (T26) done; next QA |
| task | T29, T30 | claude:sonnet (Orca) | `25c178c6d` → `793c697d7` | API black box BB1–BB12; docs checks; arch and migration tests | 0 | BB1–BB12 PASS; WB1–WB10 PASS; Q1 low (forecast README row) fixed `a253ca504` |
| task | T23 (browser) | claude:haiku subagent (Orca browser, split pane) | `a253ca504` | BB13–BB15 live on ports 3201/3202, dev DB `flamboyan_s12b_contract` | 0 | 10/10 PASS; orchestrator checked screenshots; servers were killed by the dispatch release once and restarted with nohup; servers stopped after the run |
| verify | final | orchestrator | `6e9d00a09` | check:bun; API gate; shared gate; web gate; test:ui; web build; test:migration; full API suite | 0 | all exit 0; API suite 11975 pass 0 fail |
| review-CODE branch | r1 | codex:gpt-6-luna high | `6e9d00a09` | integration | APPROVED | `docs/reviews/2026-12-18-item-s12b-code-branch-r1.md` |
| self-review QA | T31 | orchestrator | – | docs/qa/README.md checklist | – | every BB and WB row PASS with evidence; no open finding; QA final review r1, r2 REVISE fixed; r3 below |
| qa | T29–T31 | orchestrator | – | – | PASS | `docs/qa/2026-12-18-item-s12b.md` Result PASS |
| hand-off | T32 | orchestrator | – | end stop | – | user black box sign-off "Ya, sign-off" 2026-12-18; push + draft PR to staging |
| review-QA | final r1–r5 | agy:gemini (r1), codex:gpt-6-luna high (r2–r5) | `08057b6e8` | – | APPROVED (r5) | records `docs/reviews/2026-12-18-item-s12b-qa-final-r{1..5}.md`; r2–r4 administrative fixes; one leftover bare `:8` in WB1 written as a full path after r5 |
| task | Postman | orchestrator | `414a2afde` | postman:validate | 0 | 88 requests of removed routes dropped; Issuance Channel folder (5 requests) added; review r1 REVISE (missing channel), r2 APPROVED (`docs/reviews/2026-12-18-item-s12b-postman.md`) |
