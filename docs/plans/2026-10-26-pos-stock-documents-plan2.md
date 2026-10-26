# Plan: POS stock documents, plan 2 (outlet scope and guards)

Date: 2026-10-26 · Branch: `feature/pos-stock-documents-plan2`, cut from plan 1 at `2aad2e01` (flow §2.0) · Tier: Full
Modules: [integration / stock-document](../modules/integration/stock-document/README.md) (design approved at `28b28970`); plan 1: [2026-10-24-pos-stock-documents](2026-10-24-pos-stock-documents.md)

## Change brief

Plan 1 lets any client with `integration:stock:write` post at any outlet, and ERP writers still write at those outlets (accepted risk F2 and BR6 as an operating rule). Plan 2 makes the single writer technical (README → Scope "Plan 2", flow.md → "Plan 2: outlets of a client", "Lock order").

Plan 2 delivers:
- the table `integration_stock_locations`: the outlets one client writes, with `removed_at` history (data.md, BR5);
- the outlet picker in the existing "Ubah Client" dialog, saved through the existing `POST`/`PUT`, plus `GET /api/app/integration-clients/stock-location-options` (api.md, ui.md);
- the stock-document checks: outlet set on the client (422), sign per kind, period window (BR4, BR9, BR12);
- the writer guards: FG import skips, FG adjust and reject answer 409, outlet trash answers 409, outlet clean and FG clean keep referenced rows (BR6, BR17);
- a read-only preflight query for the deploy (flow.md → Deploy of plan 2, AC16).

Non-goals: warehouse documents, read endpoints for documents and movements, the reconciliation report, renaming the scope label (user decision 2026-10-26: keep "Dokumen stok (tulis)").

Out of plan, owned by the user: the deploy steps (POS relay pause, preflight, assignment per outlet, relay resume) and the merge of plan 1 before plan 2 (plan 2 merges `main` after plan 1 lands).

## Tasks

| # | Track | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | contract | migration | `apps/api/prisma/schema.prisma` (model `IntegrationStockLocation`; relations on `IntegrationClient` and `Outlet`), migration `<ts>_integration_stock_locations`, `apps/api/src/test/migration/integration-stock-locations.migration.test.ts`, `apps/api/src/test/setup.ts` (`resetDatabase()` deletes `integrationStockLocation` before `integrationApiKey`, `integrationClient`, and `outlet`) | `backend-database` | D01, D02, D11, D13, L014, L021 | `bunx prisma migrate dev --create-only --name integration_stock_locations` (user-approved), SQL read (N1); `migrate deploy` on dev and `_test`; `migrate status`; `generate`; `bun run test:migration` with the new test failing first (two active rows for one outlet refused; an ended row plus an active row accepted; FK `Restrict` on client and outlet; the migration writes no row, AC16); `bun run typecheck` | – |
| T2 | contract | shared contract | `packages/shared/src/integration/client/client.schema.ts` + `client.schema.test.ts` (`stock_outlet_slugs` on the request, `ResponseIntegrationClientDetailSchema` with `stock_outlets`, option query and response schemas, N7) | `backend-endpoint`, `backend-auth` | H01, H02, H06, H07, S22, D10 | `bun run --cwd packages/shared test src/integration/client` (new cases fail first: 0–500 unique slugs, field optional, option `take` ≤ 100, detail strict); shared gate; api typecheck; api build + web typecheck; `check:parity`. Contract SHA = this commit | T1 |
| T3 | be | service | `apps/api/src/lib/integration-stock-location.ts` (new primitive, N2), `apps/api/src/lib/stock-ledger.ts` (lock-order comment only), `apps/api/src/test/lib/integration-stock-location.test.ts` | `backend-database`, `backend-testing` | A08, D09, D14, S05 | `bun run --cwd apps/api test src/test/lib/integration-stock-location.test.ts` (fails first: one outlet and a set of outlets, active and ended rows, `FOR SHARE` held until commit; held-lock test: a save ends the assignment while the writer waits on the outlet lock, and the writer then reads no active client, N2) | T1 |
| T4 | be | service | `apps/api/src/modules/application/integration-client/integration-client.{schema,service}.ts`, `apps/api/src/test/integration-client/integration-client.service.test.ts`, `apps/api/src/test/integration-client/integration-client.race.test.ts` | `backend-database`, `backend-auth`, `backend-testing` | A05, D03, D12, D14, E03, S05, S10, S14, T07 | `bun run --cwd apps/api test src/test/integration-client/` (fails first): AC10, AC11, AC17, AB10, the desired-set rules of N3, the preflight query of N8 | T2, T3 |
| T5 | be | endpoint | `apps/api/src/modules/application/integration-client/integration-client.{route,controller}.ts`, `apps/api/src/test/integration-client/integration-client.routes.test.ts`, `apps/api/scripts/integration-stock-preflight.ts` (N8) | `backend-endpoint`, `backend-auth`, `backend-testing` | A01, H03, H05, S01, S02, T02 | `bun run --cwd apps/api test src/test/integration-client/integration-client.routes.test.ts` (fails first: option search 401, 403 for a `system:integration:read` token (AB12), 422 for `take` 101, route before `/:code`; detail and PUT answers parse with `ResponseIntegrationClientDetailSchema`; one summary log row per save with counts and first codes, none on a rollback); `bun run --cwd apps/api gate` | T4 |
| T6 | be | service | `apps/api/src/modules/integration/stock-document/stock-document.service.ts`, `apps/api/src/test/integration/stock-document/{stock-document.service.test.ts,stock-document.race.test.ts,stock-document.fixture.ts}` | `backend-database`, `backend-testing` | D12, D14, S05, S13, T07 | `bun run --cwd apps/api test src/test/integration/stock-document/` (fails first): AC12, AC15, AB4 plan 2, AB11, the sign table of flow.md → Kinds, N4; a posting and the production client save (T4) that removes the outlet finish without a deadlock, and the test checks the assignment and the balance after both commit (AC17) | T3, T4 |
| T7 | be | service | `apps/api/src/modules/application/inventory/fg/stock/stock.service.ts` (adjust), `.../reject/reject.service.ts` (create, reverse), `.../import/bulk/bulk.upsert.ts`, tests under `apps/api/src/test/inventory/fg/stock/` | `backend-database`, `import-pipeline`, `backend-testing` | D09, D14, S14, T07 | `bun run --cwd apps/api test src/test/inventory/fg/stock` (fails first): AC13 adjust and reject 409 `STOCK_LOCATION_INTEGRATION_MANAGED`, import row skipped with a warning (N5), AB9; a held-lock save versus an import row; a no-op zero row at a client outlet writes nothing; a retry that waits on the outlet lock of a save answers its replay with one effect, checked apart for adjust (one movement), reject create (two movements, GOOD and REJECT), and reject reverse (two movements) (N10); warehouse and free-outlet paths unchanged | T3 |
| T8 | be | service | `apps/api/src/modules/application/outlet/outlet.service.ts` (`softDelete`, `clean`), `apps/api/src/test/outlet/outlet.service.test.ts` | `backend-database`, `backend-testing` | D11, D14, T07 | `bun run --cwd apps/api test src/test/outlet/outlet.service.test.ts` (fails first): AC13 trash 409 `OUTLET_INTEGRATION_ASSIGNED`, AC18, the trash-versus-save race of AC11 (held lock) | T3 |
| T9 | be | service | `apps/api/src/modules/application/inventory/fg/fg.service.ts` (`clean`), `apps/api/src/test/inventory/fg/fg.clean.references.test.ts` | `backend-database`, `backend-testing` | D11, D14, T07 | `bun run --cwd apps/api test src/test/inventory/fg/fg.clean.references.test.ts` (fails first): AC14 including the held FG lock of an import (N6) | T1 |
| T10 | be | endpoint | `apps/api/src/lib/integration-openapi.ts`, `docs/integration/openapi.v1.json` (generated), `apps/api/src/test/integration/openapi.test.ts` | `backend-endpoint` | S24, H06 | `bun run --cwd apps/api integration:openapi`; `bun run --cwd apps/api test src/test/integration/openapi.test.ts` (fails first: the 422 text names the outlet scope, the sign rule, and the period window); web docs test on the regenerated file | T6 |
| T11 | fe | api-client | `apps/web/src/features/integration-client/integration-client.{service,queries}.ts`, `use.integration-client.ts`, `apps/web/src/test/integration-client/` | `frontend-api-client`, `frontend-testing` | FA02, FD05, FD10, FQ07, FT09 | `bun run --cwd apps/web test:logic src/test/integration-client` (fails first: option service call list, query key under the feature root, `skipToken` while the picker is closed, update and create send `stock_outlet_slugs`) | T2 |
| T12 | fe | form | `apps/web/src/features/integration-client/integration-client-form.schema.ts`, `components/integration-client-form-dialog.tsx` (+ a split picker component if the dialog passes 400 lines), `apps/web/src/test/integration-client/integration-client.form.test.ts`, `apps/web/src/test/integration-client/integration-client-form-dialog.test.tsx` | `frontend-forms`, `frontend-ui`, `frontend-testing` | FF02, FF04, FF05, FU01, FU05, FD04, DS-N01 | `bun run --cwd apps/web test:logic src/test/integration-client/integration-client.form.test.ts` (fails first: `toIntegrationClientRequest` keeps the full `stock_outlet_slugs`, the empty array included; an edit that changes only the name still sends the initial outlets); `bun run --cwd apps/web test:ui src/test/integration-client` (fails first: picker visible only while the scope is ticked; first 20 results; another client's outlet disabled with "dipakai: <kode>"; unticking clears the chips; 409 and 404 map to `stock_outlet_slugs` with the outlet code); `bun run --cwd apps/web gate`; visual after the user's yes | T11 |
| T13 | fe | ui | `components/integration-client-detail.tsx` ("Outlet stok" chips), the 409 message paths of `apps/web/src/features/inventory/fg/stock/components/adjust-dialog.tsx`, `apps/web/src/features/inventory/fg/stock/reject/`, and `apps/web/src/features/outlet/` (delete), tests under `apps/web/src/test/integration-client/` and the existing test folders of those features | `frontend-ui`, `frontend-testing` | FU05, FF05, FD08 | `bun run --cwd apps/web test:ui` (a test first for each 409 path that does not yet show the API message; detail chips with a read-only user, AC10); `bun run --cwd apps/web gate`; visual after the user's yes | T11 |
| T14 | docs | docs | `docs/modules/integration/stock-document/*` (plan 2 rows → implemented), `docs/integration/README.md` (422 reasons, sign and period rules, deploy note), `docs/product-context.md`, `docs/prd/README.md`, `docs/testing/integration-stock-document-fe-uit.md` (plan 2 cases), `apps/api/docs/postman/erp-flamboyan.postman_collection.json` (option endpoint, changed client bodies, N9) | `module-documentation` | – | links resolve; plan 2 rows `implemented`; `bun run --cwd apps/api postman:validate`; runs before the last CODE review | T5, T7, T8, T9, T10, T12, T13 |

Notes (only decisions a skill template cannot show):
- N1 (T1): declare the partial unique `integration_stock_locations (outlet_id) WHERE removed_at IS NULL` in `schema.prisma` (`partialIndexes`, L014). Read `migration.sql` for unintended `DROP INDEX` or `DROP CONSTRAINT` lines. Columns: `id`, `client_id`, `outlet_id`, `created_by`, `created_at`, `removed_by`, `removed_at`; indexes `[client_id, removed_at]` and `[outlet_id]`.
- N2 (T3): one `src/lib/` primitive serves five callers (stock document, FG adjust, FG reject, FG import, outlet delete), so no service imports another feature (A02, A08). Two statements in the caller's transaction: first lock the outlet rows `FOR SHARE` in id order (lock level 2, flow.md → Lock order); then read the active assignments of those outlets. Never one joined statement: under READ COMMITTED a statement that waited on a row lock still reads the other table from its start snapshot, so it would see an assignment that a save ended meanwhile (plan review r1 F1). The outlet delete and the client save take `FOR UPDATE` themselves.
- N3 (T4): desired set = the sent `stock_outlet_slugs`; when absent, the current set; the empty set when the scope is removed. More than 500 → 422. Order inside one transaction: client row `FOR NO KEY UPDATE` → read scopes and active rows → 422 for outlets without the scope → changed outlet rows `FOR UPDATE` in id order → 404 for unknown or trashed → insert new rows (partial unique → 409 `STOCK_LOCATION_ALREADY_ASSIGNED` with the outlet code) and set `removed_at`, `removed_by` on ended rows → update the client. Rows are never deleted (D11).
- N4 (T6): order after the two replay checks: outlet `FOR SHARE` and the active client check (422 on `location.slug`, S05 exception: not 404) → sign per kind (422 per line, zero allowed) → period window. The window uses Asia/Jakarta months: a `period_month` older than the current month minus 6 → 422; `occurred_at` more than 24 hours after the server time → 422; up to 24 hours ahead → the period of the server time. A replay still answers after the outlet was removed (AC12).
- N5 (T7): the import keeps its transaction per changed row and its per-row guard (`bulk.upsert.ts:97-107`, the `QC_INCOMING` check). Inside that row transaction, before the FG lock, it calls the N2 primitive for the row's outlet; a client outlet skips the row with one warning (outlet code, FG code). No-op zero rows (`findNoOpZeroKeys`, `bulk.upsert.ts:94-98`) write nothing and need no guard. The guard adds one lock and one read per changed row, the same shape as the existing warehouse guard; a chunk transaction would be a new import design with a lock order over all FG and is not taken (plan review r1 F2). D09 exception approved by the user on 2026-10-26 for this guard only; T14 records it in the module README → SOP decisions.
- N6 (T9): keep the forecast row lock; then lock the trashed FG rows `FOR UPDATE` in id order; then read FINALIZED forecasts and FG stock movements; delete only FG without either. The test holds an FG row lock in a parallel transaction that writes a movement, then runs clean.
- N7 (T2): `stock_outlets` (`slug`, `code`, `name`, at most 500) goes on a new `ResponseIntegrationClientDetailSchema` for the detail, `POST`, and `PUT` answers. The list keeps `ResponseIntegrationClientSchema`. No client parses the strict schema today (the web types it only), so H06 and L034 hold.
- N8 (T4, T5): the preflight is a read-only service function, run by `apps/api/scripts/integration-stock-preflight.ts`. Per outlet with documents: every client that posted there, its latest header `created_at`, ties by header `id`. It writes nothing.
- N10 (T7): FG adjust and FG reject order: N2 outlet lock → the existing replay check → 409 at a client outlet → FG lock → the existing second replay check. So a retry that waited on a save still answers its replay instead of 409 (plan review r1 F3).
- N9 (T14): the Postman collection covers `/api/app/*` routes (user token). The option endpoint and the client bodies go in; `POST /api/integration/v1/stock-documents` stays out (API key, plan 1 N7).

## Requirement map

Every plan-2 rule, criterion, and abuse case, with its task and test (L007). Test files: `mig` = `test/migration/integration-stock-locations.migration.test.ts`, `lib` = `test/lib/integration-stock-location.test.ts`, `client` = `test/integration-client/integration-client.{service,race,routes}.test.ts`, `doc` = `test/integration/stock-document/*`, `fgstock` = `test/inventory/fg/stock/**`, `outlet` = `test/outlet/outlet.service.test.ts`, `fgclean` = `test/inventory/fg/fg.clean.references.test.ts`, `web` = `apps/web/src/test/...`.

| Requirement | Task | Test case |
|---|---|---|
| BR4 plan 2, AC12, AB4 plan 2 | T3, T6 | doc: an outlet not set on the client answers 422; a replay after the outlet was removed answers `replayed` |
| BR5, AC10 | T2, T4, T5, T12 | client: tick scope, set MKG and BSD, both held; save without the field keeps the set; unticking ends both; web: picker and chips |
| BR5 (500, 404, 422), AB10 | T2, T4 | client: 501 slugs 422; trashed or unknown outlet 404; outlet without the scope 422; MKG held by another client 409 |
| BR6, AC13, AB9 | T3, T7, T8 | fgstock: adjust and reject 409; import row skipped with a warning; outlet: trash 409, clean keeps it |
| BR9 plan 2 | T6 | doc: wrong sign per kind answers 422 with the line path; zero allowed |
| BR11 plan 2 | T6 | doc: a negative GOOD balance only at an outlet set on the client (follows from BR4) |
| BR12 plan 2, AC15, AB11 | T6 | doc: 7 months ago 422; 25 hours ahead 422; 2 hours ahead posts in the server month |
| BR17, AC14, AC18 | T8, T9 | fgclean: FG with a movement kept, also with a held FG lock; outlet: ended assignment and trashed outlet kept by clean |
| BR18 plan 2 | T5 | client routes: one summary log row with counts and first codes; none when the save fails |
| AC11 | T4, T8 | client race: parallel saves {MKG} and {BSD} end with one set; outlet race: trash first → save 404, save first → trash 409 |
| AC16 | T1, T4, T5 | mig: the migration writes no row; client: the preflight lists clients per outlet with ties by `id`, also for a client that has not posted yet; doc: 422 without an assignment |
| AC17 | T4, T6 | client: replace 500 outlets in one save, rollback leaves no row and no log; doc race: a posting and a save finish without a deadlock |
| AB12 | T5 | client routes: option search with only `system:integration:read` answers 403 |
| ui.md picker states | T12 | web: loading row, "Outlet tidak ditemukan", disabled "dipakai: <kode>" |
| ui.md detail and 409 messages | T13 | web: chips for a read-only user; adjust, reject, and outlet delete show the API message of a 409 |

## Ownership

Inline run: this session owns every track and runs them one after another on one branch.

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | claude:claude-opus-5-5 (this session) | `feature/pos-stock-documents-plan2` | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`, `apps/api/src/test/migration/integration-stock-locations.migration.test.ts`, `apps/api/src/test/setup.ts`, `packages/shared/src/integration/client/` | `apps/web/`, other `apps/api/src/` files |
| be | claude:claude-opus-5-5 (this session) | same | `apps/api/src/lib/integration-stock-location.ts`, `apps/api/src/lib/stock-ledger.ts` (comment), `apps/api/src/lib/integration-openapi.ts`, `apps/api/src/modules/application/integration-client/`, `apps/api/src/modules/integration/stock-document/`, `apps/api/src/modules/application/inventory/fg/` (stock, reject, import, `fg.service.ts`), `apps/api/src/modules/application/outlet/outlet.service.ts`, `apps/api/scripts/integration-stock-preflight.ts`, `docs/integration/openapi.v1.json` (generated), tests under `apps/api/src/test/` for these | `apps/web/`, `packages/` (after the contract SHA, a contract change goes through `be` and pauses `fe`) |
| fe | claude:claude-opus-5-5 (this session) | same | `apps/web/src/features/integration-client/`, the 409 paths in `apps/web/src/features/inventory/fg/stock/` and `apps/web/src/features/outlet/`, their tests under `apps/web/src/` | `apps/api/`, `packages/` |
| docs | plan owner (this session) | same, after the tracks | `docs/modules/integration/stock-document/`, `docs/integration/README.md`, `docs/product-context.md`, `docs/prd/README.md`, `docs/testing/integration-stock-document-fe-uit.md`, the Postman collection, the plan's ledger | `apps/*/src/`, `packages/` |

## Execution Context

- Execution mode: `1 = Full execution` (user, 2026-10-26; plan approved at `1df29595` with the D09 exception of N5)
- Transport: `inline`
- Orchestrator: `none`
- Doc author: `claude:claude-opus-5-5`
- Doc reviewer: `codex:gpt-6.1-sol`, effort high (plan 1 roster, reused for plan 2 of the same design)
- Main executor (contract + be): `claude:claude-opus-5-5`
- Parallel executors (fe, be-<module>, or `none`): `none` (the inline session runs `fe` too)
- Code reviewer: `codex:gpt-6.1-sol`, effort medium
- Review cap: 5
- Finish: stop before push
- GitHub tracking: no
- Team mode: solo
- Contract SHA: `4a76d96e` (the T2 commit)
- Fork SHA (track worktrees start here): `n/a` (inline)
- Base commit: `79e860fe` (plan approval; code equals plan 1 head `2aad2e01`)
- Environment per track (development database, test database, `REDIS_DB` index, API port, Vite port): one inline checkout for every track, as plan 1. Development `erp_pos_demo` on `127.0.0.1:55440` (Docker), `REDIS_DB` 0 on `127.0.0.1:56390`. Test `erp_pos_demo_test` on `localhost:5432` (Docker), its own `REDIS_DB` from `apps/api/.env.test`. API `:3000`, Vite `:3001`

## Ledger

Format and writer: `docs/ai-development-flow.md` §7.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| baseline | – | claude:claude-opus-5-5 | `79e860fe` → `79e860fe` | reused: plan-1 VERIFY row (`c3732cb0`) and FINISH row (`2aad2e01`); `git diff --name-only 2aad2e01..79e860fe -- . ':!docs'` is empty | 0 except migration-test 1 | Backend gate 4046 pass, shared 926, web logic 1779, UI 1173, security PASS, parity 0. migration-test 158 pass, 1 fail: pre-existing `qc-incoming.migration.test.ts:455`. No lesson |
| BUILD | T1 | claude:claude-opus-5-5 | `0ed79586` → `beddae45` | migration test RED first (5 fail); `prisma format` (aligned one Outlet field); `migrate dev --create-only` (SQL read: no DROP, N1); `migrate deploy` dev and `_test`; `generate`; `test:migration`; api typecheck; api gate | 0 except test:migration 1 | New test 5 pass; suite 163 pass, 1 fail: pre-existing `qc-incoming.migration.test.ts:455`. The new restrict test accepts 23001 or 23503 (version-dependent code). Typecheck failed once on `toContain(string \| null)` in the new test, fixed before commit. No lesson |
| BUILD | T2 | claude:claude-opus-5-5 | `beddae45` → `4a76d96e` | `bun run --cwd packages/shared test src/integration/client` RED first (import fails); shared gate; api typecheck; api build + web typecheck; `check:parity` | 0 | Client contract 10 pass; shared gate 929 pass; typechecks clean; parity 0 error. Contract SHA `4a76d96e`. No lesson |
| BUILD | T3 | claude:claude-opus-5-5 | `4a76d96e` → `5a82ce61` | `bun test --serial src/test/lib/integration-stock-location.test.ts` RED first (module missing); GREEN; guard proof: a joined `FOR SHARE OF o` query makes the F1 held-lock test fail (stale assignment read), restored; api gate | 0 after fix | 3 pass. First GREEN run failed: `prisma.$executeRaw` is a lazy PrismaPromise, so the competing UPDATE never started; fixed with `.then()`. Lesson L040 |
