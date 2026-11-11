# Plan: <topic>

Date: YYYY-MM-DD · Branch: `<prefix>/<name>` (flow §2.0) · Tier: Standard | Full
Modules: [<module>](../modules/<module>/README.md)

## Change brief

<5–10 lines: what changes, why, links to module doc sections, non-goals.
Standard tier: add the design note here — approach, permissions, data change, contract change.>

## Tasks

| # | Track | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | contract | migration, shared contract | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/<ts>_<name>/migration.sql`, `packages/shared/src/<module>/<scope>/<scope>.schema.ts`, `<scope>.schema.test.ts`, `packages/shared/src/enums.ts`, `packages/shared/src/rbac/permissions.ts` | `backend-database`, `backend-module`, `backend-auth` | D01, D11, H01, S01, H07 | One contract-lock commit (L111). Two phases (`orchestrator` O4): schema edit → `migrate dev --create-only` by the main session → SQL reviewed (no unintended `DROP`). Then from `apps/api`: `env DATABASE_URL=<track dev db> bunx prisma migrate deploy`; same with `migrate status`; `bunx prisma generate`; `env DATABASE_URL=<track test db> bunx prisma migrate deploy`; `bun run test:migration`. Then `cd packages/shared && bun test src/<module>` (fails first); `bun run check:parity` | – |
| T2 | be | service | `apps/api/src/modules/application/<module>/<scope>/<scope>.{schema,service}.ts`, `apps/api/src/test/<module>/<scope>/` | `backend-module`, `backend-database`, `backend-testing` | A04, A05, D03 | `bun run --cwd apps/api test src/test/<module>/<scope>/` (fails first) | T1 |
| T3 | be | endpoint | `apps/api/src/modules/application/<module>/<scope>/<scope>.{route,controller}.ts`, `<module>.route.ts`, `app.routes.ts`, `apps/api/src/test/<module>/<scope>/` | `backend-endpoint`, `backend-auth`, `backend-testing` | A01, S01, S02 | `bun run --cwd apps/api test src/test/<module>/<scope>/` (401/403 fail first); `bun run --cwd apps/web typecheck` | T2 |
| T4 | fe | api-client | `apps/web/src/features/<module>/<scope>/<scope>.{service,queries}.ts`, `use.<scope>.ts`, `apps/web/src/test/<module>/` | `frontend-api-client`, `frontend-testing` | FA02, FT02 | `bun run --cwd apps/web test:logic src/test/<module>` (fails first) | T1 |
| T5 | docs | docs | `docs/modules/<module>/`, `docs/prd/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json`, `docs/testing/<scope>-fe-uit.md` | `module-documentation` | – | links resolve; status `implemented`; `bun run --cwd apps/api postman:validate`; runs before the last CODE review | T3, T4 |

T1 is the contract lock: one task and one commit for the migration, the enums, and the shared
schemas (L111). When the change needs no Prisma schema change, drop the migration files and
commands from T1 and record the inspected model in the change brief (flow §6.2 step 1).

Notes (only decisions a skill template cannot show):
- N1: <decision>

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | <agent:model, or developer name in split mode> | `<branch>` | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`, `packages/shared/src/<module>/`, `packages/shared/src/enums.ts`, `packages/shared/src/rbac/permissions.ts` (no route, flow §6.2) | `apps/web/`, `apps/api/src/` |
| be | <owner> | `<branch>-be` | `apps/api/src/modules/application/<module>/`, `apps/api/src/modules/application/app.routes.ts`, `apps/api/src/test/<module>/` | `apps/web/`, `packages/` |
| fe | <owner> | `<branch>-fe` | `apps/web/src/features/<module>/`, `apps/web/src/app/(application)/<module>/`, `apps/web/src/test/<module>/`, `apps/web/src/routeTree.gen.ts`, `apps/web/src/features/rbac/permission/permission-scopes.ts` (only when the plan adds a permission key; `frontend-auth` Checklist A) | `apps/api/`, `packages/` |
| docs | plan owner (inline session or orchestrator) | `<branch>`, after the tracks merge | `docs/modules/<module>/`, `docs/prd/README.md`, Postman collection, `docs/testing/<scope>-fe-uit.md`, the plan's ledger | `apps/*/src/`, `packages/` |

## Execution Context

- Execution mode: `PENDING`
- Transport: `PENDING` (`inline` | `cli` | `orca`)
- Orchestrator: `PENDING`
- Doc author: `PENDING`
- Doc reviewer: `PENDING`
- Main executor (contract + be): `PENDING`
- Parallel executors (fe, be-<module>, or `none`): `PENDING`
- Code reviewer: `PENDING`
- Review cap: `PENDING`
- Finish: `PENDING`
- GitHub tracking: `PENDING` (`yes` | `no`; `github-tracking`)
- Team mode: `PENDING` (`solo` | `split`, from `docs/team.md`)
- Contract SHA: `PENDING` (or `n/a` without a contract lock)
- Fork SHA (track worktrees start here): `PENDING`
- Base commit: `PENDING`
- Environment per track (development database, test database, `REDIS_DB` index, API port, Vite port): `PENDING`

## GitHub

Only when `GitHub tracking: yes`. Filled by `github-tracking` after the approval.

- Milestone: `PENDING`
- Issues: `PENDING`
- Branch cleanup: `PENDING` (repo setting not verified; `github-tracking` → Branch cleanup). A `keep` choice is a ledger `cleanup` row, never an edit here

## Ledger

Format and writer: `docs/ai-development-flow.md` §7.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
