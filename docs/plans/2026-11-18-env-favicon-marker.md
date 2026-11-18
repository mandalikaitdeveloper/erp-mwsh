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
- Code reviewer: none (Fast tier, flow §2.0). On user request (2026-11-18), `claude-code:claude-opus-5-5` ran CODE r1. `codex:gpt-6.1-sol` (effort high) ran CODE r2 and r3 on the fix deltas. Codex refused `gpt-6.2-sol` with `model_not_found` for a ChatGPT account.
- Review cap: 0 (Fast); 2 rounds on user request
- Finish: stop before push
- Team mode: solo
- Positions: SA=Mikael; ARC=Mikael; BE=n/a; FE=Mikael; QA=Mikael

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| task | T1 | agy:gemini-4-hydrogen-high | `a744a8d44` → `e55b83abb` | `bun run --cwd apps/web test:logic src/test/lib/app-env.test.ts` | 0 | RED failed (`Cannot find package '@/lib/app-env'`), GREEN 7/7 passed; no lesson |
| task | T2 | agy:gemini-4-hydrogen-high | `e55b83abb` → `f9b034fcb` | `bun run --cwd apps/web test:ui src/test/layout/environment-badge.test.tsx src/test/layout/topbar.test.tsx` | 0 | 2 files, 5 tests passed; `check:arch` 4/4 (10 tests), `verify-greps` 0 hits; no lesson |
| task | T3 | agy:gemini-4-hydrogen-high | `f9b034fcb` → `6ab19b8e7` | `git diff --check` | 0 | ADR 0004 updated cleanly; no lesson |
| review | CODE r1 | claude-code:claude-opus-5-5 | `1c2d4df6c` | read-only review of `732cf3aaf..1c2d4df6c` | - | REVISE: 1 medium (F1), 6 low; `docs/reviews/2026-11-18-env-favicon-marker-code-branch-r1.md` |
| review-fix | r1 F4, F6 | claude-code:claude-opus-5-5 | `1c2d4df6c` → `14ab37121` | `bun run --cwd apps/web test:logic src/test/lib/app-env.test.ts`; `bun run --cwd apps/web test:ui src/test/layout/environment-badge.test.tsx src/test/layout/topbar.test.tsx` | 0 | RED: 1 of 7 and 1 of 3 failed on the new expectations. GREEN: 7/7, then 2 files 5/5 |
| review-fix | r1 F3, F5, F7 | claude-code:claude-opus-5-5 | `14ab37121` → `d1db91b36` | `bun .agents/skills/lessons-learned/scripts/lessons.ts check` | 0 | FS05 lists `VITE_APP_ENV`; ADR 0004 update and consequence; r1 record with dispositions; lesson L193 |
| review-fix | r1 F1 | claude-code:claude-opus-5-5 | `d1db91b36` | browser check, see Record → Browser evidence | - | Staging build, production build, and `vite dev` checked in the browser pane |
| verify | final | claude-code:claude-opus-5-5 | `d1db91b36` | Record → Verify | 0 | gate, `test:ui`, `build`, `check:security`, parity all green |
| review | CODE r2 | codex:gpt-6.1-sol (high) | `676f0ee1d` | `codex exec -s read-only` on delta `1c2d4df6c..676f0ee1d` | 0 | APPROVED; F1–F7 checked; 2 low (F8, F9); `docs/reviews/2026-11-18-env-favicon-marker-code-branch-r2.md` |
| review-fix | r2 F8, F9 | claude-code:claude-opus-5-5 | `676f0ee1d` → this commit | `bun run check:security -- --base 732cf3aaf --head HEAD`; `git diff --check` | 0 | Security evidence `Re-review` line updated; two plan sentences split |
| review | CODE r3 | codex:gpt-6.1-sol (high) | `e3484266e` | `codex exec -s read-only` on delta `676f0ee1d..e3484266e` | 0 | APPROVED, zero findings; `docs/reviews/2026-11-18-env-favicon-marker-code-branch-r3.md` |

## Record

QA report: n/a — Fast tier frontend marker with no backend or contract changes

### Verify (2026-11-18, `d1db91b36`)

Run from the repo root after `bun run --cwd apps/api build` (L024: a new worktree has no `apps/api/dist/rpc.d.ts`).

| Command | Exit | Result |
|---|---|---|
| `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` | 0 | conventions 0 error, 2 warn in unrelated files (`forecast/components/columns.tsx` F003, `integration-client-form.schema.ts` F005); arch 4 files, 10 tests; `tsc` clean; `test:logic` 364 files, 2884 tests |
| `bun run --cwd apps/web test:ui` | 0 | 231 files, 1931 tests |
| `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web build` | 0 | client and nitro server built (`.output/`) |
| `bun run check:security -- --base 732cf3aaf --head HEAD` | 0 | `security-quality: PASS (17 changed files, 1 security scope(s))` |
| `bun scripts/check-parity.ts --strict` | 0 | 0 error, 0 warn |

### Browser evidence (r1 F1, 2026-11-18)

- Staging build: a temporary gitignored `apps/web/.env.production.local` held `VITE_APP_ENV=staging` (the L028 path). `vite build` passed, and `.output/server/index.mjs` served it on :3002.
  The SSR HTML and the client DOM both had `<title>[STAGING] ERP — Dashboard</title>` and one icon link, `/favicon-staging.svg` (no `favicon.ico`).
  `/favicon-staging.svg` returned 200 `image/svg+xml`. After the user signed in, the topbar showed the `Staging` badge (`data-env="staging"`), background `rgb(138, 89, 0)`, white text (contrast about 6:1).
  At 375 px width the badge sat at x 251–319, and the header kept 56 px. The page had no horizontal scroll, and the page title stayed visible.
- Production build (env file removed): the SSR HTML had `<title>ERP — Dashboard</title>`, `/favicon.ico` (48x48), and `/favicon.svg`.
- `vite dev` with an empty `VITE_APP_ENV`: the title was `[DEV] ERP — Dashboard`, with one icon link `/favicon-development.svg` (200 `image/svg+xml`). Only the login page was checked in dev; `environment-badge.test.tsx` covers the missing dev badge.
- Not checked: `erp-staging-web` itself, the signed-in dev topbar, and the favicon pixels in a browser tab strip (the pane shows no tab strip).

Lessons: L028 (gitignored .env.production.local used by vite build), L102 (.test.ts runs with test:logic and .test.tsx runs with test:ui), L193 (a UI task names a visual check; CODE r1 F1), L005 (twin files; CODE r1 F3), L024 (build the API types before the web typecheck in a new worktree)
