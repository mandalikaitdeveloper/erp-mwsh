# Plan: PO draft editor

Date: 2026-12-30 · Branch: `refactor/po-approval-table` · Tier: Fast · Job: refactor
Module: [Purchase](../modules/purchase/draft-po-management/ui.md)

## Brief

- Goal: Let buyers find and edit draft fields quickly, including shipping and payment terms.
- Expected result: Match the PO detail hierarchy in the existing shared create and edit form.
- Non-goals: Preserve access, calculation, validation, save, submit, preview, discard and recovery behavior.

## Design

Use the Fiori Object Page for the existing five sections. Follow DS-F03, DS-F04, DS-F06, DS-B01 and DS-B02.
L1 shows the PO identifier and draft state. Use the same number fallback as PO detail. Retain category, source and priority.
L2 keeps final actions and reasons for blocked submission reachable. Put secondary actions in overflow on small screens.
L3 offers desktop anchors and a compact section picker. Keep the current field visible on navigation from PO detail.
L4 shortens supplier notes and uses "Item PO" for mixed item types. Align line quantities, prices, dates and subtotals.
Use a compact desktop grid, paired tablet fields where they fit and stacked phone fields. Keep one form state through resize.
Reuse the current ERP controls and permissions. Keep dirty navigation, confirmation, save and submission in their current owners.
Verify against the same draft in Chromium. Use only local reads and unsaved input. Cover writes with existing test doubles.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | Layout | `po-form-page.tsx`, PO form header, sections, footer and tests | `sap-fiori`, `frontend-design`, `frontend-ui` | Check headings, anchors, approval access and keyboard focus. | – |
| T2 | fe | FE | Form | `purchase/po/components/form/` and tests | `frontend-forms`, `frontend-testing` | Verify supplier, items, charges, terms and summary across create and edit. Preserve dirty fields through resize. | T1 |
| T3 | fe | FE | Verification | Web, module UI notes and review evidence | `frontend-security-review`, `frontend-verify` | Compare matching desktop, tablet and phone views. Run web and security checks. Hand off locally. | T2 |

## Execution Context

- Plan approved: 2026-12-30, local implementation, no GitHub tracking
- Execution mode: 1
- Transport: inline
- Main executor: codex:gpt-6
- Code reviewer: none
- Review cap: 0
- Finish: stop before push
- Team mode: team
- Positions: SA=n/a; ARC=Kujangga; BE=n/a; FE=Kujangga; QA=n/a

## Record

QA report: n/a — Fast tier

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
