# Supplier material currency guard

## Change brief

- Source: GitHub issue #266 and the accepted contract security finding F1.
- Job: chore. Tier: Standard. Scope: backend database enforcement and its fixtures.
- Remove the rollout-only fill trigger and its function in a new migration.
- Remove `@default(dbgenerated())` from `SupplierMaterial.currency`. Keep the existing `NOT NULL` constraint.
- Require every seed and fixture writer to supply the intended currency explicitly.
- Preserve all stored prices and currencies. Do not change shared schemas, endpoints, permissions, or frontend behavior.
- Update [module documentation](../modules/inventory/rm-supplier-currency/README.md), including D01, AC13, and rollout instructions.
- User approved these choices and confirmed rollout completion on 2026-11-13.

## Design note

The database rejects omitted or null currency with SQLSTATE 23502 after the trigger removal.
This includes an omitted currency in an insert that conflicts with an existing link.
Prisma create inputs require currency after client regeneration.
Use each fixture's intended currency. Preserve its previous supplier-default meaning when no different intent exists.
The new migration drops only the named trigger and function. It changes no rows, columns, or constraints.
Never rewrite the original migration or weaken its historical assertions.
Historical rollout tests must explicitly reconstruct and apply that migration inside rollback transactions.
New tests exercise both migration transition and the fully migrated database.
Deployment requires all active API instances and workers to send currency before migration deployment.
Old binaries cannot safely resume after deployment. Revert through a separately reviewed migration if compatibility becomes necessary.

## Codebase findings

- Exists: the fill trigger and backfill in `apps/api/prisma/migrations/20261111083831_supplier_material_currency/migration.sql:4`.
- Exists: the optional Prisma create default in `apps/api/prisma/schema.prisma:1400`.
- Affected: seed upserts in `apps/api/prisma/seed.ts:234` and the fixture inventory below.
- Affected: historical migration assertions in `apps/api/src/test/migration/supplier-material-currency.migration.test.ts:112` assume the trigger exists globally.
- Reuse: the real PostgreSQL client and rollback transaction harness in that migration test.
- Exists: explicit currency insert and conflict update in `apps/api/src/modules/application/inventory/shared/rm-write.shared.ts:142`.
- Affected: import bulk SQL and PO supplier sync must remain compatible. Audit their explicit currency writers during T1.
- Not found: a CodeGraph index in this worktree. MCP discovery returned no index; text search supplied the inventory.
- Recommendation: reuse `NOT NULL` as the guard. An additional rejection trigger duplicates the constraint.

## Acceptance and verification

| ID | Requirement | Task |
|---|---|---|
| A1 | Omitted and explicit null currency inserts fail with 23502 | T1 |
| A2 | Omitted currency conflict upsert fails and preserves the existing price and currency | T1 |
| A3 | Explicit currency different from supplier default succeeds; valid explicit upserts remain valid | T1 |
| A4 | Migration preserves existing row values; trigger and function disappear; column remains NOT NULL without a default | T1 |
| A5 | Historical rollout assertions pass in isolation without changing the original migration checksum | T1 |
| A6 | Seed and every affected fixture provide explicit currency; generated Prisma input requires it | T1 |
| A7 | Module docs explain the final guard and the deployment prerequisite | T2 |

## Tasks

| # | Track | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | be | migration | `apps/api/prisma/schema.prisma`, new `apps/api/prisma/migrations/<timestamp>_supplier_material_currency_guard/migration.sql`, `apps/api/prisma/seed.ts`, migration test below, affected fixture files in the inventory | backend-database, backend-testing | D03, D13, T04, T05, T06, S12 | Write A1–A4 failing tests first; `bun run --cwd apps/api test:migration`; regenerate Prisma; `bun run --cwd apps/api typecheck`; `bun run --cwd apps/api test` for A5–A6 | – |
| T2 | docs | docs | `docs/modules/inventory/rm-supplier-currency/README.md`, `data.md`, `flow.md`, `api.md`, `ui.md` where they reference the trigger or rollout | module-documentation | D13 | Check D01, AC13, and all trigger references against T1; verify relative links | T1 |

T1 is atomic because making the Prisma input required breaks fixture compilation until callers are updated.
Do not change business service behavior while fixing fixtures.
The original migration test belongs to T1. Add a separate guard migration test if isolation needs it.
The package `test` script excludes migration tests. Run `test:migration` separately.
Use only isolated worktree development and `_test` databases, with distinct Redis test index.
Do not seed production or the user's development database for verification.

## Ownership

| Track | Owner | Branch | May write | Must not write |
|---|---|---|---|---|
| be | this session, Codex | `chore/supplier-currency-guard` | T1 files, fixture inventory below, new guard migration test | `apps/web/`, `packages/shared/`, original applied migration |
| docs | this session, Codex | `chore/supplier-currency-guard` | T2 files, plan ledger, review evidence | product source |

## Execution Context

- Execution mode: `PENDING` (ask after plan approval)
- Transport: inline
- Orchestrator: none
- Doc author: codex:gpt-6
- Doc reviewer: claude:opus, effort high
- Main executor: this session, codex:gpt-6
- Parallel executors: none
- Code reviewer: claude:opus, effort high
- Review cap: PLAN 2; whole-branch CODE 2
- Finish: stop before push
- GitHub tracking: no
- Team mode: solo
- Contract SHA: n/a (no shared wire contract or frontend track)
- Fork SHA: n/a
- Base commit: PENDING
- Environment per track: PENDING
- Detected CLIs: Claude 2.1.311; Codex 0.167.0; AGY 1.5.7; OpenCode 2.0.27

## Gates

Run backend-security-review after T2, then an independent whole-branch CODE review.
Stop at inline gates as required by the lifecycle.
Run backend-verify, including migration tests, before readiness claims.
No dependency change is planned. No browser test or frontend change is planned.

## Fixture and writer inventory

Text search includes direct Prisma writers and raw table references. Inspect every file below during T1.
Only missing currency literals and affected historical assumptions need edits.
Retain explicit production writers and read-only references unchanged.

- `apps/api/prisma/seed-data/extract-production.ts`
- `apps/api/prisma/seed.ts`
- `apps/api/src/modules/application/forecast/discontinue/discontinue.calc.utils.ts`
- `apps/api/src/modules/application/forecast/recipe/materials/materials.service.ts`
- `apps/api/src/modules/application/forecast/rm/internal/rm-planning.scope.shared.ts`
- `apps/api/src/modules/application/forecast/rm/rm-forecast.service.ts`
- `apps/api/src/modules/application/inventory/rm/import/bulk/bulk.upsert.ts`
- `apps/api/src/modules/application/inventory/rm/import/import.service.ts`
- `apps/api/src/modules/application/inventory/rm/rm.service.ts`
- `apps/api/src/modules/application/inventory/rm/sheet/sheet.utils.ts`
- `apps/api/src/modules/application/inventory/shared/rm-write.shared.ts`
- `apps/api/src/modules/application/purchase/po/amend/amend.service.ts`
- `apps/api/src/modules/application/purchase/po/candidates/candidates.service.ts`
- `apps/api/src/modules/application/purchase/po/po.service.ts`
- `apps/api/src/modules/application/purchase/po/suppliers/suppliers.service.ts`
- `apps/api/src/test/forecast/discontinue/discontinue.fixtures.ts`
- `apps/api/src/test/forecast/recipe/materials.routes.test.ts`
- `apps/api/src/test/forecast/recipe/materials.service.test.ts`
- `apps/api/src/test/forecast/rm/anchor-group/anchor-group.minimum.test.ts`
- `apps/api/src/test/forecast/rm/rm-forecast.routes.test.ts`
- `apps/api/src/test/forecast/rm/rm-forecast.work-order.service.test.ts`
- `apps/api/src/test/forecast/rm/rm-planning.anchor.test.ts`
- `apps/api/src/test/forecast/rm/rm-planning.scope.test.ts`
- `apps/api/src/test/forecast/stock-condition-availability.test.ts`
- `apps/api/src/test/inventory/rm/import/bulk.currency.test.ts`
- `apps/api/src/test/inventory/rm/import/import.worker.test.ts`
- `apps/api/src/test/inventory/rm/rm.routes.test.ts`
- `apps/api/src/test/inventory/rm/rm.service.test.ts`
- `apps/api/src/test/inventory/rm/sheet/sheet.utils.test.ts`
- `apps/api/src/test/inventory/rm/supplier-currency.races.test.ts`
- `apps/api/src/test/migration/purchase-index-plans.test.ts`
- `apps/api/src/test/migration/supplier-material-currency.migration.test.ts`
- `apps/api/src/test/migration/unit-price-four-decimals.test.ts`
- `apps/api/src/test/purchase/po/amend/amend.service.test.ts`
- `apps/api/src/test/purchase/po/candidates/buckets.routes.test.ts`
- `apps/api/src/test/purchase/po/candidates/candidates.bulk-approve.test.ts`
- `apps/api/src/test/purchase/po/candidates/candidates.link-currency.test.ts`
- `apps/api/src/test/purchase/po/candidates/candidates.merge-lock-order.test.ts`
- `apps/api/src/test/purchase/po/candidates/candidates.routes.test.ts`
- `apps/api/src/test/purchase/po/candidates/candidates.service.test.ts`
- `apps/api/src/test/purchase/po/candidates/prodev-source.fixture.ts`
- `apps/api/src/test/purchase/po/po-discount.fixture.ts`
- `apps/api/src/test/purchase/po/po.approval-hierarchy.test.ts`
- `apps/api/src/test/purchase/po/po.approval.test.ts`
- `apps/api/src/test/purchase/po/po.charge-choices.test.ts`
- `apps/api/src/test/purchase/po/po.completeness-gate.test.ts`
- `apps/api/src/test/purchase/po/po.correction.test.ts`
- `apps/api/src/test/purchase/po/po.database.test.ts`
- `apps/api/src/test/purchase/po/po.decision.routes.test.ts`
- `apps/api/src/test/purchase/po/po.destination-warehouse.test.ts`
- `apps/api/src/test/purchase/po/po.detail-extras.test.ts`
- `apps/api/src/test/purchase/po/po.flag-off-publish.test.ts`
- `apps/api/src/test/purchase/po/po.lines.service.test.ts`
- `apps/api/src/test/purchase/po/po.publish-races.test.ts`
- `apps/api/src/test/purchase/po/po.routes.test.ts`
- `apps/api/src/test/purchase/po/po.service.test.ts`
- `apps/api/src/test/purchase/po/po.supplier-currency.test.ts`
- `apps/api/src/test/purchase/po/po.supplier-payable.test.ts`
- `apps/api/src/test/purchase/po/po.wo-locks.test.ts`
- `apps/api/src/test/purchase/po/suppliers/suppliers.routes.test.ts`
- `apps/api/src/test/purchase/po/suppliers/suppliers.service.test.ts`
- `apps/api/src/test/purchase/po/term-document/term-document.fixture.ts`
- `apps/api/src/test/purchase/receipt/receipt.fixtures.ts`
- `apps/api/src/test/reports/forecast-reports.service.test.ts`
- `apps/api/src/test/suppliers/supplier-currency-default.test.ts`

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
