# Plan: integration purchase order

Date: 2026-11-05 · Branch: `feature/integration-purchase-order` (flow §2.0) · Tier: Full
Modules: [integration/purchase-order](../modules/integration/purchase-order/README.md) (design approved 2026-11-05, DESIGN review r4 approved at `a13b3a76`)

## Change brief

- Add two read-only Integration API v1 endpoints for the QC app: `GET /purchase-orders` and
  `GET /purchase-orders/{po_number}` ([api.md](../modules/integration/purchase-order/api.md)).
  The fields follow contract v1 in `iqc-mandalika` (`docs/integration/erp-purchase-order-api.md` §4.3; scope split in its §9, commit `1298812`).
- Add three scopes, one per PO category, and filter both endpoints by the categories the client
  holds; a PO outside them gets 404 ([README.md#business-rules](../modules/integration/purchase-order/README.md#business-rules) BR2–BR5).
- Show the scopes as one "Purchase order (baca)" group with sub check boxes in the client dialog
  (BR11, [ui.md](../modules/integration/purchase-order/ui.md)).
- Extend the docs panel parser for a detail `GET`, and its scope badge for "any of three"
  ([README.md#codebase-findings](../modules/integration/purchase-order/README.md#codebase-findings)).
- No Prisma change. Inspected models: `PurchaseOrder` (`apps/api/prisma/schema.prisma:1153`),
  `PurchaseOrderItem` (`:1274`), `IntegrationClient.scopes` (`:1868`). No user permission key.
- Non-goals: QC to ERP stock notifications, incremental mode, a `categories` list field, QC code
  ([README.md#scope](../modules/integration/purchase-order/README.md#scope)).

## Tasks

| # | Track | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | contract | shared contract | `packages/shared/src/integration/scope.ts`, `scope.test.ts`, `packages/shared/src/integration/purchase-order/purchase-order.schema.ts`, `purchase-order.schema.test.ts` | `backend-endpoint`, `backend-auth`, `backend-testing` | H01, H03, H04, H06, H07, D10, BR6, BR10, BR12 | `cd packages/shared && bun test src/integration` (new tests fail first: three scopes and the category map (N2); strict query with `take` 1–100 and full-mode cursor; param `po_number` 1–20; strict response rejects a money or actor key); `bun run --cwd packages/shared gate`; `bun run check:parity`. Web typecheck is red until T6 (N1) | – |
| T2 | be | auth | `apps/api/src/middleware/integration-scope.ts`, `apps/api/src/test/integration/integration-scope.test.ts` | `backend-auth`, `backend-testing` | S20, BR2 | `bun run --cwd apps/api test src/test/integration/integration-scope.test.ts` (fails first: any-of-scopes passes with one, 403 `INTEGRATION_FORBIDDEN_SCOPE` with none) | T1 |
| T3 | be | service | `apps/api/src/modules/integration/purchase-order/purchase-order.{schema,service}.ts`, `apps/api/src/test/integration/purchase-order.service.test.ts` | `backend-endpoint`, `backend-database`, `backend-testing` | A02, A04, A05, D04, D09, H04, S05, T01, T09, BR1, BR3, BR4, BR5, BR7, BR8, BR9 | `bun run --cwd apps/api test src/test/integration/purchase-order.service.test.ts` (fails first: category filter; AC3 supplier `source` move; AC4 quantities equal the ERP PO detail after receipt, reversal, count correction, amendment, remainder cancel, legacy `missing_qty`; `rm.code` fallback; keyset pages with no duplicate or gap when a PO closes between pages; detail 404 for unknown and out-of-scope numbers; `RECEIVED` back to `PARTIALLY_RECEIVED` returns to the list); `! grep -rnE "qc_|application/qc" apps/api/src/modules/integration/purchase-order/` (BR1); ledger row records the N+1 review (N3) | T1 |
| T4 | be | endpoint | `apps/api/src/modules/integration/purchase-order/purchase-order.{route,controller}.ts`, `apps/api/src/modules/integration/integration.routes.ts`, `apps/api/src/test/integration/purchase-order.routes.test.ts` | `backend-endpoint`, `backend-auth`, `backend-testing` | A01, H03, H05, S05, S15, S20, T02, T11, BR2, BR4, BR5, BR6 | `bun run --cwd apps/api test src/test/integration/purchase-order.routes.test.ts` (fails first: AB1–AB6, AC1, AC2; 401 without key; 403 suspended; the real response parses with the strict shared schema) | T2, T3 |
| T5 | be | endpoint docs | `apps/api/src/lib/integration-openapi.ts`, `docs/integration/openapi.v1.json`, `apps/api/src/test/integration/openapi.test.ts`, `apps/api/scripts/integration-smoke.ts` | `backend-endpoint`, `backend-testing` | S24, H06 | `bun run --cwd apps/api test src/test/integration/openapi.test.ts` (fails first: path list and the two PO operations); `bun run --cwd apps/api integration:openapi`; `bun run --cwd apps/web test:logic src/test/integration-client` (the docs panel parses the new file, AC6) | T4, T7 |
| T6 | fe | form | `apps/web/src/features/integration-client/integration-client.labels.ts`, `integration-client-form.schema.ts`, `components/integration-client-form-dialog.tsx`, `apps/web/src/test/integration-client/integration-client.form.test.ts`, `integration-client-form-dialog.test.tsx` | `frontend-forms`, `frontend-ui`, `frontend-testing` | FD01, FF01, FF02, FF03, FF05, FT05, FT08, FA08, BR11 | `bun run --cwd apps/web test:logic src/test/integration-client/integration-client.form.test.ts` (fails first: AC5, AC7, AC8, AC9); `bun run --cwd apps/web test:ui src/test/integration-client/integration-client-form-dialog.test.tsx`; `bun run --cwd apps/web typecheck`; visual: dialog "Ubah Client" with the PO group | T1 |
| T7 | fe | ui | `apps/web/src/features/integration-client/integration-docs.openapi.ts`, `integration-docs.content.ts`, `integration-docs.samples.ts`, `components/integration-docs.tsx`, `apps/web/src/test/integration-client/integration-docs.test.ts` | `frontend-ui`, `frontend-testing` | FT01, FT03, FA04, FA08 | `bun run --cwd apps/web test:logic src/test/integration-client/integration-docs.test.ts` (fails first: a detail `GET` whose 200 `data` is one object parses from a fixture document; a PO tag maps to the three scopes and is allowed with any one); visual: client detail docs panel | T1 |
| T8 | docs | docs | `docs/modules/integration/purchase-order/`, `docs/modules/README.md`, `docs/integration/README.md`, `docs/prd/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json`, `docs/testing/integration-purchase-order-fe-uit.md` | `module-documentation` | – | status `implemented`; links resolve; Indonesian "Purchase order" section in the consumer guide; `bun run --cwd apps/api postman:validate`; UIT covers AC5–AC9; runs before the last CODE review | T5, T6, T7 |

Notes (only decisions a skill template cannot show):
- N1: `INTEGRATION_SCOPE_LABELS` is a `Record` over every scope, so the web typecheck fails from
  T1 until T6 adds the labels. Run T6 right after T1, before the other tasks.
- N2: `scope.ts` holds the PO category ↔ scope map. The service (categories from the client's
  scopes) and the dialog (the group) read this one map.
- N3: list = one `findMany` with the status, `po_number`, `supplierCategoryWhere`, and slug keyset
  filters, `take + 1`, then one coverage query for every line of the page (`supplierCoverageCtes`,
  then `deriveSupplierCoverage` per line), then `nextPage`. Never `loadSupplierCoverage` (it joins
  `qc_*`). Import the helpers from `purchase/internal/`; change nothing there.
- N4: the web imports `docs/integration/openapi.v1.json` at module load
  (`integration-docs.openapi.ts:3`). T7 lands the parser change before T5 commits the new file.
- N5: one `NotFoundError` message for an unknown and an out-of-scope `po_number` (S05).

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | `claude:claude-opus-5-5` (this session) | `feature/integration-purchase-order` | `packages/shared/src/integration/scope.ts`, `packages/shared/src/integration/scope.test.ts`, `packages/shared/src/integration/purchase-order/` (no route, flow §6.2) | `apps/`, other `packages/shared/src/` paths |
| be | `claude:claude-opus-5-5` (this session) | same branch | `apps/api/src/modules/integration/purchase-order/`, `apps/api/src/modules/integration/integration.routes.ts`, `apps/api/src/middleware/integration-scope.ts`, `apps/api/src/lib/integration-openapi.ts`, `docs/integration/openapi.v1.json`, `apps/api/scripts/integration-smoke.ts`, `apps/api/src/test/integration/` | `apps/web/`, `packages/`, `apps/api/src/modules/application/` (read-only reuse, N3), `apps/api/prisma/` |
| fe | `claude:claude-opus-5-5` (this session) | same branch | `apps/web/src/features/integration-client/`, `apps/web/src/test/integration-client/` | `apps/api/`, `packages/`, `docs/integration/openapi.v1.json` |
| docs | plan owner (this session) | same branch, after T5–T7 | `docs/modules/integration/purchase-order/`, `docs/modules/README.md`, `docs/integration/README.md`, `docs/prd/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json`, `docs/testing/integration-purchase-order-fe-uit.md`, this plan's ledger | `apps/*/src/`, `packages/` |

## Execution Context

- Execution mode: `PENDING`
- Transport: `inline`
- Orchestrator: `none`
- Doc author: `claude:claude-opus-5-5`
- Doc reviewer: `codex:gpt-6.1-sol`, effort `high`
- Main executor (contract + be): `claude:claude-opus-5-5` (this session)
- Parallel executors (fe, be-<module>, or `none`): `none` (fe also runs in this session)
- Code reviewer: `codex:gpt-6.1-sol`, effort `medium`
- Review cap: 5 per stage (Full, flow §7)
- Finish: stop before push
- GitHub tracking: `no`
- Team mode: `solo` (`docs/team.md`)
- Contract SHA: `PENDING`
- Fork SHA (track worktrees start here): `n/a` (inline, no track worktrees)
- Base commit: `PENDING`
- Environment per track (development database, test database, `REDIS_DB` index, API port, Vite port): `PENDING` (this worktree has no `apps/api/.env` or `.env.test` yet; `feature-execute` §2 sets its own databases and `REDIS_DB`)

## Ledger

Format and writer: `docs/ai-development-flow.md` §7.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| design-review | – | `codex:gpt-6.1-sol` | `78ecbc7c` → `a13b3a76` | DESIGN r1–r4, `codex exec -s read-only` | 0 | `docs/reviews/2026-11-05-integration-purchase-order-design-r1.md` … `-r4.md`; r4 APPROVED |
