# Plan: Revert PR #1247 on main

Date: 2026-12-31 · Branch: `hotfix/revert-po-open-tab-item-only` (flow §2.0.2) · Tier: Fast · Job: hotfix (urgent revert)
Modules: [purchase/simplify](../modules/purchase/simplify/README.md)

Urgent: PR #1247 (`feature/po-open-tab-item-only`) merged into `main` by mistake; `feature/` branches target `staging` (user, 2026-12-31).

## Brief

- Goal: `main` holds PR #1247 (merge `44fa0cea63`), which bypassed the branch rule (`check-protected-branch`: "this branch targets staging"), had no code reviewer, and skipped the full test suites and the browser check (its own plan ledger).
- Expected result: `main` has the tree of `268bfcd03e` again for the 23 files of #1247. The intent of #1247 moves to `staging` in `feature/po-ordered-tab-item-only` (separate plan mini).
- Non-goals: no other change on `main`. No data or migration change.

## Design

`git revert -m 1 44fa0cea63` (mainline = the previous `main`). Proof: `git diff 268bfcd03e HEAD` is empty except this plan file and its security evidence file.
After the merge, the back-merge PR from `main` into `staging` opens the same day (flow §2.0.2 item 7). Its tree change on `staging` is these two docs files only, because #1247 plus its revert cancel out.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | revert | the 23 files of #1247 | `frontend-verify` | `git diff 268bfcd03e HEAD -- . ':!docs/plans/2026-12-31-revert-po-open-tab-item-only.md' ':!docs/reviews/2026-12-31-revert-po-open-tab-item-only-fe-security.md'` is empty; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` exit 0 | – |
| T2 | chore | ARC | back-merge | `chore/back-merge-revert-1247` from `staging`, `git merge origin/main` | – | merge without conflict; tree diff to `staging` = this plan and the evidence file | T1 merged |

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
| plan | – | claude:opus | 44fa0cea6 → 591513072 | `git commit` (approved plan) | 0 | Plan approved before the code commit (L347) |
| revert | T1 | claude:opus | 591513072 → 997e89055 | `git revert -m 1 --no-edit 44fa0cea63`; `git diff --stat 268bfcd03e HEAD` | 0 | 23 files, +182/−233; tree diff to `268bfcd03e` = the plan file only |
| verify | T1 | claude:opus | 997e89055 | `bun install`; `prisma generate`; `bun run --cwd apps/api build`; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate`; `bun run --cwd apps/web test:ui src/test/purchase/po` | 0 each | logic 531 files / 5768 tests passed; UI 69 files / 894 tests passed |
| finish | T1 | claude:opus | 997e89055 → this commit | `check-protected-branch --base main`; §2.0.2 item 4 (fetch, refs, same commits, same patches); `check-commit-msg --range origin/main..HEAD`; `check:plan-gate`; `check:security` | 0, 0, 0, 0, 0 | item 4 printed 0 and 0; plan-gate ok; the first scan failed (no evidence file), then PASS with `docs/reviews/2026-12-31-revert-po-open-tab-item-only-fe-security.md` (no lesson: the evidence rule applies, fixed at once) |
| back-merge | T2 | claude:opus | origin/staging f692a657f + origin/main 69267874b → 6792752bc | `git merge --no-ff --no-edit origin/main`; `git diff --stat origin/staging HEAD` | 0 | no conflict; net change on `staging` = this plan and the evidence file (2 files, +89); PR #1249 merged into `main` as 69267874b after `ci-ok` |

## Record

QA report: n/a — Fast tier revert

Lessons: L347 (existing): the revert commit came before the approved plan commit; caught before push, dropped, redone after the plan commit. No new lesson.
