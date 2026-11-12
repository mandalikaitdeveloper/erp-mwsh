# Plan: rm-paired-fg-stock

Date: 2026-11-12 · Branch: `feature/rm-paired-fg-stock` (flow §2.0) · Tier: Full
Modules: [forecast paired FG stock](../modules/forecast/paired-fg-stock/README.md) · [inventory FG](../modules/inventory/fg/README.md) (F1–F3)

## Change brief

A paired RM that is bought arrives as FG stock (QC handover RM −qty, FG +qty), so the RM Recommendation sees RM stock 0 and asks to buy again. Example `KEM-GIF`: RM 0, FG 890.
- FG gets one boolean setting, default off, set in Create FG, FG Builder, and Edit FG with `inventory:fg:write` (FG README F1–F3).
- When it applies (forecast README PS1, PS2), RM planning stock = RM stock + paired FG stock × the paired line multiplier (PS3). In `FG_BOM` the paired line uses a second, gross forecast with the same safety (PS4, PS4a); other lines stay net. `RM_ENGINE` keeps the stored need (PS5).
- One stock number with "(RM x + FG y)" on Recommendation, Planning, Work Order dialog; the sum in Master RM "Need Purchase", CSV, and print ([ui.md](../modules/forecast/paired-fg-stock/ui.md)).
- Contract: one column on `finish_goods`, an optional field on `RequestFGSchema`/`ResponseFGSchema`, an optional `paired_fg_stock` object on the RM row response ([api.md](../modules/forecast/paired-fg-stock/api.md)). Additive (H06). No new endpoint, no permission key.
- Non-goals: FG import/export, the Master RM engine adjust, Prodev Recommendation, PO candidates, an automatic setting for every pair.

## Tasks

| # | Track | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | contract | migration, shared contract | `apps/api/prisma/schema.prisma` (`FinishGood`), `apps/api/prisma/migrations/<ts>_fg_count_stock_in_rm_planning/migration.sql`, `packages/shared/src/inventory/fg/fg.schema.ts`, `fg.schema.test.ts`, `packages/shared/src/forecast/rm/rm-forecast.schema.ts`, `rm-forecast.schema.test.ts`, `apps/api/src/test/inventory/fg/sheet/sheet.utils.test.ts` (fixture only, amendment A1) | `backend-database`, `backend-dev-flow` | D01, D11, H01, H06, H07 | One contract-lock commit (L111). Two phases (`orchestrator` O4): schema edit → main session `migrate dev --create-only` (or `migrate diff`, L085) → SQL reviewed (ADD COLUMN only, no `DROP`). From `apps/api`: `env DATABASE_URL=<contract dev db> bunx prisma migrate deploy`; same `migrate status`; `bunx prisma generate`; `env DATABASE_URL=<contract test db> bunx prisma migrate deploy`; `bun run test:migration`; on the contract dev db (restored data), `SELECT count(*) FROM finish_goods WHERE count_fg_stock_in_rm_planning` returns 0 (every existing FG off, F1). Then `cd packages/shared && bun test src/inventory/fg src/forecast/rm` (new cases fail first); `bun run --cwd packages/shared gate`; `bun run check:parity`; `bun run --cwd apps/web typecheck` | – |
| T2 | be | service, endpoint | `apps/api/src/modules/application/inventory/fg/fg.service.ts`, `fg.controller.ts`, `builder/builder.service.ts`, `builder/builder.controller.ts`, the FG response mapper they use, `apps/api/src/test/inventory/fg/paired-fg-stock-setting.service.test.ts`, `paired-fg-stock-setting.routes.test.ts`, `apps/api/src/test/inventory/fg/import/` (one regression case) | `backend-endpoint`, `backend-auth`, `backend-testing` | A04, S01, S02, S10, H02, T05 | `bun run --cwd apps/api test src/test/inventory/fg/paired-fg-stock-setting` (fails first): create, builder, edit write the value; omitted on edit keeps it; no pair check (F2); 401, 403, 422 non-boolean; a caller with `inventory:fg:write` and without `inventory:fg:forecast:write` sets it (AB23); activity log names the value on create and old → new on change, nothing on same value (F3); FG import update keeps the value and FG import create writes off (F1); `POST /inventory/fg` without the field writes off (F1); `GET /inventory/fg/:slug` and the FG list return the saved value and parse with `ResponseFGSchema` (AC17 reopen, H06); a setting change writes no `rm_forecasts`, `rm_need_overrides`, Work Order, or PO row (PS8). Then `bun run --cwd apps/api test src/test/inventory/fg` | T1 |
| T3 | be | service | `apps/api/src/modules/application/forecast/recipe/recipe-bom.shared.ts`, `apps/api/src/lib/planning/recipe-bom.utils.ts` (only if a type needs it), `apps/api/src/test/forecast/recipe/recipe-bom.paired-gross.test.ts` | `backend-database`, `backend-testing` | A04, D09, T05 | `bun run --cwd apps/api test src/test/forecast/recipe/recipe-bom.paired-gross` (fails first): an FG in the new set gets the net forecast and a second, clamped gross forecast, both with the same safety addition and one safety line (PS4a, see N1); `grossFgIds` behavior unchanged. Then `bun run --cwd apps/api test src/test/forecast/recipe src/test/forecast/rm/rm-planning.anchor.test.ts` | T1 |
| T4 | be | service | `apps/api/src/modules/application/forecast/rm/internal/rm-planning.source.shared.ts`, `rm-planning.read.shared.ts`, `rm-forecast.read.shared.ts`, new `rm-planning.paired-stock.shared.ts`, `apps/api/src/test/forecast/rm/rm-planning.paired-stock.test.ts` | `backend-database`, `backend-testing` | A04, A05, D09, T05, T09 | `bun run --cwd apps/api test src/test/forecast/rm/rm-planning.paired-stock` (fails first): AC1 (KEM-GIF RM 0 + FG 890), AC2 (GS15 lines stay net), AC3 (gross paired line, no double count), AC3a (safety unchanged on both lines), AC4 (anchor member ignores it), AC5 (`RM_ENGINE`), AC6 (DISCONTINUE, NEW_LAUNCHING, Trash), AC6b (no pair → no effect; after pair → effect), AC8 (one batch query per page, see N2); PS6 (a lot of the paired RM counts in "Di QC" before the QC handover and in the FG contribution after it, never in both); PS8 (a read writes nothing); list and detail return `paired_fg_stock` and `current_stock` = sum (N3). Then `bun run --cwd apps/api test src/test/forecast/rm` | T3 |
| T5 | be | service | `apps/api/src/modules/application/forecast/rm/internal/rm-planning.report.shared.ts`, `rm-planning.scope.shared.ts` (only if it reads stock), the export path of `rm-forecast.service.ts` (only if it reads stock outside the row), `apps/api/src/test/forecast/rm/rm-planning.paired-stock.report.test.ts` | `backend-testing`, `export-csv`, `print-report` | A04, T05 | `bun run --cwd apps/api test src/test/forecast/rm/rm-planning.paired-stock.report` (fails first): AC7 backend part: `/export`, `/planning/report`, `/report/csv`, `/report/print` show the sum in the stock column, no new column; AC7a: Master RM row `current_stock` is the sum and a Master RM adjust stores `need_produce` on RM stock only. Then `bun run --cwd apps/api test src/test/forecast/rm` | T4 |
| T6 | fe | form, ui | `apps/web/src/features/inventory/fg/components/form/rm-recommendation-fields.tsx` (new), `create.tsx`, `edit.tsx`, `apps/web/src/features/inventory/fg/fg.schema.ts` (form defaults only), `apps/web/src/features/inventory/fg/builder/components/step-product.tsx`, `apps/web/src/features/inventory/fg/builder/builder.schema.ts` (defaults only), `apps/web/src/test/inventory/fg/rm-recommendation-fields.test.tsx`, `apps/web/src/test/inventory/fg/fg-form-payload.test.ts` | `frontend-forms`, `frontend-ui`, `frontend-auth`, `frontend-testing` | FF01, FF03, FU01, FS01, DS-N01, DS-B01 | `bun run --cwd apps/web test:ui src/test/inventory/fg/rm-recommendation-fields` (fails first): section **Rekomendasi RM** in Create FG, Edit FG, FG Builder; default off; shown with `inventory:fg:write` only (no `inventory:fg:forecast:write` needed); hint **Berlaku setelah FG punya RM pasangan** per FG ui.md item 3. `bun run --cwd apps/web test:logic src/test/inventory/fg/fg-form-payload` (fails first): create, builder, edit send the boolean; edit sends the loaded value. `visual: Create FG, FG Builder step Produk, Edit FG` | T1 |
| T7 | fe | ui | `apps/web/src/features/forecast/rm/components/recommendation-columns.tsx`, `planning-columns.tsx`, `work-order-dialog.tsx`, `apps/web/src/features/forecast/rm/paired-fg-stock.labels.ts` (new), `apps/web/src/features/forecast/rm/planning-report.ts` (only if the stock column needs a change), `apps/web/src/test/forecast/rm/paired-fg-stock.labels.test.ts`, `apps/web/src/test/forecast/rm/paired-fg-stock-cells.test.tsx`, `apps/web/src/test/forecast/rm/paired-fg-stock.report.test.ts` | `frontend-ui`, `frontend-testing` | FU01, FT02, DS-W01 | `bun run --cwd apps/web test:logic src/test/forecast/rm/paired-fg-stock.labels` (fails first): text "(RM x + FG y)" from `paired_fg_stock`; none without it. `bun run --cwd apps/web test:ui src/test/forecast/rm/paired-fg-stock-cells` (fails first): Recommendation Net Stock sub-line, Planning "Stok" sub-text, Work Order dialog line; anchor rows unchanged (ui.md items 1–8); Master RM (no `group`, period not read only) "Need Purchase" = Final Forecast Bulan 1 − the summed `current_stock` (AC7a, `columns.tsx:289-290`). `bun run --cwd apps/web test:logic src/test/forecast/rm/paired-fg-stock.report` (fails first): the print and CSV stock column of Recommendation and Planning holds the sum only, no "(RM x + FG y)" text (AC7, `planning-report.ts`). `visual: Rekomendasi RM, Planning RM, Master RM, Work Order dialog, print preview` | T1 |
| T8 | docs | docs | `docs/modules/forecast/paired-fg-stock/`, `docs/modules/inventory/fg/`, `docs/modules/forecast/README.md`, `docs/prd/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json` (FG create, builder, edit example bodies), `docs/testing/rm-paired-fg-stock-fe-uit.md` (new) | `module-documentation` | – | links resolve; status `implemented`; `bun run --cwd apps/api postman:validate`; runs on `feature/rm-paired-fg-stock` after the merge and before the whole-branch CODE review | T2, T5, T6, T7 |

T1 is the contract lock: one commit for the migration and the shared schemas (L111).

Notes (only decisions a skill template cannot show):
- N1: `loadBomProjection` takes a second optional set, the PS1 FG ids. For each, the entry carries the normal net forecast and a gross forecast (clamped at 0) built from the same `buildForecastResponse` call, so the safety addition and the safety line are shared. `grossFgIds` stays as it is for anchor members. `loadRmPlanningSource` uses the gross forecast only for the recipe group whose key is (paired FG, its paired RM).
- N2: one batch read per page: the paired FG of the requested RM ids (id, code, status, `deleted_at`, setting) in one query, then `loadOpeningFgStock` for those FG ids in one call. No query per row. Anchor group items are skipped (PS2).
- N3: `current_stock` = RM stock + FG contribution, `paired_fg_stock` = { FG code, RM stock, FG contribution } only under PS1, so Net Stock, Stok + Open PO, total need, and the recommendation use the sum through the existing `applyRmPlanning` math. Anchor rows keep `ctx.anchor.stock`.
- A1 (amendment 2026-11-12, T1 r1): the new not-null column breaks the `FinishGood` literal fixture `makeFG()` in `apps/api/src/test/inventory/fg/sheet/sheet.utils.test.ts:13-30` (API typecheck TS2322). T1 owns that one fixture line. `ResponseFGSchema` takes the field as optional at the contract lock, because `mapFGResponse` (`fg.service.ts:60`) builds a typed literal; T2 adds the field to the mapper so every FG response carries it, and its Verification already parses detail and list.
- N4: the setting write rides in the existing FG create, builder, and edit transactions. No new lock: the setting has no cross-row invariant (F2 has no pair check).

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | claude:opus | `feature/rm-paired-fg-stock` (feature worktree) | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`, `packages/shared/src/inventory/fg/`, `packages/shared/src/forecast/rm/`, `apps/api/src/test/inventory/fg/sheet/sheet.utils.test.ts` (fixture only, A1) (no route, flow §6.2) | `apps/web/`, `apps/api/src/` |
| be | claude:opus | `feature/rm-paired-fg-stock-be` | `apps/api/src/modules/application/inventory/fg/`, `apps/api/src/modules/application/forecast/recipe/`, `apps/api/src/modules/application/forecast/rm/internal/`, `apps/api/src/modules/application/forecast/rm/rm-forecast.service.ts`, `apps/api/src/lib/planning/recipe-bom.utils.ts`, `apps/api/src/test/inventory/fg/`, `apps/api/src/test/forecast/recipe/`, `apps/api/src/test/forecast/rm/`; after the contract SHA also `apps/api/prisma/`, `packages/shared/src/inventory/fg/`, `packages/shared/src/forecast/rm/` (a change pauses `fe`) | `apps/web/` |
| fe | claude:opus | `feature/rm-paired-fg-stock-fe` | `apps/web/src/features/inventory/fg/`, `apps/web/src/features/forecast/rm/`, `apps/web/src/test/inventory/fg/`, `apps/web/src/test/forecast/rm/` | `apps/api/`, `packages/` |
| docs | orchestrator (this session) | `feature/rm-paired-fg-stock`, after the tracks merge | `docs/modules/forecast/paired-fg-stock/`, `docs/modules/inventory/fg/`, `docs/modules/forecast/README.md`, `docs/prd/README.md`, Postman collection, `docs/testing/rm-paired-fg-stock-fe-uit.md`, the plan's ledger | `apps/*/src/`, `packages/` |

No permission key, so `fe` does not touch `permission-scopes.ts`. No new route, so `routeTree.gen.ts` stays.

## Execution Context

- Execution mode: `1` (Full execution; user, 2026-11-12)
- Transport: `cli` (`ORCA_TERMINAL_HANDLE` unset; each launch gets an Orca tail tab)
- Orchestrator: claude:claude-opus-5-5 (this session)
- Doc author: claude:claude-opus-5-5 (this session)
- Doc reviewer: codex:gpt-6-luna, effort high
- Main executor (contract + be): claude:opus, `--max-budget-usd 25`
- Parallel executors (fe, be-<module>, or `none`): fe = claude:opus, `--max-budget-usd 25`
- Code reviewer: codex:gpt-6-luna, effort medium
- Review cap: 3 per stage
- Code review shape (user decision 2026-11-12): no per-track CODE review in O6; one whole-branch CODE review in O7 after `be` and `fe` both settle and merge
- Finish: stop before push
- GitHub tracking: `yes`
- Team mode: `solo`
- Contract SHA: `f5796cf2`
- Fork SHA (track worktrees start here): `f5796cf2`
- Base commit: `d0aeb1bc`
- Environment per track (development database, test database, `REDIS_DB` index, API port, Vite port):

  | Owner | Dev database (`.env`) | Test database (`.env.test`) | `REDIS_DB` dev / test | Command scope |
  |---|---|---|---|---|
  | contract (feature worktree) | `flamboyan_rmpfs_contract` (restored dump + all migrations) | `flamboyan_rmpfs_contract_test` | 9 / 4 | Prisma, `test:migration`, shared tests; the orchestrator reuses it in O7 |
  | be (`../ERP-FLAMBOYAN-rmpfs-be`) | `flamboyan_rmpfs_be` (restored dump + all migrations) | `flamboyan_rmpfs_be_test` | 10 / 6 | API tests |
  | fe (`../ERP-FLAMBOYAN-rmpfs-fe`) | none | none | none | Vitest only |

  Redis indexes 4, 6, 9, 10 had `dbsize` 0 on 2026-11-12 (L105). API port and Vite port: not used (no dev server in the tracks).

## GitHub

Only when `GitHub tracking: yes`. Filled by `github-tracking` after the approval.

- Milestone: #18
- Issues: contract #285, be #286, fe #287, docs #288
- Branch cleanup: ask after merge (repo setting `delete_branch_on_merge` is off, `POLICY.md`); a `keep` choice is a ledger `cleanup` row

## Ledger

Format and writer: `docs/ai-development-flow.md` §7.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| review-DESIGN-r1 | – | codex:gpt-6-luna high (Codex 0.167.0, cli) | 816de89a | `codex exec -s read-only` | REVISE, 2 medium | `docs/reviews/2026-11-12-rm-paired-fg-stock-design-r1.md` |
| review-DESIGN-r2 | – | codex:gpt-6-luna high | b6ad77a1 | `codex exec -s read-only` | REVISE, 1 medium | `docs/reviews/2026-11-12-rm-paired-fg-stock-design-r2.md` |
| review-DESIGN-r3 | – | codex:gpt-6-luna high | 75bf0630 | `codex exec -s read-only` | REVISE, 1 medium | `docs/reviews/2026-11-12-rm-paired-fg-stock-design-r3.md` |
| review-DESIGN-r4 | – | codex:gpt-6-luna high | 0f3543d3 (fix-only) | `codex exec -s read-only` | APPROVED, 0 | `docs/reviews/2026-11-12-rm-paired-fg-stock-design-r4.md` |
| review-DESIGN-r5 | – | codex:gpt-6-luna high | 3fc8fc8d (user change) | `codex exec -s read-only` | REVISE, 2 medium | `docs/reviews/2026-11-12-rm-paired-fg-stock-design-r5.md` |
| review-DESIGN-r6 | – | codex:gpt-6-luna high | 284d93ca (fix-only) | `codex exec -s read-only` | APPROVED, 0 | `docs/reviews/2026-11-12-rm-paired-fg-stock-design-r6.md` |
| design-approved | – | user | 0a6cf432 | – | approved | this conversation, 2026-11-12 |
| review-PLAN-r1 | – | codex:gpt-6-luna high | 2a62e418 | `codex exec -s read-only` | REVISE, 3 medium | `docs/reviews/2026-11-12-rm-paired-fg-stock-plan-r1.md` |
| review-PLAN-r2 | – | codex:gpt-6-luna high | c94b9cc9 (retry after an Orca restart) | `codex exec -s read-only` | REVISE, 1 medium | `docs/reviews/2026-11-12-rm-paired-fg-stock-plan-r2.md` |
| review-PLAN-r3 | – | codex:gpt-6-luna high | 81dc4814 | `codex exec -s read-only` | REVISE, 1 medium | `docs/reviews/2026-11-12-rm-paired-fg-stock-plan-r3.md` |
| review-PLAN-r4 | – | codex:gpt-6-luna high | f83901ef (fix-only) | `codex exec -s read-only` | APPROVED, 0 | `docs/reviews/2026-11-12-rm-paired-fg-stock-plan-r4.md` |
| plan-approved | – | user | – | – | approved, mode 1 | this conversation, 2026-11-12; GitHub milestone #18, issues #285–#288 |
| readiness | – | claude:opus (Claude 2.1.311, cli) | d0aeb1bc | worker probe (`transports.md` §4) in throwaway worktree `../ERP-FLAMBOYAN-probe-opus` | pass: 2 commits, bun 1.3.14, Postgres and Redis reachable, no file left, no prompt | `/tmp/rm-paired-fg-stock/probe.out`; worktree and branch removed |
| T1-contract-r1 | T1 | claude:opus (Claude 2.1.311, cli) | d110725b → – (no commit) | `bun run --cwd apps/api typecheck:heap` | 2, failed | `apps/api/src/test/inventory/fg/sheet/sheet.utils.test.ts:14` fixture outside T1 ownership; shared RED 24 fail → GREEN 337 pass; migrate deploy dev+test, test:migration, shared gate, api build, web typecheck, parity green; orchestrator check: SQL = ADD COLUMN only (DROP of `supplier_materials_bak_20261014` removed), 0/374 FG on; amendment A1 → `/tmp/rm-paired-fg-stock/contract-phaseB.out` |
| execute | T1 | claude:opus (Claude 2.1.311, cli) | d110725b → f5796cf2 | `typecheck:heap` (api), shared `gate`, `typecheck:heap` (web), `check:parity` | 0 / 0 / 0 / 0, succeeded | `/tmp/rm-paired-fg-stock/contract-cont.out`; orchestrator rerun: shared fg + rm tests 337 pass; migration checksum e927b39c… equal in file, contract dev and test db |
| execute | T6 | claude:opus (Claude 2.1.311, cli) | f5796cf2 → 36da122e | `test:ui src/test/inventory/fg/rm-recommendation-fields`; `test:logic src/test/inventory/fg/fg-form-payload` | 0 (RED 1 first) | RED ui 6 fail / logic 6 fail → GREEN 8/8 + 8/8; `/tmp/rm-paired-fg-stock/fe.out` |
| execute | T7 | claude:opus (cli) | 36da122e → 40445e75 | `test:logic …/paired-fg-stock.labels`, `…/paired-fg-stock.report`; `test:ui …/paired-fg-stock-cells` | 0 (RED 1 first) | GREEN 6 + 6 + 11; web gate 0 |
| security-fe | T6–T7 | claude:opus (cli) | 40445e75 → bf523092 | frontend-security-review f5796cf2..HEAD; `check:security` | 0, PASS | `docs/reviews/2026-11-12-rm-paired-fg-stock-fe-security.md` (no finding; V1, V2 verify after merge; V2 covered by T2 `fg.service.ts:99` mapper) |
| fe-settled | T6–T7 | orchestrator | bf523092 | rerun `test:ui …/paired-fg-stock-cells` (11 pass), `test:logic …/fg-form-payload` (8 pass), `verify-greps.ts --include-ui` (no hit); test content read | 0 | no continuation needed (no security finding); per-track CODE review skipped by user decision |
| execute | T2 | claude:opus (Claude 2.1.311, cli) | f5796cf2 → 5876d30b | `bun run --cwd apps/api test src/test/inventory/fg` | 0 (RED 1 first) | RED 12 fail → GREEN 21; fg suite 558 pass; `/tmp/rm-paired-fg-stock/be.out` |
| execute | T3 | claude:opus (cli) | 5876d30b → 3fbe3f96 | `… test src/test/forecast/recipe src/test/forecast/rm/rm-planning.anchor.test.ts` | 0 (RED 1 first) | RED 3 → GREEN 3; 215 pass |
| execute | T4 | claude:opus (cli) | 3fbe3f96 → 35aabebf (amend of 7da1b0f4) | `… test src/test/forecast/rm` | 0 (RED 1 first) | RED 9 → GREEN 14; rm suite 611 pass; mapper `need_produce` stays on RM stock (AC7a), `current_stock` replaced by the sum after the mapper (`rm-forecast.read.shared.ts:637`) |
| execute | T5 | claude:opus (cli) | 35aabebf → 8d1a7fe1 | `… test src/test/forecast/rm` | 1 (pre-existing flaky `note.service.test.ts`, passes alone; issue #291) | RED 6 on pre-T4 code → GREEN 6 |
| security-be | T2–T5 | claude:opus (cli) | 8d1a7fe1 → 4c8f1535 | backend-security-review f5796cf2..8d1a7fe1; `check:security`; api `gate`; `check:parity` | 0, PASS | `docs/reviews/2026-11-12-rm-paired-fg-stock-be-security.md`: 0 high/medium/low, 2 info. Disposition: F1 (400 message without the RM barcode) accepted risk, same class as the existing BOM guard; F2 by design (anchor precedent, S01/S05) |
| be-settled | T2–T5 | orchestrator | 4c8f1535 | rerun `test src/test/forecast/rm/rm-planning.paired-stock src/test/forecast/recipe/recipe-bom.paired-gross` (23 pass); read the T4 amend and the T5 sum assertions | 0 | no continuation needed; per-track CODE review skipped by user decision |
