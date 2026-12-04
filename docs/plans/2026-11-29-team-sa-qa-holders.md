# Plan: add SA and QA holders to the team

Date: 2026-11-29 · Branch: `chore/whoami-base-branch` (flow §2.0; same branch by user choice) · Tier: Fast · Job: chore
Modules: `-`

## Brief

- Goal: `Epheyy` and `ragellistiyono` have write access to the repository but no position in
  `docs/team.md`. In team mode, CI fails each PR from a login without a position.
- Expected result: `docs/team.md` lists Epheyy as a second `SA` holder and Ragel Listiyono as a
  second `QA` holder. Mikael keeps every position as project lead, `ARC`, and fullstack developer.
- Non-goals: commit signing. A change to the CI `positions` check. A change to the hand-off flow.

## Design

1. Present text: `docs/team.md` §Positions rows `SA` and `QA` hold only Mikael.
2. Change (T1): add the second holder to each row. Email: the GitHub noreply address, because
   neither profile shows an email (`GET /users/<login>`, 2026-11-29; user choice):
   - `SA`: Epheyy, `157876986+Epheyy@users.noreply.github.com`, login `Epheyy`.
   - `QA`: Ragel Listiyono, `143491291+ragellistiyono@users.noreply.github.com`, login `ragellistiyono`.
3. Add notes under the table: Mikael is the project lead and holds every position. Each new
   holder sets `git config user.email` to the registered address. Mikael opens the integration
   PR into `staging`: CI checks each unsigned commit against the PR author (§Position guard).
4. Effect: the rows count after this change merges into `staging` (the policy ref of
   `team:whoami` after T1 of `docs/plans/2026-11-29-whoami-base-branch.md`).

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | docs | ARC | docs | `docs/team.md` (§Positions rows `SA`, `QA`, and the notes under the table) | – | `parseTeam` on the working file gives `positionsOf` = `SA, ARC, BE, FE, QA` for `mikaeladityan.99@gmail.com`, `SA` for the Epheyy noreply, `QA` for the Ragel noreply, `FE` for `kujanggumelar@gmail.com`; `positionsOfLogin` gives the same for the logins; `bun run check:workflow`; `bun run test:scripts` | – |
| T2 | docs | ARC | hand-off | plan ledger, `docs/reviews/2026-11-29-team-sa-qa-holders-design-r<n>.md` | none (hand-off) | DESIGN review by the Code reviewer on the final commit is `APPROVED`; `self-review ARC` ledger row; hand-off to the user | T1 |

## Execution Context

- Plan approved: user, 2026-11-29 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline. When the Main executor is not this session, hand the plan mini to that
  executor's session; it runs inline there. A plan mini never goes to the `orchestrator`
- Main executor: claude:sonnet-5-5 (Orca worker; this session coordinates)
- Code reviewer: codex:gpt-6-luna medium (DESIGN stage, `.agents/prompt-review.md`; `docs/team.md` changes)
- Review cap: 3
- Finish: stop before push
- Team mode: team at `origin/staging`
- Positions: SA=n/a; ARC=Mikael Aditya N; BE=n/a; FE=n/a; QA=n/a

## Ledger

Format: `docs/ai-development-flow.md` §7. Each position adds a `self-review <code>` row before
its hand-off.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| build | T1 | claude:sonnet-5-5 | 80768ddc2 → 484bfc2ca | `parseTeam` check script (`/private/tmp/claude-501/team-sa-qa/check.ts`); `bun run check:workflow`; `bun run test:scripts` | 0 | `positionsOf`: `mikaeladityan.99@gmail.com` = SA, ARC, BE, FE, QA; Epheyy noreply = SA; Ragel noreply = QA; `kujanggumelar@gmail.com` = FE. `positionsOfLogin`: same for `mikaeladityan`, `Epheyy`, `ragellistiyono`, `kujangga`. `check:workflow` `0 error`; `test:scripts` `287 pass 0 fail`; no lesson |
| review | T2 | codex:gpt-6-luna medium | 484bfc2ca | DESIGN review r1 (Orca worker, detached review worktree) | 0 | `Verdict: APPROVED`, no findings; `docs/reviews/2026-11-29-team-sa-qa-holders-design-r1.md` |
| self-review ARC | T1–T2 | claude:opus-5-5 | 484bfc2ca | `feature-plan` Checklist; prompt-review Workflow docs self-check | – | rows keep the `FE` cell format; parser gives SA/QA/FE/all for each email and login; no added sentence over 25 words; `branch-finish` gives the final PR to `QA`, which Mikael holds |
| hand-off | T2 | claude:opus-5-5 | 484bfc2ca → records commit | – | – | Next: user (Mikael Aditya N), push and PR into `staging` on go-ahead; Finish: stop before push |

## Record

Fast verify on `484bfc2ca`: see the T1 ledger row (`check:workflow` 0 error, `test:scripts` 287 pass 0 fail).

QA report: n/a — team configuration only; no endpoint, screen, or form changes

Lessons: none — no mistake, blocked command, or finding in this job
