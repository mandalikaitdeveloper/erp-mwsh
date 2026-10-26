# CODE review r1 — stock summary period, track be (branch bugfix/stock-summary-period-be)

Reviewer: Codex CLI `gpt-6-luna`, effort medium, `codex exec -s read-only`, new session. Builder: Claude Code `sonnet` (worker). Reviewed commit: `d4ffe6bf` (diff `bcb2fbe6..d4ffe6bf`, 13 files).

Verdict: REVISE
Summary: [Certain] Receipt reversal now uses the Jakarta business month, but an existing receipt test still expects the UTC month. That test can fail during month-boundary hours; its changed test file makes this in scope.

Findings:
- id: F1
  severity: low
  rule: T06
  path: apps/api/src/test/purchase/receipt/receipt.service.test.ts:893
  evidence: The test compares the reversal period with `currentTestPeriod()`, which derives the UTC month in `receipt.fixtures.ts:13-16`. During 17:00–23:59 UTC on a month's last day, Jakarta is already in the next month, so the expectation disagrees with the service. Failure depends on the run time near the boundary.
  fix: Derive the fixture period from the shared `currentPeriodMonth()` and convert it to the UTC first day, or compute the expected reversal period with that helper. Keep seeded periods and expectations on the same business-month basis.

Coverage: plan, product-context stock section, AGENTS.md, CLAUDE.md, backend rules, code-review and security-review skills, testing policy, security evidence, shared period helper. Diff in 150-line segments. Requested service ranges and test files in segments; receipt fixture lines 13–16. Unchanged test sections not fully reviewed.
Limitations: no tests or checks run.

## Dispositions

- F1: accepted. The worker flagged the same gap in its report ("receipt.fixtures.ts still builds the current period from the UTC month") and left it because the orchestrator's spec listed the ownership path as `apps/api/src/test/purchase/po/receipt/` while the file lives in `apps/api/src/test/purchase/receipt/`. The fix dispatch grants that path. Fix: `currentTestPeriod()` in `receipt.fixtures.ts` builds the UTC first day of the Jakarta month through `currentPeriodMonth()` from `@erp/shared/lib/period-month`; `monthsBefore` keeps its arithmetic.
