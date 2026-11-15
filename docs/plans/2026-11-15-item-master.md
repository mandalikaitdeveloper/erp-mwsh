# Plan: Item master

Date: 2026-11-15 · Branch: `feature/item-master` (flow §2.0) · Tier: Full
Modules: [inventory/item-master](../modules/inventory/item-master/README.md) · ADR [0006](../architecture/0006-item-master.md) · coverage: [impact checklist](2026-11-14-item-master-impact-checklist.md)

## Change brief

- Store each physical good once as an item with an FG role, an RM role, or both ([README](../modules/inventory/item-master/README.md#purpose)).
- New tables, FK retarget, and backfill: [data.md](../modules/inventory/item-master/data.md). Old tables stay frozen (K1, K9).
- One SKU per item, reserved for ever (IM1, IM1a, IM1b). One stock balance per item (IM8).
- Role rules, locks, and guards: [flow.md](../modules/inventory/item-master/flow.md). Permission matrix and contract: [api.md](../modules/inventory/item-master/api.md). Screens: [ui.md](../modules/inventory/item-master/ui.md).
- One atomic release (K10). P1–P4 of the checklist are slices of this plan, not deployments.
- Non-goals: drop of old tables, a Purchase Request module (ADR 0006 → Extension point), a new Integration API version, one combined Item screen, a unit conversion.
- The impact checklist IDs (`IM-*`) are the coverage list.
- Design change 2026-11-15 (DESIGN r7–r9, user decisions): PO lines and supplier prices reference `items`; general items (no role) in the Purchase menu with `inventory:item:*`; general receipts without QC or stock; HOLD in QC for any role item. New tasks T26–T29.
- Design detail fixed here (PLAN review r1 F6): the RM status action uses `PATCH /api/app/inventory/rm/status/:slug`, like the FG status endpoint, with the IM5 keys. T1 adds it to `api.md`.

## Track shape (PLAN review r1 F1)

The FK retarget changes the Prisma client for every module at once. No backend module can compile green alone, so parallel backend tracks cannot pass their own checkpoints. The plan therefore uses:

1. One serial backend track `be` (T0–T20) in one worktree. Tasks T2–T19 may leave `bun run --cwd apps/api typecheck` red in modules that a later task moves. Each of these tasks proves its own scope with its tests (N1).
2. The **contract SHA** is the commit of T20, the first commit where every flow §6.2 step 4 command is green. It is recorded in Execution Context.
3. The `fe` track (T21–T24) forks from the contract SHA. **Exception (user, 2026-11-15 19:42):** `fe` forks from the T1 commit instead (`8b75bf7d2`, worktree `feature/item-master-fe`) and runs in parallel with T2–T20 on the T1 `@erp/shared` contract, with Vitest as its proof. The orchestrator merges each later `be` contract change into `fe`, and the `fe` worker adapts. The full web typecheck, `check:parity --strict`, and the merge wait for T20 (flow §6.2 deviation, accepted risk: rework when the contract changes).
4. The `be` security checkpoint and CODE review run after T20, on a green API.

## Tasks

| # | Track | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T0 | be | tests | new `apps/api/src/test/integration/fixtures/item-master-baseline/` (catalog full and incremental, outlet stock, stock document, purchase order list and detail responses), new `apps/api/src/test/forecast/rm/fixtures/item-master-baseline/` (RM Recommendation rows), a capture script under `/tmp/item-master/` (not committed) | `backend-testing` | AC8, IM-INT-C01, IM-RMF-C03 | Runs on the base commit, before T1. (a) Repo baselines on the deterministic test fixtures. (b) RM Recommendation and integration outputs on a copy of production, saved only under `/tmp/item-master/baseline-prod/` (never committed: production data). The ledger records the base SHA, each dataset, and a `shasum -a 256` per file; T13 and T19 compare against both | – |
| T1 | be | migration, shared contract | `apps/api/prisma/schema.prisma`; migrations (N2); `apps/api/src/test/migration/item-master.migration.test.ts`; every final-schema migration test that inserts old parents or asserts old FK targets (`qc-destination-kind`, `rm-planning-notes`, `prodev`, `forecast-discontinue`, `qc-incoming`, `supplier-material-currency`, `rm-planning-visibility`, `rm-recommendation`, `rm-work-order-correction-history`, `rm-anchor-groups`, `unified-issuance`, `purchase-database-contract`, `purchase-index-plans`, `integration-stock-documents`, `forecast-finalized-freeze`, `forecast-history-removal`, `fg-rm-pair-invariant` under `apps/api/src/test/migration/`): create item and role parents and assert the new FK targets; a test of a historical migration keeps its isolated schema; `apps/api/src/test/setup.ts` (L144); `apps/api/src/test/setup.reset.test.ts`; `apps/api/src/test/fixtures/fg-issuance-contract.ts` (N4); `packages/shared/src/enums.ts`; `packages/shared/src/inventory/` (fg, rm, fg stock, issuance, new item role schemas, RM status request); `packages/shared/src/forecast/settings/fg-option.schema.ts`, `forecast/settings/history.schema.ts`, `forecast/rm/rm-planning.schema.ts`, `forecast/rm/rm-forecast.schema.ts`; `packages/shared/src/outlet/safety-stock/safety-stock.schema.ts`; `packages/shared/src/purchase/po/po.schema.ts` (`paired_fg` → `fg_role`; PO lines take any item kind; `item_kind` in the detail; general receipt and reversal schemas); new `packages/shared/src/purchase/general-item/` (general item and supplier schemas); `packages/shared/src/rbac/permissions.ts` (new `inventory:item:read`, `:write`, `:delete`); `packages/shared/src/qc/incoming/incoming.schema.ts`; `packages/shared/src/inventory/stock-condition/stock-condition.schema.ts`; their `*.schema.test.ts`. Frozen PO schemas and the integration wire schemas stay unchanged; `docs/modules/inventory/item-master/api.md` (RM status row) | `backend-database`, `backend-module`, `backend-auth`, `backend-testing` | D01, D06, D07, D11, D13, H06, S01, IM1, IM1b, IM2, IM8, IM15, IM17, IM18, IM21, IM22, IM26 | Two phases (`orchestrator` O4). `bun run test:migration` (item-master test fails first: BF-P1..BF-P11 stop cases, AC7, AC12, RC1..RC8, K1 row counts); `cd packages/shared && bun test src/inventory src/forecast src/outlet src/purchase src/qc src/enums` (fails first); `bun run --cwd packages/shared gate` | T0 |
| T2 | be | lib | `apps/api/src/lib/stock-ledger.ts`, new `apps/api/src/lib/item-lock.ts` (N3), `apps/api/src/test/lib/` | `backend-database`, `backend-testing` | D08, D12, D13, D14, IM4, IM9, IM10, IM11 | `bun run --cwd apps/api test` on the T2 list of N9 (fails first: HOLD on an FG-only item outside a QC warehouse refused and inside a QC warehouse accepted (IM10), 2.5 on an FG item `STOCK_QTY_NOT_WHOLE`, AC5, AC6 held-lock race T07) | T1 |
| T3 | be | service, endpoint | `inventory/fg/fg.{schema,service,controller,route}.ts`, `inventory/shared/`, `apps/api/src/lib/fg-slug.ts`, `apps/api/src/lib/get-or-create.ts` (both category helpers write `item_categories`; T4 and T6 reuse them), `apps/api/src/test/fixtures/pair-unit.ts` (N4), `apps/api/src/test/inventory/fg/` (master, export, report), `apps/api/src/test/inventory/pair-invariant*.test.ts` (replaced) | `backend-endpoint`, `backend-auth`, `export-csv`, `print-report`, `backend-testing` | A01, S01, S05, S10, D03, D11, D12, IM1a, IM2, IM3, IM5, IM12, IM16, IM19, IM20, IM21 | `bun run --cwd apps/api test` on the T3 list of N9 (fails first also: legacy FG slug resolves, an RM legacy slug does not resolve in the FG menu (IM18, IM21); the other FG test files run in the tasks that N9 names; fails first: AB2, AB7, AB9, AB10, AB11, AB12, AB13, AC14, FG restore needs `fg:delete`, CSV and print header "SKU"); 401/403 per endpoint; N6 | T2 |
| T4 | be | service, endpoint | `inventory/rm/rm.{schema,service,controller,route}.ts` (RM status endpoint), `apps/api/src/test/inventory/rm/` (master, export, report) | `backend-endpoint`, `backend-auth`, `export-csv`, `print-report`, `backend-testing` | A01, S01, D03, D11, IM1, IM1a, IM3, IM5, IM16, IM19, IM20, IM21 | `bun run --cwd apps/api test` on the T4 list of N9 (the other RM test files run in the tasks that N9 names; fails first: legacy RM slug of a merged pair resolves to the FG id; canonical slug wins over a legacy slug; create or edit refused when the canonical slug equals a legacy slug of another item (IM21); RM status with IM5 keys and the IM4 race, SKU edit refused after an FG role row `ITEM_SKU_LOCKED`, registry `ITEM_SKU_TAKEN` after clean, fragrance guard); 401/403; N6 | T3 |
| T5 | be | endpoint | new `inventory/fg/rm-role/`, `inventory/rm/fg-role/`; removed `inventory/fg/paired-rm/`; `apps/api/src/test/inventory/role/` | `backend-endpoint`, `backend-auth`, `backend-testing` | A01, S01, S10, D12, D14, IM2, IM6, IM7, IM9, IM10, IM12, IM19 | `bun run --cwd apps/api test` on the T5 list of N9 (fails first: AC1, AC2, AC15, AB1, AB3, AB14, AB15, each guard row of flow.md#roles with its code from N7) | T4 |
| T6 | be | jobs | `inventory/fg/import/`, `inventory/fg/builder/`, `inventory/fg/sheet/`, `inventory/rm/import/`, `inventory/rm/sheet/`, new sheet rekey job, `apps/api/src/worker.ts`, `apps/api/src/config/queue.ts`, `apps/api/src/test/inventory/fg/{import,builder,sheet}/`, `apps/api/src/test/inventory/rm/{import,sheet}/` | `backend-jobs`, `import-pipeline`, `sheet-sync`, `backend-testing` | J01, J02, J03, D09, IM6, IM9, IM19, IM20 | `bun run --cwd apps/api test` on the T6 list of N9 (fails first: AB6, AB8, AB10 import revival, AB18 FG and RM import rows with the SKU of a general item get a row error and no role row is created, old headers accepted, sheet delete job on role removal, rekey job) | T5 |
| T7 | be | service, endpoint | `inventory/fg/stock/`, `inventory/rm/stock/`, `inventory/stock-condition/`, `warehouse/warehouse.service.ts`, tests under `apps/api/src/test/inventory/{fg/stock,rm/stock,stock-condition}/` (the warehouse test runs in T18, N9) | `backend-endpoint`, `import-pipeline`, `backend-testing` | D08, D14, H06, IM8, IM9, IM10, IM11 | `bun run --cwd apps/api test` on the T7 list of N9 (fails first: AC13 `hold_qty`, absolute import on `item_stocks`); N6 | T2, T4 |
| T8 | be | service, jobs | `inventory/issuance/`, `apps/api/src/test/inventory/issuance/`, `apps/api/src/test/reports/stock-issuance-reports.service.test.ts` | `backend-endpoint`, `import-pipeline`, `export-csv`, `print-report`, `backend-testing` | D09, D14, IM9 | `bun run --cwd apps/api test` on the T8 list of N9 (fails first: fractional issuance on an FG item, PENDING block gone, write under the item lock, export and print header "SKU") | T2, T4 |
| T9 | be | service, endpoint | `master/fg-category/`, `master/rm-category/`, `master/size/`, `master/unit/unit.service.ts` (delete guards count `items`), `apps/api/src/test/master/`, `apps/api/src/test/reports/master-reports.*.test.ts` | `backend-endpoint`, `export-csv`, `backend-testing` | S01 (BSEC001), H06 | `bun run --cwd apps/api test` on the T9 list of N9 (one list from both routes; 200 without a key; unit delete and bulk delete refused for a unit used only by an item) | T1 |
| T10 | be | jobs | new `inventory/item-retention/`, `apps/api/src/worker.ts`, `apps/api/src/config/queue.ts`, `apps/api/src/test/inventory/item-retention/` | `backend-jobs`, `backend-testing` | D11 rules 5–7, J01, J03, IM22 | `bun run --cwd apps/api test` on the T10 list of N9 (fails first: archive with role rows and legacy refs, referenced item kept, young item kept, archive purge, tombstone for an ex-FG item, registry kept) | T3, T4 |
| T11 | be | service | `forecast/forecast.percentage.engine.ts`, `forecast/internal/`, `forecast/settings/`, `forecast/forecast.service.ts`, every root test file in `apps/api/src/test/forecast/` (`forecast.*.test.ts`, `prodev-seed.test.ts`, `stock-condition-availability.test.ts`), `apps/api/src/test/forecast/settings/`, `apps/api/src/test/reports/forecast-reports.service.test.ts` | `backend-endpoint`, `export-csv`, `print-report`, `backend-testing` | IM3, IM8, D09 | `bun run --cwd apps/api test` on the T11 list of N9 (fails first: eligibility = active FG role and `ACTIVE`; stock from `item_stocks`); N6 | T2 |
| T12 | be | service, endpoint | `forecast/recipe/`, `apps/api/src/test/forecast/recipe/` | `backend-endpoint`, `import-pipeline`, `export-csv`, `print-report`, `backend-testing` | D14, IM4, IM14 | `bun run --cwd apps/api test` on the T12 list of N9 (fails first: own-FG recipe item refused; recipe A→B and B→A with the sorted lock; export header "SKU") | T2 |
| T13 | be | service | `forecast/rm/`, `apps/api/src/test/forecast/rm/` | `backend-endpoint`, `backend-jobs`, `export-csv`, `print-report`, `backend-testing` | IM13, D09, D14 | `bun run --cwd apps/api test` on the T13 list of N9 (fails first: AC3, own usage without recipe, anchor member = item balance, `NEW_LAUNCHING` and `DISCONTINUE` excluded, RM_ENGINE stored forecast); compare with the T0 baseline, every difference listed with its rule in the ledger; N6 | T6, T11, T12 |
| T14 | be | service | `forecast/discontinue/`, `apps/api/src/test/forecast/discontinue/` | `backend-endpoint`, `backend-testing` | IM3 | `bun run --cwd apps/api test` on the T14 list of N9 (fails first: `DISCONTINUE` from `items.status`) | T11 |
| T15 | be | service, endpoint | `prodev/`, `apps/api/src/test/prodev/`, `apps/api/src/test/inventory/fg/prodev-guard.test.ts` | `backend-endpoint`, `backend-auth`, `backend-testing` | IM3, IM12, D14 | `bun run --cwd apps/api test` on the T15 list of N9 (fails first: FG-only `NEW_LAUNCHING` item; adoption refuses an active RM role; finish re-check; FAVOURITE gone) | T2, T3, T6, T13 |
| T16 | be | service, endpoint | `purchase/`, `suppliers/` (supplier material reads), `apps/api/src/test/purchase/`, `apps/api/src/test/suppliers/` | `backend-endpoint`, `export-csv`, `print-report`, `backend-testing` | IM9, IM15, D03, D14 | `bun run --cwd apps/api test` on the T16 list of N9 (fails first: a PO line of an FG-only item with an FG warehouse destination saves (the QC chain of AC19 runs in T17), PO line accepts RM, FG, and general items, AC9 `ITEM_DISCONTINUED`, fractional FG line refused on create, amend, cancel; receipt through the ledger; PO detail `fg_role` for a dual-role and an RM-only item); N6 | T2, T4, T6, T9 |
| T17 | be | service | `qc/`, `apps/api/src/test/qc/` | `backend-endpoint`, `print-report`, `backend-testing` | IM9, IM10, IM18, D12, D14 | `bun run --cwd apps/api test` on the T17 list of N9 (fails first: AC4, AC10, AC19 FG-only receive as `HOLD` in the QC warehouse, decision `GOOD`, handover to the FG warehouse, whole quantity for an FG item) | T2, T13, T16 |
| T18 | be | service | `outlet/`, `apps/api/src/test/outlet/`, `apps/api/src/test/warehouse/warehouse.service.test.ts` | `backend-endpoint`, `backend-testing` | IM3, IM8 | `bun run --cwd apps/api test` on the T18 list of N9 (fails first: outlet stock from `item_stocks`, status rank on `ItemStatus`) | T2, T7, T17 |
| T19 | be | endpoint | `apps/api/src/modules/integration/`, `apps/api/src/lib/integration-catalog.ts`, `apps/api/src/test/integration/` | `backend-endpoint`, `backend-auth`, `backend-testing` | H04, H06, S24, IM22, IM23 | `bun run --cwd apps/api test` on the T19 list of N9 (fails first: AC8 against the T0 baseline and the value map, Integration PO list and detail for FG-only, general, and mixed POs with the strict wire shape, AC11, AC16, tombstone filter before page limit) | T0, T2, T10 |
| T20 | be | tests, scripts | new `apps/api/src/test/arch/frozen-tables.arch.test.ts`, `apps/api/prisma/seed.ts`, `apps/api/prisma/seed-data/`, `apps/api/scripts/backfill-paired-rm.ts` (refuses to run) and `apps/api/src/test/scripts/backfill-paired-rm.test.ts`, `apps/api/scripts/repair-forecast-percentage-data.ts`, `apps/api/src/test/fixtures/`, every remaining compile fix in `apps/api/src/`, and the mechanical web compile fixes of N8 | `backend-testing`, `backend-database`, `backend-verify`, `frontend-api-client` | IM16, D01, flow §6.2, L115 | **Contract SHA.** `bun run --cwd apps/api check:arch` (frozen-table test fails first on a seeded write); then every flow §6.2 step 4 command green: `bun run --cwd packages/shared gate`, `bun run check:parity`, `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web`; `bun run --cwd apps/api test` green; seed twice with no change on a `_test` database | T3–T19, T26, T27 |
| T26 | be | module, endpoint | new `apps/api/src/modules/application/purchase/general-item/` (schema, service, controller, route; mounted under `purchase.route.ts`), new `inventory/fg/supplier/` (FG-only supplier endpoints), `apps/api/src/test/purchase/general-item/`, `apps/api/src/test/inventory/fg/supplier/` | `backend-module`, `backend-auth`, `backend-testing` | S01, S05, S10, D11, D12, D14, IM2, IM5, IM19, IM24, IM26, IM27 | `bun run --cwd apps/api test` on the T26 list of N9 (fails first: CRUD, status, Trash, restore, clean with 401/403 per endpoint; AB17 kind-only lookup; AC20 role add refused; AC21 exclusions; AC22 clean Restrict and SKU kept; AC24 supplier reads filtered, fragrance 403, preferred race on both kinds) | T3, T4, T9 |
| T27 | be | endpoint | `purchase/po/receipt/` (general receipt and reversal), `purchase/po/po.service.ts` (status over mixed lines), `apps/api/src/test/purchase/receipt/general/` | `backend-endpoint`, `backend-auth`, `backend-testing` | S01, S11, D12, D14, IM4, IM25, AB16 | `bun run --cwd apps/api test` on the T27 list of N9 (fails first: AC18, AC23 partial 3+7, idempotent replay, parallel over-receipt refused, reversal with reason and no stock, second reversal 409, AB16 kind read under the lock; 401/403 with the PO category keys) | T16, T17, T26 |
| T21 | fe | api-client, form schema | `apps/web/src/features/inventory/fg/` (service, queries, `use.fg.ts`, `fg.schema.ts` and its converter), `apps/web/src/features/inventory/fg/builder/` (`builder.schema.ts`, `components/step-product.tsx`), `apps/web/src/features/inventory/rm/` (service, queries, hooks, form schema), `apps/web/src/features/inventory/fg/import/import.schema.ts` and `apps/web/src/features/inventory/rm/import/import.schema.ts` (local `CODE`/`code` mirror replaced by the `@erp/shared` DTO and header "SKU"), `apps/web/src/lib/rm-cache.ts`, `apps/web/src/lib/utils/error.ts` (N7 codes), `apps/web/src/test/inventory/`, `apps/web/src/test/lib/` | `frontend-api-client`, `frontend-forms`, `import-pipeline`, `frontend-testing` | FA02, FF02, FQ01, FQ07, FD05, IM1b, IM20, L165 | `bun run --cwd apps/web test:logic src/test/inventory src/test/lib` (fails first: role mutations; FG and RM roots invalidated by every item mutation; `sku` in forms, converters, and import previews; N7 messages) | T20 |
| T22 | fe | ui, form | `apps/web/src/features/inventory/fg/components/` (table, toolbar, row actions, role dialogs, status labels, SKU label, print; paired RM section and paired stock setting removed), `apps/web/src/features/inventory/fg/builder/components/`, `apps/web/src/features/inventory/fg/import/components/` (preview column "SKU"), `apps/web/src/test/inventory/fg/` (ui) | `frontend-design`, `frontend-forms`, `frontend-ui`, `import-pipeline`, `print-report`, `export-csv`, `frontend-testing` | DS-F01, DS-F02, DS-F04, DS-W01, DS-N01, FU10 | `bun run --cwd apps/web test:ui src/test/inventory/fg` (actions hidden without the key; ui.md wording); visual: Daftar Produk, FG Builder, Import FG preview | T21 |
| T23 | fe | ui, form | `apps/web/src/features/inventory/rm/components/` (status action, role dialogs, SKU label, print), `apps/web/src/features/inventory/rm/import/components/` and `apps/web/src/features/inventory/rm/stock/import/components/steps/preview.tsx` ("Barcode" → "SKU", `row.sku`), `apps/web/src/features/inventory/rm/stock/components/summary-table/columns.tsx` and its `__tests__/components/stock-summary.test.tsx` (label "SKU"), `apps/web/src/test/inventory/rm/` (ui) | `frontend-design`, `frontend-forms`, `frontend-ui`, `import-pipeline`, `print-report`, `export-csv`, `frontend-testing` | DS-F01, DS-W01, FU10 | `bun run --cwd apps/web test:ui src/test/inventory/rm src/features/inventory/rm/stock/__tests__`; visual: Daftar RM, Import RM preview, Import Stok RM preview | T21 |
| T24 | fe | ui | `apps/web/src/features/inventory/fg/stock/` (HOLD column), `outlet/safety-stock/`, `forecast/rm/`, `forecast/settings/`, `purchase/po/` (`components/form/po-destination.ts` reads `fg_role`), `qc/handover/`, `inventory/issuance/fg/import/components/preview-table.tsx` and `inventory/issuance/rm/import/components/preview-table.tsx` ("Code" → "SKU"), `inventory/fg/stock/components/summary-table/columns.tsx` and its `__tests__/components/stock-summary.test.tsx` (label "SKU"), tests under `apps/web/src/test/{inventory/fg/stock,inventory/issuance,outlet,forecast,purchase,qc}/` | `frontend-ui`, `frontend-api-client`, `import-pipeline`, `frontend-testing` | FU10, FA02 | `bun run --cwd apps/web test:ui src/test/inventory/fg/stock src/features/inventory/fg/stock/__tests__ src/test/inventory/issuance src/test/outlet src/test/forecast src/test/purchase src/test/qc` and `test:logic` on the same folders; `bun scripts/check-parity.ts --strict`; PO create and edit offer an FG warehouse for a dual-role item and not for an RM-only item; visual: Stok FG HOLD column, Import Issuance FG and RM preview | T21 |
| T28 | fe | api-client, route, ui, form | new `apps/web/src/features/purchase/general-item/` (service, queries, hooks, components, form schema), new route `apps/web/src/app/(application)/purchase/general-items/index.tsx`, `apps/web/src/components/layout/sidebar.config.ts` (Purchase menu entry), `apps/web/src/features/rbac/permission/permission-scopes.ts` (scopes of `inventory:item:*`), "Supplier & Harga" dialogs for FG-only (`features/inventory/fg/`) and general items, `apps/web/src/test/purchase/general-item/`, `apps/web/src/test/inventory/fg/supplier/`, `apps/web/src/test/rbac/` | `frontend-design`, `frontend-route`, `frontend-api-client`, `frontend-forms`, `frontend-ui`, `frontend-auth`, `frontend-testing` | FD04, DS-F01, DS-F04, FA02, FF02, IM24, IM26, IM27 | `bun run --cwd apps/web test:logic src/test/purchase/general-item src/test/rbac src/test/inventory/fg/supplier` (fails first: service calls, query keys, permission scopes test; FG-only supplier service and hook: endpoint, payload, invalidation, `ApiClientError` mapping); `bun run --cwd apps/web test:ui src/test/purchase/general-item`; visual: Barang Umum list (paged 25), create dialog, Supplier & Harga | T21 |
| T29 | fe | ui | `apps/web/src/features/purchase/po/` (PO line picker lists RM, FG, and general items; "Tanpa QC" label; "Terima" and "Batalkan penerimaan" actions with a reason ConfirmDialog and one idempotency key per dialog open), `apps/web/src/test/purchase/po/` | `frontend-ui`, `frontend-forms`, `frontend-api-client`, `frontend-testing` | FS10, FF02, IM25 | `bun run --cwd apps/web test:logic src/test/purchase/po` and `test:ui src/test/purchase/po` (fails first: receipt mutation sends one key per dialog open; replay keeps it); `bun scripts/check-parity.ts --strict` (last fe task, L135); visual: PO detail with a general line | T24, T28 |
| T25 | docs | docs | `docs/modules/inventory/item-master/` (`implemented`); every changed file of `docs/modules/inventory/fg/`, `docs/modules/forecast/paired-fg-stock/` (superseded), `docs/modules/forecast/anchor-group/`, `docs/modules/qc/handover-to-fg/`, `docs/modules/prodev/`, `docs/modules/integration/` (stock document reads `item_stocks`), `docs/modules/purchase/` (pair rules become role rules), `docs/modules/forecast/README.md` (eligibility and paired setting), `docs/modules/inventory/rm-stock/README.md`, and every other file under `docs/modules/` that a grep for `paired_fg`, `FAVOURITE`, `count_fg_stock_in_rm_planning`, `fg_stocks`, or `rm_stocks` finds (each hit updated or marked superseded with a link to item-master); `docs/product-context.md`; `docs/prd/README.md`; Postman collection; `docs/testing/item-master-fe-uit.md`; new `docs/testing/item-master-release-runbook.md`; `.agents/skills/backend-dev-flow/references/rules.md`, `rules/data.md`, `.agents/skills/backend-database/SKILL.md` (D07); the impact checklist | `module-documentation`, `lessons-learned` | D07, H06 | links resolve; status `implemented`; `bun run --cwd apps/api postman:validate`; `bun .agents/skills/lessons-learned/scripts/lessons.ts check`; runbook dry run on a copy of production in the ledger (AC17); before the whole-branch CODE review | T1–T24, T26–T29 |

Notes (only decisions a skill template cannot show):

- **N1 — scope proof inside the serial `be` track.** T2–T19 run their own tests with `bun test`, which does not typecheck other modules. A task report lists the `bunx tsc --noEmit -p apps/api` error count before and after the task; the count must not grow in the task's paths. This is evidence of progress only. Route tests load `src/app.ts`, which imports every module; so T1 keeps each `@erp/shared` export that a not-yet-moved module still imports, and the task that moves its last importer removes it (T20 removes the leftovers). A missing named export would stop every route test from loading. The pass condition is T20: every flow §6.2 step 4 command green, before the contract SHA, the `be` security checkpoint, and any `fe` fork.
- **N2 — T1 migrations.** Three folders, one logical change each (D01): tables and enums; backfill (BF-P1..BF-P11 raise and abort; mapping; registry; legacy refs; KA-0.4MM tombstone); FK retarget (data.md#fk-graph steps 2–5). Backfill and retarget SQL are hand-written `--create-only` folders with later timestamps (L072). The migration test runs on the real tables in one rolled-back transaction (L021).
- **N3 — lock helper.** `item-lock.ts` takes every item id of an operation, sorts them, and runs one `SELECT … FOR UPDATE` (flow.md#locks step 3). Every writer in T3–T8, T12, T15–T17 calls it before reading roles. `src/lib/` never imports a module (A08).
- **N4 — test infrastructure.** T1 owns `setup.ts`, `setup.reset.test.ts`, and the migration tests. A shared fixture under `apps/api/src/test/fixtures/` migrates in the earliest task that runs a test using it: `fg-issuance-contract.ts` in T1 (it mirrors the issuance contract), `pair-unit.ts` in T3 (first user `inventory/fg/fg.routes.test.ts`). `rbac.ts` holds no item data and does not change. T20 owns any fixture that no earlier task needs.
- **N5 — task size.** T1, T3, and T13 are large. A worker at the cost cap ends with `Outcome: checkpoint`; the orchestrator dispatches a continuation on the same task. Still one commit per task.
- **N6 — N+1 and query plans (D02, D09, T09).** Each list, detail, or report query that T3, T4, T7, T8, T11, T13, T16, T19, and T26 change gets a batch-read review in the task report and an `EXPLAIN ANALYZE` of the new join on the test database (T19: the live catalog and tombstone merge with its filter and keyset). If no statement-count helper exists for that query, the report says "T09 helper missing" and names the query (`rules/testing.md`).
- **N8 — web compile fixes in the contract lock (L115).** With the parallel `fe` track (exception above), `fe` owns these web fixes from the start; T20 makes no web edit. `bunx turbo run typecheck --filter=@erp/web` must be green at the contract SHA, but T1 renames `code`/`barcode` to `sku` and removes status values and pair fields. T20 makes only the mechanical web edits that the web typecheck lists: field renames, removed enum values (`fg.labels.ts`, `outlet/safety-stock/format.ts`, `forecast/rm/components/rm-filter-row.tsx`), and removed pair fields left as `undefined`-safe reads. No new UI, no new behavior. The T20 report lists every web file it touched; `fe` owns those files from the contract SHA on.
- **N9 — test file per task (PLAN review r1–r5 F1).** A test file runs in the latest task among the code it reaches: direct imports, test helpers and fixtures followed recursively (`prodev.seed.ts`, `qc-flow.fixture.ts`), and subprocess runs of `prisma/seed.ts` or `apps/api/scripts/`. A transitive import audit of all 435 files (it misses a file read through `Bun.file`; `purchase-index-plans` was found this way and moved to T16, L168) under `apps/api/src/test/` on 2026-11-15 found no file below that reaches a later task. `setup.ts` and `src/app.ts` do not count: T1 owns the first, and the second only loads modules (see N1). Paths are under `apps/api/src/test/`. Each task also runs the new tests it writes. Every file still runs, with every assertion, at T20.

| Task | Test files |
|---|---|
| T2 | `lib/` except `fg-slug.test.ts` and `integration-catalog.test.ts` |
| T3 | `inventory/fg/fg.routes.test.ts`, `inventory/fg/fg.clean.references.test.ts`, `inventory/fg/fg.service.sheet-hook.test.ts`, `inventory/fg/edit-grouping.routes.test.ts`, `inventory/fg/edit-grouping.service.test.ts`, `inventory/fg/group-assignment.routes.test.ts`, `inventory/fg/paired-fg-stock-setting.routes.test.ts`, `inventory/pair-invariant.shared.test.ts`, `lib/fg-slug.test.ts` |
| T4 | `inventory/rm/rm.routes.test.ts`, `inventory/rm/rm.forecast-param.test.ts` |
| T5 | new `inventory/role/` |
| T6 | `inventory/fg/import/`, `inventory/fg/builder/` except `builder.bom.test.ts` and `builder.service.test.ts`, `inventory/fg/sheet/`, `inventory/rm/import/`, `inventory/rm/sheet/`, `inventory/fg/paired-rm/` (replaced by role tests), `inventory/fg/fg.service.test.ts`, `inventory/fg/fg.filters.test.ts`, `inventory/fg/fg.create-pair.service.test.ts`, `inventory/fg/fg.pair-create-delete.routes.test.ts`, `inventory/fg/fg.trash-paired-rm.service.test.ts`, `inventory/fg/group-assignment.service.test.ts`, `inventory/fg/paired-fg-stock-setting.service.test.ts`, `inventory/pair-invariant.writers.test.ts`, `inventory/pair-invariant.imports.test.ts`, `inventory/rm/rm.service.test.ts`, `inventory/rm/rm.service.sheet-hook.test.ts`, `inventory/rm/supplier-limit.races.test.ts` |
| T7 | `inventory/fg/stock/`, `inventory/rm/stock/`, `inventory/stock-condition/` |
| T8 | `inventory/issuance/`, `reports/stock-issuance-reports.service.test.ts`, `reports/stock-issuance-reports.routes.test.ts` |
| T9 | `master/` except `charge-category/charge-category.seed.test.ts`, `reports/master-reports.routes.test.ts` |
| T10 | new `inventory/item-retention/` |
| T11 | every `forecast/forecast.*.test.ts`, `forecast/settings/` except `prodev-group.test.ts` and the seven seed, fixture, bootstrap, and repair files listed under T20 |
| T12 | `forecast/recipe/` except `prodev-guard.test.ts` |
| T13 | `forecast/rm/` except `work-order-source.test.ts`, `prodev-supply.test.ts`, `rm-forecast.read.shared.test.ts`, and `anchor-group/anchor-group.qc.test.ts`; `forecast/stock-condition-availability.test.ts`; `reports/forecast-reports.service.test.ts`, `reports/forecast-reports.routes.test.ts`; `inventory/fg/builder/builder.bom.test.ts` |
| T14 | `forecast/discontinue/` |
| T15 | `prodev/`, `inventory/fg/prodev-guard.test.ts`, `forecast/prodev-seed.test.ts`, `forecast/settings/prodev-group.test.ts`, `forecast/recipe/prodev-guard.test.ts`, `forecast/rm/work-order-source.test.ts`, `forecast/rm/prodev-supply.test.ts`, `forecast/rm/rm-forecast.read.shared.test.ts` |
| T16 | `purchase/` except `po/po.cancel-incoming.test.ts` and `receipt/receipt.routes.test.ts`, `suppliers/`, `migration/purchase-index-plans.test.ts` (it reads `po.service.ts` through `Bun.file`, found by the T1 worker), `inventory/rm/supplier-currency.races.test.ts`, `inventory/fg/builder/builder.service.test.ts`, `reports/master-reports.service.test.ts` |
| T17 | `qc/`, `purchase/po/po.cancel-incoming.test.ts`, `purchase/receipt/receipt.routes.test.ts`, `forecast/rm/anchor-group/anchor-group.qc.test.ts` |
| T18 | `outlet/`, `warehouse/` |
| T19 | `integration/`, `lib/integration-catalog.test.ts` |
| T26 | new `purchase/general-item/`, new `inventory/fg/supplier/` |
| T27 | new `purchase/receipt/general/` |
| T20 | the full suite (`bun run --cwd apps/api test`), which also covers `forecast/settings/forecast-groups.seed.test.ts`, `forecast-growth.seed.test.ts`, `forecast-percentages.seed.test.ts`, `forecast-percentages.repair.test.ts`, `production-fixtures.test.ts`, `publish-fixtures.test.ts`, `settings.bootstrap.test.ts`, `master/charge-category/charge-category.seed.test.ts`, `arch/`, `scripts/`, and every file outside the task lists |

Tests of the removed pair features are replaced by role tests with the same or stronger assertions, never deleted without a replacement.
- **N7 — error codes (api.md "codes fixed in the plan").**

| Code | Status | Case |
|---|---|---|
| `ITEM_NOT_FOUND` | 404 | slug, legacy slug, or SKU not found, or item in Trash for a write |
| `ITEM_ROLE_ACTIVE` | 409 | add a role that is active already |
| `ITEM_LAST_ROLE` | 409 | remove the last active role |
| `ITEM_ROLE_IN_USE` | 409 | a removal guard of flow.md#roles; `details.reason` = `HOLD_BALANCE`, `OPEN_QC`, `OPEN_PO`, `OPEN_WORK_ORDER`, `RECIPE_COMPONENT`, `FG_DESTINATION_OPEN` |
| `ITEM_FRACTIONAL_OBLIGATION` | 409 | add the FG role with a fractional obligation |
| `ITEM_ROLE_FORBIDDEN` | 403 | the actor lacks a key of another role (IM5, IM6) |
| `ITEM_SKU_TAKEN` | 409 | the SKU is in `item_sku_registry` |
| `ITEM_SKU_LOCKED` | 422 | SKU edit after an FG role row (IM1a) |
| `ITEM_DISCONTINUED` | 422 | a new PO line for a `DISCONTINUE` item |
| `STOCK_QTY_NOT_WHOLE` | 422 | fractional quantity for an item with the FG role (stock, issuance, PO, QC) |
| `STOCK_HOLD_NOT_ALLOWED` | 422 | `HOLD` outside a `QC_INCOMING` warehouse for an item without the RM role (IM10) |
| `PRODEV_OPEN_MEMBER` | 409 | existing Prodev guard, reused (IM12) |
| `FORBIDDEN` | 403 | existing fragrance guard, `ForbiddenError` default code (`rm.service.ts:49`, `src/lib/errors.ts:31`), reused (IM19) |
| `STOCK_INSUFFICIENT` | 400 | existing ledger error, reused |

## Coverage of the module docs (L007)

| Item | Task |
|---|---|
| IM1, IM1a, IM1b, IM21 | T1, T3, T4 (canonical versus legacy slug), T6 (headers), T21, T23, T24 (import previews) |
| IM2, IM6, IM7 | T5 |
| IM3, IM5 | T3, T4, T11, T14, T15, T18 |
| IM4 | T2 (helper), every writer task |
| IM8 | T1, T7 |
| IM9 | T2, T5, T7, T8, T16, T17 |
| IM10, IM11 | T2, T7 |
| IM12 | T3, T5, T15 |
| IM13 | T13 |
| IM14 | T12 |
| IM15 | T16 |
| IM16 | T20 (arch test), T3–T19 (no old-table writes) |
| IM17 | T1 |
| IM18 | T1, T3, T4 (legacy slug lookup), T17 |
| IM19 | T3, T4, T5, T6 |
| IM20 | T6 (sheets), T21 (web roots) |
| IM22 | T1 (KA), T10, T19 |
| IM23 | T19 |
| IM24, IM27 | T26, T28 |
| IM25 | T27, T29 |
| IM26 | T1 (FK), T26, T28 |
| AC18, AC23, AB16 | T27 |
| AC19 | T16 (PO line saves), T17 (QC chain) |
| AC20, AC21, AC22, AC24, AB17 | T26 |
| AB18 | T6 (import row error) |
| AC1, AC2, AC15 | T5; AC1 visual in T22 |
| AC3 | T13 |
| AC4, AC10 | T17 |
| AC5, AC6 | T2 (AC6 also T5) |
| AC7, AC12 | T1 |
| AC8, AC11 | T0 (baseline), T19 |
| AC9 | T16 |
| AC13 | T7, T24 |
| AC14 | T3, T19 |
| AC16 | T4 (registry), T19 (documents) |
| AC17 | T25 |
| AB1, AB3, AB14, AB15 | T5 |
| AB2, AB7, AB9, AB11, AB12, AB13 | T3 |
| AB5 | T20 |
| AB6, AB8, AB10 (import) | T6 (AB8 also T8); AB10 restore in T3 |

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| be | `claude:opus` (main executor) | `feature/item-master-be` | `apps/api/` (prisma, src, scripts, prisma seeds), `packages/shared/src/` (except the frozen PO schemas and the integration wire schemas), `docs/modules/inventory/item-master/api.md` (T1 RM status row only), `docs/reviews/2026-11-15-item-master-be-security.md`; in T20 only, the `apps/web/src/` files of N8 | other `apps/web/` writes, other `docs/` |
| fe | `claude:sonnet` | `feature/item-master-fe` (from the contract SHA) | `apps/web/src/features/{inventory,outlet/safety-stock,forecast/rm,forecast/settings,purchase/po,qc/handover}/`, `apps/web/src/lib/rm-cache.ts`, `apps/web/src/lib/utils/error.ts`, `apps/web/src/test/{inventory,outlet,forecast,purchase,qc,lib,rbac}/`, `apps/web/src/routeTree.gen.ts`, `apps/web/src/features/purchase/general-item/`, `apps/web/src/app/(application)/purchase/general-items/`, `apps/web/src/components/layout/sidebar.config.ts`, `apps/web/src/features/rbac/permission/permission-scopes.ts` (new `inventory:item:*` keys, `frontend-auth` Checklist A), `docs/reviews/2026-11-15-item-master-fe-security.md` | `apps/api/`, `packages/`, other `docs/` |
| docs | orchestrator (this session) | `feature/item-master`, after the tracks merge | every file of T25, `docs/prd/README.md`, the plan ledger, every review record `docs/reviews/2026-11-1*-item-master-*` except the two security evidence files | `apps/*/src/`, `packages/` |

T1 adds the `inventory:item:*` keys, so `fe` owns `permission-scopes.ts` (T28). The role seed that grants the new keys is part of T20. The N8 web files belong to `be` until the contract SHA and to `fe` after it, the same hand-over as the contract files (flow §6.2). The tracks never write one file at the same time, because `fe` forks from the contract SHA.

## Execution Context

- Execution mode: `1` from T2 on (user, 2026-11-15 19:40; T0–T1 ran in mode 2). Local database steps run without a prompt (user, 2026-11-15); the orchestrator stops for business or design decisions, a failed worker, and the security checkpoint
- Transport: `cli`
- Orchestrator: `claude:claude-opus-5-5` (this session)
- Doc author: `claude:claude-opus-5-5` (this session)
- Doc reviewer: `codex:gpt-6.1-sol` effort high
- Main executor (be, T0–T20): `claude:opus`
- Parallel executors: fe = `claude:sonnet` (after the contract SHA). The roster's be-forecast and be-ops executors fold into the serial `be` track (PLAN review r1 F1)
- Code reviewer: `codex:gpt-6-luna` effort medium
- Review cap: 5 per stage (Full)
- Cost cap per Claude worker launch: $30 (`--max-budget-usd`)
- Finish: stop before push
- GitHub tracking: no
- Team mode: solo
- Contract SHA: `PENDING` (the T20 commit)
- Fork SHA (track worktrees start here): `be` = `56cf3460c` (worktree `../ERP-FLAMBOYAN-item-master-be`, branch `feature/item-master-be`); `fe` = `8b75bf7d2` (T1 + fix, worktree `../ERP-FLAMBOYAN-item-master-fe`, branch `feature/item-master-fe`; exception, Track shape §3)
- Base commit: `56cf3460c` (plan approval)
- Environment per track (O3, 2026-11-15):

| Owner | Development database | Test database | `REDIS_DB` dev / test | Scope |
|---|---|---|---|---|
| be | `flamboyan_item_master_be` (since T0: a restore of the copy of production, migrated to `20261114102523`; used to test the T1 backfill) | `flamboyan_item_master_be_test` | 8 / 9 (both 0 keys at assignment, L105) | `apps/api` tests, migrations; T0 also reads the copy of production read-only (user approval 2026-11-15) |
| fe | none | none | none | Vitest only |
| orchestrator O7 | reuses the `be` slot after the `be` track settles | same | same | baseline and final verify |

## Ledger

Format and writer: `docs/ai-development-flow.md` §7.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| design | – | codex:gpt-6.1-sol high | 142c270a4 → b653dcf39 | DESIGN review r1–r6 (r6 fix-only) | closed at the cap; F36, F37 by user decision | `docs/reviews/2026-11-14-item-master-design-r1.md` … `-r6.md` |
| review-PLAN-r1 | – | codex:gpt-6.1-sol high | 016203e51 | PLAN review r1 | REVISE, 2 high, 10 medium, 2 low | `docs/reviews/2026-11-15-item-master-plan-r1.md` |
| review-PLAN-r2 | – | codex:gpt-6.1-sol high | c632f3857 | PLAN review r2 | REVISE, 0 high, 7 medium, 2 low | `docs/reviews/2026-11-15-item-master-plan-r2.md` |
| review-PLAN-r3 | – | codex:gpt-6.1-sol high | 05e48c7ce | PLAN review r3 | REVISE, 0 high, 6 medium | `docs/reviews/2026-11-15-item-master-plan-r3.md` |
| review-PLAN-r4 | – | codex:gpt-6.1-sol high | c20b74054 | PLAN review r4 | REVISE, 0 high, 1 medium, 1 low | `docs/reviews/2026-11-15-item-master-plan-r4.md` |
| review-PLAN-r5 | – | codex:gpt-6.1-sol high | 974ac7042 | PLAN review r5 (first launch failed: usage limit; rerun after an account switch) | REVISE, 0 high, 2 medium | `docs/reviews/2026-11-15-item-master-plan-r5.md` |
| review-PLAN-r6 | – | codex:gpt-6.1-sol high | 41c34a4cf | PLAN review r6 (fix-only) | REVISE, 1 medium, 1 low; loop closed at the cap | `docs/reviews/2026-11-15-item-master-plan-r6.md` |
| design-change | – | user + codex:gpt-6.1-sol high | d09b4c3f0 → fb4139521 | DESIGN r7 (change after approval), r8, r9 (fix-only) | r9 APPROVED | `docs/reviews/2026-11-15-item-master-design-r7.md` … `-r9.md` |
| plan-change | – | codex:gpt-6.1-sol high | fb4139521 → ee07c1444 | PLAN r7 (change after approval), r8 (fix-only) | r8 APPROVED | `docs/reviews/2026-11-15-item-master-plan-r7.md`, `-r8.md` |
| approval-2 | – | user | 703c9d258 | revised plan approved (general items, PO to items), mode 2 kept | approved | this row |
| execute | T1 | claude:opus (Claude Code 2.1.325), $30 cap per launch, 6 launches (A, B1 cut by sleep, B1 continuation, A2, B1-adjust, B2) | 2a34c9771 → 3742a4eaf | `bun run --cwd packages/shared gate`; `bun run check:parity`; `bun run test:migration`; `bunx --bun tsc` API and web | shared gate 0 (1365/0); parity 0 error 0 warn; test:migration 281 pass, 3 skip, 1 fail (`purchase-index-plans`, N9 → T16); API tsc 878 errors in 111 files, web 278 in 108 (N1, until T20) | `/tmp/item-master/T1*.out` |
| orchestrator check | T1 | orchestrator | 3742a4eaf | ownership of the 81 files; removed old tests compared by name; spreadsheet-prefix guard located in `ItemSkuSchema` with tests | ok: removed tests cover deleted pair features or have renamed equivalents (V9, SKU prefix tests) | this row |
| risk | T1 | – | 3742a4eaf | process deviations reported by the worker: a test run piped to `tail`; old test fixtures updated by a worker subagent and checked by `--stat` only; no RED for the N4 fixture; DB-backed RED of B1-adjust failed with 42P01 (empty database), not on the old logic | accepted; the orchestrator checked the removed tests by name; the CODE review of the be track reads every changed test | this row |
| execute | T1 fix | claude:opus | 3128e53ca → 53bf1ab50 | BF-P4 allows the KA-0.4MM zero stock rows, 1:1 recipe, and forecast parameter; the backfill deletes the recipe and parameter with notices (user decision) | RED 24/4 → GREEN 28/0; test:migration 286 pass, 3 skip, 1 fail (N9 → T16) | `/tmp/item-master/T1fix1.out` |
| dev proof | T1 | orchestrator | 53bf1ab50 | local restore of the copy of production: deploy 1 stops at BF-P1 (A10M unpaired) → simulate the A10M pairing → deploy 2 stops at BF-P4 (KA-0.4MM live) → simulate KA-0.4MM in Trash → deploy 3 succeeds | RC1 91/91, RC2 42/42 and 75/75, RC3 0 mismatching keys (33,053,327), RC4 265,917, RC5 117/117, RC6 0/0; 5 overlap keys, all Q3; no summed key | `/tmp/item-master/dev-deploy3.log`; runbook steps: pair A10M in the app, trash FG KA-0.4MM |
| post-loop | – | claude:claude-opus-5-5 (orchestrator) | 41c34a4cf → 8b84763ba | fixture schedule (r6 F1), T3/T4 text (r6 F25), Mermaid semicolons (L167) | not reviewed; accepted risk by the user's approval | `docs/reviews/2026-11-15-item-master-plan-r6.md` → Author fixes after the loop |
| approval | – | user | 8b84763ba | plan approved, mode 2 | approved | `56cf3460c` |
| O3 | – | claude:opus (Claude Code 2.1.325) | 56cf3460c | worker smoke probe on throwaway branch `probe/claude-worker` in the `be` worktree, `--max-budget-usd 2` | pass: both commits, Bun 1.3.14, Postgres and Redis reachable, no file left, no prompt; branch deleted | `/tmp/item-master/probe.out` |
| O3 | – | orchestrator | 56cf3460c | `createdb` x2, `REDIS_DB` 8/9 checked empty, `bun install` (lockfile restored), `migrate deploy` x2, `prisma generate`, API build | ok | Environment per track |
| execute | T0 | claude:opus (Claude Code 2.1.325), $30 cap | 56cf3460c → 3123d875b | seed + capture on `flamboyan_item_master_be_test`, 2 seeds and 4 captures, `diff -r` | succeeded; byte-identical runs; 12 files committed, no credential in them (orchestrator check) | `/tmp/item-master/T0.out`; sha256 per file in the two baseline README folders |
| T0 (b) | T0 | orchestrator | 3123d875b | read-only capture on the copy of production (`default_transaction_read_only=on`); RM Recommendation failed there with P2022 (the copy is 19 migrations behind), so `pg_dump` of the copy → restore into `flamboyan_item_master_be` → `migrate deploy` → capture again; second capture identical; integration outputs identical between the direct copy and the migrated local copy | ok; the copy of production unchanged; outputs only under `/tmp/item-master/baseline-prod*/` (never committed) | `/tmp/item-master/baseline-prod-local/SHA256SUMS` (e.g. rm-recommendation 163ca8bd9099…, catalog-finished-goods-full 0307e1f3d9ad…) |
