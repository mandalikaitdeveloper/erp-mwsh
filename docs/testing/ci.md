# CI Workflow

`.github/workflows/sop-gate.yml` (workflow name `SOP Gate`) is the only CI workflow. It runs on
every push to `main` or `staging` and on every ready pull request into them (branch model:
`docs/ai-development-flow.md` §2.0.1). A path filter decides which
heavy jobs a pull request needs. One aggregate job, `ci-ok`, is the check to read before a
merge. This file describes the workflow as it is; change the workflow first, then this file.

CI runs the same gates as `backend-verify` and `frontend-verify`. Local development uses host
services. The GitHub runner uses service containers, because it has no host services.

Every job runs on a GitHub-hosted runner (`ubuntu-24.04`). Three jobs split into parallel matrix
legs, and each leg has its own runner:

- `backend-integration`: 3 shards. Each shard has its own Postgres and Redis service.
  The shards split the test files by the per-file times in `apps/api/test-timings.json` (`--timings`). Each green shard uploads its measured times.
- `frontend-ui`: 2 shards.
- `sop-gate`: one leg per package (`@erp/api`, `@erp/web`, `@erp/shared`).

`ci-ok` reads one result per job. A matrix job is `success` only when every leg passed.

## Rules

- Run every job on a GitHub-hosted runner. Do not add a self-hosted runner (user decision, 2026-12-23).
- Refresh `apps/api/test-timings.json` when the slowest `backend-integration` shard takes over 20% more than the fastest.
  Only a green shard uploads its times (artifact `api-test-timings-<n>`, kept 30 days). A failed run never feeds the file.
  1. Take a green `backend-integration` run on `staging`.
  2. Download the artifacts: `gh run download <run id> -p 'api-test-timings-*' -D /tmp/<topic>/timings`.
  3. Merge them: `bun scripts/merge-test-timings.ts apps/api/test-timings.json /tmp/<topic>/timings/*/shard-timings.json`.
  4. Commit the file.

  A test file that is not in the timings file still runs.
- The Bun version comes from root `package.json` → `packageManager`
  (`oven-sh/setup-bun` with `bun-version-file`). Every job installs with
  `bun install --frozen-lockfile`.
- Tests use a real Postgres and a real Redis. Never skip them in CI.
- A local check reads a policy file at the same revision as the CI check of the same PR (`policyRef`, L349).
- Before you route CI jobs to a runner, compare their peak memory with its RAM. Cap the runner memory (L385).
- Cost: each matrix leg bills its own minutes on GitHub Free. A full run costs about 55–60 billed minutes (estimate until measured).
- A draft PR runs no job. Mark the PR ready for review to start the run (`ready_for_review`).
- A push to `main` or `staging` runs every job, so every commit on them is fully checked.
- On a pull request, `changes` runs `scripts/ci-changes.ts` on `git diff <base>...<head>` and
  starts only the heavy jobs that the change needs (§Path filter). `workflow`,
  `positions`, `SECURITY QUALITY`, and `ci-ok` run on every ready PR.
- Concurrency: one group per PR (or ref) and draft state. A new run cancels the running run of its
  group; a draft run never cancels a ready run (L283). A push to `main` or `staging` is never cancelled.
- `ci-ok` must be green on the PR head before a merge. It fails when a needed job failed, was
  cancelled, or was skipped although the filter said it was needed. GitHub Free does not enforce
  it on this private repository; `POLICY.md` → Manual merge rule does.
- The repo uses no Git hooks (`docs/ai-development-flow.md` §8.2). CI and `branch-finish` run
  the checks that hooks used to run.

## Path filter

`scripts/ci-changes.ts` owns the rules; `scripts/__tests__/ci-changes.test.ts` tests them. Every
rule is a denylist: a path runs a job unless the table names it as docs or as the other app
only. A new path anywhere else runs the jobs, so no change skips CI by mistake.

| Changed path | `sop-gate` | `backend-integration` | `frontend-ui` | `backend-migration` |
|---|---|---|---|---|
| `.github/workflows/**`, root `package.json`, `bun.lock`, `tsconfig.base.json`, `turbo.json`, `packages/shared/**`, `scripts/ci-changes.ts` (fail-safe) | run | run | run | run |
| `docs/**/*.md`, `.agents/**`, `.claude/**`, `.gemini/**`, root `*.md` | skip | skip | skip | skip |
| `apps/web/**` | run | skip | run | skip |
| `apps/api/**` | run | run | skip | run |
| Any other path (for example `scripts/**` or a new root config) | run | run | run | skip |

Only Markdown under `docs/` is exempt: code and tests read other `docs/` files (for example
`docs/integration/openapi.v1.json`), so they fall to "Any other path". Markdown under `apps/` or
`packages/` follows its app row. `scripts/ci-changes.ts` lists files with `--no-renames -z`. A
rename counts both the old and the new path. A path with special characters stays unquoted.

Every `apps/api/**` change runs `backend-migration`: the migration tests also read and import
service source, for example the query-plan tests of the purchase services.

The workflow listens to `edited`, so a retarget from a feature branch to `staging` starts a run.
An `edited` run is a full run: no job reads the event action, and `ci-ok` checks the real
results. A title or body edit therefore runs the gate again. That costs minutes but skips no
check. Never add an `if:` that skips jobs or `ci-ok` on `edited`: a skipped `ci-ok` can read as
passed while it cancels the real run (`cancel-in-progress`). Every action is
pinned to a full commit SHA, with its tag in a comment.

Docs, skills, and agent config still get the `workflow` job: `check:workflow` and the skill
script tests (`test:scripts` covers `.agents/skills`). `SECURITY QUALITY` runs for every PR.

To add a job:

1. Give the job `needs: changes` and an `if:` on a new output of `scripts/ci-changes.ts`.
2. Add the output and its test cases.
3. Add the job to `ci-ok` → `needs` and to its `passed_or_not_needed` lines.
4. Update the table above.

## Jobs

| Job (check name) | Services | Steps | Local equivalent |
|---|---|---|---|
| `changes` | none | `bun scripts/ci-changes.ts` with `CI_BASE_SHA` (PR base) and `CI_HEAD_SHA`; writes `gate`, `api`, `web`, `migration` | `GITHUB_EVENT_NAME=pull_request CI_BASE_SHA=$(git merge-base "$(bun scripts/base-branch.ts)" HEAD) bun scripts/ci-changes.ts` |
| `workflow` | none | `bun run check:workflow` → `bun run test:scripts` → `bun run typecheck:scripts` | the same three commands |
| `positions` (PR only) | none | Checks out the PR **base** (full history), fetches `refs/pull/<n>/head` as data, runs the base `scripts/check-positions.ts --base --head --head-ref --pr-author` with a read-only `GITHUB_TOKEN`. The checker reads the pusher of the head SHA from the GitHub activity API, never `github.actor`. Installs nothing from the PR. Skips once with a note when the base has no checker (`docs/team.md` → Position guard). Then runs the base `scripts/check-protected-branch.ts --branch <head ref> --base <base ref>`: only `staging` and `hotfix/*` target `main`, a `hotfix/*` never targets `staging`, and the head needs a job-type prefix (flow §2.0.1). It skips with a note when the base has no `validatePrBase` | `bun run check:positions -- --base "$(git merge-base "$(bun scripts/base-branch.ts)" HEAD)" --head HEAD` (advisory, by commit email); `bun scripts/check-protected-branch.ts --branch <branch> --base <pr-base>` |
| `sop-gate` (if `gate`) | none (`DATABASE_URL` is a placeholder for Prisma generate) | Matrix `package`: `@erp/api`, `@erp/web`, `@erp/shared`; each leg on its own runner, limit 30 minutes. Each leg: `bunx prisma generate` (apps/api; not in the `@erp/shared` leg) → `bunx turbo run gate --filter=<package>` (`NODE_OPTIONS=--max-old-space-size=6144`; the API typecheck needs about 5.6 GB, so it has a runner of its own, L386, L425). The `@erp/shared` leg also runs `bun scripts/check-parity.ts --strict` → `verify-greps.ts --base <PR base or push before>` (frontend canonical greps 6a–6i on added lines only) | `bunx turbo run gate` per package: API conventions + arch + typecheck; web conventions + arch + typecheck + `test:logic`; shared conventions + typecheck + tests; `bun .agents/skills/frontend-verify/scripts/verify-greps.ts` (default base: the PR base, flow §2.0.1) |
| `SECURITY QUALITY` (`security-quality`) | none | `bun run check:security` with `GITHUB_BASE_SHA` and `GITHUB_SHA`: changed-file scans of `apps/api/src/` and `apps/web/src/`, plus the security evidence file check (`docs/ai-development-flow.md` §7) | `bun run check:security` |
| `backend-integration` (if `api`) | `postgres:16` (`flamboyan_test`, user `Flamboyan`, trust auth), `redis:7` | `bun run test:setup` (migrate `flamboyan_test`; without `apps/api/.env.test` it uses the CI URL, with the file it uses `scripts/prisma-test-target.sh` and the file's local URL) → `bun run test:serial --shard=<n>/3 --timings=shard-timings.json --timings=test-timings.json --update-timings` in `apps/api`, then upload `shard-timings.json` as artifact `api-test-timings-<n>` (matrix `shard` 1–3, each shard in one process with `--isolate`, limit 30 minutes) with `NODE_ENV=test`, `REDIS_DB: "1"`, and a CI-only `PASETO_LOCAL_KEY`. The destructive test guard refuses a run without `REDIS_DB` (L431) | `bun run --cwd apps/api test:setup && bun run --cwd apps/api test:serial` |
| `frontend-ui` (if `web`) | none | `bun run test:ui --shard=<n>/2` in `apps/web` (matrix `shard` 1–2, limit 20 minutes) | `bun run --cwd apps/web test:ui` |
| `backend-migration` (if `migration`) | `postgres:16` on port 55439 (`purchase_hardening_test`) | `bunx prisma generate` → `bunx prisma migrate deploy` → `bun run test:migration` in `apps/api` (limit 20 minutes) | `bun run --cwd apps/api test:migration` on a disposable `_test` database |

What CI does not run:

- `bun run --cwd apps/web build` (the Vite build) and `bun run --cwd apps/api build`.
- `bun run check:audit` (`bun audit` with the recorded ignores). Run it locally when dependencies change (`chore` job, flow §2.0).
- Any browser or E2E test.

## After a workflow change

- Keep the check name `ci-ok` stable. `POLICY.md` → Manual merge rule names it.
- Add every new job to `ci-ok` (§Path filter → To add a job). A job outside `ci-ok` is not
  checked before a merge.
- Record a new or renamed job in this file and in `POLICY.md` in the same change.
- Check the action versions when you change the file. Current: `actions/checkout@v5`,
  `oven-sh/setup-bun@v2`, `actions/cache@v5`. A new `oven-sh/setup-bun` step also raises the count in `scripts/__tests__/check-bun-version.test.ts`.
- `branch-finish` reads the result with `gh pr checks <number>`.
- If the repository moves to GitHub Pro or becomes public, make `ci-ok` the required check on
  `main` and `staging` (`POLICY.md`).
