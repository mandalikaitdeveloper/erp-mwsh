# Plan: Environment favicon and staging marker

Date: 2026-11-18 · Branch: `feature/env-favicon-marker` · Tier: Fast · Job: feature
Modules: -

## Brief

- Goal: Restore the environment marker (`VITE_APP_ENV`) lost during the `main` deploy reset so testers can distinguish staging and local dev from production in browser tabs and the topbar.
- Expected result: Staging builds (`VITE_APP_ENV=staging` in `apps/web/.env.production.local`) show the orange `favicon-staging.svg`, `[STAGING] ` tab title prefix, and a `Staging` topbar badge; `vite dev` shows green `favicon-development.svg` and `[DEV] `; production keeps `favicon.ico` + `favicon.svg` with no marker. Rebuild `apps/web` and reload `erp-staging-web`.
- Non-goals: No backend changes, no `@erp/shared` contract changes, no `manifest.json` dynamic rewrite, no push to remote unless requested.

## Design

Coverage: Clear (requirements confirmed 2026-11-13; `docs/architecture/0004-brand-per-deployment.md`).
Add `apps/web/src/lib/app-env.ts` (`resolveAppEnv`, `appEnv`) reading build-time `VITE_APP_ENV` (`production | staging | development`). Empty defaults to `development` when `DEV === true` and `production` in builds; unknown values fall back to `production`.
Wire `appEnv.titlePrefix` and `appEnv.faviconSvg` in `apps/web/src/app/__root.tsx` (omitting `.ico` outside production so browsers cannot pick the blue icon), and render `EnvironmentBadge` (`apps/web/src/components/layout/environment-badge.tsx`) using `bg-warning` / `text-warning-foreground` inside `apps/web/src/components/layout/topbar.tsx`.
Add `apps/web/public/favicon-staging.svg` (orange) and `favicon-development.svg` (green), declare `VITE_APP_ENV` in `apps/web/src/types/env.d.ts` and `apps/web/.env.example`, and record the update in `docs/architecture/0004-brand-per-deployment.md`.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | helper + env types + unit tests | `apps/web/src/lib/app-env.ts`, `apps/web/src/types/env.d.ts`, `apps/web/.env.example`, `apps/web/src/test/lib/app-env.test.ts` | `frontend-testing` | `bun run --cwd apps/web test:logic src/test/lib/app-env.test.ts` | – |
| T2 | fe | FE | ui + assets + component tests | `apps/web/public/favicon-staging.svg`, `apps/web/public/favicon-development.svg`, `apps/web/src/components/layout/environment-badge.tsx`, `apps/web/src/components/layout/topbar.tsx`, `apps/web/src/app/__root.tsx`, `apps/web/src/test/layout/environment-badge.test.tsx` | `frontend-ui`, `frontend-testing` | `bun run --cwd apps/web test:ui src/test/layout/environment-badge.test.tsx src/test/layout/topbar.test.tsx` | T1 |
| T3 | fe | ARC | docs | `docs/architecture/0004-brand-per-deployment.md` | `module-documentation` | `git diff --check` | T2 |

## Execution Context

- Plan approved: user, 2026-11-18 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline. When the Main executor is not this session, hand the plan mini to that executor's session; it runs inline there. A plan mini never goes to the `orchestrator`
- Main executor: agy:gemini-4-hydrogen-high (updated from agy:claude-sonnet-5-5-high per user choice 2026-11-18)
- Code reviewer: none (Fast tier, flow §2.0)
- Review cap: 0
- Finish: stop before push
- Team mode: solo
- Positions: SA=Mikael; ARC=Mikael; BE=n/a; FE=Mikael; QA=Mikael

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| task | T1 | agy:gemini-4-hydrogen-high | `a744a8d44` → `e55b83abb` | `bun run --cwd apps/web test:logic src/test/lib/app-env.test.ts` | 0 | RED failed (`Cannot find package '@/lib/app-env'`), GREEN 7/7 passed; no lesson |
| task | T2 | agy:gemini-4-hydrogen-high | `e55b83abb` → `f9b034fcb` | `bun run --cwd apps/web test:ui src/test/layout/environment-badge.test.tsx src/test/layout/topbar.test.tsx` | 0 | 2 files, 5 tests passed; `check:arch` 4/4 (10 tests), `verify-greps` 0 hits; no lesson |
| task | T3 | agy:gemini-4-hydrogen-high | `f9b034fcb` → `6ab19b8e7` | `git diff --check` | 0 | ADR 0004 updated cleanly; no lesson |

## Record

QA report: n/a — Fast tier frontend marker with no backend or contract changes

Lessons: L028 (gitignored .env.production.local used by vite build), L102 (.test.ts runs with test:logic and .test.tsx runs with test:ui)
