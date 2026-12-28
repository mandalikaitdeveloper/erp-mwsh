# CODE review — staging merge into check-positions batch API (PR #1109), delta

Reviewed commit: `722e87623c` (merge of `origin/staging` `9116303b9e` into `783d617943`)
Reviewer: Codex CLI, model gpt-6.2-sol, effort high, `codex exec -s read-only` with `CODEX_HOME=~/.codex`
Reason: `POLICY.md` → Manual merge rule item 3. The merge from the PR base resolved a conflict in `docs/lessons/README.md`.
Delta: `git show --remerge-diff 722e87623c` (docs/lessons/README.md, docs/lessons/L668-limit-github-calls-to-owned-commits.md, docs/plans/2026-12-26-check-positions-batch-api.md)
Result: APPROVED

Verdict: APPROVED
Summary: The merge keeps every lesson row of both parents, with 668 ids in order and no repeat. Staging keeps L667, the live citations of the check-positions lesson use L668, and each file under apps/, packages/, scripts/, and .github/ equals one parent.
Findings:
- MD-F1 · low · `docs/plans/2026-12-26-check-positions-batch-api.md:69`. The phrase "staging took L667" was not specific, and the ledger also keeps the old id. Fix: use the reviewer text. Disposition: fixed in the commit of this record with the reviewer text.
Coverage: The CODE review guide, the lesson merge rule, `POLICY.md` item 3, and the writing standard; both parents; the L667 file and the L668 title; citations in the live paths; the plan changes since the r4 SHA `fcdf2e9d99`.
Limitations: Static and read-only. No git, tests, or CI gates run.

## Candidate lessons

None new. Two branches took the same next free lesson id; the existing renumber practice of `lessons-learned` covered it.
