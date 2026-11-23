# Plan: Purchase tracking forms in a Sheet

Date: 2026-11-23 · Branch: `feature/purchase-tracking-sheet-forms` (flow §2.0) · Tier: Fast · Job: feature
Modules: [purchase/tracking](../modules/purchase/tracking/README.md), [purchase/receipt-flow](../modules/purchase/receipt-flow/README.md)

## Brief

- Goal: the shipment form is a full page with a wide, sparse layout, and "Metode" is free text.
  The user wants both tracking forms in a right-side `Sheet`.
- Expected result: on the PO tracking detail, `Tambah Pengiriman`, `Ubah`, and `Lihat` open a
  shipment `Sheet`; `Tandai Tiba` opens an arrival `Sheet`. "Metode" is a select with fixed
  options and `Lainnya`. Tanggal Kirim and ETA show a short help text.
- Non-goals: no change to `@erp/shared`, the API, the save flow, the stale and conflict logic,
  the over-shipment and correction reason rules, or the arrival fields. The user confirmed the
  flow is correct.

## Design

- Approach: move `TrackingShipmentFormBody` into `tracking-shipment-sheet.tsx`, opened from local
  state in the detail page (user choice 2026-11-23: no URL). Delete the routes
  `$poSlug/shipments/new.tsx` and `$poSlug/shipments/$shipmentSlug.tsx`; regenerate `routeTree.gen.ts`.
- Sheet layout: `side="right"`, `sm:max-w-2xl` (shipment) and `sm:max-w-lg` (arrival).
  `SheetHeader` with `SheetTitle` and `SheetDescription` (DS-A04). Scroll body; footer stays
  visible with `Batal` and one primary action (DS-F, one primary per dialog). Fields use two
  columns at `sm` and one column on a phone (DS-O01).
- Close with a changed draft asks `Buang perubahan?` through the existing `ConfirmDialog`
  (replaces `useBlocker`). A save in flight blocks close, like the arrival dialog today.
- Metode (N1): select with `Laut (SEA)`, `Udara (AIR)`, `Darat (Truk ekspedisi)`, `Kurir`,
  `Diambil sendiri`, `Lainnya`. The stored text is the option label (wire: text, max 30).
  `Lainnya` shows an input for the text. A saved value outside the list opens as `Lainnya` with
  that text. Use the `SelectForm` wrapper (DS-O02: 2 to 12 options).
- Help text (BR22, BR30): Tanggal Kirim → `Isi saat supplier mengonfirmasi barang dikirim. Kosong = belum dikirim.`
  ETA → `Perkiraan tiba dari supplier atau ekspedisi. Lewat ETA tanpa tiba = terlambat.`
- Update `docs/modules/purchase/tracking/ui.md` → Shipment page and
  `docs/modules/purchase/receipt-flow/ui.md` → Tandai Tiba dialog to say `Sheet`.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | form | `apps/web/src/features/purchase/tracking/tracking-form.schema.ts`, `apps/web/src/features/purchase/tracking/tracking.labels.ts`, `apps/web/src/test/purchase/tracking/tracking-form.test.ts` | `frontend-forms`, `frontend-testing` | `bun run --cwd apps/web test:logic src/test/purchase/tracking/tracking-form.test.ts` (new Metode cases fail first: preset value, `Lainnya` text, saved value outside the list, empty `Lainnya` error) | – |
| T2 | fe | FE | ui | `apps/web/src/features/purchase/tracking/components/tracking-shipment-sheet.tsx` (from `tracking-shipment-form.tsx`), `components/tracking-detail.tsx`, `components/tracking-shipments-section.tsx`, delete `apps/web/src/app/(application)/purchase/tracking/$poSlug/shipments/new.tsx` and `$shipmentSlug.tsx`, `apps/web/src/routeTree.gen.ts`, tests `tracking-shipment-form.test.tsx` (rename to `tracking-shipment-sheet.test.tsx`), `tracking-detail.test.tsx`, `tracking-routes.test.ts`, `tracking-shipments-arrival.test.tsx`, `docs/modules/purchase/tracking/ui.md` | `frontend-design`, `frontend-ui`, `frontend-forms`, `frontend-testing` | `bun run --cwd apps/web test:ui src/test/purchase/tracking` and `bun run --cwd apps/web test:logic src/test/purchase/tracking`, then `visual: PO tracking detail → Tambah Pengiriman, Ubah, Lihat` | T1 |
| T3 | fe | FE | ui | `apps/web/src/features/purchase/tracking/components/tracking-arrival-sheet.tsx` (from `tracking-arrival-dialog.tsx`), `components/tracking-shipments-section.tsx`, test `tracking-arrival-dialog.test.tsx` (rename to `tracking-arrival-sheet.test.tsx`), `docs/modules/purchase/receipt-flow/ui.md`. Hand-off: commit, then report to the main session for review and `frontend-verify` | `frontend-ui`, `frontend-testing` | `bun run --cwd apps/web test:ui src/test/purchase/tracking`, `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate`, `bun run --cwd apps/web build`, then `visual: Tandai Tiba sheet` | T2 |

N1: keep the form field `transport_method` as the wire value. A form-only field (for example
`transport_choice`) holds the select value through `.extend()`; the converter writes the label or
the `Lainnya` text into `transport_method`. The wire schema stays the authority for the 30-char bound.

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
| build | T1 | codex:gpt-6-luna | `f3ac18641` → `4f6018f6d` | `bun run --cwd apps/web test:logic src/test/purchase/tracking/tracking-form.test.ts` | 0 | RED: 3 Metode cases failed; GREEN: 47 tests passed; no lesson |
| build | T2 | codex:gpt-6-luna | `4f6018f6d` → `9c33b694a` | `bun run --cwd apps/web test:ui src/test/purchase/tracking` + `bun run --cwd apps/web test:logic src/test/purchase/tracking` | 0 | UI: 216 passed; logic: 296 passed; visual check left to user; no lesson |
| build | T3 | codex:gpt-6-luna | `9c33b694a` → `b708db010` | `bun run --cwd apps/web test:ui src/test/purchase/tracking` + `bun run --cwd apps/web test:logic src/test/purchase/tracking`; frontend gate; web build | 0 | UI: 216 passed; logic: 296 passed; gate: 413 files and 3,619 tests passed; build: 0; visual check left to user; no lesson |
| review | CODE r1 | claude:opus | `b708db010` | diff review + browser :3011 | – | 2 medium (M1 transport error hidden, M2 legacy `SEA` rewrite), 4 low, 2 visual low; all fixed |
| fix | r1 | codex:gpt-6-luna | `dc12c8860` → `3a35e0dc7` | web gate, `test:ui`, build | 0 | 5 tests added; re-review and browser check passed |
| verify | all | claude:opus | `HEAD` | `frontend-verify` full gate | 0 | see Record |

## Record

Frontend verification on `HEAD` (claude:opus, 2026-11-23): `bun run --cwd apps/web check` 0 errors, 2 warn in untouched files, arch 10 passed, tsc 0; `test:logic` 413 files, 3,625 passed; `test:ui` 271 files, 2,596 passed; `build` passed; route tree tracked and clean; `verify-greps --include-ui` no hit (728 added lines); `check:security` PASS (33 changed files, evidence `docs/reviews/2026-11-23-purchase-tracking-sheet-forms-fe-security.md`); `bun audit` skipped, no dependency change. Browser: shipment sheet, arrival sheet, tracking detail, and PO detail checked on a dev server of this worktree (:3011).

QA report: n/a — Fast tier, presentation change on existing screens; visual evidence in the ledger

Lessons: L252 (dev port of another worktree), L253 (OS dark mode leak); `lessons.ts check` ok
