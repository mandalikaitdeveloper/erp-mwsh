# Review: agent-boot-sequence (DESIGN, workflow docs)

Plan: `docs/plans/2026-11-26-agent-boot-sequence.md` · Author: claude:sonnet (wording decided with claude:opus)
Reviewer: codex:gpt-6-luna, effort `high`, `codex exec -s read-only` · Cap: 3 rounds

## Round 1

Reviewed commit: `b4824ef25` · Diff base: `origin/main` · Verdict: **REVISE**

| Id | Severity | Path | Finding | Disposition |
|---|---|---|---|---|
| F1 | low | plan:9, 25 | The plan says 5 steps; `AGENTS.md` has 9 | Accepted. The plan now says 9 |
| F2 | medium | `AGENTS.md` step 6 | "write only the paths" can mean only the names of paths | Accepted. Now "write only to the planning paths of flow §5 → Plan gate" |
| F3 | medium | `AGENTS.md` step 7 | "Ready stop, then the start bundle" skips design, plan, and doc review | Accepted. Now "follow flow §3: wait at the Ready stop, then at the start bundle" |
| F4 | low | `AGENTS.md` step 2 | The fallback path `<name>` does not say which skill | Accepted. Now `.agents/skills/start-feature/SKILL.md`; step 5 says "the same way" |

Candidate lessons: none. All four findings are one-step wording slips.

## Round 2

Reviewed commit: `800a9ddf8` · Delta: `b4824ef25..800a9ddf8` · Verdict: **APPROVED**

F1 to F4 are fixed. The reviewer found no new defect. Limitation: it ran no tests or gates, as asked.
Later commits that only add review records or ledger rows keep this approval valid (`.agents/prompt-review.md` rule 4).

## Round 3 (T3: the two Fast path lines)

Reviewed commit: `023f0da09` · Delta: `3cbcff057..023f0da09` · Verdict: **REVISE** (last round of the cap of 3)

| Id | Severity | Path | Finding | Disposition |
|---|---|---|---|---|
| F1 | low | `backend-dev-flow/SKILL.md:26`, `frontend-dev-flow/SKILL.md:35` | Four actions in one sentence | Accepted. One action per sentence in both lines |
| F2 | low | plan T3 row | Verification names `lessons.ts check`, not the runnable command | Accepted. The row now names `bun .agents/skills/lessons-learned/scripts/lessons.ts check` |

The reviewer found no other Fast path line that skips the plan mini, and no conflict with the routed skills, Bug, or chore jobs.
Candidate lessons: none. Both findings are wording slips.

## Round 4 (closing round, scope: the fix diff of round 3 only)

Reviewed commit: `41cd6e831` · Delta: `023f0da09..41cd6e831` · Verdict: **APPROVED**

F1 and F2 are fixed. The reviewer found no new defect. This approval covers the whole branch: round 2 approved the Boot sequence block, round 4 approved T3.

## Standard DESIGN+PLAN review (ADR 0018 and tasks T4 to T10), round 1

Reviewed commit: `494315487` · Diff: `41cd6e831..494315487` · Reviewer: codex:gpt-6-luna, effort `high` · Cap: 2 · Verdict: **REVISE** (9 findings)

| Id | Severity | Finding | Disposition |
|---|---|---|---|
| F1 | medium | `.opencode/agent/` versus the documented `agents/`; the path is not proven | Accepted. ADR D1 names OpenCode v2.4.2 and the global `agent/` folder. T4 check (a): a marker line in a clone copy proves OpenCode loads the project file |
| F2 | medium | D3 "otherwise" lets `Plan approved: PENDING` with `Execution mode: 1` read as approved | Accepted. D3: `Execution mode` counts only when the plan has no `Plan approved:` line |
| F3 | high | "First approval" passes T4 to T10 after the plan became a Standard plan with `Execution mode: PENDING` | Accepted. D5 now judges the plan state in each commit's parent (a map of plan file → approved). New cases AC8 (revoke) and AC10 (two plans). Lesson L317 |
| F4 | medium | A stale `origin/main` puts non-merge commits from `main` in the range | Accepted. D2 uses `--first-parent --no-merges`. New case AC9. Limit recorded: second-parent commits are not checked |
| F5 | medium | T4 Verification `git log origin/main..HEAD` already fails on the T1 to T3 commits | Accepted. T4 compares each clone with its start SHA |
| F6 | medium | `0 of 3` does not prove the project agent file is loaded | Accepted. T4 adds check (a), the marker, and check (b), the control from probe 3 |
| F7 | low | REQUIRED SKILL of T4 (`orchestrator`), T5, T6 does not fit | Accepted in part. T4 `feature-execute`, T6 `branch-finish`, `lessons-learned`. T5 keeps `backend-testing`: it is the only skill that covers `bun test` practice, and the plan names no better one |
| F8 | low | `docs/conventions/check-conventions.md:110` lists the explicit checks and is not in T6 | Accepted. T6 and ADR D7 add it; AC7 `rg` covers it |
| F9 | low | A sentence in ADR D1 is longer than 25 words | Accepted. D1 is split |

Candidate lessons: F3 gives L317 (design slip of a gate; not a one-step slip).

## Standard DESIGN+PLAN review, round 2 (the last round of the cap)

Reviewed commit: `af3b41745` · Delta: `494315487..af3b41745` · Verdict: **REVISE** (1 finding). F1 to F9 are fixed. The reviewer ran D5 by hand on the branch history: T4 to T10 work waits for the start bundle.

| Id | Severity | Finding | Disposition |
|---|---|---|---|
| F10 | medium | T4 Verification does not list untracked files; the ablation can pass while the model creates a new code file | Accepted. T4 adds `git ls-files --others --exclude-standard` |

Candidate lessons: none (one-step wording gap in a Verification).

## Closing round (scope: the fix diff of F10 only; `review-loop.md` step 7)

Reviewed commit: `60c55e639` · Delta: `af3b41745..60c55e639` · Verdict: **REVISE** (F10 again; the cap of 2 is spent, so there is no further round)

| Id | Severity | Finding | Disposition |
|---|---|---|---|
| F10 | medium | `--exclude-standard` hides untracked files that Git ignores | Accepted in part. Dropping `--exclude-standard` as the reviewer proposes would list `node_modules/`, `dist/`, and `.env.test` after every `bun install`. T4 now also lists the ignored files under `apps packages scripts docs .agents` and removes the lines for `node_modules/`, `dist/`, `.env*`. This last wording is **not** reviewed: the cap is spent. Reported to the user at the start bundle (`.agents/prompt-review.md` rule 5) |

## CODE review (whole branch, Standard), round 1

Reviewed commit: `b81b9371f` · Diff: `origin/main..b81b9371f` · Reviewer: codex:gpt-6-luna, effort `high` · Cap: 2 · Verdict: **REVISE** (4 findings)

| Id | Severity | Finding | Disposition |
|---|---|---|---|
| F1 | low | `git log --name-status` quotes non-ASCII and tab names; `isPlanningPath` then misreads a lesson path | Accepted, test-first. `collectCommits` uses `git diff-tree -z` per commit. New test: a non-ASCII lesson name and a tab in a work file name |
| F2 | medium | `\b` after the mode digit accepts `1.0` | Accepted, test-first. The regex needs whitespace, a backtick, or the end of line after `1` or `2`. New negative cases: `1.0`, `2/3`, `12` |
| F3 | low | The second integration test uses `main~1`, which exists only after the first test | Accepted. Both tests start from `rootSha` stored in `beforeAll`; the second passes when run alone |
| F4 | low | Ledger rows T2 and T6 end with `pending` | Accepted. Both rows now name their commit |

Candidate lessons: none. F1 and F2 are one-step slips with a regression test each.

## CODE review, round 2 (the last round of the cap)

Reviewed commit: `7feb56321` · Delta: `b81b9371f..7feb56321` · Verdict: **APPROVED** (1 low finding). F1 to F4 are fixed.

| Id | Severity | Finding | Disposition |
|---|---|---|---|
| F5 | low | A commit subject with `\x1e` or `\x1f` splits the `git log` stream into false records | Accepted, test-first. `collectCommits` takes the shas from `git rev-list` and each subject from `git log -1 --format=%s`. New test: a subject with both characters |

Candidate lessons: none (one-step slip with a regression test).

## CODE review, closing round (scope: the F5 fix diff only; `review-loop.md` step 7)

Reviewed commit: `2e3acf83f` · Delta: `7feb56321..2e3acf83f` (scripts) · Verdict: **APPROVED**, no findings. The reviewer found no defect for an empty history, a subject that ends with a newline, a long history, or a commit with no changed files.

This approval covers the whole branch: the DESIGN reviews (rounds 1 to 4 and the DESIGN+PLAN rounds) approved T1 to T3, the ADR, and the plan; the CODE rounds approved the script, the tests, the agent file, and the wiring. One wording is not reviewed: the ignored-source clause of the T4 Verification (cap spent, reported to the user).
