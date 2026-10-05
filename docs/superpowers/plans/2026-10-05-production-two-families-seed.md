# Production Two-Families Seeder Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `executing-plans` to implement this plan inline, task-by-task. Steps use checkbox syntax for tracking.

**Goal:** Refresh production-derived seed fixtures for FG codes ending exactly in `-GOR` or `-HOL`, then reset and seed both authorized local databases.

**Architecture:** Adapt the existing manual legacy extractor, validate and stage its complete output, then seed committed offline fixtures. Use existing Prisma models and grouping rules; replace synthetic outlet/warehouse links with source links. Production extraction is read-only; reset and seed use independently verified local connections.

**Tech Stack:** Bun, TypeScript, pg, Prisma 7, local PostgreSQL, Bun integration tests.

## Execution Context

- Execution mode: `FULL EXECUTION` (user selected 1)
- Executor: `Codex, inline in the current workspace`
- Active branch: `feature/forecast-percentages`
- Base for this task: `7a03f7f3`
- Approved spec: `docs/superpowers/specs/2026-10-05-production-two-families-seed-design.md` (user: “lanjutkan”)
- Shared contract: existing contract at `7a03f7f3`; no shared DTO changes required.
- Work location: current user workspace; preserve all pending forecast frontend edits.
- Task owner: executing Codex agent, sequential inline execution.

## Global Constraints

- User authorized reset of **both dev and test**, and selected **code suffix** scope.
- Only undeleted FG matching `/-(GOR|HOL)$/` enter fixtures, across all categories.
- Refreshed source selection (October RM snapshots appeared after initial audit): 24 FG, 57 RM, 24 recipes/136 items, 14 suppliers/57 links,
  493 FG stocks, 790 latest RM monthly stocks, 1034 non-ALL FG issuances,
  6 warehouses, 29 outlets, 32 outlet/warehouse links and 24 Growth months.
- Keep source names; six paper FG remain ungrouped. Exactly two named forecast
  groups have nine members each. Do not broaden name normalization.
- Production TLS must verify its certificate; every source query executes inside
  `BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY`.
- Never commit credentials, source IDs, backups or the raw operational snapshot.
- Do not import source users or unrelated purchase/financial transactions.
- Reset commands require localhost and exact database name guards; production URL
  is never passed to local Prisma commands.
- Keep existing role/account bootstrap. No RBAC/auth, endpoints, frontend,
  schema/migrations or wire contracts change.
- Follow `docs/conventions/testing-policy.md`: RED/GREEN for backend logic.
- No auto-push, PR or merge. Any commit includes only the relevant seed unit,
  leaving existing frontend changes untouched.

## File Map

- Modify `apps/api/prisma/seed-data/extract-production.ts`: selection, read-only
  connection, related extraction, staged/validated output and Growth/link export.
- Create `apps/api/prisma/seed-data/publish-fixtures.ts`: staged publication with
  originals and rollback on failure.
- Create `apps/api/src/test/forecast/settings/publish-fixtures.test.ts`: real file
  publication and injected I/O failure regression.
- Create `apps/api/prisma/seed-data/validate-fixtures.ts`: offline dataset closure,
  suffix and unique-key validation, reusable before publication and seed.
- Replace existing JSON fixtures in `apps/api/prisma/seed-data/`: `fg.json`,
  `rm.json`, `suppliers.json`, `supplier-materials.json`, `fg-recipes.json`,
  `warehouses.json`, `outlets.json`, `fg-stocks.json`, `rm-stocks.json`,
  `fg-issuances.json`, `forecast-growth.json`.
- Create `apps/api/prisma/seed-data/outlet-warehouses.json`: source junctions using
  outlet code, warehouse slug and priority; no numeric source IDs.
- Modify `apps/api/prisma/seed.ts`: early fixture validation and real junctions.
- Create `apps/api/src/test/forecast/settings/production-fixtures.test.ts`:
  offline scope, closure, duplicate/missing-reference and normalization tests.
- Modify `apps/api/src/test/forecast/settings/forecast-percentages.seed.test.ts`:
  replace old out-of-scope atomizer assertion and assert exact two-group plans.
- Modify `apps/api/src/test/forecast/settings/forecast-growth.seed.test.ts`:
  extend existing real seeder subprocess coverage to dataset counts, junctions
  and repeat-seed invariants.
- Modify `apps/api/prisma/seed-data/README.md`: source scope, conversions,
  deduplication, reproduction, counts and reset distinction.
- Create `docs/superpowers/reviews/2026-10-05-production-two-families-seed-evidence.md`:
  baseline, RED/GREEN, reviews, gates and final local verification evidence.

### TASK 1: Baseline and prerequisite evidence

**REQUIRED SKILL:** `backend-database`, `backend-testing`, `verification-before-completion`

**Verification:** From `apps/api`, run `bun run typecheck` and
`NODE_ENV=test bun test --serial src/test/forecast/settings/forecast-percentages.seed.test.ts src/test/forecast/settings/forecast-groups.seed.test.ts src/test/forecast/settings/forecast-growth.seed.test.ts --timeout 60000`.
Expected: exit 0 for both, with baseline test counts recorded.

- [x] Read relevant skill files and the full approved spec/plan.
- [x] Inspect existing models for fixture fields and unique keys, recording why
      migrations and shared DTO edits are unnecessary.
- [x] Verify branch/status; preserve pending frontend edits.
- [x] Run baseline commands with real guarded test DB/Redis configuration.
      If baseline fails, investigate before implementation.
- [x] Verify both existing backup files with `pg_restore --list`; refresh backups
      immediately before reset if local state has changed.

### TASK 2: RED — exact scope and complete dataset regressions

**REQUIRED SKILL:** `backend-testing`, `backend-type-safety`, `test-driven-development`

**Verification:** From `apps/api`, run
`NODE_ENV=test bun test --serial src/test/forecast/settings/production-fixtures.test.ts src/test/forecast/settings/forecast-percentages.seed.test.ts --timeout 60000`.
Expected RED: old fixture contains unrelated suffixes and extra groups.

- [x] Add fixture regression tests with the concrete source expectations:

```ts
expect(fgFixture).toHaveLength(24);
expect(fgFixture.every((fg) => /-(GOR|HOL)$/.test(fg.code))).toBe(true);
expect(new Set(fgFixture.map((fg) => fg.code)).size).toBe(24);
expect(recipeFixture).toHaveLength(24);
expect(recipeFixture.reduce((sum, recipe) => sum + recipe.items.length, 0)).toBe(136);
expect(rmFixture).toHaveLength(57);
```

- [x] Assert every recipe FG, recipe RM, supplier/material pair, stock FK,
      issuance FG/channel and outlet/warehouse junction resolves to its fixture.
      Assert no duplicate target composite keys and no non-finite numbers.
- [x] Assert group plan names are exactly `GORGEOUS TUBEROSE` and `HOLY SWEET`,
      nine members each, with MAIN_BOTTLE/VIAL EDAR each totaling 100 and correct
      same-family Vial mirror source.
- [x] Update the existing atomizer fixture assertion to
      `expect(roleOf("A10M-GOR")).toBe("ATOMIZER")`.
- [x] Run tests and record intended failures before changing fixtures/logic.

### TASK 3: GREEN — source extraction and fixture validation

**REQUIRED SKILL:** `backend-type-safety`, `backend-testing`, `test-driven-development`

**Verification:** Repeat TASK 2 tests; run `bun run typecheck` from `apps/api`.
Expected GREEN: suffix/closure/group invariants and validator error tests pass.

- [x] Replace category-ID selection with exact suffix selection:

```sql
WHERE p.deleted_at IS NULL AND p.code ~ '-(GOR|HOL)$'
```

- [x] Select product IDs internally alongside source metadata. Use
      `p.id = ANY($1::int[])` with the selected IDs for recipes, inventories and
      issuances; use active recipes to collect referenced undeleted RM.
- [x] Connect with `new Client({ connectionString: url })`, preserving the supplied
      `sslmode=verify-full`. Start a read-only repeatable-read transaction before
      source queries and roll back on failure; always close the connection.
- [x] Preserve supplier codes through the existing fixture name-to-code mapping.
      Reject duplicate supplier names/codes that make this mapping ambiguous.
      Generate new supplier codes from source identity only for genuinely new
      suppliers, checking they cannot collide with retained codes.
- [x] Export undeleted warehouses/outlets and actual source junctions. Map
      junction IDs to `{ outlet_code, warehouse_slug, priority }`; preserve
      production priority and reject missing referenced masters.
- [x] Export Growth ordered by year/month; retain source fractions. Keep monthly
      RM deduplication ordered by snapshot date then source ID and exclude ALL
      issuance overlap. Preserve existing stock qty_before derivation.
- [x] Implement typed offline fixture validation. Validate suffixes, nonempty
      selection, unique natural/composite keys, enum compatibility, all FK
      closures, all selected FG recipes and finite numeric values. Throw before
      seed writes or publishing staged fixture data.
- [x] Test validator with a missing recipe RM, duplicate FG code, duplicate
      month/key, bad suffix and non-finite quantity; each must fail with a useful
      named fixture/key error.
- [x] Stage complete extraction outside fixture directory, validate all files,
      then publish the validated set. Never write partial query results directly
      into committed files.
- [x] Extract from production using the externally supplied credential without
      logging it. If production counts changed since audit, validate and explain
      the new snapshot; do not silently force old counts.
- [x] Refresh JSON fixtures and run GREEN checks. Validate files contain no
      source IDs or credentials.

### TASK 4: Seed real outlet relationships and integration idempotency

**REQUIRED SKILL:** `backend-testing`, `backend-type-safety`, `test-driven-development`

**Verification:** From `apps/api`, run
`NODE_ENV=test bun test --serial src/test/forecast/settings/forecast-growth.seed.test.ts src/test/forecast/settings/forecast-groups.seed.test.ts src/test/forecast/settings/forecast-percentages.seed.test.ts src/test/forecast/settings/production-fixtures.test.ts --timeout 60000`.
Expected: real seed creates complete fixture dataset and repeat seed preserves
counts, quantities, Growth and exact junction priorities.

- [x] Extend existing seeder subprocess integration test to assert seeded fixture
      counts and actual outlet/warehouse junction pairs; run RED against the old
      synthetic round-robin junction behavior.
- [x] Import the outlet-warehouse fixture and validate all fixtures before the
      first Prisma mutation in seed.ts.
- [x] Replace round-robin junction generation with exact fixture pairs resolved
      through seeded outlet codes and warehouse slugs, then upsert priorities:

```ts
await prisma.outletWarehouse.upsert({
    where: { outlet_id_warehouse_id: { outlet_id, warehouse_id } },
    update: { priority: link.priority },
    create: { outlet_id, warehouse_id, priority: link.priority },
});
```

- [x] Fail on missing validated relation targets rather than silently skipping.
      Leave unrelated application seeding behavior outside this scoped task.
- [x] Seed twice in integration coverage; compare scoped counts, recipe items,
      stock/issuance values, Growth and junction priorities. Avoid asserting
      unrelated preexisting test records are deleted by normal seed.
- [x] Run GREEN checks and record fresh output.

### TASK 5: Reviews, documentation and fresh quality gates

**REQUIRED SKILL:** `backend-security-review`, `backend-code-review`, `verification-before-completion`

**Verification:** From `apps/api`, run `bun run gate` and `bun run build`;
from repo root run `git diff --check`. Expected: all exit 0.
Repeat focused tests from TASK 4 after final logic edits.

- [x] Update fixture README with scope, exact counts, original outlet links,
      stock deduplication, source percentage conversion and offline reproduction.
- [x] Review read-only transaction/TLS handling, absence of source credentials,
      exact dataset closure, local reset guards, unique keys and backup evidence.
- [x] Record findings, remediation and re-review in the evidence report. Add
      security evidence required by the current repository scanner if applicable.
- [x] Run fresh gates/build and focused tests; distinguish unavailable checks
      from passed checks. Do not run browser checks for this backend seed task.
- [x] Verify pending forecast frontend changes remain preserved.

### TASK 6: Authorized local reset, seed and final reconciliation

**REQUIRED SKILL:** `backend-database`, `verification-before-completion`

**Verification:** Successful migrate/reset/seed on both guarded local targets,
then SQL reconciliation of exact natural keys, counts, values and FKs against
validated fixtures. Repeat seeding and reconciliation with identical results.

- [x] Use `/private/tmp/erp-local-db-sync.ts` to obtain fresh backups on both
      guarded localhost database targets immediately before reset. Inspect dumps.
- [x] Check for running API/worker processes that could write during reset and
      manage only project-owned processes as needed; record the action.
- [x] Reset dev, then test, sequentially with their own verified connections:

```sh
bun /private/tmp/erp-local-db-sync.ts dev migrate reset --force
bun /private/tmp/erp-local-db-sync.ts test migrate reset --force
bun /private/tmp/erp-local-db-sync.ts dev db seed
bun /private/tmp/erp-local-db-sync.ts test db seed
```

- [x] Verify migration status for each target using the same guarded helper.
- [x] Reconcile exactly 24 FG codes, 57 RM, 24 recipes/136 items, two groups with
      nine members, supplier links, stock quantities, issuance quantities,
      outlet priorities and all 24 converted Growth values. Verify no excluded
      FG or extra forecast groups remain.
- [x] Repeat `db seed` for dev and test, then rerun reconciliation to prove
      idempotency. Run no modifying test after final test-database reseed.
- [x] Record final backup paths, count/value evidence and any limitations.
      Report completed scope without claiming legacy forecast output parity.

## Plan Self-Review

Every spec requirement maps to a task: selection/extraction/validation (2–3),
source junctions/idempotency (4), tests/docs/security/gates (1–5), reset/backups
and final exact reconciliation (6). No Prisma or shared-contract change is
required; their inspection gate precedes implementation. No frontend task or
parallel ownership is introduced. Execution mode and executor are recorded above; all six tasks are complete.


## Review Remediation

- Publication helper now prepares all files and retains originals before any
  replacement; an injected failure restores the previous generation and removes
  new files. Recovery failures preserve remaining backups for manual recovery.
- Removed outlet-phone and per-recipe-RM uniqueness checks absent from Prisma.
  Kept phone blank-to-null normalization and target natural/composite key checks.
- Added two real-filesystem publication tests and one validator schema-compatibility
  test, with observed RED followed by GREEN. These changes implement the existing
  data-integrity requirement rather than broadening the dataset scope.

## Completion Evidence

Final focused suites: 24 pass, 0 fail, 1647 assertions. Fresh API gate and build
passed after review remediation. Dev and test each have all 74 migrations and
passed full read-only fixture reconciliation after reset and repeat seeding.
See the production-two-families-seed security evidence report for backups,
exact counts, process recovery and verification limits. No commit or push made.
