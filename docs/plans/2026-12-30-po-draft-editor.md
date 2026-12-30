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
| task | T1 | codex:gpt-6 | 59fa3fbe7 → fd394c081 | PO form tests and Chromium | 0 | Navigation, read-only supplier, back guard, requirements and compact actions. L018. |
| task | T2 | codex:gpt-6 | 59fa3fbe7 → fd394c081 | PO editor and payment tests | 0 | Create and edit share one form. The tests cover quantities, price changes, locked fields, terms and existing writes. |
| task | T3 | codex:gpt-6 | fd394c081 → 91b24e5de | Chromium resize probe | 0 | Reproduced a hidden percentage input at 390 × 515. Verified the focused value across five sizes after the fix. |
| self-review FE | T1–T3 | codex:gpt-6 | 91b24e5de → cd2574b62 | Compare form behavior and local screenshots | 0 | Updated [the UI notes](../modules/purchase/draft-po-management/ui.md). Form sections now scroll inside the shell. |
| security | T3 | codex:gpt-6 | cd2574b62 → 5f06af162 | bun run check:security | 0 | [PASS](../reviews/2026-12-30-po-draft-editor-fe-security.md), 75 files, one scope. |
| verify | T3 full run | codex:gpt-6 | fd394c081 → 91b24e5de | Web gate and test:ui --maxWorkers=7 | 0 | 8,257 logic tests passed with six existing skips. All 7,963 UI tests passed across 529 files. The runs started before the resize fix. |
| verify | T3 final scope | codex:gpt-6 | 91b24e5de → 5f06af162 | Web check, focused UI, verify-greps and Chromium | 0 | 407 tests passed in 22 files. Types, 13 architecture tests and greps passed. Four existing warnings outside PO. L033. |
| cleanup | T3 | codex:gpt-6 | 5f06af162 → 5f06af162 | Remove the isolated QA services and copy | 0 | The three local PO routes returned HTTP 200. No business command ran. |

## Verification notes

The original focused checks failed on the item heading and saved supplier. The updated tests check a static supplier and the new section navigation.
A later run found three stale add-button names and partial save fixtures without supplier data. The final scope passed after both fixes.
The browser exposed shell movement during section jumps. Section navigation now scrolls the main pane.
A 390 × 515 viewport reproduced an off-screen focused field. The corrected input occupied pixels 305 to 349 in the visible area from 196 to 454.
Chromium covered widths from 320 to 1920 px, field links, draft notes, adding and removing items, terms, keyboard navigation and discard.
A resized browser simulated keyboard space. No physical device or live save was used. The comparison remains local.
Create and edit keep their existing URLs. The detail and form share the navigation component. A full-form side panel would violate DS-F04.

## Follow-up to T1–T3 (2026-12-30)

The user confirmed [Q1=A and Q2=A](../modules/purchase/po-draft-navigation/README.md) and requested local implementation of the reviewed three-mode mockup.
Continue the same frontend assignment and execution mode. Exclude all simulation controls and fixture data.

- T1. Use the current detail route for draft corrections. Verify field focus, return after saving, cancellation and direct edit compatibility.
- T2. Share the header and rearrange the existing form. Verify empty create, supplier-only save, item editing, terms and live totals.
- T3. Verify with frontend tests, security checks and local browser interactions. Exercise writes only with simulated responses.

### Follow-up evidence

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| task | T1–T2 | codex:gpt-6 | cbe5c0168 → bd792ee94 | Chromium and component tests | 0 | Detail corrections open in place. No mode selector. Creation starts with zero items. |
| self-review FE | T3 | codex:gpt-6 | cbe5c0168 → bd792ee94 | Chromium, local ERP | 0 | Verified field shortcuts, simulated save, return, discard, read-only records, old edit links and invalid search. |
| verify | T3 | codex:gpt-6 | cbe5c0168 → bd792ee94 | Web gate and UI suite | 0 | 13 architecture tests, 8,258 logic tests and 7,968 UI tests passed. Six existing logic skips. Four warnings outside PO. |
| verify | T3 final scope | codex:gpt-6 | cbe5c0168 → bd792ee94 | Web check, typecheck, build, PO tests, verify-greps | 0 | 1,404 logic tests passed with six skips. 172 targeted UI tests passed. No route tree change or grep hit. |
| security | T3 | codex:gpt-6 | cbe5c0168 → bd792ee94 | bun run check:security | 0 | [PASS](../reviews/2026-12-30-po-draft-navigation-fe-security.md), 88 files, one scope. |

The first UI run included three new refused-read tests before the fix and one stale item fixture. The full rerun passed.
Two additional search tests first reproduced an invalid raw edit key and a lost field target. Both passed in the final PO scope.
The browser confirmed that unknown edit values now open detail. A saved correction returns to the expected section after one simulated request.
The success notification temporarily covered the edit button. The browser waited for dismissal before reopening the same section.
At 320, 390, 768, 1024 and 1440 px, a focused term kept its value with no page overflow.
The local profile endpoint returned HTTP 502. The PO views remained usable. The browser blocked live purchase writes.
No backend, contract, dependency or deployment change. The work stays local.

## Pre-push review follow-up (2026-12-30)

The user approved all five fixes from the local review. Continue the same FE assignment and local finish.
Slow responses allowed another save during the policy read and let a later edit disappear during reset.
The editor ignored the publication mode. Forward reopened a discard prompt. The inbox advertised an unsupported supplier search.

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| R1 | fe | FE | Draft actions | PO editor, form page, footer and tests | frontend-forms, frontend-testing | Reproduce slow saves and repeated actions. Check one request, locked inputs, publication dialog and access. FU04, BR16, AB2. | – |
| R2 | fe | FE | Navigation and labels | PO guard, approval filter and tests | frontend-ui, frontend-testing | Check Forward on the same draft, transitions away and search copy. DS-O05, FU08. | R1 |
| R3 | fe | FE | Verification | Web and review evidence | frontend-security-review, frontend-verify | Run local browser simulations, gate, UI tests and security checks. Hand off locally. | R2 |

Use the current detail publication dialog after saving. Keep policy revision checks, idempotency, retries and authorization on the existing paths.
Simulate all purchase writes. Do not change the API or publish the branch.

### Local review evidence

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| task | R1 | codex:gpt-6 | 67d9ac584 → 1dbdd7211 | Web UI tests | 0 | 234 tests passed after reproducing the lost input, concurrent actions, publication mismatch and navigation during a pending write. |
| task | R2 | codex:gpt-6 | 1dbdd7211 → cd28ace83 | Web logic and UI tests | 0 | Five guard tests and 60 UI tests passed after reproducing the Forward prompt and search mismatch. |
| task | R1 | codex:gpt-6 | cd28ace83 → a40400381 | Web UI tests | 0 | 259 affected tests passed. A new publication test checks the saved version, policy revision, signed file and replacement of the create URL. |
| self-review FE | R3 | codex:gpt-6 | a40032685 → a40400381 | Local Chromium | 0 | The note stayed locked. Double click sent one create request. Forward restored history and retained input. The inbox named the supported fields. |
| verify | R3 | codex:gpt-6 | cd28ace83 → a40400381 | Web gate, final check and production build | 0 | 8,262 logic tests passed with six existing skips. The final check passed 13 architecture tests and typecheck. Four unrelated warnings remain. |
| security | R3 | codex:gpt-6 | a40400381 → 1a190d819 | verify-greps and check:security | 0 | No grep hits. [Security review](../reviews/2026-12-30-po-review-fixes-fe-security.md) passed for 102 files and one scope. |
| verify | R3 | codex:gpt-6 | cd28ace83 | Web UI suite with seven workers | 0 | 7,981 tests passed in 529 files. The final targeted run above also covers the new create URL test. |

All browser purchase writes used intercepted responses. The publication check simulated a valid disabled policy with its corresponding revision.
The dialog required a signed document. Cancel returned to detail without a submit. The footer fit widths of 320, 390, 768 and 1440 pixels.
The UI suite ran on a 14-core host with initial load averages of 4.55, 3.18 and 2.65.
The local hand-off excludes backend changes, live PO decisions and remote publication.

## Independent review follow-up · PR 1216

The user approved all twelve findings from the read-only Opus review of f895d1d86.
Kujangga continues as FE with Codex GPT-6 inline. Keep the work local. No GitHub tracking.
Keep the existing purchase plans, wire contract, authority for totals and permission checks.

| ID | Track | Owner | Task | Files | REQUIRED SKILL | Verification | Needs |
|---|---|---|---|---|---|---|---|
| R4 | fe | FE | Editor focus and refresh (F1–F3) | PO navigation, form shell and tests | bug-fix, frontend-testing | Reproduce focus jumps and hidden retry. Check keyboard focus, clicks and stale reads in Chromium and Vitest. FU04, FU05. | – |
| R5 | fe | FE | Lists, formatting and filters (F4–F6, F8–F9, F12) | PO, payment, tracking lists, table defaults, hooks and draft UI docs | frontend-testing | Reproduce empty pages and reset errors. Check paging, column reset, responsive views, values and filter drafts. DS-G06, FD08, FT05. | R4 |
| R6 | fe | FE | Delivery and tracking (F7, F10–F11) | Shipment form, tracking summaries, journal, tests and UI docs | frontend-testing, frontend-verify | Check unit totals, journal coverage, shipment permissions, typecheck, UI suite and security. FA08, FA10, FD09. | R5 |

### Independent review evidence

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| review | R4–R6 | claude:opus high | f895d1d86 | Read-only CODE round 1 | 0 | [REVISE](../reviews/2026-12-30-purchasing-code-branch-r1.md). Accepted all three medium and nine low findings. |
| task | R4 | codex:gpt-6 | 8e1706df9 → b70179477 | Editor UI and Chromium | 0 | Three failing tests became green. All 32 passed. Manual scroll stayed at zero. Desktop click added one row. Retry stayed visible at 390 and 1440 px. |
| task | R5 | codex:gpt-6 | b70179477 → 0573fdf0c | List, payment and table UI | 0 | Reproduced expired inbox, column reset and time formatting failures. All 136 tests passed. Corrected the draft UI field list. |
| task | R6 | codex:gpt-6 | 0573fdf0c → b256454a4 | Tracking logic and UI | 0 | 35 logic and 655 UI tests passed. The journal now tests the active preview. Shipment access and per-unit totals remain covered. |
| review | R4–R6 | claude:opus high | 2dedc63b8 | Read-only CODE round 2 | 0 | [REVISE](../reviews/2026-12-30-purchasing-code-branch-r2.md). F1–F12 resolved. Accepted R2-F1. |
| task | R5 | codex:gpt-6 | 2dedc63b8 → 392ce395f | Pager, draft logs and inbox UI | 0 | A failing expired-page test now checks the empty range and Previous destination. All 103 tests passed. |
| task | R4 | codex:gpt-6 | 392ce395f → 0bba30722 | Navigation, form shell and Chromium | 0 | 34 UI tests passed after reproducing stale height and touch focus. Hash and both clicks leave a 16 px gap. One 390 px tap adds one row. |
| security | R4–R6 | codex:gpt-6 | 0bba30722 → 129742a85 | check:security | 0 | [PASS](../reviews/2026-12-30-purchasing-corrections-fe-security.md). No new API calls, client authority or permission changes. |
| review | R4–R6 | claude:opus high | 129742a85 | Read-only CODE round 3 | 0 | [APPROVED](../reviews/2026-12-30-purchasing-code-branch-r3.md). No outstanding finding. |
| verify | R4–R6 | codex:gpt-6 | b256454a4 → 129742a85 | Web gate, final check, build and verify-greps | 0 | 8,263 logic tests passed with six existing skips. The final check passed 13 architecture tests and typecheck. Build passed. No grep hits. |
| verify | R4–R6 | codex:gpt-6 | 129742a85 | Web UI suite | 0 | All 8,027 tests passed in 532 files on the final source. Seven workers ran with initial load averages of 10.29, 12.84 and 8.10. |

The first complete UI run included two new red tests during the corrections. The final run covered both fixes.
The last corrections changed UI and component tests only. The logic suite evidence above remains applicable.
Chromium emulated touch at 390 px. Physical devices and iOS Safari remain untested. No PO transaction was submitted.
