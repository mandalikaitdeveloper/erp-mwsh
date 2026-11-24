# L282 — A next-round review prompt was derived with sed twice

Date: 2026-11-24 · Area: review · Source: verify · Status: active
Keywords: review, round, prompt, sed, heredoc, codex, spec

## Symptom

In the data-retention run, the orchestrator built a round-2 Codex prompt with `sed` from the round-1 prompt. It happened twice: once in the CODE be loop, once in the merge #428 review. Both times the orchestrator saw it and rewrote the prompt before the launch.

## Cause

The rule sits in `.agents/prompt-review.md` (Build each prompt from a quoted heredoc). The orchestrator writes the next round from `review-loop.md` step 6. That step did not repeat the rule, so the rule was not in view.

## Rule

Write every next-round review prompt from a quoted heredoc; never derive it with sed from the last round.

## Guard

`.agents/skills/orchestrator/references/review-loop.md` step 6 has the rule line with `(L282)`.

## Evidence

`/tmp/data-retention/code-branch-merge428r2-spec.txt` (rewritten from a heredoc before the launch); plan `2026-11-24-data-retention` ledger, merge #428 review rows.
