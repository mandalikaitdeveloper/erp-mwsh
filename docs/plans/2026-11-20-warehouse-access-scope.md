# Plan: warehouse access scope

Date: 2026-11-20 · Branch: `feature/warehouse-access-scope` (flow §2.0) · Tier: Full
Modules: [warehouse/access-scope](../modules/warehouse/access-scope/README.md), [rbac](../modules/rbac/README.md)

## Change brief

A Role reads every Warehouse with `warehouse:read`, or only named Warehouses with one scoped key
`warehouse:read:<slug>` per Warehouse (README BR1–BR7, BR10–BR15). The Warehouse detail gets a
read-only stock section behind the new key `warehouse:stock:read` (BR8, BR9). The key design is
[ADR 0008](../architecture/0008-scoped-permission-keys.md). Screens: [ui.md](../modules/warehouse/access-scope/ui.md).
Endpoints: [api.md](../modules/warehouse/access-scope/api.md). Scope and cross-module rules:
[flow.md](../modules/warehouse/access-scope/flow.md).

No Prisma model changes. Inspected models: `Role.permissions` (`apps/api/prisma/schema.prisma:184-200`),
`Warehouse` (`:760-794`), `FGStock` and `RMStock` (`:1249-1291`). No migration.

Non-goals: FG and RM stock monitoring, PO, receipt, QC, outlet, stock import, stock condition,
the integration API, transactions between Warehouses, approval, and stock writes.

## Per position

Hand-off order: SA → ARC → BE / FE → ARC (records) → QA. Solo mode: one developer holds every
position.

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Mikael Aditya N | T1–T3 | Ready stop passed (2026-11-20); `ui.md` requirements written | ARC (Mikael Aditya N) |
| ARC | Mikael Aditya N | T4–T6, T19–T20 | Start bundle approved, `self-review ARC` row, contract SHA with the `packages/shared` gate green. Records: module docs `implemented`, PRD row, Postman | BE, FE (Mikael Aditya N); after T19: QA |
| BE | Mikael Aditya N | T7–T12 | `be` tasks in the ledger, affected tests and API type check green, security evidence, track merged into `feature/warehouse-access-scope` | ARC for records |
| FE | Mikael Aditya N | T13–T18 | `fe` tasks in the ledger, affected tests and web type check green, security evidence, track merged into `feature/warehouse-access-scope` | ARC for records |
| QA | Mikael Aditya N | T21–T24 | CODE branch review `APPROVED`, QA report PASS, no open high or medium finding, sign-off | User (end stop) |

The full gate (`backend-verify`, `frontend-verify`) runs once on the final commit in
`branch-finish` §2. It is not a task.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/warehouse/access-scope/README.md`, `docs/modules/warehouse/access-scope/ui.md` | `feature-discovery`, `module-documentation` | – | Ready stop recorded 2026-11-20 (done before this plan) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`: every BR has an AC, every rejecting rule has a negative AC, every screen element names its source | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Hand-off note in the ledger: discovery commit `2d099a8fc`, next ARC (Mikael Aditya N) | T2 |
| T4 | contract | ARC | shared contract | `packages/shared/src/rbac/permissions.ts`, `packages/shared/src/rbac/permission-levels.ts`, `packages/shared/src/rbac/permission-dependencies.ts`, `packages/shared/src/rbac/scoped-keys.ts`, `packages/shared/src/rbac/scoped-keys.test.ts`, `packages/shared/src/rbac/permissions.test.ts`, `packages/shared/src/rbac/permission-levels.test.ts`, `packages/shared/src/rbac/permission-dependencies.test.ts`, `packages/shared/src/rbac/role/role.schema.ts`, `packages/shared/src/rbac/role/role.schema.test.ts`, `packages/shared/src/rbac/permission/permission.schema.ts`, `packages/shared/src/rbac/permission/permission.schema.test.ts`, `packages/shared/src/warehouse/stock/stock.schema.ts`, `packages/shared/src/warehouse/stock/stock.schema.test.ts` | `backend-auth`, `backend-endpoint`, `backend-testing` | H01, H06, S01, D05, D10 | One contract-lock commit (L111), no migration (see N1). `cd packages/shared && bun test src/rbac src/warehouse` (the new scoped-key, resolver, stock schema, and key-length tests fail first: a key at the new limit passes in the Role request and the permission item, a key one character over is refused); `bun run --cwd packages/shared gate`; `bun run --cwd apps/api typecheck`; `bun run --cwd apps/web typecheck`; `bun run check:parity`. Covers AC21 (key form), AC23, AC24 (resolver) | T5 |
| T5 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: plan checklist, every endpoint has a consumer, every AC maps to a task (see N6) | T3 |
| T6 | contract | ARC | hand-off | – | none (hand-off) | – | Contract SHA recorded in `Execution Context`, next BE and FE (Mikael Aditya N) | T4, T5 |
| T7 | be | BE | auth | `apps/api/src/middleware/permission.ts`, `apps/api/src/test/middleware/permission.test.ts` | `backend-auth`, `backend-testing` | S01, A08, T02 | `bun run --cwd apps/api test src/test/middleware/permission.test.ts` (scoped-option cases fail first: static key passes, one scoped key passes, no key 403, system passes, literal wildcard key passes the guard only as a scoped key) | T6 |
| T8 | be | BE | endpoint | `apps/api/src/modules/application/warehouse/warehouse.route.ts`, `warehouse.controller.ts`, `warehouse.service.ts`, `apps/api/src/test/warehouse/warehouse.routes.test.ts`, `apps/api/src/test/warehouse/warehouse.service.test.ts` | `backend-endpoint`, `backend-auth`, `backend-testing` | S01, S02, S05, D09, D12, T02, T10, T11 | `bun run --cwd apps/api test src/test/warehouse/` (fails first). Covers AC1–AC9, AC17, AC18, AC20, AC22, AB1–AB3, AB6. Lock order: see N2 | T7 |
| T9 | be | BE | endpoint | `apps/api/src/modules/application/warehouse/stock/stock.schema.ts`, `stock.service.ts`, `stock.controller.ts`, `stock.route.ts`, `apps/api/src/modules/application/warehouse/warehouse.route.ts` (mount), `apps/api/src/test/warehouse/stock/stock.routes.test.ts`, `apps/api/src/test/warehouse/stock/stock.service.test.ts` | `backend-endpoint`, `backend-database`, `backend-auth`, `backend-testing` | S01, S05, S22, D05, D09, D10, T02, T09 | `bun run --cwd apps/api test src/test/warehouse/stock/` (fails first, with 401, 403, 404, 422, and a `ResponseSchema.safeParse` of a real response). Covers AC10–AC14. The 429 case is QA black box (L190). Then `bun run --cwd apps/api build` | T8 |
| T10 | be | BE | endpoint | `apps/api/src/modules/application/rbac/role/role.service.ts`, `apps/api/src/modules/application/rbac/permission/permission.controller.ts`, `apps/api/src/modules/application/rbac/permission/permission.service.ts`, `apps/api/src/lib/rbac/role-assignment.ts`, `apps/api/src/test/rbac/role.route.test.ts`, `apps/api/src/test/rbac/role.service.test.ts`, `apps/api/src/test/rbac/permission.route.test.ts` | `backend-endpoint`, `backend-auth`, `backend-testing` | S05, S14, A02, A08, D09, T02, T07, T11 | `bun run --cwd apps/api test src/test/rbac/` (fails first). Covers AC15, AC16, AC21, AC25–AC28, AB4, AB5, and the parallel delete and Role save case of N2 | T8 |
| T11 | be | BE | self-review | `docs/reviews/2026-11-20-warehouse-access-scope-be-security.md` | `backend-security-review` | – | Affected tests and `bun run --cwd apps/api typecheck` green; security evidence file with the OWASP coverage block; ledger row `self-review BE`. AB7 is checked here against the existing refresh tests. No full gate | T9, T10 |
| T12 | be | BE | hand-off | – | none (hand-off) | – | Track `feature/warehouse-access-scope-be` settled, CODE track review `APPROVED`, merged into `feature/warehouse-access-scope`; next ARC for records | T11 |
| T13 | fe | FE | auth | `apps/web/src/features/auth/use.permissions.ts`, `apps/web/src/features/auth/require-permission.ts`, `apps/web/src/components/layout/sidebar.config.ts`, `apps/web/src/components/layout/use.navigation.ts`, `apps/web/src/app/(application)/warehouse/index.tsx`, `apps/web/src/app/(application)/warehouse/$slug/index.tsx`, `apps/web/src/test/auth/require-permission.test.ts`, `apps/web/src/test/layout/sidebar.permissions.test.ts` | `frontend-auth`, `frontend-route`, `frontend-testing` | FA02, FT02 | `bun run --cwd apps/web test:logic src/test/auth/require-permission.test.ts src/test/layout/sidebar.permissions.test.ts` (fails first). Covers AC19 and the menu side of AC5 | T6 |
| T14 | fe | FE | api-client | `apps/web/src/features/warehouse/stock/stock.service.ts`, `stock.queries.ts`, `use.stock.ts`, `apps/web/src/test/warehouse/stock/stock.service.test.ts`, `apps/web/src/test/warehouse/stock/use.stock.test.tsx` | `frontend-api-client`, `frontend-testing` | FA02, FT02, FD04, FD06 | `bun run --cwd apps/web test:logic src/test/warehouse/stock` (fails first, with the exact call list of the service). `bun run check:parity` (not strict, see N4) | T6 |
| T15 | fe | FE | ui | `apps/web/src/features/warehouse/stock/components/stock-section.tsx`, `apps/web/src/features/warehouse/components/detail.tsx`, `apps/web/src/app/(application)/warehouse/$slug/index.tsx` (search params), `apps/web/src/test/warehouse/components/detail.test.tsx`, `apps/web/src/test/warehouse/stock/stock-section.test.tsx` | `frontend-design`, `frontend-ui`, `frontend-route`, `frontend-testing` | DS-F01, DS-F03, DS-G02, DS-G03, DS-G06, DS-M04, DS-T02, FD04, FU04, FU08 | `bun run --cwd apps/web test:ui src/test/warehouse` (fails first: section hidden without the key, tabs per type, HOLD only on RM, empty and error states). Covers the screen side of AC10, AC11, AC13, AC14 | T13, T14 |
| T16 | fe | FE | form | `apps/web/src/features/rbac/permission/permission-scopes.ts`, `apps/web/src/features/rbac/role/permission-selection.ts`, `apps/web/src/features/rbac/role/use.permission-editor.ts`, `apps/web/src/features/rbac/role/components/permission-scope-panel.tsx`, `apps/web/src/features/rbac/role/components/permissions-dialog.tsx`, `apps/web/src/test/rbac/permissions-dialog.test.tsx`, `apps/web/src/test/rbac/permission-scopes.test.ts`, `apps/web/src/test/rbac/permission-selection.test.ts`, `apps/web/src/test/rbac/use.permission-editor.test.tsx`, `apps/web/src/test/rbac/permission-scope-panel.test.tsx` | `frontend-auth`, `frontend-forms`, `frontend-testing` | FA02, FT02, DS-W01 | `bun run --cwd apps/web test:logic src/test/rbac/permission-scopes.test.ts src/test/rbac/permission-selection.test.ts src/test/rbac/use.permission-editor.test.tsx` (fails first); `bun run --cwd apps/web test:ui src/test/rbac/permission-scope-panel.test.tsx src/test/rbac/permissions-dialog.test.tsx` (dialog cases fail first: a Warehouse key is not blocked for a system position, for a holder of the same key, and for a holder of `warehouse:read`; it shows "Tidak bisa didelegasikan" for an actor with neither). Covers the editor side of AC16, AC23–AC28. Scope order: see N3; delegable check: see N8 | T6 |
| T17 | fe | FE | self-review | `docs/reviews/2026-11-20-warehouse-access-scope-fe-security.md` | `frontend-security-review` | – | Affected tests and `bun run --cwd apps/web typecheck` green; security evidence file; ledger row `self-review FE`. No full gate | T15, T16 |
| T18 | fe | FE | hand-off | – | none (hand-off) | – | Track `feature/warehouse-access-scope-fe` settled, CODE track review `APPROVED`, merged into `feature/warehouse-access-scope`; next ARC for records | T17 |
| T19 | docs | ARC | docs | `docs/modules/warehouse/access-scope/`, `docs/modules/rbac/`, `docs/modules/README.md`, `docs/architecture/0008-scoped-permission-keys.md`, `docs/architecture/README.md`, `docs/product-context.md` (Implemented domains), `docs/prd/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json` | `module-documentation` | – | Links resolve; statuses `implemented`; ADR 0008 `Accepted`; `bun run --cwd apps/api postman:validate`; `bun scripts/check-parity.ts --strict`; committed before the CODE branch review | T12, T18 |
| T20 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit in the ledger, next QA (Mikael Aditya N) | T19 |
| T21 | qa | QA | black box | `docs/qa/2026-11-20-warehouse-access-scope.md` → Black box | `frontend-testing`, `backend-testing` | – | One BB case per AC1–AC28, with negative, boundary, and permission cases, and the 429 case of the stock read. The user signs this part at the end stop (solo) | T20 |
| T22 | qa | QA | white box | `docs/qa/2026-11-20-warehouse-access-scope.md` → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | One WB row per BR1–BR15 with `path:line` and its test; both security evidence files PASS; CODE branch review `APPROVED` | T20 |
| T23 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`: every AC has a BB case, every BR has a WB row, every finding has a status | T21, T22 |
| T24 | qa | QA | hand-off | `docs/qa/2026-11-20-warehouse-access-scope.md` → Sign-off | none (hand-off) | – | QA sign-off, then `branch-finish`, end stop to the user | T23 |

Notes (only decisions a skill template cannot show):

- N1: T4 has no migration. It adds the static key `warehouse:stock:read` with its level `view`
  and its prerequisite `warehouse:read`. It adds the scoped-key helpers (build, parse, prefix
  test) and a resolver that treats a scoped key as meeting the prerequisite of its static key
  (BR14). It raises the key length limit of the Role request and the permission item (ADR 0008).
  Exact-key-list assertions to update in T4: `packages/shared/src/rbac/permissions.test.ts`,
  `permission-levels.test.ts`, `permission-dependencies.test.ts` (L148).
- N2: lock order for BR11. The Role save takes the `RBAC_GRANT` lock, then the Role row, then a
  shared lock on each Warehouse row of its new scoped keys. The Warehouse soft delete takes its
  existing row lock on the Warehouse, then reads `roles` after the lock. The delete takes no
  Role lock, so the two paths cannot deadlock. T10 has the parallel test (T07).
- N3: `permission-scopes.ts` matches the first definition. The new scope "Warehouse — Akses per
  Gudang" (prefix `warehouse:read:`) comes before the "Warehouse" scope (prefix `warehouse:`).
- N4: the new frontend folder `features/warehouse/stock` has no backend route until `be` merges.
  The `fe` track runs `bun run check:parity` without `--strict`. T19 runs it with `--strict`.
- N5: the `be` track owns two shared backend files (§6.3): `apps/api/src/middleware/permission.ts`
  and `apps/api/src/lib/rbac/role-assignment.ts`. The `fe` track owns four shared frontend
  files: `sidebar.config.ts`, `use.navigation.ts`, `permission-scopes.ts`, and the generated
  `routeTree.gen.ts`. No other track writes them.
- N6: AC to task map. T4: AC21 (form), AC23, AC24. T7: AC5 (guard). T8: AC1–AC9, AC17, AC18,
  AC20, AC22. T9: AC10–AC14. T10: AC15, AC16, AC21, AC25–AC28. T13: AC19. T15: screen side of
  AC10, AC11, AC13, AC14. T16: editor side of AC16, AC23–AC28. Every BR1–BR15 has an AC
  in the README, and T22 lists each with its test.
- N8: `permissions-dialog.tsx:39-42` blocks every key that fails `isValidPermissionKey`. T16 makes its
  delegable check use the shared scoped-key helpers and the BR15 rule, so a valid Warehouse key is
  blocked only when the actor may not give it. The backend stays the authority.
- N7: `apps/web/src/features/qc/incoming/use.incoming.ts` reads the warehouse list only when the
  user holds `warehouse:read`. It does not change: a Role with only Warehouse keys keeps the
  existing fallback there (non-goal, README Scope).

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | `claude:sonnet` (Main executor) | `feature/warehouse-access-scope` | `packages/shared/src/rbac/`, `packages/shared/src/warehouse/` (no route, flow §6.2) | `apps/web/`, `apps/api/` |
| be | `claude:sonnet` | `feature/warehouse-access-scope-be` | `apps/api/src/modules/application/warehouse/`, `apps/api/src/modules/application/rbac/role/`, `apps/api/src/modules/application/rbac/permission/`, `apps/api/src/middleware/permission.ts`, `apps/api/src/lib/rbac/role-assignment.ts`, `apps/api/src/test/warehouse/`, `apps/api/src/test/rbac/`, `apps/api/src/test/middleware/permission.test.ts`, `docs/reviews/2026-11-20-warehouse-access-scope-be-security.md` | `apps/web/`, `packages/`, `scripts/` |
| fe | `claude:sonnet` | `feature/warehouse-access-scope-fe` | `apps/web/src/features/warehouse/`, `apps/web/src/features/rbac/permission/permission-scopes.ts`, `apps/web/src/features/rbac/role/`, `apps/web/src/features/auth/use.permissions.ts`, `apps/web/src/features/auth/require-permission.ts`, `apps/web/src/components/layout/sidebar.config.ts`, `apps/web/src/components/layout/use.navigation.ts`, `apps/web/src/app/(application)/warehouse/`, `apps/web/src/routeTree.gen.ts`, `apps/web/src/test/warehouse/`, `apps/web/src/test/rbac/`, `apps/web/src/test/auth/require-permission.test.ts`, `apps/web/src/test/layout/sidebar.permissions.test.ts`, `docs/reviews/2026-11-20-warehouse-access-scope-fe-security.md` | `apps/api/`, `packages/` |
| docs | orchestrator (`claude:fable`) | `feature/warehouse-access-scope`, after the tracks merge | `docs/modules/`, `docs/architecture/`, `docs/product-context.md`, `docs/prd/README.md`, the Postman collection, the plan's ledger | `apps/*/src/`, `packages/` |
| qa | orchestrator (`claude:fable`) | `feature/warehouse-access-scope`, after the records commit | `docs/qa/2026-11-20-warehouse-access-scope.md`, its review records in `docs/reviews/`, the plan's ledger | `apps/`, `packages/`, `docs/modules/` |

## Execution Context

- Execution mode: `1` (Full execution; user, start bundle 2026-11-20)
- Transport: `orca`
- Orchestrator: `claude:fable` (this session)
- Doc author: `claude:fable`
- Doc reviewer: `codex:gpt-6-luna`, effort `high`
- Main executor (contract): `claude:sonnet`
- Parallel executors: `be = claude:sonnet; fe = claude:sonnet`
- Code reviewer: `codex:gpt-6-luna`, effort `medium`
- Review cap: 5 per stage
- Finish: stop before push
- GitHub tracking: `no`
- Team mode: `solo`
- Positions: `SA=Mikael Aditya N; ARC=Mikael Aditya N; BE=Mikael Aditya N; FE=Mikael Aditya N; QA=Mikael Aditya N`
- QA report: `docs/qa/2026-11-20-warehouse-access-scope.md` (black box AC1–AC28, white box BR1–BR15)
- Contract SHA: `30477494e`
- Fork SHA (track worktrees start here): `30477494e`
- Base commit: `6057f3a06`
- Environment per track:

  | Owner | Development database | Test database | `REDIS_DB` (dev / test) | Command scope |
  |---|---|---|---|---|
  | contract (T4) | none | none | none | `packages/shared` tests and type checks only; no database |
  | be | `flamboyan_whscope_be` | `flamboyan_whscope_be_test` | 9 / 11 | `bun run --cwd apps/api test src/test/{warehouse,rbac,middleware}` in the `-be` worktree |
  | fe | none | none | none | Vitest only |
  | orchestrator (O7 baseline) | reuses the `be` slot after that track settles | same | 9 / 11 | `backend-verify`, `frontend-verify` in the feature worktree |

  API port 3000 and Vite port 3001 stay unused by the tracks: no worker runs a dev server.

## Revision 2026-11-21: Cakupan + Level, master actions for the all scope

Tier: Full (contract, `be`, and `fe` tracks). Same branch, same PR #391 (user Q23).

### Change brief

Live QA found Q4: `DELETE /warehouse/clean` ignores the scope, so a Role of one Warehouse
hard-deleted a Warehouse outside its scope (`docs/qa/2026-11-20-warehouse-access-scope.md` →
BB43). The user also asked for a simpler model before live stock. The revision:

- Master actions (create, update, delete, restore, clean) need the action key and
  `warehouse:read` (README BR6, BR7 revised). This closes Q4. A Warehouse key never opens them.
- The Role editor replaces the panels "Warehouse" and "Warehouse — Akses per Gudang" with one
  panel "Gudang": Cakupan (Tidak ada akses, Semua gudang, Gudang tertentu) and a cumulative Level
  (Lihat data, Lihat data + stok, Kelola master) (BR16). Kelola master needs Semua gudang
  (BR17); the Role save refuses it otherwise. A saved key set that matches no level shows the
  nearest level with the mark "Disesuaikan saat disimpan" (BR18).
- A Warehouse key no longer meets the `warehouse:read` prerequisite of the master keys (BR14
  revised).

Design delta: [ui.md](../modules/warehouse/access-scope/ui.md) → Role permission editor,
Permission matrix; [api.md](../modules/warehouse/access-scope/api.md) → endpoints and Contract
changes 2026-11-21; [flow.md](../modules/warehouse/access-scope/flow.md) → Master actions, Role
save: level check. Rules: README BR6, BR7, BR14, BR16–BR18; examples AC6–AC9, AC29–AC36.

No Prisma change and no new key. Keys stay as they are, so no Role migrates (BR16).

Non-goals (README Clarifications Q21, Q26): stock adjustment and its approval, the levels
Operator and Admin stok, FG and RM stock monitoring (keeps the IC keys), transactions between
Warehouses.

### Per position (revision)

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Mikael Aditya N | T25–T27 | Ready stop of the revision (2026-11-21), `ui.md` delta committed | ARC (Mikael Aditya N) |
| ARC | Mikael Aditya N | T28–T30, T39–T40 | DESIGN+PLAN review `APPROVED`, start bundle approved, contract SHA with the `packages/shared` gate green. Records: module docs `implemented`, PRD row | BE, FE; after T39: QA |
| BE | Mikael Aditya N | T31–T34 | `be` tasks in the ledger, affected tests and API type check green, security evidence revision section | ARC for records |
| FE | Mikael Aditya N | T35–T38 | `fe` tasks in the ledger, affected tests and web type check green, security evidence revision section | ARC for records |
| QA | Mikael Aditya N | T41–T44 | CODE branch review `APPROVED`, live QA rerun PASS, Q4 closed, sign-off | User (end stop) |

### Tasks (revision)

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T25 | docs | SA | discovery | `docs/modules/warehouse/access-scope/README.md`, `docs/modules/warehouse/access-scope/ui.md`, `docs/qa/2026-11-20-warehouse-access-scope.md` (live run) | `feature-discovery`, `feature-design`, `module-documentation` | – | Ready stop recorded 2026-11-21 in `761d6f955`; design delta in `10ff1ea10` (done before this revision) | – |
| T26 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA (revision)`: every new or revised BR has an AC, every rejecting rule has a negative AC, every new `ui.md` element names its source and AC | T25 |
| T27 | docs | SA | hand-off | – | none (hand-off) | – | Hand-off row in the ledger: commit `10ff1ea10`, next ARC (Mikael Aditya N) | T26 |
| T28 | contract | ARC | shared contract | `packages/shared/src/rbac/warehouse-access.ts`, `packages/shared/src/rbac/warehouse-access.test.ts`, `packages/shared/src/rbac/permission-dependencies.ts`, `packages/shared/src/rbac/permission-dependencies.test.ts` | `backend-auth`, `backend-testing` | H01, H06, A02, T02 | One contract-lock commit (L111). `cd packages/shared && bun test src/rbac/warehouse-access.test.ts src/rbac/permission-dependencies.test.ts` (fails first: keys of each Cakupan and Level pair, AC32, AC33; nearest level and removed keys, AC35, AC36; BR17 check true for a master key without `warehouse:read`; BR14 revised: `missingPrerequisites("warehouse:update", ["warehouse:read:gfg-sby"])` lists `warehouse:read`, while `warehouse:stock:read` and `purchase:po:local:write` with only a Warehouse key list nothing, AC23; `purchase:po:local:write` with no warehouse key lists `warehouse:read`, AC24); `bun run --cwd packages/shared gate`; `bun run --cwd apps/api typecheck`; `bun run --cwd apps/web typecheck`. See N9, N10 | T29 |
| T29 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC (revision)` before the start bundle: plan checklist, every revised AC maps to a task (N11), no path in two tracks | T27 |
| T30 | contract | ARC | hand-off | – | none (hand-off) | – | Contract SHA of T28 in the revision Execution Context; next BE and FE (Mikael Aditya N) | T28 |
| T31 | be | BE | auth | `apps/api/src/modules/application/warehouse/warehouse.route.ts`, `apps/api/src/test/warehouse/warehouse.routes.test.ts` | `backend-auth`, `backend-endpoint`, `backend-testing` | S01, S05, T02, T10 | `bun run --cwd apps/api test src/test/warehouse/warehouse.routes.test.ts` (fails first: AC7 now 403 for a scoped token with write keys, inside and outside its scope, and no row changes; AC9 403 for create with a scoped key; AC29 scoped clean 403 and the trashed row stays; AC6, AC8, AC30 with `warehouse:read`). The existing AC6 and AC7/AB2 cases change to the revised AC text. Then `bun run --cwd apps/api test src/test/warehouse/` | T30 |
| T32 | be | BE | endpoint | `apps/api/src/modules/application/rbac/role/role.service.ts`, `apps/api/src/test/rbac/role.route.test.ts` | `backend-endpoint`, `backend-auth`, `backend-testing` | S05, A02, T02, T07 | `bun run --cwd apps/api test src/test/rbac/role.route.test.ts` (fails first: AC31 save with `warehouse:read:gfg-sby` and `warehouse:update` → 422 and the Role keys unchanged; a save with `warehouse:read` and `warehouse:update` → 200). Then `bun run --cwd apps/api test src/test/rbac/`. See N10 | T30 |
| T33 | be | BE | self-review | `docs/reviews/2026-11-20-warehouse-access-scope-be-security.md` (section "Revision 2026-11-21") | `backend-security-review` | – | Affected tests and `bun run --cwd apps/api typecheck` green; evidence section names AB8 (scoped clean) and the BR17 refusal; ledger row `self-review BE (revision)`. No full gate | T31, T32 |
| T34 | be | BE | hand-off | – | none (hand-off) | – | `be` commits in the ledger; next ARC for records | T33 |
| T35 | fe | FE | ui | `apps/web/src/features/warehouse/components/index.tsx`, `apps/web/src/features/warehouse/components/detail.tsx`, `apps/web/src/test/warehouse/components/detail.test.tsx`, `apps/web/src/test/warehouse/components/warehouse-list.test.tsx` | `frontend-auth`, `frontend-ui`, `frontend-testing` | FA02, FT02, DS-W01 | `bun run --cwd apps/web test:ui src/test/warehouse/components` (fails first: with only Warehouse keys and every master key, the list hides Tambah Gudang, Kosongkan Sampah, and the card actions, and the detail hides Edit, Hapus, Pulihkan; with `warehouse:read` and the keys, they show). Screen side of AC6–AC9, AC29 | T30 |
| T36 | fe | FE | form | `apps/web/src/features/rbac/permission/permission-scopes.ts`, `apps/web/src/features/rbac/role/permission-selection.ts`, `apps/web/src/features/rbac/role/use.permission-editor.ts`, `apps/web/src/features/rbac/role/components/warehouse-access-panel.tsx`, `apps/web/src/features/rbac/role/components/permission-scope-panel.tsx`, `apps/web/src/features/rbac/role/components/permissions-dialog.tsx`, `apps/web/src/test/rbac/permission-scopes.test.ts`, `apps/web/src/test/rbac/permission-selection.test.ts`, `apps/web/src/test/rbac/use.permission-editor.test.tsx`, `apps/web/src/test/rbac/warehouse-access-panel.test.tsx`, `apps/web/src/test/rbac/permission-scope-panel.test.tsx`, `apps/web/src/test/rbac/permissions-dialog.test.tsx` | `frontend-design`, `frontend-forms`, `frontend-auth`, `frontend-ui`, `frontend-testing` | FA02, FT02, FF01, DS-F03, DS-N01, DS-W01 | `bun run --cwd apps/web test:logic src/test/rbac/permission-scopes.test.ts src/test/rbac/permission-selection.test.ts src/test/rbac/use.permission-editor.test.tsx` (fails first: one scope "Gudang" holds every `warehouse:*` key and no `drp:` key; Cakupan and Level set the exact keys of AC32, AC33); `bun run --cwd apps/web test:ui src/test/rbac/warehouse-access-panel.test.tsx src/test/rbac/permission-scope-panel.test.tsx src/test/rbac/permissions-dialog.test.tsx` (fails first: AC24 in `permissions-dialog.test.tsx`: with Cakupan "Tidak ada akses", selecting `purchase:po:local:write` shows Cakupan "Semua gudang" and lists `warehouse:read` as an added key; AC34 Kelola master disabled with its hint; AC35 mark and four keys to remove; AC36 no mark; Simpan disabled for "Gudang tertentu" without a Warehouse; "Tidak bisa didelegasikan" of AC26). Editor side of AC16, AC23, AC24 (Cakupan "Tidak ada akses" plus `purchase:po:local:write` shows "Semua gudang"), AC26, AC32–AC36. See N12 | T30 |
| T37 | fe | FE | self-review | `docs/reviews/2026-11-20-warehouse-access-scope-fe-security.md` (section "Revision 2026-11-21") | `frontend-security-review` | – | Affected tests and `bun run --cwd apps/web typecheck` green; `bun scripts/check-parity.ts --strict`; evidence section; ledger row `self-review FE (revision)`. No full gate | T35, T36 |
| T38 | fe | FE | hand-off | – | none (hand-off) | – | `fe` commits in the ledger; next ARC for records | T37 |
| T39 | docs | ARC | docs | `docs/modules/warehouse/access-scope/`, `docs/modules/rbac/ui.md`, `docs/prd/README.md` | `module-documentation` | – | Revision items `implemented`; release notes keep the two key queries of README → Release notes; PRD row `implemented`; links resolve; `git diff --check`. No Postman change: no endpoint or body changes | T34, T38 |
| T40 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit in the ledger; next QA (Mikael Aditya N) | T39 |
| T41 | qa | QA | black box | `docs/qa/2026-11-20-warehouse-access-scope.md` → Black box | `frontend-testing`, `backend-testing` | – | Live Orca browser rerun on `flamboyan_qa391` in a split pane: BB7, BB8, BB10, BB42, BB43 again, and one BB case per AC29–AC36 (scoped clean 403 with the trashed row kept, Role editor levels, mark on `staff-ic`). Q4 status `closed` with the evidence | T40 |
| T42 | qa | QA | white box | `docs/qa/2026-11-20-warehouse-access-scope.md` → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | One WB row per BR6, BR7, BR14, BR16–BR18 with `path:line` and its test; both evidence sections PASS; CODE branch review of the revision `APPROVED` | T40 |
| T43 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA (revision)`: every AC1–AC36 has a BB case, every BR1–BR18 has a WB row, every finding has a status | T41, T42 |
| T44 | qa | QA | hand-off | `docs/qa/2026-11-20-warehouse-access-scope.md` → Sign-off | none (hand-off) | – | QA sign-off, then `branch-finish`, end stop to the user | T43 |

Notes (revision):

- N9: `warehouse-access.ts` follows the pattern of `purchase-capabilities.ts`. It exports the
  Cakupan and Level types, the keys of a choice, the nearest choice of a saved key set with the
  `warehouse:*` keys a save removes (BR18), and the BR17 check. It reads the keys from
  `PERMISSIONS` and the scoped-key helpers; `drp:warehouse:read` is not a Warehouse key.
- N10: BR14 revised. `missingPrerequisites(key, held)` keeps the scoped match for every
  dependent except the four master keys; for them only `warehouse:read` itself meets it. The
  Role save (T32) calls the BR17 check of N9 before its transaction, next to the key form check
  (`role.service.ts:168-175`), and answers 422 with "Kelola master gudang butuh cakupan Semua
  gudang.". The editor never sends that set, so the 422 is a backend guard only.
- N11: AC to task map (revision). T28: AC23, AC24 (resolver), BR14 revised (master keys), logic of AC32, AC33, AC35, AC36.
  T31: AC6–AC9, AC29, AC30, AB2, AB8. T32: AC31. T35: screen side of AC6–AC9, AC29. T36: editor
  side of AC16, AC23, AC24, AC26, AC32–AC36. T41: QA black box of AC29, AC32, AC34, AC35, and
  BB43. Every BR16–BR18 has an AC.
- N12: the panel "Gudang" is a new component, `warehouse-access-panel.tsx`, rendered by
  `permissions-dialog.tsx` for the merged scope (`permission-scopes.ts` returns one scope for
  `warehouse:` and `warehouse:read:` keys, `kind: "warehouse"`). `permission-scope-panel.tsx`
  loses only the Warehouse-only code that this change makes unused (the empty-warehouse text and
  the `perRecord` branch, when no other scope uses them). The editor hook gains one setter for
  the panel; `withPrerequisites` keeps working for the keys of other modules (AC24).
- N13: grep before the change: `apps/web/src` has no other caller of the master keys outside
  `features/warehouse/`; `apps/api/src/test` asserts scoped writes only in
  `warehouse.routes.test.ts` (L055, L174).

### Ownership (revision)

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | `claude:sonnet` (Main executor) | `feature/warehouse-access-scope` | `packages/shared/src/rbac/` | `apps/web/`, `apps/api/` |
| be | `claude:sonnet` | `feature/warehouse-access-scope-be2` (Orca worktree, from the contract SHA) | `apps/api/src/modules/application/warehouse/warehouse.route.ts`, `apps/api/src/modules/application/rbac/role/role.service.ts`, `apps/api/src/test/warehouse/`, `apps/api/src/test/rbac/`, `docs/reviews/2026-11-20-warehouse-access-scope-be-security.md` | `apps/web/`, `packages/`, `scripts/` |
| fe | `claude:sonnet` | `feature/warehouse-access-scope-fe2` (Orca worktree, from the contract SHA) | `apps/web/src/features/warehouse/components/`, `apps/web/src/features/rbac/permission/permission-scopes.ts`, `apps/web/src/features/rbac/role/`, `apps/web/src/test/warehouse/components/`, `apps/web/src/test/rbac/`, `docs/reviews/2026-11-20-warehouse-access-scope-fe-security.md` | `apps/api/`, `packages/` |
| docs | session that talks to the user | `feature/warehouse-access-scope`, after the tracks | `docs/modules/`, `docs/prd/README.md`, the plan's ledger | `apps/*/src/`, `packages/` |
| qa | session that talks to the user | `feature/warehouse-access-scope`, after the records commit | `docs/qa/2026-11-20-warehouse-access-scope.md`, its review records, the plan's ledger | `apps/`, `packages/`, `docs/modules/` |

### Execution Context (revision)

- Execution mode: `1` (Full execution; user, start bundle 2026-11-22)
- Transport: `orca`
- Orchestrator: `claude:opus-5-5` (this session)
- Main executor (contract): `claude:sonnet`
- Parallel executors: `be = claude:sonnet; fe = claude:sonnet`
- Doc reviewer: `codex:gpt-6-luna`, effort `high` (one DESIGN+PLAN review of the revision)
- Code reviewer: `codex:gpt-6-luna`, effort `medium`
- Review cap: 5 per stage
- Finish: stop before push (the branch already has PR #391; push waits for the user)
- GitHub tracking: `no`
- Team mode: `solo`
- Positions: `SA=Mikael Aditya N; ARC=Mikael Aditya N; BE=Mikael Aditya N; FE=Mikael Aditya N; QA=Mikael Aditya N`
- QA report: `docs/qa/2026-11-20-warehouse-access-scope.md` (black box AC1–AC36, white box BR1–BR18; live rerun on `flamboyan_qa391`)
- Contract SHA: `88ee3f92a`
- Fork SHA (track worktrees start here): `88ee3f92a`
- Run: Orca `run_0f38c54808f2`; worktrees `/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/whscope-be2` (`feature/warehouse-access-scope-be2`), `/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/whscope-fe2` (`feature/warehouse-access-scope-fe2`)
- Test slot `be`: `flamboyan_whscope_be2_test`, `REDIS_DB` 11 (dev `flamboyan_whscope_be2`, `REDIS_DB` 12); both indexes empty and in no `.env` on 2026-11-22
- Environment: `flamboyan_whscope_be_test` no longer exists and this worktree has no `apps/api/.env.test` (checked 2026-11-21). Before T31, create `flamboyan_whscope_be_test`, run `bun run --cwd apps/api test:setup`, and write `.env.test` with `REDIS_DB` 11 (empty on 2026-11-21; never 2 or 13). The live QA stack (API :3000, web :3001, Redis :6380, `flamboyan_qa391`) stays up for T41

## Revision 2026-11-22: QA findings

Tier: Standard follow-up on the same branch and PR #391. User request: "fixed semua catatan
temuan anda" (2026-11-22). No contract, schema, endpoint, or permission key change.

### Change brief

The QA report keeps low and info findings open (`docs/qa/2026-11-20-warehouse-access-scope.md` →
Findings). This revision fixes each one that has a cause in code or docs:

- Q1: the Stok table row id is `code`. An RM code is its barcode or else its slug, so two rows
  can share it. The row id becomes the row index plus the code.
- Q6: the Stok section shows the English rate limiter message for a 429. It shows an Indonesian
  text instead.
- Q7: without `period_month` in the URL, a failed request leaves the period picker at "Pilih
  Periode". The placeholder becomes "Bulan ini", the API default (`api.md` → Query).
- Q8: the editor marks a Warehouse key "Tidak bisa didelegasikan" only after the tick, and
  Simpan stays enabled until the server refuses. The mark shows before the tick, an unticked
  blocked checkbox is disabled, and Simpan is disabled while an added key cannot be delegated.
  The server checks only added keys (`apps/api/src/lib/rbac/role-assignment.ts:118`), so a saved
  key does not block.
- Q9: the detail sets no page title ("ERP > ERP"); the pager icon buttons have no
  `aria-label`; the Warehouse list toolbar row does not wrap at the `md` breakpoint, so `main`
  scrolls sideways between 768 px and 1279 px.
- Q13: `apps/api/docs/ERROR_HANDLING.md` lists only `TOO_MANY_REQUESTS` for 429. It gains the
  two codes of the rate limiter middleware. The code stays: the integration OpenAPI publishes
  `RATE_LIMIT_EXCEEDED` as stable (`apps/api/src/lib/integration-openapi.ts:289`).

Not fixed here, with the reason:

- Q10 (data): RM stock rows in the FG-only Warehouse `gfg-sby` come from stock data, not from
  this module. A correction changes stock data and needs the data owner.
- Q11: every `requirePerm` refusal uses "Permission required: <key>". A change touches every
  module and the tests that assert the text (purchase, qc, forecast). The warehouse screens hide
  the buttons, so a user does not see it there. It needs its own change.
- The same toolbar row without wrap is in seven other list screens (outlet, supplier fragrance,
  FG and RM stock). Only the Warehouse list is in this module.

### Tasks (revision 2)

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T45 | fe | FE | component | `apps/web/src/features/warehouse/stock/components/stock-section.tsx`, `apps/web/src/test/warehouse/stock/stock-section.test.tsx` | `frontend-ui`, `frontend-testing` | FU01, FD08 | `bunx vitest run --config vitest.ui.config.ts src/test/warehouse/stock/stock-section.test.tsx` (fails first: Q6 text, Q7 placeholder, Q1 two rows with one code) | – |
| T46 | fe | FE | hook + component | `apps/web/src/features/rbac/role/use.permission-editor.ts`, `apps/web/src/features/rbac/role/components/permissions-dialog.tsx`, `apps/web/src/features/rbac/role/components/warehouse-access-panel.tsx`, `apps/web/src/test/rbac/` | `frontend-auth`, `frontend-testing` | FS01, FQ03 | `bunx vitest run --config vitest.ui.config.ts src/test/rbac/` and `bunx vitest run --config vitest.logic.config.ts src/test/rbac/use.permission-editor.test.tsx` (fails first: mark before the tick, disabled checkbox, Simpan blocked for an added key only) | – |
| T47 | fe | FE | component | `apps/web/src/features/warehouse/components/detail.tsx`, `apps/web/src/features/warehouse/components/index.tsx`, `apps/web/src/components/ui/table/data-table-pagination.tsx`, their tests | `frontend-ui`, `frontend-testing` | FU05 | Detail and pager tests fail first; the list overflow is measured in the browser: `main` `scrollWidth` equals `clientWidth` from 700 px to 1440 px | – |
| T48 | docs | FE, BE | docs | `docs/modules/warehouse/access-scope/ui.md`, `apps/api/docs/ERROR_HANDLING.md` | `module-documentation` | – | Text matches the code of T45–T47 and `rate.limit.ts` | T45–T47 |
| T49 | review | – | CODE review | `docs/reviews/2026-11-22-warehouse-access-scope-qa-fixes-code-r1.md` | `.agents/prompt-review.md` | – | `codex:gpt-6-luna` read-only on `git diff 872863788..HEAD`; loop to `APPROVED` | T48 |
| T50 | verify | FE | verify | – | `frontend-verify` | – | Web gate, full `test:ui`, `check:security`, `check-parity --strict` on the final commit | T49 |
| T51 | qa | QA | live rerun | `docs/qa/2026-11-20-warehouse-access-scope.md` | none | – | Live Orca browser rerun of BB35, BB36, BB38, the list at several widths, the detail title, and the pager; findings Q1, Q6–Q9, Q13 closed with their commit | T50 |

## Ledger

Format and writer: `docs/ai-development-flow.md` §7.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:fable | – → `2d099a8fc` | `feature-discovery` Definition of Ready | pass | README `## Ready`: 13 rules and 20 examples at Ready, 5 ASSUMPTION rows; every rejecting rule has a negative AC |
| hand-off SA | T3 | claude:fable | `2d099a8fc` → `37e565aca` | – | done | Next ARC (Mikael Aditya N); `ui.md` requirements written in `37e565aca` |
| review-DESIGN | r1 | codex:gpt-6-luna (high) | `37e565aca` | `codex exec -s read-only` | REVISE, 1 high, 2 medium, 2 low | `docs/reviews/2026-11-20-warehouse-access-scope-design-r1.md`; all accepted, fixed in `39775aad8` |
| review-DESIGN | r2 | codex:gpt-6-luna (high) | `39775aad8` | `codex exec -s read-only`, delta `37e565aca..39775aad8` | APPROVED, 0 high, 0 medium, 1 low | `docs/reviews/2026-11-20-warehouse-access-scope-design-r2.md`; the low finding is fixed (AC28) in the plan commit |
| review-PLAN | r1 | codex:gpt-6-luna (high) | `171b316fd` | `codex exec -s read-only` | REVISE, 0 high, 2 medium | `docs/reviews/2026-11-20-warehouse-access-scope-plan-r1.md`; both accepted and fixed in the next commit |
| review-PLAN | r2 | codex:gpt-6-luna (high) | `5575914ac` | `codex exec -s read-only`, delta `171b316fd..5575914ac` | APPROVED, 0 findings | `docs/reviews/2026-11-20-warehouse-access-scope-plan-r2.md` |
| self-review ARC | – | claude:fable | `5575914ac` | `feature-plan` checklist | pass | Every task has Owner, REQUIRED SKILL, Rules, Verification; no path in two tracks; every AC1–AC28 maps to a task (N6); every endpoint in `api.md` has a consumer; no `fe` task before T6 |
| start bundle | – | user | `9767445ef` | – | approved | Module docs and plan approved as one set; execution mode 1; executors contract, be, fe = `claude:sonnet` (roster answers) |
| readiness | smoke | claude:sonnet (Claude 2.1.329, Orca 1.4.266) | `6057f3a06` | `orca orchestration worker-start`, worker probe (`transports.md` §4) in `/private/tmp/warehouse-access-scope/probe` | pass | Dispatch `ctx_3691ad1a668e`: file, `bun --version` 1.3.14, `git status`, `pg_isready`, `redis-cli ping`, two commits, `worker_done`; probe worktree and branch removed |
| readiness | env | claude:fable | `6057f3a06` | `createdb flamboyan_whscope_be`, `createdb flamboyan_whscope_be_test`; `redis-cli -n 9 dbsize` = 0, `-n 11` = 0; `bunx prisma generate`, `bun run --cwd apps/api build` in the feature worktree | 0 | `apps/api/dist/rpc.d.ts` exists |
| contract | T4 | claude:sonnet | `d654a2ea1` → `30477494e` | `orca orchestration worker-start` dispatch `ctx_551c1d043e70`; worker: `bun test src/rbac src/warehouse`, `bun run --cwd packages/shared gate`, api and web `typecheck:heap`, `bun run check:parity` | succeeded | Worker report: shared gate 1609 pass, both type checks and parity green, RED then GREEN per test group. Orchestrator rerun of `bun test src/rbac src/warehouse`: 123 pass, 0 fail. Code read: `scoped-keys.ts`, the resolver, `stock.schema.ts`; slug pattern matches `normalizeSlug`, and 0 of 6 development Warehouses fail it |
| hand-off ARC | T6 | claude:fable | `30477494e` | – | done | Contract SHA `30477494e`; next BE and FE (Mikael Aditya N); worktrees `ERP-FLAMBOYAN-whscope-be`, `ERP-FLAMBOYAN-whscope-fe` |
| incident | env | claude:fable | `30477494e` | `env DATABASE_URL=<be .env url> bunx prisma migrate deploy` in the `-be` worktree | wrong target | The main checkout `.env` points at a remote Prisma Postgres host (`db.prisma.io`, database `postgres`), not at a local database. The setup script replaced only the database name, so the deploy created the schema (132 migrations, no data) in a new remote database `flamboyan_whscope_be` on that host. The user's `postgres` database there was not a target of any command. Fixed: the `-be` `.env` now points at the local `flamboyan_whscope_be` (127.0.0.1), migrated there (132). The remote database is left in place; dropping it waits for the user |
| be | T7 | claude:sonnet | `30477494e` → `1824f17dd` | `bun run --cwd apps/api test src/test/middleware/permission.test.ts` | pass (worker) | `requirePerm(key, { scoped })`; BSEC001 unchanged |
| be | T8 | claude:sonnet | `1824f17dd` → `cab375c87` | `bun run --cwd apps/api test src/test/warehouse/` | pass (worker) | Orchestrator read the route test list: AC1–AC9, AC17, AC18, AC20, AC22, AB1–AB3, AB6 each have a named case |
| be | T9 | claude:sonnet | `cab375c87` → `9a91e73f2` | `bun run --cwd apps/api test src/test/warehouse/stock/`, `bun run --cwd apps/api build` | pass (worker) | `GET /warehouse/:slug/stock` with the scope check and a read rate limit |
| be | T10 | claude:sonnet | `9a91e73f2` → `c6b49d176` | `bun run --cwd apps/api test src/test/rbac/` | pass (worker) | Orchestrator read the diff: form check, `assertWarehouseKeysActive` with `FOR SHARE`, delegation in `missingPermissions`; AC15, AC16, AC21, AC25–AC28 cases named |
| be | T11 security checkpoint | claude:sonnet | `c6b49d176` → `ca9b9aa18` | `backend-security-review` | checkpoint, 0 must-fix, 3 should-fix | Evidence file on the track branch. Dispositions: F1 (default scope) accepted, ownership extended to six test call sites; F2 (float totals) accepted; F3 (a write key without a read key now gets 404) accepted as a release note, no code; F4 accepted by design; F6 (AB7 removal assertion) accepted. `check:arch` N1 timed out at 120 s under host load; rerun in the continuation |
| be | continuation | claude:sonnet | `ca9b9aa18` → `747585df0` | dispatch `ctx_efbb6e834d8b`: F1 `a694fa258`, F2 `512e24a0b`, F6 `87cab1d1b`, evidence `747585df0` | succeeded | Worker: conventions 0 error, arch 31 pass (N1 passes), typecheck clean, warehouse 71, rbac 151, permission 19, auth 23, six touched files, parity 0. Orchestrator rerun of `bun run --cwd apps/api test src/test/warehouse/`: 71 pass, 0 fail |
| review-CODE fe | r1 | codex:gpt-6-luna (medium) | `591af6243` | three read-only slices, diff `30477494e..591af6243` | REVISE, 1 high (FD08), 1 low | `docs/reviews/2026-11-20-warehouse-access-scope-code-fe-r1.md`; both accepted |
| fe | continuation | claude:sonnet | `a91448b79` → `591af6243` | dispatch `ctx_cbdc14129009`: Finding 1 fix `5d2b77540`, evidence PASS; web gate (3041 logic tests), `test:ui` warehouse and rbac (44 pass), `verify-greps` no hit, `check:parity` 0 error | succeeded | Orchestrator rerun of `test:logic` for `require-permission` and `permission-selection`: 44 pass |
| fe | fix r1 | claude:sonnet | `591af6243` → `251392683` | follow-up dispatch `ctx_11ad6339914d` never started (`agent_not_in_foreground`, the earlier terminal had closed); released; retry of the same task as dispatch `ctx_d8a5ba34b10e` | succeeded | Web gate (3042 logic tests), `test:ui` warehouse and rbac (44 pass), `verify-greps` no hit, `check:parity` 0 error. No code effect from the failed start |
| review-CODE fe | r2 | codex:gpt-6-luna (medium) | `251392683` | read-only, delta `591af6243..251392683`, new session | APPROVED, 0 findings | `docs/reviews/2026-11-20-warehouse-access-scope-code-fe-r2.md`; the fe track is settled and reviewed |
| fe | T13 | claude:sonnet | `30477494e` → `12b91a87b` | `bun run --cwd apps/web test:logic src/test/auth/require-permission.test.ts src/test/layout/sidebar.permissions.test.ts` | pass (worker) | RED then GREEN in the worker report; menu and guards accept `warehouse:read` or one scoped key |
| fe | T14 | claude:sonnet | `12b91a87b` → `251fb008b` | `bun run --cwd apps/web test:logic src/test/warehouse/stock` | pass (worker) | Orchestrator read `stock.service.test.ts`: exact call list, slug encoding, schema parse, 502 on a bad body |
| fe | T15 | claude:sonnet | `251fb008b` → `da127afc7` | `bun run --cwd apps/web test:ui src/test/warehouse` | pass (worker) | Section tests: HOLD only on RM, totals, empty, no-match, error, 429 states |
| fe | T16 | claude:sonnet | `da127afc7` → `3b17789a7` | rbac logic and UI tests of the plan row | pass (worker) | Orchestrator read the diff of `permission-selection.ts`, `permission-scopes.ts`, `permissions-dialog.tsx`: BR14 through `missingPrerequisites`, BR15 through `canDelegatePermission`, AC25–AC28 dialog cases |
| fe | T17 security checkpoint | claude:sonnet | `3b17789a7` → `a91448b79` | `frontend-security-review`; web gate (3035 logic tests), `verify-greps` no hit | checkpoint, 1 low | `docs/reviews/2026-11-20-warehouse-access-scope-fe-security.md` (on the track branch): Finding 1 (detail guard accepts any Warehouse key) accepted by the orchestrator |
| review-CODE be | r1 | codex:gpt-6-luna (medium) | `747585df0` | three read-only slices, diff `30477494e..747585df0` | REVISE, 0 high, 2 medium, 1 low | `docs/reviews/2026-11-20-warehouse-access-scope-code-be-r1.md`; all accepted |
| be | fix r1 | claude:sonnet | `747585df0` → `e8442b543` | follow-up dispatch `ctx_05341c5ac49b`: `1558ee782` (trash re-check under the lock), `f176c13ee` (401 and 403 per route), `f48d1014c` and `e8442b543` (stock tie-break by item id) | succeeded | Worker: conventions 0 error, arch 31 pass, typecheck clean, warehouse 87, rbac 151, permission 19, parity 0; RED then GREEN per fix. One turn ended on an API error when the machine slept; it resumed after a `send`. The worker killed a `check-conventions` process of the `arrival-sj-be` worktree under host load (outside its track; lesson pending) |
| review-CODE be | r2 | codex:gpt-6-luna (medium) | `e8442b543` | read-only, delta `747585df0..e8442b543`, new session | APPROVED, 0 findings | `docs/reviews/2026-11-20-warehouse-access-scope-code-be-r2.md`; the be track is settled and reviewed |
| integration | merge | claude:fable | `0d2b6cea9` → `8bad6b6df` | `git merge --no-ff feature/warehouse-access-scope-be`, then `-fe` | 0, no conflict | Merge commits `0b32b81de`, `8bad6b6df` |
| docs | T19 | claude:fable | `8bad6b6df` → `aeef654e5` | `bun run --cwd apps/api postman:validate`; `git diff --check` | 0 | Module docs `implemented`, release notes (F3), ADR 0008 `Accepted`, product context entry, PRD row `qa`, Postman item "Stock of one Warehouse" (64 added lines, 0 removed) |
| hand-off ARC | T20 | claude:fable | `aeef654e5` | – | done | Records commit `aeef654e5`; next QA (Mikael Aditya N) |
| review-CODE branch | r1 | codex:gpt-6-luna (medium) | `aeef654e5` | three read-only slices, base `ee56c6dbd` | APPROVED, 0 high, 0 medium, 3 low | `docs/reviews/2026-11-20-warehouse-access-scope-code-branch-r1.md`; two doc findings fixed in `96e2977f0`; one accepted risk (duplicate table row id for RM rows with an equal code) |
| review-CODE branch | r2 | codex:gpt-6-luna (medium) | `96e2977f0` | read-only, delta `aeef654e5..96e2977f0` (`docs/modules` only) | APPROVED, 0 findings | `docs/reviews/2026-11-20-warehouse-access-scope-code-branch-r2.md` |
| baseline | verify | claude:fable | `aeef654e5` | `bun run check:bun`; `bun run --cwd apps/api build`; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate`; `bun run --cwd packages/shared gate`; `bun scripts/check-parity.ts --strict`; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate`; `bun run --cwd apps/web test:ui`; `bun run --cwd apps/web build` | 0 for all eight | Log: `/private/tmp/warehouse-access-scope/baseline.log`. Test slot `flamboyan_whscope_be_test`, `REDIS_DB` 11 |
| baseline | api suite | claude:fable | `aeef654e5` | `bun run --cwd apps/api test` | 1: 6501 pass, 7 fail, 2 errors between tests | NOT GREEN. The 7 failures are in 5 files that the branch does not touch (`git diff --stat ee56c6dbd..HEAD` is empty for the integration, forecast, and purchase modules and their tests). A second full suite ran at the same time from the `fix-Purcahse-QC` worktree (not this run). Every warehouse, rbac, permission, and auth test passed inside the suite |
| baseline | rerun alone | claude:fable | `ec89391a7` | `bun run --cwd apps/api test <file>` for each of the 5 files | 4 files exit 0; 1 file exit 1 | Pass alone: `forecast/rm/rm-issuance-order.test.ts` (5), `forecast/rm/rm-planning.paired-stock.report.test.ts` (6), `purchase/po/candidates/candidates.service.test.ts` (26), `forecast/discontinue/material-report.service.test.ts` (5). Still fails alone, twice: `integration/forecast-group.service.test.ts` → "member caps (BR14, N5) … (AC19)", Postgres `57014` statement timeout, host load average 22. Not compared with `main` in this run |
| baseline | security | claude:fable | `ec89391a7` | `bun run check:security -- --base ee56c6dbd --head HEAD` | 0 | `security-quality: PASS (96 changed files, 2 security scope(s))` |
| qa | T21–T23 | claude:fable | `ec89391a7` → next commit | QA report written from the route, service, and UI tests | PENDING | `docs/qa/2026-11-20-warehouse-access-scope.md`: BB1–BB30 PASS (API cases by route tests), BB31–BB39 wait for the user (web and 429), WB1–WB16 PASS, 0 high or medium finding. `self-review QA`: every AC1–AC28 has a BB case, every BR1–BR15 has a WB row, every finding has a status |
| baseline | rerun at low load | claude:fable | `f44baa257` | `bun run --cwd apps/api test src/test/integration/forecast-group.service.test.ts` on this branch, and on the base `ee56c6dbd` in a scratch worktree with the same test slot | 0 on both | Host load 3: 18 pass, 0 fail on the base and on the branch. The earlier failures at load 22 match L201 (statement timeout under host load). No new lesson: L201 holds the rule |
| lessons | close-out | claude:fable | `f44baa257` → next commit | `bun .agents/skills/lessons-learned/scripts/lessons.ts check` | 0 | New: L218 (ledger row `incident`), L219 (row `be fix r1`, foreign process killed), L220 (row `fe fix r1`, failed follow-up start). Accepted review findings: DESIGN r1 F1–F3 and PLAN r1 F1 are `no lesson` (one design gap, noted as a candidate in the r1 record); CODE fe r1 FD08 and CODE be r1 T02 are `no lesson` (rules the catalogs already state); CODE be r1 D12 is `no lesson` (a race that predates the branch). Guards of L218–L220 are "none yet": their skill lines wait for the next fold |
| review-CODE branch | r3 | codex:gpt-6-luna (medium) | `fb4be4f0c` | read-only, delta `96e2977f0..fb4be4f0c` (`docs/prd`, `docs/lessons`) | APPROVED, 0 findings | `docs/reviews/2026-11-20-warehouse-access-scope-code-branch-r3.md`; the approval covers the head code and docs |
| verify final | api suite | claude:fable | `ad29c56aa` | `bun run --cwd apps/api test` at host load 3 | 1: 6504 pass, 4 fail | NOT GREEN. Failures: `forecast/discontinue/material-report.service.test.ts` (50,000-row CSV case, 187 s against the 60 s limit), then `forecast/rm/rm-issuance-order.test.ts` (1) and `forecast/rm/rm-planning.paired-stock.report.test.ts` (2), all timeouts. The branch does not touch these files or the forecast module. Each file passed alone (row `rerun alone`). Readiness is `Implementation complete`: the local full verify is not green; CI `backend-integration` decides |
| finish | readiness | claude:fable | `ad29c56aa` | `bun scripts/check-protected-branch.ts`, `bun scripts/check-commit-msg.ts --range ee56c6dbd..HEAD`, `bun run check:security`, `bun scripts/check-parity.ts --strict`, `bun run check:bun` | 0 for all five | Level: Implementation complete. Not done: local API suite red in 3 forecast files; black box BB31–BB39 not signed by the user. Push and draft PR on the user go-ahead of 2026-11-21 |
| self-review SA (revision) | T26 | claude:opus-5-5 | `761d6f955` → `10ff1ea10` | `feature-discovery` Definition of Ready, `feature-design` step 6 part A | pass | 18 rules, 36 examples; BR16–BR18 each have an AC, BR17 has the negative AC31 and AC34; every new `ui.md` element names its AC; 2 new ASSUMPTION rows |
| hand-off SA (revision) | T27 | claude:opus-5-5 | `10ff1ea10` | – | done | Next ARC (Mikael Aditya N) |
| review-DESIGN+PLAN (revision) | r1 | codex:gpt-6-luna (high) | `ebf7f75e1` | `codex exec -s read-only` | REVISE, 1 medium | `docs/reviews/2026-11-21-warehouse-access-scope-revision-designplan-r1.md`; accepted, fixed in `a0b19c161` (AC24 on the PO key path) |
| review-DESIGN+PLAN (revision) | r2 | codex:gpt-6-luna (high) | `a0b19c161` | `codex exec -s read-only`, delta `ebf7f75e1..a0b19c161` | REVISE, 1 medium | `docs/reviews/2026-11-21-warehouse-access-scope-revision-designplan-r2.md`; accepted, fixed in `0ede965f7` (AC24 UI case in T36) |
| review-DESIGN+PLAN (revision) | r3 | codex:gpt-6-luna (high) | `0ede965f7` | `codex exec -s read-only`, delta `a0b19c161..0ede965f7` | APPROVED, 0 findings | `docs/reviews/2026-11-21-warehouse-access-scope-revision-designplan-r3.md` |
| self-review ARC (revision) | T29 | claude:opus-5-5 | `0ede965f7` | `feature-plan` checklist | pass | Every T25–T44 row has Owner, REQUIRED SKILL, Rules, Verification; groups in hand-off order with self-review and hand-off rows; no path in two tracks; AC6–AC9, AC23, AC24, AC29–AC36 and BR6, BR7, BR14, BR16–BR18 map to a task (N11); web test paths match `test:logic` (`.test.ts`, `use.*.test.tsx`) and `test:ui` (other `.test.tsx`) |
| start bundle (revision) | – | user | `b8106c110` | – | approved | Design delta and plan revision approved as one set; execution mode 1; transport orca; executors contract, be, fe = `claude:sonnet` |
| readiness (revision) | smoke | claude:sonnet (Claude 2.1.311, Orca 1.4.268) | `aafab0adf` | `orca orchestration worker-start` dispatch `ctx_1c8e925b9579` in `/private/tmp/warehouse-access-scope/probe2` | pass | File, `bun --version` 1.3.14, `git status`, `pg_isready`, `redis-cli ping`, two commits (`fe3cceaad`, `7d2a9b07f`), `worker_done`; probe worktree and branch removed |
| contract | T28 | claude:sonnet | `aafab0adf` → `88ee3f92a` | dispatch `ctx_49dedeba8c76`; worker: `bun test src/rbac/warehouse-access.test.ts src/rbac/permission-dependencies.test.ts`, `bun run --cwd packages/shared gate`, api and web typecheck, `bun run check:parity` | succeeded | RED then GREEN (46 pass); orchestrator rerun: 46 pass, 0 fail. Code read: `warehouse-access.ts` (keys of a choice, nearest choice, BR17 check), `missingPrerequisites` exact match for the four master keys. The worker used `sed -i` once against the spec and removed the `.bak` file; tree clean |
| hand-off ARC (revision) | T30 | claude:opus-5-5 | `88ee3f92a` | – | done | Contract SHA `88ee3f92a`; next BE and FE (Mikael Aditya N) |
| be | T31 | claude:sonnet | `88ee3f92a` → `c6970f118` | dispatch `ctx_e553fd182d25`; `bun run --cwd apps/api test src/test/warehouse/` | pass (worker) | Static `requirePerm("warehouse:read")` before the action key on the five master routes; cases AC6–AC9, AC29/AB8, AC30. Orchestrator rerun of `warehouse.routes.test.ts`: 35 pass, 0 fail |
| be | T32 | claude:sonnet | `c6970f118` → `aed55d383` | `bun run --cwd apps/api test src/test/rbac/` | pass (worker) | `holdsMasterKeyWithoutWarehouseRead` before the transaction, 422 "Kelola master gudang butuh cakupan Semua gudang."; AC31 and two 200 cases |
| be | T33 security checkpoint | claude:sonnet | `aed55d383` → `5de0c6860` | `backend-security-review`; warehouse 89, rbac 153, permission 19 pass; `apps/api gate` 0; `check:parity` 0 | PASS, 0 must-fix, 0 should-fix, 2 notes | Evidence section "Revision 2026-11-21". R1 (422 before the Role lookup) no change; R2 (legacy key set stays until the next save) accepted by design (BR17, BR18). No continuation needed: no finding to fix |
| review-CODE be (revision) | r1 | codex:gpt-6-luna (medium) | `5de0c6860` | `codex exec -s read-only`, diff `88ee3f92a..5de0c6860` | APPROVED, 0 findings | `docs/reviews/2026-11-21-warehouse-access-scope-revision-code-be-r1.md`; the be track is settled and reviewed |
| fe | T35 | claude:sonnet | `88ee3f92a` → `c3ee52c42` | dispatch `ctx_d37f8ec6a7ad`; `bun run --cwd apps/web test:ui src/test/warehouse/components` | pass (worker) | Master actions behind `warehouse:read` plus the action key (`<Can allOf>`, `hasAll`) in `index.tsx`, `detail.tsx`; new `warehouse-list.test.tsx` |
| fe | T36 | claude:sonnet | `c3ee52c42` → `20a03d0a1` | rbac logic and UI tests of the plan row | pass (worker) | `warehouse-access-panel.tsx`, merged scope in `permission-scopes.ts`, `setWarehouseAccess` and BR18 normalize in the editor hook; keys only through `@erp/shared/rbac/warehouse-access` |
| fe | T37 security checkpoint | claude:sonnet | `20a03d0a1` → `5abea1cd2` | `frontend-security-review`; web gate 0 (3056 tests), `test:ui` rbac and warehouse 0 (68 tests), `verify-greps` no hit, `check:parity` 0 | checkpoint, 1 low | Finding 1 (Cakupan change removes `warehouse:read` without the BR4 dependents confirm) accepted by the orchestrator, extended to "Gudang tertentu" with no Warehouse; continuation dispatch `ctx_67be146febe5` |
| fe | continuation | claude:sonnet | `5abea1cd2` → `958e55104` | dispatch `ctx_67be146febe5`: fix `52e89506b`, evidence `958e55104`; web gate 0 (3061 tests), `test:ui` 0 (68), `verify-greps` no hit, `check:parity` 0 | succeeded | Finding 1 fixed: a Cakupan change that removes a still-needed `warehouse:read` asks the BR4 confirm (both "Tidak ada akses" and "Gudang tertentu" without a Warehouse). RED 3 failed, then GREEN. Orchestrator rerun of `use.permission-editor.test.tsx`: 29 pass. Evidence `Status: PASS` |
| review-CODE fe (revision) | r1 | codex:gpt-6-luna (medium) | `958e55104` | `codex exec -s read-only`, diff `88ee3f92a..958e55104` | APPROVED, 0 findings | `docs/reviews/2026-11-21-warehouse-access-scope-revision-code-fe-r1.md`; the fe track is settled and reviewed |
| integration (revision) | merge | claude:opus-5-5 | `d510d2a1f` → `18c909b06` | `git merge --no-ff --no-edit feature/warehouse-access-scope-be2`, then `-fe2` | 0, no conflict | Merge commits `38c7582f2`, `18c909b06` |
| docs | T39 | claude:opus-5-5 | `18c909b06` → next commit | `git diff --check` | 0 | Revision items `implemented` in `docs/modules/warehouse/access-scope/` (README status line, BR rows, ui.md, api.md, flow.md) and `docs/modules/rbac/ui.md`; PRD row `implemented`. No Postman change: no endpoint or body changed |
| hand-off ARC (revision) | T40 | claude:opus-5-5 | records commit | – | done | Next QA (Mikael Aditya N) |
| review-CODE branch (revision) | r1 | codex:gpt-6-luna (medium) | `6e5ea5974` | `codex exec -s read-only`, diff `e8290f2ab..6e5ea5974 -- apps packages` | APPROVED, 0 findings | `docs/reviews/2026-11-21-warehouse-access-scope-revision-code-branch-r1.md` |
| baseline (revision) | verify | claude:opus-5-5 | `9680ccab8` | `/private/tmp/warehouse-access-scope/baseline-rev.sh`: check:bun, prisma generate, api build, api gate, shared gate, parity strict, web gate, web test:ui, web build, check:security, api suite (slot `flamboyan_whscope_be2_test`, `REDIS_DB` 11) | 1: `test:ui` 1 fail | All else 0: api suite 6511 pass 0 fail, web gate 3061 pass, `security-quality: PASS (114 changed files)`. `test:ui`: `src/test/reports/master-trash-tools.test.tsx` → "hasAll is not a function": the test mocks `usePermissions` with only `has`, and T35 calls `hasAll`. The fe track ran `test:ui` only for `src/test/rbac` and `src/test/warehouse`. Fix dispatch `ctx_184a8bfb6bcf` to the fe owner (test file only) |
| fe | fix baseline | claude:sonnet | `958e55104` → `148bf6e4e` | dispatch `ctx_184a8bfb6bcf`; worker: full `bun run --cwd apps/web test:ui` 2135 pass, web gate 3061 pass, `verify-greps` no hit | succeeded | Mock of `usePermissions` in `master-trash-tools.test.tsx` gains `hasAny` and `hasAll` with the same rule as `has`; RED then GREEN. Merged as `6b5d89622`. Orchestrator rerun of the file: 4 pass |
| review-CODE branch (revision) | r2 | codex:gpt-6-luna (medium) | `6b5d89622` | `codex exec -s read-only`, delta `958e55104..148bf6e4e` | REVISE, 1 high outside the delta | `docs/reviews/2026-11-21-warehouse-access-scope-revision-code-branch-r2.md`; delta accepted; F1 (master key toggle adds `warehouse:read`) rejected with evidence: no UI path (`permission-scopes.ts:59`, `permissions-dialog.tsx:125`, live QA), and the result is the BR17-valid state |
| review-CODE branch (revision) | r3 | codex:gpt-6-luna (medium) | `7a41e4d7d` | `codex exec -s read-only`, rejection check on the same code | APPROVED, 0 findings | `docs/reviews/2026-11-21-warehouse-access-scope-revision-code-branch-r3.md`; the review covers the head code |
| qa | T41 | claude:opus-5-5 | `6b5d89622` | live Orca browser and `curl` on `flamboyan_qa391` (new Redis 6380 after the machine restart; QA passwords reset in the clone) | pass | BB7, BB8, BB10, BB42, BB43 rerun PASS; BB44–BB52 PASS (AC24, AC29–AC36); Q4 closed. Screenshots in `/private/tmp/warehouse-access-scope/qa/` |
| qa | T42 | claude:opus-5-5 | `6b5d89622` | QA report white box | pass | WB6, WB7, WB14 revised; WB17–WB19 added for BR16–BR18; both evidence files PASS; CODE branch r3 APPROVED |
| self-review QA (revision) | T43 | claude:opus-5-5 | – | `docs/qa/README.md` checklist | pass | Every AC1–AC36 has a BB case; every BR1–BR18 has a WB row; every finding has a status (Q4, Q5 closed; Q11, Q12 added) |
| verify final (revision) | rerun | claude:opus-5-5 | `15558336a` | web gate; full `test:ui`; `check:security`; `check-parity --strict` (`/private/tmp/warehouse-access-scope/final-rev.log`) | 0 for all four | Web gate 3061 pass; `test:ui` 2135 pass; `security-quality: PASS (117 changed files)`; parity strict 0. API suite (6511 pass), api gate, shared gate, and web build keep the baseline at `9680ccab8`: later commits change only one web test file and docs |
| lessons (revision) | close-out | claude:opus-5-5 | `15558336a` | `bun .agents/skills/lessons-learned/scripts/lessons.ts check` | 0 | No new lesson. Baseline `test:ui` miss: L074 holds the rule (run every test that renders a changed hook user, in any folder); the cause is the fe track check row in `orchestrator/references/worker-spec.md` (`test:ui src/test/<module>`) and the spec of this run. Follow-up: that skill change needs a cross-model review. Worker `sed -i`: L110 holds; the spec named Edit. Machine restart wiped `/private/tmp` scratch: L094 holds; QA passwords reset in the clone. CODE branch r2 F1 rejected with evidence: no lesson |
| qa | full live run | claude:sonnet-5-5 | `f0e59a7fb` | live API script (101 checks) + hand probes (BB17, AB7) + Orca browser in a split pane, on `flamboyan_qa391` and Redis 6380; user request "jalankan QA live orca browser untuk semua QA" | pass | Every BB case ran live (BB1–BB52) and AB1–AB8: 101 of 101 API checks PASS (the first run counted BB23 wrong in the script, not in the product; fixed and rerun), all screen cases PASS. New finding Q13 (info: rate limiter 429 code differs from `ERROR_HANDLING.md`, not from this PR); `api.md` and BB36 now name `RATE_LIMIT_EXCEEDED`. Fixtures removed from the clone |
| fe | T45–T48 | claude:opus-5-5 | `c213d6723` | stock section, editor, detail and pager, list toolbar tests (red first, then green); web gate | pass | Stok section 15 pass, rbac and warehouse UI 75 pass, editor hook logic 30 pass; web gate exit 0 (3062 pass) after the unused `selected` prop of the panel was removed (tsc TS6133, one-step slip, no lesson) |
| review CODE r1 | T49 | codex:gpt-6-luna (medium) | `c213d6723` | `docs/reviews/2026-11-22-warehouse-access-scope-qa-fixes-code-r1.md` | REVISE | F1 low (doc: `RATE_LIMIT_BLOCKED` blocks the rate limit identity, not only an IP) accepted, fixed in `cd1ae2f56` |
| review CODE r2 | T49 | codex:gpt-6-luna (medium) | `cd1ae2f56` | `…-qa-fixes-code-r2.md` | APPROVED | No finding; Q10 and Q11 reasons confirmed |
| verify | T50 | claude:opus-5-5 | `c213d6723` | full `test:ui`; `check:security`; `check-parity --strict` (`/private/tmp/warehouse-access-scope/verify-q.log`) | pass | `test:ui` 2144 pass; `security-quality: PASS (121 changed files, 2 security scope(s))`; parity 0 error. `cd1ae2f56` changes only one doc line. No API code changed, so the API suite and gates keep the baseline at `9680ccab8` |
| qa | T51 | claude:opus-5-5 | `c213d6723` | live Orca browser and `curl` on `flamboyan_qa391`, Redis 6380 | pass | Q6, Q7 (429 text, "Bulan ini"), Q8 (mark before the tick, disabled checkbox, Simpan blocked for an added key only), Q9 (no sideways scroll from 700 px to 1440 px, page title, pager labels) PASS; Q1 by component test. The first width check with six parallel iframes raced the refresh token and hung the tab: lesson L221. No fixture added; both Roles unchanged |
| qa | sign-off | claude:opus-5-5 | `2e8d19415` | live walk-through in the Orca browser for the user (8 steps), on `flamboyan_qa391`, Redis 6380 | pass | All 8 steps PASS; both Roles unchanged. User: "sign off". QA report sign-off lines written |
| merge | origin/main | claude:opus-5-5 | `0566fed4d` | `git merge --no-ff --no-commit origin/main`; 15 files in conflict (SSO multi-app, #390) | pass | Resolved: permission list (catalog items + Warehouse items with level `view`, hard take 1000), Role save (scoped form check and BR17 before the transaction; `assertKeysValid` skips a valid scoped key), editor walkers on the API list with BR14, catalog-key delegation (AC52), lessons L202–L205 renumbered to L207–L210 (after the merge of #378: L218–L221). Gate fixes: N6 expects `RequirePermOptions`; duplicate imports from the auto-merge |
| verify | merge | claude:opus-5-5 | `0566fed4d` | shared gate; api gate; api build; web gate; `test:ui`; parity strict; `check:security`; api suite (slot `flamboyan_qa391_test`, private Redis 6380 DB 1) | pass | Shared 1658 pass; api gate 0 error; web gate 3088 pass; `test:ui` 2167 pass; parity 0 error; `security-quality: PASS (124 changed files)`. API suite 6563 pass, 1 fail: forecast group AC19 statement timeout under load (L201); the file passed on origin/main and then twice on the merge tree |
| review CODE merge r1 | merge | codex:gpt-6-luna (medium) | `0566fed4d` | `…-merge-main-code-r1.md` | APPROVED | No finding |
| qa | merge rerun | claude:opus-5-5 | `292974f17` | live Orca browser and `curl` on `flamboyan_qa391` (SSO migrations applied), Redis 6380; SSO catalog fixture added and removed | pass | API: permission list shape, AC31, AC21, AC16, AC52 (403), BR29 (422) PASS. Browser: BB38, AC52, AC36, AC34, AC32, AC35, AC24 PASS. Every editor session ended with Batal; the four QA Roles are unchanged |
| merge | origin/main (#378) | claude:opus-5-5 | `2a88b7ca0` | `git merge --no-ff --no-commit origin/main`; 2 files in conflict | pass | `sidebar.config.ts`: both import lines kept (scoped-key base and tracking access); the auto-merged filter checks `orScoped` and `allOf`. Lessons L207–L210 of this branch renumbered to L218–L221. No CODE review round: the resolution joins import lines and renumbers lessons only |
| verify | merge (#378) | claude:opus-5-5 | `2a88b7ca0` | shared gate; api gate; api build; web gate; `test:ui`; parity strict; `check:security`; api suite (slot `flamboyan_qa391_test`, private Redis 6380 DB 1) | pass | Shared 1724 pass; api gate 0 error; web gate 3483 pass; `test:ui` 2392 pass; parity 0 error; `security-quality: PASS (125 changed files)`; API suite 6827 pass, 0 fail |
