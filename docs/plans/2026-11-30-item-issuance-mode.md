# Plan: item issuance mode — RM item issuance follows FG Forecast

Date: 2026-11-30 · Branch: `feature/item-issuance-mode` (flow §2.0, from `origin/staging` eda7ae8f0; PR → `staging`) · Tier: Full
Modules: [item/issuance-mode](../modules/item/issuance-mode/README.md) (also touches item issuance, the item RM list and form, rbac role, auth, inventory RM Issuance web)

## Change brief

- RM item issuance stops reading `is_others`: every live RM item lists and accepts input while FG
  Forecast is inactive (README BR1, BR2; flow.md → Eligibility).
- While FG Forecast is active, RM item issuance save, lock, unlock, import preview, and execute
  answer 409 `RM_ISSUANCE_DISABLED`; an RM import job fails without retry; reads stay (BR3). The
  gate reads the settings row `FOR SHARE` inside each write transaction (L356). An RM import job
  runs every batch in one transaction (design D1); FG jobs keep one transaction per batch.
- The import status gains optional nullable `failed_code` (api.md → Contract changes; D4).
- Web: the #609 mode pieces move to `features/auth/` (D3); the item RM issuance menu hides and its
  pages show the info page while active (BR4); the RM item form and list hide Others (BR5, web
  only); the role editor hides `item:rm-issuance:*` and the server keeps the stored keys (BR6).
- No Prisma change (inspected `ItemIssuance`, `Item`, `ForecastSetting`, `Role`: no column needed).
- Non-goals: FG item issuance, RM Issuance (Inventory) behavior, forecasts, item stock,
  `is_others` data, API gate on Others (user Q2).

## Per position

Solo mode: one developer holds every position. Hand-off order: ARC (contract) → BE / FE →
ARC (records) → QA.

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Mikael Aditya N | T1–T3 | Ready stop passed (2026-11-30); README and ui.md written | ARC |
| ARC | Mikael Aditya N | T4–T6, T18–T19 | Start bundle approved, `self-review ARC` row, contract SHA with `packages/shared gate` and both app type checks green. Records: module docs `implemented`, PRD row | BE, FE; after T18: QA |
| BE | Mikael Aditya N | T7–T12 | `be` tasks in the ledger, affected tests and API type check green, security evidence; then (gates) CODE track review `APPROVED` and merge | ARC (records) |
| FE | Mikael Aditya N | T13–T17, T22–T23 | `fe` tasks in the ledger, affected tests and web type check green, security evidence; then (gates) CODE track review `APPROVED` and merge | ARC (records) |
| QA | Mikael Aditya N | T24–T27 | CODE branch review `APPROVED`, QA report PASS, no open high or medium finding, sign-off | User (end stop) |

The full gate (`backend-verify`, `frontend-verify`) runs once on the final commit in
`branch-finish` §2. Per track, after its self-review row, the orchestrator runs the gates (flow §7,
not tasks): security checkpoint → CODE track review loop → `git merge --no-ff`.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/item/issuance-mode/README.md`, `ui.md` | `feature-discovery`, `module-documentation` | – | Ready stop recorded 2026-11-30 (commit 1bdaa1a71) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`: every BR has an AC, every rejecting BR a negative AC, every ui.md element a source | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Design commit 3dbb48f8c; next ARC | T2 |
| T4 | contract | ARC | shared contract | `packages/shared/src/item/issuance/import/import.schema.ts`, `import.schema.test.ts` | `backend-endpoint`, `backend-testing` | H01, H06, H07 | Contract lock, one commit (L111). Test first: `failed_code` accepts `RM_ISSUANCE_DISABLED` and `null`, a status without the field parses with `failed_code` `null`, any other string fails. `cd packages/shared && bun test src/item/issuance/import` (fails first); `bun run --cwd packages/shared gate`; `bun run check:parity`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` (L247). No Prisma change (inspected models in the brief) | T5 |
| T5 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: plan checklist, every AC and BR maps to a Verification | T3 |
| T6 | contract | ARC | hand-off | – | none (hand-off) | – | Contract SHA recorded; next BE and FE. ARC stops until T12 and T23 | T4, T5 |
| T7 | be | BE | service | `apps/api/src/modules/application/item/issuance/issuance.service.ts`, `issuance-report.shared.ts`, `import/import.service.ts`, `import/bulk/bulk.upsert.ts`, `apps/api/src/test/item/issuance/` | `backend-endpoint`, `backend-database`, `backend-testing`, `import-pipeline` | A04, D05, D09, D14 | BR1, BR2 (see N1). Tests first, then green: AC1 picker, AC2 list, AC3 Trash, AC4 save, AC5 preview + worker write, AC6 `PERIOD_NOT_CLOSED`; the old Others-off rejection tests now expect success; template lists an Others-off RM item. `bun test` on `apps/api/src/test/item/issuance/` with `.env.test` (fails first); `bun run --cwd apps/api typecheck` (L319) | T6 |
| T8 | be | BE | endpoint | `apps/api/src/modules/application/item/issuance/internal/rm-issuance-mode.shared.ts` (new), `issuance.service.ts`, `import/import.service.ts`, `apps/api/src/test/item/issuance/` | `backend-endpoint`, `backend-database`, `backend-testing`, `import-pipeline` | D12, D14, E01, S01, T07 | BR3 for save, lock, unlock, preview, execute (see N2). Tests first: AC7 (each write 409, no row), AC8 (reads 200 while active), AC10 (FG save while active), AB1, AB2 held-lock races, one case per write path: save, lock, and unlock (a settings `UPDATE` waits while the write transaction holds the gate; a write that starts after the switch commits answers 409 and changes no row); every file that writes `forecast_settings` restores it (L361); no `mock.module` (L362). `bun test` on the item issuance tests (fails first); `bun run --cwd apps/api typecheck` | T7 |
| T9 | be | BE | jobs | `import/queue/issuance-import.worker.ts`, `import/bulk/bulk.upsert.ts`, `import/import.schema.ts` (stored status), `import/import.service.ts` (status read), `apps/api/src/test/item/issuance/import/` | `backend-jobs`, `backend-testing`, `import-pipeline` | J01, J02, J03, D14, E04 | BR3 worker (see N3). Tests first: AC9 (queued while inactive, active before run → one attempt, `failed_code` `RM_ISSUANCE_DISABLED`, the `failed_reason` of api.md, no row); an RM job whose second batch fails writes no row of the first batch (all or nothing); an FG job keeps per-batch commits; the status of a non-mode failure has `failed_code` `null`; a held-lock race: a settings save during an RM job waits for the commit. Measure: one RM job of 50,000 entries (`ITEM_ISSUANCE_IMPORT_MAX_ENTRIES`) on the track test database, time recorded in the report; at most 300 s, else `Outcome: checkpoint` (design stop). `bun test` on `apps/api/src/test/item/issuance/import/` (fails first); `bun run --cwd apps/api typecheck` | T8 |
| T10 | be | BE | auth | `apps/api/src/modules/application/rbac/role/role.service.ts`, `apps/api/src/test/rbac/role.service.test.ts` | `backend-auth`, `backend-testing` | S01, D12, T07 | BR6 server (see N4). Tests first: AC17, AB3; the existing `inventory:rm-issuance:*` keep test still passes; inactive mode keeps the full-set replace. `bun test apps/api/src/test/rbac/role.service.test.ts apps/api/src/test/rbac/role.route.test.ts` (fails first); `bun run --cwd apps/api typecheck` | T6 |
| T11 | be | BE | self-review | – | `backend-security-review` | – | Affected tests and `bun run --cwd apps/api typecheck` green; `bun run --cwd apps/api check:conventions`; security evidence file `docs/reviews/2026-11-30-item-issuance-mode-be-security.md`; ledger row `self-review BE` | T9, T10 |
| T12 | be | BE | hand-off | – | none (hand-off) | – | Track branch `feature/item-issuance-mode-be` settled; gates; merged; next ARC (records) | T11 |
| T13 | fe | FE | refactor | `apps/web/src/features/auth/rm-issuance-mode.ts` (new), `apps/web/src/features/auth/use.rm-issuance-disabled.ts` (new), `apps/web/src/features/auth/components/rm-issuance-disabled.tsx` (new), the callers in `apps/web/src/features/inventory/issuance/rm/` (`issuance-mode.ts` and `components/rm-issuance-disabled.tsx` removed, `use.issuance.ts`, `components/index.tsx`, `components/rekap.tsx`, `components/form/bulk-save-dialog.tsx`, `components/form/lock-dialog.tsx`, `import/use.import.ts`, `import/components/index.tsx`, `import/components/progress-panel.tsx`), the tests in `apps/web/src/test/inventory/issuance/` that import them, `apps/web/src/test/auth/` | `frontend-dev-flow`, `frontend-testing` | FA03, FS1, F-arch | D3, no behavior change (see N5). The moved tests keep their cases: `bun run --cwd apps/web test:logic src/test/inventory/issuance src/test/auth`; `bun run --cwd apps/web test:ui src/test/inventory/issuance`; `bun run --cwd apps/web typecheck`; no import of the removed paths remains (rg on `features/inventory/issuance/rm/issuance-mode` and `rm-issuance-disabled` under `apps/web/src`) | T6 |
| T14 | fe | FE | api-client | `apps/web/src/features/item/issuance/use.issuance.ts`, `import/use.import.ts`, `apps/web/src/test/item/issuance/use.issuance.test.tsx`, `apps/web/src/test/item/issuance/import/use.import.test.tsx` | `frontend-api-client`, `frontend-testing`, `import-pipeline` | FQ03, FT02, FA03 | BR3 web (see N6). Tests first: an RM save, lock, preview, or execute that answers 409 `RM_ISSUANCE_DISABLED` shows the toast and sets the flag false; an RM status with `failed_code` sets the flag false; an FG 409 of another code does not touch the flag. `bun run --cwd apps/web test:logic src/test/item/issuance` (fails first); `bun run --cwd apps/web typecheck` | T13 |
| T15 | fe | FE | ui | `apps/web/src/features/item/issuance/components/issuance-list-page.tsx`, `issuance-rekap-page.tsx`, `import/components/issuance-import-page.tsx`, `import/components/import-progress-section.tsx`, `apps/web/src/components/layout/sidebar.config.ts`, `apps/web/src/test/item/issuance/ui/`, `apps/web/src/test/item/ui/sidebar.item-menu.test.tsx` | `frontend-design`, `frontend-ui`, `frontend-auth`, `frontend-testing`, `import-pipeline` | DS-M01, FA05, FT03 | BR4 (see N7). Tests first: AC11 (no "Raw Material" item, "Finish Goods" stays), AC12 (three RM URLs show the info text, no table, no button; list, rekap, and status queries do not run); the FG pages unchanged while the flag is false; an import in progress keeps its progress panel. `bun run --cwd apps/web test:ui src/test/item` (fails first); `bun run --cwd apps/web typecheck`; visual: `/item/issuance/rm` in both modes | T14 |
| T16 | fe | FE | ui | `apps/web/src/features/item/rm/components/rm-item-form-sheet.tsx`, `apps/web/src/features/item/components/item-list-screen.tsx`, `apps/web/src/test/item/ui/rm-item-form.test.tsx`, `apps/web/src/test/item/ui/item-list.rm.test.tsx`, `apps/web/src/test/item/ui/item-list.fg.test.tsx` | `frontend-forms`, `frontend-ui`, `frontend-testing` | FF01, FS01 | BR5 (see N8). Tests first: AC13 (no checkbox; the save body carries `is_others: true` of `OTH-TAPE`), AC14 (RM menu without "Ubah Others"; FG menu keeps it), AC15 (checkbox while true); create while false sends `false`. `bun run --cwd apps/web test:ui src/test/item/ui` (fails first); `bun run --cwd apps/web typecheck`; visual: `/item/rm` form and selection menu in both modes | T13 |
| T17 | fe | FE | auth | `apps/web/src/features/rbac/role/permission-selection.ts`, `apps/web/src/test/rbac/permission-selection.test.ts`, `apps/web/src/test/rbac/permissions-dialog.test.tsx`, `apps/web/src/test/rbac/use.permission-editor.test.tsx`, `apps/web/src/test/rbac/copy-role.test.ts` | `frontend-auth`, `frontend-testing` | FA05, S01 | BR6 web (see N4). Tests first: AC16 (the `item:rm-issuance:*` scope hidden while false, shown as granted after the flag turns true); the payload keeps the loaded `item:rm-issuance:*` keys; a copy drops the source keys of both prefixes. `bun run --cwd apps/web test:logic src/test/rbac`; `bun run --cwd apps/web test:ui src/test/rbac` (fails first); `bun run --cwd apps/web typecheck` | T13 |
| T22 | fe | FE | self-review | – | `frontend-security-review` | – | Affected tests and `bun run --cwd apps/web typecheck` green; `bun run --cwd apps/web check:conventions`; each ui.md `Elements` row and permission matrix line checked against the component (L230); `bun run check:parity`; security evidence file `docs/reviews/2026-11-30-item-issuance-mode-fe-security.md`; ledger row `self-review FE` | T15, T16, T17 |
| T23 | fe | FE | hand-off | – | none (hand-off) | – | Track branch `feature/item-issuance-mode-fe` settled; gates; merged; next ARC (records) | T22 |
| T18 | docs | ARC | docs | `docs/modules/item/issuance-mode/`, `docs/modules/item/issuance/` (README AC3, api.md `ITEM_NOT_ELIGIBLE` and import status, flow.md worker step 3), `docs/modules/forecast/issuance-mode/ui.md` and `flow.md` (moved web paths), `docs/prd/README.md` | `module-documentation` | – | Status `implemented`; PRD row `qa`, `Next: QA`; Postman: no route change, no edit (record in the ledger); links resolve; `git diff --check` clean; committed before the CODE branch review | T12, T23 |
| T19 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit; next QA | T18 |
| T24 | qa | QA | black box | `docs/qa/2026-11-30-item-issuance-mode.md` → Black box | `frontend-testing`, `backend-testing` | – | One BB case per AC1–AC17 with negative, boundary, and permission cases; every row PASS. Screen ACs run in the Orca browser (split right, `--focus`) on a local stack | T19 |
| T25 | qa | QA | white box | `docs/qa/2026-11-30-item-issuance-mode.md` → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | One WB row per BR1–BR6 with `path:line` and its test; both security evidence files PASS; CODE branch review `APPROVED` | T19 |
| T26 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`: every AC a BB case, every BR a WB row, every finding a status; QA final review round `APPROVED` | T24, T25 |
| T27 | qa | QA | hand-off | `docs/qa/2026-11-30-item-issuance-mode.md` → Sign-off | none (hand-off) | – | `PENDING (user black box sign-off)` in solo mode; `branch-finish`; end stop | T26 |

T4 is the contract lock. No Prisma change, so T4 has no migration (flow §6.2 step 1).
T10 (rbac role service) and T17 (rbac role web) stay in the `be` and `fe` tracks: each is one
small task in a module the tracks touch only there, so a separate `be-rbac` track adds a worktree
without a second owner (Ownership lists the paths).

Notes:
- N1 (T7): today `eligibleClause` adds `AND it.is_others = TRUE` for RM (`issuance.service.ts:49-50`),
  used at `:145`, `:224`, and in `issuance-report.shared.ts:203`, `:289`. The picker adds
  `is_others: true` (`:331`); entry and save call `assertEligible` (`:281-283`, `:327`, `:368`);
  preview filters at `import/import.service.ts:176` with the error text `:192`; the template at `:312`;
  the worker at `bulk.upsert.ts:53`, `:74`. Change: drop each RM `is_others` condition; remove
  `assertEligible`, `itemNotEligible`, and `is_others` from the `CheckedItem` selects and the
  `FOR SHARE` item reads (the lock stays). The item rows stay locked `FOR SHARE` (D14).
- N2 (T8): copy `inventory/issuance/internal/rm-issuance-mode.shared.ts` into
  `item/issuance/internal/rm-issuance-mode.shared.ts` (A02, A08). For `type === "RM"` only: save
  runs the plain pre-check before `assertIssuancePeriodClosed` and `assertRmIssuanceEnabled(tx)` as
  the first statement of its transaction; lock and unlock run the pre-check first and wrap
  `updateMany` in a transaction whose first statement is the gate; preview and execute run the
  pre-check first. FG paths unchanged. Lock order: settings, items, item_issuances.
- N3 (T9): today every batch is its own transaction and a failed batch continues
  (`issuance-import.worker.ts:72-96`); the `failed` handler acts only after the last attempt
  (`:122`). Change for RM jobs: plain pre-check; one `prisma.$transaction` (`maxWait` 10,000,
  `timeout` 600,000; flow.md → RM import worker) whose first
  statement is the gate and that runs `applyIssuanceImportBatch` for every batch in order; a batch
  error rethrows (rollback); counts go to the status after the commit, `processed` during the run.
  A `ConflictError` `RM_ISSUANCE_DISABLED` → `UnrecoverableError`; the `failed` handler treats it
  as final at the first attempt and writes `failed_code` and the mode `failed_reason`; every other
  final failure writes `failed_code: null`. FG jobs keep the current loop.
- N4 (T10, T17): today the prefix is one string, server `role.service.ts:188-192`, web
  `permission-selection.ts:25-28`. Change: a list of the two prefixes `inventory:rm-issuance:` and
  `item:rm-issuance:`, same behavior per prefix. The web scope filter in
  `permissions-dialog.tsx:48` already hides a scope whose keys all match.
- N5 (T13): move `isRmIssuanceDisabledError`, `RM_ISSUANCE_DISABLED_CODE`, the two texts, the hook
  `useRmIssuanceDisabled` (`features/inventory/issuance/rm/use.issuance.ts:50-77`), and
  `RMIssuanceDisabled` (`components/rm-issuance-disabled.tsx`, with a `title` prop; the inventory
  callers pass "Pengeluaran RM") into `features/auth/`. Update every caller listed in T13. No
  re-export shim stays in the old path.
- N6 (T14): wire `useRmIssuanceDisabled` into the RM branch of `useFormItemIssuance` and
  `useActionItemIssuance` (`use.issuance.ts:80-120`) and of `useActionItemIssuanceImport` and the
  status query (`import/use.import.ts:27-80`), as `features/inventory/issuance/rm/use.issuance.ts:80-120`
  and `import/use.import.ts:20-70` do. FG hooks unchanged.
- N7 (T15): `IssuanceListPage`, `IssuanceRekapPage`, and `IssuanceImportPage` render the auth info
  page with the page title for `type === "rm"` while `useRmIssuanceEnabled()` is false, before any
  query hook runs (as `features/inventory/issuance/rm/components/index.tsx:35-38`). The sidebar entry
  `/item/issuance/rm` gets `requiresRmIssuance: true` (`sidebar.config.ts:503-509`).
- N8 (T16): `rm-item-form-sheet.tsx:223` renders `CheckboxForm` only while the flag is true; the
  form values keep `is_others` (`rm-item-form.schema.ts:34`, `:67`). `item-list-screen.tsx:232`
  renders "Ubah Others" when `type === "fg"` or the flag is true.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | `claude:sonnet` (main executor) | `feature/item-issuance-mode` (this worktree) | `packages/shared/src/item/issuance/import/` | `apps/` |
| be | `claude:sonnet` | `feature/item-issuance-mode-be` | `apps/api/src/modules/application/item/issuance/`, `apps/api/src/test/item/issuance/`, `apps/api/src/modules/application/rbac/role/role.service.ts`, `apps/api/src/test/rbac/role.service.test.ts`, `apps/api/src/test/rbac/role.route.test.ts`, `docs/reviews/2026-11-30-item-issuance-mode-be-security.md` | `apps/web/`, `packages/` |
| fe | `claude:sonnet` | `feature/item-issuance-mode-fe` | `apps/web/src/features/auth/`, `apps/web/src/features/inventory/issuance/rm/`, `apps/web/src/features/item/issuance/`, `apps/web/src/features/item/rm/components/rm-item-form-sheet.tsx`, `apps/web/src/features/item/components/item-list-screen.tsx`, `apps/web/src/features/rbac/role/permission-selection.ts`, `apps/web/src/components/layout/sidebar.config.ts`, `apps/web/src/test/auth/`, `apps/web/src/test/inventory/issuance/`, `apps/web/src/test/item/`, `apps/web/src/test/rbac/`, `apps/web/src/test/layout/sidebar.permissions.test.ts` (added during T15, L055), `docs/reviews/2026-11-30-item-issuance-mode-fe-security.md` | `apps/api/`, `packages/` |
| docs | orchestrator (`claude:claude-opus-5-5`) | branch, after the tracks merge | `docs/modules/item/`, `docs/modules/forecast/issuance-mode/`, `docs/prd/README.md`, the plan and its ledger | `apps/*/src/`, `packages/` |
| qa | orchestrator session as QA (`claude:claude-opus-5-5`), reviewer `codex:gpt-6-luna` | branch, after the records commit | `docs/qa/2026-11-30-item-issuance-mode.md`, its review records, the plan ledger | `apps/`, `packages/`, `docs/modules/` |

## Execution Context

- Execution mode: `1` (Full execution; user, start bundle 2026-11-30)
- Transport: `orca` (Orca chat session; orca 1.4.282)
- Orchestrator: `claude:claude-opus-5-5`
- Doc author: `claude:claude-opus-5-5`
- Doc reviewer: `codex:gpt-6-luna` effort high
- Main executor (contract): `claude:sonnet` (user, 2026-11-30)
- Parallel executors: `be = claude:sonnet; fe = claude:sonnet` (user, 2026-11-30)
- Code reviewer: `codex:gpt-6-luna` effort medium, slices of at most 5 files in parallel; fallback `codex:gpt-6.1-sol` medium
- Review cap: 5
- Finish: push + draft PR + CI check (PR → `staging`; CI blocked by billing, all suites run locally on the final head, L352)
- GitHub tracking: `yes`
- Team mode: `solo`
- Positions: `SA=Mikael Aditya N; ARC=Mikael Aditya N; BE=Mikael Aditya N; FE=Mikael Aditya N; QA=Mikael Aditya N`
- QA report: `docs/qa/2026-11-30-item-issuance-mode.md` (black box AC1–AC17, white box BR1–BR6)
- Contract SHA: `224d234e6`
- Fork SHA: `224d234e6` (worktrees `item-issuance-mode-be`, `item-issuance-mode-fe`)
- Base commit: `62606960f`
- Environment per track (proposed; created in O3 after the start bundle):
  | Owner | Worktree | Dev database (`.env`) | Test database (`.env.test`) | Redis (`.env` / `.env.test`) | Command scope |
  |---|---|---|---|---|---|
  | contract | this worktree | none (no DB command) | none | – | `packages/shared` gate, type checks |
  | be | `/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-issuance-mode-be` | `flamboyan_itemmode_be` | `flamboyan_itemmode_be_test` | 6379/1 (no flush) / 6380/14 (dbsize 0 on 2026-11-30) | scoped serial `bun run --cwd apps/api test <path>` |
  | fe | `/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-issuance-mode-fe` | none | none | – | Vitest only |
  | orchestrator (O7, after `be` settles) | this worktree | `flamboyan_itemmode` | `flamboyan_itemmode_test` | 6379/1 / 6380 workers 1..4 (run lock) | full parallel suite |

## GitHub

- Milestone: #55
- Phase issues: SA #611 (closed at hand-off), ARC #612, BE #613, FE #614, QA #615
- Issues: contract #616, be #617, fe #618, docs #619, qa #620
- Branch cleanup: ask after merge (repo `erp-mwsh` keeps merged branches; `delete_branch_on_merge` off)

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| roster | – | claude:claude-opus-5-5 | eda7ae8f0 | start-feature step 4 + orchestrator O0 (orca 1.4.282, claude 2.1.326, codex 0.172.0) | 0 | HANDOFF roster block |
| review-DESIGN | r1 | codex:gpt-6-luna (high) | 3dbb48f8c | Orca worker ctx_8c6334325ad9, detached review worktree | REVISE, 0 high / 1 medium | `docs/reviews/2026-11-30-item-issuance-mode-design-r1.md` |
| review-DESIGN | r2 | codex:gpt-6-luna (high) | a73c03bf2 | Orca worker ctx_11ae3e91c98b, delta | APPROVED, 0 open | `docs/reviews/2026-11-30-item-issuance-mode-design-r2.md` |
| self-review SA | – | claude:claude-opus-5-5 | 3dbb48f8c | README BR1–BR6 ↔ AC1–AC17, AB1–AB3; ui.md Elements sources | 0 | every BR has an AC; BR3, BR6 have negative ACs (AC7, AC17); every element names its endpoint or flag |
| self-review ARC | – | claude:claude-opus-5-5 | plan commit | feature-plan checklist | 0 | every task has Owner, REQUIRED SKILL, Rules, Verification; groups in hand-off order with self-review and hand-off rows; AC1–AC17 and BR1–BR6 map to T7–T10, T14–T17 (AC1–AC6 T7; AC7, AC8, AC10, AB1, AB2 T8; AC9, BR3 worker T9; AC17, AB3 T10; AC11, AC12 T15; AC13–AC15 T16; AC16 T17; BR3 web T14); no `fe` task before T6; no path in two tracks; no Prisma change |
| review-PLAN | r1 | codex:gpt-6-luna (high) | 38f2ff63a | Orca worker ctx_8bf88ed3b2e8 | REVISE, 0 high / 1 medium | `docs/reviews/2026-11-30-item-issuance-mode-plan-r1.md` |
| review-PLAN | r2 | codex:gpt-6-luna (high) | 305dd9952 | Orca worker ctx_70e8222c0fe8, delta | APPROVED, 0 open | `docs/reviews/2026-11-30-item-issuance-mode-plan-r2.md` |
| start bundle | – | user | 74cc7c797 | docs + plan approved, mode 1 | 0 | user answer 2026-11-30 |
| readiness | – | claude:sonnet (Orca 1.4.282, Claude 2.1.326) | 62606960f | smoke: file, bun --version, git status, pg_isready, redis-cli -p 6380 ping, worker_done (ctx_431439a6bee1) | 0 | pass; codex:gpt-6-luna on orca proven by the four review rounds |
| contract | T4 | claude:sonnet | 62606960f → 224d234e6 | `bun test src/item/issuance/import`; shared gate; `check:parity`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` (ctx_103de2bb2b75) | 1→0; 0; 0; 0 | RED missing export, GREEN 29 pass; orchestrator rerun 29 pass; `failed_code` default null, DTO `z.input` |
| hand-off | T6 | claude:claude-opus-5-5 | 224d234e6 | contract SHA to BE and FE; worktrees from the fork SHA | 0 | be: flamboyan_itemmode_be(_test), 6380/14; fe: Vitest only |
| fe | T13 | claude:sonnet | 224d234e6 → 6a0249ad9 | test:logic inventory/issuance + auth; test:ui inventory/issuance; typecheck; rg old paths; check:conventions; check:arch (ctx_6b2a083805f6) | 0,0,0,0,0,0 | RED import not found; 242 + 138 tests green; orchestrator rerun `test:logic src/test/auth/rm-issuance-mode.test.ts` 3 pass |
| be | T7 | claude:sonnet | 224d234e6 → 6b3bca851 | `bun run --cwd apps/api test src/test/item/issuance/`; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck`; check:conventions (ctx_087f14274466) | 1→0; 0; 0 | RED 15 fail, GREEN 158 pass; no `is_others` left in item/issuance; orchestrator rerun import.template.test.ts 18 pass |
| fe | T14 | claude:sonnet | 6a0249ad9 → 2ce048f29 | `test:logic src/test/item/issuance`; typecheck; check:conventions (ctx_46b22787dc5b) | 0; 0; 0 | 14 new tests, 8 red first; 4 mutation checks; 134 pass; orchestrator rerun use.import.test.tsx 20 pass |
| fe | T15 | claude:sonnet | 2ce048f29 → a82257c2c | test:ui + test:logic src/test/item; test:logic src/test/layout; typecheck; check:conventions; check:arch (ctx_f2bce6258197) | 0 each | AC11, AC12 UI tests; extra file `test/layout/sidebar.permissions.test.ts` approved (question msg_ef29cfc1f6e1); orchestrator rerun issuance-rm-disabled.test.tsx 10 pass; visual check pending (O7) |
| fe | T16 | claude:sonnet | a82257c2c → e78b2123d | test:ui src/test/item (229) and full test:ui (3566); typecheck; check:conventions (ctx_1c964e509cb5) | 0 each | AC13–AC15 red first (3); old tests seeded flag true; orchestrator rerun rm-item-form.test.tsx 5 pass; visual check pending (O7) |
| be | T8 | claude:sonnet | 6b3bca851 → 8d9520665 | `bun run --cwd apps/api test src/test/item/issuance/`; typecheck (8 GB); check:conventions; check:arch; mutation (FOR SHARE removed) (ctx_519260cb2d8d) | 1→0; 0; 0; 0; 6 race tests red | RED 14 fail, GREEN 177 pass; settings snapshot/restore per file (L361); one S18 report test timed out once under host load, passed on rerun; orchestrator rerun issuance-mode.service.test.ts 13 pass |
| fe | T17 | claude:sonnet | e78b2123d → 52ee247a7 | test:logic src/test/rbac (228); test:ui src/test/rbac (84); typecheck; check:conventions (ctx_ed757075f77b) | 0 each | 13 logic + 7 UI red first (item: cases); two-prefix list; orchestrator rerun permission-selection.test.ts 56 pass |
| self-review FE | T22 | claude:sonnet | 52ee247a7 → 87cb1c29b | frontend-security-review checklist; test:logic + test:ui scopes; typecheck; check:conventions; check:parity (ctx_3b4b506d19dc) | 0 each | `docs/reviews/2026-11-30-item-issuance-mode-fe-security.md`: F1 Low accepted (fix dispatched), O1/O2 no change, V1–V4 verify after merge; Status PASS |
| be | T9 | claude:sonnet | 8d9520665 → 367a42ec5 | test import/ (95) and item/issuance/ (194); typecheck; check:conventions; check:arch; mutation (gate removed: 2 race tests red); measure /tmp/item-issuance-mode/measure-rm-50k.ts (ctx_2389e7e86b3f) | 1→0; 0; 0; 0 | 17 new worker tests, 11 red first; 50,000 entries: write 1.77 s, unchanged 0.99 s (limit 300 s); orchestrator rerun import.worker.test.ts 17 pass |
| be | T10 | claude:sonnet | 367a42ec5 → c5b7acd87 | role.service + role.route tests; typecheck; check:conventions (ctx_03f1ed114b32) | 1→0; 0; 0 | 4 new tests, 3 red first (AC17, AB3, two prefixes); 62 pass; orchestrator rerun role.service.test.ts 29 pass |
| fe | fix F1 | claude:sonnet | 87cb1c29b → 9a88bc794, 0ef3e59ab | rm-item-form test (red then green); apps/web gate (4624 tests); test:ui item+rbac+issuance (600); verify-greps --include-ui; check:parity (ctx_94b154fd5ed9) | 1→0; 0; 0; 0; 0 | fe track settled at 0ef3e59ab; evidence F1 fixed, Status PASS |
| review-CODE fe | r1 | codex:gpt-6-luna (medium) | 0ef3e59ab | 8 slices ≤5 files, Orca workers | APPROVED, 0 open | `docs/reviews/2026-11-30-item-issuance-mode-code-fe-r1.md` |
| merge fe | – | claude:claude-opus-5-5 | feature-branch ← 0ef3e59ab | `git merge --no-ff feature/item-issuance-mode-fe` | 0 | merge commit below |
| self-review BE | T11 | claude:sonnet | c5b7acd87 → b052a270a | backend-security-review checklist + OWASP block; item/issuance tests (194); role tests (62); typecheck; check:conventions; check:parity (ctx_081173fc2e03) | 0 each | `docs/reviews/2026-11-30-item-issuance-mode-be-security.md`: L1 Low accepted (fix dispatched), L2 Low accepted risk (measured 1.77 s); Status PASS |
| be | fix L1 | claude:sonnet | b052a270a → 2f1b40ab4, b67e9d1eb | worker test (red 21 writes vs 3, then 19 pass); apps/api gate; test src/test/item/ (633); role tests (62); shared test (2334); check:parity (ctx_ad72f057dcc6) | 1→0; 0 each | be track settled at b67e9d1eb; L1 fixed, L2 accepted risk; Status PASS; orchestrator rerun worker test 19 pass |
| review-CODE be | r1 | codex:gpt-6-luna (medium) | b67e9d1eb | 5 slices (Orca) + b1 rerun on cli (L343) | APPROVED, 0 open (b1 F1 and b4 F1 rejected with BR1, flow.md:65) | `docs/reviews/2026-11-30-item-issuance-mode-code-be-r1.md` |
| merge be | – | claude:claude-opus-5-5 | feature-branch ← b67e9d1eb | `git merge --no-ff feature/item-issuance-mode-be` | 0 | 48fba22e8 |
| docs | T18 | claude:claude-opus-5-5 | 48fba22e8 → records commit | module docs `implemented`; item issuance README AC3 superseded, api.md 409 and `failed_code`, flow.md worker; flow.md measured 1.77 s; PRD `qa` / `Next: QA`; Postman: no route change, no edit; forecast/issuance-mode docs name no moved path (grep), no edit | 0 | `git diff --check` clean |
| verify baseline | – | claude:claude-opus-5-5 | e5998dce5 | `bun .agents/skills/backend-verify/scripts/backend-verify.ts` (all steps) | 0 | bun, prisma, migrate, conventions (0 error 0 warn), arch, typecheck, shared, test 9239 pass 0 fail (600 files, parallel), parity --strict, web typecheck, check:security PASS (76 files, 2 scopes, base eda7ae8f0) — log /tmp/item-issuance-mode/backend-verify.log |
| verify baseline | – | claude:claude-opus-5-5 | e5998dce5 | frontend-verify: apps/web check; test:logic; test:ui; route tree; verify-greps --base origin/staging; build skipped (no route, config, or dependency change) | 0 | check 0 error 2 warn (untouched files); logic 4624 pass; ui 3575 pass; route tree tracked, clean; greps no hit (1065 added lines) |
| review-CODE branch | r1 | codex:gpt-6-luna (medium) | e5998dce5 | 3 integration slices (Orca) | APPROVED, 0 open | `docs/reviews/2026-11-30-item-issuance-mode-code-branch-r1.md` |
| qa | T24 | claude:claude-opus-5-5 (QA) | 1928bb7ad | Orca browser live (split right) on the worktree stack (API :3000, worker, web :3001, db flamboyan_itemmode, Redis 6380/13); curl scripts in `.design-board/qa/item-issuance-mode/` | 0 | BB1–BB22 PASS (BB11, BB22 by test); Q1 low observation (role sheet summary) |
| qa | T25 | claude:claude-opus-5-5 (QA) | 1928bb7ad | white box per BR1–BR6 against the merged code and tests | 0 | WB1–WB11 PASS |
| review-QA final | r1 | codex:gpt-6-luna (medium) | d6ef775fb | QA report, ledger, review records (Orca) | BLOCKED, 1 medium (report head wording) accepted, fixed 2491fc8f8 | `docs/reviews/2026-11-30-item-issuance-mode-qa-final-r1.md` |
| review-QA final | r2 | codex:gpt-6-luna (medium) | 2491fc8f8 | same, delta | APPROVED, 0 open | `docs/reviews/2026-11-30-item-issuance-mode-qa-final-r2.md` |
| self-review QA | T26 | claude:claude-opus-5-5 | 2491fc8f8 | docs/qa/README.md checklist | 0 | every AC1–AC17 has a BB case, every BR1–BR6 a WB row, every finding a status (Q1 low open for the user); QA final review APPROVED |
| finish gate | – | claude:claude-opus-5-5 | 59e6eb6b9 | check-protected-branch (staging); check-commit-msg (34 ok); check:plan-gate; check:golden; lessons check; check:bun; postman:validate; check:security (80 files) PASS; check-parity --strict; test:migration 462 pass | 0 each | verify reused from the O7 baseline rows (e5998dce5; later commits docs only) |
| end stop | T27 | user | 59e6eb6b9 | black box sign-off; Q1 decision | 0 | "ya, OK"; Q1 accepted as #609 (2026-12-01); QA Result PASS; PRD row implemented |
| review-QA final | r3 | codex:gpt-6-luna (medium) | 4e4365bf3 | delta 2491fc8f8..4e4365bf3 (Orca ctx_9e3f40604282) | APPROVED, 0 open | `docs/reviews/2026-11-30-item-issuance-mode-qa-final-r3.md` |
| lessons close-out | – | claude:claude-opus-5-5 | 4e4365bf3 | `lessons.ts check` | 0 | L371 (design r1 F1), L372 (plan r1 F1), L373 (fe security F1), L374 (be security L1), L375 (QA final r1); no lesson: T15 out-of-module test (L055 applies), CODE be b1 incomplete runs (L343 applied), CODE be b1/b4 findings (rejected with evidence), worker typecheck OOM (L067 applies), shell slips (one step). Fold due: 20 active lessons |
