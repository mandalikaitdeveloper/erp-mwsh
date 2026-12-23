# Plan: run backend-integration in 4 shards

Date: 2026-12-23 · Branch: `chore/ci-four-shards` (flow §2.0) · Tier: Fast · Job: chore
Modules: `-` (CI workflow)

## Brief

- Goal: `backend-integration` is the slowest SOP Gate job. Its slowest of 3 shards sets the run time (17.5 to 21.8 minutes in four runs).
- Expected result: 4 shards of about 600 s of tests each, so the slowest shard and the run get shorter.
- Non-goals: no time-based split. PR #1082 measured it and was closed: runner speed varies about ±30%, more than the split gains. No change to `frontend-ui`, the tests, or `test:serial`.

## Design

- N1: `backend-integration` matrix `shard: [1, 2, 3, 4]`; the step runs `bun run test:serial --shard=<n>/4`.
- N2: `docs/testing/ci.md` says 4 shards and records the #1082 result in one Rules line, so nobody retries it blindly.
- N3: carry the L640 guard commit of the closed #1082 branch (`b522837231`: `branch-finish` §5 braced refspec, L640 evidence).
- Cost [Guessing]: one more leg adds about 2 minutes of setup and about 10 billed minutes per full run. Expected run time 13–15 minutes.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | ci | ARC | workflow, docs | `.github/workflows/sop-gate.yml`, `docs/testing/ci.md`, `.agents/skills/branch-finish/SKILL.md`, `docs/lessons/L640-zsh-colon-after-variable.md` | `backend-verify` | `bun run check:workflow`, `bun run test:scripts`, `bun run typecheck:scripts`, `lessons.ts check` exit 0; YAML parse shows `shard` 1–4 | – |
| T2 | ci | QA | review, CI run | this plan, `docs/reviews/2026-12-23-ci-four-shards-design-r<n>.md` | `branch-finish` | Codex DESIGN review APPROVED; on the PR run the 4 shards sum to 13025 tests and `ci-ok` is green; wall time recorded | T1 |

## Execution Context

- Plan approved: user, 2026-12-23 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline, in an Orca worker session of the Main executor (orca `worker-start`, L277)
- Main executor: claude:claude-sonnet-5-5 (user, Plan stop)
- Code reviewer: codex:gpt-6-luna medium (DESIGN stage, workflow docs; user, Plan stop), 1 slice
- Review cap: 2
- Finish: stop before push (default; the user named none at this Plan stop)
- Team mode: team
- Positions: SA=n/a; ARC=Mikael Aditya N; BE=n/a; FE=n/a; QA=Mikael Aditya N

## Ledger

Format: `docs/ai-development-flow.md` §7. Each position adds a `self-review <code>` row before
its hand-off.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| build | T1 | claude:claude-sonnet-5-5 | 0197f70b77 → 29b018628e | check:workflow; test:scripts; typecheck:scripts; lessons.ts check; git diff --check | 0 | YAML matrix shard [1,2,3,4]; step run /4; no stale /3 in .github or docs/testing |
| self-review ARC | T1 | claude:claude-sonnet-5-5 | 29b018628e → 29b018628e | git diff --check; git grep stale shard count | 0 | no deviation from plan; L640 cherry-pick kept |
| fix | T1 | claude:claude-opus-5-5 | `c1e3975b61` → `d5e9619bce` | `git diff --check` | 0 | cost note in `ci.md` now holds the measured 76–92 billed minutes per full run |
| review | DESIGN r1 | codex:gpt-6-luna medium (1 Orca slice) | `d5e9619bce` | `.agents/prompt-review.md` stage DESIGN | 0 | APPROVED; `docs/reviews/2026-12-23-ci-four-shards-design-r1.md` |
| finish | T2 | claude:claude-opus-5-5 | `d5e9619bce` | `check-protected-branch --base staging`; `check:positions`; `check-commit-msg`; `check:plan-gate`; `check:golden`; `check:security`; `check:bun`; `check:workflow`; `test:scripts`; `typecheck:scripts`; `lessons.ts check` | 0 | all exit 0; security PASS (5 files, 0 scope) |
| self-review QA | T2 | claude:claude-opus-5-5 | `d5e9619bce` | YAML parse of `backend-integration` | 0 | matrix `shard` 1–4; step `--shard=n/4`; `ci-ok` unchanged |

## Record

QA report: n/a — CI-only change; the PR run is the black box evidence (T2).

Lessons: L640 (repeat recorded, guard added in `branch-finish` §5)
