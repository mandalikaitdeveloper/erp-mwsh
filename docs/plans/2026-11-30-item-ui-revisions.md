# Plan: Item UI revisions after the S1–S2B live QA

Date: 2026-11-30 · Branch: `feature/item-ui-revisions` (flow §2.0) · Tier: Standard
Modules: [item → ui-revisions](../modules/item/ui-revisions/README.md)

## Change brief

The live QA of slices S1–S2B (2026-11-30) found layout and consistency problems on the item screens. This change fixes them before slice S3a.

- Item FG and RM lists: search plus one "Filter (n)" dialog with "Terapkan" (README BR1).
- Shared `ListReportToolbar`, every caller: direct "CSV" and "Print PDF" buttons, "Lainnya" for data actions, one "Aksi" selection menu (BR3, BR4).
- Report columns follow the visible table columns; the item CSV always keeps the required import columns (BR5, BR6).
- DESCRIPTION leaves the item import template, export CSV, and print; an old header is ignored (BR7).
- One-column side panels, size "Buat baru" for whole numbers only, no browser validation bubble, DS-O05 leave wording (BR8–BR11).
- "Catat" issuance becomes a side panel; the `/catat` routes go away (BR12).
- New `GET /item/issuance/{fg,rm}/import/template` with every eligible SKU (BR13).

Design: [README](../modules/item/ui-revisions/README.md) (BR1–BR13, AC1–AC38, AB1–AB6), [ui.md](../modules/item/ui-revisions/ui.md), [api.md](../modules/item/ui-revisions/api.md). No Prisma schema change: the inspected models are `Item`, `ItemIssuance`, and `Channel` (unchanged). Codebase findings: README → Codebase findings.

Non-goals: FG Builder recipe and materials steps (slice S3a); `noValidate` outside the item module; report logic of sales analytics and old FG and RM (layout only); the issuance preview rows per channel cell (Haiku T6); message T8.

## Per position

Hand-off order: SA → ARC → BE / FE → ARC (records) → QA (`docs/team.md` → Hand-offs).

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Mikael | T1–T3 | Ready stop passed; SA hand-off note with the self-review (README → Ready) | ARC (Mikael) |
| ARC | Mikael | T4–T7, T20–T21 | Start bundle approved, `self-review ARC` row, contract commit with the `packages/shared` gate green, design rule commit. Records: module docs `implemented`, PRD row, Postman | BE (Mikael), FE (Mikael); after T20: QA (Mikael) |
| BE | Mikael | T8–T11 | `be` tasks in the ledger, affected tests and API type check green, security checklist self-review, track merged into `feature/item-ui-revisions` | ARC (Mikael) for records |
| FE | Mikael | T12–T19 | `fe` tasks in the ledger, affected tests and web type check green, security checklist self-review, track merged into `feature/item-ui-revisions` | ARC (Mikael) for records |
| QA | Mikael | T22–T25 | CODE branch review `APPROVED`, QA report PASS, no open high or medium finding, sign-off | User (end stop) |

The full gate (`backend-verify`, `frontend-verify`) runs once on the final commit in `branch-finish` §2, in the QA holder's session (flow §1 principle 8). It is not a task.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/item/ui-revisions/README.md`, `docs/modules/item/ui-revisions/ui.md` | `feature-discovery`, `module-documentation` | – | Ready stop recorded (bdd2ae2cf, 115af945c) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`, copied from the SA hand-off note | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Hand-off note in README → Ready, commit 115af945c, issue #576 closed, comment on #577. SA stops | T2 |
| T4 | contract | ARC | shared contract | `packages/shared/src/item/import/import.schema.ts`, `import.schema.test.ts`, `packages/shared/src/item/item.schema.ts`, `item.schema.test.ts`, `packages/shared/src/item/issuance/import/import.schema.ts`, `import.schema.test.ts` | `backend-endpoint`, `backend-testing` | H01, H06, H07 | One contract-lock commit (L111), see N1. `cd packages/shared && bun test src/item` (new cases fail first); `bun run --cwd packages/shared gate`; `bun run check:parity`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` with errors only in the callers of N1 (flow §6.2 step 4, L247) | T3 |
| T5 | docs | ARC | docs | `docs/DESIGN.md`, `docs/design.rules.json`, `.agents/skills/frontend-design/references/list-and-table.md`, `.agents/skills/frontend-design/references/component-map.md`, `.agents/skills/frontend-ui/references/data-table.md` | `frontend-design`, `frontend-ui` | DS-G01, DS-F04, DS-B02 | ERP notes of N2 in DESIGN.md and `design.rules.json` in one commit; `rg -n -e 'one export menu' -e 'Semua Hasil Filter' .agents docs/DESIGN.md` shows no stale rule; `bun run --cwd apps/web test src/test/arch/palette.arch.test.ts` green. Workers launch after this commit (L013) | T3 |
| T6 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: plan checklist, every endpoint has a consumer (api.md → Consumers) | T3 |
| T7 | contract | ARC | hand-off | – | none (hand-off) | – | Hand-off: contract SHA (T4) and design rule SHA (T5), next BE (Mikael) and FE (Mikael), with the caller type errors of N1. ARC stops | T4, T5, T6 |
| T8 | be | BE | service | `apps/api/src/modules/application/item/import/import.service.ts`, `apps/api/src/modules/application/item/shared/item-report.shared.ts`, `apps/api/src/test/item/import/`, `apps/api/src/test/item/item-report.test.ts`, `apps/api/src/test/item/purchase/item-purchase-report.test.ts`, `apps/api/src/test/item/purchase/item-supplier.lifecycle.test.ts` | `backend-endpoint`, `backend-testing`, `export-csv`, `import-pipeline` | H06, A05, S16 | First the N1 API caller errors: `bun run --cwd apps/api typecheck` green. `bun run --cwd apps/api test src/test/item/import src/test/item/item-report.test.ts src/test/item/purchase` with new cases failing first: AC18 (template headers), AC19 (old DESCRIPTION ignored, stored description kept), AC20 as two cases: the CSV body has no `DESCRIPTION` column and the print response has no `description` column, for FG and RM; AB6 (formula or 10,000 characters in DESCRIPTION ignored), a report body with `description` answers 400; `bun run --cwd apps/api typecheck` | T7 |
| T9 | be | BE | endpoint | `apps/api/src/modules/application/item/issuance/import/import.{route,controller,service}.ts`, `apps/api/src/modules/application/item/issuance/issuance-report.shared.ts` (limiter reuse, see N3), `apps/api/src/test/item/issuance/import/` | `backend-endpoint`, `backend-auth`, `backend-testing`, `import-pipeline`, `export-csv` | A01, A04, S01, S16, S18 | `bun run --cwd apps/api test src/test/item/issuance` with new cases failing first: AC34 (FG rows, Trash excluded, sorted, empty QTY), AC35 (RM Others on only), AC36 (multi header of active channels), AC37 and AB1 (403 without import key), AB2 (401), 400 for a bad `mode`, AB3 as two cases with a lowered cap in the test: exactly the cap sends the file with that many rows, cap + 1 answers 422 with no file, and the item query takes cap + 1 (N3); AB4 (cells escaped as the issuance CSV); a route wiring test that the template route runs both report limiters with their namespaces (S15; the 429 itself is a QA black box case, L190); `bun run --cwd apps/api typecheck`; `bun run --cwd apps/api build` | T8 |
| T10 | be | BE | self-review | – | `backend-security-review` | – | Affected tests and `bun run --cwd apps/api typecheck` green; security evidence file `docs/reviews/2026-11-30-item-ui-revisions-be-security.md`; ledger row `self-review BE`. No full gate here | T9 |
| T11 | be | BE | hand-off | – | none (hand-off) | – | Track branch `feature/item-ui-revisions-be` merged into `feature/item-ui-revisions` by the orchestrator (`git merge --no-ff`); next ARC (Mikael) for records. BE stops | T10 |
| T12 | fe | FE | api-client | `apps/web/src/features/item/components/item-report-columns.ts`, `apps/web/src/features/item/components/item-list-screen.tsx`, `apps/web/src/features/item/import/import-view.ts`, `apps/web/src/features/item/issuance/components/issuance-list-screen.tsx`, `apps/web/src/features/item/issuance/components/issuance-report.ts`, `apps/web/src/test/item/report/`, `apps/web/src/test/item/import/import-view.test.ts` | `frontend-api-client`, `frontend-testing`, `export-csv`, `print-report` | FA02, FT02 | First the N1 web caller errors: `bun run --cwd apps/web typecheck` green. Then N4: `bun run --cwd apps/web test:logic src/test/item/report src/test/item/import` with new cases failing first: AC13, AC14, AC15, AC16, AC17 (print keys), AC18 (template headers); `bun run --cwd apps/web typecheck` | T7 |
| T13 | fe | FE | ui | (the list test files of N5 belong to T13 alone) `apps/web/src/components/ui/table/list-report-toolbar.tsx`, `apps/web/src/features/item/components/item-list-screen.tsx`, `apps/web/src/features/item/components/item-report-column-picker.tsx` (delete), `apps/web/src/features/item/issuance/components/issuance-list-screen.tsx`, `apps/web/src/features/forecast/sales-analytics/components/{toolbar,index,report-actions}.tsx`, `apps/web/src/features/inventory/fg/components/fg-toolbar.tsx`, `apps/web/src/features/inventory/rm/components/rm-toolbar.tsx`, the toolbar tests of N5 | `frontend-ui`, `frontend-design`, `frontend-testing`, `export-csv`, `print-report` | DS-B02, DS-B04, DS-B06, DS-G05, F003 | `bun run --cwd apps/web test:ui src/test/item src/test/forecast/sales-analytics src/test/inventory/fg src/test/reports` with new cases failing first: AC7, AC8, AC9, AC10, AC12, Trash view shows no CSV, Print PDF, Lainnya, or Aksi; `bun run --cwd apps/web typecheck`; visual: FG list with 3 selected rows at 1024 px on one line (AC11) | T12 |
| T14 | fe | FE | ui | `apps/web/src/features/item/components/item-filter-row.tsx`, new `apps/web/src/features/item/components/item-filter-dialog.tsx`, `apps/web/src/features/item/components/item-list-state.ts`, new `apps/web/src/test/item/ui/item-filter-dialog.test.tsx`, `apps/web/src/test/item/ui/item-supplier-filter.test.tsx`, `apps/web/src/test/item/use.item-list-state.test.tsx` | `frontend-ui`, `frontend-route`, `frontend-testing` | DS-G01 (ERP note), FD04, FU06 | `bun run --cwd apps/web test:ui src/test/item/ui/item-filter-dialog.test.tsx src/test/item/ui/item-supplier-filter.test.tsx` and `bun run --cwd apps/web test:logic src/test/item/use.item-list-state.test.tsx` with new cases failing first: AC1, AC2 (one list request after Terapkan), AC3, AC4, AC5; `bun run --cwd apps/web typecheck`; visual: FG list filter area at 1024 px (AC6) | T13 |
| T15 | fe | FE | form | `apps/web/src/features/item/fg/builder/components/*.tsx`, `apps/web/src/features/item/rm/components/rm-item-form-sheet.tsx`, `apps/web/src/features/item/components/item-supplier-card.tsx`, `apps/web/src/features/item/components/item-mass-edit-sheet.tsx`, `apps/web/src/features/item/components/item-panel-guard-dialogs.tsx`, `apps/web/src/features/item/item-messages.ts`, `apps/web/src/components/ui/form/createable.combobox.tsx` (optional create predicate, see N6), `apps/web/src/test/item/ui/{fg-builder.test.tsx,fg-builder-step-review.test.tsx,item-panel-guard.test.tsx,item-mass-edit.test.tsx,item-supplier-card.test.tsx}`, new `apps/web/src/test/item/ui/rm-item-form.test.tsx`, `apps/web/src/test/item/item-messages.test.ts` | `frontend-forms`, `frontend-ui`, `frontend-testing` | DS-O01, DS-O04, DS-O05, DS-W04, DS-N02 | `bun run --cwd apps/web test:ui src/test/item/ui/fg-builder.test.tsx src/test/item/ui/fg-builder-step-review.test.tsx src/test/item/ui/item-panel-guard.test.tsx src/test/item/ui/item-mass-edit.test.tsx src/test/item/ui/item-supplier-card.test.tsx src/test/item/ui/rm-item-form.test.tsx` with new cases failing first: AC22, AC23, AC24, AC25, AC26, AC27, AC28; `rg -n 'grid-cols-2' apps/web/src/features/item/fg/builder apps/web/src/features/item/rm apps/web/src/features/item/components/item-supplier-card.tsx apps/web/src/features/item/components/item-mass-edit-sheet.tsx` shows no hit; `bun run --cwd apps/web typecheck`; visual: FG Builder step Detail (AC22) | T14 |
| T16 | fe | FE | route | delete `apps/web/src/app/(application)/item/issuance/{fg,rm}/catat.tsx`; `apps/web/src/app/(application)/item/issuance/{fg,rm}/index.tsx` and `rekap.tsx` (panel search), `apps/web/src/features/item/issuance/catat/` (page → side panel), `apps/web/src/features/item/issuance/issuance-search.ts`, `apps/web/src/features/item/issuance/components/{issuance-navigation.ts,issuance-list-screen.tsx,issuance-empty-state.tsx,issuance-list-page.tsx,issuance-rekap-page.tsx}`, `apps/web/src/routeTree.gen.ts`, `apps/web/src/test/item/issuance/` | `frontend-route`, `frontend-forms`, `frontend-ui`, `frontend-testing` | DS-F04 (ERP note), DS-O05, DS-M07, FD04 | `bun run --cwd apps/web test:ui src/test/item/issuance` and `bun run --cwd apps/web test:logic src/test/item/issuance` with new cases failing first: AC29, AC30, AC31, AC32 (moved), AC33; every case of the old `catat-page.test.tsx` kept against the panel (N7); `bun run --cwd apps/web typecheck`; visual: Catat panel over the FG issuance list | T15 |
| T17 | fe | FE | api-client | `apps/web/src/features/item/issuance/import/{import.service.ts,use.import.ts,import-view.ts}`, `apps/web/src/features/item/issuance/import/components/import-upload-section.tsx`, `apps/web/src/test/item/issuance/import/` | `frontend-api-client`, `frontend-ui`, `frontend-testing`, `import-pipeline` | FA02, FA05, DS-L05, DS-M01 | `bun run --cwd apps/web test:logic src/test/item/issuance/import` with new cases failing first: the template service calls `GET /item/issuance/{fg,rm}/import/template?mode=single` and `mode=multi` and saves the file (AC34–AC36 on the client side); the failure toast "Template gagal diunduh. Coba lagi."; `bun run --cwd apps/web typecheck`; visual: Unggah step at 1024 px without horizontal scroll (AC6) | T16 |
| T18 | fe | FE | self-review | – | `frontend-security-review` | – | Affected tests and `bun run --cwd apps/web typecheck` green; `bun run check:parity`; every `ui.md` Elements row and permission matrix line checked against the components (L230); security evidence file `docs/reviews/2026-11-30-item-ui-revisions-fe-security.md`; ledger row `self-review FE` | T17 |
| T19 | fe | FE | hand-off | – | none (hand-off) | – | Track branch `feature/item-ui-revisions-fe` merged into `feature/item-ui-revisions` by the orchestrator; next ARC (Mikael) for records. FE stops | T18 |
| T20 | docs | ARC | docs | `docs/modules/item/ui-revisions/`, `docs/modules/item/ui.md`, `docs/modules/item/issuance/ui.md`, `docs/modules/item/purchase-csv/ui.md`, `docs/modules/item/README.md` (BR11 note), `docs/modules/forecast/sales-analytics/ui.md`, `docs/prd/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json` | `module-documentation` | – | Links resolve; ui-revisions status `implemented`; parent `ui.md` files name the new toolbar, filter dialog, and Catat panel; `bun run --cwd apps/api postman:validate`; committed before the CODE branch review | T11, T19 |
| T21 | docs | ARC | hand-off | – | none (hand-off) | – | Hand-off: records commit, next QA (Mikael). ARC stops | T20 |
| T22 | qa | QA | black box | `docs/qa/2026-11-30-item-ui-revisions.md` → Black box | `frontend-testing`, `backend-testing` | – | `docs/qa/README.md` → Black box: one case per AC1–AC38 with negative and permission cases, live in the Orca browser split pane at 1024 px; visual checks of N8; every row PASS | T21 |
| T23 | qa | QA | white box | `docs/qa/2026-11-30-item-ui-revisions.md` → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | `docs/qa/README.md` → White box: one row per BR1–BR13 with `path:line` and its test; security evidence files PASS; CODE branch review `APPROVED` | T21 |
| T24 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`; QA final review round `APPROVED` (`.agents/prompt-review.md` → Team mode) | T22, T23 |
| T25 | qa | QA | hand-off | `docs/qa/2026-11-30-item-ui-revisions.md` → Sign-off | none (hand-off) | – | QA sign-off, then `branch-finish`, end stop to the user. QA stops | T24 |

Notes (only decisions a skill template cannot show):

- N1 (T4, contract lock). Present: `ITEM_CSV_COLUMNS` holds `DESCRIPTION` (`packages/shared/src/item/import/import.schema.ts:8-16`); the report keys hold `description` (`packages/shared/src/item/item.schema.ts:14-21`); `REQUIRED_COLUMNS` is local to `apps/api/src/modules/application/item/import/import.service.ts:37-40`. Change: remove both; add `ITEM_CSV_IGNORED_COLUMNS`, `ITEM_CSV_REQUIRED_COLUMNS`, `ITEM_REQUIRED_REPORT_COLUMN_KEYS`, and `QueryItemIssuanceImportTemplateSchema` (api.md → Contract changes). Expected caller type errors after the lock, fixed as the first step of their track: API `item/import/import.service.ts` and `item/shared/item-report.shared.ts` (T8); web `features/item/components/item-report-columns.ts` and `features/item/import/import-view.ts` (T12). The T4 worker lists the exact errors in its report.
- N2 (T5). DS-G01 gets the ERP note "A filter dialog applies its draft on Terapkan; the search stays live (user, 2026-11-30)". DS-F04 gets the ERP note "A side panel may hold one fixed list of quantity fields with no add or remove, such as one quantity per channel (user, 2026-11-30)". DS-B02 replaces "Label the selected and filtered scopes when both export scopes are available" with: direct "CSV" and "Print PDF" buttons report the filtered rows; with selected rows, "CSV Terpilih" and "Print PDF Terpilih" sit in the selection menu; reports use the visible columns. `list-and-table.md` loses "Use one export menu…" and its next line. A skill edit needs a new session for every later worker (L013).
- N3 (T9). The issuance report limiters live in `apps/api/src/modules/application/item/issuance/issuance.route.ts:34-35`. Move them to a shared place inside the issuance module so the import route reuses the same two limiters; keep their namespaces. The template query reads `take: REPORT_MAX_ROWS + 1` rows, sorted by SKU; more than `REPORT_MAX_ROWS` rows → 422 before any CSV is built (AB3).
- N4 (T12). One pure function per type maps the visible table column ids to report keys (`others` → `is_others`, `supplier` → six supplier keys, `updated_at` and `actions` dropped). CSV keys = `ITEM_REQUIRED_REPORT_COLUMN_KEYS` then the mapped optional keys in table order, without duplicates. Print keys = the mapped keys. The list passes `onVisibleColumnIdsChange` to `DataTable`, as `apps/web/src/features/forecast/components/index.tsx:91`; the report buttons stay disabled until the ids arrive.
- N5 (T13). Tests that assert the old toolbar labels, each owned by T13: `apps/web/src/test/item/ui/item-list.fg.test.tsx`, `item-list.rm.test.tsx`, `item-list.fiori.test.tsx`, `item-import-link.test.tsx`, `apps/web/src/test/item/issuance/ui/issuance-list.test.tsx`, `apps/web/src/test/forecast/sales-analytics/components/sales-analytics-page.test.tsx`, `apps/web/src/test/inventory/fg/fg-toolbar.test.tsx`, `apps/web/src/test/inventory/fg/fg-bulk-permissions.test.tsx`, `apps/web/src/test/reports/master-reports.test.tsx`. A test changes its expected labels only; it keeps every permission and scope case.
- N6 (T15). `EnhancedCreatableCombobox` gets an optional `canCreate(text)` prop; without it the behavior stays (`apps/web/src/components/ui/form/createable.combobox.tsx:49,140-146`). Run `codegraph callers EnhancedCreatableCombobox` and keep every other caller unchanged.
- N7 (T16). The panel reuses the current Catat logic (`catat-page.tsx:52-56,93-146,213-216`, `catat.schema.ts`) without a rule change. `catat.schema.test.ts` stays; `catat-page.test.tsx` becomes the panel test with the same cases.
- N8 (T22). Live QA checks, at 1024 px in the Orca split pane: no page-level horizontal scroll on every changed screen; toolbar on one line with and without selected rows; one field per row in every side panel; the Catat panel layout; the downloaded templates opened as files. The orchestrator reviews every screenshot (memory note on Haiku live QA).

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | `ARC` holder; executor `claude:sonnet` | `feature/item-ui-revisions` | `packages/shared/src/item/` | `apps/`, other `packages/` paths |
| be | `BE` holder; executor `claude:sonnet` | `feature/item-ui-revisions-be` | `apps/api/src/modules/application/item/`, `apps/api/src/test/item/`, `docs/reviews/2026-11-30-item-ui-revisions-be-security.md` | `apps/web/`, `packages/` |
| fe | `FE` holder; executor `claude:haiku` | `feature/item-ui-revisions-fe` | `apps/web/src/features/item/`, `apps/web/src/app/(application)/item/`, `apps/web/src/test/item/`, `apps/web/src/components/ui/table/list-report-toolbar.tsx`, `apps/web/src/components/ui/form/createable.combobox.tsx`, the sales analytics and old FG and RM toolbar files of T13, the test files of N5, `apps/web/src/routeTree.gen.ts`, `docs/reviews/2026-11-30-item-ui-revisions-fe-security.md` | `apps/api/`, `packages/` |
| docs | plan owner (`ARC`, orchestrator session) | `feature/item-ui-revisions` | `docs/DESIGN.md`, `docs/design.rules.json`, `.agents/skills/frontend-design/references/`, `.agents/skills/frontend-ui/references/data-table.md` (T5, before fan-out); `docs/modules/`, `docs/prd/README.md`, Postman collection, the plan's ledger (T20, after the merges) | `apps/*/src/`, `packages/` |
| qa | `QA` holder | `feature/item-ui-revisions`, after the records commit | `docs/qa/2026-11-30-item-ui-revisions.md`, its review records in `docs/reviews/`, the plan's ledger | `apps/`, `packages/`, `docs/modules/` |

## Execution Context

- Execution mode: `PENDING`
- Transport: `cli` for workers (`claude -p` per `orchestrator/references/transports.md`; this session has no `ORCA_TERMINAL_HANDLE`); reviewers on the `cli` row `codex exec -s read-only` (L343)
- Orchestrator: this session, `claude:opus-5-5`
- Doc author: orchestrator (SA and ARC docs)
- Doc reviewer: `codex:gpt-6-luna` effort medium (user, start-feature step 4)
- Main executor: n/a (team mode: contract and be are separate fields)
- Parallel executors: `be = claude:sonnet; fe = claude:haiku` (user, start-feature step 4; risk note given: Haiku failed FE tests and UI before). Guard: the orchestrator reads every test file a Haiku worker writes and reruns one Verification per task
- Per-position fields: `SA executor = orchestrator (claude:opus-5-5); Contract executor = claude:sonnet (user); be run shape = worker per task (L215); fe run shape = worker per task; Code reviewer (branch) = codex:gpt-6-luna effort medium; QA final reviewer = codex:gpt-6-luna effort medium`
- Code reviewer: `codex:gpt-6-luna` effort medium, slices of at most 5 files (memory note)
- Review cap: 2 per stage (Standard, flow §7)
- Finish: push + draft PR + CI check (user)
- GitHub tracking: yes (user)
- Team mode: team (`docs/team.md` at `origin/staging`)
- Positions: `SA=Mikael; ARC=Mikael; BE=Mikael; FE=Mikael; QA=Mikael` (user)
- QA report: `docs/qa/2026-11-30-item-ui-revisions.md` (black box AC1–AC38, white box BR1–BR13)
- Contract SHA: `PENDING`
- Fork SHA (track worktrees start here): `PENDING`
- Base commit: `PENDING`
- Environment per track: `PENDING` (O3)

## GitHub

- Milestone: #51
- Phase issues: SA #576 (closed at the SA hand-off), ARC #577, BE #578, FE #579, QA #580
- Issues: `PENDING` (track issues after the approval)
- Branch cleanup: ask after merge (repo auto-delete is off; memory note)

## Ledger

Format and writer: `docs/ai-development-flow.md` §7.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:opus-5-5 | 115af945c | – | 0 | SA hand-off note (README → Ready): every user answer in the docs, no ASSUMPTION row, every AC testable, every changed screen with a flow entry and an Elements table, permission matrix without an empty cell, Screen design decisions before the Elements tables |
