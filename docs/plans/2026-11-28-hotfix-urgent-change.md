# Plan: hotfix covers an urgent change

Date: 2026-11-28 · Branch: `docs/hotfix-urgent-change` (flow §2.0) · Tier: Fast · Job: docs
Modules: `-`

## Brief

- Goal: some changes must reach production before the next `staging` release, but are not a
  production bug (user, 2026-11-28: PR #500 and #486). Today `hotfix` means only "production is
  broken now", so these changes have no correct path to `main`.
- Expected result: `hotfix` has two kinds. A production bug keeps the Bug tier and `bug-fix`. An
  urgent change keeps its own tier and entry skill, starts from `main`, and PRs into `main`.
- Non-goals: no change to `scripts/`, CI, the `hotfix/` prefix, or the PR-base check. No feature
  flag for item master (separate decision).

## Design

The `hotfix/` prefix stays the only path into `main` besides the release PR, so the tooling does
not change. Guards for the urgent kind:
1. Only the user decides that a change is urgent. The agent never picks this path itself.
2. The plan or PR records `Urgent: <reason> (user, <date>)`.
3. The branch holds no commit that exists only on `staging`. Check: `git rev-list origin/main..HEAD`
   shares no line with `git rev-list origin/main..origin/staging`.
4. The gates of its tier still apply (verify, security, reviews). Only the staging QA is skipped.
5. The back-merge PR `main` → `staging` follows on the same day.
Changed files: flow §2.0 table + §2.0.1 step 3, `AGENTS.md` (job type line), `POLICY.md` (merge
item 1), `start-feature` (step 0 routing), `bug-fix` (§1 branch), `branch-finish` (§1 check).

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | docs | ARC | docs | `docs/ai-development-flow.md`, `AGENTS.md`, `POLICY.md`, `.agents/skills/start-feature/SKILL.md`, `.agents/skills/bug-fix/SKILL.md`, `.agents/skills/branch-finish/SKILL.md` | – | `bun run check:workflow`; `bun run test:scripts`; grep: no sentence says a hotfix is only a production bug | – |

## Execution Context

- Plan approved: user, 2026-11-28 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline. When the Main executor is not this session, hand the plan mini to that
  executor's session; it runs inline there. A plan mini never goes to the `orchestrator`
- Main executor: claude:opus-5-5
- Code reviewer: codex:gpt-6-luna high (DESIGN stage, `.agents/prompt-review.md`)
- Review cap: 3
- Finish: push + PR into `staging`; the user merges
- Team mode: solo
- Positions: SA=n/a; ARC=Mikael Aditya N; BE=n/a; FE=n/a; QA=n/a

## Ledger

Format: `docs/ai-development-flow.md` §7. Each position adds a `self-review <code>` row before
its hand-off.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| build | T1 | claude:opus-5-5 | `39ab58dd1` → `c114e4ec6` | `bun run check:workflow`; `bun run test:scripts`; check probe on a real hotfix (0) and on staging (18) | 0 | 281 pass; 0 error |
| review | r1 | codex:gpt-6-luna high | `c114e4ec6` | Orca `ctx_8db3ca1c05c4` | REVISE | F1 low, F2 medium; fixed in `261027096` |
| review | r2 | codex:gpt-6-luna high | `d5d3af3b2` | delta | REVISE | R2-F3 medium; fixed in `e2317d91d`..`2eb83d01f` |
| review | r3 | codex:gpt-6-luna high | `2eb83d01f` | delta | REVISE | R2-F3 reopened; rejected with reflog evidence |
| review | r4 | codex:gpt-6-luna high | `6f55a0724` | evidence check (cap extended by the user) | APPROVED | no open finding |
| self-review ARC | T1 | claude:opus-5-5 | `6f55a0724` | branch-finish §1 checks | 0 | see PR body |

## Record

QA report: n/a — workflow docs only

Lessons: none — a user decision, not a mistake
