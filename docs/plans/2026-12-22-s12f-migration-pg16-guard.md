# Plan: S12f migration guard for PostgreSQL before 18

Date: 2026-12-22 · Branch: `bugfix/s12f-migration-pg16-guard` (flow §2.0) · Tier: Bug · Job: bugfix
Modules: [item](../modules/item/README.md)

## Brief

- Goal: `staging` CI fails in `backend-integration` and `backend-migration`: migration `20261221150100_item_s12f_english_names` stops on `postgres:16`.
- Expected result: the migration runs on PostgreSQL 16 and 18. On 18 the catalog result is the same as before.
- Non-goals: no schema change, no new migration, no CI image change (production runs PostgreSQL 18, user 2026-12-22).

## Design

- Symptom: `test:setup` exits 1 with `P3018`, `42704`: `constraint "stock_opnames_pj_account_id_not_null" for table "stock_opnames" does not exist` (`staging` runs 50985176441, 51013191395; CI image `postgres:16`, `.github/workflows/sop-gate.yml:250`, `:327`).
- Root cause: `apps/api/prisma/migrations/20261221150100_item_s12f_english_names/migration.sql:12` renames the named NOT NULL constraint without a guard. Only PostgreSQL 18 creates that name; local verify ran on 18.4.
- Fix: wrap line 12 in `DO $$ IF EXISTS (pg_constraint ...)`, the pattern of `20261221100200_qc_delivery_note_names/migration.sql:21-37`.
- Failing test (T1): `item-s12f.migration.test.ts` → "AB9: the rename SQL runs when stock_opnames has no stock_opnames_pj_account_id_not_null constraint (PostgreSQL before 18)". The scratch column names its NOT NULL constraint otherwise. Before the fix: the CI error text.
- Sibling cases: AC66, AB9, and the RENAME-only test expect the PostgreSQL 18 constraint or split the SQL at `;`. They become version-aware, so `backend-migration` passes on 16.
- Edit of a merged migration (D01 "never edit an applied migration"): the user chose it on 2026-12-22. `prisma migrate status` and `migrate deploy` ignore the changed checksum (probe on a database with the old file: "up to date", "No pending migrations"). `prisma migrate dev` on a developer database with the old file reports a modified migration.
- Tier: the fix edits a migration file, a Standard trigger (bug-fix §6). The user kept the Bug tier at the Plan stop (2026-12-22): no schema change, no new migration.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | be | BE | migration | `apps/api/prisma/migrations/20261221150100_item_s12f_english_names/migration.sql`, `apps/api/src/test/migration/item-s12f.migration.test.ts` | `backend-database`, `backend-testing` | `NODE_ENV=test bun test --serial ./src/test/migration/item-s12f.migration.test.ts` (new case fails first with 42704), then `bun run --cwd apps/api test:migration` and the API typecheck | – |
| T2 | be | BE | self-review | – | `backend-security-review` | ledger row `self-review BE`; security evidence file not needed (no production source under `apps/api/src/`) | T1 |
| T3 | qa | QA | hand-off | – | none (hand-off) | `branch-finish`; PR CI `backend-integration` and `backend-migration` green on `postgres:16` | T2 |

## Execution Context

- Plan approved: user, 2026-12-22 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline
- Main executor: claude:sonnet (subagent of this session, worktree `../ERP-FLAMBOYAN-pg16-migration-guard`)
- Code reviewer: codex:gpt-6-luna medium
- Review cap: 5
- Finish: push by SHA + PR to `staging` marked ready + one `ci-ok` check; the user merges
- Team mode: team
- Positions: SA=n/a; ARC=Mikael Aditya N; BE=Mikael Aditya N; FE=n/a; QA=Mikael Aditya N
- Environment: own test database `flamboyan_pg16guard_test` (the shared `flamboyan_test` is at 186 of 234 migrations; not touched)

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| reproduce | T1 | claude:opus-5-5 | 92821e287 (scratch) | `bun test --serial ./src/test/migration/item-s12f.migration.test.ts` | 1 | 14 pass, 1 fail: `constraint "stock_opnames_pj_account_id_not_null" ... does not exist` |
| probe fix | T1 | claude:opus-5-5 | 92821e287 (scratch) | same | 0 | 15 pass after guard and version-aware tests |
| probe checksum | T1 | claude:opus-5-5 | 92821e287 (scratch) | `prisma migrate status`, `migrate deploy` on a database with the old file | 0 | "Database schema is up to date!", "No pending migrations to apply." |

## Record

QA report: n/a — Bug tier, no endpoint, screen, or form change (`docs/qa/README.md`)

Lessons: PENDING
