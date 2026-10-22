# Plan: RM anchor groups (Kertas Tester)

Date: 2026-10-21 · Branch: `feature/rm-paper-tester` (flow §2.0) · Tier: Full
Modules: [forecast / anchor-group](../modules/forecast/anchor-group/README.md)

## Change brief

Add anchor groups to Forecast Settings and a `TESTER` tab to Recommendation. An anchor group
holds a base RM (Kertas Absorb) with its sheet conversion, and member RM (Kertas Tester) with a
yield per sheet. The RM of a valid group always use the FG forecast path, in both modes, as in
legacy. The anchor need comes from the uncovered member need, not from the recipe anchor line.
This replaces the legacy barcode prefixes and literal factors.

Design: [README](../modules/forecast/anchor-group/README.md) (BR1–BR13 with BR5b and BR6a,
AC1–AC11 with AC5a, AB1–AB6), [data](../modules/forecast/anchor-group/data.md),
[flow](../modules/forecast/anchor-group/flow.md), [api](../modules/forecast/anchor-group/api.md),
[ui](../modules/forecast/anchor-group/ui.md). DESIGN reviews in `docs/reviews/2026-10-21-rm-anchor-group-design-r*.md`.

Non-goals: a change to the RM engine run or the RM history, recipe edits, an override cascade, a
new demand source (no outlet usage mode), a formula engine, an endpoint for `paired_fg_id`, a
change of the committed seed fixtures (local trial data stays in `erp_v1`).

## Tasks

| # | Track | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | contract | migration | `apps/api/prisma/schema.prisma` (`RmAnchorGroup`, `RmAnchorGroupItem`, enum `RmAnchorRole`, `RmPlanningGroup` + `TESTER`), `apps/api/prisma/migrations/<ts>_rm_anchor_groups/migration.sql` (see N1) | `backend-database` | D01, D11, D13 | Two phases (`orchestrator` O4). From `apps/api`: `migrate deploy` and `migrate status` on the contract dev db; `bunx prisma generate`; `migrate deploy` on the contract test db; `bun run test:migration` | – |
| T2 | contract | tests | `apps/api/src/test/migration/rm-anchor-groups.migration.test.ts` | `backend-database`, `backend-testing` | D13, T01 | `bun run --cwd apps/api test:migration` — raw SQL inserts prove: CHECK on yield per role and bounds, unique `rm_id`, partial unique anchor per group, group delete cascades items, RM delete restricted (fail first on an empty migration) | T1 |
| T3 | contract | shared contract | `packages/shared/src/forecast/rm/anchor-group.schema.ts`, `anchor-group.schema.test.ts`, `rm-planning.schema.ts` (+`TESTER`, optional `anchor` row object), `rm-planning.schema.test.ts`, `packages/shared/src/forecast/rm/index.ts`, `packages/shared/src/enums.ts` (`RM_ANCHOR_ROLES`), `packages/shared/src/rbac/permissions.ts` (`forecast:rm:anchor-groups`) | `backend-module`, `backend-auth` | H01, H03, H06, S01, S10 | `cd packages/shared && bun test src/forecast/rm` (bounds, strict body, one anchor, 1–200 unique members, yield per role fail first); `bun run --cwd packages/shared gate`; `bun run check:parity` | T1 |
| T4a | contract | compat (fe) | `apps/web/src/features/forecast/rm/use.recommendation-settings.ts` (label `TESTER` → "Kertas Tester"), `apps/web/src/features/forecast/rm/planning-report.ts` and `apps/web/src/features/forecast/rm/components/index.tsx` (title) | `frontend-api-client` | H06, H07 | `bun run --cwd apps/web typecheck`; `bun run --cwd apps/web test:logic src/test/forecast/rm/use.recommendation-settings.test.tsx src/test/forecast/rm/planning-report.test.ts` | T3 |
| T4b | contract | compat (be) | `apps/api/src/modules/application/forecast/rm/rm-forecast.service.ts` (report title), `apps/api/src/modules/application/forecast/rm/recommendation-settings/recommendation-settings.service.ts` (comment), `apps/api/src/test/forecast/rm/rm-recommendation-settings.routes.test.ts` (four groups; GET and PUT `TESTER`) | `backend-endpoint`, `backend-testing` | H06, T02 | `bun run --cwd apps/api typecheck`; `bun run --cwd apps/api test src/test/forecast/rm/rm-recommendation-settings.routes.test.ts` (four-group case fails first). Contract SHA is recorded after T4a and T4b | T3 |
| T5 | be | tests | `apps/api/src/test/setup.ts` (delete `rmAnchorGroupItem` and `rmAnchorGroup` before `rawMaterial`), `apps/api/src/test/setup.reset.test.ts` | `backend-testing` | T04 | `bun run --cwd apps/api test src/test/setup.reset.test.ts` (save a group, call `resetDatabase()`, no group or item left; fails first with the Restrict error) | T4a, T4b |
| T6 | be | service | `apps/api/src/modules/application/forecast/rm/anchor-group/anchor-group.{schema,service}.ts`, `apps/api/src/test/forecast/rm/anchor-group/anchor-group.service.test.ts` | `backend-module`, `backend-database`, `backend-testing` | A04, A05, D03, D12, D13, E01 | `bun run --cwd apps/api test src/test/forecast/rm/anchor-group/anchor-group.service.test.ts` (AC5 cases, 404 before 409, AB2 and AB3 parallel tests fail first) | T5 |
| T7 | be | endpoint | `anchor-group.{controller,route}.ts`, `apps/api/src/modules/application/forecast/rm/rm-forecast.route.ts` (mount `/anchor-groups`), `apps/api/prisma/seed-data/rbac.ts` (grant), `apps/api/src/test/forecast/rm/anchor-group/anchor-group.routes.test.ts` | `backend-endpoint`, `backend-auth`, `backend-testing` | A01, S01, S02, H05 | `bun run --cwd apps/api test src/test/forecast/rm/anchor-group/` (401, 403, AC10 read keys, AB1, AB5 fail first) | T6 |
| T8 | be | service | `apps/api/src/modules/application/forecast/rm/anchor-group/anchor-group.calc.utils.ts` (pure: coverage allocation, sheets, packs, stock unit, FG stock equivalent, guard), `apps/api/src/test/forecast/rm/anchor-group/anchor-group.calc.utils.test.ts` | `backend-testing` | S12, BR8, BR12 | `bun run --cwd apps/api test src/test/forecast/rm/anchor-group/anchor-group.calc.utils.test.ts` (AC1, AC4 both cases, AC9, AC11 fail first) | T5 |
| T9 | be | service | `apps/api/src/modules/application/forecast/rm/anchor-group/anchor-group.read.shared.ts` (validity BR6a, dependency expansion, member and anchor source), `apps/api/src/modules/application/forecast/rm/internal/rm-planning.source.shared.ts`, `apps/api/src/test/forecast/rm/anchor-group/anchor-group.read.test.ts`, `apps/api/src/test/forecast/rm/rm-planning.source.test.ts` | `backend-database`, `backend-testing` | D09, S12, BR5b, BR6a, BR7, BR9, BR10, BR13 (see N2, N3) | `bun run --cwd apps/api test src/test/forecast/rm/anchor-group/anchor-group.read.test.ts src/test/forecast/rm/rm-planning.source.test.ts`. Fail first: AC2 (manual FG forecast minus FG stock), AC3, AC5a, AC7; BR9 member plus non-member need on one anchor; BR13 config edit changes the next read while saved overrides and Work Orders keep their values; anchor-only `rmIds` read equals the whole-group read. Existing source cases stay green | T6, T8 |
| T10 | be | service | `apps/api/src/modules/application/forecast/rm/internal/rm-planning.scope.shared.ts`, `rm-planning.read.shared.ts`, `rm-planning.report.shared.ts`, `rm-forecast.read.shared.ts` (group RM use the FG path in both modes, `anchor` row object), `apps/api/src/test/forecast/rm/rm-planning.scope.test.ts`, `rm-planning.read.test.ts`, `rm-planning.report.test.ts`, `rm-forecast.read.shared.test.ts` | `backend-endpoint`, `backend-database`, `backend-testing`, `export-csv`, `print-report` | D05, D09, D10, H06, BR7, BR11 (see N2) | `bun run --cwd apps/api test src/test/forecast/rm/` — fail first: AC6 (list, count, search by RM and group name, sort, detail, report, export, pagination with an anchor-only page); AC6 in both modes; AC6a open PO outside the horizon; AC6b detail without an RM run; AC8 in `RM_ENGINE` (group RM equal `FG_BOM`, other RM equal engine values, run output and history unchanged); a saved `TESTER` `need_horizon` and `open_po_months` that differ from the query win in the list and the report, in both modes | T9 |
| T11 | be | endpoint | `anchor-group.{controller,route}.ts` (preview), `anchor-group.read.shared.ts`, `anchor-group.routes.test.ts` | `backend-endpoint`, `backend-testing` | H05, D09 | `bun run --cwd apps/api test src/test/forecast/rm/anchor-group/` (preview 200 in both modes, 400, 404, 409 invalid group; with saved member and anchor overrides the preview equals the source without overrides and writes no row — fail first) | T7, T10 |
| T12 | be | jobs | `apps/api/scripts/backfill-paired-rm.ts`, `apps/api/src/test/scripts/backfill-paired-rm.test.ts`, `apps/api/package.json` (script `backfill:paired-rm`) | `backend-database`, `backend-testing` | D12, D14 | `bun run --cwd apps/api test src/test/scripts/backfill-paired-rm.test.ts` (dry run writes 0 rows; ambiguous, deleted, Others, and grouped candidates skipped; apply update guarded by `paired_fg_id IS NULL` fail first) | T5 |
| T13 | fe | api-client | `apps/web/src/features/forecast/settings/anchor-group.{service,queries}.ts`, `use.anchor-group.ts`, `apps/web/src/test/forecast/settings/anchor-group.service.test.ts`, `anchor-group.queries.test.ts`, `use.anchor-group.test.tsx` | `frontend-api-client`, `frontend-testing` | FA02, FT02, FQ01, FQ07 | `bun run --cwd apps/web test:logic src/test/forecast/settings/anchor-group.service.test.ts src/test/forecast/settings/anchor-group.queries.test.ts src/test/forecast/settings/use.anchor-group.test.tsx` (exact `apiFetch` calls, query keys, invalidation on create, update, delete fail first) | T4a, T4b |
| T14 | fe | form | `apps/web/src/features/forecast/settings/anchor-group-form.schema.ts`, `apps/web/src/features/forecast/settings/components/anchor-group-section.tsx`, `anchor-group-form-dialog.tsx`, `anchor-group-preview-dialog.tsx`, `settings-sidebar.tsx`, `settings-page.tsx` (panel in engine MODEL and PERCENTAGE), `apps/web/src/features/forecast/settings/use.settings.ts` (section `anchor`), `apps/web/src/features/rbac/permission/permission-scopes.ts`, `apps/web/src/test/forecast/settings/anchor-group-form.schema.test.ts`, `apps/web/src/test/forecast/settings/components/anchor-group-section.test.tsx`, `anchor-group-form-dialog.test.tsx`, `apps/web/src/test/rbac/permission-scopes.test.ts` | `frontend-forms`, `frontend-ui`, `frontend-auth`, `frontend-testing` | FF01, FF05, FS01, FU01, DS-N01, DS-N02, DS-N03, DS-N04, FD04 | `bun run --cwd apps/web test:logic src/test/forecast/settings/anchor-group-form.schema.test.ts src/test/rbac/permission-scopes.test.ts` (form-to-DTO conversion, bounds); `bun run --cwd apps/web test:ui src/test/forecast/settings/components/anchor-group-section.test.tsx src/test/forecast/settings/components/anchor-group-form-dialog.test.tsx` (409 mapped to the member row, no create control without the key, panel shown for both engines and for the deep link `?section=anchor` fail first); `visual: /forecast/settings?section=anchor` | T13 |
| T15 | fe | ui | `apps/web/src/features/forecast/rm/components/planning-columns.tsx`, `recommendation-columns.tsx`, `need-override-dialog.tsx`, `index.tsx`, `apps/web/src/features/forecast/rm/planning-navigation.ts`, `apps/web/src/components/layout/sidebar.config.ts` (menu "Kertas Tester"), `apps/web/src/test/forecast/rm/components/planning-columns.test.tsx`, `need-override-dialog.test.tsx`, `apps/web/src/test/forecast/rm/planning-navigation.test.ts` | `frontend-ui`, `frontend-route`, `frontend-testing` | FD04, FU06, DS-N01, H06 | `bun run --cwd apps/web test:ui src/test/forecast/rm/components/planning-columns.test.tsx src/test/forecast/rm/components/need-override-dialog.test.tsx` (group and role columns, sheets and packs, "Anchor di-override" badge, anchor override text fail first); `bun run --cwd apps/web test:logic src/test/forecast/rm/planning-navigation.test.ts` (tab `TESTER` in both modes); `visual: /forecast/rm?group=TESTER` | T4a, T4b |
| T16 | docs | docs | `docs/modules/forecast/anchor-group/` (status `implemented`), `docs/modules/forecast/README.md`, `docs/prd/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json` (Forecast → Anchor groups), `docs/testing/forecast-anchor-group-fe-uit.md` | `module-documentation` | – | links resolve; status `implemented`; `bun run --cwd apps/api postman:validate`; runs before the last CODE review | T11, T12, T14, T15 |

Business rule → verification map (L007): BR1–BR4 → T2, T3; settings `TESTER` row → T4b; BR5, BR5b, BR6 → T6 (AC5); BR6a →
T9 (AC5a); BR7 → T9 (AC2), T10 (AC8); BR8 → T8 (AC4); BR9 → T9; BR10 → T9 (AC7); BR11 → T10
(AC6, AC6a, AC6b); BR12 → T8 (AC11); BR13 → T9. AB1, AB5 → T7; AB2, AB3 → T6; AB6 → T8.

Notes (only decisions a skill template cannot show):
- N1: `prisma migrate dev` does not write CHECK constraints. Phase A creates the migration with
  `--create-only`. Phase B appends the CHECKs from data.md. Declare the partial unique index in
  `schema.prisma` (`@@unique([group_id], where: raw("role = 'ANCHOR'"), map: "rm_anchor_group_items_one_anchor")`)
  so a later `migrate dev` proposes no drop (lesson L014).
- N2: one batched query per request loads every group, its items, and the validity inputs. The
  scope SQL and the source join that set once. No query per row or per group (D09).
- N3: `loadRmPlanningSource` gets a step before the recipe query: expand `rmIds` with every RM
  of each valid group that one of them belongs to. Then it calls `loadBomProjection` as today,
  removes the anchor lines of member FG, and adds the group anchor need. The read calls this
  path for group RM in both modes. The RM engine run and `fetchBomSalesMap` are not changed.
- N4: the `fe` track types against the `@erp/shared` DTOs from T3. Run `bun run check:parity`
  without `--strict` in the `fe` worktree; O7 runs `--strict`.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | claude:sonnet (main executor) | `feature/rm-paper-tester` (this checkout) | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`, `apps/api/src/test/migration/rm-anchor-groups.migration.test.ts`, `packages/shared/src/forecast/rm/`, `packages/shared/src/enums.ts`, `packages/shared/src/rbac/permissions.ts`, and the T4a/T4b compat files only. No route and no handler (flow §6.2) | other `apps/web/` and `apps/api/src/` paths |
| be | claude:sonnet (main executor) | `../ERP-FLAMBOYAN-rm-paper-tester-be` · `feature/rm-paper-tester-be` | `apps/api/src/modules/application/forecast/rm/`, `apps/api/src/modules/application/forecast/recipe/recipe-bom.shared.ts` (A1.3 only), `apps/api/src/test/forecast/recipe/recipe-bom.shared.test.ts` (A1.3 only), `apps/api/src/test/forecast/rm/`, `apps/api/src/test/setup.ts`, `apps/api/src/test/setup.reset.test.ts`, `apps/api/src/test/scripts/backfill-paired-rm.test.ts`, `apps/api/scripts/backfill-paired-rm.ts`, `apps/api/package.json`, `apps/api/prisma/seed-data/rbac.ts`; after the contract SHA also the contract paths | `apps/web/` |
| fe | agy:gemini-3.8-flash-high (parallel executor) | `../ERP-FLAMBOYAN-rm-paper-tester-fe` · `feature/rm-paper-tester-fe` | `apps/web/src/features/forecast/settings/`, `apps/web/src/features/forecast/rm/`, `apps/web/src/test/forecast/settings/`, `apps/web/src/test/forecast/rm/`, `apps/web/src/components/layout/sidebar.config.ts`, `apps/web/src/features/rbac/permission/permission-scopes.ts`, `apps/web/src/test/rbac/permission-scopes.test.ts` | `apps/api/`, `packages/` |
| docs | orchestrator (this session) | `feature/rm-paper-tester`, after the tracks merge | `docs/modules/forecast/`, `docs/prd/README.md`, Postman collection, `docs/testing/forecast-anchor-group-fe-uit.md`, the plan's ledger | `apps/*/src/`, `packages/` |

Exception to flow §6.2, recorded here: a new enum value breaks exhaustive maps in both apps, so
the contract track writes the T4a/T4b compat files before the SHA, and both typechecks pass
before the SHA is recorded. After the SHA, `fe` owns the web files and `be` owns the api files.

## Execution Context

- Execution mode: 1 = Full execution (user, 2026-10-21 11:26 WIB)
- Transport: `cli`
- Orchestrator: `claude:claude-opus-5-5` (this session)
- Doc author: `claude:claude-opus-5-5`
- Doc reviewer: `codex:gpt-6.1-sol`, effort medium (user choice 2026-10-21)
- Main executor (contract + be): `claude:sonnet` (user choice 2026-10-21)
- Parallel executors: fe = `agy:gemini-3.8-flash-high` with `--dangerously-skip-permissions`, only in the fe worktree (user approval 2026-10-21 11:38 WIB)
- Code reviewer: `codex:gpt-6.1-sol`, effort medium (user choice 2026-10-21); whole-branch CODE review at effort low (user choice 2026-10-21 17:15 WIB)
- Review cap: 5
- Cost cap per Claude worker launch: USD 15
- Finish: stop before push
- GitHub tracking: no
- Team mode: solo
- Unattended commands approved for this session (user, 2026-10-21 11:38 WIB): `git worktree add`/`remove`, `git merge`, `bunx prisma migrate dev --create-only`, `bunx prisma migrate deploy`
- Contract SHA: `84363344`
- Fork SHA (track worktrees start here): `84363344`
- Base commit: `a06699d6` (baseline note: `apps/web` typecheck already fails at this commit with 30 errors, most from `apps/api` sources in the web tsconfig; the branch is checked as "no new error" against it, user go-ahead 2026-10-21 13:26 WIB)
- Environment per track: contract and be share one slot in turns (the be launch starts after the contract track settles) — dev db `flamboyan_rm_tester_be` with `REDIS_DB` 3, test db `flamboyan_rm_tester_be_test` with `REDIS_DB` 4, API port 3000 (be only); fe — Vitest only, no database, Vite port 3002 for visual checks (user approval of the databases 2026-10-21 11:38 WIB)

## Ledger

Format and writer: `docs/ai-development-flow.md` §7.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| DESIGN r1–r5 | – | codex:gpt-6.1-sol (medium) | `04bcaf46` … `3487c841` | `codex exec -s read-only` | 0 | r5 APPROVED, `docs/reviews/2026-10-21-rm-anchor-group-design-r1..r5.md` |
| PLAN r1 | – | codex:gpt-6.1-sol (medium) | `11578701` | `codex exec -s read-only` | 0 | REVISE P1–P9, superseded by the scope change, `…-plan-r1.md` |
| DESIGN r6 | – | codex:gpt-6.1-sol (medium) | `95b07f14` | `codex exec -s read-only` | 0 | REVISE F6, F26, F27, `…-design-r6.md` |
| DESIGN r7 | – | codex:gpt-6.1-sol (medium) | `96eba116` | `codex exec -s read-only` | 1 → 0 | first run usage limit (no verdict); retry APPROVED, `…-design-r7.md` |
| PLAN r2 | – | codex:gpt-6.1-sol (medium) | `96eba116` | `codex exec -s read-only` | 1 → 0 | first run usage limit; retry REVISE P5, P10–P13, `…-plan-r2.md` |
| PLAN r3 | – | codex:gpt-6.1-sol (medium) | `ac74c254` | `codex exec -s read-only` | 0 | REVISE P5, P10, P14; P13 low accepted risk, `…-plan-r3.md` |
| PLAN r4 | – | codex:gpt-6.1-sol (medium) | `a28be82d` | `codex exec -s read-only` | 0 | APPROVED, `…-plan-r4.md`. User approval: "lanjut sampai selesai" + mode 1 (2026-10-21) |
| O3 smoke | – | claude:sonnet (2.1.305), agy:gemini-3.8-flash-high (1.4.3) | probe branch | worker probe, `transports.md` §4 | 0 | both pass: two commits, Postgres and Redis reachable, no file left |
| BUILD | T1 A | claude:sonnet | `a06699d6` → (no commit) | `bunx prisma validate` | 0 | schema phase A; orchestrator ran `migrate dev --create-only` → `20261021050812_rm_anchor_groups` |
| BUILD | T1 B | claude:sonnet | `a06699d6` → `c2dac59e` | migrate deploy dev+test, status, generate | 0 | 3 CHECKs appended, no DROP |
| BUILD | T2 | claude:sonnet | `c2dac59e` → `e2839b9f` | `bun run test:migration` | 0 | RED 4 fail without CHECKs; GREEN 137 pass |
| BUILD | T3 | claude:sonnet | `e2839b9f` → `bf86e86e` | `bun run --cwd packages/shared gate`; `check:parity` | 0 | 883 pass; parity 0 error |
| BUILD | T4b | claude:sonnet | `bf86e86e` → `0deedd46` | `rm-recommendation-settings.routes.test.ts` | 0 | 16 pass; no RED run recorded |
| BUILD | T4a | claude:sonnet | `0deedd46` → `2301628e` | `test:logic` two files | 0 | 20 pass |
| FIX | T4a | claude:sonnet | `2301628e` → `84363344` | `recommendation-columns.test.tsx` | 0 | fixture typed as DTO; 6 pass |
| VERIFY | contract | orchestrator | `84363344` | `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate`; `apps/web typecheck` vs baseline | 0 / 2 | api gate green; web typecheck 30 errors = baseline `a06699d6`, 0 new; worker tsc OOM without the heap flag |
| BUILD | T5–T12 | claude:sonnet | `84363344` → `dc372e60` | track checks | 0 | security checkpoint M1–M4, L1–L3 |
| FIX | security | claude:sonnet | `dc372e60` → `4a3aedcb` | `test src/test/forecast/rm/`, `test:migration` | 0 | M1, M2, M4, L1 fixed; M3 migration rewritten to `roles` after it failed on `positions` (orchestrator spec error) |
| BUILD | T13–T15 | agy:gemini-3.8-flash-high | `84363344` → `c72c24af` | track checks | 0 / 1 | checkpoint rejected: 11 new type errors, 2 failing tests |
| FIX | fe | agy:gemini-3.8-flash-high | `c72c24af` → `dd481a2d` | web typecheck vs baseline, test:logic, test:ui | 0 | settled |
| CODE fe r1–r3 | fe | codex:gpt-6.1-sol (medium) | `dd481a2d` → `1e12712b` | `codex exec -s read-only` | 0 | r1 REVISE 14, r2 REVISE 5, r3 APPROVED |
| CODE be r1–r5 | be | codex:gpt-6.1-sol (medium) | `4a3aedcb` → `13893eca` | `codex exec -s read-only` | 0 | r1 REVISE 13 (C1 high: orchestrator M2 disposition broke BR12, reverted), r2–r4 REVISE, r5 APPROVED |
| MERGE | be, fe | orchestrator | `8de82f86`, `70a6da4f` | `git merge --no-ff` | 0 | no conflict |
| VERIFY | branch | orchestrator | `8ecf0f3e` | api gate; api test; shared gate; parity --strict; web typecheck, conventions, arch, test:logic, test:ui, build; check:security | 0 except web test:ui | api 3865 pass; web logic 1728 pass; web ui 1121/1122 (qc/handover fails on main too); web typecheck 0 after `bun install` (the 30 "baseline" errors were missing packages) |
| DOCS | T16 | orchestrator | `e3b15bde` | `postman:validate` | 0 | module docs implemented, Postman folder, UIT doc |
| CODE branch r1 | – | codex:gpt-6.1-sol (low) | `8ecf0f3e` | `codex exec -s read-only` | 0 | REVISE B1 medium, B2–B4 low |
| FIX | B1–B4 | claude:sonnet, agy:gemini-3.8-flash-high, orchestrator | `af975c6a`, `b35867aa`, `bb1938c2`, docs | targeted suites, check:security, parity | 0 | fixed |
| CODE branch r2 | – | codex:gpt-6.1-sol (low) | `99706e1d` | `codex exec -s read-only` | 0 | APPROVED |
| E2E / K6 | – | – | – | – | – | Browser verification: skipped — not requested (user, 2026-10-21 17:59 WIB). K6: skipped — not requested |

## Addendum A1 — legacy parity (2026-10-21, user decisions 20:42–20:44 WIB)

Change brief: a manual review against the legacy Recommendation found three gaps. Member stock
was 0 in the Stok RM column, because the paired FG stock only cut the need. Safety was 0,
because tester FG have no issuance. The TESTER columns showed in every tab. The user decided:
member Stok RM includes the paired FG stock, with the gross FG forecast (README BR7, BR8);
anchor stock is the anchor RM stock only (BR9); member safety from the group
`safety_percentage`, default 25 (BR14); anchors first in the list (BR15); TESTER columns only
in the TESTER tab; member coverage computed.

| # | Track | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|
| A1.1 | contract | migration | `apps/api/prisma/schema.prisma` (`RmAnchorGroup.safety_percentage Decimal(5,2) @default(25)`), `apps/api/prisma/migrations/<ts>_rm_anchor_group_safety/migration.sql` (CHECK 0–200), `apps/api/src/test/migration/rm-anchor-groups.migration.test.ts` | `backend-database` | D01, D13 | `migrate deploy` dev + test; `bun run --cwd apps/api test:migration` (CHECK case fails first) | – |
| A1.2 | contract | shared contract | `packages/shared/src/forecast/rm/anchor-group.schema.ts` (+ test): `safety_percentage` request (0–200, optional, default 25) and response | `backend-module` | H01, H06 | `cd packages/shared && bun test src/forecast/rm` (fails first) | A1.1 |
| A1.3 | be | service | `apps/api/src/modules/application/forecast/recipe/recipe-bom.shared.ts` (gross-forecast option for given FG ids; default unchanged), `apps/api/src/modules/application/forecast/rm/anchor-group/`, `apps/api/src/modules/application/forecast/rm/internal/rm-planning.source.shared.ts`, `rm-planning.scope.shared.ts`, `rm-planning.read.shared.ts`, `rm-forecast.read.shared.ts`, tests in `apps/api/src/test/forecast/rm/` and `apps/api/src/test/forecast/recipe/recipe-bom.shared.test.ts` | `backend-database`, `backend-testing` | BR7, BR8, BR9, BR14, BR15, D09 | `bun run --cwd apps/api test src/test/forecast/rm/ src/test/forecast/recipe/` — fail first: AC2, AC3, AC4a (multiplier 1, 2, and 0.5), AC4b, AC4e (positive outlet safety ignored for members, kept for non-members, both modes), AC4c (RM stock + FG stock summed once; anchor stock excludes member FG stock), AC4d (member coverage), AC12 (anchors first before pagination and in the report), both modes for list, detail, and report; non-member FG keep the net forecast (existing recipe-bom tests green); C17 regression green | A1.2 |
| A1.4 | fe | ui + form | `apps/web/src/features/forecast/rm/components/recommendation-columns.tsx`, `planning-columns.tsx`, `apps/web/src/features/forecast/settings/` (form `% Safety` with converter, section column), tests in `apps/web/src/test/forecast/` | `frontend-ui`, `frontend-forms`, `frontend-testing` | FD01, FU01, FQ01 | `bun run --cwd apps/web test:logic src/test/forecast/settings` (form schema: default 25, bounds 0–200, edit keeps the saved value — fail first); `bun run --cwd apps/web test:ui src/test/forecast` (TESTER columns hidden in FFO, member coverage shown, `% Safety` field — fail first) | A1.2 |
| A1.5 | docs | docs | `docs/modules/forecast/anchor-group/`, Postman body, UIT | `module-documentation` | – | `postman:validate` | A1.3, A1.4 |

Data (scratch, not in the repo): import legacy Work Orders and need overrides for the tester RM
into `erp_v1` for a side-by-side check. Roster unchanged; whole-branch CODE review by
`codex:gpt-6.1-sol` effort low.

## Addendum A2 — conversion as on the paper note (2026-10-21, user decision 23:03 WIB)

Ownership: the contract track owns A2.1, A2.2, and A2.2b (the compat lines in the named be and fe files) until the A2 contract SHA; then be and fe own their files.

Change brief: the planner should not compute 5000 ÷ 14000 by hand. The form takes "140 pack = 5000 KG" and "minim 20 pack per tipe" as written; the server derives `stock_per_anchor_unit` (BR16). `minimum_order_packs` is information on the anchor row (BR17). The FG `KA-0.4MM` stays as is (user). The forecast is out of scope: tester demand is the FG forecast that PPIC maintains (user).

| # | Track | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|
| A2.1 | contract | migration | `apps/api/prisma/schema.prisma` (`reference_packs Int`, `reference_stock_quantity Decimal(24,9)`, `minimum_order_packs Int?`), `apps/api/prisma/migrations/<ts>_rm_anchor_group_reference/migration.sql` (backfill `reference_packs` = 1, `reference_stock_quantity` = `stock_per_anchor_unit` × `units_per_pack`; CHECKs), `apps/api/src/test/migration/rm-anchor-groups.migration.test.ts` | `backend-database` | D01, D13 | `migrate deploy` dev + test; `bun run --cwd apps/api test:migration` — fail first: backfill of 0.357142857 × 100 is exact (AC14), the maximum legal old value 1,000,000 × 100,000 fits, CHECK cases | – |
| A2.2 | contract | shared contract | `packages/shared/src/forecast/rm/anchor-group.schema.ts` (+ test): request `reference_packs`, `reference_stock_quantity`, `minimum_order_packs` (number or null), no `stock_per_anchor_unit`; response adds the three and keeps the derived `stock_per_anchor_unit`; `packages/shared/src/forecast/rm/rm-planning.schema.ts` anchor object adds `minimum_order_packs`, `minimum_order_stock_quantity` (nullable) | `backend-module` | H01, H06 | `cd packages/shared && bun test src/forecast/rm` (fails first) | A2.1 |
| A2.2b | contract | compat | the consumers that read the removed request field: `apps/api/src/modules/application/forecast/rm/anchor-group/anchor-group.service.ts` (derive at save, BR16 rounding and bounds) and `apps/web/src/features/forecast/settings/anchor-group-form.schema.ts` + `components/anchor-group-form-dialog.tsx` (replace the field with the two reference inputs), and every test fixture typed with the changed DTOs: `apps/api/src/test/forecast/rm/anchor-group/`, `apps/api/src/test/forecast/rm/rm-planning.anchor.test.ts`, `apps/web/src/test/forecast/settings/anchor-group.service.test.ts`, `use.anchor-group.test.tsx`, `anchor-group-form.schema.test.ts`, `components/anchor-group-section.test.tsx`, `components/anchor-group-form-dialog.test.tsx`, `apps/web/src/test/forecast/rm/components/` | `backend-module`, `frontend-forms` | H06, BR16 | `bun run --cwd apps/api typecheck` and `bun run --cwd apps/web typecheck` with the large heap (orchestrator) both 0 new errors; contract SHA A2 recorded after this task | A2.2 |
| A2.3 | be | service | `apps/api/src/modules/application/forecast/rm/anchor-group/` (return the new fields, minimum order in the stock unit), `apps/api/src/modules/application/forecast/rm/internal/rm-planning.source.shared.ts` (anchor minimum order on the row), tests | `backend-module`, `backend-testing` | BR16, BR17, S10 | `bun run --cwd apps/api test src/test/forecast/rm/` — fail first: AC13 (derivation, 422 out of bounds after rounding, minimum order 20 → 714.29, clear with null, recommendation and supplier `min_buy` unchanged), AC14 (edit-save keeps 0.357142857) | A2.2b |
| A2.4 | fe | form + ui | `apps/web/src/features/forecast/settings/` (minimum order field with clear, derived preview text "1 lembar = … KG · 1 pack = … KG"), `apps/web/src/features/forecast/rm/components/recommendation-columns.tsx` (minimum order on the anchor row), tests | `frontend-forms`, `frontend-ui`, `frontend-testing` | FF01, FU01 | `bun run --cwd apps/web test:logic src/test/forecast/settings` (converter: reference fields, clear minimum to null — fail first); `bun run --cwd apps/web test:ui src/test/forecast` (AC13 display — fail first) | A2.2b |
| A2.5 | docs | docs | `docs/modules/forecast/anchor-group/`, Postman body, UIT | `module-documentation` | – | `postman:validate` | A2.3, A2.4 |

## Addendum A3 — member stock is the paired FG stock only (2026-10-22, user decision 11:02 WIB)

Change brief: KA is bought by import. The local producer cuts the KA sheets into KTP/KTL/KTB, and the cut pieces arrive directly as FG stock. So the member stock is the paired FG stock × the member line multiplier; the member RM stock is not counted (README BR8). No contract, schema, or UI change.

| # | Track | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|
| A3.1 | be | service | `apps/api/src/modules/application/forecast/rm/internal/rm-planning.source.shared.ts` (member stock), tests `anchor-group.read.test.ts`, `rm-planning.anchor.test.ts` | `backend-testing` | T01, T04 | RED 5 fail, then `test src/test/forecast/` green | – |
| A3.2 | docs | docs | README BR8, AC4–AC4d, decisions; `flow.md`; `ui.md`; lesson L026 | `module-documentation` | – | review of the diff | A3.1 |

### Ledger A1–A2

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| REVIEW A1 | design+plan | codex:gpt-6.1-sol (low) | `3a49b5e1` → `84ec748c` | `codex exec -s read-only` | 0 | r1, r2 REVISE; r3 APPROVED |
| BUILD | A1.1–A1.2 | claude:sonnet | `e2090113` → `6c9e1fc4` | migrate deploy, test:migration, shared gate | 0 | 142 / 886 pass |
| BUILD | A1.3 | claude:sonnet | `6c9e1fc4` → `52873e04` | `test src/test/forecast/` | 0 | 1071 pass; typecheck fix |
| BUILD | A1.4 | agy:gemini-3.8-flash-high | `6c9e1fc4` → `91ff7ed7` | test:logic, test:ui settings + rm | 0 | first launch stalled 90 min (lost background task); relaunched with foreground tests |
| REVIEW A2 | design+plan | codex:gpt-6.1-sol (low) | `506bbeba` → `0ffff03b` | `codex exec -s read-only` | 0 | r1, r2 REVISE; r3 APPROVED |
| BUILD | A2.1–A2.2b | claude:sonnet | `a5ff884a` → `62249d7b` | test:migration, shared gate, anchor tests | 0 | 149 / 891 / 139 pass |
| CODE A1+A2 r1 | – | codex:gpt-6.1-sol (low) | `62249d7b` | `codex exec -s read-only` | 0 | REVISE D1–D3 |
| FIX | D1–D3 | claude:sonnet | `62249d7b` → `0d611de5`…`c0fd0f8b` | anchor tests, rm ui, settings logic | 0 | D1/D3 with neutral unit label (no contract change) |
| CODE A1+A2 r2 | – | codex:gpt-6.1-sol (low) | `a729f08d` | `codex exec -s read-only` | 0 | REVISE D4 medium (test text), D3 low accepted; cap 2 reached |
| FIX | D4 | claude:sonnet | `a729f08d` → `f0d0afe0` | settings ui | 0 | 195/195 |
| VERIFY | branch | orchestrator | `975d6466` | api gate; shared gate; parity --strict; web check; web logic; web ui; api test (local `flamboyan_test`); test:migration; web build; check:security | 0 except web ui | api 3894 pass; migration 152; shared 891; web logic 1737; web ui 1128/1129 (`qc/handover`, fails on main too); security PASS |
| ENV | dev DB | orchestrator | – | migrate deploy, seed, groups | 0 | dev on remote Prisma Postgres (`db.prisma.io`, direct host); groups 0.6MM (140 pack = 5000 KG, min 20 pack) and 0.4MM valid |
