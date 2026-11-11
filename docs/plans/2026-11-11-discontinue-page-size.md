# Plan: Discontinue page size up to 500

Date: 2026-11-11 · Branch: `bugfix/discontinue-page-size` (flow §2.0) · Tier: Standard (bugfix escalated: `@erp/shared` contract change)
Modules: [forecast](../modules/forecast/README.md)

## Change brief

Bug: on `/forecast/discontinue`, a page size of 250 or 500 returns 400 `VALIDATION_ERROR`
(`too_big`, `maximum: 100`, path `take`).

Root cause: `QueryDiscontinueFgSchema` and `QueryDiscontinueMaterialSchema` cap `take` at 100
(`packages/shared/src/forecast/discontinue/discontinue.schema.ts:21`). `fg-tab.tsx` and
`material-tab.tsx` pass no `pageLength`, so `DataTablePagination` offers its default
`[10, 25, 50, 100, 250, 500]` (`apps/web/src/components/ui/table/data-table-pagination.tsx:26`).

Design note:
- Approach: raise the `take` cap of both Discontinue list queries to 500, the same cap as the
  inventory FG list (`packages/shared/src/inventory/fg/fg.schema.ts:107`). User decision, 2026-11-11.
- Contract change: `take` 1–100 → 1–500 on both queries. The default stays 20. A wider range
  is backward compatible.
- Cost: `listFg` batches recipes and anchors per page (N5). `listMaterial` computes every row and
  slices the page, so a bigger page adds no computation. No new query.
- Permissions, data, migration: no change. The inspected model: no Prisma change.
- Frontend: no source change. `DiscontinueSearchSchema` extends the shared query, so it takes the new cap.

Non-goals: other list screens with a 100 cap (they pass a `pageLength` that ends at 100).

## Tasks

| # | Track | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | contract | shared contract | `packages/shared/src/forecast/discontinue/discontinue.schema.ts`, `discontinue.schema.test.ts` | `backend-dev-flow`, `backend-testing` | H01, H07 | `cd packages/shared && bun test src/forecast/discontinue` (fails first: `take` 500 accepted, 501 refused, for FG and Material); `bun run --cwd packages/shared gate` | – |
| T2 | be | tests | `apps/api/src/test/forecast/discontinue/discontinue.routes.test.ts`, `material.routes.test.ts` | `backend-testing` | T01 | `bun run --cwd apps/api test src/test/forecast/discontinue` (`take=500` is 200, `take=501` is 400 on `/fg` and `/materials`) | T1 |
| T3 | fe | tests | `apps/web/src/test/forecast/discontinue/discontinue-search.test.ts` | `frontend-testing` | FT02 | `bun run --cwd apps/web test:logic src/test/forecast/discontinue` (search keeps `take` 500, refuses 501) | T1 |
| T4 | docs | docs | `docs/modules/forecast/README.md` | `module-documentation` | – | The Discontinue decision lists the 500 cap with this plan link | T2, T3 |

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | claude:opus-5.5 (this session) | `bugfix/discontinue-page-size` | `packages/shared/src/forecast/discontinue/` | `apps/web/`, `apps/api/src/` |
| be | claude:opus-5.5 (this session) | `bugfix/discontinue-page-size` | `apps/api/src/test/forecast/discontinue/` | `apps/web/`, `packages/` |
| fe | claude:opus-5.5 (this session) | `bugfix/discontinue-page-size` | `apps/web/src/test/forecast/discontinue/` | `apps/api/`, `packages/` |
| docs | plan owner (this session) | `bugfix/discontinue-page-size` | `docs/modules/forecast/README.md`, this plan's ledger | `apps/*/src/`, `packages/` |

## Execution Context

- Execution mode: `1 = Full execution` (user, 2026-11-11)
- Transport: `inline`
- Orchestrator: `none`
- Doc author: `claude:opus-5.5`
- Doc reviewer: `none`
- Main executor (contract + be): `claude:opus-5.5`
- Parallel executors (fe, be-<module>, or `none`): `none`
- Code reviewer: `none (user decision)`
- Review cap: `n/a`
- Finish: `push + draft PR + CI check`
- GitHub tracking: `no`
- Team mode: `solo`
- Contract SHA: `31738683`
- Fork SHA (track worktrees start here): `n/a`
- Base commit: `3ae62a50`
- Environment per track (development database, test database, `REDIS_DB` index, API port, Vite port): main checkout; `apps/api/.env` and `.env.test` (`flamboyan_test`); no server ports

## Ledger

Format and writer: `docs/ai-development-flow.md` §7.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| execute | T1 | claude:opus-5.5 | `3ae62a50` → `31738683` | `cd packages/shared && bun test src/forecast/discontinue`; `bun run --cwd packages/shared gate` | 1 (RED: 2 fail) → 0 | 36 pass; gate 1227 pass |
| execute | T2 | claude:opus-5.5 | `31738683` → `a4ea935c` | `bun run --cwd apps/api test src/test/forecast/discontinue` | 1 (RED with cap 100: 2 fail) → 0 | 79 pass. First run failed on a stale Prisma client; `bunx prisma generate` + `test:setup` fixed it (environment, no lesson: a one-step slip already in `bug-fix` §4) |
| execute | T3 | claude:opus-5.5 | `a4ea935c` → `5369b1d3` | `bun run --cwd apps/web test:logic src/test/forecast/discontinue` | 1 (RED with cap 100: 1 fail) → 0 | 78 pass |
| execute | T4 | claude:opus-5.5 | `5369b1d3` → `905adc2b` | – | 0 | `docs/modules/forecast/README.md` Discontinue page size line |
| verify | all | claude:opus-5.5 | `905adc2b` | `check:bun`; api `gate`; api `test`; `check:parity`; `check:security`; web `gate`; web `test:ui` | 0 all | api test 5162 pass; web gate 2557 + 10 pass; web ui 1658 pass; security PASS (0 security scope); web build skipped (no route, config, or dependency change) |
| security | all | claude:opus-5.5 | `905adc2b` | diff review | – | No finding. Checked: `take` stays bounded (500, same as inventory FG); listFg batches per page (N5), no new query; listMaterial slices computed rows; no auth, SQL, or response shape change |
| review | all | – | – | – | – | Code review: none (user decision) |
| lesson | – | claude:opus-5.5 | – | `lessons.ts check` | 0 | L129 DataTable page sizes above the query take cap |
