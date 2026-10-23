# Plan: Brand config per deployment (name and initial)

Date: 2026-10-23 · Branch: `feature/brand-config` (flow §2.0) · Tier: Standard
Modules: none (platform UI shell and print helpers in `apps/web`)

## Change brief

ERP has no built-in brand (`docs/product-context.md` → Product Identity). The web app still
hard-codes "Mandalika" in the shell and "ERP SYSTEM" in every print header. One repo serves
several deployments (for example Mandalika and Flamboyan), one brand per deployment and one
database per deployment. This change reads the brand from build-time env vars through one
module, `apps/web/src/lib/brand.ts`, and replaces every hard-coded brand string with it.

Design note:
- Approach: option C. Env vars now (`VITE_BRAND_NAME`, `VITE_BRAND_INITIAL`); the source can
  move to an API later without a change to the callers. A brand change needs a rebuild.
- Default when the env var is empty: neutral `ERP` and initial `E`, never a deployment name.
- Permissions: none. Data change: none. Contract change: none. Backend: none.
- Decision record: `docs/architecture/0004-brand-per-deployment.md` (T5), with one Mermaid
  dependency diagram.

Codebase findings (`docs/conventions/discovery.md` §5):
- Shell: `app/__root.tsx:30` (tab title), `components/providers/page-title.tsx:9,14`,
  `components/layout/sidebar.tsx:42,47`, `components/layout/topbar.tsx:59`,
  `features/auth/components/login-page.tsx:20,56`, `app/(application)/index.tsx:47`.
- Placeholders: `features/auth/components/login-form.tsx:70`,
  `features/outlet/components/outlet-form-dialog.tsx:143`.
- Print: `lib/utils/print-report.ts:68,230,235`, `components/ui/print-report.tsx:32,39`,
  `features/purchase/po/components/po-print.ts:99,228,233`,
  `features/purchase/po/candidates/candidates-print.ts:127,196`,
  `features/forecast/components/forecast-print.ts:134`. The other print files call the shared
  helper in `lib/utils/print-report.ts`.
- Env typing: `apps/web/src/types/env.d.ts`. Env template: `apps/web/.env.example`.
- `public/manifest.json` is sample content and no route links it.
- Backend `APP_NAME` (`apps/api/src/config/env.ts:5`) is not read anywhere. Out of scope.

Non-goals: logo and favicon (next plan), company address or tax ID in the print header,
several brands in one database (open decision in `AGENTS.md`), the `manifest.json` content,
the localStorage key `flamboyan.sidebar.collapsed` (a rename resets each user's sidebar
state), backend `APP_NAME`, seed data, legacy docs.

## Tasks

| # | Track | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | lib | `apps/web/src/lib/brand.ts`, `apps/web/src/types/env.d.ts`, `apps/web/.env.example`, `apps/web/src/test/lib/brand.test.ts` | `frontend-dev-flow`, `frontend-testing` | FT01, FS05 | `bun run --cwd apps/web test:logic src/test/lib/brand.test.ts` (fails first: env set → name and initial; env empty or blank → `ERP` / `E`; initial derived from name when only the name is set) | – |
| T2 | fe | ui | `app/__root.tsx`, `components/providers/page-title.tsx`, `components/layout/sidebar.tsx`, `components/layout/topbar.tsx`, `features/auth/components/login-page.tsx`, `features/auth/components/login-form.tsx`, `app/(application)/index.tsx`, `features/outlet/components/outlet-form-dialog.tsx` (all under `apps/web/src/`) | `frontend-ui` | FU01, FU02 | `bun run --cwd apps/web gate`; `rg -n -i "mandalika\|flamboyan" apps/web/src -g '!**/test/**'` shows only comments and the sidebar storage key; `visual: login page, sidebar, topbar, dashboard` | T1 |
| T3 | fe | ui | `lib/utils/print-report.ts`, `components/ui/print-report.tsx`, `features/purchase/po/components/po-print.ts`, `features/purchase/po/candidates/candidates-print.ts`, `features/forecast/components/forecast-print.ts`; tests `test/lib/print-report.test.ts`, `test/components/ui/print-report.test.tsx`, `test/purchase/po/candidates/candidates-print.test.ts`, `test/suppliers/print-supplier-list.test.ts`, `test/inventory/rm/rm-print.test.ts`, `test/inventory/fg/fg-print.test.ts`, a PO print test | `print-report`, `frontend-testing` | FS03 | Tests updated first to expect the brand name from `brand.ts` (red), then `bun run --cwd apps/web test:logic` and `test:ui` for those files; one test proves a brand name with `<` is escaped | T1 |
| T4 | fe | docs | `apps/web/README.md` (env var table), `.agents/skills/frontend-dev-flow/references/rules.md` (FS05 list of allowed public `VITE_*` values) | `frontend-dev-flow` | FS05 | var names match `env.d.ts` and `.env.example`; `bun run check:workflow` | T1 |
| T5 | docs | docs | `docs/architecture/0004-brand-per-deployment.md`, `docs/architecture/README.md` | `module-documentation` | – | links resolve; runs before the CODE review | T2, T3 |

Notes:
- N1 (T1): `brand.ts` exports one frozen object read once from `import.meta.env`. It trims
  values. The initial is the first letter of the name, uppercased, when `VITE_BRAND_INITIAL`
  is empty. No React context: the value is static per build, and print helpers run outside React.
- N2 (T3): the print header replaces `ERP SYSTEM` with the brand name: `<title> - <brand name>`
  and `<brand name> - AUTO GENERATED`. Every brand string in HTML goes through the existing
  `escapeHtml` / `escape` helper.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| fe | claude:opus-5.5 (this session) | `feature/brand-config` | the T1–T4 paths above (T4 includes one line in the FS05 row) | `apps/api/`, `packages/` |
| docs | claude:opus-5.5 (this session) | `feature/brand-config` | `docs/architecture/`, this plan's ledger | `apps/*/src/`, `packages/` |

## Execution Context

- Execution mode: 1 = Full execution (user, 2026-10-23)
- Transport: `inline`
- Orchestrator: `none`
- Doc author: `claude:opus-5.5`
- Doc reviewer: `none` (user choice 2026-10-23)
- Main executor (contract + be): `claude:opus-5.5`
- Parallel executors (fe, be-<module>, or `none`): `none`
- Code reviewer: `codex:GPT Sol`, effort medium
- Review cap: 3
- Finish: stop before push
- GitHub tracking: no
- Team mode: solo
- Contract SHA: `n/a`
- Fork SHA (track worktrees start here): `n/a`
- Base commit: `d6fe1b11` (main)
- Environment per track (development database, test database, `REDIS_DB` index, API port, Vite port): fe only, Vitest; no database, no Redis

## Ledger

Format and writer: `docs/ai-development-flow.md` §7.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
