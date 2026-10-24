# Plan: POS stock documents, plan 1 (demo)

Date: 2026-10-24 · Branch: `feature/pos-stock-documents` (flow §2.0) · Tier: Full
Modules: [integration / stock-document](../modules/integration/stock-document/README.md) (design approved at `28b28970`)

## Change brief

An external POS posts one stock document per event to `POST /api/integration/v1/stock-documents`. ERP posts each nonzero line to the existing ledger, so `fg_stocks` at the outlet follows the POS (README → Purpose, Scope "Plan 1").

Plan 1 delivers, for the demo on 2026-11-02:
- the scope `integration:stock:write`, the endpoint, and one header table (BR1–BR4, BR7–BR16, BR18; flow.md → Document processing);
- three `postStockEntries` options: an idempotency key per entry, a negative-balance option, and one insert for all movements (BR11, BR14);
- a relaxed CHECK on `fg_stocks` (SOP D13 exception);
- readers that show negative balances (BR19);
- the docs panel parser that accepts the new `POST` path, and the new scope label.

Non-goals (plan 2 or backlog): the outlet list per client, the writer and trash guards, sign and time rules, FG clean guard, warehouse documents, read endpoints for documents and movements, the reconciliation report.

Out of plan, owned by the user: the demo server (HTTPS, Postgres, Redis), the full FG master import, and the cutover runbook per outlet (flow.md → Cutover runbook). POS changes its 2xx check (README → Open questions).

## Tasks

| # | Track | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | contract | migration | `apps/api/prisma/schema.prisma` (enum `IntegrationStockDocumentKind`, model `IntegrationStockDocument`), migration `<ts>_integration_stock_documents` (table, indexes, CHECK `part_index <= part_count`, `fg_stocks_qty_nonnegative_check` dropped and re-added as `qty >= 0 OR stock_condition = 'GOOD'`), `apps/api/src/test/migration/integration-stock-documents.migration.test.ts`, `apps/api/src/test/setup.ts` (`resetDatabase()` deletes `integrationStockDocument` before `integrationApiKey` and `integrationClient`) | `backend-database` | D01, D07, D11, D13, L014, L021 | Inline session runs `bunx prisma migrate dev --create-only --name integration_stock_documents` (user-approved), reviews the SQL (no unintended `DROP`, see N1). Then from `apps/api`: `bunx prisma migrate deploy`; `bunx prisma migrate status`; `bunx prisma generate`; test database migrate deploy; `bun run test:migration` with the new test failing first (GOOD −1 accepted, REJECT −1 refused, duplicate `(client_id, document_id)` refused) | – |
| T2 | contract | shared contract | `packages/shared/src/integration/scope.ts` + `scope.test.ts` (new scope), `packages/shared/src/integration/stock-document/stock-document.schema.ts` + `stock-document.schema.test.ts` (request, response), `packages/shared/src/enums.ts` (`INTEGRATION_STOCK_DOCUMENT_KIND`) | `backend-module`, `backend-auth` | H01, H02, S22, G12, BR16 | `bun run --cwd packages/shared test src/integration` (new cases fail first: 1–200 lines, UUIDs, kind enum, location type `outlet` only, unknown keys stripped, required fields); `bun run --cwd packages/shared gate`; `bun run check:parity` | T1 |
| T3 | be | service | `apps/api/src/lib/stock-ledger.ts` (idempotency key per entry, `negativeBalance: "reject" \| "allow"`, one insert for all movements with results in input order), `apps/api/src/test/inventory/stock-condition/stock-ledger.test.ts` | `backend-database`, `backend-testing` | A08, D08, D09, D14, G09, S11, S13, BR11, BR14 | `bun run --cwd apps/api test src/test/inventory/stock-condition/stock-ledger.test.ts` (new cases fail first: negative allowed only with the option, a key per entry, one insert call for 200 entries); then the existing ledger callers stay green: `bun run --cwd apps/api test src/test/inventory/fg/stock src/test/qc/handover` | T1 |
| T4 | be | service | `apps/api/src/modules/integration/stock-document/stock-document.schema.ts` (re-export), `stock-document.service.ts`, `apps/api/src/test/integration/stock-document/stock-document.service.test.ts`, `stock-document.race.test.ts` | `backend-module`, `backend-database`, `backend-testing` | A01, A04, A05, D03, D09, D12, D14, E01, E03, S10, S11, T01, T07, T08, BR2–BR4, BR7–BR15, AC1–AC7, AB1–AB3, AB5 | `bun run --cwd apps/api test src/test/integration/stock-document/` (fails first). Cases: apply, replay, 409 on another hash, second replay check under the advisory lock, all-zero document, unknown and trashed FG, trashed outlet, reused `movement_id` → 422, opening as a delta with the cutover import in both arrival orders and across months (AC4), month propagation (AC5), 10 parallel identical requests, two documents with overlapping FG (AC6), refund before sale, actor and period set by the server, pool timeout → 503 (see N2, N3) | T2, T3 |
| T5 | be | endpoint | `apps/api/src/modules/integration/stock-document/stock-document.{route,controller}.ts`, `apps/api/src/modules/integration/integration.routes.ts` (mount `/stock-documents`), `apps/api/src/test/integration/stock-document/stock-document.routes.test.ts` | `backend-endpoint`, `backend-auth`, `backend-testing` | A01, H02, H05, S01, S02, S06, S15, S20, S22, T02, BR1, BR16, BR18, AB6–AB8 | `bun run --cwd apps/api test src/test/integration/stock-document/stock-document.routes.test.ts` (401 without key and with a user token, 403 without scope and when suspended, 413 above 512 KB, 422 when the header differs from `document_id`, 200 parsed with the shared response schema, activity log written on `applied` only; fail first); `bun run --cwd apps/api gate` | T4 |
| T6 | be | endpoint | `apps/api/src/lib/integration-openapi.ts` (register `POST /stock-documents` with header, request, and response; rewrite the outlet stock description that says sales do not change ERP stock), `docs/integration/openapi.v1.json` (generated), `apps/api/src/test/integration/openapi.test.ts` | `backend-endpoint` | S24, H06 | `bun run --cwd apps/api integration:openapi`; `bun run --cwd apps/api test src/test/integration/openapi.test.ts` (the new route missing from the file fails first); `bun run --cwd apps/web test:logic src/test/integration-client/integration-docs.test.ts` still passes on the regenerated file | T5, T8 |
| T7 | be | service | `apps/api/src/modules/integration/outlet-stock/outlet-stock.service.ts`, `apps/api/src/modules/application/outlet/stock/stock.service.ts`, `apps/api/src/modules/application/inventory/fg/stock/stock.service.ts` (filters `qty <> 0`), tests `apps/api/src/test/integration/outlet-stock.routes.test.ts`, `apps/api/src/test/outlet/stock/`, `apps/api/src/test/inventory/fg/stock/` | `backend-endpoint`, `backend-testing` | H06, D09, BR19, AC8 | `bun run --cwd apps/api test src/test/integration/outlet-stock.routes.test.ts src/test/outlet/stock src/test/inventory/fg/stock` (a GOOD −1 row hidden fails first) | T1 |
| T8 | fe | ui | `apps/web/src/features/integration-client/integration-client.labels.ts` (label "Dokumen stok (tulis)" and description), `integration-docs.openapi.ts` (accept `post` paths, keep them out of the GET list, expose them for a note), `components/integration-docs.tsx` (tag-to-scope entry, note for the new scope that points to the README and the OpenAPI download, stock text at line 175), tests `apps/web/src/test/integration-client/integration-docs.test.ts`, `integration-client-form-dialog.test.tsx` | `frontend-ui`, `frontend-testing` | FU01, FT02, DS-A05, AC9 | `bun run --cwd apps/web test:logic src/test/integration-client/integration-docs.test.ts` (a document with a `post` path fails first); `bun run --cwd apps/web test:ui src/test/integration-client/integration-client-form-dialog.test.tsx` (third check box); `bun run --cwd apps/web gate` (see N4) | T2 |
| T9 | docs | docs | `docs/modules/integration/stock-document/*` (plan 1 items → `implemented`, plan 2 items stay planned), `docs/integration/README.md` (stock documents section; outlet stock lists `qty <> 0`; "Belum tersedia" list), `docs/product-context.md` (Integration API line), `docs/prd/README.md` (row status), `docs/testing/integration-stock-document-fe-uit.md` | `module-documentation` | – | Links resolve; plan 1 statuses `implemented`; the UIT document covers the check box and the docs panel; Postman: N/A (see N5); runs before the last CODE review | T5, T6, T7, T8 |

Notes (only decisions a skill template cannot show):
- N1 (T1): Prisma may write `DROP CONSTRAINT` for the CHECK it does not model. The only intended drop is `fg_stocks_qty_nonnegative_check`, re-added in the same migration with the relaxed condition. `rm_stocks_qty_nonnegative_check` stays.
- N2 (T4): order inside the request follows flow.md → Document processing: schema check, request hash, first replay check, transaction, `pg_advisory_xact_lock` on (client, `document_id`), second replay check, outlet and FG checks, header insert, `postStockEntries` only when a nonzero line exists. A unique hit on the header answers as a replay; a unique hit on `stock_movements (idempotency_scope, idempotency_key)` answers 422.
- N3 (T4): the request hash is SHA-256 of the validated body (unknown keys already stripped) with keys sorted at every depth. The header `Idempotency-Key` is read in the controller and compared with `document_id` (422 on mismatch); the validator has no header target. `P2028` (pool timeout) answers 503 `INTEGRATION_BUSY` with `Retry-After`, as in `outlet-stock.service.ts`.
- N4 (T8): T2 adds the scope to `IntegrationScopeDTO`, so the web typecheck fails until T8 adds its label. The inline run executes T8 right after T2 lands; `apps/web` gate is checked at T8, not at T2.
- N5 (T9): the Postman collection authenticates with a user token (`module-documentation` → ERP records). The integration API uses an API key; its contract is `docs/integration/openapi.v1.json`, checked by `openapi.test.ts` and `integration:smoke`. The smoke script skips non-GET paths, so it never writes stock.

## Ownership

Inline run: this session owns every track and runs them one after another on one branch.

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | claude:claude-opus-5-5 (this session) | `feature/pos-stock-documents` | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`, `apps/api/src/test/migration/integration-stock-documents.migration.test.ts`, `apps/api/src/test/setup.ts`, `packages/shared/src/integration/scope.ts`, `packages/shared/src/integration/scope.test.ts`, `packages/shared/src/integration/stock-document/`, `packages/shared/src/enums.ts` | `apps/web/`, `apps/api/src/modules/`, `apps/api/src/lib/` |
| be | claude:claude-opus-5-5 (this session) | `feature/pos-stock-documents` | `apps/api/src/lib/stock-ledger.ts`, `apps/api/src/lib/integration-openapi.ts`, `apps/api/src/modules/integration/stock-document/`, `apps/api/src/modules/integration/integration.routes.ts`, `apps/api/src/modules/integration/outlet-stock/outlet-stock.service.ts`, `apps/api/src/modules/application/outlet/stock/stock.service.ts`, `apps/api/src/modules/application/inventory/fg/stock/stock.service.ts`, `apps/api/src/test/integration/`, `apps/api/src/test/inventory/stock-condition/stock-ledger.test.ts`, `apps/api/src/test/outlet/stock/`, `apps/api/src/test/inventory/fg/stock/`, `docs/integration/openapi.v1.json` (generated) | `apps/web/`, `packages/` |
| fe | claude:claude-opus-5-5 (this session) | `feature/pos-stock-documents` | `apps/web/src/features/integration-client/`, `apps/web/src/test/integration-client/` | `apps/api/`, `packages/` |
| docs | plan owner (this session) | `feature/pos-stock-documents`, after the tracks | `docs/modules/integration/stock-document/`, `docs/integration/README.md`, `docs/product-context.md`, `docs/prd/README.md`, `docs/testing/integration-stock-document-fe-uit.md`, the plan's ledger | `apps/*/src/`, `packages/` |

## Execution Context

- Execution mode: `PENDING`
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
- Contract SHA: `PENDING`
- Fork SHA (track worktrees start here): `n/a` (inline)
- Base commit: `PENDING`
- Environment per track (development database, test database, `REDIS_DB` index, API port, Vite port): `PENDING`

## Ledger

Format and writer: `docs/ai-development-flow.md` §7.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
