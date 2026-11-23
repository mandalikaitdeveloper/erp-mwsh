# Plan: Purchase tracking detail as a Fiori object page

Date: 2026-11-23 · Branch: `feature/purchase-tracking-sheet-forms` (flow §2.0) · Tier: Fast · Job: feature
Modules: [purchase/tracking](../modules/purchase/tracking/README.md)

Runs after [the sheet forms plan](2026-11-23-purchase-tracking-sheet-forms.md) T3: both plans write
`tracking-detail.tsx` and `tracking-shipments-section.tsx`.

## Brief

- Goal: the PO tracking detail does not follow the object page pattern of `docs/DESIGN.md`
  (DS-F03, DS-F06, DS-C08). Browser check on 2026-11-23, `PO-202611-0016`:
  - The status is not beside the title. The title adds "· Pelacakan PO". The topbar shows "ERP > ERP" (no `usePageTitle`).
  - Key facts sit in a grey box with wide gaps. Totals are one long sentence ("Dipesan … · Dikirim …").
  - Three sections have no section navigation and no card frame. The items table has a large empty area under its one row.
  - Shipment status pills are all neutral grey, also "Dikirim" and "Tiba".
  - "Riwayat Perubahan" shows internal noise: `revision: 1 → 2`, ISO dates `2026-11-23`.
- Expected result: the detail looks and behaves like the PO detail (`/purchase/po/$slug`): sticky header
  with back link, PO number + status pills, supplier line, one primary action, section anchors;
  KPI tiles; each section in a card; readable history.
- Non-goals: no change to `@erp/shared`, the API, queries, permissions, the production dialog
  logic, or the sheets of the first plan. No change to the shared `DataTable` (its pin icons are global).

## Design

- Floorplan: object page (DS-F03). Reference: `apps/web/src/features/purchase/po/components/po-detail-header.tsx`.
- DRY: the header pattern appears a second time, so move it to `apps/web/src/components/layout/object-page.tsx`
  (`ObjectPageHeader`, `ObjectPageSection`; props: back link, title, status nodes, subtitle, actions, sections).
  `PoDetailHeader` and `PoDetailSection` become thin wrappers; their behavior and tests stay.
- Header: `PO-202611-0016` + `PurchaseOrderStatusBadge` + `PurchaseOrderPaymentStatusBadge`; subtitle
  `Supplier · Kategori`; mode note ("Hanya baca", correction text) under it; action `Tambah Pengiriman`.
  Anchors: `Item PO`, `Pengiriman`, `Riwayat Perubahan`. `usePageTitle("Pelacakan PO")` on list and detail.
- KPI tiles per unit from `detail.totals`: Dipesan, Dikirim, Sisa Kirim, Diterima (`InfoTile` or the PO KPI card style), `tabular-nums`.
- Notes (`tracking_available`, `shipment_data_available`) use `Alert` (DS-M01, page status).
- Sections in `Card` with a title row, like the PO detail. Remove the empty area under short tables in `TrackingDataTable` without a shared change; ask first if a shared change is needed.
- Shipment status pills by DS-C08: Belum dikirim and ETA belum diisi → neutral; Dikirim → info;
  Tiba → success; Terlambat → warning. Labels stay in `tracking.labels.ts`.
- History: hide the `revision` line; dates as `23 Nov 2026` (`date-fns` locale `id`, DS-T03).

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | ui | `apps/web/src/components/layout/object-page.tsx` (new), `apps/web/src/features/purchase/po/components/po-detail-header.tsx`, `apps/web/src/features/purchase/tracking/components/tracking-detail.tsx`, `components/tracking-list.tsx` (page title only), `components/tracking-items-table.tsx` (totals move to KPI tiles), tests `apps/web/src/test/purchase/tracking/tracking-detail.test.tsx` and the PO header tests that exist | `frontend-design`, `frontend-ui`, `frontend-testing` | `bun run --cwd apps/web test:ui src/test/purchase` then `visual: PO tracking detail desktop and 390px` | sheet plan T3 |
| T2 | fe | FE | ui | `apps/web/src/styles.css` (N1), `apps/web/src/features/purchase/tracking/components/tracking-data-table.tsx`, `components/tracking-shipments-section.tsx`, `components/tracking-changes-section.tsx`, `components/tracking-items-table.tsx`, `tracking.labels.ts`, tests `tracking-shipments-arrival.test.tsx`, `tracking-detail.test.tsx` | `frontend-ui`, `frontend-testing` | `bun run --cwd apps/web test:ui src/test/purchase/tracking` then `visual: Item PO, Pengiriman, Riwayat Perubahan cards` | T1 |
| T3 | fe | FE | ui | `apps/web/src/features/purchase/tracking/tracking-change.ts`, `apps/web/src/test/purchase/tracking/tracking-change.test.ts`, `docs/modules/purchase/tracking/ui.md` (PO tracking detail wireframe). Hand-off: commit, then report to the main session for review and `frontend-verify` | `frontend-testing`, `frontend-ui` | `bun run --cwd apps/web test:logic src/test/purchase/tracking/tracking-change.test.ts` (new cases fail first: no revision line, `23 Nov 2026` date), then `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate`, `bun run --cwd apps/web test:ui`, `bun run --cwd apps/web build` | T2 |

N1: an OS in dark mode activates the `dark:` utilities of the shadcn primitives (Tailwind 4 reads
`prefers-color-scheme` by default), so `Textarea` and the date picker turn grey in a light-only UI. Add
`@custom-variant dark (&:where(.dark, .dark *));` to `styles.css`. No `.dark` class is set, so every
screen stays light. This is not dark mode work. User decision 2026-11-23: fix on this branch. Remove the
`className="bg-background"` workaround on the shipment textarea in the same commit.

## Execution Context

- Plan approved: user, 2026-11-23 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline. When the Main executor is not this session, hand the plan mini to that
  executor's session; it runs inline there. A plan mini never goes to the `orchestrator`
- Main executor: codex:gpt-6-luna effort high (user, 2026-11-23)
- Code reviewer: claude:opus (this session; another model family than the executor)
- Review cap: 3
- Finish: stop before push
- Team mode: solo
- Positions: SA=Mikael Aditya N; ARC=Mikael Aditya N; BE=n/a; FE=Mikael Aditya N; QA=Mikael Aditya N

## Ledger

Format: `docs/ai-development-flow.md` §7. Each position adds a `self-review <code>` row before
its hand-off.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| build | T1 | FE:codex:gpt-6-luna | `3a35e0dc7` → `b999652fb` | `bun run --cwd apps/web test:ui src/test/purchase --reporter=dot` | 0 | 52 files, 817 tests passed; PO and tracking object page header tests retained |
| build | T2 | FE:codex:gpt-6-luna | `b1224db73` → `43a6e23e9` | `bun run --cwd apps/web test:ui src/test/purchase/tracking --reporter=dot`; `bun run --cwd apps/web check:arch` | 0 | 7 files, 219 tests and 4 arch files, 10 tests passed; browser verification skipped — user runs visual check |
| build | T3 | FE:codex:gpt-6-luna | `93c2d7707` → `4377dee99` | `bun run --cwd apps/web test:logic src/test/purchase/tracking/tracking-change.test.ts`; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate`; `bun run --cwd apps/web test:ui`; `bun run --cwd apps/web build` | 0 | Logic 23 tests, gate 413 files/3,624 tests, UI 271 files/2,595 tests; build passed; browser verification skipped — user runs visual check |
| review | CODE r2 | claude:opus | `52ba9e062` | diff review + browser :3011 | – | 1 medium (PO back link icon lost), 7 low; all fixed |
| fix | r2 | codex:gpt-6-luna | `52ba9e062` → `3cdcfacec` | web gate, `test:ui`, build | 0 | 2 tests added; re-review and browser check passed |
| verify | all | claude:opus | `HEAD` | `frontend-verify` full gate | 0 | see Record |

## Record

Frontend verification on `HEAD` (claude:opus, 2026-11-23): `bun run --cwd apps/web check` 0 errors, 2 warn in untouched files, arch 10 passed, tsc 0; `test:logic` 413 files, 3,625 passed; `test:ui` 271 files, 2,596 passed; `build` passed; route tree tracked and clean; `verify-greps --include-ui` no hit (728 added lines); `check:security` PASS (33 changed files, evidence `docs/reviews/2026-11-23-purchase-tracking-sheet-forms-fe-security.md`); `bun audit` skipped, no dependency change. Browser: shipment sheet, arrival sheet, tracking detail, and PO detail checked on a dev server of this worktree (:3011).

QA report: n/a — Fast tier, presentation change on an existing screen; visual evidence in the ledger

Lessons: L253 (OS dark mode leak); `lessons.ts check` ok
