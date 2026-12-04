# L475 — Deploy to a track test database in the main session

Date: 2026-12-04 · Area: tooling · Source: execution · Status: active
Keywords: test:setup, prisma-test-target, track, test-database, migrate deploy, worker, spec, env prefix, phase-B

## Symptom

The phase B worker of T6 ran `bun run --cwd apps/api test:setup` as its spec said. The script answered `refusing: DATABASE_URL must be ...:5432/flamboyan_test`, exit 1. The track test database did not get the migration, and `test:migration` then ran without the new tables.

## Cause

The orchestrator chose `test:setup` to avoid an env prefix, which prompts in a worker. It did not read `apps/api/scripts/prisma-test-target.sh:8`: the script accepts only the database name `flamboyan_test`. Flow §6.4 gives the track form with an inline `DATABASE_URL`.

## Rule

Deploy to a track test database from the main session with an inline DATABASE_URL; test:setup accepts only flamboyan_test.

## Guard

none yet. In this run the main session deployed with `DATABASE_URL=<track test url> bunx prisma migrate deploy` from `apps/api`, then compared the checksum of both databases with the file. Follow-up: add the line to `orchestrator` O4 phase B and to `references/worker-spec.md`.

## Evidence

Plan ledger row `launch` T6 phase B (`ctx_7493f50c3ed2`), report item 2e; `apps/api/scripts/prisma-test-target.sh:8-9`.
