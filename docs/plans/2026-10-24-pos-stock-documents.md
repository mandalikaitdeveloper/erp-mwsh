# Plan: POS stock documents, plan 1 (demo)

Date: 2026-10-24 · Branch: `feature/pos-stock-documents` (flow §2.0) · Tier: Full
Modules: [integration / stock-document](../modules/integration/stock-document/README.md) (design approved at `28b28970`)

## Change brief

An external POS posts one stock document per event to `POST /api/integration/v1/stock-documents`. ERP posts each nonzero line to the existing ledger, so `fg_stocks` at the outlet follows the POS (README → Purpose, Scope "Plan 1").

Plan 1 delivers, for the demo on 2026-11-02:
- the scope `integration:stock:write`, the endpoint, and one header table (BR1–BR4, BR7–BR16, BR18; flow.md → Document processing);
- three `postStockEntries` options: an idempotency key per entry, a negative-balance option, and one insert for all movements (BR11, BR14);
- a relaxed CHECK on `fg_stocks` (SOP D13 exception);
- readers and consumer texts that show negative balances and the new behavior (BR19);
- the docs panel parser that accepts the new `POST` path, and the new scope label.

Non-goals (plan 2 or backlog): the outlet list per client, the writer and trash guards, sign and time rules, FG clean guard, warehouse documents, read endpoints for documents and movements, the reconciliation report.

Out of plan, owned by the user: the demo server (HTTPS, Postgres, Redis), the full FG master import, and the cutover runbook per outlet (flow.md → Cutover runbook). The POS changes its 2xx check (README → Open questions).

## Tasks

| # | Track | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | contract | migration | `apps/api/prisma/schema.prisma` (enum `IntegrationStockDocumentKind`, model `IntegrationStockDocument`), migration `<ts>_integration_stock_documents` (table, indexes, CHECK `part_index <= part_count`, `fg_stocks_qty_nonnegative_check` dropped and re-added as `qty >= 0 OR stock_condition = 'GOOD'`), `apps/api/src/test/migration/integration-stock-documents.migration.test.ts`, `apps/api/src/test/setup.ts` (`resetDatabase()` deletes `integrationStockDocument` before `integrationApiKey` and `integrationClient`) | `backend-database` | D01, D07, D11, D13, L014, L021 | The inline session runs `bunx prisma migrate dev --create-only --name integration_stock_documents` (user-approved) and reviews the SQL (N1). Then from `apps/api`: `bunx prisma migrate deploy`; `bunx prisma migrate status`; `bunx prisma generate`; test database migrate deploy; `bun run test:migration` with the new test failing first (GOOD −1 accepted, REJECT −1 refused, duplicate `(client_id, document_id)` refused); `bun run typecheck` | – |
| T2 | contract | shared contract | `packages/shared/src/integration/scope.ts` + `scope.test.ts` (new scope), `packages/shared/src/integration/stock-document/stock-document.schema.ts` + `stock-document.schema.test.ts` (request, response), `packages/shared/src/enums.ts` (`INTEGRATION_STOCK_DOCUMENT_KIND`), `apps/web/src/features/integration-client/integration-client.labels.ts` (one label entry for the new scope, N4) | `backend-module`, `backend-auth` | H01, H02, S22, G12, H07, BR15, BR16 | `bun run --cwd packages/shared test src/integration` (new cases fail first: 1–200 lines, UUIDs, kind enum, location type `outlet` only, unknown keys stripped, required fields); `bun run --cwd packages/shared gate`; `bun run --cwd apps/api typecheck`; `bun run --cwd apps/web typecheck`; `bun run check:parity`. Contract SHA = this commit | T1 |
| T3 | be | service | `apps/api/src/lib/stock-ledger.ts` (idempotency key per entry, `negativeBalance: "reject" \| "allow"`, one insert for all movements sorted by idempotency key with results in input order, N5), `apps/api/src/test/inventory/stock-condition/stock-ledger.test.ts` | `backend-database`, `backend-testing` | A08, D08, D09, D14, G09, S11, S13, BR11, BR14 | `bun run --cwd apps/api test src/test/inventory/stock-condition/stock-ledger.test.ts` (new cases fail first: negative allowed only with the option, an ERP posting that would leave −1 still fails, a key per entry, one insert call for 200 entries, insert order by key); then the existing ledger callers stay green: `bun run --cwd apps/api test src/test/inventory/fg/stock src/test/qc/handover` | T1 |
| T4 | be | service | `apps/api/src/modules/integration/stock-document/stock-document.schema.ts` (re-export), `stock-document.service.ts`, `apps/api/src/test/integration/stock-document/stock-document.service.test.ts`, `stock-document.race.test.ts` | `backend-module`, `backend-database`, `backend-testing` | A01, A04, A05, D03, D09, D12, D14, E01, E03, S10, S11, T01, T07, T08 | `bun run --cwd apps/api test src/test/integration/stock-document/` (fails first). Every case in the requirement map with task T4 (N2, N3) | T2, T3 |
| T5 | be | endpoint | `apps/api/src/modules/integration/stock-document/stock-document.{route,controller}.ts`, `apps/api/src/modules/integration/integration.routes.ts` (mount `/stock-documents`), `apps/api/src/middleware/request.logger.ts` (no raw body read on a 413 or above 64 KB, N6), `apps/api/src/test/integration/stock-document/stock-document.routes.test.ts`, `apps/api/src/test/middleware/request.logger.test.ts` | `backend-endpoint`, `backend-auth`, `backend-testing` | A01, H02, H05, S01, S02, S03, S06, S15, S20, S22, T02 | `bun run --cwd apps/api test src/test/integration/stock-document/stock-document.routes.test.ts src/test/middleware/request.logger.test.ts src/test/middleware/rate.limit.test.ts` (the new cases fail first). Every case in the requirement map with task T5; `bun run --cwd apps/api gate` | T4 |
| T6 | be | endpoint | `apps/api/src/lib/integration-openapi.ts` (register `POST /stock-documents` with header, request, and response; rewrite the outlet stock texts at lines 150 and 163: `qty <> 0`, documents change the stock, a back-dated document moves later months), `docs/integration/openapi.v1.json` (generated), `apps/api/src/test/integration/openapi.test.ts` | `backend-endpoint` | S24, H06, BR19 | `bun run --cwd apps/api integration:openapi`; `bun run --cwd apps/api test src/test/integration/openapi.test.ts` (the new route missing from the file fails first; the old texts fail an assertion on the new texts); `bun run --cwd apps/web test:logic src/test/integration-client/integration-docs.test.ts` passes on the regenerated file | T5, T8 |
| T7 | be | service | `apps/api/src/modules/integration/outlet-stock/outlet-stock.service.ts`, `apps/api/src/modules/application/outlet/stock/stock.service.ts`, `apps/api/src/modules/application/inventory/fg/stock/stock.service.ts` (filters `qty <> 0`), tests `apps/api/src/test/integration/outlet-stock.routes.test.ts`, `apps/api/src/test/outlet/stock/`, `apps/api/src/test/inventory/fg/stock/` | `backend-database`, `backend-endpoint`, `backend-testing` | H06, D09, BR19 | `bun run --cwd apps/api test src/test/integration/outlet-stock.routes.test.ts src/test/outlet/stock src/test/inventory/fg/stock` (a GOOD −1 row hidden fails first) | T1 |
| T8 | fe | ui | `apps/web/src/features/integration-client/integration-docs.openapi.ts` (accept `post` paths, keep them out of the GET list, expose them for a note), `components/integration-docs.tsx` (tag-to-scope entry; note for the new scope that points to the README and the OpenAPI download; texts at lines 175 and 178), tests `apps/web/src/test/integration-client/integration-docs.test.ts`, `integration-client-form-dialog.test.tsx` | `frontend-ui`, `frontend-testing` | FU01, FU05, FT02, DS-A05 | `bun run --cwd apps/web test:logic src/test/integration-client/integration-docs.test.ts` (a document with a `post` path fails first); `bun run --cwd apps/web test:ui src/test/integration-client/integration-client-form-dialog.test.tsx` (third check box); `bun run --cwd apps/web gate`; visual: client dialog and docs panel, keyboard focus and text, in the browser only after the user says yes | T2 |
| T9 | docs | docs | `docs/modules/integration/stock-document/*` (plan 1 items → `implemented`, plan 2 items stay planned), `docs/integration/README.md` (stock documents section; outlet stock lists `qty <> 0`; month propagation; "Belum tersedia" list), `docs/product-context.md` (Integration API line), `docs/prd/README.md` (row status), `docs/testing/integration-stock-document-fe-uit.md` | `module-documentation` | – | Links resolve; plan 1 statuses `implemented`; the UIT document covers the check box and the docs panel; Postman: N/A (N7); runs before the last CODE review | T5, T6, T7, T8 |

Notes (only decisions a skill template cannot show):
- N1 (T1): Prisma may write `DROP CONSTRAINT` for a CHECK it does not model. The only intended drop is `fg_stocks_qty_nonnegative_check`, re-added in the same migration with the relaxed condition. `rm_stocks_qty_nonnegative_check` stays.
- N2 (T4): order inside the request follows flow.md → Document processing: schema check, request hash, first replay check, transaction, `pg_advisory_xact_lock` on (client, `document_id`), second replay check, outlet and FG checks, header insert, `postStockEntries` only when a nonzero line exists. A unique hit on the header answers as a replay; a unique hit on `stock_movements (idempotency_scope, idempotency_key)` answers 422 and rolls back the header, the movements, and the balances.
- N3 (T4): the request hash is SHA-256 of the validated body (unknown keys stripped) with keys sorted at every depth. The controller reads the header `Idempotency-Key` and compares it with `document_id` (422 on mismatch); the validator has no header target. `P2028` (pool timeout) answers 503 `INTEGRATION_BUSY` with `Retry-After`, as in `outlet-stock.service.ts`.
- N4 (T2): `integration-client.labels.ts` is a `Record<IntegrationScopeDTO, …>`, so the scope and its label must land in one commit to keep `apps/web` typecheck green. The contract track owns the whole file; the `fe` track owns the rest of the folder.
- N5 (T3): movements are inserted in idempotency-key order, so two documents of one client with the same keys in another order take the unique index locks in the same order and cannot deadlock. The loser gets a unique hit and answers 422. Results return in input order.
- N6 (T5): `request.logger.ts` still logs the validated body. It no longer reads the raw body when the status is 413 or the `Content-Length` is above 64 KB.
- N7 (T9): the Postman collection authenticates with a user token (`module-documentation` → ERP records). The integration API uses an API key; its contract is `docs/integration/openapi.v1.json`, checked by `openapi.test.ts` and `integration:smoke`. The smoke script skips non-GET paths, so it never writes stock.
- N8 (AB8): the limiter skips `NODE_ENV=test` (`apps/api/src/middleware/rate.limit.ts:111`). The new route sits under `integrationRoutes`, which applies `integrationRateLimit` to every route. `apps/api/src/test/middleware/rate.limit.test.ts` covers the limiter; no new rate-limit test.

## Requirement map

Every plan-1 rule, criterion, and abuse case, with its task and test (L007). Test files: `svc` = `test/integration/stock-document/stock-document.service.test.ts`, `race` = `stock-document.race.test.ts`, `route` = `stock-document.routes.test.ts`, `ledger` = `test/inventory/stock-condition/stock-ledger.test.ts`, `mig` = `test/migration/integration-stock-documents.migration.test.ts`, `shared` = `packages/shared/.../stock-document.schema.test.ts`.

| Requirement | Task | Test case |
|---|---|---|
| BR1, AC9 (403) | T5 | route: client without the scope gets 403; suspended client gets 403 |
| BR2, AC2 | T4 | svc: same body replays with the stored ids; another body gets 409; a header committed between the two checks answers `replayed` |
| BR3 | T4 | svc: the same document with keys reordered at every depth replays |
| BR4, AC7 | T2, T4 | shared: warehouse location refused; svc: unknown and trashed outlet get 422 |
| BR7, AC7 | T4 | svc: unknown `fg_code` gets 422; trashed FG applies |
| BR8, AC7, AB5 | T4 | svc: a reused `movement_id` gets 422 and leaves no header, movement, or balance change |
| BR9, AC2 | T4 | svc: a zero line writes no movement; an all-zero document applies, replays, and conflicts |
| BR10, AC4 | T4 | svc: import 0, ledger −10 before the opening, opening +60, sale −1 give 49 in every order and across months; without the −10 the balance is 59 |
| BR11, AC3 | T1, T3, T4 | mig: GOOD −1 accepted, REJECT −1 refused; ledger: negative only with the option, an ERP posting to −1 fails; svc: a sale makes −1 |
| BR12 | T4 | svc: `occurred_at` 2026-10-31T18:00Z posts in November (Asia/Jakarta) |
| BR13, AC7 | T4 | svc: a refund before its sale applies; part 2 applies before part 1 |
| BR14, AC6 | T3, T4 | ledger: one insert call for 200 entries; svc: header, movements, and balances commit together |
| BR15, AB1 | T2, T4 | shared: unknown keys stripped; svc: actor `integration:<code>` and period set by the server; lines, tenders, source stored on the header |
| BR16, AB7 | T2, T5 | shared: 201 lines refused; route: body above 512 KB gets 413 and the logger reads no raw body |
| BR18 | T5 | route: one activity log row on `applied`, none on `replayed` |
| BR19, AC8 | T6, T7 | reader tests show a GOOD −1 row; openapi test checks the new texts |
| AC1 | T4, T5 | svc: OUT movement with reason, POS id, actor; route: 200 parsed with the shared response schema |
| AC5 | T4 | svc: an October sale lowers October and November |
| AC6, AB2 | T4 | race: 10 parallel identical requests post once; two documents with overlapping FG apply; two documents of one client with different FG and `movement_id` [a, b] versus [b, a] end without a deadlock, one applies, the other gets 422 with a full rollback |
| AC9 (UI) | T2, T8 | dialog test shows "Dokumen stok (tulis)"; docs test parses a `post` path |
| AB3 | T4 | svc: same `document_id` with other lines gets 409 |
| N3 header check | T5 | route: an `Idempotency-Key` header that differs from `document_id`, or no header, gets 422 and writes nothing |
| N3 pool timeout | T4 | svc: a `P2028` from the transaction answers 503 `INTEGRATION_BUSY` with `Retry-After` and writes nothing |
| AB4 (plan 1) | T5 | route: a client without the scope gets 403 |
| AB6 | T5 | route: no key, a revoked key, and a user token get 401 |
| AB8 | T5 | N8: `rate.limit.test.ts` runs in the T5 verification; the route test checks the route is mounted under `integrationRoutes` |
| T08 (scope per client) | T4 | svc: two clients send the same `document_id` and `movement_id`; both apply |

## Ownership

Inline run: this session owns every track and runs them one after another on one branch.

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | claude:claude-opus-5-5 (this session) | `feature/pos-stock-documents` | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`, `apps/api/src/test/migration/integration-stock-documents.migration.test.ts`, `apps/api/src/test/setup.ts`, `packages/shared/src/integration/scope.ts`, `packages/shared/src/integration/scope.test.ts`, `packages/shared/src/integration/stock-document/`, `packages/shared/src/enums.ts`, `apps/web/src/features/integration-client/integration-client.labels.ts` (N4) | other `apps/web/` files, `apps/api/src/modules/`, `apps/api/src/lib/` |
| be | claude:claude-opus-5-5 (this session) | `feature/pos-stock-documents` | `apps/api/src/lib/stock-ledger.ts`, `apps/api/src/lib/integration-openapi.ts`, `apps/api/src/middleware/request.logger.ts`, `apps/api/src/modules/integration/stock-document/`, `apps/api/src/modules/integration/integration.routes.ts`, `apps/api/src/modules/integration/outlet-stock/outlet-stock.service.ts`, `apps/api/src/modules/application/outlet/stock/stock.service.ts`, `apps/api/src/modules/application/inventory/fg/stock/stock.service.ts`, `apps/api/src/test/integration/`, `apps/api/src/test/middleware/request.logger.test.ts`, `apps/api/src/test/inventory/stock-condition/stock-ledger.test.ts`, `apps/api/src/test/outlet/stock/`, `apps/api/src/test/inventory/fg/stock/`, `docs/integration/openapi.v1.json` (generated) | `apps/web/`, `packages/` |
| fe | claude:claude-opus-5-5 (this session) | `feature/pos-stock-documents` | `apps/web/src/features/integration-client/` (except `integration-client.labels.ts`), `apps/web/src/test/integration-client/` | `apps/api/`, `packages/`, `apps/web/src/features/integration-client/integration-client.labels.ts` |
| docs | plan owner (this session) | `feature/pos-stock-documents`, after the tracks | `docs/modules/integration/stock-document/`, `docs/integration/README.md`, `docs/product-context.md`, `docs/prd/README.md`, `docs/testing/integration-stock-document-fe-uit.md`, the plan's ledger | `apps/*/src/`, `packages/` |

## Execution Context

- Execution mode: `1 = Full execution` (user, 2026-10-24; plan approved at `fe9865ad`)
- Transport: `inline`
- Orchestrator: `none`
- Doc author: `claude:claude-opus-5-5`
- Doc reviewer: `codex:gpt-6.1-sol`, effort high
- Main executor (contract + be): `claude:claude-opus-5-5`
- Parallel executors (fe, be-<module>, or `none`): `none` (the inline session runs `fe` too)
- Code reviewer: `codex:gpt-6.1-sol`, effort medium
- Review cap: 5
- Finish: stop before push
- GitHub tracking: no
- Team mode: solo
- Contract SHA: `8a9d32d5` (the T2 commit)
- Fork SHA (track worktrees start here): `n/a` (inline)
- Base commit: `07f5c3c2` (merge of `origin/main` `080bc784` into the plan branch, 2026-10-26)
- Environment per track (development database, test database, `REDIS_DB` index, API port, Vite port): one inline checkout for every track. Development `erp_pos_demo` on `127.0.0.1:55440` (Docker), `REDIS_DB` 0 on `127.0.0.1:56390`. Test `erp_pos_demo_test` on `localhost:5432` (Docker, needed by `isLocalTestDatabaseUrl`), `REDIS_DB` 2. API port 3000, Vite port 3001

## Ledger

Format and writer: `docs/ai-development-flow.md` §7.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| baseline | – | claude:claude-opus-5-5 | `07f5c3c2` → `07f5c3c2` | `bun run check:bun`; shared gate; api gate; api build + web typecheck; `check:parity`; `bun run test:migration`; `bun run --cwd apps/api test src/test/integration src/test/inventory/stock-condition/stock-ledger.test.ts src/test/inventory/fg/stock src/test/outlet/stock src/test/qc/handover` | 0 except `test:migration` 1 | Gates and parity green; affected suites 247/247. `test:migration` 152 pass, 1 fail: `qc-incoming.migration.test.ts:455` expects 23001 and gets 23503 on PostgreSQL 16.15. Pre-existing: no plan change yet, and `main` CI run 40080424349 (`080bc784`) is red in backend-migration, backend-integration, frontend-ui, sop-gate, and security. Not attributed to this plan; no lesson (not an incident of this branch) |
| BUILD | T1 | claude:claude-opus-5-5 | `297ba6b6` → `fdb27f2c` | migration test RED first; `prisma migrate dev --create-only` (SQL read: no unintended DROP, N1); `migrate deploy` dev and `_test`; `migrate status`; `generate`; `bun run test:migration`; `bun run typecheck`; api gate; `check:parity` | 0 except `test:migration` 1 | New test 6 fail → 6 pass. Suite 158 pass, 1 fail: the pre-existing `qc-incoming.migration.test.ts:455` (baseline row). Gate 0 error, arch 22 pass, parity 0 error. No lesson |
| BUILD | T2 | claude:claude-opus-5-5 | `fdb27f2c` → `8a9d32d5` | `bun run --cwd packages/shared test src/integration` RED first; shared gate; api typecheck; api build + web typecheck; `check:parity` and `--strict` | 0 | Shared integration 3 fail → 42 pass; shared gate 924 pass; typechecks clean; parity 0 error. Qty bound ±1,000,000,000 reuses the FG adjust bound (int4 `fg_stocks.qty`); tenders `method` is free text (information only, BR15); T9 writes both into `api.md`. Contract SHA `8a9d32d5`. No lesson |
| BUILD | T3 | claude:claude-opus-5-5 | `8a9d32d5` → `99edb605` | `bun test --serial src/test/inventory/stock-condition/stock-ledger.test.ts` RED first; `bun test --serial src/test/inventory src/test/qc` (every ledger caller, wider than the plan's two folders because the single insert changes every posting); api typecheck; api gate | 0 | Ledger 7 fail → 27 pass (the REJECT/RM case passed before, as expected: it proves the guard stays). Inventory + QC 1184 pass, 0 fail. Movement insert is `createManyAndReturn`; the returned rows are checked against the input order. Typecheck error in the test helper fixed before commit. No lesson |
| BUILD | T4 | claude:claude-opus-5-5 | `99edb605` → `47b1af0e` | `bun test --serial src/test/integration/stock-document/` RED first (module missing); same GREEN; guard proof: second replay check removed once → the held-lock test fails, restored; `bun test --serial src/test/integration`; api typecheck; api gate | 0 after fix | Stock-document service + race 22 pass; integration 85 pass. Gate first failed R005 (internal `StoredStockDocumentLinesSchema` without its DTO type), fixed before commit. `integrationBusyError` moved to `src/lib/errors.ts` (second use, DRY); `outlet-stock.service.ts` reuses it, outside the T4 file list. No lesson (R005 is caught by the gate as designed) |
| BUILD | T5 | claude:claude-opus-5-5 | `47b1af0e` → `afafc7a8` | route + logger tests RED first (10 fail); `bun test --serial src/test/integration/stock-document/stock-document.routes.test.ts src/test/middleware/request.logger.test.ts src/test/middleware/rate.limit.test.ts`; api gate; `check:security` | 0 after fixes | 31 pass (route 9, logger 4, rate limit 18). Finding: malformed JSON answers 400 `HTTP_EXCEPTION` from the global error handler, not `INVALID_INPUT` as `api.md` said. Kept the global behavior (no app-wide change); the test asserts it; T6 and T9 correct the docs. Gate typecheck failed on winston spy tuple types in two tests, fixed before commit. No lesson |
| BUILD | T7 | claude:claude-opus-5-5 | `afafc7a8` → `25c5fdf4` | three GOOD −1 reader tests RED first (3 fail); `bun test --serial src/test/integration/outlet-stock.routes.test.ts src/test/outlet/stock src/test/inventory/fg/stock`; api gate | 0 | 141 pass. Filters only: `sku_count` (outlet summary and detail) still counts `qty > 0`, so a negative row is listed but not counted as an SKU in stock; left for review. Stale test title and fixture comment updated. No lesson |
| BUILD | T8 | claude:claude-opus-5-5 | `25c5fdf4` → `41964ead` | parser test RED first (post path); `bun run --cwd apps/web test:logic src/test/integration-client/integration-docs.test.ts`; `bun run --cwd apps/web test:ui src/test/integration-client`; `bun run --cwd apps/web gate` | 0 | Docs test 1 fail → 12 pass; UI 4 pass; gate 1778 pass, 0 error, 1 warn (F003 on `anchor-group-form-dialog.tsx`, not this branch). The dialog test passed at once: T2 added the label (N4). Scope label description changed to the approved wireframe text. `EndpointHeading` removes the duplicated GET/POST heading. Visual check: pending the user's yes (FQ06). No lesson |
| BUILD | T6 | claude:claude-opus-5-5 | `41964ead` → `0b7bdab0` | openapi test RED first (3 fail); `bun run --cwd apps/api integration:openapi`; `bun test src/test/integration/openapi.test.ts`; `bun run --cwd apps/web test:logic src/test/integration-client/integration-docs.test.ts` on the regenerated file; api gate | 0 | OpenAPI 11 pass (ASD 25-word check included); web docs 12 pass; gate green. The 400 answer documents `HTTP_EXCEPTION` (T5 finding). `ERROR_503` constant now shared by both operations. `integration-smoke.ts` skips non-GET paths (N7). No lesson |
| BUILD | T9 | claude:claude-opus-5-5 | `0b7bdab0` → `8e056108` | relative link check over the changed docs; docs-only, no build or tests (testing policy) | 0 | Links resolve. Plan 1 rows implemented, plan 2 rows planned (legend in the module README). UIT document written, not run. Postman: N/A (N7). `apps/api/docs/DATABASE.md` CHECK rows updated (stale `qty >= 0`). PRD status stays `in progress` until branch-finish. No lesson |
| SECURITY be | – | claude:claude-opus-5-5 | `8e056108` | `backend-security-review`; `SEED_TARGET_DB=erp_pos_demo_test bun run test` (apps/api); `bun run check:security` | 0 | 4038 pass, 0 fail. F1 low (balance above int4 → 500), F2 medium (any outlet, plan-1 risk). Evidence `docs/reviews/2026-10-26-pos-stock-documents-be-security.md`. Stopped for the user |
| SECURITY fe | – | claude:claude-opus-5-5 | `8e056108` | `frontend-security-review`; `check:security` PASS (62 files, 2 scopes) | 0 | No finding. Evidence `docs/reviews/2026-10-26-pos-stock-documents-fe-security.md` |
| FIX F1 | – | claude:claude-opus-5-5 | `b647e0ca` → `efc53078` | user go-ahead 2026-10-26 ("perbaiki F1 dulu … F2 diterima"); four range tests RED first (22003); ledger, stock-document, inventory, qc, integration, outlet suites; api gate; `integration:openapi`; openapi and web docs tests | 0 | 1428 pass; gate 0 error; OpenAPI 11 pass; web docs 12 pass. F2 accepted by the user as the plan-1 risk. No lesson |
| CODE r1 | – | codex:gpt-6.1-sol medium | `6de35b0f` | `codex exec -s read-only`, slices A (23 files) and B (24 files) in parallel | 0 | A REVISE (F1 medium uppercase UUID → 500, also FG/RM adjust; F2 low T04 rejected with evidence); B REVISE (F1 medium negative GOOD refused by the shared response schema → web 502; F2, F3 low). Records `docs/reviews/2026-10-26-pos-stock-documents-code-branch-r1-{A,B}.md` |
| FIX r1 | – | claude:claude-opus-5-5 | `6de35b0f` → `46bdbb1e` | new tests RED first; shared gate; api gate; inventory, qc, integration, outlet suites; web gate and UI; `check:parity --strict` | 0 | 926 / 1432 / 1779 / 8 pass. Two stale assertions changed with the intended contract change (BR19). Lessons L038 (uuid case), L039 (relax response schemas with the invariant) |
| CODE r2 | – | codex:gpt-6.1-sol medium | `ccb9348d` | `codex exec -s read-only`, fix diff `6de35b0f..46bdbb1e` (17 files) | 0 | APPROVED. A-F1, B-F1, B-F2, B-F3 closed; A-F2 (low, T04) open for the user. Record `docs/reviews/2026-10-26-pos-stock-documents-code-branch-r2.md` |
