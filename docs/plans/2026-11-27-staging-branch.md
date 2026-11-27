# Plan: staging branch

Date: 2026-11-27 · Branch: `chore/staging-branch` (flow §2.0) · Tier: Fast · Job: chore
Modules: `-`

## Brief

- Goal: unfinished work reached `main`. PR #494 (item slice 1, 3 migrations) merged before it
  was ready for production. A staging server now exists, so add a `staging` branch in front of `main`.
- Expected result: job branches open PRs into `staging`. Only a release PR (`staging` → `main`)
  or a `hotfix/` branch reaches `main`. The scripts, CI, skills, and docs use the right base per branch.
- Non-goals: server deploy mechanics (the user owns them). GitHub branch protection (not
  available on the Free plan, `POLICY.md` → Enforcement layers). Changes to app code.

## Design

Branch model (new flow §2.0.1):
1. `staging` is a long-lived branch. Its deploy target is the staging server.
2. `feature/`, `bugfix/`, `refactor/`, `chore/`, `docs/` branch from `staging` and PR into `staging`.
3. Release: one PR from `staging` into `main` after QA on the staging server.
4. `hotfix/` branches from `main` and PRs into `main`. Then a back-merge PR `main` → `staging`.
5. A revert on `main` of work that `staging` still wants: absorb it into `staging` with
   `git merge -s ours <revert>` on a `chore/` branch, so the back-merge does not remove that work.
6. Team policy (`docs/team.md`) and the released state still come from `origin/main`. Only the
   diff base changes.

One helper decides the base: `scripts/base-branch.ts`. `hotfix/*` and `staging` → `main`;
every other branch → `staging`. It prints `origin/<base>` and falls back to `origin/main` when
`origin/staging` does not exist. Scripts that default to `origin/main` for a diff base use it.
`check-protected-branch.ts` protects `staging` like `main` and adds `--base <name>`: PR base
`main` accepts only head `staging` or `hotfix/*`; other heads need base `staging`. CI runs the
same check on every PR. CI is blocked by billing (since 2026-11-11), so `POLICY.md` gets the
same rule as a manual merge item. The GitHub default branch becomes `staging`, so a new PR
targets `staging` by default.

This chore PR is the bootstrap exception: it targets `main` (the old rule), then the back-merge
brings it to `staging`.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | scripts | ARC | tooling | `scripts/base-branch.ts` (new), `scripts/check-protected-branch.ts`, `scripts/check-plan-gate.ts`, `scripts/check-golden-fixtures.ts`, `scripts/check-commit-msg.ts` (comment), `.agents/skills/frontend-verify/scripts/verify-greps.ts`, `.agents/skills/backend-verify/scripts/backend-verify.ts`, tests in `scripts/__tests__/` | – | `bun test scripts/__tests__/check-protected-branch.test.ts scripts/__tests__/base-branch.test.ts` fails first, then `bun run test:scripts` | – |
| T2 | ci | ARC | workflow | `.github/workflows/sop-gate.yml` (triggers on `staging`, PR-base check), `docs/testing/ci.md` | – | `bun run check:workflow`; `bun test scripts/__tests__/check-workflow.test.ts` | T1 |
| T3 | docs | ARC | docs | `docs/ai-development-flow.md` §2.0 + §2.0.1, `AGENTS.md` (Decided line, DoD commands), `POLICY.md` (merge rule for `main` and `staging`), skills `start-feature`, `branch-finish`, `bug-fix`, `backend-verify`, `backend-security-review`, `frontend-security-review`, `orchestrator`, `github-tracking` | – | `grep -rn 'merge-base origin/main' AGENTS.md docs/ai-development-flow.md docs/testing .agents` prints nothing; `bun run test:scripts` | T1 |

Operations (outside the file tasks, in this order):

| # | Who | Step |
|---|---|---|
| O1 | this session | `git push origin c91971fc8:refs/heads/staging` (staging keeps item slice 1 for QA) |
| O2 | this session | Branch `chore/revert-item-slice-1` from `main`, `git revert -m 1 c91971fc8`, PR into `main` |
| O3 | user | Merge the O2 PR (manual merge rule) |
| O4 | this session | Branch `chore/staging-absorb-revert` from `staging`, `git merge -s ours <O2 revert sha>`, PR into `staging` |
| O5 | user | GitHub Settings → General → Default branch = `staging` |
| O6 | user | Merge this chore PR into `main`; then a back-merge PR `main` → `staging` (after O4) |
| O7 | this session | Tell open job branches (`feature/item-issuance*`, `refactor/warehouse-detail-layout`, others) to rebase or retarget onto `staging` |

Risks: after O2, a local database that ran the item migrations shows 3 unknown migrations on a
`hotfix/` branch from `main`. That is local only; production never ran them (user, 2026-11-27).

## Execution Context

- Plan approved: user, 2026-11-27 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline. When the Main executor is not this session, hand the plan mini to that
  executor's session; it runs inline there. A plan mini never goes to the `orchestrator`
- Main executor: claude:opus-5-5
- Code reviewer: codex:gpt-6-luna high (DESIGN stage, `.agents/prompt-review.md`)
- Review cap: 3
- Finish: push + PR; the user merges (manual merge rule)
- Team mode: solo
- Positions: SA=n/a; ARC=Mikael Aditya N; BE=n/a; FE=n/a; QA=n/a

## Ledger

Format: `docs/ai-development-flow.md` §7. Each position adds a `self-review <code>` row before
its hand-off.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|

## Record

Fast: the verify output goes here.

QA report: n/a — tooling and docs only, no product behavior

Lessons: PENDING — candidate: "unfinished slice merged into `main`; guard = staging branch + PR-base check"
