# Plan: Purchase PO list layout (one category, flow tabs)

Date: 2026-12-02 · Branch: `bugfix/purchase-po-list-layout` (flow §2.0) · Tier: Bug · Job: bugfix
Modules: [purchase](../modules/purchase/README.md)

## Brief

- Goal: the main PO list stacks one "Kebutuhan dari WO" card per category on "Semua kategori", and the "Draf & WO" tab shows two month pickers.
- Expected result: the list always shows one category. Each tab shows one list with one period. The tabs follow the purchase flow.
- Non-goals: no API, `@erp/shared`, or permission change. No tab counts. No change to the candidate table, the detail page, or the wizard steps; only the wizard exit target changes.

## Design

- Symptom (screenshot 2026-12-02): with read access to three categories and no `category` in the URL, "Draf & WO" renders three WO cards (`apps/web/src/features/purchase/po/components/index.tsx:166`), then "Draf PO" with a second month picker.
- Cause: the documented "Semua kategori" option (`docs/modules/purchase/flow-simplify/ui.md:49`, `:53`) and AC29 (two sections in one tab).
- User decision 2026-12-02: remove "Semua kategori". The default category is the first readable one (Fragrance → Impor → Lokal, `firstReadablePurchaseOrderCategory`). Split "Draf & WO" into two tabs.
- Tabs: Kebutuhan WO | Draf | Menunggu Persetujuan | Terbuka | Selesai | Dibatalkan | Semua. No `status` and no `scope` opens Kebutuhan WO; `status=DRAFT` opens Draf.
- Route: `beforeLoad` redirects a URL without `category` to the first readable category. The loader skips the PO feed on Kebutuhan WO.
- Page: category switch without "Semua kategori" (hidden for one readable category). Kebutuhan WO shows one card. "Buat PO dari WO" switches to Kebutuhan WO. Remove "Ke Draf PO" and the section focus logic.
- "Buat PO Manual": a draftable current category opens the wizard. Otherwise the category dialog opens (no silent switch, unchanged rule).
- Legacy `/purchase/candidates/*` links open Kebutuhan WO. The wizard exit without a draft opens Draf.
- Wording: the empty WO card says "periode ini", not "bulan ini", because the user picks the period.
- Fiori: list report with an icon tab bar for lifecycle views; one filter area per tab; one primary action ("Buat PO") in the header (DS-F01, DS-B01; `frontend-design` → list-and-table "Views and tabs").
- Risk: a reader of several categories now switches category to see all pending POs. The approval inbox `/purchase/po/approvals` stays cross-category.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | route, logic | `po-list-tabs.ts`, `app/(application)/purchase/po/index.tsx`, `app/(application)/purchase/candidates/*/index.tsx`, `po-wizard-page.tsx` + tests `po-list-tabs.test.ts`, `po-list-search.test.ts`, `routes.test.ts` | `frontend-route` | `bun run --cwd apps/web test:logic -- src/test/purchase/po` (new cases fail first) | – |
| T2 | fe | FE | components | `components/index.tsx`, `components/po-list-header.tsx`, `candidates/components/candidates-list.tsx` + `po-list-page.test.tsx` | `frontend-ui` | `bun run --cwd apps/web test:ui -- src/test/purchase/po` (new cases fail first) | T1 |
| T3 | docs | SA | module docs | `docs/modules/purchase/flow-simplify/ui.md`, `docs/modules/purchase/flow-simplify/README.md` (AC29, AC30) | `module-documentation` | Read the delta against the code | T2 |

## Execution Context

- Plan approved: user, 2026-12-02 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline. When the Main executor is not this session, hand the plan mini to that
  executor's session; it runs inline there. A plan mini never goes to the `orchestrator`
- Main executor: claude:opus-5.5 (this session)
- Code reviewer: codex:gpt-6-luna medium
- Review cap: 5
- Finish: stop before push
- Team mode: solo
- Positions: SA=Mikael Aditya N; ARC=Mikael Aditya N; BE=n/a; FE=Mikael Aditya N; QA=Mikael Aditya N

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|

## Record

Bug: with read access to several categories, `/purchase/po` opened "Semua kategori". "Draf & WO" then stacked one "Kebutuhan dari WO" card per category, then "Draf PO" with a second month picker (screenshot 2026-12-02).
Root cause: documented design, not a code slip — "Semua kategori" rendered one card per readable category (`apps/web/src/features/purchase/po/components/index.tsx:166` at `5ce609929`), and AC29 put two lists with two periods in one tab (`docs/modules/purchase/flow-simplify/ui.md:43`, `:53`). Evidence: the old tests "Semua kategori shows one card per readable category" and "Draf & WO shows two sections".
Fix: the route redirects a URL without a category to the first readable category (`requirePurchaseOrderListCategory`); the page has no "Semua kategori"; "Draf & WO" became the tabs "Kebutuhan WO" and "Draf"; the loader skips the PO feed on Kebutuhan WO; legacy candidate links open Kebutuhan WO; the wizard exit opens Draf; the empty WO card says "periode ini" (7e0d81327, docs 8f6ff3d4a).
Test: `routes.test.ts` "index route without a category redirects to the first readable category" and "index loader prefetches no PO feed on the Kebutuhan WO tab"; `po-list-tabs.test.ts` "lists the seven tabs"; `po-list-page.test.tsx` "an empty URL selects Kebutuhan WO", "without a category in the URL, the first readable category shows, never all of them" — 10 logic and 13 UI cases failed before the fix and pass after.
Verification: `bun run --cwd apps/web test:ui -- src/test/purchase/po` → 53 files, 675 tests passed. `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` → conventions 0 error (1 pre-existing F005 warn in integration-client), arch 10 passed, typecheck clean, logic 464 files / 4208 tests passed. The full gate follows in `branch-finish` §2.
Security: none — checked route guard order, redirect targets, no storage, no HTML rendering, no mutation change (`docs/reviews/2026-12-02-purchase-po-list-layout-fe-security.md`). `check:security` → security-quality: PASS (21 changed files, 1 security scope(s)).
Review: PENDING
Related risks: a reader of several categories switches category to see all pending POs of the list; `/purchase/po/approvals` stays cross-category.

QA report: n/a — Bug tier, solo

Lessons: PENDING
