# L639 — A PostgreSQL 18 NOT NULL constraint name needs a guard

Date: 2026-12-22 · Area: database · Source: verify · Status: active
Keywords: PostgreSQL 18, postgres 16, NOT NULL, not_null, RENAME CONSTRAINT, P3018, 42704, migration, CI

## Symptom

`staging` CI `backend-integration` and `backend-migration` failed after #1048: `P3018`, `42704`, `constraint "stock_opnames_pj_account_id_not_null" for table "stock_opnames" does not exist` in migration `20261221150100_item_s12f_english_names`. The local verify of #1048 had passed.

## Cause

The migration renamed the named NOT NULL constraint without a guard. Only PostgreSQL 18 creates `<table>_<column>_not_null` rows in `pg_constraint`. The local server is 18.4; CI runs `postgres:16` (`.github/workflows/sop-gate.yml:250`, `:327`), and CI did not run on the PR (billing).

## Rule

Guard every SQL statement on a named NOT NULL constraint with IF EXISTS; CI runs postgres:16, which has none.

## Guard

The S12f migration test has a case without the generated name ("AB9: the rename SQL runs when stock_opnames has no stock_opnames_pj_account_id_not_null constraint (PostgreSQL before 18)"). The pattern to copy is the `DO $$ IF EXISTS (pg_constraint ...)` block of `20261221100200_qc_delivery_note_names`. No machine check.

## Evidence

Plan `docs/plans/2026-12-22-s12f-migration-pg16-guard.md` (ledger RED, GREEN), commit 4a6019dd1, review `docs/reviews/2026-12-22-s12f-migration-pg16-guard-code-branch-r1.md`.
