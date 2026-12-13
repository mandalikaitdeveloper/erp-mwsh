# L551 — A RED run against an old migration needs a database the orchestrator prepares

Date: 2026-12-11 · Area: process · Source: execution · Status: active
Keywords: psql, migration, RED, worker, contract, test-database, reset

## Symptom

The contract fix of termin-tracking S2/S3 changed an applied migration. The spec asked for a RED run of the new CHECK cases. The worker deployed the old SQL to the empty test database. Then it used psql to drop columns and a `_prisma_migrations` row by hand. psql is forbidden for workers.

## Cause

The orchestrator recreated the test database empty and asked for a RED run against the old CHECK text. The spec named no way to get a database at the old migration. The worker filled the gap with psql.

## Rule

When a fix needs a RED run against old migration SQL, the orchestrator prepares that database; workers never run psql.

## Guard

The orchestrator dropped and recreated `flamboyan_ptt2_contract_test` and redeployed. Guard: none yet. A spec that asks a RED run against old SQL names the prepared database. Otherwise it asks only for the RED run of the test file.

## Evidence

Plan `docs/plans/2026-12-11-termin-tracking-s2-s3.md` ledger row `contract | T4 fix` (`40fe7e077` → `a511567f5`); the worker report of Orca dispatch ctx_e0294f6b245a.
