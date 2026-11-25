# CODE review r1 (track be) — po-number-edit

- Reviewed SHA: 607b18a9c (`git diff 0c05c6ed4..607b18a9c -- apps/api packages/shared docs/reviews`)
- Reviewer: codex:gpt-6-luna, effort high, Orca worker (dispatch ctx_06bd8a65c796)
- Builder: opencode:9inf/deepseek-v4.1-flash-1017
- Verdict: REVISE (0 high, 3 medium, 1 low)

## Reply

```text
Verdict: REVISE
Summary: [Certain] Review commit 607b18a9c found contract-layer drift and two amend behavior gaps; the changed tests did not show weakened assertions except the planned FK Restrict-to-Cascade migration expectation. I did not run tests or gates, as instructed.

Findings:
- id: F1
  severity: medium
  rule: H01
  path: apps/api/src/modules/application/purchase/po/amend/amend.schema.ts:11
  evidence: The backend feature schema exports RequestPurchaseOrderAmendBodySchema as a local wire schema, overriding the shared reason constraint. This means request validation is no longer only the @erp/shared contract.
  fix: Keep amend.schema.ts as a re-export; place any permitted request-specific derivation inline in amend.route.ts, or update and lock the canonical shared schema if the contract itself must change.
- id: F2
  severity: medium
  rule: BR10, H02
  path: apps/api/src/modules/application/purchase/po/amend/amend.service.ts:56
  evidence: When the request supplies po_number equal to the current number while moving the date to another month, requestedNumber becomes null. The service silently allocates an automatic number instead of rejecting the supplied number for its month mismatch, contrary to the manual-number request contract.
  fix: Distinguish an omitted po_number from a supplied value; validate a supplied number against the final PO date even when it equals the stored number. Add a test for moving months while supplying the current number.
- id: F3
  severity: medium
  rule: BR3, D12
  path: apps/api/src/modules/application/purchase/po/amend/amend.service.ts:67
  evidence: The PO date rule runs only when po_date is present. A number-only amend can therefore change a legacy free PO whose stored date is in a future month, despite BR3 requiring the date rule during the change action.
  fix: Validate nextPoDate against the WO-derived date rule whenever the date or number change action runs; test a number-only amend on a future-dated free PO.
- id: F4
  severity: low
  rule: T06, plan N5
  path: apps/api/src/test/purchase/po/po.publish-races.test.ts:48
  evidence: Several adjusted fixtures derive WO month and year from new Date().getUTCMonth()/getUTCFullYear() without a fixed clock; related examples are po.flag-off-publish.test.ts:59 and po.wo-locks.test.ts:48. N5 requires fixtures to use an injected or fixed business clock, and UTC month can differ from Asia/Jakarta business month near month boundaries.
  fix: Use a fixed test timestamp or inject the period into each fixture from currentPeriodMonth with a deterministic now value.

Coverage: (full block in the Orca reply of ctx_06bd8a65c796) BR1–BR14 mapped to named tests; AC1–AC29 and AC31 have backend tests, AC30 is QA/UI. OWASP: A06 and A08 found (F2, F3); A01, A05, A07, A09, A10, API3, API4, API9 not found; A02, A03, A04, API10 n/a; idempotency n/a; races reviewed (sequence locks, registry key, stale version); N+1 not found.
Limitations: Tests, typecheck, conventions, migration checks, and security scan were not run (read-only review).
```

## Dispositions

- F1 accepted. The orchestrator pre-check flagged the same drift. Root cause: AC25 said 422, but the
  existing amend answers 400 for a blank reason through `validate("json", …, 400)` with the field
  path `reason` (`src/lib/validator.ts:15`). Fix: delete `RequestPurchaseOrderAmendBodySchema`, route
  validates with the shared `RequestPurchaseOrderAmendSchema`, remove the service blank check, test
  expects 400 with `details[].path = ["reason"]`. AC25 changes to 400 (README, design fix).
- F2 accepted. The web app never sends the stored number (`po-amend-payload.ts`), so only a direct API
  client hits it. Fix: a supplied `po_number` always passes `assertManualNumberMonth` against the final
  PO date; equal to the stored number and same month stays a no-op (BR9).
- F3 accepted. BR3 holds "in the change action". Fix: run `assertPurchaseOrderDateAllowed` on
  `nextPoDate` whenever the date and number section runs; error path `po_date`.
- F4 accepted (low, cheap). Fix: derive the fixture WO month from the Asia/Jakarta business month of a
  fixed `now`, through the shared period helper, not `getUTCMonth()`.
