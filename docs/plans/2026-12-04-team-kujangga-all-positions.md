# Plan: give Kujangga every position

Date: 2026-12-04 · Branch: `docs/team-kujangga-all-positions` (flow §2.0) · Tier: Fast · Job: docs
Modules: `-`

## Brief

- Goal: Kujangga holds only `FE` in `docs/team.md`. The user wants Kujangga to hold every position, as Mikael does.
- Expected result: `team:whoami` prints `SA, ARC, BE, FE, QA` for both Kujangga addresses after this change merges into `staging`.
- Non-goals: Mikael, Epheyy, and Ragel Listiyono keep their positions. No change to the CI `positions` check, the hand-off flow, or the integration PR rule.

## Design

1. Present text: `docs/team.md` §Positions lists Kujangga only in the `FE` row, with
   `kujanggumelar@gmail.com`, `77563399+kujangga@users.noreply.github.com`, and login `kujangga`.
2. Change (T1): add Kujangga with the same two addresses and the same login to the rows `SA`,
   `ARC`, `BE`, and `QA` (§Positions rule: same name and same email on each row).
3. Replace the note "Kujangga is the primary FE developer" with a note that Kujangga holds every
   position as a fullstack developer, as Mikael does. Mikael stays the project lead.
4. Risk: `ARC` changes `docs/team.md` and owns the contract lock. With `ARC` and `QA`, Kujangga can
   also review own work, as Mikael can now. The user accepts this (2026-12-04).
5. Effect: the rows count after the merge into `staging`, the policy ref of `team:whoami`.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | docs | ARC | docs | `docs/team.md` (§Positions rows `SA`, `ARC`, `BE`, `QA`, and the notes under the table) | – | `bun run check:positions` exit 0; `parseTeam` on the working file gives `SA, ARC, BE, FE, QA` for `kujanggumelar@gmail.com`, `77563399+kujangga@users.noreply.github.com`, and `mikaeladityan.99@gmail.com`; Epheyy keeps `SA`; Ragel keeps `QA` | – |
| T2 | docs | ARC | hand-off | plan ledger, `docs/reviews/2026-12-04-team-kujangga-all-positions-design-r<n>.md` | none (hand-off) | DESIGN review by the Code reviewer on the final commit is `APPROVED`; `self-review ARC` ledger row; hand-off to the user | T1 |

## Execution Context

- Plan approved: user, 2026-12-04 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline. When the Main executor is not this session, hand the plan mini to that
  executor's session; it runs inline there. A plan mini never goes to the `orchestrator`
- Main executor: claude:opus-5.5 (this session)
- Code reviewer: codex:gpt-6-luna medium (DESIGN review, another model family; flow §2.0 for `docs/team.md`)
- Review cap: 3
- Finish: push + PR into `staging` after the DESIGN review is APPROVED (user, Plan stop)
- Team mode: team
- Positions: SA=n/a; ARC=Mikael; BE=n/a; FE=n/a; QA=n/a

## Ledger

Format: `docs/ai-development-flow.md` §7. Each position adds a `self-review <code>` row before
its hand-off.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| execute | T1 | claude:opus-5.5 | 0cc97a700 → 2e637390c | `parseTeam` on the working file; `check-positions --base f8bfb412f --head HEAD --pr-author mikaeladityan` | 0 | Both Kujangga addresses and Mikael → SA, ARC, BE, FE, QA; Epheyy → SA; Ragel → QA; check-positions 0 errors |
| review r1 | T2 | codex:gpt-6-luna medium | 2e637390c | `codex exec -s read-only` | 0 | APPROVED, no findings: `docs/reviews/2026-12-04-team-kujangga-all-positions-design-r1.md` |
| self-review ARC | T2 | claude:opus-5.5 | 2e637390c | plan mini checklist (`feature-plan`); `check:plan-gate`, `check:workflow` | 0 | plan-gate ok; workflow 0 error |

## Record

QA report: n/a — documentation-only change, no endpoint, screen, or form change.

Verify: documentation-only change, so no build or tests run (`AGENTS.md` → Testing policy).

Lessons: none — no incident; `check:positions` needs `--base` outside CI, which its usage line states.
