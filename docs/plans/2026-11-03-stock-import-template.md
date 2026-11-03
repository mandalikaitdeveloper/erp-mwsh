# Plan: stock import CSV template download

Date: 2026-11-03 · Branch: `bugfix/stock-import-wide-format` (flow §2.0; user chose one branch with PR #193) · Tier: Standard
Modules: legacy docs `apps/api/docs/application/inventory/rm/stock/`, `apps/api/docs/application/inventory/fg/stock/` (no `docs/modules/inventory/`)

## Change brief

The stock opname import (PR #193) accepts only the location-column template: RM `BARCODE,<RM warehouse>...`,
FG `CODE,<FG warehouse or outlet>...`. Users build that file by hand in a spreadsheet today.
This change adds a server-rendered CSV template download on each import screen.

- RM template: header `BARCODE` + one column per active `RAW_MATERIAL` warehouse slug that is not `QC_INCOMING`.
  One row per active Raw Material with a barcode. Qty cells are empty.
- FG template: header `CODE` + one column per active `FINISH_GOODS` warehouse slug that is not `QC_INCOMING`.
  Outlets are not columns (user decision 2026-11-03); users may add outlet columns by hand.
  One row per active Finish Good. Qty cells are empty.
- The downloaded file re-imports unchanged: the preview returns 0 rows because every cell is empty, and with
  qty filled it imports as GOOD.
- Non-goals: prefilled balances, outlet columns, XLSX, a filter on the template rows.

Design note:
- Approach: `GET /api/app/inventory/rm/stock/import/template` and `GET /api/app/inventory/fg/stock/import/template`.
  `text/csv; charset=utf-8`, UTF-8 BOM, CRLF, RFC 4180 quoting, formula-prefix escape (S18, export-csv).
  A template is not a list report, so the `POST /report/csv` path (scope, selection, cap) does not apply.
  A `GET` with no query is the smallest fit; no `validate` is needed because the route reads no input.
- Permissions: the existing `inventory:rm-stock:write` / `inventory:fg-stock:write`, the same key as the upload.
  The template is only useful to an actor who can import. No new key.
- Activity log: S02 asks a log on mutations only. The template changes no data, so no log [Certain];
  `logActivity` stays on preview and execute.
- Data change: none. Contract change: none (`csvResponse` returns a file; no `@erp/shared` DTO).
- Size: rows = active items (dev: 75 RM, 43 FG). Two reads per template (warehouses, items), no loop query.
  No 50,000 cap: the import itself caps at 5,000 rows, so the template stays far below the export cap.

Codebase findings (`docs/conventions/discovery.md` §5):
- `csvResponse` exists: `apps/api/src/lib/api.response.ts:14`. Reuse.
- Formula-safe writer is copied per service today (`export-csv/references/backend.md` §Service: CSV writer;
  `inventory/issuance/fg/issuance.service.ts:557`). Two uses here (RM, FG) → one local helper per service,
  following the existing pattern; no `src/lib/` writer (single-writer file, flow §6.3).
- Preview location sets: `rm/stock/import/import.service.ts` (RM warehouses, QC set) and
  `fg/stock/import/import.service.ts` (FG warehouses + outlets). The template reuses the same `where` filters.
- FE blob download: `apiFetchBlob` (`apps/web/src/lib/api.ts`), `downloadTableReportCsv`
  (`apps/web/src/lib/utils/table-report.ts:9`). Reuse both.
- Upload step components: `apps/web/src/features/inventory/{rm,fg}/stock/import/components/steps/upload.tsx`.

## Tasks

| # | Track | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | be | service | `apps/api/src/modules/application/inventory/rm/stock/import/import.service.ts`, `apps/api/src/modules/application/inventory/fg/stock/import/import.service.ts`, `apps/api/src/test/inventory/{rm,fg}/stock/import/service.test.ts` | `backend-endpoint`, `backend-testing`, `export-csv`, `import-pipeline` | A04, D09, S18 | `bun run --cwd apps/api test src/test/inventory/rm/stock/import/service.test.ts src/test/inventory/fg/stock/import/service.test.ts` (new `template` tests fail first: header excludes QC and deleted warehouses, rows exclude deleted items, BOM + CRLF, formula escape, preview round trip) | – |
| T2 | be | endpoint | `apps/api/src/modules/application/inventory/{rm,fg}/stock/import/import.{route,controller}.ts`, `apps/api/src/test/inventory/{rm,fg}/stock/import/route.test.ts` | `backend-endpoint`, `backend-auth`, `backend-testing`, `export-csv` | A01, S01, H05 | `bun run --cwd apps/api test src/test/inventory/rm/stock/import/route.test.ts src/test/inventory/fg/stock/import/route.test.ts` (401, 403, 200 `text/csv` fail first); `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` | T1 |
| T3 | fe | api-client | `apps/web/src/features/inventory/{rm,fg}/stock/import/import.service.ts`, `use.import.ts`, `apps/web/src/test/inventory/{rm,fg}/stock/import/use.import.test.tsx`, new `apps/web/src/test/inventory/{rm,fg}/stock/import/import.service.test.ts` | `frontend-api-client`, `frontend-testing`, `export-csv` | FA02, FQ07, FT02 | `bun run --cwd apps/web test:logic src/test/inventory/rm/stock/import src/test/inventory/fg/stock/import` (exact `apiFetchBlob` call and hook download/error path fail first) | T2 |
| T4 | fe | ui | `apps/web/src/features/inventory/{rm,fg}/stock/import/components/steps/upload.tsx`, `apps/web/src/test/inventory/{rm,fg}/stock/import/components.test.tsx` | `frontend-ui`, `frontend-testing`, `export-csv` | DS-N01, FU04 | `bun run --cwd apps/web test:ui src/test/inventory/rm/stock/import src/test/inventory/fg/stock/import` (button calls the action; disabled while pending); visual: `/inventory/rm/stock/import`, `/inventory/fg/stock/import` | T3 |
| T5 | docs | docs | `apps/api/docs/application/inventory/{rm,fg}/stock/README.md`, `apps/api/docs/application/inventory/{rm,fg}/stock/frontend-integration.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json`, `docs/testing/inventory-stock-condition-fe-uit.md` | `module-documentation` | – | `bun run --cwd apps/api postman:validate`; UIT rows for the template button added (status Not run); runs before the CODE review | T2, T4 |

Notes:
- N1: Template SQL filters. RM rows: `raw_materials.deleted_at IS NULL AND barcode IS NOT NULL`, ordered by barcode.
  FG rows: `finish_goods.deleted_at IS NULL`, ordered by code; every `FGStatus` is kept, matching the preview
  lookup (`deleted_at: null` only). Columns: warehouses with the type, `deleted_at IS NULL`,
  `stock_role <> 'QC_INCOMING'`, ordered by slug.
- N2: Header cells hold the stored slug as is (lowercase). The preview matches headers case-insensitively,
  so the round trip holds and the slug stays exact.
- N3: Route order: `GET /template` has no param, so it cannot clash with `/preview/:import_id`.
- N4: T3 needs only the URL of T2, not a DTO (the template is a file). So the fe track runs in parallel with be
  from the fork SHA; the fe service test asserts the exact path. O7 checks the path against the merged route.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| be | claude:sonnet | `bugfix/stock-import-wide-format-be` (`../ERP-FLAMBOYAN-stocktpl-be`) | `apps/api/src/modules/application/inventory/{rm,fg}/stock/import/`, `apps/api/src/test/inventory/{rm,fg}/stock/import/` | `apps/web/`, `packages/` |
| fe | claude:sonnet | `bugfix/stock-import-wide-format-fe` (`../ERP-FLAMBOYAN-stocktpl-fe`) | `apps/web/src/features/inventory/{rm,fg}/stock/import/`, `apps/web/src/test/inventory/{rm,fg}/stock/import/` | `apps/api/`, `packages/` |
| docs | plan owner (this session) | `bugfix/stock-import-wide-format` | `apps/api/docs/application/inventory/{rm,fg}/stock/`, Postman collection, `docs/testing/inventory-stock-condition-fe-uit.md`, this plan's ledger | `apps/*/src/`, `packages/` |

## Execution Context

- Execution mode: `1` (Full execution; user 2026-11-03)
- Transport: `cli`
- Orchestrator: `claude-code:claude-opus-5-5` (this session)
- Doc author: `claude-code:claude-opus-5-5`
- Doc reviewer: `none` (Standard tier, user roster: code reviewer only)
- Main executor (be): `claude:sonnet` (`claude -p`, `--max-budget-usd 5` per launch; user 2026-11-03)
- Parallel executors: fe `claude:sonnet` (`claude -p`, `--max-budget-usd 5` per launch)
- Code reviewer: `agy:gemini-3.8-flash-high` (plan mode, no-shell spec, L068)
- Review cap: 5
- Finish: `push + draft PR + CI check` (update PR #193 on the same branch)
- GitHub tracking: `no`
- Team mode: `solo`
- Contract SHA: `n/a` (no contract change)
- Fork SHA: `95f2a1ae`
- Base commit: `95f2a1ae`
- Environment per track: be → dev `flamboyan_stocktpl_be`, test `flamboyan_stocktpl_be_test`, `REDIS_DB` 3, no API port; fe → Vitest only, no database, no Redis

## Ledger

Format and writer: `docs/ai-development-flow.md` §7.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| probe | O3 | claude:sonnet (2.1.316) | 95f2a1ae → (throwaway) | worker probe in /tmp worktree | 0 | both commits, bun 1.3.14, pg_isready, PONG; 3 `env DATABASE_URL=*` allow rules rejected by the CLI and dropped |
| launch | T1–T2 | claude:sonnet | 95f2a1ae → 4962275a | `claude -p … --max-budget-usd 5 < spec-be.md` | 0 | `/tmp/stock-import-wide/out-be.md`; RED `template is not a function`, 404 → GREEN 109 pass; checkpoint, security OPEN F1–F3 |
| launch | T3–T4 | claude:sonnet | 95f2a1ae → 5b4cbd21 | `claude -p … --max-budget-usd 5 < spec-fe.md` | 0 | `/tmp/stock-import-wide/out-fe.md`; RED → GREEN logic 8, ui 10; checkpoint, security PASS; worker skipped REQUIRED SKILL reads |
| security | fe | claude-code:claude-opus-5-5 | 5b4cbd21 | orchestrator check of diff and tests | – | O-F1 low: 2 added `as any` casts in tests → accepted |
| continuation | fe | claude:sonnet | 5b4cbd21 → 81287d34 | `claude -p … < spec-fe-cont.md` | 0 | casts → `as never`; conventions 0 error, arch 10, typecheck clean, logic 8, ui 10; succeeded |
| security | be | claude-code:claude-opus-5-5 | 4962275a | dispositions | – | F1 accepted (formula escape round trip); F2 rejected (global limiter `app.ts:78-89`); F3 deferred (risk); O-F2 cosmetic accepted |
| continuation | be | claude:sonnet | 4962275a → 884872d6 | `claude -p … < spec-be-cont.md` | 0 | F1 RED 2 fail → GREEN 113 pass; conventions 0, arch 23, typecheck clean; evidence Status PASS; succeeded |
| merge | O7 | claude-code:claude-opus-5-5 | 95f2a1ae → 6ba92fe6 | `git merge --no-ff` be, fe | 0 | no conflict |
| docs | T5 | claude-code:claude-opus-5-5 | 6ba92fe6 → (this commit) | `bun run --cwd apps/api postman:validate`; `git diff --check` | 0 | JSON valid; README, frontend-integration, Postman, UIT U22a–U22c |
| verify | O7 baseline | claude-code:claude-opus-5-5 | 4539194f | api gate; web gate; web test:ui; check:parity --strict; check:security; api test (full) | 0 / 0 / 0 / 0 / 0 / 1 | gates green; ui 1306; security PASS 40 files; full API 4388 pass, 1 fail = N1 arch timeout under parallel load, `check:arch` alone 23 pass (no lesson: L-memory known, see precommit note) |
| review | CODE r1 | agy:gemini-3.8-flash-high | 4539194f | `agy --mode plan … < spec-tpl-r1.md` | 0 | `docs/reviews/2026-11-03-stock-import-template-code-branch-r1.md` APPROVED, no findings |
