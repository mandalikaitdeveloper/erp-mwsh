# CODE review r3 — RM supplier row errors

Reviewed commit: 9f6e0b90 (source diff unchanged since 52c67275)
Reviewer: Claude Code 2.1.311, Claude Opus, high; read-only tool allowlist.
Verdict: APPROVED

## Summary

The fix addresses the root cause. No high or medium finding remains. One low finding duplicates the shared unit-price bound in user-facing text.

## Findings and dispositions

### F1 — duplicated unit-price bound

Severity: low. Rule: DS-W03.

The Indonesian price message in `rm-supplier-table.tsx:128` duplicates the maximum and decimal precision from `packages/shared/src/lib/unit-price.ts:11-12`. A future contract change could leave the message stale without a type error.

Disposition: accepted risk for this bugfix. The current message matches the shared contract, tests pass, and the reviewer confirms the impact occurs only if the shared bound changes. A follow-up can expose shared constants for the UI message.

## Coverage

- Reviewed the bug report, r2 review record, security evidence, complete frontend diff, RM schema/table/test, picker hunk, form callers, shared RM schema, and unit-price bounds.
- Confirmed test coverage for missing supplier, invalid price, both errors together, and supplier row limits.
- Confirmed the security evidence scope covers the frontend diff.
- Checked idempotency, race conditions, N+1, frontend rules, UI wording/accessibility, and OWASP coverage.
- Reviewer did not run tests or gates. Author verification: frontend gate passed with 2,631 logic tests; UI suite passed with 1,780 tests; security scan passed for 13 changed files and 1 scope.

## Limitations

- Browser visual behavior was not checked.
- Reviewer noted the saved diff did not include the latest `RequestRMDTO` import. It was checked in HEAD; author typecheck passed after that import.
