# Plan: wo-bulk-approve-selection

Date: 2026-11-13 · Branch: `feature/wo-bulk-approve-selection` (flow §2.0) · Tier: Full
Modules: [purchase/wo-single-approval](../modules/purchase/wo-single-approval/README.md) (design approved 2026-11-13, commit `decd90fc`),
[forecast/rm-category-filter](../modules/forecast/rm-category-filter/README.md) (addendum A1, design approved 2026-11-13, commit `44d23ee9`, string-form correction `4453f9b9`)

## Change brief

- Restore bulk WO approval in the Recommendation table from the shared selection toolbar, with the confirmation
  dialog of commit `74ee3a29` ([ui.md](../modules/purchase/wo-single-approval/ui.md) → Recommendation table).
- Give the Purchase Draft candidate panel one shared selection column with "Cetak terpilih", "Setujui n WO", and
  "Batal pilih". The separate `enableBulkApprove` column goes away (ui.md → Purchase Draft candidate panel).
- Route every Purchase print (candidates list, PO document) through the noopener print host, so each print opens a
  new tab and its print dialog opens there (ui.md → Print, README SOP decisions → print, L057).
- Acceptance: AC24, AC25, AC46, AC47, AB8 of the [README](../modules/purchase/wo-single-approval/README.md).
- Base change (T0–T10): frontend only. No Prisma, `@erp/shared`, endpoint, or permission change: the bulk endpoint
  `POST /po/candidates/<category>/work-order/approve-bulk` and `candidate-approve` exist. T0 records the inspected contract (flow §6.2 step 1).
- Non-goals: term document files (`term-document-list.tsx`), Forecast RM print behavior, any backend rule of the bulk approval.
- Addendum A1 (user request 2026-11-13, same branch): an RM category filter on Forecast RM. It adds a real contract
  lock (T11), a `be` track (T12, T13), and `fe` tasks (T14–T16). See [rm-category-filter](../modules/forecast/rm-category-filter/README.md)
  AC1–AC6, AB1–AB2, BR1–BR6. This makes the plan two tracks with a contract change: CODE review per track plus one
  whole-branch CODE review (`feature-execute` §4).

## Tasks

All tasks run inline in this worktree. T0–T10 are `fe` (T0 `contract`, record only); their paths are under `apps/web/`
unless they start with `docs/`. Addendum A1 (T11–T16) has `contract`, `be`, and `fe` rows with full repo paths.
`test:logic` runs `*.test.ts` and `use.*.test.tsx`; `test:ui` runs every other `*.test.tsx` (L102, L120).

| # | Track | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T0 | contract | contract record (no change) | none written; inspected: `packages/shared/src/purchase/po/candidates/candidates.schema.ts:76` (`RequestPurchaseRmCandidateBulkApproveSchema`), `:104` (`ResponsePurchaseRmCandidateBulkApproveSchema`), `packages/shared/src/rbac/permissions.ts:139,151,166` (`candidate-approve` per category) | `frontend-dev-flow`, `frontend-api-client` | FT02, flow §6.2 step 1 | `bun run --cwd packages/shared gate`; `bun run check:parity`; `NODE_OPTIONS=--max-old-space-size=8192 bunx turbo run typecheck --filter=@erp/api --filter=@erp/web`; record the base commit as the inspected bulk-contract SHA in a ledger row (`Contract SHA` is the T11 commit). No commit of its own (see N5) | – |
| T11 | contract | shared contract | `packages/shared/src/forecast/rm/rm-planning.schema.ts` (`category_slugs` in `RmPlanningQueryFields`), `packages/shared/src/forecast/rm/rm-forecast.schema.ts` (`category_slugs` in `rmReportQuery`, reusing the field); tests `packages/shared/src/forecast/rm/rm-planning.schema.test.ts`, `packages/shared/src/forecast/rm/rm-forecast.schema.test.ts` | `backend-endpoint`, `backend-testing`, `print-report` | H01, H02, H06, FT02, BR4, AC3 (schema), AB2 | `cd packages/shared && bun test src/forecast/rm/rm-planning.schema.test.ts src/forecast/rm/rm-forecast.schema.test.ts` (fails first: 1, 50, 51 slugs, empty item, duplicate, same string in the report body); `bun run --cwd packages/shared gate`; `bun run check:parity`; `NODE_OPTIONS=--max-old-space-size=8192 bunx turbo run typecheck --filter=@erp/api --filter=@erp/web`; record the commit as `Contract SHA` (contract lock, flow §6.2; no Prisma change, model `RawMatCategories` inspected) | T0 |
| T1 | fe | lib (print host) | move `src/features/forecast/components/print-host.ts` → `src/lib/utils/print-host.ts`; `src/features/forecast/rm/use.planning-report.ts` (import); move `src/test/forecast/components/print-host.test.ts` → `src/test/lib/print-host.test.ts` | `frontend-dev-flow`, `print-report`, `frontend-testing` | FA04, FA05, FQ01, FQ03, L057, L059 | `bun run --cwd apps/web test:logic src/test/lib/print-host.test.ts` (new HTML-loader cases and the no-fallback case fail first, see N1); `bun run --cwd apps/web test:logic src/test/forecast/rm/use.planning-report.test.tsx src/test/forecast/components/print-host-page.test.ts` stay green | T11 |
| T2 | fe | print (purchase) | `src/features/purchase/po/candidates/candidates-print.ts`, `src/features/purchase/po/components/po-print.ts`, `src/features/purchase/po/components/po-detail.tsx`, `src/features/purchase/po/candidates/components/candidates-card.tsx`; tests `src/test/purchase/po/candidates/candidates-print.test.ts`, `src/test/purchase/po/components/po-print.test.ts`, `src/test/purchase/po/components/po-detail.test.tsx`, `src/test/purchase/po/candidates/components/candidates-card.test.tsx` | `print-report`, `frontend-ui`, `frontend-testing` | FS03, FS06, FU04, FU08, L057, AC47 | `bun run --cwd apps/web test:logic src/test/purchase/po/candidates/candidates-print.test.ts src/test/purchase/po/components/po-print.test.ts` (fail first: `window.open` gets `print-host.html` with `noopener`, no sized popup); `bun run --cwd apps/web test:ui src/test/purchase/po/components/po-detail.test.tsx src/test/purchase/po/candidates/components/candidates-card.test.tsx` (blocked and unsupported messages); browser check of the new tab and the print dialog only after the user says yes (testing policy) | T1 |
| T3 | fe | logic (bulk review) | `src/features/purchase/po/candidates/candidates.bulk.ts`; `src/test/purchase/po/candidates/candidates.bulk.review.test.ts` (new) | `frontend-api-client`, `frontend-testing` | FQ01, FT01, AC24, AC25 | `bun run --cwd apps/web test:logic src/test/purchase/po/candidates/candidates.bulk.review.test.ts` (fails first): review split into eligible, skipped with reason, above 100, other category; label rule "Setujui n WO" / "Tinjau persetujuan WO" incl. 101 rows; version check (see N2) | T11 |
| T4 | fe | ui (shared dialog) | `src/features/purchase/po/candidates/components/bulk-approve-dialog.tsx` (new, ported from `74ee3a29` `recommendation-bulk-approve-dialog.tsx`); `src/test/purchase/po/candidates/components/bulk-approve-dialog.test.tsx` (new). Adds only; removes nothing | `frontend-design`, `frontend-ui`, `frontend-forms`, `frontend-testing` | FU01, FU05, FU08, FU10, FT08, DS-F01, AC24, AC25, AB8 | `bun run --cwd apps/web test:ui src/test/purchase/po/candidates/components/bulk-approve-dialog.test.tsx` (fails first): category choice only with several categories, list of ≤100 WO, skipped block, changed-data block disables submit, buttons disabled while pending; with 101 eligible WO the submit sends exactly the first 100 (`toBulkRequest` rows) and the dialog shows 1 WO above the limit | T3 |
| T5 | fe | hooks (Recommendation) | `src/features/forecast/rm/use.recommendation-bulk.ts`, `src/features/forecast/rm/recommendation-state.ts`; tests `src/test/forecast/rm/recommendation-bulk.test.ts`, `src/test/forecast/rm/use.recommendation-bulk.test.tsx` (new) | `frontend-api-client`, `frontend-testing` | FD05, FD10, FT05, FT09, FQ01, AC24, AC25 | `bun run --cwd apps/web test:logic src/test/forecast/rm/use.recommendation-bulk.test.tsx src/test/forecast/rm/recommendation-bulk.test.ts` (fail first: eligible and skipped rows, finalized period, no permission, toast "2 disetujui, 1 gagal", selection kept) | T3 |
| T6 | fe | hooks (Purchase Draft selection) | `src/features/purchase/po/candidates/use.candidates.ts` (selection hook: cross-page, reset key = period, category, search, status, sort; approved rows leave, failed and unsent rows stay); `src/test/purchase/po/candidates/use.candidates.bulk.test.tsx` | `frontend-api-client`, `frontend-testing` | FD05, FD10, FT05, FT09, FQ01, AC24, AC25 | `bun run --cwd apps/web test:logic src/test/purchase/po/candidates/use.candidates.bulk.test.tsx` (fails first: reset on each key, retention after a mixed result, refetch reconcile drops stale versions); AB8 server side: `bun run --cwd apps/api test src/test/purchase/po/candidates/candidates.bulk-approve.test.ts` stays green (needs `apps/api/.env.test` for this worktree) | T3 |
| T7 | fe | ui (Purchase Draft panel) | `src/features/purchase/po/candidates/components/candidates-list.tsx`, `.../components/candidates-card.tsx` ("Cetak terpilih" via the T2 print with selected rows), `.../components/table/columns.tsx` (drop the `bulk_approve` column); tests `src/test/purchase/po/candidates/components/candidates-list.bulk.test.tsx`, `candidates-list.test.tsx`, `candidates-list.prodev.test.tsx`, `candidates-card.test.tsx` | `frontend-design`, `frontend-ui`, `print-report`, `frontend-testing` | FU01, FU04, FU05, FU08, FU10, FA08, DS-F01, FQ02, FQ04, AC24, AC25, AC46 | `bun run --cwd apps/web test:ui src/test/purchase/po/candidates/components/` (bulk test fails first: one selection column, toolbar actions, no "Pilih Approve" column, A6 without `candidate-approve` sees no "Setujui n WO", a row selected on page 1 stays selected after a move to page 2 and back, and the toolbar count includes it, "Cetak terpilih" passes exactly the 3 selected rows to the print, and the printed totals equal the totals of those 3 rows only); `visual: /purchase/draft/local` | T2, T4, T6 |
| T9 | fe | ui (Recommendation) | `src/features/forecast/rm/components/index.tsx`, `src/features/forecast/rm/components/planning-toolbar.tsx`, `src/features/forecast/rm/components/recommendation-columns.tsx` (stop using the `bulk` column option; show the failure note in Status WO); tests `src/test/forecast/rm/components/recommendation-bulk.test.tsx`, `src/test/forecast/rm/components/recommendation-bulk.flow.test.tsx`, `src/test/forecast/rm/components/index.test.tsx` | `frontend-design`, `frontend-ui`, `frontend-testing` | FU01, FU05, FU08, FU10, FQ02, FQ04, DS-F01, AC24, AC25 | `bun run --cwd apps/web test:ui src/test/forecast/rm/components/` (flow test fails first: "Setujui n WO" in the toolbar, dialog submit, failure note in Status WO, A6 sees no action); `visual: /forecast/rm` Rekomendasi tab | T4, T5 |
| T10 | fe | ui (cleanup) | `src/features/purchase/po/candidates/components/bulk-approve.tsx` (remove `BulkApproveRowCheckbox`, `BulkApproveSelectAll`, `BulkApproveBar`), `src/features/purchase/po/candidates/candidates.bulk.ts` (remove `BulkApproveColumnState` when unused), `src/features/forecast/rm/components/recommendation-columns.tsx` (remove the `bulk` option), `src/features/purchase/po/candidates/components/table/columns.tsx` (remove the `bulk` option); test `src/test/purchase/po/candidates/components/bulk-approve.test.tsx` (delete with its subject) | `frontend-ui`, `frontend-testing` | L103, FA04 | `rg -n -e BulkApproveRowCheckbox -e BulkApproveSelectAll -e BulkApproveBar -e BulkApproveColumnState apps/web/src` returns nothing; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web typecheck`; `bun run --cwd apps/web test:ui src/test/purchase/po/candidates/components/ src/test/forecast/rm/components/` | T7, T9 |
| T12 | be | service (query) | `apps/api/src/modules/application/forecast/rm/internal/rm-planning.scope.shared.ts`, `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts` (one slug-split helper and one SQL fragment, used in the scope, the Others report predicate, and the Others issuance query; `buildRMSearchWhere` for the Prisma paths, see N6); tests `apps/api/src/test/forecast/rm/rm-planning.scope.test.ts`, `apps/api/src/test/forecast/rm/rm-forecast.read.shared.test.ts`, `apps/api/src/test/forecast/rm/rm-planning.report.test.ts` | `backend-dev-flow`, `backend-database`, `backend-testing`, `print-report` | D04, D09, A05, T09, BR1, BR2, BR3, BR6, AC1, AC2, AB1 | `bun run --cwd apps/api test src/test/forecast/rm/rm-planning.scope.test.ts src/test/forecast/rm/rm-forecast.read.shared.test.ts src/test/forecast/rm/rm-planning.report.test.ts` (fails first: AC1 A and B in, C out, `total` 2; each Recommendation group; report rows; `/export` rows; `/planning/report` rows; Others in each of its four paths; unknown slug → no rows; injection string → no rows) | T11 |
| T13 | be | endpoint (tests) | `apps/api/src/test/forecast/rm/rm-forecast.routes.test.ts` (no route code change: `validate(...)` and `requirePerm("forecast:rm:read")` exist, `rm-forecast.route.ts:56-57,219-227`) | `backend-endpoint`, `backend-auth`, `backend-testing`, `print-report` | S01, H02, T02, AC3 | `bun run --cwd apps/api test src/test/forecast/rm/rm-forecast.routes.test.ts` (fails first: 400 for 51 slugs on `GET /`, `GET /export`, `GET /planning/report`, `POST /report/csv`, and `POST /report/print`; 200 with a valid list; 401 without a token and 403 without `forecast:rm:read` on `GET /export`, `POST /report/csv`, and `POST /report/print` (added to the auth matrix at `rm-forecast.routes.test.ts:55-74`); existing 401 and 403 cases stay green) | T12 |
| T14 | fe | api-client | `apps/web/src/features/forecast/rm/rm.service.ts` (`toParams`), `apps/web/src/features/forecast/rm/use.planning-report.ts` (`buildRmPlanningTableReportRequest`); tests `apps/web/src/test/forecast/rm/rm.service.test.ts`, `apps/web/src/test/forecast/rm/use.planning-report.test.tsx`, `apps/web/src/test/forecast/rm/rm.queries.test.ts`, `apps/web/src/test/forecast/rm/planning.service.test.ts` | `frontend-api-client`, `frontend-testing`, `print-report` | FA02, FT02, FQ01, FQ03, AC5 | `bun run --cwd apps/web test:logic src/test/forecast/rm/rm.service.test.ts src/test/forecast/rm/use.planning-report.test.tsx src/test/forecast/rm/rm.queries.test.ts src/test/forecast/rm/planning.service.test.ts` (fails first: exact `apiFetch` search params of the list (`rm.service.test.ts`) and of `/forecast/rm/planning/report` (`planning.service.test.ts`) hold `category_slugs`; the bulk materials query passes the filter to `planningService.report` (`rm.queries.test.ts`); the report body holds the same string) | T11 |
| T15 | fe | route (URL state) | `apps/web/src/features/forecast/rm/use.rm.ts` (`useForecastRmTableState`: set and clear `category_slugs`, page 1, reset clears it); test `apps/web/src/test/forecast/rm/use.rm.test.tsx` | `frontend-route`, `frontend-testing` | FD04, FT05, FQ01, BR5, AC4 | `bun run --cwd apps/web test:logic src/test/forecast/rm/use.rm.test.tsx` (fails first: navigate patch holds `category_slugs` and `page: 1`; reset removes it; group switch keeps it) | T11 |
| T16 | fe | ui (filter) | `apps/web/src/features/forecast/rm/components/rm-category-filter.tsx` (new, Popover + Command + Checkbox from `src/components/ui/`), `apps/web/src/features/forecast/rm/components/index.tsx` (filter row; move the filter row into `apps/web/src/features/forecast/rm/components/rm-filter-row.tsx` (new) to stay under 400 lines, FA08); tests `apps/web/src/test/forecast/rm/components/rm-category-filter.test.tsx` (new), `apps/web/src/test/forecast/rm/components/index.test.tsx` | `frontend-design`, `frontend-ui`, `frontend-testing` | FU01, FU04, FU05, FU08, FU10, FA08, DS-F01, FQ02, AC4, AC6 | `bun run --cwd apps/web test:ui src/test/forecast/rm/components/rm-category-filter.test.tsx src/test/forecast/rm/components/index.test.tsx` (fails first: two options checked → trigger "2 kategori" and the table state call; loading and error states; the 500 note when `meta.total` > 500; the selection clears on change; Bulk Reset offers only filtered page rows); `visual: /forecast/rm` Master RM and Rekomendasi | T9, T14, T15 |
| T8 | docs | docs | `docs/modules/purchase/wo-single-approval/` and `docs/modules/forecast/rm-category-filter/` (status `implemented`), `docs/modules/forecast/README.md` (row), `docs/testing/purchase-wo-single-approval-fe-uit.md` (U-01–U-03 rewritten, print rows for AC47), `docs/testing/forecast-rm-category-filter-fe-uit.md` (new, AC4–AC6), `apps/api/docs/postman/erp-flamboyan.postman_collection.json` (one Forecast RM list request with `category_slugs`), `docs/prd/README.md` (both rows) | `module-documentation` | – | `python3 /tmp/wo-bulk-approve-selection/check-links.py docs/modules/purchase/wo-single-approval/*.md docs/modules/forecast/rm-category-filter/*.md docs/modules/forecast/README.md docs/testing/purchase-wo-single-approval-fe-uit.md docs/testing/forecast-rm-category-filter-fe-uit.md docs/prd/README.md docs/plans/2026-11-13-wo-bulk-approve-selection.md` (scratch checker, flow §8.1); `git diff --check main..HEAD -- docs/`; `rg -n "planned \(" docs/modules/purchase/wo-single-approval/ docs/modules/forecast/rm-category-filter/` returns nothing; `bun run --cwd apps/api postman:validate`; runs before the last CODE review | T10, T13, T16 |

Notes (only decisions a skill template cannot show):

- N1: `src/lib/utils/print-host.ts` exports an HTML print (`load: () => Promise<string>`) and keeps
  `printTableReportInHost` as a wrapper. Only the wrapper falls back to the popup `printTableReport`. The HTML print
  throws "Browser tidak mendukung cetak. Perbarui browser lalu coba lagi." without `BroadcastChannel` or
  `crypto.randomUUID` (README SOP decisions → print). `src/lib/` imports no feature (FA04 layer direction). The host page
  `public/print-host.html` does not change.
- N2: the review model lives in `candidates.bulk.ts`, so both screens share one rule. The screens pass rows already
  mapped to `BulkApproveCandidate` plus name, code, quantity, and a skip reason; the dialog never reads a DTO.
- N3: tests that assert the 2026-11-10 hidden state change meaning, not strength (L055, FQ05). Each one moves to the
  new behavior in its task: `recommendation-bulk.test.ts` (T5), `index.test.tsx`, `recommendation-bulk*.test.tsx` (T9), `candidates-list*.test.tsx`,
  `bulk-approve.test.tsx` (T7, T10).
- N5: T0 writes no file, so it has no commit. Its ledger row names the base commit as the inspected bulk-contract SHA; the
  `Contract SHA` of the plan is the T11 commit. AB8 server side stays covered by the existing `apps/api/src/test/purchase/po/candidates/candidates.bulk-approve.test.ts` (`STALE_RM_WORK_ORDER`); T6 cites it.
- N6: `category_slugs` keeps one string form in the URL and in the report body (design correction `4453f9b9`). The
  backend splits it once in `rm-forecast.read.shared.ts`; the scope gets the slug array. The SQL fragment binds the array
  (`slug = ANY(${slugs}::text[])`), never string building (D04).
- N7: T16 touches `index.tsx` after T9. T9 adds the approval toolbar wiring; T16 moves the filter row to `rm-filter-row.tsx`, so
  the file stays at or under 400 lines (FA08).
- N4: other callers checked for removed symbols: `bulk-approve.tsx` exports are used only by
  `recommendation-columns.tsx` and `table/columns.tsx`; `printTableReportInHost` only by `use.planning-report.ts`
  and its test (grep 2026-11-13).

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | Claude Code, claude-opus-5-5 (this session) | `feature/wo-bulk-approve-selection` (this worktree) | T0: nothing. T11: `packages/shared/src/forecast/rm/rm-planning.schema.ts`, `rm-forecast.schema.ts`, and their `.test.ts` (§6.3 contract, single owner until the contract SHA; then `be`) | `apps/`, `packages/shared/src/rbac/`, `packages/shared/src/enums.ts` |
| be | Claude Code, claude-opus-5-5 (this session) | same worktree | `apps/api/src/modules/application/forecast/rm/`, `apps/api/src/test/forecast/rm/` | `apps/web/`, `packages/` after the contract SHA, `apps/api/prisma/` |
| fe | Claude Code, claude-opus-5-5 (this session) | `feature/wo-bulk-approve-selection` (this worktree) | `apps/web/src/features/purchase/po/`, `apps/web/src/features/forecast/rm/` (incl. `rm.service.ts`, `use.rm.ts`, `use.planning-report.ts`), `apps/web/src/features/forecast/components/print-host.ts` (move out), `apps/web/src/lib/utils/print-host.ts` (§6.3 `apps/web/src/lib/`, single owner), `apps/web/src/test/purchase/po/`, `apps/web/src/test/forecast/rm/`, `apps/web/src/test/forecast/components/print-host.test.ts` (move out), `apps/web/src/test/lib/` | `apps/api/`, `packages/`, `apps/web/public/print-host.html`, other features |
| docs | plan owner (this session) | same branch, after T10, T13, T16 | `docs/modules/purchase/wo-single-approval/`, `docs/modules/forecast/rm-category-filter/`, `docs/modules/forecast/README.md`, `docs/testing/purchase-wo-single-approval-fe-uit.md`, `docs/testing/forecast-rm-category-filter-fe-uit.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json`, `docs/prd/README.md`, `docs/reviews/`, this plan's ledger | `apps/*/src/`, `packages/` |

## Execution Context

- Execution mode: 1 = Full execution (user, 2026-11-13; plan approved at commit 3c252711)
- Transport: `inline`
- Orchestrator: `none`
- Doc author: Claude Code, claude-opus-5-5
- Doc reviewer: Codex CLI, gpt-6-luna, effort high
- Main executor: Claude Code, claude-opus-5-5 (this session)
- Parallel executors: `none`
- Code reviewer: Codex CLI, gpt-6-luna, effort medium, fresh session per round; per track (`be`, `fe`) and one whole-branch round set after both (Full, two tracks)
- Review cap: 5 (Full)
- Finish: push + draft PR + CI check
- GitHub tracking: `yes`
- Team mode: `solo`
- Contract SHA: `PENDING` (T11 commit; T0 recorded the inspected bulk contract at base `af6e8dbf`)
- Fork SHA: `n/a` (inline, one worktree)
- Base commit: `af6e8dbf`
- Environment per track: fe Vitest only; T6 backend check and T0 type check use `apps/api/.env` → `flamboyan_wo_bulk`, `REDIS_DB=7`, and `apps/api/.env.test` → `flamboyan_test_wo_bulk`, `REDIS_DB=8` (worktree-only; Redis 2 and 5 hold foreign keys). API port 3000, Vite 3001

## GitHub

- Milestone: #21
- Issues: contract #324, be #327 (addendum A1), fe #325, docs #326. The bodies of #324 and #325 predate addendum A1 and
  have no T11 or T14–T16 checkbox; `gh.ts` has no body edit, so those ticks fail and the ledger records it
- Branch cleanup: ask after merge (repo setting `delete_branch_on_merge` is off, `POLICY.md`); a `keep` choice is a ledger `cleanup` row

## Ledger

Format and writer: `docs/ai-development-flow.md` §7.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| review-DESIGN-r1 | – | codex:gpt-6-luna high | bfe8b7a1 | `codex exec -s read-only` | REVISE, 3 medium | [r1](../reviews/2026-11-13-wo-bulk-approve-selection-design-r1.md) |
| review-DESIGN-r2 | – | codex:gpt-6-luna high | 4be64523 | `codex exec -s read-only` | REVISE, 2 medium | [r2](../reviews/2026-11-13-wo-bulk-approve-selection-design-r2.md) |
| review-DESIGN-r3 | – | codex:gpt-6-luna high | 9c591b36 | `codex exec -s read-only` | REVISE, 1 medium | [r3](../reviews/2026-11-13-wo-bulk-approve-selection-design-r3.md) |
| review-DESIGN-r4 | – | codex:gpt-6-luna high | 60e97788 | `codex exec -s read-only` | APPROVED, 0 open | [r4](../reviews/2026-11-13-wo-bulk-approve-selection-design-r4.md) |
| review-PLAN-r1 | – | codex:gpt-6-luna high | 3d8f464e | `codex exec -s read-only` | REVISE, 4 medium | [r1](../reviews/2026-11-13-wo-bulk-approve-selection-plan-r1.md) |
| review-PLAN-r2 | – | codex:gpt-6-luna high | 7d97917d | `codex exec -s read-only` | REVISE, 3 medium | [r2](../reviews/2026-11-13-wo-bulk-approve-selection-plan-r2.md) |
| review-PLAN-r3 | – | codex:gpt-6-luna high | 0ec4aa5e | `codex exec -s read-only` | APPROVED, 0 open | [r3](../reviews/2026-11-13-wo-bulk-approve-selection-plan-r3.md) |
| review-PLAN-r4 | – | codex:gpt-6-luna high | f16ae6b4 | `codex exec -s read-only` | REVISE, 2 medium | [r4](../reviews/2026-11-13-wo-bulk-approve-selection-plan-r4.md) |
| review-PLAN-r5 | – | codex:gpt-6-luna high | d88b71ec | `codex exec -s read-only` | REVISE, 3 medium (F5 rejected) | [r5](../reviews/2026-11-13-wo-bulk-approve-selection-plan-r5.md) |
| review-PLAN-fix | – | codex:gpt-6-luna high | c5971ee9 | `codex exec -s read-only` (fix diff only) | REVISE, 1 medium label, fixed after cap | [fix](../reviews/2026-11-13-wo-bulk-approve-selection-plan-fix.md) |
