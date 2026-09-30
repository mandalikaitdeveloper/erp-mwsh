# Recipe multi-RM lines security and verification evidence

Scope: apps/api, apps/web, packages/shared; recipe multi-RM and FG Others BOM, baseline 772b845, whole-branch base be3c821.
Findings: No unresolved security findings. Independent backend-security-review and frontend-security-review inspected actual source and working diffs.
Remediation: None required for security. Code/spec review corrected test-only pg overload narrowing, possibly undefined array indexing, and restored the pre-existing size-2 BOM expectation.
Re-review: Independent spec-compliance and whole-branch code-quality reviews passed after corrections. Coordinator verified the migrated indexes and duplicate storage with real database tests.
Status: PASS

## Security inspection

- Recipe list/detail retain forecast:recipe:read; material lookup, PUT and DELETE retain forecast:recipe:write. Route inputs remain validated with the canonical shared schemas.
- FG FOR UPDATE and RM FOR SHARE locks, parameterized Prisma.sql/Prisma.join, transaction scope, replacement writes, and in-transaction saved response are unchanged. Duplicate rows resolve through the existing material-ID map; RM Others remains ineligible.
- Quantity storage bounds, minimum one row, descriptions, response projections and activity logging remain intact. No additional sensitive response fields or permissions.
- BOM retains ACTIVE/non-deleted FG filtering and per-row multipliers. FG Others inclusion is the approved business change.
- Frontend retains route guard, write controls, shared DTOs, recipe-scoped lookup, field-array keys, labels and indexed API errors. No new credential storage, redirects, HTML rendering, environment secrets or auth retry paths.
- Upload/import/export/queue/sheet checks: N/A; these paths were not changed.

## Execution and verification

Owner: Codex coordinator, with isolated file ownership for BOM and frontend implementers and independent spec/security/quality reviewers. Mode: FULL EXECUTION, user selected 1. Current checkout: bugfix/recipe-rm-picker; no push/PR.

Database: localhost:5432, flamboyan_test, schema public; Redis test DB 2. Effective test environment and live database identity verified before migration/tests. Sandbox refused local service connections; identical scoped tests passed through approved host execution. No dev/production migration.

- Database commit 5fd54a6: Prisma validate, migrate deploy, generate and migrate status exited 0. Applied 20260930000000_allow_duplicate_fg_recipe_items. Duplicate storage regression first failed P2002, then passed for both FG classifications.
- Shared handoff 8b9648a: duplicate and identical-row acceptance tests first failed, then 13 focused tests and shared typecheck passed. Consumers began only after this commit.
- Ordering regression captures real pg SQL with a call-through spy restored in finally. It failed on missing ORDER BY before the include change and passed afterward. No Prisma/database mocking.
- BOM regression: ordinary FG 1060 passed before predicate change; FG Others failed (undefined instead of 1060), then all 7 BOM tests passed. Existing size-2 multiplier test still expects 400.
- Frontend exclusion wiring regression failed before removing the prop and passed afterward. Repeated-row submission preserves 1/true, 1/false, 5/false. The mock verifies prop wiring, not visible picker options.
- Final recipe service/routes/BOM run: 48 passed, 0 failed, including pg_indexes checks, distinct duplicate item IDs, PUT/detail/list ordering, replacement, permissions, RM Others rejection, and quantity bounds; exit 0.
- Shared complete suite: 321 passed; exit 0. Frontend logic: 727 passed; UI: 665 passed; web check passed; all exit 0.
- API initial gate found two new test type errors; corrected and fresh API typecheck passed. Final gate/build/security results are recorded in the plan.
- Broad bun run test:migration: exit 1, 12 passed, 2 failed during environment validation. Purchase migration/index tests require their distinct 127.0.0.1:55439/purchase_hardening_test database. No guard changes or substitution attempted. This is an unavailable unrelated suite, not a recipe migration pass.
- E2E/browser: SKIPPED by explicit user instruction. No browser or visual acceptance claim. K6/TestSprite: skipped, not requested.

## Release limits

Deploy the migration before API consumers. Recreating uniqueness after duplicates exist requires a domain-approved cleanup policy. Forecast RM values for eligible RM used by FG Others intentionally change. Local verification does not establish CI, merge or deployment readiness.


## Full-module review follow-up — 2026-09-30

User authorized fixing three frontend findings and explicitly retained the E2E skip.

- Editor detail now refetches on every mount, even with fresh cached data. Loading/refetch errors block save/add, and submission checks readiness. This prevents submitting the previous cached snapshot while reopening; it does not introduce optimistic concurrency control for edits made after the fetch.
- Recipe save/delete invalidate the Forecast RM query family as well as recipe queries, because RM history/averages depend on current BOM rows.
- Delete errors now reach errorAtom, including a fallback message.
- RED: six new regression cases failed against the previous implementation (fresh cache, save/delete invalidation, deletion error, cached refresh loading/error).
- GREEN: all 39 scoped Recipes tests passed. Frontend gate passed: conventions 0 errors/0 warnings, architecture 9 tests, typecheck, logic 731 tests. UI suite 667 tests, web build and security-quality check exited 0.
- Independent frontend re-review found no new correctness regressions. No backend/schema/auth changes were required.
- E2E/browser: SKIPPED by explicit user instruction; no visual acceptance claim. No push or deployment.


## Local CI reproduction — 2026-09-30

Executed the five workflow job checks locally with installed dependencies and Bun 1.3.14. Runner provisioning/cache/install steps were reused rather than recreated. Local PostgreSQL is Homebrew 18.4; GitHub Actions specifies PostgreSQL 16, so this is local evidence rather than an identical runner image.

- SOP gate: workflow consistency passed; root tooling 74 tests passed; root tooling typecheck passed; strict BE/FE parity passed; forced monorepo gate exited 0 (no cached gate results): shared 321 tests, frontend logic 731 tests, backend/frontend conventions, architecture and typechecks passed.
- Security quality: passed against the full PR range be3c821..0022ea9. The later correction changes only a test and this evidence document.
- Frontend UI: 667 passed, exit 0.
- Backend integration: test migration setup passed on verified flamboyan_test with Redis DB 2. Initial complete suite: 2298 passed, 1 failed because an older RM route test expected FG Others exclusion. Updated that route regression to assert HTTP 200 and BOM history 420/422/424 under the approved inclusion contract. Fresh complete suite: 2299 passed, 0 failed, exit 0.
- Backend migration: initialized a dedicated temporary PostgreSQL instance on 127.0.0.1:55439 as purchase_test, created purchase_hardening_test, and applied all 70 migrations. Suite: 79 passed, 3 pre-existing test.skip cases, 0 failed, exit 0. The previously unavailable Purchase migration suite is now verified locally.
- E2E/browser: SKIPPED by explicit user instruction. No E2E was invoked.

Local logs are in /tmp/erp-ci-local-*.log. Only the obsolete route-test expectation and verification evidence changed; production code did not change during CI reproduction.
