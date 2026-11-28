# Plan: whoami reads the team policy at the job base

Date: 2026-11-29 · Branch: `chore/whoami-base-branch` (flow §2.0) · Tier: Fast · Job: chore
Modules: `-`

## Brief

- Goal: `team:whoami` and `team:queue --mine` read `docs/team.md` at `origin/main`. The CI
  `positions` job reads it at the PR base, which is `staging` for every job branch except
  `hotfix/*`. Now `staging` says `Mode: team` (`2a183d528`, `ed438a376`) and `main` says
  `Mode: solo`. Local sessions print `semua posisi` for every email, Kujangga included, while
  CI applies team mode to the same PR.
- Expected result: on a job branch, `team:whoami` prints the positions of the git email from
  `docs/team.md` at the branch's PR base. On this branch it prints
  `Mode: team — <email> memegang: SA, ARC, BE, FE, QA`. Local and CI read the same revision.
- Non-goals: the CI `positions` job (it already reads the PR base). The released state in
  `team:queue` (it stays at `origin/main`). A release PR `staging` → `main`.
- Reverses an accepted gap: `docs/reviews/2026-11-28-team-roster-design-r2.md` F1 kept
  `whoami` on `origin/main` until the release PR. User decision 2026-11-29: fix it now.

## Design

1. Present code: `scripts/team-config.ts:149` `policyFromMain` fetches `origin main` and reads
   `origin/main:docs/team.md`. `scripts/check-positions.ts:378` `whoami` names `origin/main` in
   its messages. `scripts/team-queue.ts:232` takes the holders from `policyFromMain`.
2. Change (T1): replace `policyFromMain` with `policyFromBase`. It fetches and reads the policy
   ref, and returns the ref in the result. The messages name that ref.
3. Policy ref = the base of the job branch: `origin/main` for `hotfix/*`, else `origin/staging`
   (fallback `origin/main` when `origin/staging` is missing). On `staging`, `main`, or a detached
   HEAD it is `origin/staging`: sessions start there and branch from `staging` (flow §2.0.1).
   It reuses `prBase`/`baseRef` in `scripts/base-branch.ts`; it does not copy them.
4. Security: a local edit of `docs/team.md` still unlocks nothing; the ref is a remote ref. A
   holder change still needs a PR by an `ARC` login (`docs/team.md` guard, both modes).
5. `team:queue`: the holders come from the policy ref; the released state stays `origin/main`.
6. Docs (T2): every sentence that says `whoami` reads `origin/main` (list in T2).

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | scripts | ARC | tooling | `scripts/team-config.ts`, `scripts/check-positions.ts`, `scripts/team-queue.ts`, `scripts/base-branch.ts`, tests `scripts/__tests__/check-positions.test.ts`, `scripts/__tests__/base-branch.test.ts` | – | New tests for the policy ref per branch (`feature/x` → `origin/staging`, `hotfix/x` → `origin/main`, `staging` → `origin/staging`, no `origin/staging` → `origin/main`) and for `whoami` messages naming the ref fail first: `bun test scripts/__tests__/check-positions.test.ts scripts/__tests__/base-branch.test.ts`. Then `bun run test:scripts`, `bun run typecheck:scripts`, and `bun run team:whoami` prints `Mode: team` with `SA, ARC, BE, FE, QA` | – |
| T2 | docs | ARC | docs | `docs/team.md` (Position guard: identity, table row, registration on the base), `docs/ai-development-flow.md` §2.0.1 item 6 and Position boundary, `AGENTS.md` (Workflow → Team mode), `CLAUDE.md`, `GEMINI.md`, `.agents/skills/start-feature/SKILL.md` step 0 | – | `rg -n -e 'whoami.*origin/main' -e 'holders from .origin/main.' -e 'Positions from .origin/main.' -e 'origin/main., never' AGENTS.md CLAUDE.md GEMINI.md docs/team.md docs/ai-development-flow.md .agents/skills` prints nothing; `bun run check:workflow`; `bun run test:scripts` | T1 |
| T3 | docs | ARC | hand-off | plan ledger, `docs/reviews/2026-11-29-whoami-base-branch-r<n>.md` | none (hand-off) | DESIGN review by the Code reviewer on the final commit (`.agents/prompt-review.md`) is `APPROVED`; `self-review ARC` ledger row; hand-off to the user for push and PR | T1, T2 |

## Execution Context

- Plan approved: user, 2026-11-29 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline. When the Main executor is not this session, hand the plan mini to that
  executor's session; it runs inline there. A plan mini never goes to the `orchestrator`
- Main executor: claude:sonnet-5-5 (Orca worker; this session coordinates)
- Code reviewer: codex:gpt-6-luna medium (DESIGN stage, `.agents/prompt-review.md`; this change touches
  `scripts/` and agent docs, so another model family reviews it)
- Review cap: 3
- Finish: stop before push
- Team mode: team at `origin/staging` (`2a183d528`); `origin/main` is still `solo` until the
  release PR. This change makes `team:whoami` read `origin/staging`
- Positions: SA=n/a; ARC=Mikael Aditya N; BE=n/a; FE=n/a; QA=n/a

## Ledger

Format: `docs/ai-development-flow.md` §7. Each position adds a `self-review <code>` row before
its hand-off.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| build | T1 | claude:sonnet-5-5 | f6880efbd → 3377bad39 | `bun test scripts/__tests__/check-positions.test.ts scripts/__tests__/base-branch.test.ts`; `bun run test:scripts`; `bun run typecheck:scripts`; `bun run team:whoami` | 0 | RED: both files failed on the missing `policyRef` and `policyFromBase` exports (`0 pass 2 fail 2 errors`); GREEN: `70 pass 0 fail`; `test:scripts` `287 pass 0 fail`; typecheck clean; whoami `Mode: team di origin/staging — … memegang: SA, ARC, BE, FE, QA`; no lesson |
| build | T2 | claude:sonnet-5-5 | 3377bad39 → 1a796bfcb | `rg -n -e 'whoami.*origin/main' -e 'holders from .origin/main.' -e 'Positions from .origin/main.' -e 'origin/main., never' AGENTS.md CLAUDE.md GEMINI.md docs/team.md docs/ai-development-flow.md .agents/skills`; `bun run check:workflow`; `bun run test:scripts` | 0 | rg printed nothing (exit 1); `workflow-check: 0 error`; `test:scripts` `287 pass 0 fail`; no lesson |
| review | T3 | codex:gpt-6-luna medium | 1a796bfcb | DESIGN review r1 (Orca worker, detached review worktree) | 0 | `Verdict: APPROVED`, no findings; `docs/reviews/2026-11-29-whoami-base-branch-design-r1.md` |
| verify | T3 | claude:opus-5-5 | 1a796bfcb | `bun run check:bun`; `bun run test:scripts`; `bun run typecheck:scripts`; `bun run check:workflow`; `bun scripts/check-commit-msg.ts --range f05a2642f..HEAD`; `bun scripts/check-protected-branch.ts --branch chore/whoami-base-branch --base staging` | 0 | Bun 1.4.5 matches; `287 pass 0 fail`; typecheck exit 0; `workflow-check: 0 error`; `commit-msg: 4 subject(s) ok`; branch check exit 0 |
| self-review ARC | T1–T3 | claude:opus-5-5 | 1a796bfcb | `feature-plan` Checklist; prompt-review Workflow docs self-check | – | every task has Owner, Verification, Depends; one owner (ARC) for all paths; no added sentence over 25 words; twin-file grep for `origin/main` as the team policy source prints nothing; T2 rg empty |
| hand-off | T3 | claude:opus-5-5 | 1a796bfcb → records commit | – | – | Next: user (Mikael Aditya N), push and PR into `staging` on go-ahead; Finish: stop before push |

## Record

Fast verify on `1a796bfcb`: see the `verify` ledger row. All green.

QA report: n/a — tooling and docs only; no endpoint, screen, or form changes

Lessons: L349 (user correction: the local team check read `origin/main`, CI reads the PR base)
