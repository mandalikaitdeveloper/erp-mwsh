# Plan: retention follow-ups

Date: 2026-11-16 · Branch: `docs/retention-follow-ups` (flow §2.0) · Tier: Fast · Job: docs
Modules: [auth](../modules/auth/README.md)

## Brief

- Goal: close the follow-ups of PR #342 (refresh token retention). Lessons L170 and L171 have no
  guard yet, and `docs/modules/auth/flow.md` does not name two details of the built job.
- Expected result: the rule of L170 is in `feature-discovery` step 6, and the rule of L171 is in
  `backend-testing` → Environment and isolation. Both lessons name that line as their guard.
  `flow.md` names the `batches` result field and the BullMQ `lockDuration`.
- Non-goals: no fold of other lessons (13 active, under the threshold of 15); no code change;
  no change to issue #340.

## Design

- T1: add one rule line to `.agents/skills/feature-discovery/SKILL.md` step 6 item 2, after the
  sentence on the recommended default. It ends with `(L170)`. Set the L170 `Guard` to that line.
- T2: add one rule line to the `Rules:` list of `.agents/skills/backend-testing/SKILL.md` →
  Environment and isolation. It ends with `(L171)`. Set the L171 `Guard` to that line.
- T3: in `docs/modules/auth/flow.md`, add `batches` to the two result labels of the sequence
  diagram, and name `lockDuration` 600 s in the Jobs row. Source: `cleanup.worker.ts` on `main`
  (`5ac20974f`), and the low finding of `docs/reviews/2026-11-16-refresh-token-retention-code-branch-r1.md`.
- Reason: a lesson without a guard repeats (`lessons-learned` → How to write one, step 4).
- Coverage: Clear — the rules, their evidence, and the code facts are in L170, L171, and PR #342; no question open.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | docs | ARC | docs | `.agents/skills/feature-discovery/SKILL.md`, `docs/lessons/L170-cite-read-neighbor-behavior.md` | `lessons-learned` | `bun .agents/skills/lessons-learned/scripts/lessons.ts check`; `bun run check:workflow` | – |
| T2 | docs | ARC | docs | `.agents/skills/backend-testing/SKILL.md`, `docs/lessons/L171-env-test-child-cwd.md` | `lessons-learned` | `bun .agents/skills/lessons-learned/scripts/lessons.ts check` | – |
| T3 | docs | ARC | docs | `docs/modules/auth/flow.md` | `module-documentation` | `git diff --check`; each changed fact matches `apps/api/src/modules/auth/cleanup/cleanup.worker.ts` | – |

## Execution Context

- Plan approved: user, 2026-11-16 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline
- Main executor: `claude:sonnet` (user, Plan stop); headless `claude -p --model sonnet` in this worktree, `--max-budget-usd 5` (the cap the user set for this executor on PR #342)
- Code reviewer: `agy:gemini-3.8-flash-high`, effort `high` (user, Plan stop); one DESIGN-stage review of `git diff 5ac20974f..<head>` plus this plan mini (flow §2.0, `.agents/` changes)
- Review cap: 2
- Finish: stop before push
- Team mode: solo
- Positions: SA=n/a; ARC=Mikael Aditya N; BE=n/a; FE=n/a; QA=n/a

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| launch | T1–T3 run 1 | claude:sonnet | `ee0161ebf` → – | `/tmp/retention-follow-ups/run.sh`, `--max-budget-usd 5` | `Outcome: failed`: every Edit denied, no file changed | `/tmp/retention-follow-ups/out.txt`; cause: `Edit(/<abs path>)` is project-relative, an absolute rule needs `//`; probe: `Edit(/tmp/…/p1.txt)` denied, `Edit(//tmp/…/p2.txt)` allowed. Lesson: L172 on its own `docs/` branch (user decision) |
| launch | T1–T3 run 2 | claude:sonnet | `ee0161ebf` → `a851c93e4` | same runner with `Edit(//<abs path>)` rules | 0, `Outcome: succeeded` | `/tmp/retention-follow-ups/out2.txt` |
| task | T1 | claude:sonnet | `ee0161ebf` → `3c3b5389c` | `lessons.ts check`; `bun run check:workflow` | 0; 0 error | rule line in `feature-discovery` step 6 item 2; L170 Guard |
| task | T2 | claude:sonnet | `3c3b5389c` → `052d1a82d` | `lessons.ts check` | 0 | rule bullet in `backend-testing` → Environment and isolation; L171 Guard |
| task | T3 | claude:sonnet | `052d1a82d` → `a851c93e4` | `git diff --check`; facts against `cleanup.worker.ts:14,19,35-36` | 0 | `docs/modules/auth/flow.md` |
| verify | T1–T3 recheck | claude:claude-opus-5-5 | `a851c93e4` | `lessons.ts check`; `check:workflow`; `git diff --check`; sentence length; twin grep in `.agents`, `AGENTS.md`, `docs/conventions`, the flow | 0; 0 error; clean; 16 and 18 words; each rule once | session output |
| review-DESIGN | r1 | agy:gemini-3.8-flash-high (high) | `e75afdd74` | `.agents/prompt-review.md` stage DESIGN (workflow docs), diff `5ac20974f..e75afdd74` + plan mini | APPROVED, `e75afdd74`, 0 high/medium; 1 low accepted as a risk | `docs/reviews/2026-11-16-retention-follow-ups-design-r1.md` |

## Record

QA report: n/a — docs-only change.

Verify (docs-only, no build or app test): `lessons.ts check` ok; `bun run check:workflow` 0 error; `git diff --check` clean.

Lessons: L172 (an absolute `Edit` rule needs `//`), written on its own `docs/` branch with the `transports.md` fix (user decision); L170 and L171 now have their skill guards
