# QA final review — qc sampling standard — round 1

- Stage: CODE, QA final review (`.agents/prompt-review.md` → Team mode)
- Reviewed commit: 831fd98d2 (QA report commit, branch feature/qc-aql-engine); merge base 4703c3476
- Reviewer: claude:sonnet (effort low), read only. QA final reviewer chosen by Mikael (plan ledger, T32 row of 2026-12-06).
  Another model family than the QA authors (codex gpt-6.2-sol, gpt-6-luna)
- Result: APPROVED with 1 low (R1: the record `2026-12-06-qc-sampling-standard-code-fix-r2.md` lacked the slice 4 reply).
  R1 fixed in round 2 (`2026-12-07-qc-sampling-standard-qa-final-r2.md`)

The reply follows verbatim.

Verdict: APPROVED

Summary: [Certain] Report coverage is complete: 40 BB rows for AC1–AC40, 16 WB rows for BR1–BR16, and 15 AB rows for AB1–AB15, matching the README. [Certain] Q1–Q17 each have an owner and a status. Every cited fix SHA is in `4703c3476..831fd98d2` and touches the files its finding names. [Certain] The BE and FE security re-reviews state `security-quality: PASS (206 changed files, 2 security scope(s))`, matching the report. Result and Sign-off are consistent, with no open high or medium finding. [Certain] One low finding: the review record `docs/reviews/2026-12-06-qc-sampling-standard-code-fix-r2.md` lacks the slice 4 approval.

Findings:
- id: R1, severity: low, path: docs/reviews/2026-12-06-qc-sampling-standard-code-fix-r2.md:779-781. Evidence: the header says "APPROVED (slices 2 and 4); no open finding". The body has no slice 4 round-2 verdict. Line 779 starts "## Slice 4" with "Verdict: REVISE", the same F1 medium as round 1. Lines 20-60 echo the round-1 slice 2 diff. The file ends in a raw tool-log tail (`team:whoami` failure, "codex"). The plan ledger row `review-CODE T45 r2` (plan line 1523) records APPROVED with no open finding. The slice 4 fix (`actor_id` check) shows as a diff hunk at lines 53+ and in commit `6e562463f`. The file never states the round-2 slice 4 verdict itself. Fix: replace the slice 4 section with the actual round-2 reply (Verdict APPROVED), and trim the trailing raw log. A statement from the orchestrator would also do. I did not check whether slice 4 was re-run.

Per-stage check of the last round, with `ls docs/reviews | grep qc-sampling-standard`:
- APPROVED: design r5, plan r7 (plan d5 also APPROVED), code-be r2, code-fe r2, code-branch r1 (the final verdict is APPROVED; the earlier REVISE blocks are per-slice and were dispositioned), qa-fix r1, r2, r3, and qa-fix2 r1.
- Not APPROVED in the file: code-fix r2 (see R1). The plan ledger records APPROVED for it.
- No review stage lacks both an APPROVED verdict and a recorded ledger disposition.

Coverage:
- AC, BR and AB counts:
  - Report: BB1–BB40, WB1–WB16, AB1–AB15. README: AC1–AC40, BR1–BR16, no gaps.
  - Each BB maps to a distinct AC in order.
  - Each WB maps to a distinct BR in order.
  - AB1–AB15 each have code location, control, test and result.
- Findings Q1–Q17:
  - All 17 have an owner and a status. Q2 is accepted design behavior, Q7 conforms, Q12 is an observation, and the rest are fixed.
  - Spot-checks via `git show --stat`: Q1 `a25b9acf4` (web read-guard and scope files, router, T46.1 test). Q4 `81c54c756` (migration and database test). Q6 `e10fe5ed7` (incoming.route.ts and body-limit test). Q14 `cfc484eab` (the BE and FE security files). Q17 `50ed20d36` (shared schema, schema test, routes test, README, plan).
  - I also confirmed Q3, Q5, Q8–Q11, Q13, Q15 and Q16 ancestry. All are ancestors of `831fd98d2`.
- Plan ledger: `self-review` rows exist for SA (`16e92a863`), ARC (`60c984127`), BE (`0f03f5566`), FE (`0d1bdcf45`) and QA. The QA rows are at `056ed5518`, `cfc484eab` and `1a074a3af`.
- Security evidence: both "Integration re-review (QA fixes, 2026-12-07)" sections contain `security-quality: PASS (206 changed files, 2 security scope(s))`.
- Sign-off: five boxes are checked and only "separate QA final review" is unchecked. The Result line says PASS. The "Result: FAIL" on line 7 refers to the first run.

Limitations: I read the report and review files by header, verdict lines and selected sections. I did not read all 1,200 lines of code-branch-r1. I did not open the cited test files, so I did not verify test names, `file:line` anchors or that the tests pass. I ran no tests or gates, and I did not check `.design-board` logs or PR #784 parity.
