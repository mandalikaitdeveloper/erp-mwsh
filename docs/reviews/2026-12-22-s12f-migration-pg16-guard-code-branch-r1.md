# CODE review r1 — S12f migration guard for PostgreSQL before 18

- Stage: CODE (Bug tier), round 1
- Reviewed commit: 9504f962b6ee9947cc5edcc6d97f8fb1bb798f66
- Reviewer: codex:gpt-6-luna, effort medium, `codex exec -s read-only`
- Plan: `docs/plans/2026-12-22-s12f-migration-pg16-guard.md`
- Verdict: REVISE

## Findings and dispositions

### F1 (medium, T05) — `apps/api/src/test/migration/item-s12f.migration.test.ts:256`

Claim: PostgreSQL 18 creates `stock_opnames_pj_account_id_not_null` even when the column names its NOT NULL constraint `pre18_pj_required`, so the test does not cover the absent-row path.

Disposition: **rejected** with evidence.

1. Probe on the local server (PostgreSQL 18.4), in a rolled-back transaction:
   `CREATE TEMP TABLE probe_t (c TEXT CONSTRAINT custom_name NOT NULL); SELECT conname FROM pg_constraint WHERE conrelid = 'probe_t'::regclass;`
   returns one row, `custom_name`. No generated `probe_t_c_not_null` row exists.
2. The RED run of the new test, before the guard, failed at `item-s12f.migration.test.ts:280` with
   `constraint "stock_opnames_pj_account_id_not_null" for table "stock_opnames" does not exist` (plan ledger row RED).
   An unguarded rename fails only when the row is absent.
3. After the guard, the assertion at `item-s12f.migration.test.ts:286-289` lists the account constraints of the scratch table:
   `pre18_pj_required` and `stock_opnames_pic_account_id_fkey`. A generated `_not_null` row would show in that list.
   `pre18_pj_required` in the list also shows that the column keeps its NOT NULL constraint.

## Candidate lessons

- none: the finding was a wrong assumption of the reviewer, refuted by a probe.
