# PLAN review, round 2

Reviewed commit: 7c8da74a36a46dd6bef8b1025a3dff169c56bbc7
Reviewer: Claude CLI 2.1.311, opus, effort high

Verdict: **APPROVED**

Summary: **[Certain]** All eight round-1 findings are closed at commit 7c8da74a. No high or medium findings remain. One new low finding (N2) is about wording in N1: it says which databases to use but not how the test commands get pointed at them. It does not block approval. Plan approval and the execution mode are still `PENDING`, as stated.

**Prior findings**

| ID | Status | Evidence |
|---|---|---|
| F1 (medium) | Closed | `docs/plans/2026-11-13-supplier-currency-guard.md:72-89` covers the round-1 fix: two named isolated databases (`_test` suffix present); a baseline before the migration (step 3); RED against the baseline (step 4); `migrate deploy` (steps 8-9) and `migrate status` (step 10) on both URLs; GREEN after that (step 12). `test:setup` is forbidden at `:87`, which matches its fixed `flamboyan_test` target at `apps/api/package.json:29`. The dev database decision is at `:89`. |
| F2 | Closed | Manual SQL at `:21` and step 5; `prisma validate` at step 7; empty `migrate diff` at steps 11-12; heap option on typecheck at `:60`. |
| F3 | Closed | A5 maps to `test:migration` (`:60`, `:66`). RED evidence for A6 is the generated-client type errors at step 6. |
| F4 | Closed | The seed test is in the inventory (`:132`), in the findings (`:40`), and in steps 13-14. The test seeds whichever `DATABASE_URL` is set, and the preload refuses databases without `_test` (`forecast-growth.seed.test.ts:14-19`). The isolated test database satisfies this. |
| F5 | Closed | Five-second lock timeout and the retry rule at `:22`. |
| F6 | Closed | `bulk.upsert.ts:324` is the supplier currency subquery and `rm-write.shared.ts:134`/`:142` is the explicit writer; I checked both lines. The inventory wording is now "selected raw table references" (`:127`), which no longer claims to be complete. The CodeGraph reason is recorded at `:41`. |
| F7 | Closed | The Prisma comment replacement is assigned (`:20`, step 5). The stale comment is at `schema.prisma:1399`. The README header link is assigned to T2 (`:61`). |
| F8 | Closed | `:6` says the job stays `chore` because of the branch prefix, at tier Standard. |

**Findings**

- **N2**
  - Severity: low
  - Location: `docs/plans/2026-11-13-supplier-currency-guard.md:73-74`
  - Evidence: Step 2 says "Configure distinct worktree URLs", but it does not say how. `test` and `test:migration` set only `NODE_ENV=test` (`apps/api/package.json:27-28`). **[Likely]** That means Bun takes `DATABASE_URL` from the worktree `apps/api/.env.test` unless the shell sets it. Step 3 says "Provision" but gives no command. An executor who skips this could run the step-4 RED tests against the shared `flamboyan_test`. The `_test` preload guard would not stop that.
  - Fix:
    1. In step 2, name `apps/api/.env.test` `DATABASE_URL` and `REDIS_DB` as the setting for test runs.
    2. Give step 3 a command: `createdb`, then `env DATABASE_URL=<url> bunx prisma migrate deploy` for each database.
    3. Fill these in under `Environment per track` before execution.

**Coverage**
- I read the round-1 review in full (1-82), including the author dispositions.
- I read the plan in full (1-202).
- I checked these sources:
  - `apps/api/package.json:13-40`: the `test`, `test:migration`, and `test:setup` scripts.
  - `forecast-growth.seed.test.ts:1-80`: how it targets a database and its `supplierLinks` snapshot, which has no `currency` yet.
  - `schema.prisma:1392-1405`.
  - `bulk.upsert.ts:318-339` and `rm-write.shared.ts:130-149`.
  - The original `migration.sql:1-22`: trigger and function names, and the comment at `:21` that relies on the trigger.

**Limitations**
- Read-only review. I ran no tests, Prisma, git, or shell commands.
- Bun loading `.env.test` when `NODE_ENV=test` is **[Likely]**; I did not run it.
- I did not check whether Prisma 7 wraps each migration in a transaction. **[Guessing]** If it does not, a session-level `SET lock_timeout` could also apply to later migrations in the same `migrate deploy` run. `SET LOCAL` inside an explicit transaction would avoid that. I did not raise this as a finding because it is outside the F1-F8 scope.
- I did not re-check the full fixture inventory. Round 1 already compared it against the writers, and the changes since then only add entries.
- I did not check the claim that PO supplier sync reuses `rm-write.shared.ts` (`:39`).


## Author dispositions

- N2: accepted as an execution preflight requirement. Fill worktree `.env` and `.env.test` URLs and Redis indexes before commands. Provision isolated databases explicitly. Record verified targets in Execution Context before RED.
- No plan content changed after this approval.
- Lessons: existing L091 and L120 cover isolated database setup and migration test script selection. No duplicate lesson added.
