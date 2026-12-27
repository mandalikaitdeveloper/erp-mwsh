# Plan: CI shards restore (undo the single jobs of PR #1157)

Date: 2026-12-28 · Branch: `chore/ci-shards-restore` (flow §2.0) · Tier: Fast · Job: chore
Modules: `-`

## Brief

- Goal: PR #1157 made `sop-gate`, `backend-integration`, and `frontend-ui` single jobs. A full CI run now takes about 45–51 minutes instead of about 18–22. The user wants CI to finish faster.
- Expected result: `SOP Gate` again runs `sop-gate` per package (3 legs), `backend-integration` in 4 shards, and `frontend-ui` in 2 shards, as on 6649d73614. All jobs stay on GitHub-hosted `ubuntu-24.04`.
- Non-goals: no self-hosted runner (user decision 2026-12-23). No time-based shard split (PR #1082, recorded in `docs/testing/ci.md`). No change to the trigger events, the `changes` filter, `ci-ok`, or the test content. The plan and review records of PR #1157 stay (history).

## Design

1. Restore `.github/workflows/sop-gate.yml` and `docs/testing/ci.md` to their content at 6649d73614 (the first parent of merge dd81b1b4e2). `git log --oneline 6649d73614..dd81b1b4e2 -- .github/workflows/sop-gate.yml docs/testing/ci.md` prints only the PR #1157 commits c265ca1005 and 81a4c388d6. The same command on `dd81b1b4e2..HEAD` prints only the commits of this branch. Keep the L385 fix of 81a4c388d6.
2. Measured cost of the two modes (GitHub Actions): shards about 106–108 billed minutes per full run, wall about 18–22 minutes (run 51910130893). Single jobs about 93 billed minutes, wall 45–51 minutes (runs 52158661539, 52164441896). `frontend-ui` as one job was slower and billed more (28 vs 23 minutes).
3. Add one Rules line to `docs/testing/ci.md`: keep the shards; PR #1157 removed them for about 13% fewer billed minutes, and the user restored them on 2026-12-28 for a faster CI. This stops a third reversal without new evidence.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | be | ARC | ci | `.github/workflows/sop-gate.yml`, `docs/testing/ci.md` | none (workflow edit) | `bun run check:workflow`; `bun run test:scripts`; `git diff 6649d73614 -- .github/workflows/sop-gate.yml` is empty; `git grep -n -e "shard: \[1, 2, 3, 4\]" -e "shard: \[1, 2\]" -e "package: \[" -- .github/workflows/sop-gate.yml` shows 3 matrices | – |
| T2 | be | ARC | review | – | none (DESIGN review by another model family, `.agents/prompt-review.md`) | the approving round record in `docs/reviews/2026-12-28-ci-shards-restore-design-r<N>.md` (verdict APPROVED); hand-off: the user at the end stop | T1 |

## Execution Context

- Plan approved: user, 2026-12-28 (Plan stop, AskUserQuestion "Ya, setujui")
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline. When the Main executor is not this session, hand the plan mini to that
  executor's session; it runs inline there. A plan mini never goes to the `orchestrator`
- Main executor: claude:sonnet-5-5 (separate session, chosen at the Plan stop)
- Code reviewer: codex:gpt-6-luna high (CLI, `CODEX_HOME=~/.codex`, parallel slices)
- Review cap: 2
- Finish: stop before push
- GitHub tracking: tidak
- Team mode: team (one holder for every position)
- Positions: SA=n/a; ARC=Mikael; BE=n/a; FE=n/a; QA=n/a

## Ledger

Format: `docs/ai-development-flow.md` §7. Each position adds a `self-review <code>` row before
its hand-off.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| build | T1 | claude:sonnet-5-5 | b5c2fb7064 → ed7a6a169c | `check:workflow`; `test:scripts`; `git diff 6649d73614 -- sop-gate.yml`; `git grep` matrices; `check:bun` | 0 | workflow-check 0 error; test:scripts 370 pass, 0 fail; diff empty; 3 matrices (package, shard 1-4, shard 1-2); Bun 1.4.5 ok |
| review r1 | T2 | codex:gpt-6-luna high | 2c5115f8e0 | `codex exec -s read-only` | 0 | REVISE, F1–F4 low → `docs/reviews/2026-12-28-ci-shards-restore-design-r1.md` |
| fix | T2 | claude:opus-5-5 | 2c5115f8e0 → af391b9e7f | L386 → L385 in workflow and `ci.md`; `check:workflow`; `test:scripts` | 0 | 0 error; 370 pass, 0 fail; F3 git evidence in Design 1; F4 Lessons filled |
| review r2 | T2 | codex:gpt-6-luna high | 1080eb850d | `codex exec -s read-only` (delta) | 0 | REVISE, F3 low (git command without paths) → `docs/reviews/2026-12-28-ci-shards-restore-design-r2.md` |
| fix | T2 | claude:opus-5-5 | 1080eb850d → ea525a3197 | Design 1 names the command with both paths | 0 | plan text only |
| review r3 | T2 | codex:gpt-6-luna high | ea525a3197 | `codex exec -s read-only` (scope-limited, F3 fix) | 0 | APPROVED → `docs/reviews/2026-12-28-ci-shards-restore-design-r3.md` |
| verify | – | claude:opus-5-5 | ea525a3197 | `check:bun`; `check:workflow`; `test:scripts`; `check:security --base dd81b1b4e2` | 0 | Bun 1.4.5 ok; 0 error; 370 pass, 0 fail; security-quality PASS (5 files, 0 scopes) |
| self-review ARC | T1–T2 | claude:opus-5-5 | ea525a3197 | diff read against the plan Design 1–3 | 0 | workflow equals 6649d73614 plus the L385 fix; 3 matrices; `ci.md` job table matches; one new Rules bullet |

## Record

Fast: verify on ea525a3197 — `check:bun` ok, `check:workflow` 0 error, `test:scripts` 370 pass 0 fail, `check:security` PASS. The real CI duration shows on the first ready PR run.

QA report: n/a — CI configuration only, no product behavior

Lessons: none — the review findings were an inherited wrong lesson id (fixed again, as in PR #1157) and plan wording; the reversal is a user priority change, recorded in `docs/testing/ci.md` → Rules
