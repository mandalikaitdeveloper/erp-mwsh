# Responsive RM Recommendation — combined DESIGN+PLAN review 2

Reviewed commit: 52de7fd58 · Claude Code Opus · high · read-only detached review

```text
I reviewed the delta 24aa48b1d..52de7fd58 as combined DESIGN+PLAN round 2/2. All ten round 1 findings are fixed or, for F7, correctly gated, and I found no high or medium defect and 3 low ones. What remains is the user's DS-B01 answer in the start bundle, which must exist before T7 closes; the low findings need no new round.

Verdict: APPROVED
Reviewed commit: 52de7fd58 (matched). Reviewer: Claude Opus, effort high, read-only.
Summary: The delta closes the round 1 gaps in conflict refresh, command and draft lifetime, excluded hosts, selection clearing and policy records. The approval covers either DS-B01 option as written (outlined Aksi, or an explicit exception for both filled controls in selection mode). Any third styling choice changes the reviewed design and needs a new round.

Round 1 check:
- F1 fixed. T10 and flow.md put the refresh in the RM host, require a fresh version before retry, and keep the shared hook and its "a refused save refreshes nothing" test. A failed refresh has an exit: "Coba Lagi" exists in the list error state and in the unit panel's stale-read notice.
- F2 fixed. One host mutation and one pending lock, tested after the trigger unmounts. T15 keeps one monthly sheet instance and its attempt slot.
- F3 fixed. T14 owns the three note files and tests an unsaved note at both breakpoints in both directions.
- F4 fixed. The caller table matches the imports I found in Master RM, Sementara, Discontinue and Prodev. T16 asserts unchanged output for all four.
- F5 fixed. Only bulk success clears the selection. clearSelectionIfCurrent exists in use-table-report-selection.ts and compares the submitted snapshot, so it fits.
- F6 fixed. T20 and the docs May write cell own the Known Deviations row.
- F7 correctly gated, still open with the user. README, ui, flow, visual contract and T7 state the same two options, and no exception is assumed.
- F8: the author is right and my round 1 evidence was wrong. V2 defines Standar/Kartu and Ringkas (HTML lines 676-681, 908, 1050, 1614-1619). ui.md now matches, including one card per row below 1024 px.
- F9 fixed for the values it named. See F11 for one more value of the same kind.
- F10 fixed by T20.

Findings:
- id: F11
  severity: low
  rule: BR5
  path: ui.md E8-E9; plan Shared consumers row 5 and T14
  evidence: The delta lists the hover-only values to show as text but omits the Work Order/PO gap. recommendation-columns.tsx:199-207 shows "PO x · WO y · selisih z" only in a tooltip and an aria-label. On touch, a tap opens the Open PO dialog, which has no gap text, so only the "≠ WO" badge remains. docs/modules/forecast/README.md:54-56 records this as an implemented rule. work_order_po_gaps appears nowhere in the new docs.
  fix: Add the gap text to E9 and to the T14 desktop comparison.

- id: F12
  severity: low
  rule: feature-plan (Depends sets the order)
  path: plan T10, T12, T14, T15
  evidence: T12 must toggle Ringkas "across widths", but the cards first exist in T14, and neither task depends on the other. T14 does not name the compact card. The T10 resize case also has no second layout yet, so only its unmount check proves anything at that point. T15 moves the sheet trigger to the mobile period menu but depends only on T10, while T12 owns the toolbar and period actions. AC2 in T14 and the resize regression in T16 still catch a wrong result, so this affects sequencing, not the outcome.
  fix: Make T14 and T15 depend on T12. Keep the mode state and desktop spacing in T12, move the compact card and the cross-width toggle to T14, and repeat the held-Priority resize case in T14 or T16. Add index.test.tsx to the T10 Files cell.

- id: F13
  severity: low
  rule: FD05, BR3
  path: flow.md Selection lifecycle (stale WO bullet); plan T10 notes
  evidence: Recovery is defined only for STALE_RM_WORK_ORDER. setWorkOrderPriority also refuses with RECOMMENDATION_LOCKED, RECOMMENDATION_LEGACY_UNIT and 404. If another user submits the unit while this page stays focused, the host keeps the old stage, Priority stays enabled, and each retry fails until the unit is read again (for example on window focus).
  fix: Run the same list and unit refetch for these refusals. No extra retry lock is needed, because the fresh stage closes the gate.

Coverage: Full delta (saved diff is identical to git diff 24aa48b1d..HEAD), full plan, README, ui, flow, api and impact, the PRD row, and the round 1 file with dispositions. Source: RM index, recommendation columns, priority controls, planning toolbar, planning state, note cell, PO gap helper, Open PO dialog, selection hook and fingerprint, DataTable props, Priority hook, its refused-save test and error mapping, unit panel, monthly sheet, the API Priority service, importers of the shared controls, test paths named by T10-T16, DESIGN.md DS-B01/B02, Known Deviations and Change Process, flow section 5, feature-plan rules. V2 SHA-256 matches the README.
Limitations: No tests, app or browser run. V2 was checked by hash and source text, not by interaction. Outside the delta I looked only for high-severity defects and found none. No repository file was changed.
```

## Accepted risks

The Standard review cap is two rounds. No high or medium issue remains. Carry these low findings into the approval hand-off.
They refine the checks for the approved behaviors. Keep the design and plan review bound to `52de7fd58`.

| Finding | Disposition and execution check |
|---|---|
| F11 | Accept. In E9 and T14 render `work_order_po_gaps` through `workOrderPoGapLabel` as visible text. Compare PO, WO and difference on touch with desktop. Test both a gap and no gap. |
| F12 | Accept. Use inline order T9 → T10 → T11 → T12 → T13 → T14 → T15 → T16. Include `U/rm/components/index.test.tsx` at T10. Exercise host pending state by unmounting the trigger. Check desktop spacing and mode state in T12. Test Ringkas cards and cross-width toggles in T14. Repeat held Priority across breakpoints in T16. T15 uses T12's toolbar. |
| F13 | Accept. In T10 refresh the active RM list and unit on `RECOMMENDATION_LOCKED`, `RECOMMENDATION_LEGACY_UNIT` and 404 as well as stale WO. Check the fresh gate before another attempt. Never replay a write automatically. See `apps/api/src/modules/application/forecast/recommendation/recommendation.service.ts:302–304`. |

F7 requires a user choice at approval. Both specified options passed review. This record grants no permission to implement or push.
Candidate lesson: verify touch access to supplementary values and repeat pending-operation checks after all layouts exist.
