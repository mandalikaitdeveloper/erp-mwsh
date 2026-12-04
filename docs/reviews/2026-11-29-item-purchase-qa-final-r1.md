# Item purchase data (S2) — QA final review r1

Reviewed commit: 7f6540955
Reviewer: codex gpt-6-luna, effort medium, cli `codex exec -s read-only`
Review worktree detached at 7f6540955; `git status --short` empty before and after.

## Reply

Verdict: REVISE
Summary: The reviewed commit matches `7f6540955`. **[Certain]** The QA report and its ledger self-review do not identify the reviewed commit consistently: the report was added after the commit it names as its head.

Findings:
- id: QF-1
  severity: medium
  rule: -
  path: docs/plans/2026-11-29-item-purchase-data.md:156
  evidence: The QA self-review row records `ff528cca8`, while `git diff --stat ff528cca8..7f6540955` shows the QA report was added in that range. The report itself names `ff528cca8` as its head at `docs/qa/2026-11-29-item-purchase-data.md:4`.
  fix: Update the QA report and ledger self-review to identify the commit containing the reviewed QA report, then record that review.

Coverage: Confirmed the initial SHA; checked the QA rules, report, plan ledger, branch r5 review, both security evidence files, and test titles and assertions for AC1, AC3, AC5, AC6, AC7, AC8, AC18, AC19, and AC20 across API and web tests. The report lists a disposition for each QA finding; both security files end with `Status: PASS`, and their re-review commits are on the branch. No password, token, cookie, or reset link appeared in the QA report.
Limitations: Did not run tests, as instructed. Reviewed the branch diff summary; did not inspect every changed source file.

## Dispositions

- QF-1 (medium): **accepted.** A commit cannot name its own SHA. The report now names `ff528cca8` as the last code commit (the tested code) and states that the report commit `7f6540955` and later change only docs; the ledger row names the range `ff528cca8 → 7f6540955`.
