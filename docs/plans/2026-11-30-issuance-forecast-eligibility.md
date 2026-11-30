# Plan: issuance mode — RM Issuance and RM usage follow FG Forecast

Date: 2026-11-30 · Branch: `bugfix/issuance-forecast-eligibility` (flow §2.0; Bug escalated to Full) · Tier: Full
Modules: [forecast/issuance-mode](../modules/forecast/issuance-mode/README.md) (also touches inventory issuance, auth, rbac)

## Change brief

- RM Issuance eligibility stops reading `is_others` and follows `fg_forecast_active` (README BR1–BR5).
  Inactive: every non-deleted RM lists and accepts input. Active: writes answer 409
  `RM_ISSUANCE_DISABLED`; the web hides the menu, shows an info page, and hides the RM Issuance
  scope in the role editor; the server keeps a role's RM Issuance keys (flow.md → Role editor).
- RM usage = RM Issuance + BOM(FG Issuance) while inactive, BOM only while active, for every RM
  (BR8–BR11, flow.md → Usage source). Run, history column (with a hover breakdown), safety
  average, and the demand orders use one resolver. Active mode drops Others RM outside every
  BOM-eligible recipe.
- The mode reaches the web through `GET /api/auth/me` (`account.features.rm_issuance_enabled`).
- FG picker excludes PENDING (BR6). M-1 rule unchanged (BR7).
- No Prisma change (inspected `ForecastSetting`, `RMIssuance`, `IssuanceChannel`, `Role`:
  no column needed). Contract: two additive optional fields (api.md → Contract changes).
- Non-goals: no `is_others` data change, no reimport, no automatic recalculation (Rollout
  note in flow.md), no FG forecast rule change, no DS-M07 rework of the Catat dialog.

## Per position

Solo mode: one developer holds every position. Hand-off order: ARC (contract) → BE / FE →
ARC (records) → QA.

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Mikael Aditya N | T1–T3 | Ready stop passed (2026-11-30); module README and ui.md written | ARC |
| ARC | Mikael Aditya N | T4–T6, T21–T22 | Start bundle approved, `self-review ARC` row, contract SHA with `packages/shared gate` green. Records: module docs `implemented`, PRD row, Postman | BE, FE; after T21: QA |
| BE | Mikael Aditya N | T7–T13 | `be` tasks in the ledger, affected tests and API type check green, security evidence, CODE track review `APPROVED`, merged into the branch | ARC (records) |
| FE | Mikael Aditya N | T14–T20 | `fe` tasks in the ledger, affected tests and web type check green, security evidence, CODE track review `APPROVED`, merged into the branch | ARC (records) |
| QA | Mikael Aditya N | T23–T26 | CODE branch review `APPROVED`, QA report PASS, no open high or medium finding, sign-off | User (end stop) |

The full gate (`backend-verify`, `frontend-verify`) runs once on the final commit in
`branch-finish` §2. It is not a task.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/forecast/issuance-mode/README.md`, `ui.md` | `feature-discovery`, `module-documentation` | – | Ready stop recorded 2026-11-30 (commit 438330eaa) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`: every BR has an AC, every rejecting BR has a negative AC, every screen element names its source | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Solo: same holder continues as ARC | T2 |
| T4 | contract | ARC | shared contract | `packages/shared/src/forecast/rm/rm-forecast.schema.ts`, `packages/shared/src/forecast/rm/rm-forecast.schema.test.ts` (create when missing), `packages/shared/src/auth/auth.schema.ts`, `packages/shared/src/auth/auth.schema.test.ts` (create when missing) | `backend-endpoint`, `backend-auth` | H01, H06, S01 | One commit (L111). No migration (inspected models, change brief). Optional `rm_issuance`, `bom_usage` on `forecastRmSalesHistorySchema`; new `ResponseAuthMeSchema` with optional `account.features.rm_issuance_enabled` (api.md → Contract changes). `cd packages/shared && bun test src/forecast/rm src/auth` (new cases fail first); `bun run --cwd packages/shared gate`; `bun run check:parity`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` (L247) | T5 |
| T5 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: plan checklist; every endpoint in api.md has a consumer | T3 |
| T6 | contract | ARC | hand-off | – | none (hand-off) | – | Contract SHA recorded in Execution Context; next BE and FE | T4, T5 |
| T7 | be | BE | service | `apps/api/src/modules/application/inventory/issuance/internal/rm-issuance-mode.shared.ts` (new), `apps/api/src/modules/application/inventory/issuance/rm/issuance.service.ts`, `apps/api/src/test/inventory/issuance/rm/issuance.service.test.ts`, `apps/api/src/test/inventory/issuance/rm/issuance.routes.test.ts`, `apps/api/src/test/inventory/issuance/rm/issuance.rbac.test.ts`, `apps/api/src/test/inventory/issuance/fg/issuance.routes.test.ts` (AC16 only) | `backend-endpoint`, `backend-database`, `backend-testing` | D03, D12, D14, A04, S01, T07 | BR1, BR2, BR3, BR7 for list, rekap, export, report, save, lock (see N1, N2). Tests first: AC1–AC3, AC5–AC9, AC26, AC29, AC32, AB1, AB2 (held-lock race); AC16 as a regression guard (passes before and after). `bun run --cwd apps/api test src/test/inventory/issuance/rm/issuance.service.test.ts src/test/inventory/issuance/rm/issuance.routes.test.ts src/test/inventory/issuance/rm/issuance.rbac.test.ts src/test/inventory/issuance/fg/issuance.routes.test.ts` (new RM cases fail first); `bun run --cwd apps/api typecheck` | T6 |
| T8 | be | BE | jobs | `apps/api/src/modules/application/inventory/issuance/rm/import/import.service.ts`, `apps/api/src/modules/application/inventory/issuance/rm/import/queue/issuance-import.worker.ts`, `apps/api/src/modules/application/inventory/issuance/rm/import/bulk/bulk.upsert.ts`, `apps/api/src/test/inventory/issuance/rm/import/` | `backend-jobs`, `import-pipeline`, `backend-testing` | J01, J05, D03, T07 | BR2, BR3 for preview, execute, worker (see N3). Tests first: AC4, AC8 (import part), AC10, AC36, AC37, AB3. `bun run --cwd apps/api test src/test/inventory/issuance/rm/import/` (fails first); `bun run --cwd apps/api typecheck` | T7 |
| T9 | be | BE | service | `apps/api/src/modules/application/forecast/rm/internal/rm-usage.shared.ts` (new), `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.run.shared.ts`, `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts` (history, detail, safety average, planning source), `apps/api/src/test/forecast/rm/rm-forecast.run.shared.test.ts`, `rm-forecast.run.service.test.ts`, `rm-forecast.read.shared.test.ts`, `rm-forecast.routes.test.ts`, `rm-forecast.mapper.test.ts` | `backend-dev-flow`, `backend-database`, `backend-testing` | D09, D10, A05, T06 | BR8, BR9, BR11, BR12, BR13 (see N4). Tests first: AC17, AC19, AC20, AC21, AC22, AC23, AC24, AC25, AC33, AC34, AC35, AC39. `bun run --cwd apps/api test src/test/forecast/rm/rm-forecast.run.shared.test.ts src/test/forecast/rm/rm-forecast.run.service.test.ts src/test/forecast/rm/rm-forecast.read.shared.test.ts src/test/forecast/rm/rm-forecast.routes.test.ts src/test/forecast/rm/rm-forecast.mapper.test.ts` (fails first); `bun run --cwd apps/api typecheck` | T6 |
| T10 | be | BE | service | `apps/api/src/modules/application/forecast/rm/internal/rm-planning.scope.shared.ts`, `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts` (order branches only), `apps/api/src/test/forecast/rm/rm-planning.scope.test.ts`, `apps/api/src/test/forecast/rm/rm-issuance-order.test.ts`, `apps/api/src/test/forecast/rm/rm-planning.report.test.ts` | `backend-database`, `backend-testing` | D09, D10, T06 | BR9 order and BR11 scope (flow.md → Usage source, Order). Tests first: AC31, AC40, AC23 (scope part), report order. `bun run --cwd apps/api test src/test/forecast/rm/rm-planning.scope.test.ts src/test/forecast/rm/rm-issuance-order.test.ts src/test/forecast/rm/rm-planning.report.test.ts` (fails first); `bun run --cwd apps/api typecheck` | T9 |
| T11 | be | BE | auth | `apps/api/src/modules/auth/auth.service.ts`, `apps/api/src/modules/application/rbac/role/role.service.ts`, `apps/api/src/test/auth/auth.route.test.ts`, `apps/api/src/test/auth/auth.service.test.ts`, `apps/api/src/test/rbac/role.service.test.ts`, `apps/api/src/test/rbac/role.route.test.ts` | `backend-auth`, `backend-testing` | S01, S05, D12, D14 | BR4 (server part), BR5 (see N5). Tests first: AC14, AB4, AC30 (route part), AC38. `bun run --cwd apps/api test src/test/auth/auth.route.test.ts src/test/auth/auth.service.test.ts src/test/rbac/role.service.test.ts src/test/rbac/role.route.test.ts` (fails first); `bun run --cwd apps/api typecheck` | T6 |
| T12 | be | BE | self-review | – | `backend-security-review` | – | Affected tests and `bun run --cwd apps/api typecheck` green; security evidence file `docs/reviews/2026-11-30-issuance-mode-be-security.md`; ledger row `self-review BE`. No full gate | T7, T8, T9, T10, T11 |
| T13 | be | BE | hand-off | – | none (hand-off) | – | CODE track review `APPROVED` (codex gpt-6-luna medium); merged into the branch with `git merge --no-ff`; next ARC (records) | T12 |
| T14 | fe | FE | api-client | `apps/web/src/features/auth/auth.schema.ts`, `auth.store.ts`, `auth.shell.ts`, `auth.queries.ts`, `use.auth.ts`, `apps/web/src/test/auth/auth.shell.test.ts`, `apps/web/src/test/auth/auth.schema.test.ts` | `frontend-auth`, `frontend-api-client`, `frontend-testing` | FS01, FD01, FD05 | BR5 web side (see N6): `ResponseMeDTO` from `@erp/shared`; flag atom hydrated under the session guard; missing value → false; a helper that refetches `/api/auth/me` fresh. Tests first: flag hydrate, missing → false, stale session ignored. `bun run --cwd apps/web test:logic src/test/auth` (fails first); `bun run --cwd apps/web typecheck` | T6 |
| T15 | fe | FE | ui | `apps/web/src/components/layout/sidebar.config.ts`, `apps/web/src/components/layout/use.navigation.ts`, `apps/web/src/features/forecast/settings/use.settings.ts`, `apps/web/src/features/forecast/settings/components/global-settings-panel.tsx`, `apps/web/src/test/layout/use.navigation.test.tsx`, `apps/web/src/test/layout/sidebar.act-as.test.ts`, `apps/web/src/test/forecast/settings/use.settings.test.tsx`, `apps/web/src/test/forecast/settings/components/global-settings-panel.test.tsx` | `frontend-auth`, `frontend-forms`, `frontend-testing` | FS01, FD05, DS-M07 | BR4 menu, settings refetch and failed-refresh Alert (ui.md → Sidebar, Forecast Settings). Tests first: AC11, AC27. `bun run --cwd apps/web test:logic src/test/layout src/test/forecast/settings` (fails first); `bun run --cwd apps/web test:ui src/test/forecast/settings/components`; `bun run --cwd apps/web typecheck` | T14 |
| T16 | fe | FE | route | `apps/web/src/app/(application)/inventory/issuance/rm/index.tsx`, `rekap/index.tsx`, `import/index.tsx`, `apps/web/src/features/inventory/issuance/rm/components/index.tsx`, `rekap.tsx`, `rm-issuance-disabled.tsx` (new), `form/bulk-save-dialog.tsx`, `form/lock-dialog.tsx`, `form/rm-issuance-picker.tsx` (new), `issuance.queries.ts`, `use.issuance.ts`, `import/components/index.tsx`, `import/components/progress-panel.tsx`, `apps/web/src/test/inventory/issuance/rm/` | `frontend-route`, `frontend-forms`, `frontend-ui`, `import-pipeline`, `frontend-testing` | FS01, FD05, DS-M01, DS-M05, DS-N01 | BR1, BR3, BR4 web side (ui.md → RM Issuance pages, Catat, Kunci, import status). Picker reads the RM Issuance list (no `inventory:rm:read`). Tests first: AC12, AC28, AC29 (picker), AC36 (panel). `bun run --cwd apps/web test:logic src/test/inventory/issuance/rm` (fails first); `bun run --cwd apps/web test:ui src/test/inventory/issuance/rm`; `bun run --cwd apps/web typecheck` | T14 |
| T17 | fe | FE | ui | `apps/web/src/features/inventory/issuance/fg/components/form/fg-picker.tsx`, `apps/web/src/test/inventory/issuance/fg/components/` | `frontend-api-client`, `frontend-testing` | FA02 | BR6: picker sends `exclude_status=PENDING`. Test first: AC15. `bun run --cwd apps/web test:ui src/test/inventory/issuance/fg/components` (fails first); `bun run --cwd apps/web typecheck` | T6 |
| T18 | fe | FE | ui | `apps/web/src/features/forecast/rm/components/columns.tsx`, `apps/web/src/test/forecast/rm/components/` | `frontend-ui`, `frontend-testing` | DS-N04, FU10 | BR10 tooltip (shadcn `Tooltip`, focusable cell) and FormulaHint text. Tests first: AC18 (tooltip values), AC20 (hint text). `bun run --cwd apps/web test:ui src/test/forecast/rm/components` (fails first); `bun run --cwd apps/web typecheck` | T6 |
| T19 | fe | FE | auth | `apps/web/src/features/rbac/role/use.permission-editor.ts`, `apps/web/src/features/rbac/role/components/copy-role-picker.tsx`, `apps/web/src/features/rbac/permission/permission-scopes.ts`, `apps/web/src/test/rbac/copy-role.test.ts`, `apps/web/src/test/rbac/permission-scopes.test.ts`, `apps/web/src/test/rbac/permission-selection.test.ts` | `frontend-auth`, `frontend-testing` | FS01 | BR4 role editor (flow.md → Role editor, web part). Tests first: AC13, AC30 (payload: exactly one request with three keys, both cases). `bun run --cwd apps/web test:logic src/test/rbac` (fails first); `bun run --cwd apps/web typecheck`; then check every ui.md `Elements` row and permission matrix line against the components (L230); `bun run check:parity` | T14 |
| T20 | fe | FE | self-review | – | `frontend-security-review` | – | Affected tests, `bun run --cwd apps/web typecheck`, `bun run --cwd apps/web test:ui` green; security evidence file `docs/reviews/2026-11-30-issuance-mode-fe-security.md`; ledger row `self-review FE`. Then CODE track review `APPROVED`; merged into the branch | T15, T16, T17, T18, T19 |
| T21 | docs | ARC | docs | `docs/modules/forecast/issuance-mode/`, `docs/modules/forecast/method-scope/README.md`, `docs/modules/forecast/README.md`, `docs/prd/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json` | `module-documentation` | – | Status `implemented`; PRD row `qa`, `Next: QA`; Postman descriptions of the RM Issuance and `/api/auth/me` requests updated; `bun run --cwd apps/api postman:validate`; committed before the CODE branch review | T13, T20 |
| T22 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit; next QA | T21 |
| T23 | qa | QA | black box | `docs/qa/2026-11-30-issuance-mode.md` → Black box | `frontend-testing`, `backend-testing` | – | One BB case per AC1–AC40 with negative, boundary, and permission cases; every row PASS; live QA in the Orca browser (split pane) on the merged branch | T22 |
| T24 | qa | QA | white box | `docs/qa/2026-11-30-issuance-mode.md` → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | One WB row per BR1–BR13 with `path:line` and its test; both security evidence files PASS; CODE branch review `APPROVED` | T22 |
| T25 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`: every AC has a BB case, every BR a WB row, every finding a status | T23, T24 |
| T26 | qa | QA | hand-off | `docs/qa/2026-11-30-issuance-mode.md` → Sign-off | none (hand-off) | – | User signs the black box part (solo); then `branch-finish`: push + draft PR to `main` + CI check | T25 |

Notes (decisions a skill template cannot show):
- N1 (T7): `assertRmIssuanceEnabled(tx)` runs `SELECT fg_forecast_active FROM forecast_settings WHERE id = 1 FOR SHARE` as the first statement of the save transaction (`issuance.service.ts:302`, Serializable) and of a new transaction around the lock `updateMany` (`:388-394`). Missing row or not `false` → `ConflictError(…, "RM_ISSUANCE_DISABLED")`. Preview and execute call a plain read version.
- N2 (T7): drop `rm.is_others = TRUE` from `ELIGIBLE_WHERE` (`issuance.service.ts:109`) and from `resolveRm` / the save re-read (`:264`, `:306`); `RM_NOT_FORECASTABLE` is no longer thrown. List and rekap `search` match `rm.name ILIKE %q%` or `rm.barcode ILIKE %q%` (`:154-156`, `:200-202`), escaped as today.
- N3 (T8): today `bulk.upsert.ts:38` loops chunks and `:71` commits each one. Change: one `prisma.$transaction` around every chunk, first statement the N1 lock; timeout sized for 5,000 rows. A mode rejection throws BullMQ `UnrecoverableError`; the `failed` handler (`issuance-import.worker.ts:98-113`) releases the execute lock also when `failedReason` is that error, not only after the last attempt; `getStatus` maps it to `failedReason: "RM_ISSUANCE_DISABLED"`. Preview drops `is_others: true` (`import.service.ts:61`) and the worker the same (`issuance-import.worker.ts:41`).
- N4 (T9): new `resolveRmUsageMap(db, rmIds, periods, mode)` returns `{ rm_issuance, bom_usage }` per `rm_id|year|month` (flow.md → Usage source). Replace `fetchRmUsageMap` (`rm-forecast.run.shared.ts:576-583`), `fetchRmUsageSourceMap` (`rm-forecast.read.shared.ts:257-268`), the `directIssuanceRmIds` sets (`:528`, `:747`). The run reads the setting (`getRunSetting`, `:557-570`) before `findEligibleRmsForRun` (`:603`) and passes one snapshot. Active mode: planning source `FG_BOM` for every RM (`:660`, `:723-724`); detail of an Others RM outside every BOM-eligible recipe → 404.
- N5 (T11): `auth.service.ts` `me` (`:343-368`) reads `forecastSetting` id 1 and returns `features.rm_issuance_enabled = row?.fg_forecast_active === false`; parse with the T4 schema. `role.service.ts` update (`:198-217`): after the role row lock, `SELECT … FROM forecast_settings WHERE id = 1 FOR SHARE`; while off, `next` = submitted keys without `inventory:rm-issuance:*` plus `current.permissions` with that prefix. Lock order `RBAC_GRANT` → role row → settings row.
- N6 (T14): `auth.shell.ts:87-96` hydrates the user under the session guard; the flag goes through the same guard. Login and refresh payloads carry no flag; until `/api/auth/me` answers, the flag is `false`.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | `claude:sonnet` (Main executor) | `bugfix/issuance-forecast-eligibility` | `packages/shared/src/forecast/rm/`, `packages/shared/src/auth/` | `apps/web/`, `apps/api/src/` |
| be | `opencode:9inf/deepseek-v4.1-flash-1017` | `bugfix/issuance-forecast-eligibility-be` | `apps/api/src/modules/application/inventory/issuance/`, `apps/api/src/modules/application/forecast/rm/`, `apps/api/src/modules/application/rbac/role/role.service.ts`, `apps/api/src/modules/auth/auth.service.ts`, `apps/api/src/test/inventory/issuance/rm/`, `apps/api/src/test/forecast/rm/`, `apps/api/src/test/auth/`, `apps/api/src/test/rbac/role.*` | `apps/web/`, `packages/` |
| fe | `claude:sonnet` | `bugfix/issuance-forecast-eligibility-fe` | `apps/web/src/features/auth/`, `apps/web/src/features/inventory/issuance/`, `apps/web/src/features/forecast/rm/components/columns.tsx`, `apps/web/src/features/forecast/settings/`, `apps/web/src/features/rbac/`, `apps/web/src/components/layout/`, `apps/web/src/app/(application)/inventory/issuance/rm/`, `apps/web/src/test/auth/`, `apps/web/src/test/layout/`, `apps/web/src/test/inventory/issuance/`, `apps/web/src/test/forecast/rm/components/`, `apps/web/src/test/forecast/settings/`, `apps/web/src/test/rbac/` | `apps/api/`, `packages/` |
| docs | orchestrator (`claude:opus-5-5`) | branch, after the tracks merge | `docs/modules/forecast/`, `docs/prd/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json`, this plan's ledger | `apps/*/src/`, `packages/` |
| qa | QA session (solo: the developer, agent reviewer `codex gpt-6-luna medium`) | branch, after the records commit | `docs/qa/2026-11-30-issuance-mode.md`, its review records in `docs/reviews/`, this plan's ledger | `apps/`, `packages/`, `docs/modules/` |

No §6.3 wiring file changes (no new route, no new permission key, no new feature folder).

## Execution Context

- Execution mode: `PENDING`
- Transport: `orca` (Orca chat session; run `run_81d641e1e535`)
- Orchestrator: `claude:claude-opus-5-5` (this session)
- Doc author: `claude:claude-opus-5-5` (the orchestrator)
- Doc reviewer: `codex:gpt-6.2-sol` effort `high`
- Main executor (contract; solo: may also run `be`): `claude:sonnet` (user, 2026-11-30)
- Parallel executors: `be = opencode:9inf/deepseek-v4.1-flash-1017` (user, 2026-11-30; confirmed after the flash-model warning); `fe = claude:sonnet` (user, 2026-11-30)
- Code reviewer: `codex:gpt-6-luna` effort `medium`; fallback `antigravity:<gemini model>` (pick and probe in O3)
- Review cap: 5 (Full)
- Finish: push + draft PR to `main` + CI check
- GitHub tracking: `yes`
- Team mode: `solo` (`bun run team:whoami`, 2026-11-30)
- Positions: `SA=Mikael Aditya N; ARC=Mikael Aditya N; BE=Mikael Aditya N; FE=Mikael Aditya N; QA=Mikael Aditya N`
- QA report: `docs/qa/2026-11-30-issuance-mode.md` (black box AC1–AC40, white box BR1–BR13)
- Contract SHA: `PENDING`
- Fork SHA (track worktrees start here): `PENDING`
- Base commit: `PENDING`
- Environment per track (development database, test database, `REDIS_DB` index, API port, Vite port): `PENDING`

## GitHub

- Milestone: `PENDING`
- Issues: `PENDING`
- Branch cleanup: `PENDING`

## Diagnosis (bug input, 2026-11-30)

### Capture

- Symptom: the RM master has 81 items; RM Issuance shows 42. 32 imported packaging RM with
  `is_others = false` are hidden. They hold 559 issuance entries on channel "any" (2025-01 .. 2026-10).
- Requested rule (user, 2026-11-30): when `fg_forecast_active !== true`, every otherwise eligible FG
  and RM appears and accepts issuance input. `is_others` does not restrict issuance eligibility in
  this mode. Permissions, deleted-item rules, FG status rules, closed periods, and row locks stay.
- Local data does not reproduce the counts: database `flamboyan` has 451 live RM, 0 Others RM,
  0 RM issuance rows, and no channel with code `any`. The 81/42/32/559 numbers come from another
  deployment.

### Root causes

1. Visibility and input (RM). `inventory/issuance/rm/issuance.service.ts:109`
   `ELIGIBLE_WHERE = rm.deleted_at IS NULL AND rm.is_others = TRUE` gates list (`:181`) and rekap
   (`:221`). The save rejects `is_others = false` at `:264` and `:306` (`RM_NOT_FORECASTABLE`).
   The CSV preview (`rm/import/import.service.ts:61`) and the worker
   (`rm/import/queue/issuance-import.worker.ts:41`) apply the same filter. The web picker sends
   `is_others: true` (`apps/web/src/features/inventory/issuance/rm/components/form/bulk-save-dialog.tsx:142`,
   `lock-dialog.tsx:88` → `rm-picker.tsx:72-77`). No path reads `fg_forecast_active`.
   Origin: commit `d707eb511` (2026-08-07) re-pointed the old `is_can_forecast` gate to `is_others`.
   Exports and reports reuse `readList`/`readRekap`, so they inherit the gate.
2. Calculation (RM). The RM run picks the history source by `is_others`, not by the setting:
   `rm/internal/rm-forecast.run.shared.ts:576-583`. Regular RM read FG issuance exploded through the
   BOM (`rm-forecast.bom.shared.ts`). Others RM read direct RM issuance
   (`rm-forecast.issuance.shared.ts`). The list and detail reads use the same split
   (`rm-forecast.read.shared.ts:257-268`, `:528`, `:747`), and so do the safety average
   (`fetchRmAvgSales`, `:281`) and the default order (`rm-planning.scope.shared.ts:145-171`).
   Result: even when the 32 RM become visible, their 559 direct entries never reach the forecast.
3. Aggregate channel. No forecast, BOM, or safety query filters on channel. All channels are summed
   per item and month. The seeded `ALL` ("Semua Channel") channel overlaps the per-channel rows; only
   seed comments guard against it (`prisma/seed.ts:497-499`, `seed-data/extract-production.ts:342`).
   FG single-channel import defaults to `ALL` (`inventory/issuance/fg/import/import.service.ts:159`).

### Behavior matrix: current

| Path | FG Forecast active | FG Forecast inactive |
|---|---|---|
| FG Issuance list/rekap/export/report | FG with issuance in range, not deleted, not PENDING; `is_others` ignored | same |
| FG Issuance save/import/lock | not deleted, not PENDING, open period, row lock; `is_others` ignored | same |
| FG picker (web) | every non-deleted FG, PENDING included (save then rejects PENDING) | same |
| RM Issuance list/rekap/export/report/save/import | Others RM only | Others RM only (defect) |
| RM Issuance lock | any non-deleted RM | same |
| FG run | regular ACTIVE/FAVOURITE FG, FG issuance all channels, 14 months, MAE | runs too (backend not blocked; web hides the button), MODEL forced, MAPE |
| Others FG | manual, no engine | same |
| RM run, regular RM | history = BOM(FG issuance); screen uses `FG_BOM` from FG forecast | history = BOM(FG issuance); screen uses `RM_ENGINE`; SS 0 |
| RM run, Others RM | history = direct RM issuance | same |
| Settings save | writes row + history; no cache delete, no recalculation | same |

### Approved rule that conflicts

`docs/modules/forecast/method-scope/README.md:141` (user, 2026-11-17): "FG inactive → FG gives only
sales. The sales go to RM through the BOM, and the RM run makes the forecast." The 2026-11-30
request asks for direct issuance as the source. The user must choose (Open decisions D1).

### Calculation example (probe, synthetic data)

Run start 2026-11, anchor 2026-10, history 2025-09 .. 2026-10, FG Forecast inactive (MAPE, SS 0).
Direct RM issuance of `BOX-50ML`: 0,0,0,0,900,950,1000,980,1020,1100,1050,1080,1120,1150.
BOM-derived usage (one FG, 1 box per unit): 500 .. 720.

| Source | M1 2026-11 | M2 | M3 | M4 | Model |
|---|---|---|---|---|---|
| Current: BOM only | 745 | 762 | 779 | 796 | EXPONENTIAL_SMOOTHING |
| Direct RM issuance only | 1,173 | 1,198 | 1,223 | 1,248 | LINEAR_REGRESSION |
| Both summed (double count) | 1,901 | 1,959 | 2,017 | 2,075 | THETA |
| No history | skipped `NO_ANCHOR_ISSUANCE` | | | | |

Probe: `prepareRmRunCandidates` with the series above. Replace with one real item before the plan.

### Decisions (user, 2026-11-30, question rounds 1–3)

- D1 (inactive): RM usage per month = direct RM issuance + FG issuance exploded through the BOM,
  always summed, for every RM. Example: BOM 700 + RM 300 = 1,000. Reason: RM can also leave the
  warehouse outside a recipe. The usage history shows one column per month; a hover shows the
  RM part and the BOM part. This replaces method-scope Q "FG inactive" (2026-11-17).
- D2: No hard-coded channel. `ALL` is a normal channel. Forecast history sums every channel of the
  month. Issuance stays M-1 only: save, lock, and import for the current month and later stay
  rejected (already enforced: `issuance-period.shared.ts:8`, web `max={latestClosedPeriod()}`).
- D3: `is_others` has no effect on issuance. FG Forecast inactive: RM Issuance lists and accepts
  every non-deleted RM. FG Forecast active: hide the RM Issuance menu and features.
- D3b (backend, active): reject RM Issuance writes (save, lock, import) with 409
  `RM_ISSUANCE_DISABLED`; reads (list, rekap, export, report) stay allowed.
- D3c (active): every RM plans through FG and the BOM. RM issuance is not read. RM Others have no
  function in active mode (no RM Others forecast from RM issuance). This changes the current
  active behavior (`rm-forecast.read.shared.ts:660` reads RM issuance for Others).
- D4: The user runs the production RM recalculation. The branch adds a Rollout note: back up
  `rm_forecasts` and `rm_safety_stocks` for the run months, then run RM for the open period only.
  No code triggers a run.
- D5: Fix the FG picker on this branch: exclude PENDING, as the save does.
- Roster: run shape Pipeline (orchestrator); code reviewer codex gpt-6-luna medium; finish push +
  draft PR to `main` (not `staging`).

### Tier

Escalates from Bug to Full: backend issuance and forecast modules, a frontend track (picker),
cross-module behavior, and a business-rule decision (flow §2). No migration is expected.

### Production recalculation (proposal, not authorized)

Settings save never recalculates. After deploy, the stored RM forecasts of the affected RM keep the
old BOM-based values until an RM run. The run never overwrites FINALIZED rows
(`rm-forecast.run.shared.ts:492`). Before any run: back up `rm_forecasts` and `rm_safety_stocks`
for the run months, then run a targeted or global RM run for the open period only.

## Ledger

Format and writer: `docs/ai-development-flow.md` §7.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:claude-opus-5-5 | 438330eaa | discovery checklist | pass | 13 BR, each with an AC; negative ACs for BR1–BR3, BR6, BR7; ui.md Elements name their sources |
| review-DESIGN | r1 | codex:gpt-6.2-sol high | 34c76e192 | `.agents/prompt-review.md` DESIGN (Orca `ctx_8cc1e24753c3`) | REVISE, 3 high / 8 medium open | `docs/reviews/2026-11-30-issuance-mode-design-r1.md` |
| review-DESIGN | r2 | codex:gpt-6.2-sol high | 14d1cddd8 | delta round (Orca `ctx_17e5edad06aa`) | REVISE, 1 high / 9 medium | `docs/reviews/2026-11-30-issuance-mode-design-r2.md` |
| review-DESIGN | r3 | codex:gpt-6.2-sol high | b4e77c6c0 | delta round (Orca `ctx_aba7f5f86316`) | REVISE, 0 high / 6 medium | `docs/reviews/2026-11-30-issuance-mode-design-r3.md` |
| review-DESIGN | r4 | codex:gpt-6.2-sol high | dfc4645ec | delta round (Orca `ctx_d25bb7ab37ed`) | REVISE, 0 high / 4 medium | `docs/reviews/2026-11-30-issuance-mode-design-r4.md` |
| review-DESIGN | r5 | codex:gpt-6.2-sol high | ffec6dafa | delta round, cap (Orca `ctx_3fce1a30a280`) | REVISE, 0 high / 2 medium | `docs/reviews/2026-11-30-issuance-mode-design-r5.md` |
| review-DESIGN | r6 | codex:gpt-6.2-sol high | c11ee5b6a | fix-only (Orca `ctx_a6b31b72c551`) | REVISE, 0 high / 1 medium (F48, AC40 fixed in 03369af58; user: re-check in PLAN review) | `docs/reviews/2026-11-30-issuance-mode-design-r6.md` |
| self-review ARC | – | claude:claude-opus-5-5 | ce45eafd5 → plan commit | `feature-plan` checklist | pass | every task has Owner, REQUIRED SKILL, Rules, Verification; groups end with self-review and hand-off; AC1–AC40 and BR1–BR13 mapped to T7–T19 Verifications; no path in two tracks; no §6.3 file; fe tasks depend on T6 |
