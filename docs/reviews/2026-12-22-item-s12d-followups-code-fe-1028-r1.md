# Item S12d follow-ups — CODE review fe-1028 r1

- Reviewed SHA: `5e43ae69d1` (track `feature/item-s12d-followups-fe-1028`), diff `ed3861075..5e43ae69d1` (23 files, 1052 diff lines).
- Reviewer: `codex:gpt-6-luna`, effort medium, Orca worker `ctx_1b38d30468d1`, detached review worktree `item-s12d-review`;
  `git status --short` empty after. The first turn ended without a verdict (context); a continuation with bounded reads
  (200-line diff slices) produced the verdict.
- Result: **REVISE** (1 medium).

## Reviewer reply

Verdict: REVISE
Summary: Review found a BR2 form-state defect: hiding the dependent checkbox does not clear its value when plan_purchase
changes outside the purchase-step handler. The request converter suppresses the wire value, but the flag can return
ticked when purchase planning is turned back on.

Findings:
- id: F1028-R1
  severity: medium
  rule: FF02
  path: apps/web/src/features/item/fg/builder/components/fg-builder-step-detail.tsx:47
  evidence: The checkbox unmounts when planned is false, but this component has no effect to clear special_test_required;
  the test only toggles plan_purchase using setValue and never asserts form-state clearing
  (apps/web/src/test/item/fg/builder/fg-builder-special-test.test.tsx:72).
  fix: Clear special_test_required when plan_purchase becomes false in the form state, including transitions initiated
  outside the purchase-step controls.

Coverage: plan T12/T13 and notes, README BR/AC/AB rows, ui.md, all diff slices, changed item and QC form logic, report
keys, tests, expectation changes, and security evidence. Confirmed report key inclusion, BR5 locked tick/hint/card
behavior, and QC_SPECIAL_TEST_REQUIRED refetch handling.
Limitations: tests not run as requested; no visual evidence.

## Disposition (orchestrator)

F1028-R1 — **partly accepted**.
- Rejected: an effect for transitions outside the purchase step. The only writers of `plan_purchase` in the FG Builder are
  `fg-builder-step-pembelian.tsx:31` (`changePlanned`) and `:40` (`turnOff`); both set `special_test_required` to false
  (fix F1028-F1, `5e43ae69d1`). Load values come from the item (`builder.utils.ts:99-100`); the DB CHECK
  `items_special_test_required_purchasable_check` keeps the flag false while `plan_purchase` is false. The case at
  `fg-builder-special-test.test.tsx:84-97` clicks the real control and asserts `getValues("special_test_required") === false`.
- Accepted: the `turnOff` path (supplier rows + confirm dialog) has no test. Fix dispatch adds one case that fails when
  `fg-builder-step-pembelian.tsx:40` is removed.
