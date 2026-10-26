# CODE review r1 — stock summary period, whole branch (bugfix/stock-summary-period)

Reviewer: Codex CLI `gpt-6-luna`, effort medium, `codex exec -s read-only`, new session. Authors: contract and docs Claude Code `fable-5-1`; be Claude Code `sonnet`; fe AGY `gemini-3.8-flash-high`. Reviewed commit: `ad026387` (diff `main..ad026387`, apps and packages).

Verdict: REVISE
Summary: [Certain] Contract and month handling align across apps. Summary-page errors are hidden, and the README status tables omit the new 400 range errors.

Findings:
- id: F1
  severity: medium
  rule: FU04
  path: apps/web/src/features/inventory/rm/stock/components/stock-summary.tsx:16
  evidence: Scenario: the URL holds a reversed or over-12-month range; the API returns 400. The page ignores `isError` and renders `DataTable` with empty data, so the user sees no error. The FG page has the same issue.
  fix: Render an error state with a retry action for the summary queries in both RM and FG pages.
- id: F2
  severity: low
  rule: -
  path: apps/api/docs/application/inventory/rm/stock/README.md:457
  evidence: The summary range checks return 400, but the routing table lists only 401, 403, and 422. The FG table has the same omission. The README prose documents the 400 cases; the Postman descriptions omit them too.
  fix: Add 400 to both summary error lists. Document the reversed-range and over-12-month errors in both Postman summary descriptions.

Coverage: read in full: AGENTS.md, CLAUDE.md, the plan, the four prior CODE review records, both security records, the saved diff in 150-line chunks, both stock services and summary pages, both rule catalogs, both README routing sections, the Postman summary entries. Read in part: adjacent FE hook and UI patterns; test files and the plan ledger.
Limitations: no tests or browser run. Gate results come from the plan ledger. No remaining UTC-month call in the plan-named production paths; `apps/api/src/modules/application/outlet/stock/stock.utils.ts` still uses the UTC month, outside the plan scope.

## Dispositions

- F1: accepted. The RM list page (`components/index.tsx:123`) already renders an error state with a retry button on `isError`; the summary pages predate it and never did. Fix dispatch to the fe owner: the same pattern in both summary pages, with a UI test that mocks `isError: true` and expects the error text and the retry button.
- F2: accepted. Docs owner (orchestrator): add 400 to the summary rows of both README routing tables and to both Postman summary descriptions.
- Note (no finding): `outlet/stock/stock.utils.ts` `resolvePeriodMonth` uses the UTC month for the outlet stock view default. It is outside #140 and this plan (the plan names receipt and the integration outlet stock). Reported to the user as a follow-up candidate.
