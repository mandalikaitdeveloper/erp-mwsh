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
- Added after QA (user, 2026-11-30): BR15 — Others RM are forecast by hand only; the RM run leaves them out (T29, T30).
- Added during execution (user, 2026-11-30): BR14 hides the Others checkbox and the bulk Others action of the RM master while FG Forecast is active (T28). The Item master RM form exists only on `staging`; it follows in a second branch from `staging` right after this PR merges and `main` is back-merged.
- Non-goals: no `is_others` data change, no reimport, no automatic recalculation (Rollout
  note in flow.md), no FG forecast rule change, no DS-M07 rework of the Catat dialog.

## Per position

Solo mode: one developer holds every position. Hand-off order: ARC (contract) → BE / FE →
ARC (records) → QA.

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Mikael Aditya N | T1–T3 | Ready stop passed (2026-11-30); module README and ui.md written | ARC |
| ARC | Mikael Aditya N | T4–T6, T22–T23 | Start bundle approved, `self-review ARC` row, contract SHA with `packages/shared gate` green. Records: module docs `implemented`, PRD row, Postman | BE, FE; after T22: QA |
| BE | Mikael Aditya N | T7–T13 | `be` tasks in the ledger, affected tests and API type check green, security evidence, then (gates, not tasks) CODE track review `APPROVED` and merge | ARC (records) |
| FE | Mikael Aditya N | T14–T21 | `fe` tasks in the ledger, affected tests and web type check green, security evidence, then (gates, not tasks) CODE track review `APPROVED` and merge | ARC (records) |
| QA | Mikael Aditya N | T24–T27 | CODE branch review `APPROVED`, QA report PASS, no open high or medium finding, sign-off | User (end stop) |

The full gate (`backend-verify`, `frontend-verify`) runs once on the final commit in
`branch-finish` §2. Per track, after its self-review row, the orchestrator runs the gates in this
order (flow §7, not tasks): security checkpoint → CODE track review loop → `git merge --no-ff`.

Date-dependent tests compute "the current month" and "M-1" from `latestClosedPeriod()`
(`@erp/shared/lib/period-month`) at run time; no test hard-codes 2026-11 as the open month (P15).
The README dates (2026-10, 2026-11) are the example values for a run on 2026-11-30.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/forecast/issuance-mode/README.md`, `ui.md` | `feature-discovery`, `module-documentation` | – | Ready stop recorded 2026-11-30 (commit 438330eaa) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`: every BR has an AC, every rejecting BR has a negative AC, every screen element names its source | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Solo: same holder continues as ARC | T2 |
| T4 | contract | ARC | shared contract | `packages/shared/src/forecast/rm/rm-forecast.schema.ts`, `packages/shared/src/forecast/rm/rm-forecast.schema.test.ts` (create when missing), `packages/shared/src/auth/auth.schema.ts`, `packages/shared/src/auth/auth.schema.test.ts` (create when missing) | `backend-endpoint`, `backend-auth` | H01, H06, S01 | One commit (L111). No migration (inspected models, change brief). Optional `rm_issuance`, `bom_usage` on `forecastRmSalesHistorySchema`; new `ResponseAuthMeSchema` with optional `account.features.rm_issuance_enabled` (api.md → Contract changes). `cd packages/shared && bun test src/forecast/rm src/auth` (new cases fail first); `bun run --cwd packages/shared gate`; `bun run check:parity`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` (L247) | T5 |
| T5 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: plan checklist; every endpoint in api.md has a consumer | T3 |
| T6 | contract | ARC | hand-off | – | none (hand-off) | – | Contract SHA recorded in Execution Context; next BE and FE | T4, T5 |
| T7 | be | BE | service | `apps/api/src/modules/application/inventory/issuance/internal/rm-issuance-mode.shared.ts` (new), `apps/api/src/modules/application/inventory/issuance/rm/issuance.service.ts`, `apps/api/src/test/inventory/issuance/rm/issuance.service.test.ts`, `issuance.routes.test.ts`, `issuance.rbac.test.ts`, `apps/api/src/test/inventory/issuance/fg/issuance.routes.test.ts` (AC16 only) | `backend-endpoint`, `backend-database`, `export-csv`, `print-report`, `backend-testing` | D03, D12, D14, A04, S01, T07 | BR1, BR2, BR3, BR7 for list, rekap, legacy export, report print and CSV, save, lock (N1, N2). Tests first: AC1–AC3, AC5 (open month from `latestClosedPeriod()`), AC6–AC9, AC26, AC29, AC32, AB1, AB2 (held-lock race); mode priority (active + bad period, unknown slug, inactive channel → 409 `RM_ISSUANCE_DISABLED`); RM soft-deleted before the save transaction starts → 404 `RM_NOT_FOUND`; soft delete committed after the snapshot and before the RM lock → 409; soft delete after the save holds the RM lock → the delete waits (held-lock schedules); rekap, legacy export, report print and CSV list a regular RM and omit a deleted RM in both modes; AC16 as a regression guard. `bun run --cwd apps/api test src/test/inventory/issuance/rm/issuance.service.test.ts src/test/inventory/issuance/rm/issuance.routes.test.ts src/test/inventory/issuance/rm/issuance.rbac.test.ts src/test/inventory/issuance/fg/issuance.routes.test.ts` (new RM cases fail first); `bun run --cwd apps/api typecheck` | T6 |
| T8 | be | BE | jobs | `apps/api/src/modules/application/inventory/issuance/rm/import/import.service.ts`, `rm/import/queue/issuance-import.worker.ts`, `rm/import/bulk/bulk.upsert.ts`, `apps/api/src/test/inventory/issuance/rm/import/` | `backend-jobs`, `import-pipeline`, `backend-testing` | J01, J05, D03, T07 | BR2, BR3 for preview, execute, worker (N3). Tests first: AC4, AC8 (preview and execute), AC10, AC36, AC37, AB3; worker with every preview row deleted meanwhile and the mode active → `failed`, reason `RM_ISSUANCE_DISABLED` (no empty success); mode active plus a missing cache → the mode reason wins. `bun run --cwd apps/api test src/test/inventory/issuance/rm/import/` (fails first); `bun run --cwd apps/api typecheck` | T7 |
| T9 | be | BE | service | `apps/api/src/modules/application/forecast/rm/internal/rm-usage.shared.ts` (new), `rm-forecast.run.shared.ts`, `rm-forecast.read.shared.ts` (history, detail, safety average, planning source, overlay), `apps/api/src/test/forecast/rm/rm-forecast.run.shared.test.ts`, `rm-forecast.run.service.test.ts`, `rm-forecast.read.shared.test.ts`, `rm-forecast.routes.test.ts`, `rm-forecast.mapper.test.ts` | `backend-dev-flow`, `backend-database`, `backend-testing` | D09, D10, A05, T06, T07 | BR8, BR9, BR11, BR12, BR13 (N4). Tests first: AC17, AC19, AC20, AC21, AC22, AC23, AC24, AC25, AC33, AC34 (with a stored RM forecast for `OTH-REC` that differs from its FG_BOM value: list, `is_others=true` list, and report show FG_BOM while active, the stored row while inactive), AC35, AC39; Others safety = average × % Safety and anchor-group RM on the FG path (BR9); one run whose setting flips after the snapshot keeps the snapshot mode for usage, metric, and safety. `bun run --cwd apps/api test src/test/forecast/rm/rm-forecast.run.shared.test.ts src/test/forecast/rm/rm-forecast.run.service.test.ts src/test/forecast/rm/rm-forecast.read.shared.test.ts src/test/forecast/rm/rm-forecast.routes.test.ts src/test/forecast/rm/rm-forecast.mapper.test.ts` (fails first); `bun run --cwd apps/api typecheck` | T6 |
| T10 | be | BE | service | `apps/api/src/modules/application/forecast/rm/internal/rm-planning.scope.shared.ts`, `rm-forecast.read.shared.ts` (order branches, report scope), `rm-planning.report.shared.ts` (only when the report reads the new parts), `apps/api/src/test/forecast/rm/rm-planning.scope.test.ts`, `rm-issuance-order.test.ts`, `rm-planning.report.test.ts`, `rm-category-filter.test.ts`, `buffer/buffer.sort.test.ts`, `apps/api/src/test/reports/forecast-reports.service.test.ts` | `backend-database`, `export-csv`, `print-report`, `backend-testing` | D09, D10, T06, T07 | BR9 order, BR10 report side, BR11 scope (N7). Tests first: AC31, AC40, AC23 (scope; `OTH-TAPE` absent from count, list, report, and rejected in SELECTED); while active, `sortBy=code` with demand (an RM with BOM demand 900 before an RM with an earlier code) and without demand (fallback), list order = report order; with `visibility=VISIBLE` and one hidden Others RM, `sortBy=code` and `sortBy=need_produce` return the same id set and count; while active, the `is_others=true` list and report with `sortBy=need_produce` follow the FG_BOM need (an Others RM with a recipe and no stored RM forecast is listed; FG_BOM order opposite to the stored values; `buffer.sort.test.ts:113-119` gets an FG_BOM fixture whose order differs from 90/10); Others demand with `sortBy=code`, with a filter, with the only used RM on page 2, list order = report order; active mode order SQL reads no `rm_issuances`; SELECTED report with an excluded Others RM while active → 409 "Pilihan data berubah"; AC18 report side (CSV `sales-history` 2026-10 = 1,000; print and CSV carry no parts). Pin the mode in `rm-category-filter.test.ts:134-172` (inactive), `buffer.sort.test.ts:113-119` (active, with an eligible FG recipe for the Others rows), `forecast-reports.service.test.ts:147-155` (inactive) and `:229-258` (per case). `bun run --cwd apps/api test src/test/forecast/rm/rm-planning.scope.test.ts src/test/forecast/rm/rm-issuance-order.test.ts src/test/forecast/rm/rm-planning.report.test.ts src/test/forecast/rm/rm-category-filter.test.ts src/test/forecast/rm/buffer/buffer.sort.test.ts src/test/reports/forecast-reports.service.test.ts` (fails first); `bun run --cwd apps/api typecheck` | T9 |
| T11 | be | BE | auth | `apps/api/src/modules/auth/auth.service.ts`, `apps/api/src/modules/application/rbac/role/role.service.ts`, `apps/api/src/test/auth/auth.route.test.ts`, `auth.service.test.ts`, `apps/api/src/test/rbac/role.service.test.ts`, `role.route.test.ts` | `backend-auth`, `backend-testing` | S01, S05, D12, D14 | BR4 (server part), BR5 (N5). Tests first: AC14, AB4, AC30 (route part, both orders), AC38. `bun run --cwd apps/api test src/test/auth/auth.route.test.ts src/test/auth/auth.service.test.ts src/test/rbac/role.service.test.ts src/test/rbac/role.route.test.ts` (fails first); `bun run --cwd apps/api typecheck` | T6 |
| T12 | be | BE | self-review | `docs/reviews/2026-11-30-issuance-mode-be-security.md` | `backend-security-review` | – | Affected tests and `bun run --cwd apps/api typecheck` green; security evidence file written; ledger row `self-review BE` (reported to the orchestrator). No full gate | T7, T8, T9, T10, T11 |
| T13 | be | BE | hand-off | – | none (hand-off) | – | Track branch head reported; the orchestrator runs the gates (security checkpoint → CODE track review → merge); next ARC (records) | T12 |
| T14 | fe | FE | api-client | `apps/web/src/features/auth/auth.schema.ts`, `auth.service.ts` (imports `ResponseAuthMeDTO` from `@erp/shared`), `auth.store.ts`, `auth.shell.ts`, `auth.queries.ts`, `use.auth.ts`, `apps/web/src/features/me/act-as/use.act-as-session.ts`, `apps/web/src/test/auth/auth.shell.test.ts`, `auth.schema.test.ts`, `act-as-session.test.ts`, `apps/web/src/test/me/act-as/use.act-as-session.targets.test.tsx` | `frontend-auth`, `frontend-api-client`, `frontend-testing` | FS01, FD01, FD05 | BR5 web side (N6). Tests first: flag hydrated from `/api/auth/me`; missing → false; login, logout, act-as start, resume, and end reset or replace the flag; a stale session answer is ignored; two refetches answered out of order keep the newer one; in one session: refetch A (started before the mode changed) and refetch B (started after) applied in both completion orders give B's value; a pending refetch that answers true after a 409 set the flag false, while a newer refetch failed, is dropped. `bun run --cwd apps/web test:logic src/test/auth src/test/me/act-as` (fails first); `bun run --cwd apps/web typecheck` | T6 |
| T15 | fe | FE | ui | `apps/web/src/components/layout/sidebar.config.ts`, `use.navigation.ts`, `apps/web/src/features/forecast/settings/use.settings.ts`, `components/global-settings-panel.tsx`, `apps/web/src/test/layout/use.navigation.test.tsx`, `sidebar.act-as.test.ts`, `sidebar.permissions.test.ts`, `apps/web/src/test/forecast/settings/use.settings.test.tsx`, `components/global-settings-panel.test.tsx` | `frontend-auth`, `frontend-forms`, `frontend-testing` | FS01, FD05, DS-M07 | BR4 menu; settings save → fresh `/api/auth/me` refetch, RM Issuance list and rekap query invalidation, failed-refresh `Alert` with Muat Ulang (ui.md → Sidebar, Forecast Settings). Tests first: AC11 (flag true and false; Issuance group hidden when no child shows; `sidebar.permissions.test.ts:579-585` updated), AC27. `bun run --cwd apps/web test:logic src/test/layout src/test/forecast/settings` (fails first); `bun run --cwd apps/web test:ui src/test/forecast/settings/components`; `bun run --cwd apps/web typecheck` | T14 |
| T16 | fe | FE | route | `apps/web/src/app/(application)/inventory/issuance/rm/index.tsx`, `rekap/index.tsx`, `import/index.tsx`, `apps/web/src/features/inventory/issuance/rm/components/index.tsx`, `rekap.tsx`, `rm-issuance-disabled.tsx` (new), `form/bulk-save-dialog.tsx`, `form/lock-dialog.tsx`, `form/rm-issuance-picker.tsx` (new), `issuance.queries.ts`, `use.issuance.ts`, `import/use.import.ts`, `import/components/index.tsx`, `progress-panel.tsx`, `upload-panel.tsx`, `preview-table.tsx`, `apps/web/src/test/inventory/issuance/rm/`, `apps/web/src/test/inventory/issuance/issuance-routes.test.tsx` | `frontend-route`, `frontend-forms`, `frontend-ui`, `import-pipeline`, `frontend-testing` | FS01, FD05, DS-M01, DS-M05, DS-N01 | BR1, BR3, BR4 web side (ui.md → RM Issuance pages, Catat, Kunci, import status). Picker reads the RM Issuance list; the dialog tests mock the new picker, not the master `RmPicker`. Tests first: AC12 on all three URLs (route guard before the info page; list and rekap queries do not run); AC28 for save and for lock and unlock; preview 409 and execute 409 (no `jobId`) set the flag false and show the info page; AC29 (picker); AC36 (panel message stays after the flag turns false, no restart). `bun run --cwd apps/web test:logic src/test/inventory/issuance/rm` (fails first); `bun run --cwd apps/web test:ui src/test/inventory/issuance/rm src/test/inventory/issuance/issuance-routes.test.tsx`; `bun run --cwd apps/web typecheck` | T14 |
| T17 | fe | FE | ui | `apps/web/src/features/inventory/issuance/fg/components/form/fg-picker.tsx`, `apps/web/src/test/inventory/issuance/fg/components/` | `frontend-api-client`, `frontend-testing` | FA02 | BR6: picker sends `exclude_status=PENDING`. Test first: AC15. `bun run --cwd apps/web test:ui src/test/inventory/issuance/fg/components` (fails first); `bun run --cwd apps/web typecheck` | T6 |
| T18 | fe | FE | ui | `apps/web/src/features/forecast/rm/components/columns.tsx`, `apps/web/src/test/forecast/rm/components/` | `frontend-ui`, `frontend-testing` | DS-N04, FU10 | BR10 tooltip (shadcn `Tooltip`, focusable cell) and FormulaHint text. Tests first: AC18 tooltip (RM Issuance 300, BOM 700); an item without the parts shows the total and no tooltip (no invented values); AC20 hint text. `bun run --cwd apps/web test:ui src/test/forecast/rm/components` (fails first); `bun run --cwd apps/web typecheck` | T6 |
| T19 | fe | FE | auth | `apps/web/src/features/rbac/role/use.permission-editor.ts`, `components/copy-role-picker.tsx`, `components/permissions-dialog.tsx` (bulk actions at `:113-117`), `apps/web/src/test/rbac/copy-role.test.ts`, `permission-selection.test.ts`, `permissions-dialog.test.tsx` | `frontend-auth`, `frontend-testing` | FS01 | BR4 role editor (flow.md → Role editor, web part). The scope filter lives in the editor (`permissions-dialog.tsx`), not in `getPermissionScopes`, so `permission-summary.tsx:10` is unchanged. While the scope is hidden, bulk actions, the diff, and the payload (`use.permission-editor.ts:101`, `:135-139`, `:177-179`) keep RM Issuance keys at the loaded role's keys, and the bulk label and action (`permissions-dialog.tsx:102-117`) count only the visible keys. On each mode transition the editor resets pending RM Issuance changes to the loaded keys; after the scope shows again, explicit clicks on those keys save normally. A copy records whether the scope was hidden when it started; when the source answer arrives (`use.permission-editor.ts:193-209`), the RM Issuance keys come from the target's loaded keys if the copy started hidden or the mode changed during the copy. Tests first: AC13 (scope hidden, then shown), AC30 (both orders: exactly one update request with the three keys); Pilih semua and Kosongkan semua while the scope is hidden, then the mode turns inactive before the save: the payload holds the role's loaded RM Issuance keys only; after the scope shows again, an explicit removal of `inventory:rm-issuance:write` is saved; the Pilih semua label reflects the visible keys only; a copy started while hidden whose source answer is held until the scope shows again still sends one payload with the target's RM Issuance keys (AC30 keys). `bun run --cwd apps/web test:logic src/test/rbac` (fails first); `bun run --cwd apps/web test:ui src/test/rbac/permissions-dialog.test.tsx`; `bun run --cwd apps/web typecheck`; then check every ui.md `Elements` row and permission matrix line against the components (L230); `bun run check:parity` | T14 |
| T20 | fe | FE | self-review | `docs/reviews/2026-11-30-issuance-mode-fe-security.md` | `frontend-security-review` | – | Affected tests, `bun run --cwd apps/web typecheck`, `bun run --cwd apps/web test:ui` green; security evidence file written; ledger row `self-review FE` (reported to the orchestrator) | T15, T16, T17, T18, T19 |
| T28 | fe | FE | ui | `apps/web/src/features/inventory/rm/components/form/rm-form-fields.tsx`, `apps/web/src/features/inventory/rm/components/index.tsx`, `apps/web/src/test/inventory/rm/components/` | `frontend-ui`, `frontend-forms`, `frontend-testing` | FS01, FD05 | BR14 (added by the user during execution, 2026-11-30): with `useRmIssuanceEnabled()` false, hide the Others checkbox in the create and edit forms and the bulk "Others" action; the form keeps and sends the stored `is_others`; the Others column stays. Tests first: AC41, AC42. `bun run --cwd apps/web test:ui src/test/inventory/rm/components` (fails first); `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` | T14 |
| T29 | be | BE | service | `packages/shared/src/forecast/rm/rm-forecast.schema.ts` (+ test: optional `is_others` on `ResponseForecastRmSchema`, additive), `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.run.shared.ts`, `rm-forecast.mapper.utils.ts` (fill `is_others`), `apps/api/src/test/forecast/rm/` | `backend-dev-flow`, `backend-testing` | D09, T06 | BR15 (user, 2026-11-30 after QA): `findEligibleRmsForRun` and the chunk re-check select `is_others = false` (FG run pattern); tests first: AC43; update existing tests that expect an Others RM run. `bun run --cwd apps/api test src/test/forecast/rm/` (fails first); `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` | T13 |
| T30 | fe | FE | ui | `apps/web/src/features/forecast/rm/components/columns.tsx`, `apps/web/src/test/forecast/rm/components/` | `frontend-ui`, `frontend-testing` | FS01 | BR15: no Run action on a row with `is_others === true` (field from T29); test first: AC44. `bun run --cwd apps/web test:ui src/test/forecast/rm/components` (fails first); `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` | T29 |
| T21 | fe | FE | hand-off | – | none (hand-off) | – | Track branch head reported; the orchestrator runs the gates (security checkpoint → CODE track review → merge); next ARC (records) | T20 |
| T22 | docs | ARC | docs | `docs/modules/forecast/issuance-mode/`, `docs/modules/forecast/method-scope/README.md`, `docs/modules/forecast/README.md`, `docs/prd/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json` | `module-documentation` | – | Status `implemented`; PRD row `qa`, `Next: QA`; Postman descriptions of RM Issuance, `/api/auth/me`, Forecast RM list, detail, and report, and the role update; `bun run --cwd apps/api postman:validate`; committed before the CODE branch review | T13, T21 |
| T23 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit; next QA | T22 |
| T24 | qa | QA | black box | `docs/qa/2026-11-30-issuance-mode.md` → Black box | `frontend-testing`, `backend-testing` | – | One BB case per AC1–AC40 with negative, boundary, and permission cases; every row PASS. Screen ACs run in the Orca browser (split pane) when the user approved browser QA in the start bundle (FQ06); without that approval, the report records the `test:ui` and `test:logic` runs as automated evidence, proves the API part of each screen AC with a manual API call, and marks the interaction or visual part `not verified`; any `not verified` row holds the sign-off (T27, `docs/qa/README.md`). API and race ACs (AC8, AC10, AC36, AC37, AC38, AB2, AB3) cite their integration test run as evidence | T23 |
| T25 | qa | QA | white box | `docs/qa/2026-11-30-issuance-mode.md` → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | One WB row per BR1–BR13 with `path:line` and its test; both security evidence files PASS; CODE branch review `APPROVED` | T23 |
| T26 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA` (reported to the orchestrator): every AC has a BB case, every BR a WB row, every finding a status | T24, T25 |
| T27 | qa | QA | hand-off | `docs/qa/2026-11-30-issuance-mode.md` → Sign-off | none (hand-off) | – | User signs the black box part (solo); then `branch-finish`: push + draft PR to `main` + CI check | T26 |

Notes (decisions a skill template cannot show):
- N1 (T7): `assertRmIssuanceEnabled(tx)` runs `SELECT fg_forecast_active FROM forecast_settings WHERE id = 1 FOR SHARE` as the first statement of the save transaction (`issuance.service.ts:302`, Serializable) and of a new transaction around the lock `updateMany` (`:388-394`). Missing row or not `false` → `ConflictError(…, "RM_ISSUANCE_DISABLED")`. Mode priority (P2): for an authenticated request that passed `validate(...)`, a plain mode read runs first, before the period check (`:285`, `:380`), the slug lookup, and the channel checks; the locked read in the transaction is the final decision. Inside the transaction, after the mode lock, `SELECT id FROM raw_materials WHERE id = $1 AND deleted_at IS NULL FOR SHARE` replaces the plain re-read (`:305-309`): no row → 404 `RM_NOT_FOUND`; a soft delete that commits after the snapshot gives a serialization failure on the raw query (P2010 with SQLSTATE 40001, `prisma-errors.ts:51-78`); the write error handler (`issuance.service.ts:247-255`) uses `isPrismaLockConflictError` next to P2034, so both map to the existing 409; a soft delete that starts later waits for the save.
- N2 (T7): drop `rm.is_others = TRUE` from `ELIGIBLE_WHERE` (`issuance.service.ts:109`) and from `resolveRm` and the save re-read (`:264`, `:306`); `RM_NOT_FORECASTABLE` is no longer thrown. List and rekap `search` match `rm.name ILIKE %q%` or `rm.barcode ILIKE %q%` (`:154-156`, `:200-202`), escaped as today.
- N3 (T8): today `bulk.upsert.ts:32` returns early for empty rows, `:38` loops chunks, and `:71` commits each one; the worker validates the cache (`issuance-import.worker.ts:36`) and the channel (`:46`) before the upsert. Change: the worker runs the mode gate first (plain read, then the N1 lock as the first statement of one `prisma.$transaction` around every chunk); the empty-rows return moves after the gate. A mode rejection throws BullMQ `UnrecoverableError("RM_ISSUANCE_DISABLED")`; the `failed` handler (`:98-113`) releases the execute lock when `job.failedReason === "RM_ISSUANCE_DISABLED"` or after the last attempt; `getStatus` maps that exact string to `failedReason: "RM_ISSUANCE_DISABLED"`. Preview and execute run the plain mode read first (409). Preview drops `is_others: true` (`import.service.ts:61`), the worker the same (`:41`). Transaction timeout sized for 5,000 rows.
- N4 (T9): new `resolveRmUsageMap(db, rmIds, periods, mode)` returns `{ rm_issuance, bom_usage }` per `rm_id|year|month` (flow.md → Usage source). Replace `fetchRmUsageMap` (`rm-forecast.run.shared.ts:576-583`), `fetchRmUsageSourceMap` (`rm-forecast.read.shared.ts:257-268`), and the `directIssuanceRmIds` sets (`:528`, `:747`). The run reads the setting (`getRunSetting`, `:557-570`) before `findEligibleRmsForRun` (`:603`) and passes one snapshot. Active mode: planning source `FG_BOM` for every RM (`:660`, `:723-724`), and the planning overlay (`:600-615`) and outlet safety (`:510`) also run for `is_others=true` (today they skip it); inactive keeps the Others mapper. Detail of an Others RM outside every BOM-eligible recipe while active → 404.
- N8 (T10): while active, the `is_others=true` list and report apply one predicate before count, order, pagination, and the SELECTED membership check (`rm-planning.scope.shared.ts:273-278`): `rm.is_others = true AND EXISTS (a recipe line of an ACTIVE or FAVOURITE, non-deleted FG)`. The current active predicate (`:263-269`) admits every Others RM through `rm.is_others OR …`; for this list the OR does not apply. Only `sortBy=need_produce` changes path: it uses the FG_BOM need that the overlay shows (the batched FG_BOM sort before the slice that the scope already uses for regular RM), not the stored `rm_forecasts` order (`rm-forecast.read.shared.ts:375-395`, `:419-438`). Every other sort keeps the Others steps of flow.md (demand before `sortBy=code`, then the fallback with `rm.id`), with BOM-only demand while active. While active, every Others sort draws its row set from one filter set: the predicate above plus the scope filters of `rm-planning.scope.shared.ts` (visibility `:204-209`, excluded barcodes `:270`, search, category, status, SELECTED); the Others branches of `rm-forecast.read.shared.ts:375-381`, `:445-456` gain visibility and excluded barcodes, so only the order step differs between sorts. Inactive keeps the current Others branches.
- N5 (T11): `auth.service.ts` `me` (`:343-368`) reads `forecastSetting` id 1 and returns `features.rm_issuance_enabled = row?.fg_forecast_active === false`; parse with the T4 schema. `role.service.ts` update (`:198-217`): after the role row lock, `SELECT … FROM forecast_settings WHERE id = 1 FOR SHARE`; while off, `next` = submitted keys without `inventory:rm-issuance:*` plus `current.permissions` with that prefix. Lock order `RBAC_GRANT` → role row → settings row.
- N6 (T14): the flag lives on the current user state (`features` of the `/api/auth/me` answer), so login, logout, and act-as replace or clear it with the user (`auth.store.ts:72`, `:94`, `:102`; act-as reads `/me` with the target token, `use.act-as-session.ts:36-51`). Login and refresh payloads carry no flag: until `/api/auth/me` answers, the flag is `false`. Each `/api/auth/me` request gets a sequence number when it starts. An authoritative false (a 409 or a worker status `RM_ISSUANCE_DISABLED`) sets the flag false and records the latest started sequence number as the invalidation mark. An answer applies only when its number is greater than the last applied answer's number and greater than the invalidation mark. The session guard of `auth.shell.ts:87-96` drops an answer of a replaced session.
- N7 (T10): one SQL fragment builds the per-RM demand of the reference month from the same parts as N4 (inactive: RM Issuance + BOM; active: BOM only), aggregated to one row per `rm_id`; it is used by `LATEST_DEMAND_JOIN` (`rm-planning.scope.shared.ts:145-171`) and by the Others order (`rm-forecast.read.shared.ts:386-396`, `:440-472`). The scope predicate, filters, and SELECTED membership apply before the demand decision and before LIMIT/OFFSET (`rm-planning.scope.shared.ts:285-298`).

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | `claude:sonnet` (Main executor) | `bugfix/issuance-forecast-eligibility` | `packages/shared/src/forecast/rm/`, `packages/shared/src/auth/` | `apps/web/`, `apps/api/src/` |
| be | `claude:haiku` (from 2026-11-30 T7; was opencode deepseek) | `bugfix/issuance-forecast-eligibility-be` | `apps/api/src/modules/application/inventory/issuance/`, `apps/api/src/modules/application/forecast/rm/`, `apps/api/src/modules/application/rbac/role/role.service.ts`, `apps/api/src/modules/auth/auth.service.ts`, `apps/api/src/test/inventory/issuance/rm/`, `apps/api/src/test/inventory/issuance/fg/issuance.routes.test.ts`, `apps/api/src/test/forecast/rm/`, `apps/api/src/test/reports/forecast-reports.service.test.ts`, `apps/api/src/test/auth/`, `apps/api/src/test/rbac/role.service.test.ts`, `apps/api/src/test/rbac/role.route.test.ts`, `docs/reviews/2026-11-30-issuance-mode-be-security.md` | `apps/web/`, `packages/`, the plan |
| fe | `claude:sonnet` | `bugfix/issuance-forecast-eligibility-fe` | `apps/web/src/features/auth/`, `apps/web/src/features/me/act-as/use.act-as-session.ts`, `apps/web/src/features/inventory/issuance/`, `apps/web/src/features/inventory/rm/components/` (T28), `apps/web/src/features/forecast/rm/components/columns.tsx`, `apps/web/src/features/forecast/settings/`, `apps/web/src/features/rbac/role/`, `apps/web/src/components/layout/`, `apps/web/src/app/(application)/inventory/issuance/rm/`, `apps/web/src/test/auth/`, `apps/web/src/test/me/act-as/`, `apps/web/src/test/layout/`, `apps/web/src/test/inventory/issuance/`, `apps/web/src/test/inventory/rm/components/` (T28), `apps/web/src/test/reports/master-reports.test.tsx` (T28: two RM list cases pin the flag true, L174), `apps/web/src/test/forecast/rm/components/`, `apps/web/src/test/forecast/settings/`, `apps/web/src/test/rbac/`, `docs/reviews/2026-11-30-issuance-mode-fe-security.md` | `apps/api/`, `packages/`, the plan |
| docs | orchestrator (`claude:opus-5-5`) | branch, after the tracks merge | `docs/modules/forecast/`, `docs/prd/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json`, the plan and its ledger | `apps/*/src/`, `packages/` |
| qa | QA session (solo: the developer, agent reviewer `codex gpt-6-luna medium`) | branch, after the records commit | `docs/qa/2026-11-30-issuance-mode.md`, its review records in `docs/reviews/` | `apps/`, `packages/`, `docs/modules/`, the plan |

§6.3 files this plan touches and their one owner: `packages/shared/src/forecast/rm/`,
`packages/shared/src/auth/` (contract); `apps/web/src/components/layout/sidebar.config.ts` (fe);
`docs/prd/README.md` (docs). `permission-scopes.ts` stays unchanged (T19 filters in the editor).
Only the orchestrator writes the ledger; workers and QA report their rows to it (flow §7).

## Execution Context

- Execution mode: `1` (Full execution; user, start bundle 2026-11-30)
- Plan approved: user, 2026-11-30 (start bundle: module docs at ce45eafd5 + plan at ffdb4f860)
- Transport: `orca` (Orca chat session; run `run_81d641e1e535`)
- Orchestrator: `claude:claude-opus-5-5` (this session)
- Doc author: `claude:claude-opus-5-5` (the orchestrator)
- Doc reviewer: `codex:gpt-6.2-sol` effort `high`
- Main executor (contract; solo: may also run `be`): `claude:sonnet` (user, 2026-11-30)
- Parallel executors: `be = claude:sonnet` from the be fix sec-2 batch (user, 2026-11-30: "Gunakan sonnet saja supaya lebih cepat"); before that `be = claude:haiku` (user, 2026-11-30, mid-run: "Deeseek ganti claude: haiku saja"; was `opencode:9inf/deepseek-v4.1-flash-1017`, stopped during T7 on rate limits, no commit; partial test edits saved to `/tmp/issuance-mode/deepseek-T7-partial.patch` and reverted); `fe = claude:sonnet` (user, 2026-11-30)
- Code reviewer: `codex:gpt-6-luna` effort `medium`; fallback `antigravity:<gemini model>` (pick and probe in O3)
- CODE review run shape (user, 2026-11-30): codex gpt-6-luna medium on the `cli` reviewer row (`codex exec -s read-only`), the diff split into slices of at most 5 related files, slices run in parallel through a runner script (`xargs -P`, L088); one review file per slice and round
- Review cap: 5 (Full)
- Finish: push + draft PR to `main` + CI check
- GitHub tracking: `yes`
- Team mode: `solo` (`bun run team:whoami`, 2026-11-30)
- Positions: `SA=Mikael Aditya N; ARC=Mikael Aditya N; BE=Mikael Aditya N; FE=Mikael Aditya N; QA=Mikael Aditya N`
- QA report: `docs/qa/2026-11-30-issuance-mode.md` (black box AC1–AC40, white box BR1–BR13)
- Browser QA (FQ06): `yes` (user, start bundle 2026-11-30; Orca browser, split pane)
- Contract SHA: `093f0e29b`
- Fork SHA (track worktrees start here): `093f0e29b`
- Base commit: `b0c789a3a`
- Environment per track:
  - contract: feature worktree `/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/FIX-BUG-Issuance-Forecast-Settings`; no database (shared tests and type checks only)
  - be: worktree `/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/issmode-be`; dev DB `flamboyan_issmode_be`; test DB `flamboyan_issmode_be_test`; test Redis `localhost:6380` index 15 (`REDIS_PORT=6380`, `REDIS_DB=15` in `.env.test`; index empty, 2026-11-30); no API or Vite server
  - fe: worktree `/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/issmode-fe`; no database, no Redis (Vitest only)
  - be-auth (user, 2026-11-30: T11 in parallel): worktree `/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/issmode-be2`, branch `bugfix/issuance-forecast-eligibility-be-auth` from 093f0e29b; dev DB `flamboyan_issmode_be2`; test DB `flamboyan_issmode_be2_test`; test Redis `localhost:6380` index 14; merged into the be branch by the orchestrator
  - O7 baseline: the orchestrator reuses the be slot after the be track settles

## GitHub

- Milestone: #53
- Issues: contract #590, be #591, fe #592, docs #593, qa #594
- Branch cleanup: ask after merge (repo auto-delete is off; `branch-finish` asks `hapus branch?`)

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
| review-PLAN | r1 | codex:gpt-6.2-sol high | eaf025e32 | `.agents/prompt-review.md` PLAN (Orca `ctx_48500aaa2c5e`) | REVISE, 1 high / 13 medium | `docs/reviews/2026-11-30-issuance-mode-plan-r1.md` |
| review-PLAN | r2 | codex:gpt-6.2-sol high | e662f8266 | delta (Orca `ctx_9d05723def30`) | REVISE, 0 high / 6 medium | `docs/reviews/2026-11-30-issuance-mode-plan-r2.md` |
| review-PLAN | r3 | codex:gpt-6.2-sol high | e1649e5c0 | delta (Orca `ctx_bf6ae1d1171d`) | REVISE, 0 high / 6 medium | `docs/reviews/2026-11-30-issuance-mode-plan-r3.md` |
| review-PLAN | r4 | codex:gpt-6.2-sol high | 40ff7afe9 | delta (Orca `ctx_f8e14a11794c`) | REVISE, 0 high / 2 medium | `docs/reviews/2026-11-30-issuance-mode-plan-r4.md` |
| review-PLAN | r5 | codex:gpt-6.2-sol high | ffdb4f860 | delta, cap (Orca `ctx_153269fb6dfb`) | APPROVED, 0 high / 0 medium (P32 low → T10 spec) | `docs/reviews/2026-11-30-issuance-mode-plan-r5.md` |
| smoke | O3 | claude:sonnet (Claude Code 2.1.326, orca) | – | worker probe (`ctx_4bb73894de25`) | pass | commits 48c4bf32b, 741a9dff7; bun 1.4.5, pg_isready 0, redis 6380 PONG; file gone |
| smoke | O3 | opencode:9inf/deepseek-v4.1-flash-1017 (OpenCode 2.4.2, orca) | – | worker probe (`ctx_c8333e231b38`) | pass | commits a3723999d, b2bcea2b7; same checks; file gone |
| smoke | O3 | codex:gpt-6-luna (Codex 0.172.0, cli reviewer) | – | existing row `transports.md` §4 2026-11-25 | pass (reused: same CLI version) | `codex exec -s read-only`; slices of at most 5 files (memory: Orca codex reviews stall) |
| smoke | O3 | antigravity:gemini-4-neon-high (AGY 1.5.20, cli reviewer, fallback) | – | reviewer probe `--mode plan --sandbox` | pass | `write_file` auto-denied, no file, exit 0 |
| contract | T4 | claude:claude-sonnet-5-5 (orca `ctx_ba71de2bb07c`) | b0c789a3a → 093f0e29b | `bun test src/forecast/rm src/auth` (RED, then GREEN); `packages/shared gate`; `check:parity`; turbo typecheck api+web | 0 (RED 1 by design) | gate 2087 pass; orchestrator rerun: 57 pass, 0 fail; tests assert values |
| hand-off | T6 | claude:claude-opus-5-5 | 093f0e29b | contract SHA recorded | – | next BE (`issmode-be`), FE (`issmode-fe`) |
| launch | T7 | opencode:9inf/deepseek-v4.1-flash-1017 (orca `ctx_bb7efd509395`) | 093f0e29b → – | worker-start | stopped (user switched be to claude:haiku; rate-limit retries) | 4 test files edited, uncommitted; patch saved, worktree restored clean |
| smoke | O3 | claude:haiku (Claude Code 2.1.326, orca) | – | worker probe (`ctx_d5f4c2d10a6e`) | pass | commits 55e4da62d, 12c53e70a; bun 1.4.5, pg_isready 0, redis 6380 PONG; file gone |
| fe-build | T14 | claude:claude-sonnet-5-5 (orca `ctx_7401dc4ad133`) | 093f0e29b → c0c34f28c | `test:logic src/test/auth src/test/me/act-as` (RED 1, GREEN) | 0 | 181 tests; web gate 0 (4131); flag on `currentUserAtom.features`, request numbers + invalidation mark |
| fe-build | T15 | claude:claude-sonnet-5-5 (same launch) | c0c34f28c → 222b80e02 | `test:logic src/test/layout src/test/forecast/settings`; `test:ui src/test/forecast/settings/components` (RED 1, GREEN) | 0 | 371 + 227 tests; gate 0 (4149) |
| fe-build | T17 | claude:claude-sonnet-5-5 (same launch) | 222b80e02 → 19d17b836 | `test:ui src/test/inventory/issuance/fg/components` (RED 1, GREEN) | 0 | 35 tests; orchestrator rerun 35 pass; test asserts the exact call and the PENDING row absent |
| be-build | T7 | claude:claude-haiku-5-5 (orca `ctx_010e04b8b3b5`) | 093f0e29b → 6db0c794d | scoped 4 files (RED 20 fail, GREEN 92 pass); api gate; parity | 0 | orchestrator rerun 92 pass, 0 fail; held-lock races real (FOR UPDATE holders); code matches N1, N2 |
| fe-build | T16 | claude:claude-sonnet-5-5 (orca `ctx_c7cb35f281fc`) | 19d17b836 → 6f978229e | `test:logic …/rm` (RED 1, GREEN 38); `test:ui …/rm …/issuance-routes.test.tsx` (RED 1, GREEN 72); web gate; greps; parity | 0 | orchestrator rerun 72 pass; flow test asserts the info page text and the flag false after a 409 |
| be-build | T8 | claude:claude-haiku-5-5 (orca `ctx_c06089600b77`) | 6db0c794d → e9cb55d03 | `test …/rm/import/` (RED 15 fail of 35, GREEN 35); issuance regression 329 pass; api gate; parity | 0 | orchestrator rerun `src/test/inventory/issuance/rm/` 104 pass; real BullMQ queue test (AC36 attempts 1, lock released); lesson candidate: module mock leaks across test files |
| fe-build | T18 | claude:claude-sonnet-5-5 (orca `ctx_c1ba20780a53`) | 6f978229e → ac2799639 | `test:ui src/test/forecast/rm/components` (RED 3, GREEN 201); gate | 0 | tooltip RM Issuance 300 / BOM 700; total only without parts |
| fe-build | T19 | claude:claude-sonnet-5-5 (same launch) | ac2799639 → 7b17efa53 | `test:logic src/test/rbac` (RED 12, GREEN 213); `test:ui …/permissions-dialog.test.tsx` (RED 7, GREEN 37); gate; parity | 0 | RM keys pinned while hidden; copy start state; AC30 both orders one request |
| self-review FE | T20 | claude:claude-sonnet-5-5 (same launch) | 7b17efa53 → 685c17362 | `frontend-security-review`; `test:ui` full (3121); `check:security` | 0 | `docs/reviews/2026-11-30-issuance-mode-fe-security.md` Status PASS, no finding; pre-existing O1 (token suffix in a query key), O2 (`title` attr columns.tsx:188) noted |
| security-gate | fe | claude:claude-opus-5-5 | 685c17362 | disposition of the fe evidence | closed | no finding; no continuation needed (track checks ran in T20) |
| be-build | T11 | claude:claude-haiku-5-5 (orca `ctx_021d4b8c2246`, worktree issmode-be2) | 093f0e29b → e987a5101 | scoped 4 files (RED 10 fail, GREEN 101); rbac+auth 293 pass; api gate; parity | 0 | orchestrator rerun 4 files pass; code matches N5 (FOR SHARE after the role lock); no held-lock race test role vs settings (to the CODE review) |
| be-build | T9 | claude:claude-haiku-5-5 (orca `ctx_152dda1d5894`) | e9cb55d03 → 10045174b | scoped 5 files (RED 20 fail, GREEN 185); forecast/rm 706 pass; api gate; parity | 0 | code matches N4 (one resolver, overlay for every RM while active, 404 for an excluded Others detail); existing route expectations moved to BR8 values |
| merge | T11 → be | claude:claude-opus-5-5 | 10045174b + e987a5101 → 07191569a | `git merge --no-ff bugfix/issuance-forecast-eligibility-be-auth` | 0 | no conflict |
| review-CODE fe | r1 | codex:gpt-6-luna medium (cli, 12 parallel slices) | 685c17362 | `codex exec -s read-only` per slice | REVISE, 1 high / 4 medium (2 rejected with evidence) | `docs/reviews/2026-11-30-issuance-mode-code-fe-r1.md` |
| verify | be merged | claude:claude-opus-5-5 | 07191569a | `bun run --cwd apps/api test` forecast/rm, auth, rbac, inventory/issuance, reports (worktree issmode-be2, slot 6380/14) | 0 | 1339 pass, 0 fail, 88 files |
| fix-launch | fe r1 | claude:claude-sonnet-5-5 (orca `ctx_3cfa68a1b6e8`) | 685c17362 → – | fix dispatch FE-RBACSR-1, FE-RMHOOK-1, FE-AUTHCO-1, FE-RMTEST-1 | – | `/tmp/issuance-mode/spec-fe-fix1.md` |
| fix | fe r1 | claude:claude-sonnet-5-5 (orca `ctx_3cfa68a1b6e8`) | 685c17362 → f5b9a3885 | N6 tests (RED 4, GREEN 58); rbac 213; web gate (4179); test:ui 218; greps; parity | 0 | FE-RBACSR-1 reducer with render-time adjust (no effect), FE-RMHOOK-1 status handled in the queryFn, FE-AUTHCO-1 session-bound authoritative false, FE-RMTEST-1 new UI test |
| fe-launch | T28 | claude:claude-sonnet-5-5 (orca `ctx_029e1eabd493`) | f5b9a3885 → – | BR14 RM master Others controls | – | `/tmp/issuance-mode/spec-fe-T28.md` |
| fe-build | T28 | claude:claude-sonnet-5-5 (orca `ctx_029e1eabd493`) | f5b9a3885 → 516db3d87 | `test:ui src/test/inventory/rm/components` (RED 3, GREEN 32); `master-reports.test.tsx` partial mock; web gate; full test:ui 3130; greps; parity | 0 | AC41, AC42 |
| review-CODE fe | r2 | codex:gpt-6-luna medium (cli, 4 parallel slices) | 516db3d87 | delta 685c17362..516db3d87 | REVISE, 0 high / 2 medium | `docs/reviews/2026-11-30-issuance-mode-code-fe-r2.md` |
| fix | fe r2 | claude:claude-sonnet-5-5 (orca `ctx_59489d6d83f3`) | 516db3d87 → ae061a599 | new cached-status test (RED 1, GREEN); test:logic issuance 77; web gate (4180); test:ui issuance 137; greps; parity | 0 | FE2-DAUTH-1 staleTime 0 + refetchOnMount always; FE2-DHOOKT-1 tests rewritten (passed before: store already drops old tickets) |
| review-CODE fe | r3 | codex:gpt-6-luna medium (cli, 1 slice) | ae061a599 | delta 516db3d87..ae061a599 | APPROVED, 0 open | `docs/reviews/2026-11-30-issuance-mode-code-fe-r3.md` |
| merge | fe → branch | claude:claude-opus-5-5 | ae061a599 → f85f0bf2d | `git merge --no-ff bugfix/issuance-forecast-eligibility-fe` | 0 | no conflict; fe track settled (security PASS, CODE r3 APPROVED) |
| be-build | T10 | claude:claude-haiku-5-5 (orca `ctx_86de3eb13323`) | 07191569a → be19ea695 | 6 files (RED 9 fail, GREEN 74); forecast + reports 1843 pass; api gate; parity | 0 | orchestrator rerun 7 files 183 pass; open for CODE review: Others search now unescaped LIKE (scope search), fallback field choice, two T9 route tests pinned inactive |
| be-launch | T12 | claude:claude-haiku-5-5 (orca `ctx_a2d1920a4e9a`) | be19ea695 → – | backend-security-review evidence | – | `/tmp/issuance-mode/spec-be-T12.md` |
| review-CODE be | r1 (launched) | codex:gpt-6-luna medium (cli, 12 parallel slices) | be19ea695 | `codex exec -s read-only` per slice | – | run in parallel with T12 (T12 writes evidence only, no code change); findings from both go in one fix batch |
| review-CODE be | r1 | codex:gpt-6-luna medium (cli, 12 parallel slices) | be19ea695 | `codex exec -s read-only` per slice | REVISE, 0 high / 5 medium + 1 low (BE-AUTHRO-1 partly rejected) | `docs/reviews/2026-11-30-issuance-mode-code-be-r1.md` |
| fix-launch | be r1 | claude:claude-haiku-5-5 (orca `ctx_2b66f8ab6bd7`, worktree issmode-be2, branch `-be-fix` from be19ea695, slot 6380/14) | be19ea695 → – | fix dispatch while T12 still runs in issmode-be (no shared file) | – | `/tmp/issuance-mode/spec-be-fix1.md` |
| self-review BE | T12 | claude:claude-haiku-5-5 (orca `ctx_a2d1920a4e9a`) | be19ea695 → 19b5d5437 | `backend-security-review`; affected tests 1158 pass; typecheck; `check:security` PASS | 0 | evidence Status PASS: 0 high, 0 medium, 5 low, 1 info |
| security-gate | be | claude:claude-opus-5-5 | 19b5d5437 | disposition | – | accept and fix BE-SEC-01, -03, -04, -05 on this branch (user rule: fix lows before ready); BE-SEC-02 accepted risk by design (AB2, AC37: a settings save waits for a running import); BE-SEC-06 info, no action (save stays Serializable; the new lock transaction is Read Committed with FOR SHARE) |
| fix | be r1 | claude:claude-haiku-5-5 (orca `ctx_2b66f8ab6bd7`, issmode-be2) | be19ea695 → defd18482 | 5 groups; 1351 pass; api gate; parity | 0 | G09 unions `RmUsageSource`, `RmDemandSource`; settings snapshot/restore in tests; role race test (no RED observed → mutation check in the next launch) |
| fix-launch | be sec | claude:claude-haiku-5-5 (orca `ctx_136ad0bccdb3`, issmode-be2) | defd18482 → – | BE-SEC-01, -03, -04, -05 + role.route.test.ts restore + race mutation check | – | `/tmp/issuance-mode/spec-be-secfix.md` |
| fix | be sec | claude:claude-haiku-5-5 (orca `ctx_136ad0bccdb3`, issmode-be2) | defd18482 → 14f3d14c7 | 5 commits; 1371 pass; api gate; parity; race mutation check RED (FOR SHARE removed → timeout) then restored | 0 | BE-SEC-01 escape, -03 RM row lock, -04 `assertRmWritable` (forecast + planning writes), -05 run enqueue log; role.route.test.ts restore |
| fix-launch | be sec-2 | claude:claude-haiku-5-5 (orca `ctx_ec67c13d3b83`, issmode-be2) | 14f3d14c7 → – | BE-SEC-04 remaining writes (reset, work order) + `escapeLike` to `src/lib/` (5 copies) | – | `/tmp/issuance-mode/spec-be-fix3.md` |
| fix-launch | be sec-2 | claude:claude-haiku-5-5 (`ctx_ec67c13d3b83`) | 14f3d14c7 → – | stopped by user switch to sonnet | – | no change, no commit |
| fix-launch | be sec-2 | claude:claude-sonnet-5-5 (issmode-be2) | 14f3d14c7 → – | same spec | – | `/tmp/issuance-mode/spec-be-fix3.md` |
| fix | be sec-2 | claude:claude-sonnet-5-5 (orca `ctx_c7768a245abb`, issmode-be2) | 14f3d14c7 → 4285cec00 | 17 new tests (RED 9, GREEN 17); 1858 pass; api gate; parity | 0 | BE-SEC-04 on reset and work order writes; `escapeLike` in `src/lib/sql-like.ts` (5 copies removed) |
| merge | be-fix → be | claude:claude-opus-5-5 | 19b5d5437 + 4285cec00 → 2db084556 | `git merge --no-ff bugfix/issuance-forecast-eligibility-be-fix` | 0 | no conflict |
| review-CODE be | r2 | codex:gpt-6-luna medium (cli, 8 parallel slices) | 2db084556 | delta be19ea695..2db084556 | REVISE, 0 high / 1 medium (BE2-DGUARD-1) | `docs/reviews/2026-11-30-issuance-mode-code-be-r2.md` |
| fix-launch | be r2 | claude:claude-sonnet-5-5 (orca `ctx_6a30fbe8fc5e`, issmode-be) | 2db084556 → – | guard inside the write transaction with FOR SHARE | – | `/tmp/issuance-mode/spec-be-fix4.md` |
| fix | be r2 | claude:claude-sonnet-5-5 (orca `ctx_6a30fbe8fc5e`) | 2db084556 → 7975e848b | race test (mutation RED 10 fail, GREEN 10); 1273 pass; api gate; parity | 0 | guard FOR SHARE inside every write transaction |
| review-CODE be | r3 | codex:gpt-6-luna medium (cli, 2 slices) | 7975e848b | delta 2db084556..7975e848b | APPROVED, 0 open | `docs/reviews/2026-11-30-issuance-mode-code-be-r3.md` |
| merge | be → branch | claude:claude-opus-5-5 | 7975e848b → 56dc611ad | `git merge --no-ff bugfix/issuance-forecast-eligibility-be` | 0 | no conflict; be settled (security PASS + fixes, CODE r3 APPROVED) |
| docs | T22 | claude:claude-opus-5-5 | 56dc611ad → records commit | module docs `implemented`, PRD row `qa` / `Next: QA`, Postman (auth/me, role permissions, 4 RM Issuance reports); `postman:validate` | 0 | links unchanged; `git diff --check` clean |
| verify-baseline | O7 | claude:claude-opus-5-5 | 56dc611ad | check:bun; prisma generate; api build; shared gate; api gate; parity --strict; web gate; web test:ui; web build; api test (parallel); fetch; check:security | 0 (all 12) | api 8574 pass / 0 fail; web ui 3130 pass; security-quality PASS (147 files, 2 scopes); logs `/tmp/issuance-mode/baseline/` |
| review-CODE branch | r1 | codex:gpt-6-luna medium (cli, 4 seam slices) | 0e8714260 | whole branch 248b98294..0e8714260 | APPROVED after disposition (BR-RBAC-1 rejected with evidence, accepted risk) | `docs/reviews/2026-11-30-issuance-mode-code-branch-r1.md` |
| qa-launch | T24 | claude:claude-sonnet-5-5 (orca `ctx_aef03f59ede4`, worktree issmode-qa at 0e8714260; app :3000/:3001 on `flamboyan_issmode_qa`, Redis 6380/13) | 0e8714260 | live browser QA in the visible Orca tab (user confirmed visible) | – | `/tmp/issuance-mode/spec-qa.md` |
| qa | T24 | claude:claude-sonnet-5-5 (orca `ctx_aef03f59ede4`) | 0e8714260 | live browser QA BB1–BB11 | PASS 11/11, 0 defect; 4 low findings (Q1–Q4) | `/tmp/issuance-mode/qa/results.md`; screenshots checked by the orchestrator |
| fix | QA Q1–Q4 | claude:claude-sonnet-5-5 (orca `ctx_3d4d9df18359`) | 45fa68e7c → 63f875687 | web gate (4180); test:ui inventory 369; greps; parity | 0 | label, placeholder, toolbar and channel-label wrap (RM and FG) |
| merge | fe QA fix → branch | claude:claude-opus-5-5 | 63f875687 → 68d0897bb | `git merge --no-ff` | 0 | – |
| review-CODE branch | r2 | codex:gpt-6-luna medium (cli, 3 slices) | 63f875687 | QA fix delta | APPROVED, 0 open | `docs/reviews/2026-11-30-issuance-mode-code-branch-r2.md` |
| qa | BB28–BB29 | claude:claude-opus-5-5 | 63f875687 | orca browser re-check at 570 px | PASS | screenshots BB28, BB29 |
| verify-final | fe | claude:claude-opus-5-5 | 68d0897bb | check:bun; web gate; web test:ui; web build; greps; parity --strict; fetch; check:security | 0 (all 8) | logic 4180; security-quality PASS (153 files, 2 scopes); backend unchanged since the O7 baseline (reused) |
| review-QA final | r1 | codex:gpt-6-luna medium (cli) | 22bfaffd6 | `docs/qa` checklist | REVISE, 0 high / 1 medium (QF1 accepted → BB30 PASS; QF2 accepted; QF3, QF4 rejected with evidence) | `docs/reviews/2026-11-30-issuance-mode-qa-final-r1.md` |
| review-QA final | r2 | codex:gpt-6-luna medium (cli) | 686e18221 | delta | APPROVED, 0 open | `docs/reviews/2026-11-30-issuance-mode-qa-final-r2.md` |
| self-review QA | T26 | claude:claude-opus-5-5 | b1cb24177 | `docs/qa/README.md` checklist | pass | every AC1–AC42 has a BB row or a cited test; every BR1–BR14 a WB row; findings Q1–Q4 fixed |
| sign-off | T27 | user (Mikael Aditya N) | b1cb24177 | black box sign-off (solo) | ya | 2026-11-30 |
| lessons | close-out | claude:claude-opus-5-5 | – | `lessons.ts check` | ok | L356–L362 (mode gate FOR SHARE, hidden RBAC scope, queued route status, reviewer no git, existing rule polarity, singleton restore, mock.module leak); no lesson for executor speed (user roster choice) |
| finish | PR | claude:claude-opus-5-5 | e412c5e51 | `git push -u origin bugfix/issuance-forecast-eligibility`; `gh.ts pr create --draft` | 0 | draft PR #609 to `main`; `pr checks`: no check runs (draft, CI pending); readiness Ready for PR |
| be-build | T29 | claude:claude-sonnet-5-5 (orca `ctx_deff2cd2d407`) | 154874a87 → 8588d3a28 | shared test (RED 2, GREEN); api tests (RED 7, GREEN); shared gate 2089; api gate; forecast/rm + reports + candidates 961 pass; turbo typecheck api+web; parity | 0 | `is_others` on the response; run selects `is_others = false`; two AC35 expectations replaced by AC43 (BR15) |
| merge | be → branch | claude:claude-opus-5-5 | 8588d3a28 → 5f48eab6b | `git merge --no-ff` | 0 | – |
| fe-launch | T30 | claude:claude-sonnet-5-5 (orca, issmode-fe) | 5f48eab6b → – | AC44 | – | `/tmp/issuance-mode/spec-fe-T30.md` |
| fe-build | T30 | claude:claude-sonnet-5-5 (orca `ctx_71e92691f928`) | 5f48eab6b → a4f284bb6 | columns test (RED 1, GREEN 205); web gate (4180); greps; parity | 0 | AC44 |
| merge | fe → branch | claude:claude-opus-5-5 | a4f284bb6 → 57de4f4b4 | `git merge --no-ff` | 0 | – |
| review-CODE branch | r3 | codex:gpt-6-luna medium (cli, 3 slices) | 57de4f4b4 | BR15 delta | APPROVED after disposition (BR3-CONTRA-1 rejected with evidence) | `docs/reviews/2026-11-30-issuance-mode-code-branch-r3.md` |
| verify-final | branch | claude:claude-opus-5-5 | a16a765a2 | full baseline script (12 steps) | 0 (all) | api 8580 pass / 0 fail; shared gate; web gate, ui, build; parity --strict; security-quality PASS (164 files, 2 scopes); logs `/tmp/issuance-mode/final2/` |
