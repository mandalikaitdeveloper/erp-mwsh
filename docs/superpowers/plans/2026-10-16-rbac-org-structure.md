# RBAC Org Structure Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. When the Execution Context records `Executor: orchestrated-pipeline`, the `orchestrated-pipeline` skill owns dispatch.

**Goal:** Replace the flat Division → Position RBAC model with a Division tree, a reusable Position master with rank, and Role (Jabatan = Division × Position) that holds permissions, with an org-chart UI.

**Architecture:** One Prisma migration renames `positions` → `roles`, adds a new `positions` master and `divisions.parent_id`, and keeps every Account's effective access. New `@erp/shared` contracts under `rbac/{division,position,role,account}`. The API keeps the `rbac` module with four sub-features and one shared lib helper for Role assignment and delegation. The web app replaces the `/settings` tabs with an org chart (Bagan) and a sortable rank list (`@dnd-kit`).

**Tech Stack:** Bun, Hono, Prisma 7 (`@prisma/adapter-pg`), PostgreSQL advisory locks, Zod in `@erp/shared`, TanStack Start/Router/Query, React 19, shadcn UI, `@dnd-kit/core` + `@dnd-kit/sortable`, `bun test` (API/shared), Vitest (web).

**Spec:** `docs/superpowers/specs/2026-10-16-rbac-org-structure-design.md` (approved by the user on 2026-10-16 after spec review r1–r7; reviews in `docs/superpowers/reviews/2026-10-16-rbac-org-structure-spec-review-r*.md`).

## Execution Context
- Plan approval: approved by the user on 2026-10-16 (plan review r5 APPROVED at `12ca12af`; record `ee26d45a`).
- Execution mode: `1`
- Executor: `orchestrated-pipeline`
- Transport: `orca`
- BE executor: `claude:claude-opus-5-5`
- FE executor: `agy:gemini-3.8-flash-high`
- Reviewer: `codex:gpt-6-luna` (model_reasoning_effort=high)
- Review cap: 5
- Readiness result (2026-10-16 07:53Z): PASS. Coordinator runs in Orca pane `term_6e5e12b5-91ad-4b01-8315-675df9039635` (`ORCA_TERMINAL_HANDLE` set). Run `run_508cb7873b38`. Smoke `worker-start --agent claude --model claude-opus-5-5` in the feature worktree: `worker_done` succeeded (dispatch `ctx_0def8d072809`). Smoke `worker-start --agent antigravity --model gemini-3.8-flash-high`: `worker_done` succeeded with write access (dispatch `ctx_bef9a947440b`). Both released. Task 0 baseline: API `src/test/{rbac,user,auth,me}` 234 pass / 0 fail; web `test:logic` 1310 pass.

## Spec refinements recorded by the plan

These close gaps the spec leaves open. The plan review checks them.

1. **Auth response shapes do not change** (login `user`, refresh tokens only, `/api/auth/me` `account`; see D2). `role` stays the Role slug (string), `position` is `{ name, slug }` of the Position master, `division` is `{ name, slug }` of the Division. Old cached sessions keep parsing. The FE builds the display name `"<division.name> · <position.name>"`. The `/me` response changes (`account.position` → `account.role`), see Task 2.
2. **#108 is a prerequisite on this branch.** Task 0 merges `main` after PR #112 merges, or merges `origin/bugfix/rbac-assign-escalation` if PR #112 is still open when execution starts.
3. **Dedicated test database.** This branch changes the RBAC tables. Shared `flamboyan_test` stays on the old schema for other branches. This feature uses `flamboyan_rbac_test` and Redis DB `3` (Test slots).
4. **Seed test Staff Position is not system.** `src/test/setup.ts` today creates the `staff` Position with `is_system: true`. The delegation rules read `is_system` from the DB, so `TEST_STAFF_ID` must hold a non-system Role. Task 3 changes this and fixes every test that depended on it.

## Global Constraints

- Branch `feature/rbac-org-structure`, base and PR target `main`. Issue #109, milestone "RBAC Org Structure".
- Terms: UI "Divisi" = `Division`, "Posisi" = `Position`, "Jabatan" = `Role`. Do not use "Position" for the Division × Position pair anywhere in new code.
- All wire schemas live in `packages/shared/src/rbac/**`, `packages/shared/src/user/user.schema.ts`, `packages/shared/src/me/me.schema.ts`. BE schema files only `export *` (R005). FE imports from `@erp/shared/...` directly (F005).
- No `z.coerce.*` (R009/F007). Use `zQueryNumber`, `zQueryBool`, `zDate` from `packages/shared/src/lib/boundary.ts`.
- Permission keys: `system:division:manage`, `system:position:manage` ("Kelola posisi & urutan rank"), new `system:role:manage` ("Kelola jabatan & hak akses"), `system:account:assign`.
- `READ_ANY` = `requireAnyPerm("system:division:manage", "system:position:manage", "system:role:manage", "system:account:assign")`.
- Validation errors return 422 (`apps/api/src/lib/validator.ts`). Conflicts use `ConflictError(message, code)` → 409. System Position/Role guards → 403 (`ForbiddenError`). Invalid permission key → 422.
- Error codes: `DIVISION_CYCLE`, `POSITION_ORDER_STALE`, `ROLE_DIVISION_HIDDEN`.
- Advisory lock keys (constants in `apps/api/src/lib/rbac/locks.ts`): `DIVISION_TREE = 7_301_001`, `POSITION_ORDER = 7_301_002`, `RBAC_GRANT = 7_301_003`. Take them with `` tx.$executeRaw`SELECT pg_advisory_xact_lock(${KEY})` `` as the first statement of the `$transaction`.
- Lock order is fixed: `DIVISION_TREE` → `POSITION_ORDER` → `RBAC_GRANT`. A transaction takes only the locks it needs, always in this order (Division hide: TREE → GRANT; Role create: TREE → ORDER; assignment, permission update, Role delete: GRANT only).
- Actor permissions and `is_system` for delegation are read from the DB inside the transaction (spec §8). Token claims are used only by `requirePerm`.
- Every mutation handler calls `logActivity` (R002). ≥2 mutations → `$transaction` (R003).
- Raw SQL: tagged templates only. No `$queryRawUnsafe`.
- No cross-feature service import (S1/FS1). Shared Role-assignment logic lives in `apps/api/src/lib/rbac/role-assignment.ts` and must not import `src/modules/**` (B1).
- UI: shadcn components only (DS-N01–N04). No native `<select>`, `<button>`, `<input>`, `title` tooltip, `window.confirm`. Light-only. UI text in Indonesian.
- Docs, comments, commits follow `docs/conventions/writing-standard.md` (ASD-STE100).
- Seeder `apps/api/prisma/seed-rbac.ts` contains no deployment data (no Supply Chain, PPIC, Mandalika, Flamboyan).
- Never run the migration against a non-test database from a worker. Production migration happens at deploy, after the dump check in Task 6.

## Review Focus

1. Two admins act at the same time: one adds key X to Role R, the other assigns an Account to R without holding X. Expect: never "assigned with X" (spec §8 `RBAC_GRANT`). Test in Task 9.
2. A Division is moved under its own descendant through two concurrent requests. Expect: one 409, no cycle in the DB. Test in Task 7.
3. An actor's key is revoked in the DB while the old token is still valid. Expect: the actor cannot delegate the key. Test in Task 9.
4. A user who holds only `system:account:assign` opens `/settings`. Expect: Bagan read-only with the Account list and "Assign Account", no edit controls, no rank tab. Test in Task 16 (gate helper) and browser check in Task 22.
5. A session cached before deploy (old `position`/`division` fields) loads the new web app. Expect: no crash, display name renders, `/me` refresh succeeds. Test in Task 14 (auth display helper).

## Test slots

| Owner | PostgreSQL | Redis db | Command scope | Handle / PID | Released |
|---|---|---|---|---|---|
| BE executor | `flamboyan_rbac_test` (localhost:5432) | 3 | `apps/api` tests, migration test | P1 `ctx_9f46cdd6ebd2`, P2 `ctx_c85f55a6eff5`/`ctx_1497fd840301`, fixes `ctx_e6eb1d0c258c`/`ctx_e262d8250f40` | Released 2026-10-16 (coordinator final suite done) |
| Coordinator (Task 6 dump check) | `flamboyan_rbac_dump_test` (local restore) | — | `scripts/rbac-migration-snapshot.ts` | Not run: user skipped the dump check (accepted risk) | — |
| Coordinator (P4) | `flamboyan_rbac_test`, after BE settles | 3 | root gate | | |

FE needs no PostgreSQL/Redis pair. Before any API runner, confirm `apps/api/.env.test` in the feature worktree resolves to `flamboyan_rbac_test` and `REDIS_DB=3`. If not, stop.

---
## File Structure

### Contract lock (Tasks 1–2)

| Path | Action | Responsibility | Track |
|---|---|---|---|
| `apps/api/prisma/schema.prisma` | Modify | `Division.parent_id`, `Position` master, `Role`, `Account.role_id` | Contract |
| `apps/api/prisma/migrations/20261016120000_rbac_org_structure/migration.sql` | Create | Non-destructive migration (spec §4) | Contract |
| `apps/api/src/test/migration/rbac-org-structure.migration.test.ts` | Create | Migration data test in a rolled-back schema | Contract |
| `packages/shared/src/rbac/permissions.ts` (+ `.test.ts`) | Modify | `system:role:manage`; new `position:manage` description | Contract |
| `packages/shared/src/rbac/division/division.schema.ts` (+ `.test.ts`) | Modify | `parent_id`, tree node schemas | Contract |
| `packages/shared/src/rbac/position/position.schema.ts` (+ `.test.ts`) | Replace | Position master, order request | Contract |
| `packages/shared/src/rbac/position/position-options.schema.ts` | Delete | Replaced by `role-options.schema.ts` | Contract |
| `packages/shared/src/rbac/role/role.schema.ts` (+ `.test.ts`) | Create | Role (Jabatan) contract | Contract |
| `packages/shared/src/rbac/role/role-options.schema.ts` | Create | Role option for selects | Contract |
| `packages/shared/src/rbac/account/account.schema.ts` (+ `.test.ts`) | Create | RBAC account list and assign contract | Contract |
| `packages/shared/src/user/user.schema.ts` (+ `.test.ts`) | Modify | `role_id`, `role` | Contract |
| `packages/shared/src/me/me.schema.ts` | Modify | `account.role` | Contract |

### Backend track


| Path | Action | Responsibility | Track |
|---|---|---|---|
| `apps/api/prisma/seed-data/rbac.ts` | Create | `seedRbac(client)`: generic, create-only RBAC base (spec §5) | BE |
| `apps/api/prisma/seed-rbac.ts` | Create | CLI for `db:seed:rbac` with the `SEED_TARGET_DB` guard | BE |
| `apps/api/prisma/seed.ts` | Modify | Call `seedRbac`, then dev fixtures (Division Purchasing, two Roles, dev accounts) | BE |
| `apps/api/prisma/seed-data/purchase-charge-categories.ts` | Modify | Grant the picker key on Role `staff-purchasing` (`client.role`) | BE |
| `apps/api/prisma/seed-charge-categories.ts` | Modify | Log text "position" → "role" | BE |
| `apps/api/package.json` | Modify | Script `db:seed:rbac` | BE |
| `apps/api/src/test/setup.ts` | Modify | Reseed RBAC base, non-system `staff` Role, test accounts | BE |
| `apps/api/src/test/fixtures/rbac.ts` | Create | Test helpers: `createRoleFixture`, `createAccountFixture`, `cleanupRbacFixtures` | BE |
| `apps/api/src/test/rbac/seed-rbac.test.ts` | Create | Seeder idempotency and skip rules | BE |
| `apps/api/src/test/master/charge-category/charge-category.seed.test.ts` | Modify | Use `prisma.role`; create Role `staff-purchasing` when missing | BE |
| `apps/api/src/lib/rbac/locks.ts` | Create | Advisory lock keys and `takeLock` | BE |
| `apps/api/src/lib/rbac/role-name.ts` | Create | `roleDisplayName` | BE |
| `apps/api/src/lib/rbac/slug.ts` | Create | `nextAvailableSlug`, `slugLookupPrefix` (suffix rule, spec §3 rules 4–5) | BE |
| `apps/api/src/lib/rbac/division-tree.ts` | Create | Pure `buildTree`, `descendantIds`, `wouldCreateCycle` | BE |
| `apps/api/src/lib/rbac/role-assignment.ts` | Create | `assertRoleAssignable`, `assertPermissionsDelegable`, `isProtectedRole`, `missingPermissions` | BE |
| `apps/api/src/test/lib/rbac-helpers.test.ts` | Create | Unit tests for the pure helpers | BE |
| `apps/api/src/test/lib/role-assignment.test.ts` | Create | DB tests for protection, delegation, row lock | BE |
| `apps/api/src/modules/auth/auth.service.ts` | Modify | Read `account.role`; token `role`/`is_system` from Role/Position; session shape unchanged | BE |
| `apps/api/src/modules/application/me/me.shared.ts` | Modify | `PROFILE_ACCOUNT_SELECT` with `role` | BE |
| `apps/api/src/modules/application/me/me.service.ts` | Modify | Profile `account.role` per `me.schema` | BE |
| `apps/api/src/modules/application/master/user/user.service.ts` | Modify | Filter `role.position.is_system = false`, not `developer` | BE |
| `apps/api/src/test/auth/auth.service.test.ts` | Modify | Role fixtures, claim and refresh tests | BE |
| `apps/api/src/test/auth/auth.route.test.ts` | Modify | Role fixture | BE |
| `apps/api/src/test/me/me.service.test.ts` | Modify | Role fixture and `account.role` assertion | BE |
| `apps/api/src/test/me/me.route.test.ts` | Modify | Role fixture | BE |
| `apps/api/src/test/me/address/address.route.test.ts` | Modify | Role fixture | BE |
| `apps/api/src/test/me/address/address.service.test.ts` | Modify | Role fixture | BE |
| `apps/api/src/test/me/signature/signature.route.test.ts` | Modify | Role fixture | BE |
| `apps/api/src/test/me/signature/signature.service.test.ts` | Modify | Role fixture | BE |
| `apps/api/src/test/master/user/service.test.ts` | Modify | Role fixtures | BE |
| `apps/api/src/test/master/user/route.test.ts` | Modify | Role fixtures | BE |
| `apps/api/scripts/rbac-migration-snapshot.ts` | Create | Read-only snapshot and compare for the dump check | BE |
| `apps/api/src/test/scripts/rbac-migration-snapshot.test.ts` | Create | Unit tests for `compareSnapshots` | BE |
| `apps/api/src/modules/application/rbac/rbac.shared.ts` | Create | `READ_ANY` gate | BE |
| `apps/api/src/modules/application/rbac/rbac.route.ts` | Modify | Mount divisions, positions, roles, permissions, accounts; remove `/accounts/:id/position` | BE |
| `apps/api/src/modules/application/rbac/division/division.service.ts` | Replace | Tree, parent, cycle, sibling name, slug suffix, `DIVISION_TREE` lock | BE |
| `apps/api/src/modules/application/rbac/division/division.controller.ts` | Replace | Thin handlers incl. tree | BE |
| `apps/api/src/modules/application/rbac/division/division.route.ts` | Replace | Gates and validation | BE |
| `apps/api/src/modules/application/rbac/position/position.service.ts` | Replace | Position master, rank, order, `POSITION_ORDER` lock | BE |
| `apps/api/src/modules/application/rbac/position/position.controller.ts` | Replace | Thin handlers | BE |
| `apps/api/src/modules/application/rbac/position/position.route.ts` | Replace | Gates and validation | BE |
| `apps/api/src/modules/application/rbac/role/role.schema.ts` | Create | Re-export of `@erp/shared/rbac/role/role.schema` | BE |
| `apps/api/src/modules/application/rbac/role/role.service.ts` | Create | Role CRUD and permission update with delegation | BE |
| `apps/api/src/modules/application/rbac/role/role.controller.ts` | Create | Thin handlers | BE |
| `apps/api/src/modules/application/rbac/role/role.route.ts` | Create | Gates and validation | BE |
| `apps/api/src/modules/application/rbac/account/account.schema.ts` | Create | Re-export of `@erp/shared/rbac/account/account.schema` | BE |
| `apps/api/src/modules/application/rbac/account/account.service.ts` | Create | Account list and Role assignment | BE |
| `apps/api/src/modules/application/rbac/account/account.controller.ts` | Create | Thin handlers | BE |
| `apps/api/src/modules/application/rbac/account/account.route.ts` | Create | `GET /`, `PATCH /:id/role` | BE |
| `apps/api/src/modules/application/rbac/permission/permission.route.ts` | Modify | Gate `READ_ANY` | BE |
| `apps/api/src/modules/application/user/user.service.ts` | Modify | `role_id`, `listRoleOptions`, `changeRole`, helper in `RBAC_GRANT` tx | BE |
| `apps/api/src/modules/application/user/user.controller.ts` | Modify | Role handlers, actor id to `create` | BE |
| `apps/api/src/modules/application/user/user.route.ts` | Modify | `/role-options`, `/:id/role` | BE |
| `apps/api/src/test/rbac/division.service.test.ts` | Replace | Division service tests | BE |
| `apps/api/src/test/rbac/division.route.test.ts` | Replace | Division route tests incl. concurrent move | BE |
| `apps/api/src/test/rbac/position.service.test.ts` | Replace | Position service tests incl. concurrent create | BE |
| `apps/api/src/test/rbac/position.route.test.ts` | Replace | Position route tests | BE |
| `apps/api/src/test/rbac/role.service.test.ts` | Create | Role service tests | BE |
| `apps/api/src/test/rbac/role.route.test.ts` | Create | Role route tests incl. stale-token delegation | BE |
| `apps/api/src/test/rbac/account.route.test.ts` | Create | Account list/assign tests incl. concurrent grant and row lock | BE |
| `apps/api/src/test/rbac/rbac-access.route.test.ts` | Create | `account:assign`-only read 200 / mutation 403 | BE |
| `apps/api/src/test/rbac/account-position.route.test.ts` | Delete | Replaced by `account.route.test.ts` | BE |
| `apps/api/src/test/rbac/permission.route.test.ts` | Modify | `READ_ANY` gate | BE |
| `apps/api/src/test/user/user.service.test.ts` | Replace | Role fixtures, delegation, hidden Division | BE |
| `apps/api/src/test/user/user.route.test.ts` | Replace | Role routes, delegation on `POST /users` and `PATCH /:id/role` | BE |
| `apps/api/docs/application/rbac/README.md` | Modify | Module overview: four sub-features, gates, locks, error codes | BE |
| `apps/api/docs/application/rbac/frontend-integration.md` | Modify | Path mirror and index | BE |
| `apps/api/docs/application/rbac/division/README.md` | Modify | Tree, parent, rules, errors | BE |
| `apps/api/docs/application/rbac/division/frontend-integration.md` | Modify | Tree endpoint and errors | BE |
| `apps/api/docs/application/rbac/position/README.md` | Replace | Position master and rank | BE |
| `apps/api/docs/application/rbac/position/frontend-integration.md` | Replace | Order flow and `POSITION_ORDER_STALE` | BE |
| `apps/api/docs/application/rbac/role/README.md` | Create | Role endpoints and delegation | BE |
| `apps/api/docs/application/rbac/role/frontend-integration.md` | Create | Role FE notes | BE |
| `apps/api/docs/application/rbac/account/README.md` | Create | Account list and assign | BE |
| `apps/api/docs/application/rbac/account/frontend-integration.md` | Create | Assign flow FE notes | BE |
| `apps/api/docs/application/rbac/permission/README.md` | Modify | `READ_ANY` gate, `system:role:manage` | BE |
| `apps/api/docs/application/user/README.md` | Modify | `role_id`, `/role-options`, `/:id/role`, delegation | BE |
| `apps/api/docs/application/user/frontend-integration.md` | Modify | Same for FE | BE |
| `apps/api/docs/application/me/README.md` | Modify | `account.role` shape | BE |
| `apps/api/docs/application/master/user/README.md` | Modify | Filter on Role/Position | BE |
| `apps/api/docs/postman/erp-flamboyan.postman_collection.json` | Modify | RBAC folders Division/Position/Role/Permission/Account; User Management | BE |
| `docs/superpowers/reviews/2026-10-16-rbac-org-structure-be-security-evidence.md` | Create | BE security evidence (checkpoint) | BE |

---


### Frontend track


All paths are relative to the repository root. "Move" means `git mv` and then the edits that the task names.

| Path | Action | Responsibility | Track |
|---|---|---|---|
| `apps/web/package.json` | Modify | Add `@dnd-kit/core`, `@dnd-kit/sortable` | FE |
| `bun.lock` | Modify | Lockfile update from `bun add` | FE |
| `apps/web/src/features/auth/auth.schema.ts` | Modify | `AuthUser` comments: `role` = Role slug, `position` = Position master, `division` = Role Division (shape unchanged) | FE |
| `apps/web/src/features/auth/auth-display.ts` | Create | Pure `roleDisplayName(user)` that tolerates sessions cached before deploy | FE |
| `apps/web/src/components/layout/sidebar.tsx` | Modify | Show `roleDisplayName(user)` in place of the Role slug | FE |
| `apps/web/src/components/layout/topbar.tsx` | Modify | Show `roleDisplayName(user)` in place of the Role slug | FE |
| `apps/web/src/features/me/components/index.tsx` | Modify | Read `me.account.role.name` | FE |
| `apps/web/src/features/user/user.service.ts` | Modify | `role_id` filter, `changeRole` → `PATCH /users/:id/role` | FE |
| `apps/web/src/features/user/use.user.ts` | Modify | `changeRole` mutation, `roleId`/`setRole` table state (Task 14); `create` and `changeRole` also invalidate RBAC roots (Task 15) | FE |
| `apps/web/src/features/user/user.position.ts` | Delete | Replaced by `user.role.ts` | FE |
| `apps/web/src/features/user/user.role.ts` | Create | `GET /users/role-options`, query key, `useRoleOptions` | FE |
| `apps/web/src/features/user/components/index.tsx` | Modify | Role filter and `ChangeRoleDialog` | FE |
| `apps/web/src/features/user/components/table/columns.tsx` | Modify | `JABATAN` column, row action `role` | FE |
| `apps/web/src/features/user/components/dialogs/change-position.tsx` | Delete | Replaced by `change-role.tsx` | FE |
| `apps/web/src/features/user/components/dialogs/change-role.tsx` | Create | "Ganti Jabatan" dialog | FE |
| `apps/web/src/features/user/components/dialogs/create.tsx` | Modify | `role_id` field "Jabatan" | FE |
| `apps/web/src/features/rbac/rbac-keys.ts` | Create | RBAC query roots and `invalidateKeys` helper | FE |
| `apps/web/src/features/rbac/rbac-response.ts` | Create | `parseRbacResponse` (shared schema parse → `ApiClientError(502)`) | FE |
| `apps/web/src/features/rbac/rbac-error.ts` | Create | `apiErrorCode`, `POSITION_ORDER_STALE` | FE |
| `apps/web/src/features/rbac/rbac-access.ts` | Create | `RBAC_READ_PERMISSIONS`, pure `rbacAccess(perms, isSuperAdmin)` | FE |
| `apps/web/src/features/rbac/division/division.service.ts` | Modify | Rewrite: `list`, `tree`, `create`, `update`, `changeVisibility`, `hardDelete` | FE |
| `apps/web/src/features/rbac/division/division.queries.ts` | Modify | `tree` query (Task 15); `list` query removed (Task 18) | FE |
| `apps/web/src/features/rbac/division/use.division.ts` | Modify | `useDivisionTree`, `useFormDivision`, `useActionDivision`; `useDivisions` removed in Task 18 | FE |
| `apps/web/src/features/rbac/division/division-tree.ts` | Create | Pure tree helpers: flatten, find, path, parent options, search filter, collapse, chart nodes, role sort | FE |
| `apps/web/src/features/rbac/division/chart-zoom.ts` | Create | Pure zoom helpers: `stepZoom`, `fitZoom`, `zoomLabel` | FE |
| `apps/web/src/features/rbac/division/components/index.tsx` | Delete | Old `DivisionPanel` table (Task 18) | FE |
| `apps/web/src/features/rbac/division/components/division-create-dialog.tsx` | Create | Create a top-level Division or a sub-division | FE |
| `apps/web/src/features/rbac/division/components/org-chart-panel.tsx` | Create | Bagan tab: data, search, collapse, selection, sheets | FE |
| `apps/web/src/features/rbac/division/components/org-chart-toolbar.tsx` | Create | Search, "Lipat semua", "Divisi puncak" | FE |
| `apps/web/src/features/rbac/division/components/org-chart-canvas.tsx` | Create | Scroll area, CSS `scale` zoom, "Pas layar", drag-to-pan | FE |
| `apps/web/src/features/rbac/division/components/org-chart-node.tsx` | Create | Division box, connectors, `RoleList` | FE |
| `apps/web/src/features/rbac/division/components/org-tree-list.tsx` | Create | Collapsible tree list below `md` | FE |
| `apps/web/src/features/rbac/division/components/division-sheet.tsx` | Create | Division sheet: name, parent, Roles, sub-division, hide, delete | FE |
| `apps/web/src/features/rbac/position/position.service.ts` | Modify | Rewrite: `list`, `create`, `update`, `saveOrder`, `remove` | FE |
| `apps/web/src/features/rbac/position/position.queries.ts` | Modify | `list` query on the new contract | FE |
| `apps/web/src/features/rbac/position/use.position.ts` | Modify | `usePositions`, `useFormPosition`, `useActionPositionOrder`, `useActionPosition` | FE |
| `apps/web/src/features/rbac/position/rank-order.ts` | Create | Pure rank helpers: `moveRank`, `orderByIds`, `isOrderChanged`, `orderPayload` | FE |
| `apps/web/src/features/rbac/position/components/index.tsx` | Delete | Old `PositionPanel` | FE |
| `apps/web/src/features/rbac/position/components/position-form.tsx` | Delete | Old Position form (Division × name) | FE |
| `apps/web/src/features/rbac/position/components/rank-panel.tsx` | Create | "Posisi & Rank" tab: DnD list, create, save with confirmation | FE |
| `apps/web/src/features/rbac/position/components/rank-item.tsx` | Create | Sortable row: handle, rank, badges, "Ubah nama", cross-division switch, delete | FE |
| `apps/web/src/features/rbac/position/components/position-rename-dialog.tsx` | Create | "Ubah nama" dialog for a Position (Task 17) | FE |
| `apps/web/src/features/rbac/position/components/position-picker.tsx` | Create | Creatable Position select (Command in Popover) | FE |
| `apps/web/src/features/rbac/role/role.service.ts` | Create | `list`, `detail`, `create`, `updatePermissions`, `remove` | FE |
| `apps/web/src/features/rbac/role/role.queries.ts` | Create | `roleQueries.list`, `roleQueries.detail` | FE |
| `apps/web/src/features/rbac/role/use.role.ts` | Create | `useRole`, `useRoles`, `useFormRole`, `useActionRole` | FE |
| `apps/web/src/features/rbac/position/permission-selection.ts` → `apps/web/src/features/rbac/role/permission-selection.ts` | Move + Modify | Add `replacePermissionSelection` (Task 16) | FE |
| `apps/web/src/features/rbac/position/use.permission-editor.ts` → `apps/web/src/features/rbac/role/use.permission-editor.ts` | Move + Modify | Editor on Role (Task 15), `copyFrom` (Task 16) | FE |
| `apps/web/src/features/rbac/position/components/permissions-dialog.tsx` → `apps/web/src/features/rbac/role/components/permissions-dialog.tsx` | Move + Modify | Role editor (Task 15), copy picker (Task 19) | FE |
| `apps/web/src/features/rbac/position/components/permission-scope-panel.tsx` → `apps/web/src/features/rbac/role/components/permission-scope-panel.tsx` | Move | Unchanged content | FE |
| `apps/web/src/features/rbac/position/components/permission-navigation.tsx` → `apps/web/src/features/rbac/role/components/permission-navigation.tsx` | Move | Unchanged content | FE |
| `apps/web/src/features/rbac/position/components/permission-change-summary.tsx` → `apps/web/src/features/rbac/role/components/permission-change-summary.tsx` | Move + modify | Replace native `<details>` with shadcn `Collapsible` (DS-N02) | FE |
| `apps/web/src/features/rbac/role/components/copy-role-picker.tsx` | Create | "Salin dari Jabatan…" picker | FE |
| `apps/web/src/features/rbac/role/components/role-sheet.tsx` | Create | Role sheet | FE |
| `apps/web/src/features/rbac/role/components/permission-summary.tsx` | Create | Permission summary per scope | FE |
| `apps/web/src/features/rbac/role/components/role-account-section.tsx` | Create | Account list of a Role (behind `<Can>`) | FE |
| `apps/web/src/features/rbac/role/components/account-assign-picker.tsx` | Create | "Assign Account" picker | FE |
| `apps/web/src/features/rbac/account/account.service.ts` | Create | `list`, `assignRole` | FE |
| `apps/web/src/features/rbac/account/account.queries.ts` | Create | `rbacAccountQueries.list(accountScope, params)` | FE |
| `apps/web/src/features/rbac/account/use.account.ts` | Create | `useRbacAccounts`, `useActionRbacAccount` | FE |
| `apps/web/src/features/rbac/permission/permission.service.ts` | Modify | Comment: gate is `READ_ANY` | FE |
| `apps/web/src/features/rbac/components/index.tsx` | Modify | Tasks 15/17/18 mount steps; Task 20 final `RbacSettingsPage` | FE |
| `apps/web/src/components/layout/sidebar.config.ts` | Modify | `SYSTEM_ADMIN_PERMS` = 4 keys; label "Struktur Organisasi" | FE |
| `apps/web/src/app/(application)/settings/index.tsx` | Verify | No edit: guard already reads `SYSTEM_ADMIN_PERMS` | FE |
| `apps/web/src/test/auth/auth-display.test.ts` | Create | Review Focus 5 helper tests | FE |
| `apps/web/src/test/user/user.service.test.ts` | Modify | `role_id`, `changeRole` | FE |
| `apps/web/src/test/user/user.schema.test.ts` | Modify | Fixtures `role_id` / `role` | FE |
| `apps/web/src/test/user/user.role.test.ts` | Create | Role options service + mapping + key | FE |
| `apps/web/src/test/user/use.user.test.tsx` | Create + Modify | `changeRole` mutation + invalidation (Task 14); RBAC root invalidation for `create` and `changeRole` (Task 15) | FE |
| `apps/web/src/test/rbac/division.service.test.ts` | Modify | Rewrite for tree/parent contract | FE |
| `apps/web/src/test/rbac/position.service.test.ts` | Modify | Rewrite for Position master contract | FE |
| `apps/web/src/test/rbac/role.service.test.ts` | Create | Role service mapping | FE |
| `apps/web/src/test/rbac/account.service.test.ts` | Create | Account service mapping, field stripping | FE |
| `apps/web/src/test/rbac/rbac.queries.test.ts` | Create | Query keys | FE |
| `apps/web/src/test/rbac/rbac-error.test.ts` | Create | `apiErrorCode` | FE |
| `apps/web/src/test/rbac/use.rbac.test.tsx` | Create | Mutation invalidation, stale order, account gate | FE |
| `apps/web/src/test/rbac/use.permission-editor.test.tsx` | Modify | Rewrite on Role (Task 15), copy tests (Task 16) | FE |
| `apps/web/src/test/rbac/permissions-dialog.test.tsx` | Modify | Rewrite on Role | FE |
| `apps/web/src/test/rbac/permission-scope-panel.test.tsx` | Modify | Import path `role/components` | FE |
| `apps/web/src/test/rbac/permission-selection.test.ts` | Modify | Import path `role/`; copy helper tests (Task 16) | FE |
| `apps/web/src/test/rbac/division-form.test.tsx` | Modify | Rewrite for `DivisionCreateDialog` | FE |
| `apps/web/src/test/rbac/position-form.test.tsx` | Delete | Component removed | FE |
| `apps/web/src/test/rbac/position-panel.test.tsx` | Delete | Component removed | FE |
| `apps/web/src/test/rbac/rbac.schema.test.ts` | Delete | Tests the removed Position shape; shared contract tests own this (testing policy) | FE |
| `apps/web/src/test/rbac/rbac-access.test.ts` | Create | Access matrix incl. Review Focus 4 | FE |
| `apps/web/src/test/rbac/division-tree.test.ts` | Create | Tree helpers | FE |
| `apps/web/src/test/rbac/chart-zoom.test.ts` | Create | Zoom helpers | FE |
| `apps/web/src/test/rbac/rank-order.test.ts` | Create | Rank helpers | FE |
| `apps/web/src/test/layout/sidebar.permissions.test.ts` | Modify | Label rename, account-assign-only and role-manage-only users see the menu | FE |
| `apps/web/src/routeTree.gen.ts` | Verify | No route is added or renamed; the file must not change | FE |
| `docs/superpowers/reviews/evidence/rbac-org-structure/*.png` | Create | Browser evidence | FE |
| `docs/superpowers/reviews/2026-10-16-rbac-org-structure-fe-security-evidence.md` | Create | FE security review evidence | FE |

Unchanged and still valid after this plan: `apps/web/src/test/rbac/permission-scopes.test.ts`, `apps/web/src/test/rbac/permissions-grouping.test.ts` (no import of a moved file).

---


---

## Coordinator decisions on draft open questions

The BE and FE tracks were drafted separately. These decisions bind both tracks. Where a task text and this list disagree, this list wins.

| # | Topic | Decision |
|---|---|---|
| D1 | Response shapes | `GET /rbac/divisions/tree` → bare array of root nodes. `GET /rbac/positions` → bare array by rank. Create/update of Division, Position and Role, and `PUT /roles/:id/permissions` → the DTO (Position includes `role_count`). `DELETE /rbac/divisions/:id/hard`, `DELETE /rbac/positions/:id`, `DELETE /rbac/roles/:id` → `{ message }`. `GET /rbac/divisions`, `/rbac/roles`, `/rbac/accounts` → `{ items, total, page, take, query }`; the shared list schemas include `query` (plan review r4 F1). `POST /rbac/roles` takes `DIVISION_TREE` then `POSITION_ORDER`, so it serializes with Division delete/hide and Position delete (plan review r4 F2). The FE does not parse the bodies of the three DELETEs, `PATCH /divisions/:id/visibility`, `PUT /positions/order` and `PATCH /rbac/accounts/:id/role` (plan review r3 F1). |
| D2 | Auth response shapes per endpoint | `POST /api/auth/login` → `{ user, ...tokens }`; `POST /api/auth/refresh` → tokens only (no user); `GET /api/auth/me` → `{ account }`. In `user` and `account` the keys stay as today: `role` (Role slug), `position` `{ name, slug }` (now the Position master), `division` `{ name, slug }`, `permissions`, `is_system`, `profile` (`account` also has `created_at`). `GET /api/app/me` → `account.role` `{ slug, name, division, position }` (shared `me.schema.ts`). Spec §7 matches (plan review r1 F1, r3 F2). |
| D3 | Dev fixture Role slugs | Keep `staff-purchasing` and `kepala-purchasing` (charge-category seed and migrated production Roles use them). New Roles created through the API use `<division>-<position>`. |
| D4 | App load gap | Accepted inside the branch: Task 5 Step 1 restores app loading; `/rbac/positions`, `/rbac/roles`, `/rbac/accounts` return 404 until Tasks 8–9. Pushes need the full gate (Task 23). |
| D5 | Read endpoints | Keep `GET /rbac/divisions/:id` (`READ_ANY`). Remove `GET /rbac/positions/:id`. |
| D6 | Hidden Divisions | Hide takes `DIVISION_TREE` then `RBAC_GRANT`, so it serializes with every Role assignment; an assign that waits behind a hide gets 409 `ROLE_DIVISION_HIDDEN` (plan review r2 F2). Show under a hidden parent → 409. No endpoint and no UI lists hidden Divisions (same as current behavior). Follow-up #114. `GET /roles` may include Roles of hidden Divisions; `role-options` and every assign path exclude them. |
| D7 | Position rank | Delete re-ranks the rest to 1..n. `PATCH /positions/:id` takes `POSITION_ORDER`. The seeder takes no lock. |
| D8 | Account status | `account_count` and `GET /rbac/accounts` count every status (matches the current hide check). |
| D9 | Folder | `rbac/account/` is a new BE sub-feature for the list and assign endpoints. |
| D10 | System Division | Move → 409, delete → 409, hide → 409 (plan review r2 F1). |
| D11 | Duplicate status | 409 `ConflictError` (spec §8 and existing RBAC code), not the generic P2002 → 400 rule. |
| D12 | System users | Login returns `permissions: []` for system Roles. The FE relies on `is_system` (`isSuperAdminAtom`). FE Task 22 browser check confirms no screen shows an empty permission list for a system user. |
| D13 | Migration tests | Task 13 runs only `rbac-org-structure.migration.test.ts` on `flamboyan_rbac_test`. The full migration suite runs on `flamboyan_test` after merge. |
| D14 | FE intermediate edits | Tasks 15, 17, 18 edit the settings page for interim browser checks; Task 20 writes the final page. |
| D15 | FE gate timing | FE Task 20 full `bun run gate` runs after BE Task 10 (web typecheck imports `@erp/api` types). Earlier FE tasks use targeted Vitest. |
| D16 | "Divisi puncak" | Toolbar button creates a top-level Division. |
| D17 | Position rename | Added to FE Task 17 (user asked to adjust the structure without help). |
| D18 | Role display | Sidebar and topbar show `roleDisplayName` instead of the slug. |
| D19 | Account search on chart | Only `system:account:assign` holders search Accounts; others search Division and Role names. The Role sheet lists up to 100 Accounts ("Menampilkan x dari y"). |
| D20 | Cache refresh | User-module Role changes also invalidate the RBAC chart query roots. |
| D21 | Pre-existing DS issue | Task 15 replaces `<details>` in `permission-change-summary.tsx` with `Collapsible` (plan review r1 F2). #115 closes with this PR. |

---

## Phase 0 — Workspace and prerequisite (coordinator)

### Task 0: Feature worktree, #108 integration, dedicated test database

No production code. The coordinator does this before P1.

**Files:**
- Create (local only, gitignored): `<feature worktree>/apps/api/.env.test`, `<feature worktree>/apps/api/.env`

- [ ] **Step 1: Move the branch into its own worktree**

The root checkout (`/Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN`) is on `feature/rbac-org-structure`. Free it, then create the worktree.

```bash
cd /Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN
git status --short            # Expected: empty
git checkout main && git pull --ff-only origin main
git worktree add /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/feature-rbac-org-structure feature/rbac-org-structure
orca worktree set --worktree path:/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/feature-rbac-org-structure --issue 109 --workspace-status in-progress --json
orca worktree set --worktree path:/Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN --issue null --json
```

Expected: the new worktree exists on `feature/rbac-org-structure`; the Orca card for #109 points at it.

- [ ] **Step 2: Bring in #108**

```bash
cd /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/feature-rbac-org-structure
gh pr view 112 --json state -q .state
# MERGED → git merge --no-edit origin/main
# OPEN   → git fetch origin bugfix/rbac-assign-escalation && git merge --no-edit origin/bugfix/rbac-assign-escalation
git log --oneline -1 -- apps/api/src/modules/application/rbac/position/position.service.ts
```

Expected: `assignPositionToAccount` takes an `actor` argument and locks the account row (`grep -n "FOR UPDATE" apps/api/src/modules/application/rbac/position/position.service.ts` returns one line).

- [ ] **Step 3: Install and create the dedicated test database**

```bash
cd /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/feature-rbac-org-structure
bun install
cp /Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/api/.env apps/api/.env
cp /Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/api/.env.test apps/api/.env.test
sed -i '' 's#/flamboyan_test?#/flamboyan_rbac_test?#' apps/api/.env.test
sed -i '' 's/^REDIS_DB=.*/REDIS_DB=3/' apps/api/.env.test
grep -E "^(DATABASE_URL|REDIS_DB|NODE_ENV)=" apps/api/.env.test | sed -E 's#://[^@]*@#://***@#'
createdb -h localhost -p 5432 flamboyan_rbac_test
cd apps/api && DATABASE_URL="$(grep '^DATABASE_URL=' .env.test | cut -d= -f2- | tr -d '"')" bunx prisma migrate deploy
```

Expected: `.env.test` shows `flamboyan_rbac_test` and `REDIS_DB=3`; `migrate deploy` applies all current migrations with exit 0.

- [ ] **Step 4: Baseline**

```bash
cd apps/api && bun test --serial --timeout 60000 src/test/rbac/ src/test/user/ src/test/auth/ src/test/me/
cd ../web && bun run test:logic
```

Expected: all pass. Record counts in the ledger. A failure stops the pipeline (flow §3.2 step 4).

---

## Phase 1 — Contract lock (sequential, BE executor)

### Task 1: Prisma schema and migration `rbac_org_structure`

**REQUIRED SKILL:** `backend-database`, `backend-testing`

**Files:**
- Modify: `apps/api/prisma/schema.prisma` (models `Division`, `Position`, new `Role`, `Account`)
- Create: `apps/api/prisma/migrations/20261016120000_rbac_org_structure/migration.sql`
- Create: `apps/api/src/test/migration/rbac-org-structure.migration.test.ts`

**Interfaces:**
- Consumes: current tables `divisions`, `positions`, `accounts` (migration `20260616075503_rbac_division_position`).
- Produces: Prisma models `Division { parent_id, parent, children, roles }`, `Position { rank, is_cross_division, is_system, roles }`, `Role { slug, division_id, position_id, permissions }`, `Account { role_id, role }`. Prisma client delegates `prisma.division`, `prisma.position`, `prisma.role`, `prisma.account`. Constraint names: `roles_division_id_position_id_key`, `divisions_parent_id_fkey`, `roles_position_id_fkey`, `accounts_role_id_fkey`.

- [ ] **Step 1: Write the failing migration test**

The test builds the old shape in a throwaway schema, runs the migration SQL with `search_path` set to it, checks the result, then rolls back. It follows `src/test/migration/purchase-index-plans.test.ts` (no preload reset; explicit path required).

```ts
// apps/api/src/test/migration/rbac-org-structure.migration.test.ts
import { afterAll, describe, expect, test } from "bun:test";
import { Pool, type PoolClient } from "pg";
import { assertCurrentTestEnvironment } from "../test-environment.js";

// bun test src/test/migration/rbac-org-structure.migration.test.ts
const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("Explicit disposable DATABASE_URL required");
const url = new URL(databaseUrl);
const allowed = ["/flamboyan_test", "/flamboyan_rbac_test"];
if (!["localhost", "127.0.0.1"].includes(url.hostname) || !allowed.includes(url.pathname)) {
    throw new Error("Refusing migration test: require a local flamboyan_test or flamboyan_rbac_test database");
}
await assertCurrentTestEnvironment(true);
if (!process.argv.some((arg) => arg.includes("src/test/migration/"))) {
    throw new Error("Explicit src/test/migration/ path required to bypass preload resets");
}

const MIGRATION = new URL(
    "../../../prisma/migrations/20261016120000_rbac_org_structure/migration.sql",
    import.meta.url,
);
const pool = new Pool({ connectionString: databaseUrl.replace(/\?.*$/, "") });
afterAll(() => pool.end());

const OLD_SHAPE = `
CREATE TABLE "divisions" ("id" TEXT PRIMARY KEY, "name" VARCHAR(100) NOT NULL, "slug" VARCHAR(100) NOT NULL UNIQUE,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updated_at" TIMESTAMP(3) NOT NULL, "deleted_at" TIMESTAMP(3));
CREATE TABLE "positions" ("id" TEXT NOT NULL, "division_id" TEXT NOT NULL, "name" VARCHAR(100) NOT NULL, "slug" VARCHAR(100) NOT NULL,
  "permissions" TEXT[], "is_system" BOOLEAN NOT NULL DEFAULT false, "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL, "deleted_at" TIMESTAMP(3), CONSTRAINT "positions_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX "positions_slug_key" ON "positions"("slug");
CREATE INDEX "positions_division_id_idx" ON "positions"("division_id");
CREATE INDEX "positions_deleted_at_idx" ON "positions"("deleted_at");
CREATE TABLE "accounts" ("id" TEXT PRIMARY KEY, "email" VARCHAR(100) NOT NULL, "position_id" TEXT NOT NULL);
CREATE INDEX "accounts_position_id_idx" ON "accounts"("position_id");
ALTER TABLE "positions" ADD CONSTRAINT "positions_division_id_fkey" FOREIGN KEY ("division_id") REFERENCES "divisions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_position_id_fkey" FOREIGN KEY ("position_id") REFERENCES "positions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
INSERT INTO "divisions" VALUES ('d-sys','System','system',now(),now(),NULL), ('d-ppic','PPIC','kepala-unit',now(),now(),NULL);
INSERT INTO "positions" VALUES
  ('p-dev','d-sys','Developer','developer','{system:position:manage,inventory:fg:read}',true,now(),now(),NULL),
  ('p-head','d-ppic','Kepala Unit PPIC','ppic','{system:position:manage,inventory:fg:read}',false,now(),now(),NULL),
  ('p-ic','d-ppic','Staff IC','staff-ic','{inventory:fg:read}',false,now(),now(),NULL),
  ('p-old','d-sys','Staff Purchasing','staff-purchasing','{}',false,now(),now(),now());
INSERT INTO "accounts" VALUES ('a-dev','dev@x','p-dev'), ('a-head','head@x','p-head'), ('a-ic','ic@x','p-ic');
`;

async function inSchema<T>(run: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await pool.connect();
    const schema = `rbac_mig_${Date.now()}`;
    try {
        await client.query("BEGIN");
        await client.query(`CREATE SCHEMA "${schema}"`);
        await client.query(`SET LOCAL search_path TO "${schema}"`);
        await client.query(OLD_SHAPE);
        return await run(client);
    } finally {
        await client.query("ROLLBACK");
        client.release();
    }
}

describe("migration 20261016120000_rbac_org_structure", () => {
    test("keeps every account's effective access and builds the new shape", async () => {
        const sql = await Bun.file(MIGRATION).text();
        await inSchema(async (client) => {
            await client.query(sql);
            const { rows } = await client.query<{ email: string; slug: string; permissions: string[]; is_system: boolean; position: string }>(`
                SELECT a.email, r.slug, r.permissions, p.is_system, p.name AS position
                FROM accounts a JOIN roles r ON r.id = a.role_id JOIN positions p ON p.id = r.position_id
                ORDER BY a.email`);
            expect(rows).toEqual([
                { email: "dev@x", slug: "developer", permissions: [], is_system: true, position: "Developer" },
                { email: "head@x", slug: "ppic", permissions: ["system:position:manage", "inventory:fg:read", "system:role:manage"], is_system: false, position: "Kepala Unit PPIC" },
                { email: "ic@x", slug: "staff-ic", permissions: ["inventory:fg:read"], is_system: false, position: "Staff IC" },
            ]);
            const ranks = await client.query<{ name: string; rank: number | null }>(`SELECT name, rank FROM positions ORDER BY name`);
            expect(ranks.rows).toEqual([
                { name: "Developer", rank: null },
                { name: "Kepala Unit PPIC", rank: 1 },
                { name: "Staff IC", rank: 2 },
            ]);
            const deleted = await client.query(`SELECT 1 FROM roles WHERE slug = 'staff-purchasing'`);
            expect(deleted.rowCount).toBe(0);
            const parent = await client.query(`SELECT parent_id FROM divisions WHERE slug = 'system'`);
            expect(parent.rows[0]).toEqual({ parent_id: null });
        });
    });

    test("fails when an account points at a soft-deleted position", async () => {
        const sql = await Bun.file(MIGRATION).text();
        await inSchema(async (client) => {
            await client.query(`UPDATE accounts SET position_id = 'p-old' WHERE email = 'ic@x'`);
            await expect(client.query(sql)).rejects.toThrow(/soft-deleted positions: staff-purchasing/);
        });
    });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `cd apps/api && bun test --serial src/test/migration/rbac-org-structure.migration.test.ts`
Expected: FAIL — `ENOENT` for `migration.sql`.

- [ ] **Step 3: Write the migration SQL**

```sql
-- apps/api/prisma/migrations/20261016120000_rbac_org_structure/migration.sql
-- RBAC org structure (#109). Non-destructive: every account keeps its effective access.

-- 1. Abort when an account still points at a soft-deleted position.
DO $$
DECLARE bad TEXT;
BEGIN
  SELECT string_agg(DISTINCT p."slug", ', ') INTO bad
  FROM "accounts" a JOIN "positions" p ON p."id" = a."position_id"
  WHERE p."deleted_at" IS NOT NULL;
  IF bad IS NOT NULL THEN
    RAISE EXCEPTION 'rbac_org_structure: accounts reference soft-deleted positions: %', bad;
  END IF;
END $$;

-- 2. Remove soft-deleted positions (no account uses them after step 1).
DELETE FROM "positions" WHERE "deleted_at" IS NOT NULL;

-- 3. Rename positions → roles and accounts.position_id → role_id.
ALTER TABLE "accounts" DROP CONSTRAINT "accounts_position_id_fkey";
ALTER TABLE "positions" DROP CONSTRAINT "positions_division_id_fkey";
ALTER TABLE "positions" RENAME TO "roles";
ALTER TABLE "roles" RENAME CONSTRAINT "positions_pkey" TO "roles_pkey";
ALTER INDEX "positions_slug_key" RENAME TO "roles_slug_key";
ALTER INDEX "positions_division_id_idx" RENAME TO "roles_division_id_idx";
DROP INDEX "positions_deleted_at_idx";
ALTER TABLE "accounts" RENAME COLUMN "position_id" TO "role_id";
ALTER INDEX "accounts_position_id_idx" RENAME TO "accounts_role_id_idx";

-- 4. New position master, one row per old position.
CREATE TABLE "positions" (
    "id" TEXT NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "slug" VARCHAR(100) NOT NULL,
    "rank" INTEGER,
    "is_cross_division" BOOLEAN NOT NULL DEFAULT false,
    "is_system" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "positions_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "positions_slug_key" ON "positions"("slug");
CREATE INDEX "positions_rank_idx" ON "positions"("rank");

INSERT INTO "positions" ("id", "name", "slug", "rank", "is_cross_division", "is_system", "created_at", "updated_at")
SELECT gen_random_uuid()::text, r."name", r."slug",
       CASE WHEN r."is_system" THEN NULL
            ELSE ROW_NUMBER() OVER (PARTITION BY r."is_system" ORDER BY lower(r."name"), r."slug") END,
       false, r."is_system", CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "roles" r;

-- 5. Link roles to positions; drop columns that moved.
ALTER TABLE "roles" ADD COLUMN "position_id" TEXT;
UPDATE "roles" r SET "position_id" = p."id" FROM "positions" p WHERE p."slug" = r."slug";
ALTER TABLE "roles" ALTER COLUMN "position_id" SET NOT NULL;
ALTER TABLE "roles" ALTER COLUMN "slug" TYPE VARCHAR(200);
ALTER TABLE "roles" DROP COLUMN "name", DROP COLUMN "is_system", DROP COLUMN "deleted_at";
CREATE INDEX "roles_position_id_idx" ON "roles"("position_id");
CREATE UNIQUE INDEX "roles_division_id_position_id_key" ON "roles"("division_id", "position_id");
ALTER TABLE "roles" ADD CONSTRAINT "roles_division_id_fkey" FOREIGN KEY ("division_id") REFERENCES "divisions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "roles" ADD CONSTRAINT "roles_position_id_fkey" FOREIGN KEY ("position_id") REFERENCES "positions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 6. Division tree.
ALTER TABLE "divisions" ADD COLUMN "parent_id" TEXT;
CREATE INDEX "divisions_parent_id_idx" ON "divisions"("parent_id");
ALTER TABLE "divisions" ADD CONSTRAINT "divisions_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "divisions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 7. System roles do not use a permission list (is_system bypass).
UPDATE "roles" r SET "permissions" = '{}' FROM "positions" p WHERE p."id" = r."position_id" AND p."is_system" = true;

-- 8. system:role:manage takes over role editing from system:position:manage.
UPDATE "roles"
SET "permissions" = array_append("permissions", 'system:role:manage')
WHERE 'system:position:manage' = ANY("permissions")
  AND NOT ('system:role:manage' = ANY("permissions"));
```

- [ ] **Step 4: Update `schema.prisma`**

Replace the `Division`, `Position` and `Account.position*` blocks (current lines 138–185) with:

```prisma
model Division {
  id         String     @id @default(uuid())
  name       String     @db.VarChar(100)
  slug       String     @unique @db.VarChar(100)
  parent_id  String?
  parent     Division?  @relation("DivisionTree", fields: [parent_id], references: [id], onDelete: Restrict)
  children   Division[] @relation("DivisionTree")
  roles      Role[]
  created_at DateTime   @default(now())
  updated_at DateTime   @updatedAt
  deleted_at DateTime?

  @@index([parent_id])
  @@index([deleted_at])
  @@map("divisions")
}

model Position {
  id                String   @id @default(uuid())
  name              String   @db.VarChar(100)
  slug              String   @unique @db.VarChar(100)
  rank              Int?
  is_cross_division Boolean  @default(false)
  is_system         Boolean  @default(false)
  roles             Role[]
  created_at        DateTime @default(now())
  updated_at        DateTime @updatedAt

  @@index([rank])
  @@map("positions")
}

model Role {
  id          String    @id @default(uuid())
  slug        String    @unique @db.VarChar(200)
  division_id String
  division    Division  @relation(fields: [division_id], references: [id])
  position_id String
  position    Position  @relation(fields: [position_id], references: [id])
  permissions String[]
  accounts    Account[]
  created_at  DateTime  @default(now())
  updated_at  DateTime  @updatedAt

  @@unique([division_id, position_id])
  @@index([division_id])
  @@index([position_id])
  @@map("roles")
}
```

In `model Account`, replace `position_id String`, `position Position @relation(...)` and `@@index([position_id])` with:

```prisma
  role_id       String
  role          Role           @relation(fields: [role_id], references: [id])
  // ...
  @@index([role_id])
```

- [ ] **Step 5: Run the migration test**

Run: `cd apps/api && bun test --serial src/test/migration/rbac-org-structure.migration.test.ts`
Expected: PASS (2 tests).

- [ ] **Step 6: Apply to the feature test DB and check drift**

```bash
cd apps/api
bunx prisma validate
bunx prisma migrate deploy
bunx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code
bunx prisma generate
```

Expected: `validate` OK; `migrate deploy` applies `20261016120000_rbac_org_structure`; `migrate diff` exit 0 (no drift). If `--exit-code` reports drift, align `schema.prisma` index or FK names with the SQL, not the reverse.

Note: after this step `apps/api` and `apps/web` typecheck are red until Tasks 3–10 and 14–20 land. This is expected inside the branch; only pushes need a green gate.

- [ ] **Step 7: Commit**

```bash
git add apps/api/prisma/schema.prisma apps/api/prisma/migrations/20261016120000_rbac_org_structure apps/api/src/test/migration/rbac-org-structure.migration.test.ts
git commit -m "feat(rbac): add Division tree, Position master and Role tables

Refs #109"
```

### Task 2: Shared contracts and permission key

**REQUIRED SKILL:** `backend-schema-dto`, `backend-type-safety`, `rbac-permissions`

**Files:**
- Modify: `packages/shared/src/rbac/permissions.ts`, `packages/shared/src/rbac/permissions.test.ts`
- Modify: `packages/shared/src/rbac/division/division.schema.ts`, `packages/shared/src/rbac/division/division.schema.test.ts`
- Replace: `packages/shared/src/rbac/position/position.schema.ts`, `packages/shared/src/rbac/position/position.schema.test.ts`
- Delete: `packages/shared/src/rbac/position/position-options.schema.ts`
- Create: `packages/shared/src/rbac/role/role.schema.ts`, `packages/shared/src/rbac/role/role.schema.test.ts`, `packages/shared/src/rbac/role/role-options.schema.ts`
- Create: `packages/shared/src/rbac/account/account.schema.ts`, `packages/shared/src/rbac/account/account.schema.test.ts`
- Modify: `packages/shared/src/user/user.schema.ts`, `packages/shared/src/user/user.schema.test.ts`
- Modify: `packages/shared/src/me/me.schema.ts`

**Interfaces (produced — the BE and FE tracks rely on these exact names):**

```ts
// rbac/permissions.ts
PERMISSIONS.system.roleManage === "system:role:manage"

// rbac/division/division.schema.ts
RequestDivisionSchema            { name: string; parent_id?: string | null }            DTO z.input
ResponseDivisionSchema           { id; name; slug; parent_id: string | null; created_at: Date; updated_at: Date; deleted_at: Date | null }
QueryDivisionSchema              { page?; take?; search?; parent_id? }
ParamDivisionSchema              { id }
ChangeVisibilityQuerySchema      { action: "hide" | "show" }
ResponseDivisionListSchema       { items: ResponseDivisionDTO[]; total; page; take; query }
ResponseDivisionTreeRoleSchema   { id; slug; name; position: { id; name; slug; rank: number | null; is_system; is_cross_division }; account_count: number }
ResponseDivisionTreeNodeSchema   { id; name; slug; parent_id: string | null; roles: TreeRole[]; children: TreeNode[] }   (recursive)

// rbac/position/position.schema.ts
RequestPositionSchema            { name: string; is_cross_division?: boolean }
RequestPositionOrderSchema       { ids: string[] }   (min 1, unique)
ResponsePositionSchema           { id; name; slug; rank: number | null; is_cross_division; is_system; role_count: number; created_at: Date; updated_at: Date }
QueryPositionSchema              { include_system?: boolean; search?: string }
ParamPositionSchema              { id }

// rbac/role/role.schema.ts
RequestRoleSchema                { division_id: string; position_id: string }
RequestRolePermissionSchema      { permissions: string[] }
ResponseRoleSchema               { id; slug; name; division: { id; name; slug }; position: { id; name; slug; rank: number | null; is_system; is_cross_division }; permissions: string[]; account_count: number; created_at: Date; updated_at: Date }
ResponseRoleListSchema           { items: ResponseRoleDTO[]; total; page; take; query }
QueryRoleSchema                  { division_id?; position_id?; search?; page?; take? }
ParamRoleSchema                  { id }
// rbac/role/role-options.schema.ts
ResponseRoleOptionSchema         { id; slug; name; is_system }

// rbac/account/account.schema.ts
QueryRbacAccountSchema           { search?; role_id?; page?; take? }
ParamRbacAccountSchema           { id }
RequestRbacAccountRoleSchema     { role_id: string }
ResponseRbacAccountSchema        { id; email; first_name: string; last_name: string | null; role: { id; slug; name; is_system } }
ResponseRbacAccountListSchema    { items; total; page; take; query }

// user/user.schema.ts
RequestUserSchema.role_id (replaces position_id); QueryUserSchema.role_id (replaces position_id)
ResponseUserSchema.role { id; slug; name; is_system } (replaces position)

// me/me.schema.ts — accountShape.role (replaces position)
role: { slug; name; division: { name; slug }; position: { name; slug } }
```

`name` on Role = `"<division.name> · <position.name>"` (U+00B7 with one space on each side), built by the API.

- [ ] **Step 1: Write the failing contract tests**

```ts
// packages/shared/src/rbac/role/role.schema.test.ts
import { describe, expect, test } from "bun:test";
import { RequestRolePermissionSchema, RequestRoleSchema, ResponseRoleSchema } from "./role.schema.ts";

const ID = "11111111-1111-4111-8111-111111111111";

describe("RequestRoleSchema", () => {
  test("requires division_id and position_id as GUIDs", () => {
    expect(RequestRoleSchema.safeParse({ division_id: ID, position_id: ID }).success).toBe(true);
    expect(RequestRoleSchema.safeParse({ division_id: "x", position_id: ID }).success).toBe(false);
    expect(RequestRoleSchema.safeParse({ division_id: ID }).success).toBe(false);
  });
});

describe("RequestRolePermissionSchema", () => {
  test("accepts an empty list and rejects non-strings", () => {
    expect(RequestRolePermissionSchema.parse({ permissions: [] })).toEqual({ permissions: [] });
    expect(RequestRolePermissionSchema.safeParse({ permissions: [1] }).success).toBe(false);
  });
});

describe("ResponseRoleSchema", () => {
  test("parses ISO dates and a null rank", () => {
    const parsed = ResponseRoleSchema.parse({
      id: ID, slug: "ic-staff", name: "IC · Staff",
      division: { id: ID, name: "IC", slug: "ic" },
      position: { id: ID, name: "Staff", slug: "staff", rank: null, is_system: false, is_cross_division: false },
      permissions: ["inventory:fg:read"], account_count: 2,
      created_at: "2026-10-16T00:00:00.000Z", updated_at: "2026-10-16T00:00:00.000Z",
    });
    expect(parsed.created_at).toBeInstanceOf(Date);
    expect(parsed.position.rank).toBeNull();
  });
});
```

```ts
// packages/shared/src/rbac/position/position.schema.test.ts
import { describe, expect, test } from "bun:test";
import { QueryPositionSchema, RequestPositionOrderSchema, RequestPositionSchema } from "./position.schema.ts";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";

describe("RequestPositionSchema", () => {
  test("trims the name and defaults nothing for is_cross_division", () => {
    expect(RequestPositionSchema.parse({ name: "  Manager " })).toEqual({ name: "Manager" });
  });
});

describe("RequestPositionOrderSchema", () => {
  test("accepts unique GUIDs", () => {
    expect(RequestPositionOrderSchema.parse({ ids: [A, B] })).toEqual({ ids: [A, B] });
  });
  test("rejects duplicates and an empty list", () => {
    expect(RequestPositionOrderSchema.safeParse({ ids: [A, A] }).success).toBe(false);
    expect(RequestPositionOrderSchema.safeParse({ ids: [] }).success).toBe(false);
  });
});

describe("QueryPositionSchema", () => {
  test("reads include_system from a URL string", () => {
    expect(QueryPositionSchema.parse({ include_system: "true" })).toEqual({ include_system: true });
    expect(QueryPositionSchema.safeParse({ include_system: "yes" }).success).toBe(false);
  });
});
```

Add to `packages/shared/src/rbac/division/division.schema.test.ts`:

```ts
import { RequestDivisionSchema as RequestDivisionTreeSchema, ResponseDivisionTreeNodeSchema } from "./division.schema.ts";

describe("RequestDivisionSchema parent_id", () => {
  const ID = "11111111-1111-4111-8111-111111111111";
  test("accepts a GUID, null, or no parent", () => {
    expect(RequestDivisionTreeSchema.parse({ name: "IC", parent_id: ID })).toEqual({ name: "IC", parent_id: ID });
    expect(RequestDivisionTreeSchema.parse({ name: "IC", parent_id: null })).toEqual({ name: "IC", parent_id: null });
    expect(RequestDivisionTreeSchema.parse({ name: "IC" })).toEqual({ name: "IC" });
    expect(RequestDivisionTreeSchema.safeParse({ name: "IC", parent_id: "x" }).success).toBe(false);
  });
});

describe("ResponseDivisionTreeNodeSchema", () => {
  test("parses nested children", () => {
    const node = ResponseDivisionTreeNodeSchema.parse({
      id: "a", name: "Supply Chain", slug: "supply-chain", parent_id: null, roles: [],
      children: [{ id: "b", name: "PPIC", slug: "ppic", parent_id: "a", roles: [], children: [] }],
    });
    expect(node.children[0]?.name).toBe("PPIC");
  });
});
```

```ts
// packages/shared/src/rbac/account/account.schema.test.ts
import { describe, expect, test } from "bun:test";
import { QueryRbacAccountSchema, RequestRbacAccountRoleSchema } from "./account.schema.ts";

describe("RequestRbacAccountRoleSchema", () => {
  test("requires a GUID role_id", () => {
    expect(RequestRbacAccountRoleSchema.safeParse({ role_id: "11111111-1111-4111-8111-111111111111" }).success).toBe(true);
    expect(RequestRbacAccountRoleSchema.safeParse({ position_id: "11111111-1111-4111-8111-111111111111" }).success).toBe(false);
  });
});

describe("QueryRbacAccountSchema", () => {
  test("defaults page and take and caps take at 100", () => {
    expect(QueryRbacAccountSchema.parse({})).toEqual({ page: 1, take: 20 });
    expect(QueryRbacAccountSchema.safeParse({ take: "101" }).success).toBe(false);
  });
});
```

Add to `packages/shared/src/rbac/permissions.test.ts`:

```ts
test("system role management key is registered", () => {
  expect(PERMISSIONS.system.roleManage).toBe("system:role:manage");
  expect(isValidPermissionKey("system:role:manage")).toBe(true);
});
```

In `packages/shared/src/user/user.schema.test.ts`, replace every `position_id` fixture with `role_id` and add:

```ts
test("RequestUserSchema rejects the old position_id field as the only Role reference", () => {
  const base = { email: "a@b.co", password: "Abcdef1!", first_name: "A", status: "ACTIVE" as const };
  expect(RequestUserSchema.safeParse({ ...base, position_id: "11111111-1111-4111-8111-111111111111" }).success).toBe(false);
  expect(RequestUserSchema.safeParse({ ...base, role_id: "11111111-1111-4111-8111-111111111111" }).success).toBe(true);
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd packages/shared && bun test src/rbac src/user`
Expected: FAIL — missing modules `role.schema.ts`, `account.schema.ts`; missing exports `RequestPositionOrderSchema`, `ResponseDivisionTreeNodeSchema`; `PERMISSIONS.system.roleManage` undefined.

- [ ] **Step 3: Implement the contracts**

`packages/shared/src/rbac/permissions.ts` — in `CATALOG.system`:

```ts
    positionManage: { key: "system:position:manage", description: "Kelola posisi & urutan rank" },
    roleManage: { key: "system:role:manage", description: "Kelola jabatan & hak akses" },
```

`packages/shared/src/rbac/division/division.schema.ts` — full file:

```ts
import { z } from "zod";
import { zDate, zQueryNumber } from "../../lib/boundary.js";
import { RbacEntityNameSchema } from "../name.schema.js";

const DivisionIdSchema = z.string({ message: "ID divisi harus berupa teks" }).guid("ID divisi tidak valid");

export const RequestDivisionSchema = z.object({
  name: RbacEntityNameSchema,
  parent_id: DivisionIdSchema.nullable().optional(),
});
export type RequestDivisionDTO = z.input<typeof RequestDivisionSchema>;

export const ResponseDivisionSchema = z.object({
  id: z.string().guid(),
  name: z.string(),
  slug: z.string(),
  parent_id: z.string().guid().nullable(),
  created_at: zDate,
  updated_at: zDate,
  deleted_at: zDate.nullable(),
});
export type ResponseDivisionDTO = z.infer<typeof ResponseDivisionSchema>;

export const ParamDivisionSchema = z.object({
  id: z.string({ message: "ID wajib diisi" }).guid("ID divisi tidak valid"),
});
export type ParamDivisionDTO = z.infer<typeof ParamDivisionSchema>;

export const QueryDivisionSchema = z.object({
  page: zQueryNumber.pipe(z.number().int().min(1)).default(1).optional(),
  take: zQueryNumber.pipe(z.number().int().min(1).max(500)).default(20).optional(),
  search: z.string({ message: "Pencarian harus berupa teks" }).max(100).optional(),
  parent_id: DivisionIdSchema.optional(),
});
export type QueryDivisionDTO = z.infer<typeof QueryDivisionSchema>;

export const ChangeVisibilityQuerySchema = z.object({
  action: z.enum(["hide", "show"], { message: "Aksi tidak valid" }),
});
export type ChangeVisibilityQueryDTO = z.infer<typeof ChangeVisibilityQuerySchema>;

export const ResponseDivisionListSchema = z.object({
  items: z.array(ResponseDivisionSchema),
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  take: z.number().int().positive(),
  query: QueryDivisionSchema.partial(),
});
export type ResponseDivisionListDTO = z.infer<typeof ResponseDivisionListSchema>;

export const ResponseDivisionTreeRoleSchema = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  position: z.object({
    id: z.string(),
    name: z.string(),
    slug: z.string(),
    rank: z.number().int().nullable(),
    is_system: z.boolean(),
    is_cross_division: z.boolean(),
  }),
  account_count: z.number().int().nonnegative(),
});
export type ResponseDivisionTreeRoleDTO = z.infer<typeof ResponseDivisionTreeRoleSchema>;

export type ResponseDivisionTreeNodeDTO = {
  id: string;
  name: string;
  slug: string;
  parent_id: string | null;
  roles: ResponseDivisionTreeRoleDTO[];
  children: ResponseDivisionTreeNodeDTO[];
};

export const ResponseDivisionTreeNodeSchema: z.ZodType<ResponseDivisionTreeNodeDTO> = z.lazy(() =>
  z.object({
    id: z.string(),
    name: z.string(),
    slug: z.string(),
    parent_id: z.string().nullable(),
    roles: z.array(ResponseDivisionTreeRoleSchema),
    children: z.array(ResponseDivisionTreeNodeSchema),
  }),
);
```

`packages/shared/src/rbac/position/position.schema.ts` — full file:

```ts
import { z } from "zod";
import { zDate, zQueryBool } from "../../lib/boundary.js";
import { RbacEntityNameSchema } from "../name.schema.js";

export const RequestPositionSchema = z.object({
  name: RbacEntityNameSchema,
  is_cross_division: z.boolean({ message: "Lintas divisi harus berupa boolean" }).optional(),
});
export type RequestPositionDTO = z.input<typeof RequestPositionSchema>;

export const RequestPositionOrderSchema = z.object({
  ids: z
    .array(z.string().guid("ID posisi tidak valid"), { message: "Urutan posisi wajib diisi" })
    .min(1, "Urutan posisi wajib diisi")
    .refine((ids) => new Set(ids).size === ids.length, { message: "ID posisi tidak boleh ganda" }),
});
export type RequestPositionOrderDTO = z.input<typeof RequestPositionOrderSchema>;

export const ResponsePositionSchema = z.object({
  id: z.string().guid(),
  name: z.string(),
  slug: z.string(),
  rank: z.number().int().nullable(),
  is_cross_division: z.boolean(),
  is_system: z.boolean(),
  role_count: z.number().int().nonnegative(),
  created_at: zDate,
  updated_at: zDate,
});
export type ResponsePositionDTO = z.infer<typeof ResponsePositionSchema>;

export const QueryPositionSchema = z.object({
  include_system: zQueryBool.optional(),
  search: z.string({ message: "Pencarian harus berupa teks" }).max(100).optional(),
});
export type QueryPositionDTO = z.infer<typeof QueryPositionSchema>;

export const ParamPositionSchema = z.object({
  id: z.string({ message: "ID wajib diisi" }).guid("ID posisi tidak valid"),
});
export type ParamPositionDTO = z.infer<typeof ParamPositionSchema>;
```

`packages/shared/src/rbac/role/role.schema.ts`:

```ts
import { z } from "zod";
import { zDate, zQueryNumber } from "../../lib/boundary.js";

const Guid = (message: string) => z.string({ message }).guid(message);

export const RequestRoleSchema = z.object({
  division_id: Guid("ID divisi tidak valid"),
  position_id: Guid("ID posisi tidak valid"),
});
export type RequestRoleDTO = z.input<typeof RequestRoleSchema>;

export const RequestRolePermissionSchema = z.object({
  permissions: z.array(z.string({ message: "Permission harus berupa teks" }).max(100), {
    message: "Permissions wajib diisi",
  }),
});
export type RequestRolePermissionDTO = z.input<typeof RequestRolePermissionSchema>;

export const ResponseRoleSchema = z.object({
  id: z.string().guid(),
  slug: z.string(),
  name: z.string(),
  division: z.object({ id: z.string().guid(), name: z.string(), slug: z.string() }),
  position: z.object({
    id: z.string().guid(),
    name: z.string(),
    slug: z.string(),
    rank: z.number().int().nullable(),
    is_system: z.boolean(),
    is_cross_division: z.boolean(),
  }),
  permissions: z.array(z.string()),
  account_count: z.number().int().nonnegative(),
  created_at: zDate,
  updated_at: zDate,
});
export type ResponseRoleDTO = z.infer<typeof ResponseRoleSchema>;

export const QueryRoleSchema = z.object({
  division_id: Guid("ID divisi tidak valid").optional(),
  position_id: Guid("ID posisi tidak valid").optional(),
  search: z.string({ message: "Pencarian harus berupa teks" }).max(100).optional(),
  page: zQueryNumber.pipe(z.number().int().min(1)).default(1).optional(),
  take: zQueryNumber.pipe(z.number().int().min(1).max(500)).default(20).optional(),
});
export type QueryRoleDTO = z.infer<typeof QueryRoleSchema>;

export const ResponseRoleListSchema = z.object({
  items: z.array(ResponseRoleSchema),
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  take: z.number().int().positive(),
  query: QueryRoleSchema.partial(),
});
export type ResponseRoleListDTO = z.infer<typeof ResponseRoleListSchema>;

export const ParamRoleSchema = z.object({
  id: z.string({ message: "ID wajib diisi" }).guid("ID jabatan tidak valid"),
});
export type ParamRoleDTO = z.infer<typeof ParamRoleSchema>;
```

`packages/shared/src/rbac/role/role-options.schema.ts`:

```ts
import { z } from "zod";

export const ResponseRoleOptionSchema = z.object({
  id: z.string().guid(),
  slug: z.string(),
  name: z.string(),
  is_system: z.boolean(),
});
export type ResponseRoleOptionDTO = z.infer<typeof ResponseRoleOptionSchema>;
```

`packages/shared/src/rbac/account/account.schema.ts`:

```ts
import { z } from "zod";
import { zQueryNumber } from "../../lib/boundary.js";

export const QueryRbacAccountSchema = z.object({
  search: z.string({ message: "Pencarian harus berupa teks" }).max(100).optional(),
  role_id: z.string().guid("ID jabatan tidak valid").optional(),
  page: zQueryNumber.pipe(z.number().int().min(1)).default(1),
  take: zQueryNumber.pipe(z.number().int().min(1).max(100)).default(20),
});
export type QueryRbacAccountDTO = z.infer<typeof QueryRbacAccountSchema>;

export const ParamRbacAccountSchema = z.object({
  id: z.string({ message: "ID wajib diisi" }).guid("ID akun tidak valid"),
});
export type ParamRbacAccountDTO = z.infer<typeof ParamRbacAccountSchema>;

export const RequestRbacAccountRoleSchema = z.object({
  role_id: z.string({ message: "Jabatan wajib dipilih" }).guid("ID jabatan tidak valid"),
});
export type RequestRbacAccountRoleDTO = z.input<typeof RequestRbacAccountRoleSchema>;

export const ResponseRbacAccountSchema = z.object({
  id: z.string().guid(),
  email: z.string(),
  first_name: z.string(),
  last_name: z.string().nullable(),
  role: z.object({ id: z.string().guid(), slug: z.string(), name: z.string(), is_system: z.boolean() }),
});
export type ResponseRbacAccountDTO = z.infer<typeof ResponseRbacAccountSchema>;

export const ResponseRbacAccountListSchema = z.object({
  items: z.array(ResponseRbacAccountSchema),
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  take: z.number().int().positive(),
  query: QueryRbacAccountSchema.partial(),
});
export type ResponseRbacAccountListDTO = z.infer<typeof ResponseRbacAccountListSchema>;
```

`packages/shared/src/user/user.schema.ts` — rename `position_id` → `role_id` in `RequestUserSchema` (message "Jabatan wajib dipilih" / "ID jabatan tidak valid") and `QueryUserSchema`; replace `ResponseUserSchema.position` with:

```ts
  role: z.object({
    id: z.string().guid(),
    slug: z.string(),
    name: z.string(),
    is_system: z.boolean(),
  }),
```

`packages/shared/src/me/me.schema.ts` — replace `position: z.object({...})` in `accountShape` with:

```ts
  role: z.object({
    slug: z.string({ message: 'Slug jabatan harus berupa teks' }),
    name: z.string({ message: 'Nama jabatan harus berupa teks' }),
    division: z.object({ name: z.string(), slug: z.string() }, { message: 'Divisi harus berupa objek' }),
    position: z.object({ name: z.string(), slug: z.string() }, { message: 'Posisi harus berupa objek' }),
  }, { message: 'Jabatan harus berupa objek' }),
```

Delete `packages/shared/src/rbac/position/position-options.schema.ts`. If `packages/shared/package.json` `exports` lists files explicitly, add `./rbac/role/*` and `./rbac/account/*` entries following the existing `./rbac/position/*` pattern.

- [ ] **Step 4: Run the shared gate**

Run: `cd packages/shared && bun run gate`
Expected: conventions 0 error, `tsc --noEmit` exit 0, all tests pass.

- [ ] **Step 5: Commit and record the contract SHA**

```bash
git add packages/shared
git commit -m "feat(shared): add RBAC org structure contracts and system:role:manage

Refs #109"
git rev-parse HEAD   # report as the contract SHA
```

The coordinator records the SHA under "Contract lock record" below. The FE track starts from this SHA.

**Contract lock record:** no separate contract commit (user decision 2026-10-16: one commit per track, because the pre-commit hook builds `@erp/api` through the web dependency). Contract identity at P1 settle: sha256 list in the P1 report; committed with the BE track in `b7d0b30d`. Executor `claude:claude-opus-5-5`, dispatch `ctx_9f46cdd6ebd2`.

---

## Phase 2 — Backend track (BE executor, after the contract SHA)

Track rules for every task below:

- Work in `/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/feature-rbac-org-structure`. All paths are relative to it.
- Before the first runner of each task, confirm the test slot: `grep -E "^(DATABASE_URL|REDIS_DB)=" apps/api/.env.test | sed -E 's#://[^@]*@#://***@#'` shows `flamboyan_rbac_test` and `REDIS_DB=3`. If not, stop.
- `apps/api` typecheck stays red from Task 1 until Task 10. Do not push before Task 13.
- After Task 2, `app.js` cannot load: `rbac.route.ts:9` imports the removed `RequestPositionAssignSchema`, and `user.route.ts:53` calls `RequestUserSchema.pick({ position_id: true })`, which throws `Unrecognized key` in Zod 4. Task 5 Step 1 restores loading. Route tests can run only after that step.
- Test files that import `app.js` run only from Task 5 on. Old RBAC test files (`src/test/rbac/position*.test.ts`, `account-position.route.test.ts`) stay red until Tasks 8–9 replace them.

### Task 3: Test fixtures and RBAC seeders

**REQUIRED SKILL:** `backend-database`, `backend-testing`, `backend-type-safety`, `rbac-permissions`

**Files:**
- Create: `apps/api/prisma/seed-data/rbac.ts`
- Create: `apps/api/prisma/seed-rbac.ts`
- Modify: `apps/api/prisma/seed.ts:1-2,46,89-201`
- Modify: `apps/api/prisma/seed-data/purchase-charge-categories.ts:50-53`
- Modify: `apps/api/prisma/seed-charge-categories.ts:9`
- Modify: `apps/api/package.json:18` (add one script line after it)
- Modify: `apps/api/src/test/setup.ts` (full file)
- Create: `apps/api/src/test/fixtures/rbac.ts`
- Create: `apps/api/src/test/rbac/seed-rbac.test.ts`
- Modify: `apps/api/src/test/master/charge-category/charge-category.seed.test.ts` (full file)

**Interfaces:**
- Consumes: Prisma models `Division { parent_id }`, `Position { rank, is_cross_division, is_system }`, `Role { slug, division_id, position_id, permissions }`, `Account { role_id }` (Task 1).
- Produces:
  - `seedRbac(client: PrismaClient | Prisma.TransactionClient): Promise<{ divisions: number; positions: number; roles: number }>`
  - `RBAC_SYSTEM_DIVISION`, `RBAC_SYSTEM_POSITIONS`, `RBAC_LEVEL_POSITIONS`
  - Test DB state after `resetDatabase()`: Division `system` and `test-unit`; Positions `superadmin`, `developer` (`is_system`, rank null), `c-level`, `manager`, `kepala-unit`, `staff` (non-system, ranked); Roles `superadmin`, `developer` (System, `permissions: []`), `staff` (Test Unit × Staff, `permissions: []`, non-system); `TEST_SUPERADMIN_ID` → Role `superadmin`; `TEST_STAFF_ID` → Role `staff`.
  - `TEST_DIVISION_SLUG = "test-unit"` from `src/test/setup.ts`.
  - `createRoleFixture(prefix, key, options?) → { divisionId, positionId, roleId }`, `createAccountFixture(prefix, key, roleId) → accountId`, `cleanupRbacFixtures(prefix)` from `src/test/fixtures/rbac.ts`.

Finding (plan refinement 4): no test reads the `is_system` flag of the `staff` row directly. Tests mint their own tokens with `is_system: false`. The only effect is on real logins in `src/test/auth/*` and `src/test/middleware/rate.limit.test.ts`: a staff login token now carries `is_system: false`. Those tests call `/api/auth/me` and `/api/app/me`, which need no key. No other test change is needed for the flag.

- [ ] **Step 1: Write the failing seeder test**

Create `apps/api/src/test/rbac/seed-rbac.test.ts`:

```ts
import { describe, expect, test } from "bun:test";
import prisma from "../../config/prisma.js";
import { seedRbac } from "../../../prisma/seed-data/rbac.js";

class Rollback extends Error {}

async function snapshot() {
    const [divisions, positions, roles] = await Promise.all([
        prisma.division.findMany({ orderBy: { id: "asc" } }),
        prisma.position.findMany({ orderBy: { id: "asc" } }),
        prisma.role.findMany({ orderBy: { id: "asc" } }),
    ]);
    return { divisions, positions, roles };
}

describe("seedRbac", () => {
    test("a second run creates nothing and changes nothing", async () => {
        await seedRbac(prisma);
        const before = await snapshot();
        expect(await seedRbac(prisma)).toEqual({ divisions: 0, positions: 0, roles: 0 });
        expect(await snapshot()).toEqual(before);
    });

    test("holds the generic base: System Division, system Positions without rank, system Roles without keys", async () => {
        const system = await prisma.division.findUniqueOrThrow({ where: { slug: "system" } });
        const systemPositions = await prisma.position.findMany({
            where: { slug: { in: ["superadmin", "developer"] } },
            select: { slug: true, is_system: true, rank: true },
            orderBy: { slug: "asc" },
        });
        expect(systemPositions).toEqual([
            { slug: "developer", is_system: true, rank: null },
            { slug: "superadmin", is_system: true, rank: null },
        ]);
        const systemRoles = await prisma.role.findMany({ where: { slug: { in: ["superadmin", "developer"] } } });
        expect(systemRoles).toHaveLength(2);
        for (const role of systemRoles) {
            expect(role.division_id).toBe(system.id);
            expect(role.permissions).toEqual([]);
        }
        const levels = await prisma.position.findMany({
            where: { slug: { in: ["c-level", "manager", "kepala-unit", "staff"] } },
            select: { slug: true, is_system: true, is_cross_division: true, rank: true },
        });
        expect(levels).toHaveLength(4);
        for (const level of levels) {
            expect(level.is_system).toBe(false);
            expect(level.rank).not.toBeNull();
            expect(level.is_cross_division).toBe(level.slug === "c-level");
        }
    });

    test("skips a Position whose name exists under another slug and ranks a new Position after the largest rank", async () => {
        await expect(
            prisma.$transaction(async (tx) => {
                await tx.role.deleteMany({ where: { position: { slug: { in: ["manager", "kepala-unit"] } } } });
                await tx.position.deleteMany({ where: { slug: { in: ["manager", "kepala-unit"] } } });
                await tx.position.create({ data: { name: "KEPALA UNIT", slug: "head-of-unit", rank: 900 } });

                const result = await seedRbac(tx);

                expect(result).toEqual({ divisions: 0, positions: 1, roles: 0 });
                expect(await tx.position.findUnique({ where: { slug: "kepala-unit" } })).toBeNull();
                const manager = await tx.position.findUniqueOrThrow({ where: { slug: "manager" } });
                const others = await tx.position.aggregate({
                    _max: { rank: true },
                    where: { is_system: false, NOT: { slug: "manager" } },
                });
                expect(manager.rank).toBe((others._max.rank ?? 0) + 1);
                throw new Rollback();
            }),
        ).rejects.toBeInstanceOf(Rollback);
    });

    test("skips a Division whose name exists under another slug", async () => {
        await expect(
            prisma.$transaction(async (tx) => {
                await tx.division.update({ where: { slug: "system" }, data: { slug: "system-old" } });
                expect(await seedRbac(tx)).toEqual({ divisions: 0, positions: 0, roles: 0 });
                expect(await tx.division.findUnique({ where: { slug: "system" } })).toBeNull();
                throw new Rollback();
            }),
        ).rejects.toBeInstanceOf(Rollback);
    });
});
```

- [ ] **Step 2: Update the charge-category seed test to the Role model**

Replace `apps/api/src/test/master/charge-category/charge-category.seed.test.ts` with:

```ts
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { PURCHASE_CHARGE_CATEGORY_SEEDS, seedPurchaseChargeCategories } from "../../../../prisma/seed-data/purchase-charge-categories.js";

const seededSlugs = PURCHASE_CHARGE_CATEGORY_SEEDS.filter((seed) => !seed.is_system).map((seed) => seed.slug);
const READ = PERMISSIONS.master.chargeCategoryRead;
const ROLE_SLUG = "staff-purchasing";
const FIXTURE_DIVISION_SLUG = "cc-seed-purchasing";
let restorePermissions: string[] | null = null;
let createdRoleFixture = false;

const cleanup = async () => {
    await prisma.purchaseChargeCategory.deleteMany({ where: { slug: { in: seededSlugs }, charges: { none: {} } } });
    if (restorePermissions) {
        await prisma.role.update({ where: { slug: ROLE_SLUG }, data: { permissions: restorePermissions } });
        restorePermissions = null;
    }
    if (createdRoleFixture) {
        await prisma.role.deleteMany({ where: { slug: ROLE_SLUG } });
        await prisma.division.deleteMany({ where: { slug: FIXTURE_DIVISION_SLUG } });
        createdRoleFixture = false;
    }
};
beforeEach(cleanup);
afterEach(cleanup);

// The test DB does not hold dev fixtures. Create the Role this seed targets when it is missing.
async function staffPurchasingRole() {
    const existing = await prisma.role.findUnique({ where: { slug: ROLE_SLUG } });
    if (existing) return existing;
    const division = await prisma.division.create({ data: { name: "CC Seed Purchasing", slug: FIXTURE_DIVISION_SLUG } });
    const staff = await prisma.position.findUniqueOrThrow({ where: { slug: "staff" } });
    createdRoleFixture = true;
    return prisma.role.create({ data: { slug: ROLE_SLUG, division_id: division.id, position_id: staff.id, permissions: [] } });
}

describe("seedPurchaseChargeCategories", () => {
    test("creates every category with its classification and is idempotent", async () => {
        const first = await seedPurchaseChargeCategories(prisma);
        const second = await seedPurchaseChargeCategories(prisma);
        expect(first.created).toBe(seededSlugs.length);
        expect(second.created).toBe(0);
        const rows = await prisma.purchaseChargeCategory.findMany({ where: { slug: { in: PURCHASE_CHARGE_CATEGORY_SEEDS.map((seed) => seed.slug) } } });
        expect(rows).toHaveLength(PURCHASE_CHARGE_CATEGORY_SEEDS.length);
        expect(rows.find((row) => row.slug === "ppn-lokal-11")).toMatchObject({ treatment: "INPUT_VAT", billed_by: "SUPPLIER", default_charge_type: "PERCENT" });
        expect(rows.find((row) => row.slug === "pph-22-impor")).toMatchObject({ treatment: "PREPAID_TAX", billed_by: "THIRD_PARTY" });
        expect(rows.find((row) => row.slug === "biaya-admin-bank")).toMatchObject({ treatment: "PERIOD_EXPENSE" });
        expect(rows.find((row) => row.slug === "legacy-other")).toMatchObject({ is_system: true });
    });

    test("never overwrites a category Accounting already changed", async () => {
        await seedPurchaseChargeCategories(prisma);
        await prisma.purchaseChargeCategory.update({ where: { slug: "freight" }, data: { name: "Freight Laut", billed_by: "SUPPLIER", is_active: false } });
        await seedPurchaseChargeCategories(prisma);
        expect(await prisma.purchaseChargeCategory.findUniqueOrThrow({ where: { slug: "freight" } })).toMatchObject({ name: "Freight Laut", billed_by: "SUPPLIER", is_active: false });
    });

    test("grants the picker permission to the Staff Purchasing Role once, keeping its other permissions", async () => {
        const role = await staffPurchasingRole();
        restorePermissions = role.permissions;
        await prisma.role.update({ where: { slug: ROLE_SLUG }, data: { permissions: ["purchase:po:local:read"] } });
        expect((await seedPurchaseChargeCategories(prisma)).permissionGranted).toBe(true);
        expect((await seedPurchaseChargeCategories(prisma)).permissionGranted).toBe(false);
        expect((await prisma.role.findUniqueOrThrow({ where: { slug: ROLE_SLUG } })).permissions).toEqual(["purchase:po:local:read", READ]);
    });
});
```

- [ ] **Step 3: Run the tests to verify they fail**

Run: `cd apps/api && bun test --serial --timeout 60000 src/test/rbac/seed-rbac.test.ts src/test/master/charge-category/charge-category.seed.test.ts`
Expected: FAIL. The preload `resetDatabase()` throws on `prisma.position.upsert` with `division_id`/`permissions` (fields removed in Task 1), and `prisma/seed-data/rbac.js` does not exist.

- [ ] **Step 4: Write the RBAC seeder**

Create `apps/api/prisma/seed-data/rbac.ts`:

```ts
import type { Prisma, PrismaClient } from "@prisma/client";

// Generic RBAC base (#109, spec §5). It holds no deployment data: no organisation
// structure and no company names. Structure is built in the UI after deploy.
type SeedClient = PrismaClient | Prisma.TransactionClient;

export const RBAC_SYSTEM_DIVISION = { name: "System", slug: "system" } as const;

export const RBAC_SYSTEM_POSITIONS = [
    { name: "Super Admin", slug: "superadmin" },
    { name: "Developer", slug: "developer" },
] as const;

export const RBAC_LEVEL_POSITIONS = [
    { name: "C-Level", slug: "c-level", is_cross_division: true },
    { name: "Manager", slug: "manager", is_cross_division: false },
    { name: "Kepala Unit", slug: "kepala-unit", is_cross_division: false },
    { name: "Staff", slug: "staff", is_cross_division: false },
] as const;

export type RbacSeedResult = { divisions: number; positions: number; roles: number };

async function findPosition(client: SeedClient, item: { name: string; slug: string }): Promise<{ id: string } | null> {
    return client.position.findFirst({
        where: { OR: [{ slug: item.slug }, { name: { equals: item.name, mode: "insensitive" } }] },
        select: { id: true },
    });
}

/**
 * Create-only and idempotent. A row is skipped when its slug or its name
 * (case-insensitive) exists; a Role is skipped when its slug or its
 * Division × Position pair exists. It never updates a row and never touches an Account.
 */
export async function seedRbac(client: SeedClient): Promise<RbacSeedResult> {
    const result: RbacSeedResult = { divisions: 0, positions: 0, roles: 0 };

    let division = await client.division.findFirst({
        where: {
            OR: [
                { slug: RBAC_SYSTEM_DIVISION.slug },
                { parent_id: null, name: { equals: RBAC_SYSTEM_DIVISION.name, mode: "insensitive" } },
            ],
        },
        select: { id: true },
    });
    if (!division) {
        division = await client.division.create({
            data: { name: RBAC_SYSTEM_DIVISION.name, slug: RBAC_SYSTEM_DIVISION.slug },
            select: { id: true },
        });
        result.divisions += 1;
    }

    for (const item of RBAC_SYSTEM_POSITIONS) {
        let position = await findPosition(client, item);
        if (!position) {
            position = await client.position.create({
                data: { name: item.name, slug: item.slug, is_system: true, rank: null },
                select: { id: true },
            });
            result.positions += 1;
        }
        const role = await client.role.findFirst({
            where: { OR: [{ slug: item.slug }, { division_id: division.id, position_id: position.id }] },
            select: { id: true },
        });
        if (!role) {
            await client.role.create({
                data: { slug: item.slug, division_id: division.id, position_id: position.id, permissions: [] },
            });
            result.roles += 1;
        }
    }

    for (const item of RBAC_LEVEL_POSITIONS) {
        if (await findPosition(client, item)) continue;
        const max = await client.position.aggregate({ _max: { rank: true }, where: { is_system: false } });
        await client.position.create({
            data: {
                name: item.name,
                slug: item.slug,
                is_cross_division: item.is_cross_division,
                rank: (max._max.rank ?? 0) + 1,
            },
        });
        result.positions += 1;
    }

    return result;
}
```

Create `apps/api/prisma/seed-rbac.ts`:

```ts
// Seeds the generic RBAC base only (System Division, system Positions and Roles,
// level Positions). Create-only and idempotent: safe on a database with data.
// Usage (apps/api): SEED_TARGET_DB=<database> bun run db:seed:rbac
import prisma from "../src/config/prisma.js";
import { assertSeedTarget } from "../src/lib/seed-guard.js";
import { seedRbac } from "./seed-data/rbac.js";

const target = assertSeedTarget(process.env.DATABASE_URL, process.env.SEED_TARGET_DB);
try {
    const result = await seedRbac(prisma);
    console.log(
        `RBAC seed on ${target}: divisions +${result.divisions}, positions +${result.positions}, roles +${result.roles}.`,
    );
} finally {
    await prisma.$disconnect();
}
```

In `apps/api/package.json`, add this line directly after `"db:seed:charge-categories": ...,` (line 18):

```json
    "db:seed:rbac": "bun prisma/seed-rbac.ts",
```

- [ ] **Step 5: Point the charge-category seed at the Role**

In `apps/api/prisma/seed-data/purchase-charge-categories.ts`, replace lines 50–53 with:

```ts
    const role = await client.role.findUnique({ where: { slug: "staff-purchasing" }, select: { permissions: true } });
    const permissionGranted = role !== null && !role.permissions.includes(PERMISSIONS.master.chargeCategoryRead);
    if (permissionGranted) {
        await client.role.update({ where: { slug: "staff-purchasing" }, data: { permissions: { push: PERMISSIONS.master.chargeCategoryRead } } });
```

In `apps/api/prisma/seed-charge-categories.ts` line 9, replace `already present or position missing` with `already present or role missing`.

- [ ] **Step 6: Rewrite the test reset**

Replace `apps/api/src/test/setup.ts` with:

```ts
import prisma from '../config/prisma.js';
import { redisClient } from '../config/redis.js';
import { seedRbac } from '../../prisma/seed-data/rbac.js';
import { assertCurrentTestEnvironment } from './test-environment.js';

export const TEST_SUPERADMIN_ID = "aaaaaaaa-0000-0000-0000-000000000001";
export const TEST_STAFF_ID      = "aaaaaaaa-0000-0000-0000-000000000002";
export const TEST_DIVISION_SLUG = "test-unit";

export async function resetDatabase(): Promise<void> {
  await assertCurrentTestEnvironment();
  await prisma.purchaseOrderDeletionAudit.deleteMany();
  await prisma.purchaseReceiptItem.deleteMany();
  await prisma.purchaseReceipt.deleteMany();
  await prisma.purchaseApprovalCorrection.deleteMany();
  await prisma.purchaseApproval.deleteMany();
  await prisma.purchaseOrderChange.deleteMany();
  await prisma.pOWorkOrderAllocation.deleteMany();
  await prisma.purchaseOrderItem.deleteMany();
  await prisma.purchaseOrder.deleteMany();
  // Charges cascade with their PO; drop test-created categories but keep the migration's system row.
  await prisma.purchaseChargeCategory.deleteMany({ where: { is_system: false } });
  await prisma.purchaseDocumentSequence.deleteMany();
  await prisma.rMWorkOrderChange.deleteMany();
  await prisma.rMRecommendationCorrection.deleteMany();
  await prisma.rMWorkOrder.deleteMany();
  await prisma.rMNeedOverride.deleteMany();
  await prisma.supplierMaterial.deleteMany();
  await prisma.rMIssuance.deleteMany();
  // Forecast/stock/recipe residue must be cleared before their rawMaterial /
  // finishGood parents — they are never cleared per-file, and a mid-run abort
  // leaves rows that poison a later full-suite run (observed as intermittent
  // forecast.service / forecast worker / receipt flakes).
  await prisma.rMStock.deleteMany();
  await prisma.fGStock.deleteMany();
  await prisma.finishGoodForecastParam.deleteMany();
  await prisma.fGSafetyStock.deleteMany();
  await prisma.forecast.deleteMany();
  await prisma.fGRecipeItem.deleteMany();
  await prisma.fGRecipe.deleteMany();
  await prisma.rawMaterial.deleteMany();
  await prisma.rawMatCategories.deleteMany();
  await prisma.finishGood.deleteMany();
  await prisma.supplier.deleteMany();
  await prisma.fGIssuance.deleteMany();
  await prisma.outletWarehouse.deleteMany();
  await prisma.warehouse.deleteMany();
  await prisma.unit.deleteMany();
  await prisma.issuanceChannel.deleteMany();
  await prisma.fGSheetSyncFailure.deleteMany();
  await prisma.rawMaterialSheetSyncFailure.deleteMany();
  await prisma.integrationApiKey.deleteMany();
  await prisma.integrationClient.deleteMany();
  await prisma.loggingActivity.deleteMany();
  await prisma.refreshToken.deleteMany();
  await prisma.suspiciousActivity.deleteMany();
  await prisma.account.deleteMany();    // cascades → user → addresses
  await seedRbacFixtures();
  await ensureLegacyChargeCategory();
}

export const LEGACY_CHARGE_CATEGORY_SLUG = "legacy-other";

// The migration inserts this row; recreate it if a test database was built without it.
export async function ensureLegacyChargeCategory(): Promise<void> {
  await prisma.purchaseChargeCategory.upsert({
    where: { slug: LEGACY_CHARGE_CATEGORY_SLUG },
    create: { slug: LEGACY_CHARGE_CATEGORY_SLUG, name: "Biaya lain (legacy)", treatment: "LANDED_COST", billed_by: "SUPPLIER", is_system: true },
    update: {},
  });
}

async function seedRbacFixtures(): Promise<void> {
  await seedRbac(prisma);

  // Before #109 this setup stored `staff` as a system Position. Delegation reads
  // is_system from the DB, so the test staff Role must be a ranked non-system level.
  const staff = await prisma.position.findUniqueOrThrow({ where: { slug: 'staff' } });
  if (staff.is_system || staff.rank === null) {
    const max = await prisma.position.aggregate({ _max: { rank: true }, where: { is_system: false } });
    await prisma.position.update({
      where: { id: staff.id },
      data: { is_system: false, rank: (max._max.rank ?? 0) + 1 },
    });
  }

  const testUnit = await prisma.division.upsert({
    where:  { slug: TEST_DIVISION_SLUG },
    update: { parent_id: null, deleted_at: null },
    create: { name: 'Test Unit', slug: TEST_DIVISION_SLUG },
  });
  const superadminRole = await prisma.role.findUniqueOrThrow({ where: { slug: 'superadmin' } });
  const staffRole = await prisma.role.upsert({
    where:  { slug: 'staff' },
    update: { division_id: testUnit.id, position_id: staff.id, permissions: [] },
    create: { slug: 'staff', division_id: testUnit.id, position_id: staff.id, permissions: [] },
  });

  // Fixed test accounts for route tests — required by requireActive middleware.
  await prisma.account.create({
    data: {
      id:       TEST_SUPERADMIN_ID,
      email:    'superadmin@test.local',
      password: 'dummy-not-used-in-token-tests',
      status:   'ACTIVE',
      role_id:  superadminRole.id,
    },
  });

  await prisma.account.create({
    data: {
      id:       TEST_STAFF_ID,
      email:    'staff@test.local',
      password: 'dummy-not-used-in-token-tests',
      status:   'ACTIVE',
      role_id:  staffRole.id,
    },
  });
}

export async function flushRedis(): Promise<void> {
  await assertCurrentTestEnvironment();
  await redisClient.flushdb();
}
```

- [ ] **Step 7: Add the shared RBAC test fixtures**

Create `apps/api/src/test/fixtures/rbac.ts`:

```ts
import prisma from "../../config/prisma.js";

export type RoleFixture = { divisionId: string; positionId: string; roleId: string };

export type RoleFixtureOptions = {
    permissions?: string[];
    isSystem?: boolean;
    divisionId?: string;
    hiddenDivision?: boolean;
};

let rankSequence = 0;

/** Create a Role with its own Position (and its own Division unless `divisionId` is given). */
export async function createRoleFixture(prefix: string, key: string, options: RoleFixtureOptions = {}): Promise<RoleFixture> {
    const divisionId = options.divisionId ?? (
        await prisma.division.create({
            data: {
                name: `${prefix} ${key} Divisi`,
                slug: `${prefix}-${key}-div`,
                deleted_at: options.hiddenDivision ? new Date() : null,
            },
            select: { id: true },
        })
    ).id;
    rankSequence += 1;
    const isSystem = options.isSystem ?? false;
    const position = await prisma.position.create({
        data: {
            name: `${prefix} ${key} Posisi`,
            slug: `${prefix}-${key}-pos`,
            is_system: isSystem,
            rank: isSystem ? null : 10_000 + rankSequence,
        },
        select: { id: true },
    });
    const role = await prisma.role.create({
        data: { slug: `${prefix}-${key}`, division_id: divisionId, position_id: position.id, permissions: options.permissions ?? [] },
        select: { id: true },
    });
    return { divisionId, positionId: position.id, roleId: role.id };
}

/** Create an ACTIVE Account with a profile. Email: `<prefix>-<key>@test.local`. */
export async function createAccountFixture(prefix: string, key: string, roleId: string): Promise<string> {
    const account = await prisma.account.create({
        data: {
            email: `${prefix}-${key}@test.local`,
            password: "dummy-not-used-in-token-tests",
            status: "ACTIVE",
            role_id: roleId,
            user: { create: { first_name: key, last_name: null } },
        },
        select: { id: true },
    });
    return account.id;
}

/** Remove every row a test file created under `prefix`, children first. */
export async function cleanupRbacFixtures(prefix: string): Promise<void> {
    await prisma.loggingActivity.deleteMany({ where: { email: { startsWith: prefix } } });
    await prisma.refreshToken.deleteMany({ where: { account: { email: { startsWith: prefix } } } });
    await prisma.account.deleteMany({ where: { email: { startsWith: prefix } } });
    await prisma.role.deleteMany({
        where: {
            OR: [
                { slug: { startsWith: prefix } },
                { division: { slug: { startsWith: prefix } } },
                { position: { slug: { startsWith: prefix } } },
            ],
        },
    });
    await prisma.position.deleteMany({ where: { slug: { startsWith: prefix } } });
    await prisma.division.updateMany({ where: { slug: { startsWith: prefix } }, data: { parent_id: null } });
    await prisma.division.deleteMany({ where: { slug: { startsWith: prefix } } });
}
```

- [ ] **Step 8: Move `seed.ts` to the Role model**

In `apps/api/prisma/seed.ts`:

1. Delete line 2 (`import { getAllPermissions } ...`) and line 46 (`const ALL_PERM_KEYS = ...`). Nothing else uses them after this step.
2. Add this import after line 14 (`import { seedPurchaseChargeCategories } ...`):

```ts
import { seedRbac } from "./seed-data/rbac.js";
```

3. Replace lines 89–201 (from `console.log("Seeding divisions...");` to the end of the purchasing-accounts `for` loop) with:

```ts
    console.log("Seeding RBAC base...");
    await seedRbac(prisma);

    console.log("Seeding RBAC dev fixtures...");
    const purchasingDivision = await prisma.division.upsert({
        where: { slug: "purchasing" },
        update: {},
        create: { name: "Purchasing", slug: "purchasing" },
    });
    // seedRbac skips a Position when its name exists under another slug, so look up by name.
    const findPositionByName = (name: string) =>
        prisma.position.findFirstOrThrow({
            where: { name: { equals: name, mode: "insensitive" } },
            select: { id: true },
        });
    const staffPosition = await findPositionByName("Staff");
    const managerPosition = await findPositionByName("Manager");
    const purchaseStaffPermissions = [
        PERMISSIONS.purchase.fragranceRead, PERMISSIONS.purchase.fragranceWrite, PERMISSIONS.purchase.fragranceOrder,
        PERMISSIONS.purchase.importRead, PERMISSIONS.purchase.importWrite, PERMISSIONS.purchase.importOrder,
        PERMISSIONS.purchase.localRead, PERMISSIONS.purchase.localWrite, PERMISSIONS.purchase.localOrder,
        PERMISSIONS.purchase.fragranceCandidateCorrection, PERMISSIONS.purchase.importCandidateCorrection, PERMISSIONS.purchase.localCandidateCorrection,
        // Draft editor lookups hit the master endpoints, which require these keys.
        PERMISSIONS.supplier.read, PERMISSIONS.supplier.fragranceRead, PERMISSIONS.warehouse.read, PERMISSIONS.inventory.rmRead,
        // Charge category picker in the draft editor and amend drawer.
        PERMISSIONS.master.chargeCategoryRead,
    ];
    const kepalaPurchasingPermissions = [
        PERMISSIONS.purchase.fragranceRead, PERMISSIONS.purchase.fragranceApprove,
        PERMISSIONS.purchase.importRead, PERMISSIONS.purchase.importApprove,
        PERMISSIONS.purchase.localRead, PERMISSIONS.purchase.localApprove,
        PERMISSIONS.purchase.fragranceCandidateApprove, PERMISSIONS.purchase.importCandidateApprove, PERMISSIONS.purchase.localCandidateApprove,
    ];
    // Purchasing · Staff and Purchasing · Manager keep the legacy slugs: the
    // charge-category seed and existing dev sessions use them.
    const devRoles = [
        { slug: "staff-purchasing", position_id: staffPosition.id, permissions: purchaseStaffPermissions },
        { slug: "kepala-purchasing", position_id: managerPosition.id, permissions: kepalaPurchasingPermissions },
    ];
    for (const devRole of devRoles) {
        const data = { division_id: purchasingDivision.id, position_id: devRole.position_id, permissions: devRole.permissions };
        await prisma.role.upsert({
            where: { slug: devRole.slug },
            update: data,
            create: { slug: devRole.slug, ...data },
        });
    }

    console.log("Seeding purchase charge categories...");
    await seedPurchaseChargeCategories(prisma);

    console.log("Seeding Developer account...");
    const developerRole = await prisma.role.findUniqueOrThrow({ where: { slug: "developer" } });
    const devEmail = "mikaeladityan.99@gmail.com";
    const seededPassword = await hashPassword("@Laborare11");
    await prisma.account.upsert({
        where: { email: devEmail },
        update: { password: seededPassword, status: "ACTIVE", role_id: developerRole.id },
        create: {
            email: devEmail,
            password: seededPassword,
            status: "ACTIVE",
            role_id: developerRole.id,
            user: { create: { first_name: "Developer" } },
        },
    });

    const purchasingAccountSeeds = [
        { email: "staff-purchasing@flamboyan.local", roleSlug: "staff-purchasing", firstName: "Staff Purchasing" },
        { email: "kepala-purchasing@flamboyan.local", roleSlug: "kepala-purchasing", firstName: "Kepala Purchasing" },
    ] as const;
    console.log("Seeding purchasing accounts (%d)...", purchasingAccountSeeds.length);
    for (const accountSeed of purchasingAccountSeeds) {
        const role = await prisma.role.findUniqueOrThrow({ where: { slug: accountSeed.roleSlug } });
        await prisma.account.upsert({
            where: { email: accountSeed.email },
            update: { password: seededPassword, status: "ACTIVE", role_id: role.id },
            create: {
                email: accountSeed.email,
                password: seededPassword,
                status: "ACTIVE",
                role_id: role.id,
                user: { create: { first_name: accountSeed.firstName } },
            },
        });
    }
```

Do not run `seed.ts` against any database in this task. It writes passwords.

- [ ] **Step 9: Run the tests to verify they pass**

Run: `cd apps/api && bun test --serial --timeout 60000 src/test/rbac/seed-rbac.test.ts src/test/master/charge-category/charge-category.seed.test.ts src/test/lib/seed-guard.test.ts`
Expected: PASS (4 + 3 + seed-guard tests).

Then check that `seed-data/rbac.ts` has no deployment data:

Run: `grep -niE "supply|ppic|mandalika|flamboyan|purchas" apps/api/prisma/seed-data/rbac.ts apps/api/prisma/seed-rbac.ts`
Expected: no output.

- [ ] **Step 10: Commit**

```bash
git add apps/api/prisma/seed-data/rbac.ts apps/api/prisma/seed-rbac.ts apps/api/prisma/seed.ts \
  apps/api/prisma/seed-data/purchase-charge-categories.ts apps/api/prisma/seed-charge-categories.ts apps/api/package.json \
  apps/api/src/test/setup.ts apps/api/src/test/fixtures/rbac.ts apps/api/src/test/rbac/seed-rbac.test.ts \
  apps/api/src/test/master/charge-category/charge-category.seed.test.ts
git commit -m "feat(api): add RBAC seeder and Role-based test fixtures

Refs #109"
```

### Task 4: RBAC lib helpers — locks, names, slugs, Division tree, Role assignment

**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-testing`, `rbac-permissions`

**Files:**
- Create: `apps/api/src/lib/rbac/locks.ts`
- Create: `apps/api/src/lib/rbac/role-name.ts`
- Create: `apps/api/src/lib/rbac/slug.ts`
- Create: `apps/api/src/lib/rbac/division-tree.ts`
- Create: `apps/api/src/lib/rbac/role-assignment.ts`
- Create: `apps/api/src/test/lib/rbac-helpers.test.ts`
- Create: `apps/api/src/test/lib/role-assignment.test.ts`

**Interfaces:**
- Consumes: Prisma `Prisma.TransactionClient`; `ConflictError(message, code)`, `ForbiddenError`, `NotFoundError` (`apps/api/src/lib/errors.ts:31-49`); fixtures from Task 3.
- Produces:
  - `DIVISION_TREE = 7_301_001`, `POSITION_ORDER = 7_301_002`, `RBAC_GRANT = 7_301_003`, `takeLock(tx, key): Promise<void>`
  - `ROLE_NAME_SEPARATOR = " · "`, `roleDisplayName(division: { name }, position: { name }): string`
  - `nextAvailableSlug(base, taken, maxLength): string`, `slugLookupPrefix(base, maxLength): string`
  - `buildTree<T extends TreeRow>(rows): TreeNode<T>[]`, `descendantIds(rows, id): Set<string>`, `wouldCreateCycle(rows, id, newParentId): boolean`
  - `isProtectedRole(role: { slug; position: { is_system } }): boolean`, `missingPermissions(held, required): string[]`
  - `assertRoleAssignable(tx, { actorId, targetAccountId: string | null, roleId, via: "rbac" | "user" }): Promise<AssignableRole>`
  - `assertPermissionsDelegable(tx, actorId, addedKeys): Promise<void>`
- B1: no file in `src/lib/rbac/` imports `src/modules/**`.

Caller contract for `assertRoleAssignable` and `assertPermissionsDelegable`: call them inside `prisma.$transaction` after `takeLock(tx, RBAC_GRANT)`. They read the actor's permissions and `is_system` from the DB in the same transaction (spec §8). They never read token claims.

- [ ] **Step 1: Write the failing unit tests for the pure helpers**

Create `apps/api/src/test/lib/rbac-helpers.test.ts`:

```ts
import { describe, expect, test } from "bun:test";
import { buildTree, descendantIds, wouldCreateCycle } from "../../lib/rbac/division-tree.js";
import { DIVISION_TREE, POSITION_ORDER, RBAC_GRANT } from "../../lib/rbac/locks.js";
import { isProtectedRole, missingPermissions } from "../../lib/rbac/role-assignment.js";
import { roleDisplayName } from "../../lib/rbac/role-name.js";
import { nextAvailableSlug, slugLookupPrefix } from "../../lib/rbac/slug.js";

// a ─┬─ b ─┬─ c
//    │     └─ d
//    └─ e
// f
const rows = [
    { id: "a", parent_id: null },
    { id: "b", parent_id: "a" },
    { id: "c", parent_id: "b" },
    { id: "d", parent_id: "b" },
    { id: "e", parent_id: "a" },
    { id: "f", parent_id: null },
];

describe("locks", () => {
    test("uses the plan's fixed advisory lock keys", () => {
        expect([DIVISION_TREE, POSITION_ORDER, RBAC_GRANT]).toEqual([7_301_001, 7_301_002, 7_301_003]);
    });
});

describe("buildTree", () => {
    test("nests children under parents and keeps the input order", () => {
        const tree = buildTree(rows);
        expect(tree.map((node) => node.id)).toEqual(["a", "f"]);
        expect(tree[0]?.children.map((node) => node.id)).toEqual(["b", "e"]);
        expect(tree[0]?.children[0]?.children.map((node) => node.id)).toEqual(["c", "d"]);
        expect(tree[1]?.children).toEqual([]);
    });

    test("treats a row whose parent is not in the list as a root", () => {
        expect(buildTree([{ id: "x", parent_id: "missing" }]).map((node) => node.id)).toEqual(["x"]);
    });
});

describe("descendantIds", () => {
    test("returns every level below the node, without the node", () => {
        expect([...descendantIds(rows, "a")].sort()).toEqual(["b", "c", "d", "e"]);
        expect(descendantIds(rows, "c").size).toBe(0);
    });

    test("stops on a cycle in bad data", () => {
        const cyclic = [{ id: "p", parent_id: "q" }, { id: "q", parent_id: "p" }];
        expect([...descendantIds(cyclic, "p")]).toEqual(["q"]);
    });
});

describe("wouldCreateCycle", () => {
    test("rejects the node itself and any descendant as the new parent", () => {
        expect(wouldCreateCycle(rows, "a", "a")).toBe(true);
        expect(wouldCreateCycle(rows, "a", "c")).toBe(true);
        expect(wouldCreateCycle(rows, "b", "d")).toBe(true);
    });

    test("allows a root move, a sibling and another branch", () => {
        expect(wouldCreateCycle(rows, "b", null)).toBe(false);
        expect(wouldCreateCycle(rows, "e", "b")).toBe(false);
        expect(wouldCreateCycle(rows, "a", "f")).toBe(false);
    });
});

describe("roleDisplayName", () => {
    test("joins Division and Position with a middle dot", () => {
        expect(roleDisplayName({ name: "IC" }, { name: "Staff" })).toBe("IC · Staff");
    });
});

describe("nextAvailableSlug", () => {
    test("returns the base, then -2, -3 for taken values", () => {
        expect(nextAvailableSlug("ic-staff", [], 200)).toBe("ic-staff");
        expect(nextAvailableSlug("ic-staff", ["ic-staff"], 200)).toBe("ic-staff-2");
        expect(nextAvailableSlug("ic-staff", ["ic-staff", "ic-staff-2"], 200)).toBe("ic-staff-3");
    });

    test("cuts the base so the suffix fits the column", () => {
        const base = "a".repeat(100);
        const slug = nextAvailableSlug(base, [base], 100);
        expect(slug).toBe(`${"a".repeat(98)}-2`);
        expect(slug.length).toBe(100);
    });

    test("slugLookupPrefix keeps room for a suffix", () => {
        expect(slugLookupPrefix("abcdefghij", 12)).toBe("abcd");
        expect(slugLookupPrefix("ab", 200)).toBe("ab");
    });
});

describe("missingPermissions", () => {
    test("lists required keys the holder lacks, once each", () => {
        expect(missingPermissions(["a", "b"], ["b", "c", "c"])).toEqual(["c"]);
        expect(missingPermissions(["a"], [])).toEqual([]);
    });
});

describe("isProtectedRole", () => {
    test("protects the developer slug and every system Position", () => {
        expect(isProtectedRole({ slug: "developer", position: { is_system: false } })).toBe(true);
        expect(isProtectedRole({ slug: "ops-head", position: { is_system: true } })).toBe(true);
        expect(isProtectedRole({ slug: "ops-head", position: { is_system: false } })).toBe(false);
    });
});
```

- [ ] **Step 2: Write the failing DB tests for Role assignment**

Create `apps/api/src/test/lib/role-assignment.test.ts`:

```ts
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import prisma from "../../config/prisma.js";
import { ConflictError, ForbiddenError, NotFoundError } from "../../lib/errors.js";
import { RBAC_GRANT, takeLock } from "../../lib/rbac/locks.js";
import {
    assertPermissionsDelegable,
    assertRoleAssignable,
    type RoleAssignmentVia,
} from "../../lib/rbac/role-assignment.js";
import { cleanupRbacFixtures, createAccountFixture, createRoleFixture, type RoleFixture } from "../fixtures/rbac.js";
import { TEST_SUPERADMIN_ID } from "../setup.js";

const PREFIX = `rasg-${Date.now()}`;
const MISSING = "11111111-1111-4111-8111-111111111111";

let actorRole: RoleFixture;
let plainRole: RoleFixture;
let richRole: RoleFixture;
let systemRole: RoleFixture;
let hiddenRole: RoleFixture;
let actorId: string;
let targetId: string;
let protectedTargetId: string;

beforeAll(async () => {
    actorRole = await createRoleFixture(PREFIX, "actor", { permissions: ["system:account:assign", "supplier:read"] });
    plainRole = await createRoleFixture(PREFIX, "plain", { permissions: ["supplier:read"] });
    richRole = await createRoleFixture(PREFIX, "rich", { permissions: ["supplier:read", "inventory:fg:read"] });
    systemRole = await createRoleFixture(PREFIX, "system", { isSystem: true });
    hiddenRole = await createRoleFixture(PREFIX, "hidden", { hiddenDivision: true });
    actorId = await createAccountFixture(PREFIX, "actor", actorRole.roleId);
    targetId = await createAccountFixture(PREFIX, "target", plainRole.roleId);
    protectedTargetId = await createAccountFixture(PREFIX, "protected", systemRole.roleId);
});

afterAll(() => cleanupRbacFixtures(PREFIX));

const assign = (input: { actorId: string; targetAccountId: string | null; roleId: string; via: RoleAssignmentVia }) =>
    prisma.$transaction(async (tx) => {
        await takeLock(tx, RBAC_GRANT);
        return assertRoleAssignable(tx, input);
    });

const delegate = (actor: string, keys: string[]) =>
    prisma.$transaction(async (tx) => {
        await takeLock(tx, RBAC_GRANT);
        await assertPermissionsDelegable(tx, actor, keys);
    });

describe("assertRoleAssignable", () => {
    test("returns the Role when the actor holds every key of it", async () => {
        const role = await assign({ actorId, targetAccountId: targetId, roleId: plainRole.roleId, via: "rbac" });
        expect(role).toMatchObject({ id: plainRole.roleId, slug: `${PREFIX}-plain`, permissions: ["supplier:read"] });
        expect(role.position.is_system).toBe(false);
    });

    test("allows the create path (no target account)", async () => {
        await expect(assign({ actorId, targetAccountId: null, roleId: plainRole.roleId, via: "user" })).resolves.toMatchObject({
            id: plainRole.roleId,
        });
    });

    test("403 when the actor changes the own account", async () => {
        await expect(assign({ actorId, targetAccountId: actorId, roleId: plainRole.roleId, via: "rbac" })).rejects.toThrow(ForbiddenError);
    });

    test("404 for a missing Role and for a missing target account", async () => {
        await expect(assign({ actorId, targetAccountId: targetId, roleId: MISSING, via: "rbac" })).rejects.toThrow(NotFoundError);
        await expect(assign({ actorId, targetAccountId: MISSING, roleId: plainRole.roleId, via: "rbac" })).rejects.toThrow(NotFoundError);
    });

    test("409 ROLE_DIVISION_HIDDEN for a Role in a hidden Division", async () => {
        const error = await assign({ actorId, targetAccountId: targetId, roleId: hiddenRole.roleId, via: "rbac" }).catch((e: unknown) => e);
        expect(error).toBeInstanceOf(ConflictError);
        expect(error).toMatchObject({ statusCode: 409, code: "ROLE_DIVISION_HIDDEN" });
    });

    test("403 when a non-system actor assigns a system Role", async () => {
        await expect(assign({ actorId, targetAccountId: targetId, roleId: systemRole.roleId, via: "rbac" })).rejects.toThrow(ForbiddenError);
    });

    test("403 when a non-system actor changes an account that holds a system Role", async () => {
        await expect(
            assign({ actorId, targetAccountId: protectedTargetId, roleId: plainRole.roleId, via: "rbac" }),
        ).rejects.toThrow(ForbiddenError);
    });

    test("a system actor (from the DB) may assign a system Role through RBAC", async () => {
        await expect(
            assign({ actorId: TEST_SUPERADMIN_ID, targetAccountId: targetId, roleId: systemRole.roleId, via: "rbac" }),
        ).resolves.toMatchObject({ id: systemRole.roleId });
    });

    test("the user path rejects system Roles and protected targets for every actor", async () => {
        await expect(
            assign({ actorId: TEST_SUPERADMIN_ID, targetAccountId: targetId, roleId: systemRole.roleId, via: "user" }),
        ).rejects.toThrow(ForbiddenError);
        await expect(
            assign({ actorId: TEST_SUPERADMIN_ID, targetAccountId: protectedTargetId, roleId: plainRole.roleId, via: "user" }),
        ).rejects.toThrow(ForbiddenError);
        await expect(
            assign({ actorId: TEST_SUPERADMIN_ID, targetAccountId: null, roleId: systemRole.roleId, via: "user" }),
        ).rejects.toThrow(ForbiddenError);
    });

    test("403 with the missing key when the Role holds a key the actor lacks", async () => {
        await expect(assign({ actorId, targetAccountId: targetId, roleId: richRole.roleId, via: "rbac" })).rejects.toThrow(
            /inventory:fg:read/,
        );
        await expect(assign({ actorId, targetAccountId: null, roleId: richRole.roleId, via: "user" })).rejects.toThrow(ForbiddenError);
    });

    test("reads the actor's keys from the DB, not from a token", async () => {
        await prisma.role.update({ where: { id: actorRole.roleId }, data: { permissions: ["system:account:assign"] } });
        try {
            await expect(assign({ actorId, targetAccountId: targetId, roleId: plainRole.roleId, via: "rbac" })).rejects.toThrow(
                /supplier:read/,
            );
        } finally {
            await prisma.role.update({ where: { id: actorRole.roleId }, data: { permissions: ["system:account:assign", "supplier:read"] } });
        }
    });

    test("waits for the target row lock and checks the committed Role", async () => {
        const raceId = await createAccountFixture(PREFIX, "race", plainRole.roleId);
        let pending: Promise<unknown> | undefined;
        await prisma.$transaction(async (tx) => {
            await tx.account.update({ where: { id: raceId }, data: { role_id: systemRole.roleId } });
            pending = assign({ actorId, targetAccountId: raceId, roleId: plainRole.roleId, via: "rbac" }).then(
                () => "resolved",
                (error: unknown) => error,
            );
            await Bun.sleep(300);
        });
        expect(await pending).toBeInstanceOf(ForbiddenError);
    });
});

describe("assertPermissionsDelegable", () => {
    test("allows keys the actor holds and an empty list", async () => {
        await expect(delegate(actorId, ["supplier:read"])).resolves.toBeUndefined();
        await expect(delegate(actorId, [])).resolves.toBeUndefined();
    });

    test("403 with the key list when the actor lacks a key", async () => {
        await expect(delegate(actorId, ["supplier:read", "inventory:fg:read"])).rejects.toThrow(/inventory:fg:read/);
    });

    test("a system actor (from the DB) may add any key", async () => {
        await expect(delegate(TEST_SUPERADMIN_ID, ["inventory:fg:read", "user:create"])).resolves.toBeUndefined();
    });
});
```

- [ ] **Step 3: Run the tests to verify they fail**

Run: `cd apps/api && bun test --serial --timeout 60000 src/test/lib/rbac-helpers.test.ts src/test/lib/role-assignment.test.ts`
Expected: FAIL — `Cannot find module '../../lib/rbac/division-tree.js'` (and the other `lib/rbac` modules).

- [ ] **Step 4: Write the pure helpers**

Create `apps/api/src/lib/rbac/locks.ts`:

```ts
import type { Prisma } from "@prisma/client";

// Global transaction-scoped advisory lock keys for RBAC changes (#109, spec §8).
export const DIVISION_TREE = 7_301_001;
export const POSITION_ORDER = 7_301_002;
export const RBAC_GRANT = 7_301_003;

export type RbacLockKey = typeof DIVISION_TREE | typeof POSITION_ORDER | typeof RBAC_GRANT;

/** Take the lock as the first statement of a `$transaction`. Postgres releases it at commit or rollback. */
export async function takeLock(tx: Prisma.TransactionClient, key: RbacLockKey): Promise<void> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${key}::bigint)`;
}
```

Create `apps/api/src/lib/rbac/role-name.ts`:

```ts
export const ROLE_NAME_SEPARATOR = " · ";

/** A Role has no stored name. Its display name is "<Division name> · <Position name>" (spec §3 rule 3). */
export function roleDisplayName(division: { name: string }, position: { name: string }): string {
    return `${division.name}${ROLE_NAME_SEPARATOR}${position.name}`;
}
```

Create `apps/api/src/lib/rbac/slug.ts`:

```ts
const SUFFIX_ROOM = 8;

/**
 * Return `base`, or `base-2`, `base-3`, … — the first value not in `taken`
 * (spec §3 rules 4–5). Cut `base` so the result fits `maxLength`.
 */
export function nextAvailableSlug(base: string, taken: Iterable<string>, maxLength: number): string {
    const used = new Set(taken);
    for (let n = 1; ; n += 1) {
        const suffix = n === 1 ? "" : `-${n}`;
        const candidate = `${base.slice(0, maxLength - suffix.length).replace(/-+$/, "")}${suffix}`;
        if (!used.has(candidate)) return candidate;
    }
}

/** Prefix for the `startsWith` query that loads the taken slugs for `nextAvailableSlug`. */
export function slugLookupPrefix(base: string, maxLength: number): string {
    return base.slice(0, Math.max(1, maxLength - SUFFIX_ROOM));
}
```

Create `apps/api/src/lib/rbac/division-tree.ts`:

```ts
export type TreeRow = { id: string; parent_id: string | null };
export type TreeNode<T extends TreeRow> = T & { children: Array<TreeNode<T>> };

/** Build a forest. A row whose parent is not in `rows` becomes a root. Input order is kept. */
export function buildTree<T extends TreeRow>(rows: readonly T[]): Array<TreeNode<T>> {
    const nodes: Array<TreeNode<T>> = rows.map((row) => ({ ...row, children: [] }));
    const byId = new Map(nodes.map((node) => [node.id, node]));
    const roots: Array<TreeNode<T>> = [];
    for (const node of nodes) {
        const parent = node.parent_id === null ? undefined : byId.get(node.parent_id);
        if (parent && parent !== node) parent.children.push(node);
        else roots.push(node);
    }
    return roots;
}

/** Ids of every level below `id`. `id` itself is not in the result. Safe on cyclic data. */
export function descendantIds(rows: readonly TreeRow[], id: string): Set<string> {
    const children = new Map<string, string[]>();
    for (const row of rows) {
        if (row.parent_id === null) continue;
        const list = children.get(row.parent_id) ?? [];
        list.push(row.id);
        children.set(row.parent_id, list);
    }
    const result = new Set<string>();
    const stack = [id];
    for (let current = stack.pop(); current !== undefined; current = stack.pop()) {
        for (const child of children.get(current) ?? []) {
            if (child === id || result.has(child)) continue;
            result.add(child);
            stack.push(child);
        }
    }
    return result;
}

/** True when `newParentId` is `id` or one of its descendants. */
export function wouldCreateCycle(rows: readonly TreeRow[], id: string, newParentId: string | null): boolean {
    if (newParentId === null) return false;
    return newParentId === id || descendantIds(rows, id).has(newParentId);
}
```

- [ ] **Step 5: Write the Role-assignment helper**

Create `apps/api/src/lib/rbac/role-assignment.ts`:

```ts
import type { Prisma } from "@prisma/client";
import { ConflictError, ForbiddenError, NotFoundError } from "../errors.js";

export type RoleAssignmentVia = "rbac" | "user";

export type AssignableRole = {
    id: string;
    slug: string;
    permissions: string[];
    division: { id: string; name: string; slug: string };
    position: { id: string; name: string; slug: string; is_system: boolean };
};

type ProtectableRole = { slug: string; position: { is_system: boolean } };
type ActorAccess = { permissions: string[]; is_system: boolean };

const ROLE_SELECT = {
    id: true,
    slug: true,
    permissions: true,
    division: { select: { id: true, name: true, slug: true, deleted_at: true } },
    position: { select: { id: true, name: true, slug: true, is_system: true } },
} satisfies Prisma.RoleSelect;

/** Developer and system Roles stay under system-actor control (#108). */
export function isProtectedRole(role: ProtectableRole): boolean {
    return role.slug === "developer" || role.position.is_system;
}

/** Keys in `required` that `held` does not contain, each once. */
export function missingPermissions(held: readonly string[], required: readonly string[]): string[] {
    const set = new Set(held);
    return [...new Set(required)].filter((key) => !set.has(key));
}

// Spec §8: the actor's access comes from the DB in the same transaction, never from token claims.
async function readActorAccess(tx: Prisma.TransactionClient, actorId: string): Promise<ActorAccess> {
    const actor = await tx.account.findUnique({
        where: { id: actorId },
        select: { status: true, role: { select: { permissions: true, position: { select: { is_system: true } } } } },
    });
    if (!actor || actor.status !== "ACTIVE") throw new ForbiddenError("Akun Anda tidak aktif");
    return { permissions: actor.role.permissions, is_system: actor.role.position.is_system };
}

/**
 * Protection and delegation rules for every path that sets a Role on an Account
 * (spec §8): PATCH /rbac/accounts/:id/role (via "rbac"), PATCH /users/:id/role and
 * POST /users (via "user"). Call inside `$transaction` after `takeLock(tx, RBAC_GRANT)`.
 * Pass `targetAccountId: null` for a new account.
 */
export async function assertRoleAssignable(
    tx: Prisma.TransactionClient,
    input: { actorId: string; targetAccountId: string | null; roleId: string; via: RoleAssignmentVia },
): Promise<AssignableRole> {
    // Rule 1: no change to the actor's own account.
    if (input.targetAccountId === input.actorId) {
        throw new ForbiddenError("Tidak dapat mengubah jabatan akun sendiri");
    }

    const role = await tx.role.findUnique({ where: { id: input.roleId }, select: ROLE_SELECT });
    if (!role) throw new NotFoundError("Jabatan tidak ditemukan");
    if (role.division.deleted_at !== null) {
        throw new ConflictError("Divisi jabatan ini disembunyikan", "ROLE_DIVISION_HIDDEN");
    }

    // Rule 4: lock the target row; read its current Role under the lock.
    let targetRole: ProtectableRole | null = null;
    if (input.targetAccountId !== null) {
        await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM accounts WHERE id = ${input.targetAccountId} FOR UPDATE`;
        const target = await tx.account.findUnique({
            where: { id: input.targetAccountId },
            select: { role: { select: { slug: true, position: { select: { is_system: true } } } } },
        });
        if (!target) throw new NotFoundError("Account tidak ditemukan");
        targetRole = target.role;
    }

    const actor = await readActorAccess(tx, input.actorId);
    const destinationProtected = isProtectedRole(role);

    // Rule 5: the User module never sets or changes a system Role.
    if (input.via === "user" && destinationProtected) {
        throw new ForbiddenError("Jabatan Developer atau System hanya dapat ditetapkan melalui RBAC");
    }
    // Rule 3 (and the User module for every actor): a protected account stays protected.
    if (targetRole && isProtectedRole(targetRole) && (input.via === "user" || !actor.is_system)) {
        throw new ForbiddenError("Akun dengan jabatan Developer atau System hanya dapat dikelola oleh akun System");
    }
    if (!actor.is_system) {
        // Rule 2 runs before delegation: a system Role has no keys and would pass the subset check.
        if (destinationProtected) {
            throw new ForbiddenError("Jabatan Developer atau System hanya dapat ditetapkan oleh akun System");
        }
        const missing = missingPermissions(actor.permissions, role.permissions);
        if (missing.length > 0) {
            throw new ForbiddenError(`Jabatan tujuan memuat hak akses di luar akses Anda: ${missing.join(", ")}`);
        }
    }

    return {
        id: role.id,
        slug: role.slug,
        permissions: role.permissions,
        division: { id: role.division.id, name: role.division.name, slug: role.division.slug },
        position: role.position,
    };
}

/**
 * Delegation rule for PUT /rbac/roles/:id/permissions (spec §8): a non-system actor
 * (per the DB) may add only keys that the actor holds now. Removing keys is free.
 * Call inside `$transaction` after `takeLock(tx, RBAC_GRANT)`.
 */
export async function assertPermissionsDelegable(
    tx: Prisma.TransactionClient,
    actorId: string,
    addedKeys: readonly string[],
): Promise<void> {
    if (addedKeys.length === 0) return;
    const actor = await readActorAccess(tx, actorId);
    if (actor.is_system) return;
    const missing = missingPermissions(actor.permissions, addedKeys);
    if (missing.length > 0) {
        throw new ForbiddenError(`Tidak dapat menambahkan hak akses yang tidak Anda miliki: ${missing.join(", ")}`);
    }
}
```

- [ ] **Step 6: Run the tests to verify they pass**

Run: `cd apps/api && bun test --serial --timeout 60000 src/test/lib/rbac-helpers.test.ts src/test/lib/role-assignment.test.ts`
Expected: PASS (all tests in both files).

Run: `cd apps/api && NODE_ENV=test ARCH_ONLY=1 bun test --timeout 60000 src/test/arch/dependencies.arch.test.ts`
Expected: PASS — B1 and C2 hold for `src/lib/rbac/**`.

- [ ] **Step 7: Commit**

```bash
git add apps/api/src/lib/rbac apps/api/src/test/lib/rbac-helpers.test.ts apps/api/src/test/lib/role-assignment.test.ts
git commit -m "feat(api): add RBAC lock, tree, slug and Role-assignment helpers

Refs #109"
```

### Task 5: Auth, `me` and `master/user` on the Role model; restore app loading

**REQUIRED SKILL:** `backend-service`, `backend-controller-routes`, `backend-type-safety`, `backend-testing`, `rbac-permissions`

**Files:**
- Modify: `apps/api/src/modules/application/rbac/rbac.route.ts` (interim mount, full file)
- Modify: `apps/api/src/modules/application/user/user.route.ts:53` (interim pick)
- Modify: `apps/api/src/modules/auth/auth.service.ts:1-16,61-126,190-211,254-285`
- Modify: `apps/api/src/modules/application/me/me.shared.ts` (full file)
- Modify: `apps/api/src/modules/application/me/me.service.ts:16,36-50,146-170`
- Modify: `apps/api/src/modules/application/master/user/user.service.ts:24`
- Modify: `apps/api/src/test/auth/auth.service.test.ts:1-26` and append a `describe`
- Modify: `apps/api/src/test/auth/auth.route.test.ts:25-35`
- Modify: `apps/api/src/test/me/me.service.test.ts:24-33,64-66`
- Modify: `apps/api/src/test/me/me.route.test.ts`, `apps/api/src/test/me/address/address.route.test.ts`, `apps/api/src/test/me/address/address.service.test.ts`, `apps/api/src/test/me/signature/signature.route.test.ts`, `apps/api/src/test/me/signature/signature.service.test.ts` (fixture lines)
- Modify: `apps/api/src/test/master/user/service.test.ts:1-56`, `apps/api/src/test/master/user/route.test.ts:1-37`

**Interfaces:**
- Consumes: `roleDisplayName` (Task 4); `ResponseMeProfileSchema` with `account.role` (Task 2); fixtures (Task 3).
- Produces:
  - Access token claims: `role = account.role.slug`, `perms = account.role.permissions`, `is_system = account.role.position.is_system`.
  - Login `user` and `GET /api/auth/me` `account`: unchanged keys — `role` (Role slug), `position: { name, slug }` (Position master), `division: { name, slug }`, `permissions`, `is_system` (plan refinement 1).
  - `GET /api/app/me` and other `me` responses: `account.role = { slug, name, division: { name, slug }, position: { name, slug } }`.
  - `listMasterUsers`: excludes accounts whose Role Position is system or whose Role slug is `developer`.
  - `app.js` loads again. Until Task 8/9, `/rbac/positions`, `/rbac/roles` and `/rbac/accounts` answer 404.

- [ ] **Step 1: Restore app loading (interim)**

Replace `apps/api/src/modules/application/rbac/rbac.route.ts` with:

```ts
import { Hono } from "hono";
import { authenticate } from "../../../middleware/auth.js";
import divisionRoute from "./division/division.route.js";
import permissionRoute from "./permission/permission.route.js";
import type { RequestUser } from "../../../types/index.js";

const rbacRoute = new Hono<{ Variables: { user: RequestUser } }>();

rbacRoute.use("*", authenticate);

rbacRoute.route("/divisions", divisionRoute);
rbacRoute.route("/permissions", permissionRoute);
// Task 8 mounts /positions. Task 9 mounts /roles and /accounts.

export default rbacRoute;
```

In `apps/api/src/modules/application/user/user.route.ts` line 53, replace `RequestUserSchema.pick({ position_id: true })` with `RequestUserSchema.pick({ role_id: true })`. Task 10 renames the path and the handler.

Step 7 proves that `app.js` loads: `auth.route.test.ts`, `me.route.test.ts` and `master/user/route.test.ts` import it.

- [ ] **Step 2: Move the test fixtures to the Role model**

In `apps/api/src/test/auth/auth.service.test.ts`, replace lines 1–26 with:

```ts
import { afterAll, describe, test, expect } from "bun:test";
import prisma from "../../config/prisma.js";
import { hashPassword } from "../../lib/password.js";
import { decryptAccess, decryptRefresh } from "../../lib/paseto.js";
import { login, refresh, logout, me } from "../../modules/auth/auth.service.js";
import { cleanupRbacFixtures, createRoleFixture } from "../fixtures/rbac.js";

const device = { ip: "127.0.0.1", userAgent: "bun-test/1.0" };
const PASSWORD = "Password1!";
const PREFIX = `auth-svc-${Date.now()}`;

afterAll(() => cleanupRbacFixtures(PREFIX));

/** Register was removed — seed accounts directly via Prisma. */
async function createAccount(email: string, firstName = "Svc", roleSlug = "staff") {
    const role = await prisma.role.findUnique({ where: { slug: roleSlug } });
    if (!role) throw new Error(`Role ${roleSlug} not found — check src/test/setup.ts`);
    const acc = await prisma.account.create({
        data: {
            email,
            password: await hashPassword(PASSWORD),
            status: "ACTIVE",
            role_id: role.id,
        },
    });
    await prisma.user.create({
        data: { account_id: acc.id, first_name: firstName },
    });
    return acc;
}
```

Append to `apps/api/src/test/auth/auth.service.test.ts`:

```ts
// ── Role claims (#109) ────────────────────────────────────────────────
describe("Role claims", () => {
    test("a staff login keeps the session shape and carries non-system claims", async () => {
        await createAccount("claims-staff@example.com");
        const result = await login({ email: "claims-staff@example.com", password: PASSWORD }, device);
        expect(result.user).toMatchObject({
            role: "staff",
            is_system: false,
            position: { name: "Staff", slug: "staff" },
            division: { name: "Test Unit", slug: "test-unit" },
            permissions: [],
        });
        expect(await decryptAccess(result.accessToken)).toMatchObject({ role: "staff", is_system: false, perms: [] });
    });

    test("is_system comes from the Role's Position", async () => {
        await createAccount("claims-sys@example.com", "Sys", "superadmin");
        const result = await login({ email: "claims-sys@example.com", password: PASSWORD }, device);
        expect(result.user).toMatchObject({
            role: "superadmin",
            is_system: true,
            position: { name: "Super Admin", slug: "superadmin" },
            division: { name: "System", slug: "system" },
        });
        expect(await decryptAccess(result.accessToken)).toMatchObject({ role: "superadmin", is_system: true });
    });

    test("refresh reads the current Role keys (system:role:manage after the migration)", async () => {
        const fixture = await createRoleFixture(PREFIX, "posmgr", { permissions: ["system:position:manage"] });
        const email = `${PREFIX}-posmgr@test.local`;
        const acc = await prisma.account.create({
            data: { email, password: await hashPassword(PASSWORD), status: "ACTIVE", role_id: fixture.roleId },
        });
        await prisma.user.create({ data: { account_id: acc.id, first_name: "PosMgr" } });
        const first = await login({ email, password: PASSWORD }, device);
        expect((await decryptAccess(first.accessToken)).perms).toEqual(["system:position:manage"]);

        // Migration step 8 adds the key to the Role while the old token lives.
        await prisma.role.update({
            where: { id: fixture.roleId },
            data: { permissions: ["system:position:manage", "system:role:manage"] },
        });
        const next = await refresh(first.refreshToken, device);
        expect((await decryptAccess(next.accessToken)).perms).toContain("system:role:manage");
    });

    test("me returns the same session shape as login", async () => {
        const acc = await createAccount("claims-me@example.com", "Me");
        const result = await me(acc.id);
        expect(result.account).toMatchObject({
            role: "staff",
            is_system: false,
            position: { name: "Staff", slug: "staff" },
            division: { name: "Test Unit", slug: "test-unit" },
        });
    });
});
```

In `apps/api/src/test/auth/auth.route.test.ts`, replace lines 25–35 (the start of `createAccount` up to the closing `});` of `prisma.account.create`) with:

```ts
async function createAccount(email: string) {
  const staff = await prisma.role.findUnique({ where: { slug: 'staff' } });
  if (!staff) throw new Error('STAFF role not found — check src/test/setup.ts');
  const acc = await prisma.account.create({
    data: {
      email,
      password: await hashPassword(PASSWORD),
      status: 'ACTIVE',
      role_id: staff.id,
    },
  });
```

Keep the rest of the function and the assertions at lines 161–162 unchanged: `position.slug` is still `staff`, and `division` still has `name` and `slug`.

Apply two exact replacements in the six `me` test files:

```bash
cd apps/api/src/test
perl -0pi -e 's/const position = await prisma\.position\.findUniqueOrThrow\(\{ where: \{ slug: "staff" \} \}\);/const staffRole = await prisma.role.findUniqueOrThrow({ where: { slug: "staff" } });/g; s/position_id:(\s*)position\.id/role_id:$1staffRole.id/g' \
  me/me.service.test.ts me/me.route.test.ts me/address/address.route.test.ts me/address/address.service.test.ts \
  me/signature/signature.route.test.ts me/signature/signature.service.test.ts
grep -n "position" me/me.route.test.ts me/address/*.test.ts me/signature/*.test.ts
```

Expected: the `grep` prints nothing.

In `apps/api/src/test/me/me.service.test.ts`, remove the comment line `// Get seeded staff position` (line 24). Add `import { ResponseMeProfileSchema } from "../../modules/application/me/me.schema.js";` after the other imports. Replace the three `result.account.position` assertions (old lines 64–66) with:

```ts
        expect(result.account.role).toEqual({
            slug: "staff",
            name: "Test Unit · Staff",
            division: { name: "Test Unit", slug: "test-unit" },
            position: { name: "Staff", slug: "staff" },
        });
        expect(ResponseMeProfileSchema.safeParse(result).success).toBe(true);
```

In `apps/api/src/test/master/user/service.test.ts`, replace lines 1–56 (imports through `afterAll`) with:

```ts
import { describe, test, expect, beforeAll, afterAll } from "bun:test";
import prisma from "../../../config/prisma.js";
import { listMasterUsers } from "../../../modules/application/master/user/user.service.js";
import { cleanupRbacFixtures, createRoleFixture } from "../../fixtures/rbac.js";

const PREFIX = `mu-svc-${Date.now()}`;

beforeAll(async () => {
  const normal = await createRoleFixture(PREFIX, "staff");
  const sys = await createRoleFixture(PREFIX, "sys", { isSystem: true });
  // The test reset seeds the `developer` Role (src/test/setup.ts → seedRbac).
  const developer = await prisma.role.findUniqueOrThrow({ where: { slug: "developer" } });

  const mk = async (email: string, status: "ACTIVE" | "SUSPENDED", roleId: string, first: string, last: string | null) => {
    await prisma.account.create({
      data: { email, password: "x", status, role_id: roleId, user: { create: { first_name: first, last_name: last } } },
    });
  };

  await mk(`${PREFIX}-anna@t.local`, "ACTIVE", normal.roleId, "Anna", "Smith");   // appears
  await mk(`${PREFIX}-bob@t.local`, "SUSPENDED", normal.roleId, "Bob", "Jones");  // excluded: suspended
  await mk(`${PREFIX}-sys@t.local`, "ACTIVE", sys.roleId, "Sysuser", null);       // excluded: system Position
  await mk(`${PREFIX}-dev@t.local`, "ACTIVE", developer.id, "Devon", null);       // excluded: developer slug
});

afterAll(() => cleanupRbacFixtures(PREFIX));
```

In `apps/api/src/test/master/user/route.test.ts`, replace lines 1–37 with:

```ts
import { describe, test, expect, beforeAll, afterAll } from "bun:test";
import app from "../../../app.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { getAllPermissions } from "../../../lib/permissions.js";
import { ResponseMasterUserSchema } from "../../../modules/application/master/user/user.schema.js";
import { cleanupRbacFixtures, createAccountFixture, createRoleFixture } from "../../fixtures/rbac.js";
import prisma from "../../../config/prisma.js";
import { TEST_SUPERADMIN_ID, TEST_STAFF_ID } from "../../setup.js";

const ALL_PERMS = getAllPermissions().map((p) => p.key);
const PREFIX = `mu-rt-${Date.now()}`;
let superToken: string;
let noPermToken: string;

beforeAll(async () => {
  superToken = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: ALL_PERMS, is_system: true, email: "superadmin@test.local" });
  noPermToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: [], is_system: false, email: "staff@test.local" });

  const role = await createRoleFixture(PREFIX, "staff");
  const accountId = await createAccountFixture(PREFIX, "carol", role.roleId);
  await prisma.user.update({ where: { account_id: accountId }, data: { first_name: "Carol", last_name: "White" } });
});

afterAll(() => cleanupRbacFixtures(PREFIX));
```

In the same file, replace both `${PREFIX}-carol@t.local` strings with `${PREFIX}-carol@test.local` (lines 53 and 61 of the old file).

- [ ] **Step 3: Run the tests to verify they fail**

Run: `cd apps/api && bun test --serial --timeout 60000 src/test/auth src/test/me src/test/master/user`
Expected: FAIL — `auth.service` and `me.shared` still select `account.position` (Prisma `Unknown field 'position'`), and `master/user` filters on `position`.

- [ ] **Step 4: Read the Role in `auth.service.ts`**

In `apps/api/src/modules/auth/auth.service.ts`, add after line 16 (`import type { RefreshClaims } ...`):

```ts
import type { Prisma } from "@prisma/client";

const SESSION_ROLE_SELECT = {
    slug: true,
    permissions: true,
    division: { select: { name: true, slug: true } },
    position: { select: { name: true, slug: true, is_system: true } },
} satisfies Prisma.RoleSelect;

type SessionRole = Prisma.RoleGetPayload<{ select: typeof SESSION_ROLE_SELECT }>;

// The session shape stays as before #109 (plan refinement 1): `role` is the Role
// slug, `position` and `division` are the master names. The FE builds the display name.
function sessionAccess(role: SessionRole) {
    return {
        role: role.slug,
        position: { name: role.position.name, slug: role.position.slug },
        division: role.division,
        permissions: role.permissions,
        is_system: role.position.is_system,
    };
}
```

In `login`, replace the `include` block (old lines 68–71) with:

```ts
        include: {
            role: { select: SESSION_ROLE_SELECT },
            user: true,
        },
```

Replace old lines 98–125 (from `const perms = account.position.permissions;` to the end of the `return`) with:

```ts
    const access = sessionAccess(account.role);

    const [accessToken, refreshToken] = await Promise.all([
        encryptAccess({ sub: account.id, role: access.role, perms: access.permissions, is_system: access.is_system, email: account.email }),
        encryptRefresh({ sub: account.id, jti, fid: familyId }),
    ]);

    return {
        user: {
            id: account.id,
            email: account.email,
            status: account.status,
            ...access,
            profile: {
                first_name: account.user?.first_name ?? "",
                last_name: account.user?.last_name ?? null,
                photo: account.user?.photo ?? null,
            },
        },
        accessToken,
        refreshToken,
        accessTokenExpiresIn: env.ACCESS_TOKEN_TTL_SEC,
        refreshTokenExpiresIn: env.REFRESH_TOKEN_TTL_SEC,
    };
```

In `refresh`, replace old lines 190–194 with:

```ts
    // Fetch the current Role + permissions for the new access token
    const account = await prisma.account.findUnique({
        where: { id: record.account_id },
        include: { role: { select: { slug: true, permissions: true, position: { select: { is_system: true } } } } },
    });
```

and replace old lines 206–211 with:

```ts
    const [accessToken, refreshToken] = await Promise.all([
        encryptAccess({
            sub: account.id,
            role: account.role.slug,
            perms: account.role.permissions,
            is_system: account.role.position.is_system,
            email: account.email,
        }),
        encryptRefresh({ sub: account.id, jti: newJtiValue, fid: claims.fid }),
    ]);
```

Replace `me` (old lines 254–285) with:

```ts
export async function me(sub: string) {
    const account = await prisma.account.findUnique({
        where: { id: sub },
        include: {
            user: true,
            role: { select: SESSION_ROLE_SELECT },
        },
    });

    assertActiveAccount(account);

    return {
        account: {
            id: account.id,
            email: account.email,
            status: account.status,
            ...sessionAccess(account.role),
            profile: {
                first_name: account.user?.first_name ?? "",
                last_name: account.user?.last_name ?? null,
                photo: account.user?.photo ?? null,
            },
            created_at: account.created_at.toISOString(),
        },
    };
}
```

- [ ] **Step 5: Return `account.role` from the `me` module**

Replace `apps/api/src/modules/application/me/me.shared.ts` with:

```ts
import prisma from "../../../config/prisma.js";
import { UnauthorizedError } from "../../../lib/errors.js";
import type { Prisma } from "@prisma/client";

export const PROFILE_ACCOUNT_SELECT = {
    id:         true,
    email:      true,
    status:     true,
    created_at: true,
    role: {
        select: {
            slug:     true,
            division: { select: { name: true, slug: true } },
            position: { select: { name: true, slug: true } },
        },
    },
} satisfies Prisma.AccountSelect;

export async function findUserOrThrow(accountId: string) {
    const user = await prisma.user.findUnique({
        where: { account_id: accountId },
        include: { account: { select: PROFILE_ACCOUNT_SELECT } },
    });
    if (!user) throw new UnauthorizedError("Account not found");
    return user;
}

export async function resolveUserId(accountId: string): Promise<string> {
    const user = await prisma.user.findUnique({
        where: { account_id: accountId },
        select: { id: true },
    });
    if (!user) throw new UnauthorizedError("Account not found");
    return user.id;
}
```

In `apps/api/src/modules/application/me/me.service.ts`:

1. Replace line 16 with:

```ts
import { roleDisplayName } from "../../../lib/rbac/role-name.js";
import { findUserOrThrow, PROFILE_ACCOUNT_SELECT } from "./me.shared.js";
```

2. In `updateProfile`, replace the `include: { account: { select: { ... } } }` block (old lines 36–50) with:

```ts
            include: { account: { select: PROFILE_ACCOUNT_SELECT } },
```

3. In `toProfileDTO`, replace the `position: { ... }` block (old lines 155–159) with:

```ts
            role: {
                slug: account.role.slug,
                name: roleDisplayName(account.role.division, account.role.position),
                division: account.role.division,
                position: account.role.position,
            },
```

- [ ] **Step 6: Filter `master/user` on the Role**

In `apps/api/src/modules/application/master/user/user.service.ts` line 24, replace:

```ts
        position: { is_system: false, slug: { not: "developer" } },
```

with:

```ts
        role: { slug: { not: "developer" }, position: { is_system: false } },
```

- [ ] **Step 7: Run the tests to verify they pass**

Run: `cd apps/api && bun test --serial --timeout 60000 src/test/auth src/test/me src/test/master/user src/test/middleware/rate.limit.test.ts`
Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add apps/api/src/modules/auth/auth.service.ts apps/api/src/modules/application/me apps/api/src/modules/application/master/user/user.service.ts \
  apps/api/src/modules/application/rbac/rbac.route.ts apps/api/src/modules/application/user/user.route.ts \
  apps/api/src/test/auth apps/api/src/test/me apps/api/src/test/master/user
git commit -m "feat(api): read access from the Role in auth, me and master user

Refs #109"
```

### Task 6: Migration snapshot script for the production dump check

**REQUIRED SKILL:** `backend-type-safety`, `backend-testing`

**Files:**
- Create: `apps/api/scripts/rbac-migration-snapshot.ts`
- Create: `apps/api/src/test/scripts/rbac-migration-snapshot.test.ts`

**Interfaces:**
- Consumes: the old RBAC tables (`positions.division_id`, `accounts.position_id`) or the new tables (`roles`, `positions`, `accounts.role_id`).
- Produces:
  - CLI `bun scripts/rbac-migration-snapshot.ts --url <url>` → JSON array `[{ account_id, email, is_system, permissions (sorted) }]` on stdout.
  - CLI `bun scripts/rbac-migration-snapshot.ts --compare <before.json> <after.json>` → JSON report on stdout; exit `0` when equal, `1` on any difference, `2` on bad input.
  - `compareSnapshots(before, after): SnapshotDifference[]`, `expectedPermissions(permissions): string[]`, `parseSnapshot(value, label): AccountAccess[]`.
- Accepted differences (spec §4): a system account's permission list is not compared (the `is_system` bypass makes it unused; migration step 7 empties it). A holder of `system:position:manage` gains `system:role:manage` (step 8).
- The script only reads. It refuses a non-local host. It never connects to production.

- [ ] **Step 1: Write the failing test**

Create `apps/api/src/test/scripts/rbac-migration-snapshot.test.ts`:

```ts
import { describe, expect, test } from "bun:test";
import {
    compareSnapshots,
    expectedPermissions,
    parseSnapshot,
    type AccountAccess,
} from "../../../scripts/rbac-migration-snapshot.js";

const row = (account_id: string, permissions: string[], is_system = false, email = `${account_id}@x`): AccountAccess => ({
    account_id,
    email,
    is_system,
    permissions,
});

describe("expectedPermissions", () => {
    test("adds system:role:manage for a holder of system:position:manage", () => {
        expect(expectedPermissions(["system:position:manage", "a:b:c"])).toEqual(["a:b:c", "system:position:manage", "system:role:manage"]);
        expect(expectedPermissions(["a:b:c"])).toEqual(["a:b:c"]);
    });
});

describe("compareSnapshots", () => {
    test("equal snapshots have no difference, independent of order and duplicates", () => {
        const before = [row("a1", ["x:y:z", "a:b:c"]), row("a2", [])];
        const after = [row("a2", []), row("a1", ["a:b:c", "x:y:z", "a:b:c"])];
        expect(compareSnapshots(before, after)).toEqual([]);
    });

    test("accepts the documented changes: system list emptied, system:role:manage added", () => {
        const before = [row("sys", ["a:b:c", "x:y:z"], true), row("mgr", ["system:position:manage"])];
        const after = [row("sys", [], true), row("mgr", ["system:position:manage", "system:role:manage"])];
        expect(compareSnapshots(before, after)).toEqual([]);
    });

    test("reports a lost key, a gained key, a missing system:role:manage and an is_system change", () => {
        const before = [row("lost", ["a:b:c", "x:y:z"]), row("gain", ["a:b:c"]), row("mgr", ["system:position:manage"]), row("flag", [], true)];
        const after = [row("lost", ["a:b:c"]), row("gain", ["a:b:c", "q:r:s"]), row("mgr", ["system:position:manage"]), row("flag", [], false)];
        const reasons = compareSnapshots(before, after).map((d) => `${d.account_id}: ${d.reason}`);
        // Sorted by account_id: flag, gain, lost, mgr.
        expect(reasons).toHaveLength(4);
        expect(reasons[0]).toStartWith("flag: is_system");
        expect(reasons[1]).toStartWith("gain: permissions");
        expect(reasons[2]).toStartWith("lost: permissions");
        expect(reasons[3]).toStartWith("mgr: permissions");
    });

    test("reports a missing, an extra and a changed-email account", () => {
        const before = [row("gone", []), row("mail", [], false, "old@x")];
        const after = [row("mail", [], false, "new@x"), row("new", [])];
        expect(compareSnapshots(before, after)).toEqual([
            { account_id: "gone", reason: "missing after migration" },
            { account_id: "mail", reason: "email old@x -> new@x" },
            { account_id: "new", reason: "not present before migration" },
        ]);
    });
});

describe("parseSnapshot", () => {
    test("accepts the snapshot shape and rejects anything else", () => {
        expect(parseSnapshot([row("a1", ["a:b:c"])], "before")).toEqual([row("a1", ["a:b:c"])]);
        expect(() => parseSnapshot({ rows: [] }, "before")).toThrow("before: expected a JSON array");
        expect(() => parseSnapshot([{ account_id: "a1", email: "a@x", is_system: "no", permissions: [] }], "after")).toThrow("after[0]");
    });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `cd apps/api && bun test --serial src/test/scripts/rbac-migration-snapshot.test.ts`
Expected: FAIL — `Cannot find module '../../../scripts/rbac-migration-snapshot.js'`.

- [ ] **Step 3: Write the script**

Create `apps/api/scripts/rbac-migration-snapshot.ts`:

```ts
/**
 * RBAC migration dump check (#109, spec §4 and §10). Read-only.
 *
 *   bun scripts/rbac-migration-snapshot.ts --url <local DATABASE_URL> > before.json
 *   bun scripts/rbac-migration-snapshot.ts --compare before.json after.json
 *
 * The snapshot works on the old shape (positions.division_id) and on the new
 * shape (roles). Snapshots hold e-mail addresses: keep them outside the repo and
 * delete them after the check.
 */
import { Client } from "pg";

export type AccountAccess = { account_id: string; email: string; is_system: boolean; permissions: string[] };
export type SnapshotDifference = { account_id: string; reason: string };

const POSITION_MANAGE = "system:position:manage";
const ROLE_MANAGE = "system:role:manage";
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);

const OLD_SHAPE_SQL = `
    SELECT a.id AS account_id, a.email, p.is_system, COALESCE(p.permissions, '{}') AS permissions
    FROM accounts a JOIN positions p ON p.id = a.position_id
    ORDER BY a.id`;

const NEW_SHAPE_SQL = `
    SELECT a.id AS account_id, a.email, pos.is_system, COALESCE(r.permissions, '{}') AS permissions
    FROM accounts a JOIN roles r ON r.id = a.role_id JOIN positions pos ON pos.id = r.position_id
    ORDER BY a.id`;

const sortedUnique = (values: readonly string[]): string[] => [...new Set(values)].sort();

/** Keys an account must hold after the migration (step 8 adds system:role:manage). */
export function expectedPermissions(permissions: readonly string[]): string[] {
    const set = new Set(permissions);
    if (set.has(POSITION_MANAGE)) set.add(ROLE_MANAGE);
    return [...set].sort();
}

export function compareSnapshots(before: readonly AccountAccess[], after: readonly AccountAccess[]): SnapshotDifference[] {
    const differences: SnapshotDifference[] = [];
    const remaining = new Map(after.map((account) => [account.account_id, account]));
    for (const old of [...before].sort((a, b) => a.account_id.localeCompare(b.account_id))) {
        const next = remaining.get(old.account_id);
        if (!next) {
            differences.push({ account_id: old.account_id, reason: "missing after migration" });
            continue;
        }
        remaining.delete(old.account_id);
        if (next.email !== old.email) {
            differences.push({ account_id: old.account_id, reason: `email ${old.email} -> ${next.email}` });
        }
        if (next.is_system !== old.is_system) {
            differences.push({ account_id: old.account_id, reason: `is_system ${old.is_system} -> ${next.is_system}` });
            continue;
        }
        // A system account bypasses every key check; its list is not used (migration step 7 empties it).
        if (old.is_system) continue;
        const expected = expectedPermissions(old.permissions);
        const actual = sortedUnique(next.permissions);
        if (expected.join("\n") !== actual.join("\n")) {
            differences.push({
                account_id: old.account_id,
                reason: `permissions expected [${expected.join(", ")}] got [${actual.join(", ")}]`,
            });
        }
    }
    for (const extra of [...remaining.values()].sort((a, b) => a.account_id.localeCompare(b.account_id))) {
        differences.push({ account_id: extra.account_id, reason: "not present before migration" });
    }
    return differences;
}

export function parseSnapshot(value: unknown, label: string): AccountAccess[] {
    if (!Array.isArray(value)) throw new Error(`${label}: expected a JSON array`);
    return value.map((item: unknown, index): AccountAccess => {
        if (typeof item !== "object" || item === null) throw new Error(`${label}[${index}]: expected an object`);
        const { account_id, email, is_system, permissions } = item as Record<string, unknown>;
        if (
            typeof account_id !== "string" ||
            typeof email !== "string" ||
            typeof is_system !== "boolean" ||
            !Array.isArray(permissions) ||
            !permissions.every((key): key is string => typeof key === "string")
        ) {
            throw new Error(`${label}[${index}]: invalid account row`);
        }
        return { account_id, email, is_system, permissions };
    });
}

async function detectShape(client: Client): Promise<"old" | "new"> {
    const { rows } = await client.query<{ old_shape: boolean; new_shape: boolean }>(`
        SELECT
          EXISTS (SELECT 1 FROM information_schema.columns
                  WHERE table_schema = current_schema() AND table_name = 'positions' AND column_name = 'division_id') AS old_shape,
          EXISTS (SELECT 1 FROM information_schema.tables
                  WHERE table_schema = current_schema() AND table_name = 'roles') AS new_shape`);
    const shape = rows[0];
    if (shape?.old_shape && !shape.new_shape) return "old";
    if (shape?.new_shape && !shape.old_shape) return "new";
    throw new Error("Unknown RBAC schema shape: expected positions.division_id (old) or roles (new)");
}

async function takeSnapshot(client: Client): Promise<AccountAccess[]> {
    const shape = await detectShape(client);
    const { rows } = await client.query<AccountAccess>(shape === "old" ? OLD_SHAPE_SQL : NEW_SHAPE_SQL);
    return rows.map((account) => ({ ...account, permissions: sortedUnique(account.permissions) }));
}

async function main(args: string[]): Promise<number> {
    const compareAt = args.indexOf("--compare");
    if (compareAt >= 0) {
        const beforePath = args[compareAt + 1];
        const afterPath = args[compareAt + 2];
        if (!beforePath || !afterPath) {
            console.error("Usage: --compare <before.json> <after.json>");
            return 2;
        }
        const before = parseSnapshot(await Bun.file(beforePath).json(), "before");
        const after = parseSnapshot(await Bun.file(afterPath).json(), "after");
        const differences = compareSnapshots(before, after);
        console.log(JSON.stringify({ accounts_before: before.length, accounts_after: after.length, differences }, null, 2));
        return differences.length === 0 ? 0 : 1;
    }

    const urlAt = args.indexOf("--url");
    const url = urlAt >= 0 ? args[urlAt + 1] : undefined;
    if (!url) {
        console.error("Usage: --url <local DATABASE_URL> | --compare <before.json> <after.json>");
        return 2;
    }
    if (!LOCAL_HOSTS.has(new URL(url).hostname)) {
        console.error("Refused: the snapshot runs only against a local restore of the dump");
        return 2;
    }
    const client = new Client({ connectionString: url.replace(/\?.*$/, "") });
    await client.connect();
    try {
        console.log(JSON.stringify(await takeSnapshot(client), null, 2));
    } finally {
        await client.end();
    }
    return 0;
}

if (import.meta.main) process.exit(await main(Bun.argv.slice(2)));
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `cd apps/api && bun test --serial src/test/scripts/rbac-migration-snapshot.test.ts`
Expected: PASS (6 tests).

Smoke-check the CLI against the feature test DB (new shape, read-only):

Run: `cd apps/api && bun scripts/rbac-migration-snapshot.ts --url "$(grep '^DATABASE_URL=' .env.test | cut -d= -f2- | tr -d '"')" | head -c 200`
Expected: a JSON array that starts with `[` and holds `account_id`, `email`, `is_system`, `permissions`.

- [ ] **Step 5: Commit**

```bash
git add apps/api/scripts/rbac-migration-snapshot.ts apps/api/src/test/scripts/rbac-migration-snapshot.test.ts
git commit -m "feat(api): add RBAC migration snapshot and compare script

Refs #109"
```

- [ ] **Step 6: Coordinator procedure — production dump check (not a worker step)**

The coordinator runs this once, after Tasks 1–5 are on the branch and before the PR leaves draft. The user provides the dump. The dump, the restore and the snapshots stay outside the repo. Never connect to production.

```bash
# 0. The user gives a pg_dump custom-format file. Keep it in the scratchpad, not in the repo.
DUMP=<absolute path the user gives>
SNAP=<scratchpad>/rbac-dump-check && mkdir -p "$SNAP"
cd /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/feature-rbac-org-structure/apps/api

# 1. Restore into a local throwaway database.
createdb -h localhost -p 5432 flamboyan_rbac_dump_test
pg_restore -h localhost -p 5432 --no-owner --no-privileges -d flamboyan_rbac_dump_test "$DUMP"
DUMP_URL="postgresql://$(whoami)@localhost:5432/flamboyan_rbac_dump_test?schema=public"

# 2. Snapshot before (old shape).
bun scripts/rbac-migration-snapshot.ts --url "$DUMP_URL" > "$SNAP/before.json"

# 3. Apply all pending migrations to that database only (explicit DATABASE_URL).
DATABASE_URL="$DUMP_URL" bunx prisma migrate status
DATABASE_URL="$DUMP_URL" bunx prisma migrate deploy

# 4. Snapshot after (new shape) and compare.
bun scripts/rbac-migration-snapshot.ts --url "$DUMP_URL" > "$SNAP/after.json"
bun scripts/rbac-migration-snapshot.ts --compare "$SNAP/before.json" "$SNAP/after.json"; echo "compare exit=$?"

# 5. Clean up.
dropdb -h localhost -p 5432 flamboyan_rbac_dump_test
rm -rf "$SNAP"
```

Expected: `migrate status` lists `20261016120000_rbac_org_structure` as pending; `migrate deploy` exits 0; `compare exit=0` with `"differences": []` and equal `accounts_before`/`accounts_after` (12 ACTIVE accounts per spec §2, plus any non-active rows). If step 1 of the migration fails with `accounts reference soft-deleted positions`, stop and report the slugs to the user. Record in the pipeline ledger: dump date given by the user, account counts, compare exit code. Do not record e-mail addresses.

### Task 7: Division endpoints — tree, parent, cycle guard

**REQUIRED SKILL:** `backend-dev-flow`, `backend-service`, `backend-controller-routes`, `backend-type-safety`, `backend-testing`, `rbac-permissions`

**Files:**
- Create: `apps/api/src/modules/application/rbac/rbac.shared.ts`
- Replace: `apps/api/src/modules/application/rbac/division/division.service.ts`
- Replace: `apps/api/src/modules/application/rbac/division/division.controller.ts`
- Replace: `apps/api/src/modules/application/rbac/division/division.route.ts`
- Keep: `apps/api/src/modules/application/rbac/division/division.schema.ts` (already `export * from "@erp/shared/rbac/division/division.schema"`)
- Replace: `apps/api/src/test/rbac/division.service.test.ts`
- Replace: `apps/api/src/test/rbac/division.route.test.ts`

**Interfaces:**
- Consumes: `RequestDivisionSchema`, `ResponseDivisionSchema`, `QueryDivisionSchema`, `ParamDivisionSchema`, `ChangeVisibilityQuerySchema`, `ResponseDivisionTreeNodeSchema`, `ResponseDivisionTreeRoleDTO` (Task 2); `takeLock`, `DIVISION_TREE`, `buildTree`, `wouldCreateCycle`, `roleDisplayName`, `nextAvailableSlug`, `slugLookupPrefix` (Task 4).
- Produces:
  - `READ_ANY` middleware in `rbac.shared.ts`.
  - `GET /api/app/rbac/divisions` (`READ_ANY`) → `{ items: ResponseDivisionDTO[], total, page, take, query }`
  - `GET /api/app/rbac/divisions/tree` (`READ_ANY`) → `ResponseDivisionTreeNodeDTO[]` (active Divisions only)
  - `GET /api/app/rbac/divisions/:id` (`READ_ANY`) → `ResponseDivisionDTO` (active only, else 404)
  - `POST /api/app/rbac/divisions` (`division:manage`) → 201 `ResponseDivisionDTO`
  - `PATCH /api/app/rbac/divisions/:id` (`division:manage`) → `ResponseDivisionDTO`
  - `PATCH /api/app/rbac/divisions/:id/visibility?action=hide|show` (`division:manage`) → `{ message }`
  - `DELETE /api/app/rbac/divisions/:id/hard` (`division:manage`) → `{ message }`
  - Errors: 404 missing/hidden Division or parent; 409 `DIVISION_CYCLE`; 409 sibling name; 409 System move/delete; 409 hide with active sub-division or Account; 409 show under hidden parent; 409 delete with sub-division or Role.

Every mutation takes `DIVISION_TREE` as the first statement of its `$transaction`. The tree is read and the cycle is checked after the lock.

- [ ] **Step 1: Write the failing service test**

Replace `apps/api/src/test/rbac/division.service.test.ts` with:

```ts
import { afterAll, describe, expect, test } from "bun:test";
import prisma from "../../config/prisma.js";
import { ConflictError, NotFoundError } from "../../lib/errors.js";
import {
    changeVisibilitiesDivision,
    createDivision,
    getDivision,
    getDivisionTree,
    hardDeleteDivision,
    listDivisions,
    updateDivision,
} from "../../modules/application/rbac/division/division.service.js";
import { cleanupRbacFixtures, createAccountFixture, createRoleFixture } from "../fixtures/rbac.js";

const PREFIX = `dsvc-${Date.now()}`;
const n = (label: string) => `${PREFIX} ${label}`;
const MISSING = "11111111-1111-4111-8111-111111111111";

afterAll(() => cleanupRbacFixtures(PREFIX));

describe("createDivision", () => {
    test("creates a root Division with a slug from the name", async () => {
        const div = await createDivision({ name: n("Finance") });
        expect(div).toMatchObject({ name: n("Finance"), slug: `${PREFIX}-finance`, parent_id: null, deleted_at: null });
    });

    test("creates a sub-division under a visible parent", async () => {
        const parent = await createDivision({ name: n("Ops") });
        const child = await createDivision({ name: n("Ops Unit"), parent_id: parent.id });
        expect(child.parent_id).toBe(parent.id);
    });

    test("404 for a missing or hidden parent", async () => {
        await expect(createDivision({ name: n("Orphan"), parent_id: MISSING })).rejects.toThrow(NotFoundError);
        const hidden = await createDivision({ name: n("Hidden Parent") });
        await changeVisibilitiesDivision(hidden.id, "hide");
        await expect(createDivision({ name: n("Under Hidden"), parent_id: hidden.id })).rejects.toThrow(NotFoundError);
    });

    test("409 for a sibling name clash (case-insensitive, hidden siblings count)", async () => {
        const parent = await createDivision({ name: n("Sib Parent") });
        await createDivision({ name: n("QC"), parent_id: parent.id });
        await expect(createDivision({ name: n("qc").toUpperCase(), parent_id: parent.id })).rejects.toThrow(ConflictError);
        const hidden = await createDivision({ name: n("Hidden Sib"), parent_id: parent.id });
        await changeVisibilitiesDivision(hidden.id, "hide");
        await expect(createDivision({ name: n("Hidden Sib"), parent_id: parent.id })).rejects.toThrow(ConflictError);
    });

    test("the same name under another parent is allowed and gets a -2 slug", async () => {
        const a = await createDivision({ name: n("Branch A") });
        const b = await createDivision({ name: n("Branch B") });
        const first = await createDivision({ name: n("Gudang"), parent_id: a.id });
        const second = await createDivision({ name: n("Gudang"), parent_id: b.id });
        expect(first.slug).toBe(`${PREFIX}-gudang`);
        expect(second.slug).toBe(`${PREFIX}-gudang-2`);
    });
});

describe("listDivisions and getDivision", () => {
    test("filters by parent_id and hides hidden Divisions", async () => {
        const parent = await createDivision({ name: n("List Parent") });
        const visible = await createDivision({ name: n("List Visible"), parent_id: parent.id });
        const hidden = await createDivision({ name: n("List Hidden"), parent_id: parent.id });
        await changeVisibilitiesDivision(hidden.id, "hide");
        const result = await listDivisions({ parent_id: parent.id, page: 1, take: 50 });
        expect(result.items.map((d) => d.id)).toEqual([visible.id]);
        expect(result.total).toBe(1);
        await expect(getDivision(hidden.id)).rejects.toThrow(NotFoundError);
        expect((await getDivision(visible.id)).parent_id).toBe(parent.id);
    });
});

describe("updateDivision", () => {
    test("moves a Division under a new parent and back to the root", async () => {
        const a = await createDivision({ name: n("Move A") });
        const b = await createDivision({ name: n("Move B") });
        expect((await updateDivision(b.id, { parent_id: a.id })).parent_id).toBe(a.id);
        expect((await updateDivision(b.id, { parent_id: null })).parent_id).toBeNull();
    });

    test("409 DIVISION_CYCLE for the Division itself and for a descendant", async () => {
        const a = await createDivision({ name: n("Cycle A") });
        const b = await createDivision({ name: n("Cycle B"), parent_id: a.id });
        const c = await createDivision({ name: n("Cycle C"), parent_id: b.id });
        await expect(updateDivision(a.id, { parent_id: a.id })).rejects.toMatchObject({ statusCode: 409, code: "DIVISION_CYCLE" });
        await expect(updateDivision(a.id, { parent_id: c.id })).rejects.toMatchObject({ statusCode: 409, code: "DIVISION_CYCLE" });
        expect((await prisma.division.findUniqueOrThrow({ where: { id: a.id } })).parent_id).toBeNull();
    });

    test("404 for a hidden or missing new parent", async () => {
        const div = await createDivision({ name: n("Move Hidden") });
        const hidden = await createDivision({ name: n("Hidden Target") });
        await changeVisibilitiesDivision(hidden.id, "hide");
        await expect(updateDivision(div.id, { parent_id: hidden.id })).rejects.toThrow(NotFoundError);
        await expect(updateDivision(div.id, { parent_id: MISSING })).rejects.toThrow(NotFoundError);
    });

    test("409 when the System Division moves", async () => {
        const system = await prisma.division.findUniqueOrThrow({ where: { slug: "system" } });
        const target = await createDivision({ name: n("System Target") });
        await expect(updateDivision(system.id, { parent_id: target.id })).rejects.toThrow(ConflictError);
        expect((await prisma.division.findUniqueOrThrow({ where: { id: system.id } })).parent_id).toBeNull();
    });

    test("409 for a sibling name clash in the new parent", async () => {
        const p = await createDivision({ name: n("Clash Parent") });
        await createDivision({ name: n("Clash"), parent_id: p.id });
        const other = await createDivision({ name: n("Clash") });
        await expect(updateDivision(other.id, { parent_id: p.id })).rejects.toThrow(ConflictError);
    });
});

describe("changeVisibilitiesDivision", () => {
    test("409 when a hide meets an active sub-division or an Account", async () => {
        const parent = await createDivision({ name: n("Hide Parent") });
        await createDivision({ name: n("Hide Child"), parent_id: parent.id });
        await expect(changeVisibilitiesDivision(parent.id, "hide")).rejects.toThrow(/sub-divisi/);

        const withAccount = await createDivision({ name: n("Hide Account") });
        const role = await createRoleFixture(PREFIX, "hideacc", { divisionId: withAccount.id });
        await createAccountFixture(PREFIX, "hideacc", role.roleId);
        await expect(changeVisibilitiesDivision(withAccount.id, "hide")).rejects.toThrow(/akun/);
    });

    test("409 when a show meets a hidden parent; hide then show works", async () => {
        const parent = await createDivision({ name: n("Show Parent") });
        const child = await createDivision({ name: n("Show Child"), parent_id: parent.id });
        await changeVisibilitiesDivision(child.id, "hide");
        await changeVisibilitiesDivision(parent.id, "hide");
        await expect(changeVisibilitiesDivision(child.id, "show")).rejects.toThrow(ConflictError);
        await changeVisibilitiesDivision(parent.id, "show");
        expect((await changeVisibilitiesDivision(child.id, "show")).deleted_at).toBeNull();
    });
});

describe("hardDeleteDivision", () => {
    test("409 with a sub-division (also hidden) or a Role; 409 for System", async () => {
        const parent = await createDivision({ name: n("Del Parent") });
        const child = await createDivision({ name: n("Del Child"), parent_id: parent.id });
        await changeVisibilitiesDivision(child.id, "hide");
        await expect(hardDeleteDivision(parent.id)).rejects.toThrow(ConflictError);

        const withRole = await createDivision({ name: n("Del Role") });
        await createRoleFixture(PREFIX, "delrole", { divisionId: withRole.id });
        await expect(hardDeleteDivision(withRole.id)).rejects.toThrow(ConflictError);

        const system = await prisma.division.findUniqueOrThrow({ where: { slug: "system" } });
        await expect(hardDeleteDivision(system.id)).rejects.toThrow(ConflictError);
    });

    test("deletes an empty Division", async () => {
        const div = await createDivision({ name: n("Del Empty") });
        await hardDeleteDivision(div.id);
        expect(await prisma.division.findUnique({ where: { id: div.id } })).toBeNull();
    });
});

describe("getDivisionTree", () => {
    test("nests active Divisions with their Roles and account counts", async () => {
        const root = await createDivision({ name: n("Tree Root") });
        const unit = await createDivision({ name: n("Tree Unit"), parent_id: root.id });
        const hidden = await createDivision({ name: n("Tree Hidden"), parent_id: unit.id });
        await changeVisibilitiesDivision(hidden.id, "hide");
        const role = await createRoleFixture(PREFIX, "tree", { divisionId: unit.id, permissions: ["supplier:read"] });
        await createAccountFixture(PREFIX, "tree-a", role.roleId);
        await createAccountFixture(PREFIX, "tree-b", role.roleId);

        const tree = await getDivisionTree();
        const rootNode = tree.find((node) => node.id === root.id);
        expect(rootNode?.parent_id).toBeNull();
        const unitNode = rootNode?.children.find((node) => node.id === unit.id);
        expect(unitNode?.children).toEqual([]);
        expect(unitNode?.roles).toEqual([
            {
                id: role.roleId,
                slug: `${PREFIX}-tree`,
                name: `${n("Tree Unit")} · ${PREFIX} tree Posisi`,
                position: expect.objectContaining({ id: role.positionId, is_system: false }),
                account_count: 2,
            },
        ]);
        expect(tree.some((node) => node.id === hidden.id)).toBe(false);
    });
});
```

- [ ] **Step 2: Write the failing route test**

Replace `apps/api/src/test/rbac/division.route.test.ts` with:

```ts
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { encryptAccess } from "../../lib/paseto.js";
import { normalizeSlug } from "../../lib/utils/normalize-slug.js";
import { ResponseDivisionSchema, ResponseDivisionTreeNodeSchema } from "../../modules/application/rbac/division/division.schema.js";
import { cleanupRbacFixtures } from "../fixtures/rbac.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../setup.js";

const BASE = "/api/app/rbac/divisions";
const PREFIX = `drt-${Date.now()}`;
const ID = "11111111-1111-4111-8111-111111111111";
const json = { "Content-Type": "application/json" };
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const staffToken = (perms: string[]) =>
    encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email: "staff@test.local" });

let superToken: string;
let noPermToken: string;
let divisionToken: string;
let assignOnlyToken: string;

beforeAll(async () => {
    superToken = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: [], is_system: true, email: "superadmin@test.local" });
    noPermToken = await staffToken([]);
    divisionToken = await staffToken(["system:division:manage"]);
    assignOnlyToken = await staffToken(["system:account:assign"]);
});

afterAll(() => cleanupRbacFixtures(PREFIX));

const send = (method: string, path: string, token?: string, body?: object) =>
    app.request(`${BASE}${path}`, {
        method,
        headers: { ...(token ? auth(token) : {}), ...(body ? json : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}),
    });

const createDiv = async (label: string, parentId: string | null = null) =>
    prisma.division.create({ data: { name: `${PREFIX} ${label}`, slug: normalizeSlug(`${PREFIX} ${label}`), parent_id: parentId } });

const ENDPOINTS: Array<[string, string, object?]> = [
    ["GET", ""],
    ["GET", "/tree"],
    ["GET", `/${ID}`],
    ["POST", "", { name: "x" }],
    ["PATCH", `/${ID}`, { name: "x" }],
    ["PATCH", `/${ID}/visibility?action=hide`],
    ["DELETE", `/${ID}/hard`],
];

describe("Division routes — auth", () => {
    test("401 without a token and 403 for a token without any RBAC key", async () => {
        for (const [method, path, body] of ENDPOINTS) {
            expect((await send(method, path, undefined, body)).status).toBe(401);
            expect((await send(method, path, noPermToken, body)).status).toBe(403);
        }
    });

    test("account:assign alone reads (200) but cannot mutate (403)", async () => {
        expect((await send("GET", "/tree", assignOnlyToken)).status).toBe(200);
        expect((await send("GET", "", assignOnlyToken)).status).toBe(200);
        for (const [method, path, body] of ENDPOINTS.filter(([m]) => m !== "GET")) {
            expect((await send(method, path, assignOnlyToken, body)).status).toBe(403);
        }
    });
});

describe("Division routes — behaviour", () => {
    test("GET /tree returns a contract-valid forest", async () => {
        const res = await send("GET", "/tree", superToken);
        expect(res.status).toBe(200);
        const body = (await res.json()) as { data: unknown };
        expect(ResponseDivisionTreeNodeSchema.array().safeParse(body.data).success).toBe(true);
    });

    test("POST creates a sub-division (201) and validates parent_id (422, 404)", async () => {
        const parent = await createDiv("Route Parent");
        const res = await send("POST", "", divisionToken, { name: `${PREFIX} Route Child`, parent_id: parent.id });
        expect(res.status).toBe(201);
        const body = (await res.json()) as { data: unknown };
        expect(ResponseDivisionSchema.parse(body.data).parent_id).toBe(parent.id);
        expect((await send("POST", "", divisionToken, { name: `${PREFIX} Bad`, parent_id: "x" })).status).toBe(422);
        expect((await send("POST", "", divisionToken, { name: `${PREFIX} Missing`, parent_id: ID })).status).toBe(404);
    });

    test("PATCH into a descendant returns 409 with code DIVISION_CYCLE", async () => {
        const a = await createDiv("Route Cyc A");
        const b = await createDiv("Route Cyc B", a.id);
        const res = await send("PATCH", `/${a.id}`, divisionToken, { parent_id: b.id });
        expect(res.status).toBe(409);
        expect(((await res.json()) as { code: string }).code).toBe("DIVISION_CYCLE");
    });

    test("two parallel moves that would form a cycle: one 200, one 409, no cycle in the DB", async () => {
        const a = await createDiv("Par A");
        const b = await createDiv("Par B", a.id);
        const c = await createDiv("Par C");
        const d = await createDiv("Par D", c.id);

        const [first, second] = await Promise.all([
            send("PATCH", `/${a.id}`, divisionToken, { parent_id: d.id }),
            send("PATCH", `/${c.id}`, divisionToken, { parent_id: b.id }),
        ]);
        expect([first.status, second.status].sort()).toEqual([200, 409]);
        const loser = first.status === 409 ? first : second;
        expect(((await loser.json()) as { code: string }).code).toBe("DIVISION_CYCLE");

        const rows = await prisma.division.findMany({ where: { id: { in: [a.id, b.id, c.id, d.id] } }, select: { id: true, parent_id: true } });
        const parentOf = new Map(rows.map((row) => [row.id, row.parent_id]));
        for (const start of parentOf.keys()) {
            let current: string | null = start;
            let steps = 0;
            while (current !== null) {
                current = parentOf.get(current) ?? null;
                steps += 1;
                expect(steps).toBeLessThan(10);
            }
        }
    });

    test("visibility and hard delete follow the service rules", async () => {
        const div = await createDiv("Route Vis");
        expect((await send("PATCH", `/${div.id}/visibility?action=hide`, divisionToken)).status).toBe(200);
        expect((await send("GET", `/${div.id}`, superToken)).status).toBe(404);
        expect((await send("PATCH", `/${div.id}/visibility?action=show`, divisionToken)).status).toBe(200);
        expect((await send("PATCH", `/${div.id}/visibility?action=nope`, divisionToken)).status).toBe(422);
        expect((await send("DELETE", `/${div.id}/hard`, divisionToken)).status).toBe(200);
    });

    test("the System Division cannot be hidden", async () => {
        const system = await prisma.division.findUniqueOrThrow({ where: { slug: "system" } });
        const res = await send("PATCH", `/${system.id}/visibility?action=hide`, superToken);
        expect(res.status).toBe(409);
        expect((await prisma.division.findUniqueOrThrow({ where: { id: system.id } })).deleted_at).toBeNull();
    });
});
```

- [ ] **Step 3: Run the tests to verify they fail**

Run: `cd apps/api && bun test --serial --timeout 60000 src/test/rbac/division.service.test.ts src/test/rbac/division.route.test.ts`
Expected: FAIL — `getDivisionTree` is not exported, `/divisions/tree` answers 422 (the `/:id` param check), and the old `hardDeleteDivision` calls `tx.position.count` with a removed field.

- [ ] **Step 4: Add the `READ_ANY` gate**

Create `apps/api/src/modules/application/rbac/rbac.shared.ts`:

```ts
import { requireAnyPerm } from "../../../middleware/permission.js";

/**
 * READ_ANY (spec §8): any RBAC key opens the RBAC read endpoints. These
 * responses hold no Account data; the Account list has its own gate.
 */
export const READ_ANY = requireAnyPerm(
    "system:division:manage",
    "system:position:manage",
    "system:role:manage",
    "system:account:assign",
);
```

- [ ] **Step 5: Write the service**

Replace `apps/api/src/modules/application/rbac/division/division.service.ts` with:

```ts
import prisma from "../../../../config/prisma.js";
import { ConflictError, NotFoundError } from "../../../../lib/errors.js";
import { isPrismaNotFoundError, isPrismaUniqueError } from "../../../../lib/prisma-errors.js";
import { buildTree, wouldCreateCycle, type TreeNode } from "../../../../lib/rbac/division-tree.js";
import { DIVISION_TREE, RBAC_GRANT, takeLock } from "../../../../lib/rbac/locks.js";
import { roleDisplayName } from "../../../../lib/rbac/role-name.js";
import { nextAvailableSlug, slugLookupPrefix } from "../../../../lib/rbac/slug.js";
import { normalizeSlug } from "../../../../lib/utils/normalize-slug.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import type { Prisma } from "@prisma/client";
import type { PaginatedResponse } from "../../../../types/index.js";
import type {
    QueryDivisionDTO,
    RequestDivisionDTO,
    ResponseDivisionDTO,
    ResponseDivisionTreeNodeDTO,
    ResponseDivisionTreeRoleDTO,
} from "./division.schema.js";

const SYSTEM_DIVISION_SLUG = "system";
const DIVISION_SLUG_MAX = 100;

const DIVISION_SELECT = {
    id: true,
    name: true,
    slug: true,
    parent_id: true,
    created_at: true,
    updated_at: true,
    deleted_at: true,
} satisfies Prisma.DivisionSelect;

type TreeDivisionRow = { id: string; name: string; slug: string; parent_id: string | null };

async function assertParentVisible(tx: Prisma.TransactionClient, parentId: string): Promise<void> {
    const parent = await tx.division.findFirst({ where: { id: parentId, deleted_at: null }, select: { id: true } });
    if (!parent) throw new NotFoundError("Divisi induk tidak ditemukan");
}

// Spec §3 rule 5: unique among siblings with the same parent, case-insensitive. Hidden siblings count.
async function assertSiblingNameFree(
    tx: Prisma.TransactionClient,
    name: string,
    parentId: string | null,
    excludeId?: string,
): Promise<void> {
    const existing = await tx.division.findFirst({
        where: {
            parent_id: parentId,
            name: { equals: name, mode: "insensitive" },
            ...(excludeId && { NOT: { id: excludeId } }),
        },
        select: { id: true },
    });
    if (existing) throw new ConflictError("Nama divisi sudah digunakan di induk yang sama");
}

async function nextDivisionSlug(tx: Prisma.TransactionClient, name: string): Promise<string> {
    const base = normalizeSlug(name);
    const taken = await tx.division.findMany({
        where: { slug: { startsWith: slugLookupPrefix(base, DIVISION_SLUG_MAX) } },
        select: { slug: true },
    });
    return nextAvailableSlug(base, taken.map((row) => row.slug), DIVISION_SLUG_MAX);
}

// System Roles (rank null) first, then by rank, then by Position name.
function compareTreeRoles(
    a: { position: { rank: number | null; name: string } },
    b: { position: { rank: number | null; name: string } },
): number {
    return (a.position.rank ?? 0) - (b.position.rank ?? 0) || a.position.name.localeCompare(b.position.name);
}

export async function listDivisions(
    query: QueryDivisionDTO,
): Promise<PaginatedResponse<ResponseDivisionDTO, QueryDivisionDTO>> {
    const page = Number(query.page ?? 1);
    const { skip, take } = GetPagination(page, Number(query.take ?? 20));
    const where: Prisma.DivisionWhereInput = {
        deleted_at: null,
        ...(query.parent_id && { parent_id: query.parent_id }),
        ...(query.search && { name: { contains: query.search, mode: "insensitive" } }),
    };
    const [items, total] = await Promise.all([
        prisma.division.findMany({ where, select: DIVISION_SELECT, orderBy: { name: "asc" }, skip, take }),
        prisma.division.count({ where }),
    ]);
    return { items, total, page, take, query };
}

/** Active Divisions as a forest. One query per table, joined in memory (spec §8). */
export async function getDivisionTree(): Promise<ResponseDivisionTreeNodeDTO[]> {
    const [divisions, roles, counts] = await Promise.all([
        prisma.division.findMany({
            where: { deleted_at: null },
            select: { id: true, name: true, slug: true, parent_id: true },
            orderBy: { name: "asc" },
        }),
        prisma.role.findMany({
            where: { division: { deleted_at: null } },
            select: {
                id: true,
                slug: true,
                division_id: true,
                division: { select: { name: true } },
                position: { select: { id: true, name: true, slug: true, rank: true, is_system: true, is_cross_division: true } },
            },
        }),
        prisma.account.groupBy({ by: ["role_id"], _count: { _all: true } }),
    ]);

    const accountCount = new Map(counts.map((row) => [row.role_id, row._count._all]));
    const rolesByDivision = new Map<string, ResponseDivisionTreeRoleDTO[]>();
    for (const role of [...roles].sort(compareTreeRoles)) {
        const list = rolesByDivision.get(role.division_id) ?? [];
        list.push({
            id: role.id,
            slug: role.slug,
            name: roleDisplayName(role.division, role.position),
            position: role.position,
            account_count: accountCount.get(role.id) ?? 0,
        });
        rolesByDivision.set(role.division_id, list);
    }

    const toNode = (node: TreeNode<TreeDivisionRow>): ResponseDivisionTreeNodeDTO => ({
        id: node.id,
        name: node.name,
        slug: node.slug,
        parent_id: node.parent_id,
        roles: rolesByDivision.get(node.id) ?? [],
        children: node.children.map(toNode),
    });
    return buildTree(divisions).map(toNode);
}

export async function getDivision(id: string): Promise<ResponseDivisionDTO> {
    const division = await prisma.division.findFirst({ where: { id, deleted_at: null }, select: DIVISION_SELECT });
    if (!division) throw new NotFoundError("Divisi tidak ditemukan");
    return division;
}

export async function createDivision(data: RequestDivisionDTO): Promise<ResponseDivisionDTO> {
    const parentId = data.parent_id ?? null;
    try {
        return await prisma.$transaction(async (tx) => {
            await takeLock(tx, DIVISION_TREE);
            if (parentId !== null) await assertParentVisible(tx, parentId);
            await assertSiblingNameFree(tx, data.name, parentId);
            const slug = await nextDivisionSlug(tx, data.name);
            return tx.division.create({ data: { name: data.name, slug, parent_id: parentId }, select: DIVISION_SELECT });
        });
    } catch (err) {
        if (isPrismaUniqueError(err)) throw new ConflictError("Slug divisi sudah digunakan");
        throw err;
    }
}

export async function updateDivision(id: string, data: Partial<RequestDivisionDTO>): Promise<ResponseDivisionDTO> {
    try {
        return await prisma.$transaction(async (tx) => {
            await takeLock(tx, DIVISION_TREE);
            const current = await tx.division.findFirst({
                where: { id, deleted_at: null },
                select: { id: true, name: true, slug: true, parent_id: true },
            });
            if (!current) throw new NotFoundError("Divisi tidak ditemukan");

            const parentId = data.parent_id === undefined ? current.parent_id : data.parent_id;
            if (parentId !== current.parent_id) {
                if (current.slug === SYSTEM_DIVISION_SLUG) throw new ConflictError("Divisi System tidak dapat dipindah");
                if (parentId !== null) {
                    await assertParentVisible(tx, parentId);
                    // Read the tree after the lock: a parallel move is committed or not started.
                    const rows = await tx.division.findMany({ select: { id: true, parent_id: true } });
                    if (wouldCreateCycle(rows, id, parentId)) {
                        throw new ConflictError(
                            "Divisi tidak dapat dipindah ke dirinya sendiri atau ke sub-divisinya",
                            "DIVISION_CYCLE",
                        );
                    }
                }
            }

            const name = data.name ?? current.name;
            if (name !== current.name || parentId !== current.parent_id) {
                await assertSiblingNameFree(tx, name, parentId, id);
            }
            return tx.division.update({ where: { id }, data: { name, parent_id: parentId }, select: DIVISION_SELECT });
        });
    } catch (err) {
        if (isPrismaNotFoundError(err)) throw new NotFoundError("Divisi tidak ditemukan");
        throw err;
    }
}

export async function changeVisibilitiesDivision(id: string, action: "hide" | "show"): Promise<ResponseDivisionDTO> {
    try {
        return await prisma.$transaction(async (tx) => {
            await takeLock(tx, DIVISION_TREE);
            // Hide competes with every Role assignment (ROLE_DIVISION_HIDDEN): take the grant lock too.
            // Order is always DIVISION_TREE → RBAC_GRANT; assignment takes RBAC_GRANT only, so no deadlock.
            await takeLock(tx, RBAC_GRANT);
            const division = await tx.division.findUnique({
                where: { id },
                select: { slug: true, deleted_at: true, parent: { select: { deleted_at: true } } },
            });
            if (!division) throw new NotFoundError("Divisi tidak ditemukan");

            if (action === "hide") {
                if (division.slug === SYSTEM_DIVISION_SLUG) throw new ConflictError("Divisi System tidak dapat disembunyikan");
                if (division.deleted_at !== null) throw new ConflictError("Divisi sudah disembunyikan");
                const children = await tx.division.count({ where: { parent_id: id, deleted_at: null } });
                if (children > 0) throw new ConflictError(`Divisi memiliki ${children} sub-divisi aktif`);
                const accounts = await tx.account.count({ where: { role: { division_id: id } } });
                if (accounts > 0) throw new ConflictError(`Divisi memiliki ${accounts} akun`);
            } else {
                if (division.deleted_at === null) throw new ConflictError("Divisi sudah terlihat");
                if (division.parent && division.parent.deleted_at !== null) {
                    throw new ConflictError("Tampilkan divisi induk terlebih dahulu");
                }
            }

            return tx.division.update({
                where: { id },
                data: { deleted_at: action === "hide" ? new Date() : null },
                select: DIVISION_SELECT,
            });
        });
    } catch (err) {
        if (isPrismaNotFoundError(err)) throw new NotFoundError("Divisi tidak ditemukan");
        throw err;
    }
}

export async function hardDeleteDivision(id: string): Promise<ResponseDivisionDTO> {
    try {
        return await prisma.$transaction(async (tx) => {
            await takeLock(tx, DIVISION_TREE);
            const division = await tx.division.findUnique({ where: { id }, select: DIVISION_SELECT });
            if (!division) throw new NotFoundError("Divisi tidak ditemukan");
            if (division.slug === SYSTEM_DIVISION_SLUG) throw new ConflictError("Divisi System tidak dapat dihapus");

            const children = await tx.division.count({ where: { parent_id: id } });
            if (children > 0) throw new ConflictError(`Hapus ${children} sub-divisi dulu sebelum hapus divisi`);
            const roles = await tx.role.count({ where: { division_id: id } });
            if (roles > 0) throw new ConflictError(`Hapus ${roles} jabatan dulu sebelum hapus divisi`);

            await tx.division.delete({ where: { id } });
            return division;
        });
    } catch (err) {
        if (isPrismaNotFoundError(err)) throw new NotFoundError("Divisi tidak ditemukan");
        throw err;
    }
}
```

- [ ] **Step 6: Write the controller and the route**

Replace `apps/api/src/modules/application/rbac/division/division.controller.ts` with:

```ts
import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import { logActivity } from "../../../../lib/activity-logger.js";
import * as DivisionService from "./division.service.js";
import type {
    ChangeVisibilityQueryDTO,
    ParamDivisionDTO,
    QueryDivisionDTO,
    RequestDivisionDTO,
} from "./division.schema.js";

export async function listDivisionsHandler(c: Context) {
    const query = getValidated<QueryDivisionDTO>(c, "query");
    return sendSuccess(c, await DivisionService.listDivisions(query));
}

export async function getDivisionTreeHandler(c: Context) {
    return sendSuccess(c, await DivisionService.getDivisionTree());
}

export async function getDivisionHandler(c: Context) {
    const { id } = getValidated<ParamDivisionDTO>(c, "param");
    return sendSuccess(c, await DivisionService.getDivision(id));
}

export async function createDivisionHandler(c: Context) {
    const body = getValidated<RequestDivisionDTO>(c, "json");
    const result = await DivisionService.createDivision(body);
    await logActivity(c, "CREATE", `Divisi "${result.name}" dibuat${result.parent_id ? ` di bawah ${result.parent_id}` : ""}`);
    return sendSuccess(c, result, 201);
}

export async function updateDivisionHandler(c: Context) {
    const { id } = getValidated<ParamDivisionDTO>(c, "param");
    const body = getValidated<Partial<RequestDivisionDTO>>(c, "json");
    const result = await DivisionService.updateDivision(id, body);
    await logActivity(c, "UPDATE", `Divisi "${result.name}" diperbarui (induk: ${result.parent_id ?? "puncak"})`);
    return sendSuccess(c, result);
}

export async function changeVisibilitiesDivisionHandler(c: Context) {
    const { id } = getValidated<ParamDivisionDTO>(c, "param");
    const { action } = getValidated<ChangeVisibilityQueryDTO>(c, "query");
    const result = await DivisionService.changeVisibilitiesDivision(id, action);
    await logActivity(
        c,
        action === "hide" ? "DELETE" : "UPDATE",
        action === "hide" ? `Divisi "${result.name}" disembunyikan` : `Divisi "${result.name}" ditampilkan kembali`,
    );
    return sendSuccess(c, {
        message: action === "hide" ? "Divisi berhasil disembunyikan" : "Divisi berhasil ditampilkan kembali",
    });
}

export async function hardDeleteDivisionHandler(c: Context) {
    const { id } = getValidated<ParamDivisionDTO>(c, "param");
    const deleted = await DivisionService.hardDeleteDivision(id);
    await logActivity(c, "DELETE", `Divisi "${deleted.name}" dihapus permanen`);
    return sendSuccess(c, { message: "Divisi berhasil dihapus permanen" });
}
```

Replace `apps/api/src/modules/application/rbac/division/division.route.ts` with:

```ts
import { Hono } from "hono";
import { requirePerm } from "../../../../middleware/permission.js";
import { validate } from "../../../../lib/validator.js";
import { READ_ANY } from "../rbac.shared.js";
import {
    ChangeVisibilityQuerySchema,
    ParamDivisionSchema,
    QueryDivisionSchema,
    RequestDivisionSchema,
} from "./division.schema.js";
import {
    changeVisibilitiesDivisionHandler,
    createDivisionHandler,
    getDivisionHandler,
    getDivisionTreeHandler,
    hardDeleteDivisionHandler,
    listDivisionsHandler,
    updateDivisionHandler,
} from "./division.controller.js";
import type { RequestUser } from "../../../../types/index.js";

const divisionRoute = new Hono<{ Variables: { user: RequestUser } }>();

divisionRoute.get("/", READ_ANY, validate("query", QueryDivisionSchema), listDivisionsHandler);
// Register /tree before /:id — Hono matches top-down.
divisionRoute.get("/tree", READ_ANY, getDivisionTreeHandler);
divisionRoute.get("/:id", READ_ANY, validate("param", ParamDivisionSchema), getDivisionHandler);

divisionRoute.post(
    "/",
    requirePerm("system:division:manage"),
    validate("json", RequestDivisionSchema),
    createDivisionHandler,
);
divisionRoute.patch(
    "/:id",
    requirePerm("system:division:manage"),
    validate("param", ParamDivisionSchema),
    validate("json", RequestDivisionSchema.partial()),
    updateDivisionHandler,
);
divisionRoute.patch(
    "/:id/visibility",
    requirePerm("system:division:manage"),
    validate("param", ParamDivisionSchema),
    validate("query", ChangeVisibilityQuerySchema),
    changeVisibilitiesDivisionHandler,
);
divisionRoute.delete(
    "/:id/hard",
    requirePerm("system:division:manage"),
    validate("param", ParamDivisionSchema),
    hardDeleteDivisionHandler,
);

export default divisionRoute;
```

- [ ] **Step 7: Run the tests to verify they pass**

Run: `cd apps/api && bun test --serial --timeout 60000 src/test/rbac/division.service.test.ts src/test/rbac/division.route.test.ts`
Expected: PASS.

Run: `cd apps/api && bun run check:conventions`
Expected: no R002–R007 error for `rbac/division/**` (errors in `rbac/position/**` and `user/**` are expected until Tasks 8–10).

- [ ] **Step 8: Commit**

```bash
git add apps/api/src/modules/application/rbac/rbac.shared.ts apps/api/src/modules/application/rbac/division \
  apps/api/src/test/rbac/division.service.test.ts apps/api/src/test/rbac/division.route.test.ts
git commit -m "feat(api): add Division tree, parent move and cycle guard

Refs #109"
```

### Task 8: Position endpoints — master, rank and order

**REQUIRED SKILL:** `backend-service`, `backend-controller-routes`, `backend-type-safety`, `backend-testing`, `rbac-permissions`

**Files:**
- Replace: `apps/api/src/modules/application/rbac/position/position.service.ts`
- Replace: `apps/api/src/modules/application/rbac/position/position.controller.ts`
- Replace: `apps/api/src/modules/application/rbac/position/position.route.ts`
- Keep: `apps/api/src/modules/application/rbac/position/position.schema.ts` (`export * from "@erp/shared/rbac/position/position.schema"`)
- Modify: `apps/api/src/modules/application/rbac/rbac.route.ts` (mount `/positions`)
- Replace: `apps/api/src/test/rbac/position.service.test.ts`
- Replace: `apps/api/src/test/rbac/position.route.test.ts`

**Interfaces:**
- Consumes: `RequestPositionSchema`, `RequestPositionOrderSchema`, `ResponsePositionSchema`, `QueryPositionSchema`, `ParamPositionSchema` (Task 2); `takeLock`, `POSITION_ORDER`, `nextAvailableSlug`, `slugLookupPrefix` (Task 4); `READ_ANY` (Task 7).
- Produces:
  - `GET /api/app/rbac/positions?include_system=&search=` (`READ_ANY`) → `ResponsePositionDTO[]`, ordered by rank, then name; system Positions only with `include_system=true` (rank null, last).
  - `POST /api/app/rbac/positions` (`requireAnyPerm(position:manage, role:manage)`) → 201, `rank = max + 1`.
  - `PATCH /api/app/rbac/positions/:id` (`position:manage`) → name, `is_cross_division`; system → 403; name clash → 409.
  - `PUT /api/app/rbac/positions/order` (`position:manage`) body `{ ids }` → `ResponsePositionDTO[]` with rank 1..n; set differs → 409 `POSITION_ORDER_STALE`.
  - `DELETE /api/app/rbac/positions/:id` (`position:manage`) → `{ message }`; used by a Role → 409; system → 403; the rest is re-ranked 1..n.
  - Service: `listPositions`, `createPosition`, `updatePosition`, `reorderPositions`, `deletePosition`.

`POST`, `PATCH`, `PUT /order` and `DELETE` take `POSITION_ORDER` as the first statement of the `$transaction`. Max rank, name and the id set are read after the lock.

- [ ] **Step 1: Write the failing service test**

Replace `apps/api/src/test/rbac/position.service.test.ts` with:

```ts
import { afterAll, describe, expect, test } from "bun:test";
import prisma from "../../config/prisma.js";
import { ConflictError, ForbiddenError, NotFoundError } from "../../lib/errors.js";
import {
    createPosition,
    deletePosition,
    listPositions,
    reorderPositions,
    updatePosition,
} from "../../modules/application/rbac/position/position.service.js";
import { cleanupRbacFixtures, createRoleFixture } from "../fixtures/rbac.js";

const PREFIX = `psvc-${Date.now()}`;
const n = (label: string) => `${PREFIX} ${label}`;
const MISSING = "11111111-1111-4111-8111-111111111111";

afterAll(() => cleanupRbacFixtures(PREFIX));

const maxRank = async () =>
    (await prisma.position.aggregate({ _max: { rank: true }, where: { is_system: false } }))._max.rank ?? 0;

describe("createPosition", () => {
    test("puts a new Position last, with a slug from the name", async () => {
        const before = await maxRank();
        const pos = await createPosition({ name: n("Supervisor"), is_cross_division: true });
        expect(pos).toMatchObject({ slug: `${PREFIX}-supervisor`, rank: before + 1, is_cross_division: true, is_system: false, role_count: 0 });
    });

    test("409 for a duplicate name (case-insensitive)", async () => {
        await createPosition({ name: n("Lead") });
        await expect(createPosition({ name: `${PREFIX} LEAD` })).rejects.toThrow(ConflictError);
    });

    test("another name with the same slug gets a -2 suffix", async () => {
        const first = await createPosition({ name: n("Chief") });
        const second = await createPosition({ name: n("Chief!") });
        expect(first.slug).toBe(`${PREFIX}-chief`);
        expect(second.slug).toBe(`${PREFIX}-chief-2`);
    });

    test("two parallel creates on an empty non-system set get ranks 1 and 2", async () => {
        const levels = await prisma.position.findMany({ where: { is_system: false }, select: { id: true, rank: true } });
        await prisma.position.updateMany({ where: { id: { in: levels.map((l) => l.id) } }, data: { is_system: true, rank: null } });
        try {
            const results = await Promise.all([createPosition({ name: n("Race A") }), createPosition({ name: n("Race B") })]);
            expect(results.map((p) => p.rank).sort()).toEqual([1, 2]);
        } finally {
            await prisma.position.deleteMany({ where: { slug: { in: [`${PREFIX}-race-a`, `${PREFIX}-race-b`] } } });
            for (const level of levels) {
                await prisma.position.update({ where: { id: level.id }, data: { is_system: false, rank: level.rank } });
            }
        }
    });
});

describe("listPositions", () => {
    test("orders by rank and hides system Positions unless asked", async () => {
        const visible = await listPositions({});
        expect(visible.every((p) => !p.is_system)).toBe(true);
        const ranks = visible.map((p) => p.rank ?? 0);
        expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
        const all = await listPositions({ include_system: true });
        expect(all.some((p) => p.slug === "superadmin" && p.rank === null)).toBe(true);
    });

    test("counts Roles per Position", async () => {
        const role = await createRoleFixture(PREFIX, "counted");
        const list = await listPositions({ search: `${PREFIX} counted` });
        expect(list.find((p) => p.id === role.positionId)?.role_count).toBe(1);
    });
});

describe("updatePosition", () => {
    test("changes name and is_cross_division, keeps the slug", async () => {
        const pos = await createPosition({ name: n("Rename Me") });
        const updated = await updatePosition(pos.id, { name: n("Renamed"), is_cross_division: true });
        expect(updated).toMatchObject({ name: n("Renamed"), slug: pos.slug, is_cross_division: true, rank: pos.rank });
    });

    test("403 for a system Position, 409 for a name clash, 404 for a missing id", async () => {
        const system = await prisma.position.findUniqueOrThrow({ where: { slug: "superadmin" } });
        await expect(updatePosition(system.id, { name: n("Hack") })).rejects.toThrow(ForbiddenError);
        const a = await createPosition({ name: n("Clash A") });
        await createPosition({ name: n("Clash B") });
        await expect(updatePosition(a.id, { name: n("Clash B") })).rejects.toThrow(ConflictError);
        await expect(updatePosition(MISSING, { name: n("Ghost") })).rejects.toThrow(NotFoundError);
    });
});

describe("reorderPositions", () => {
    test("writes ranks 1..n in the given order", async () => {
        const current = await listPositions({});
        const reversed = [...current].reverse().map((p) => p.id);
        try {
            const result = await reorderPositions(reversed);
            expect(result.map((p) => p.id)).toEqual(reversed);
            expect(result.map((p) => p.rank)).toEqual(reversed.map((_, i) => i + 1));
        } finally {
            await reorderPositions(current.map((p) => p.id));
        }
    });

    test("409 POSITION_ORDER_STALE when the id set differs", async () => {
        const current = (await listPositions({})).map((p) => p.id);
        await expect(reorderPositions(current.slice(1))).rejects.toMatchObject({ statusCode: 409, code: "POSITION_ORDER_STALE" });
        await expect(reorderPositions([...current.slice(1), MISSING])).rejects.toMatchObject({ code: "POSITION_ORDER_STALE" });
    });
});

describe("deletePosition", () => {
    test("409 when a Role uses it; 403 for a system Position", async () => {
        const role = await createRoleFixture(PREFIX, "used");
        await expect(deletePosition(role.positionId)).rejects.toThrow(ConflictError);
        const system = await prisma.position.findUniqueOrThrow({ where: { slug: "developer" } });
        await expect(deletePosition(system.id)).rejects.toThrow(ForbiddenError);
    });

    test("deletes an unused Position and re-ranks the rest 1..n", async () => {
        const pos = await createPosition({ name: n("Delete Me") });
        await deletePosition(pos.id);
        expect(await prisma.position.findUnique({ where: { id: pos.id } })).toBeNull();
        const ranks = (await listPositions({})).map((p) => p.rank);
        expect(ranks).toEqual(ranks.map((_, i) => i + 1));
    });
});
```

- [ ] **Step 2: Write the failing route test**

Replace `apps/api/src/test/rbac/position.route.test.ts` with:

```ts
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import app from "../../app.js";
import { encryptAccess } from "../../lib/paseto.js";
import { ResponsePositionSchema } from "../../modules/application/rbac/position/position.schema.js";
import { cleanupRbacFixtures } from "../fixtures/rbac.js";
import { TEST_STAFF_ID } from "../setup.js";

const BASE = "/api/app/rbac/positions";
const PREFIX = `prt-${Date.now()}`;
const ID = "11111111-1111-4111-8111-111111111111";
const json = { "Content-Type": "application/json" };
const staffToken = (perms: string[]) =>
    encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email: "staff@test.local" });

let noPermToken: string;
let positionToken: string;
let roleToken: string;
let assignOnlyToken: string;

beforeAll(async () => {
    noPermToken = await staffToken([]);
    positionToken = await staffToken(["system:position:manage"]);
    roleToken = await staffToken(["system:role:manage"]);
    assignOnlyToken = await staffToken(["system:account:assign"]);
});

afterAll(() => cleanupRbacFixtures(PREFIX));

const send = (method: string, path: string, token?: string, body?: object) =>
    app.request(`${BASE}${path}`, {
        method,
        headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? json : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}),
    });

const MUTATIONS: Array<[string, string, object?]> = [
    ["POST", "", { name: "x" }],
    ["PATCH", `/${ID}`, { name: "x" }],
    ["PUT", "/order", { ids: [ID] }],
    ["DELETE", `/${ID}`],
];

describe("Position routes — auth", () => {
    test("401 without a token and 403 without an RBAC key", async () => {
        for (const [method, path, body] of [["GET", ""] as [string, string], ...MUTATIONS]) {
            expect((await send(method, path, undefined, body)).status).toBe(401);
            expect((await send(method, path, noPermToken, body)).status).toBe(403);
        }
    });

    test("account:assign reads only; role:manage may create but not edit, order or delete", async () => {
        expect((await send("GET", "", assignOnlyToken)).status).toBe(200);
        for (const [method, path, body] of MUTATIONS) {
            expect((await send(method, path, assignOnlyToken, body)).status).toBe(403);
        }
        expect((await send("POST", "", roleToken, { name: `${PREFIX} By Role` })).status).toBe(201);
        for (const [method, path, body] of MUTATIONS.slice(1)) {
            expect((await send(method, path, roleToken, body)).status).toBe(403);
        }
    });
});

describe("Position routes — behaviour", () => {
    test("GET returns contract-valid rows; include_system is a strict boolean", async () => {
        const res = await send("GET", "?include_system=true", positionToken);
        expect(res.status).toBe(200);
        const body = (await res.json()) as { data: unknown };
        expect(ResponsePositionSchema.array().safeParse(body.data).success).toBe(true);
        expect((await send("GET", "?include_system=yes", positionToken)).status).toBe(422);
    });

    test("PUT /order: 422 for duplicate ids, 409 POSITION_ORDER_STALE for a stale set, 200 for the full set", async () => {
        expect((await send("PUT", "/order", positionToken, { ids: [ID, ID] })).status).toBe(422);
        const stale = await send("PUT", "/order", positionToken, { ids: [ID] });
        expect(stale.status).toBe(409);
        expect(((await stale.json()) as { code: string }).code).toBe("POSITION_ORDER_STALE");

        const list = (await (await send("GET", "", positionToken)).json()) as { data: Array<{ id: string }> };
        const ok = await send("PUT", "/order", positionToken, { ids: list.data.map((p) => p.id) });
        expect(ok.status).toBe(200);
    });

    test("PATCH and DELETE of a system Position return 403", async () => {
        const all = (await (await send("GET", "?include_system=true", positionToken)).json()) as {
            data: Array<{ id: string; is_system: boolean }>;
        };
        const system = all.data.find((p) => p.is_system);
        if (!system) throw new Error("seeded system Position missing");
        expect((await send("PATCH", `/${system.id}`, positionToken, { name: `${PREFIX} X` })).status).toBe(403);
        expect((await send("DELETE", `/${system.id}`, positionToken)).status).toBe(403);
    });

    test("POST 409 for a duplicate name; DELETE 200 for an unused Position", async () => {
        const created = await send("POST", "", positionToken, { name: `${PREFIX} Temp` });
        expect(created.status).toBe(201);
        const { data } = (await created.json()) as { data: { id: string } };
        expect((await send("POST", "", positionToken, { name: `${PREFIX} temp` })).status).toBe(409);
        expect((await send("DELETE", `/${data.id}`, positionToken)).status).toBe(200);
    });
});
```

- [ ] **Step 3: Run the tests to verify they fail**

Run: `cd apps/api && bun test --serial --timeout 60000 src/test/rbac/position.service.test.ts src/test/rbac/position.route.test.ts`
Expected: FAIL — `reorderPositions` and `deletePosition` are not exported, and `/rbac/positions` answers 404 (not mounted since Task 5).

- [ ] **Step 4: Write the service**

Replace `apps/api/src/modules/application/rbac/position/position.service.ts` with:

```ts
import prisma from "../../../../config/prisma.js";
import { ConflictError, ForbiddenError, NotFoundError } from "../../../../lib/errors.js";
import {
    isPrismaForeignKeyError,
    isPrismaNotFoundError,
    isPrismaUniqueError,
} from "../../../../lib/prisma-errors.js";
import { POSITION_ORDER, takeLock } from "../../../../lib/rbac/locks.js";
import { nextAvailableSlug, slugLookupPrefix } from "../../../../lib/rbac/slug.js";
import { normalizeSlug } from "../../../../lib/utils/normalize-slug.js";
import type { Prisma } from "@prisma/client";
import type { QueryPositionDTO, RequestPositionDTO, ResponsePositionDTO } from "./position.schema.js";

const POSITION_SLUG_MAX = 100;

const POSITION_SELECT = {
    id: true,
    name: true,
    slug: true,
    rank: true,
    is_cross_division: true,
    is_system: true,
    created_at: true,
    updated_at: true,
    _count: { select: { roles: true } },
} satisfies Prisma.PositionSelect;

// Postgres sorts NULL last on ASC, so system Positions (rank null) come last.
const POSITION_ORDER_BY = [{ rank: "asc" }, { name: "asc" }] satisfies Prisma.PositionOrderByWithRelationInput[];

type PositionRow = Prisma.PositionGetPayload<{ select: typeof POSITION_SELECT }>;

function toPositionDTO(row: PositionRow): ResponsePositionDTO {
    const { _count, ...position } = row;
    return { ...position, role_count: _count.roles };
}

async function assertNameFree(tx: Prisma.TransactionClient, name: string, excludeId?: string): Promise<void> {
    const existing = await tx.position.findFirst({
        where: { name: { equals: name, mode: "insensitive" }, ...(excludeId && { NOT: { id: excludeId } }) },
        select: { id: true },
    });
    if (existing) throw new ConflictError("Nama posisi sudah digunakan");
}

async function nextPositionSlug(tx: Prisma.TransactionClient, name: string): Promise<string> {
    const base = normalizeSlug(name);
    const taken = await tx.position.findMany({
        where: { slug: { startsWith: slugLookupPrefix(base, POSITION_SLUG_MAX) } },
        select: { slug: true },
    });
    return nextAvailableSlug(base, taken.map((row) => row.slug), POSITION_SLUG_MAX);
}

// One statement rewrites every rank (spec §3 rule 7).
async function writeRanks(tx: Prisma.TransactionClient, ids: readonly string[]): Promise<void> {
    const ranks = ids.map((_, index) => index + 1);
    await tx.$executeRaw`
        UPDATE "positions" AS p
        SET "rank" = v."rank", "updated_at" = NOW()
        FROM unnest(${[...ids]}::text[], ${ranks}::int[]) AS v("id", "rank")
        WHERE p."id" = v."id"`;
}

export async function listPositions(query: QueryPositionDTO): Promise<ResponsePositionDTO[]> {
    const where: Prisma.PositionWhereInput = {
        ...(query.include_system ? {} : { is_system: false }),
        ...(query.search && { name: { contains: query.search, mode: "insensitive" } }),
    };
    const rows = await prisma.position.findMany({ where, select: POSITION_SELECT, orderBy: POSITION_ORDER_BY });
    return rows.map(toPositionDTO);
}

export async function createPosition(data: RequestPositionDTO): Promise<ResponsePositionDTO> {
    try {
        return await prisma.$transaction(async (tx) => {
            await takeLock(tx, POSITION_ORDER);
            await assertNameFree(tx, data.name);
            const max = await tx.position.aggregate({ _max: { rank: true }, where: { is_system: false } });
            const slug = await nextPositionSlug(tx, data.name);
            const row = await tx.position.create({
                data: {
                    name: data.name,
                    slug,
                    rank: (max._max.rank ?? 0) + 1,
                    is_cross_division: data.is_cross_division ?? false,
                },
                select: POSITION_SELECT,
            });
            return toPositionDTO(row);
        });
    } catch (err) {
        if (isPrismaUniqueError(err)) throw new ConflictError("Slug posisi sudah digunakan");
        throw err;
    }
}

export async function updatePosition(id: string, data: Partial<RequestPositionDTO>): Promise<ResponsePositionDTO> {
    try {
        return await prisma.$transaction(async (tx) => {
            // The lock also keeps the name unique: the table has no DB constraint on name.
            await takeLock(tx, POSITION_ORDER);
            const current = await tx.position.findUnique({ where: { id }, select: { is_system: true } });
            if (!current) throw new NotFoundError("Posisi tidak ditemukan");
            if (current.is_system) throw new ForbiddenError("Posisi system tidak dapat diubah");
            if (data.name !== undefined) await assertNameFree(tx, data.name, id);
            const row = await tx.position.update({
                where: { id },
                data: { name: data.name, is_cross_division: data.is_cross_division },
                select: POSITION_SELECT,
            });
            return toPositionDTO(row);
        });
    } catch (err) {
        if (isPrismaNotFoundError(err)) throw new NotFoundError("Posisi tidak ditemukan");
        throw err;
    }
}

export async function reorderPositions(ids: string[]): Promise<ResponsePositionDTO[]> {
    return prisma.$transaction(async (tx) => {
        await takeLock(tx, POSITION_ORDER);
        const current = await tx.position.findMany({ where: { is_system: false }, select: { id: true } });
        const currentIds = new Set(current.map((row) => row.id));
        if (ids.length !== currentIds.size || ids.some((id) => !currentIds.has(id))) {
            throw new ConflictError("Daftar posisi sudah berubah. Muat ulang lalu coba lagi.", "POSITION_ORDER_STALE");
        }
        await writeRanks(tx, ids);
        const rows = await tx.position.findMany({ where: { is_system: false }, select: POSITION_SELECT, orderBy: POSITION_ORDER_BY });
        return rows.map(toPositionDTO);
    });
}

export async function deletePosition(id: string): Promise<ResponsePositionDTO> {
    try {
        return await prisma.$transaction(async (tx) => {
            await takeLock(tx, POSITION_ORDER);
            const row = await tx.position.findUnique({ where: { id }, select: POSITION_SELECT });
            if (!row) throw new NotFoundError("Posisi tidak ditemukan");
            if (row.is_system) throw new ForbiddenError("Posisi system tidak dapat dihapus");
            if (row._count.roles > 0) throw new ConflictError(`Posisi dipakai oleh ${row._count.roles} jabatan`);
            await tx.position.delete({ where: { id } });
            // Keep ranks 1..n after the gap.
            const remaining = await tx.position.findMany({ where: { is_system: false }, select: { id: true }, orderBy: POSITION_ORDER_BY });
            if (remaining.length > 0) await writeRanks(tx, remaining.map((r) => r.id));
            return toPositionDTO(row);
        });
    } catch (err) {
        if (isPrismaNotFoundError(err)) throw new NotFoundError("Posisi tidak ditemukan");
        if (isPrismaForeignKeyError(err)) throw new ConflictError("Posisi dipakai oleh jabatan");
        throw err;
    }
}
```

- [ ] **Step 5: Write the controller and the route; mount it**

Replace `apps/api/src/modules/application/rbac/position/position.controller.ts` with:

```ts
import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import { logActivity } from "../../../../lib/activity-logger.js";
import * as PositionService from "./position.service.js";
import type {
    ParamPositionDTO,
    QueryPositionDTO,
    RequestPositionDTO,
    RequestPositionOrderDTO,
} from "./position.schema.js";

export async function listPositionsHandler(c: Context) {
    const query = getValidated<QueryPositionDTO>(c, "query");
    return sendSuccess(c, await PositionService.listPositions(query));
}

export async function createPositionHandler(c: Context) {
    const body = getValidated<RequestPositionDTO>(c, "json");
    const result = await PositionService.createPosition(body);
    await logActivity(c, "CREATE", `Posisi "${result.name}" dibuat (rank ${result.rank})`);
    return sendSuccess(c, result, 201);
}

export async function updatePositionHandler(c: Context) {
    const { id } = getValidated<ParamPositionDTO>(c, "param");
    const body = getValidated<Partial<RequestPositionDTO>>(c, "json");
    const result = await PositionService.updatePosition(id, body);
    await logActivity(c, "UPDATE", `Posisi "${result.name}" diperbarui (lintas divisi: ${result.is_cross_division ? "ya" : "tidak"})`);
    return sendSuccess(c, result);
}

export async function reorderPositionsHandler(c: Context) {
    const { ids } = getValidated<RequestPositionOrderDTO>(c, "json");
    const result = await PositionService.reorderPositions(ids);
    await logActivity(c, "UPDATE", `Urutan rank posisi diubah: ${result.map((p) => p.name).join(" > ")}`);
    return sendSuccess(c, result);
}

export async function deletePositionHandler(c: Context) {
    const { id } = getValidated<ParamPositionDTO>(c, "param");
    const deleted = await PositionService.deletePosition(id);
    await logActivity(c, "DELETE", `Posisi "${deleted.name}" dihapus`);
    return sendSuccess(c, { message: "Posisi berhasil dihapus" });
}
```

Replace `apps/api/src/modules/application/rbac/position/position.route.ts` with:

```ts
import { Hono } from "hono";
import { requireAnyPerm, requirePerm } from "../../../../middleware/permission.js";
import { validate } from "../../../../lib/validator.js";
import { READ_ANY } from "../rbac.shared.js";
import {
    ParamPositionSchema,
    QueryPositionSchema,
    RequestPositionOrderSchema,
    RequestPositionSchema,
} from "./position.schema.js";
import {
    createPositionHandler,
    deletePositionHandler,
    listPositionsHandler,
    reorderPositionsHandler,
    updatePositionHandler,
} from "./position.controller.js";
import type { RequestUser } from "../../../../types/index.js";

const positionRoute = new Hono<{ Variables: { user: RequestUser } }>();

positionRoute.get("/", READ_ANY, validate("query", QueryPositionSchema), listPositionsHandler);
// The Role form creates a Position inline, so role:manage may create (spec §8).
positionRoute.post(
    "/",
    requireAnyPerm("system:position:manage", "system:role:manage"),
    validate("json", RequestPositionSchema),
    createPositionHandler,
);
positionRoute.put(
    "/order",
    requirePerm("system:position:manage"),
    validate("json", RequestPositionOrderSchema),
    reorderPositionsHandler,
);
positionRoute.patch(
    "/:id",
    requirePerm("system:position:manage"),
    validate("param", ParamPositionSchema),
    validate("json", RequestPositionSchema.partial()),
    updatePositionHandler,
);
positionRoute.delete(
    "/:id",
    requirePerm("system:position:manage"),
    validate("param", ParamPositionSchema),
    deletePositionHandler,
);

export default positionRoute;
```

In `apps/api/src/modules/application/rbac/rbac.route.ts`, add `import positionRoute from "./position/position.route.js";` after the `divisionRoute` import, add `rbacRoute.route("/positions", positionRoute);` after the `/divisions` mount, and change the comment to `// Task 9 mounts /roles and /accounts.`

- [ ] **Step 6: Run the tests to verify they pass**

Run: `cd apps/api && bun test --serial --timeout 60000 src/test/rbac/position.service.test.ts src/test/rbac/position.route.test.ts src/test/rbac/division.route.test.ts`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add apps/api/src/modules/application/rbac/position apps/api/src/modules/application/rbac/rbac.route.ts \
  apps/api/src/test/rbac/position.service.test.ts apps/api/src/test/rbac/position.route.test.ts
git commit -m "feat(api): replace Position with a ranked master and order endpoint

Refs #109"
```

### Task 9: Role endpoints and RBAC Account list/assign

**REQUIRED SKILL:** `backend-schema-dto`, `backend-service`, `backend-controller-routes`, `backend-type-safety`, `backend-testing`, `rbac-permissions`

**Files:**
- Create: `apps/api/src/modules/application/rbac/role/role.schema.ts`
- Create: `apps/api/src/modules/application/rbac/role/role.service.ts`
- Create: `apps/api/src/modules/application/rbac/role/role.controller.ts`
- Create: `apps/api/src/modules/application/rbac/role/role.route.ts`
- Create: `apps/api/src/modules/application/rbac/account/account.schema.ts`
- Create: `apps/api/src/modules/application/rbac/account/account.service.ts`
- Create: `apps/api/src/modules/application/rbac/account/account.controller.ts`
- Create: `apps/api/src/modules/application/rbac/account/account.route.ts`
- Modify: `apps/api/src/modules/application/rbac/permission/permission.route.ts:2,8`
- Modify: `apps/api/src/modules/application/rbac/rbac.route.ts` (final form)
- Create: `apps/api/src/test/rbac/role.service.test.ts`
- Create: `apps/api/src/test/rbac/role.route.test.ts`
- Create: `apps/api/src/test/rbac/account.route.test.ts`
- Create: `apps/api/src/test/rbac/rbac-access.route.test.ts`
- Modify: `apps/api/src/test/rbac/permission.route.test.ts`
- Delete: `apps/api/src/test/rbac/account-position.route.test.ts` (its #108 cases move to `account.route.test.ts`)

**Interfaces:**
- Consumes: `RequestRoleSchema`, `RequestRolePermissionSchema`, `ResponseRoleSchema`, `QueryRoleSchema`, `ParamRoleSchema`, `QueryRbacAccountSchema`, `ParamRbacAccountSchema`, `RequestRbacAccountRoleSchema`, `ResponseRbacAccountSchema` (Task 2); `takeLock`, `RBAC_GRANT`, `assertRoleAssignable`, `assertPermissionsDelegable`, `isProtectedRole`, `roleDisplayName`, `nextAvailableSlug`, `slugLookupPrefix` (Task 4); `READ_ANY` (Task 7).
- Produces:
  - `GET /api/app/rbac/roles` (`READ_ANY`) → `{ items: ResponseRoleDTO[], total, page, take, query }`; filters `division_id`, `position_id`, `search`. No Account data.
  - `GET /api/app/rbac/roles/:id` (`READ_ANY`) → `ResponseRoleDTO`.
  - `POST /api/app/rbac/roles` (`role:manage`) → 201; hidden/missing Division 404; missing Position 404; system Position 403; duplicate pair 409. Slug `<division slug>-<position slug>`, suffix `-2`, `-3`.
  - `PUT /api/app/rbac/roles/:id/permissions` (`role:manage`) → `ResponseRoleDTO`; unknown key 422; system Role 422; added key not held by the actor (DB) 403. `RBAC_GRANT` lock, then `SELECT ... FOR UPDATE` on the Role row.
  - `DELETE /api/app/rbac/roles/:id` (`role:manage`) → `{ message }`; Accounts → 409; system Role → 403. `RBAC_GRANT` lock.
  - `GET /api/app/rbac/accounts` (`account:assign`) → `{ items: ResponseRbacAccountDTO[], total, page, take, query }`; filters `search` (email, first or last name), `role_id`.
  - `PATCH /api/app/rbac/accounts/:id/role` (`account:assign`) body `{ role_id }` → `ResponseRbacAccountDTO`; `RBAC_GRANT` lock; `assertRoleAssignable(via: "rbac")`; refresh tokens revoked in the same transaction.
  - `GET /api/app/rbac/permissions` gate becomes `READ_ANY`.
  - Removed: `PATCH /api/app/rbac/accounts/:id/position` (404).

- [ ] **Step 1: Write the failing service test**

Create `apps/api/src/test/rbac/role.service.test.ts`:

```ts
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import prisma from "../../config/prisma.js";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "../../lib/errors.js";
import {
    createRole,
    deleteRole,
    getRole,
    listRoles,
    updateRolePermissions,
} from "../../modules/application/rbac/role/role.service.js";
import { cleanupRbacFixtures, createAccountFixture, createRoleFixture, type RoleFixture } from "../fixtures/rbac.js";
import { TEST_SUPERADMIN_ID } from "../setup.js";

const PREFIX = `rsvc-${Date.now()}`;
const MISSING = "11111111-1111-4111-8111-111111111111";

let actorRole: RoleFixture;
let actorId: string;
let divisionId: string;
let divisionSlug: string;
let positionId: string;
let positionSlug: string;

beforeAll(async () => {
    actorRole = await createRoleFixture(PREFIX, "actor", { permissions: ["system:role:manage", "supplier:read"] });
    actorId = await createAccountFixture(PREFIX, "actor", actorRole.roleId);
    const division = await prisma.division.create({ data: { name: `${PREFIX} Gudang`, slug: `${PREFIX}-gudang` } });
    const position = await prisma.position.create({ data: { name: `${PREFIX} Kepala`, slug: `${PREFIX}-kepala`, rank: 20_000 } });
    divisionId = division.id;
    divisionSlug = division.slug;
    positionId = position.id;
    positionSlug = position.slug;
});

afterAll(() => cleanupRbacFixtures(PREFIX));

describe("createRole", () => {
    test("creates a Role with slug <division>-<position>, a display name and no keys", async () => {
        const role = await createRole({ division_id: divisionId, position_id: positionId });
        expect(role).toMatchObject({
            slug: `${divisionSlug}-${positionSlug}`,
            name: `${PREFIX} Gudang · ${PREFIX} Kepala`,
            permissions: [],
            account_count: 0,
            division: { id: divisionId },
            position: { id: positionId, is_system: false },
        });
    });

    test("409 for a duplicate Division × Position pair", async () => {
        await expect(createRole({ division_id: divisionId, position_id: positionId })).rejects.toThrow(ConflictError);
    });

    test("a create that waits behind a Division delete gets 404, not an FK error", async () => {
        const { DIVISION_TREE, takeLock } = await import("../../lib/rbac/locks.js");
        const doomed = await prisma.division.create({ data: { name: `${PREFIX} Doomed`, slug: `${PREFIX}-doomed` } });
        let pending: Promise<unknown> | undefined;
        await prisma.$transaction(async (tx) => {
            await takeLock(tx, DIVISION_TREE);
            await tx.division.delete({ where: { id: doomed.id } });
            pending = createRole({ division_id: doomed.id, position_id: positionId }).catch((err: unknown) => err);
            await Bun.sleep(300);
        });
        if (!pending) throw new Error("create not started");
        expect(await pending).toBeInstanceOf(NotFoundError);
        expect(await prisma.role.count({ where: { division_id: doomed.id } })).toBe(0);
    });

    test("the next Role with a taken slug gets -2", async () => {
        const division = await prisma.division.create({ data: { name: `${PREFIX} Slug Div`, slug: `${PREFIX}-slug` } });
        const position = await prisma.position.create({ data: { name: `${PREFIX} Slug Pos`, slug: `${PREFIX}-slugpos`, rank: 20_001 } });
        await prisma.role.create({
            data: { slug: `${division.slug}-${position.slug}`, division_id: divisionId, position_id: position.id, permissions: [] },
        });
        const role = await createRole({ division_id: division.id, position_id: position.id });
        expect(role.slug).toBe(`${division.slug}-${position.slug}-2`);
    });

    test("404 for a hidden or missing Division and a missing Position; 403 for a system Position", async () => {
        const hidden = await prisma.division.create({ data: { name: `${PREFIX} Hidden`, slug: `${PREFIX}-hidden`, deleted_at: new Date() } });
        await expect(createRole({ division_id: hidden.id, position_id: positionId })).rejects.toThrow(NotFoundError);
        await expect(createRole({ division_id: MISSING, position_id: positionId })).rejects.toThrow(NotFoundError);
        await expect(createRole({ division_id: divisionId, position_id: MISSING })).rejects.toThrow(NotFoundError);
        const system = await prisma.position.findUniqueOrThrow({ where: { slug: "superadmin" } });
        await expect(createRole({ division_id: divisionId, position_id: system.id })).rejects.toThrow(ForbiddenError);
    });
});

describe("listRoles and getRole", () => {
    test("filters by Division and counts Accounts without exposing them", async () => {
        const role = await createRoleFixture(PREFIX, "listed", { permissions: ["supplier:read"] });
        await createAccountFixture(PREFIX, "listed", role.roleId);
        const result = await listRoles({ division_id: role.divisionId, page: 1, take: 20 });
        expect(result.items.map((r) => r.id)).toEqual([role.roleId]);
        const detail = await getRole(role.roleId);
        expect(detail.account_count).toBe(1);
        expect(JSON.stringify(detail)).not.toContain("@test.local");
        await expect(getRole(MISSING)).rejects.toThrow(NotFoundError);
    });

    test("search matches the Position name", async () => {
        const result = await listRoles({ search: `${PREFIX} Kepala`, page: 1, take: 20 });
        expect(result.items.some((r) => r.position.id === positionId)).toBe(true);
    });
});

describe("updateRolePermissions", () => {
    test("422 for an unknown key and for a system Role", async () => {
        const role = await createRoleFixture(PREFIX, "perm-invalid");
        await expect(updateRolePermissions(role.roleId, ["nope:nope:nope"], TEST_SUPERADMIN_ID)).rejects.toThrow(ValidationError);
        const system = await prisma.role.findUniqueOrThrow({ where: { slug: "superadmin" } });
        await expect(updateRolePermissions(system.id, ["supplier:read"], TEST_SUPERADMIN_ID)).rejects.toThrow(ValidationError);
    });

    test("a non-system actor may add held keys and remove any key, but not add a key it lacks", async () => {
        const role = await createRoleFixture(PREFIX, "perm-deleg", { permissions: ["inventory:fg:read"] });
        expect((await updateRolePermissions(role.roleId, ["inventory:fg:read", "supplier:read"], actorId)).permissions).toEqual([
            "inventory:fg:read",
            "supplier:read",
        ]);
        expect((await updateRolePermissions(role.roleId, ["supplier:read"], actorId)).permissions).toEqual(["supplier:read"]);
        await expect(updateRolePermissions(role.roleId, ["supplier:read", "inventory:fg:read"], actorId)).rejects.toThrow(
            /inventory:fg:read/,
        );
        expect((await prisma.role.findUniqueOrThrow({ where: { id: role.roleId } })).permissions).toEqual(["supplier:read"]);
    });

    test("a system actor may add any key; duplicates are dropped", async () => {
        const role = await createRoleFixture(PREFIX, "perm-sys");
        const updated = await updateRolePermissions(role.roleId, ["user:create", "user:create"], TEST_SUPERADMIN_ID);
        expect(updated.permissions).toEqual(["user:create"]);
    });

    test("404 for a missing Role", async () => {
        await expect(updateRolePermissions(MISSING, [], TEST_SUPERADMIN_ID)).rejects.toThrow(NotFoundError);
    });
});

describe("deleteRole", () => {
    test("409 with Accounts, 403 for a system Role, 200 otherwise", async () => {
        const used = await createRoleFixture(PREFIX, "del-used");
        await createAccountFixture(PREFIX, "del-used", used.roleId);
        await expect(deleteRole(used.roleId)).rejects.toThrow(ConflictError);
        const system = await prisma.role.findUniqueOrThrow({ where: { slug: "developer" } });
        await expect(deleteRole(system.id)).rejects.toThrow(ForbiddenError);
        const free = await createRoleFixture(PREFIX, "del-free");
        await deleteRole(free.roleId);
        expect(await prisma.role.findUnique({ where: { id: free.roleId } })).toBeNull();
    });
});
```

- [ ] **Step 2: Write the failing route tests**

Create `apps/api/src/test/rbac/role.route.test.ts`:

```ts
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { encryptAccess } from "../../lib/paseto.js";
import { ResponseRoleListSchema, ResponseRoleSchema } from "../../modules/application/rbac/role/role.schema.js";
import { cleanupRbacFixtures, createAccountFixture, createRoleFixture, type RoleFixture } from "../fixtures/rbac.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../setup.js";

const BASE = "/api/app/rbac/roles";
const PREFIX = `rrt-${Date.now()}`;
const ID = "11111111-1111-4111-8111-111111111111";
const json = { "Content-Type": "application/json" };

let superToken: string;
let noPermToken: string;
let assignOnlyToken: string;
let managerToken: string;
let managerRole: RoleFixture;

beforeAll(async () => {
    superToken = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: [], is_system: true, email: "superadmin@test.local" });
    noPermToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: [], is_system: false, email: "staff@test.local" });
    assignOnlyToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["system:account:assign"], is_system: false, email: "staff@test.local" });
    managerRole = await createRoleFixture(PREFIX, "manager", { permissions: ["system:role:manage", "supplier:read"] });
    const managerId = await createAccountFixture(PREFIX, "manager", managerRole.roleId);
    managerToken = await encryptAccess({
        sub: managerId,
        role: `${PREFIX}-manager`,
        perms: ["system:role:manage", "supplier:read"],
        is_system: false,
        email: `${PREFIX}-manager@test.local`,
    });
});

afterAll(() => cleanupRbacFixtures(PREFIX));

const send = (method: string, path: string, token?: string, body?: object) =>
    app.request(`${BASE}${path}`, {
        method,
        headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? json : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}),
    });

const ENDPOINTS: Array<[string, string, object?]> = [
    ["GET", ""],
    ["GET", `/${ID}`],
    ["POST", "", { division_id: ID, position_id: ID }],
    ["PUT", `/${ID}/permissions`, { permissions: [] }],
    ["DELETE", `/${ID}`],
];

describe("Role routes — auth", () => {
    test("401 without a token and 403 without an RBAC key", async () => {
        for (const [method, path, body] of ENDPOINTS) {
            expect((await send(method, path, undefined, body)).status).toBe(401);
            expect((await send(method, path, noPermToken, body)).status).toBe(403);
        }
    });

    test("account:assign reads Roles without Account data and cannot mutate", async () => {
        const fixture = await createRoleFixture(PREFIX, "read", { permissions: ["supplier:read"] });
        await createAccountFixture(PREFIX, "read", fixture.roleId);
        const list = await send("GET", `?division_id=${fixture.divisionId}`, assignOnlyToken);
        expect(list.status).toBe(200);
        const listBody = (await list.json()) as { data: unknown };
        expect(ResponseRoleListSchema.safeParse(listBody.data).success).toBe(true);
        const detail = await send("GET", `/${fixture.roleId}`, assignOnlyToken);
        expect(detail.status).toBe(200);
        const text = await detail.text();
        expect(text).not.toContain("@test.local");
        expect(text).not.toContain("\"email\"");
        for (const [method, path, body] of ENDPOINTS.filter(([m]) => m !== "GET")) {
            expect((await send(method, path, assignOnlyToken, body)).status).toBe(403);
        }
    });
});

describe("Role routes — behaviour", () => {
    test("POST 201 then 409 for the same pair; 403 for a system Position", async () => {
        const division = await prisma.division.create({ data: { name: `${PREFIX} Post Div`, slug: `${PREFIX}-post-div` } });
        const position = await prisma.position.create({ data: { name: `${PREFIX} Post Pos`, slug: `${PREFIX}-post-pos`, rank: 20_100 } });
        const created = await send("POST", "", managerToken, { division_id: division.id, position_id: position.id });
        expect(created.status).toBe(201);
        expect(ResponseRoleSchema.safeParse(((await created.json()) as { data: unknown }).data).success).toBe(true);
        expect((await send("POST", "", managerToken, { division_id: division.id, position_id: position.id })).status).toBe(409);
        const system = await prisma.position.findUniqueOrThrow({ where: { slug: "superadmin" } });
        expect((await send("POST", "", managerToken, { division_id: division.id, position_id: system.id })).status).toBe(403);
    });

    test("PUT permissions: 422 unknown key, 422 system Role, 403 key not held, 200 held key and removal", async () => {
        const target = await createRoleFixture(PREFIX, "put", { permissions: ["inventory:fg:read"] });
        expect((await send("PUT", `/${target.roleId}/permissions`, managerToken, { permissions: ["x:y:z"] })).status).toBe(422);
        const system = await prisma.role.findUniqueOrThrow({ where: { slug: "superadmin" } });
        expect((await send("PUT", `/${system.id}/permissions`, superToken, { permissions: [] })).status).toBe(422);

        const denied = await send("PUT", `/${target.roleId}/permissions`, managerToken, { permissions: ["inventory:fg:read", "user:create"] });
        expect(denied.status).toBe(403);
        expect(((await denied.json()) as { message: string }).message).toContain("user:create");

        const removed = await send("PUT", `/${target.roleId}/permissions`, managerToken, { permissions: ["supplier:read"] });
        expect(removed.status).toBe(200);
        expect(((await removed.json()) as { data: { permissions: string[] } }).data.permissions).toEqual(["supplier:read"]);
    });

    test("stale token: a key revoked in the DB cannot be delegated although the token still holds it", async () => {
        const target = await createRoleFixture(PREFIX, "stale");
        await prisma.role.update({ where: { id: managerRole.roleId }, data: { permissions: ["system:role:manage"] } });
        try {
            const res = await send("PUT", `/${target.roleId}/permissions`, managerToken, { permissions: ["supplier:read"] });
            expect(res.status).toBe(403);
            expect((await prisma.role.findUniqueOrThrow({ where: { id: target.roleId } })).permissions).toEqual([]);
        } finally {
            await prisma.role.update({ where: { id: managerRole.roleId }, data: { permissions: ["system:role:manage", "supplier:read"] } });
        }
    });

    test("DELETE: 409 with an Account, 403 for a system Role, 200 otherwise", async () => {
        const used = await createRoleFixture(PREFIX, "del-used");
        await createAccountFixture(PREFIX, "del-used", used.roleId);
        expect((await send("DELETE", `/${used.roleId}`, managerToken)).status).toBe(409);
        const system = await prisma.role.findUniqueOrThrow({ where: { slug: "developer" } });
        expect((await send("DELETE", `/${system.id}`, superToken)).status).toBe(403);
        const free = await createRoleFixture(PREFIX, "del-free");
        expect((await send("DELETE", `/${free.roleId}`, managerToken)).status).toBe(200);
    });
});
```

Create `apps/api/src/test/rbac/account.route.test.ts`:

```ts
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { encryptAccess } from "../../lib/paseto.js";
import { DIVISION_TREE, RBAC_GRANT, takeLock } from "../../lib/rbac/locks.js";
import { ResponseRbacAccountListSchema, ResponseRbacAccountSchema } from "../../modules/application/rbac/account/account.schema.js";
import { cleanupRbacFixtures, createAccountFixture, createRoleFixture, type RoleFixture } from "../fixtures/rbac.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../setup.js";

const BASE = "/api/app/rbac/accounts";
const PREFIX = `art-${Date.now()}`;
const MISSING = "11111111-1111-4111-8111-111111111111";
const json = { "Content-Type": "application/json" };

let assignToken: string;
let selfToken: string;
let superToken: string;
let noPermToken: string;
let roleManagerToken: string;
let actorRole: RoleFixture;
let actorId: string;
let startRole: RoleFixture;
let plainRole: RoleFixture;
let richRole: RoleFixture;
let systemRole: RoleFixture;
let hiddenRole: RoleFixture;
let counter = 0;

beforeAll(async () => {
    actorRole = await createRoleFixture(PREFIX, "actor", { permissions: ["system:account:assign", "supplier:read"] });
    actorId = await createAccountFixture(PREFIX, "actor", actorRole.roleId);
    startRole = await createRoleFixture(PREFIX, "start");
    plainRole = await createRoleFixture(PREFIX, "plain", { permissions: ["supplier:read"] });
    richRole = await createRoleFixture(PREFIX, "rich", { permissions: ["supplier:read", "inventory:fg:read"] });
    systemRole = await createRoleFixture(PREFIX, "system", { isSystem: true });
    hiddenRole = await createRoleFixture(PREFIX, "hidden", { hiddenDivision: true });

    assignToken = await encryptAccess({ sub: actorId, role: `${PREFIX}-actor`, perms: ["system:account:assign"], is_system: false, email: `${PREFIX}-actor@test.local` });
    selfToken = assignToken;
    superToken = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: [], is_system: true, email: "superadmin@test.local" });
    noPermToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: [], is_system: false, email: "staff@test.local" });
    roleManagerToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["system:role:manage"], is_system: false, email: "staff@test.local" });
});

afterAll(() => cleanupRbacFixtures(PREFIX));

const target = (roleId: string) => {
    counter += 1;
    return createAccountFixture(PREFIX, `target-${counter}`, roleId);
};
const roleOf = async (accountId: string) => (await prisma.account.findUniqueOrThrow({ where: { id: accountId } })).role_id;
const assign = (token: string | undefined, accountId: string, body: object) =>
    app.request(`${BASE}/${accountId}/role`, {
        method: "PATCH",
        headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...json },
        body: JSON.stringify(body),
    });
const list = (token: string | undefined, query = "") =>
    app.request(`${BASE}${query}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });

describe("GET /api/app/rbac/accounts", () => {
    test("401 without a token; 403 for role:manage without account:assign", async () => {
        expect((await list(undefined)).status).toBe(401);
        expect((await list(roleManagerToken)).status).toBe(403);
    });

    test("filters by role_id and returns only non-sensitive fields", async () => {
        const id = await target(plainRole.roleId);
        const res = await list(assignToken, `?role_id=${plainRole.roleId}`);
        expect(res.status).toBe(200);
        const body = (await res.json()) as { data: unknown };
        const parsed = ResponseRbacAccountListSchema.parse(body.data);
        expect(parsed.items.map((a) => a.id)).toContain(id);
        expect(parsed.items.every((a) => a.role.id === plainRole.roleId)).toBe(true);
        const raw = (body.data as { items: Array<Record<string, unknown>> }).items[0] ?? {};
        expect(Object.keys(raw).sort()).toEqual(["email", "first_name", "id", "last_name", "role"]);
        expect(Object.keys(raw.role as object).sort()).toEqual(["id", "is_system", "name", "slug"]);
    });

    test("search matches the e-mail", async () => {
        const res = await list(assignToken, `?search=${PREFIX}-actor`);
        const body = (await res.json()) as { data: { items: Array<{ id: string }> } };
        expect(body.data.items.map((a) => a.id)).toEqual([actorId]);
    });
});

describe("PATCH /api/app/rbac/accounts/:id/role", () => {
    test("401, 403, 422 (id and body), 404 (Role and Account)", async () => {
        const id = await target(startRole.roleId);
        expect((await assign(undefined, id, { role_id: plainRole.roleId })).status).toBe(401);
        expect((await assign(noPermToken, id, { role_id: plainRole.roleId })).status).toBe(403);
        expect((await assign(assignToken, "not-a-guid", { role_id: plainRole.roleId })).status).toBe(422);
        expect((await assign(assignToken, id, { role_id: "not-a-guid" })).status).toBe(422);
        expect((await assign(assignToken, id, { role_id: MISSING })).status).toBe(404);
        expect((await assign(assignToken, MISSING, { role_id: plainRole.roleId })).status).toBe(404);
    });

    test("200 assigns the Role, returns the contract and revokes refresh tokens", async () => {
        const id = await target(startRole.roleId);
        await prisma.refreshToken.create({
            data: { jti: `${PREFIX}-jti`, family_id: `${PREFIX}-fid`.slice(0, 32), account_id: id, expires_at: new Date(Date.now() + 3_600_000) },
        });
        const res = await assign(assignToken, id, { role_id: plainRole.roleId });
        expect(res.status).toBe(200);
        const body = (await res.json()) as { data: unknown };
        expect(ResponseRbacAccountSchema.parse(body.data).role.id).toBe(plainRole.roleId);
        expect(await roleOf(id)).toBe(plainRole.roleId);
        expect(await prisma.refreshToken.count({ where: { account_id: id, revoked_at: null } })).toBe(0);
    });

    test("409 ROLE_DIVISION_HIDDEN for a Role in a hidden Division", async () => {
        const id = await target(startRole.roleId);
        const res = await assign(assignToken, id, { role_id: hiddenRole.roleId });
        expect(res.status).toBe(409);
        expect(((await res.json()) as { code: string }).code).toBe("ROLE_DIVISION_HIDDEN");
    });

    test("protection (#108): system Role, protected target, own account", async () => {
        const id = await target(startRole.roleId);
        expect((await assign(assignToken, id, { role_id: systemRole.roleId })).status).toBe(403);
        expect(await roleOf(id)).toBe(startRole.roleId);
        const protectedId = await target(systemRole.roleId);
        expect((await assign(assignToken, protectedId, { role_id: plainRole.roleId })).status).toBe(403);
        expect((await assign(selfToken, actorId, { role_id: plainRole.roleId })).status).toBe(403);
        expect((await assign(superToken, id, { role_id: systemRole.roleId })).status).toBe(200);
    });

    test("delegation: 403 when the Role holds a key the actor lacks", async () => {
        const id = await target(startRole.roleId);
        const res = await assign(assignToken, id, { role_id: richRole.roleId });
        expect(res.status).toBe(403);
        expect(((await res.json()) as { message: string }).message).toContain("inventory:fg:read");
        expect((await assign(superToken, id, { role_id: richRole.roleId })).status).toBe(200);
    });

    test("stale token: a key revoked from the actor's Role in the DB blocks the assign", async () => {
        const id = await target(startRole.roleId);
        await prisma.role.update({ where: { id: actorRole.roleId }, data: { permissions: ["system:account:assign"] } });
        try {
            expect((await assign(assignToken, id, { role_id: plainRole.roleId })).status).toBe(403);
        } finally {
            await prisma.role.update({ where: { id: actorRole.roleId }, data: { permissions: ["system:account:assign", "supplier:read"] } });
        }
    });

    test("row lock: a system Role committed while the request waits gives 403", async () => {
        const id = await target(plainRole.roleId);
        let pending: Promise<Response> | undefined;
        await prisma.$transaction(async (tx) => {
            await tx.account.update({ where: { id }, data: { role_id: systemRole.roleId } });
            pending = Promise.resolve(assign(assignToken, id, { role_id: plainRole.roleId }));
            await Bun.sleep(300);
        });
        if (!pending) throw new Error("request not started");
        expect((await pending).status).toBe(403);
        expect(await roleOf(id)).toBe(systemRole.roleId);
    });

    test("RBAC_GRANT: an assign that waits behind a permission change sees the new key and gets 403", async () => {
        const grantRole = await createRoleFixture(PREFIX, "grant", { permissions: ["supplier:read"] });
        const id = await target(startRole.roleId);
        let pending: Promise<Response> | undefined;
        await prisma.$transaction(async (tx) => {
            await takeLock(tx, RBAC_GRANT);
            await tx.role.update({ where: { id: grantRole.roleId }, data: { permissions: ["supplier:read", "inventory:fg:read"] } });
            pending = Promise.resolve(assign(assignToken, id, { role_id: grantRole.roleId }));
            await Bun.sleep(300);
        });
        if (!pending) throw new Error("request not started");
        expect((await pending).status).toBe(403);
        expect(await roleOf(id)).toBe(startRole.roleId);
    });

    test("hide ‖ assign: an assign that waits behind a Division hide gets 409 ROLE_DIVISION_HIDDEN", async () => {
        const hideRole = await createRoleFixture(PREFIX, "hide-race");
        const id = await target(startRole.roleId);
        let pending: Promise<Response> | undefined;
        await prisma.$transaction(async (tx) => {
            await takeLock(tx, DIVISION_TREE);
            await takeLock(tx, RBAC_GRANT);
            await tx.division.update({ where: { id: hideRole.divisionId }, data: { deleted_at: new Date() } });
            pending = Promise.resolve(assign(assignToken, id, { role_id: hideRole.roleId }));
            await Bun.sleep(300);
        });
        if (!pending) throw new Error("request not started");
        const res = await pending;
        expect(res.status).toBe(409);
        expect(((await res.json()) as { code: string }).code).toBe("ROLE_DIVISION_HIDDEN");
        expect(await prisma.account.count({ where: { role: { division_id: hideRole.divisionId } } })).toBe(0);
    });

    test("the old path /accounts/:id/position is gone", async () => {
        const id = await target(startRole.roleId);
        const res = await app.request(`${BASE}/${id}/position`, {
            method: "PATCH",
            headers: { Authorization: `Bearer ${assignToken}`, ...json },
            body: JSON.stringify({ position_id: plainRole.roleId }),
        });
        expect(res.status).toBe(404);
    });
});
```

Create `apps/api/src/test/rbac/rbac-access.route.test.ts`:

```ts
import { beforeAll, expect, test } from "bun:test";
import app from "../../app.js";
import { encryptAccess } from "../../lib/paseto.js";
import { TEST_STAFF_ID } from "../setup.js";

// Spec §10 / Review Focus 4: a holder of system:account:assign only opens the
// org chart read-only and may assign, but no structure mutation passes.
const BASE = "/api/app/rbac";
const ID = "11111111-1111-4111-8111-111111111111";
let token: string;

beforeAll(async () => {
    token = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["system:account:assign"], is_system: false, email: "staff@test.local" });
});

const send = (method: string, path: string, body?: object) =>
    app.request(`${BASE}${path}`, {
        method,
        headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}),
    });

test("reads return 200", async () => {
    for (const path of ["/divisions/tree", "/divisions", "/positions", "/roles", "/permissions", "/accounts"]) {
        expect({ path, status: (await send("GET", path)).status }).toEqual({ path, status: 200 });
    }
});

test("every Division, Position and Role mutation returns 403", async () => {
    const mutations: Array<[string, string, object?]> = [
        ["POST", "/divisions", { name: "x" }],
        ["PATCH", `/divisions/${ID}`, { name: "x" }],
        ["PATCH", `/divisions/${ID}/visibility?action=hide`],
        ["DELETE", `/divisions/${ID}/hard`],
        ["POST", "/positions", { name: "x" }],
        ["PATCH", `/positions/${ID}`, { name: "x" }],
        ["PUT", "/positions/order", { ids: [ID] }],
        ["DELETE", `/positions/${ID}`],
        ["POST", "/roles", { division_id: ID, position_id: ID }],
        ["PUT", `/roles/${ID}/permissions`, { permissions: [] }],
        ["DELETE", `/roles/${ID}`],
    ];
    for (const [method, path, body] of mutations) {
        expect({ method, path, status: (await send(method, path, body)).status }).toEqual({ method, path, status: 403 });
    }
});
```

In `apps/api/src/test/rbac/permission.route.test.ts`, add inside the `describe` block:

```ts
    test("200 for each READ_ANY key alone", async () => {
        for (const key of ["system:division:manage", "system:position:manage", "system:role:manage", "system:account:assign"]) {
            const token = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: [key], is_system: false, email: "staff@test.local" });
            expect((await app.request("/api/app/rbac/permissions", { headers: auth(token) })).status).toBe(200);
        }
    });
```

Delete the old file: `git rm apps/api/src/test/rbac/account-position.route.test.ts`.

- [ ] **Step 3: Run the tests to verify they fail**

Run: `cd apps/api && bun test --serial --timeout 60000 src/test/rbac/role.service.test.ts src/test/rbac/role.route.test.ts src/test/rbac/account.route.test.ts src/test/rbac/rbac-access.route.test.ts src/test/rbac/permission.route.test.ts`
Expected: FAIL — `Cannot find module '../../modules/application/rbac/role/role.service.js'`; `/rbac/roles` and `/rbac/accounts` answer 404; `/permissions` answers 403 for the `role:manage` and `account:assign` tokens.

- [ ] **Step 4: Write the Role sub-feature**

Create `apps/api/src/modules/application/rbac/role/role.schema.ts`:

```ts
export * from "@erp/shared/rbac/role/role.schema";
```

Create `apps/api/src/modules/application/rbac/role/role.service.ts`:

```ts
import prisma from "../../../../config/prisma.js";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "../../../../lib/errors.js";
import {
    isPrismaForeignKeyError,
    isPrismaNotFoundError,
    isPrismaUniqueError,
} from "../../../../lib/prisma-errors.js";
import { isValidPermissionKey } from "../../../../lib/permissions.js";
import { DIVISION_TREE, POSITION_ORDER, RBAC_GRANT, takeLock } from "../../../../lib/rbac/locks.js";
import { assertPermissionsDelegable, isProtectedRole } from "../../../../lib/rbac/role-assignment.js";
import { roleDisplayName } from "../../../../lib/rbac/role-name.js";
import { nextAvailableSlug, slugLookupPrefix } from "../../../../lib/rbac/slug.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import type { Prisma } from "@prisma/client";
import type { PaginatedResponse } from "../../../../types/index.js";
import type { QueryRoleDTO, RequestRoleDTO, ResponseRoleDTO } from "./role.schema.js";

const ROLE_SLUG_MAX = 200;

// No Account fields: READ_ANY holders may read Roles (spec §7).
const ROLE_SELECT = {
    id: true,
    slug: true,
    permissions: true,
    created_at: true,
    updated_at: true,
    division: { select: { id: true, name: true, slug: true } },
    position: { select: { id: true, name: true, slug: true, rank: true, is_system: true, is_cross_division: true } },
    _count: { select: { accounts: true } },
} satisfies Prisma.RoleSelect;

type RoleRow = Prisma.RoleGetPayload<{ select: typeof ROLE_SELECT }>;

function toRoleDTO(row: RoleRow): ResponseRoleDTO {
    return {
        id: row.id,
        slug: row.slug,
        name: roleDisplayName(row.division, row.position),
        division: row.division,
        position: row.position,
        permissions: row.permissions,
        account_count: row._count.accounts,
        created_at: row.created_at,
        updated_at: row.updated_at,
    };
}

export async function listRoles(query: QueryRoleDTO): Promise<PaginatedResponse<ResponseRoleDTO, QueryRoleDTO>> {
    const page = Number(query.page ?? 1);
    const { skip, take } = GetPagination(page, Number(query.take ?? 20));
    const where: Prisma.RoleWhereInput = {
        ...(query.division_id && { division_id: query.division_id }),
        ...(query.position_id && { position_id: query.position_id }),
        ...(query.search && {
            OR: [
                { slug: { contains: query.search, mode: "insensitive" } },
                { division: { name: { contains: query.search, mode: "insensitive" } } },
                { position: { name: { contains: query.search, mode: "insensitive" } } },
            ],
        }),
    };
    const [rows, total] = await Promise.all([
        prisma.role.findMany({
            where,
            select: ROLE_SELECT,
            orderBy: [{ division: { name: "asc" } }, { position: { name: "asc" } }],
            skip,
            take,
        }),
        prisma.role.count({ where }),
    ]);
    return { items: rows.map(toRoleDTO), total, page, take, query };
}

export async function getRole(id: string): Promise<ResponseRoleDTO> {
    const row = await prisma.role.findUnique({ where: { id }, select: ROLE_SELECT });
    if (!row) throw new NotFoundError("Jabatan tidak ditemukan");
    return toRoleDTO(row);
}

export async function createRole(data: RequestRoleDTO): Promise<ResponseRoleDTO> {
    try {
        return await prisma.$transaction(async (tx) => {
            // Serialize with Division delete/hide (DIVISION_TREE) and Position delete (POSITION_ORDER).
            // Lock order DIVISION_TREE → POSITION_ORDER; no other path takes them in reverse order.
            await takeLock(tx, DIVISION_TREE);
            await takeLock(tx, POSITION_ORDER);
            const division = await tx.division.findFirst({
                where: { id: data.division_id, deleted_at: null },
                select: { id: true, slug: true },
            });
            if (!division) throw new NotFoundError("Divisi tidak ditemukan");
            const position = await tx.position.findUnique({
                where: { id: data.position_id },
                select: { id: true, slug: true, is_system: true },
            });
            if (!position) throw new NotFoundError("Posisi tidak ditemukan");
            if (position.is_system) throw new ForbiddenError("Posisi system tidak dapat dipakai untuk jabatan baru");

            const existing = await tx.role.findUnique({
                where: { division_id_position_id: { division_id: division.id, position_id: position.id } },
                select: { id: true },
            });
            if (existing) throw new ConflictError("Jabatan dengan divisi dan posisi ini sudah ada");

            // Spec §3 rule 4: slug = <division slug>-<position slug>, suffix -2, -3; it never changes.
            const base = `${division.slug}-${position.slug}`;
            const taken = await tx.role.findMany({
                where: { slug: { startsWith: slugLookupPrefix(base, ROLE_SLUG_MAX) } },
                select: { slug: true },
            });
            const slug = nextAvailableSlug(base, taken.map((row) => row.slug), ROLE_SLUG_MAX);
            const row = await tx.role.create({
                data: { slug, division_id: division.id, position_id: position.id, permissions: [] },
                select: ROLE_SELECT,
            });
            return toRoleDTO(row);
        });
    } catch (err) {
        if (isPrismaUniqueError(err)) throw new ConflictError("Jabatan dengan divisi dan posisi ini sudah ada");
        if (isPrismaForeignKeyError(err)) throw new NotFoundError("Divisi atau posisi tidak ditemukan");
        throw err;
    }
}

export async function updateRolePermissions(id: string, permissions: string[], actorId: string): Promise<ResponseRoleDTO> {
    const next = [...new Set(permissions)];
    const invalid = next.filter((key) => !isValidPermissionKey(key));
    if (invalid.length > 0) throw new ValidationError(`Permission key tidak valid: ${invalid.join(", ")}`);

    try {
        return await prisma.$transaction(async (tx) => {
            await takeLock(tx, RBAC_GRANT);
            // Compare the old and new lists on the same row version (spec §8).
            await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM roles WHERE id = ${id} FOR UPDATE`;
            const current = await tx.role.findUnique({
                where: { id },
                select: { permissions: true, position: { select: { is_system: true } } },
            });
            if (!current) throw new NotFoundError("Jabatan tidak ditemukan");
            if (current.position.is_system) {
                throw new ValidationError("Jabatan system memiliki akses penuh otomatis. Daftar hak akses tidak dipakai.");
            }
            const previous = new Set(current.permissions);
            await assertPermissionsDelegable(tx, actorId, next.filter((key) => !previous.has(key)));
            const row = await tx.role.update({ where: { id }, data: { permissions: next }, select: ROLE_SELECT });
            return toRoleDTO(row);
        });
    } catch (err) {
        if (isPrismaNotFoundError(err)) throw new NotFoundError("Jabatan tidak ditemukan");
        throw err;
    }
}

export async function deleteRole(id: string): Promise<ResponseRoleDTO> {
    try {
        return await prisma.$transaction(async (tx) => {
            await takeLock(tx, RBAC_GRANT);
            const row = await tx.role.findUnique({ where: { id }, select: ROLE_SELECT });
            if (!row) throw new NotFoundError("Jabatan tidak ditemukan");
            if (isProtectedRole(row)) throw new ForbiddenError("Jabatan system tidak dapat dihapus");
            if (row._count.accounts > 0) throw new ConflictError(`Jabatan masih dipakai oleh ${row._count.accounts} akun`);
            await tx.role.delete({ where: { id } });
            return toRoleDTO(row);
        });
    } catch (err) {
        if (isPrismaNotFoundError(err)) throw new NotFoundError("Jabatan tidak ditemukan");
        if (isPrismaForeignKeyError(err)) throw new ConflictError("Jabatan masih dipakai oleh akun");
        throw err;
    }
}
```

Create `apps/api/src/modules/application/rbac/role/role.controller.ts`:

```ts
import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import { logActivity } from "../../../../lib/activity-logger.js";
import * as RoleService from "./role.service.js";
import type { RequestUser } from "../../../../types/index.js";
import type { ParamRoleDTO, QueryRoleDTO, RequestRoleDTO, RequestRolePermissionDTO } from "./role.schema.js";

export async function listRolesHandler(c: Context) {
    const query = getValidated<QueryRoleDTO>(c, "query");
    return sendSuccess(c, await RoleService.listRoles(query));
}

export async function getRoleHandler(c: Context) {
    const { id } = getValidated<ParamRoleDTO>(c, "param");
    return sendSuccess(c, await RoleService.getRole(id));
}

export async function createRoleHandler(c: Context) {
    const body = getValidated<RequestRoleDTO>(c, "json");
    const result = await RoleService.createRole(body);
    await logActivity(c, "CREATE", `Jabatan "${result.name}" dibuat (${result.slug})`);
    return sendSuccess(c, result, 201);
}

export async function updateRolePermissionsHandler(c: Context) {
    const { id } = getValidated<ParamRoleDTO>(c, "param");
    const { permissions } = getValidated<RequestRolePermissionDTO>(c, "json");
    const actor = c.get("user") as RequestUser;
    const result = await RoleService.updateRolePermissions(id, permissions, actor.id);
    await logActivity(c, "UPDATE", `Hak akses jabatan "${result.name}" diperbarui (${result.permissions.length} key)`);
    return sendSuccess(c, result);
}

export async function deleteRoleHandler(c: Context) {
    const { id } = getValidated<ParamRoleDTO>(c, "param");
    const deleted = await RoleService.deleteRole(id);
    await logActivity(c, "DELETE", `Jabatan "${deleted.name}" dihapus`);
    return sendSuccess(c, { message: "Jabatan berhasil dihapus" });
}
```

Create `apps/api/src/modules/application/rbac/role/role.route.ts`:

```ts
import { Hono } from "hono";
import { requirePerm } from "../../../../middleware/permission.js";
import { validate } from "../../../../lib/validator.js";
import { READ_ANY } from "../rbac.shared.js";
import { ParamRoleSchema, QueryRoleSchema, RequestRolePermissionSchema, RequestRoleSchema } from "./role.schema.js";
import {
    createRoleHandler,
    deleteRoleHandler,
    getRoleHandler,
    listRolesHandler,
    updateRolePermissionsHandler,
} from "./role.controller.js";
import type { RequestUser } from "../../../../types/index.js";

const roleRoute = new Hono<{ Variables: { user: RequestUser } }>();

roleRoute.get("/", READ_ANY, validate("query", QueryRoleSchema), listRolesHandler);
roleRoute.get("/:id", READ_ANY, validate("param", ParamRoleSchema), getRoleHandler);
roleRoute.post("/", requirePerm("system:role:manage"), validate("json", RequestRoleSchema), createRoleHandler);
roleRoute.put(
    "/:id/permissions",
    requirePerm("system:role:manage"),
    validate("param", ParamRoleSchema),
    validate("json", RequestRolePermissionSchema),
    updateRolePermissionsHandler,
);
roleRoute.delete("/:id", requirePerm("system:role:manage"), validate("param", ParamRoleSchema), deleteRoleHandler);

export default roleRoute;
```

- [ ] **Step 5: Write the Account sub-feature**

Create `apps/api/src/modules/application/rbac/account/account.schema.ts`:

```ts
export * from "@erp/shared/rbac/account/account.schema";
```

Create `apps/api/src/modules/application/rbac/account/account.service.ts`:

```ts
import prisma from "../../../../config/prisma.js";
import { NotFoundError } from "../../../../lib/errors.js";
import { isPrismaNotFoundError } from "../../../../lib/prisma-errors.js";
import { RBAC_GRANT, takeLock } from "../../../../lib/rbac/locks.js";
import { assertRoleAssignable } from "../../../../lib/rbac/role-assignment.js";
import { roleDisplayName } from "../../../../lib/rbac/role-name.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import type { Prisma } from "@prisma/client";
import type { PaginatedResponse } from "../../../../types/index.js";
import type { QueryRbacAccountDTO, ResponseRbacAccountDTO } from "./account.schema.js";

// Only the fields of ResponseRbacAccountSchema: no password, token or status (spec §8).
const ACCOUNT_SELECT = {
    id: true,
    email: true,
    user: { select: { first_name: true, last_name: true } },
    role: {
        select: {
            id: true,
            slug: true,
            division: { select: { name: true } },
            position: { select: { name: true, is_system: true } },
        },
    },
} satisfies Prisma.AccountSelect;

type AccountRow = Prisma.AccountGetPayload<{ select: typeof ACCOUNT_SELECT }>;

function toAccountDTO(row: AccountRow): ResponseRbacAccountDTO {
    return {
        id: row.id,
        email: row.email,
        first_name: row.user?.first_name ?? "",
        last_name: row.user?.last_name ?? null,
        role: {
            id: row.role.id,
            slug: row.role.slug,
            name: roleDisplayName(row.role.division, row.role.position),
            is_system: row.role.position.is_system,
        },
    };
}

export async function listAccounts(
    query: QueryRbacAccountDTO,
): Promise<PaginatedResponse<ResponseRbacAccountDTO, QueryRbacAccountDTO>> {
    const { skip, take } = GetPagination(query.page, query.take);
    const where: Prisma.AccountWhereInput = {
        ...(query.role_id && { role_id: query.role_id }),
        ...(query.search && {
            OR: [
                { email: { contains: query.search, mode: "insensitive" } },
                { user: { is: { first_name: { contains: query.search, mode: "insensitive" } } } },
                { user: { is: { last_name: { contains: query.search, mode: "insensitive" } } } },
            ],
        }),
    };
    const [rows, total] = await Promise.all([
        prisma.account.findMany({ where, select: ACCOUNT_SELECT, orderBy: { email: "asc" }, skip, take }),
        prisma.account.count({ where }),
    ]);
    return { items: rows.map(toAccountDTO), total, page: query.page, take, query };
}

export async function assignRole(accountId: string, roleId: string, actorId: string): Promise<ResponseRbacAccountDTO> {
    try {
        return await prisma.$transaction(async (tx) => {
            await takeLock(tx, RBAC_GRANT);
            await assertRoleAssignable(tx, { actorId, targetAccountId: accountId, roleId, via: "rbac" });
            const row = await tx.account.update({ where: { id: accountId }, data: { role_id: roleId }, select: ACCOUNT_SELECT });
            await tx.refreshToken.updateMany({
                where: { account_id: accountId, revoked_at: null },
                data: { revoked_at: new Date() },
            });
            return toAccountDTO(row);
        });
    } catch (err) {
        if (isPrismaNotFoundError(err)) throw new NotFoundError("Account tidak ditemukan");
        throw err;
    }
}
```

Create `apps/api/src/modules/application/rbac/account/account.controller.ts`:

```ts
import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import { logActivity } from "../../../../lib/activity-logger.js";
import * as AccountService from "./account.service.js";
import type { RequestUser } from "../../../../types/index.js";
import type { ParamRbacAccountDTO, QueryRbacAccountDTO, RequestRbacAccountRoleDTO } from "./account.schema.js";

export async function listAccountsHandler(c: Context) {
    const query = getValidated<QueryRbacAccountDTO>(c, "query");
    return sendSuccess(c, await AccountService.listAccounts(query));
}

export async function assignAccountRoleHandler(c: Context) {
    const { id } = getValidated<ParamRbacAccountDTO>(c, "param");
    const { role_id } = getValidated<RequestRbacAccountRoleDTO>(c, "json");
    const actor = c.get("user") as RequestUser;
    const result = await AccountService.assignRole(id, role_id, actor.id);
    await logActivity(c, "UPDATE", `Akun ${result.email} ditetapkan ke jabatan "${result.role.name}"`);
    return sendSuccess(c, result);
}
```

Create `apps/api/src/modules/application/rbac/account/account.route.ts`:

```ts
import { Hono } from "hono";
import { requirePerm } from "../../../../middleware/permission.js";
import { validate } from "../../../../lib/validator.js";
import { ParamRbacAccountSchema, QueryRbacAccountSchema, RequestRbacAccountRoleSchema } from "./account.schema.js";
import { assignAccountRoleHandler, listAccountsHandler } from "./account.controller.js";
import type { RequestUser } from "../../../../types/index.js";

const accountRoute = new Hono<{ Variables: { user: RequestUser } }>();

// Account data needs account:assign; READ_ANY is not enough (spec §7).
accountRoute.get("/", requirePerm("system:account:assign"), validate("query", QueryRbacAccountSchema), listAccountsHandler);
accountRoute.patch(
    "/:id/role",
    requirePerm("system:account:assign"),
    validate("param", ParamRbacAccountSchema),
    validate("json", RequestRbacAccountRoleSchema),
    assignAccountRoleHandler,
);

export default accountRoute;
```

- [ ] **Step 6: Gate the permission catalog and mount everything**

In `apps/api/src/modules/application/rbac/permission/permission.route.ts`, replace line 2 with `import { READ_ANY } from "../rbac.shared.js";` and line 8 with:

```ts
permissionRoute.get("/", READ_ANY, listPermissionsHandler);
```

Replace `apps/api/src/modules/application/rbac/rbac.route.ts` with:

```ts
import { Hono } from "hono";
import { authenticate } from "../../../middleware/auth.js";
import accountRoute from "./account/account.route.js";
import divisionRoute from "./division/division.route.js";
import permissionRoute from "./permission/permission.route.js";
import positionRoute from "./position/position.route.js";
import roleRoute from "./role/role.route.js";
import type { RequestUser } from "../../../types/index.js";

const rbacRoute = new Hono<{ Variables: { user: RequestUser } }>();

rbacRoute.use("*", authenticate);

rbacRoute.route("/divisions", divisionRoute);
rbacRoute.route("/positions", positionRoute);
rbacRoute.route("/roles", roleRoute);
rbacRoute.route("/permissions", permissionRoute);
rbacRoute.route("/accounts", accountRoute);

export default rbacRoute;
```

- [ ] **Step 7: Run the tests to verify they pass**

Run: `cd apps/api && bun test --serial --timeout 60000 src/test/rbac src/test/lib/role-assignment.test.ts`
Expected: PASS (all RBAC test files, including Tasks 3, 7, 8).

Run: `cd apps/api && grep -rn "accounts/:id/position\|assignPositionToAccount\|RequestPositionAssign" src`
Expected: no output.

- [ ] **Step 8: Commit**

```bash
git add apps/api/src/modules/application/rbac apps/api/src/test/rbac
git commit -m "feat(api): add Role endpoints and Role assignment with delegation guard

Refs #109"
```

### Task 10: User module on the Role model

**REQUIRED SKILL:** `backend-service`, `backend-controller-routes`, `backend-type-safety`, `backend-testing`, `rbac-permissions`

**Files:**
- Replace: `apps/api/src/modules/application/user/user.service.ts`
- Modify: `apps/api/src/modules/application/user/user.controller.ts:18-20,27-32,42-48`
- Modify: `apps/api/src/modules/application/user/user.route.ts:9-19,29-31,50-54`
- Keep: `apps/api/src/modules/application/user/user.schema.ts` (re-export of the shared user schema, changed in Task 2)
- Replace: `apps/api/src/test/user/user.service.test.ts`
- Replace: `apps/api/src/test/user/user.route.test.ts`

**Interfaces:**
- Consumes: `RequestUserSchema.role_id`, `QueryUserSchema.role_id`, `ResponseUserSchema.role` (Task 2); `ResponseRoleOptionDTO` from `@erp/shared/rbac/role/role-options.schema` (Task 2); `takeLock`, `RBAC_GRANT`, `assertRoleAssignable`, `isProtectedRole`, `roleDisplayName` (Task 4).
- Produces:
  - `GET /api/app/users/role-options` (`user:read`) → `ResponseRoleOptionDTO[]` without Roles in hidden Divisions (replaces `/position-options`).
  - `PATCH /api/app/users/:id/role` (`user:update`) body `{ role_id }` → `ResponseUserDTO` (replaces `/:id/position`).
  - `POST /api/app/users` body uses `role_id`.
  - `list` filter `role_id`; responses carry `role: { id, slug, name, is_system }`.
  - Service: `create(data, actorId)`, `changeRole(id, data, actorId)`, `listRoleOptions()`; `list`, `getById`, `update`, `changeStatus`, `resetPassword`, `hardDelete` keep their signatures.
- Rules kept: `fetchManageable` (own account 403, protected target 403, missing 404) runs first. `POST /users` and `PATCH /users/:id/role` then take `RBAC_GRANT` and call `assertRoleAssignable(via: "user")`: system Role 403 for every actor, hidden Division 409 `ROLE_DIVISION_HIDDEN`, delegation 403.

- [ ] **Step 1: Write the failing service test**

Replace `apps/api/src/test/user/user.service.test.ts` with:

```ts
import { describe, test, expect, beforeAll, afterAll, spyOn } from "bun:test";
import prisma from "../../config/prisma.js";
import { NotFoundError, ConflictError, ForbiddenError } from "../../lib/errors.js";
import { verifyPassword } from "../../lib/password.js";
import * as UserService from "../../modules/application/user/user.service.js";
import * as s3Lib from "../../lib/s3.js";
import { cleanupRbacFixtures, createAccountFixture, createRoleFixture, type RoleFixture } from "../fixtures/rbac.js";
import { TEST_SUPERADMIN_ID } from "../setup.js";

const PREFIX = `test-user-${Date.now()}`;
const MISSING = "00000000-0000-0000-0000-000000000099";
let regular: RoleFixture;
let other: RoleFixture;
let rich: RoleFixture;
let hidden: RoleFixture;
let protectedRole: RoleFixture; // system Position
let devRoleId: string;          // slug "developer", seeded by src/test/setup.ts
let actorId: string;            // non-system actor (DB keys: supplier:read)

async function createAccount(email: string, roleId: string, firstName = "Test") {
  const acc = await prisma.account.create({
    data: { email, password: "dummy-hash", status: "ACTIVE", role_id: roleId },
  });
  await prisma.user.create({
    data: { account_id: acc.id, first_name: firstName, last_name: "User" },
  });
  return acc;
}

beforeAll(async () => {
  regular = await createRoleFixture(PREFIX, "finance", { permissions: ["supplier:read"] });
  other = await createRoleFixture(PREFIX, "other", { permissions: ["supplier:read"] });
  rich = await createRoleFixture(PREFIX, "rich", { permissions: ["supplier:read", "inventory:fg:read"] });
  hidden = await createRoleFixture(PREFIX, "hidden", { hiddenDivision: true });
  protectedRole = await createRoleFixture(PREFIX, "protected", { isSystem: true });
  devRoleId = (await prisma.role.findUniqueOrThrow({ where: { slug: "developer" } })).id;
  actorId = await createAccountFixture(PREFIX, "actor", regular.roleId);
});

afterAll(() => cleanupRbacFixtures(PREFIX));

describe("list", () => {
  test("returns paginated list", async () => {
    const acc = await createAccount(`${PREFIX}-list1@t.com`, regular.roleId);
    const result = await UserService.list({ page: 1, take: 50 }, actorId);
    expect(result.items.map((i) => i.id)).toContain(acc.id);
  });

  test("marks protected accounts as is_restricted and names the Role", async () => {
    const prot = await createAccount(`${PREFIX}-list-prot@t.com`, protectedRole.roleId);
    const reg = await createAccount(`${PREFIX}-list-reg@t.com`, regular.roleId);
    const result = await UserService.list({ page: 1, take: 100 }, actorId);
    expect(result.items.find((i) => i.id === prot.id)?.is_restricted).toBe(true);
    const regItem = result.items.find((i) => i.id === reg.id);
    expect(regItem?.is_restricted).toBe(false);
    expect(regItem?.role).toEqual({
      id: regular.roleId,
      slug: `${PREFIX}-finance`,
      name: `${PREFIX} finance Divisi · ${PREFIX} finance Posisi`,
      is_system: false,
    });
  });

  test("filters by status", async () => {
    const suspended = await createAccount(`${PREFIX}-list-sus@t.com`, regular.roleId);
    await prisma.account.update({ where: { id: suspended.id }, data: { status: "SUSPENDED" } });
    const result = await UserService.list({ status: "SUSPENDED", page: 1, take: 50 }, actorId);
    expect(result.items.every((i) => i.status === "SUSPENDED")).toBe(true);
    expect(result.items.some((i) => i.id === suspended.id)).toBe(true);
  });

  test("filters by role_id", async () => {
    await createAccount(`${PREFIX}-list-role@t.com`, regular.roleId);
    const result = await UserService.list({ role_id: regular.roleId, page: 1, take: 50 }, actorId);
    expect(result.items.length).toBeGreaterThan(0);
    expect(result.items.every((i) => i.role.id === regular.roleId)).toBe(true);
  });

  test("searches by first_name", async () => {
    await createAccount(`${PREFIX}-srch@t.com`, regular.roleId, "Budi");
    const result = await UserService.list({ search: "Budi", page: 1, take: 50 }, actorId);
    expect(result.items.length).toBeGreaterThan(0);
  });

  test("returns correct pagination shape", async () => {
    const result = await UserService.list({ page: 1, take: 5 }, actorId);
    expect(result).toHaveProperty("items");
    expect(result).toHaveProperty("total");
    expect(result.page).toBe(1);
    expect(result.take).toBe(5);
  });

  test("excludes the actor's own account", async () => {
    const result = await UserService.list({ page: 1, take: 100 }, actorId);
    expect(result.items.some((i) => i.id === actorId)).toBe(false);
  });

  test("excludes accounts with the developer Role slug", async () => {
    const dev = await createAccount(`${PREFIX}-list-dev@t.com`, devRoleId, "Dev");
    const result = await UserService.list({ page: 1, take: 100 }, actorId);
    expect(result.items.some((i) => i.id === dev.id)).toBe(false);
  });
});

describe("listRoleOptions", () => {
  test("lists Roles with a display name and leaves out hidden Divisions", async () => {
    const options = await UserService.listRoleOptions();
    expect(options.find((o) => o.id === regular.roleId)).toEqual({
      id: regular.roleId,
      slug: `${PREFIX}-finance`,
      name: `${PREFIX} finance Divisi · ${PREFIX} finance Posisi`,
      is_system: false,
    });
    expect(options.some((o) => o.id === hidden.roleId)).toBe(false);
  });
});

describe("getById", () => {
  test("returns user detail", async () => {
    const acc = await createAccount(`${PREFIX}-get1@t.com`, regular.roleId, "Alice");
    const detail = await UserService.getById(acc.id);
    expect(detail.id).toBe(acc.id);
    expect(detail.email).toBe(`${PREFIX}-get1@t.com`);
    expect(detail.profile.first_name).toBe("Alice");
    expect(detail.role.id).toBe(regular.roleId);
  });

  test("throws NotFoundError for unknown id", async () => {
    await expect(UserService.getById(MISSING)).rejects.toThrow(NotFoundError);
  });

  test("still returns suspended account", async () => {
    const acc = await createAccount(`${PREFIX}-get-sus@t.com`, regular.roleId);
    await prisma.account.update({ where: { id: acc.id }, data: { status: "SUSPENDED" } });
    expect((await UserService.getById(acc.id)).status).toBe("SUSPENDED");
  });
});

describe("create", () => {
  test("creates account + user in one transaction", async () => {
    const result = await UserService.create({
      email: `${PREFIX}-create1@t.com`, password: "Password123!", role_id: regular.roleId, first_name: "John", last_name: "Doe",
    }, TEST_SUPERADMIN_ID);
    expect(result.email).toBe(`${PREFIX}-create1@t.com`);
    expect(result.status).toBe("ACTIVE");
    expect(result.profile).toMatchObject({ first_name: "John", last_name: "Doe" });
    expect(result.is_restricted).toBe(false);
    expect(result.role.id).toBe(regular.roleId);
  });

  test("rejects a system Role even for a system actor", async () => {
    await expect(UserService.create({
      email: `${PREFIX}-create-sys@t.com`, password: "Password123!", role_id: protectedRole.roleId, first_name: "System",
    }, TEST_SUPERADMIN_ID)).rejects.toThrow(ForbiddenError);
  });

  test("409 ROLE_DIVISION_HIDDEN for a Role in a hidden Division", async () => {
    await expect(UserService.create({
      email: `${PREFIX}-create-hidden@t.com`, password: "Password123!", role_id: hidden.roleId, first_name: "Hidden",
    }, TEST_SUPERADMIN_ID)).rejects.toMatchObject({ statusCode: 409, code: "ROLE_DIVISION_HIDDEN" });
  });

  test("delegation: a non-system actor cannot create with a Role holding a key it lacks", async () => {
    await expect(UserService.create({
      email: `${PREFIX}-create-rich@t.com`, password: "Password123!", role_id: rich.roleId, first_name: "Rich",
    }, actorId)).rejects.toThrow(ForbiddenError);
    await expect(UserService.create({
      email: `${PREFIX}-create-ok@t.com`, password: "Password123!", role_id: other.roleId, first_name: "Ok",
    }, actorId)).resolves.toMatchObject({ role: { id: other.roleId } });
  });

  test("throws ConflictError on duplicate email", async () => {
    await UserService.create({ email: `${PREFIX}-dup@t.com`, password: "Pass1234!", role_id: regular.roleId, first_name: "Dup" }, TEST_SUPERADMIN_ID);
    await expect(
      UserService.create({ email: `${PREFIX}-dup@t.com`, password: "Pass1234!", role_id: regular.roleId, first_name: "Dup2" }, TEST_SUPERADMIN_ID),
    ).rejects.toThrow(ConflictError);
  });

  test("throws NotFoundError for unknown role_id", async () => {
    await expect(
      UserService.create({ email: `${PREFIX}-no-role@t.com`, password: "Pass1234!", role_id: MISSING, first_name: "X" }, TEST_SUPERADMIN_ID),
    ).rejects.toThrow(NotFoundError);
  });
});

describe("update", () => {
  test("updates first_name and last_name", async () => {
    const acc = await createAccount(`${PREFIX}-upd-prof@t.com`, regular.roleId, "Before");
    const result = await UserService.update(acc.id, { first_name: "After", last_name: "Smith" });
    expect(result.profile.first_name).toBe("After");
    expect(result.profile.last_name).toBe("Smith");
  });

  test("throws ForbiddenError for protected target", async () => {
    const acc = await createAccount(`${PREFIX}-upd-prot@t.com`, protectedRole.roleId);
    await expect(UserService.update(acc.id, { first_name: "X" })).rejects.toThrow(ForbiddenError);
  });

  test("throws NotFoundError for unknown id", async () => {
    await expect(UserService.update(MISSING, { first_name: "X" })).rejects.toThrow(NotFoundError);
  });
});

describe("changeRole", () => {
  test("updates the Role and revokes refresh tokens", async () => {
    const acc = await createAccount(`${PREFIX}-chrole@t.com`, regular.roleId);
    await prisma.refreshToken.create({
      data: { jti: `jti-${Date.now()}-chrole`, family_id: "fid-chrole", account_id: acc.id, expires_at: new Date(Date.now() + 86_400_000) },
    });
    const result = await UserService.changeRole(acc.id, { role_id: other.roleId }, TEST_SUPERADMIN_ID);
    expect(result.role.id).toBe(other.roleId);
    expect(await prisma.refreshToken.count({ where: { account_id: acc.id, revoked_at: null } })).toBe(0);
  });

  test("403 for a protected target, the own account and a system Role", async () => {
    const prot = await createAccount(`${PREFIX}-chrole-prot@t.com`, protectedRole.roleId);
    await expect(UserService.changeRole(prot.id, { role_id: regular.roleId }, TEST_SUPERADMIN_ID)).rejects.toThrow(ForbiddenError);
    await expect(UserService.changeRole(actorId, { role_id: other.roleId }, actorId)).rejects.toThrow(ForbiddenError);
    const acc = await createAccount(`${PREFIX}-chrole-sys@t.com`, regular.roleId);
    await expect(UserService.changeRole(acc.id, { role_id: protectedRole.roleId }, TEST_SUPERADMIN_ID)).rejects.toThrow(ForbiddenError);
  });

  test("409 ROLE_DIVISION_HIDDEN and 403 delegation leave the Role unchanged", async () => {
    const acc = await createAccount(`${PREFIX}-chrole-deny@t.com`, regular.roleId);
    await expect(UserService.changeRole(acc.id, { role_id: hidden.roleId }, TEST_SUPERADMIN_ID)).rejects.toMatchObject({
      code: "ROLE_DIVISION_HIDDEN",
    });
    await expect(UserService.changeRole(acc.id, { role_id: rich.roleId }, actorId)).rejects.toThrow(/inventory:fg:read/);
    expect((await prisma.account.findUniqueOrThrow({ where: { id: acc.id } })).role_id).toBe(regular.roleId);
  });

  test("throws NotFoundError for unknown new role_id", async () => {
    const acc = await createAccount(`${PREFIX}-chrole-norole@t.com`, regular.roleId);
    await expect(UserService.changeRole(acc.id, { role_id: MISSING }, TEST_SUPERADMIN_ID)).rejects.toThrow(NotFoundError);
  });
});

describe("changeStatus", () => {
  test("changes status to SUSPENDED and revokes tokens", async () => {
    const acc = await createAccount(`${PREFIX}-chst-sus@t.com`, regular.roleId);
    await prisma.refreshToken.create({
      data: { jti: `jti-${Date.now()}-sus`, family_id: "fid-sus", account_id: acc.id, expires_at: new Date(Date.now() + 86_400_000) },
    });
    const result = await UserService.changeStatus(acc.id, { status: "SUSPENDED" });
    expect(result.status).toBe("SUSPENDED");
    expect(await prisma.refreshToken.count({ where: { account_id: acc.id, revoked_at: null } })).toBe(0);
  });

  test("changes status to ACTIVE without revoking tokens", async () => {
    const acc = await createAccount(`${PREFIX}-chst-act@t.com`, regular.roleId);
    await prisma.account.update({ where: { id: acc.id }, data: { status: "SUSPENDED" } });
    await prisma.refreshToken.create({
      data: { jti: `jti-${Date.now()}-act`, family_id: "fid-act", account_id: acc.id, expires_at: new Date(Date.now() + 86_400_000) },
    });
    const result = await UserService.changeStatus(acc.id, { status: "ACTIVE" });
    expect(result.status).toBe("ACTIVE");
    expect(await prisma.refreshToken.count({ where: { account_id: acc.id, revoked_at: null } })).toBe(1);
  });

  test("throws ForbiddenError for protected target", async () => {
    const acc = await createAccount(`${PREFIX}-chst-prot@t.com`, protectedRole.roleId);
    await expect(UserService.changeStatus(acc.id, { status: "SUSPENDED" })).rejects.toThrow(ForbiddenError);
  });

  test("throws NotFoundError for unknown id", async () => {
    await expect(UserService.changeStatus(MISSING, { status: "ACTIVE" })).rejects.toThrow(NotFoundError);
  });
});

describe("resetPassword", () => {
  test("returns success ack (no password echoed back) and revokes tokens", async () => {
    const acc = await createAccount(`${PREFIX}-reset@t.com`, regular.roleId);
    await prisma.refreshToken.create({
      data: { jti: `jti-${Date.now()}-reset`, family_id: "fid-reset", account_id: acc.id, expires_at: new Date(Date.now() + 86_400_000) },
    });
    const result = await UserService.resetPassword(acc.id, "Adm1n$etPass!");
    expect(result).toEqual({ success: true });
    expect(await prisma.refreshToken.count({ where: { account_id: acc.id, revoked_at: null } })).toBe(0);
  });

  test("stores the admin-supplied password (hashed), not a generated one", async () => {
    const acc = await createAccount(`${PREFIX}-reset-pw@t.com`, regular.roleId);
    const before = await prisma.account.findUniqueOrThrow({ where: { id: acc.id } });
    await UserService.resetPassword(acc.id, "Adm1n$etPass!");
    const after = await prisma.account.findUniqueOrThrow({ where: { id: acc.id } });
    expect(after.password).not.toBe(before.password);
    expect(await verifyPassword(after.password, "Adm1n$etPass!")).toBe(true);
  });

  test("throws ForbiddenError for protected target", async () => {
    const acc = await createAccount(`${PREFIX}-reset-prot@t.com`, protectedRole.roleId);
    await expect(UserService.resetPassword(acc.id, "Adm1n$etPass!")).rejects.toThrow(ForbiddenError);
  });
});

describe("hardDelete", () => {
  test("cascades user_signatures and leaves S3 objects untouched", async () => {
    const deleteSpy = spyOn(s3Lib, "deleteObject").mockImplementation(async () => {});
    try {
      const acc = await createAccount(`${PREFIX}-hard-sig@t.com`, regular.roleId);
      const user = await prisma.user.findUniqueOrThrow({ where: { account_id: acc.id } });
      await prisma.userSignature.create({ data: { user_id: user.id, file_key: `signatures/${acc.id}/old.webp`, deactivated_at: new Date() } });
      await prisma.userSignature.create({ data: { user_id: user.id, file_key: `signatures/${acc.id}/active.webp` } });
      await prisma.account.update({ where: { id: acc.id }, data: { status: "SUSPENDED" } });
      await UserService.hardDelete(acc.id);
      expect(await prisma.userSignature.count({ where: { user_id: user.id } })).toBe(0);
      expect(deleteSpy).not.toHaveBeenCalled();
    } finally {
      deleteSpy.mockRestore();
    }
  });

  test("permanently deletes a suspended account and cascades", async () => {
    const acc = await createAccount(`${PREFIX}-hard@t.com`, regular.roleId);
    await prisma.account.update({ where: { id: acc.id }, data: { status: "SUSPENDED" } });
    expect((await UserService.hardDelete(acc.id)).message).toBe("User permanently deleted");
    expect(await prisma.account.findUnique({ where: { id: acc.id } })).toBeNull();
    expect(await prisma.user.findUnique({ where: { account_id: acc.id } })).toBeNull();
  });

  test("throws ConflictError for a non-suspended account", async () => {
    const acc = await createAccount(`${PREFIX}-hard-live@t.com`, regular.roleId);
    await expect(UserService.hardDelete(acc.id)).rejects.toThrow(ConflictError);
  });

  test("throws ForbiddenError for a suspended protected target", async () => {
    const acc = await createAccount(`${PREFIX}-hard-prot@t.com`, protectedRole.roleId);
    await prisma.account.update({ where: { id: acc.id }, data: { status: "SUSPENDED" } });
    await expect(UserService.hardDelete(acc.id)).rejects.toThrow(ForbiddenError);
  });

  test("throws NotFoundError for unknown id", async () => {
    await expect(UserService.hardDelete(MISSING)).rejects.toThrow(NotFoundError);
  });
});
```

- [ ] **Step 2: Write the failing route test**

Replace `apps/api/src/test/user/user.route.test.ts` with:

```ts
import { describe, test, expect, beforeAll, afterAll } from "bun:test";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { encryptAccess } from "../../lib/paseto.js";
import { ResponseRoleOptionSchema } from "@erp/shared/rbac/role/role-options.schema";
import { ResponseUserSchema } from "../../modules/application/user/user.schema.js";
import { cleanupRbacFixtures, createAccountFixture, createRoleFixture, type RoleFixture } from "../fixtures/rbac.js";
import { TEST_SUPERADMIN_ID, TEST_STAFF_ID } from "../setup.js";

const BASE = "/api/app/users";
const PREFIX = `us-rt-${Date.now()}`;
const json = { "Content-Type": "application/json" };
const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

let superToken: string;
let noPermToken: string;
let actorToken: string;
let actorId: string;
let regular: RoleFixture;
let rich: RoleFixture;
let hidden: RoleFixture;
let system: RoleFixture;
let counter = 0;

beforeAll(async () => {
  superToken = await encryptAccess({
    sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: ["user:read", "user:create", "user:update", "user:delete"], is_system: true, email: "superadmin@test.local",
  });
  noPermToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: [], is_system: false, email: "staff@test.local" });

  regular = await createRoleFixture(PREFIX, "finance", { permissions: ["supplier:read"] });
  rich = await createRoleFixture(PREFIX, "rich", { permissions: ["supplier:read", "inventory:fg:read"] });
  hidden = await createRoleFixture(PREFIX, "hidden", { hiddenDivision: true });
  system = await createRoleFixture(PREFIX, "system", { isSystem: true });
  const actorRole = await createRoleFixture(PREFIX, "actor", { permissions: ["user:read", "user:create", "user:update", "supplier:read"] });
  actorId = await createAccountFixture(PREFIX, "actor", actorRole.roleId);
  actorToken = await encryptAccess({
    sub: actorId, role: `${PREFIX}-actor`, perms: ["user:read", "user:create", "user:update"], is_system: false, email: `${PREFIX}-actor@test.local`,
  });
});

afterAll(async () => {
  await prisma.account.deleteMany({ where: { email: { contains: PREFIX } } });
  await cleanupRbacFixtures(PREFIX);
});

async function createTestAccount(roleId = regular.roleId) {
  counter += 1;
  return prisma.account.create({
    data: {
      email: `${PREFIX}-${counter}@t.com`, password: "dummy", status: "ACTIVE", role_id: roleId,
      user: { create: { first_name: "Test", last_name: "User" } },
    },
  });
}

const newUser = (roleId: string) => {
  counter += 1;
  return { email: `${PREFIX}-new-${counter}@t.com`, password: "Password123!", role_id: roleId, first_name: "New" };
};
const post = (token: string, body: object) =>
  app.request(BASE, { method: "POST", headers: { ...auth(token), ...json }, body: JSON.stringify(body) });
const patchRole = (token: string, id: string, roleId: string) =>
  app.request(`${BASE}/${id}/role`, { method: "PATCH", headers: { ...auth(token), ...json }, body: JSON.stringify({ role_id: roleId }) });

describe("GET /api/app/users", () => {
  test("401 without token", async () => {
    expect((await app.request(BASE)).status).toBe(401);
  });

  test("403 without user:read", async () => {
    expect((await app.request(BASE, { headers: auth(noPermToken) })).status).toBe(403);
  });

  test("200 returns paginated list with role", async () => {
    await createTestAccount();
    const res = await app.request(`${BASE}?role_id=${regular.roleId}`, { headers: auth(superToken) });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { items: unknown[]; total: number } };
    expect(body.data.total).toBeGreaterThan(0);
    expect(ResponseUserSchema.array().safeParse(body.data.items).success).toBe(true);
  });
});

describe("GET /api/app/users/role-options", () => {
  test("401, 403, then 200 without hidden-Division Roles", async () => {
    expect((await app.request(`${BASE}/role-options`)).status).toBe(401);
    expect((await app.request(`${BASE}/role-options`, { headers: auth(noPermToken) })).status).toBe(403);
    const res = await app.request(`${BASE}/role-options`, { headers: auth(superToken) });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: unknown };
    const options = ResponseRoleOptionSchema.array().parse(body.data);
    expect(options.some((o) => o.id === regular.roleId)).toBe(true);
    expect(options.some((o) => o.id === hidden.roleId)).toBe(false);
  });
});

describe("POST /api/app/users", () => {
  test("401 and 403 without user:create", async () => {
    expect((await app.request(BASE, { method: "POST", headers: json, body: JSON.stringify(newUser(regular.roleId)) })).status).toBe(401);
    expect((await post(noPermToken, newUser(regular.roleId))).status).toBe(403);
  });

  test("201 for a Role inside the actor's access; 422 for the old position_id field", async () => {
    expect((await post(actorToken, newUser(regular.roleId))).status).toBe(201);
    const { role_id, ...rest } = newUser(regular.roleId);
    expect((await post(actorToken, { ...rest, position_id: role_id })).status).toBe(422);
  });

  test("403 delegation, 403 system Role (also for a system actor), 409 hidden Division", async () => {
    const denied = await post(actorToken, newUser(rich.roleId));
    expect(denied.status).toBe(403);
    expect(((await denied.json()) as { message: string }).message).toContain("inventory:fg:read");
    expect((await post(superToken, newUser(system.roleId))).status).toBe(403);
    const hiddenRes = await post(superToken, newUser(hidden.roleId));
    expect(hiddenRes.status).toBe(409);
    expect(((await hiddenRes.json()) as { code: string }).code).toBe("ROLE_DIVISION_HIDDEN");
  });
});

describe("PATCH /api/app/users/:id/role", () => {
  test("401 and 403 without user:update", async () => {
    const acc = await createTestAccount();
    expect((await app.request(`${BASE}/${acc.id}/role`, { method: "PATCH", headers: json, body: JSON.stringify({ role_id: rich.roleId }) })).status).toBe(401);
    expect((await patchRole(noPermToken, acc.id, rich.roleId)).status).toBe(403);
  });

  test("200 changes the Role", async () => {
    const acc = await createTestAccount(rich.roleId);
    const res = await patchRole(actorToken, acc.id, regular.roleId);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: unknown };
    expect(ResponseUserSchema.parse(body.data).role.id).toBe(regular.roleId);
  });

  test("403 delegation, 403 system Role, 403 own account, 409 hidden Division", async () => {
    const acc = await createTestAccount();
    expect((await patchRole(actorToken, acc.id, rich.roleId)).status).toBe(403);
    expect((await patchRole(superToken, acc.id, system.roleId)).status).toBe(403);
    expect((await patchRole(actorToken, actorId, regular.roleId)).status).toBe(403);
    const res = await patchRole(superToken, acc.id, hidden.roleId);
    expect(res.status).toBe(409);
    expect(((await res.json()) as { code: string }).code).toBe("ROLE_DIVISION_HIDDEN");
    expect((await prisma.account.findUniqueOrThrow({ where: { id: acc.id } })).role_id).toBe(regular.roleId);
  });

  test("the old path /:id/position is gone", async () => {
    const acc = await createTestAccount();
    const res = await app.request(`${BASE}/${acc.id}/position`, {
      method: "PATCH", headers: { ...auth(superToken), ...json }, body: JSON.stringify({ position_id: regular.roleId }),
    });
    expect(res.status).toBe(404);
  });
});

describe("PATCH /api/app/users/:id/status", () => {
  test("200 suspends an active user", async () => {
    const acc = await createTestAccount();
    const res = await app.request(`${BASE}/${acc.id}/status`, {
      method: "PATCH", headers: { ...auth(superToken), ...json }, body: JSON.stringify({ status: "SUSPENDED" }),
    });
    expect(res.status).toBe(200);
    expect(((await res.json()) as { data: { status: string } }).data.status).toBe("SUSPENDED");
  });

  test("403 without user:update and 401 without token", async () => {
    const path = `${BASE}/00000000-0000-0000-0000-000000000000/status`;
    const body = JSON.stringify({ status: "SUSPENDED" });
    expect((await app.request(path, { method: "PATCH", headers: { ...auth(noPermToken), ...json }, body })).status).toBe(403);
    expect((await app.request(path, { method: "PATCH", headers: json, body })).status).toBe(401);
  });

  // Regression: Zod 4 .uuid() is strict RFC 9562; Postgres accepts any 8-4-4-4-12 hex. Param validation uses guid.
  test("404 (not 422) for a well-formed non-RFC-version guid; 422 for a malformed id", async () => {
    const body = JSON.stringify({ status: "SUSPENDED" });
    const headers = { ...auth(superToken), ...json };
    expect((await app.request(`${BASE}/bbbbbbbb-0000-0000-0000-000000000099/status`, { method: "PATCH", headers, body })).status).toBe(404);
    expect((await app.request(`${BASE}/not-a-uuid/status`, { method: "PATCH", headers, body })).status).toBe(422);
  });

  test("200 unsuspends a suspended user and is idempotent for an active user", async () => {
    const acc = await createTestAccount();
    await prisma.account.update({ where: { id: acc.id }, data: { status: "SUSPENDED" } });
    const headers = { ...auth(superToken), ...json };
    const body = JSON.stringify({ status: "ACTIVE" });
    expect((await app.request(`${BASE}/${acc.id}/status`, { method: "PATCH", headers, body })).status).toBe(200);
    expect((await app.request(`${BASE}/${acc.id}/status`, { method: "PATCH", headers, body })).status).toBe(200);
  });
});

describe("DELETE /api/app/users/:id/hard", () => {
  test("200 deletes a suspended user; 409 for a live user; 403 without user:delete", async () => {
    const acc = await createTestAccount();
    await prisma.account.update({ where: { id: acc.id }, data: { status: "SUSPENDED" } });
    const ok = await app.request(`${BASE}/${acc.id}/hard`, { method: "DELETE", headers: auth(superToken) });
    expect(ok.status).toBe(200);
    expect(((await ok.json()) as { data: { message: string } }).data.message).toBe("User permanently deleted");
    const live = await createTestAccount();
    expect((await app.request(`${BASE}/${live.id}/hard`, { method: "DELETE", headers: auth(superToken) })).status).toBe(409);
    expect((await app.request(`${BASE}/00000000-0000-0000-0000-000000000000/hard`, { method: "DELETE", headers: auth(noPermToken) })).status).toBe(403);
  });
});
```

- [ ] **Step 3: Run the tests to verify they fail**

Run: `cd apps/api && bun test --serial --timeout 60000 src/test/user`
Expected: FAIL — `UserService.listRoleOptions` and `UserService.changeRole` are not functions; the service still reads `account.position`; `/users/role-options` answers 422 (matched by `/:id`).

- [ ] **Step 4: Rewrite the service**

Replace `apps/api/src/modules/application/user/user.service.ts` with:

```ts
import prisma from "../../../config/prisma.js";
import {
    NotFoundError,
    ForbiddenError,
    ConflictError,
} from "../../../lib/errors.js";
import {
    isPrismaUniqueError,
    isPrismaNotFoundError,
    isPrismaForeignKeyError,
} from "../../../lib/prisma-errors.js";
import { hashPassword } from "../../../lib/password.js";
import { RBAC_GRANT, takeLock } from "../../../lib/rbac/locks.js";
import { assertRoleAssignable, isProtectedRole } from "../../../lib/rbac/role-assignment.js";
import { roleDisplayName } from "../../../lib/rbac/role-name.js";
import { GetPagination } from "../../../lib/utils/pagination.js";
import type { PaginatedResponse } from "../../../types/index.js";
import type { Prisma } from "@prisma/client";
import type {
    QueryUserDTO,
    RequestUserDTO,
    ResponseUserDTO,
} from "./user.schema.js";
import type { ResponseRoleOptionDTO } from "@erp/shared/rbac/role/role-options.schema";

// ── constants ─────────────────────────────────────────────────────────────────

const ROLE_SELECT = {
    id: true,
    slug: true,
    division: { select: { name: true } },
    position: { select: { name: true, is_system: true } },
} satisfies Prisma.RoleSelect;
const PROFILE_SELECT = {
    first_name: true,
    last_name: true,
    photo: true,
    phone: true,
    whatsapp: true,
} satisfies Prisma.UserSelect;
const ACCOUNT_INCLUDE = {
    role: { select: ROLE_SELECT },
    user: { select: PROFILE_SELECT },
} satisfies Prisma.AccountInclude;

type RoleSummaryRow = Prisma.RoleGetPayload<{ select: typeof ROLE_SELECT }>;
type AccountWithRole = Prisma.AccountGetPayload<{ include: typeof ACCOUNT_INCLUDE }>;

// ── mappers ───────────────────────────────────────────────────────────────────

function toRoleSummary(role: RoleSummaryRow): ResponseRoleOptionDTO {
    return {
        id: role.id,
        slug: role.slug,
        name: roleDisplayName(role.division, role.position),
        is_system: role.position.is_system,
    };
}

function toUserDTO(account: AccountWithRole): ResponseUserDTO {
    return {
        id: account.id,
        email: account.email,
        status: account.status,
        is_restricted: isProtectedRole(account.role),
        role: toRoleSummary(account.role),
        profile: {
            first_name: account.user?.first_name ?? "",
            last_name: account.user?.last_name ?? null,
            photo: account.user?.photo ?? null,
            phone: account.user?.phone ?? null,
            whatsapp: account.user?.whatsapp ?? null,
        },
        created_at: account.created_at,
        updated_at: account.updated_at,
    };
}

// ── exports ───────────────────────────────────────────────────────────────────

export async function list(
    query: QueryUserDTO,
    actorId: string,
): Promise<PaginatedResponse<ResponseUserDTO, QueryUserDTO>> {
    const page = Number(query.page ?? 1);
    const { skip, take } = GetPagination(page, Number(query.take ?? 20));
    const { search, role_id, status } = query;
    const where: Prisma.AccountWhereInput = {
        id: { not: actorId },
        role: { slug: { not: "developer" } },
        ...(status && { status }),
        ...(role_id && { role_id }),
        ...(search && {
            OR: [
                { user: { first_name: { contains: search, mode: "insensitive" } } },
                { user: { last_name: { contains: search, mode: "insensitive" } } },
                { email: { contains: search, mode: "insensitive" } },
            ],
        }),
    };

    const [items, total] = await Promise.all([
        prisma.account.findMany({ where, orderBy: { created_at: "desc" }, skip, take, include: ACCOUNT_INCLUDE }),
        prisma.account.count({ where }),
    ]);

    return {
        items: items.map(toUserDTO),
        total,
        page,
        take,
        query, // echo-back — FE uses this to restore filter state (list SOP)
    };
}

/** Roles for the User form. Roles in hidden Divisions are left out (spec §8). */
export async function listRoleOptions(): Promise<ResponseRoleOptionDTO[]> {
    const roles = await prisma.role.findMany({
        where: { division: { deleted_at: null } },
        select: ROLE_SELECT,
        orderBy: [{ division: { name: "asc" } }, { position: { name: "asc" } }],
    });
    return roles.map(toRoleSummary);
}

export async function getById(id: string): Promise<ResponseUserDTO> {
    const account = await prisma.account.findFirst({ where: { id }, include: ACCOUNT_INCLUDE });
    if (!account) throw new NotFoundError("User tidak ditemukan");
    return toUserDTO(account);
}

export async function create(
    data: Omit<RequestUserDTO, "status">,
    actorId: string,
): Promise<ResponseUserDTO> {
    const hashedPw = await hashPassword(data.password);

    try {
        return await prisma.$transaction(async (tx) => {
            await takeLock(tx, RBAC_GRANT);
            await assertRoleAssignable(tx, { actorId, targetAccountId: null, roleId: data.role_id, via: "user" });
            const account = await tx.account.create({
                data: {
                    email: data.email,
                    password: hashedPw,
                    status: "ACTIVE",
                    role_id: data.role_id,
                    user: { create: { first_name: data.first_name, last_name: data.last_name ?? null } },
                },
                include: ACCOUNT_INCLUDE,
            });
            return toUserDTO(account);
        });
    } catch (err) {
        if (isPrismaUniqueError(err)) throw new ConflictError("Email sudah digunakan");
        throw err;
    }
}

export async function update(
    id: string,
    data: Partial<RequestUserDTO>,
    actorId?: string,
): Promise<ResponseUserDTO> {
    await fetchManageable(id, actorId);

    const { first_name, last_name } = data;

    try {
        const result = await prisma.$transaction(async (tx) => {
            await tx.user.upsert({
                where: { account_id: id },
                create: { account_id: id, first_name: first_name ?? "", last_name: last_name ?? null },
                update: { first_name, last_name },
            });
            return tx.account.update({
                where: { id },
                data: { updated_at: new Date() },
                include: ACCOUNT_INCLUDE,
            });
        });
        return toUserDTO(result);
    } catch (err) {
        if (isPrismaNotFoundError(err)) throw new NotFoundError("User tidak ditemukan");
        if (isPrismaForeignKeyError(err)) throw new ConflictError("User tidak dapat diperbarui");
        throw err;
    }
}

export async function changeRole(
    id: string,
    data: Pick<RequestUserDTO, "role_id">,
    actorId: string,
): Promise<ResponseUserDTO> {
    await fetchManageable(id, actorId);

    try {
        return await prisma.$transaction(async (tx) => {
            await takeLock(tx, RBAC_GRANT);
            await assertRoleAssignable(tx, { actorId, targetAccountId: id, roleId: data.role_id, via: "user" });
            const account = await tx.account.update({
                where: { id },
                data: { role_id: data.role_id },
                include: ACCOUNT_INCLUDE,
            });
            await revokeAllTokens(tx, id);
            return toUserDTO(account);
        });
    } catch (err) {
        if (isPrismaNotFoundError(err)) throw new NotFoundError("User tidak ditemukan");
        throw err;
    }
}

export async function changeStatus(
    id: string,
    data: Pick<RequestUserDTO, "status">,
    actorId?: string,
): Promise<ResponseUserDTO> {
    await fetchManageable(id, actorId);

    try {
        const result = await prisma.$transaction(async (tx) => {
            const current = await tx.account.findUnique({
                where: { id },
                select: { id: true, status: true },
            });
            if (!current) throw new NotFoundError("User tidak ditemukan");

            const acc = await tx.account.update({
                where: { id },
                data: { status: data.status, updated_at: new Date() },
                include: ACCOUNT_INCLUDE,
            });
            if (data.status === "SUSPENDED") {
                await revokeAllTokens(tx, id);
            }
            return acc;
        });
        return toUserDTO(result);
    } catch (err) {
        if (isPrismaNotFoundError(err)) throw new NotFoundError("User tidak ditemukan");
        throw err;
    }
}

export async function resetPassword(id: string, newPassword: string, actorId?: string): Promise<{ success: true }> {
    await fetchManageable(id, actorId);

    const hashedPw = await hashPassword(newPassword);

    try {
        await prisma.$transaction(async (tx) => {
            await tx.account.update({ where: { id }, data: { password: hashedPw } });
            await revokeAllTokens(tx, id);
        });
    } catch (err) {
        if (isPrismaNotFoundError(err)) throw new NotFoundError("User tidak ditemukan");
        throw err;
    }

    return { success: true };
}

export async function hardDelete(id: string, actorId?: string): Promise<{ message: string }> {
    if (actorId && id === actorId) throw new ForbiddenError("Tidak dapat mengelola akun sendiri");
    const account = await prisma.account.findFirst({
        where: { id, status: "SUSPENDED" },
        include: { role: { select: { slug: true, position: { select: { is_system: true } } } } },
    });
    if (!account) {
        const live = await prisma.account.findFirst({
            where: { id },
            select: { id: true },
        });
        if (live) {
            throw new ConflictError(
                "User harus di-suspend terlebih dahulu",
            );
        }
        throw new NotFoundError("User tidak ditemukan");
    }
    if (isProtectedRole(account.role)) {
        throw new ForbiddenError(
            "Tidak dapat mengelola user dengan jabatan Developer atau System",
        );
    }

    // Re-check status atomically — a concurrent unsuspend between the guard
    // above and this delete must not purge an active account (TOCTOU).
    const deleted = await prisma.account.deleteMany({
        where: { id, status: "SUSPENDED" },
    });
    if (deleted.count === 0) throw new NotFoundError("User tidak ditemukan");
    return { message: "User permanently deleted" };
}

// ── private helpers ───────────────────────────────────────────────────────────

async function revokeAllTokens(
    tx: Prisma.TransactionClient,
    accountId: string,
): Promise<void> {
    await tx.refreshToken.updateMany({
        where: { account_id: accountId, revoked_at: null },
        data: { revoked_at: new Date() },
    });
}

async function fetchManageable(id: string, actorId?: string) {
    if (actorId && id === actorId) throw new ForbiddenError("Tidak dapat mengelola akun sendiri");
    const account = await prisma.account.findFirst({
        where: { id },
        include: { role: { select: ROLE_SELECT } },
    });
    if (!account) throw new NotFoundError("User tidak ditemukan");
    if (isProtectedRole(account.role)) {
        throw new ForbiddenError(
            "Tidak dapat mengelola user dengan jabatan Developer atau System",
        );
    }
    return account;
}
```

The old `status as import("@prisma/client").STATUS` cast is not needed: `QueryUserDTO.status` is already the `STATUS` enum from `@erp/shared/enums`. If `tsc` reports a mismatch between the shared enum and the Prisma enum, keep the old cast line unchanged instead.

- [ ] **Step 5: Update the controller and the route**

In `apps/api/src/modules/application/user/user.controller.ts`, replace lines 18–20 with:

```ts
export async function listRoleOptionsHandler(c: Context) {
  return sendSuccess(c, await UserService.listRoleOptions());
}
```

Replace lines 27–32 (`createUserHandler`) with:

```ts
export async function createUserHandler(c: Context<{ Variables: { user: RequestUser } }>) {
  const body = getValidated<Omit<RequestUserDTO, 'status'>>(c, "json");
  const result = await UserService.create(body, c.var.user.id);
  await logActivity(c, "CREATE", `User created: ${result.email} (${result.role.name})`);
  return sendSuccess(c, result, 201);
}
```

Replace lines 42–48 (`changeUserPositionHandler`) with:

```ts
export async function changeUserRoleHandler(c: Context<{ Variables: { user: RequestUser } }>) {
  const { id } = getValidated<ParamUserDTO>(c, "param");
  const body = getValidated<Pick<RequestUserDTO, 'role_id'>>(c, "json");
  const result = await UserService.changeRole(id, body, c.var.user.id);
  await logActivity(c, "UPDATE", `User role changed: ${id} → ${result.role.name}`);
  return sendSuccess(c, result);
}
```

In `apps/api/src/modules/application/user/user.route.ts`:
- In the controller import (lines 9–19), replace `listPositionOptionsHandler` with `listRoleOptionsHandler` and `changeUserPositionHandler` with `changeUserRoleHandler`.
- Replace lines 29–31 with:

```ts
userRoute.get(    "/role-options",
  requirePerm("user:read"),
  listRoleOptionsHandler);
```

- Replace lines 50–54 with:

```ts
userRoute.patch(  "/:id/role",
  requirePerm("user:update"),
  validate("param", ParamUserSchema),
  validate("json",  RequestUserSchema.pick({ role_id: true })),
  changeUserRoleHandler);
```

- [ ] **Step 6: Run the tests to verify they pass**

Run: `cd apps/api && bun test --serial --timeout 60000 src/test/user src/test/lib/role-assignment.test.ts`
Expected: PASS.

Run: `cd apps/api && bun run typecheck`
Expected: exit 0. This is the first green API typecheck since Task 1. If it fails, fix only files inside this track's ownership and report any error outside it.

Run: `cd apps/api && grep -rn "prisma\.position\b.*division_id\|position_id\|\.position\.permissions\|position-options\|positionManage" src prisma scripts | grep -v "src/test/migration/"`
Expected: no output except `position_id` inside Role code (`roles.position_id`, `RequestRoleSchema.position_id`, `QueryRoleSchema.position_id`) and the Task 1 migration test.

- [ ] **Step 7: Commit**

```bash
git add apps/api/src/modules/application/user apps/api/src/test/user
git commit -m "feat(api): assign Roles in the User module with the shared delegation guard

Refs #109"
```

### Task 11: BE module docs and Postman

**REQUIRED SKILL:** `module-documentation`

**Files:**
- Modify: `apps/api/docs/application/rbac/README.md`, `apps/api/docs/application/rbac/frontend-integration.md`
- Modify: `apps/api/docs/application/rbac/division/README.md`, `apps/api/docs/application/rbac/division/frontend-integration.md`
- Replace: `apps/api/docs/application/rbac/position/README.md`, `apps/api/docs/application/rbac/position/frontend-integration.md`
- Create: `apps/api/docs/application/rbac/role/README.md`, `apps/api/docs/application/rbac/role/frontend-integration.md`
- Create: `apps/api/docs/application/rbac/account/README.md`, `apps/api/docs/application/rbac/account/frontend-integration.md`
- Modify: `apps/api/docs/application/rbac/permission/README.md`
- Modify: `apps/api/docs/application/user/README.md`, `apps/api/docs/application/user/frontend-integration.md`
- Modify: `apps/api/docs/application/me/README.md` (lines 234 and 432 name `position`)
- Modify: `apps/api/docs/application/master/user/README.md` (lines 12, 34, 101, 103 name `Position`/`position_id`)
- Modify: `apps/api/docs/postman/erp-flamboyan.postman_collection.json`

**Interfaces:**
- Consumes: the final endpoints and contracts of Tasks 2–10.
- Produces: documentation only. Text follows `docs/conventions/writing-standard.md` (ASD-STE100). Terms: Divisi = `Division`, Posisi = `Position`, Jabatan = `Role`.

- [ ] **Step 1: Module overview**

In `rbac/README.md`, list four sub-features plus `permission`: `division/`, `position/`, `role/`, `account/`, `permission/`. Add these sections with the facts below (copy them, do not invent others):
- Model: Division tree (`parent_id`), Position master (`rank` 1..n, null for system, `is_cross_division`, `is_system`), Role = Division × Position (unique pair, holds `permissions`, name `"<Divisi> · <Posisi>"`, slug never changes), `Account.role_id`.
- Gates table: `READ_ANY` (any of `system:division:manage`, `system:position:manage`, `system:role:manage`, `system:account:assign`) for every read except `GET /accounts`; mutation keys per endpoint (spec §8 table).
- Locks: `DIVISION_TREE = 7301001`, `POSITION_ORDER = 7301002`, `RBAC_GRANT = 7301003` (`src/lib/rbac/locks.ts`), and which endpoints take each.
- Assignment and delegation rules (spec §8): actor keys and `is_system` come from the DB; the three assign paths; `src/lib/rbac/role-assignment.ts`.
- Error codes: `DIVISION_CYCLE`, `POSITION_ORDER_STALE`, `ROLE_DIVISION_HIDDEN`.
- Seeder: `SEED_TARGET_DB=<db> bun run db:seed:rbac` (create-only, no deployment data).
- Deploy note: access tokens issued before deploy keep old `perms` up to `ACCESS_TOKEN_TTL_SEC` (900 s); holders of `system:position:manage` get 403 on Role endpoints until the first refresh (spec §4.1).

In `rbac/frontend-integration.md`, update the path mirror table to the five sub-features and the index of per-scope FE docs.

- [ ] **Step 2: Division docs**

In `division/README.md`: add `parent_id` to the Request/Response schema sections; add `GET /tree` (response `ResponseDivisionTreeNodeSchema`, active Divisions only, Roles with `account_count`); replace the endpoint table with the seven endpoints of Task 7 and their gates; replace the error catalog with the Task 7 errors (404 parent, 409 `DIVISION_CYCLE`, 409 sibling name, 409 System move/delete, 409 hide with active sub-division or Account, 409 show under a hidden parent, 409 delete with sub-division or Role); add the `DIVISION_TREE` lock. In `division/frontend-integration.md`, document the tree endpoint and that the "Induk" picker must exclude the Division, its descendants and hidden Divisions (the API returns 409/404 otherwise).

- [ ] **Step 3: Position docs (replace)**

Rewrite `position/README.md` and `position/frontend-integration.md` for the Position master: the five endpoints of Task 8 with gates; `rank = max + 1` on create; `PUT /order` needs the exact set of non-system ids, else 409 `POSITION_ORDER_STALE` (FE: toast, then reload the list); delete re-ranks to 1..n; system Positions are hidden unless `include_system=true` and cannot be changed or deleted (403); `POSITION_ORDER` lock. Remove every mention of `division_id` and `permissions` on Position.

- [ ] **Step 4: Role and Account docs (new)**

Create `role/README.md` and `role/frontend-integration.md` using the section layout of `division/README.md` (`## 1. Scope & Fitur` … `## 11. Referensi silang`). Content: the five Role endpoints of Task 9 with gates and errors; slug rule; delegation rule for `PUT /:id/permissions` (403 message lists the keys); system Role → 422 ("Akses penuh (otomatis)"); responses hold no Account data; "Salin dari Jabatan…" uses `GET /roles/:id` (no extra endpoint).

Create `account/README.md` and `account/frontend-integration.md` with the same layout. Content: `GET /accounts` (gate `system:account:assign` only; fields `id, email, first_name, last_name, role{id,slug,name,is_system}`; filters `search`, `role_id`; pagination), `PATCH /accounts/:id/role` (body `{ role_id }`; protection rules 1–5; delegation; 409 `ROLE_DIVISION_HIDDEN`; refresh tokens revoked). State that `PATCH /accounts/:id/position` is removed.

- [ ] **Step 5: Permission, User, Me and Master User docs**

- `permission/README.md`: gate becomes `READ_ANY`; add `system:role:manage` ("Kelola jabatan & hak akses"); `system:position:manage` now reads "Kelola posisi & urutan rank".
- `user/README.md` and `user/frontend-integration.md`: `position_id` → `role_id`; `position` → `role: { id, slug, name, is_system }`; `GET /position-options` → `GET /role-options` (no Roles of hidden Divisions); `PATCH /:id/position` → `PATCH /:id/role`; `POST /users` and `PATCH /:id/role` apply the delegation rule (403) and the hidden-Division rule (409 `ROLE_DIVISION_HIDDEN`); system Roles stay rejected for every actor.
- `me/README.md`: replace the `position` shape (line 234) with `role: { slug, name, division: { name, slug }, position: { name, slug } }`; update line 432.
- `master/user/README.md`: the filter excludes Accounts whose Role has a system Position or the slug `developer`; replace `Position`/`position_id` in lines 12, 34, 101, 103 with `Role`/`role_id` and the Role relations.

- [ ] **Step 6: Postman**

In `apps/api/docs/postman/erp-flamboyan.postman_collection.json`:
- Add collection variable `role_id` (empty value) next to `position_id`.
- Folder `RBAC` → `Division`: add `GET {{base_url}}/api/app/rbac/divisions/tree`; add `"parent_id": null` to the POST body and `"parent_id": "{{division_id}}"` as a second PATCH example body.
- Folder `RBAC` → `Position`: replace the seven requests with: `GET /positions?include_system=false`, `POST /positions` (`{ "name": "Manager", "is_cross_division": false }`), `PATCH /positions/{{position_id}}` (`{ "name": "Manager", "is_cross_division": true }`), `PUT /positions/order` (`{ "ids": ["{{position_id}}"] }`), `DELETE /positions/{{position_id}}`.
- New folder `RBAC` → `Role` (after `Position`): `GET /roles?division_id={{division_id}}&page=1&take=20`, `GET /roles/{{role_id}}`, `POST /roles` (`{ "division_id": "{{division_id}}", "position_id": "{{position_id}}" }`), `PUT /roles/{{role_id}}/permissions` (`{ "permissions": ["supplier:read"] }`), `DELETE /roles/{{role_id}}`.
- Folder `RBAC` → `Account`: replace "Assign Position to Account" with `GET /accounts?search=&role_id={{role_id}}&page=1&take=20` and `PATCH /accounts/{{account_id}}/role` (`{ "role_id": "{{role_id}}" }`); set the folder description to "Operasi RBAC pada akun: daftar akun dan penetapan jabatan."
- Folder `User Management`: `PATCH /users/{{user_id}}/position` → `PATCH /users/{{user_id}}/role` with body `{ "role_id": "{{role_id}}" }`; add `GET {{base_url}}/api/app/users/role-options`; in `POST /users` body, `position_id` → `role_id`.

Copy the `Authorization` and `Content-Type` headers and the `url` object shape (`raw`, `host`, `path`, `variable`) from the existing "Assign Position to Account" request. All paths start with `{{base_url}}/api/app/rbac` or `{{base_url}}/api/app/users`.

Run: `cd apps/api && bun run postman:validate`
Expected: `✓ JSON valid`. Do not run the push mode.

Run: `grep -rn "accounts/:id/position\|position-options\|/:id/position" apps/api/docs/application apps/api/docs/postman`
Expected: no output, except a line in `account/README.md` and `user/README.md` that states the old path is removed.

- [ ] **Step 7: Commit**

```bash
git add apps/api/docs/application apps/api/docs/postman/erp-flamboyan.postman_collection.json
git commit -m "docs(api): document RBAC org structure endpoints

Refs #109"
```

### Task 12: BE security review (checkpoint)

**REQUIRED SKILL:** `backend-security-review`, `rbac-permissions`

**Files:**
- Create: `docs/superpowers/reviews/2026-10-16-rbac-org-structure-be-security-evidence.md`

- [ ] **Step 1: Run the skill over the BE diff**

Run: `git diff <contract SHA>..HEAD -- apps/api` and apply the `backend-security-review` checklist. Check at minimum, with path:line evidence for each:
1. Authorization table: every route in `rbac/{division,position,role,account,permission}/*.route.ts` and `user/user.route.ts` has its own `requirePerm`/`requireAnyPerm`/`READ_ANY`; matches spec §8.
2. `READ_ANY` responses (`/divisions*`, `/positions`, `/roles*`, `/permissions`) hold no Account e-mail or name; `/accounts` holds only `ResponseRbacAccountSchema` fields.
3. Delegation and protection: `assertRoleAssignable` and `assertPermissionsDelegable` read the actor from the DB; all three assign paths and `PUT /roles/:id/permissions` call them inside a transaction after `RBAC_GRANT`; `DELETE /roles/:id` takes `RBAC_GRANT`.
4. Concurrency: `DIVISION_TREE` on the four Division mutations; `POSITION_ORDER` on Position mutations; `FOR UPDATE` on the target Account and the target Role; lock taken as the first statement.
5. Raw SQL: tagged templates only (`takeLock`, `FOR UPDATE`, `unnest` in `writeRanks`); no `$queryRawUnsafe`; typed rows.
6. Token handling: refresh tokens revoked on every Role change; token claims built from `role.slug` and `role.position.is_system`.
7. Seeders: `seed-rbac.ts` behind `assertSeedTarget`; `seed-data/rbac.ts` holds no deployment data and never updates rows.
8. `scripts/rbac-migration-snapshot.ts`: read-only SQL, refuses a non-local host, snapshots hold e-mails and stay outside the repo.
9. Error messages do not leak data the actor cannot read (e.g. 403 lists only permission keys).

- [ ] **Step 2: Write the evidence file and commit**

List every finding with severity, path:line and a proposed fix. If there are no findings, write "No findings" and list the nine checks with evidence.

```bash
git add docs/superpowers/reviews/2026-10-16-rbac-org-structure-be-security-evidence.md
git commit -m "docs(review): RBAC org structure backend security evidence

Refs #109"
```

End the launch with `Outcome: checkpoint`. Do not fix findings in this launch.

### Task 13: BE final testing gate and code review

**REQUIRED SKILL:** `backend-testing`, `backend-code-review`

**Files:**
- Modify: only files named by accepted findings from Task 12 and by this task's review.

- [ ] **Step 1: Apply the accepted security fixes, if any**

Follow TDD for each behavioral fix: add the failing test first in `apps/api/src/test/rbac/`, `apps/api/src/test/lib/` or `apps/api/src/test/user/`, then the fix.

- [ ] **Step 2: Run the targeted suites**

Run: `cd apps/api && bun test --serial --timeout 60000 src/test/rbac src/test/lib src/test/user src/test/auth src/test/me src/test/master/user src/test/master/charge-category src/test/scripts`
Expected: exit 0.

Run: `cd apps/api && bun test --serial src/test/migration/rbac-org-structure.migration.test.ts`
Expected: exit 0 (2 tests). Do not run `bun run test:migration` on this slot: `purchase-index-plans.test.ts` and `purchase-database-contract.test.ts` accept only `flamboyan_test`.

- [ ] **Step 3: Run the full API suite and the gates**

State before the run: the full suite verifies that no other module depended on `position`/`division` fields; it is required once on stable code.

Run: `cd apps/api && bun run test`
Expected: exit 0.

Run: `cd apps/api && bun run gate`
Expected: exit 0 (conventions, arch, typecheck).

Run: `cd /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/feature-rbac-org-structure && bun run check:security`
Expected: exit 0.

Run: `cd apps/api && DATABASE_URL="$(grep '^DATABASE_URL=' .env.test | cut -d= -f2- | tr -d '"')" bunx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code`
Expected: exit 0 (no drift).

- [ ] **Step 4: Run `backend-code-review` on `git diff <contract SHA>..HEAD -- apps/api`**

Fix findings with severity high or medium, each with a test when the behaviour changes. Rerun only the affected test files and `bun run gate`. Record the review result in the final report.

- [ ] **Step 5: Commit**

```bash
git add apps/api
git commit -m "fix(api): address RBAC org structure backend review

Refs #109"
```

Skip the commit when there is no change. Release the test slot in the plan's Test slots table (process exited, no child process). End the launch with `Outcome: succeeded`.

---


## Phase 2 — Frontend track (FE executor, after the contract SHA, in parallel with the BE track)

FE track rules for every task below:

- Start from the contract SHA recorded after Task 2. Do not edit `packages/shared/**`.
- `apps/web` typecheck stays red until Tasks 14–20 land (Task 1 note). It also depends on `@erp/api` types (`apps/web/src/lib/api-client.ts` imports `@erp/api`), so the full `bun run gate` needs the BE track to compile. Tasks 14–19 verify with targeted `bunx vitest run <files>`. Task 20 is the first task that runs `bun run gate`.
- Browser checks need the API with the new endpoints on the same worktree (BE track Phase 2 done, migration applied to the local dev DB by the coordinator). If the API is not ready when a presentation task ends, record the browser step as `PENDING (API not ready)` in the report and run it in Task 22.
- Screenshots go to `docs/superpowers/reviews/evidence/rbac-org-structure/`. Use the `webapp-testing` skill (Playwright) or a manual browser; record the method.
- Run every command from `apps/web` unless the step says otherwise.

### Task 14: Dependencies, auth/me/user types and display helper

**REQUIRED SKILL:** `frontend-dev-flow`, `frontend-schema-dto`, `frontend-service`, `frontend-query-hooks`, `frontend-type-safety`, `frontend-testing`, `frontend-ui-design`

**Files:**
- Modify: `apps/web/package.json`, `bun.lock`
- Modify: `apps/web/src/features/auth/auth.schema.ts:16-28`
- Create: `apps/web/src/features/auth/auth-display.ts`
- Create: `apps/web/src/test/auth/auth-display.test.ts`
- Modify: `apps/web/src/components/layout/sidebar.tsx:80,105`, `apps/web/src/components/layout/topbar.tsx:87`
- Modify: `apps/web/src/features/me/components/index.tsx:59-62`
- Modify: `apps/web/src/features/user/user.service.ts`, `apps/web/src/features/user/use.user.ts`
- Delete: `apps/web/src/features/user/user.position.ts`
- Create: `apps/web/src/features/user/user.role.ts`
- Modify: `apps/web/src/features/user/components/index.tsx`, `apps/web/src/features/user/components/table/columns.tsx`, `apps/web/src/features/user/components/dialogs/create.tsx`
- Delete: `apps/web/src/features/user/components/dialogs/change-position.tsx`
- Create: `apps/web/src/features/user/components/dialogs/change-role.tsx`
- Modify: `apps/web/src/test/user/user.service.test.ts`, `apps/web/src/test/user/user.schema.test.ts`
- Create: `apps/web/src/test/user/user.role.test.ts`, `apps/web/src/test/user/use.user.test.tsx`

**Interfaces:**
- Consumes (Task 2): `ResponseRoleOptionSchema`, `ResponseRoleOptionDTO` from `@erp/shared/rbac/role/role-options.schema`; `RequestUserSchema.role_id`, `QueryUserSchema.role_id`, `ResponseUserSchema.role { id; slug; name; is_system }` from `@erp/shared/user/user.schema`; `ResponseMeProfileDTO.account.role { slug; name; division; position }` from `@erp/shared/me/me.schema`. Login/refresh/`/api/auth/me` `user` shape is unchanged (spec refinement 1).
- Produces:
  - `roleDisplayName(user: Partial<Pick<AuthUser, "role" | "position" | "division">> | null | undefined): string`
  - `ROLE_OPTIONS_QUERY_KEY = ["user.role-options"] as const`, `listRoleOptions(): Promise<ResponseRoleOptionDTO[]>`, `toRoleSelectOptions(items): { value: string; label: string }[]`, `roleOptionQueries.options()`, `useRoleOptions()`
  - `userService.changeRole(id: string, body: Pick<RequestUserDTO, "role_id">): Promise<ResponseUserDTO>`
  - `useActionUser(id).changeRole`; `useUserTableState()` returns `roleId`, `setRole`

- [ ] **Step 1: Add the drag-and-drop dependencies**

```bash
cd apps/web
bun add @dnd-kit/core @dnd-kit/sortable
git diff --stat package.json ../../bun.lock
```

Expected: `package.json` `dependencies` gains `@dnd-kit/core` (`^6.x`) and `@dnd-kit/sortable` (`^10.x`); `bun.lock` changes. Do not add `@dnd-kit/utilities` as a direct dependency; Task 17 builds the transform string itself. User approval for `@dnd-kit` is recorded in spec §11.

- [ ] **Step 2: Write the failing tests**

Create `apps/web/src/test/auth/auth-display.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { roleDisplayName } from "@/features/auth/auth-display";
import type { AuthUser } from "@/features/auth/auth.schema";

const base: AuthUser = {
    id: "account-1",
    email: "staff@example.test",
    status: "ACTIVE",
    role: "produksi-staff",
    permissions: [],
    profile: { first_name: "Staff", last_name: null, photo: null },
};

describe("roleDisplayName", () => {
    it("joins the Division and Position names with a middle dot", () => {
        expect(roleDisplayName({
            ...base,
            division: { name: "Produksi", slug: "produksi" },
            position: { name: "Staff", slug: "staff" },
        })).toBe("Produksi · Staff");
    });

    it("falls back to the Position name when a cached session has no division", () => {
        expect(roleDisplayName({ ...base, position: { name: "Staff", slug: "staff" } })).toBe("Staff");
    });

    it("falls back to the Role slug for a session cached before position and division shipped", () => {
        expect(roleDisplayName(base)).toBe("produksi-staff");
    });

    it("ignores blank names and tolerates a missing user", () => {
        expect(roleDisplayName({
            ...base,
            division: { name: " ", slug: "x" },
            position: { name: "", slug: "y" },
        })).toBe("produksi-staff");
        expect(roleDisplayName(null)).toBe("");
        expect(roleDisplayName(undefined)).toBe("");
    });

    it("does not throw on a malformed cached shape", () => {
        const stale = JSON.parse('{"role":"legacy","position":{"slug":"staff"},"division":null}') as Partial<AuthUser>;
        expect(roleDisplayName(stale)).toBe("legacy");
    });
});
```

Create `apps/web/src/test/user/user.role.test.ts`:

```ts
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/lib/api")>();
    return { ...actual, apiFetch: vi.fn() };
});

import { apiFetch } from "@/lib/api";
import { listRoleOptions, ROLE_OPTIONS_QUERY_KEY, roleOptionQueries, toRoleSelectOptions } from "@/features/user/user.role";

const apiFetchMock = vi.mocked(apiFetch);
afterEach(() => apiFetchMock.mockReset());

const ROLE_ID = "11111111-1111-4111-8111-111111111111";
const option = { id: ROLE_ID, slug: "produksi-staff", name: "Produksi · Staff", is_system: false };

describe("user Role options", () => {
    it("GETs /users/role-options and parses the options", async () => {
        apiFetchMock.mockResolvedValueOnce([option] as never);
        await expect(listRoleOptions()).resolves.toEqual([option]);
        expect(apiFetchMock).toHaveBeenCalledWith("/users/role-options");
    });

    it("rejects a response in the old Position shape", async () => {
        apiFetchMock.mockResolvedValueOnce([{ id: ROLE_ID, name: "Staff", slug: "staff" }] as never);
        await expect(listRoleOptions()).rejects.toThrow();
    });

    it("labels each option with the Role display name", () => {
        expect(toRoleSelectOptions([option])).toEqual([{ value: ROLE_ID, label: "Produksi · Staff" }]);
    });

    it("uses one stable query key", () => {
        expect(roleOptionQueries.options().queryKey).toEqual(["user.role-options"]);
        expect(ROLE_OPTIONS_QUERY_KEY).toEqual(["user.role-options"]);
    });
});
```

Create `apps/web/src/test/user/use.user.test.tsx`. This task expects only the user keys. Task 15 extends the same test and hook so that `create` and `changeRole` also invalidate the RBAC roots; `RBAC_KEYS` does not exist before Task 15.

```tsx
// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

vi.mock("@/features/user/user.service", () => ({
    list: vi.fn(),
    detail: vi.fn(),
    create: vi.fn(),
    updateProfile: vi.fn(),
    changeRole: vi.fn(),
    changeStatus: vi.fn(),
    resetPassword: vi.fn(),
    hardDelete: vi.fn(),
}));

import * as userService from "@/features/user/user.service";
import { useActionUser } from "@/features/user/use.user";
import type { ResponseUserDTO } from "@/features/user/user.schema";

const ROLE_ID = "22222222-2222-4222-8222-222222222222";
const user: ResponseUserDTO = {
    id: "11111111-1111-4111-8111-111111111111",
    email: "staff@example.test",
    status: "ACTIVE",
    is_restricted: false,
    role: { id: ROLE_ID, slug: "produksi-staff", name: "Produksi · Staff", is_system: false },
    profile: { first_name: "Staff", last_name: null, photo: null, phone: null, whatsapp: null },
    created_at: new Date("2026-10-16T00:00:00.000Z"),
    updated_at: new Date("2026-10-16T00:00:00.000Z"),
};

afterEach(() => { cleanup(); vi.resetAllMocks(); });

it("changeRole PATCHes through the service and refreshes the user list and detail", async () => {
    vi.mocked(userService.changeRole).mockResolvedValue(user);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const invalidate = vi.spyOn(client, "invalidateQueries");
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;

    const { result } = renderHook(() => useActionUser("u1"), { wrapper });
    await act(async () => { await result.current.changeRole.mutateAsync({ role_id: ROLE_ID }); });

    expect(userService.changeRole).toHaveBeenCalledWith("u1", { role_id: ROLE_ID });
    expect(invalidate.mock.calls.map(([filters]) => filters?.queryKey)).toEqual([["user.list"], ["user.detail", "u1"]]);
});
```

In `apps/web/src/test/user/user.service.test.ts`:
- In `VALID_USER`, replace the `position: {...}` line with `role: { id: "00000000-0000-4000-8000-000000000002", name: "Produksi · Staff", slug: "produksi-staff", is_system: false },`.
- In the `userService.list` expectation, replace `position_id: undefined,` with `role_id: undefined,`.
- In the `userService.create` body, replace `position_id: "p1",` with `role_id: "p1",`.
- Replace the whole `describe("userService.changePosition", ...)` block with:

```ts
describe("userService.changeRole", () => {
    it("PATCHes /users/:id/role", async () => {
        apiFetchMock.mockResolvedValueOnce(VALID_USER as never);
        await userService.changeRole("u1", { role_id: "r2" });
        expect(apiFetchMock).toHaveBeenCalledWith("/users/u1/role", {
            method: "PATCH",
            json: { role_id: "r2" },
        });
    });
});
```

In `apps/web/src/test/user/user.schema.test.ts`: replace both `position_id: "11111111-1111-4111-8111-111111111111",` lines with `role_id: "11111111-1111-4111-8111-111111111111",`, and replace the `position: {...}` line in the `ResponseUserSchema` fixture with `role: { id: "33333333-3333-4333-8333-333333333333", name: "System · Developer", slug: "developer", is_system: true },`.

- [ ] **Step 3: Run the tests to verify they fail**

Run: `bunx vitest run src/test/auth/auth-display.test.ts src/test/user`
Expected: FAIL — `@/features/auth/auth-display` and `@/features/user/user.role` not found; `userService.changeRole` is not a function; `useActionUser(...).changeRole` undefined.

- [ ] **Step 4: Write the display helper and update `AuthUser` comments**

Create `apps/web/src/features/auth/auth-display.ts`:

```ts
import type { AuthUser } from "./auth.schema";

type RoleDisplaySource = Partial<Pick<AuthUser, "role" | "position" | "division">>;

const clean = (value: unknown): string => (typeof value === "string" ? value.trim() : "");

/**
 * Display name of the account's Role: "<Division> · <Position>".
 * Login, refresh and /api/auth/me keep `role` (slug), `position` and `division`.
 * A session cached before deploy can lack `position` or `division`. The helper
 * then falls back to the Position name, then to the Role slug, and never throws.
 */
export function roleDisplayName(user: RoleDisplaySource | null | undefined): string {
    if (!user) return "";
    const division = clean(user.division?.name);
    const position = clean(user.position?.name);
    if (division && position) return `${division} · ${position}`;
    return position || clean(user.role);
}
```

In `apps/web/src/features/auth/auth.schema.ts`, replace the `AuthUser` interface (lines 16–28) with the same fields and new comments:

```ts
export interface AuthUser {
  id: string;
  email: string;
  status: "PENDING" | "ACTIVE" | "SUSPENDED";
  /** Slug of the account's Role (Jabatan = Division × Position). Same value as the token claim `role`. */
  role: string;
  /** Position master (level) of the Role. Optional: sessions cached before this field shipped omit it. */
  position?: { name: string; slug: string };
  /** Division of the Role. Optional for the same reason. */
  division?: { name: string; slug: string };
  permissions: string[]; // Permission.key[]
  /** `is_system` of the Role's Position — mirrors the BE requirePerm bypass. Optional: older sessions omit it. */
  is_system?: boolean;
  profile: AuthProfile;
}
```

In `apps/web/src/components/layout/sidebar.tsx`: add `import { roleDisplayName } from "@/features/auth/auth-display";` after the `use.auth` import, and replace both `{user?.role}` expressions (lines 80 and 105) with `{roleDisplayName(user)}`.

In `apps/web/src/components/layout/topbar.tsx`: add the same import after the `use.auth` import, and replace `{user?.role}` (line 87) with `{roleDisplayName(user)}`.

- [ ] **Step 5: Update the me page**

In `apps/web/src/features/me/components/index.tsx`, replace lines 58–62:

```tsx
                    <span className="font-semibold text-foreground">
                        {me.account.position.name}
                    </span>
                    <span>({me.account.position.division.name})</span>
```

with:

```tsx
                    <span className="font-semibold text-foreground">
                        {me.account.role.name}
                    </span>
```

`role.name` already holds "<Division> · <Position>" (Task 2).

- [ ] **Step 6: Write the user Role options module and service changes**

Delete `apps/web/src/features/user/user.position.ts`. Create `apps/web/src/features/user/user.role.ts`:

```ts
import { queryOptions, useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";
import { ResponseRoleOptionSchema, type ResponseRoleOptionDTO } from "@erp/shared/rbac/role/role-options.schema";

export const ROLE_OPTIONS_QUERY_KEY = ["user.role-options"] as const;

export const listRoleOptions = async (): Promise<ResponseRoleOptionDTO[]> => {
    const response: unknown = await apiFetch("/users/role-options");
    return ResponseRoleOptionSchema.array().parse(response);
};

export const toRoleSelectOptions = (items: readonly ResponseRoleOptionDTO[]): { value: string; label: string }[] =>
    items.map((role) => ({ value: role.id, label: role.name }));

export const roleOptionQueries = {
    options: () =>
        queryOptions({
            queryKey: ROLE_OPTIONS_QUERY_KEY,
            queryFn: listRoleOptions,
            staleTime: 5 * 60 * 1000,
        }),
};

/** Role dropdown options `{ value, label }` for `SelectForm` / `SelectFilter`. */
export function useRoleOptions() {
    const { data, isLoading } = useQuery(roleOptionQueries.options());
    return { options: toRoleSelectOptions(data ?? []), isLoading };
}
```

In `apps/web/src/features/user/user.service.ts`:
- In `list`, replace `position_id: params.position_id,` with `role_id: params.role_id,`.
- Replace the `changePosition` export with:

```ts
export const changeRole = (
    id: string,
    body: Pick<RequestUserDTO, "role_id">,
): Promise<ResponseUserDTO> =>
    apiFetch<unknown>(`${BASE}/${id}/role`, { method: "PATCH", json: body }).then((value) => ResponseUserSchema.parse(value));
```

In `apps/web/src/features/user/use.user.ts`:
- Change the comment `// 6.3 ACTION — changePosition, changeStatus, resetPassword, hardDelete` to `// 6.3 ACTION — changeRole, changeStatus, resetPassword, hardDelete`.
- Replace the `changePosition` mutation with:

```ts
    const changeRole = useMutation<
        ResponseUserDTO,
        ApiClientError,
        Pick<RequestUserDTO, "role_id">
    >({
        mutationFn: (body) => userService.changeRole(id, body),
        onSuccess: () => {
            setNotif({ title: "Ganti Jabatan", message: "Jabatan berhasil diubah" });
            invalidate();
        },
        onError: (err) => setErr({ message: err.message }),
    });
```

- Change the return to `return { changeRole, changeStatus, resetPassword, hardDelete };`.
- In `useUserTableState`: replace `position_id: search.position_id,` with `role_id: search.role_id,`; replace `positionId: search.position_id,` with `roleId: search.role_id,`; replace `setPosition: (pid?: string) => patch({ position_id: pid, page: 1 }),` with `setRole: (rid?: string) => patch({ role_id: rid, page: 1 }),`.

- [ ] **Step 7: Update the user components**

Delete `apps/web/src/features/user/components/dialogs/change-position.tsx`. Create `apps/web/src/features/user/components/dialogs/change-role.tsx`:

```tsx
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { UserCog } from "lucide-react";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { handleApiFormError } from "@/lib/utils/error";
import { Form } from "@/components/ui/form/main";
import { SelectForm } from "@/components/ui/form/select";
import { useActionUser } from "../../use.user";
import { useRoleOptions } from "../../user.role";
import { RequestUserSchema, type ResponseUserDTO } from "../../user.schema";

const ChangeRoleSchema = RequestUserSchema.pick({ role_id: true });
type Props = { user: ResponseUserDTO; open: boolean; onClose: () => void };

export function ChangeRoleDialog({ user, open, onClose }: Props) {
    const { options, isLoading } = useRoleOptions();
    const { changeRole } = useActionUser(user.id);

    const form = useForm<z.input<typeof ChangeRoleSchema>>({
        resolver: zodResolver(ChangeRoleSchema),
        defaultValues: { role_id: user.role.id },
    });

    const onSubmit = (data: z.input<typeof ChangeRoleSchema>) => {
        changeRole.mutate(data, { onSuccess: onClose, onError: (error) => handleApiFormError(error, form.setError) });
    };

    return (
        <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="max-w-md">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2">
                        <UserCog className="size-5 text-primary" /> Ganti Jabatan
                    </DialogTitle>
                    <DialogDescription>
                        Ubah jabatan untuk <strong>{user.email}</strong>. Sesi aktif user akan
                        dicabut otomatis setelah perubahan.
                    </DialogDescription>
                </DialogHeader>
                <Form
                    methods={form}
                    onSubmit={form.handleSubmit(onSubmit)}
                    className="flex flex-col gap-3"
                >
                    <SelectForm
                        control={form.control}
                        error={form.formState.errors.role_id}
                        name="role_id"
                        label="Jabatan"
                        placeholder="Pilih jabatan"
                        options={options}
                        isLoading={isLoading}
                        canSearching
                        required
                    />
                    <DialogFooter>
                        <Button type="button" variant="ghost" onClick={onClose}>
                            Batal
                        </Button>
                        <Button type="submit" disabled={changeRole.isPending}>
                            Simpan
                        </Button>
                    </DialogFooter>
                </Form>
            </DialogContent>
        </Dialog>
    );
}
```

In `apps/web/src/features/user/components/dialogs/create.tsx`:
- Replace `import { usePositionOptions } from "../../user.position";` with `import { useRoleOptions } from "../../user.role";` and `usePositionOptions()` with `useRoleOptions()`.
- Replace `position_id: "",` with `role_id: "",`.
- In the `SelectForm`, replace `error={form.formState.errors.position_id}` / `name="position_id"` / `label="Posisi"` / `placeholder="Pilih posisi"` with `error={form.formState.errors.role_id}` / `name="role_id"` / `label="Jabatan"` / `placeholder="Pilih jabatan"`.
- In the description, replace "sesuai posisi yang" with "sesuai jabatan yang".

In `apps/web/src/features/user/components/table/columns.tsx`:
- In `UserRowAction`, replace `| "position"` with `| "role"`.
- Replace the `position` column with:

```tsx
    {
        id: "role",
        accessorKey: "role.name",
        header: "JABATAN",
        cell: ({ row }) => (
            <Badge variant="outline" className="text-[10px]">
                {row.original.role.name}
            </Badge>
        ),
    },
```

- Replace `onClick={() => onAction(user, "position")}>` and its label `Ganti Posisi` with `onClick={() => onAction(user, "role")}>` and `Ganti Jabatan`.

In `apps/web/src/features/user/components/index.tsx`:
- Replace `import { usePositionOptions } from "../user.position";` with `import { useRoleOptions } from "../user.role";`.
- Replace `import { ChangePositionDialog } from "./dialogs/change-position";` with `import { ChangeRoleDialog } from "./dialogs/change-role";`.
- Replace `const { options: positionOptions, isLoading: positionsLoading } = usePositionOptions();` with `const { options: roleOptions, isLoading: rolesLoading } = useRoleOptions();`.
- Replace `Boolean(table.positionId)` with `Boolean(table.roleId)` and `table.setPosition(undefined);` with `table.setRole(undefined);`.
- In the second `SelectFilter`: `value={table.roleId ?? null}`, `onChange={(v) => table.setRole(String(v))}`, `onReset={() => table.setRole(undefined)}`, `options={roleOptions}`, `isLoading={rolesLoading}`, `placeholder="Semua Jabatan"`.
- Replace the description text "Kelola akun, posisi, status, dan password user ERP." with "Kelola akun, jabatan, status, dan password user ERP.".
- Replace the `active?.action === "position"` block with:

```tsx
            {active?.action === "role" ? (
                <ChangeRoleDialog user={active.user} open onClose={closeAction} />
            ) : null}
```

- [ ] **Step 8: Run the tests to verify they pass**

Run: `bunx vitest run src/test/auth src/test/user`
Expected: PASS, all files. Then run `grep -rn "user.position\|changePosition\|position_id\|usePositionOptions" src/features/user src/test/user` — expected: no output.

- [ ] **Step 9: Commit**

```bash
git add apps/web/package.json bun.lock apps/web/src/features/auth apps/web/src/components/layout/sidebar.tsx apps/web/src/components/layout/topbar.tsx apps/web/src/features/me/components/index.tsx apps/web/src/features/user apps/web/src/test/auth/auth-display.test.ts apps/web/src/test/user
git commit -m "feat(web): move user and me views from Position to Role

Refs #109"
```

### Task 15: RBAC services, queries, hooks

**REQUIRED SKILL:** `frontend-dev-flow`, `frontend-schema-dto`, `frontend-service`, `frontend-query-hooks`, `frontend-type-safety`, `frontend-testing`, `rbac-permissions`

**Files:**
- Create: `apps/web/src/features/rbac/rbac-keys.ts`, `apps/web/src/features/rbac/rbac-response.ts`, `apps/web/src/features/rbac/rbac-error.ts`
- Modify (rewrite): `apps/web/src/features/rbac/division/division.service.ts`, `division.queries.ts`, `use.division.ts`
- Modify (rewrite): `apps/web/src/features/rbac/position/position.service.ts`, `position.queries.ts`, `use.position.ts`
- Create: `apps/web/src/features/rbac/role/role.service.ts`, `role.queries.ts`, `use.role.ts`
- Create: `apps/web/src/features/rbac/account/account.service.ts`, `account.queries.ts`, `use.account.ts`
- Modify: `apps/web/src/features/rbac/permission/permission.service.ts:6`
- Move + Modify: `apps/web/src/features/rbac/position/permission-selection.ts` → `apps/web/src/features/rbac/role/permission-selection.ts`
- Move + Modify: `apps/web/src/features/rbac/position/use.permission-editor.ts` → `apps/web/src/features/rbac/role/use.permission-editor.ts`
- Move: `apps/web/src/features/rbac/position/components/{permissions-dialog,permission-scope-panel,permission-navigation,permission-change-summary}.tsx` → `apps/web/src/features/rbac/role/components/`
- Modify: `apps/web/src/features/rbac/role/components/permissions-dialog.tsx` (Role adaptation)
- Delete: `apps/web/src/features/rbac/position/components/index.tsx`, `apps/web/src/features/rbac/position/components/position-form.tsx`
- Modify: `apps/web/src/features/rbac/components/index.tsx` (drop the old Position tab)
- Modify (rewrite): `apps/web/src/test/rbac/division.service.test.ts`, `position.service.test.ts`, `use.permission-editor.test.tsx`, `permissions-dialog.test.tsx`
- Modify (import path): `apps/web/src/test/rbac/permission-scope-panel.test.tsx`, `permission-selection.test.ts`
- Create: `apps/web/src/test/rbac/role.service.test.ts`, `account.service.test.ts`, `rbac.queries.test.ts`, `rbac-error.test.ts`, `use.rbac.test.tsx`
- Delete: `apps/web/src/test/rbac/position-form.test.tsx`, `position-panel.test.tsx`, `rbac.schema.test.ts`
- Modify: `apps/web/src/features/user/use.user.ts` (`create` and `changeRole` also invalidate RBAC roots), `apps/web/src/test/user/use.user.test.tsx`

Why the user-module invalidation is in this task, not Task 14: it needs `RBAC_KEYS` and `invalidateKeys` from `rbac-keys.ts`, which this task creates. A new account or a Role change moves account counts in the chart and the RBAC account lists.

Why the permission editor and its dialog move in this task: the editor hook reads `positionQueries.detail` and `useFormPosition().updatePermissions`. Both disappear with the new Position contract. The hook and its four dialog files move to `role/` now, with the minimum Role adaptation, so nothing imports a removed module. Task 19 adds the copy picker and the sheet wiring.

Why these tests are deleted: `position-form.test.tsx` and `position-panel.test.tsx` test components that this task deletes (the Position × Division form and table are replaced by the rank tab and the chart). `rbac.schema.test.ts` asserts the old shared Position shape (`permissions` default, nested `division`); the shared contract tests in Task 2 own schema tests (testing policy: no FE duplicates).

**Interfaces:**
- Consumes (Task 2, exact names): from `@erp/shared/rbac/division/division.schema` — `RequestDivisionDTO`, `ResponseDivisionSchema`, `ResponseDivisionDTO`, `QueryDivisionDTO`, `ResponseDivisionListSchema`, `ResponseDivisionListDTO`, `ResponseDivisionTreeNodeSchema`, `ResponseDivisionTreeNodeDTO`; from `@erp/shared/rbac/position/position.schema` — `RequestPositionDTO`, `RequestPositionOrderDTO`, `ResponsePositionSchema`, `ResponsePositionDTO`, `QueryPositionDTO`; from `@erp/shared/rbac/role/role.schema` — `RequestRoleDTO`, `RequestRolePermissionDTO`, `ResponseRoleSchema`, `ResponseRoleDTO`, `ResponseRoleListSchema`, `ResponseRoleListDTO`, `QueryRoleDTO`; from `@erp/shared/rbac/account/account.schema` — `QueryRbacAccountDTO`, `RequestRbacAccountRoleDTO`, `ResponseRbacAccountListSchema`, `ResponseRbacAccountListDTO`. `ROLE_OPTIONS_QUERY_KEY` (Task 14).
- Endpoints (all under `/api/app/rbac`, spec §8): `GET /divisions`, `GET /divisions/tree`, `POST /divisions`, `PATCH /divisions/:id`, `PATCH /divisions/:id/visibility?action=`, `DELETE /divisions/:id/hard`, `GET /positions`, `POST /positions`, `PATCH /positions/:id`, `PUT /positions/order`, `DELETE /positions/:id`, `GET /roles`, `GET /roles/:id`, `POST /roles`, `PUT /roles/:id/permissions`, `DELETE /roles/:id`, `GET /permissions`, `GET /accounts`, `PATCH /accounts/:id/role`.
- Produces:
  - `RBAC_KEYS = { division: ["rbac.division"], position: ["rbac.position"], role: ["rbac.role"], account: ["rbac.account"] }`, `USER_ROLE_OPTIONS_KEY`, `USER_LIST_KEY`, `invalidateKeys(qc, keys)`
  - `parseRbacResponse<T>(schema: ZodType<T>, value: unknown): T`
  - `POSITION_ORDER_STALE`, `apiErrorCode(error: unknown): string | undefined`
  - `divisionService.{list, tree, create, update, changeVisibility, hardDelete}`, `divisionQueries.{list, tree}`, `useDivisionTree()`, `useDivisions(params)` (kept until Task 18), `useFormDivision() → { create, update }`, `useActionDivision() → { hide, hardDelete }`
  - `positionService.{list, create, update, saveOrder, remove}`, `positionQueries.list(params)`, `usePositions(params)`, `useFormPosition() → { create, update }`, `useActionPositionOrder() → { saveOrder }`, `useActionPosition() → { remove }`
  - `roleService.{list, detail, create, updatePermissions, remove}`, `roleQueries.{list, detail}`, `useRole(id)`, `useRoles(params, enabled)`, `useFormRole() → { create, updatePermissions }`, `useActionRole() → { remove }`
  - `accountService.{list, assignRole}`, `rbacAccountQueries.list(accountScope, params)`, `useRbacAccounts(params, enabled)`, `useActionRbacAccount() → { assignRole }`
  - `usePermissionEditor({ open, role, onSaved })` in `role/use.permission-editor.ts`; `togglePermissionScope`, `permissionDiff` in `role/permission-selection.ts`
  - `PermissionsDialog({ open, onOpenChange, role })` in `role/components/permissions-dialog.tsx`

Invalidation lists (one source of truth for review):

| Mutation | Invalidated roots |
|---|---|
| Division create, update, hide, hardDelete | `rbac.division`, `rbac.role`, `rbac.account`, `user.role-options` |
| Position create, remove | `rbac.position` |
| Position update | `rbac.position`, `rbac.division`, `rbac.role`, `rbac.account`, `user.role-options` |
| Position order (success) | `rbac.position`, `rbac.division`, `rbac.role` |
| Position order (409 `POSITION_ORDER_STALE`) | `rbac.position` + toast |
| Role create, remove | `rbac.role`, `rbac.division`, `rbac.position`, `user.role-options` |
| Role updatePermissions | `rbac.role` |
| Account assignRole | `rbac.account`, `rbac.division`, `rbac.role`, `user.list` |
| User create (`useFormUser().create`) | `user.list`, `rbac.division`, `rbac.role`, `rbac.account` |
| User changeRole (`useActionUser(id).changeRole`) | `user.list`, `user.detail/<id>`, `rbac.division`, `rbac.role`, `rbac.account` |
| User updateProfile, changeStatus, resetPassword, hardDelete | unchanged (user keys only) |

- [ ] **Step 1: Move the permission editor files**

```bash
cd apps/web/src/features/rbac
mkdir -p role/components account
git mv position/permission-selection.ts role/permission-selection.ts
git mv position/use.permission-editor.ts role/use.permission-editor.ts
git mv position/components/permissions-dialog.tsx role/components/permissions-dialog.tsx
git mv position/components/permission-scope-panel.tsx role/components/permission-scope-panel.tsx
git mv position/components/permission-navigation.tsx role/components/permission-navigation.tsx
git mv position/components/permission-change-summary.tsx role/components/permission-change-summary.tsx
git rm position/components/index.tsx position/components/position-form.tsx
cd ../../test/rbac
git rm position-form.test.tsx position-panel.test.tsx rbac.schema.test.ts
```

The relative imports inside `permission-scope-panel.tsx` and `permission-navigation.tsx` (`../../permission/permission-scopes`) stay valid after the move.

Replace the native `<details>` in the moved `role/components/permission-change-summary.tsx` (DS-N02, `docs/DESIGN.md`; plan review r1 F2). Add the import and swap the block:

```tsx
import { ChevronDown } from "lucide-react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
```

```tsx
                <Collapsible className="min-w-0 flex-1 text-warning">
                    <CollapsibleTrigger asChild>
                        <Button type="button" variant="ghost" size="sm" className="group h-auto gap-1 px-0 py-0 text-xs font-medium text-warning hover:bg-transparent hover:text-warning">
                            Izin Purchase belum lengkap
                            <ChevronDown className="size-3.5 transition-transform group-data-[state=open]:rotate-180" />
                        </Button>
                    </CollapsibleTrigger>
                    <CollapsibleContent>
                        <p className="mt-1 text-[11px]">Hak pembuatan draft belum lengkap untuk: {warnings.join("; ")}.</p>
                    </CollapsibleContent>
                </Collapsible>
```

Verify: `grep -n "<details\|<summary" apps/web/src/features/rbac/role/components/permission-change-summary.tsx` returns nothing. Browser check (Task 22): the warning row opens and closes with mouse and keyboard (Enter/Space on the trigger).

- [ ] **Step 2: Write the failing tests**

In `apps/web/src/test/rbac/permission-scope-panel.test.tsx`, replace `@/features/rbac/position/components/permission-scope-panel` with `@/features/rbac/role/components/permission-scope-panel`. In `apps/web/src/test/rbac/permission-selection.test.ts`, replace `@/features/rbac/position/permission-selection` with `@/features/rbac/role/permission-selection`.

Replace `apps/web/src/test/rbac/division.service.test.ts`:

```ts
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/lib/api")>();
    return { ...actual, apiFetch: vi.fn() };
});

import { apiFetch, ApiClientError } from "@/lib/api";
import * as divisionService from "@/features/rbac/division/division.service";

const apiFetchMock = vi.mocked(apiFetch);
afterEach(() => apiFetchMock.mockReset());

const BASE = "/rbac/divisions";
const ID = "11111111-1111-4111-8111-111111111111";
const PARENT = "22222222-2222-4222-8222-222222222222";
const ISO = "2026-10-16T00:00:00.000Z";
const division = { id: ID, name: "Mixing", slug: "mixing", parent_id: PARENT, created_at: ISO, updated_at: ISO, deleted_at: null };

describe("divisionService", () => {
    it("list GETs /rbac/divisions with page, take, search and parent_id", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [division], total: 1, page: 1, take: 20 } as never);
        const result = await divisionService.list({ page: 1, take: 20, search: "mix", parent_id: PARENT });
        expect(apiFetchMock).toHaveBeenCalledWith(BASE, {
            searchParams: { page: 1, take: 20, search: "mix", parent_id: PARENT },
        });
        expect(result.items[0]?.created_at).toBeInstanceOf(Date);
    });

    it("tree GETs /rbac/divisions/tree and parses nested nodes", async () => {
        apiFetchMock.mockResolvedValueOnce([
            {
                id: PARENT, name: "Produksi", slug: "produksi", parent_id: null, roles: [],
                children: [{ id: ID, name: "Mixing", slug: "mixing", parent_id: PARENT, roles: [], children: [] }],
            },
        ] as never);
        const tree = await divisionService.tree();
        expect(apiFetchMock).toHaveBeenCalledWith(`${BASE}/tree`);
        expect(tree[0]?.children[0]?.name).toBe("Mixing");
    });

    it("create POSTs name and parent_id", async () => {
        apiFetchMock.mockResolvedValueOnce(division as never);
        await divisionService.create({ name: "Mixing", parent_id: PARENT });
        expect(apiFetchMock).toHaveBeenCalledWith(BASE, { method: "POST", json: { name: "Mixing", parent_id: PARENT } });
    });

    it("update PATCHes only the changed fields, including a null parent", async () => {
        apiFetchMock.mockResolvedValueOnce({ ...division, parent_id: null } as never);
        const updated = await divisionService.update(ID, { parent_id: null });
        expect(apiFetchMock).toHaveBeenCalledWith(`${BASE}/${ID}`, { method: "PATCH", json: { parent_id: null } });
        expect(updated.parent_id).toBeNull();
    });

    it("changeVisibility PATCHes /:id/visibility and hardDelete DELETEs /:id/hard", async () => {
        apiFetchMock.mockResolvedValue({ message: "ok" } as never);
        await divisionService.changeVisibility(ID, "hide");
        expect(apiFetchMock).toHaveBeenCalledWith(`${BASE}/${ID}/visibility`, { method: "PATCH", searchParams: { action: "hide" } });
        await divisionService.hardDelete(ID);
        expect(apiFetchMock).toHaveBeenCalledWith(`${BASE}/${ID}/hard`, { method: "DELETE" });
    });

    it("rejects an invalid tree body with ApiClientError 502", async () => {
        apiFetchMock.mockResolvedValueOnce([{ id: 1 }] as never);
        const error = await divisionService.tree().catch((caught: unknown) => caught);
        expect(error).toBeInstanceOf(ApiClientError);
        expect(error).toMatchObject({ status: 502 });
    });
});
```

Replace `apps/web/src/test/rbac/position.service.test.ts`:

```ts
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/lib/api")>();
    return { ...actual, apiFetch: vi.fn() };
});

import { apiFetch } from "@/lib/api";
import * as positionService from "@/features/rbac/position/position.service";

const apiFetchMock = vi.mocked(apiFetch);
afterEach(() => apiFetchMock.mockReset());

const BASE = "/rbac/positions";
const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const ISO = "2026-10-16T00:00:00.000Z";
const position = {
    id: A, name: "Manager", slug: "manager", rank: 1, is_cross_division: false, is_system: false,
    role_count: 2, created_at: ISO, updated_at: ISO,
};

describe("positionService", () => {
    it("list GETs /rbac/positions with include_system and search, and parses dates", async () => {
        apiFetchMock.mockResolvedValueOnce([position] as never);
        const items = await positionService.list({ include_system: true, search: "man" });
        expect(apiFetchMock).toHaveBeenCalledWith(BASE, { searchParams: { include_system: true, search: "man" } });
        expect(items[0]?.created_at).toBeInstanceOf(Date);
        expect(items[0]?.role_count).toBe(2);
    });

    it("create POSTs name and is_cross_division", async () => {
        apiFetchMock.mockResolvedValueOnce(position as never);
        await positionService.create({ name: "Manager", is_cross_division: true });
        expect(apiFetchMock).toHaveBeenCalledWith(BASE, { method: "POST", json: { name: "Manager", is_cross_division: true } });
    });

    it("update PATCHes /:id with the changed fields", async () => {
        apiFetchMock.mockResolvedValueOnce({ ...position, is_cross_division: true } as never);
        await positionService.update(A, { is_cross_division: true });
        expect(apiFetchMock).toHaveBeenCalledWith(`${BASE}/${A}`, { method: "PATCH", json: { is_cross_division: true } });
    });

    it("saveOrder PUTs /order with the full id list", async () => {
        apiFetchMock.mockResolvedValueOnce(null as never);
        await positionService.saveOrder({ ids: [B, A] });
        expect(apiFetchMock).toHaveBeenCalledWith(`${BASE}/order`, { method: "PUT", json: { ids: [B, A] } });
    });

    it("remove DELETEs /:id", async () => {
        apiFetchMock.mockResolvedValueOnce({ message: "ok" } as never);
        await positionService.remove(A);
        expect(apiFetchMock).toHaveBeenCalledWith(`${BASE}/${A}`, { method: "DELETE" });
    });

    it("rejects a list item without role_count with 502", async () => {
        apiFetchMock.mockResolvedValueOnce([{ ...position, role_count: undefined }] as never);
        await expect(positionService.list()).rejects.toMatchObject({ status: 502 });
    });
});
```

Create `apps/web/src/test/rbac/role.service.test.ts`:

```ts
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/lib/api")>();
    return { ...actual, apiFetch: vi.fn() };
});

import { apiFetch } from "@/lib/api";
import * as roleService from "@/features/rbac/role/role.service";

const apiFetchMock = vi.mocked(apiFetch);
afterEach(() => apiFetchMock.mockReset());

const BASE = "/rbac/roles";
const ROLE = "11111111-1111-4111-8111-111111111111";
const DIV = "22222222-2222-4222-8222-222222222222";
const POS = "33333333-3333-4333-8333-333333333333";
const ISO = "2026-10-16T00:00:00.000Z";
const role = {
    id: ROLE, slug: "produksi-staff", name: "Produksi · Staff",
    division: { id: DIV, name: "Produksi", slug: "produksi" },
    position: { id: POS, name: "Staff", slug: "staff", rank: 4, is_system: false, is_cross_division: false },
    permissions: ["inventory:fg:read"], account_count: 3, created_at: ISO, updated_at: ISO,
};

describe("roleService", () => {
    it("list GETs /rbac/roles with every filter", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [role], total: 1, page: 1, take: 20 } as never);
        const result = await roleService.list({ division_id: DIV, position_id: POS, search: "staff", page: 1, take: 20 });
        expect(apiFetchMock).toHaveBeenCalledWith(BASE, {
            searchParams: { division_id: DIV, position_id: POS, search: "staff", page: 1, take: 20 },
        });
        expect(result.items[0]?.permissions).toEqual(["inventory:fg:read"]);
    });

    it("detail GETs /rbac/roles/:id and parses dates", async () => {
        apiFetchMock.mockResolvedValueOnce(role as never);
        const detail = await roleService.detail(ROLE);
        expect(apiFetchMock).toHaveBeenCalledWith(`${BASE}/${ROLE}`);
        expect(detail.created_at).toBeInstanceOf(Date);
    });

    it("create POSTs division_id and position_id", async () => {
        apiFetchMock.mockResolvedValueOnce(role as never);
        await roleService.create({ division_id: DIV, position_id: POS });
        expect(apiFetchMock).toHaveBeenCalledWith(BASE, { method: "POST", json: { division_id: DIV, position_id: POS } });
    });

    it("updatePermissions PUTs /:id/permissions with the full key list", async () => {
        apiFetchMock.mockResolvedValueOnce(role as never);
        await roleService.updatePermissions(ROLE, { permissions: ["inventory:fg:read", "inventory:rm:read"] });
        expect(apiFetchMock).toHaveBeenCalledWith(`${BASE}/${ROLE}/permissions`, {
            method: "PUT",
            json: { permissions: ["inventory:fg:read", "inventory:rm:read"] },
        });
    });

    it("remove DELETEs /:id", async () => {
        apiFetchMock.mockResolvedValueOnce({ message: "ok" } as never);
        await roleService.remove(ROLE);
        expect(apiFetchMock).toHaveBeenCalledWith(`${BASE}/${ROLE}`, { method: "DELETE" });
    });

    it("rejects an invalid detail body with 502", async () => {
        apiFetchMock.mockResolvedValueOnce({ id: ROLE } as never);
        await expect(roleService.detail(ROLE)).rejects.toMatchObject({ status: 502 });
    });
});
```

Create `apps/web/src/test/rbac/account.service.test.ts`:

```ts
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/lib/api")>();
    return { ...actual, apiFetch: vi.fn() };
});

import { apiFetch } from "@/lib/api";
import * as accountService from "@/features/rbac/account/account.service";

const apiFetchMock = vi.mocked(apiFetch);
afterEach(() => apiFetchMock.mockReset());

const ACCOUNT = "11111111-1111-4111-8111-111111111111";
const ROLE = "22222222-2222-4222-8222-222222222222";
const account = {
    id: ACCOUNT, email: "budi@example.test", first_name: "Budi", last_name: null,
    role: { id: ROLE, slug: "produksi-staff", name: "Produksi · Staff", is_system: false },
};

describe("accountService", () => {
    it("list GETs /rbac/accounts with search, role_id, page and take", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [account], total: 1, page: 1, take: 20, query: { role_id: ROLE } } as never);
        const result = await accountService.list({ role_id: ROLE, page: 1, take: 20 });
        expect(apiFetchMock).toHaveBeenCalledWith("/rbac/accounts", {
            searchParams: { search: undefined, role_id: ROLE, page: 1, take: 20 },
        });
        expect(result.items[0]?.email).toBe("budi@example.test");
    });

    it("drops fields outside the contract", async () => {
        apiFetchMock.mockResolvedValueOnce({
            items: [{ ...account, password: "secret", refresh_token: "token", status: "ACTIVE" }],
            total: 1, page: 1, take: 20, query: {},
        } as never);
        const result = await accountService.list({ page: 1, take: 20 });
        expect(result.items[0]).not.toHaveProperty("password");
        expect(result.items[0]).not.toHaveProperty("refresh_token");
        expect(result.items[0]).not.toHaveProperty("status");
    });

    it("assignRole PATCHes /rbac/accounts/:id/role with role_id", async () => {
        apiFetchMock.mockResolvedValueOnce(null as never);
        await accountService.assignRole(ACCOUNT, { role_id: ROLE });
        expect(apiFetchMock).toHaveBeenCalledWith(`/rbac/accounts/${ACCOUNT}/role`, { method: "PATCH", json: { role_id: ROLE } });
    });
});
```

Create `apps/web/src/test/rbac/rbac-error.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { ApiClientError } from "@/lib/api";
import { apiErrorCode, POSITION_ORDER_STALE } from "@/features/rbac/rbac-error";

describe("apiErrorCode", () => {
    it("reads the code from an API error body", () => {
        const error = new ApiClientError(409, "Urutan berubah", { success: false, code: POSITION_ORDER_STALE });
        expect(apiErrorCode(error)).toBe("POSITION_ORDER_STALE");
    });

    it("returns undefined for other errors and bodies", () => {
        expect(apiErrorCode(new ApiClientError(409, "x"))).toBeUndefined();
        expect(apiErrorCode(new ApiClientError(409, "x", { code: 409 }))).toBeUndefined();
        expect(apiErrorCode(new ApiClientError(409, "x", "CONFLICT"))).toBeUndefined();
        expect(apiErrorCode(new Error("x"))).toBeUndefined();
        expect(apiErrorCode(null)).toBeUndefined();
    });
});
```

Create `apps/web/src/test/rbac/rbac.queries.test.ts`:

```ts
import { expect, it, vi } from "vitest";

vi.mock("@/features/rbac/division/division.service", () => ({ list: vi.fn(), tree: vi.fn() }));
vi.mock("@/features/rbac/position/position.service", () => ({ list: vi.fn() }));
vi.mock("@/features/rbac/role/role.service", () => ({ list: vi.fn(), detail: vi.fn() }));
vi.mock("@/features/rbac/account/account.service", () => ({ list: vi.fn() }));

import { divisionQueries } from "@/features/rbac/division/division.queries";
import { positionQueries } from "@/features/rbac/position/position.queries";
import { roleQueries } from "@/features/rbac/role/role.queries";
import { rbacAccountQueries } from "@/features/rbac/account/account.queries";

it("every RBAC query key starts with its feature root", () => {
    expect(divisionQueries.tree().queryKey).toEqual(["rbac.division", "tree"]);
    expect(positionQueries.list({}).queryKey).toEqual(["rbac.position", "list", {}]);
    expect(roleQueries.detail("r1").queryKey).toEqual(["rbac.role", "detail", "r1"]);
    expect(roleQueries.list({ search: "staff" }).queryKey).toEqual(["rbac.role", "list", { search: "staff" }]);
});

it("filters change the key", () => {
    expect(positionQueries.list({ include_system: true }).queryKey).not.toEqual(positionQueries.list({}).queryKey);
    expect(roleQueries.list({ division_id: "d1" }).queryKey).not.toEqual(roleQueries.list({ division_id: "d2" }).queryKey);
    expect(roleQueries.detail("r1").queryKey).not.toEqual(roleQueries.list({}).queryKey);
});

it("account keys isolate the signed-in account and every filter", () => {
    const query = { role_id: "r1", page: 1, take: 100 };
    expect(rbacAccountQueries.list("acc-a", query).queryKey).toEqual(["rbac.account", "acc-a", "list", query]);
    expect(rbacAccountQueries.list("acc-a", query).queryKey).not.toEqual(rbacAccountQueries.list("acc-b", query).queryKey);
    expect(rbacAccountQueries.list("acc-a", query).queryKey).not.toEqual(rbacAccountQueries.list("acc-a", { ...query, search: "budi" }).queryKey);
});
```

Create `apps/web/src/test/rbac/use.rbac.test.tsx`:

```tsx
// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import type { ResponseDivisionDTO } from "@erp/shared/rbac/division/division.schema";
import type { ResponsePositionDTO } from "@erp/shared/rbac/position/position.schema";
import type { ResponseRoleDTO } from "@erp/shared/rbac/role/role.schema";

vi.mock("@/features/rbac/division/division.service", () => ({
    list: vi.fn(), tree: vi.fn(), create: vi.fn(), update: vi.fn(), changeVisibility: vi.fn(), hardDelete: vi.fn(),
}));
vi.mock("@/features/rbac/position/position.service", () => ({
    list: vi.fn(), create: vi.fn(), update: vi.fn(), saveOrder: vi.fn(), remove: vi.fn(),
}));
vi.mock("@/features/rbac/role/role.service", () => ({
    list: vi.fn(), detail: vi.fn(), create: vi.fn(), updatePermissions: vi.fn(), remove: vi.fn(),
}));
vi.mock("@/features/rbac/account/account.service", () => ({ list: vi.fn(), assignRole: vi.fn() }));

import { ApiClientError } from "@/lib/api";
import { errorAtom } from "@/shared/store";
import { PERMISSIONS } from "@/shared/permissions";
import { currentUserAtom } from "@/features/auth/auth.store";
import { ROLE_OPTIONS_QUERY_KEY } from "@/features/user/user.role";
import * as divisionService from "@/features/rbac/division/division.service";
import * as positionService from "@/features/rbac/position/position.service";
import * as roleService from "@/features/rbac/role/role.service";
import * as accountService from "@/features/rbac/account/account.service";
import { useActionDivision, useFormDivision } from "@/features/rbac/division/use.division";
import { useActionPositionOrder, useFormPosition } from "@/features/rbac/position/use.position";
import { useActionRole, useFormRole } from "@/features/rbac/role/use.role";
import { useActionRbacAccount, useRbacAccounts } from "@/features/rbac/account/use.account";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const C = "33333333-3333-4333-8333-333333333333";
const NOW = new Date("2026-10-16T00:00:00.000Z");
const division: ResponseDivisionDTO = { id: A, name: "Produksi", slug: "produksi", parent_id: null, created_at: NOW, updated_at: NOW, deleted_at: null };
const position: ResponsePositionDTO = { id: B, name: "Staff", slug: "staff", rank: 4, is_cross_division: false, is_system: false, role_count: 0, created_at: NOW, updated_at: NOW };
const role: ResponseRoleDTO = {
    id: C, slug: "produksi-staff", name: "Produksi · Staff",
    division: { id: A, name: "Produksi", slug: "produksi" },
    position: { id: B, name: "Staff", slug: "staff", rank: 4, is_system: false, is_cross_division: false },
    permissions: [], account_count: 0, created_at: NOW, updated_at: NOW,
};

const clients: QueryClient[] = [];
function setup(permissions: string[] = []) {
    const store = createStore();
    store.set(currentUserAtom, {
        id: "actor", email: "admin@example.test", status: "ACTIVE", role: "produksi-manager",
        permissions, is_system: false, profile: { first_name: "Admin", last_name: null, photo: null },
    });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    clients.push(client);
    const invalidate = vi.spyOn(client, "invalidateQueries");
    const wrapper = ({ children }: { children: ReactNode }) => (
        <Provider store={store}><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>
    );
    return { store, invalidate, wrapper };
}
const keysOf = (spy: ReturnType<typeof setup>["invalidate"]) => spy.mock.calls.map(([filters]) => filters?.queryKey);

afterEach(() => {
    cleanup();
    clients.splice(0).forEach((client) => client.clear());
    vi.resetAllMocks();
});

describe("Division mutations", () => {
    it("update refreshes the tree, Roles, accounts and the user Role options", async () => {
        vi.mocked(divisionService.update).mockResolvedValue(division);
        const { invalidate, wrapper } = setup();
        const { result } = renderHook(() => useFormDivision(), { wrapper });
        await act(async () => { await result.current.update.mutateAsync({ id: A, body: { parent_id: null } }); });
        expect(divisionService.update).toHaveBeenCalledWith(A, { parent_id: null });
        expect(keysOf(invalidate)).toEqual([["rbac.division"], ["rbac.role"], ["rbac.account"], [...ROLE_OPTIONS_QUERY_KEY]]);
    });

    it("hide sends action=hide and uses the same dependents", async () => {
        vi.mocked(divisionService.changeVisibility).mockResolvedValue({ message: "ok" });
        const { invalidate, wrapper } = setup();
        const { result } = renderHook(() => useActionDivision(), { wrapper });
        await act(async () => { await result.current.hide.mutateAsync(A); });
        expect(divisionService.changeVisibility).toHaveBeenCalledWith(A, "hide");
        expect(keysOf(invalidate)).toEqual([["rbac.division"], ["rbac.role"], ["rbac.account"], [...ROLE_OPTIONS_QUERY_KEY]]);
    });
});

describe("Position mutations", () => {
    it("create refreshes only the Position list", async () => {
        vi.mocked(positionService.create).mockResolvedValue(position);
        const { invalidate, wrapper } = setup();
        const { result } = renderHook(() => useFormPosition(), { wrapper });
        await act(async () => { await result.current.create.mutateAsync({ name: "Staff" }); });
        expect(keysOf(invalidate)).toEqual([["rbac.position"]]);
    });

    it("update refreshes every view that shows the Position", async () => {
        vi.mocked(positionService.update).mockResolvedValue({ ...position, is_cross_division: true });
        const { invalidate, wrapper } = setup();
        const { result } = renderHook(() => useFormPosition(), { wrapper });
        await act(async () => { await result.current.update.mutateAsync({ id: B, body: { is_cross_division: true } }); });
        expect(keysOf(invalidate)).toEqual([["rbac.position"], ["rbac.division"], ["rbac.role"], ["rbac.account"], [...ROLE_OPTIONS_QUERY_KEY]]);
    });

    it("saving the rank order sends the ids and refreshes Positions, tree and Roles", async () => {
        vi.mocked(positionService.saveOrder).mockResolvedValue(undefined);
        const { invalidate, wrapper } = setup();
        const { result } = renderHook(() => useActionPositionOrder(), { wrapper });
        await act(async () => { await result.current.saveOrder.mutateAsync({ ids: [B, A] }); });
        expect(positionService.saveOrder).toHaveBeenCalledWith({ ids: [B, A] });
        expect(keysOf(invalidate)).toEqual([["rbac.position"], ["rbac.division"], ["rbac.role"]]);
    });

    it("a stale rank order shows a toast and reloads the Positions", async () => {
        vi.mocked(positionService.saveOrder).mockRejectedValue(new ApiClientError(409, "Urutan berubah", { code: "POSITION_ORDER_STALE" }));
        const { store, invalidate, wrapper } = setup();
        const { result } = renderHook(() => useActionPositionOrder(), { wrapper });
        await act(async () => {
            await expect(result.current.saveOrder.mutateAsync({ ids: [B] })).rejects.toBeInstanceOf(ApiClientError);
        });
        expect(store.get(errorAtom).message).toBe("Daftar posisi sudah berubah. Urutan dimuat ulang, silakan atur lagi.");
        expect(keysOf(invalidate)).toEqual([["rbac.position"]]);
    });

    it("another order error shows the API message and does not reload", async () => {
        vi.mocked(positionService.saveOrder).mockRejectedValue(new ApiClientError(403, "Forbidden"));
        const { store, invalidate, wrapper } = setup();
        const { result } = renderHook(() => useActionPositionOrder(), { wrapper });
        await act(async () => {
            await expect(result.current.saveOrder.mutateAsync({ ids: [B] })).rejects.toBeInstanceOf(ApiClientError);
        });
        expect(store.get(errorAtom).message).toBe("Forbidden");
        expect(keysOf(invalidate)).toEqual([]);
    });
});

describe("Role mutations", () => {
    it("create refreshes Roles, tree, Positions and the user Role options", async () => {
        vi.mocked(roleService.create).mockResolvedValue(role);
        const { invalidate, wrapper } = setup();
        const { result } = renderHook(() => useFormRole(), { wrapper });
        await act(async () => { await result.current.create.mutateAsync({ division_id: A, position_id: B }); });
        expect(keysOf(invalidate)).toEqual([["rbac.role"], ["rbac.division"], ["rbac.position"], [...ROLE_OPTIONS_QUERY_KEY]]);
    });

    it("updatePermissions refreshes only Roles", async () => {
        vi.mocked(roleService.updatePermissions).mockResolvedValue({ ...role, permissions: ["inventory:fg:read"] });
        const { invalidate, wrapper } = setup();
        const { result } = renderHook(() => useFormRole(), { wrapper });
        await act(async () => { await result.current.updatePermissions.mutateAsync({ id: C, body: { permissions: ["inventory:fg:read"] } }); });
        expect(roleService.updatePermissions).toHaveBeenCalledWith(C, { permissions: ["inventory:fg:read"] });
        expect(keysOf(invalidate)).toEqual([["rbac.role"]]);
    });

    it("remove refreshes Roles, tree, Positions and the user Role options", async () => {
        vi.mocked(roleService.remove).mockResolvedValue({ message: "ok" });
        const { invalidate, wrapper } = setup();
        const { result } = renderHook(() => useActionRole(), { wrapper });
        await act(async () => { await result.current.remove.mutateAsync(C); });
        expect(keysOf(invalidate)).toEqual([["rbac.role"], ["rbac.division"], ["rbac.position"], [...ROLE_OPTIONS_QUERY_KEY]]);
    });
});

describe("Account assignment", () => {
    it("assignRole refreshes accounts, tree, Roles and the user list", async () => {
        vi.mocked(accountService.assignRole).mockResolvedValue(undefined);
        const { invalidate, wrapper } = setup([PERMISSIONS.system.accountAssign]);
        const { result } = renderHook(() => useActionRbacAccount(), { wrapper });
        await act(async () => { await result.current.assignRole.mutateAsync({ id: A, body: { role_id: C } }); });
        expect(accountService.assignRole).toHaveBeenCalledWith(A, { role_id: C });
        expect(keysOf(invalidate)).toEqual([["rbac.account"], ["rbac.division"], ["rbac.role"], ["user.list"]]);
    });

    it("a 403 from assignRole shows the API message as a toast", async () => {
        vi.mocked(accountService.assignRole).mockRejectedValue(new ApiClientError(403, "Akses jabatan tujuan melebihi akses Anda"));
        const { store, wrapper } = setup([PERMISSIONS.system.accountAssign]);
        const { result } = renderHook(() => useActionRbacAccount(), { wrapper });
        await act(async () => {
            await expect(result.current.assignRole.mutateAsync({ id: A, body: { role_id: C } })).rejects.toBeInstanceOf(ApiClientError);
        });
        expect(store.get(errorAtom).message).toBe("Akses jabatan tujuan melebihi akses Anda");
    });

    it("useRbacAccounts does not fetch without system:account:assign", async () => {
        const { wrapper } = setup([PERMISSIONS.system.roleManage]);
        const hook = renderHook(() => useRbacAccounts({ role_id: C, page: 1, take: 100 }, true), { wrapper });
        await act(async () => { await hook.result.current.refetch(); });
        expect(accountService.list).not.toHaveBeenCalled();
    });

    it("useRbacAccounts respects the enabled flag", async () => {
        const { wrapper } = setup([PERMISSIONS.system.accountAssign]);
        const hook = renderHook(() => useRbacAccounts({ role_id: C, page: 1, take: 100 }, false), { wrapper });
        await act(async () => { await hook.result.current.refetch(); });
        expect(accountService.list).not.toHaveBeenCalled();
    });

    it("useRbacAccounts fetches with system:account:assign", async () => {
        vi.mocked(accountService.list).mockResolvedValue({ items: [], total: 0, page: 1, take: 100, query: {} });
        const { wrapper } = setup([PERMISSIONS.system.accountAssign]);
        renderHook(() => useRbacAccounts({ role_id: C, page: 1, take: 100 }, true), { wrapper });
        await waitFor(() => expect(accountService.list).toHaveBeenCalledWith({ role_id: C, page: 1, take: 100 }));
    });
});
```

Replace `apps/web/src/test/rbac/use.permission-editor.test.tsx`:

```tsx
// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { ResponseRoleDTO } from "@erp/shared/rbac/role/role.schema";

const catalogMock = vi.fn();
const detailMock = vi.fn();
const mutateMock = vi.fn();
vi.mock("@/features/rbac/permission/permission.service", () => ({ list: (...args: unknown[]) => catalogMock(...args) }));
vi.mock("@/features/rbac/role/role.service", () => ({ detail: (...args: unknown[]) => detailMock(...args) }));
vi.mock("@/features/rbac/role/use.role", () => ({
    useFormRole: () => ({ updatePermissions: { mutate: mutateMock, isPending: false } }),
}));

import { usePermissionEditor } from "@/features/rbac/role/use.permission-editor";

const NOW = new Date("2026-10-16T00:00:00.000Z");
const makeRole = (id: string, permissions: string[], isSystem = false): ResponseRoleDTO => ({
    id, slug: id, name: `Produksi · ${id}`,
    division: { id: "d1", name: "Produksi", slug: "produksi" },
    position: { id: `p-${id}`, name: id, slug: id, rank: isSystem ? null : 2, is_system: isSystem, is_cross_division: false },
    permissions, account_count: 0, created_at: NOW, updated_at: NOW,
});
const role = makeRole("r1", ["a"]);

function makeWrapper() {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

describe("usePermissionEditor", () => {
    beforeEach(() => {
        catalogMock.mockReset().mockResolvedValue([
            { key: "a", description: "A", module: "system" },
            { key: "b", description: "B", module: "system" },
            { key: "c", description: "C", module: "system" },
        ]);
        detailMock.mockReset().mockImplementation(async (id: string) => (id === "r1" ? role : makeRole(id, ["b", "c"])));
        mutateMock.mockReset();
    });

    test("initializes once from the Role detail and enables save only for a real diff", async () => {
        const { result } = renderHook(() => usePermissionEditor({ open: true, role }), { wrapper: makeWrapper() });
        await waitFor(() => expect(result.current.isInitialized).toBe(true));
        expect(result.current.canSave).toBe(false);
        act(() => result.current.toggleScope(["a", "b"]));
        expect(result.current.selected).toEqual(new Set(["a", "b"]));
        expect(result.current.canSave).toBe(true);
    });

    test("saves the full Role key list through useFormRole", async () => {
        const { result } = renderHook(() => usePermissionEditor({ open: true, role }), { wrapper: makeWrapper() });
        await waitFor(() => expect(result.current.isInitialized).toBe(true));
        act(() => result.current.toggleScope(["b"]));
        act(() => result.current.save());
        expect(mutateMock).toHaveBeenCalledWith({ id: "r1", body: { permissions: ["a", "b"] } }, expect.any(Object));
    });

    test("does not call any query when closed", async () => {
        const { result } = renderHook(() => usePermissionEditor({ open: false, role }), { wrapper: makeWrapper() });
        await act(async () => { result.current.retry(); });
        expect(catalogMock).not.toHaveBeenCalled();
        expect(detailMock).not.toHaveBeenCalled();
    });
});
```

Replace `apps/web/src/test/rbac/permissions-dialog.test.tsx`:

```tsx
// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from "vitest";
import { useMemo, useState } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider as JotaiProvider } from "jotai";
import type { ResponseRoleDTO } from "@erp/shared/rbac/role/role.schema";
import { PermissionsDialog } from "@/features/rbac/role/components/permissions-dialog";
import { currentUserAtom } from "@/features/auth/auth.store";
import { usePermissionEditor } from "@/features/rbac/role/use.permission-editor";

vi.mock("@/features/rbac/role/use.permission-editor", () => ({ usePermissionEditor: vi.fn() }));

const ROLE_ID = "00000000-0000-4000-8000-000000000002";
const MANAGE = "system:role:manage";
const DIVISION_MANAGE = "system:division:manage";
const NOW = new Date("2026-01-01");
const role: ResponseRoleDTO = {
    id: ROLE_ID,
    slug: "operasional-staff",
    name: "Operasional · Staff",
    division: { id: "00000000-0000-4000-8000-000000000001", name: "Operasional", slug: "operasional" },
    position: { id: "00000000-0000-4000-8000-000000000003", name: "Staff", slug: "staff", rank: 3, is_system: false, is_cross_division: false },
    permissions: [MANAGE, DIVISION_MANAGE],
    account_count: 1,
    created_at: NOW,
    updated_at: NOW,
};
const catalog = [
    { key: MANAGE, description: "Kelola jabatan", module: "SYSTEM" },
    { key: DIVISION_MANAGE, description: "Kelola divisi", module: "SYSTEM" },
];
let latestMutate: ReturnType<typeof vi.fn>;

function renderDialog() {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const store = createStore();
    store.set(currentUserAtom, {
        id: "account-1",
        email: "staff@example.com",
        status: "ACTIVE",
        role: "operasional-staff",
        permissions: [MANAGE],
        is_system: false,
        profile: { first_name: "Staff", last_name: null, photo: null },
    });
    return render(
        <JotaiProvider store={store}>
            <QueryClientProvider client={queryClient}>
                <PermissionsDialog open onOpenChange={() => {}} role={role} />
            </QueryClientProvider>
        </JotaiProvider>,
    );
}

describe("PermissionsDialog", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.mocked(usePermissionEditor).mockImplementation(({ onSaved }) => {
            const [selected, setSelected] = useState(() => new Set(role.permissions));
            const initial = useMemo(() => new Set(role.permissions), []);
            const [activeScope, setActiveScope] = useState("all");
            const [search, setSearch] = useState("");
            const toggleScope = (keys: readonly string[]) => setSelected((current) => {
                const next = new Set(current);
                const allOn = keys.length > 0 && keys.every((key) => next.has(key));
                keys.forEach((key) => (allOn ? next.delete(key) : next.add(key)));
                return next;
            });
            const added = [...selected].filter((key) => !initial.has(key)).sort();
            const removed = [...initial].filter((key) => !selected.has(key)).sort();
            const mutate = vi.fn((_payload: unknown, options?: { onSuccess?: () => void }) => options?.onSuccess?.());
            latestMutate = mutate;
            return {
                catalog,
                detail: role,
                selected,
                initial,
                activeScope,
                setActiveScope,
                search,
                setSearch,
                toggleScope,
                diff: { added, removed },
                isInitialized: true,
                isLoading: false,
                isFetching: false,
                isError: false,
                error: null,
                retry: vi.fn(),
                canSave: added.length > 0 || removed.length > 0,
                save: () => {
                    mutate({ id: role.id, body: { permissions: [...selected] } }, { onSuccess: onSaved });
                },
                updatePermissions: { mutate, isPending: false },
                copyFrom: vi.fn(),
                copiedFrom: null,
                isCopying: false,
            } as never;
        });
    });

    test("uses accessible group and permission controls", async () => {
        renderDialog();
        const divisionCheckbox = await screen.findByRole("checkbox", { name: /Kelola divisi/i });
        expect(screen.getByRole("button", { name: "Batalkan pilihan" })).toBeDefined();
        expect(divisionCheckbox.hasAttribute("disabled")).toBe(false);
    });

    test("requires explicit confirmation only when removing own role-manage permission", async () => {
        renderDialog();
        const manageCheckbox = await screen.findByRole("checkbox", { name: /Kelola jabatan/i });
        await waitFor(() => expect(manageCheckbox.getAttribute("data-state")).toBe("checked"));

        fireEvent.click(manageCheckbox);
        fireEvent.click(screen.getByRole("button", { name: "Simpan Hak Akses" }));

        expect(await screen.findByRole("dialog", { name: "Konfirmasi Kehilangan Akses" })).toBeDefined();
        expect(latestMutate).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole("button", { name: "Batal" }));
        expect(latestMutate).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole("button", { name: "Simpan Hak Akses" }));
        fireEvent.click(await screen.findByRole("button", { name: "Tetap Simpan" }));
        expect(latestMutate).toHaveBeenCalledWith(
            { id: ROLE_ID, body: { permissions: [DIVISION_MANAGE] } },
            expect.any(Object),
        );
    });

    test("saves other permission changes without lockout confirmation", async () => {
        renderDialog();
        const divisionCheckbox = await screen.findByRole("checkbox", { name: /Kelola divisi/i });
        await waitFor(() => expect(divisionCheckbox.getAttribute("data-state")).toBe("checked"));

        fireEvent.click(divisionCheckbox);
        fireEvent.click(screen.getByRole("button", { name: "Simpan Hak Akses" }));

        expect(screen.queryByRole("dialog", { name: "Konfirmasi Kehilangan Akses" })).toBeNull();
        expect(latestMutate).toHaveBeenCalledWith(
            { id: ROLE_ID, body: { permissions: [MANAGE] } },
            expect.any(Object),
        );
    });
});
```

- [ ] **Step 3: Run the tests to verify they fail**

Run: `bunx vitest run src/test/rbac`
Expected: FAIL — modules `role/role.service`, `account/account.service`, `rbac-error`, `role/use.role`, `account/use.account` not found; `divisionService.tree` and `positionService.saveOrder` not functions; the dialog test fails on the `role` prop. `permission-scopes.test.ts` and `permissions-grouping.test.ts` still pass.

- [ ] **Step 4: Write the shared RBAC helpers**

Create `apps/web/src/features/rbac/rbac-keys.ts`:

```ts
import type { QueryClient } from "@tanstack/react-query";

/** Query roots of the RBAC sub-features. Every RBAC query key starts with one of them. */
export const RBAC_KEYS = {
    division: ["rbac.division"],
    position: ["rbac.position"],
    role: ["rbac.role"],
    account: ["rbac.account"],
} as const;

/** Query roots owned by the user module that also show Role data (`user.role.ts`, `user.queries.ts`). */
export const USER_ROLE_OPTIONS_KEY = ["user.role-options"] as const;
export const USER_LIST_KEY = ["user.list"] as const;

export function invalidateKeys(qc: QueryClient, keys: readonly (readonly string[])[]): void {
    for (const queryKey of keys) void qc.invalidateQueries({ queryKey, type: "all" });
}
```

Create `apps/web/src/features/rbac/rbac-response.ts`:

```ts
import type { ZodType } from "zod";
import { ApiClientError } from "@/lib/api";

const INVALID_RESPONSE = "Respons server tidak valid. Muat ulang halaman, lalu coba lagi.";

/** Parse an API body with its shared schema. Dates become `Date`; unknown fields are dropped. */
export function parseRbacResponse<T>(schema: ZodType<T>, value: unknown): T {
    const parsed = schema.safeParse(value);
    if (!parsed.success) throw new ApiClientError(502, INVALID_RESPONSE);
    return parsed.data;
}
```

Create `apps/web/src/features/rbac/rbac-error.ts`:

```ts
import { ApiClientError } from "@/lib/api";

/** 409 code from `PUT /rbac/positions/order` when the Position set changed after the list loaded. */
export const POSITION_ORDER_STALE = "POSITION_ORDER_STALE";

/** Read the `code` field of an API error body (`{ success: false, code, message }`). */
export function apiErrorCode(error: unknown): string | undefined {
    if (!(error instanceof ApiClientError)) return undefined;
    const body = error.body;
    if (typeof body !== "object" || body === null || !("code" in body)) return undefined;
    return typeof body.code === "string" ? body.code : undefined;
}
```

- [ ] **Step 5: Write the Division data layer**

Replace `apps/web/src/features/rbac/division/division.service.ts`:

```ts
import { z } from "zod";
import { apiFetch } from "@/lib/api";
import {
    ResponseDivisionListSchema,
    ResponseDivisionSchema,
    ResponseDivisionTreeNodeSchema,
    type QueryDivisionDTO,
    type RequestDivisionDTO,
    type ResponseDivisionDTO,
    type ResponseDivisionListDTO,
    type ResponseDivisionTreeNodeDTO,
} from "@erp/shared/rbac/division/division.schema";
import { parseRbacResponse } from "../rbac-response";

const BASE = "/rbac/divisions";
// FE-only list wrapper: the tree endpoint returns the active root nodes.
const TreeSchema = z.array(ResponseDivisionTreeNodeSchema);

export const list = async (params: QueryDivisionDTO = {}): Promise<ResponseDivisionListDTO> =>
    parseRbacResponse(ResponseDivisionListSchema, await apiFetch<unknown>(BASE, {
        searchParams: { page: params.page, take: params.take, search: params.search, parent_id: params.parent_id },
    }));

export const tree = async (): Promise<ResponseDivisionTreeNodeDTO[]> =>
    parseRbacResponse(TreeSchema, await apiFetch<unknown>(`${BASE}/tree`));

export const create = async (body: RequestDivisionDTO): Promise<ResponseDivisionDTO> =>
    parseRbacResponse(ResponseDivisionSchema, await apiFetch<unknown>(BASE, { method: "POST", json: body }));

export const update = async (id: string, body: Partial<RequestDivisionDTO>): Promise<ResponseDivisionDTO> =>
    parseRbacResponse(ResponseDivisionSchema, await apiFetch<unknown>(`${BASE}/${id}`, { method: "PATCH", json: body }));

// hide = soft-delete, show = restore. BE 409s on a no-op or when the Division still has children or accounts.
export const changeVisibility = (id: string, action: "hide" | "show"): Promise<{ message: string }> =>
    apiFetch(`${BASE}/${id}/visibility`, { method: "PATCH", searchParams: { action } });

export const hardDelete = (id: string): Promise<{ message: string }> =>
    apiFetch(`${BASE}/${id}/hard`, { method: "DELETE" });
```

Replace `apps/web/src/features/rbac/division/division.queries.ts`:

```ts
import { queryOptions } from "@tanstack/react-query";
import type { QueryDivisionDTO } from "@erp/shared/rbac/division/division.schema";
import { RBAC_KEYS } from "../rbac-keys";
import * as divisionService from "./division.service";

export const divisionQueries = {
    list: (params: QueryDivisionDTO = {}) =>
        queryOptions({
            queryKey: [...RBAC_KEYS.division, "list", params] as const,
            queryFn: () => divisionService.list(params),
            staleTime: 60_000,
        }),
    tree: () =>
        queryOptions({
            queryKey: [...RBAC_KEYS.division, "tree"] as const,
            queryFn: () => divisionService.tree(),
            staleTime: 30_000,
        }),
};
```

Replace `apps/web/src/features/rbac/division/use.division.ts`:

```ts
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import type { ApiClientError } from "@/lib/api";
import { errorAtom, notificationAtom } from "@/shared/store";
import type {
    QueryDivisionDTO,
    RequestDivisionDTO,
    ResponseDivisionDTO,
    ResponseDivisionTreeNodeDTO,
} from "@erp/shared/rbac/division/division.schema";
import { invalidateKeys, RBAC_KEYS, USER_ROLE_OPTIONS_KEY } from "../rbac-keys";
import { divisionQueries } from "./division.queries";
import * as divisionService from "./division.service";

// Division names appear in the tree, in Role names, in account rows and in the user Role dropdown.
const DIVISION_DEPENDENTS = [RBAC_KEYS.division, RBAC_KEYS.role, RBAC_KEYS.account, USER_ROLE_OPTIONS_KEY] as const;
const NO_NODES: ResponseDivisionTreeNodeDTO[] = [];

// ── READ ──────────────────────────────────────────────────────────────────────
export function useDivisionTree() {
    const q = useQuery(divisionQueries.tree());
    return { tree: q.data ?? NO_NODES, isLoading: q.isLoading, isFetching: q.isFetching, isError: q.isError, refetch: q.refetch };
}

export function useDivisions(params: QueryDivisionDTO) {
    const q = useQuery(divisionQueries.list(params));
    return {
        data: q.data?.items ?? [],
        total: q.data?.total ?? 0,
        isLoading: q.isLoading,
        isFetching: q.isFetching,
    };
}

// ── WRITE ─────────────────────────────────────────────────────────────────────
export function useFormDivision() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const qc = useQueryClient();

    // Create errors are mapped by the form (field errors) and the dialog (toast).
    const create = useMutation<ResponseDivisionDTO, ApiClientError, RequestDivisionDTO>({
        mutationFn: (body) => divisionService.create(body),
        onSuccess: () => {
            setNotif({ title: "Tambah Divisi", message: "Divisi berhasil ditambahkan" });
            invalidateKeys(qc, DIVISION_DEPENDENTS);
        },
    });

    const update = useMutation<ResponseDivisionDTO, ApiClientError, { id: string; body: Partial<RequestDivisionDTO> }>({
        mutationFn: ({ id, body }) => divisionService.update(id, body),
        onSuccess: () => {
            setNotif({ title: "Ubah Divisi", message: "Divisi berhasil diperbarui" });
            invalidateKeys(qc, DIVISION_DEPENDENTS);
        },
        onError: (err) => setError({ message: err.message || "Gagal memperbarui divisi" }),
    });

    return { create, update };
}

// ── ACTION ────────────────────────────────────────────────────────────────────
export function useActionDivision() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const qc = useQueryClient();

    const hide = useMutation<{ message: string }, ApiClientError, string>({
        mutationFn: (id) => divisionService.changeVisibility(id, "hide"),
        onSuccess: () => {
            setNotif({ title: "Sembunyikan Divisi", message: "Divisi disembunyikan" });
            invalidateKeys(qc, DIVISION_DEPENDENTS);
        },
        onError: (err) => setError({ message: err.message || "Gagal menyembunyikan divisi" }),
    });

    const hardDelete = useMutation<{ message: string }, ApiClientError, string>({
        mutationFn: (id) => divisionService.hardDelete(id),
        onSuccess: () => {
            setNotif({ title: "Hapus Divisi", message: "Divisi dihapus permanen" });
            invalidateKeys(qc, DIVISION_DEPENDENTS);
        },
        onError: (err) => setError({ message: err.message || "Gagal menghapus divisi" }),
    });

    return { hide, hardDelete };
}
```

- [ ] **Step 6: Write the Position data layer**

Replace `apps/web/src/features/rbac/position/position.service.ts`:

```ts
import { z } from "zod";
import { apiFetch } from "@/lib/api";
import {
    ResponsePositionSchema,
    type QueryPositionDTO,
    type RequestPositionDTO,
    type RequestPositionOrderDTO,
    type ResponsePositionDTO,
} from "@erp/shared/rbac/position/position.schema";
import { parseRbacResponse } from "../rbac-response";

const BASE = "/rbac/positions";
// FE-only list wrapper: GET /rbac/positions returns every Position sorted by rank (no pagination).
const ListSchema = z.array(ResponsePositionSchema);

export const list = async (params: QueryPositionDTO = {}): Promise<ResponsePositionDTO[]> =>
    parseRbacResponse(ListSchema, await apiFetch<unknown>(BASE, {
        searchParams: { include_system: params.include_system, search: params.search },
    }));

export const create = async (body: RequestPositionDTO): Promise<ResponsePositionDTO> =>
    parseRbacResponse(ResponsePositionSchema, await apiFetch<unknown>(BASE, { method: "POST", json: body }));

export const update = async (id: string, body: Partial<RequestPositionDTO>): Promise<ResponsePositionDTO> =>
    parseRbacResponse(ResponsePositionSchema, await apiFetch<unknown>(`${BASE}/${id}`, { method: "PATCH", json: body }));

// PUT /order — `ids` must equal the current non-system Position set, else 409 POSITION_ORDER_STALE.
export const saveOrder = async (body: RequestPositionOrderDTO): Promise<void> => {
    await apiFetch<unknown>(`${BASE}/order`, { method: "PUT", json: body });
};

export const remove = (id: string): Promise<{ message: string }> =>
    apiFetch(`${BASE}/${id}`, { method: "DELETE" });
```

Replace `apps/web/src/features/rbac/position/position.queries.ts`:

```ts
import { queryOptions } from "@tanstack/react-query";
import type { QueryPositionDTO } from "@erp/shared/rbac/position/position.schema";
import { RBAC_KEYS } from "../rbac-keys";
import * as positionService from "./position.service";

export const positionQueries = {
    list: (params: QueryPositionDTO = {}) =>
        queryOptions({
            queryKey: [...RBAC_KEYS.position, "list", params] as const,
            queryFn: () => positionService.list(params),
            staleTime: 30_000,
        }),
};
```

Replace `apps/web/src/features/rbac/position/use.position.ts`:

```ts
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import type { ApiClientError } from "@/lib/api";
import { errorAtom, notificationAtom } from "@/shared/store";
import type {
    QueryPositionDTO,
    RequestPositionDTO,
    RequestPositionOrderDTO,
    ResponsePositionDTO,
} from "@erp/shared/rbac/position/position.schema";
import { apiErrorCode, POSITION_ORDER_STALE } from "../rbac-error";
import { invalidateKeys, RBAC_KEYS, USER_ROLE_OPTIONS_KEY } from "../rbac-keys";
import { positionQueries } from "./position.queries";
import * as positionService from "./position.service";

// Position name, rank and cross-division flag appear in the tree, Role names, account rows and user Role options.
const POSITION_DEPENDENTS = [RBAC_KEYS.position, RBAC_KEYS.division, RBAC_KEYS.role, RBAC_KEYS.account, USER_ROLE_OPTIONS_KEY] as const;
const RANK_DEPENDENTS = [RBAC_KEYS.position, RBAC_KEYS.division, RBAC_KEYS.role] as const;
const NO_POSITIONS: ResponsePositionDTO[] = [];

// ── READ ──────────────────────────────────────────────────────────────────────
export function usePositions(params: QueryPositionDTO = {}) {
    const q = useQuery(positionQueries.list(params));
    return { positions: q.data ?? NO_POSITIONS, isLoading: q.isLoading, isFetching: q.isFetching, isError: q.isError, refetch: q.refetch };
}

// ── WRITE ─────────────────────────────────────────────────────────────────────
export function useFormPosition() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const qc = useQueryClient();

    const create = useMutation<ResponsePositionDTO, ApiClientError, RequestPositionDTO>({
        mutationFn: (body) => positionService.create(body),
        onSuccess: (data) => {
            setNotif({ title: "Tambah Posisi", message: `Posisi ${data.name} ditambahkan di urutan terakhir` });
            invalidateKeys(qc, [RBAC_KEYS.position]);
        },
        onError: (err) => setError({ message: err.message || "Gagal menambah posisi" }),
    });

    const update = useMutation<ResponsePositionDTO, ApiClientError, { id: string; body: Partial<RequestPositionDTO> }>({
        mutationFn: ({ id, body }) => positionService.update(id, body),
        onSuccess: () => {
            setNotif({ title: "Ubah Posisi", message: "Posisi berhasil diperbarui" });
            invalidateKeys(qc, POSITION_DEPENDENTS);
        },
        onError: (err) => setError({ message: err.message || "Gagal memperbarui posisi" }),
    });

    return { create, update };
}

// ── ACTION ────────────────────────────────────────────────────────────────────
export function useActionPositionOrder() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const qc = useQueryClient();

    const saveOrder = useMutation<void, ApiClientError, RequestPositionOrderDTO>({
        mutationFn: (body) => positionService.saveOrder(body),
        onSuccess: () => {
            setNotif({ title: "Urutan Rank", message: "Urutan rank posisi disimpan" });
            invalidateKeys(qc, RANK_DEPENDENTS);
        },
        onError: (err) => {
            if (apiErrorCode(err) === POSITION_ORDER_STALE) {
                setError({ message: "Daftar posisi sudah berubah. Urutan dimuat ulang, silakan atur lagi." });
                invalidateKeys(qc, [RBAC_KEYS.position]);
                return;
            }
            setError({ message: err.message || "Gagal menyimpan urutan rank" });
        },
    });

    return { saveOrder };
}

export function useActionPosition() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const qc = useQueryClient();

    const remove = useMutation<{ message: string }, ApiClientError, string>({
        mutationFn: (id) => positionService.remove(id),
        onSuccess: () => {
            setNotif({ title: "Hapus Posisi", message: "Posisi dihapus" });
            invalidateKeys(qc, [RBAC_KEYS.position]);
        },
        onError: (err) => setError({ message: err.message || "Gagal menghapus posisi" }),
    });

    return { remove };
}
```

- [ ] **Step 7: Write the Role and account data layers**

Create `apps/web/src/features/rbac/role/role.service.ts`:

```ts
import { apiFetch } from "@/lib/api";
import {
    ResponseRoleListSchema,
    ResponseRoleSchema,
    type QueryRoleDTO,
    type RequestRoleDTO,
    type RequestRolePermissionDTO,
    type ResponseRoleDTO,
    type ResponseRoleListDTO,
} from "@erp/shared/rbac/role/role.schema";
import { parseRbacResponse } from "../rbac-response";

const BASE = "/rbac/roles";

export const list = async (params: QueryRoleDTO = {}): Promise<ResponseRoleListDTO> =>
    parseRbacResponse(ResponseRoleListSchema, await apiFetch<unknown>(BASE, {
        searchParams: {
            division_id: params.division_id,
            position_id: params.position_id,
            search: params.search,
            page: params.page,
            take: params.take,
        },
    }));

// Detail carries `permissions` and `account_count`, never account names or emails (spec §7).
export const detail = async (id: string): Promise<ResponseRoleDTO> =>
    parseRbacResponse(ResponseRoleSchema, await apiFetch<unknown>(`${BASE}/${id}`));

export const create = async (body: RequestRoleDTO): Promise<ResponseRoleDTO> =>
    parseRbacResponse(ResponseRoleSchema, await apiFetch<unknown>(BASE, { method: "POST", json: body }));

// Replaces the full key set. BE rejects system Roles (422) and keys the actor does not hold (403).
export const updatePermissions = async (id: string, body: RequestRolePermissionDTO): Promise<ResponseRoleDTO> =>
    parseRbacResponse(ResponseRoleSchema, await apiFetch<unknown>(`${BASE}/${id}/permissions`, { method: "PUT", json: body }));

export const remove = (id: string): Promise<{ message: string }> =>
    apiFetch(`${BASE}/${id}`, { method: "DELETE" });
```

Create `apps/web/src/features/rbac/role/role.queries.ts`:

```ts
import { queryOptions } from "@tanstack/react-query";
import type { QueryRoleDTO } from "@erp/shared/rbac/role/role.schema";
import { RBAC_KEYS } from "../rbac-keys";
import * as roleService from "./role.service";

export const roleQueries = {
    list: (params: QueryRoleDTO = {}) =>
        queryOptions({
            queryKey: [...RBAC_KEYS.role, "list", params] as const,
            queryFn: () => roleService.list(params),
            staleTime: 30_000,
        }),
    detail: (id: string) =>
        queryOptions({
            queryKey: [...RBAC_KEYS.role, "detail", id] as const,
            queryFn: () => roleService.detail(id),
            staleTime: 0,
        }),
};
```

Create `apps/web/src/features/rbac/role/use.role.ts`:

```ts
import { skipToken, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import type { ApiClientError } from "@/lib/api";
import { errorAtom, notificationAtom } from "@/shared/store";
import type {
    QueryRoleDTO,
    RequestRoleDTO,
    RequestRolePermissionDTO,
    ResponseRoleDTO,
} from "@erp/shared/rbac/role/role.schema";
import { invalidateKeys, RBAC_KEYS, USER_ROLE_OPTIONS_KEY } from "../rbac-keys";
import { roleQueries } from "./role.queries";
import * as roleService from "./role.service";

// A Role appears in the tree, in the Position role_count and in the user Role dropdown.
const ROLE_STRUCTURE_DEPENDENTS = [RBAC_KEYS.role, RBAC_KEYS.division, RBAC_KEYS.position, USER_ROLE_OPTIONS_KEY] as const;

// ── READ ──────────────────────────────────────────────────────────────────────
export function useRole(id: string | null) {
    const options = roleQueries.detail(id ?? "");
    const q = useQuery({ ...options, queryFn: id ? options.queryFn : skipToken });
    return { role: q.data, isLoading: q.isLoading, isError: q.isError, refetch: q.refetch };
}

export function useRoles(params: QueryRoleDTO, enabled = true) {
    const options = roleQueries.list(params);
    return useQuery({ ...options, queryFn: enabled ? options.queryFn : skipToken });
}

// ── WRITE ─────────────────────────────────────────────────────────────────────
export function useFormRole() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const qc = useQueryClient();

    const create = useMutation<ResponseRoleDTO, ApiClientError, RequestRoleDTO>({
        mutationFn: (body) => roleService.create(body),
        onSuccess: (data) => {
            setNotif({ title: "Tambah Jabatan", message: `Jabatan ${data.name} ditambahkan` });
            invalidateKeys(qc, ROLE_STRUCTURE_DEPENDENTS);
        },
        onError: (err) => setError({ message: err.message || "Gagal menambah jabatan" }),
    });

    const updatePermissions = useMutation<ResponseRoleDTO, ApiClientError, { id: string; body: RequestRolePermissionDTO }>({
        mutationFn: ({ id, body }) => roleService.updatePermissions(id, body),
        onSuccess: () => {
            setNotif({ title: "Ubah Hak Akses", message: "Hak akses jabatan diperbarui" });
            invalidateKeys(qc, [RBAC_KEYS.role]);
        },
        onError: (err) => setError({ message: err.message || "Gagal memperbarui hak akses" }),
    });

    return { create, updatePermissions };
}

// ── ACTION ────────────────────────────────────────────────────────────────────
export function useActionRole() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const qc = useQueryClient();

    const remove = useMutation<{ message: string }, ApiClientError, string>({
        mutationFn: (id) => roleService.remove(id),
        onSuccess: () => {
            setNotif({ title: "Hapus Jabatan", message: "Jabatan dihapus" });
            invalidateKeys(qc, ROLE_STRUCTURE_DEPENDENTS);
        },
        onError: (err) => setError({ message: err.message || "Gagal menghapus jabatan" }),
    });

    return { remove };
}
```

Create `apps/web/src/features/rbac/account/account.service.ts`:

```ts
import { apiFetch } from "@/lib/api";
import {
    ResponseRbacAccountListSchema,
    type QueryRbacAccountDTO,
    type RequestRbacAccountRoleDTO,
    type ResponseRbacAccountListDTO,
} from "@erp/shared/rbac/account/account.schema";
import { parseRbacResponse } from "../rbac-response";

const BASE = "/rbac/accounts";

// Gate `system:account:assign`. The parse drops every field outside the contract (no password, token or status).
export const list = async (params: QueryRbacAccountDTO): Promise<ResponseRbacAccountListDTO> =>
    parseRbacResponse(ResponseRbacAccountListSchema, await apiFetch<unknown>(BASE, {
        searchParams: { search: params.search, role_id: params.role_id, page: params.page, take: params.take },
    }));

// BE revokes the target's refresh tokens in the same transaction. The response body is not read.
export const assignRole = async (id: string, body: RequestRbacAccountRoleDTO): Promise<void> => {
    await apiFetch<unknown>(`${BASE}/${id}/role`, { method: "PATCH", json: body });
};
```

Create `apps/web/src/features/rbac/account/account.queries.ts`:

```ts
import { queryOptions } from "@tanstack/react-query";
import type { QueryRbacAccountDTO } from "@erp/shared/rbac/account/account.schema";
import { RBAC_KEYS } from "../rbac-keys";
import * as accountService from "./account.service";

// Account rows hold names and emails: the key carries the signed-in account id so a later
// session in the same tab never reads rows that an earlier account loaded.
export const rbacAccountQueries = {
    list: (accountScope: string, params: QueryRbacAccountDTO) =>
        queryOptions({
            queryKey: [...RBAC_KEYS.account, accountScope, "list", params] as const,
            queryFn: () => accountService.list(params),
            staleTime: 15_000,
        }),
};
```

Create `apps/web/src/features/rbac/account/use.account.ts`:

```ts
import { skipToken, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAtomValue, useSetAtom } from "jotai";
import type { ApiClientError } from "@/lib/api";
import { errorAtom, notificationAtom } from "@/shared/store";
import { PERMISSIONS } from "@/shared/permissions";
import { currentUserAtom } from "@/features/auth/auth.store";
import { usePermissions } from "@/features/auth/use.permissions";
import type { QueryRbacAccountDTO, RequestRbacAccountRoleDTO } from "@erp/shared/rbac/account/account.schema";
import { invalidateKeys, RBAC_KEYS, USER_LIST_KEY } from "../rbac-keys";
import { rbacAccountQueries } from "./account.queries";
import * as accountService from "./account.service";

const ASSIGN_DEPENDENTS = [RBAC_KEYS.account, RBAC_KEYS.division, RBAC_KEYS.role, USER_LIST_KEY] as const;

// ── READ ──────────────────────────────────────────────────────────────────────
/** Account list for one Role or a search. Never fetches without `system:account:assign`. */
export function useRbacAccounts(params: QueryRbacAccountDTO, enabled: boolean) {
    const user = useAtomValue(currentUserAtom);
    const { has } = usePermissions();
    const allowed = enabled && !!user && has(PERMISSIONS.system.accountAssign);
    const options = rbacAccountQueries.list(user?.id ?? "", params);
    return useQuery({ ...options, queryFn: allowed ? options.queryFn : skipToken });
}

// ── ACTION ────────────────────────────────────────────────────────────────────
export function useActionRbacAccount() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const qc = useQueryClient();

    const assignRole = useMutation<void, ApiClientError, { id: string; body: RequestRbacAccountRoleDTO }>({
        mutationFn: ({ id, body }) => accountService.assignRole(id, body),
        onSuccess: () => {
            setNotif({ title: "Assign Akun", message: "Akun dipindahkan ke jabatan ini. Sesi akun itu dicabut." });
            invalidateKeys(qc, ASSIGN_DEPENDENTS);
        },
        // 403 (self, system Role, delegation) and 409 (hidden Division) arrive here as a toast.
        onError: (err) => setError({ message: err.message || "Gagal memindahkan akun" }),
    });

    return { assignRole };
}
```

In `apps/web/src/features/rbac/permission/permission.service.ts`, replace the comment `// Read-only catalog. Gated by \`system:position:manage\`.` with `// Read-only catalog. Gate READ_ANY (division, position, role manage or account assign).`.

- [ ] **Step 8: Adapt the permission editor and its dialog to Role**

Replace `apps/web/src/features/rbac/role/use.permission-editor.ts`:

```ts
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { skipToken, useQuery } from "@tanstack/react-query";
import type { ResponseRoleDTO } from "@erp/shared/rbac/role/role.schema";
import { permissionQueries } from "../permission/permission.queries";
import { roleQueries } from "./role.queries";
import { useFormRole } from "./use.role";
import { permissionDiff, togglePermissionScope } from "./permission-selection";

export function usePermissionEditor({
    open,
    role,
    onSaved,
}: {
    open: boolean;
    role: ResponseRoleDTO | null;
    onSaved?: () => void;
}) {
    const catalog = useQuery({
        ...permissionQueries.catalog(),
        queryFn: open ? permissionQueries.catalog().queryFn : skipToken,
    });
    const detail = useQuery({
        ...roleQueries.detail(role?.id ?? ""),
        queryFn: open && role ? roleQueries.detail(role.id).queryFn : skipToken,
    });
    const { updatePermissions } = useFormRole();
    const [selected, setSelected] = useState<Set<string>>(new Set());
    const [initial, setInitial] = useState<Set<string>>(new Set());
    const [activeScope, setActiveScope] = useState("all");
    const [search, setSearch] = useState("");
    const initializedKey = useRef<string | null>(null);
    const sessionKey = open && role ? role.id : null;

    useEffect(() => {
        if (!open) {
            initializedKey.current = null;
            setSelected(new Set());
            setInitial(new Set());
            setSearch("");
            setActiveScope("all");
            return;
        }
        if (sessionKey && initializedKey.current !== sessionKey && detail.data && catalog.data) {
            const next = new Set(detail.data.permissions);
            setSelected(next);
            setInitial(new Set(next));
            initializedKey.current = sessionKey;
        }
    }, [catalog.data, detail.data, open, sessionKey]);

    const diff = useMemo(() => permissionDiff(initial, selected), [initial, selected]);
    const toggleScope = useCallback((keys: readonly string[]) => {
        setSelected((current) => togglePermissionScope(current, keys));
    }, []);
    const save = useCallback(() => {
        if (!role || !detail.data || initializedKey.current !== role.id || catalog.isError || detail.isError || updatePermissions.isPending || (diff.added.length === 0 && diff.removed.length === 0)) return;
        updatePermissions.mutate({ id: role.id, body: { permissions: [...selected] } }, {
            onSuccess: () => {
                setInitial(new Set(selected));
                onSaved?.();
            },
        });
    }, [catalog.isError, detail.data, detail.isError, diff.added.length, diff.removed.length, onSaved, role, selected, updatePermissions]);
    const retry = useCallback(() => {
        if (catalog.isError) void catalog.refetch();
        if (detail.isError) void detail.refetch();
    }, [catalog, detail]);

    return {
        catalog: catalog.data ?? [],
        detail: detail.data,
        selected,
        initial,
        activeScope,
        setActiveScope,
        search,
        setSearch,
        toggleScope,
        diff,
        isInitialized: initializedKey.current === sessionKey && sessionKey !== null,
        isLoading: catalog.isLoading || detail.isLoading,
        isFetching: catalog.isFetching || detail.isFetching,
        isError: catalog.isError || detail.isError,
        error: catalog.error ?? detail.error,
        retry,
        canSave: initializedKey.current === sessionKey && !catalog.isError && !detail.isError && !updatePermissions.isPending && (diff.added.length > 0 || diff.removed.length > 0),
        save,
        updatePermissions,
    };
}
```

Apply these edits to `apps/web/src/features/rbac/role/components/permissions-dialog.tsx` (moved in Step 1). Task 19 replaces the file with its final version; this step only keeps it compiling on the Role contract:

1. Replace `import type { ResponsePositionDTO } from "@erp/shared/rbac/position/position.schema";` with `import type { ResponseRoleDTO } from "@erp/shared/rbac/role/role.schema";`.
2. Replace the props `position: ResponsePositionDTO | null;` with `role: ResponseRoleDTO | null;` and the parameter `{ open, onOpenChange, position }` with `{ open, onOpenChange, role }`.
3. Replace `usePermissionEditor({ open, position, onSaved: ... })` with `usePermissionEditor({ open, role, onSaved: () => onOpenChange(false) })`.
4. Replace `const detail = editor.detail ?? position;` with `const detail = editor.detail ?? role;`.
5. Replace `const isOwnPosition = !!position && currentUser?.role === position.slug;` with `const isOwnRole = !!role && currentUser?.role === role.slug;` and every other `isOwnPosition` with `isOwnRole`.
6. Replace `const manageKey = PERMISSIONS.system.positionManage;` with `const manageKey = PERMISSIONS.system.roleManage;`.
7. Replace `detail?.is_system === false` with `detail?.position.is_system === false`.
8. Replace `Hak Akses — {position?.name}` with `Hak Akses — {role?.name}`, "dibutuhkan posisi ini" with "dibutuhkan jabatan ini", and delete the line that renders the "Posisi sistem" badge (system Roles never open the editor; Task 19).
9. Replace the warning sentence with `Anda sedang mengubah jabatan sendiri. Mencabut izin <strong>Kelola jabatan</strong> akan menghilangkan akses Anda setelah token diperbarui atau Anda login kembali.` and "data posisi" with "data jabatan".

- [ ] **Step 9: Drop the old Position tab from the settings page**

Replace `apps/web/src/features/rbac/components/index.tsx` (Tasks 17 and 18 extend it; Task 20 writes the final version):

```tsx
import { Building2 } from "lucide-react";
import { usePageTitle } from "@/components/providers/page-title";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent } from "@/components/ui/card";
import { DivisionPanel } from "@/features/rbac/division/components";

export function RbacSettingsPage() {
    usePageTitle("Divisi & Hak Akses");
    return (
        <div className="flex flex-col gap-5">
            <div>
                <h1 className="text-2xl font-bold tracking-tight bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent uppercase">
                    Divisi & Hak Akses
                </h1>
                <p className="text-sm text-muted-foreground font-medium">
                    Kelola struktur organisasi: divisi, posisi, jabatan, dan hak akses.
                </p>
            </div>
            <Tabs defaultValue="division">
                <TabsList>
                    <TabsTrigger value="division" className="gap-1.5">
                        <Building2 className="h-3.5 w-3.5" />
                        Divisi
                    </TabsTrigger>
                </TabsList>
                <TabsContent value="division" className="mt-4">
                    <Card className="rounded-md border-border shadow-none">
                        <CardContent className="p-4 md:p-6">
                            <DivisionPanel />
                        </CardContent>
                    </Card>
                </TabsContent>
            </Tabs>
        </div>
    );
}
```

- [ ] **Step 10: Invalidate the RBAC roots from the user module (test first)**

In `apps/web/src/test/user/use.user.test.tsx` (created in Task 14):
1. Change the import `import { useActionUser } from "@/features/user/use.user";` to `import { useActionUser, useFormUser } from "@/features/user/use.user";`.
2. In the `changeRole` test, replace the last expectation with:

```tsx
    expect(invalidate.mock.calls.map(([filters]) => filters?.queryKey)).toEqual([
        ["user.list"], ["user.detail", "u1"], ["rbac.division"], ["rbac.role"], ["rbac.account"],
    ]);
```

3. Append this test:

```tsx
it("create refreshes the user list and the RBAC chart, Role and account views", async () => {
    vi.mocked(userService.create).mockResolvedValue(user);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const invalidate = vi.spyOn(client, "invalidateQueries");
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;

    const { result } = renderHook(() => useFormUser(), { wrapper });
    await act(async () => {
        await result.current.create.mutateAsync({ email: "baru@example.test", password: "Passw0rd!", role_id: ROLE_ID, first_name: "Baru" });
    });

    expect(invalidate.mock.calls.map(([filters]) => filters?.queryKey)).toEqual([
        ["user.list"], ["rbac.division"], ["rbac.role"], ["rbac.account"],
    ]);
});
```

Run: `bunx vitest run src/test/user/use.user.test.tsx`
Expected: FAIL — both tests receive only the user keys.

In `apps/web/src/features/user/use.user.ts`:
1. Add `import { invalidateKeys, RBAC_KEYS } from "@/features/rbac/rbac-keys";` after the `user.service` import.
2. After `const ROUTE_PATH = "/user/";` add:

```ts
// A new account or a Role change moves account counts in the RBAC chart, Role sheets and RBAC account lists.
const RBAC_ACCOUNT_VIEWS = [RBAC_KEYS.division, RBAC_KEYS.role, RBAC_KEYS.account] as const;
```

3. In `useFormUser`, `create.onSuccess`: after `invalidate();` add `invalidateKeys(qc, RBAC_ACCOUNT_VIEWS);`.
4. In `useActionUser`, `changeRole.onSuccess`: after `invalidate();` add `invalidateKeys(qc, RBAC_ACCOUNT_VIEWS);`.

`updateProfile`, `changeStatus`, `resetPassword` and `hardDelete` keep the user keys only. `rbac-keys.ts` is a key module, not a `.service.ts`, so FS1 allows the import.

- [ ] **Step 11: Run the tests to verify they pass**

Run: `bunx vitest run src/test/rbac src/test/user`
Expected: PASS, every file in `src/test/rbac` (including the unchanged `permission-scopes.test.ts`, `permissions-grouping.test.ts`, `division-form.test.tsx`) and `src/test/user`.
Then run `grep -rn "rbac/position/use.permission-editor\|rbac/position/permission-selection\|rbac/position/components/permissions-dialog\|ResponsePositionListDTO\|RequestPositionPermissionDTO\|position-options" src` — expected: no output.

- [ ] **Step 12: Commit**

```bash
git add apps/web/src/features/rbac apps/web/src/test/rbac apps/web/src/features/user/use.user.ts apps/web/src/test/user/use.user.test.tsx
git commit -m "feat(web): add RBAC Division, Position, Role and account data layer

Refs #109"
```

### Task 16: Pure logic helpers (tree, zoom, access, rank, copy)

**REQUIRED SKILL:** `frontend-type-safety`, `frontend-testing`, `frontend-query-hooks`, `rbac-permissions`

**Files:**
- Create: `apps/web/src/features/rbac/rbac-access.ts`
- Create: `apps/web/src/features/rbac/division/division-tree.ts`
- Create: `apps/web/src/features/rbac/division/chart-zoom.ts`
- Create: `apps/web/src/features/rbac/position/rank-order.ts`
- Modify: `apps/web/src/features/rbac/role/permission-selection.ts` (add `replacePermissionSelection`)
- Modify: `apps/web/src/features/rbac/role/use.permission-editor.ts` (add `copyFrom`, `copiedFrom`, `isCopying`)
- Create: `apps/web/src/test/rbac/rbac-access.test.ts`, `division-tree.test.ts`, `chart-zoom.test.ts`, `rank-order.test.ts`
- Modify: `apps/web/src/test/rbac/permission-selection.test.ts`, `apps/web/src/test/rbac/use.permission-editor.test.tsx`

**Interfaces:**
- Consumes: `ResponseDivisionTreeNodeDTO`, `ResponseDivisionTreeRoleDTO`, `RequestPositionOrderDTO`, `ResponseRoleDTO` (Task 2); `PERMISSIONS`, `PermissionKey` (`@/shared/permissions`); `arrayMove` (`@dnd-kit/sortable`, Task 14); `roleQueries.detail` (Task 15); `permissionDiff` (`role/permission-selection.ts`).
- Produces:
  - `RBAC_READ_PERMISSIONS: readonly PermissionKey[]`; `type RbacAccess = { canView; showRankTab; canManageDivision; canManagePosition; canCreatePosition; canManageRole; canAssignAccount; chartReadOnly }` (all `boolean`); `rbacAccess(perms: readonly string[], isSuperAdmin: boolean): RbacAccess`
  - `type DivisionNode`, `type DivisionRole`, `type FlatDivision`, `type ChartNode`, `type TreeMatch`; `flattenTree`, `findDivision`, `findRole`, `divisionPath`, `validParentOptions`, `sortRoles`, `filterTree`, `collapsibleIds`, `toggleCollapsed`, `toChartNodes`
  - `ZOOM_MIN = 0.4`, `ZOOM_MAX = 1.5`, `ZOOM_STEP = 0.1`, `clampZoom`, `stepZoom`, `fitZoom`, `zoomLabel`
  - `moveRank`, `orderByIds`, `isOrderChanged`, `orderPayload`
  - `replacePermissionSelection(initial, source) → { selected: Set<string>; diff: { added: string[]; removed: string[] } }`
  - `usePermissionEditor(...)` adds `copyFrom(sourceRoleId: string): Promise<void>`, `copiedFrom: ResponseRoleDTO | null`, `isCopying: boolean`

- [ ] **Step 1: Write the failing tests**

Create `apps/web/src/test/rbac/rbac-access.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { PERMISSIONS } from "@/shared/permissions";
import { RBAC_READ_PERMISSIONS, rbacAccess } from "@/features/rbac/rbac-access";

const { divisionManage, positionManage, roleManage, accountAssign } = PERMISSIONS.system;

describe("rbacAccess", () => {
    it("shows an account-assign-only holder a read-only chart with the assign controls and no rank tab", () => {
        expect(rbacAccess([accountAssign], false)).toEqual({
            canView: true,
            showRankTab: false,
            canManageDivision: false,
            canManagePosition: false,
            canCreatePosition: false,
            canManageRole: false,
            canAssignAccount: true,
            chartReadOnly: true,
        });
    });

    it("lets a role:manage holder edit Roles, create Positions and see the rank tab without reordering", () => {
        expect(rbacAccess([roleManage], false)).toEqual({
            canView: true,
            showRankTab: true,
            canManageDivision: false,
            canManagePosition: false,
            canCreatePosition: true,
            canManageRole: true,
            canAssignAccount: false,
            chartReadOnly: false,
        });
    });

    it("lets a position:manage holder reorder ranks and shows the chart read-only", () => {
        const access = rbacAccess([positionManage], false);
        expect(access.showRankTab).toBe(true);
        expect(access.canManagePosition).toBe(true);
        expect(access.canCreatePosition).toBe(true);
        expect(access.chartReadOnly).toBe(true);
    });

    it("lets a division:manage holder edit the chart without the rank tab", () => {
        const access = rbacAccess([divisionManage], false);
        expect(access.canView).toBe(true);
        expect(access.showRankTab).toBe(false);
        expect(access.canManageDivision).toBe(true);
        expect(access.chartReadOnly).toBe(false);
    });

    it("gives nothing to a user without RBAC keys", () => {
        const access = rbacAccess(["inventory:fg:read"], false);
        expect(access.canView).toBe(false);
        expect(access.showRankTab).toBe(false);
        expect(access.canAssignAccount).toBe(false);
        expect(access.chartReadOnly).toBe(true);
    });

    it("passes every check for a system account", () => {
        expect(rbacAccess([], true)).toEqual({
            canView: true,
            showRankTab: true,
            canManageDivision: true,
            canManagePosition: true,
            canCreatePosition: true,
            canManageRole: true,
            canAssignAccount: true,
            chartReadOnly: false,
        });
    });

    it("lists exactly the four READ_ANY keys", () => {
        expect([...RBAC_READ_PERMISSIONS].sort()).toEqual([accountAssign, divisionManage, positionManage, roleManage].sort());
    });
});
```

Create `apps/web/src/test/rbac/division-tree.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import {
    collapsibleIds,
    divisionPath,
    filterTree,
    findDivision,
    findRole,
    flattenTree,
    sortRoles,
    toChartNodes,
    toggleCollapsed,
    validParentOptions,
    type DivisionNode,
    type DivisionRole,
} from "@/features/rbac/division/division-tree";

const role = (id: string, division: string, position: string, rank: number | null, accounts: number, isSystem = false): DivisionRole => ({
    id,
    slug: id,
    name: `${division} · ${position}`,
    position: { id: `p-${position}`, name: position, slug: position.toLowerCase(), rank, is_system: isSystem, is_cross_division: false },
    account_count: accounts,
});
const node = (id: string, name: string, parent: string | null, roles: DivisionRole[] = [], children: DivisionNode[] = []): DivisionNode => ({
    id, name, slug: id, parent_id: parent, roles, children,
});

const TREE: DivisionNode[] = [
    node("operasi", "Operasi", null, [role("operasi-manager", "Operasi", "Manager", 2, 1)], [
        node("produksi", "Produksi", "operasi", [role("produksi-kepala", "Produksi", "Kepala Unit", 3, 2)], [
            node("mixing", "Mixing", "produksi", [role("mixing-staff", "Mixing", "Staff", 4, 3)]),
            node("filling", "Filling", "produksi", [
                role("filling-staff", "Filling", "Staff", 4, 0),
                role("filling-kepala", "Filling", "Kepala Unit", 3, 1),
            ]),
        ]),
        node("pengadaan", "Pengadaan", "operasi", [], [node("impor", "Impor", "pengadaan")]),
    ]),
    node("system", "System", null, [
        role("superadmin", "System", "Super Admin", null, 0, true),
        role("developer", "System", "Developer", null, 1, true),
    ]),
];

const ids = (nodes: DivisionNode[]) => flattenTree(nodes).map((division) => division.id);

describe("flattenTree, findDivision, findRole, divisionPath", () => {
    it("flattens depth-first with depth and name path", () => {
        expect(flattenTree(TREE).map((d) => [d.id, d.depth, d.path.join(" / ")])).toEqual([
            ["operasi", 0, "Operasi"],
            ["produksi", 1, "Operasi / Produksi"],
            ["mixing", 2, "Operasi / Produksi / Mixing"],
            ["filling", 2, "Operasi / Produksi / Filling"],
            ["pengadaan", 1, "Operasi / Pengadaan"],
            ["impor", 2, "Operasi / Pengadaan / Impor"],
            ["system", 0, "System"],
        ]);
    });

    it("finds a Division, a Role with its Division, and a path", () => {
        expect(findDivision(TREE, "impor")?.name).toBe("Impor");
        expect(findDivision(TREE, "missing")).toBeUndefined();
        const hit = findRole(TREE, "filling-kepala");
        expect(hit?.role.position.name).toBe("Kepala Unit");
        expect(hit?.division.id).toBe("filling");
        expect(findRole(TREE, "missing")).toBeUndefined();
        expect(divisionPath(TREE, "filling")).toEqual(["Operasi", "Produksi", "Filling"]);
        expect(divisionPath(TREE, "missing")).toEqual([]);
    });
});

describe("validParentOptions", () => {
    it("excludes the Division itself and every descendant", () => {
        expect(validParentOptions(TREE, "produksi").map((option) => option.value)).toEqual(["operasi", "pengadaan", "impor", "system"]);
    });

    it("labels each option with the full path", () => {
        expect(validParentOptions(TREE, "produksi").find((option) => option.value === "impor")?.label).toBe("Operasi / Pengadaan / Impor");
    });

    it("offers every active Division for a new Division or an unknown id", () => {
        expect(validParentOptions(TREE, null)).toHaveLength(7);
        expect(validParentOptions(TREE, "missing")).toHaveLength(7);
    });

    it("never offers a hidden Division because the tree holds active Divisions only", () => {
        const withoutHidden = TREE.filter((division) => division.id !== "system");
        expect(validParentOptions(withoutHidden, "mixing").map((option) => option.value)).not.toContain("system");
    });
});

describe("sortRoles", () => {
    it("puts system Roles first, then rank ascending, then Positions without rank, then name", () => {
        const roles = [
            role("c", "X", "Staff", 4, 0),
            role("d", "X", "Tanpa Rank", null, 0),
            role("a", "X", "Super Admin", null, 0, true),
            role("b", "X", "Manager", 2, 0),
            role("e", "X", "Developer", null, 0, true),
        ];
        expect(sortRoles(roles).map((r) => r.id)).toEqual(["e", "a", "b", "c", "d"]);
        expect(roles.map((r) => r.id)).toEqual(["c", "d", "a", "b", "e"]);
    });
});

describe("filterTree", () => {
    it("keeps the matching Roles' Divisions and their ancestors, case-insensitive", () => {
        const result = filterTree(TREE, "  KEPALA ");
        expect(ids(result.nodes)).toEqual(["operasi", "produksi", "filling"]);
        expect([...result.roleIds].sort()).toEqual(["filling-kepala", "produksi-kepala"]);
        expect(result.divisionIds.size).toBe(0);
    });

    it("matches Division names", () => {
        const result = filterTree(TREE, "impor");
        expect(ids(result.nodes)).toEqual(["operasi", "pengadaan", "impor"]);
        expect([...result.divisionIds]).toEqual(["impor"]);
    });

    it("keeps Roles found by the account search", () => {
        const result = filterTree(TREE, "budi", new Set(["mixing-staff"]));
        expect(ids(result.nodes)).toEqual(["operasi", "produksi", "mixing"]);
        expect([...result.roleIds]).toEqual(["mixing-staff"]);
    });

    it("returns the full tree for an empty term and nothing for no match", () => {
        const all = filterTree(TREE, "  ");
        expect(all.nodes).toEqual(TREE);
        expect(all.roleIds.size + all.divisionIds.size).toBe(0);
        expect(filterTree(TREE, "zzz").nodes).toEqual([]);
    });
});

describe("collapse state", () => {
    it("lists every Division that has children", () => {
        expect([...collapsibleIds(TREE)].sort()).toEqual(["operasi", "pengadaan", "produksi"]);
    });

    it("toggles one id without changing the input set", () => {
        const start = new Set(["produksi"]);
        expect([...toggleCollapsed(start, "pengadaan")].sort()).toEqual(["pengadaan", "produksi"]);
        expect([...toggleCollapsed(start, "produksi")]).toEqual([]);
        expect([...start]).toEqual(["produksi"]);
    });
});

describe("toChartNodes", () => {
    it("adds counts, sorts Roles and hides the children of a collapsed Division", () => {
        const [operasi, system] = toChartNodes(TREE, new Set(["produksi"]));
        expect(operasi?.depth).toBe(0);
        expect(operasi?.childCount).toBe(2);
        expect(operasi?.descendantCount).toBe(5);
        expect(operasi?.accountCount).toBe(1);
        const produksi = operasi?.children[0];
        expect(produksi?.collapsed).toBe(true);
        expect(produksi?.children).toEqual([]);
        expect(produksi?.childCount).toBe(2);
        expect(produksi?.descendantCount).toBe(2);
        expect(system?.roles.map((r) => r.id)).toEqual(["developer", "superadmin"]);
        expect(system?.accountCount).toBe(1);
    });

    it("sorts Roles inside a visible child by rank", () => {
        const filling = toChartNodes(TREE, new Set())[0]?.children[0]?.children[1];
        expect(filling?.id).toBe("filling");
        expect(filling?.roles.map((r) => r.id)).toEqual(["filling-kepala", "filling-staff"]);
        expect(filling?.depth).toBe(2);
    });
});
```

Create `apps/web/src/test/rbac/chart-zoom.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { clampZoom, fitZoom, stepZoom, ZOOM_MAX, ZOOM_MIN, zoomLabel } from "@/features/rbac/division/chart-zoom";

describe("chart zoom", () => {
    it("steps by 10 percent and stays inside the limits", () => {
        expect(stepZoom(1, 1)).toBe(1.1);
        expect(stepZoom(1, -1)).toBe(0.9);
        expect(stepZoom(ZOOM_MAX, 1)).toBe(ZOOM_MAX);
        expect(stepZoom(ZOOM_MIN, -1)).toBe(ZOOM_MIN);
        expect(stepZoom(0.7000000001, 1)).toBe(0.8);
    });

    it("clamps any value", () => {
        expect(clampZoom(0.1)).toBe(ZOOM_MIN);
        expect(clampZoom(3)).toBe(ZOOM_MAX);
        expect(clampZoom(0.456)).toBe(0.46);
    });

    it("fits the content inside the viewport, never above 100 percent", () => {
        expect(fitZoom({ viewportWidth: 800, viewportHeight: 600, contentWidth: 1600, contentHeight: 600 })).toBe(0.5);
        expect(fitZoom({ viewportWidth: 912, viewportHeight: 2000, contentWidth: 2000, contentHeight: 600 })).toBe(0.45);
        expect(fitZoom({ viewportWidth: 1000, viewportHeight: 800, contentWidth: 500, contentHeight: 400 })).toBe(1);
        expect(fitZoom({ viewportWidth: 300, viewportHeight: 300, contentWidth: 3000, contentHeight: 3000 })).toBe(ZOOM_MIN);
        expect(fitZoom({ viewportWidth: 300, viewportHeight: 300, contentWidth: 0, contentHeight: 0 })).toBe(1);
    });

    it("formats a percent label", () => {
        expect(zoomLabel(0.9)).toBe("90%");
        expect(zoomLabel(1.1)).toBe("110%");
    });
});
```

Create `apps/web/src/test/rbac/rank-order.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { isOrderChanged, moveRank, orderByIds, orderPayload } from "@/features/rbac/position/rank-order";

const a = { id: "a", name: "A" };
const b = { id: "b", name: "B" };
const c = { id: "c", name: "C" };

describe("rank order", () => {
    it("moves one id to the position of another without changing the input", () => {
        const ids = ["a", "b", "c"];
        expect(moveRank(ids, "c", "a")).toEqual(["c", "a", "b"]);
        expect(moveRank(ids, "a", "c")).toEqual(["b", "c", "a"]);
        expect(moveRank(ids, "a", "a")).toEqual(["a", "b", "c"]);
        expect(moveRank(ids, "x", "a")).toEqual(["a", "b", "c"]);
        expect(ids).toEqual(["a", "b", "c"]);
    });

    it("applies a draft id order, drops removed ids and appends new items", () => {
        expect(orderByIds([a, b, c], null)).toEqual([a, b, c]);
        expect(orderByIds([a, b, c], ["c", "x", "a"])).toEqual([c, a, b]);
    });

    it("detects an order change", () => {
        expect(isOrderChanged([a, b, c], [a, b, c])).toBe(false);
        expect(isOrderChanged([a, b, c], [b, a, c])).toBe(true);
        expect(isOrderChanged([a, b, c], [a, b])).toBe(true);
    });

    it("builds the PUT /rbac/positions/order payload", () => {
        expect(orderPayload([c, a, b])).toEqual({ ids: ["c", "a", "b"] });
    });
});
```

Append to `apps/web/src/test/rbac/permission-selection.test.ts` (change the import line to `import { permissionDiff, replacePermissionSelection, togglePermissionScope } from "@/features/rbac/role/permission-selection";`):

```ts
describe("copy from another Role", () => {
    test("replaces the selection with the source keys and reports the diff against the saved set", () => {
        const initial = new Set(["a", "b"]);
        const result = replacePermissionSelection(initial, ["b", "c", "c"]);
        expect([...result.selected].sort()).toEqual(["b", "c"]);
        expect(result.diff).toEqual({ added: ["c"], removed: ["a"] });
        expect([...initial].sort()).toEqual(["a", "b"]);
    });

    test("an empty source clears the selection", () => {
        const result = replacePermissionSelection(new Set(["a"]), []);
        expect(result.selected.size).toBe(0);
        expect(result.diff).toEqual({ added: [], removed: ["a"] });
    });
});
```

Append inside the `describe("usePermissionEditor", ...)` block of `apps/web/src/test/rbac/use.permission-editor.test.tsx`:

```tsx
    test("copyFrom replaces the selection with the source Role keys and records the source", async () => {
        const { result } = renderHook(() => usePermissionEditor({ open: true, role }), { wrapper: makeWrapper() });
        await waitFor(() => expect(result.current.isInitialized).toBe(true));

        await act(async () => { await result.current.copyFrom("r2"); });

        expect(detailMock).toHaveBeenCalledWith("r2");
        expect(result.current.selected).toEqual(new Set(["b", "c"]));
        expect(result.current.diff).toEqual({ added: ["b", "c"], removed: ["a"] });
        expect(result.current.copiedFrom?.id).toBe("r2");
        expect(result.current.isCopying).toBe(false);
        expect(result.current.canSave).toBe(true);
        expect(mutateMock).not.toHaveBeenCalled();
    });

    test("copyFrom ignores a system Role and the Role itself", async () => {
        detailMock.mockImplementation(async (id: string) => (id === "r1" ? role : makeRole(id, [], true)));
        const { result } = renderHook(() => usePermissionEditor({ open: true, role }), { wrapper: makeWrapper() });
        await waitFor(() => expect(result.current.isInitialized).toBe(true));

        await act(async () => { await result.current.copyFrom("developer"); });
        expect(result.current.selected).toEqual(new Set(["a"]));
        expect(result.current.copiedFrom).toBeNull();

        await act(async () => { await result.current.copyFrom("r1"); });
        expect(detailMock.mock.calls.filter(([id]) => id === "r1")).toHaveLength(1);
        expect(result.current.selected).toEqual(new Set(["a"]));
    });

    test("closing the editor clears the copy source", async () => {
        const wrapper = makeWrapper();
        const { result, rerender } = renderHook(({ open }) => usePermissionEditor({ open, role }), { wrapper, initialProps: { open: true } });
        await waitFor(() => expect(result.current.isInitialized).toBe(true));
        await act(async () => { await result.current.copyFrom("r2"); });
        expect(result.current.copiedFrom?.id).toBe("r2");
        rerender({ open: false });
        await waitFor(() => expect(result.current.copiedFrom).toBeNull());
    });
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `bunx vitest run src/test/rbac/rbac-access.test.ts src/test/rbac/division-tree.test.ts src/test/rbac/chart-zoom.test.ts src/test/rbac/rank-order.test.ts src/test/rbac/permission-selection.test.ts src/test/rbac/use.permission-editor.test.tsx`
Expected: FAIL — modules `rbac-access`, `division-tree`, `chart-zoom`, `rank-order` not found; `replacePermissionSelection` not exported; `result.current.copyFrom` is not a function.

- [ ] **Step 3: Write the access helper**

Create `apps/web/src/features/rbac/rbac-access.ts`:

```ts
import { PERMISSIONS, type PermissionKey } from "@/shared/permissions";

/** Same keys as BE `READ_ANY` (spec §8). Holding one opens /settings and the Bagan tab. */
export const RBAC_READ_PERMISSIONS: readonly PermissionKey[] = [
    PERMISSIONS.system.divisionManage,
    PERMISSIONS.system.positionManage,
    PERMISSIONS.system.roleManage,
    PERMISSIONS.system.accountAssign,
];

export type RbacAccess = {
    /** Any READ_ANY key: the page and the Bagan tab show. */
    canView: boolean;
    /** "Posisi & Rank" tab: position:manage or role:manage. */
    showRankTab: boolean;
    canManageDivision: boolean;
    /** Reorder ranks, rename, toggle cross-division, delete Positions. */
    canManagePosition: boolean;
    /** POST /rbac/positions accepts position:manage or role:manage. */
    canCreatePosition: boolean;
    canManageRole: boolean;
    canAssignAccount: boolean;
    /** No Division or Role edit control on the chart and its sheets. */
    chartReadOnly: boolean;
};

/**
 * Tab and control visibility for the RBAC page. UX only: the BE gate is the boundary.
 * `isSuperAdmin` comes from `isSuperAdminAtom` (is_system, wildcard, or super-admin role).
 */
export function rbacAccess(perms: readonly string[], isSuperAdmin: boolean): RbacAccess {
    const has = (key: PermissionKey) => isSuperAdmin || perms.includes(key);
    const division = has(PERMISSIONS.system.divisionManage);
    const position = has(PERMISSIONS.system.positionManage);
    const role = has(PERMISSIONS.system.roleManage);
    const assign = has(PERMISSIONS.system.accountAssign);
    return {
        canView: division || position || role || assign,
        showRankTab: position || role,
        canManageDivision: division,
        canManagePosition: position,
        canCreatePosition: position || role,
        canManageRole: role,
        canAssignAccount: assign,
        chartReadOnly: !division && !role,
    };
}
```

- [ ] **Step 4: Write the tree and zoom helpers**

Create `apps/web/src/features/rbac/division/division-tree.ts`:

```ts
import type {
    ResponseDivisionTreeNodeDTO,
    ResponseDivisionTreeRoleDTO,
} from "@erp/shared/rbac/division/division.schema";

export type DivisionNode = ResponseDivisionTreeNodeDTO;
export type DivisionRole = ResponseDivisionTreeRoleDTO;

export type FlatDivision = {
    id: string;
    name: string;
    slug: string;
    parent_id: string | null;
    depth: number;
    /** Division names from the root to this Division. */
    path: string[];
};

export type ChartNode = {
    id: string;
    name: string;
    slug: string;
    parent_id: string | null;
    depth: number;
    roles: DivisionRole[];
    /** Accounts in this Division's own Roles. */
    accountCount: number;
    childCount: number;
    descendantCount: number;
    collapsed: boolean;
    /** Empty when `collapsed`. */
    children: ChartNode[];
};

export type TreeMatch = {
    nodes: DivisionNode[];
    divisionIds: Set<string>;
    roleIds: Set<string>;
};

const normalize = (value: string) => value.trim().toLocaleLowerCase("id");

export function flattenTree(nodes: readonly DivisionNode[], depth = 0, parentPath: readonly string[] = []): FlatDivision[] {
    return nodes.flatMap((node) => {
        const path = [...parentPath, node.name];
        return [
            { id: node.id, name: node.name, slug: node.slug, parent_id: node.parent_id, depth, path },
            ...flattenTree(node.children, depth + 1, path),
        ];
    });
}

export function findDivision(nodes: readonly DivisionNode[], id: string): DivisionNode | undefined {
    for (const node of nodes) {
        if (node.id === id) return node;
        const hit = findDivision(node.children, id);
        if (hit) return hit;
    }
    return undefined;
}

export function findRole(nodes: readonly DivisionNode[], roleId: string): { role: DivisionRole; division: DivisionNode } | undefined {
    for (const node of nodes) {
        const role = node.roles.find((candidate) => candidate.id === roleId);
        if (role) return { role, division: node };
        const hit = findRole(node.children, roleId);
        if (hit) return hit;
    }
    return undefined;
}

export function divisionPath(nodes: readonly DivisionNode[], id: string): string[] {
    return flattenTree(nodes).find((division) => division.id === id)?.path ?? [];
}

const descendantIds = (node: DivisionNode): string[] =>
    node.children.flatMap((child) => [child.id, ...descendantIds(child)]);

/**
 * Parent choices for a Division: every Division in the tree except the Division itself
 * and its descendants (a cycle). The tree holds active Divisions only, so hidden ones never appear.
 */
export function validParentOptions(nodes: readonly DivisionNode[], divisionId: string | null): { value: string; label: string }[] {
    const self = divisionId ? findDivision(nodes, divisionId) : undefined;
    const excluded = new Set(self ? [self.id, ...descendantIds(self)] : []);
    return flattenTree(nodes)
        .filter((division) => !excluded.has(division.id))
        .map((division) => ({ value: division.id, label: division.path.join(" / ") }));
}

const rankKey = (role: DivisionRole): number =>
    role.position.is_system ? -1 : role.position.rank ?? Number.MAX_SAFE_INTEGER;

/** System Roles first, then Position rank (1 = highest), then Positions without rank, then name. */
export function sortRoles(roles: readonly DivisionRole[]): DivisionRole[] {
    return [...roles].sort((a, b) => rankKey(a) - rankKey(b) || a.position.name.localeCompare(b.position.name, "id"));
}

/**
 * Keep a Division when its name matches, one of its Roles matches (Role name, Position name,
 * or a Role id from the account search), or a descendant is kept. Ancestors stay so the path is visible.
 */
export function filterTree(nodes: readonly DivisionNode[], term: string, extraRoleIds: ReadonlySet<string> = new Set()): TreeMatch {
    const query = normalize(term);
    const divisionIds = new Set<string>();
    const roleIds = new Set<string>();
    if (!query) return { nodes: [...nodes], divisionIds, roleIds };

    const visit = (node: DivisionNode): DivisionNode | null => {
        const selfMatch = normalize(node.name).includes(query);
        if (selfMatch) divisionIds.add(node.id);
        const roleMatch = node.roles.filter((role) =>
            normalize(role.name).includes(query) || normalize(role.position.name).includes(query) || extraRoleIds.has(role.id));
        roleMatch.forEach((role) => roleIds.add(role.id));
        const children = node.children.map(visit).filter((child): child is DivisionNode => child !== null);
        return selfMatch || roleMatch.length > 0 || children.length > 0 ? { ...node, children } : null;
    };

    return { nodes: nodes.map(visit).filter((node): node is DivisionNode => node !== null), divisionIds, roleIds };
}

/** Ids of every Division that has sub-divisions ("Lipat semua"). */
export function collapsibleIds(nodes: readonly DivisionNode[]): Set<string> {
    return new Set(flattenTree(nodes).filter((division) => (findDivision(nodes, division.id)?.children.length ?? 0) > 0).map((division) => division.id));
}

export function toggleCollapsed(collapsed: ReadonlySet<string>, id: string): Set<string> {
    const next = new Set(collapsed);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
}

/** Layout data for the canvas and the mobile list. */
export function toChartNodes(nodes: readonly DivisionNode[], collapsed: ReadonlySet<string>, depth = 0): ChartNode[] {
    return nodes.map((node) => {
        const isCollapsed = collapsed.has(node.id) && node.children.length > 0;
        return {
            id: node.id,
            name: node.name,
            slug: node.slug,
            parent_id: node.parent_id,
            depth,
            roles: sortRoles(node.roles),
            accountCount: node.roles.reduce((sum, role) => sum + role.account_count, 0),
            childCount: node.children.length,
            descendantCount: descendantIds(node).length,
            collapsed: isCollapsed,
            children: isCollapsed ? [] : toChartNodes(node.children, collapsed, depth + 1),
        };
    });
}
```

Create `apps/web/src/features/rbac/division/chart-zoom.ts`:

```ts
export const ZOOM_MIN = 0.4;
export const ZOOM_MAX = 1.5;
export const ZOOM_STEP = 0.1;

const round = (value: number) => Math.round(value * 100) / 100;

export function clampZoom(value: number): number {
    return round(Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, value)));
}

export function stepZoom(current: number, direction: 1 | -1): number {
    return clampZoom(current + direction * ZOOM_STEP);
}

/** Largest zoom (≤ 100%, floored to whole percent) that shows the whole chart in the viewport. */
export function fitZoom(size: { viewportWidth: number; viewportHeight: number; contentWidth: number; contentHeight: number }): number {
    if (size.contentWidth <= 0 || size.contentHeight <= 0) return 1;
    const ratio = Math.min(1, size.viewportWidth / size.contentWidth, size.viewportHeight / size.contentHeight);
    return clampZoom(Math.floor(ratio * 100) / 100);
}

export function zoomLabel(zoom: number): string {
    return `${Math.round(zoom * 100)}%`;
}
```

- [ ] **Step 5: Write the rank and copy helpers, and extend the editor**

Create `apps/web/src/features/rbac/position/rank-order.ts`:

```ts
import { arrayMove } from "@dnd-kit/sortable";
import type { RequestPositionOrderDTO } from "@erp/shared/rbac/position/position.schema";

type Ranked = { id: string };

/** Move `activeId` to the index of `overId` (drag end). Unknown or equal ids keep the order. */
export function moveRank(ids: readonly string[], activeId: string, overId: string): string[] {
    const from = ids.indexOf(activeId);
    const to = ids.indexOf(overId);
    if (from < 0 || to < 0 || from === to) return [...ids];
    return arrayMove([...ids], from, to);
}

/** Apply a draft id order to the server list. Removed ids drop out; new items go last. */
export function orderByIds<T extends Ranked>(items: readonly T[], ids: readonly string[] | null): T[] {
    if (!ids) return [...items];
    const byId = new Map(items.map((item) => [item.id, item] as const));
    const ordered = ids.flatMap((id) => {
        const item = byId.get(id);
        return item ? [item] : [];
    });
    const seen = new Set(ordered.map((item) => item.id));
    return [...ordered, ...items.filter((item) => !seen.has(item.id))];
}

export function isOrderChanged(original: readonly Ranked[], current: readonly Ranked[]): boolean {
    return original.length !== current.length || original.some((item, index) => item.id !== current[index]?.id);
}

export function orderPayload(items: readonly Ranked[]): RequestPositionOrderDTO {
    return { ids: items.map((item) => item.id) };
}
```

Append to `apps/web/src/features/rbac/role/permission-selection.ts`:

```ts
/** "Salin dari Jabatan…": the selection becomes the source Role keys. The diff is against the saved set. */
export function replacePermissionSelection(initial: ReadonlySet<string>, source: readonly string[]) {
    const selected = new Set(source);
    return { selected, diff: permissionDiff(initial, selected) };
}
```

In `apps/web/src/features/rbac/role/use.permission-editor.ts`:

1. Replace the first three import lines with:

```ts
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { skipToken, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import { errorAtom } from "@/shared/store";
import type { ResponseRoleDTO } from "@erp/shared/rbac/role/role.schema";
```

2. Replace `import { permissionDiff, togglePermissionScope } from "./permission-selection";` with `import { permissionDiff, replacePermissionSelection, togglePermissionScope } from "./permission-selection";`.

3. After `const { updatePermissions } = useFormRole();` add:

```ts
    const qc = useQueryClient();
    const setError = useSetAtom(errorAtom);
    const [copiedFrom, setCopiedFrom] = useState<ResponseRoleDTO | null>(null);
    const [isCopying, setIsCopying] = useState(false);
```

4. In the `if (!open) { ... }` branch of the `useEffect`, add `setCopiedFrom(null);` before `return;`.

5. After the `retry` callback add:

```ts
    // Load the source Role fresh (GET /rbac/roles/:id), then replace the selection. Nothing is saved here.
    const copyFrom = useCallback(async (sourceId: string) => {
        if (!role || sourceId === role.id || initializedKey.current !== role.id) return;
        setIsCopying(true);
        try {
            const source = await qc.fetchQuery(roleQueries.detail(sourceId));
            if (source.position.is_system) {
                setError({ message: "Jabatan sistem memakai akses penuh otomatis dan tidak bisa disalin." });
                return;
            }
            setSelected(replacePermissionSelection(initial, source.permissions).selected);
            setCopiedFrom(source);
        } catch (error) {
            setError({ message: error instanceof Error && error.message ? error.message : "Gagal memuat hak akses jabatan sumber" });
        } finally {
            setIsCopying(false);
        }
    }, [initial, qc, role, setError]);
```

6. Add `copyFrom, copiedFrom, isCopying,` to the returned object, after `updatePermissions,`.

- [ ] **Step 6: Run the tests to verify they pass**

Run: `bunx vitest run src/test/rbac`
Expected: PASS, every file.

- [ ] **Step 7: Commit**

```bash
git add apps/web/src/features/rbac apps/web/src/test/rbac
git commit -m "feat(web): add RBAC tree, zoom, access, rank and copy helpers

Refs #109"
```

### Task 17: "Posisi & Rank" tab

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-type-safety`, `rbac-permissions`

**Files:**
- Create: `apps/web/src/features/rbac/position/components/rank-panel.tsx`
- Create: `apps/web/src/features/rbac/position/components/rank-item.tsx`
- Create: `apps/web/src/features/rbac/position/components/position-rename-dialog.tsx`
- Modify: `apps/web/src/features/rbac/components/index.tsx` (mount the tab for browser checks; Task 20 writes the final page)

**Interfaces:**
- Consumes: `usePositions`, `useFormPosition`, `useActionPositionOrder`, `useActionPosition` (Task 15); `apiErrorCode`, `POSITION_ORDER_STALE` (Task 15); `moveRank`, `orderByIds`, `isOrderChanged`, `orderPayload`, `RbacAccess`, `rbacAccess` (Task 16); `RequestPositionSchema`, `ResponsePositionDTO` (Task 2); `ConfirmDialog` (`@/components/ui/dialog/dialog.confirm`); `Form`, `InputForm` (`@/components/ui/form/*`), `handleApiFormError` (`@/lib/utils/error`), `ApiClientError` (`@/lib/api`).
- Produces: `RankPanel({ access }: { access: RbacAccess })`; `RankItem({ position, rank, canReorder })`; `PositionRenameDialog({ position, open, onOpenChange })`.

Presentation task: no new component unit test (testing policy). The reorder, payload and stale-order logic is tested in Tasks 15–16. Verify in the browser.

- [ ] **Step 1: Read the design references**

Read `docs/DESIGN.md` (§ Komponen, DS-N01–N05, DS-A01–A05) and `apps/web/src/features/rbac/role/components/permissions-dialog.tsx` (header, empty and error block classes). Reuse those class names.

- [ ] **Step 2: Write the rename dialog and the sortable row**

`handleApiFormError` maps only 400/422 bodies with `details` (`apps/web/src/lib/utils/error.ts:75-79`) and returns `false` for a 409. The dialog therefore puts a 409 duplicate name on the `name` field itself. `useFormPosition().update` also shows the API message as a toast (Task 15); the field error keeps the message next to the input while the toast fades.

Create `apps/web/src/features/rbac/position/components/position-rename-dialog.tsx`:

```tsx
import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { z } from "zod";
import { Pencil } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form/main";
import { InputForm } from "@/components/ui/form/input";
import { ApiClientError } from "@/lib/api";
import { handleApiFormError } from "@/lib/utils/error";
import { RequestPositionSchema, type ResponsePositionDTO } from "@erp/shared/rbac/position/position.schema";
import { useFormPosition } from "../use.position";

// Same name rules as create (RbacEntityNameSchema via the shared request schema).
const RenameSchema = RequestPositionSchema.pick({ name: true });
type RenameInput = z.input<typeof RenameSchema>;
type RenameOutput = z.output<typeof RenameSchema>;

/** "Ubah nama" for a non-system Position. PATCH /rbac/positions/:id { name }. Render inside `<Can perm={positionManage}>`. */
export function PositionRenameDialog({ position, open, onOpenChange }: {
    position: ResponsePositionDTO;
    open: boolean;
    onOpenChange: (open: boolean) => void;
}) {
    const { update } = useFormPosition();
    const form = useForm<RenameInput, unknown, RenameOutput>({
        resolver: zodResolver(RenameSchema),
        defaultValues: { name: position.name },
    });
    const { reset } = form;

    useEffect(() => {
        if (open) reset({ name: position.name });
    }, [open, position.name, reset]);

    const onSubmit = async (values: RenameOutput) => {
        if (values.name === position.name) {
            onOpenChange(false);
            return;
        }
        try {
            await update.mutateAsync({ id: position.id, body: { name: values.name } });
            onOpenChange(false);
        } catch (error) {
            if (handleApiFormError(error, form.setError)) return;
            if (error instanceof ApiClientError && error.status === 409) {
                form.setError("name", { type: "server", message: error.message || "Nama posisi sudah dipakai" });
            }
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-sm">
                <DialogHeader className="flex flex-row items-center gap-3 text-left">
                    <div className="rounded-md bg-primary/10 p-2.5">
                        <Pencil className="size-5 text-primary" aria-hidden />
                    </div>
                    <div>
                        <DialogTitle className="text-base font-bold text-foreground">Ubah Nama Posisi</DialogTitle>
                        <DialogDescription className="text-[11px]">
                            Nama baru tampil di semua jabatan yang memakai posisi ini ({position.role_count} jabatan).
                        </DialogDescription>
                    </div>
                </DialogHeader>
                <Form methods={form} onSubmit={form.handleSubmit(onSubmit)}>
                    <div className="flex flex-col gap-3 py-2">
                        <InputForm
                            required
                            control={form.control}
                            name="name"
                            label="NAMA POSISI"
                            placeholder="Contoh: Kepala Unit"
                            error={form.formState.errors.name}
                        />
                    </div>
                    <DialogFooter className="mt-4 gap-2 sm:gap-0">
                        <Button variant="outline" size="sm" type="button" onClick={() => onOpenChange(false)}>Batal</Button>
                        <Button size="sm" type="submit" variant="success" disabled={update.isPending} className="font-bold">
                            {update.isPending ? "Menyimpan..." : "Simpan"}
                        </Button>
                    </DialogFooter>
                </Form>
            </DialogContent>
        </Dialog>
    );
}
```

Create `apps/web/src/features/rbac/position/components/rank-item.tsx`:

```tsx
import { useState } from "react";
import { useSortable } from "@dnd-kit/sortable";
import { GripVertical, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { cn } from "@/lib/utils";
import type { ResponsePositionDTO } from "@erp/shared/rbac/position/position.schema";
import { useActionPosition, useFormPosition } from "../use.position";
import { PositionRenameDialog } from "./position-rename-dialog";

export function RankItem({ position, rank, canReorder }: {
    position: ResponsePositionDTO;
    rank: number;
    canReorder: boolean;
}) {
    const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
        id: position.id,
        disabled: !canReorder,
    });
    const { update } = useFormPosition();
    const { remove } = useActionPosition();
    const [renameOpen, setRenameOpen] = useState(false);
    const switchId = `position-cross-${position.id}`;
    const inUse = position.role_count > 0;
    const style = {
        transform: transform ? `translate3d(${Math.round(transform.x)}px, ${Math.round(transform.y)}px, 0)` : undefined,
        transition,
    };

    return (
        <li
            ref={setNodeRef}
            style={style}
            className={cn(
                "relative flex flex-wrap items-center gap-3 rounded-md border bg-card p-3",
                isDragging ? "border-primary shadow-elevated" : "border-border",
            )}
        >
            {canReorder && (
                <Button
                    ref={setActivatorNodeRef}
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="cursor-grab touch-none active:cursor-grabbing"
                    aria-label={`Ubah urutan ${position.name}`}
                    {...attributes}
                    {...listeners}
                >
                    <GripVertical className="size-4" aria-hidden />
                </Button>
            )}
            <span className="w-8 text-center font-mono text-sm font-bold tabular-nums text-foreground">
                <span className="sr-only">Rank </span>{rank}
            </span>
            <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold text-foreground">{position.name}</p>
                <p className="text-[11px] text-muted-foreground tabular-nums">{position.role_count} jabatan memakai posisi ini</p>
            </div>
            {position.is_cross_division && (
                <span className="rounded-full border border-info/25 bg-info/10 px-2 py-0.5 text-[9px] font-black uppercase tracking-widest text-info">
                    Lintas divisi
                </span>
            )}
            <Can perm={PERMISSIONS.system.positionManage}>
                <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 border-info/25 text-xs text-info hover:bg-info/10"
                    aria-label={`Ubah nama posisi ${position.name}`}
                    onClick={() => setRenameOpen(true)}
                >
                    <Pencil className="size-3.5" aria-hidden />
                    Ubah nama
                </Button>
                <PositionRenameDialog position={position} open={renameOpen} onOpenChange={setRenameOpen} />
                <div className="flex items-center gap-2">
                    <Switch
                        id={switchId}
                        checked={position.is_cross_division}
                        disabled={update.isPending}
                        onCheckedChange={(checked) => update.mutate({ id: position.id, body: { is_cross_division: checked } })}
                    />
                    <Label htmlFor={switchId} className="text-xs text-muted-foreground">Lintas divisi</Label>
                </div>
                {inUse ? (
                    <Tooltip>
                        <TooltipTrigger asChild>
                            <span tabIndex={0} className="rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                                <Button type="button" variant="outline" size="icon" disabled aria-label={`Hapus posisi ${position.name} tidak tersedia`}>
                                    <Trash2 className="size-4" aria-hidden />
                                </Button>
                            </span>
                        </TooltipTrigger>
                        <TooltipContent side="top">Posisi masih dipakai jabatan</TooltipContent>
                    </Tooltip>
                ) : (
                    <ConfirmDialog
                        title="Hapus Posisi"
                        description={`Hapus posisi "${position.name}"? Posisi yang sudah dihapus tidak bisa dikembalikan.`}
                        confirmLabel="Hapus"
                        variant="destructive"
                        onConfirm={async () => { await remove.mutateAsync(position.id); }}
                        trigger={
                            <Button
                                type="button"
                                variant="outline"
                                size="icon"
                                aria-label={`Hapus posisi ${position.name}`}
                                className="border-destructive/25 text-destructive hover:bg-destructive/10"
                            >
                                <Trash2 className="size-4" aria-hidden />
                            </Button>
                        }
                    />
                )}
            </Can>
        </li>
    );
}
```

- [ ] **Step 3: Write the panel**

Create `apps/web/src/features/rbac/position/components/rank-panel.tsx`:

```tsx
import { useMemo, useState } from "react";
import {
    closestCenter,
    DndContext,
    KeyboardSensor,
    PointerSensor,
    useSensor,
    useSensors,
    type Announcements,
    type DragEndEvent,
    type UniqueIdentifier,
} from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { AlertTriangle, Plus, RotateCcw, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { InputGroup, InputGroupInput } from "@/components/ui/input-group";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { RequestPositionSchema } from "@erp/shared/rbac/position/position.schema";
import type { RbacAccess } from "../../rbac-access";
import { apiErrorCode, POSITION_ORDER_STALE } from "../../rbac-error";
import { isOrderChanged, moveRank, orderByIds, orderPayload } from "../rank-order";
import { useActionPositionOrder, useFormPosition, usePositions } from "../use.position";
import { RankItem } from "./rank-item";

const KEYBOARD_HELP = "Tekan Spasi untuk mengangkat posisi. Pakai panah atas atau bawah untuk memindah. Tekan Spasi lagi untuk melepas, atau Escape untuk batal.";

export function RankPanel({ access }: { access: RbacAccess }) {
    const { positions, isLoading, isError, refetch } = usePositions();
    const { create } = useFormPosition();
    const { saveOrder } = useActionPositionOrder();
    const [draftIds, setDraftIds] = useState<string[] | null>(null);
    const [name, setName] = useState("");
    const [nameError, setNameError] = useState<string | null>(null);

    const items = useMemo(() => orderByIds(positions, draftIds), [positions, draftIds]);
    const dirty = isOrderChanged(positions, items);
    const sensors = useSensors(
        useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
        useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
    );

    const announcements = useMemo<Announcements>(() => {
        const nameOf = (id: UniqueIdentifier) => items.find((item) => item.id === String(id))?.name ?? "";
        const rankOf = (id: UniqueIdentifier) => items.findIndex((item) => item.id === String(id)) + 1;
        return {
            onDragStart: ({ active }) => `Posisi ${nameOf(active.id)} diangkat dari rank ${rankOf(active.id)}.`,
            onDragOver: ({ active, over }) => (over ? `Posisi ${nameOf(active.id)} berada di rank ${rankOf(over.id)}.` : `Posisi ${nameOf(active.id)} di luar daftar.`),
            onDragEnd: ({ active, over }) => (over ? `Posisi ${nameOf(active.id)} dilepas di rank ${rankOf(over.id)}.` : `Posisi ${nameOf(active.id)} dilepas.`),
            onDragCancel: ({ active }) => `Pemindahan posisi ${nameOf(active.id)} dibatalkan.`,
        };
    }, [items]);

    const onDragEnd = ({ active, over }: DragEndEvent) => {
        if (!over) return;
        setDraftIds(moveRank(items.map((item) => item.id), String(active.id), String(over.id)));
    };

    const submitCreate = () => {
        const parsed = RequestPositionSchema.safeParse({ name });
        if (!parsed.success) {
            setNameError(parsed.error.issues[0]?.message ?? "Nama posisi tidak valid");
            return;
        }
        setNameError(null);
        create.mutate(parsed.data, { onSuccess: () => setName("") });
    };

    // A stale order (409) closes the confirmation and drops the draft; the hook already
    // shows the toast and reloads the list. Other errors keep the confirmation open.
    const confirmSave = async () => {
        try {
            await saveOrder.mutateAsync(orderPayload(items));
            setDraftIds(null);
        } catch (error) {
            if (apiErrorCode(error) === POSITION_ORDER_STALE) {
                setDraftIds(null);
                return;
            }
            throw error;
        }
    };

    return (
        <Card className="rounded-md border-border shadow-none">
            <CardContent className="flex flex-col gap-4 p-4 md:p-6">
                <div className="flex flex-col gap-3 rounded-md border border-border bg-muted/50 p-4 md:flex-row md:items-start md:justify-between">
                    <div className="min-w-0 space-y-1">
                        <p className="text-sm font-bold text-foreground">Urutan rank posisi</p>
                        <p className="text-xs text-muted-foreground">
                            Rank 1 adalah posisi tertinggi. Seret baris dengan pegangan, atau fokus ke pegangan lalu pakai keyboard.
                        </p>
                    </div>
                    <Can anyOf={[PERMISSIONS.system.positionManage, PERMISSIONS.system.roleManage]}>
                        <div className="flex w-full flex-col gap-1 md:w-80">
                            <div className="flex gap-2">
                                <InputGroup className="h-9 flex-1 bg-card">
                                    <InputGroupInput
                                        aria-label="Nama posisi baru"
                                        aria-invalid={nameError !== null}
                                        value={name}
                                        maxLength={100}
                                        placeholder="Nama posisi baru"
                                        className="h-9 text-xs"
                                        onChange={(event) => setName(event.target.value)}
                                        onKeyDown={(event) => {
                                            if (event.key !== "Enter") return;
                                            event.preventDefault();
                                            submitCreate();
                                        }}
                                    />
                                </InputGroup>
                                <Button type="button" size="sm" className="h-9" disabled={create.isPending} onClick={submitCreate}>
                                    <Plus className="size-4" aria-hidden />
                                    Tambah
                                </Button>
                            </div>
                            {nameError && <p className="text-[11px] text-destructive">{nameError}</p>}
                        </div>
                    </Can>
                </div>

                {isError ? (
                    <div className="flex flex-col items-center gap-2 rounded-md border border-dashed border-border py-10 text-center text-sm text-muted-foreground">
                        <AlertTriangle className="size-6 text-destructive" aria-hidden />
                        <p className="font-semibold text-foreground">Daftar posisi belum bisa dimuat</p>
                        <Button type="button" variant="outline" size="sm" onClick={() => void refetch()}>Coba lagi</Button>
                    </div>
                ) : isLoading ? (
                    <div role="status" aria-label="Memuat posisi" className="flex flex-col gap-2">
                        {[0, 1, 2, 3].map((row) => <Skeleton key={row} className="h-14 w-full rounded-md" />)}
                    </div>
                ) : items.length === 0 ? (
                    <p className="rounded-md border border-dashed border-border py-10 text-center text-sm text-muted-foreground">
                        Belum ada posisi. Tambahkan posisi pertama di atas.
                    </p>
                ) : (
                    <DndContext
                        sensors={sensors}
                        collisionDetection={closestCenter}
                        onDragEnd={onDragEnd}
                        accessibility={{ announcements, screenReaderInstructions: { draggable: KEYBOARD_HELP } }}
                    >
                        <SortableContext items={items.map((item) => item.id)} strategy={verticalListSortingStrategy}>
                            <ol aria-label="Daftar posisi menurut rank" className="flex flex-col gap-2">
                                {items.map((position, index) => (
                                    <RankItem key={position.id} position={position} rank={index + 1} canReorder={access.canManagePosition} />
                                ))}
                            </ol>
                        </SortableContext>
                    </DndContext>
                )}

                {dirty && (
                    <p className="flex items-center gap-1.5 text-xs font-medium text-warning">
                        <AlertTriangle className="size-3.5" aria-hidden />
                        Urutan berubah dan belum disimpan.
                    </p>
                )}

                <Can perm={PERMISSIONS.system.positionManage}>
                    <div className="flex flex-wrap justify-end gap-2">
                        <Button type="button" variant="outline" size="sm" disabled={!dirty || saveOrder.isPending} onClick={() => setDraftIds(null)}>
                            <RotateCcw className="size-4" aria-hidden />
                            Batalkan
                        </Button>
                        <ConfirmDialog
                            title="Simpan urutan rank"
                            description="Urutan rank memengaruhi wewenang approval."
                            confirmLabel="Simpan urutan"
                            isPending={saveOrder.isPending}
                            onConfirm={confirmSave}
                            trigger={
                                <Button type="button" variant="success" size="sm" disabled={!dirty || saveOrder.isPending}>
                                    <Save className="size-4" aria-hidden />
                                    Simpan urutan
                                </Button>
                            }
                        />
                    </div>
                </Can>
            </CardContent>
        </Card>
    );
}
```

- [ ] **Step 4: Mount the tab for the browser check**

Replace `apps/web/src/features/rbac/components/index.tsx`:

```tsx
import { Building2, ListOrdered } from "lucide-react";
import { usePageTitle } from "@/components/providers/page-title";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent } from "@/components/ui/card";
import { usePermissions } from "@/features/auth/use.permissions";
import { DivisionPanel } from "@/features/rbac/division/components";
import { RankPanel } from "@/features/rbac/position/components/rank-panel";
import { rbacAccess } from "@/features/rbac/rbac-access";

export function RbacSettingsPage() {
    usePageTitle("Divisi & Hak Akses");
    const { perms, isSuperAdmin } = usePermissions();
    const access = rbacAccess(perms, isSuperAdmin);
    return (
        <div className="flex flex-col gap-5">
            <div>
                <h1 className="text-2xl font-bold tracking-tight bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent uppercase">
                    Divisi & Hak Akses
                </h1>
                <p className="text-sm text-muted-foreground font-medium">
                    Kelola struktur organisasi: divisi, posisi, jabatan, dan hak akses.
                </p>
            </div>
            <Tabs defaultValue="division">
                <TabsList>
                    <TabsTrigger value="division" className="gap-1.5">
                        <Building2 className="h-3.5 w-3.5" />
                        Divisi
                    </TabsTrigger>
                    {access.showRankTab && (
                        <TabsTrigger value="rank" className="gap-1.5">
                            <ListOrdered className="h-3.5 w-3.5" />
                            Posisi & Rank
                        </TabsTrigger>
                    )}
                </TabsList>
                <TabsContent value="division" className="mt-4">
                    <Card className="rounded-md border-border shadow-none">
                        <CardContent className="p-4 md:p-6">
                            <DivisionPanel />
                        </CardContent>
                    </Card>
                </TabsContent>
                {access.showRankTab && (
                    <TabsContent value="rank" className="mt-4">
                        <RankPanel access={access} />
                    </TabsContent>
                )}
            </Tabs>
        </div>
    );
}
```

- [ ] **Step 5: Check conventions and verify in the browser**

Run: `bun run check:conventions && bunx vitest run src/test/rbac`
Expected: conventions report no new `error` for the three new files (F001–F007, FS1); tests PASS. `bun run typecheck` may still fail on files outside this task (Task 1 note); it must report no error in the new files: `bun run typecheck 2>&1 | grep -E "(rank-(panel|item)|position-rename-dialog)\.tsx"` → no output.

Start the app (`bun run dev`, API from the same worktree). As a super admin open `/settings` → tab "Posisi & Rank". Capture into `docs/superpowers/reviews/evidence/rbac-org-structure/`:
- `rank-default.png` — list, rank numbers, "Lintas divisi" badge, role counts, no system Position (Super Admin/Developer absent).
- `rank-drag-mouse.png` — row in mid-drag (primary border).
- `rank-keyboard.png` — Tab to a handle (visible focus ring), Space, ArrowDown, Space; "Urutan berubah dan belum disimpan." shows.
- `rank-confirm.png` — "Simpan urutan" opens the confirmation with the text "Urutan rank memengaruhi wewenang approval."
- `rank-stale.png` — two tabs: save a new order in tab A, then save in tab B → toast "Daftar posisi sudah berubah…", list reloads, draft drops.
- `rank-delete-in-use.png` — the delete button is disabled with the tooltip "Posisi masih dipakai jabatan".
- `rank-create.png` — create "Supervisor": it shows as the last rank; an empty name shows the validation text.
- `rank-mobile.png` — 375 px width, no page-level horizontal scroll.
- `rank-rename.png` — "Ubah nama" opens the dialog with the current name; save → the list, the chart boxes and the Role names show the new name; an empty name shows the validation text; a name that another Position already has shows the 409 message under the field and the dialog stays open → `rank-rename-duplicate.png`. Keyboard: Tab to "Ubah nama", Enter opens, Escape closes, focus returns to the button.
- As a `system:role:manage`-only user: the tab shows, "Tambah" shows, no handle, no "Ubah nama", no switch, no delete, no "Simpan urutan" → `rank-role-manage-only.png`.

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/features/rbac/position/components apps/web/src/features/rbac/components/index.tsx docs/superpowers/reviews/evidence/rbac-org-structure
git commit -m "feat(web): add Posisi & Rank tab with drag-and-drop ordering

Refs #109"
```

### Task 18: Org chart canvas (Bagan) and mobile tree

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-type-safety`, `rbac-permissions`, `component-refactoring` (only if a file passes 400 lines)

**Files:**
- Create: `apps/web/src/features/rbac/division/components/org-chart-node.tsx`
- Create: `apps/web/src/features/rbac/division/components/org-chart-canvas.tsx`
- Create: `apps/web/src/features/rbac/division/components/org-tree-list.tsx`
- Create: `apps/web/src/features/rbac/division/components/org-chart-toolbar.tsx`
- Create: `apps/web/src/features/rbac/division/components/division-create-dialog.tsx`
- Create: `apps/web/src/features/rbac/division/components/org-chart-panel.tsx`
- Delete: `apps/web/src/features/rbac/division/components/index.tsx`
- Modify: `apps/web/src/features/rbac/division/use.division.ts` (remove `useDivisions`), `apps/web/src/features/rbac/division/division.queries.ts` (remove `list`)
- Modify: `apps/web/src/features/rbac/components/index.tsx` (mount `OrgChartPanel`)
- Modify (rewrite): `apps/web/src/test/rbac/division-form.test.tsx`

**Interfaces:**
- Consumes: `useDivisionTree`, `useFormDivision` (Task 15); `useRbacAccounts` (Task 15); `filterTree`, `toChartNodes`, `toggleCollapsed`, `collapsibleIds`, `ChartNode`, `DivisionRole` (Task 16); `stepZoom`, `fitZoom`, `zoomLabel`, `ZOOM_MIN`, `ZOOM_MAX` (Task 16); `RbacAccess` (Task 16); `RequestDivisionSchema`, `RequestDivisionDTO` (Task 2).
- Produces:
  - `type OrgChartNodeHandlers = { matchedDivisionIds; matchedRoleIds; selectedId; onToggle; onSelectDivision; onSelectRole }`
  - `OrgChartBranch`, `RoleList({ roles, selectedId, matchedRoleIds, onSelectRole })`
  - `OrgChartCanvas({ nodes, ...handlers })`, `OrgTreeList({ nodes, ...handlers })`
  - `OrgChartToolbar({ search, onSearchChange, canSearchAccounts, allCollapsed, collapseDisabled, onToggleCollapseAll, onCreateRoot })`
  - `DivisionCreateDialog({ open, onOpenChange, parent: { id; name } | null })`
  - `type OrgSelection`, `OrgChartPanel({ access })`

Presentation task. The tree, filter, collapse and zoom logic is tested in Task 16. `division-form.test.tsx` is an existing UI test; it is rewritten because its component is replaced, not added as new presentation TDD. Verify the rest in the browser.

Layout rules for this task: no chart library; connectors are `before:`/`after:` borders with `border-border`; zoom is CSS `transform: scale()` inside a sizer whose size is the measured content size × zoom; pan is pointer drag on the background only (mouse); every clickable box part is a shadcn `Button`; no `title` attribute.

- [ ] **Step 1: Write the Division box, connectors and Role list**

Create `apps/web/src/features/rbac/division/components/org-chart-node.tsx`:

```tsx
import { ChevronDown, ChevronUp, Lock, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { ChartNode, DivisionRole } from "../division-tree";

export type OrgChartNodeHandlers = {
    matchedDivisionIds: ReadonlySet<string>;
    matchedRoleIds: ReadonlySet<string>;
    /** Division or Role id whose sheet is open. */
    selectedId: string | null;
    onToggle: (divisionId: string) => void;
    onSelectDivision: (divisionId: string) => void;
    onSelectRole: (roleId: string) => void;
};

// Horizontal line to the siblings (before = left half, after = right half) and the
// vertical line down to the box (after border-left). First and last children drop the outer half.
const CONNECTOR = [
    "before:absolute before:top-0 before:right-1/2 before:h-6 before:w-1/2 before:border-t before:border-border",
    "after:absolute after:top-0 after:left-1/2 after:h-6 after:w-1/2 after:border-l after:border-t after:border-border",
    "first:before:border-t-0 last:after:border-t-0",
].join(" ");

export function RoleList({ roles, selectedId, matchedRoleIds, onSelectRole }: {
    roles: readonly DivisionRole[];
    selectedId: string | null;
    matchedRoleIds: ReadonlySet<string>;
    onSelectRole: (roleId: string) => void;
}) {
    if (roles.length === 0) return <p className="px-2 py-1.5 text-[11px] text-muted-foreground">Belum ada jabatan</p>;
    return (
        <ul className="flex flex-col gap-0.5">
            {roles.map((role) => {
                const selected = selectedId === role.id;
                const matched = matchedRoleIds.has(role.id);
                return (
                    <li key={role.id}>
                        <Button
                            type="button"
                            variant="ghost"
                            className={cn(
                                "h-auto w-full justify-between gap-2 px-2 py-1 text-xs font-medium",
                                selected && "bg-primary/10 text-primary",
                                matched && !selected && "bg-warning/10",
                            )}
                            aria-label={`Buka jabatan ${role.name}, ${role.account_count} akun${matched ? ", cocok dengan pencarian" : ""}`}
                            onClick={() => onSelectRole(role.id)}
                        >
                            <span className="flex min-w-0 items-center gap-1.5">
                                {role.position.is_system && <Lock className="size-3 shrink-0 text-warning" aria-hidden />}
                                <span className="truncate">{role.position.name}</span>
                            </span>
                            <span className="flex shrink-0 items-center gap-1 tabular-nums text-muted-foreground">
                                <Users className="size-3" aria-hidden />
                                {role.account_count}
                            </span>
                        </Button>
                    </li>
                );
            })}
        </ul>
    );
}

export function DivisionBox({ node, matchedDivisionIds, matchedRoleIds, selectedId, onToggle, onSelectDivision, onSelectRole }: OrgChartNodeHandlers & {
    node: ChartNode;
}) {
    const matched = matchedDivisionIds.has(node.id);
    const selected = selectedId === node.id;
    return (
        <div className={cn(
            "w-60 rounded-md border bg-card text-left",
            selected ? "border-primary ring-2 ring-primary/30" : matched ? "border-warning ring-2 ring-warning/25" : "border-border",
        )}>
            <div className="flex items-start gap-1 border-b border-border p-1">
                <Button
                    type="button"
                    variant="ghost"
                    className="h-auto min-w-0 flex-1 flex-col items-start gap-0.5 whitespace-normal px-2 py-1.5 text-left"
                    aria-label={`Buka divisi ${node.name}${matched ? ", cocok dengan pencarian" : ""}`}
                    onClick={() => onSelectDivision(node.id)}
                >
                    <span className="w-full truncate text-sm font-bold text-foreground">{node.name}</span>
                    <span className="text-[10px] font-medium tabular-nums text-muted-foreground">
                        {node.roles.length} jabatan · {node.accountCount} akun
                    </span>
                </Button>
                {node.childCount > 0 && (
                    <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="shrink-0"
                        aria-expanded={!node.collapsed}
                        aria-label={node.collapsed ? `Buka sub-divisi ${node.name}` : `Lipat sub-divisi ${node.name}`}
                        onClick={() => onToggle(node.id)}
                    >
                        {node.collapsed ? <ChevronDown className="size-4" aria-hidden /> : <ChevronUp className="size-4" aria-hidden />}
                    </Button>
                )}
            </div>
            <div className="p-1">
                <RoleList roles={node.roles} selectedId={selectedId} matchedRoleIds={matchedRoleIds} onSelectRole={onSelectRole} />
            </div>
            {node.collapsed && (
                <p className="border-t border-border px-3 py-1.5 text-[10px] tabular-nums text-muted-foreground">
                    {node.descendantCount} sub-divisi dilipat
                </p>
            )}
        </div>
    );
}

export function OrgChartBranch({ node, isRoot = false, ...handlers }: OrgChartNodeHandlers & { node: ChartNode; isRoot?: boolean }) {
    return (
        <li className={cn("relative flex flex-col items-center px-3", !isRoot && "pt-6", !isRoot && CONNECTOR)}>
            <DivisionBox node={node} {...handlers} />
            {node.children.length > 0 && (
                <>
                    <div className="h-6 w-px bg-border" aria-hidden />
                    <ul className="flex items-start">
                        {node.children.map((child) => <OrgChartBranch key={child.id} node={child} {...handlers} />)}
                    </ul>
                </>
            )}
        </li>
    );
}
```

- [ ] **Step 2: Write the canvas**

Create `apps/web/src/features/rbac/division/components/org-chart-canvas.tsx`:

```tsx
import { useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import { Maximize, Minus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { fitZoom, stepZoom, ZOOM_MAX, ZOOM_MIN, zoomLabel } from "../chart-zoom";
import type { ChartNode } from "../division-tree";
import { OrgChartBranch, type OrgChartNodeHandlers } from "./org-chart-node";

type DragStart = { x: number; y: number; left: number; top: number; pointerId: number };

export function OrgChartCanvas({ nodes, ...handlers }: OrgChartNodeHandlers & { nodes: ChartNode[] }) {
    const viewportRef = useRef<HTMLDivElement>(null);
    const contentRef = useRef<HTMLDivElement>(null);
    const drag = useRef<DragStart | null>(null);
    const [zoom, setZoom] = useState(1);
    const [size, setSize] = useState({ width: 0, height: 0 });

    // offsetWidth/offsetHeight ignore the transform, so this is the size at 100%.
    useLayoutEffect(() => {
        const content = contentRef.current;
        if (!content) return;
        const measure = () => setSize({ width: content.offsetWidth, height: content.offsetHeight });
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(content);
        return () => observer.disconnect();
    }, []);

    const fit = () => {
        const viewport = viewportRef.current;
        if (!viewport) return;
        setZoom(fitZoom({
            viewportWidth: viewport.clientWidth,
            viewportHeight: viewport.clientHeight,
            contentWidth: size.width,
            contentHeight: size.height,
        }));
        viewport.scrollTo({ left: 0, top: 0 });
    };

    const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
        if (event.pointerType !== "mouse" || event.button !== 0) return;
        if (event.target instanceof Element && event.target.closest("button, a, input, [role='button']")) return;
        const viewport = viewportRef.current;
        if (!viewport) return;
        drag.current = { x: event.clientX, y: event.clientY, left: viewport.scrollLeft, top: viewport.scrollTop, pointerId: event.pointerId };
        viewport.setPointerCapture(event.pointerId);
    };
    const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
        const start = drag.current;
        const viewport = viewportRef.current;
        if (!start || !viewport) return;
        viewport.scrollLeft = start.left - (event.clientX - start.x);
        viewport.scrollTop = start.top - (event.clientY - start.y);
    };
    const endDrag = () => {
        const start = drag.current;
        if (!start) return;
        drag.current = null;
        const viewport = viewportRef.current;
        if (viewport?.hasPointerCapture(start.pointerId)) viewport.releasePointerCapture(start.pointerId);
    };

    return (
        <div className="flex flex-col gap-2">
            <div role="toolbar" aria-label="Kontrol zoom bagan" className="flex items-center justify-end gap-1">
                <Button type="button" variant="outline" size="icon" aria-label="Perkecil bagan" disabled={zoom <= ZOOM_MIN} onClick={() => setZoom((current) => stepZoom(current, -1))}>
                    <Minus className="size-4" aria-hidden />
                </Button>
                <span className="w-14 text-center text-xs font-bold tabular-nums text-foreground" aria-live="polite">{zoomLabel(zoom)}</span>
                <Button type="button" variant="outline" size="icon" aria-label="Perbesar bagan" disabled={zoom >= ZOOM_MAX} onClick={() => setZoom((current) => stepZoom(current, 1))}>
                    <Plus className="size-4" aria-hidden />
                </Button>
                <Button type="button" variant="outline" size="sm" className="h-8 text-xs" onClick={fit}>
                    <Maximize className="size-4" aria-hidden />
                    Pas layar
                </Button>
                <Button type="button" variant="ghost" size="sm" className="h-8 text-xs" disabled={zoom === 1} onClick={() => setZoom(1)}>
                    100%
                </Button>
            </div>
            <div
                ref={viewportRef}
                tabIndex={0}
                role="region"
                aria-label="Bagan struktur organisasi. Geser latar dengan mouse, atau fokus di sini lalu pakai tombol panah untuk menggulir."
                className="h-[calc(100dvh-20rem)] min-h-[420px] cursor-grab overflow-auto rounded-md border border-border bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing"
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={endDrag}
                onPointerCancel={endDrag}
            >
                <div className="relative mx-auto" style={{ width: size.width * zoom, height: size.height * zoom }}>
                    <div ref={contentRef} className="absolute left-0 top-0 w-max origin-top-left p-8" style={{ transform: `scale(${zoom})` }}>
                        <ul className="flex w-max items-start gap-6">
                            {nodes.map((node) => <OrgChartBranch key={node.id} node={node} isRoot {...handlers} />)}
                        </ul>
                    </div>
                </div>
            </div>
        </div>
    );
}
```

- [ ] **Step 3: Write the mobile tree list**

Create `apps/web/src/features/rbac/division/components/org-tree-list.tsx`:

```tsx
import { ChevronDown, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { ChartNode } from "../division-tree";
import { RoleList, type OrgChartNodeHandlers } from "./org-chart-node";

export function OrgTreeList({ nodes, ...handlers }: OrgChartNodeHandlers & { nodes: ChartNode[] }) {
    return (
        <ul aria-label="Daftar struktur organisasi" className="flex flex-col gap-2">
            {nodes.map((node) => <TreeItem key={node.id} node={node} {...handlers} />)}
        </ul>
    );
}

function TreeItem({ node, ...handlers }: OrgChartNodeHandlers & { node: ChartNode }) {
    const { matchedDivisionIds, matchedRoleIds, selectedId, onToggle, onSelectDivision, onSelectRole } = handlers;
    const matched = matchedDivisionIds.has(node.id);
    const selected = selectedId === node.id;
    return (
        <li className="flex flex-col gap-2">
            <div className={cn(
                "rounded-md border bg-card",
                selected ? "border-primary ring-2 ring-primary/30" : matched ? "border-warning ring-2 ring-warning/25" : "border-border",
            )}>
                <div className="flex items-center gap-1 border-b border-border p-1">
                    {node.childCount > 0 ? (
                        <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="shrink-0"
                            aria-expanded={!node.collapsed}
                            aria-label={node.collapsed ? `Buka sub-divisi ${node.name}` : `Lipat sub-divisi ${node.name}`}
                            onClick={() => onToggle(node.id)}
                        >
                            {node.collapsed ? <ChevronRight className="size-4" aria-hidden /> : <ChevronDown className="size-4" aria-hidden />}
                        </Button>
                    ) : (
                        <span className="size-8 shrink-0" aria-hidden />
                    )}
                    <Button
                        type="button"
                        variant="ghost"
                        className="h-auto min-w-0 flex-1 flex-col items-start gap-0.5 whitespace-normal px-2 py-1.5 text-left"
                        aria-label={`Buka divisi ${node.name}${matched ? ", cocok dengan pencarian" : ""}`}
                        onClick={() => onSelectDivision(node.id)}
                    >
                        <span className="w-full truncate text-sm font-bold text-foreground">{node.name}</span>
                        <span className="text-[10px] tabular-nums text-muted-foreground">
                            {node.roles.length} jabatan · {node.accountCount} akun
                            {node.collapsed ? ` · ${node.descendantCount} sub-divisi dilipat` : ""}
                        </span>
                    </Button>
                </div>
                <div className="p-1">
                    <RoleList roles={node.roles} selectedId={selectedId} matchedRoleIds={matchedRoleIds} onSelectRole={onSelectRole} />
                </div>
            </div>
            {node.children.length > 0 && (
                <ul className="ml-4 flex flex-col gap-2 border-l border-border pl-3">
                    {node.children.map((child) => <TreeItem key={child.id} node={child} {...handlers} />)}
                </ul>
            )}
        </li>
    );
}
```

- [ ] **Step 4: Write the toolbar and the create dialog**

Create `apps/web/src/features/rbac/division/components/org-chart-toolbar.tsx`:

```tsx
import { ChevronsDownUp, ChevronsUpDown, Plus, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";

export function OrgChartToolbar({ search, onSearchChange, canSearchAccounts, allCollapsed, collapseDisabled, onToggleCollapseAll, onCreateRoot }: {
    search: string;
    onSearchChange: (value: string) => void;
    canSearchAccounts: boolean;
    allCollapsed: boolean;
    collapseDisabled: boolean;
    onToggleCollapseAll: () => void;
    onCreateRoot: () => void;
}) {
    return (
        <div className="flex flex-col gap-3 rounded-md border border-border bg-muted/50 p-3 md:flex-row md:items-center md:justify-between">
            <InputGroup className="h-9 w-full bg-card md:w-80">
                <InputGroupAddon><Search className="size-4 text-muted-foreground" aria-hidden /></InputGroupAddon>
                <InputGroupInput
                    aria-label={canSearchAccounts ? "Cari divisi, jabatan, atau akun" : "Cari divisi atau jabatan"}
                    placeholder={canSearchAccounts ? "Cari divisi, jabatan, atau akun..." : "Cari divisi atau jabatan..."}
                    value={search}
                    maxLength={100}
                    className="h-9 text-xs"
                    onChange={(event) => onSearchChange(event.target.value)}
                />
                {search && (
                    <InputGroupAddon align="inline-end">
                        <Button type="button" variant="ghost" size="icon" className="size-7" aria-label="Hapus pencarian" onClick={() => onSearchChange("")}>
                            <X className="size-3.5" aria-hidden />
                        </Button>
                    </InputGroupAddon>
                )}
            </InputGroup>
            <div className="flex flex-wrap items-center gap-2">
                <Button type="button" variant="outline" size="sm" className="h-9 text-xs" disabled={collapseDisabled} onClick={onToggleCollapseAll}>
                    {allCollapsed ? <ChevronsUpDown className="size-4" aria-hidden /> : <ChevronsDownUp className="size-4" aria-hidden />}
                    {allCollapsed ? "Buka semua" : "Lipat semua"}
                </Button>
                <Can perm={PERMISSIONS.system.divisionManage}>
                    <Button type="button" size="sm" className="h-9 text-xs" onClick={onCreateRoot}>
                        <Plus className="size-4" aria-hidden />
                        Divisi puncak
                    </Button>
                </Can>
            </div>
        </div>
    );
}
```

Create `apps/web/src/features/rbac/division/components/division-create-dialog.tsx`:

```tsx
import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { z } from "zod";
import { useSetAtom } from "jotai";
import { Building2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form/main";
import { InputForm } from "@/components/ui/form/input";
import { handleApiFormError } from "@/lib/utils/error";
import { errorAtom } from "@/shared/store";
import { RequestDivisionSchema, type RequestDivisionDTO } from "@erp/shared/rbac/division/division.schema";
import { useFormDivision } from "../use.division";

export function DivisionCreateDialog({ open, onOpenChange, parent }: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    /** `null` creates a top-level Division. */
    parent: { id: string; name: string } | null;
}) {
    const { create } = useFormDivision();
    const setError = useSetAtom(errorAtom);
    const form = useForm<z.input<typeof RequestDivisionSchema>, unknown, RequestDivisionDTO>({
        resolver: zodResolver(RequestDivisionSchema),
        defaultValues: { name: "" },
    });
    const { reset } = form;

    useEffect(() => {
        if (open) reset({ name: "" });
    }, [open, reset]);

    const onSubmit = async (values: RequestDivisionDTO) => {
        try {
            await create.mutateAsync(parent ? { name: values.name, parent_id: parent.id } : { name: values.name });
            onOpenChange(false);
        } catch (error) {
            if (!handleApiFormError(error, form.setError)) {
                setError({ message: error instanceof Error ? error.message : "Gagal menambah divisi" });
            }
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-sm">
                <DialogHeader className="flex flex-row items-center gap-3 text-left">
                    <div className="rounded-md bg-primary/10 p-2.5">
                        <Building2 className="size-5 text-primary" aria-hidden />
                    </div>
                    <div>
                        <DialogTitle className="text-base font-bold text-foreground">
                            {parent ? "Tambah Sub-divisi" : "Tambah Divisi Puncak"}
                        </DialogTitle>
                        <DialogDescription className="text-[11px]">
                            {parent ? `Divisi baru masuk di bawah ${parent.name}.` : "Divisi baru masuk di level paling atas bagan."}
                        </DialogDescription>
                    </div>
                </DialogHeader>
                <Form methods={form} onSubmit={form.handleSubmit(onSubmit)}>
                    <div className="flex flex-col gap-3 py-2">
                        <InputForm
                            required
                            control={form.control}
                            name="name"
                            label="NAMA DIVISI"
                            placeholder="Contoh: Produksi"
                            error={form.formState.errors.name}
                        />
                    </div>
                    <DialogFooter className="mt-4 gap-2 sm:gap-0">
                        <Button variant="outline" size="sm" type="button" onClick={() => onOpenChange(false)}>Batal</Button>
                        <Button size="sm" type="submit" variant="success" disabled={create.isPending} className="font-bold">
                            {create.isPending ? "Menyimpan..." : "Simpan"}
                        </Button>
                    </DialogFooter>
                </Form>
            </DialogContent>
        </Dialog>
    );
}
```

Replace `apps/web/src/test/rbac/division-form.test.tsx`:

```tsx
// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/features/rbac/division/use.division", () => ({ useFormDivision: vi.fn() }));

import { DivisionCreateDialog } from "@/features/rbac/division/components/division-create-dialog";
import { useFormDivision } from "@/features/rbac/division/use.division";

const PARENT_ID = "00000000-0000-4000-8000-000000000001";
const createMutateAsync = vi.fn();

function renderDialog(parent: { id: string; name: string } | null) {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
        <QueryClientProvider client={queryClient}>
            <DivisionCreateDialog open onOpenChange={() => {}} parent={parent} />
        </QueryClientProvider>,
    );
}

describe("DivisionCreateDialog", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        createMutateAsync.mockResolvedValue({});
        vi.mocked(useFormDivision).mockReturnValue({
            create: { mutateAsync: createMutateAsync, isPending: false },
            update: { mutateAsync: vi.fn(), isPending: false },
        } as never);
    });

    test("creates a top-level Division with only the name", async () => {
        renderDialog(null);
        expect(screen.getByRole("dialog", { name: "Tambah Divisi Puncak" })).toBeDefined();
        fireEvent.change(screen.getByLabelText(/NAMA DIVISI/), { target: { value: "Operasional" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
        await waitFor(() => expect(createMutateAsync).toHaveBeenCalledWith({ name: "Operasional" }));
        expect(createMutateAsync.mock.calls[0]?.[0]).not.toHaveProperty("slug");
    });

    test("creates a sub-division under the given parent", async () => {
        renderDialog({ id: PARENT_ID, name: "Operasional" });
        expect(screen.getByRole("dialog", { name: "Tambah Sub-divisi" })).toBeDefined();
        fireEvent.change(screen.getByLabelText(/NAMA DIVISI/), { target: { value: "Gudang" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
        await waitFor(() => expect(createMutateAsync).toHaveBeenCalledWith({ name: "Gudang", parent_id: PARENT_ID }));
    });
});
```

- [ ] **Step 5: Write the panel**

Create `apps/web/src/features/rbac/division/components/org-chart-panel.tsx`:

```tsx
import { useMemo, useState } from "react";
import { AlertTriangle, Network } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useDebounce } from "@/shared/hooks";
import type { RbacAccess } from "../../rbac-access";
import { useRbacAccounts } from "../../account/use.account";
import { collapsibleIds, filterTree, toChartNodes, toggleCollapsed } from "../division-tree";
import { useDivisionTree } from "../use.division";
import { DivisionCreateDialog } from "./division-create-dialog";
import { OrgChartCanvas } from "./org-chart-canvas";
import type { OrgChartNodeHandlers } from "./org-chart-node";
import { OrgChartToolbar } from "./org-chart-toolbar";
import { OrgTreeList } from "./org-tree-list";

export type OrgSelection = { kind: "division"; id: string } | { kind: "role"; id: string } | null;

const NO_IDS: ReadonlySet<string> = new Set();

export function OrgChartPanel({ access }: { access: RbacAccess }) {
    const { tree, isLoading, isError, refetch } = useDivisionTree();
    const [search, setSearch] = useState("");
    const term = useDebounce(search.trim(), 300);
    const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
    const [selection, setSelection] = useState<OrgSelection>(null);
    const [createRootOpen, setCreateRootOpen] = useState(false);

    // Account search (account:assign only) adds the Roles of matching accounts to the search result.
    const accountSearch = useRbacAccounts({ search: term || undefined, page: 1, take: 20 }, access.canAssignAccount && term.length >= 2);
    const accountItems = accountSearch.data?.items;
    const accountRoleIds = useMemo(() => new Set((accountItems ?? []).map((account) => account.role.id)), [accountItems]);
    const match = useMemo(() => filterTree(tree, term, accountRoleIds), [tree, term, accountRoleIds]);
    const nodes = useMemo(() => toChartNodes(match.nodes, term ? NO_IDS : collapsed), [collapsed, match.nodes, term]);

    const handlers: OrgChartNodeHandlers = {
        matchedDivisionIds: match.divisionIds,
        matchedRoleIds: match.roleIds,
        selectedId: selection?.id ?? null,
        onToggle: (id) => setCollapsed((current) => toggleCollapsed(current, id)),
        onSelectDivision: (id) => setSelection({ kind: "division", id }),
        onSelectRole: (id) => setSelection({ kind: "role", id }),
    };
    const allCollapsed = collapsed.size > 0;

    return (
        <Card className="rounded-md border-border shadow-none">
            <CardContent className="flex flex-col gap-3 p-4 md:p-6">
                <OrgChartToolbar
                    search={search}
                    onSearchChange={setSearch}
                    canSearchAccounts={access.canAssignAccount}
                    allCollapsed={allCollapsed}
                    collapseDisabled={term !== "" || tree.length === 0}
                    onToggleCollapseAll={() => setCollapsed(allCollapsed ? new Set() : collapsibleIds(tree))}
                    onCreateRoot={() => setCreateRootOpen(true)}
                />
                {access.chartReadOnly && (
                    <p className="rounded-md border border-info/25 bg-info/10 px-3 py-2 text-xs text-foreground">
                        Mode lihat. Anda bisa membuka divisi dan jabatan
                        {access.canAssignAccount ? ", serta memindahkan akun ke jabatan," : ""} tetapi tidak bisa mengubah struktur.
                    </p>
                )}

                {isError ? (
                    <div className="flex flex-col items-center gap-2 rounded-md border border-dashed border-border py-12 text-center text-sm text-muted-foreground">
                        <AlertTriangle className="size-6 text-destructive" aria-hidden />
                        <p className="font-semibold text-foreground">Bagan belum bisa dimuat</p>
                        <Button type="button" variant="outline" size="sm" onClick={() => void refetch()}>Coba lagi</Button>
                    </div>
                ) : isLoading ? (
                    <Skeleton role="status" aria-label="Memuat bagan" className="h-[420px] w-full rounded-md" />
                ) : tree.length === 0 ? (
                    <div className="flex flex-col items-center gap-2 rounded-md border border-dashed border-border py-12 text-center text-sm text-muted-foreground">
                        <Network className="size-6" aria-hidden />
                        <p className="font-semibold text-foreground">Belum ada divisi</p>
                        <p className="text-xs">Tambahkan divisi puncak untuk mulai menyusun bagan.</p>
                    </div>
                ) : nodes.length === 0 ? (
                    <p className="rounded-md border border-dashed border-border py-12 text-center text-sm text-muted-foreground">
                        Tidak ada divisi, jabatan, atau akun yang cocok dengan “{term}”.
                    </p>
                ) : (
                    <>
                        <div className="hidden md:block">
                            <OrgChartCanvas nodes={nodes} {...handlers} />
                        </div>
                        <div className="md:hidden">
                            <OrgTreeList nodes={nodes} {...handlers} />
                        </div>
                    </>
                )}

                <DivisionCreateDialog open={createRootOpen} onOpenChange={setCreateRootOpen} parent={null} />
            </CardContent>
        </Card>
    );
}
```

- [ ] **Step 6: Remove the old Division table and mount the chart**

```bash
git rm apps/web/src/features/rbac/division/components/index.tsx
```

In `apps/web/src/features/rbac/division/use.division.ts`, delete the `useDivisions` function and remove `QueryDivisionDTO` from the type import. In `apps/web/src/features/rbac/division/division.queries.ts`, delete the `list` entry and the `QueryDivisionDTO` import. `divisionService.list` stays (it maps `GET /rbac/divisions`).

In `apps/web/src/features/rbac/components/index.tsx`:
- Replace `import { DivisionPanel } from "@/features/rbac/division/components";` with `import { OrgChartPanel } from "@/features/rbac/division/components/org-chart-panel";`.
- Replace `Building2` with `Network` in the lucide import and in the first `TabsTrigger`; change its label "Divisi" to "Bagan".
- Replace the whole first `TabsContent` (value `division`, with the `Card` around `<DivisionPanel />`) with `<TabsContent value="division" className="mt-4"><OrgChartPanel access={access} /></TabsContent>`, and drop the now unused `Card`/`CardContent` import.

- [ ] **Step 7: Check and verify in the browser**

Run: `bun run check:conventions && bunx vitest run src/test/rbac`
Expected: no new convention `error`; tests PASS. `wc -l src/features/rbac/division/components/*.tsx` — every file under 400 lines. `bun run typecheck 2>&1 | grep -E "division/components/"` → no output.

Seed a deep structure in the local dev DB as a super admin through the UI (or the coordinator's dev fixture): three levels, one Division with six children, one collapsed branch. Capture into `docs/superpowers/reviews/evidence/rbac-org-structure/`:
- `chart-desktop.png` — top-down tree, connectors meet each box, Role rows with account counts, lock icon on system Roles.
- `chart-zoom.png` — zoom 60% with the label; "Pas layar" fits the full tree; "100%" restores.
- `chart-pan.png` — drag the background moves the view; a drag that starts on a box does not.
- `chart-collapse.png` — "Lipat semua", then one branch opened; the "N sub-divisi dilipat" footer.
- `chart-search.png` — a Role search highlights the Role and keeps the ancestors; a Division search; as an `account:assign` holder, an account name finds its Role; no-match text.
- `chart-focus.png` — Tab through the zoom buttons and the boxes; visible focus ring; arrow keys scroll the focused canvas.
- `chart-empty.png`, `chart-error.png` (stop the API) — empty and error states.
- `chart-create-root.png` — "Divisi puncak" dialog; the new Division shows at the top level.
- `mobile-tree.png` — 375 px: list replaces the canvas, chevrons collapse branches, no page-level horizontal scroll.

- [ ] **Step 8: Commit**

```bash
git add apps/web/src/features/rbac apps/web/src/test/rbac/division-form.test.tsx docs/superpowers/reviews/evidence/rbac-org-structure
git commit -m "feat(web): add org chart canvas and mobile tree for the Division structure

Refs #109"
```

### Task 19: Division sheet and Role sheet

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-type-safety`, `rbac-permissions`, `component-refactoring` (only if a file passes 400 lines)

**Files:**
- Create: `apps/web/src/features/rbac/position/components/position-picker.tsx`
- Create: `apps/web/src/features/rbac/division/components/division-sheet.tsx`
- Create: `apps/web/src/features/rbac/role/components/copy-role-picker.tsx`
- Create: `apps/web/src/features/rbac/role/components/permission-summary.tsx`
- Create: `apps/web/src/features/rbac/role/components/account-assign-picker.tsx`
- Create: `apps/web/src/features/rbac/role/components/role-account-section.tsx`
- Create: `apps/web/src/features/rbac/role/components/role-sheet.tsx`
- Modify (final version): `apps/web/src/features/rbac/role/components/permissions-dialog.tsx`
- Modify: `apps/web/src/features/rbac/division/components/org-chart-panel.tsx` (render the sheets)

**Interfaces:**
- Consumes: `usePositions`, `useFormPosition` (Task 15); `useFormDivision`, `useActionDivision` (Task 15); `useRole`, `useRoles`, `useFormRole`, `useActionRole` (Task 15); `useRbacAccounts`, `useActionRbacAccount` (Task 15); `usePermissionEditor` with `copyFrom`, `copiedFrom`, `isCopying` (Task 16); `findDivision`, `divisionPath`, `validParentOptions`, `sortRoles`, `DivisionNode` (Task 16); `RoleList`, `DivisionCreateDialog`, `OrgSelection` (Task 18); `usePermissionCatalog` (`permission/use.permission.ts`), `getPermissionScopes`, `searchPermissionScopes` (`permission/permission-scopes.ts`); `RequestDivisionSchema`, `RequestPositionSchema`, `ResponseRoleDTO`, `ResponseRbacAccountDTO` (Task 2).
- Produces: `PositionPicker({ excludeIds, disabled, onPick })`, `DivisionSheet({ tree, divisionId, onClose, onSelectRole })`, `RoleSheet({ tree, roleId, onClose })`, `CopyRolePicker(...)`, `PermissionSummary({ permissions })`, `AccountAssignPicker({ role })`, `accountName(account)`, `RoleAccountSection({ role })`, `PermissionsDialog({ open, onOpenChange, role, openCopyPicker? })`.

Presentation task. Copy, editor, invalidation, access-gate and account-fetch logic is tested in Tasks 15–16; `permissions-dialog.test.tsx` (Task 15) keeps covering the save and self-lockout paths. Verify the sheets in the browser.

Gating map for this task (every mutation control sits inside `<Can>`):

| Control | Key |
|---|---|
| Division name/parent save, "Tambah sub-divisi", "Sembunyikan", "Hapus permanen" | `system:division:manage` |
| "Tambah jabatan" (PositionPicker, may create a Position), "Atur hak akses", "Salin dari Jabatan…", "Hapus jabatan" | `system:role:manage` |
| Account list, "Assign Account" | `system:account:assign` (fallback: account count only) |

- [ ] **Step 1: Write the creatable Position select**

Create `apps/web/src/features/rbac/position/components/position-picker.tsx`:

```tsx
import { useState } from "react";
import { ChevronsUpDown, Loader2, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { RequestPositionSchema } from "@erp/shared/rbac/position/position.schema";
import { useFormPosition, usePositions } from "../use.position";

const normalize = (value: string) => value.trim().toLocaleLowerCase("id");

/**
 * Creatable Position select for "Tambah jabatan". Picks an existing non-system Position,
 * or creates one (POST /rbac/positions, last rank) and picks it. Render inside `<Can perm={roleManage}>`.
 */
export function PositionPicker({ excludeIds, disabled = false, onPick }: {
    /** Positions that already have a Role in this Division. */
    excludeIds: ReadonlySet<string>;
    disabled?: boolean;
    onPick: (positionId: string) => Promise<void>;
}) {
    const [open, setOpen] = useState(false);
    const [search, setSearch] = useState("");
    const { positions, isLoading } = usePositions();
    const { create } = useFormPosition();

    const term = search.trim();
    const options = positions.filter((position) => !excludeIds.has(position.id));
    const visible = term ? options.filter((position) => normalize(position.name).includes(normalize(term))) : options;
    const exists = positions.some((position) => normalize(position.name) === normalize(term));
    const canCreate = term !== "" && !exists && RequestPositionSchema.safeParse({ name: term }).success;

    const close = () => {
        setOpen(false);
        setSearch("");
    };
    const pick = async (positionId: string) => {
        close();
        await onPick(positionId);
    };
    const createAndPick = async () => {
        try {
            const created = await create.mutateAsync({ name: term });
            await pick(created.id);
        } catch {
            // useFormPosition shows the API error (for example a duplicate name) as a toast.
        }
    };

    return (
        <Popover open={open} onOpenChange={(next) => (next ? setOpen(true) : close())}>
            <PopoverTrigger asChild>
                <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    role="combobox"
                    aria-expanded={open}
                    aria-label="Tambah jabatan dari posisi"
                    disabled={disabled || isLoading}
                    className="h-9 w-full justify-between text-xs"
                >
                    <span className="flex items-center gap-2">
                        <Plus className="size-4" aria-hidden />
                        Tambah jabatan
                    </span>
                    {isLoading || create.isPending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <ChevronsUpDown className="size-4 opacity-50" aria-hidden />}
                </Button>
            </PopoverTrigger>
            <PopoverContent align="start" className="p-0" style={{ width: "var(--radix-popover-trigger-width)" }}>
                <Command shouldFilter={false}>
                    <CommandInput placeholder="Cari atau ketik posisi baru..." value={search} onValueChange={setSearch} maxLength={100} />
                    <CommandList>
                        <CommandEmpty>{term ? "Posisi tidak ditemukan." : "Semua posisi sudah dipakai di divisi ini."}</CommandEmpty>
                        {visible.length > 0 && (
                            <CommandGroup heading="Posisi">
                                {visible.map((position) => (
                                    <CommandItem key={position.id} value={position.id} onSelect={() => void pick(position.id)}>
                                        <span className="min-w-0 flex-1 truncate">{position.name}</span>
                                        <span className="shrink-0 text-[10px] tabular-nums text-muted-foreground">Rank {position.rank ?? "—"}</span>
                                    </CommandItem>
                                ))}
                            </CommandGroup>
                        )}
                        {canCreate && (
                            <CommandGroup heading="Posisi baru">
                                <CommandItem value={`create:${term}`} disabled={create.isPending} onSelect={() => void createAndPick()}>
                                    <Plus className="size-4" aria-hidden />
                                    Buat posisi “{term}”
                                </CommandItem>
                            </CommandGroup>
                        )}
                    </CommandList>
                </Command>
            </PopoverContent>
        </Popover>
    );
}
```

- [ ] **Step 2: Write the Division sheet**

Create `apps/web/src/features/rbac/division/components/division-sheet.tsx`:

```tsx
import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, EyeOff, FolderPlus, Save, Trash2 } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SelectFilter } from "@/components/ui/form/select";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { RequestDivisionSchema } from "@erp/shared/rbac/division/division.schema";
import { PositionPicker } from "../../position/components/position-picker";
import { useFormRole } from "../../role/use.role";
import { divisionPath, findDivision, sortRoles, validParentOptions, type DivisionNode } from "../division-tree";
import { useActionDivision, useFormDivision } from "../use.division";
import { DivisionCreateDialog } from "./division-create-dialog";
import { RoleList } from "./org-chart-node";

const SYSTEM_DIVISION_SLUG = "system";
const NO_MATCH: ReadonlySet<string> = new Set();
const LABEL = "text-[10px] font-extrabold uppercase text-muted-foreground";

export function DivisionSheet({ tree, divisionId, onClose, onSelectRole }: {
    tree: readonly DivisionNode[];
    divisionId: string | null;
    onClose: () => void;
    onSelectRole: (roleId: string) => void;
}) {
    const node = divisionId ? findDivision(tree, divisionId) : undefined;
    return (
        <Sheet open={node !== undefined} onOpenChange={(open) => { if (!open) onClose(); }}>
            <SheetContent className="w-full gap-0 p-0 sm:max-w-md">
                {node && <DivisionSheetBody key={node.id} node={node} tree={tree} onClose={onClose} onSelectRole={onSelectRole} />}
            </SheetContent>
        </Sheet>
    );
}

function DivisionSheetBody({ node, tree, onClose, onSelectRole }: {
    node: DivisionNode;
    tree: readonly DivisionNode[];
    onClose: () => void;
    onSelectRole: (roleId: string) => void;
}) {
    const { update } = useFormDivision();
    const { hide, hardDelete } = useActionDivision();
    const { create: createRole } = useFormRole();
    const [name, setName] = useState(node.name);
    const [parentId, setParentId] = useState<string | null>(node.parent_id);
    const [formError, setFormError] = useState<string | null>(null);
    const [subOpen, setSubOpen] = useState(false);

    // A refetched tree (after save) resets the form to the stored values.
    useEffect(() => {
        setName(node.name);
        setParentId(node.parent_id);
    }, [node.name, node.parent_id]);

    const path = useMemo(() => divisionPath(tree, node.id), [tree, node.id]);
    const parentOptions = useMemo(() => validParentOptions(tree, node.id), [tree, node.id]);
    const roles = useMemo(() => sortRoles(node.roles), [node.roles]);
    const usedPositionIds = useMemo(() => new Set(node.roles.map((role) => role.position.id)), [node.roles]);

    const isSystem = node.slug === SYSTEM_DIVISION_SLUG;
    const hasAccounts = node.roles.some((role) => role.account_count > 0);
    const canHide = !isSystem && node.children.length === 0 && !hasAccounts;
    const canDelete = !isSystem && node.children.length === 0 && node.roles.length === 0;
    const nameChanged = name.trim() !== node.name;
    const parentChanged = parentId !== node.parent_id;
    const parentLabel = parentOptions.find((option) => option.value === node.parent_id)?.label ?? "Tanpa induk (divisi puncak)";

    const save = () => {
        const parsed = RequestDivisionSchema.partial().safeParse({
            ...(nameChanged ? { name } : {}),
            ...(parentChanged ? { parent_id: parentId } : {}),
        });
        if (!parsed.success) {
            setFormError(parsed.error.issues[0]?.message ?? "Data divisi tidak valid");
            return;
        }
        setFormError(null);
        update.mutate({ id: node.id, body: parsed.data });
    };

    const addRole = async (positionId: string) => {
        try {
            const role = await createRole.mutateAsync({ division_id: node.id, position_id: positionId });
            onSelectRole(role.id);
        } catch {
            // useFormRole shows the API error (duplicate pair, hidden Division) as a toast.
        }
    };

    return (
        <>
            <SheetHeader className="border-b border-border p-4 pr-12">
                <SheetTitle className="text-base font-bold text-foreground">{node.name}</SheetTitle>
                <SheetDescription className="text-xs">{path.join(" / ")}</SheetDescription>
            </SheetHeader>
            <div className="flex flex-col gap-5 p-4">
                <section aria-labelledby={`division-profile-${node.id}`} className="flex flex-col gap-3">
                    <h3 id={`division-profile-${node.id}`} className={LABEL}>Profil divisi</h3>
                    <Can
                        perm={PERMISSIONS.system.divisionManage}
                        fallback={
                            <dl className="grid gap-2 text-xs">
                                <div><dt className={LABEL}>Nama</dt><dd className="font-bold text-foreground">{node.name}</dd></div>
                                <div><dt className={LABEL}>Induk</dt><dd className="text-foreground">{parentLabel}</dd></div>
                            </dl>
                        }
                    >
                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor={`division-name-${node.id}`} className={LABEL}>Nama divisi</Label>
                            <Input
                                id={`division-name-${node.id}`}
                                value={name}
                                maxLength={100}
                                aria-invalid={formError !== null}
                                className="h-9 text-sm"
                                onChange={(event) => setName(event.target.value)}
                            />
                        </div>
                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor={`division-parent-${node.id}`} className={LABEL}>Induk</Label>
                            <SelectFilter
                                id={`division-parent-${node.id}`}
                                aria-label="Induk divisi"
                                value={parentId}
                                options={parentOptions}
                                placeholder="Tanpa induk (divisi puncak)"
                                canSearching
                                disabled={isSystem}
                                onChange={(value) => setParentId(String(value))}
                                onReset={() => setParentId(null)}
                            />
                            <p className="text-[11px] text-muted-foreground">
                                {isSystem ? "Divisi System tidak bisa dipindah." : "Divisi ini dan sub-divisinya tidak muncul sebagai pilihan induk."}
                            </p>
                        </div>
                        {formError && <p className="text-[11px] text-destructive">{formError}</p>}
                        <Button type="button" variant="success" size="sm" className="w-fit" disabled={(!nameChanged && !parentChanged) || update.isPending} onClick={save}>
                            <Save className="size-4" aria-hidden />
                            {update.isPending ? "Menyimpan..." : "Simpan perubahan"}
                        </Button>
                    </Can>
                </section>

                <section aria-labelledby={`division-roles-${node.id}`} className="flex flex-col gap-2">
                    <div className="flex items-center justify-between">
                        <h3 id={`division-roles-${node.id}`} className={LABEL}>Jabatan</h3>
                        <span className="text-[10px] tabular-nums text-muted-foreground">{node.roles.length} jabatan</span>
                    </div>
                    <div className="rounded-md border border-border p-1">
                        <RoleList roles={roles} selectedId={null} matchedRoleIds={NO_MATCH} onSelectRole={onSelectRole} />
                    </div>
                    <Can perm={PERMISSIONS.system.roleManage}>
                        <PositionPicker excludeIds={usedPositionIds} disabled={createRole.isPending} onPick={addRole} />
                        <p className="text-[11px] text-muted-foreground">Pilih posisi yang sudah ada, atau ketik nama baru untuk membuat posisi.</p>
                    </Can>
                </section>

                <Can perm={PERMISSIONS.system.divisionManage}>
                    <section aria-labelledby={`division-actions-${node.id}`} className="flex flex-col gap-2 border-t border-border pt-4">
                        <h3 id={`division-actions-${node.id}`} className={LABEL}>Aksi</h3>
                        <div className="flex flex-wrap gap-2">
                            <Button type="button" variant="outline" size="sm" onClick={() => setSubOpen(true)}>
                                <FolderPlus className="size-4" aria-hidden />
                                Tambah sub-divisi
                            </Button>
                            {!isSystem && (
                                <>
                                    <ConfirmDialog
                                        title="Sembunyikan Divisi"
                                        description={`Sembunyikan divisi "${node.name}"? Divisi hilang dari bagan dan dari pilihan jabatan.`}
                                        confirmLabel="Sembunyikan"
                                        onConfirm={async () => { await hide.mutateAsync(node.id); onClose(); }}
                                        trigger={
                                            <Button type="button" variant="outline" size="sm" disabled={!canHide}>
                                                <EyeOff className="size-4" aria-hidden />
                                                Sembunyikan
                                            </Button>
                                        }
                                    />
                                    <ConfirmDialog
                                        title="Hapus Divisi"
                                        description={`Hapus permanen divisi "${node.name}"? Tindakan ini tidak bisa dibatalkan.`}
                                        confirmLabel="Hapus permanen"
                                        variant="destructive"
                                        onConfirm={async () => { await hardDelete.mutateAsync(node.id); onClose(); }}
                                        trigger={
                                            <Button type="button" variant="outline" size="sm" className="border-destructive/25 text-destructive hover:bg-destructive/10" disabled={!canDelete}>
                                                <Trash2 className="size-4" aria-hidden />
                                                Hapus permanen
                                            </Button>
                                        }
                                    />
                                </>
                            )}
                        </div>
                        {!isSystem && (!canHide || !canDelete) && (
                            <p className="flex items-start gap-1.5 text-[11px] text-muted-foreground">
                                <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-warning" aria-hidden />
                                <span>
                                    {!canHide && "Sembunyikan butuh divisi tanpa sub-divisi dan tanpa akun di jabatannya. "}
                                    {!canDelete && "Hapus permanen butuh divisi tanpa sub-divisi dan tanpa jabatan."}
                                </span>
                            </p>
                        )}
                    </section>
                    <DivisionCreateDialog open={subOpen} onOpenChange={setSubOpen} parent={{ id: node.id, name: node.name }} />
                </Can>
            </div>
        </>
    );
}
```

- [ ] **Step 3: Write the Role sheet parts**

Create `apps/web/src/features/rbac/role/components/permission-summary.tsx`:

```tsx
import { useMemo } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { getPermissionScopes } from "../../permission/permission-scopes";
import { usePermissionCatalog } from "../../permission/use.permission";

export function PermissionSummary({ permissions }: { permissions: readonly string[] }) {
    const { all, isLoading } = usePermissionCatalog();
    const scopes = useMemo(() => {
        const held = new Set(permissions);
        return getPermissionScopes(all)
            .map((scope) => ({
                id: scope.id,
                label: scope.label,
                held: scope.items.filter((item) => held.has(item.key)).length,
                total: scope.items.length,
            }))
            .filter((scope) => scope.held > 0);
    }, [all, permissions]);

    if (permissions.length === 0) {
        return <p className="text-xs text-muted-foreground">Belum ada izin. Akun di jabatan ini belum bisa membuka modul apa pun.</p>;
    }
    return (
        <div className="flex flex-col gap-2">
            <p className="text-sm font-bold text-foreground"><span className="tabular-nums">{permissions.length}</span> izin aktif</p>
            {isLoading ? (
                <Skeleton className="h-6 w-full" />
            ) : (
                <ul aria-label="Ringkasan izin per modul" className="flex flex-wrap gap-1.5">
                    {scopes.map((scope) => (
                        <li key={scope.id} className="rounded-full border border-border bg-muted px-2 py-0.5 text-[10px] font-medium text-foreground">
                            {scope.label} <span className="tabular-nums text-muted-foreground">{scope.held}/{scope.total}</span>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}
```

Create `apps/web/src/features/rbac/role/components/account-assign-picker.tsx`:

```tsx
import { useState } from "react";
import { Loader2, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useDebounce } from "@/shared/hooks";
import type { ResponseRbacAccountDTO } from "@erp/shared/rbac/account/account.schema";
import type { ResponseRoleDTO } from "@erp/shared/rbac/role/role.schema";
import { useActionRbacAccount, useRbacAccounts } from "../../account/use.account";

export const accountName = (account: Pick<ResponseRbacAccountDTO, "first_name" | "last_name">): string =>
    [account.first_name, account.last_name].filter(Boolean).join(" ");

/** "Assign Account": search accounts (GET /rbac/accounts?search=), then PATCH /rbac/accounts/:id/role. */
export function AccountAssignPicker({ role }: { role: ResponseRoleDTO }) {
    const [open, setOpen] = useState(false);
    const [search, setSearch] = useState("");
    const term = useDebounce(search.trim(), 300);
    const accounts = useRbacAccounts({ search: term || undefined, page: 1, take: 20 }, open);
    const { assignRole } = useActionRbacAccount();
    const options = (accounts.data?.items ?? []).filter((account) => account.role.id !== role.id);

    const close = () => {
        setOpen(false);
        setSearch("");
    };
    // Success closes the picker. 403/409 keep it open; the hook shows the toast.
    const assign = (accountId: string) => {
        assignRole.mutate({ id: accountId, body: { role_id: role.id } }, { onSuccess: close });
    };

    return (
        <Popover open={open} onOpenChange={(next) => (next ? setOpen(true) : close())}>
            <PopoverTrigger asChild>
                <Button type="button" variant="outline" size="sm" className="h-8 text-xs" disabled={assignRole.isPending}>
                    {assignRole.isPending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <UserPlus className="size-4" aria-hidden />}
                    Assign Account
                </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-80 p-0">
                <Command shouldFilter={false}>
                    <CommandInput placeholder="Cari email atau nama akun..." value={search} onValueChange={setSearch} maxLength={100} />
                    <CommandList>
                        {accounts.isLoading ? (
                            <div role="status" className="flex items-center gap-2 p-3 text-xs text-muted-foreground">
                                <Loader2 className="size-3.5 animate-spin" aria-hidden />
                                Memuat akun...
                            </div>
                        ) : accounts.isError ? (
                            <p className="p-3 text-xs text-destructive">Daftar akun gagal dimuat.</p>
                        ) : (
                            <CommandEmpty>Akun tidak ditemukan.</CommandEmpty>
                        )}
                        {options.length > 0 && (
                            <CommandGroup heading={`Pindahkan ke ${role.name}`}>
                                {options.map((account) => (
                                    <CommandItem key={account.id} value={account.id} disabled={assignRole.isPending} onSelect={() => assign(account.id)}>
                                        <div className="flex min-w-0 flex-col">
                                            <span className="truncate text-xs font-bold text-foreground">{accountName(account)}</span>
                                            <span className="truncate text-[10px] text-muted-foreground">{account.email} · {account.role.name}</span>
                                        </div>
                                    </CommandItem>
                                ))}
                            </CommandGroup>
                        )}
                    </CommandList>
                </Command>
            </PopoverContent>
        </Popover>
    );
}
```

Create `apps/web/src/features/rbac/role/components/role-account-section.tsx`:

```tsx
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { ResponseRoleDTO } from "@erp/shared/rbac/role/role.schema";
import { useRbacAccounts } from "../../account/use.account";
import { AccountAssignPicker, accountName } from "./account-assign-picker";

// QueryRbacAccountSchema caps take at 100.
const MAX_ROWS = 100;

/** Render inside `<Can perm={PERMISSIONS.system.accountAssign}>`. */
export function RoleAccountSection({ role }: { role: ResponseRoleDTO }) {
    const accounts = useRbacAccounts({ role_id: role.id, page: 1, take: MAX_ROWS }, true);
    const items = accounts.data?.items ?? [];
    const total = accounts.data?.total ?? role.account_count;
    const headingId = `role-accounts-${role.id}`;

    return (
        <section aria-labelledby={headingId} className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
                <h3 id={headingId} className="text-[10px] font-extrabold uppercase text-muted-foreground">
                    Akun <span className="tabular-nums">({total})</span>
                </h3>
                <AccountAssignPicker role={role} />
            </div>
            {accounts.isLoading ? (
                <div role="status" aria-label="Memuat akun" className="flex flex-col gap-1.5">
                    <Skeleton className="h-10 w-full" />
                    <Skeleton className="h-10 w-full" />
                </div>
            ) : accounts.isError ? (
                <div className="flex items-center gap-2 text-xs text-destructive">
                    Daftar akun gagal dimuat.
                    <Button type="button" variant="link" size="sm" className="h-auto p-0 text-xs" onClick={() => void accounts.refetch()}>Coba lagi</Button>
                </div>
            ) : items.length === 0 ? (
                <p className="text-xs text-muted-foreground">Belum ada akun di jabatan ini.</p>
            ) : (
                <ul className="flex flex-col divide-y divide-border rounded-md border border-border">
                    {items.map((account) => (
                        <li key={account.id} className="flex min-w-0 flex-col px-3 py-2">
                            <span className="truncate text-sm font-bold text-foreground">{accountName(account)}</span>
                            <span className="truncate text-[11px] text-muted-foreground">{account.email}</span>
                        </li>
                    ))}
                </ul>
            )}
            {items.length > 0 && total > items.length && (
                <p className="text-[11px] tabular-nums text-muted-foreground">Menampilkan {items.length} dari {total} akun.</p>
            )}
        </section>
    );
}
```

Create `apps/web/src/features/rbac/role/components/copy-role-picker.tsx`:

```tsx
import { useState } from "react";
import { Copy, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useDebounce } from "@/shared/hooks";
import { useRoles } from "../use.role";

/** "Salin dari Jabatan…": lists non-system Roles (GET /rbac/roles?search=) only while open. */
export function CopyRolePicker({ currentRoleId, open, onOpenChange, onPick, disabled, isCopying }: {
    currentRoleId: string;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onPick: (roleId: string) => void;
    disabled: boolean;
    isCopying: boolean;
}) {
    const [search, setSearch] = useState("");
    const term = useDebounce(search.trim(), 300);
    const roles = useRoles({ search: term || undefined, page: 1, take: 20 }, open);
    const options = (roles.data?.items ?? []).filter((role) => role.id !== currentRoleId && !role.position.is_system);

    const change = (next: boolean) => {
        onOpenChange(next);
        if (!next) setSearch("");
    };

    return (
        <Popover open={open} onOpenChange={change}>
            <PopoverTrigger asChild>
                <Button type="button" variant="outline" size="sm" className="h-9 text-xs" disabled={disabled}>
                    {isCopying ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Copy className="size-4" aria-hidden />}
                    Salin dari Jabatan…
                </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-80 p-0">
                <Command shouldFilter={false}>
                    <CommandInput placeholder="Cari jabatan sumber..." value={search} onValueChange={setSearch} maxLength={100} />
                    <CommandList>
                        {roles.isLoading ? (
                            <div role="status" className="flex items-center gap-2 p-3 text-xs text-muted-foreground">
                                <Loader2 className="size-3.5 animate-spin" aria-hidden />
                                Memuat jabatan...
                            </div>
                        ) : roles.isError ? (
                            <p className="p-3 text-xs text-destructive">Daftar jabatan gagal dimuat.</p>
                        ) : (
                            <CommandEmpty>Jabatan tidak ditemukan.</CommandEmpty>
                        )}
                        {options.length > 0 && (
                            <CommandGroup heading="Salin hak akses dari">
                                {options.map((role) => (
                                    <CommandItem key={role.id} value={role.id} onSelect={() => { change(false); onPick(role.id); }}>
                                        <span className="min-w-0 flex-1 truncate text-xs font-bold text-foreground">{role.name}</span>
                                        <span className="shrink-0 text-[10px] tabular-nums text-muted-foreground">{role.permissions.length} izin</span>
                                    </CommandItem>
                                ))}
                            </CommandGroup>
                        )}
                    </CommandList>
                </Command>
            </PopoverContent>
        </Popover>
    );
}
```

- [ ] **Step 4: Write the final permission dialog**

Replace `apps/web/src/features/rbac/role/components/permissions-dialog.tsx`. Changes against the Task 15 version: the copy picker and its banner; the `title` tooltip on "Pilih semua" becomes a shadcn `Tooltip` (DS-N02, this file is already rewritten here).

```tsx
import { useEffect, useMemo, useState } from "react";
import { useAtomValue } from "jotai";
import { AlertTriangle, Copy, Loader2, Search, ShieldCheck, X } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { currentUserAtom } from "@/features/auth/auth.store";
import { PERMISSIONS } from "@/shared/permissions";
import type { ResponseRoleDTO } from "@erp/shared/rbac/role/role.schema";
import { getPermissionScopes, searchPermissionScopes } from "../../permission/permission-scopes";
import { usePermissionEditor } from "../use.permission-editor";
import { CopyRolePicker } from "./copy-role-picker";
import { PermissionChangeSummary } from "./permission-change-summary";
import { PermissionNavigation } from "./permission-navigation";
import { PermissionScopePanel } from "./permission-scope-panel";

/** Permission editor for a non-system Role. System Roles show "Akses penuh (otomatis)" in the sheet instead. */
export function PermissionsDialog({ open, onOpenChange, role, openCopyPicker = false }: {
    open: boolean;
    onOpenChange: (v: boolean) => void;
    role: ResponseRoleDTO | null;
    /** Open the "Salin dari Jabatan…" picker as soon as the editor is ready. */
    openCopyPicker?: boolean;
}) {
    const currentUser = useAtomValue(currentUserAtom);
    const editor = usePermissionEditor({ open, role, onSaved: () => onOpenChange(false) });
    const [copyOpen, setCopyOpen] = useState(false);
    const scopes = useMemo(() => getPermissionScopes(editor.catalog), [editor.catalog]);
    const matchingScopes = useMemo(() => searchPermissionScopes(scopes, editor.search), [editor.search, scopes]);
    const visibleScopes = editor.activeScope === "all" ? matchingScopes : matchingScopes.filter((scope) => scope.id === editor.activeScope);
    const detail = editor.detail ?? role;
    const isOwnRole = !!role && currentUser?.role === role.slug;
    const manageKey = PERMISSIONS.system.roleManage;
    const isRemovingOwnManage = isOwnRole && detail?.position.is_system === false && detail.permissions.includes(manageKey) && !editor.selected.has(manageKey);

    useEffect(() => {
        if (!open) {
            setCopyOpen(false);
            return;
        }
        if (openCopyPicker && editor.isInitialized) setCopyOpen(true);
    }, [editor.isInitialized, open, openCopyPicker]);

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="flex h-[90dvh] min-w-0 flex-col gap-0 overflow-hidden p-0 sm:max-w-5xl">
                <DialogHeader className="shrink-0 border-b border-border p-4 pr-12 text-left sm:p-5 sm:pr-12">
                    <div className="flex items-start gap-3">
                        <div className="shrink-0 rounded-md bg-primary/10 p-2.5"><ShieldCheck className="size-5 text-primary" /></div>
                        <div className="min-w-0 space-y-1">
                            <DialogTitle className="text-base font-bold text-foreground">Hak Akses — {role?.name}</DialogTitle>
                            <DialogDescription className="text-xs">Pilih modul, lalu centang izin yang dibutuhkan jabatan ini. Perubahan diterapkan setelah disimpan.</DialogDescription>
                        </div>
                    </div>
                </DialogHeader>

                <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:flex sm:flex-col sm:overflow-hidden sm:p-5">
                    {isOwnRole && (
                        <div className="mb-3 flex shrink-0 items-start gap-2 rounded-md border border-warning/25 bg-warning/10 p-3 text-xs text-warning">
                            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                            <span>Anda sedang mengubah jabatan sendiri. Mencabut izin <strong>Kelola jabatan</strong> akan menghilangkan akses Anda setelah token diperbarui atau Anda login kembali.</span>
                        </div>
                    )}
                    {editor.copiedFrom && (
                        <div role="status" className="mb-3 flex shrink-0 items-start gap-2 rounded-md border border-info/25 bg-info/10 p-3 text-xs text-foreground">
                            <Copy className="mt-0.5 size-4 shrink-0 text-info" aria-hidden />
                            <span>Pilihan izin diganti dengan hak akses <strong>{editor.copiedFrom.name}</strong>. Periksa ringkasan perubahan di bawah, lalu simpan. Tekan Batal untuk membuang salinan.</span>
                        </div>
                    )}

                    <div className="mb-4 flex shrink-0 flex-col gap-3 sm:flex-row sm:items-center">
                        <InputGroup className="h-9 min-w-0 flex-1 bg-card">
                            <InputGroupAddon><Search className="size-4 text-muted-foreground" /></InputGroupAddon>
                            <InputGroupInput aria-label="Cari permission" value={editor.search} onChange={(event) => editor.setSearch(event.target.value)} placeholder="Cari modul atau izin akses..." className="h-9 text-xs" />
                            {editor.search && <InputGroupAddon align="inline-end"><Button type="button" variant="ghost" size="icon" className="size-7" aria-label="Hapus pencarian izin" onClick={() => editor.setSearch("")}><X className="size-3.5" /></Button></InputGroupAddon>}
                        </InputGroup>
                        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
                            <span className="rounded-md bg-muted px-2 py-1.5 text-xs text-muted-foreground"><strong className="tabular-nums text-foreground">{editor.selected.size}</strong> / {editor.catalog.length} izin dipilih</span>
                            <CopyRolePicker
                                currentRoleId={role?.id ?? ""}
                                open={copyOpen}
                                onOpenChange={setCopyOpen}
                                onPick={(sourceId) => void editor.copyFrom(sourceId)}
                                disabled={!editor.isInitialized || editor.isError || editor.isCopying}
                                isCopying={editor.isCopying}
                            />
                            <Tooltip>
                                <TooltipTrigger asChild>
                                    <Button type="button" variant="outline" size="sm" className="h-9 text-xs" disabled={editor.isLoading || editor.isError || editor.catalog.length === 0} onClick={() => editor.toggleScope(editor.catalog.map((item) => item.key))}>
                                        {editor.selected.size === editor.catalog.length ? "Kosongkan semua" : "Pilih semua"}
                                    </Button>
                                </TooltipTrigger>
                                <TooltipContent side="top">Berlaku untuk seluruh katalog, termasuk izin di luar hasil pencarian</TooltipContent>
                            </Tooltip>
                        </div>
                    </div>

                    {editor.isError ? (
                        <div className="flex flex-1 flex-col items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
                            <AlertTriangle className="size-6 text-destructive" />
                            <p className="font-semibold text-foreground">Hak akses belum bisa dimuat</p>
                            <p className="text-xs">Coba muat ulang katalog dan data jabatan.</p>
                            <Button type="button" variant="outline" size="sm" onClick={editor.retry}>Coba lagi</Button>
                        </div>
                    ) : editor.isLoading ? (
                        <div role="status" className="flex flex-1 items-center justify-center gap-2 py-12 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />Memuat hak akses...</div>
                    ) : (
                        <div className="flex min-h-0 flex-1 flex-col gap-4 sm:flex-row sm:overflow-hidden">
                            <PermissionNavigation scopes={matchingScopes} selected={editor.selected} activeScope={editor.activeScope} onScopeChange={editor.setActiveScope} />
                            <div className="min-h-0 min-w-0 flex-1 sm:overflow-y-auto sm:pr-1">
                                <PermissionScopePanel scopes={visibleScopes} selected={editor.selected} onToggle={(key) => editor.toggleScope([key])} onToggleScope={editor.toggleScope} />
                            </div>
                        </div>
                    )}
                </div>

                <div className="shrink-0 border-t border-border bg-muted/30 p-4 sm:px-5">
                    <PermissionChangeSummary
                        added={editor.diff.added}
                        removed={editor.diff.removed}
                        selected={editor.selected}
                        onNavigate={() => editor.setActiveScope(scopes.find((scope) => scope.module === "purchase")?.id ?? "all")}
                    />

                    <DialogFooter className="mt-3 gap-2 sm:gap-2">
                        <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>Batal</Button>
                        {isRemovingOwnManage ? (
                            <ConfirmDialog
                                title="Konfirmasi Kehilangan Akses"
                                description="Anda akan kehilangan akses ke halaman ini setelah token diperbarui atau login kembali. Tetap simpan perubahan hak akses?"
                                confirmLabel="Tetap Simpan"
                                isPending={editor.updatePermissions.isPending}
                                onConfirm={editor.save}
                                trigger={<Button size="sm" className="bg-success font-bold text-success-foreground hover:bg-success/90" disabled={!editor.canSave}>{editor.updatePermissions.isPending ? "Menyimpan..." : "Simpan Hak Akses"}</Button>}
                            />
                        ) : (
                            <Button size="sm" className="bg-success font-bold text-success-foreground hover:bg-success/90" onClick={editor.save} disabled={!editor.canSave}>
                                {editor.updatePermissions.isPending ? "Menyimpan..." : "Simpan Hak Akses"}
                            </Button>
                        )}
                    </DialogFooter>
                </div>
            </DialogContent>
        </Dialog>
    );
}
```

- [ ] **Step 5: Write the Role sheet**

Create `apps/web/src/features/rbac/role/components/role-sheet.tsx`:

```tsx
import { useState } from "react";
import { AlertTriangle, Copy, KeyRound, ShieldCheck, Trash2 } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { divisionPath, type DivisionNode } from "../../division/division-tree";
import { useActionRole, useRole } from "../use.role";
import { PermissionsDialog } from "./permissions-dialog";
import { PermissionSummary } from "./permission-summary";
import { RoleAccountSection } from "./role-account-section";

const LABEL = "text-[10px] font-extrabold uppercase text-muted-foreground";

export function RoleSheet({ tree, roleId, onClose }: {
    tree: readonly DivisionNode[];
    roleId: string | null;
    onClose: () => void;
}) {
    return (
        <Sheet open={roleId !== null} onOpenChange={(open) => { if (!open) onClose(); }}>
            <SheetContent className="w-full gap-0 p-0 sm:max-w-md">
                {roleId && <RoleSheetBody key={roleId} roleId={roleId} tree={tree} onClose={onClose} />}
            </SheetContent>
        </Sheet>
    );
}

function RoleSheetBody({ roleId, tree, onClose }: { roleId: string; tree: readonly DivisionNode[]; onClose: () => void }) {
    const { role, isLoading, isError, refetch } = useRole(roleId);
    const { remove } = useActionRole();
    const [editor, setEditor] = useState<{ open: boolean; copy: boolean }>({ open: false, copy: false });

    if (isLoading) {
        return (
            <div role="status" className="flex flex-col gap-3 p-4">
                <SheetHeader className="p-0">
                    <SheetTitle className="text-base font-bold text-foreground">Memuat jabatan…</SheetTitle>
                    <SheetDescription className="sr-only">Data jabatan sedang dimuat.</SheetDescription>
                </SheetHeader>
                <Skeleton className="h-6 w-2/3" />
                <Skeleton className="h-24 w-full" />
                <Skeleton className="h-32 w-full" />
            </div>
        );
    }
    if (isError || !role) {
        return (
            <div className="flex flex-col gap-3 p-4">
                <SheetHeader className="p-0">
                    <SheetTitle className="text-base font-bold text-foreground">Jabatan tidak bisa dimuat</SheetTitle>
                    <SheetDescription className="text-xs">Jabatan mungkin sudah dihapus, atau koneksi terputus.</SheetDescription>
                </SheetHeader>
                <Button type="button" variant="outline" size="sm" className="w-fit" onClick={() => void refetch()}>Coba lagi</Button>
            </div>
        );
    }

    const path = divisionPath(tree, role.division.id);
    const isSystem = role.position.is_system;
    return (
        <>
            <SheetHeader className="border-b border-border p-4 pr-12">
                <SheetTitle className="text-base font-bold text-foreground">{role.name}</SheetTitle>
                <SheetDescription className="text-xs">{(path.length > 0 ? path : [role.division.name]).join(" / ")}</SheetDescription>
            </SheetHeader>
            <div className="flex flex-col gap-5 p-4">
                <dl className="grid grid-cols-2 gap-3 text-xs">
                    <div><dt className={LABEL}>Posisi</dt><dd className="font-bold text-foreground">{role.position.name}</dd></div>
                    <div><dt className={LABEL}>Rank</dt><dd className="font-mono font-bold tabular-nums text-foreground">{role.position.rank ?? "—"}</dd></div>
                    <div><dt className={LABEL}>Akun</dt><dd className="font-mono font-bold tabular-nums text-foreground">{role.account_count}</dd></div>
                    <div><dt className={LABEL}>Lintas divisi</dt><dd className="font-bold text-foreground">{role.position.is_cross_division ? "Ya" : "Tidak"}</dd></div>
                </dl>

                <section aria-labelledby={`role-access-${role.id}`} className="flex flex-col gap-2">
                    <h3 id={`role-access-${role.id}`} className={LABEL}>Hak akses</h3>
                    {isSystem ? (
                        <div className="flex flex-col gap-1.5">
                            <span className="inline-flex w-fit items-center gap-1 rounded-full border border-warning/25 bg-warning/10 px-2 py-0.5 text-[9px] font-black uppercase tracking-widest text-warning">
                                <ShieldCheck className="size-3" aria-hidden />
                                Akses penuh (otomatis)
                            </span>
                            <p className="text-xs text-muted-foreground">Jabatan sistem memakai semua izin secara otomatis. Daftar izin tidak dipakai.</p>
                        </div>
                    ) : (
                        <>
                            <PermissionSummary permissions={role.permissions} />
                            <Can perm={PERMISSIONS.system.roleManage}>
                                <div className="flex flex-wrap gap-2">
                                    <Button type="button" size="sm" onClick={() => setEditor({ open: true, copy: false })}>
                                        <KeyRound className="size-4" aria-hidden />
                                        Atur hak akses
                                    </Button>
                                    <Button type="button" variant="outline" size="sm" onClick={() => setEditor({ open: true, copy: true })}>
                                        <Copy className="size-4" aria-hidden />
                                        Salin dari Jabatan…
                                    </Button>
                                </div>
                            </Can>
                        </>
                    )}
                </section>

                <Can
                    perm={PERMISSIONS.system.accountAssign}
                    fallback={
                        <p className="text-xs text-muted-foreground">
                            <span className="font-bold tabular-nums text-foreground">{role.account_count}</span> akun memegang jabatan ini.
                        </p>
                    }
                >
                    <RoleAccountSection role={role} />
                </Can>

                {!isSystem && (
                    <Can perm={PERMISSIONS.system.roleManage}>
                        <section className="flex flex-col gap-2 border-t border-border pt-4">
                            <ConfirmDialog
                                title="Hapus Jabatan"
                                description={`Hapus jabatan "${role.name}"? Tindakan ini tidak bisa dibatalkan.`}
                                confirmLabel="Hapus"
                                variant="destructive"
                                onConfirm={async () => { await remove.mutateAsync(role.id); onClose(); }}
                                trigger={
                                    <Button type="button" variant="outline" size="sm" className="w-fit border-destructive/25 text-destructive hover:bg-destructive/10" disabled={role.account_count > 0}>
                                        <Trash2 className="size-4" aria-hidden />
                                        Hapus jabatan
                                    </Button>
                                }
                            />
                            {role.account_count > 0 && (
                                <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                                    <AlertTriangle className="size-3.5 text-warning" aria-hidden />
                                    Pindahkan semua akun ke jabatan lain sebelum menghapus.
                                </p>
                            )}
                        </section>
                    </Can>
                )}
            </div>
            {!isSystem && (
                <PermissionsDialog
                    open={editor.open}
                    onOpenChange={(open) => setEditor((current) => ({ ...current, open }))}
                    role={role}
                    openCopyPicker={editor.copy}
                />
            )}
        </>
    );
}
```

- [ ] **Step 6: Render the sheets from the panel**

In `apps/web/src/features/rbac/division/components/org-chart-panel.tsx`:
- Add the imports `import { RoleSheet } from "../../role/components/role-sheet";` and `import { DivisionSheet } from "./division-sheet";`.
- Insert directly before `<DivisionCreateDialog open={createRootOpen} ... />`:

```tsx
                <DivisionSheet
                    tree={tree}
                    divisionId={selection?.kind === "division" ? selection.id : null}
                    onClose={() => setSelection(null)}
                    onSelectRole={(id) => setSelection({ kind: "role", id })}
                />
                <RoleSheet
                    tree={tree}
                    roleId={selection?.kind === "role" ? selection.id : null}
                    onClose={() => setSelection(null)}
                />
```

- [ ] **Step 7: Check and verify in the browser**

Run: `bun run check:conventions && bunx vitest run src/test/rbac`
Expected: no new convention `error`; tests PASS (`permissions-dialog.test.tsx` still passes with the copy picker closed). `wc -l src/features/rbac/*/components/*.tsx` — every file under 400 lines. `bun run typecheck 2>&1 | grep -E "features/rbac/"` → no output.

Capture into `docs/superpowers/reviews/evidence/rbac-org-structure/` (super admin unless the item says otherwise):
- `division-sheet.png` — name, parent select (open: the Division and its sub-divisions are absent; labels show the path), Role list, "Tambah jabatan", actions.
- `division-parent-move.png` — move a Division to another parent and save; the chart redraws under the new parent.
- `division-add-role-existing.png` and `division-add-role-new.png` — pick an existing Position; type a new name → "Buat posisi “…”" → the new Role opens in the Role sheet; the new Position is last in "Posisi & Rank".
- `division-actions-disabled.png` — Division with children: "Sembunyikan"/"Hapus permanen" disabled with the hint; System Division: parent select disabled, no hide/delete.
- `role-sheet.png` — path, Position, rank, account count, permission summary, account list.
- `role-copy-summary.png` — "Salin dari Jabatan…" → pick a source → the info banner and "+N ditambahkan / −M dicabut" summary show before "Simpan Hak Akses"; "Batal" discards.
- `role-system.png` — System · Developer: badge "Akses penuh (otomatis)", no editor buttons, no delete.
- `role-assign-picker.png` — "Assign Account" picker with search; assign → toast, account moves, chart count updates.
- `role-assign-403.png` — assign the signed-in account itself → 403 toast; the picker stays open.
- `role-delete-disabled.png` — Role with accounts: delete disabled with the hint.
- `sheet-mobile.png` — 375 px: sheet takes the full width; no page-level horizontal scroll.
- Keyboard: Tab from a box → Enter opens the sheet → focus moves into the sheet → Escape closes it and focus returns. Record the result in the report.

- [ ] **Step 8: Commit**

```bash
git add apps/web/src/features/rbac docs/superpowers/reviews/evidence/rbac-org-structure
git commit -m "feat(web): add Division and Role sheets with copy and account assign

Refs #109"
```

### Task 20: Settings page, sidebar, route guard

**REQUIRED SKILL:** `frontend-ui-design`, `rbac-permissions`, `frontend-testing`, `frontend-type-safety`

**Files:**
- Modify (final version): `apps/web/src/features/rbac/components/index.tsx`
- Modify: `apps/web/src/components/layout/sidebar.config.ts:35-38,590`
- Modify: `apps/web/src/test/layout/sidebar.permissions.test.ts`
- Verify (no change): `apps/web/src/app/(application)/settings/index.tsx`, `apps/web/src/routeTree.gen.ts`

**Interfaces:**
- Consumes: `RBAC_READ_PERMISSIONS`, `rbacAccess` (Task 16); `OrgChartPanel` (Tasks 18–19); `RankPanel` (Task 17); `usePermissions` (`perms`, `isSuperAdmin`).
- Produces: `SYSTEM_ADMIN_PERMS` = the four READ_ANY keys (route guard, sidebar item, user-menu "Pengaturan" link); sidebar item "Struktur Organisasi" → `/settings`; final `RbacSettingsPage`.

Existing test changes in `apps/web/src/test/rbac/**` made by this plan (for the reviewer):

| File | Change | Task | Reason |
|---|---|---|---|
| `position-form.test.tsx` | Deleted | 15 | `PositionFormDialog` (Division × name form) removed |
| `position-panel.test.tsx` | Deleted | 15 | `PositionPanel` table removed; replaced by the rank tab and the chart |
| `rbac.schema.test.ts` | Deleted | 15 | Asserted the removed Position shape; shared contract tests own schemas |
| `division.service.test.ts` | Rewritten | 15 | New endpoints (`tree`, `parent_id`) and response parsing |
| `position.service.test.ts` | Rewritten | 15 | Position master contract (`saveOrder`, `remove`) |
| `use.permission-editor.test.tsx` | Rewritten + extended | 15, 16 | Editor works on Role; copy tests |
| `permissions-dialog.test.tsx` | Rewritten | 15 | `role` prop, `system:role:manage` self-lockout |
| `permission-scope-panel.test.tsx` | Import path | 15 | File moved to `role/components` |
| `permission-selection.test.ts` | Import path + extended | 15, 16 | File moved to `role/`; copy helper tests |
| `division-form.test.tsx` | Rewritten | 18 | `DivisionFormDialog` replaced by `DivisionCreateDialog` |
| `permission-scopes.test.ts`, `permissions-grouping.test.ts` | Unchanged | — | No moved import |

- [ ] **Step 1: Write the failing sidebar tests**

In `apps/web/src/test/layout/sidebar.permissions.test.ts`:
1. Add `SYSTEM_ADMIN_PERMS,` to the import list from `@/components/layout/sidebar.config`.
2. Replace every `"Divisi & Hak Akses"` with `"Struktur Organisasi"` (the `GATED` list and lines 191, 199, 277, 292, 299).
3. Replace the whole test `it("does not expose Settings for account-assignment permission alone", ...)` with:

```ts
    it("shows Struktur Organisasi for the account-assignment permission alone", () => {
        const groups = filterSidebarGroups(SIDEBAR_GROUPS, canFrom([PERMISSIONS.system.accountAssign]));
        expect(titlesOf(groups).has("Struktur Organisasi")).toBe(true);
        expect(titlesOf(groups).has("Manajemen User")).toBe(false);
    });

    it("shows Struktur Organisasi for the role-management permission alone", () => {
        const groups = filterSidebarGroups(SIDEBAR_GROUPS, canFrom([PERMISSIONS.system.roleManage]));
        expect(titlesOf(groups).has("Struktur Organisasi")).toBe(true);
    });

    it("gates Struktur Organisasi on exactly the four READ_ANY keys and links it to /settings", () => {
        expect([...SYSTEM_ADMIN_PERMS].sort()).toEqual([
            PERMISSIONS.system.accountAssign,
            PERMISSIONS.system.divisionManage,
            PERMISSIONS.system.positionManage,
            PERMISSIONS.system.roleManage,
        ].sort());
        expect(itemsOf(SIDEBAR_GROUPS, "Struktur Organisasi")[0]?.url).toBe("/settings");
    });
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `bunx vitest run src/test/layout/sidebar.permissions.test.ts`
Expected: FAIL — "Struktur Organisasi" not found; `SYSTEM_ADMIN_PERMS` has two keys.

- [ ] **Step 3: Update the sidebar config**

In `apps/web/src/components/layout/sidebar.config.ts`:
- Add `import { RBAC_READ_PERMISSIONS } from "@/features/rbac/rbac-access";` after the `po-permissions` import.
- Replace lines 35–38 with:

```ts
/** Opens /settings (Struktur Organisasi). Same keys as BE READ_ANY (spec §8). */
export const SYSTEM_ADMIN_PERMS: PermissionKey[] = [...RBAC_READ_PERMISSIONS];
```

- Replace `title: "Divisi & Hak Akses",` with `title: "Struktur Organisasi",`.

`apps/web/src/app/(application)/settings/index.tsx` already calls `requirePermission(context.store, SYSTEM_ADMIN_PERMS)` (any-of), and `sidebar.tsx:118` already wraps the "Pengaturan" user-menu link in `<Can anyOf={SYSTEM_ADMIN_PERMS}>`. No edit there.

- [ ] **Step 4: Write the final settings page**

Replace `apps/web/src/features/rbac/components/index.tsx`:

```tsx
import { useMemo } from "react";
import { ListOrdered, Network } from "lucide-react";
import { usePageTitle } from "@/components/providers/page-title";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { usePermissions } from "@/features/auth/use.permissions";
import { OrgChartPanel } from "@/features/rbac/division/components/org-chart-panel";
import { RankPanel } from "@/features/rbac/position/components/rank-panel";
import { rbacAccess } from "@/features/rbac/rbac-access";

export function RbacSettingsPage() {
    usePageTitle("Struktur Organisasi");
    const { perms, isSuperAdmin } = usePermissions();
    const access = useMemo(() => rbacAccess(perms, isSuperAdmin), [perms, isSuperAdmin]);

    return (
        <div className="flex w-full flex-col gap-5">
            <div>
                <h1 className="text-2xl font-bold tracking-tight bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent uppercase">
                    Struktur Organisasi
                </h1>
                <p className="text-sm text-muted-foreground font-medium">
                    Atur divisi, posisi, jabatan, dan hak akses. Klik kotak divisi atau jabatan untuk membuka detailnya.
                </p>
            </div>

            {!access.canView ? (
                <Card className="rounded-md border-border shadow-none">
                    <CardContent className="p-10 text-center text-sm text-muted-foreground">
                        Anda tidak memiliki akses ke struktur organisasi.
                    </CardContent>
                </Card>
            ) : (
                <Tabs defaultValue="chart">
                    <TabsList>
                        <TabsTrigger value="chart" className="gap-1.5">
                            <Network className="h-3.5 w-3.5" aria-hidden />
                            Bagan
                        </TabsTrigger>
                        {access.showRankTab && (
                            <TabsTrigger value="rank" className="gap-1.5">
                                <ListOrdered className="h-3.5 w-3.5" aria-hidden />
                                Posisi & Rank
                            </TabsTrigger>
                        )}
                    </TabsList>
                    <TabsContent value="chart" className="mt-4">
                        <OrgChartPanel access={access} />
                    </TabsContent>
                    {access.showRankTab && (
                        <TabsContent value="rank" className="mt-4">
                            <RankPanel access={access} />
                        </TabsContent>
                    )}
                </Tabs>
            )}
        </div>
    );
}
```

- [ ] **Step 5: Run the tests and the FE gate**

Run: `bunx vitest run src/test/layout src/test/rbac src/test/auth src/test/user`
Expected: PASS.

Run: `git diff --exit-code -- "src/app/(application)/settings/index.tsx" src/routeTree.gen.ts` → exit 0 (no change).
Run: `grep -rn "Divisi & Hak Akses" src` → no output.
Run: `grep -rln "PERMISSIONS.system.positionManage" src/features src/components` → only `features/rbac/rbac-access.ts`, `features/rbac/position/components/rank-item.tsx`, `features/rbac/position/components/rank-panel.tsx` (the Position master gate). Any other hit is a leftover of the old "Position holds permissions" model; fix it.

Run: `bun run gate`
Expected: exit 0 (conventions, architecture, typecheck, logic tests). Typecheck needs the BE track to compile (`src/lib/api-client.ts` imports `@erp/api`). If the BE track is not green yet, record `gate BLOCKED (BE typecheck)` with the first BE error and stop; the coordinator schedules this step after BE Task 10.

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/features/rbac/components/index.tsx apps/web/src/components/layout/sidebar.config.ts apps/web/src/test/layout/sidebar.permissions.test.ts
git commit -m "feat(web): rename settings to Struktur Organisasi and open it to all RBAC keys

Refs #109"
```

### Task 21: FE security review (checkpoint)

**REQUIRED SKILL:** `frontend-security-review`, `rbac-permissions`

**Files:**
- Create: `docs/superpowers/reviews/2026-10-16-rbac-org-structure-fe-security-evidence.md`

- [ ] **Step 1: Run the skill over the FE diff**

Run: `git diff <contract SHA>..HEAD -- apps/web` and apply the `frontend-security-review` checklist. Check at minimum:
1. `/settings` guard and sidebar use `SYSTEM_ADMIN_PERMS` = BE `READ_ANY` (4 keys); no FE path widens access beyond the BE gate.
2. Every mutation control sits inside `<Can>` with the key in the Task 19 gating map and the Task 17 rank controls (`position:manage`; create `anyOf(position, role)`).
3. `useRbacAccounts` never fetches without `system:account:assign` (`skipToken`), and its query key carries the signed-in account id (no cross-session cache read of names/emails in the same tab).
4. `accountService.list` drops fields outside `ResponseRbacAccountSchema`; `GET /rbac/roles`, `/roles/:id`, `/divisions/tree` responses hold no account name or email.
5. Copy picker lists only non-system Roles; `copyFrom` refuses a system source; nothing is saved without "Simpan Hak Akses".
6. Self-lockout confirmation for removing own `system:role:manage`.
7. 403/409 (`assign`, `PUT permissions`, `PUT order`) show a toast and never a success state; stale order reloads the list.
8. Account, Role, Division and Position names render as text only: no `dangerouslySetInnerHTML`, no `href`/`src` from data, no HTML in `ConfirmDialog` descriptions.
9. No user-controlled redirect, no new `VITE_*` variable, no token or account data in `localStorage`/`sessionStorage` (`grep -rn "localStorage\|sessionStorage" apps/web/src/features/rbac apps/web/src/features/auth/auth-display.ts` → no hit).
10. `roleDisplayName` never throws on a malformed cached session (Review Focus 5).

- [ ] **Step 2: Write the evidence file and commit**

The evidence file holds: scope (diff range, files), the commands run with exit codes, a findings table (`id | severity | file:line | issue | proposed fix`), the result of each numbered check above, and `Outcome: checkpoint`.

```bash
git add docs/superpowers/reviews/2026-10-16-rbac-org-structure-fe-security-evidence.md
git commit -m "docs(review): RBAC org structure frontend security evidence

Refs #109"
```

End the launch with `Outcome: checkpoint`. Do not fix findings in this launch.

### Task 22: FE testing gate, browser evidence, code review

**REQUIRED SKILL:** `frontend-testing`, `frontend-code-review`, `frontend-ui-design`, `webapp-testing`

**Files:**
- Modify: only files named by accepted findings from Task 21 and from the code review.
- Create: remaining screenshots under `docs/superpowers/reviews/evidence/rbac-org-structure/`.

- [ ] **Step 1: Apply the accepted security fixes, if any**

Logic fixes follow TDD in `apps/web/src/test/rbac/` or `apps/web/src/test/user/`. Presentation fixes get a new screenshot.

- [ ] **Step 2: Run the FE gates**

Run: `cd apps/web && bun run gate && bun run test`
Expected: exit 0 for both (`bun run test` includes the UI partition: `permissions-dialog`, `permission-scope-panel`, `division-form`, `sidebar-nav`).

- [ ] **Step 3: Browser checklist**

Use the API from the same worktree with the migration applied to the local dev DB. Capture every item still `PENDING` from Tasks 17–19, then these:

1. **Review Focus 4 — account-assign-only user.** As a super admin create a Role (for example "Produksi · Admin RBAC") with only `system:account:assign`, and assign a test account to it. Sign in as that account.
   - Sidebar shows "Struktur Organisasi"; `/settings` opens; only the "Bagan" tab shows (no "Posisi & Rank") → `assign-only-page.png`.
   - The "Mode lihat" note shows; no "Divisi puncak"; Division sheet has no save, parent select, "Tambah jabatan", sub-division, hide or delete → `assign-only-division-sheet.png`.
   - Role sheet shows the summary, the account list and "Assign Account"; no "Atur hak akses", "Salin dari Jabatan…" or "Hapus jabatan" → `assign-only-role-sheet.png`.
   - Search by an account name finds its Role → `assign-only-account-search.png`.
   - Assign an account to a Role whose keys the actor does not hold → 403 toast (delegation rule) → `assign-only-403.png`.
2. **`system:role:manage`-only user.** "Posisi & Rank" shows with "Tambah" only; Role sheet shows the editor; account list hidden, account count shown; network panel shows no `GET /rbac/accounts` request → `role-manage-only.png`.
3. **Review Focus 5 — session display.** Sidebar and topbar show "<Divisi> · <Posisi>" for a normal account and "System · Developer" for the developer account → `sidebar-role-name.png`. Reload `/settings` directly: no crash; `/api/auth/me` returns 200 in the network panel.
4. **Rank DnD keyboard.** Tab to a handle, Space, ArrowUp ×2, Space; the screen reader live region text is in Indonesian (inspect the `aria-live` region of `DndContext`) → `rank-keyboard-announce.png`.
5. **Mobile (375 px).** Tree list, sheets and the rank tab; no page-level horizontal scroll → `mobile-*.png`.
6. **User module.** `/user`: column "JABATAN", filter "Semua Jabatan", row action "Ganti Jabatan" saves → `user-role.png`. `/me` shows the Role name → `me-role.png`.

Record every screenshot path and every item that could not be checked (with the reason) in the final report.

- [ ] **Step 4: Run `frontend-code-review` on `git diff <contract SHA>..HEAD -- apps/web`**

Fix findings with severity high or medium (logic fixes with a test first). Record the result in the final report.

- [ ] **Step 5: Commit**

```bash
git add apps/web docs/superpowers/reviews/evidence/rbac-org-structure
git commit -m "fix(web): address RBAC org structure frontend review

Refs #109"
```

Skip the commit when there is no change. End the launch with `Outcome: succeeded`.

---


## Phase 3 — Integration (coordinator)

### Task 23: Root gates, migration dump check, whole-branch review, push and PR

**REQUIRED SKILL:** `verification-before-completion`, `requesting-code-review`, `finishing-a-development-branch`

**Files:**
- Modify: this plan (ledger, contract lock record, test slots)
- Create: `docs/superpowers/reviews/2026-10-16-rbac-org-structure-code-branch-review-r<n>.md`

**Interfaces:**
- Consumes: settled BE track (Task 13 `succeeded`) and FE track (Task 22 `succeeded`); evidence files from Tasks 12 and 21.
- Produces: pushed branch, PR to `main` with `Closes #109`.

- [ ] **Step 1: Root gates**

```bash
cd /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/feature-rbac-org-structure
bun run check:workflow     # only if skills/docs changed
bun run gate
bun run check:security
bun run check:parity
cd apps/api && bun test --serial src/test/migration/rbac-org-structure.migration.test.ts
```

Expected: every command exit 0. Record each result in the ledger. Known pre-existing failure: `forecast-growth.seed.test.ts` needs `SEED_TARGET_DB` (#113); report it separately, do not count it as a regression.

- [ ] **Step 2: Production dump check (Task 6 procedure)**

Ask the user for a fresh `pg_dump -Fc` of production. Run the Task 6 snapshot and compare procedure on `flamboyan_rbac_dump_test`. Expected: `compare` exit 0. Drop the database after the check. Do not keep the dump inside the repository.

- [ ] **Step 3: Whole-branch review loop**

Run `.claude/skills/orchestrated-pipeline/references/review-loop.md` with stage `code-branch`, diff `<base SHA>..HEAD`. Show the reviewer log in an Orca tab (`orca terminal create --worktree current --title "Codex reviewer (read-only) — #109 code-branch r<n>" --command "tail -n +1 -f <log>"`).

Expected: `APPROVED`, or only low findings after the cap (record under "Risks accepted").

- [ ] **Step 4: Push and PR**

```bash
git push -u origin feature/rbac-org-structure
gh pr create --base main --head feature/rbac-org-structure --milestone "RBAC Org Structure" --label enhancement \
  --title "feat(rbac): org structure — Division tree, Position master, Role" --body-file <ledger-based body>
```

The PR body lists: verification ledger, review rounds, accepted risks, the deploy note (spec §4.1: access gap up to `ACCESS_TOKEN_TTL_SEC`), the production cleanup checklist link (#109 comment), and `Closes #109`. End with the Claude Code attribution line.

- [ ] **Step 5: Session-2 report**

Report in the `orchestrated-pipeline` session-2 format and stop. The user decides merge, revise, or close.

---

## Pipeline ledger

| Stage | Agent:model | Transport | Commit in → out | Command | Exit | Output |
|---|---|---|---|---|---|---|
| Readiness | claude:claude-opus-5-5; antigravity:gemini-3.8-flash-high | orca | 11aaa49a → — | worker-start smoke (`ctx_0def8d072809`, `ctx_bef9a947440b`) | succeeded | both released |
| Task 0 | coordinator | — | → 14cd0016 | worktree, merge #108 branch, `flamboyan_rbac_test`, baseline | 0 | API 234 pass; web logic 1310 pass |
| P1 contract lock (Tasks 1–2) | claude:claude-opus-5-5 | orca | 769a50a6 → uncommitted | `ctx_9f46cdd6ebd2` | succeeded | migrate diff: 2 pre-existing raw-SQL indexes only (accepted); commit blocked by hook → user decision: one commit per track |
| P2 BE launch 1 (Tasks 3–12) | claude:claude-opus-5-5 | orca | uncommitted | `ctx_c85f55a6eff5` | checkpoint | 7 security findings (3 low, 4 info) dispositioned |
| P2 BE continuation (F3–F6, Task 13) | claude:claude-opus-5-5 | orca | uncommitted → b7d0b30d | `ctx_1497fd840301` | succeeded | API full 3431 pass / 2 fail (#113) |
| P2 FE launch 1 (Tasks 14–21) | antigravity:gemini-3.8-flash-high | orca | uncommitted | `ctx_53de6dbcfdee` | checkpoint | 3 info; coordinator web gate 1386 pass |
| P2 FE continuation (Task 22) | antigravity:gemini-3.8-flash-high | orca | uncommitted → 9e7f7659 | `ctx_6d054697d176` | succeeded | 27 screenshots |
| BE fix 1 (code-be r1 + BSEC001) | claude:claude-opus-5-5 | orca | b7d0b30d+FE → 286dc8f4 | `ctx_e6eb1d0c258c` | succeeded | check:security PASS |
| BE fix 2 (lock-wait tests) | claude:claude-opus-5-5 | orca | 9e7f7659 → d5804b84 | `ctx_e262d8250f40` | succeeded | 5 tests, RED with lock removed |
| BE fix 3 (docs) | claude:claude-opus-5-5 | orca | d5804b84 → 516e548c | `ctx_557d707a27d4` | succeeded | postman:validate 0 |
| FE fix 1 (copy picker, zoom, hierarchy check) | antigravity:gemini-3.8-flash-high | orca | 516e548c → 0494e20b | `ctx_6be0d0c33253` | succeeded | 8 hierarchy screenshots |
| FE fix 2 (system Roles in user dialogs) | antigravity:gemini-3.8-flash-high | orca | 3ee1d567 → 6c2bfded | `ctx_9f91d852dbce` failed (`terminal_handle_stale`) → retry `ctx_0dd0dd7c322e` | succeeded | user tests 26 pass |
| Task 23 gates | coordinator | — | aed01369 | `bun run gate`, `check:security`, migration test, API full | 0 / PASS / 2 pass / 3440 pass 2 fail (#113) | logs in coordinator scratchpad |

## Review rounds

| Stage | Round | Reviewer | Commit | Verdict | Open high/medium | File |
|---|---|---|---|---|---|---|
| spec | r1–r7 | codex:gpt-6-luna (high) | 33a2aba9 → de7dc3cc | REVISE ×7, closed by user decision | 0 after r7 fixes | `…-spec-review-r1…r7.md` |
| plan | r1–r5 | codex:gpt-6-luna (high) | 80bcbb4e → 12ca12af | r5 APPROVED | 0 (1 low accepted) | `…-plan-review-r1…r5.md` |
| code-be | r1–r5 | codex:gpt-6-luna (high) | b7d0b30d → 516e548c | r5 APPROVED | 0 (1 low accepted; r2 F1 → #133) | `…-code-be-review-r1…r5.md` |
| code-fe | r1–r2 | codex:gpt-6-luna (high) | 9e7f7659 → 0494e20b | r2 APPROVED | 0 (2 low accepted) | `…-code-fe-review-r1…r2.md` |
| code-branch | r1–r3 | codex:gpt-6-luna (high) | aed01369 → 6c2bfded | r3 APPROVED (r2 BLOCKED, opened by user decision) | 0 | `…-code-branch-review-r1…r3.md` |
