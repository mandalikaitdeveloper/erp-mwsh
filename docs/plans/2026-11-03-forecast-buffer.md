# Plan: RM forecast buffer CRUD

Date: 2026-11-03 · Branch: `feature/forecast-buffer` (flow §2.0) · Tier: Full
Modules: [forecast/buffer](../modules/forecast/buffer/README.md) (approved 2026-11-03, DESIGN r2 APPROVED)

## Change brief

Add a CRUD for named RM forecast buffers (percentage) with at most one active buffer
([README → Business rules](../modules/forecast/buffer/README.md#business-rules)). Planners manage
them in a new Forecast Settings section "Buffer RM" and pick the active one from a chip on the
Forecast RM page ([ui.md](../modules/forecast/buffer/ui.md)). New table `rm_forecast_buffers`
([data.md](../modules/forecast/buffer/data.md)), five endpoints under
`/api/app/forecast/rm/buffers` ([api.md](../modules/forecast/buffer/api.md)), new permission
key `forecast:rm:buffer`.

Non-goals (user decision 2026-11-03): no effect on any forecast number (BR7); no change to the
RM run, reads, reports, or exports; no finalize snapshot; no Audit History entry.

## Tasks

| # | Track | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | contract | migration | `apps/api/prisma/schema.prisma` (model `RmForecastBuffer`), `apps/api/prisma/migrations/<ts>_rm_forecast_buffers/migration.sql` (table, partial unique, CHECK `rm_forecast_buffers_percentage_check`), `apps/api/prisma/migrations/<ts>_rm_forecast_buffer_permission/migration.sql` (data only, see N2), `apps/api/src/test/migration/rm-forecast-buffer.test.ts`, `apps/api/src/test/setup.ts` (`resetDatabase` deletes `rmForecastBuffer`) | `backend-database` | D01, D02, D07, D11, D13 | Two phases (`orchestrator` O4): schema edit → main session `migrate dev --create-only` ×2 → worker adds the CHECK and the permission SQL, reviews (no unintended `DROP`). From `apps/api`: `env DATABASE_URL=<contract dev db> bunx prisma migrate deploy`; same with `migrate status`; `bunx prisma generate`; `env DATABASE_URL=<contract test db> bunx prisma migrate deploy`; `bun run test:migration` (new test fails first: CHECK rejects 0 and 1000, second active row rejected, permission granted only to `forecast:rm:adjust` roles and idempotent) | – |
| T2 | contract | shared contract | `packages/shared/src/forecast/rm/buffer.schema.ts`, `buffer.schema.test.ts`, `packages/shared/src/forecast/rm/index.ts`, `packages/shared/src/rbac/permissions.ts` (`forecastRm.buffer`), `packages/shared/src/rbac/permission-dependencies.ts` + test, `packages/shared/src/rbac/permission-levels.ts` + test | `backend-module`, `backend-auth` | H01, H02, S01, S10 | `cd packages/shared && bun test src/forecast/rm/buffer.schema.test.ts src/rbac` (fails first: strict body, percentage 0.01–999.99 with 2 decimals, name 1–100 trimmed, empty PATCH body rejected, query `zQueryBool` `is_active`, take ≤ 100); `bun run --cwd packages/shared gate`; `bun run check:parity` | T1 |
| T3 | be | service | `apps/api/src/modules/application/forecast/rm/buffer/buffer.{schema,service}.ts`, `apps/api/src/test/forecast/rm/buffer/buffer.service.test.ts` | `backend-module`, `backend-database`, `backend-testing` | A04, A05, D03, D09, D12, D13, D14, T07 | `bun run --cwd apps/api test src/test/forecast/rm/buffer/buffer.service.test.ts` (fails first: AC2 switch in one transaction, BR4 create with `is_active: true` deactivates the old active buffer in the same transaction, AC5 parallel activation → one active and one 409, AB2 parallel create → 201 + 409, AB5 cap 100 under parallel create, BR1 name_key duplicate " normal " → 409, BR5 delete active → none active, AC8 RM forecast read unchanged) | T2 |
| T4 | be | endpoint | `apps/api/src/modules/application/forecast/rm/buffer/buffer.{route,controller}.ts`, `apps/api/src/modules/application/forecast/rm/rm-forecast.route.ts` (mount `/buffers` next to `/anchor-groups`, before `/:rm_slug`), `apps/api/src/test/forecast/rm/buffer/buffer.routes.test.ts` | `backend-endpoint`, `backend-auth`, `backend-testing` | A01, H05, S01, S02, S10, T02, T04 | `bun run --cwd apps/api test src/test/forecast/rm/buffer/` (fails first: 401 each route; AC6 403 on POST/PATCH/DELETE with `forecast:read` or `forecast:rm:read` only, 200 on GET; AC1 `GET /active`; AC3 null after deactivate; AC4 409/422; AB1 strict body 422; 404 unknown id; response parsed with the shared response schema; activity log row per mutation; `GET /buffers/active` not caught by `/:rm_slug`); `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` | T3 |
| T5 | fe | api-client | `apps/web/src/features/forecast/rm/buffer.{service,queries}.ts`, `apps/web/src/features/forecast/rm/use.buffer.ts`, `apps/web/src/test/forecast/rm/buffer.service.test.ts`, `buffer.queries.test.ts`, `use.buffer.test.tsx` | `frontend-api-client`, `frontend-testing` | FA01, FA02, FQ01, FQ07, FD10, FT02, FT09 | `bun run --cwd apps/web test:logic src/test/forecast/rm/buffer.service.test.ts src/test/forecast/rm/buffer.queries.test.ts src/test/forecast/rm/use.buffer.test.tsx` (fails first: exact `apiFetch` call per endpoint, `take: 100` for the chip list, every mutation invalidates the list and the active key) | T2 |
| T6 | fe | route + form + ui (settings) | `apps/web/src/features/forecast/settings/use.settings.ts` (`"buffer"` section, `is_active` search field, N4), `apps/web/src/features/forecast/settings/components/{settings-sidebar,settings-page}.tsx`, new `buffer-section.tsx`, `buffer-form-dialog.tsx`, `apps/web/src/features/forecast/settings/buffer-form.schema.ts` (only if a form-only field is needed), `apps/web/src/features/rbac/permission/permission-scopes.ts`, `apps/web/src/test/forecast/settings/components/buffer-section.test.tsx`, `buffer-form-dialog.test.tsx`, `apps/web/src/test/forecast/settings/use.settings.test.tsx` | `frontend-route`, `frontend-forms`, `frontend-ui`, `frontend-auth`, `frontend-testing` | FD04, FF01, FF03, FS01, FU04, DS-N01–N04 | `bun run --cwd apps/web test:logic src/test/forecast/settings src/test/rbac` and `bun run --cwd apps/web test:ui src/test/forecast/settings` (fail first: `section=buffer&is_active=true` parses, filter change resets page, 409 duplicate maps to `name`, switch reverts on error, controls hidden without `forecast:rm:buffer`, ConfirmDialog text for the active buffer, permission scope test passes); visual: `/forecast/settings?section=buffer` | T5 |
| T7 | fe | ui (Forecast RM chip) | `apps/web/src/features/forecast/rm/components/buffer-chip.tsx`, `buffer-picker-dialog.tsx`, `apps/web/src/features/forecast/rm/components/index.tsx` (mount the chip in the header), `apps/web/src/test/forecast/rm/components/buffer-chip.test.tsx` | `frontend-ui`, `frontend-forms`, `frontend-auth`, `frontend-testing` | FS01, FU04, DS-N01–N04 | `bun run --cwd apps/web test:ui src/test/forecast/rm/components/buffer-chip.test.tsx` (fails first: AC7 chip text "Buffer aktif: Normal 10%" and "Tanpa buffer", dialog only with `forecast:rm:buffer`, "Kelola buffer" link only with `forecast:read`, pick → PATCH `is_active: true`, "Tanpa buffer" → PATCH active `is_active: false`, 409 → toast + refetch); `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate`; visual: `/forecast/rm` (Master RM and one group tab) | T5, T6 |
| T8 | docs | docs | `docs/modules/forecast/buffer/` (status `implemented`, plan path), `docs/modules/forecast/README.md`, `docs/prd/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json` (folder Forecast → RM → Buffer, 5 items), new `docs/testing/forecast-buffer-fe-uit.md` | `module-documentation` | – | Links resolve; statuses `implemented`; `bun run --cwd apps/api postman:validate`; UIT rows for AC7, the settings section, and the permission states (status Not run); runs on `feature/forecast-buffer` after the merge, before the whole-branch CODE review | T4, T7 |

Notes:
- N1: Activation (BR3). In one `prisma.$transaction`: `updateMany` sets `is_active = false` where `is_active AND id <> :id`, then `update` the target. The partial unique index `rm_forecast_buffers_one_active` is the race guard: a lost race raises P2002, mapped to 409 "Buffer aktif berubah, muat ulang" through `src/lib/prisma-errors.ts`. No retry (README AB3). Create with `is_active: true` uses the same two steps.
- N2: Permission migration. Data only, copy `20261021090000_rm_anchor_group_permission`: append `forecast:rm:buffer` to `roles.permissions` where `forecast:rm:adjust` is present and the key is absent. Safe to run twice. The migration test runs on the real migrated tables (L021, `backend-database` → migrations): it reads `pg_indexes` and `pg_constraint` like `src/test/migration/purchase-candidate-draft-idempotency.test.ts`, and runs the permission SQL inside one rolled-back transaction on real `roles` rows. Never a table the test creates itself.
- N3: Cap (BR6). Create takes `pg_advisory_xact_lock(hashtext('rm_forecast_buffers_cap'))`, counts, then inserts, as `anchor-group.service.ts:315-317`. `name_key` = `name.trim().replace(/\s+/g, " ").toLowerCase()`, computed in the service; the client never sends it. Do not reuse `normalizeForecastGroupName`: it strips `HAMPERS` (`settings.bootstrap.engine.ts:77`).
- N4: Settings URL. `search`, `page`, `take` reuse the existing shared fields; add `is_active` from the buffer query schema. The buffer section applies its own default `take` 20, like the anchor section (`use.settings.ts:69`).
- N5: Response. One response schema per buffer: `id`, `name`, `percentage` (number), `is_active`, `created_by`, `updated_by`, `created_at`, `updated_at`. `name_key` is internal and not returned. List order: `is_active desc, name asc, id asc`.
- N6: The `fe` track runs after the contract SHA in parallel with `be`. It types against `@erp/shared` and calls the API through `apiFetch` paths; O7 checks the paths against the merged route. In the `fe` worktree run `bun run check:parity` without `--strict` (no backend `buffer.route.ts` there).

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | claude:sonnet | `feature/forecast-buffer` (main checkout) | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`, `apps/api/src/test/migration/rm-forecast-buffer.test.ts`, `apps/api/src/test/setup.ts`, `packages/shared/src/forecast/rm/`, `packages/shared/src/rbac/permissions.ts`, `permission-dependencies.ts` (+ test), `permission-levels.ts` (+ test) | `apps/web/`, `apps/api/src/modules/` |
| be | claude:sonnet | `feature/forecast-buffer-be` (`../ERP-FLAMBOYAN-fbuf-be`) | `apps/api/src/modules/application/forecast/rm/buffer/`, `apps/api/src/modules/application/forecast/rm/rm-forecast.route.ts`, `apps/api/src/test/forecast/rm/buffer/` | `apps/web/`, `packages/`, `apps/api/prisma/` |
| fe | claude:sonnet | `feature/forecast-buffer-fe` (`../ERP-FLAMBOYAN-fbuf-fe`) | `apps/web/src/features/forecast/rm/buffer.*`, `apps/web/src/features/forecast/rm/use.buffer.ts`, `apps/web/src/features/forecast/rm/components/buffer-*.tsx`, `apps/web/src/features/forecast/rm/components/index.tsx`, `apps/web/src/features/forecast/settings/`, `apps/web/src/features/rbac/permission/permission-scopes.ts`, `apps/web/src/test/forecast/`, `apps/web/src/test/rbac/` | `apps/api/`, `packages/` |
| docs | orchestrator (this session) | `feature/forecast-buffer`, after the merge | `docs/modules/forecast/`, `docs/prd/README.md`, Postman collection, `docs/testing/forecast-buffer-fe-uit.md`, this plan's ledger | `apps/*/src/`, `packages/` |

No route file under `apps/web/src/app/` changes: the settings route already reads
`ForecastSettingsSearchSchema`, so `routeTree.gen.ts` stays unchanged.

## Execution Context

- Execution mode: `1` (Full execution; user 2026-11-03)
- Transport: `cli`
- Orchestrator: `claude-code:claude-opus-5-5` (this session)
- Doc author: `claude-code:claude-opus-5-5`
- Doc reviewer: `agy:gemini-3.8-flash-high` (effort high, `--mode plan`)
- Main executor (contract + be): `claude:sonnet`
- Parallel executors: `fe = claude:sonnet`
- Code reviewer: `agy:gemini-3.8-flash-high` (effort high, `--mode plan`)
- Review cap: 5 per stage (Full)
- Cost cap per Claude worker launch: USD 15 (`--max-budget-usd 15`)
- Finish: stop before push
- GitHub tracking: no
- Team mode: solo
- Contract SHA: `48057678` (T2; merged into `feature/forecast-buffer` at `3c0ae7eb`)
- Fork SHA (track worktrees start here): `fb2aaf3e`
- Base commit: `b926b4b8` (main at branch creation)
- Environment per track:

  | Owner | Worktree | Dev database | Test database | `REDIS_DB` (test) | Command scope |
  |---|---|---|---|---|---|
  | contract (settled) | `../ERP-FLAMBOYAN-fbuf-contract` | `flamboyan_fbuf_contract` | `flamboyan_fbuf_contract_test` | 3 | `test:migration`, shared gate |
  | be | `../ERP-FLAMBOYAN-fbuf-be` | `flamboyan_fbuf_be` | `flamboyan_fbuf_be_test` | 4 | `apps/api` tests under `src/test/forecast/rm/buffer/`, api gate |
  | fe | `../ERP-FLAMBOYAN-fbuf-fe` | none | none | none | Vitest only |
  | orchestrator (O7) | `feature/forecast-buffer` main checkout | none (`.env` is remote: never run Prisma there) | reuses the be slot after be settles | 4 | baseline verify |

  All URLs carry no query string (L070). The main checkout `apps/api/.env` points at a remote database: no Prisma command runs there.

## Ledger

Format and writer: `docs/ai-development-flow.md` §7.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| launch | – | agy:gemini-3.8-flash-high | – | reviewer smoke probe (agy 1.4.12, `--mode plan`) | pass: `write_file` auto-denied, no file left | `/tmp/forecast-buffer/probe.out` |
| review-DESIGN-r1 | – | agy:gemini-3.8-flash-high | `0531177a` → `8e7ef59c` | `agy --mode plan --effort high` | REVISE, 3 medium open → fixed | `docs/reviews/2026-11-03-forecast-buffer-design-r1.md` |
| review-DESIGN-r2 | – | agy:gemini-3.8-flash-high | `8e7ef59c` | `agy --mode plan --effort high` | APPROVED, 0 open | `docs/reviews/2026-11-03-forecast-buffer-design-r2.md` |
| review-PLAN-r1 | – | agy:gemini-3.8-flash-high | `1a5ce3ef` → `1a1f50f6` | `agy --mode plan --effort high` | REVISE, 1 medium open → fixed | `docs/reviews/2026-11-03-forecast-buffer-plan-r1.md` |
| review-PLAN-r2 | – | agy:gemini-3.8-flash-high | `1a1f50f6` | `agy --mode plan --effort high` | APPROVED, 0 high/medium open (1 low: ledger row, fixed) | `docs/reviews/2026-11-03-forecast-buffer-plan-r2.md` |
| launch | – | claude:sonnet | – | worker smoke probe (claude 2.1.316, cli, `CLAUDE_WORKER_TOOLS`) | pass: 2 commits, Postgres and Redis reachable, no file left; CLI rejects `env DATABASE_URL=*` rules → exact rules per URL | `/tmp/forecast-buffer/probe-worker.out` |
| launch | T1 phase A | claude:sonnet | `dc7870e4` → uncommitted schema | `launch-claude-worker.sh … contract-a.spec` | checkpoint (schema edited) | `/tmp/forecast-buffer/contract-a.out` |
| task | T1 create-only | claude-code:claude-opus-5-5 | – | `env DATABASE_URL=<contract dev> bunx prisma migrate dev --create-only` ×2 | 0; second call applied the first migration (L071) | `20261103081732_rm_forecast_buffers`, `20261103081755_rm_forecast_buffer_permission` |
| launch | T1 phase B, T2 | claude:sonnet | `dc7870e4` → uncommitted | `contract-b.spec` | checkpoint: zsh glob on `?schema=public` (L070) | `/tmp/forecast-buffer/contract-b.out` |
| launch | T1 phase B, T2 (continuation) | claude:sonnet | `dc7870e4` → `48057678` | `contract-c.spec` | succeeded | `/tmp/forecast-buffer/contract-c.out` |
| task | T1 | claude:sonnet | `dc7870e4` → `286920e5` | `bun run test:migration` | 0 (177 pass, 3 skip); RED `relation "rm_forecast_buffers" does not exist` | `apps/api/src/test/migration/rm-forecast-buffer.test.ts` |
| task | T2 | claude:sonnet | `286920e5` → `48057678` | `bun run --cwd packages/shared gate` | 0 (1006 pass); RED `Cannot find module './buffer.schema.ts'` | `packages/shared/src/forecast/rm/buffer.schema.test.ts` |
| cleanup | T1 | claude-code:claude-opus-5-5 | – | recreate `flamboyan_fbuf_contract`, `migrate deploy` | 0; CHECK present, checksum `7ffbdc14…` equals file | L071 |
| verify | contract lock | claude-code:claude-opus-5-5 | `3c0ae7eb` | `bun run --cwd packages/shared gate`; `bun run check:parity` | 0 (1006 pass); 0 error | this session |
| launch | T3, T4, security | claude:sonnet | `fb2aaf3e` → `5803fdd8` | `be.spec` | checkpoint (security: 4 low, 3 info) | `/tmp/forecast-buffer/be.out` |
| launch | T5, T6, T7, security | claude:sonnet | `fb2aaf3e` → `4ef68e41` | `fe.spec` | checkpoint (security: 3 low, 1 note) | `/tmp/forecast-buffer/fe.out` |
| task | T3 | claude:sonnet | `fb2aaf3e` → `ccace235` | `bun run --cwd apps/api test src/test/forecast/rm/buffer/` | 0 | `buffer.service.test.ts` |
| task | T4 | claude:sonnet | `ccace235` → `28c469e0` | same + api gate parts | 0 | `buffer.routes.test.ts` |
| task | T5 | claude:sonnet | `fb2aaf3e` → `0366639d` | `test:logic` buffer service, queries, hooks | 0 (17 pass); RED missing module | `apps/web/src/test/forecast/rm/` |
| task | T6 | claude:sonnet | `0366639d` → `54d8b2cc` | `test:logic src/test/forecast/settings src/test/rbac`; `test:ui src/test/forecast/settings` | 0; RED `useBufferTableState is not a function` | `apps/web/src/test/forecast/settings/` |
| task | T7 | claude:sonnet | `54d8b2cc` → `68cea60f` | `test:ui …/buffer-chip.test.tsx` | 0; RED missing module | `buffer-chip.test.tsx` |
| security | be | claude:sonnet | `5803fdd8` → `e00e3afd`, `fa1e490a` | backend-security-review; continuation F1, F2, O1 (AC5 Pattern B), F6; fe #2 details | PASS, 0 high/medium open; F3, F4 rejected with evidence | `docs/reviews/2026-11-03-forecast-buffer-be-security.md` |
| security | fe | claude:sonnet | `4ef68e41` → `35995e2c` | frontend-security-review; continuation findings 1–4 | PASS, 0 high/medium open | `docs/reviews/2026-11-03-forecast-buffer-fe-security.md` |
| verify | be settle | claude-code:claude-opus-5-5 | `fa1e490a` | rerun `bun run --cwd apps/api test src/test/forecast/rm/buffer/` (be slot) | 0 (42 pass) | this session |
| verify | fe settle | claude-code:claude-opus-5-5 | `35995e2c` | rerun `test:ui src/test/forecast/settings …/buffer-chip.test.tsx` | 0 (228 pass) | this session |
| task | O7 merge | claude-code:claude-opus-5-5 | → `502e321d`, `6258fd2e` | `git merge --no-ff` be, fe | 0, no conflict | – |
| task | T8 | claude-code:claude-opus-5-5 | `6258fd2e` → `1faaa04b` | `bun run --cwd apps/api postman:validate`; `git diff --check` | 0; Postman diff 236 added / 0 removed | module docs, PRD, Postman, `docs/testing/forecast-buffer-fe-uit.md` |
| verify | O7 baseline | claude-code:claude-opus-5-5 | `1faaa04b` | `check:bun`; `prisma validate`; migrate status (be dev, be test); api gate (8192); full `apps/api test` (be slot); web gate (8192); web `test:ui`; web build; `check:security`; `check-parity --strict`; `check:workflow` | 0 each: api 4431 pass; web logic 2121, ui 1339; conventions 1 pre-existing warn (`purchase/po/components/index.tsx` 407 lines, untouched) | `/tmp/forecast-buffer/*.log` |
| review-CODE-r1 | branch slice be | agy:gemini-3.8-flash-high | `c12ae776` | `agy --mode plan --effort high` | APPROVED, 0 open | `docs/reviews/2026-11-03-forecast-buffer-code-branch-r1-be.md` |
| review-CODE-r1 | branch slice fe | agy:gemini-3.8-flash-high | `c12ae776` | `agy --mode plan --effort high` | APPROVED, 0 open | `docs/reviews/2026-11-03-forecast-buffer-code-branch-r1-fe.md` |
| verify | branch-finish | claude-code:claude-opus-5-5 | `82296d31` | `check-protected-branch`; `check-commit-msg --range origin/main..HEAD`; `test:migration` (be test slot); `check:arch` in an env-less worktree (L065); `lessons.ts check`; `postman:validate` | 0 each (38 subjects ok, 3 length warnings); migration 177 pass 3 skip; arch 23 pass; lessons ok | this session; no code change after the O7 baseline (`git diff 1faaa04b..HEAD -- apps packages` empty) |
| lessons | – | claude-code:claude-opus-5-5 | – | incidents: contract checkpoint (zsh glob) → L070; second create-only applied the first migration → L071; L071 committed with a failing check (chained `&&` after `tail`) → fixed by amend, no lesson (one-step slip); AC5 Pattern A race test → covered by integrity.md (L036), no new lesson | – | `docs/lessons/L070-*.md`, `docs/lessons/L071-*.md` |
