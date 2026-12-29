# Plan: RM settings, recommendation approval and pin cues

Date: 2026-12-28 · Branch: `feature/responsive-rm-recommendations` · Tier: Fast · Job: feature
Module: [Responsive RM recommendation](../modules/forecast/recommendation-responsive/ui.md)

## Brief

- Make the active RM list obvious. Separate navigation from bulk changes.
- Make the approval sheet readable without horizontal clipping. Show how to move and pin columns.
- Keep this change in the responsive RM presentation. Preserve server rules, permissions, history, selection and old flows.

## Design

- `planning-toolbar.tsx:152–163` mixes list navigation with mutations. Use a labelled two-option list switch and a separate picker action.
- In Pengaturan show Rekomendasi and Tersembunyi. Show Sembunyikan RM or Tampilkan kembali RM beneath. Allow a direct return from the hidden list.
- Align horizon controls and group the existing horizon picker with them. Keep visibility changes in the current picker with adjust permission.
- `recommendation-sheet-table.tsx:105–141` renders ten columns. Stack unit and stage, WO breakdown and Draft PO, then wrap blocker text and retain maker, date and Buka.
- Keep the sheet title, month picker and five counted tabs compact. Keep Setujui Semua yang Siap separate from selected actions in a visible footer.
- Use stacked rows on narrow screens. Retain all blocker details, disabled reasons, accessible labels, counts, confirmation dialogs and pagination.
- `data-table-grid.tsx:209–229` supports moves with little visible guidance. Add a grip only to movable headers and an insertion marker during drag.
- Mark the inner pinned edges in header and body. Keep pin menu, keyboard movement, focus, sorting, saved order, locked columns and center width guard.
- Scope using the existing responsive host and table customization. No new dependency, route, permission, mutation or database change.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | ui | RM components planning-toolbar, rm-filter-row, index and their tests | frontend-design, frontend-ui, frontend-testing | DS-G05, FS01. First test switching without mutation, independent picker permissions and return. Check long labels on desktop and phone. | – |
| T2 | fe | FE | ui | Recommendation components recommendation-sheet, recommendation-sheet-table, related row components and sheet tests | frontend-design, frontend-ui, frontend-testing | DS-L01, DS-B01, DS-M07. First test all facts and selection across tabs. Check narrow wrapping, action eligibility, popovers and footer reachability. | – |
| T3 | fe | FE | ui | Table data-table-grid, column-pin-control, scoped RM table styling, grid tests, this plan and security evidence | frontend-ui, frontend-testing, frontend-security-review, frontend-verify | DS-N02, FS01. First test movable and locked cues. Check scroll, drag, pin, reset, grouped headers and keyboard focus. Verify all three previews locally. Review scoped diff and hand off to user. | T1, T2 |

Use `bun run --cwd apps/web test:ui` for affected RM toolbar, sheet and grid test files.
Use `bun run --cwd apps/web test:logic` for affected selection, column order and pinning tests.
Check the local browser at desktop and phone widths after approval. Never submit a real approval or visibility change. Defer full suites until push.

## Execution Context

- Plan approved: user, 2026-12-28. Affected tests and local browser only.
- Execution mode: 1 (after the Plan stop)
- Transport: inline
- Main executor: codex:gpt-6
- GitHub tracking: no
- Code reviewer: none
- Review cap: 2
- Finish: stop before push
- Team mode: team
- Positions: SA=n/a; ARC=Kujangga; BE=n/a; FE=Kujangga; QA=n/a

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| RED → GREEN | T1 | codex:gpt-6 | 3de231421c → 9ea55963c8 | Scoped RM index and planning-toolbar UI tests | 1 → 0 | Missing list switch and picker labels, then 91 passed. |
| RED → GREEN | T2 | codex:gpt-6 | 9ea55963c8 → 70dbe944f0 | Scoped sheet and router UI tests | 1 → 0 | Missing grouped headers, then 78 passed. |
| Visual | T2 | codex:gpt-6 | 70dbe944f0 → c5849cd483 | Chrome on localhost | 0 | Paired phone actions. Scoped blocker layout to RM. |
| RED → GREEN | T3 | codex:gpt-6 | c5849cd483 → 9af5b933ab | Grid, identity, persistence and column settings UI tests | 1 → 0 | Added edge and keyboard checks. Fixed grip width and offscreen pin menu. |
| Verify | T1–T3 | codex:gpt-6 | 9af5b933ab | Affected Vitest files with two UI workers | 0 | 202 UI and 52 logic tests passed. |
| Verify | T1–T3 | codex:gpt-6 | 9af5b933ab | Scoped TypeScript diagnostics and verify-greps --include-ui | 0 | All 11 changed source and test files passed with router types loaded. |
| Security | T1–T3 | codex:gpt-6 | 9af5b933ab → 5ee62bcb77 | check:positions and check:security from 7fbbc66b47 | 0 | [FE security evidence](../reviews/2026-12-29-rm-interaction-polish-fe-security.md) |
| FE self-review | T1–T3 | codex:gpt-6 | 5ee62bcb77 | Local Chrome and scoped diff | 0 | No open finding. Keep the current API, approvals, roles and persistence. |

## Record

- QA report: n/a — Fast FE change. The user requested affected tests and local browser checks only.
- Local browser evidence stays outside Git in `.design-board/qa/rm-interaction-polish/`.
- Chrome used a separate seed API and synthetic RM cases. The browser blocked business writes.
- At 1536, 390 and 320 px, check both list directions, picker access, approval rows, blocker details and footer actions.
- At 1536 px, check drag preview, drop, scrolling, release, keyboard reopening, pinning Needs Buy and restoring the default layout.
- Keep 200 px for the center. Check the warning before releasing Qty WO and Priority.
- The affected logic files cover column order, pinning, saved pins and recommendation sheet rows.
- Full gates and suites remain deferred until push. No issue, remote write or PR update.

## V3 follow-up — 2026-12-29

The user approved the V3 desktop and mobile changes for local implementation. Keep the Fast execution context, owners and local finish above.
Use the same four RM groups. Preserve the report fields, ordering, grants, selection rules and signed commands.

| Task | Owner | REQUIRED SKILL | Verification |
|---|---|---|---|
| T4. Shorten the responsive list, panel, actions, filters and dialog text. Expose approval beside the period. | FE | frontend-design, frontend-ui, frontend-testing | Test direct access, focus return, permissions, Priority, exports, reset and period commands. Check legacy labels. |
| T5. Separate the ready count from selected actions. Show responsive rows, loaded selection and a clear action. | FE | frontend-ui, frontend-testing | Test tab changes, counts, selection, clear and pagination. Inspect scoped layouts in local Chrome without business writes. |
| T6. Update the UI record and check the local delta. | FE | frontend-security-review, frontend-verify | Run affected suites, type and security checks. Keep the branch local. |

### V3 verification ledger

| Stage | Task | Agent | Evidence |
|---|---|---|---|
| RED | T4–T5 | codex:gpt-6 | The initial two checks failed on the direct phone trigger and the waiting stage label. |
| GREEN | T4–T5 | codex:gpt-6 | 843 UI tests passed across 42 files. 607 logic tests passed across 45 files. |
| Local Chrome | T4–T5 | codex:gpt-6 | All four groups loaded against the isolated seed API. FP Local opened the approval list at 320, 390, 1024 and 1440 px. |
| Synthetic Chrome | T4–T5 | codex:gpt-6 | Selection and focus survived eight widths. Escape restored trigger focus. All 17 access and report checks passed. |
| FE self-review | T6 | codex:gpt-6 | TypeScript and verify-greps passed. Conventions reported seven unrelated warnings and no errors. |
| Security | T6 | codex:gpt-6 | [FE security evidence](../reviews/2026-12-29-rm-v3-fe-security.md). No API or permission changes. |

The local seed has no positive WO for the test period. Synthetic data covers ready units and selected actions.
The real list retains the additional eligible groups, blockers, dates and Draft PO counts.
Only the four responsive RM hosts opt into the new page-size label. Other hosts keep the original controls.
Browser evidence stays outside Git in `.design-board/qa/rm-v3/`. No approval, rejection or deletion was submitted.

### V3 verification follow-up — AC10

- Reproduce two-finger horizontal scrolling over the pinned RM table and the single bottom scrollbar.
- Cover trackpad input, vertical scrolling and zoom in the grid test. Preserve the fixed columns, header movement and other tables.
- Check the real local list at 1024 and 1440 px. Use the existing FE execution context and stop before push.

The lower rail was outside the scrolling element. Horizontal wheel events there moved zero pixels in four of 30 local Chrome probes.
The table body relied on native scrolling. Ordinary horizontal wheel input worked there, but dragging a plain cell did not pan.
The shared surface now directs horizontal wheel and Shift-wheel input to the grid. Mouse dragging starts only on non-interactive center cells.
Leave vertical scrolling, pinch zoom, touch panning, interactive controls and native header dragging available.

| Stage | Agent | Verification |
|---|---|---|
| RED | codex:gpt-6 | Two grid tests observed 0 instead of 145 px on the rail and 0 instead of 120 px from a cell. |
| GREEN | codex:gpt-6 | 156 UI and 36 logic tests passed. TypeScript passed. Conventions reported seven unrelated warnings. |
| Browser | codex:gpt-6 | Chrome at 1024 and 1440 px passed 30 wheel probes and 36 input checks. FP Import passed four vertical and pin checks. |

Use the Chrome input simulation evidence under `.design-board/qa/rm-v3/scroll/`. Physical trackpad behavior remains unverified.

### AC10 clarification — vertical wheel over center columns

The user requested horizontal movement from vertical wheel input over the center columns only.
Use the existing FE execution context. Test the center header, nested content, both pins, both limits and a newly pinned column.
Keep native vertical scrolling over pins and outside the table. Release the wheel at either horizontal limit in its outward direction.

The previous listener ignored vertical input unless Shift was held. Two grid tests first reproduced the missing conversion.
The handler now checks the actual cell and its pin side before converting the dominant vertical delta.
All 157 affected UI and 36 logic tests passed. TypeScript passed. Conventions recorded seven unrelated warnings.
Chrome passed 31 direction and boundary checks in FP Import and 36 other interactions in FP Local.
An initial fixed coordinate hit Total Need after pinning Net Stock and resizing. The final probe targets each rendered pinned cell.
Browser checks used simulated input at 1024 and 1440 px. The local evidence stays in `.design-board/qa/rm-v3/scroll/`.

### AC10 follow-up — center wheel motion

The user reported jitter while scrolling. A single wheel event moved 120 px in one frame.
The listener also recalculated the dominant axis for every sample. A diagonal gesture reversed twice in Chrome.
Two failing grid tests reproduced the jump and reversal. A further check caught a reversal before the first frame.
Ease large converted wheel steps toward one destination. Keep direct horizontal motion and honor reduced motion.
Retain the previous axis during small diagonal fluctuations. Cancel queued movement on reversal or direct input.

All 159 affected UI tests and 36 logic tests passed. TypeScript passed. Conventions reported seven unrelated warnings.
Chrome recorded ten offset changes for the same 120 px step and no diagonal reversal. Four 100 px steps still moved 400 px.
All 67 simulated input checks passed at 1024 and 1440 px. See local evidence in `.design-board/qa/rm-v3/scroll/`.

### T3 amendment — Work Order group

Plan approved by the user on 2026-12-29. Keep inline execution, the existing FE owner and the stop before push.
Use one desktop Work Order header with Qty, Prioritas, Koreksi and Status. Keep Detail separate.
Use the saved Qty WO position for the group. Default and reset to the right when the center has room.
Keep one grip and pin menu. Retain the 200 px center guard and the grouped movement of monthly series.
Preserve report keys, staging export order and saved visibility. Keep other hosts, mobile cards and server actions unchanged.

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T3a | fe | FE | ui | RM recommendation columns, table report projection, component tests, E4 and security evidence | frontend-design, frontend-ui, frontend-testing, frontend-security-review, frontend-verify | FU05, FU09, DS-T02. Test grouped controls, release, reload, reset, CSV and PDF. Inspect the local grid. | T3 |

| Stage | Task | Agent:model | Verification | Evidence |
|---|---|---|---|---|
| RED | T3a | codex:gpt-6 | Six tests failed on the previous grid. | Missing grouped header, separate pin controls and missing priority placeholder. |
| GREEN | T3a | codex:gpt-6 | 222 UI, 370 logic and 13 architecture tests passed. | Group movement, reload, reset, detail preservation and report visibility. |
| FE self-review | T3a | codex:gpt-6 | TypeScript, conventions and UI greps passed. Seven unrelated warnings remain. | Chrome FP Import showed one right pin, aligned fields, separate Detail and the original center rail. |
| Security | T3a | codex:gpt-6 | No open findings. | [Frontend evidence](../reviews/2026-12-29-rm-v3-fe-security.md) |

### E15 follow-up — WO purchase summary, PO details and history

The user requested a clearer order, shorter history and clearer section names on 2026-12-29.
Keep the approved responsive RM scope, inline FE execution and stop before push.

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T2a | fe | FE | ui | Recommendation unit tabs, purchase totals, draft PO, history, related tests and E15 | frontend-design, frontend-ui, frontend-testing, frontend-security-review, frontend-verify | Check section order, grants, lazy reads, five recent events per page, notes and paging. Preserve other hosts. Inspect the local panel. | T2 |

T2a verification on 2026-12-29. Nine UI tests initially failed on the former labels and order.
A separate case failed on repeated amounts. All 612 scoped UI tests and 237 logic tests then passed.
TypeScript passed. Conventions reported seven warnings in unchanged files. The FE security check found no new issue.
Chrome showed the new button order on the local page. Component tests covered paging and the reason disclosure.
The local November history service returned 109 FP Import events and 54 FFO events. Both returned five rows on pages one and two.
A full mobile visual check remains pending. Keep the full suite for the push gate.
