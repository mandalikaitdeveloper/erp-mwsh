# Plan: RM anchor groups (Kertas Tester)

Date: 2026-10-21 · Branch: `feature/rm-paper-tester` (flow §2.0) · Tier: Full
Modules: [forecast / anchor-group](../modules/forecast/anchor-group/README.md)

## Change brief

Add anchor groups to Forecast Settings and a `TESTER` tab to Recommendation. An anchor group
holds a base RM (Kertas Absorb), its sheet conversion, and member RM (Kertas Tester) with a
yield per sheet. In `FG_BOM` mode the anchor need comes from the uncovered member need, not from
the recipe anchor line. This replaces the legacy barcode prefixes and literal factors.

Design: [README](../modules/forecast/anchor-group/README.md) (BR1–BR13, AC1–AC11, AB1–AB6),
[data](../modules/forecast/anchor-group/data.md), [flow](../modules/forecast/anchor-group/flow.md),
[api](../modules/forecast/anchor-group/api.md), [ui](../modules/forecast/anchor-group/ui.md).
DESIGN review approved at `3487c841` (r5).

Non-goals: `RM_ENGINE` mode and the RM run, recipe edits, an override cascade, a formula
engine, an endpoint for `paired_fg_id`, a change of the committed seed fixtures (local trial
data stays in `erp_v1` only).

## Tasks

| # | Track | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | contract | migration | `apps/api/prisma/schema.prisma` (`RmAnchorGroup`, `RmAnchorGroupItem`, enums `RmAnchorRole`, `RmAnchorDemandMode`, `RmPlanningGroup` + `TESTER`), `apps/api/prisma/migrations/<ts>_rm_anchor_groups/migration.sql` (CHECKs, partial unique index, see N1) | `backend-database` | D01, D11, D13, L014 | Two phases (`orchestrator` O4). From `apps/api`: `migrate deploy` and `migrate status` on the track dev db; `bunx prisma generate`; `migrate deploy` on the track test db; `bun run test:migration` | – |
| T2 | contract | shared contract | `packages/shared/src/forecast/rm/anchor-group.schema.ts`, `anchor-group.schema.test.ts`, `packages/shared/src/forecast/rm/rm-planning.schema.ts` (+`TESTER`, optional `anchor` row object), `rm-planning.schema.test.ts`, `packages/shared/src/forecast/rm/index.ts`, `packages/shared/src/enums.ts`, `packages/shared/src/rbac/permissions.ts` (`forecast:rm:anchor-groups`) | `backend-module`, `backend-auth` | H01, H03, H06, S01, S10, BR1–BR4 | `cd packages/shared && bun test src/forecast/rm` (bounds, strict body, one anchor, 1–200 members, usage fields per mode fail first); `bun run --cwd packages/shared gate`; `bun run check:parity` | T1 |
| T3 | be | service | `apps/api/src/modules/application/forecast/rm/anchor-group/anchor-group.{schema,service}.ts`, `apps/api/src/test/forecast/rm/anchor-group/anchor-group.service.test.ts` | `backend-module`, `backend-database`, `backend-testing` | A04, A05, D03, D12, D13, E01, BR5, BR5b, BR6 | `bun run --cwd apps/api test src/test/forecast/rm/anchor-group/anchor-group.service.test.ts` (AC5 cases, AB2 and AB3 parallel tests fail first) | T2 |
| T4 | be | endpoint | `anchor-group.{controller,route}.ts`, `forecast/rm/rm-forecast.route.ts` (mount `/anchor-groups`), `apps/api/prisma/seed-data/rbac.ts` (grant), `apps/api/src/test/forecast/rm/anchor-group/anchor-group.routes.test.ts` | `backend-endpoint`, `backend-auth`, `backend-testing` | A01, S01, S02 (activity log), H05, AC10 | `bun run --cwd apps/api test src/test/forecast/rm/anchor-group/` (401, 403, AC10 read keys, AB1 fail first); `bun run --cwd apps/web typecheck` | T3 |
| T5 | be | service | `forecast/rm/anchor-group/anchor-group.calc.utils.ts` (pure: usage product, coverage allocation, sheets, packs, stock unit, guard), `apps/api/src/test/forecast/rm/anchor-group/anchor-group.calc.utils.test.ts` | `backend-testing`, `backend-database` | S12, BR7, BR8, BR12 | `bun run --cwd apps/api test src/test/forecast/rm/anchor-group/anchor-group.calc.utils.test.ts` (AC1, AC2, AC4 both cases, AC9, AC11 fail first) | T2 |
| T6 | be | service | `forecast/rm/internal/rm-planning.source.shared.ts`, `forecast/rm/anchor-group/anchor-group.read.shared.ts` (validity BR6a, member source, anchor source), `apps/api/src/test/forecast/rm/rm-planning.source.test.ts`, `apps/api/src/test/forecast/rm/anchor-group/anchor-group.read.test.ts` | `backend-database`, `backend-testing` | D09, N1–N3, BR5b, BR6a, BR9, BR10, BR13 | `bun run --cwd apps/api test src/test/forecast/rm/rm-planning.source.test.ts src/test/forecast/rm/anchor-group/anchor-group.read.test.ts` (AC3, AC5a, AC7 fail first); existing `rm-planning.source.test.ts` cases stay green | T5, T3 |
| T7 | be | service | `forecast/rm/internal/rm-planning.scope.shared.ts`, `rm-planning.read.shared.ts`, `rm-planning.report.shared.ts`, `rm-forecast.read.shared.ts` (anchor row object, `TESTER` only in `FG_BOM`), `forecast/rm/internal/rm-recommendation-settings.shared.ts`, `apps/api/src/test/forecast/rm/rm-planning.scope.test.ts`, `rm-planning.read.test.ts`, `rm-planning.report.test.ts` | `backend-endpoint`, `backend-database`, `backend-testing`, `export-csv`, `print-report` | D05, D09, D10, H06, BR11, see N2 | `bun run --cwd apps/api test src/test/forecast/rm/` (AC6 list, count, search, sort, report, export; AC8 equality in `RM_ENGINE` fail first) | T6 |
| T8 | be | endpoint | `anchor-group.{controller,route}.ts` (preview), `anchor-group.read.shared.ts`, `anchor-group.routes.test.ts` | `backend-endpoint`, `backend-testing` | H05, D09, flow → Preview | `bun run --cwd apps/api test src/test/forecast/rm/anchor-group/` (preview 400, 404, 409 `RM_ENGINE`, 409 invalid group fail first) | T7 |
| T9 | be | jobs | `apps/api/scripts/backfill-paired-rm.ts`, `apps/api/src/test/scripts/backfill-paired-rm.test.ts`, `apps/api/package.json` (script `backfill:paired-rm`) | `backend-database`, `backend-testing` | D12, D14, flow → One-off script | `bun run --cwd apps/api test src/test/scripts/backfill-paired-rm.test.ts` (dry run writes 0 rows; ambiguous case, deleted case, Others case skipped; apply guard `paired_fg_id IS NULL` fail first) | T1 |
| T10 | fe | api-client | `apps/web/src/features/forecast/settings/anchor-group.{service,queries}.ts`, `use.anchor-group.ts`, `apps/web/src/test/forecast/settings/anchor-group.service.test.ts`, `use.anchor-group.test.tsx` | `frontend-api-client`, `frontend-testing` | FA02, FT02, FQ01, FQ07 | `bun run --cwd apps/web test:logic src/test/forecast/settings/anchor-group` (exact `apiFetch` calls, invalidation on create, update, delete fail first) | T2 |
| T11 | fe | form | `apps/web/src/features/forecast/settings/components/anchor-group-section.tsx`, `anchor-group-form-dialog.tsx`, `anchor-group-preview-dialog.tsx`, `anchor-group-form.schema.ts`, `settings-sidebar.tsx`, `use.settings.ts` (section `anchor`), `apps/web/src/features/rbac/permission/permission-scopes.ts`, `apps/web/src/test/forecast/settings/components/anchor-group-*.test.tsx`, `apps/web/src/test/rbac/permission-scopes.test.ts` | `frontend-forms`, `frontend-ui`, `frontend-auth`, `frontend-testing` | FF01–FF05, FS01, FU01, DS-N01–N04, FD04 | `bun run --cwd apps/web test:ui src/test/forecast/settings/components/anchor-group` (409 mapped to member row, usage fields only for `OUTLET_USAGE`, no create control without the key fail first); `bun run --cwd apps/web test:logic src/test/rbac/permission-scopes.test.ts`; `visual: /forecast/settings?section=anchor` | T10 |
| T12 | fe | ui | `apps/web/src/features/forecast/rm/components/planning-columns.tsx`, `recommendation-columns.tsx`, `need-override-dialog.tsx`, `index.tsx`, `planning-navigation.ts`, `apps/web/src/components/layout/sidebar.config.ts` (menu "Kertas Tester"), `apps/web/src/test/forecast/rm/components/*.test.tsx`, `apps/web/src/test/forecast/rm/planning-navigation.test.ts` | `frontend-ui`, `frontend-route`, `frontend-testing` | FD04, FU06, DS-xxx, H06 | `bun run --cwd apps/web test:ui src/test/forecast/rm/components` (group and role columns, "Anchor di-override" badge, tab hidden in `RM_ENGINE` fail first); `bun run --cwd apps/web test:logic src/test/forecast/rm/planning-navigation.test.ts`; `visual: /forecast/rm?group=TESTER` | T2 |
| T13 | docs | docs | `docs/modules/forecast/anchor-group/` (status `implemented`), `docs/modules/forecast/README.md`, `docs/prd/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json` (folder Forecast → Anchor groups), `docs/testing/forecast-anchor-group-fe-uit.md` | `module-documentation` | – | links resolve; status `implemented`; `bun run --cwd apps/api postman:validate`; runs before the last CODE review | T8, T9, T11, T12 |

Notes (only decisions a skill template cannot show):
- N1: `prisma migrate dev` does not write CHECK constraints or the partial unique index. Phase A
  creates the migration with `--create-only`. Phase B appends the CHECKs from data.md and the
  index `rm_anchor_group_items_one_anchor` on `group_id` where `role = 'ANCHOR'`. Declare the
  index in `schema.prisma` too (L014), so a later `migrate dev` proposes no drop.
- N2: one batched query loads every group and item with validity per request. The scope SQL
  joins that set once. No query per row or per group (D09).
- N3: `loadRmPlanningSource` keeps its signature. A new step after `loadBomProjection` removes
  the anchor lines of member FG of valid groups and adds the group anchor need. `RM_ENGINE` code
  paths do not call it (AC8).
- N4: the FE tab and the settings section type against the `@erp/shared` DTOs from T2. Run
  `bun run check:parity` without `--strict` in the `fe` worktree; O7 runs `--strict`.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | claude:claude-opus-5-5 (main executor) | `feature/rm-paper-tester` (this checkout) | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`, `packages/shared/src/forecast/rm/`, `packages/shared/src/enums.ts`, `packages/shared/src/rbac/permissions.ts` (no route, flow §6.2) | `apps/web/`, `apps/api/src/` |
| be | claude:claude-opus-5-5 (main executor) | `../ERP-FLAMBOYAN-rm-paper-tester-be` · `feature/rm-paper-tester-be` | `apps/api/src/modules/application/forecast/rm/`, `apps/api/src/test/forecast/rm/`, `apps/api/src/test/scripts/backfill-paired-rm.test.ts`, `apps/api/scripts/backfill-paired-rm.ts`, `apps/api/package.json`, `apps/api/prisma/seed-data/rbac.ts`; after the contract SHA also the contract paths | `apps/web/` |
| fe | claude:claude-opus-5-5 (parallel executor) | `../ERP-FLAMBOYAN-rm-paper-tester-fe` · `feature/rm-paper-tester-fe` | `apps/web/src/features/forecast/settings/`, `apps/web/src/features/forecast/rm/`, `apps/web/src/test/forecast/settings/`, `apps/web/src/test/forecast/rm/`, `apps/web/src/components/layout/sidebar.config.ts`, `apps/web/src/features/rbac/permission/permission-scopes.ts`, `apps/web/src/test/rbac/permission-scopes.test.ts` | `apps/api/`, `packages/` |
| docs | orchestrator (this session) | `feature/rm-paper-tester`, after the tracks merge | `docs/modules/forecast/`, `docs/prd/README.md`, Postman collection, `docs/testing/forecast-anchor-group-fe-uit.md`, the plan's ledger | `apps/*/src/`, `packages/` |

## Execution Context

- Execution mode: `PENDING`
- Transport: `cli`
- Orchestrator: `claude:claude-opus-5-5` (this session)
- Doc author: `claude:claude-opus-5-5`
- Doc reviewer: `codex:gpt-6.1-sol`, effort medium (user choice 2026-10-21)
- Main executor (contract + be): `claude:claude-opus-5-5`
- Parallel executors (fe, be-<module>, or `none`): fe = `claude:claude-opus-5-5`
- Code reviewer: `codex:gpt-6.1-sol`, effort medium (user choice 2026-10-21)
- Review cap: 5
- Cost cap per Claude worker launch: USD 15
- Finish: stop before push
- GitHub tracking: no
- Team mode: solo
- Contract SHA: `PENDING`
- Fork SHA (track worktrees start here): `PENDING`
- Base commit: `PENDING`
- Environment per track (development database, test database, `REDIS_DB` index, API port, Vite port): `PENDING` (proposal: contract and be `flamboyan_rm_tester_be` / `flamboyan_rm_tester_be_test`, `REDIS_DB` 3; fe Vitest only, no database)

## Ledger

Format and writer: `docs/ai-development-flow.md` §7.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| DESIGN r1 | – | codex:gpt-6.1-sol (medium) | `04bcaf46` | `codex exec -s read-only` | 0 | REVISE, `docs/reviews/2026-10-21-rm-anchor-group-design-r1.md` |
| DESIGN r2 | – | codex:gpt-6.1-sol (medium) | `9828d308` | `codex exec -s read-only` | 0 | REVISE, `…-design-r2.md` |
| DESIGN r3 | – | codex:gpt-6.1-sol (medium) | `8fb39f1d` | `codex exec -s read-only` | 0 | REVISE, `…-design-r3.md` |
| DESIGN r4 | – | codex:gpt-6.1-sol (medium) | `dd89f465` | `codex exec -s read-only` | 0 | REVISE, `…-design-r4.md` |
| DESIGN r5 | – | codex:gpt-6.1-sol (medium) | `3487c841` | `codex exec -s read-only` | 0 | APPROVED, `…-design-r5.md` |
