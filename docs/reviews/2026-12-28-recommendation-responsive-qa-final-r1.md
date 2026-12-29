# Responsive RM Recommendation · QA final round 1

Reviewer: Claude Code Sonnet, high effort. Reviewed commit: `273503d9d`. Verdict: REVISE.

## Dispositions

- F1. Chrome accepted Tab and Enter at 390 px before the fix. Escape lost focus.
  Remove the portal to avoid depending on outside-focus detection. Render the period and trigger together.
  Keep one sheet and return focus to the month button or period. Rechecked with a real keyboard sequence in Chrome.
- F2. Reproduced both export regressions. Respect stored WO visibility in the report while keeping direct screen controls visible.
- F3. Reproduced lost focus after Escape. Use SheetTrigger for the selected count.
- F4. Reproduced the report change with a suspended pin. Use saved pins independently of available screen width.
- F5. Link the current QA record and update AB1–5 in the module README.

Commit `bba202a03` addresses F1–F4. All five added tests failed before the change and passed after it.
Browser logs: `keyboard-red.log`, `keyboard.log`, `extra.log` and `report.log` under the QA evidence root.

## Reviewer record

```text
QA FINAL review, stage CODE, round 1/2. Reviewed commit 273503d9d (HEAD matched). Author Codex. Read-only.

Verdict: REVISE
Summary: Selection scope, Priority guards, version recovery, permission gates and host isolation hold. Two medium defects remain: monthly approval is not keyboard operable below 1024 px, and CSV/Print can restore columns that the user hid. Three low items follow. All findings come from code reading; nothing was executed.
Paths: C=apps/web/src/features/forecast/rm/components, G=apps/web/src/components/ui/table.

Findings:
- id: F1
  severity: medium
  rule: AC15, AC26, FU05, ui.md States (Tab/Enter/Space, 200% zoom)
  path: C/index.tsx:278; C/rm-filter-row.tsx:90-106
  evidence: Below 1024 px the Persetujuan Bulan button is made by createPortal from RecommendationMonthSheet into a div inside the period PopoverContent. It is inside the popover in the DOM, not in the React tree. Installed react-dismissable-layer 1.1.19 useFocusOutside decides by React tree. Scenario: keyboard user at phone or tablet width, or desktop at 200% zoom, opens the period popover and tabs past the year select to the button. focusin counts as outside, the popover dismisses, the anchor unmounts and the button disappears before activation. This is the only monthly-approval entry at that width. Pointer and tap work, because the popover defers pointer dismissal to click. QA BB26 (extra.ts) used tap only; no test opens it below 1024 px. Same React-tree cause as round 1 F1. Confidence: Likely (not run).
  fix: Render the trigger inside the RmPeriod React tree, with the sheet open state lifted or controlled. Keep one sheet instance. Add a narrow-width test that focuses the button with the popover open, then activates it.
- id: F2
  severity: medium
  rule: README Q4 (respect explicit visibility), ui.md E7, BR7, AC13
  path: G/data.tsx:252, 358-372; C/recommendation-columns.tsx:279-282
  evidence: Staging allowed hiding Qty WO (workorder) and Priority (work_order_priority): no enableHiding=false, same storage key rm-recommendation-table-v1. The new code forces every anchor visible in table state, and report ids derive from that state. Scenario: a user with Priority or Qty WO hidden on staging downloads CSV or prints after release; the hidden columns are back, shifting CSV positions. The user cannot re-hide them, because both now have enableHiding=false. Tests cover hiding MOQ only, and saved anchor pins, not saved anchor visibility.
  fix: Keep anchors visible on screen, but drop ids whose saved columnVisibility is false from the report list. Add CSV and Print PDF cases with saved {workorder:false, work_order_priority:false}. If forced inclusion is intended, record the user decision in Q4.
- id: F3
  severity: low
  rule: FU05, ui.md States (restore focus after each overlay closes)
  path: C/rm-selection-review.tsx:35-43
  evidence: The review Sheet is controlled and has no SheetTrigger. Radix dialog 1.1.23 modal content calls preventDefault on close auto-focus and focuses triggerRef, which is null. Scenario: open the count, press Escape: focus falls to body, not back to the count button. The detail sheet handles this; the review sheet does not.
  fix: Use SheetTrigger on the count button, or restore focus in onCloseAutoFocus. Add a focus assertion.
- id: F4
  severity: low
  rule: flow.md Table and layout, ui.md S1 (switching modes never changes report output)
  path: G/data.tsx:298, 358-360
  evidence: With a saved column order, report ids follow rendered headers, which follow the width-fitted pins. Scenario: saved order plus a saved optional pin (Sales History) that fits at 1440 px but is suspended at 1024 px: CSV column order differs by window width. Without a saved order the saved pins are used, so behavior is also inconsistent between the two branches.
  fix: Build the report order from the saved (normalized) pins, not the fitted pins.
- id: F5
  severity: low
  rule: documentation consistency
  path: docs/modules/forecast/recommendation-responsive/README.md:94 and Abuse cases table
  evidence: It still says all checks are pending and AB1-AB5 are Pending, while the module is implemented and the QA report marks them PASS.
  fix: ARC updates the status text.

Coverage: full source diff of apps/web (RM list, toolbar, filter row, cards, detail, review, Priority, columns, note cell, planning state, unit panel and tabs, month sheet trigger, shared table and pinning); current selection hook, query options, bulk-approve hook and dialog; installed Radix popover, dismissable-layer and dialog source; plan, ledger, README, ui.md, flow.md, DESIGN/PRD/approval-pointer deltas, FE security record, CODE r1-r3, QA report and docs/qa/README; removed test lines (the pending double-tick case is still covered by use.rm.test.tsx:214). Self-review rows exist for SA, ARC, FE and QA. BB rows cover AC1-AC26; WB rows cover BR1-BR11 and AB1-AB5; 76 WB test references matched file and line by script. Commits after 06a10b4d8 change docs only.
OWASP and integrity: Idempotency: signed slots unchanged; Priority uses expected_version. Race: single pending lock, 404/409 block until list and unit reload. N+1: no per-row request added. A01/API1/API3/API5: not found in client gates; server not changed or re-audited. A05: not found (no raw HTML, report allowlist intact). A06/API6: local, selected and unit scopes stay separate. A08: server ids and versions only. A10: conflict recovery present. API4: server paging and 500 limit kept. A02, A03, A04, A07/API2, A09, API7-API10: n/a, no change.
Limitations: no tests, gates, app or browser run; F1-F3 rest on code and installed library source, confirm F1 with a keyboard at 390 px. api.md and impact.md were not re-read. Visual match to V2, sticky offsets, 200 px center with sidebar and 200% zoom were not verified. Full repository UI run and QA signature are pending by design and not counted as findings.
```
