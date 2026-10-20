# Plan: main baseline gaps

Date: 2026-10-20 · Branch: `bugfix/main-baseline-gaps` (flow §2.0) · Tier: Standard (a `bugfix`
escalated: the frontend fix crosses modules, `bug-fix` §6)
Modules: `forecast` (test), `purchase` and `rbac` (migration tests), `master` and `suppliers`
(schema indexes), frontend features listed in T4 and T5

## Change brief

Fix four defects that the 2026-10-20 flow trial found on `main`. One branch, at the user's
request. No behavior change for users except T5 (the search box follows browser back/forward).

Design note:
- **B1 seed test.** `apps/api/src/test/forecast/settings/forecast-growth.seed.test.ts:14` starts
  `prisma/seed.ts` with `process.env`; `assertSeedTarget` (`apps/api/src/lib/seed-guard.ts`,
  commit 5181c7a9) refuses without `SEED_TARGET_DB`. Fix in the test: pass
  `SEED_TARGET_DB` = the database name of the test `DATABASE_URL` to the child. The guard stays.
- **B4 migration test names.** `purchase-database-contract.test.ts:21`,
  `purchase-index-plans.test.ts:22`, and `rbac-org-structure.migration.test.ts:9` accept only
  `flamboyan_test` / `flamboyan_rbac_test`. Fix: accept any local database whose name matches the
  `_test` rule of `apps/api/src/test/test-environment.ts` (`/_test(?:$|_)/`), keep the CI
  database branch and `assertCurrentTestEnvironment`.
- **B2 raw indexes.** `supplier_materials_one_preferred_per_rm`
  (`prisma/migrations/20260811121000_unique_preferred_supplier_per_rm/migration.sql:11`) and
  `units_name_trgm_idx` (`20260914100000_add_unit_name_indexes/migration.sql:4`) exist only in
  migration SQL, so every `migrate dev` proposes to drop them. Fix: declare both in
  `schema.prisma` (`@@unique([raw_material_id], where: raw("is_preferred = TRUE"), map: …)` and
  `@@index([name(ops: raw("gin_trgm_ops"))], type: Gin, map: …)`). No new migration: the diff
  of the migrations against the schema becomes empty.
- **B3a combined refetch.** Ten hooks return `refetch: Promise.all([list.refetch(),
  detail.refetch()])` although one of the two queries uses `skipToken`; the inactive query goes to
  the error state ("Missing queryFn"). Fix: refetch only the active query.
- **B3b search state.** Twenty-two TableState sites keep `useState(search.search)` and never follow
  the URL on back/forward. Fix: use the repo hook `useDebouncedUrlInput`
  (`apps/web/src/shared/hooks.ts:20`), which eight features already use.

Codebase findings:
- Exists: `useDebouncedUrlInput` (`apps/web/src/shared/hooks.ts:20`) used by
  `features/integration-client/use.integration-client.ts:94` and seven more features.
- Reuse: `assertTestEnvironment` and its `_test` rule (`apps/api/src/test/test-environment.ts:9-31`).
- Affected: no production backend code changes; frontend hooks of the features in T4 and T5.
- Not found: a test for `useDebouncedUrlInput`.

## Tasks

| # | Track | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | be | tests | `apps/api/src/test/forecast/settings/forecast-growth.seed.test.ts` | `bug-fix`, `backend-testing` | T04, T05 | without `SEED_TARGET_DB` exported: `cd apps/api && NODE_ENV=test bun test --serial src/test/forecast/settings/forecast-growth.seed.test.ts` fails first (reproduce), then passes | – |
| T2 | be | tests | `apps/api/src/test/migration/{purchase-database-contract,purchase-index-plans,rbac-org-structure.migration}.test.ts` | `bug-fix`, `backend-testing` | T04, T05 | `bun run --cwd apps/api test:migration` with `.env.test` on a `_test` database not named `flamboyan_test` fails first, then passes; the guard still refuses a non-`_test` name (one assertion) | – |
| T3 | be | migration | `apps/api/prisma/schema.prisma` | `bug-fix`, `backend-database` | D01, D13 | `bunx prisma migrate diff --from-migrations prisma/migrations --to-schema prisma/schema.prisma --shadow-database-url <disposable db> --script` prints two `DROP INDEX` first, then an empty migration; `bunx prisma validate`; `bun run --cwd apps/api gate` | – |
| T4 | fe | api-client | the ten `use.*.ts` hooks of B3a (`forecast/recipe`, `inventory/fg/stock/reject`, `inventory/fg`, `inventory/rm`, `master/charge-category`, `master/unit`, `outlet`, `suppliers/fragrance`, `suppliers`, `warehouse`), `apps/web/src/test/shared/refetch-active-query.test.tsx` | `bug-fix`, `frontend-api-client`, `frontend-testing` | FA06, FD05, FQ01 | a renderHook test per hook: with only the list active, `refetch` leaves the hook without `isError` (fails first); `bun run --cwd apps/web test:logic` | – |
| T5 | fe | route state | the twenty-two TableState sites of B3b (`use.*.ts` and three purchase components), `apps/web/src/test/shared/use-debounced-url-input.test.tsx` | `bug-fix`, `frontend-route`, `frontend-testing` | FD04, FD10 | hook test of `useDebouncedUrlInput` (URL change updates the input; typing commits once after the debounce; no page reset on mount) fails first where it covers a gap, then passes; one representative TableState test (charge-category) for back/forward fails first; `bun run --cwd apps/web gate` | – |
| T6 | docs | docs | this plan's ledger; `docs/reviews/2026-10-20-main-baseline-gaps-security.md` (first written to `docs/superpowers/reviews/`, the path of the old `main` script; moved after the flow branch merged) | `module-documentation` | – | `bun run check:security`; ledger rows filled | T1–T5 |

Notes:
- N1: T5 changes only the input state source, not the query params or the URL shape.
- N2: T3 adds no migration. If the diff is not empty after the two declarations, stop and report.

## Ownership

Inline run: one session writes every path. No parallel tracks.

## Execution Context

- Execution mode: 1 (Full execution), user, 2026-10-20
- Transport: inline
- Orchestrator: none
- Doc author: claude:claude-opus-5-5 (this session)
- Doc reviewer: codex:gpt-6-luna (effort medium)
- Main executor: claude:claude-opus-5-5 (this session)
- Parallel executors: none
- Code reviewer: codex:gpt-6-luna (effort medium)
- Review cap: 5
- Finish: stop before push
- GitHub tracking: no
- Team mode: solo
- Base commit: 1594b5d5
- Environment: `apps/api/.env` → a disposable dev database `flamboyan_baseline`; `.env.test` → `flamboyan_baseline_test`, `REDIS_DB` 7 (created after approval)

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| plan | – | claude:opus (author), codex:gpt-6-luna medium (reviewer) | ad396f81 | PLAN review r1 | APPROVED | `/tmp/baseline/plan-r1.out` |
| approval | – | user | ad396f81 | plan approved; mode 1; trial databases approved | – | – |
| build | T1 | claude:opus | ad396f81 → 75e3f559 | seed test without SEED_TARGET_DB: RED (Seed refused) → GREEN 2 pass | 0 | – |
| build | T2 | claude:opus | → 928ec0d1 | test:migration on flamboyan_baseline_test: RED 3 refused → helper `isLocalTestDatabaseUrl` + unit test (9 pass) | 0 | newly runnable purchase-index-plans exposed drift from d510ebea |
| build | T3 | claude:opus | → 6cc58d29 | `prisma migrate diff --from-config-datasource --to-schema`: two DROP INDEX → empty migration; api gate | 0 | – |
| build | T4, T5 | claude:subagent | → e40a7e03, bd897210 | logic tests RED → GREEN (11 refetch, 3 TableState); 20 of 22 sites converted | 0 | left: use.recipe.ts (tested own sync), po-deletion-audit-page.tsx (button commit) |
| security | fe | claude:opus | → 91d0b8ea | frontend-security-review on the diff; check:security | 0 | `docs/reviews/2026-10-20-main-baseline-gaps-security.md` (moved from `docs/superpowers/reviews/` after merge) |
| review | CODE r1 | codex:gpt-6-luna medium | 91d0b8ea | CODE review (all findings) | REVISE | F1: purchase-index-plans still drifted → fixed in daafea9e (boundary coverageRows, buildPurchaseOrderListWhere, approvals fixture at full volume) |
| review | CODE verify | codex:gpt-6-luna medium | daafea9e | scope-limited verification | APPROVED | – |
| verify | – | claude:opus | daafea9e | check:bun; api gate; shared gate; parity --strict; web gate; test:ui 1085; check:workflow; test:scripts 82; check:security; test:migration 124/0; api test 3744/0 | 0 | – |
