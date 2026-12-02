# QA final review r1 — CSV import from Excel and Google Sheets

Reviewed SHA: 738c2b5e0 (the QA report commit; `git diff --stat 7888e9d68..738c2b5e0` holds docs only)
Reviewer: codex:gpt-6-luna, effort medium, Orca worker `ctx_1b1624bf13f4`, detached review worktree
Author: claude:claude-opus-5-5 (QA position in solo mode)
`git status --short` of the review worktree before and after: clean.

## Reply (verbatim)

Verdict: REVISE
Summary: Report includes BB-A and WB rows, but the result claims complete PASS while documented code branch review is r1 approved; verification lineage and evidence references need correction. Environment uses a development Redis index despite stating disposable DB, so write-target isolation is unclear.

Findings:
- id: F1
  severity: medium
  rule: docs/qa/README.md
  path: docs/qa/2026-12-02-csv-excel-sheets-compat.md:18
  evidence: QA report references screenshots and worker report under /tmp, while README requires screenshots, harness, and state under .design-board/qa/<topic>/.
  fix: Move evidence to the required repository-local QA evidence path or document an allowed evidence location in README.

Coverage: Checked head SHA, diff stat after code review, QA README, plan discovery/AC and ledger references, QA black box/white box rows, environment, findings, and security note. Limitations: Did not verify every cited test title/path/line or every review/security record against their files.

## Dispositions

- F1 — accepted. `docs/qa/README.md:33-34` requires `.design-board/qa/<topic>/`, never `/tmp` (L208). Fix: every screenshot, the worker report, the worker specs, and the sample files are copied to `.design-board/qa/csv-excel-sheets-compat/` (gitignored), and the Environment section names that path.
- Summary note on Redis — accepted as a clarification. The Environment section now names Redis index 1 on port 6379 and states that only preview cache keys were written; no Execute, no job, no table row.
- Summary note "result claims complete PASS while the code branch review is r1 approved" — no change. The report says `Result: PENDING (user black box sign-off; solo only)`, and an APPROVED CODE branch r1 closes that gate (`orchestrator/references/review-loop.md` step 3: leave the loop at the first APPROVED).

Candidate lessons: none; L208 already holds the rule.
