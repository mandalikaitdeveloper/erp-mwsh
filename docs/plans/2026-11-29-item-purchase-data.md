# Plan: item purchase data (S2)

Date: 2026-11-29 · Branch: `feature/item-fg-purchase` (flow §2.0) · Tier: Full
Modules: [item](../modules/item/README.md) → [purchase](../modules/item/purchase/README.md)

## Change brief

Slice S2 of the item master adds purchase data to the `item` module: supplier rows (supplier, unit price, currency, MOQ, lead time, preferred; at most 5) on RM items and on FG items, and the FG setting "Rencanakan Pembelian" (README BR1–BR17). Data: a new table `item_suppliers` and a column `plan_purchase` on `items` and `items_archive` ([data.md](../modules/item/purchase/data.md)). API: additive fields on the item list, detail, create, and edit, and a new bulk route `PATCH /api/app/item/fg/plan-purchase` ([api.md](../modules/item/purchase/api.md)). Flows: the lock order supplier → item → rows, and the BR6 check under the item row lock ([flow.md](../modules/item/purchase/flow.md)). Screens: a new FG Builder step "Pembelian", a supplier section on the RM side panel, list columns and filters, and a bulk action ([ui.md](../modules/item/purchase/ui.md)). DESIGN review closed at 674bb05e2 ([r2](../reviews/2026-11-29-item-purchase-design-r2.md)).

Non-goals: import, export, and print of the purchase columns (S2B); any reader of the new data (RM Recommendation S3, PO S4); a backfill; price history (README → Scope).

## Per position

Hand-off order: SA → ARC → BE / FE → ARC (records) → QA (`docs/team.md` → Hand-offs). One holder (Mikael) holds every position; the boundary question runs at each hand-off.

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Mikael | T1–T3 | Ready stop passed (2ec4aa64b); SA hand-off note with the self-review (bc8412a60) | ARC (Mikael) |
| ARC | Mikael | T4–T6, T17–T18 | Start bundle approved, `self-review ARC` row, contract SHA with the `packages/shared` gate green. Records: module docs `implemented`, PRD row `qa`, Postman | BE (Mikael), FE (Mikael); after T17: QA (Mikael) |
| BE | Mikael | T7–T11 | `be` tasks in the ledger, affected tests and API type check green, security evidence, track merged into `feature/item-fg-purchase` | ARC (Mikael) for records |
| FE | Mikael | T12–T16 | `fe` tasks in the ledger, affected tests and web type check green, security evidence, track merged into `feature/item-fg-purchase` | ARC (Mikael) for records |
| QA | Mikael | T19–T22 | CODE branch review `APPROVED`, QA report PASS, no open high or medium finding, sign-off | User (end stop) |

The full gate (`backend-verify`, `frontend-verify`) runs once on the final commit in `branch-finish` §2, in the QA holder's session (flow §1 principle 8). It is not a task.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/item/purchase/README.md`, `docs/modules/item/purchase/ui.md`, `docs/modules/item/slices-todo.md` | `feature-discovery`, `module-documentation` | – | Ready stop recorded (2ec4aa64b); ui.md (bc8412a60) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`, copied from the SA hand-off note in README → Ready | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Hand-off note bc8412a60, next ARC (Mikael). Done | T2 |
| T4 | contract | ARC | migration, shared contract | `apps/api/prisma/schema.prisma` (`Item.plan_purchase`, `ItemArchive.plan_purchase`, model `ItemSupplier`, relation on `Supplier`), `apps/api/prisma/migrations/<ts>_item_purchase_data/migration.sql` (+ hand-written CHECKs, N1), `packages/shared/src/suppliers/supplier-link.schema.ts` + `.test.ts` (moved row object, N2), `packages/shared/src/inventory/rm/rm.schema.ts` (re-export only), `packages/shared/src/item/item-supplier.schema.ts` + `.test.ts`, `packages/shared/src/item/item.schema.ts` + `item.schema.test.ts` (request fields, optional response fields, query params, bulk schema, N3) | `backend-database`, `backend-module` | D01, D11, D13, H01, H06, H07 | One contract-lock commit (L111). Two phases (`orchestrator` O4): schema edit → `migrate diff --script` by the main session → SQL reviewed (no unintended `DROP`; CHECKs added by hand). From `apps/api`: `env DATABASE_URL=<contract dev db> bunx prisma migrate deploy`; same with `migrate status`; `bunx prisma generate`; `env DATABASE_URL=<contract test db> bunx prisma migrate deploy`; `bun run test:migration`. Then `cd packages/shared && bun test src/item src/suppliers src/inventory/rm` (new cases fail first: AC6–AC9, AC20, AC2); `bun run --cwd packages/shared gate`; `bun run check:parity`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` (L247) | T5 |
| T5 | contract | ARC | self-review | – | `feature-plan` | – | Runs before T4 (before the start bundle, `feature-plan` step 8; `templates/plan.md` → T5). Ledger row `self-review ARC`: plan checklist; every endpoint has a consumer; every BR and AC maps to a Verification. T4's own Verification checks the contract | T3 |
| T6 | contract | ARC | hand-off | – | none (hand-off) | – | Contract SHA recorded in Execution Context; PRD row `contract-locked`, `Next: BE, FE`; boundary question (BE and FE: parallel option). ARC stops until the T11 and T16 hand-offs | T4, T5 |
| T7 | be | BE | service | `apps/api/src/modules/application/item/shared/item-supplier.shared.ts` (new: resolve, lock, BR8 check, replace row set), `apps/api/src/modules/application/item/shared/item.shared.ts` (create and edit with `plan_purchase` and `suppliers`, N4), `apps/api/src/modules/application/item/shared/item-log.shared.ts` (BR15 fields), `apps/api/src/modules/application/item/{fg,rm}/{fg,rm}.controller.ts` (pass the supplier read access), `apps/api/src/test/setup.ts` (delete `item_suppliers` before `suppliers`, N6), `apps/api/src/test/item/purchase/item-supplier.write.test.ts` (new) | `backend-module`, `backend-database`, `backend-testing` | A04, A05, D12, D13, D14, S10, T07 | `bun run --cwd apps/api test src/test/item/purchase/item-supplier.write.test.ts` (fails first) covering AC1–AC5, AC10–AC13, AC15, AC16, AC24, AC27, AB1, AB2 (parallel), AB3 (held-lock race), AB6; `bun run --cwd apps/api typecheck` | T6 |
| T8 | be | BE | service | `apps/api/src/modules/application/item/shared/item.shared.ts` (list and detail: readable rows, `can_edit_suppliers`, `supplier_slug`, `plan_purchase`, supplier name search, N5), `apps/api/src/test/item/purchase/item-supplier.read.test.ts` (new), `apps/api/src/test/item/item-list.test.ts` (search additions only) | `backend-database`, `backend-testing` | D09, S09, S10, T09 | `bun run --cwd apps/api test src/test/item/purchase/item-supplier.read.test.ts src/test/item/item-list.test.ts` (fails first) covering AC14, AC21–AC23, AB4, one-query list (no N+1); `bun run --cwd apps/api typecheck` | T7 |
| T9 | be | BE | endpoint | `apps/api/src/modules/application/item/shared/item-plan-purchase.shared.ts` (new, bulk, N7), `apps/api/src/modules/application/item/fg/{fg.route,fg.controller,fg.schema}.ts`, `apps/api/src/test/item/purchase/item-plan-purchase.test.ts` (new), `apps/api/src/test/item/fg/routes.test.ts`, `apps/api/src/test/item/rm/routes.test.ts` | `backend-endpoint`, `backend-auth`, `backend-testing` | A01, A04, S01, S02, D14 | `bun run --cwd apps/api test src/test/item/purchase/item-plan-purchase.test.ts src/test/item/fg/routes.test.ts src/test/item/rm/routes.test.ts` (fails first) covering AC17–AC20, 401 and 403 per new route and field, `PATCH /api/app/item/rm/plan-purchase` 404; `bun run --cwd apps/api typecheck`; `bun run --cwd apps/api build`; `bun run --cwd apps/web typecheck` | T8 |
| T10 | be | BE | service | `apps/api/src/modules/application/item/retention/item-retention.service.ts` (copy `plan_purchase`), `apps/api/src/test/item/retention/item-retention.test.ts`, `apps/api/src/test/item/purchase/item-supplier.lifecycle.test.ts` (new) | `backend-jobs`, `backend-database`, `backend-testing` | D11, J01 | `bun run --cwd apps/api test src/test/item/retention src/test/item/purchase/item-supplier.lifecycle.test.ts` (fails first) covering AC25, AC26, AC28 (export columns unchanged), retention keeps `plan_purchase`; `bun run --cwd apps/api typecheck` | T7 |
| T11 | be | BE | hand-off | – | none (hand-off) | – | Security gate (`backend-security-review`) with evidence file; affected tests and `bun run --cwd apps/api typecheck` green; `bun run --cwd apps/api test src/test/item src/test/suppliers src/test/inventory/rm` green (AC29 scope before the full suite in `branch-finish`); ledger row `self-review BE`; CODE track review `APPROVED`; track merged into `feature/item-fg-purchase`; next ARC (Mikael). BE stops | T9, T10 |
| T12 | fe | FE | api-client | `apps/web/src/features/item/fg/{fg.service,fg.queries,use.fg}.ts` (bulk `useActionFgPlanPurchase`), `apps/web/src/features/item/item-query-params.ts`, `apps/web/src/features/item/components/item-list-state.ts` (`supplier_slug`, `plan_purchase`), `apps/web/src/test/item/fg/fg.service.test.ts`, `apps/web/src/test/item/fg/use.fg.test.tsx`, `apps/web/src/test/item/item-list-route.test.ts` | `frontend-api-client`, `frontend-route`, `frontend-testing` | FA02, FQ07, FT02 | `bun run --cwd apps/web test:logic src/test/item` (fails first: exact call list of the bulk service, URL params); `bun run --cwd apps/web typecheck` | T6 |
| T13 | fe | FE | form | `apps/web/src/features/suppliers/components/{supplier-picker,supplier-currency-select}.tsx` (moved from `features/inventory/rm/components/`, N8), `apps/web/src/features/inventory/rm/components/rm-supplier-table.tsx`, `apps/web/src/features/inventory/rm/components/form/edit.tsx`, `apps/web/src/features/inventory/rm/components/form/rm-form-fields.tsx` (imports only), `apps/web/src/test/inventory/rm/supplier-options.test.ts` (imports only: `supplier-options.test.ts:5`), `apps/web/src/features/item/components/item-supplier-section.tsx` (new, cards), `apps/web/src/features/item/item-supplier-form.ts` (new, form rows ↔ request DTO), `apps/web/src/features/item/rm/rm-item-form.schema.ts`, `apps/web/src/features/item/fg/builder/builder.schema.ts`, `apps/web/src/features/item/fg/builder/builder.utils.ts`, `apps/web/src/test/item/item-supplier-form.test.ts` (new), `apps/web/src/test/item/rm/rm-item-form.schema.test.ts`, `apps/web/src/test/item/fg/builder/` | `frontend-forms`, `frontend-ui`, `frontend-testing` | FF01, FF04, F002, DS-O02 | `bun run --cwd apps/web test:logic src/test/item` (fails first: converter omits `suppliers` when read-only, sends `[]` after "Matikan", maps 4-decimal price); `bun run --cwd apps/web test:ui src/test/inventory/rm/rm-supplier-table.test.tsx` (moved picker still renders in the RM dialog); `bun run --cwd apps/web test:logic src/test/inventory/rm/supplier-options.test.ts`; `bun run --cwd apps/web typecheck` | T12 |
| T14 | fe | FE | ui | `apps/web/src/features/item/fg/builder/components/fg-builder-step-pembelian.tsx` (new), `fg-builder-form.tsx`, `fg-builder-step-review.tsx`, `apps/web/src/features/item/rm/components/rm-item-form-sheet.tsx`, `apps/web/src/test/item/ui/fg-builder.test.tsx`, `apps/web/src/test/item/rm/rm-item-form-sheet.test.tsx` | `frontend-design`, `frontend-ui`, `frontend-forms`, `frontend-testing` | DS-F04, DS-F05, DS-O06, DS-M02, FS12 | `bun run --cwd apps/web test:ui src/test/item/ui/fg-builder.test.tsx src/test/item/rm/rm-item-form-sheet.test.tsx` (fails first: step Pembelian shows rows only when on, confirm "Matikan Rencanakan Pembelian?", read-only Alert for `can_edit_suppliers` false, 5-row limit text); `bun run --cwd apps/web typecheck`; visual: FG Builder step Pembelian and RM side panel (browser check after user yes) | T13 |
| T15 | fe | FE | ui | `apps/web/src/features/item/components/table/columns.tsx` (Supplier column + hover card, Rencanakan Pembelian column), `apps/web/src/features/item/components/item-filter-row.tsx`, `apps/web/src/features/item/components/fg-item-list.tsx`, `apps/web/src/features/item/components/item-mass-edit-sheet.tsx`, `apps/web/src/features/item/item-search.ts`, `apps/web/src/test/item/ui/item-list.fg.test.tsx`, `apps/web/src/test/item/ui/item-list.rm.test.tsx`, `apps/web/src/test/item/ui/item-mass-edit.test.tsx` | `frontend-ui`, `frontend-design`, `frontend-testing` | DS-G02, DS-B02, DS-M02, FT02 | `bun run --cwd apps/web test:ui src/test/item/ui` (fails first: column values, filters in URL, refused-batch Alert with SKUs); `bun run --cwd apps/web typecheck`; check each ui.md Elements row and permission matrix line against the components (L230); `bun scripts/check-parity.ts --strict`; visual: both lists | T14 |
| T16 | fe | FE | hand-off | – | none (hand-off) | – | Security gate (`frontend-security-review`) with evidence file; affected tests and `bun run --cwd apps/web typecheck` green; ledger row `self-review FE`; CODE track review `APPROVED`; track merged; next ARC (Mikael). FE stops | T15 |
| T17 | docs | ARC | docs | `docs/modules/item/purchase/*.md` (status `implemented`), `docs/modules/item/README.md`, `docs/prd/README.md` (row `qa`, `Next: QA`), `apps/api/docs/postman/erp-flamboyan.postman_collection.json` | `module-documentation` | – | links resolve; status `implemented`; `bun run --cwd apps/api postman:validate`; committed before the CODE branch review | T11, T16 |
| T18 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit; next QA (Mikael). ARC stops | T17 |
| T19 | qa | QA | black box | `docs/qa/2026-11-29-item-purchase-data.md` → Black box | `frontend-testing`, `backend-testing` | – | One BB case per AC1–AC29 with negative, boundary, and permission cases; every row PASS | T18 |
| T20 | qa | QA | white box | `docs/qa/2026-11-29-item-purchase-data.md` → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | One WB row per BR1–BR17 with `path:line` and its test; AB1–AB6 rows; security evidence files PASS; CODE branch review `APPROVED` | T18 |
| T21 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`; QA final review round `APPROVED` (`.agents/prompt-review.md` → Team mode) | T19, T20 |
| T22 | qa | QA | hand-off | `docs/qa/2026-11-29-item-purchase-data.md` → Sign-off | none (hand-off) | – | QA sign-off, then `branch-finish` (push + draft PR, roster), end stop to the user. QA stops | T21 |

T4 is the contract lock: one task and one commit for the migration and the shared schemas (L111). No new permission key and no new enum (README BR9).

Notes:
- N1 (T4): Prisma cannot write a CHECK. Add by hand in the migration: `items_plan_purchase_fg_check` (`type = 'FG' OR plan_purchase = false`), and on `item_suppliers` `unit_price >= 0`, `min_buy IS NULL OR min_buy >= 0`, `lead_time IS NULL OR lead_time >= 1`. Declare the partial unique `(item_id) WHERE is_preferred` in `schema.prisma` with `where: raw(...)`, as `supplier_materials_one_preferred_per_rm` (`schema.prisma:1781`). Add the partial index `(type, plan_purchase) WHERE deleted_at IS NULL` ([data.md](../modules/item/purchase/data.md)).
- N2 (T4): `packages/shared/src/inventory/rm/rm.schema.ts:16-38` holds `SupplierRefSchema` and `RequestSupplierMaterialSchema`. Move the supplier ref and the row field object to `packages/shared/src/suppliers/supplier-link.schema.ts`; `rm.schema.ts` re-exports the same names, so no RM caller changes (AGENTS.md → Coding guidelines 3). `item/` imports from `suppliers/`, never from `inventory/rm/` (api.md → Reuse).
- N3 (T4): L212. The lock adds `plan_purchase`, `suppliers`, and `can_edit_suppliers` to `ResponseItemSchema` as optional, so the API compiles before T7–T8 fill them. The web reads an absent `plan_purchase` as false, `suppliers` as `[]`, and `can_edit_suppliers` as true; the server stays the authority (BR8). Request fields are optional on create and edit (api.md → Request fields). `QueryRmItemSchema` stays `.strict()` without `plan_purchase` (AC2-style refusal, BR1).
- N4 (T7): today the edit is one conditional `updateMany` (`docs/modules/item/flow.md` → Status lifecycle). With `suppliers` or `plan_purchase` in the body, the edit becomes one transaction in the lock order of flow.md → "Edit with supplier rows": suppliers `FOR KEY SHARE ORDER BY id`, item `FOR UPDATE`, BR8 check after the item lock, BR6 check on the final state, item update with `version + 1`, row set replace. The `version` check stays (409 `STALE_VERSION`).
- N5 (T8): one list query with an `include` of `item_suppliers` → `suppliers` (at most 5 rows per item), plus the count. The supplier filter and search use `some` on `item_suppliers` limited to the readable supplier kinds, as `inventory/rm/rm.service.ts:91,98`.
- N6 (T7): `apps/api/src/test/setup.ts:101` deletes `supplier_materials` before `suppliers`. Add `itemSupplier.deleteMany()` before the supplier delete: the `Restrict` FK otherwise fails the reset (L290).
- N7 (T9): the bulk copies `item-others.shared.ts:20-45` (lock in id order, refuse the batch, one update) and adds one count query of `item_suppliers` for off (409 `ITEM_HAS_SUPPLIERS` with `skus`).
- N8 (T13): `supplier-picker.tsx` and `supplier-currency-select.tsx` get a second user (the item feature). Move them to `apps/web/src/features/suppliers/components/` and update their three importers: `features/inventory/rm/components/rm-supplier-table.tsx:6-7` (both components), `form/edit.tsx:15` and `form/rm-form-fields.tsx:12` (type `SupplierOption`), plus the test `apps/web/src/test/inventory/rm/supplier-options.test.ts:5` (`SupplierOption`, `mergeSupplierOptions`). Found with `grep -rln -e supplier-picker -e supplier-currency-select apps/web/src` (PLAN r2 R2-1). The item feature never imports `features/inventory/rm/` (it goes away at T7 of the item target). Callers before the move: `codegraph callers SupplierPicker SupplierCurrencySelect` in T13.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | ARC (Mikael), executor `claude:sonnet` high | `feature/item-fg-purchase` (this worktree) | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`, `packages/shared/src/item/`, `packages/shared/src/suppliers/supplier-link.schema*.ts`, `packages/shared/src/inventory/rm/rm.schema.ts` (re-export only). ARC keeps these after the lock (team mode) | `apps/web/`, `apps/api/src/` |
| be | BE (Mikael), executor `opencode:9inf/deepseek-v4.1-flash-1017` | `feature/item-fg-purchase-be` | `apps/api/src/modules/application/item/`, `apps/api/src/test/item/`, `apps/api/src/test/setup.ts` | `apps/web/`, `packages/`, `apps/api/prisma/` |
| fe | FE (Mikael), executor `claude:haiku` high | `feature/item-fg-purchase-fe` | `apps/web/src/features/item/`, `apps/web/src/features/suppliers/components/`, `apps/web/src/features/inventory/rm/components/rm-supplier-table.tsx`, `apps/web/src/features/inventory/rm/components/form/edit.tsx`, `apps/web/src/features/inventory/rm/components/form/rm-form-fields.tsx` (imports only), `apps/web/src/test/item/`, `apps/web/src/test/inventory/rm/` (imports only) | `apps/api/`, `packages/` |
| docs | ARC (orchestrator) | `feature/item-fg-purchase`, after the tracks merge | `docs/modules/item/`, `docs/prd/README.md`, Postman collection, this plan's ledger | `apps/*/src/`, `packages/` |
| qa | QA (Mikael) | `feature/item-fg-purchase`, after the records commit | `docs/qa/2026-11-29-item-purchase-data.md`, its review records in `docs/reviews/`, this plan's ledger | `apps/`, `packages/`, `docs/modules/` |

No §6.3 wiring file changes: no new route file (the bulk route goes in `item/fg/fg.route.ts`), no new web route, no permission key.

## Execution Context

- Execution mode: `1` (Full execution; user, start bundle 2026-11-29; executors confirmed as the roster)
- Transport: `orca` (Orca 1.4.279)
- Orchestrator: this session, `claude:opus-5-5`
- Doc author: orchestrator (SA and ARC docs)
- Doc reviewer: `codex:gpt-6-luna` effort high
- Main executor: n/a (team mode: contract and be are separate fields)
- Parallel executors: `be = opencode:9inf/deepseek-v4.1-flash-1017 (no effort flag); fe = claude:haiku effort high` (user, 2026-11-29; the orchestrator reads every test file the fe worker writes, `roster.md` §2)
- Per-position fields: `SA executor = orchestrator (claude:opus-5-5); Contract executor = claude:sonnet effort high; be run shape = worker per task (one large backend task per launch, L215); fe run shape = worker per task; Code reviewer (branch) = codex:gpt-6-luna effort medium; QA final reviewer = codex:gpt-6-luna effort medium`
- Code reviewer: `codex:gpt-6-luna` effort medium; fallback `antigravity:gemini-4-hydrogen-high` (smoke test in O3)
- Review cap: 5 per stage (Full)
- Finish: push + draft PR + CI check (CI is blocked by GitHub billing)
- GitHub tracking: yes
- Team mode: team (`docs/team.md` at `origin/staging`)
- Positions: `SA=Mikael; ARC=Mikael; BE=Mikael; FE=Mikael; QA=Mikael`
- QA report: `docs/qa/2026-11-29-item-purchase-data.md` (black box AC1–AC29, white box BR1–BR17)
- Contract SHA: `PENDING`
- Fork SHA (track worktrees start here): `PENDING`
- Base commit: `PENDING`
- Environment per track (development database, test database, `REDIS_DB` index, API port, Vite port): `PENDING` (O3)

## GitHub

- Milestone: #49
- Phase issues: SA #555 (closed at the SA hand-off), ARC #556, BE #557, FE #558, QA #559
- Issues: contract #560, be #561, fe #562, docs #563
- Branch cleanup: ask after merge (repo auto-delete is off; memory note, `POLICY.md` not yet updated)

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:opus-5-5 (orchestrator, SA = Mikael) | 2ec4aa64b → bc8412a60 | feature-design step 6 part A | pass | README → Ready, SA hand-off note |
| review-DESIGN | r1 | codex:gpt-6-luna high (Orca 1.4.279, Codex 0.172.0) | e3d57fb59 | prompt-review DESIGN, slices A and B | REVISE (1 high rejected, 2 medium accepted) | [r1](../reviews/2026-11-29-item-purchase-design-r1.md) |
| review-DESIGN | r2 | codex:gpt-6-luna high | 674bb05e2 | prompt-review DESIGN delta | APPROVED, 0 open | [r2](../reviews/2026-11-29-item-purchase-design-r2.md) |
| self-review ARC | – | claude:opus-5-5 (orchestrator, ARC = Mikael) | 232cb43ac → plan commit | feature-plan checklist | pass | Every task has Owner, REQUIRED SKILL, Rules, Verification; groups in hand-off order; AC1–AC29 and BR1–BR17 map to T4, T7–T10, T13–T15, T19–T20 Verifications (AC29: T11 + branch-finish); no fe task before T6; no path in two tracks; no §6.3 file touched; executors as the user chose |
| review-PLAN | r1 | codex:gpt-6-luna high | ede32ac0e | prompt-review PLAN, slices P and Q | REVISE (2 high rejected, 1 medium accepted) | [r1](../reviews/2026-11-29-item-purchase-plan-r1.md) |
| review-PLAN | r2 | codex:gpt-6-luna high | 78ffa18b6 | prompt-review PLAN delta | REVISE (1 medium accepted) | [r2](../reviews/2026-11-29-item-purchase-plan-r2.md) |
| review-PLAN | r3 | codex:gpt-6-luna high | 302d8317f | prompt-review PLAN delta | APPROVED, 0 open | [r3](../reviews/2026-11-29-item-purchase-plan-r3.md) |
