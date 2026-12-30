# Plan: PO detail layout

Date: 2026-12-30 · Branch: `refactor/po-approval-table` · Tier: Fast · Job: refactor
Modules: [Purchase](../modules/purchase/draft-po-management/ui.md)

## Brief

- Goal: Let buyers check the order and fix submission blockers from the PO detail.
- Expected result: Apply the approved Detail PO 01 mockup on desktop, tablet and phone.
- Non-goals: Keep the ERP shell, existing editor, submit confirmation, authorization, commands, data and payment rules.

## Design

Use the SAP Fiori Object Page with ERP tokens and responsive object cells. Follow DS-F03, DS-F06, DS-G03, DS-B01, DS-M01 and DS-A03.
L1 keeps the identifier, status, supplier and total together. Keep revision, periods, previous numbers and exchange rates available.
L2 shows the next eligible action and the requirements. Route editable fields to the existing editor. Preserve act-as restrictions.
Show five item columns at 768 px or wider. Stack labeled values on phones. Retain the full line table through disclosure.
L3 groups charges and terms before documents. Retain the decision, receipt, revision, history and payment controls.
L4 keeps SKU, units, source, quantity notes and accounting details available. Preserve server totals and discount signs.
Use section anchors with a compact chooser on phones. Keep focus, section links and a collapsible sticky header.
The approved mockup changes the [previous section order](../modules/purchase/transaction-control/ui.md). Keep the existing cancelled summary.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | Layout | `apps/web/src/features/purchase/po/components/po-detail*.tsx`, requirements and detail tests | `sap-fiori`, `frontend-design`, `frontend-ui`, `frontend-testing` | Test the new order, focus, blockers, permissions and section controls. | – |
| T2 | fe | FE | Content | PO items, charges, terms, document and related component tests | `frontend-ui`, `frontend-testing` | Check currencies, quantities, corrections, documents, payment actions and detail disclosure. Compare three layouts with the mockup. | T1 |
| T3 | fe | FE | Verification | Web and review evidence | `frontend-security-review`, `frontend-verify` | Run web gate, UI and security checks. Hand off local changes to the user. | T2 |

## Execution Context

- Plan approved: user requested direct implementation of Detail PO 01, 2026-12-30
- Execution mode: 1
- Transport: inline
- Main executor: codex:gpt-6 (direct implementation in this session)
- Code reviewer: none
- Review cap: 0
- Finish: stop before push
- Team mode: team
- Positions: SA=n/a; ARC=Kujangga; BE=n/a; FE=Kujangga; QA=n/a

## Record

QA report: n/a — Fast tier

Use the existing ERP shell and editor. The compact warning retains the full cause and owner list.
Keep the disabled edit control while approval is pending. Published items show cancelled and open quantities without expansion.
The first detail checks caught 13 mismatches. Subsequent tests covered ready and pending states, history targets and quantity refresh.
The full UI run began before the final corrections. See the original result and the focused rerun separately below.
The web gate passed before the last presentation fixes. It reported 8,257 passing logic tests and six existing skips.
The final web check reported 13 passing architecture tests, zero convention errors, six existing warnings and a successful type check.
No route, configuration, dependency or shared contract changed. The web build and dependency audit were outside scope.

Compare the same draft at 1440 × 900, 768 × 900 and 390 × 844 in Chromium.
The five columns match the approved item, arrival date, quantity, unit price and subtotal. Phones stack the same values.
The expanded item table fits at 320 px. The separate QC table still scrolls within its container.
Checks used a local database copy for draft, ordered, partially received, received and cancelled states.
Browser fixtures covered ready, pending approval and long labels. No purchase commands ran.
The comparison stays local. This hand-off excludes a push and external screenshot uploads.

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| task | T1 | codex:gpt-6 | b126894b7 → d4f63b148 | Detail tests and Chromium | 0 | Header, section focus, permissions, requirements and editor links. L018. |
| task | T2 | codex:gpt-6 | b126894b7 → d4f63b148 | PO component and cancellation tests | 0 | Items, totals, terms, documents and refreshed quantities. L030. |
| task | T3 | codex:gpt-6 | d4f63b148 → 94c1b6167 | Web gate and browser comparison | 0 | Read-only browser checks, keyboard, touch and history navigation. L033. |
| self-review FE | T1–T3 | codex:gpt-6 | d4f63b148 → 94c1b6167 | Compare the approved mockup and action matrix | 0 | Preserved the ERP shell, permissions, former detail fields and cancelled summary. |
| security | T3 | codex:gpt-6 | d4f63b148 → 15873db8f | bun run check:security | 0 | [PASS](../reviews/2026-12-30-po-detail-layout-fe-security.md), 60 files, one scope. |
| verify | T3 full UI | codex:gpt-6 | b126894b7 → d4f63b148 | bun run --cwd apps/web test:ui --maxWorkers=2 | 1 | 7,930 passed, 32 failed across four files during edits. |
| verify | T3 affected UI | codex:gpt-6 | d4f63b148 → d4f63b148 | test:ui po.cancel-dialog.integration po-detail po-actions po-list-table po-number-history approval-progress-section signed-document-card po-charge-breakdown po-lines po-badges --maxWorkers=2 | 0 | All 363 passed across 20 files, including all four failed files. No second full run per L033. |
| verify | T3 final check | codex:gpt-6 | d4f63b148 → d4f63b148 | bun run --cwd apps/web check and verify-greps | 0 | Types and architecture passed. No new warnings or grep hits. |
| cleanup | T3 | codex:gpt-6 | 15873db8f → 15873db8f | Remove the disposable database and stop isolated QA services | 0 | ERP detail returned HTTP 200. The mockup and local ERP remain available. |

## History follow-up to T1–T3

The buyer approved the local history mockup for direct implementation in this session. Keep the existing FE assignment, execution mode and local handoff.

- T1. Limit detail to three newest activities. Verify single expansion, comparisons, reasons and actor labels for drafts and issued orders.
- T2. Reuse the ERP sheet and cached 20-row pages. Verify pagination, retry, phone layout, keyboard dismissal and focus return.
- T3. Check local Chromium, frontend gates and security. Block business writes and simulate longer histories at the browser boundary.

Preserve the existing draft history read and issued timeline. Keep the legacy notice, special transaction labels and supplier controls.

### History verification

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| red | T1–T2 | codex:gpt-6 | 9dc0bc92e → working tree | test:ui po-history-section po-number-history po-timeline | 1 | Four new tests failed. The original view appended rows and showed every field. |
| red | T2 | codex:gpt-6 | 9dc0bc92e → working tree | test:ui po-history-section and test:logic use.po-unsaved-guard | 1 | Back left the PO. The dirty guard blocked a return to the same URL. |
| green | T1–T2 | codex:gpt-6 | 9dc0bc92e → 81ad19a50 | test:ui po-history-section po-number-history po-timeline po-detail and test:logic use.po-unsaved-guard | 0 | 170 UI and four guard tests passed. Includes denied access, retries and cache reuse. |
| browser | T2 | codex:gpt-6 | 9dc0bc92e → 81ad19a50 | Local Chromium, read-only PO routes | 0 | The real draft showed two activities. The browser simulated 23 for pagination. Eleven widths from 320 to 1920 px passed. |
| browser | T2 | codex:gpt-6 | 9dc0bc92e → 81ad19a50 | Keyboard, resize, Back, Forward and unsaved editor | 0 | The sheet preserved the expansion through resize. Closing restored focus. Back kept the unsaved note and scroll position. |
| browser | T3 | codex:gpt-6 | 9dc0bc92e → 81ad19a50 | Issued orders | 0 | Ordered and partially received POs had empty timelines. A received PO showed a cancellation event. Cancelled POs kept their separate summary. |
| verify | T3 | codex:gpt-6 | 9dc0bc92e → 81ad19a50 | bun run --cwd apps/web gate | 0 | Four pre-existing warnings. Architecture 13 passed. Typecheck passed. Logic 8,261 passed and six skipped. |
| security | T3 | codex:gpt-6 | 9dc0bc92e → 81ad19a50 | bun run check:security | 0 | [PASS](../reviews/2026-12-30-po-history-fe-security.md), 99 files, one scope. No route, config, contract or dependency changes. |
| verify | T3 | codex:gpt-6 | 9dc0bc92e → 81ad19a50 | bun run --cwd apps/web test:ui --maxWorkers=7 | 0 | 7,974 tests passed in 529 files. Initial load averages 3.52, 2.67 and 2.40 on 14 cores. |
| verify | T3 | codex:gpt-6 | 9dc0bc92e → 81ad19a50 | check:bun, check:workflow, verify-greps --include-ui and git diff --check | 0 | Bun 1.4.5. No workflow errors, new grep hits, route tree changes or whitespace errors. Local handoff only. |
