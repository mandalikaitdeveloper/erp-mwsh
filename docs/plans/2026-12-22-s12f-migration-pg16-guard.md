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
| RED | T1 | claude:sonnet | 6c26df45b → (uncommitted) | `NODE_ENV=test bun test --serial ./src/test/migration/item-s12f.migration.test.ts` | 1 | 14 pass, 1 fail: AB9 pre-18 case, `constraint "stock_opnames_pj_account_id_not_null" ... does not exist` |
| GREEN | T1 | claude:sonnet | 6c26df45b → 4a6019dd1 | same | 0 | 15 pass, 0 fail |
| test:migration | T1 | claude:sonnet | 4a6019dd1 | `bun run --cwd apps/api test:migration` | 0 | 1249 pass, 0 fail, 99 files |
| typecheck | T1 | claude:opus-5-5 | 4a6019dd1 | `NODE_OPTIONS=--max-old-space-size=8192 bunx turbo run typecheck --filter=@erp/api` | 0 | exit captured by the coordinator (the executor's capture was empty) |
| security | T2 | claude:opus-5-5 | 4a6019dd1 | `backend-security-review` checklist on the diff | – | no finding; see `
| review r1 | T2 | codex:gpt-6-luna medium | 9504f962b | `codex exec -s read-only` | 0 | REVISE, F1 rejected with a probe: `docs/reviews/2026-12-22-s12f-migration-pg16-guard-code-branch-r1.md`; no lesson (reviewer assumption) |
| review r2 | T2 | codex:gpt-6-luna medium | d0f32d695 | `codex exec -s read-only` | 0 | APPROVED: `docs/reviews/2026-12-22-s12f-migration-pg16-guard-code-branch-r2.md` |
| verify | T3 | claude:opus-5-5 | d0f32d695 | `bun .agents/skills/backend-verify/scripts/backend-verify.ts` | 1 | step migrate failed: the shared development database `flamboyan` is 22 migrations behind `staging` (environment, not this change; not touched); L639 for the incident |
| verify | T3 | claude:opus-5-5 | d0f32d695 | same with `--skip migrate`; `prisma migrate status` on `flamboyan_pg16guard_test` | 0 | bun, prisma, conventions, arch, typecheck, shared (3227 pass), test (12960 pass, 0 fail), parity, web, security (`security-quality: PASS (4 changed files, 0 security scope(s))`) all green; test database "up to date" |
| self-review QA | T3 | claude:opus-5-5 | d0f32d695 | QA checklist (Bug tier, `QA report: n/a`) | – | no endpoint, screen, or form change; CI on `postgres:16` is the remaining proof |
| CI | T3 | GitHub Actions | 63259200e | PR #1058 run 51023253169 | 1 | `backend-integration` green (migrations applied on postgres:16); `backend-migration` 1248 pass, 1 fail: the pre-18 test expected `pre18_pj_required`, which PostgreSQL 16 does not store; L639 updated |
| fix CI | T1 | claude:sonnet | 63259200e → b2b7cf658 | `NODE_ENV=test bun test --serial ./src/test/migration/item-s12f.migration.test.ts`; API typecheck | 0 | 15 pass, 0 fail; typecheck exit 0; the expectation is version-aware and `attnotnull` is asserted |
| review r3 | T2 | codex:gpt-6-luna medium | 899afe2c6 | `codex exec -s read-only` | 0 | APPROVED: `docs/reviews/2026-12-22-s12f-migration-pg16-guard-code-branch-r3.md` |
| verify | T3 | claude:opus-5-5 | 899afe2c6 | `bun run --cwd apps/api test:migration`; `check:security`; `check-parity --strict` | 0 | 1249 pass, 0 fail; `security-quality: PASS (7 changed files, 0 security scope(s))`; parity 0 error. The API suite, arch, conventions, and web results of d0f32d695 are reused: since then only the migration test file, docs, and lessons changed |

## Record` → Security; no production source under `apps/api/src/`, so no evidence file |
| self-review BE | T2 | claude:opus-5-5 | 4a6019dd1 | backend-security-review + backend-database D01 | – | the fix is at the root cause; only line 12 changed; the 3 sibling tests are version-aware |

## Record

Bug: `staging` CI `backend-integration` and `backend-migration` fail on `postgres:16`: `P3018`, `42704`, `constraint "stock_opnames_pj_account_id_not_null" for table "stock_opnames" does not exist` at migration `20261221150100_item_s12f_english_names`.
Root cause: line 12 of that migration renamed the named NOT NULL constraint without a guard; only PostgreSQL 18 creates that name — evidence: CI job logs of runs 50985176441 and 51013191395, CI image `postgres:16` (`.github/workflows/sop-gate.yml:250`, `:327`), local server 18.4.
Fix: a `DO $$ IF EXISTS (pg_constraint ...)` guard around the rename, as in `20261221100200_qc_delivery_note_names/migration.sql:21-37`. AC66, AB9, and the RENAME-only test are version-aware (4a6019dd1).
Test: "AB9: the rename SQL runs when stock_opnames has no stock_opnames_pj_account_id_not_null constraint (PostgreSQL before 18)" — failed before with the CI error text, passes after (ledger RED, GREEN).
Verification: item-s12f file 15/15; `test:migration` 1249 pass, 0 fail; API typecheck exit 0. Full `backend-verify` at d0f32d695: all green except `migrate`, skipped because the shared development database is 22 migrations behind (the own test database is up to date). Local Postgres is 18.4 only; the PR CI on `postgres:16` is the proof for 16.
Security: none — checked: the migration has only RENAME statements and one catalog read with constant names (no dynamic SQL, no data change, no DROP or ADD); the test change creates a scratch schema in a rolled-back transaction; no route, permission, secret, or production source under `apps/api/src/`.
Review: `docs/reviews/2026-12-22-s12f-migration-pg16-guard-code-branch-r1.md` (REVISE, F1 rejected with evidence), `...-code-branch-r2.md` (APPROVED at d0f32d695), `...-code-branch-r3.md` (APPROVED at 899afe2c6, after the CI fix b2b7cf658)
Related risks: the edit changes the checksum of an applied migration. `prisma migrate status` and `migrate deploy` ignore it (probe ledger row). `prisma migrate dev` on a developer database that applied the old file reports a modified migration.

QA report: n/a — Bug tier, no endpoint, screen, or form change (`docs/qa/README.md`)

Lessons: L639
