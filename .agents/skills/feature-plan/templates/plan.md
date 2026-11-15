# Plan: <topic>

Date: YYYY-MM-DD · Branch: `<prefix>/<name>` (flow §2.0) · Tier: Standard | Full
Modules: [<module>](../modules/<module>/README.md)

## Change brief

<5–10 lines: what changes, why, links to module doc sections, non-goals.
Standard tier: add the design note here — approach, permissions, data change, contract change.>

## Per position

Hand-off order: SA → ARC → BE / FE → QA (`docs/team.md` → Hand-offs). A position this change does
not need is `n/a`, and its task group is left out.

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | <holder> | T1–T3 | Ready stop passed, `self-review SA` row | ARC (<holder>) |
| ARC | <holder> | T4–T6 | Start bundle approved, contract SHA with `packages/shared gate` green, `self-review ARC` row | BE (<holder>), FE (<holder>) |
| BE | <holder> | T7–T10 | `be` tasks in the ledger, `backend-verify` green, security checklist self-review, track PR | QA (<holder>) |
| FE | <holder> | T11–T13 | `fe` tasks in the ledger, `frontend-verify` green, security checklist self-review, track PR | QA (<holder>) |
| QA | <holder> | T14–T18 | QA report PASS, no open high or medium finding, sign-off | User (end stop) |

## Tasks

One table. Rows are grouped by position in hand-off order. Each group ends with its
`self-review` row and its `hand-off` row. A hand-off row names the commit or PR, the next
position and its holder, and the stop (`docs/team.md` → Position boundary).

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/<module>/README.md` (BR, AC, abuse cases) | `feature-discovery`, `module-documentation` | – | Ready stop recorded (done before this plan) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`: every BR has an AC, every AC has a negative or boundary case | T1 |
| T3 | docs | SA | hand-off | – | – | – | Hand-off message: commit `<sha>`, next ARC (<holder>). SA stops | T2 |
| T4 | contract | ARC | migration, shared contract | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/<ts>_<name>/migration.sql`, `packages/shared/src/<module>/<scope>/<scope>.schema.ts`, `<scope>.schema.test.ts`, `packages/shared/src/enums.ts`, `packages/shared/src/rbac/permissions.ts` | `backend-database`, `backend-module`, `backend-auth` | D01, D11, H01, S01, H07 | One contract-lock commit (L111). Two phases (`orchestrator` O4): schema edit → `migrate dev --create-only` by the main session → SQL reviewed (no unintended `DROP`). Then from `apps/api`: `env DATABASE_URL=<track dev db> bunx prisma migrate deploy`; same with `migrate status`; `bunx prisma generate`; `env DATABASE_URL=<track test db> bunx prisma migrate deploy`; `bun run test:migration`. Then `cd packages/shared && bun test src/<module>` (fails first); `bun run --cwd packages/shared gate`; `bun run check:parity` | T3 |
| T5 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC`: plan checklist, every endpoint has a consumer | T4 |
| T6 | contract | ARC | hand-off | – | – | – | Hand-off message: contract SHA, next BE (<holder>) and FE (<holder>). ARC stops | T5 |
| T7 | be | BE | service | `apps/api/src/modules/application/<module>/<scope>/<scope>.{schema,service}.ts`, `apps/api/src/test/<module>/<scope>/` | `backend-module`, `backend-database`, `backend-testing` | A04, A05, D03 | `bun run --cwd apps/api test src/test/<module>/<scope>/` (fails first) | T6 |
| T8 | be | BE | endpoint | `apps/api/src/modules/application/<module>/<scope>/<scope>.{route,controller}.ts`, `<module>.route.ts`, `app.routes.ts`, `apps/api/src/test/<module>/<scope>/` | `backend-endpoint`, `backend-auth`, `backend-testing` | A01, S01, S02 | `bun run --cwd apps/api test src/test/<module>/<scope>/` (401/403 fail first); `bun run --cwd apps/web typecheck` | T7 |
| T9 | be | BE | self-review | – | `backend-security-review`, `backend-verify` | – | `backend-verify` green; ledger row `self-review BE` with the security checklist | T8 |
| T10 | be | BE | hand-off | – | – | – | Track PR `<branch>-be` → `<branch>`, peer review by FE; next QA (<holder>). BE stops | T9 |
| T11 | fe | FE | api-client | `apps/web/src/features/<module>/<scope>/<scope>.{service,queries}.ts`, `use.<scope>.ts`, `apps/web/src/test/<module>/` | `frontend-api-client`, `frontend-testing` | FA02, FT02 | `bun run --cwd apps/web test:logic src/test/<module>` (fails first) | T6 |
| T12 | fe | FE | self-review | – | `frontend-security-review`, `frontend-verify` | – | `frontend-verify` green; ledger row `self-review FE` with the security checklist | T11 |
| T13 | fe | FE | hand-off | – | – | – | Track PR `<branch>-fe` → `<branch>`, peer review by BE; next QA (<holder>). FE stops | T12 |
| T14 | docs | ARC | docs | `docs/modules/<module>/`, `docs/prd/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json`, `docs/testing/<scope>-fe-uit.md` | `module-documentation` | – | links resolve; status `implemented`; `bun run --cwd apps/api postman:validate`; runs before the last CODE review | T10, T13 |
| T15 | qa | QA | black box | `docs/qa/<YYYY-MM-DD>-<topic>.md` → Black box | `docs/qa/README.md` | – | One BB case per AC, with negative, boundary, and permission cases; every row PASS | T14 |
| T16 | qa | QA | white box | `docs/qa/<YYYY-MM-DD>-<topic>.md` → White box, Security review | `backend-security-review`, `frontend-security-review` | – | One WB row per BR with `path:line` and its test; security evidence files PASS; CODE review APPROVED | T14 |
| T17 | qa | QA | self-review | – | `docs/qa/README.md` | – | Ledger row `self-review QA`: every AC has a BB case, every BR has a WB row, every finding has a status | T15, T16 |
| T18 | qa | QA | hand-off | `docs/qa/<YYYY-MM-DD>-<topic>.md` → Sign-off | – | – | QA sign-off; end stop to the user. QA stops | T17 |

T4 is the contract lock: one task and one commit for the migration, the enums, and the shared
schemas (L111). When the change needs no Prisma schema change, drop the migration files and
commands from T4 and record the inspected model in the change brief (flow §6.2 step 1).

Notes (only decisions a skill template cannot show):
- N1: <decision>

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | <agent:model; team mode: the `ARC` holder> | `<branch>` | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`, `packages/shared/src/<module>/`, `packages/shared/src/enums.ts`, `packages/shared/src/rbac/permissions.ts` (no route, flow §6.2) | `apps/web/`, `apps/api/src/` |
| be | <owner; team mode: the `BE` holder> | `<branch>-be` | `apps/api/src/modules/application/<module>/`, `apps/api/src/modules/application/app.routes.ts`, `apps/api/src/test/<module>/` | `apps/web/`, `packages/` |
| fe | <owner; team mode: the `FE` holder> | `<branch>-fe` | `apps/web/src/features/<module>/`, `apps/web/src/app/(application)/<module>/`, `apps/web/src/test/<module>/`, `apps/web/src/routeTree.gen.ts`, `apps/web/src/features/rbac/permission/permission-scopes.ts` (only when the plan adds a permission key; `frontend-auth` Checklist A) | `apps/api/`, `packages/` |
| docs | plan owner (`ARC`; inline session or orchestrator) | `<branch>`, after the tracks merge | `docs/modules/<module>/`, `docs/prd/README.md`, Postman collection, `docs/testing/<scope>-fe-uit.md`, the plan's ledger | `apps/*/src/`, `packages/` |
| qa | <`QA` holder> | `<branch>`, after the tracks and docs merge | `docs/qa/<YYYY-MM-DD>-<topic>.md`, the plan's ledger | `apps/`, `packages/`, `docs/modules/` |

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
- Team mode: `PENDING` (`solo` | `team`, from `docs/team.md`)
- Positions: `SA=PENDING; ARC=PENDING; BE=PENDING; FE=PENDING; QA=PENDING` (holder or `n/a`; solo: the one developer in every position)
- QA report: `PENDING` (`docs/qa/<YYYY-MM-DD>-<topic>.md` | `n/a — <reason>`)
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

Format and writer: `docs/ai-development-flow.md` §7. Each position adds its own self-review row
before its hand-off: Stage `self-review <code>` (for example `self-review ARC`), Task `–`, and
the checklist it ran as Evidence (`docs/team.md` → Review rules).

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
