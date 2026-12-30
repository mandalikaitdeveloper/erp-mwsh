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

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|

## Record

QA report: n/a — Fast tier
