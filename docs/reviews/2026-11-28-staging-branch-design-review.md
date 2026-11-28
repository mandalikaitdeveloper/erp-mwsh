# Review: staging branch (workflow docs, DESIGN)

Branch: `chore/staging-branch` · Plan: `docs/plans/2026-11-27-staging-branch.md`
Author: claude:opus-5-5 · Reviewer: codex:gpt-6-luna, effort high (user choice at the Plan stop,
2026-11-27) · Transport: Orca workers in the detached review worktree
`../ERP-FLAMBOYAN-review-staging-branch`, run `run_553af44dd21d` · Cap: 3

## Round 1 — reviewed commit `3c8219e67` (base `c91971fc8`)

Three slices of at most 10 files (`.agents/prompt-review.md` rule 8).

| Slice | Files | Dispatch | Verdict |
|---|---|---|---|
| S1 | scripts and their tests | `ctx_e8a874ce102c` | REVISE (1 medium) |
| S2 | flow, policy, CI, lessons | `ctx_ce650c075bd5` | REVISE (1 medium, 2 low) |
| S3 | skills and the review prompt | `ctx_f96fccda06d1` | REVISE (3 medium, 1 low) |

| ID | Sev | Path | Finding | Disposition |
|---|---|---|---|---|
| S1-F1 | medium | `scripts/check-protected-branch.ts:80` | `--branch staging --base feature/x` passed: a protected head skipped every check | Accepted. `validatePrBase` allows a protected head only for `staging` → `main` and `main` → `staging`; new test. Fixed in `c023b892f` |
| S2-F1 | medium | `POLICY.md:92-94` | A broken `main` could be fixed with a `bugfix/` PR, against §2.0.1 | Accepted. Only `hotfix/` into `main`, then a back-merge. Fixed in `c023b892f` |
| S2-F2 | low | `POLICY.md:89-90` | Merge commit item said the SHAs stay in `main` for PRs into `staging` too | Accepted. "the target branch"; the release PR carries them to `main`. Fixed in `c023b892f` |
| S2-F3 | low | `docs/ai-development-flow.md:118-120` | Revert-absorb sentence over 20 words with two instructions | Accepted. Split into two numbered steps. Fixed in `c023b892f` |
| S3-F1 | medium | `backend-verify.ts:214-220` | `git fetch origin main staging` fails without `origin/staging`, so the `origin/main` fallback never runs | Accepted for the script: `main` is required, `staging` is best effort. The docs keep `git fetch origin main staging`, because `origin/staging` exists in this repo. Fixed in `c023b892f` |
| S3-F2 | medium | `branch-finish/SKILL.md:121-125` | Merge-check rows still said "merge of main" | Accepted. "the PR base". Fixed in `c023b892f` |
| S3-F3 | medium | `branch-finish/SKILL.md:8,235` | QA line names a hotfix PR into `main`, but §6 says only a PR into `staging` runs in full | Accepted. "its PR base: `staging`, or `main` for a hotfix". Fixed in `c023b892f` |
| S3-F4 | low | `.agents/prompt-review.md:67-70` | Descriptive sentence over 25 words | Accepted. Split into two sentences. Fixed in `c023b892f` |

Candidate lessons: S1-F1 is a missing case in new code, caught by review; no repeat pattern yet
(`no lesson`). S3-F1 is the same (`no lesson`).

## Round 2 — reviewed commit `750e95d8b` (delta from `3c8219e67`)

Dispatch `ctx_7e6964f0adb0`. Verdict: REVISE. All 8 round-1 findings fixed (reviewer evidence:
`check-protected-branch.ts:31-40`, test `:68-73`, `POLICY.md:89-94`, flow `:118-122`,
`backend-verify.ts:214-229`, `branch-finish/SKILL.md:8,121-125,233-236`, `prompt-review.md:66-70`).
The reviewer checked every head and base pair of `validatePrBase` and the track PR path of
`gh.ts` `prCreateBase`.

| ID | Sev | Path | Finding | Disposition |
|---|---|---|---|---|
| R2-F1 | low | `POLICY.md:93-94` | Hotfix instruction joins two steps in one sentence over 20 words | Accepted. Split into two sentences |

Candidate lessons: none (writing-standard slip in a fix).

## Round 3 — reviewed commit `e532f5431` (delta from `750e95d8b`)

Dispatch `ctx_cdb803e4dfc3` (follow-up of the round 2 session). Verdict: **APPROVED**. R2-F1 is
fixed; the delta adds no defect. Open findings: none.

Final: APPROVED at `e532f5431` after 3 rounds (cap 3).
