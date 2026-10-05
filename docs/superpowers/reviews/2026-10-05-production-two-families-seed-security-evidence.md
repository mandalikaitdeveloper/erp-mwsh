# Production two-family seeder security and verification evidence

Scope: apps/api/prisma/seed.ts, apps/api/prisma/seed-data/extract-production.ts, apps/api/prisma/seed-data/validate-fixtures.ts, seed fixtures and scoped tests
Skill: backend-security-review, backend-code-review, requesting-code-review, receiving-code-review
Findings: No unresolved security or code-review findings in the seed change.
Remediation: Replaced disabled TLS verification with required verify-full; enforced repeatable-read READ ONLY extraction; validated fixture scope and FK closure before writes; preserved supplier codes; replaced synthetic outlet supply links; normalized blank source phones to null.
Re-review: Inspected working-tree changes against 7a03f7f3 after remediation. Source queries are parameterized and SELECT-only within an enforced read-only transaction. No source credentials, source numeric IDs or production user data are written to fixtures. Local reset uses localhost/exact database name guards and explicit prior user authorization.
Status: PASS

## Execution and prerequisites

Mode: FULL EXECUTION, selected by user (1). Executor: Codex inline.
Branch: feature/forecast-percentages. Existing frontend changes preserved.
Spec and plan: 2026-10-05-production-two-families-seed.
Prisma models and shared contracts inspected: no schema/migration/DTO changes.
Route authorization, HTTP input, upload, worker-payload and RBAC changes: N/A;
this is an offline seed/extractor task with no new endpoint or auth change.
Fixture Zod schemas are internal file validation, not duplicate wire contracts.

## Test evidence

- Baseline: existing three seed suites, 12 pass / 0 fail; API typecheck exit 0.
  Sandbox could not connect to local PostgreSQL/Redis; identical command rerun
  through approved host access passed against real .env.test services.
- RED scope: 4 intended failures (old 168 FG / 295 RM / 3051 FG stocks / 27 groups).
- RED mapping: duplicate blank outlet phone; regression reproduced it. GREEN:
  blank phones map to null and shared nonblank outlet numbers are allowed.
- RED integration: actual DB junctions from old round-robin mapping differed
  from all 32 source junctions. Assertions are scoped to selected group names
  because normal seeding intentionally preserves unrelated existing groups.
- GREEN final focused: 24 pass / 0 fail, 1647 assertions across production-fixtures,
  publish-fixtures, forecast-growth.seed, forecast-groups.seed and
  forecast-percentages.seed. Real subprocess seed runs
  check snapshot counts, actual source outlet priorities and repeat-seed values.
- API gate: conventions 0 errors / 0 warnings; 21 architecture tests pass;
  TypeScript exit 0.
- API build: Prisma generate plus fresh TypeScript build exit 0.
- Browser/K6: not needed/requested for this offline backend seed scope.

## Source reconciliation

Successful refreshed extraction: 24 FG, 57 RM, 24 recipes/136 items,
14 suppliers/57 links, 6 warehouses, 29 outlets, 32 supply links,
493 FG stocks, 790 RM stocks, 1034 non-ALL issuances and 24 Growth months.
The earlier audit had 676 RM stocks through September. The successful refresh
contains 114 additional October rows; all selected RM names remain identical.
The scope regression expectation was updated to the verified fresh snapshot.

Two main groups have 9 members each. Six matching paper FG remain ungrouped.
Main Bottle/Vial percentage totals and same-family mirrors pass existing logic
checks. Source fractions are converted once at seed time, including Growth
negatives and explicit zero months.

## Code Review Summary

No unresolved issues found in the final seed change.
Independent read-only code review identified incomplete recovery after publication
failure and an outlet-phone uniqueness check absent from Prisma. Both were fixed.
The schema inspection also removed a per-recipe-material uniqueness check because
FGRecipeItem explicitly permits repeated materials. New RED/GREEN regressions
cover shared phones, repeated materials and real file-publication failure.

Publication prepares the new generation and original backups before replacements.
On failure, attempted replacements restore originals or remove newly created
files; recovery failures retain staging backups and report their location. The
filesystem is not a cross-file atomic transaction, but failed publication now
has recovery instead of deleting its only staged originals.

Normal seeding preserves unrelated data and existing stock/issuance quantities;
exact dataset replacement is provided by the explicitly authorized local reset.

## Final local database verification

Both guarded local databases were backed up, reset and seeded. All 74 migrations
are applied on dev and test. Repeated seeding passed reconciliation of every
fixture row and value using natural keys. The final test database was reset and
seeded again after integration tests, then both targets passed read-only checks:
24 FG, 57 RM, 14 suppliers, 57 supplier links, 24 recipes/136 items,
6 warehouses, 29 outlets, 32 outlet supply links, 493 FG stocks, 790 RM stocks,
1034 FG issuances, 24 Growth months, exactly 2 groups and 18 group members.

Fresh pre-reset backups, inspected with pg_restore --list:
- Dev: /private/tmp/erp-dev-before-seed-1791177438508.dump
- Test: /private/tmp/erp-test-before-seed-1791177438841.dump

Project API and worker processes were suspended during the reset and resumed.
API /health subsequently reported healthy PostgreSQL and Redis. No browser or
legacy forecast-output parity claim is made. Pending frontend changes remain
preserved; this task has not been committed or pushed.
