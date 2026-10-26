# CODE review r1 — stock summary period, track fe (branch bugfix/stock-summary-period-fe)

Reviewer: Codex CLI `gpt-6-luna`, effort medium, `codex exec -s read-only`, new session. Builder: AGY CLI `gemini-3.8-flash-high` (worker). Reviewed commit: `ed469d78` (diff `bcb2fbe6..ed469d78`).

Verdict: REVISE
Summary: [Certain] The RM and FG summary show a wrong value when a row has fewer months than the first row. The service tests, the month options, the headers, and the security evidence match the scope.

Findings:
- id: F1
  severity: medium
  rule: -
  path: apps/web/src/features/inventory/rm/stock/components/summary-table/columns.tsx:26
  evidence: When a row has no entry for `periodMonth`, the fallback `months[idx]` shows the value of another month under that header. FG has the same behavior. The union `{ period_month: string }[] | string[]` is not needed; the caller passes only the response `months` objects.
  fix: Remove the index fallback in both column files. Render an empty cell when `.find()` finds no month. Narrow the parameter to the response month objects.

Coverage: read in full: AGENTS.md, CLAUDE.md, docs/DESIGN.md rules, the plan, the saved diff 1–1161, period-month-options.ts and its test, both services and tests, both column files and summary pages, both UI tests, use.stock.ts 225–295, reject service 1–50. Read in part: adjust-dialog and import preview (RM, FG) at the `last7MonthOptions` call sites; the frontend rules, the review and security checklists, the testing policy.
Limitations: no tests or browser run. FU05 N/A accepted: read-only cells, no new interactive control. Headers safe on empty or loading data; `useMemo` depends on `dataMonths`; options descending from the Jakarta helper; month names in one place; callers keep `last7MonthOptions()`.

## Dispositions

- F1: accepted. The backend returns the same `months[]` for every row of one response, so the fallback never fires today, but it hides a future mismatch behind wrong data. Fix: drop the fallback and the union; an empty cell when the month is absent; a UI test with a row that lacks one month expects an empty cell under that header.
