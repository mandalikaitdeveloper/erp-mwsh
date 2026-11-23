# CODE review — qc-count-decision-ux, whole branch, change 2 and change 3

## Round 1

- Base `f4f4d6b29`, reviewed HEAD `e7822b50e`. Split by builder family.
- apps/api and packages (builder Claude Sonnet): Codex `gpt-6-luna` high read-only. Verdict: APPROVED, 2 low (docs).
  - F1 (low): qc README Actors row "Correct a count" still `planned`. Accepted: `implemented`.
  - F2 (low): tracking README AC23–AC24 still describe the old BR16 reason rule. Accepted: struck, replaced by BR31.
- apps/web (builder Codex): Claude Opus high. No verdict: the reviewer hit the usage limit ("You've hit your 5-hour limit"). Round 1 for apps/web must run again after the limit resets.
- Raw replies: `/tmp/qc-count-decision-ux/c23-be-out.txt`, `/tmp/qc-count-decision-ux/c23-fe-out.txt`.
