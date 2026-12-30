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
| Baseline | T1–T3 | codex:gpt-6 | 001cadf91 | bun run --cwd apps/web gate and test:ui src/test/purchase | 0 | 2,242 Purchase UI tests passed, including 648 Tracking tests. |
| Presentation | T1 | codex:gpt-6 | 001cadf91 → 0f62c2c8d | bun run --cwd apps/web test:ui tracking-delivery-list | 0 | All 45 tests passed. Cards retain both shipments of one PO, the search context and QC flags. |
| Presentation | T2 | codex:gpt-6 | 0f62c2c8d → 80f0747af | bun run --cwd apps/web test:ui purchase/tracking | 0 | 650 passed. Two tests now open the activity and verify the ordered values in the comparison table. |
| Presentation | T3 | codex:gpt-6 | 80f0747af → cf0204de3 | bun run --cwd apps/web test:ui purchase/tracking | 0 | 650 passed. Retained the save variant, long-name wrapping and receipt locks. |
| Accessibility | T3 | codex:gpt-6 | cf0204de3 → b5ebe7e80 | bun run --cwd apps/web test:ui purchase/tracking | 0 | The Escape test failed first. All 651 passed after restoring focus. Hide shipment pagination for a single page. |
| Browser | T1–T3 | codex:gpt-6 | b5ebe7e80 | Local Chromium delivery-layout, delivery-focus and delivery-adaptive | 0 | Tested ten viewport sizes. Search, selected tab, category, quantity, history expansion and keyboard return survived layout changes. |
| Security | T1–T3 | codex:gpt-6 | b5ebe7e80 → 023667c8e | check:security, verify-greps --include-ui, check-parity.ts --strict | 0 | Passed. See the [security record](../reviews/2026-12-30-po-delivery-layout-fe-security.md). |
| Follow-up | T2 | codex:gpt-6 | 023667c8e → 84e5392d3 | bun run --cwd apps/web test:ui purchase/tracking | 0 | 651 passed. The user requested a clearer edit action. Confirmed full labels, icons, touch size and the existing shipment target. |
| Self-review FE | T1–T3 | codex:gpt-6 | 84e5392d3 | verify-greps --include-ui and check-parity.ts --strict | 0 | No new control, color or module violations. Local Chromium confirmed the shipment action at four widths. |
| Mobile follow-up | T2 | codex:gpt-6 | 07a70569a → 863c5de14 | web check and test:ui purchase/tracking --maxWorkers=2 | 0 | Two new assertions failed before the change. All 654 Tracking UI tests passed afterward. |

## Record

Local baseline screenshots: `.design-board/qa/po-audit-1216/delivery-before-*.png`. No shipment changes submitted.

The local browser session used the Developer account. It opened an existing shipment without submitting changes.
Screenshots stay in the ignored local audit directory beside the baseline. The matching files use the delivery-after prefix.
The desktop list keeps all eleven columns. The last columns can scroll within the table.
Cards replace rows below 1,024 px. The shipment panel fit each width from 320 to 1,440 px.
The browser verified the edit path. Component tests covered create, read-only access, receipt locks and uncertain writes.

The local comparison at .design-board/po-delivery-comparison.html shows 17 matching screenshot pairs in this workspace.
The comparison stays outside version control.

## Verification

- The web gate passed at b5ebe7e80. All 13 architecture tests and 8,263 logic tests passed. Six existing skips matched the baseline.
- The full UI run started at cf0204de3 and finished during follow-up checks. All 7,997 tests in 529 files passed.
  The run used two workers. Host load at launch was 4.48, 6.12 and 6.23.
- After the action label update at 84e5392d3, all 651 Tracking UI tests passed. The web check passed, including typecheck.
  Four existing warnings remain. The shipment form body exceeds the 400-line advisory limit.
- Strict parity and the frontend greps passed. The security scan passed at 02e4cf5af.
- No routes, configuration, dependencies or contracts changed in this task. Build and dependency audit did not apply.
- Local FE hand-off only. No remote issue, PR update or push.

QA report: n/a — Fast presentation change. No QA sign-off required for local hand-off.

Lessons: none — existing focus restoration and development toolbar spacing patterns covered the findings.

## T2 mobile follow-up

The user requested a more visible blue action on the shipment card.
Below 640 px, the edit button sits beside the reference and keeps the full accessible name.
One editable shipment uses the primary button. Multiple shipments use a light blue background, including on a partial last page.
Read-only access keeps the outlined view action. The shipment query and panel remain unchanged.
The reference block shrank from 139 to 87 px at 390 px. The touch target stayed 44 px high.
Local Chromium tested one shipment at 320, 390, 452, 639, 640, 768 and 1440 px.
It also checked two shipments at 320, 390, 768 and 1440 px. Focus returned to the second button after Escape.
The comparison at .design-board/po-delivery-mobile-comparison.html includes five matching pairs.
The browser did not save a shipment. No physical devices were tested.
The web check passed with four existing warnings. Strict parity passed.
