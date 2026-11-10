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
  `FU09`, the `frontend-ui` data-table reference and checklist, and lesson `L096`.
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
  `apps/web/src/test/conventions/` (`f007`). `F007` is the last id.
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
| T5 | fe | tests | `apps/web/scripts/conventions/f008-column-label.ts`, `apps/web/scripts/check-conventions.ts`, `apps/web/src/test/conventions/f008.test.ts` | `frontend-testing`, `frontend-dev-flow` | FU09, F008 (new) | `bun run --cwd apps/web test:logic src/test/conventions/f008.test.ts` (fails first); `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` exits 0 with zero `F008` violations | T2, T3, T4 |
| T6 | docs | docs | `.agents/skills/frontend-dev-flow/references/rules.md`, `.agents/skills/frontend-ui/references/data-table.md`, `.agents/skills/frontend-code-review/` (only if it lists rule ids), `docs/lessons/L096-column-settings-label.md`, `docs/lessons/README.md` | `lessons-learned`, `frontend-dev-flow` | FU09, F008 | `bun run check:workflow`; links resolve; `lessons-learned` `check` passes; runs before the last CODE review | T5 |

Notes (only decisions a skill template cannot show):

- N1: `F008` flags an object literal that has an `id` or `accessorKey`, a `header` that is not a
  string literal, no `columns` property (group column), an id other than `select`, and no
  `meta.label` string. It scans `apps/web/src/features/**` and `apps/web/src/components/**`,
  not tests. A string `header` needs no label.
- N2: The label is the main header text exactly as the table shows it, in the same language.
  A header with a second line or a badge uses the first line only.
- N3: A leaf column under a group header uses "<group> · <leaf>" when the leaf text alone
  repeats in the same table (example: two "Qty" columns).
- N4: A column the user cannot hide still gets a label; the panel lists it with a disabled box.
- N5: Skill and rule edits (T6) apply to new agent sessions only (L013). Launch the CODE
  reviewer after the T6 commit.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| fe | `claude:claude-fable-5-2` (this session) | `bugfix/column-settings-label` | `apps/web/src/components/ui/table/`, column definition files under `apps/web/src/features/**` and `apps/web/src/components/**`, `apps/web/src/test/components/table/`, `apps/web/src/test/conventions/`, `apps/web/scripts/conventions/`, `apps/web/scripts/check-conventions.ts`; a test outside these paths only when it asserts a panel label (L055) | `apps/api/`, `packages/` |
| docs | plan owner (this session) | `bugfix/column-settings-label`, after T5 | `.agents/skills/frontend-dev-flow/references/rules.md`, `.agents/skills/frontend-ui/references/data-table.md`, `.agents/skills/frontend-code-review/`, `docs/lessons/`, `docs/reviews/`, this plan's ledger | `apps/*/src/`, `packages/` |

## Execution Context

- Execution mode: `PENDING`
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
- Base commit: `PENDING`
- Environment per track (development database, test database, `REDIS_DB` index, API port, Vite port): `PENDING`

## Ledger

Format and writer: `docs/ai-development-flow.md` §7.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
