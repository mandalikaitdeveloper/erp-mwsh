# CODE review whole branch, round 3 fix-only — wo-single-approval

Reviewed commit: 49b44850 (main checkout, branch feature/wo-single-approval) · Reviewer: codex-cli `exec -s read-only` · Model: gpt-6-luna · Effort: medium (user choice) · Mode: read-only · Scope: `ba1eb8fc..49b44850` without `docs/reviews/`, 18 files plus the Postman diff

## Reviewer reply (verbatim)

Verdict: APPROVED  
Summary: [Certain] w6b F1 fixed: matching choice now clears only its own message. No high or medium findings; three low documentation and test reliability gaps remain.

Round-2 status:
- w6b F1: fixed — [po-editor.tsx:186–189](/Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/features/purchase/po/components/form/po-editor.tsx:186) derives messages from current watched choices; [po-incomplete.ts:99–106](/Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/features/purchase/po/po-incomplete.ts:99) answers `charges` and `vat`. Tests cover clearing only the matching message and restoring it when the switch turns off.

Findings:
- id: F1
  severity: low
  rule: T06
  path: [anchor-group.qc.test.ts:22–24](/Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/src/test/forecast/rm/anchor-group/anchor-group.qc.test.ts:22)
  evidence: `PERIOD` is computed once at module load, while `receiveAndCount` creates receipts in the current Jakarta month. If test execution crosses a month boundary after import, the fixture receipt and read period differ; the QC stock assertions can fail.
  fix: Derive period from the receipt date inside each test, then use that period for forecast rows and reads.

- id: F2
  severity: low
  rule: -
  path: [purchase-wo-single-approval-fe-uit.md:77](/Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/testing/purchase-wo-single-approval-fe-uit.md:77)
  evidence: U-09 names A2 as actor, but result says “decide buttons (approver account).” Record does not establish that expected A2 actor ran this case.
  fix: Record the actor actually used and mark any actor substitution as a deviation, or rerun with A2.

- id: F3
  severity: low
  rule: -
  path: [api.md:152](/Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/modules/purchase/wo-single-approval/api.md:152)
  evidence: API docs say Postman should add `no_additional_charges` and `vat_exempt` to amend examples. The Postman amend body shown in the diff contains neither field.
  fix: Add both optional fields to amend example, or update API docs if the example is intentionally minimal.

Coverage: (apps/api/src/test/forecast/rm/anchor-group/anchor-group.qc.test.ts: 109 lines), (apps/api/src/test/purchase/po/completeness.utils.test.ts: 40 lines), (apps/web/src/features/purchase/po/components/form/po-editor.tsx: 387 lines), (apps/web/src/features/purchase/po/po-incomplete.ts: 107 lines), (apps/web/src/test/purchase/po/components/po-editor.wo-single-approval.test.tsx: 175 lines), (apps/web/src/test/purchase/po/form/po-incomplete.test.ts: 129 lines), (docs/lessons/L061-lock-order-all-writers.md: 48 lines), (docs/lessons/L063-no-db-test-during-full-suite.md: 28 lines), (docs/lessons/README.md: 82 lines), (docs/modules/README.md: 34 lines), (docs/modules/purchase/wo-single-approval/README.md: 199 lines), (docs/modules/purchase/wo-single-approval/api.md: 152 lines), (docs/modules/purchase/wo-single-approval/data.md: 52 lines), (docs/modules/purchase/wo-single-approval/flow.md: 184 lines), (docs/modules/purchase/wo-single-approval/ui.md: 69 lines), (docs/plans/2026-10-28-wo-single-approval.md: 181 lines), (docs/prd/README.md: 65 lines), (docs/testing/purchase-wo-single-approval-fe-uit.md: 106 lines). Context read: AGENTS.md, CLAUDE.md, docs/product-context.md, docs/reviews/2026-11-02-wo-single-approval-code-branch-fix-r2.md, docs/conventions/testing-policy.md, backend rules.md and rules/testing.md, frontend rules.md, completeness.utils.ts, forecast.stock.shared.ts, relevant route/schema files, QC fixture files, and all four required review inputs.

Limitations: Static review only. No tests, gates, browser run, or Git commands, as instructed. Postman collection inspected through its diff only.
## Disposition (author)

- F1 (low, T06): accepted. `anchor-group.qc.test.ts` reads the period per test (`currentPeriod()`), and `groupOf`
  takes the same period, so the forecast row, the receipt, and the read use one month. 6/6 at 2026-10-20,
  2026-11-02, and 2027-01-15 (clock preload). No RED: the boundary crossing is not reproducible in one run.
- F2 (low): accepted. U-09 ran as A4, not A2. The UIT row now records this as a deviation, with the reason:
  A4 holds `approve`, so it is the actor that could see the inbox and the decide buttons.
- F3 (low): accepted. Postman: the two flags added to "Create PO Manual", "Create PO From Forecast",
  "Replace PO Draft" (both `true`), and "Amend PO" (both `false`, with the send-only-when-changed note).
  Example responses added: `PO_INCOMPLETE` and `IDEMPOTENCY_CONFLICT` on "Submit PO",
  `PURCHASE_ORDER_INVALID_STATUS` on "Approve PO", `PO_CHARGE_CHOICE_CONFLICT` on "Update PO Draft
  Financials". `postman:validate` ✓. The two 409 examples show `<message from the API>`, not an invented text.

Verification after the fixes: API suite 4367/4367 on `49b44850` (before F1, the F1 change is test-only);
the QC test file 6/6 at three dates; API typecheck and conventions 0 error.
