# Plan: team mode on main with Kujangga in every position

Date: 2026-12-04 · Branch: `docs/team-mode-kujangga-main` from `main` (flow §2.0) · Tier: Fast · Job: docs
Modules: `-`

## Brief

- Goal: `docs/team.md` on `main` says `Mode: solo` and lists only Mikael. `staging` already runs team mode with more holders.
- Expected result: on `main`, `team:whoami` reads `Mode: team`. Mikael and Kujangga hold `SA`, `ARC`, `BE`, `FE`, and `QA`. Epheyy holds `SA`. Ragel Listiyono holds `QA`.
- Non-goals: the other sections of `docs/team.md` on `main` (the newer `staging` text arrives with the release). No script change.

## Design

1. Present text: `docs/team.md` on `main` has `Mode: solo` and one holder per row (Mikael).
2. Change (T1): set `Mode: team`. Copy the §Positions rows of `staging` and add Kujangga to `SA`,
   `ARC`, `BE`, and `QA` (`kujanggumelar@gmail.com`, `77563399+kujangga@users.noreply.github.com`,
   login `kujangga`). `parseTeam` is the same on `main` and `staging`, so comma lists parse.
3. Add holder notes under the table, as on `staging`: Mikael and Kujangga hold every position;
   Epheyy holds `SA`; Ragel Listiyono holds `QA`; each holder sets `git config user.email`. The
   comma rule says "several names, emails, or logins".
4. Order (user, 2026-12-04): merge into `main` first, then back-merge `main` into `staging`. The
   back-merge keeps the `staging` text of `docs/team.md` and its Kujangga rows. PR #716 (to
   `staging`) is closed without a merge.
5. Risk: `ARC` changes `docs/team.md` and owns the contract lock. With `ARC` and `QA`, Kujangga can
   review own work, as Mikael can. The user accepts this. Team mode on `main` makes every session
   on a `main` branch act only for the positions of its git email (§Position guard).

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | docs | ARC | docs | `docs/team.md` (`Mode:` line, §Positions rows, and the notes under the table) | – | `parseTeam` on the working file gives `Mode: team`; both Kujangga addresses and `mikaeladityan.99@gmail.com` → `SA, ARC, BE, FE, QA`; Epheyy noreply → `SA`; Ragel noreply → `QA`; `check-positions --base <merge-base> --head HEAD --pr-author mikaeladityan` 0 errors | – |
| T2 | docs | ARC | hand-off | plan ledger, `docs/reviews/2026-12-04-team-mode-main-design-r<n>.md` | none (hand-off) | DESIGN review by the Code reviewer on the final commit is `APPROVED`; `self-review ARC` ledger row; push and PR into `main` | T1 |

## Execution Context

- Plan approved: user, 2026-12-04 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline. When the Main executor is not this session, hand the plan mini to that
  executor's session; it runs inline there. A plan mini never goes to the `orchestrator`
- Main executor: claude:opus-5.5 (this session)
- Code reviewer: codex:gpt-6-luna medium (DESIGN review, another model family; flow §2.0 for `docs/team.md`)
- Review cap: 3
- Finish: push + PR into `main` after the DESIGN review is APPROVED (user, Plan stop); the back-merge into `staging` follows the merge
- Team mode: solo (at `origin/main` before this change)
- Positions: SA=n/a; ARC=Mikael; BE=n/a; FE=n/a; QA=n/a

## Ledger

Format: `docs/ai-development-flow.md` §7. Each position adds a `self-review <code>` row before
its hand-off.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| execute | T1 | claude:opus-5.5 | 1e1db9f5e → 4b619c8fe | `parseTeam` on the working file; `check-positions --base 7eb374ad0 --head HEAD --pr-author mikaeladityan` | 0 | Mode team; both Kujangga addresses and Mikael → SA, ARC, BE, FE, QA; Epheyy → SA; Ragel → QA; check-positions 0 errors |
| review r1 | T2 | codex:gpt-6-luna medium | 4b619c8fe | `codex exec -s read-only` | 0 | APPROVED, no findings: `docs/reviews/2026-12-04-team-mode-main-design-r1.md` |
| self-review ARC | T2 | claude:opus-5.5 | 4b619c8fe | plan mini checklist (`feature-plan`); `check:plan-gate`, `check:workflow` | 0 | plan-gate ok; workflow 0 error |

## Record

QA report: n/a — documentation-only change, no endpoint, screen, or form change.

Verify: documentation-only change, so no build or tests run (`AGENTS.md` → Testing policy).

Lessons: none — no incident. PR #716 targeted `staging` before the user chose the order main first; the user's order is a decision, not a mistake.
