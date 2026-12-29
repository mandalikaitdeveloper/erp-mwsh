# Responsive RM Recommendation · CODE round 2

Reviewer: Claude Opus, high effort. Scope: `b3ae5545b..25760fe3d`. Verdict: REVISE.

Eight findings closed. The remaining medium finding concerns old saved pins and default report order.
At the Standard cap, the user authorized one fix-only check by Claude Opus high.
R2-F1 accepted. Commit `06a10b4d8` ignores fixed anchors and moves only optional pins around the staging sequence.
Six new full-order CSV and print cases failed before this change. All ten targeted cases passed afterward.

## Reviewer record

```text
I reviewed the delta b3ae5545b..25760fe3d read-only as CODE round 2/2, by reading code only. The verdict is REVISE: eight of the nine round 1 findings are fixed, and F4 is fixed only for users with no saved SKU or Nama pin. What remains is one small fix with a test; this was the last Standard round, so the user decides how to close it (one scope-limited check of the fix diff is allowed).

Verdict: REVISE
Reviewed commit: 25760fe3d (matched). Reviewer: Claude Opus 5.6, configured effort high.
Summary: The settings, note recovery, reset, Priority tests, card and accessibility fixes hold, and I found no new defect in them. The default report still changes order for users who pinned SKU or Nama on staging.

Findings:
- id: R2-F1 (remainder of round 1 F4)
  severity: medium
  rule: README Q4, BR7, AC13, "preserve staging reports"
  path: apps/web/src/components/ui/table/data.tsx:359-362 (const customized and visibleColumnIds)
  evidence: customized is true when normalizedPinning.left holds any id other than "select". That includes sku and name, which RM_PINS already fixes on the left. Staging uses the same storage key (rm-recommendation-table-v1-pinning) and offers a pin control on SKU and Nama, so a user can already have {"left":["sku","name"],"right":[]} saved. The new code keeps that saved value. Scenario: this user has no saved order, opens FFO after the release and downloads CSV. Staging gives sku, name, moq, recipe_safety_stock_avg. The new code takes the renderedIds branch and gives sku, name, net_stock, forecast-values, total_need. The user made no new choice, sees no difference in pins, and cannot unpin because enablePinning is false on these columns; only "Reset ke Default" restores the order. Print PDF uses the same list. The new tests cover a saved order and a sales-history pin, not this case.
  fix: Ignore the centerPins ids when computing customized (left and right; workorder and work_order_priority could also be pinned on staging). Add a test with saved pins {left:["sku","name"],right:[]} and no saved order that expects the staging order for CSV and Print PDF.
  related, for the same fix: any other saved staging pin, for example MOQ, also switches all remaining columns from staging order to the new display order. E7 says "until a custom reorder or pin", so I do not count this as a defect. Applying pins on top of the declared order would avoid the jump; otherwise confirm that the user accepts it.

Round 1 dispositions:
- F1 fixed. ColumnSettings now renders inside the Pengaturan React tree, and the toolbar stays mounted through loading, error and empty states. The test opens Kolom with focus and pointer events, hides MOQ and resets.
- F2 fixed. The host reads the live row by item_id, and the dialog resets its text only on open. The host-level test proves that the second save sends version 3 with the draft.
- F3 fixed. Reset ends with an empty saved order, and the remount test includes an absent id.
- F4 partly fixed, see R2-F1. The default order, hidden columns and explicit order are correct.
- F5 fixed. Missing grant, locked, legacy, 404 and 409, failed then successful refresh, fresh version and late response after an actor change are covered.
- F6 fixed. Supplier and approval failure text appear on the card.
- F7 fixed. The card sort uses the server sort and returns to page one.
- F8 fixed as agreed. There is a visual vertical cue, and aria-controls points to the scroll box.
- F9 fixed. Commands receive close explicitly, and the delegated click handlers are gone.
- Monthly tab wrapping applies only when renderTrigger is passed, so other hosts are unchanged.

Coverage:
- Read: the full delta for all 7 source files, 4 test files, README, ui.md, plan ledger, security record and the round 1 record. Also the current data.tsx, RM list, filter row, toolbar, cards, detail, column settings, pinning hooks, local storage hook, note hook and dialog, useRmPriority, and the staging list, columns and grid at a26f39deb.
- Isolation: Master RM keeps its toolbar, loading states and column order. defaultDisplayOrder, the reset change and the vertical cue are opt-in.
- frontend-security-review and OWASP on the delta: Idempotency: no new write, signed slots unchanged. Race conditions: note and Priority versions still checked by the server, no automatic replay. N+1: no new request per row. A01, API1, API3, API5: Can gates unchanged on the moved commands. A05: no HTML injection, failure text is escaped by React. A06, API6: selection and report scopes unchanged. A08: server ids and versions only. A10: 409 recovery fixed. API4: paging and the 500 limit unchanged. A02, A03, A04, A07, A09, API2, API7, API8, API9, API10: n/a, not touched.
- Outside delta: no high severity finding.

Limitations: I ran no tests, gates, app or browser. R2-F1 comes from tracing the code, and I do not know how many users have such a saved pin. api.md, flow.md, impact.md and the PRD did not change in this delta and were not re-read. Visual layout, sticky behavior and 200% zoom were not checked. Your gate and suite results were not re-run. Pending QA evidence was not treated as a defect. I changed no file.
```
