# PLAN review r1 — po-number-six-digits

- Reviewed SHA: 348c631a7
- Reviewer: codex:gpt-6-luna, effort high (Orca worker, detached review worktree, dispatch ctx_f08c185df370)
- Author: claude:claude-opus-5-5
- Run worktrees `git status --short` after: clean

## Reply

Verdict: REVISE
Summary: [Certain] Plan review found three issues: omitted existing regression tests, an unsafe migration constraint swap, and incomplete file paths. The plan covers most BR and AC requirements, and the checked test commands use supported package scripts. No files were changed; runtime migration safety remains unverified because this was a read-only PLAN review.

Findings:
- id: F1
  severity: medium
  rule: feature-plan Task rules 3 and 7
  path: docs/plans/2026-11-26-po-number-six-digits.md:45
  evidence: T7 claims AC1, AC5, and AC6 fail first, but its test command omits apps/api/src/test/purchase/po/po.date-rule.test.ts, which asserts the approval number at lines 147-156, and apps/api/src/test/purchase/po/po.decision.routes.test.ts, which fixes the exhausted sequence at 10000 and asserts the 9999 cap at lines 107-113, 250-259, and 419-428. T7 also omits apps/api/src/test/purchase/receipt/receipt.fixtures.test.ts, which asserts fixture PO numbers have length 18 at lines 45-52. These tests will retain stale number expectations or fail outside the task verification.
  fix: Add the three affected tests to T7 Files and Verification; update their stale format and cap expectations test-first.
- id: F2
  severity: medium
  rule: D13 / migration integrity
  path: docs/plans/2026-11-26-po-number-six-digits.md:70
  evidence: N2 specifies dropping purchase_document_sequences_next_value_check and then adding the wider constraint. If these are separate autocommitted migration statements, production writes can pass while the CHECK is absent; a failed migration can also leave it absent.
  fix: Require an atomic constraint replacement in one ALTER TABLE statement or an explicit transaction, and verify the resulting SQL retains the CHECK if migration execution fails.
- id: F3
  severity: low
  rule: feature-plan Task rules Files column
  path: docs/plans/2026-11-26-po-number-six-digits.md:42-47
  evidence: The Files cells mix repository paths with unanchored entries such as `po-date-rule.test.ts`, `purchase/internal/purchase-order.shared.ts`, `purchase/po/amend/amend.utils.ts`, and `purchase/po/po.service.ts`. These strings do not exist as repository-root paths and the plan declares no base directory for resolving them.
  fix: Write each path relative to the repository root, or explicitly mark and define the base for every module-relative path.

Coverage: Read AGENTS.md, CLAUDE.md, docs/ai-development-flow.md §§5–7, the full plan and all five module docs, feature-plan skill, backend and frontend rule catalogs, the O4 migration instructions, package scripts and Vitest configs. Checked task paths, BR1–BR9 and AC1–AC20 mapping, test-path support, N1–N5 code citations, existing number and cap assertions, task ownership and dependencies, and migration SQL ordering.
Limitations: Did not run tests or gates, as instructed. The planned migration SQL does not exist yet, so I could assess its specified order but not inspect or execute the generated SQL.
## Dispositions

- F1 (medium) — accepted in part. `po.date-rule.test.ts:155` and `po.decision.routes.test.ts:107`, `:250`, `:419` assert the 4-digit number and the 9999 cap: added to T7. The author also found `po.detail-number.test.ts:195-224` (automatic numbers): added to T8. Rejected part: `receipt.fixtures.test.ts:45-52` checks a fixture number that the fixture builds itself (`receipt.fixtures.ts:173`), not the formatter; plan note N0.
- F2 (medium) — accepted. N2 swaps the CHECK in one `ALTER TABLE` statement; the migration test asserts the new bound.
- F3 (low) — accepted. Files cells use repository-root paths.

## Candidate lessons

- None new: F1 is covered by L174 (grep tests outside the module that assert a changed value); the plan missed the grep for generated values. No new rule.
