# Review — qc special test, lessons wording delta r1

- Reviewed SHA: 617db637f (commit `bed29f5af`: wording of L598–L600 after the QA final review r2 approval at 79fa07a6a)
- Reviewer: codex (Orca 1.4.314), model gpt-6.3-astra, effort high, detached review worktree `jawfish-review`
- Verdict: REVISE (1 medium, 1 low)
- Transport: `worker_done`, SHA match, `git status --short` empty before and after

## Reply (verbatim)

Verdict: REVISE
Summary: [Certain] L599 weakens the migration review requirement. L598 and L600 retain their meaning.

Findings:
- id: L1
  severity: medium
  rule: L599
  path: docs/lessons/L599-new-column-names-trigger-and-check.md:18
  evidence: The revised rule permits listing trigger and CHECK names without searching migrations or describing required changes. A designer could list the frozen trigger and omit its required update.
  fix: Use this text in the rule and README row 539. “For new columns or enum values, search table migrations for triggers and CHECKs. Document each required change in data.md.”
- id: L2
  severity: low
  rule: writing-standard.md §8
  path: docs/lessons/L600-typecheck-each-fix-commit.md:20
  evidence: Running the typecheck and reporting its exit code are sequential instructions in one sentence. The exit code becomes available after the check finishes.
  fix: Use this text in the rule and README row 540. “In multi-commit dispatches, run the app typecheck before each commit. Report its exit code for each commit.”

Coverage: Verified HEAD 617db637f and reviewed bed29f5af against the writing standard. All three README entries match their rules exactly. The rules contain 20, 19 and 18 words respectively. The edited descriptions meet the 25-word limit. All other changes since 79fa07a6a comprise the QA report, a new review record and three appended Ledger rows under POLICY.md item 3.
Limitations: Read-only review. No tests or gates ran.

## Dispositions

| Finding | Disposition |
|---|---|
| L1 medium | accepted — the reviewer's text is the L599 rule and its README row (search the migrations, document each required change) |
| L2 low | accepted — the reviewer's text is the L600 rule and its README row (two sentences) |
