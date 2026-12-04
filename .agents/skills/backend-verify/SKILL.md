---
name: backend-verify
description: Required quality gate before claiming any backend work is done — runs the Bun pin check, Prisma validate/generate, migrate status on the development and test databases, check:conventions (R001–R013), check:arch (archunit), the API typecheck, the @erp/shared gate, the serial bun test suite against the test Postgres and Redis, the BE↔FE parity check, the web typecheck against the new contract, and check:security, then reports results exactly as they came out. Use EVERY time before saying "done", "selesai", "sudah beres", before a commit or PR, after a backend refactor, or when the user asks "will CI pass?", "CI lolos?", even for a one-line change.
---

# Backend Quality Gate

"Done" is valid only with output from commands run in this session. A one-line change can break
the shared contract, the web typecheck, or a convention rule, and CI or the frontend would find
it later.

## Bounded verification

- While working: run only the affected tests (`NODE_ENV=test bun test --serial <files>` from `apps/api`).
- At the end: run the full gate below once.
- After a small follow-up fix: rerun the steps whose inputs changed; keep valid evidence for the
  rest and say which evidence you reused (`docs/conventions/testing-policy.md`).
- Documentation-only or skill-only changes: no build or tests; check links and the diff.
- Heavy steps (`test`, `arch`, `web`) compete for memory: do not run them in parallel with
  another agent's gate on the same machine, and never share a test database and Redis index
  between two runners (`docs/ai-development-flow.md` §6.4).

## Full gate (from the repo root; stop at the first failure and fix it)

One script runs the steps in order and stops at the first failure. Exit codes: 1 = a step failed,
2 = bad arguments or not the ERP repo. `--only` and `--skip` do not combine. `migration-test` is
optional: it runs only when named in `--only`.

```bash
bun .agents/skills/backend-verify/scripts/backend-verify.ts                     # all default steps
bun .agents/skills/backend-verify/scripts/backend-verify.ts --skip web,security # name the irrelevant steps
bun .agents/skills/backend-verify/scripts/backend-verify.ts --only conventions,arch,typecheck
bun .agents/skills/backend-verify/scripts/backend-verify.ts --only prisma,migrate,migration-test   # a migration change
```

| Step | Id | Command | Rule |
|---|---|---|---|
| 1 | `bun` | `bun scripts/check-bun-version.ts` (Bun equals `packageManager`) | AGENTS.md pin |
| 2 | `prisma` | `bunx prisma validate`, `bunx prisma generate` in `apps/api` (needs the workspace install) | D06 |
| 3 | `migrate` | `bunx prisma migrate status` for the development database (exported `DATABASE_URL`, else `apps/api/.env`) and the test database (`apps/api/.env.test`, must be `_test`) | D01 |
| 4 | `conventions` | `bun run check:conventions` in `apps/api` (R001–R013) | G01, G02, S02, D03, D04, D07, H01, H02, H05, A01, A05, E03, G06 |
| 5 | `arch` | `bun run check:arch` in `apps/api` (`ARCH_ONLY=1`, no database) | A01–A08, J07 |
| 6 | `typecheck` | `bun run typecheck:heap` in `apps/api` | G13 |
| 7 | `shared` | `bun run gate` in `packages/shared` (R009 + `tsc` + `bun test`) | H01, H02 |
| 8 | `test` | `bun run test` in `apps/api` (serial, needs `.env.test`, real Postgres and Redis; an exported non-test `DATABASE_URL` is removed for this step). Run it alone: arch N1 times out when another suite runs beside it (L069) | T01–T08, T11 |
| 9 | `parity` | `bun scripts/check-parity.ts --strict` (Prisma enums ↔ `@erp/shared/enums`, BE ↔ FE modules) | D06, H07 |
| 10 | `web` | `bunx turbo run typecheck --filter=@erp/web` with `NODE_OPTIONS=--max-old-space-size=8192` (builds `@erp/api` first, then type-checks the web app against the new route types and schemas) | H06 |
| 11 | `security` | `git fetch origin main staging`; scan from the merge base of the PR base and `HEAD` (`scripts/base-branch.ts`, flow §2.0.1; BSEC001–BSEC005 + evidence) | S01, H02, D04, H04, J06 |
| opt | `migration-test` | `bun run test:migration` in `apps/api` | D01, D13 |

Steps `migrate`, `web`, and `security` may be skipped only when clearly irrelevant (no schema
change; no contract change; no committed production source change). State the reason in the
report. `security` sees committed changes only; run it after the commit that holds the work.
It scans the merge-base range. The security-review skill records the result in the evidence
file and reruns the scan after committing that evidence update. Exception: `bug-fix` §7
skips `security` on its first verify run, before the security review writes the evidence file.

Also run when they apply:
- `bun run check:audit` (`bun audit` with the recorded ignores, `backend-dev-flow/references/dependencies.md`) after a dependency change (S08, G15). Pin every dependency specifier to a version; never commit `latest` (L064).
- `migration-test` when a migration or a data migration changed (CI job `backend-migration`).

Race, idempotency, scope, and abuse-case tests (T07, T08, T10 → S05, T11) are normal `bun test`
tests. Step 8 (`test`) runs them. A missing test for a changed stock, money, status, or
owner-scoped path is a gap; report it. T09 has no helper: report the manual N+1 review.

Load tests are not part of this gate (T12). They run only after the user says yes.

## Fixing failures

Fetch `origin/main` and `origin/staging`, and scan from the merge base of the PR base and `HEAD` for `check:security` (L147).

| Fails at | Usual cause | Action |
|---|---|---|
| bun | Local Bun differs from the pin | Install the pinned version; never edit `packageManager` to match |
| prisma | Schema error, or the workspace is not installed | Fix the schema; run `bun install` |
| migrate | Pending migration, drift, or a missing `.env`/`.env.test` | Fix missing environment files first. Use `bunx prisma migrate dev` for development. For worktree tests, run `env DATABASE_URL=<.env.test url> bunx prisma migrate deploy` from `apps/api`. Only the main checkout uses `bun run test:setup` for tests. Never edit an applied migration (D01, L091) |
| migrate: a new `migration.sql` has `DROP INDEX "supplier_materials_one_preferred_per_rm"` or `"units_name_trgm_idx"` | Raw-SQL indexes that `schema.prisma` does not declare; `migrate dev` always proposes the drop | Delete the unintended `DROP` lines before you apply or commit. Read the whole file for other unintended drops (`backend-database` → Migration workflow) |
| conventions R001 | `any`, `as any`, `Record<string, any>`, `Function` | Concrete types, `unknown` + narrowing (G01) |
| conventions R002 | Mutating handler without `logActivity` | Add it after the service call (S02) |
| conventions R003 | Two writes without `$transaction` | Wrap them (D03) |
| conventions R011 | A call in a `$transaction` callback without `tx`, or with the global `prisma` | Pass `tx`; call `tx.<model>` (D03, A05) |
| conventions R004/R005/R006/R009 | `c.json`, schema without DTO or a derived export, no default export, `z.coerce` | `sendSuccess`; base pairs only; `export default`; `zQueryNumber`/strict types |
| arch L1–L3, D1 | Wrong import direction, Prisma outside the service | Move the code to its layer (A04) |
| arch S1 | Cross-feature service import | A `src/lib/` primitive or a job (A02) |
| arch N1/N2/N2b | Rogue file suffix, repository file | Approved suffixes; data access in the service (A01, A05) |
| arch Q1–Q4 | ioredis in a queue, worker, or processor file | `bullConnection` / `redisClient` from `src/config/` (J07) |
| typecheck | Stale Prisma client, wrong DTO, unnarrowed `unknown` | `bunx prisma generate`; fix the types; never relax `tsconfig` (G05) |
| test: `Destructive tests require …` | `.env.test` missing or not isolated | Create or fix `apps/api/.env.test` (`_test` database, own `REDIS_DB`) |
| test: `ECONNREFUSED` | Postgres or Redis down, or a sandbox | Start the service; rerun outside the sandbox and record both runs; never mock |
| test: `relation does not exist` | Test database not migrated | In a worktree, run `env DATABASE_URL=<.env.test url> bunx prisma migrate deploy` from `apps/api`. Only the main checkout uses `bun run --cwd apps/api test:setup`. Check the target URL first (L091) |
| parity | Prisma enum ≠ shared array, or a FE feature without a BE module | Update `@erp/shared/enums` or the module path |
| web | Breaking contract change | Fix `apps/web` or restore compatibility (H06) |
| security BSEC00x | Missing `requirePerm`, `c.req.json()`, raw SQL, token field, unparsed job | Fix the code (S01, H02, D04, H04, J06) |
| security EVIDENCE | No evidence file for changed backend source | Write it (`backend-security-review` → Evidence file) |

`test:setup` hard-codes `flamboyan_test`; never run it from a worktree (L091).
Prisma CLI loads `.env`, not `.env.test`.
Replace `<.env.test url>` with the worktree's isolated `_test` database URL.
See `docs/ai-development-flow.md` §6.4, Prisma CLI row.

Never "fix" the gate with `any`, `.skip`, removed assertions, a new R002 exemption without a
reason, an arch exception without review, or relaxed compiler flags (T05).

## Report

```
Backend verification:
- bun ✅  prisma ✅  migrate ✅ (development + test: up to date)
- conventions ✅ (0 error, 1 warn R007)  arch ✅  typecheck ✅
- shared ✅  test ✅ (412 pass)  parity ✅
- web ✅  security ✅ PASS (merge-base origin/staging; evidence docs/reviews/<date>-<topic>-security.md)
- migration-test ⏭️ not requested (no migration change)
- bun audit ⏭️ no dependency change
- T09: manual N+1 review of supplier.list — no query in a loop
Lessons: none — no incident in this session (lessons.ts check ✅)
```

If any step failed or could not run (Postgres or Redis down, no `.env.test`, no install), put
that in the first line and do not call the work done.

The `Lessons:` line reports lessons written during this gate run. The close-out runs once per
job, in `branch-finish` §3 or `bug-fix` §8 (`lessons-learned` → Close-out), not after each gate
run. Add `Fold due: N active lessons` when the check warns.
