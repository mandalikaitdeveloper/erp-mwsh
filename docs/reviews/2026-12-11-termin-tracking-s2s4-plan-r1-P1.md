# PLAN review r1 — slice P1 (S2+S3 plan) — termin-tracking S2–S4

- Reviewed SHA: d84aa520e
- Reviewer: codex (Orca structured worker), model gpt-6-luna, effort high
- Author: claude-opus-5-5
- Spec: /tmp/purchase-termin-tracking-s2s4/spec-plan-P1-r1.txt
- Note: the first turn ended without `worker_done`; the reply came after one `send` asking for it (no second review).

## Reply

```text
Verdict: REVISE
Summary: [Certain] The S2 and S3 tasks broadly cover the planned behavior, but T13 and T21 specify shipment validation checks that their listed UI tests do not own. The plan needs to assign those checks to route tests or explicitly cover them in an appropriate UI test.

Findings:
- id: F1
  severity: medium
  rule: PLAN / screen AC coverage
  path: docs/plans/2026-12-11-termin-tracking-s2-s3.md:69
  evidence: T21 says its UI tests verify AC31 and AC43 field errors, but AC31 only requires the API to return 422; AC43 requires a 422 and no stored shipment. The listed test is a UI test and cannot establish the API response or storage outcome. AC31 UI-test requirement is also absent from the README criterion.
  fix: Put AC31 and AC43 API status and persistence checks in a backend route test task, and align the README test coverage with the plan.
- id: F2
  severity: medium
  rule: PLAN / verification
  path: docs/plans/2026-12-11-termin-tracking-s2-s3.md:69
  evidence: T21 lists tracking-form.test.ts for test:logic and tracking-shipment-sheet.test.tsx for test:ui, but assigns AC31 and AC43 field errors to test:ui. Client-side field errors are covered by schema/form logic tests, not guaranteed by the sheet UI test as written.
  fix: Specify field-error assertions in the relevant UI test, or assign them to test:logic and reserve route and persistence assertions for backend tests.

Coverage: AGENTS.md; docs/plans/2026-12-11-termin-tracking-s2-s3.md; feature-plan skill and plan-checks; prompt-review PLAN checks; module README, UI, API, data, and flow docs in both purchase tracking folders; package test scripts, web Vitest configs, and API scoped-test runner.
Limitations: Did not run tests or gates as instructed. Did not inspect every implementation and test file named in the plan.
```

## Dispositions

- F1 accepted. T16 names the route tests through `app.request` for AC31 and AC43, each with "no shipment row added". The
  README rows AC31 and AC43 now say "route test + FE UI test"; AC30 and AC31 name the screen of the shipment sheet
  (`/purchase/tracking/$poSlug`), not PO Delivery, which has no write (ui.md → PO Delivery). AC31 gains the screen clause
  "the field shows the error", which ui.md → Shipment sheet already required; no business rule changes.
- F2 accepted. T21 splits the checks: `tracking-form.test.ts` (`test:logic`) owns the client field rules; the sheet UI test
  owns the rendered field message after a client error and after a server 422.
