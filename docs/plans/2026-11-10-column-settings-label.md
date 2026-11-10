# Plan: column settings label

Date: 2026-11-10 · Branch: `bugfix/column-settings-label` (flow §2.0) · Tier: Standard
Modules: none (shared table primitive `apps/web/src/components/ui/table/`, used by every list screen)

## Change brief

The column settings panel ("Kolom" → "Urutan & Visibilitas") shows raw column ids such as
`recipe_safety_stock_avg`, `in_qc`, and `sales-history`. The table header shows a readable label.
The panel must show the same text as the table header.

Design note:

- Root cause: `column-settings.tsx:55` uses `columnDef.header` only when it is a string.
  Otherwise it shows `column.id`. A header with sort, tooltip, or badge is a function.
- Approach: add `label?: string` to the `ColumnMeta` augmentation in `data-table-grid.tsx`.
  The panel resolves the text in this order: `meta.label`, string `header`, `column.id`.
- Backfill: every leaf column with a non-string header gets `meta.label`. Discovery found 192
  function headers in 35 files under `apps/web/src/features/` and `apps/web/src/components/`.
- Guard: new machine rule `F008` (error) in `apps/web/scripts/conventions/`, new catalog rule
  `FU09`, the `frontend-ui` data-table reference and checklist, and lesson `L100`.
- Permissions: none. Data change: none. Contract change: none. Backend: none.
- User decisions (2026-11-10): label source `meta.label`; scope all tables; guard machine check
  plus skill plus lesson.

Codebase findings:

- `ColumnMeta` is augmented at `apps/web/src/components/ui/table/data-table-grid.tsx:11` with
  `headerClassName` and `getCellClassName`. No `label` field exists.
- `ColumnSettings` has no test. `data-table-grid.test.tsx` and
  `data-table-persistence.test.tsx` open the panel and click "Reset ke Default".
- `withMeta` helpers (`forecast/rm/components/recommendation-columns.tsx:237`,
  `forecast/components/forecast-group-colors.ts:13`) spread `column.meta`, so a label survives.
- Convention rules live one per file in `apps/web/scripts/conventions/` with a Vitest file in
  `apps/web/src/test/conventions/` (`f007`). `F007` is the last id. The runner reads the explicit registry
  `apps/web/scripts/conventions/index.ts:11`.
- No rule, skill text, or lesson covers column labels. `FU07` covers enum labels only.

Rejected: render `header()` inside the panel (sort buttons and tooltips appear in the list);
humanize the id (`in_qc` → "In Qc" differs from the header text).

Non-goals: CSV and print column labels, header text changes, column id renames, saved column
order and visibility (ids stay the same, so stored settings stay valid).

`ASSUMPTION`: no module docs change. The fix changes no module behavior, data, API, or screen
layout, so the last task updates the skill, the rule catalog, and the lesson instead.

## Tasks

| # | Track | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | ui | `apps/web/src/components/ui/table/data-table-grid.tsx`, `apps/web/src/components/ui/table/column-settings.tsx`, `apps/web/src/test/components/table/column-settings.test.tsx` | `frontend-ui`, `frontend-testing` | FU05, FU08, FU09 (new) | `bun run --cwd apps/web test:ui src/test/components/table/column-settings.test.tsx` (fails first: function header with `meta.label` shows the id); then `bun run --cwd apps/web test:ui src/test/components/table` | – |
| T2 | fe | ui | `apps/web/src/features/forecast/**` column files (11 files) | `frontend-ui` | FU08, FU09 | `bun run --cwd apps/web typecheck`; `visual: Forecast RM → Kolom` shows header text, no id | T1 |
| T3 | fe | ui | `apps/web/src/features/inventory/**` column files (10 files) | `frontend-ui` | FU08, FU09 | `bun run --cwd apps/web typecheck`; `visual: one inventory list → Kolom` | T1 |
| T4 | fe | ui | Column files in `apps/web/src/features/{outlet,purchase,master,suppliers,prodev,integration-client}/**` (13 files) and `apps/web/src/components/**` (1 file) | `frontend-ui` | FU08, FU09 | `bun run --cwd apps/web typecheck`; `bun run --cwd apps/web test:ui`; `visual: Safety Stock outlet → Kolom` | T1 |
| T5 | fe | tests | `apps/web/scripts/conventions/f008-column-label.ts`, `apps/web/scripts/conventions/index.ts` (registry), `apps/web/src/test/conventions/f008.test.ts` | `frontend-testing`, `frontend-dev-flow` | FU09, F008 (new) | `bun run --cwd apps/web test:logic src/test/conventions/f008.test.ts` (fails first; cases in N1); the same test file asserts that `rules` from `conventions/index.ts` contains the `F008` rule with severity `error` (see N6); `cd apps/web && bun scripts/check-conventions.ts --rule F008` exits 0; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` exits 0 | T2, T3, T4 |
| T6 | docs | docs | `.agents/skills/frontend-dev-flow/references/{rules,architecture,setup}.md`, `.agents/skills/frontend-ui/SKILL.md` (checklist), `.agents/skills/frontend-ui/references/data-table.md`, `.agents/skills/frontend-verify/SKILL.md` (error rule list), `.agents/skills/frontend-code-review/SKILL.md`, `docs/conventions/frontend-check-conventions.md`, `docs/lessons/L100-column-settings-label.md`, `docs/lessons/README.md` | `lessons-learned`, `frontend-dev-flow` | FU09, F008 | `bun run check:workflow`; links resolve; `lessons-learned` `check` passes; `grep -rn "F007" .agents AGENTS.md docs/conventions docs/testing docs/ai-development-flow.md` shows `F008` beside every active rule list (L005); runs before the last CODE review | T5 |

Notes (only decisions a skill template cannot show):

- N1: `F008` flags an object literal that has an `id` or `accessorKey` (shorthand `id` included),
  a `header` whose initializer is an arrow function or a function expression (a renderer), no
  `columns` property (group column), an id other than the literal `select`, and no `meta.label`
  property. A `header` that is a string literal, a template, or an identifier (`header: name`,
  `inventory/fg/stock/components/table/columns.tsx:22`) passes: the panel already shows it. The
  rule is syntactic; a `header` identifier that points to a function is not flagged (accepted
  gap, review covers it). It scans `apps/web/src/features/**` and `apps/web/src/components/**`,
  not tests. Test cases: renderer without label (flag), renderer with literal label, renderer
  with dynamic label (`meta: { label: name }`), dynamic string header, factory with shorthand
  `id`, group column, `select` column.
- N2: The label is the main header text exactly as the table shows it, in the same language.
  A header with a second line or a badge uses the first line only.
- N3: A leaf column under a group header uses "<group> · <leaf>" when the leaf text alone
  repeats in the same table (example: two "Qty" columns).
- N4: A column the user cannot hide still gets a label; the panel lists it with a disabled box.
- N6: The rule must be in the `rules` array of `conventions/index.ts`; `check-conventions.ts`
  imports only that registry. A file alone never runs. The registry assertion in
  `f008.test.ts` proves the registration; the rule's in-memory cases prove that it flags. No
  probe file: the runner reads only `src/**` under its working directory (`check-conventions.ts:25-26`).
- N5: Skill and rule edits (T6) apply to new agent sessions only (L013). Launch the CODE
  reviewer after the T6 commit.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| fe | `claude:claude-fable-5-2` (this session) | `bugfix/column-settings-label` | `apps/web/src/components/ui/table/`, column definition files under `apps/web/src/features/**` and `apps/web/src/components/**`, `apps/web/src/test/components/table/`, `apps/web/src/test/conventions/`, `apps/web/scripts/conventions/`; a test outside these paths only when it asserts a panel label (L055) | `apps/api/`, `packages/` |
| docs | plan owner (this session) | `bugfix/column-settings-label`, after T5 | `.agents/skills/frontend-dev-flow/references/`, `.agents/skills/frontend-ui/`, `.agents/skills/frontend-verify/SKILL.md`, `.agents/skills/frontend-code-review/SKILL.md`, `docs/conventions/frontend-check-conventions.md`, `docs/lessons/`, `docs/reviews/`, this plan's ledger | `apps/*/src/`, `packages/` |

## Execution Context

- Execution mode: `1 = Full execution` (user, 2026-11-10; plan approved)
- Transport: `inline`
- Orchestrator: `none`
- Doc author: `claude:claude-fable-5-2`
- Doc reviewer: `codex` (default model, effort `high`)
- Main executor (fe): `claude:claude-fable-5-2`
- Parallel executors (fe, be-<module>, or `none`): `none`
- Code reviewer: `codex` (default model, effort `high`)
- Review cap: `3`
- Finish: `stop before push`
- GitHub tracking: `no`
- Team mode: `solo`
- Contract SHA: `n/a`
- Fork SHA (track worktrees start here): `n/a`
- Base commit: `6aaaa9cc` (`origin/main` after the 2026-11-10 rebase)
- Environment per track (development database, test database, `REDIS_DB` index, API port, Vite port): `fe` runs Vitest only; no Postgres, Redis, or port (`feature-execute` §2)

## Ledger

Format and writer: `docs/ai-development-flow.md` §7.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| review-PLAN-r1 | – | codex:gpt-6.1-sol (high) | a5a50f0a | `codex exec -s read-only` | REVISE, 2 medium | `docs/reviews/2026-11-10-column-settings-label-plan-r1.md` |
| review-PLAN-r2 | – | codex:gpt-6.1-sol (high) | d336d301 | `codex exec -s read-only` | REVISE, 1 medium | `docs/reviews/2026-11-10-column-settings-label-plan-r2.md` |
| review-PLAN-r3 | – | codex:gpt-6.1-sol (high) | a97d534f | `codex exec -s read-only` | APPROVED, 0 open | `docs/reviews/2026-11-10-column-settings-label-plan-r3.md` |
| verify | baseline | claude:claude-fable-5-2 | 69bb8b1e | `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate`; `test:ui src/test/components/table` | 0; 0 | 300 files, 2361 tests; 27 UI tests. First two runs failed until `prisma generate` and the API build ran in this new worktree (L024, known); no lesson |
| task | T1 | claude:claude-fable-5-2 | 69bb8b1e → 42491a84 | `bun run --cwd apps/web test:ui src/test/components/table/column-settings.test.tsx` (RED: 1 failed, label not found), then `test:ui src/test/components/table`; `typecheck` | 0 | 5 files, 30 tests; no lesson |
| task | T2 | claude:claude-fable-5-2 | 42491a84 → 0c356bdd | `bun run --cwd apps/web typecheck`; `test:ui src/test/forecast/components/index.test.tsx` | 0 | 30 tests. That test asserted the panel label `forecast-values`; it now asserts `Forecast` (L055). Backfill script first took a tooltip `title`; reverted and rerun with header text first (L100 Evidence). `visual:` not run: browser verification skipped — not requested |
| task | T3 | claude:claude-fable-5-2 | 0c356bdd → e7876cee | `bun run --cwd apps/web typecheck` | 0 | `visual:` not run: browser verification skipped — not requested; no lesson |
| task | T4 | claude:claude-fable-5-2 | e7876cee → ebeea1ed | `bun run --cwd apps/web typecheck`; `bun run --cwd apps/web test:ui`; `test:logic` | 0 | UI 1552 tests after the T2 test edit; logic 2361 tests. Outlet view grid uses `<outlet> · <date>` (N3). `visual:` not run: browser verification skipped — not requested; no lesson |
| task | T5 | claude:claude-fable-5-2 | ebeea1ed → 67444bc2 | `bun run --cwd apps/web test:logic src/test/conventions/f008.test.ts` (RED: module not found); `bun scripts/check-conventions.ts --rule F008`; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` | 0 | 8 tests; `0 error, 0 warn`; gate 2369 tests. The rule scans all production source under `src/`, wider than N1; no lesson |
| task | T6 | claude:claude-fable-5-2 | 67444bc2 → cdc7d75b | `lessons.ts check`; `bun run check:workflow`; `grep -rn "F001.F007"` over the agent docs | 0 | `lessons: ok (97 lessons)`; `workflow-check: 0 error`; grep empty. Added the missing `F007` row to `docs/conventions/frontend-check-conventions.md` beside `F008`. Lesson L100 |
| security | fe | claude:claude-fable-5-2 | cdc7d75b | `frontend-security-review` checklist on `6aaaa9cc..cdc7d75b`; `bun run check:security` | 0 findings; PASS | `docs/reviews/2026-11-10-column-settings-label-fe-security.md`; `security-quality: PASS (96 changed files, 2 security scope(s))` |
| verify | visual T3, T4 | claude:claude-fable-5-2 | 2d1c586d | Browser pane, `http://localhost:3001/inventory/rm` and `/suppliers` → Kolom; API from this worktree against the development database (user choice, no Prisma command), Redis `mandalika-redis` index 9 | pass | Daftar RM panel: BARCODE, NAMA, UOM, OTHERS, Z-Value, SUPPLIERS, DIPERBARUI, AKSI. Suppliers panel equals the 8 table headers. No raw id |
| verify | visual T2 | claude:claude-fable-5-2 | 2d1c586d | Browser pane, `http://localhost:3001/forecast/rm` | not run | `GET /api/app/forecast/settings` 500: column `forecast_settings.warehouse_safety_stock_percentage` is missing; the development database lacks the migrations that `main` added. Forecast screens need a migrated database |
| verify | visual T2 (rerun) | claude:claude-fable-5-2 | 4faa8010 | `bunx prisma migrate deploy` on the development database (user go-ahead, 9 pending migrations, no data-removing statement); Browser pane, `http://localhost:3001/forecast/rm?group=FFO` → Kolom | pass | Panel: Material, MOQ, Safety Stock, Net Stock, Di QC, Stok + Open PO, Sales History, LT, Needs Buy, Total Need, Rekomendasi, Open PO, Total Open PO, Qty WO, Koreksi, Status WO. Each equals the first line of its table header. Supersedes the `not run` row above |
| review-CODE-r1 | branch | codex:gpt-6.1-sol (high) | aa6e96ed | `codex exec -s read-only`, three slices | REVISE, 7 medium | `docs/reviews/2026-11-10-column-settings-label-code-branch-r1.md`; all accepted, fixes pending |
| task | review r1 fixes | claude:claude-fable-5-2 | ff5cdce3 → f294ecc1 | `test:logic src/test/conventions/f008.test.ts` (RED: 2 failed), `check-conventions --rule F008` (18 errors, then 0), `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate`, `bun run --cwd apps/web test:ui`, `lessons.ts check`, `check:workflow` | 0 | gate exit 0; UI 1552 tests; F008 `0 error`. Lesson L100 updated (shared pattern between fix and checker) |
| verify | visual r1 (c-F4) | claude:claude-fable-5-2 | f294ecc1 | Browser pane: `/outlet/sales/safety-stock`, `/prodev`, `/purchase/candidates/general-import` | not run | The signed-in account (Staff Purchasing) is redirected from Safety Stock outlet and Prodev (no access); its PO page shows no candidate table. Substitution for T4: Daftar RM and Suppliers (pass, above). These three screens rely on F008 and the unit tests |
| review-CODE-r2 | branch | codex:gpt-6.1-sol (high) | a9e78c48 | `codex exec -s read-only`, new session, fix diff `ff5cdce3..a9e78c48` | APPROVED, 0 open | `docs/reviews/2026-11-10-column-settings-label-code-branch-r2.md`; 1 low open (c-F4 visual substitution needs the user) |
| verify | final | claude:claude-fable-5-2 | 1d5ca6f6 | `check:bun`; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate`; `bun run --cwd apps/web test:ui`; `check:security`; `check:parity`; `check:workflow`; `check-commit-msg --range origin/main..HEAD`; `check-protected-branch --branch bugfix/column-settings-label` | 0 | gate: logic 2371 tests; UI 1552 tests; `security-quality: PASS`; parity `0 error`; `workflow-check: 0 error`; `commit-msg: 21 subject(s) ok` (1 length warning, T4). Backend gates not run: the diff has no `apps/api` or `packages/shared` change |
| verify | visual substitution (c-F4) | user | 0ad0840f | User approval in chat, 2026-11-10: "Setujui pengganti" | approved | Daftar RM, Suppliers, and Forecast RM replace the Safety Stock outlet check of T4. Closes CODE r2 F1 (low). Safety Stock outlet, Prodev, and PO candidates rely on F008 and the unit tests |
| task | rebase | claude:claude-fable-5-2 | 1f879643 → (rebased on `2082aeb8`) | `git rebase origin/main` after the user asked for the latest `main` | 0 | `main` added `L097`–`L099`; this lesson moves from `L097` to `L100` in the lesson file, `README.md`, `rules.md`, and this plan (earlier ledger rows edited to the new id). The PLAN r1 record keeps its text. Conflicts: `docs/lessons/README.md`, `rules.md` (lesson id only) |
| verify | push + draft PR | claude:claude-fable-5-2 | (rebased) → cacbcb3d | `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate`; `bun run --cwd apps/web test:ui`; `check:security`; `check:parity`; `check:workflow`; push; `gh.ts pr create --draft`; `gh.ts pr checks` | local 0; CI not run | Local: logic 2372 tests, UI 1553 tests, conventions `0 error, 2 warn` (F003: two column files at 404 and 403 lines). PR https://github.com/mandalikaitdeveloper/erp-flamboyan/pull/240. CI: all 5 `SOP Gate` jobs failed with 0 steps: "The job was not started because recent account payments have failed or your spending limit needs to be increased". Same failure on `main` at 10:11Z. No check ran |
| verify | visual after rebase | claude:claude-fable-5-2 | 388ea562 | Browser pane on `http://localhost:3001`: `/forecast/rm?group=FFO`, `/forecast/rm?group=TESTER`, `/master/charge-category`, `/master/unit`, `/purchase/po/approvals` → Kolom | pass, 1 note | FFO 16 labels, TESTER 23 labels, Jenis Biaya PO 6, Satuan UOM 3: all header text, no raw id. Approval PO: 5 labels plus one blank row. The `actions` column there has `header: ""`; the same form is in `po-list-table.tsx`, `po-item-view-table.tsx`, and `user/components/table/columns.tsx`. It was blank before this change; F008 does not cover an empty string header. `/warehouse` has no Kolom button |
| task | empty header labels | claude:claude-fable-5-2 | dbde208d → e7108ee2 | `test:logic src/test/conventions/f008.test.ts` (RED: 1 failed), `check-conventions --rule F008` (4 errors, then 0), `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate`, `bun run --cwd apps/web test:ui`, `check:workflow`, `lessons.ts check` | 0 | User go-ahead in chat ("Ya, perbaiki"). Four `actions` columns with `header: ""` get `meta.label` "Aksi"; F008 flags an empty string header. Logic 2373 tests; UI 1553 tests; conventions `0 error, 2 warn` (F003, unchanged). Code changed after CODE r2: a verification round follows; no lesson (covered by L100) |
