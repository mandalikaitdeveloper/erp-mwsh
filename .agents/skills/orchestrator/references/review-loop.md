# Review loop

One procedure for every stage: DESIGN (O1), PLAN (O2), CODE per track (O6), CODE whole branch
(O7). The reviewer runs read-only with a `cli` reviewer row from `transports.md`.

Effort: propose effort `high` for the DESIGN and PLAN reviewers; the roster records the user's choice (Codex
`-c model_reasoning_effort=high`, AGY `--effort high`; `roster.md` §2). In the 2026-10-20 flow
trial, a PLAN reviewer at effort `medium` found one new medium finding per round for 6 rounds.
The prompt also asks for all findings in one reply (`.agents/prompt-review.md`, rule 7).

| Stage | Reviewer | Target | Saved as |
|---|---|---|---|
| DESIGN | doc reviewer | `docs/modules/<module>/` at the commit | `docs/reviews/<date>-<topic>-design-r<n>.md` |
| PLAN | doc reviewer | the plan + module docs at the commit | `docs/reviews/<date>-<topic>-plan-r<n>.md` |
| CODE track (Full only) | code reviewer | `git diff <fork-sha>..<track-head>`, saved to `/tmp/<topic>/review-<sha>.diff` (fork SHA: orchestrator O5) | `docs/reviews/<date>-<topic>-code-<track>-r<n>.md` |
| CODE branch (Standard: the only CODE review, cap 2) | code reviewer | `git diff <base>..HEAD`, saved to `/tmp/<topic>/review-<sha>.diff` | `docs/reviews/<date>-<topic>-code-branch-r<n>.md` |

A track worktree that merged another track for module parity (an `fe` branch that merged the
`be` module folder) limits the CODE track diff to its own paths:
`git diff <fork-sha>..<track-head> -- apps/web/`.

## Procedure

1. **Bind.** Commit the target. Record the SHA. A review covers only that SHA.
2. **Send.** Fill `.agents/prompt-review.md` (stage, SHA, author, module docs path, plan path,
   saved diff file path, round, previous review file). Launch the reviewer. Save the full reply
   with the reviewed SHA, the reviewer agent, and the model at the top.
3. **Read the verdict.** The `Verdict:` line decides.
   - `APPROVED` → leave the loop.
   - `BLOCKED` → stop and report to the user. Agents cannot create missing evidence.
   - `REVISE` → step 4.
   - No verdict, empty reply, or non-zero exit → not an approval. Retry the round once. If it
     fails again, stop and report the raw output path.
4. **Disposition.** For each finding, check it against the code or docs. Accept it, or reject it
   with evidence (a `path:line`, a test, or a rule). Write the disposition under the finding in
   the saved file. A rejection without evidence is not allowed. An unclear finding gets a
   question to the reviewer in the next round, not a guess. Name the business rules a fix touches;
   a fix that changes an approved rule (README `BR*`, `AB*`) goes to the user first (L022).
5. **Fix.**
   - DESIGN or PLAN: the doc author fixes. If the doc author is the orchestrator, it edits.
   - CODE: send a fix dispatch (`worker-spec.md`) to the track owner. The orchestrator never
     edits worker code. The owner reruns its track checks and commits.
6. **Next round** starts at step 1 with the new SHA and the previous review file. DESIGN and
   PLAN rounds may reuse the reviewer session. CODE rounds always use a new session.
7. **Cap** (roster line 7, default 5):
   - any open high or medium finding → stop and list them for the user;
   - only low findings open → leave the loop and record them under "Accepted risks".

   **Scope-limited final verification (Full tier only).** On Standard, round 2 is the last
   round, so this step does not apply. When the last round at the cap returned `REVISE` and
   the author fixed every accepted finding, run one more round on the fix only:
   - Target: `git diff <last reviewed SHA>..<fix SHA>`, saved to
     `/tmp/<topic>/review-<sha>.diff`, plus the previous review file.
   - Ask: does each fix close its finding, and does the fix diff add a high or medium issue?
     The reviewer does not review code outside the fix diff.
   - Save it as round `r<cap+1>` with `scope: fix-only` at the top of the file.
   - All fixes confirmed, no new high or medium finding → leave the loop. Otherwise stop and
     list the open findings for the user.

   This round closes the loop. It is not a new full round: a finding outside the fix diff goes
   to the user, not to another round.

## What a passing loop authorizes

In a pipeline run, these replace a human go-ahead:

| Event | Authorizes |
|---|---|
| Accepted or rejected disposition of a security finding | Closing the track's security gate |
| `APPROVED` CODE track verdict (or only low findings at the cap) | Closing the track's code review gate |
| `APPROVED` CODE branch verdict | Moving to O8 |

DESIGN and PLAN loops never replace the user's approval. The user still approves the docs and
the plan.

## What the reviewer checks

The full list is in `.agents/prompt-review.md`. In short:

- DESIGN and PLAN: gaps against the intent, an unclear BE ↔ FE contract, steps that cannot be
  checked, wrong dependency order, missing edge cases and security risks, rule violations, a
  task without `REQUIRED SKILL`.
- CODE: bugs, regressions, plan and rule violations, permission gaps, tests that only confirm
  the implementation, missed files, and the checklists of `backend-code-review`,
  `frontend-code-review`, `backend-security-review`, and `frontend-security-review` for the
  touched layers. The reviewer does not run tests; the worker report carries the evidence.

## Ledger row per round

One row in the plan's ledger (`docs/ai-development-flow.md` §7): `Stage` = `review-<STAGE>-r<n>`,
`Agent:model` = the reviewer, `Exit` = the verdict and the open high/medium count, `Evidence` =
the review file.
