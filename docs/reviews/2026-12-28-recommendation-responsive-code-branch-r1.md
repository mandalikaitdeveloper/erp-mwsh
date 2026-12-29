# Responsive RM Recommendation · CODE round 1

Reviewer: Claude Opus, high effort. Scope: `a26f39deb..b3ae5545b`. Verdict: REVISE.

## Dispositions

- F1. Reproduced with a pointer in Chrome. Render Kolom inside the settings tree. Keep the toolbar mounted through loading and error transitions.
- F2. Reproduced the stale note version. Resolve the latest row by ID and retain the draft during recovery.
- F3. Clear the saved center order on reset, including absent IDs. Check a remount.
- F4. Apply the existing Q4 decision. Keep the declared staging order for default reports. Separate the initial display order from the report order.
  Respect hidden columns and explicit ordering or pinning. Check CSV and Print PDF.
- F5. Test direct Priority grants, locked and legacy units, failed refresh, fresh retry and obsolete actor responses.
- F6. Display invalid supplier and WO approval failure messages on the card.
- F7. Offer SKU sorting under Pengaturan on cards. Use the existing server sort and page reset.
- F8. Keep a vertical position cue. Associate the center scrollbar with its viewport.
- F9. Close after explicit command selection. Remove delegated button detection.

QA also found monthly tabs outside a narrow viewport. Wrap tabs only in the responsive RM sheet.
Include additional list tests for the four groups, actor, sign-off cancellation, row history and guarded recovery.

## Reviewer record

```text
I reviewed the whole branch a26f39deb..b3ae5545b read-only as CODE round 1/2. The verdict is REVISE: 1 high, 4 medium and 4 low findings, all from reading code, with nothing executed. What remains is fixing F1-F5 (F4 may need a user decision) and then round 2 on the delta.

Verdict: REVISE
Reviewed commit: b3ae5545b (matched). Reviewer: Claude Opus 5.6, configured effort high.
Summary: Priority targeting, version guards, selection scope and the signed controls are sound. Column settings close as soon as they are opened from the gear, and the lifted note dialog breaks the existing 409 recovery. The table reset, report order and Priority recovery tests also miss the approved contract.

Paths: C = apps/web/src/features/forecast/rm/components, G = apps/web/src/components/ui/table.

Findings:
- id: F1
  severity: high
  rule: BR6, AC11, E3, FU05
  path: C/index.tsx:320; C/rm-filter-row.tsx:179; G/column-settings.tsx:18-120
  evidence: The "Kolom" control is portalled from DataTable into the Pengaturan popover. It is inside that popover in the DOM but not in its React tree. Radix decides "outside" by React tree (react-dismissable-layer 1.1.19, onPointerDownCapture and onFocusCapture). Mouse or touch: clicking "Kolom" opens the column panel, then the deferred outside-click handler closes Pengaturan. Keyboard: tabbing to "Kolom" fires focusOutside and also closes it. When Pengaturan unmounts, its ref sets anchor to null, so index.tsx:320 stops rendering ColumnSettings and the column panel disappears with it. Result: show/hide columns, the reorder list and "Reset ke Default" are unusable at every width in all four groups. A user with a saved hidden column cannot restore it. No changed test opens "Kolom" from Pengaturan.
  fix: Render the column settings inside the Pengaturan React tree, or host its panel outside that popover with state owned by the list. Add a test with real pointer and focus events: Pengaturan > Kolom > toggle a column > reset.

- id: F2
  severity: medium
  rule: rm-notes BR5, FD03 (regression)
  path: C/rm-recommendation-detail.tsx:20-29
  evidence: useRmNoteHost stores the whole row at click time and passes note={row.note}. On staging RmNoteCell passed the live row note. After a 409, use.rm-note.ts reloads the list and the dialog stays open to keep the text, but the host still holds the old version. Every further "Simpan" sends the stale version and gets 409 again. The user must close the dialog and lose the typed text. rm-note-dialog.test.tsx:61 ("the next save uses the reloaded version") still passes because it rerenders the dialog directly, not through the host.
  fix: Store item_id plus mode, and read the note from the current list row, with the last known row as fallback. Add a host-level test: 409, list reload, second save sends the new version.

- id: F3
  severity: medium
  rule: BR6, AC11, plan T13 (reset)
  path: G/data.tsx:387-390 with 235-239 and the saved-order projection effect
  evidence: The new reset calls updateColumnOrder([]). That function writes [...next, ...savedOrder not in next], so an empty next writes the old savedOrder back to state and localStorage. The projection effect then restores the custom order. Scenario: move Needs Buy after MOQ, choose "Reset ke Default": pins and visibility reset, the order does not. F1 currently hides this path.
  fix: For centerPins, clear the saved order explicitly instead of merging it. Keep the current behavior for other tables. Test reorder, reset, then remount.

- id: F4
  severity: medium
  rule: README Q4, AC13, BR7
  path: C/recommendation-columns.tsx:269-282; src/test/forecast/rm/components/index.test.tsx ("recommendation export uses its visible responsive layout")
  evidence: Reports follow the visible column order, and the responsive default order is new. The default CSV and print change from sku, name, moq, recipe_safety_stock_avg... to sku, name, net_stock, forecast-values.... The existing assertion was edited to the new order. Q4 says to keep "eligibility, fields, ordering and content", and the brief says to preserve staging reports. E7 says "visible report order", so the documents can be read two ways, but no record shows the user accepting a changed default report. A user of the CSV by column position gets wrong columns.
  fix: Project the default report to the staging order while still honoring a user's own reorder, or get the user's decision and record it in README and ui.md. Restore or justify the assertion accordingly.

- id: F5
  severity: medium
  rule: FQ01, FQ04, plan T10, AC5, AC17, AB1
  path: src/test/forecast/rm/components/priority-controls.test.tsx:334-355
  evidence: useRmPriority and DirectPriority are new write paths. Their tests cover a successful refresh after one 409, the 0/1/500/501 boundary, resize and bulk payload. T10 also requires a missing grant, locked and legacy units, a failed then successful refetch, a retry with the fresh version, and an obsolete response after an actor or unit change. None of these is tested on the new controls; the permission and gate tests cover the old PriorityMenu. I found no defect in this logic by reading it.
  fix: Add those cases against useRmPriority/DirectPriority, asserting no PATCH while blocked and the new expected_version after recovery.

- id: F6
  severity: low
  rule: AC9, wo-single-approval AC25
  path: C/rm-recommendation-cards.tsx:51-61
  evidence: Cards show neither "Supplier prioritas tidak valid" nor the per-WO bulk approval failure text. Both appear in desktop cells and in the detail, so on a phone the user must open each card to find them.
  fix: Show both lines on the card.

- id: F7
  severity: low
  rule: E1, README codebase findings (keep SKU sorting)
  path: C/rm-recommendation-cards.tsx; C/rm-filter-row.tsx (RmSearch, RmSettings)
  evidence: SKU sort exists only in the table header. Below 1024 px there is no table, so sort cannot be changed. In the V2 HTML source the only sort control I found is also in the table header, so this may be intended.
  fix: Add a sort choice to Filter or Pengaturan, or record the omission.

- id: F8
  severity: low
  rule: FU05
  path: G/data.tsx:444 and CenterRail
  evidence: scrollbar-width:none hides the vertical scrollbar as well as the horizontal one, although the box is capped at 600 px and scrolls vertically. The role="scrollbar" element has no aria-controls, which ARIA requires.
  fix: Keep a vertical scroll cue. Give the scroll box an id and reference it.

- id: F9
  severity: low
  rule: FU05
  path: C/rm-filter-row.tsx:183-184; C/planning-toolbar.tsx (RecommendationActions picker wrapper)
  evidence: Popovers close through onClick on a plain div that inspects event.target.closest("button"). It works by keyboard because buttons emit click, but any future button inside closes the popover silently.
  fix: Pass close into the commands and call it from each button.

Coverage:
- Files: every changed source file and the full source diff; the diffs of all 8 changed test files; README, ui, flow, api, impact, plan, DESIGN and PRD deltas, approval ui.md pointer, FE security record, plan review r2. The r1 plan review was not reopened.
- Supporting source: selection hook and fingerprint, column settings, pinning hooks, sheet and popover wrappers, note hook and dialog, WO and horizon dialogs, bulk approve, report builder, CSV column plan, query factories. Installed Radix dismissable-layer and popover source was read from the author's worktree.
- Checked, no defect: bulk Priority uses only loaded rows with a WO id and version; no targets while the list is loading, fetching or failed; the 500 limit; one host mutation with a synchronous lock; 409 and 404 block until list and unit both reload; clearSelectionIfCurrent; actor, group, period and filter reset; page hints dropped on sort; reports use all selected IDs; atomic filter apply; lazy unit sections and the totals grant; one mounted monthly sheet; attempt slots unchanged.
- Isolation: the group enum holds exactly the four included groups. Master keeps its toolbar, filter row and reports. Shared table and panel changes are opt-in, except the pin button label, which now uses meta.label in all tables (improvement).
- DS-B01 and DS-B02 exceptions are recorded for the four groups only.

OWASP and integrity:
- Idempotency: signed dialogs keep their slots; Priority has no key by contract and uses expected_version.
- Race conditions: Priority guarded; F2 is a recovery failure, not a lost update, because the server still rejects the stale version.
- N+1: none found; no per-row request added.
- A01/API1/API3/API5: not found; grants and gates checked in the UI. Server routes are unchanged and were not re-audited.
- A02/API8, A03, A04, A07/API2, A09, API7, API9, API10: n/a, no change in these areas.
- A05: not found; no HTML injection added, CSV guard unchanged.
- A06/API6: not found; local, selected and unit scopes stay separate.
- A08: not found; server ids and versions only.
- A10: F2.
- API4: not found; paging and the 500 limit kept.

Limitations: No tests, gates, app or browser were run. F1 is derived from the component tree and the installed Radix source, so confirm it with one click in the browser. The 200 px center at 1024 px with the sidebar open, sticky offsets, 200% zoom and visual match to V2 were not verified. The V2 file hash matches, but I only searched its source for sorting, columns and supplier text. Your reported gate and suite results were not re-run. Pending QA evidence was not treated as a defect. No repository file was changed.

```
