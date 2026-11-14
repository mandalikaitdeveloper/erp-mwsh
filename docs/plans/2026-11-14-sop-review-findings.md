# Plan: fix the verified findings of the repo-wide SOP review

Date: 2026-11-14 · Status: approved (user, 2026-11-14) · Branch: `bugfix/sop-review-findings` (flow §2.0) · Tier: Full (L143: both apps, several modules, RBAC)
Modules: master/exchange-rate (no folder in `docs/modules/` yet; T11 adds it), [forecast](../modules/forecast/README.md) (RM run), [qc/handover-to-fg](../modules/qc/handover-to-fg/), [inventory/fg](../modules/inventory/fg/) (import worker), user (FE only).

## Change brief

A repo-wide review on 2026-11-14 found SOP violations that no gate caught, because
`check:security` and `verify-greps` scan only changed lines. Four Claude verifiers and one Codex
verifier (`gpt-6-luna`, high) confirmed them. This branch fixes every confirmed finding. The user
skipped `feature-design` for this branch (2026-11-14): no new module, only fixes. Module docs change
in T11.

Design note:

- **Exchange rate read (finding 2).** Owner decision 2026-11-14: `GET /master/exchange-rates` joins
  the S01 **global lookup read** exception. Purchase screens read the latest rates, like unit and
  category lists. The S01 text says "holds only reference names"; T1 widens it to "reference data"
  and names the exchange rate list. No new permission key. `POST /refresh` keeps
  `master:exchange_rate:refresh` and gets a rate limit (N2).
- **Exchange rate screen (finding 1).** The route loader stops calling `POST /refresh`. A 503 shows
  an empty state on the page. A user with `master:exchange_rate:refresh` sees a refresh action
  there (`<Can>`), wired to the existing unused mutation hook (N3).
- **RM forecast run (finding 5).** The RM run route and the RM run service check
  `isForecastPeriodRangeValid` like the FG run. `RMForecast` (`schema.prisma:1927`) has no month or
  year CHECK; `forecasts` has them (`20260728000000_harden_forecast_database_contract/migration.sql:35-36`).
  T0 adds the same two named CHECK constraints to `rm_forecasts` (D13, plan review F1).
- **N+1 (finding 4, minor b).** The handover receive loop and the FG import worker loops become one
  batched statement each (L145, D09).
- **FE layer rules (findings 3, 7).** Delete the dead RM picker query and hook. Split
  `features/user/user.role.ts` into the service, queries, and hook files, with one query key.
- **Gate and doc drift (findings 6, 8, 9, 10, minor c, d).** CI runs `verify-greps` on the PR diff;
  its `title=` pattern also catches `<Button title=`. Doc and script copies are made to agree.
- Data change: two CHECK constraints on `rm_forecasts` (T0). Contract change: none (`@erp/shared`
  unchanged; permission registry unchanged).

Codebase findings (`docs/conventions/discovery.md` §5):

- `exchange-rate.route.ts:7` registers `GET /` with no `requirePerm`; `app.routes.ts:19` adds
  `authenticate` and `requireActive`. `GLOBAL_LOOKUP_READ_ROUTES` is `scripts/check-security-quality.ts:28-33`.
- The four lookup names appear in `AGENTS.md:255`, `backend-auth/SKILL.md:36`,
  `backend-dev-flow/references/rules/security.md:41`, `frontend-auth/SKILL.md:114`. Other copies
  only name the exception.
- `apps/web/src/app/(application)/master/exchange-rate/index.tsx:13-28` heals a 503 with
  `refreshRates()`. `router.tsx:36-37` sets `defaultPreload: 'intent'`. `useRefreshExchangeRates`
  (`use.exchange-rate.ts:29`) has no caller and breaks the `useForm*`/`useAction*` naming rule.
- `forecast/rm/run/run.route.ts:14-16` and `rm/internal/rm-forecast.run.shared.ts` have no range
  check; the FG run checks in `forecast/run/run.route.ts:15-20` and `internal/forecast.run.shared.ts:996`.
- `qc/handover/handover.service.ts:730-734` updates items one by one; lines 735-742 already batch
  `qc_lots` with `UPDATE ... FROM (VALUES ...)`. Items cap: 100 (`handover.schema.ts:52`).
- `inventory/fg/import/queue/import.worker.ts:66-103` upserts category, size, and unit per distinct
  value inside one transaction; the count has no cap beyond the 10 MB file limit.
- `features/inventory/rm/rm-picker.queries.ts` and `use.rm-picker.ts` have no caller; `/master/rm` does
  not exist. `test/arch/naming.arch.test.ts:14` names the file as an exception.
- `features/user/user.role.ts` holds `apiFetch`, queries, and a hook; its key equals
  `features/rbac/rbac-keys.ts:12` (`["user.role-options"]`), pinned by `test/rbac/use.rbac.test.tsx`
  and `test/user/user.role.test.ts:57`.
- `verify-greps.ts:90` matches `title=` only on lowercase tags; nothing in CI runs the script.
- `docs/ai-development-flow.md:391` points to a `check:bun` step that `branch-finish` §5 lacks.
- `AGENTS.md:333` runs `check:parity` without `--strict`; CI (`sop-gate.yml:72`) uses `--strict`.
- `sop-gate.yml:4` says "Four required jobs"; the file has five. The CI heap 4096 is intended
  (`docs/testing/ci.md:28`); L067 covers the local gate only. No change.
- `apps/api/package.json:29` hardcodes the CI database role in `test:setup`, which overrides
  `.env.test` (L091 explains the target, not the role).
- `.agents/prompt-review.md:40` says "default 5" without the Standard and hotfix cap 2 (flow §7).

Non-goals: no renumbering of flow §2.3 to §2.2 (other docs cite §2.3; T10 adds a note instead). No
cleanup of the DS-N Known Deviations themselves (DESIGN rule: fix when the file is touched). No change
to the FG run's duplicate range check. No new permission key.

## Tasks

| # | Track | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T0 | contract | migration | `apps/api/prisma/schema.prisma` (comment only, if the model notes CHECKs), `apps/api/prisma/migrations/<ts>_rm_forecast_period_check/migration.sql`, `apps/api/src/test/migration/rm-forecast-period-check.migration.test.ts` | `backend-database`, `backend-testing` | D13, D11 | Before the migration: `SELECT count(*) FROM rm_forecasts WHERE month NOT BETWEEN 1 AND 12 OR year NOT BETWEEN 2000 AND 2100` is 0 on the dev database. `bunx prisma migrate dev --create-only --name rm_forecast_period_check` (user-approved), SQL reviewed (no unintended `DROP`); migrate deploy on dev and test databases; `bun run --cwd apps/api test:migration` (new test fails first: an insert with year 2101 or month 13 raises SQLSTATE 23514) | – |
| T1 | docs | docs | `AGENTS.md` (S01 line), `.agents/skills/backend-auth/SKILL.md`, `.agents/skills/backend-dev-flow/references/rules/security.md`, `.agents/skills/frontend-auth/SKILL.md` | `backend-auth`, `lessons-learned` | S01 | `grep -rn -i -e "rm.category" -e "RM category" AGENTS.md .agents/skills`: every list of global lookups names the exchange rate list; the definition says "reference data" (N1); sentence length per the writing standard | – |
| T2 | be | auth | `scripts/check-security-quality.ts`, `scripts/__tests__/check-security-quality.test.ts` | `backend-auth`, `backend-testing` | S01 (BSEC001) | `bun test scripts/__tests__/check-security-quality.test.ts` (fails first: `GET /` in `exchange-rate.route.ts` passes; `POST /refresh` without a permission in the same file still fails) | T1 |
| T3 | be | endpoint | `apps/api/src/modules/application/master/exchange-rate/exchange-rate.route.ts`, `exchange-rate.worker.ts` (BI fetch timeout, added after the security gate, user 2026-11-14), `apps/api/src/test/master/exchange-rate/` | `backend-endpoint`, `backend-auth`, `backend-testing` | S01, A01, T02, H05 | `bun run --cwd apps/api test src/test/master/exchange-rate/` (fails first: a non-system token without a permission gets 200 on `GET /`; the 6th `POST /refresh` by one account inside 60 s returns 429 and the first 5 do not, run with the production limiter path and an injected BI fetch, N7; 401 without a token on both routes; 403 stays on `POST /refresh`) | T2 |
| T4 | be | endpoint | `apps/api/src/modules/application/forecast/rm/run/run.route.ts`, `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.run.shared.ts`, `apps/api/src/test/forecast/rm/` | `backend-endpoint`, `backend-testing` | H01, D06 | `bun run --cwd apps/api test src/test/forecast/rm/` (fails first: `POST /forecast/rm/run` with 2100-12, horizon 12 → 422 `FORECAST_PERIOD_RANGE_ERROR`, the same status as the FG run (`forecast.routes.test.ts:1193`); the shared run function throws the same error for a direct call) | T0 |
| T5 | be | service | `apps/api/src/modules/application/qc/handover/handover.service.ts`, `apps/api/src/test/qc/handover/` | `backend-database`, `backend-testing` | D09, L145, D03 | `bun run --cwd apps/api test src/test/qc/handover/` (new test first: receive of an FG handover with 3 items sets `fg_id` on every item; existing receive tests stay green) | – |
| T6 | be | jobs | `apps/api/src/modules/application/inventory/fg/import/queue/import.worker.ts`, `apps/api/src/test/inventory/fg/import/` | `backend-jobs`, `backend-database`, `backend-testing`, `import-pipeline` | D09, L145, D03 | `bun run --cwd apps/api test src/test/inventory/fg/import/` (new test first: an import with several new categories, sizes, and units creates each master row once and links every FG; a second test sets the chunk size to 2 and imports 5 distinct values, so each kind runs in 3 chunks (N6); existing import tests stay green) | – |
| T7 | fe | route, ui | `apps/web/src/app/(application)/master/exchange-rate/index.tsx`, `apps/web/src/features/master/exchange-rate/use.exchange-rate.ts`, `apps/web/src/features/master/exchange-rate/components/` (new empty state, only if the route file passes 400 lines), `apps/web/src/test/master/exchange-rate/` | `frontend-design`, `frontend-route`, `frontend-ui`, `frontend-auth`, `frontend-testing` | FR01, FA03, FH01, DS-M, DS-W | `bun run --cwd apps/web test:logic src/test/master/exchange-rate` (fails first: the renamed `useActionRefreshExchangeRates` writes the response into the rates query); `bun run --cwd apps/web test:ui src/test/master/exchange-rate` (fails first: a 503 shows the empty state and no POST; the refresh action renders only with `master:exchange_rate:refresh`); `visual: /master/exchange-rate` empty and filled | T3 |
| T8 | fe | api-client | delete `apps/web/src/features/inventory/rm/rm-picker.queries.ts` and `use.rm-picker.ts`; `apps/web/src/test/arch/naming.arch.test.ts` (comment); `apps/web/src/features/user/user.role.ts` → `user.service.ts`, `user.queries.ts`, `use.user.ts`; callers in `apps/web/src/features/user/components/`; `apps/web/src/features/rbac/rbac-keys.ts`; `apps/web/src/test/user/user.role.test.ts` (moved to `role-options.test.ts`), `apps/web/src/test/user/use.user.test.tsx`, `apps/web/src/test/rbac/use.rbac.test.tsx`, `docs/conventions/frontend-architecture-tests.md` (FN1 example named the deleted file; L055) | `frontend-api-client`, `frontend-testing` | FA02, FL1, FH01 | `bun run --cwd apps/web test:logic src/test/user src/test/rbac` (moved tests first, red until the split); `grep -rln "apiFetch" apps/web/src/features` lists only `*.service.ts` files; one definition of `["user.role-options"]` (N4); `bun run check:parity -- --strict` | T7 |
| T9 | chore | ci | `.github/workflows/sop-gate.yml`, `.agents/skills/frontend-verify/scripts/verify-greps.ts`, `.agents/skills/frontend-verify/scripts/verify-greps.test.ts`, `apps/api/package.json` (`test:setup`), `docs/testing/ci.md` | `frontend-verify`, `backend-testing` | DS-N01, L010, L091 | `bun run check:workflow`; verify-greps test (fails first: `<Button title="x">` on an added line is a hit); `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --base origin/main` exit 0 on this branch; `bun run --cwd apps/api test:setup` migrates the `.env.test` database locally (N5); YAML header lists five jobs | T8 |
| T10 | docs | docs | `docs/ai-development-flow.md` (§8.2 `check:bun` pointer, §2.3 numbering note), `.agents/skills/branch-finish/SKILL.md` (verify step runs `check:bun`), `AGENTS.md` (DoD `check:parity --strict`), `.agents/prompt-review.md` (cap per tier), `docs/DESIGN.md` (Known Deviations: raw `<table>` and `title=` tooltips found 2026-11-14) | `lessons-learned` | – | `bun run check:workflow`; `grep -n "check:bun" .agents/skills/branch-finish/SKILL.md docs/ai-development-flow.md` agree; `grep -n "check:parity" AGENTS.md` shows `--strict`; sentence length per the writing standard | T9 |
| T11 | docs | docs | `docs/modules/master/exchange-rate/README.md`, `api.md`, `ui.md` (new), `docs/modules/README.md` (index), `docs/modules/forecast/README.md` (RM run range rule), `docs/testing/master-exchange-rate-fe-uit.md` (UIT, required for a screen with a visual state; added during T11), `apps/api/docs/postman/erp-flamboyan.postman_collection.json` (exchange-rate folder), `docs/lessons/` (lesson: diff-only scans let old violations stay), this plan (ledger) | `module-documentation`, `lessons-learned` | – | README has a `SOP decisions` row for S01 global lookup read and an `Abuse cases` table that names the T3 tests; links resolve; status `implemented`; `bun run --cwd apps/api postman:validate`; `bun .agents/skills/lessons-learned/scripts/lessons.ts check`; runs before the last CODE review | T10 |

T0 is the contract lock: one migration, no enum, shared schema, or permission key change
(inspected models `ExchangeRateHistory`, `RMForecast`, `QCHandoverItem`; flow §6.2 step 1). No `fe`
task depends on it, because the frontend contract does not change.

Notes:

- N1: S01 global lookup read text: "the `GET /` list route of a master lookup that holds only
  reference data (names, or the latest exchange rates) has no `requirePerm`". Allowlist adds
  `apps/api/src/modules/application/master/exchange-rate/exchange-rate.route.ts`.
- N2: Refresh rate limit uses `rateLimiter` from `src/middleware/rate.limit.ts` on `POST /refresh`
  only: namespace `exchange-rate-refresh`, `maxRequests: 5`, `interval: 60`, `enableBlocking: false`,
  per-account identity (the default). The 6th request in the window gets 429. The worker cron path
  does not go through HTTP and is not affected.
- N3: Empty state follows `docs/DESIGN.md` DS-M (message channel) and DS-W (Indonesian wording);
  `frontend-design` picks the exact wording. The loader keeps `ensureQueryData`, catches 503 only,
  and returns `null`; any other error still reaches the error component.
- N4: The query key lives in `user.queries.ts`. `rbac-keys.ts` re-exports it instead of a second
  literal, if FL rules allow the cross-feature key import; otherwise the key moves to `rbac-keys.ts`
  and `user.queries.ts` imports it. The executor records the choice in the ledger.
- N5: `test:setup` takes `DATABASE_URL` from `apps/api/.env.test` when the file exists, and keeps the
  CI URL as the fallback, so the CI job `backend-integration` behaves as before.
- N7: `rateLimiter` returns early when `env.NODE_ENV === "test"` (`rate.limit.ts:111`). The 429 test
  uses the existing pattern of `apps/api/src/test/middleware/rate.limit.test.ts:57-60`: set
  `env.NODE_ENV = "production"` inside a `try`, restore it in `finally`, and use the isolated test Redis.
  The BI fetch is stubbed with `spyOn`, so the test makes no external call.
- N6: The FG import worker writes each master kind (category, size, unit) with one
  `INSERT ... ON CONFLICT` per chunk of at most 1000 distinct values (`unnest` arrays, so one
  parameter per column per chunk). The chunk size is a module constant that the test can lower.

## Ownership

Inline run: this session owns every track on one branch, in task order. Two tracks never run at
the same time, so no worktree is needed.

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | `claude:opus-5.5` (this session) | `bugfix/sop-review-findings` | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`, `apps/api/src/test/migration/rm-forecast-period-check.migration.test.ts` | `apps/web/`, `apps/api/src/modules/` |
| be | `claude:opus-5.5` (this session) | `bugfix/sop-review-findings` | `scripts/check-security-quality.ts`, `scripts/__tests__/`, `apps/api/src/modules/application/{master/exchange-rate,forecast/rm,qc/handover,inventory/fg/import}/`, `apps/api/src/test/{master/exchange-rate,forecast/rm,qc/handover,inventory/fg/import}/` | `apps/web/`, `packages/` |
| fe | `claude:opus-5.5` (this session) | `bugfix/sop-review-findings` | `apps/web/src/app/(application)/master/exchange-rate/`, `apps/web/src/features/{master/exchange-rate,inventory/rm,user,rbac}/`, `apps/web/src/test/{master/exchange-rate,user,rbac,arch}/` | `apps/api/`, `packages/` |
| chore | `claude:opus-5.5` (this session) | `bugfix/sop-review-findings` | `.github/workflows/sop-gate.yml`, `.agents/skills/frontend-verify/scripts/`, `apps/api/package.json`, `docs/testing/ci.md` | `apps/*/src/` |
| docs | `claude:opus-5.5` (this session) | `bugfix/sop-review-findings` | `AGENTS.md`, `.agents/skills/` (T1, T10 files), `.agents/prompt-review.md`, `docs/ai-development-flow.md`, `docs/DESIGN.md`, `docs/modules/`, `docs/lessons/`, Postman collection, this plan | `apps/*/src/`, `packages/` |

## Execution Context

- Execution mode: `1 = Full execution` (user, 2026-11-14)
- Transport: `inline`
- Orchestrator: `none`
- Doc author: `claude:opus-5.5`
- Doc reviewer: `codex:gpt-6-luna` (effort high)
- Main executor (contract + be): `claude:opus-5.5` (this session)
- Parallel executors (fe, be-<module>, or `none`): `none` (fe and chore also this session)
- Code reviewer: `codex:gpt-6-luna` (effort high); CODE review per track (be, fe) and a workflow-docs review (stage DESIGN) on the T1, T9, T10 diff
- Security gates: `backend-security-review` after T6 and `frontend-security-review` after T8, in this
  session, before each track's CODE review; evidence file `docs/reviews/2026-11-14-sop-review-findings-security.md`
  (flow §7), recorded in the ledger (plan review F4)
- Review cap: 5
- Finish: stop before push
- GitHub tracking: no
- Team mode: solo
- Contract SHA: `PENDING` (T0 commit)
- Fork SHA (track worktrees start here): `n/a`
- Base commit: `911e3600c` (baseline: api gate exit 0, web gate exit 0, 2026-11-14)
- Environment per track (development database, test database, `REDIS_DB` index, API port, Vite port): all tracks in this checkout; dev `flamboyan_sop_review` (local, passed with `env DATABASE_URL` on every Prisma command; `.env` points at a remote database and is not used), test `flamboyan_test`, `REDIS_DB` 1, API 3000, Vite 3001

## Ledger

Format and writer: `docs/ai-development-flow.md` §7.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| T0 | T0 | claude:opus-5.5 | `911e3600c` → `881864ecf` | pre-check SELECT on `flamboyan_sop_review` and `flamboyan_test` (0 rows each); `migrate dev --create-only` (empty file, no DROP); `bun test src/test/migration/rm-forecast-period-check.migration.test.ts` RED 4 fail → GREEN 5 pass; `migrate deploy` + `status` on dev and test; `bun run test:migration` | 0 | 255 pass, 3 skip (existing), 0 fail; no lesson |
| T1 | T1 | claude:opus-5.5 | `881864ecf` → `6fadd8970` | `grep -rn -i -e "rm.category" -e "RM category" AGENTS.md .agents/skills` | 0 | 4 lists name exchange rates; definition says "reference data"; no lesson |
| T2 | T2 | claude:opus-5.5 | `6fadd8970` → `434d27848` | `bun test scripts/__tests__/check-security-quality.test.ts` RED 1 fail → GREEN 27 pass; `bun run typecheck:scripts` | 0 | no lesson |
| T3 | T3 | claude:opus-5.5 | `434d27848` → `20fb29257` | `bun run --cwd apps/api test src/test/master/exchange-rate/` RED (6th refresh 200) → GREEN 25 pass | 0 | the 200-without-permission test pins existing behavior and passed before the change (decision test, not RED); no lesson |
| T4 | T4 | claude:opus-5.5 | `20fb29257` → `ad37f833f` | `bun test src/test/forecast/rm/` RED (route 202, shared queried) → GREEN 659 pass | 0 | plan said 400; the validator returns 422 like the FG run (`forecast.routes.test.ts:1193`); plan row corrected; repeat of L106/L084, no new lesson |
| T5 | T5 | claude:opus-5.5 | `ad37f833f` → `92c8c5fe5` | `bun run --cwd apps/api test src/test/qc/handover/` | 0 | 43 pass; the new 2-lot test passed before the change (behavior guard for a perf refactor, not RED); no lesson |
| T6 | T6 | claude:opus-5.5 | `92c8c5fe5` → `1c47e6b7e` | `bun run --cwd apps/api test src/test/inventory/fg/import/` RED (missing `upsertFGImportMasters`) → GREEN 55 pass; leftover check on `flamboyan_test`: 0 rows | 0 | first GREEN run failed on a fixture row from the previous run (category name lowercased by the duplicate-slug row); cleanup now also matches the slug; no lesson (one-off fixture slip) |
| security | be | claude:opus-5.5 | `1c47e6b7e` | backend-security-review; `bun run check:security -- --base 7e7720745 --head HEAD` | 0 | `docs/reviews/2026-11-14-sop-review-findings-security.md`: 0 🔴, 1 🟡 (BI fetch timeout); PASS (23 changed files) |
| fix | T3 (🟡 S23) | claude:opus-5.5 | → `22b6246ba` | `bun test --timeout 5000 src/test/master/exchange-rate/` RED (fetch without signal) → GREEN 26 pass | 0 | user chose fix now; the first RED mock hung without a signal and was stopped; no lesson |
| T7 | T7 | claude:opus-5.5 | `22b6246ba` → `f85c616c3` | `bunx vitest run --config vitest.logic.config.ts src/test/master/exchange-rate` RED 2 fail (loader POST, missing hook) → GREEN 4 pass (incl. the no-503-retry test, RED then GREEN); `--config vitest.ui.config.ts` 4 pass; web `tsc` exit 0; `verify-greps --base origin/main` no hit | 0 | the UI tests were written before the component but not run red first; `retry` override added to `exchange-rate.queries.ts` (not in T7 Files) so a 503 shows the empty state at once; visual evidence: see the `visual` row below (user approved the browser run); no lesson |
| CODE be r1 | be | codex:gpt-6-luna | `22b6246ba` | `.agents/prompt-review.md` CODE | 0 | REVISE: F1 medium (BI body not size-capped), F2 low (comment); both accepted; `docs/reviews/2026-11-14-sop-review-findings-code-be-r1.md` |
| fix | be r1 F1, F2 | claude:opus-5.5 | → `3c8fab7f0` | `bun test --timeout 5000 src/test/master/exchange-rate/` RED (missing cap) → GREEN 27 pass; scripts test 27 pass; api `tsc` exit 0 (8192 heap; default heap OOM, L067) | 0 | no lesson |
| CODE be r2 | be | codex:gpt-6-luna | `3c8fab7f0` | `.agents/prompt-review.md` CODE | 0 | APPROVED, no finding; `docs/reviews/2026-11-14-sop-review-findings-code-be-r2.md` |
| T8 | T8 | claude:opus-5.5 | `3c8fab7f0` → `31daeb411` | `bunx vitest run --config vitest.logic.config.ts src/test/user src/test/rbac` RED (moved imports) → GREEN 144 pass; web `tsc` exit 0; `bun run check:parity -- --strict` 0 error | 0 | the plan grep `grep -rln apiFetch` also matched 3 comments; the import grep shows only `*.service.ts` files import `apiFetch`; one literal `["user.role-options"]` in `rbac-keys.ts`; no lesson |
| security | fe | claude:opus-5.5 | `31daeb411` | frontend-security-review; `bun run check:security -- --base 7e7720745 --head HEAD` | 0 | `docs/reviews/2026-11-14-sop-review-findings-fe-security.md`: no finding; PASS (47 changed files, 2 scopes) |
| visual | T7 | claude:opus-5.5 | `f85c616c3` | Playwright (user approved) on `flamboyan_sop_review`, 1366 and 390 px | 0 | empty: alert + button, 0 refresh POSTs, no horizontal scroll; filled: rates, no alert; UIT `docs/testing/master-exchange-rate-fe-uit.md` |
| CODE fe r1 | fe | codex:gpt-6-luna | `a54307f7a` | `.agents/prompt-review.md` CODE | 0 | REVISE: F1 medium (no message on a failed refresh), F2 medium (exact call list); both accepted; `docs/reviews/2026-11-14-sop-review-findings-code-fe-r1.md` |
| fix | fe r1 F1, F2 | claude:opus-5.5 | → `5ff46a68b` | logic exchange-rate + role-options RED (2 fail) → GREEN 13 pass; UI 4 pass; web `tsc` exit 0; scan PASS (57 files) | 0 | no lesson |
| T9 | T9 | claude:opus-5.5 | `31daeb411` → `7fa82d73f` | `bun test ./.agents/skills/frontend-verify/scripts/verify-greps.test.ts` RED (Button title) → GREEN 28 pass; `verify-greps --base origin/main` no hit; `bun run check:workflow` 0 error; `bun run test:scripts` 120 pass; `bun run --cwd apps/api test:setup` (local `.env.test`) no pending; YAML parse: 5 jobs | 0 | `test:setup` reuses `scripts/prisma-test-target.sh` (existing primitive) instead of new code; the `title=` pattern still misses a `Button` whose earlier prop holds `=>` (line grep limit); no lesson |
| T10 | T10 | claude:opus-5.5 | `7fa82d73f` → `b55df8c02` | `bun run check:workflow` 0 error | 0 | no lesson |
| T11 | T11 | claude:opus-5.5 | `b55df8c02` → `c522fa7a0` | `bun run --cwd apps/api postman:validate`; `bun .agents/skills/lessons-learned/scripts/lessons.ts check` ok; link check | 0 | lesson L164 (diff-only scans keep old violations); the first `new` call failed on the source value and the first `check` on rule length (25 words); fixed |
| CODE fe r2 | fe | codex:gpt-6-luna | `36cfe57c1` | `.agents/prompt-review.md` CODE | 0 | APPROVED, no finding; `docs/reviews/2026-11-14-sop-review-findings-code-fe-r2.md` |
| review | workflow-docs (DESIGN) + whole-branch CODE slices 1–3 | codex:gpt-6-luna | `ce87df47e` | `.agents/prompt-review.md`; `bun scripts/check-parity.ts --strict` exit 0 given to the reviewers | 0 | all four APPROVED; 5 low findings, all accepted and fixed in the next commit; `docs/reviews/2026-11-14-sop-review-findings-{workflow-docs,code-branch-s1,code-branch-s2,code-branch-s3}-r1.md` |
| fix round | workflow-docs + branch slices | codex:gpt-6-luna | `ca9a0b057` | scope-limited fix round on `ce87df47e..ca9a0b057` | 0 | 5 fixes confirmed; 1 new low (AB2 wording) fixed in this commit; no high or medium open; loop closed; `docs/reviews/2026-11-14-sop-review-findings-fix-r2.md` |
| finish verify | all | claude:opus-5.5 | `72d7d4ca9` | `backend-verify` (exported branch dev URL), `test:migration`, web `gate`, web `test:ui`, web `build`, `check:security`, parity strict, `check:bun`, `verify-greps --include-ui` | 1 | backend `test` 5416 pass / 18 fail (suite 2046 s, load 8–13): 17 were 60–120 s timeouts that pass when rerun alone; 1 (`material-report.service.test.ts` BR12, untouched module) fails on an `afterEach` hook timeout under load. web `test:ui` 5 fail in purchase (regression from T7, fixed next row). Others exit 0 |
| finish fix | T7 | claude:opus-5.5 | → `313533b6c` | `bunx vitest run --config vitest.ui.config.ts src/test/purchase/po src/test/master` 433 pass; logic exchange-rate 6 pass | 0 | root cause: the `retry` rule in the shared `exchangeRateQueries.rates()` overrode every reader's QueryClient default and used `instanceof ApiClientError` (throws under a module mock); moved to the screen only (`skipRetryWhenNoRate`); lesson L165 (repeat of L074: run every test file that renders a changed query) |
| CODE fe r3 | fe (fix) | codex:gpt-6-luna | `313533b6c` | scope-limited CODE round on `72d7d4ca9..313533b6c` | 0 | REVISE: F1 FD05 (loader `ensureQueryData`), F2 FQ01 (no hook test); both accepted; `docs/reviews/2026-11-14-sop-review-findings-code-fe-r3.md` |
| fix | fe r3 F1, F2 | claude:opus-5.5 | → `6cd569575` | logic exchange-rate 8 pass (F2 tests passed at once, guard); web `tsc` exit 0 | 0 | no lesson |
| CODE fe r4 | fe (fix) | codex:gpt-6-luna | `6cd569575` | scope-limited CODE round on `313533b6c..6cd569575` | 0 | APPROVED, no finding; `docs/reviews/2026-11-14-sop-review-findings-code-fe-r4.md` |
| finish verify | fe | claude:opus-5.5 | `6cd569575` | web `gate`, `test:ui`, `build`, `check:security`, `verify-greps --include-ui`, parity strict | 1 | gate exit 0 (2650), build ok, security PASS (74 files), greps no hit, parity 0 error; `test:ui` 2 fail + 13 files not started: vitest worker start timeouts at load 34–42 (`activity-log-filter-bar`, `route-pending`, unrelated files); rerun pending |
| finish verify | all | claude:opus-5.5 | `1e6d9e85b` | `bun run --cwd apps/web test:ui`; `bun run --cwd apps/api test` (after a reboot, start load 4.2) | 0 | web UI 218 files, 1808 pass; API 5441 pass, 0 fail (596 s), BR12 included: the earlier failures were load timeouts. With the `6cd569575` row (gate 2650, build, security, greps, parity) and the `72d7d4ca9` row (backend-verify steps bun → shared, test:migration, check:bun): Ready for PR |
