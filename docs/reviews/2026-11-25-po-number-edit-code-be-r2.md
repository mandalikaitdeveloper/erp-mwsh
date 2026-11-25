# CODE review r2 (track be, delta) — po-number-edit

- Reviewed SHA: 9a586963b (`git diff 607b18a9c..9a586963b -- apps/api packages/shared docs/reviews`, 15 files)
- Reviewer: codex:gpt-6-luna, effort high, Orca worker (dispatch ctx_41d33398f5ed)
- Builder: opencode:9inf/deepseek-v4.1-flash-1017
- Verdict: REVISE (r1 F1–F3 fixed, F4 open; new F5 low)

## Reply

```text
Verdict: REVISE
Summary: [Certain] F1–F3 are fixed in the service and route, with tests asserting the returned validation errors and unchanged persisted state. F4 remains open because the adjusted fixtures still derive their period from the real clock; one specific legacy WO-locked number-only regression also lacks a direct test.

Earlier findings:
- F1: fixed — amend.route.ts:15 validates with the canonical RequestPurchaseOrderAmendSchema, and amend.number.routes.test.ts:134 asserts empty and whitespace reasons return 400 with the reason field issue and no writes.
- F2: fixed — amend.service.ts:86-93 validates every supplied po_number against the final date month; amend.number.test.ts:285 asserts the stored number on a different-month move returns 422 and preserves PO date, number, version, and sequences.
- F3: fixed — amend.service.ts:64-71 validates nextPoDate whenever a changed date or number enters the section; amend.number.test.ts:147 asserts a number-only amend on legacy future-dated free PO returns 422 and preserves persisted state.
- F4: not fixed — po.publish-races.test.ts:20 uses currentPeriodMonth() with the implicit real clock, and po.service.test.ts:198 initializes NOW from new Date(); neither freezes or injects a fixed time as N5 requires. Some paired draft fixtures also use new Date() for po_date.

Findings:
- id: F5
  severity: low
  rule: T01, T06
  path: apps/api/src/test/purchase/po/amend/amend.number.test.ts:147
  evidence: No amend test covers a legacy WO-locked PO whose stored date differs from its WO month, then a number-only change.
  fix: Add a legacy WO-locked number-only amend case; assert 422 on po_date and that the PO date, number, version, and sequence remain unchanged.

Coverage: all 15 delta files; BR9/AC19, AC14, AC20–AC22, AC3 still covered; amend without date or number skips the section; AC25 400 keeps field-path and no-write assertions. No new production finding.
Limitations: Tests and gates were not run (read-only review).
```

## Dispositions

- F4 accepted (still open). Plan N5: "tests fix the clock, never the wall time". Fix: `setSystemTime(FIXED_NOW)` from `bun:test` in `beforeAll`, reset in `afterAll` (precedent `src/test/integration/stock-document/stock-document.service.test.ts:17`).
- F5 accepted (low, cheap): add the legacy WO-locked number-only test.
