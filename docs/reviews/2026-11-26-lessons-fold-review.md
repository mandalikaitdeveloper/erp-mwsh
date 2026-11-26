# Review: lessons-fold (docs job, plan mini)

Plan: `docs/plans/2026-11-26-lessons-fold.md` · Builder: claude:opus (T1 to T3, user choice) · Coordinator: claude:sonnet
Reviewer: codex:gpt-6-luna, effort `high`, `codex exec -s read-only` · Cap: 3 rounds

## Round 1

Reviewed commit: `96fb17854` (the later commit `640de220f` adds only ledger rows) · Diff: `origin/main..96fb17854` · Verdict: **REVISE** (2 low findings)

| Id | Severity | Finding | Disposition |
|---|---|---|---|
| F1 | low | Seven `path:` values in `docs/reviews/2026-11-25-mutation-outcome-states-code-branch-confirm1.md` (lines 18, 25, 46, 53, 67) and `-confirm2.md` (lines 49, 56) point to deleted lesson files (L289, L305 to L307, L310) | Rejected with evidence. These are approved historical records: `AGENTS.md` (Writing standard) says "Do not rewrite … approved historical records", and `lessons-learned` → Fold says old citations in `docs/reviews/` and `docs/plans/` still resolve through the index row, which stays. A search outside the historical folders finds no live link to a deleted lesson file (0 hits) |
| F2 | low | `review-loop.md:29` joins two instructions with a semicolon | Accepted. Fixed by the builder in `2236fea0a`: two sentences, the id stays at the end |

Candidate lessons: none (F2 is a one-step slip; F1 is rejected).

## Round 2 (delta only)

Reviewed commit: `eb6c3a285` · Delta: `96fb17854..eb6c3a285` · Verdict: **APPROVED**, no findings. The reviewer judged the fix of F2 correct and the rejection of F1 consistent with the rules for historical records. A search outside `docs/reviews`, `docs/plans`, and `docs/superpowers` found no live link to a deleted lesson file.

This approval covers the whole branch. Later commits that only add ledger rows or review records keep it valid (`.agents/prompt-review.md` rule 4).
