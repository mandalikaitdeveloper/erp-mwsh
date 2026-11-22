# L218 — Check the host of a copied DATABASE_URL

Date: 2026-11-21 · Area: database · Source: execution · Status: active
Keywords: DATABASE_URL, remote, db.prisma.io, host, worktree, migrate deploy, env, track database

## Symptom

In the `-be` track worktree, `env DATABASE_URL=<.env url> bunx prisma migrate deploy` printed "All migrations have been successfully applied." The local `flamboyan_whscope_be` had no `_prisma_migrations` table. The schema was in a new database `flamboyan_whscope_be` on `db.prisma.io`.

## Cause

The setup script copied `apps/api/.env` from the main checkout and replaced only the database name of `DATABASE_URL`. The orchestrator assumed that the host was local. The main checkout points at a remote Prisma Postgres host.

## Rule

Before you reuse a copied DATABASE_URL, read its host; build a track URL from a local URL only.

## Guard

None yet. Candidate line at the next fold: print the host of the new `DATABASE_URL` before the first migrate. Owners: `orchestrator` O5 step 2 and `start-feature` "Worktree setup" step 2. L023 holds the general rule.

## Evidence

Plan `docs/plans/2026-11-20-warehouse-access-scope.md`, ledger row `incident`. Read-only check on the remote database: `current_database()` = `flamboyan_whscope_be`, 132 migrations applied in the last 30 minutes, 0 rows in `warehouses`. Fix: the `.env` URL was rebuilt from the local `.env.test` URL.
