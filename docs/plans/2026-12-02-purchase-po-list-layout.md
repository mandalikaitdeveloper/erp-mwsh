# Plan: Purchase PO list layout (one category, flow tabs)

Date: 2026-12-02 · Branch: `bugfix/purchase-po-list-layout` (flow §2.0) · Tier: Bug · Job: bugfix
Modules: [purchase](../modules/purchase/README.md)

## Brief

- Goal: the main PO list stacks one "Kebutuhan dari WO" card per category on "Semua kategori", and the "Draf & WO" tab shows two month pickers.
- Expected result: the list always shows one category. Each tab shows one list with one period. The tabs follow the purchase flow.
- Non-goals: no API, `@erp/shared`, or permission change. No tab counts. No change to the candidate table, the wizard, or the detail page.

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

QA report: n/a — Bug tier, solo

Lessons: PENDING
