# L065 — While CI cannot run, check the CI-only conditions locally

Date: 2026-11-02 · Area: tooling · Source: incident · Status: active
Keywords: CI, billing, sop-gate, backend-migration, ARCH_ONLY, env, postgres 16, SQLSTATE, drift

## Symptom

The first CI run after the billing block (PR #191) failed on four problems that local gates did not show.
All four came from `main`. The first was `bun.lock` drift (L064). The second was an arch test that imports
a service and needs `DATABASE_URL`. The third was migration tests stale since 18e150a7 or strict about the
local port. The fourth was an SQLSTATE check: `23001` on PostgreSQL 18, `23503` on 16.

## Cause

From 2026-10-11 to 2026-11-02 no CI job started. The local runs have `.env` and `.env.test`, Postgres 18,
and port 5432. CI has no env file, Postgres 16, and the database on port 55439.

## Rule

While CI cannot run, also run the arch gate without env files and the migration suite before a PR.

## Guard

- Arch gate as CI runs it: move `apps/api/.env` and `.env.test` aside, then
  `env -u DATABASE_URL -u PASETO_LOCAL_KEY NODE_ENV=test ARCH_ONLY=1 bun test src/test/arch/`.
- `bun run --cwd apps/api test:migration`; a SQLSTATE check names every supported PostgreSQL version.
- Migration tests accept the CI database through `isMigrationTestDatabaseUrl` (`src/test/test-environment.ts`).

## Evidence

PR #191, head 64ef7b3a: jobs `sop-gate` and `backend-migration` failed; fixed in the next commit.
