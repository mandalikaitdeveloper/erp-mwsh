# CI Workflow

`.github/workflows/sop-gate.yml` (workflow name `SOP Gate`) is the only CI workflow. It runs on
every push to `main` and on every pull request into `main`. It has five jobs and no aggregate
job. This file describes the workflow as it is; change the workflow first, then this file.

CI runs the same gates as `backend-verify` and `frontend-verify`. Local development uses host
services. The GitHub runner uses service containers, because it has no host services.

## Rules

- The Bun version comes from root `package.json` → `packageManager`
  (`oven-sh/setup-bun` with `bun-version-file`). Every job installs with
  `bun install --frozen-lockfile`.
- Tests use a real Postgres and a real Redis. Never skip them in CI.
- The workflow has no path filter and no draft filter. A docs-only PR also runs all five jobs.
- Concurrency: one run per PR (or ref). A new push cancels the running PR run; a push to `main`
  is never cancelled.
- All five jobs must be green on the PR head before a merge. GitHub Free does not enforce it on
  this private repository; `POLICY.md` → Manual merge rule does.
- The repo uses no Git hooks (`docs/ai-development-flow.md` §8.2). CI and `branch-finish` run
  the checks that hooks used to run.

## Jobs

| Job (check name) | Services | Steps | Local equivalent |
|---|---|---|---|
| `sop-gate` | none (`DATABASE_URL` is a placeholder for Prisma generate) | `bunx prisma generate` (apps/api) → `bun run check:workflow` → `bun run test:scripts` → `bun run typecheck:scripts` → `bunx turbo run gate` (`NODE_OPTIONS=--max-old-space-size=4096`) → `bun scripts/check-parity.ts --strict` → `verify-greps.ts --base <PR base or push before>` (frontend canonical greps 6a–6i on added lines only) | `bunx turbo run gate` per package: API conventions + arch + typecheck; web conventions + arch + typecheck + `test:logic`; shared conventions + typecheck + tests; `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --base origin/main` |
| `SECURITY QUALITY` (`security-quality`) | none | `bun run check:security` with `GITHUB_BASE_SHA` and `GITHUB_SHA`: changed-file scans of `apps/api/src/` and `apps/web/src/`, plus the security evidence file check (`docs/ai-development-flow.md` §7) | `bun run check:security` |
| `backend-integration` | `postgres:16` (`flamboyan_test`, user `Flamboyan`, trust auth), `redis:7` | `bun run test:setup` (migrate `flamboyan_test`; without `apps/api/.env.test` it uses the CI URL, with the file it uses `scripts/prisma-test-target.sh` and the file's local URL) → `bun run test` in `apps/api` with `NODE_ENV=test` and a CI-only `PASETO_LOCAL_KEY` | `bun run --cwd apps/api test:setup && bun run --cwd apps/api test` |
| `frontend-ui` | none | `bun run test:ui` in `apps/web` | `bun run --cwd apps/web test:ui` |
| `backend-migration` | `postgres:16` on port 55439 (`purchase_hardening_test`) | `bunx prisma generate` → `bunx prisma migrate deploy` → `bun run test:migration` in `apps/api` | `bun run --cwd apps/api test:migration` on a disposable `_test` database |

What CI does not run:

- `bun run --cwd apps/web build` (the Vite build) and `bun run --cwd apps/api build`.
- `bun audit`. Run it locally when dependencies change (`chore` job, flow §2.0).
- Any browser or E2E test.

## After a workflow change

- Keep the five check names stable. `POLICY.md` → Manual merge rule names them.
- Record a new or renamed job in this file and in `POLICY.md` in the same change.
- Check the action versions when you change the file. Current: `actions/checkout@v5`,
  `oven-sh/setup-bun@v2`, `actions/cache@v4`.
- `branch-finish` reads the result with `gh pr checks <number>`.
- If the repository moves to GitHub Pro or becomes public, make the five jobs required checks
  on `main` (`POLICY.md`).
