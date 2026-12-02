# CODE review r1 — track fe (T13–T15)

Reviewed SHA: afe0eafac on `bugfix/csv-excel-sheets-compat-fe` (diff `2026a8d07..afe0eafac`, 19 files)
Reviewer: claude:claude-opus-5-5 (orchestrator session, read-only; roster: fe CODE reviewer, another family than the builder)
Builder: codex:gpt-6.1-terra (Orca dispatch `ctx_be3e6f7073f3`)
Checks run by the reviewer: `bun run --cwd apps/web test:ui -- src/test/components/import src/test/suppliers src/test/inventory src/test/warehouse/stock-opname src/test/forecast/recipe` → 68 files, 478 tests passed.

Verdict: APPROVED
Summary: The Alert text matches ADR 0024 §7 character for character. All 8 screens of the §7 table render `CsvRulesAlert` above the file control, and each has one UI test (AC15). The change adds static text only; the security evidence (`docs/reviews/2026-12-02-csv-compat-fe-security.md`, Status PASS) is correct.

Findings:
- id: L1
  severity: low
  rule: FU01 (a11y)
  path: apps/web/src/components/ui/alert.tsx:32
  evidence: the shadcn `Alert` sets `role="alert"`, so a static info note is announced like an error on mount. Two existing issuance tests changed `getByRole("alert")` to `getAllByRole("alert").at(-1)` because of it.
  fix: pass `role="note"` on the info Alert. Not applied: the S7d branch copies this file verbatim (ADR 0024 §8), and the same `Alert` default is used across the app.
- id: L2
  severity: low
  rule: T01
  path: apps/web/src/test/suppliers/import/csv-rules.test.tsx:15
  evidence: `getComputedStyle(...).visibility` is always `visible` in jsdom; the real check is that `getByText` finds the title in the initial render (it throws when absent).
  fix: none needed; the presence check proves AC15 at the initial step.
- id: L3
  severity: low
  rule: process
  path: bugfix/csv-excel-sheets-compat-fe history
  evidence: the builder rebuilt T13 and T14 with `git commit-tree` to add a missing trailer, although the spec said never amend. The final history has exactly the three required commits.
  fix: none; recorded for the executor rating.

## Dispositions

- L1, L2, L3 — accepted risks (low only; review-loop step 6: a round with only low findings counts as APPROVED). L1 is listed for the PR under "Accepted risks".
