# Lessons fold review, rounds 1–2

- Stage: DESIGN (workflow docs: skills and docs)
- Reviewer: Codex CLI, `gpt-6-luna`, effort `high`, read-only sandbox (`codex exec -s read-only`); user choice 2026-11-25 (plan Execution Context)
- Author: Claude Code (Claude Opus coordinator, Claude Opus subagents)
- Plan: `docs/plans/2026-11-25-lessons-fold.md`
- Prompts and outputs: session scratchpad `fold/review/S{1..5}.{prompt.md,out.md}`

## Round 1 — `f1fb55d9b`, five slices in parallel

| Slice | Files | Verdict |
|---|---|---|
| S1 orchestration and review | 7 changed, 22 folded lessons | `REVISE` |
| S2 plan, design, discovery, cross-track rows | 10 changed, 38 folded lessons | `APPROVED` |
| S3 backend, database, security | 10 changed, 18 folded lessons | `APPROVED` |
| S4 frontend, tooling, flow | 8 changed, 13 folded lessons | `REVISE` |
| S5 index, retired lessons, plan mini | 11 files, 6 folded lessons | `REVISE` |

| ID | Severity | Finding | Disposition |
|---|---|---|---|
| S1-F1 | medium | `orchestrator/SKILL.md:246` called the Orca reviewer read-only; `transports.md` §3 says Orca has no sandbox (`danger-full-access`). | Accepted. The Rules line and the `review-loop.md` intro now say: no sandbox on Orca; a no-write spec and a `git status` check before and after. |
| S1-F2 | low | L235 had its two conditions in two files; the index named only `worker-spec.md`. | Accepted. The O6 line in `orchestrator/SKILL.md` holds both conditions; the index row points there. |
| S2-F1 | low | `feature-plan/SKILL.md:139`, the L212 reason sentence had 21 words. | Accepted. Split into two sentences. |
| S3-F1 | low | `backend-dev-flow/references/rules.md:60`, the G06 row sentence had about 23 words. | Accepted. Split after "promise". |
| S3-F2 | low | `backend-testing/SKILL.md:62-64`, the L279 lines were long descriptions. | Accepted. Rewritten as two command bullets. |
| S4-F1 | medium | `frontend-testing/references/patterns.md:292-297` and `browser_session.py:23` still put the harness in `/tmp/erp-browser`, against step 8 (L208). | Accepted. Both now use `.design-board/qa/<topic>/` and `E2E_SHOT_DIR`. |
| S5-F1 | medium | The plan mini `Record` and ledger were empty. | Accepted. Ledger rows and the Record lines are filled. |
| S5-F2 | low | The L201 `Retired:` line stated the cause as certain; the source plan marks it `[Likely]`. | Accepted. The line now says `[Likely]` and cites the 5 of 5 runs. |

## Candidate lessons

- None. S4-F1 is a twin miss that the self-check twin grep (`.agents/prompt-review.md` → Workflow docs self-check 2, L005) already covers: the author grepped `erp-browser-evidence` and not `/tmp/erp-browser`. The other findings were one-edit wording fixes.

## Round 2 — `d228e8e5a`, delta since `f1fb55d9b`

Verdict: `REVISE`. Round 1 findings S1-F2, S2-F1, S3-F1, S3-F2, S5-F1, and S5-F2 are fixed.

| ID | Severity | Finding | Disposition |
|---|---|---|---|
| F1 | medium | `browser_session.py:53` still defaulted `SHOT_DIR` to `/tmp/erp-browser-evidence` (S4-F1 not closed). | Accepted. The default is now `<repo root>/.design-board/qa/browser-evidence`; `frontend-testing` step 8 names it. |
| F2 | medium | `orchestrator/SKILL.md:246-247` said "without write access" and that the `git status` check "enforces" it; Orca has no sandbox, and the check only voids a review (S1-F1 not closed). | Accepted. The line now says "read-only where the transport allows it", and a `git status` change voids the review. |
| F3 | low | The plan Record said "No build or tests" next to the `lessons.test.ts` run. | Accepted. It now says "no product test suite". |

The review cap (2) is reached. One scope-limited round on the fix diff closes the loop (`orchestrator/references/review-loop.md` step 7).

## Candidate lessons (round 2)

- None. F1 and F2 were partial fixes of round 1 findings, closed with one edit each.

## Round 3 — `74c200adb`, scope-limited round on the fix diff since `d228e8e5a`

Verdict: **`APPROVED`**. Round 2 findings F1, F2, and F3 are fixed.

| ID | Severity | Finding | Disposition |
|---|---|---|---|
| F1 | low | The plan ledger row "fix r2" ended with the placeholder `next`. | Accepted. It now names `74c200adb`. A ledger-only edit keeps the approval valid (`.agents/prompt-review.md` rule 4). |

## Approval per slice

| Slice | Round | Reviewed commit | Later changes |
|---|---|---|---|
| S2, S3 | 1 | `f1fb55d9b` | Fixed lows re-reviewed in the r2 delta; approved at r3 |
| S1, S4, S5 | 1 → 3 | `74c200adb` | Ledger and review record only |

## Round 4 — `751bd90b2`, scope-limited round on a user-requested change since `ceb7b43bf`

Change: open PRs #462 and #463 edit `L289`. The user chose Keep: the entry file is restored from `main`, and lesson L298 adds its guard to `lessons-learned` → Fold step 2.
Verdict: **`APPROVED`**.

| ID | Severity | Finding | Disposition |
|---|---|---|---|
| F1 | low | Plan T1 Verification still expected 0 active lessons; the check now reports 2 (L289, L298). | Accepted. T1 now expects no fold warning with 2 active lessons. A plan-only edit keeps the approval valid. |
