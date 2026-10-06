# PR #62 CI repair

Execution: continue the authorized fix and delivery on `feature/forecast-percentages`.

## Findings and completed tasks

- [x] Read GitHub Actions run `37350311280`: backend integration had two
  failures; security quality had five evidence-format errors. SOP, frontend UI
  and migration jobs passed.
- [x] Reproduce both Issuance failures with eleven higher-quantity competitors
  filling the first page. Existing tests assumed the target FG was on page one.
- [x] Filter the existing default-window and response-contract requests by their
  fixture FG. Preserve period defaults, quantities, schema assertions and the
  separate global sorting/pagination tests. Scoped RED: 46 pass / 2 fail;
  GREEN: 48 pass / 0 fail.
- [x] Normalize the existing percentage-history evidence to the gate's required
  Scope, Findings, Remediation, Re-review and Status fields. No scanner weakening
  or new security claim. Scan using the actual PR base `origin/main`: PASS.

No production code, API contract, permission, migration, calculation or workflow
change. Test competitors use existing cleanup prefixes. Their per-fixture setup
queries do not introduce application N+1 queries.

## Code Review Summary

No issues found in the scoped test/document diff. Both fixtures remain within
their existing cleanup boundary; database and Redis restoration follows the
last runner. Existing production security reviews remain applicable.

## Verification

The isolated `flamboyan_test` / Redis DB 1 slot is owned by root. Backup:
`/private/tmp/flamboyan-ci-repair-backup-2026-10-06`. Full backend uses Bun 1.3.14,
matching CI. The first attempt with local Bun 1.3.10 rejected the newer
`--path-ignore-patterns` option before any tests ran; it is not pass evidence.
Full backend: 2,622 passed / 0 failed across 196 files, exit 0 (Bun 1.3.14).
Database restoration: pg_restore exit 0; Redis DB 1 restored to zero keys.
Workflow check: zero errors. Security scan against `origin/main`: PASS.
Hook and remote CI results are reported at delivery.
