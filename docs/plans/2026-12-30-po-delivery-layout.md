# Plan: PO Delivery layout

Date: 2026-12-30 · Branch: `refactor/po-approval-table` · Tier: Fast · Job: refactor
Modules: [Purchase tracking](../modules/purchase/tracking-simplify/ui.md)

## Brief

- Goal: Let Purchasing identify the shipment, ETA and delay without searching across a wide table.
- Expected result: Align the Delivery list, detail, history and shipment panel with PO Tracking on desktop, tablet and phone.
- Non-goals: Keep the API, grants, transactions, routes, input fields, validation, file operations and PO Tracking behavior unchanged.

## Design

Follow the [Delivery screens](../modules/purchase/tracking-simplify/ui.md#po-delivery-detail-purchasedeliveryposlug) and SAP Fiori List Report, Object Page and Object Cell guidance.
The 390 px baseline shows 322 px of a 1,662 px table. Reuse `TrackingResults` with one row or card per shipment.
Keep `Dalam Perjalanan` and `Semua`. Group `Pengiriman (n)`, `Cari nomor PO / No. Referensi / BL` and column settings in one toolbar.
Prioritize PO, supplier, reference, status, ETA and punctuality. Keep method, dispatch, duration, ATA and QC available.
Use aligned cards below 1024 px. Stack facts on phones. Preserve category, search, Reset, infinite loading and Back.
Reuse Tracking's compact detail header, unpinned totals by unit, item rows and three recent changes with access to full history.
Keep `Kirim` per eligible item. Group shipment dates, QC, Packing List and `Surat Jalan (data lama)` by shipment.
Keep Delivery sections separate from Tracking-only actions. Preserve `Tanpa referensi` and `PL Belum Ada`.
Align the shipment sheet fields and items. Keep one visible save action when editable and preserve focus, errors and close confirmation.
Use ERP tokens and shared UI components. Keep all changes local.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | UI · DS-F02, DS-G01–G06 | `apps/web/src/features/purchase/tracking/components/tracking-delivery-*.tsx` and `tracking-delivery-list.test.tsx` | `sap-fiori`, `frontend-design`, `frontend-ui`, `frontend-testing` | Run `bun run --cwd apps/web test:ui tracking-delivery-list`. Check both tabs, repeated PO numbers, pending search reset, errors, loading and return state. | – |
| T2 | fe | FE | UI · DS-F03, DS-O05 | `tracking-detail.tsx`, `tracking-item-*.tsx`, `tracking-shipments-section.tsx`, `tracking-shipment-card.tsx`, `tracking-changes-section.tsx` and related UI tests | `sap-fiori`, `frontend-design`, `frontend-ui`, `frontend-testing` | Run `bun run --cwd apps/web test:ui purchase/tracking`. Check units, document links, roles, history, item prefill, locked actions and Tracking parity. | T1 |
| T3 | fe | FE | UI · DS-F04, DS-B01 | `tracking-shipment-{sheet,form-body,items,documents,summary}.tsx`, related UI tests and security evidence | `sap-fiori`, `frontend-design`, `frontend-ui`, `frontend-forms`, `frontend-testing`, `frontend-security-review`, `frontend-verify` | Test add, edit, read-only and receipt locks with `bun run --cwd apps/web test:ui purchase/tracking`. Compare local screenshots at 320, 390, 768 and 1440 px without submitting. Run web gate, UI, parity and security. Hand off to the user before push. | T2 |

## Execution Context

- Plan approved: user, 2026-12-30 (Plan stop, flow §5)
- Execution mode: 1
- Transport: inline
- Main executor: codex:gpt-6
- Code reviewer: none
- Review cap: 0
- Finish: stop before push
- Team mode: team
- Positions: SA=n/a; ARC=Kujangga; BE=n/a; FE=Kujangga; QA=n/a

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|

## Record

Local baseline screenshots: `.design-board/qa/po-audit-1216/delivery-before-*.png`. No shipment changes submitted.

Verification: pending execution.

QA report: pending FE hand-off.

Lessons: pending verification.
