# Plan: Revert PR #1247 on main

Date: 2026-12-31 · Branch: `hotfix/revert-po-open-tab-item-only` (flow §2.0.2) · Tier: Fast · Job: hotfix (urgent revert)
Modules: [purchase/simplify](../modules/purchase/simplify/README.md)

Urgent: PR #1247 (`feature/po-open-tab-item-only`) merged into `main` by mistake; `feature/` branches target `staging` (user, 2026-12-31).

## Brief

- Goal: `main` holds PR #1247 (merge `44fa0cea63`), which bypassed the branch rule (`check-protected-branch`: "this branch targets staging"), had no code reviewer, and skipped the full test suites and the browser check (its own plan ledger).
- Expected result: `main` has the tree of `268bfcd03e` again for the 23 files of #1247. The intent of #1247 moves to `staging` in `feature/po-ordered-tab-item-only` (separate plan mini).
- Non-goals: no other change on `main`. No data or migration change.

## Design

`git revert -m 1 44fa0cea63` (mainline = the previous `main`). Proof: `git diff 268bfcd03e HEAD` is empty except this plan file.
After the merge, the back-merge PR from `main` into `staging` opens the same day (flow §2.0.2 item 7). Its tree change on `staging` is this plan file only, because #1247 plus its revert cancel out.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | revert | the 23 files of #1247 | `frontend-verify` | `git diff 268bfcd03e HEAD -- . ':!docs/plans/2026-12-31-revert-po-open-tab-item-only.md'` is empty; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` exit 0 | – |
| T2 | chore | ARC | back-merge | `chore/back-merge-revert-1247` from `staging`, `git merge origin/main` | – | merge without conflict; tree diff to `staging` = this plan file | T1 merged |

## Execution Context

- Plan approved: user, 2026-12-31 ("Revert main + port ke staging"; "Tanpa reviewer, bukti diff")
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline
- Main executor: claude:opus (this session; a git revert, no hand-written code)
- Code reviewer: none (user decision 2026-12-31): a pure `git revert`; the empty tree diff to `268bfcd03e` is the proof
- Review cap: 2
- Finish: push + PR to `main` + merge after `ci-ok` (user, 2026-12-31), then the back-merge PR to `staging` the same day
- Team mode: team (`docs/team.md`)
- Positions: SA=n/a; ARC=Mikael; BE=n/a; FE=Mikael; QA=Mikael

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| note | T1 | claude:opus | 44fa0cea63 → 05cc065c9 → reset | `git revert -m 1`, then `git reset --hard origin/main` | 0 | the revert was committed before the Plan stop (plan gate); it was never pushed and was dropped |

## Record

QA report: n/a — Fast tier revert

Lessons: PENDING
