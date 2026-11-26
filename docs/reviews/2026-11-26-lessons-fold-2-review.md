# Review: lessons-fold-2 (docs job, plan mini)

Plan: `docs/plans/2026-11-26-lessons-fold-2.md` · Builder: claude:opus (T1, T2, fixes; user choice) · Coordinator: claude:sonnet
Reviewer: codex:gpt-6-luna, effort `high`, `codex exec -s read-only` · Cap: 3 rounds

## Round 1

Reviewed commit: `bc663b376` (the later commit `29a842ab3` adds only ledger rows) · Diff: `00476d9e3..bc663b376` · Verdict: **REVISE** (3 findings)

| Id | Severity | Finding | Disposition |
|---|---|---|---|
| F1 | medium | L318 sits only in the Gate of `feature-discovery`. A session that starts at `feature-design` or `feature-plan` with a Ready line has no roster answers | Accepted. The same sentence is now in the Gates of `feature-design` (line 20) and `feature-plan` (line 47). Commit `6daca76d6` |
| F2 | low | L320 sits in `check-conventions.md` → Implementation notes, which is about ts-morph lint rules; the rule is about writing an explicit CI check | Accepted. Moved to `docs/ai-development-flow.md` §8.2, next to L317; README owner updated. Commit `6daca76d6` |
| F3 | low | N1 of the plan still had the first wording of L319 and L320 | Accepted. N1 and the task file lists are updated (commit `082295595`) |

Candidate lessons: none. F1 to F3 are placement and wording slips that the review caught before merge.

## Round 2 (delta only)

Reviewed commit: `46bfe4e6f` · Delta: `bc663b376..46bfe4e6f` · Verdict: **APPROVED** (1 low finding). F1 and F2 are resolved.

| Id | Severity | Finding | Disposition |
|---|---|---|---|
| F3 | low | The T2 Files list omits `docs/conventions/check-conventions.md`, which T2 touched and the fix commit reverted | Accepted. The path is in the T2 Files list with the reason. This edit is plan metadata and was not sent to a further round (the reviewer named the fix; round 3 of the cap is unspent). Reported to the user |

Candidate lessons: none.

This approval covers the whole branch for the second fold. Later commits that only add ledger rows or review records keep it valid (`.agents/prompt-review.md` rule 4).
