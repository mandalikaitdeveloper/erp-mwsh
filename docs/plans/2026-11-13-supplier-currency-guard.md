# Supplier material currency guard

## Change brief

- Source: GitHub issue #266 and the accepted contract security finding F1.
- Job: chore, retained by the active branch prefix. Migration and integrity changes require tier Standard. Scope: backend database enforcement and its fixtures.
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
Update the Prisma comment that currently describes automatic filling.
Write the migration SQL manually; Prisma schema diff cannot generate trigger removal.
Use a bounded lock timeout of five seconds; retry deployment after active imports finish if lock acquisition fails.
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
- Exists: import supplier currency subquery in `apps/api/src/modules/application/inventory/rm/import/bulk/bulk.upsert.ts:324`.
- Affected: PO supplier sync reuses the explicit writer in `apps/api/src/modules/application/inventory/shared/rm-write.shared.ts:134`.
- Reuse: seed verification in `apps/api/src/test/forecast/settings/forecast-growth.seed.test.ts:47`. Extend its currency assertions.
- Not found: a CodeGraph index in this worktree. MCP discovery returned no index; text search supplied the inventory. The MCP instructions reserve index creation for the user.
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
| T1 | be | migration | `apps/api/prisma/schema.prisma`, new `apps/api/prisma/migrations/<timestamp>_supplier_material_currency_guard/migration.sql`, `apps/api/prisma/seed.ts`, migration test below, affected fixture files in the inventory | backend-database, backend-testing | D03, D13, T04, T05, T06, S12 | Write A1–A4 failing tests first; `bun run --cwd apps/api test:migration`; follow N1 deployment order; `bun run --cwd apps/api test:migration` for A5; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck`; `bun run --cwd apps/api test` for A6 | – |
| T2 | docs | docs | `docs/modules/inventory/rm-supplier-currency/README.md`, `data.md`, `flow.md`, `api.md`, `ui.md` where they reference the trigger or rollout | module-documentation | D13 | Link this plan in the README header; check D01, AC13, and all trigger references against T1; verify relative links | T1 |

T1 is atomic because making the Prisma input required breaks fixture compilation until callers are updated.
Do not change business service behavior while fixing fixtures.
The original migration test belongs to T1. Add a separate guard migration test if isolation needs it.
The package `test` script excludes migration tests. Run `test:migration` separately.
Use only isolated worktree development and `_test` databases, with distinct Redis test index.
Do not seed production or the user's development database for verification.

### N1: Database setup and verification order

1. Record isolated development database `flamboyan_supplier_currency_guard` and test database `flamboyan_supplier_currency_guard_test` before execution.
2. Configure distinct worktree URLs and an isolated test Redis index in Execution Context.
3. Provision both databases to the current branch baseline before writing the new migration.
4. Run new guard tests against the baseline test database and record their expected RED failures.
5. Write the new migration manually and remove the Prisma default and stale trigger comment.
6. Generate Prisma and record missing-currency fixture type errors before fixing every writer.
7. Run `bunx prisma validate` from `apps/api`.
8. Run `env DATABASE_URL=<worktree-dev-url> bunx prisma migrate deploy` from `apps/api`.
9. Repeat that command with `DATABASE_URL=<worktree-test-url>`.
10. Run `bunx prisma migrate status` with each URL explicitly selected.
11. Run `env DATABASE_URL=<worktree-dev-url> bunx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script`.
12. Require an empty schema diff, then run migration tests for A1–A5 as GREEN.
13. Extend `forecast-growth.seed.test.ts` to snapshot link currency and compare it with the intended supplier currency.
14. Run the seed test through the serial API suite against the isolated test database only.

Never run `test:setup`; its fixed target is the shared `flamboyan_test` database.
Do not run migration deployment or seeding against any shared or production database.
Both isolated databases receive the guard migration. Validate the final database state before the full test suite.

## Ownership

| Track | Owner | Branch | May write | Must not write |
|---|---|---|---|---|
| be | this session, Codex | `chore/supplier-currency-guard` | T1 files, fixture inventory below, new guard migration test | `apps/web/`, `packages/shared/`, original applied migration |
| docs | this session, Codex | `chore/supplier-currency-guard` | T2 files, plan ledger, review evidence | product source |

## Execution Context

- Execution mode: `1` (Full execution; user approved 2026-11-13)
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
- Base commit: ed4813a56dff78c6ada896023098088ecf7e56c2
- Environment per track: be owns development `flamboyan_supplier_currency_guard` (Redis 11), test `flamboyan_supplier_currency_guard_test` (Redis 12), localhost PostgreSQL 5432 and Redis 6379; worktree `.env` and `.env.test` configured; no servers started.
- Detected CLIs: Claude 2.1.311; Codex 0.167.0; AGY 1.5.7; OpenCode 2.0.27

## Gates

Run backend-security-review after T2, then an independent whole-branch CODE review.
Stop at inline gates as required by the lifecycle.
Run backend-verify, including migration tests, before readiness claims.
No dependency change is planned. No browser test or frontend change is planned.

## Fixture and writer inventory

Text search inventories direct Prisma writers, nested fixture writers, and selected raw table references. Inspect every file below during T1.
Only missing currency literals and affected historical assumptions need edits.
Retain explicit production writers and read-only references unchanged.

- `apps/api/prisma/seed-data/extract-production.ts`
- `apps/api/src/test/forecast/settings/forecast-growth.seed.test.ts`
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
| baseline | be | codex:gpt-6 | ed4813a5 → 60d62446 | API gate; original currency migration test | 0 | 23 architecture tests; typecheck; 8 migration tests passed. Isolated database and Redis targets configured. |
| build | T1 | codex:gpt-6 | 60d62446 → 08cbfc6f | RED currency guard tests; generated Prisma typecheck; GREEN test:migration; API test; typecheck; conventions; parity | RED 1/2, GREEN 0 | RED: 4 expected guard failures and missing-currency compile errors. GREEN: 14 currency tests; 246 migration pass, 3 existing skip; 5375 API pass; 0 fail. Schema diff empty; both database statuses current. Existing R007 warning. Lessons: existing L091, L120; no duplicate lesson. |
| build | T2 | codex:gpt-6 | 08cbfc6f → b9a2e1a5 | Changed module link checks; D01, AC13/AC14, rollout and data notes checked against T1 | 0 | README and data notes updated. No endpoint, UI, or shared contract change. |
| security | be | codex:gpt-6 | b9a2e1a5 → evidence commit | backend-security-review | PASS | See ../reviews/2026-11-13-supplier-currency-guard-be-security.md. No findings; inline go-ahead pending before CODE review. |
| verification | be | codex:gpt-6 | d7f9aafd → unchanged | bun run check:security | 0 | security-quality: PASS (54 changed files, 0 security scope(s)); manual schema and migration review recorded. |
| review | be | claude:opus high | b7d0778c → unchanged | CODE round 1, two read-only slices | APPROVED | Both slices approved; 0 high/medium, 8 low recommendations. See code-branch-r1-slice1 and slice2 review records. Inline gate decision pending. |
| verification | be | codex:gpt-6 | b7d0778c → unchanged | backend-verify --skip test,web; branch and commit checks; lessons check | 0 | Fresh Bun, Prisma, migrate, conventions, arch, typecheck, shared (1303 pass), parity, security pass. Unchanged full API/migration evidence reused. See verification record. |
| build | low findings | codex:gpt-6 | da60fc0a → 30abf76e | Wrapper RED/GREEN, preservation mutation, isolated timeout rehearsal | RED 1, GREEN 0 | Wrapper 14 pass/2 fail → 16 pass; backfill mutation 15 pass/1 fail; timeout 5485 ms; P3009 → resolve → deploy succeeded. Lesson L154. |
| verification | low findings | codex:gpt-6 | 30abf76e → unchanged | backend-verify --skip web; test:migration; post-commit security and commit checks | 0 | API 5375 pass; shared 1303 pass; migration 248 pass, 3 existing skip; all executed gates passed. No frontend or wire contract change. |
| review-CODE-r2 | be | claude:opus high | 30abf76e → unchanged | Read-only closure review of eight initial findings | APPROVED | Initial eight findings closed; four additional low findings identified for immediate remediation. Review cap 2 reached. |
| build | round-2 low findings | codex:gpt-6 | 30abf76e → 650dfec7 | Unsupported transaction-start RED/GREEN; runbook SQL checks; sibling formatting; ledger correction | RED 1, GREEN 0 | Wrapper 16 pass/2 fail → 18 pass; migration 250 pass, 3 existing skip. All four additional findings fixed. L154 extended. |
| verification | round-2 low findings | codex:gpt-6 | 650dfec7 → unchanged | Typecheck; conventions; check:security; lessons check | 0 | Typecheck passes; conventions 0 error, 1 existing R007 warning; security PASS (60 changed files, 0 security scopes); lessons pass. Final source has no independent review; cap extension required. |
| authorization | review cap | user | 962d4ea8 → unchanged | User requested review until approval | approved | Review continuation explicitly authorized beyond the original two-round cap. |
| review-CODE-r3 | be | claude:opus high | 962d4ea8 → unchanged | Fix-only independent review | APPROVED | Four round-2 findings closed; two documentation low findings fixed in e9113035. See round-3 record. |
| review-CODE-r4 | be | claude:opus high | e9113035 → unchanged | Fix-only independent review | APPROVED | Zero high, medium, or low findings. All findings closed. See round-4 record. |
| finish | branch | codex:gpt-6 | e9113035 → records only | Verification evidence and review binding reconciled | PASS | Source and module docs unchanged after approval; finish remains stop before push. Lessons L154. |
| integration | main merge | codex:gpt-6 | c8520192 → c5f9d76d | Merge origin/main 7ccefd1e; resolve lesson ID collision | 0 | Preserve main frontend L152; initially rename branch rollback lesson to L153 (later renumbered L154) and update references. Existing L118 covers collision handling. |
| review | merge resolution | claude:opus high | c5f9d76d → unchanged | Read-only conflict resolution review | APPROVED | Zero findings. See merge-review record. Migration SQL and test logic unchanged. |
| verification | post-merge | codex:gpt-6 | c5f9d76d → unchanged | backend-verify --skip web; test:migration | 0 | API5377 pass; shared1306 pass; migration250 pass,3 existing skip,0 fail. All executed gates pass; no new wire/frontend change. |
| integration | second main merge | codex:gpt-6 | eb1ff71a → 7e0058c9 | Merge main e312c1cf; preserve main L153 and renumber branch rollback lesson to L154 | 0 | Main advanced during first merge. Existing L118 applies; no production or migration SQL changes. |
| review | second main merge | claude:opus high | 7e0058c9 → unchanged | Conflict-only review | REVISE (2 low) | See merge2-review; F1 and F2 are low findings. |
| verification | second main merge | codex:gpt-6 | 7e0058c9 → unchanged | typecheck; reject-stock test; test:migration; check:security; strict parity | 0 | Typecheck passes; incoming reject-stock28 pass; migration250 pass,3 existing skip; security and strict parity pass. |
| review | merge documentation closure | claude:opus high | fc252fe4 → unchanged | Fix-only final review | APPROVED | Zero findings. See merge2-close-r2. Source and migration SQL unchanged after verification. |

UIT: N/A — no user-facing UI change. Postman: N/A — no endpoint or wire contract change.
