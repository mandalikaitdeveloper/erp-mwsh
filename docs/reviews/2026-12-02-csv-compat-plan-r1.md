# PLAN review r1 — CSV import from Excel and Google Sheets

Reviewed SHA: e018425d5
Reviewer: codex:gpt-6-luna, effort high, Orca worker (dispatch `ctx_3f363dfb85a5`, run `run_8397f6d26352`), detached review worktree
Author: claude:claude-opus-5-5
`git status --short` before and after the review: clean.

## Reply (verbatim; inline code spans were lost in the Orca transport)

Verdict: REVISE
Summary: [Certain] Plan mostly covers BR/AC and TDD, but it omits at least one current ParseCSV caller from explicit ownership and does not define how the planned helper exports through the shared package. ADR §8 merge assumptions also need an explicit boundary for the future S7d page and actual parser API.

Findings:
- id: F1
  severity: medium
  rule: Ownership rules (shared callers; A08)
  path: docs/plans/2026-12-02-csv-excel-sheets-compat.md:49-51
  evidence: has a caller in and the plan names it in T9; however also finds ? Actually ParseCSV references require broader scan, and T10's stated callers only test folders. Main concrete uncovered importer: is in T4 and covered. No uncovered production caller was confirmed. Existing is explicitly owned by T4/N2.
  fix: –
- id: F2
  severity: medium
  rule: E01 / API contract exports
  path: docs/plans/2026-12-02-csv-excel-sheets-compat.md:46
  evidence: T4 creates , but neither T4 nor another task lists ; ADR §6 says the function "is exported" and §8 requires to call it. The package wildcard export may permit direct imports, but the intended public import surface is unspecified.
  fix: State whether direct subpath import is the contract or assign the root re-export in T4, keeping single-track ownership.
- id: F3
  severity: low
  rule: –
  path: docs/architecture/0024-csv-import-excel-sheets.md:142-163
  evidence: §8 describes retaining S7d API , , and a future page update, while explicitly saying this branch does not add those symbols. The plan includes only the current branch and does not define who performs or verifies the later S7d merge resolution; this is ambiguous scope at the approved ADR boundary.
  fix: Clarify §8 as a downstream integration note and name the future owner/change point, or include an owned follow-up task when that merge is part of this change.

Coverage: SHA e018425d5; required AGENTS/CLAUDE/flow §5–§7/feature-plan guidance; complete plan, ADR 0024, stock-opname Count CSV, DESIGN review records; named API/shared/FE files and package scripts/configs; grep of ParseCSV, GetUploadedFile, sanitizeNumber and tests for old number rule; test glob compatibility; all BR1–BR9 and AC1–AC17 including AC11b/c and AC12b/c; N1/N6 arithmetic; T7 A08; ownership and task order.
Limitations: No tests or gates run. The plan does not supply a complete file-by-file Verification matrix for every acceptance criterion in the task rows, and I did not verify runtime behavior or future S7d branch contents.

## Dispositions

- F1 — rejected. The finding states "No uncovered production caller was confirmed" and gives no fix. Evidence: `ParseCSV` has 7 callers in `apps/api/src/modules` (suppliers, fragrance, FG, RM, FG issuance, RM issuance import services; stock opname `count-csv.utils.ts`). The behavior change lives in `apps/api/src/lib/csv.ts` (T7). T9 owns `count-csv.utils.ts`. T10 owns the route tests of the six import folders. No service file needs a change, because `ParseCSV` throws `BadRequestError` itself (ADR §3).
- F2 — accepted. The import surface was implicit. Fix: plan N1 names the subpath `@erp/shared/lib/csv-number` through `packages/shared/package.json:8` (`"./*": "./src/*.ts"`), the same pattern as `@erp/shared/lib/period-month` (63 imports). No root re-export.
- F3 — accepted (low, cheap). Fix: ADR §8 starts with "a downstream integration note, not a task of this plan". It names the merge owner (the branch that merges second into `staging`, or the `main` → `staging` back-merge). It records the 2026-12-02 user decision that S7d builds the shared primitives now, and that this branch copies S7d's committed text before its first code commit.

Candidate lessons: none.
