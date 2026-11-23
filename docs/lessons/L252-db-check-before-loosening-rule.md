# L252 — A loosened validation rule hit an older database CHECK

Date: 2026-11-23 · Area: database · Source: execution · Status: active
Keywords: check, constraint, migration, validator, loosen, reason, 23514, discovery

## Symptom

The be worker of `qc-count-decision-ux` stopped at T7: a count with `matches_sj = false`, an actual quantity equal to the reference, and no reason failed with Postgres 23514 on `qc_counts_reason_check`. The approved plan said "no Prisma change".

## Cause

Discovery moved the "reason required" rule from the shared validator to the service and read only the TypeScript code. The same rule also lived in a CHECK of the 2026-10-19 QC migration, and no step searched the migrations.

## Rule

Before a design loosens or moves a validation rule, grep the migrations for CHECK constraints on its columns.

## Guard

The migration test `apps/api/src/test/migration/qc-counts-reason-check.migration.test.ts` pins the new CHECK by name. No skill line yet: add this rule to `feature-design` step 1, next to the L137 line (follow-up, docs job).

## Evidence

Worker report of dispatch `ctx_adf41fc7e0e6`; plan note N6 in `docs/plans/2026-11-23-qc-count-decision-ux.md`; migration `20261123100000_qc_counts_reason_check_relax`.
