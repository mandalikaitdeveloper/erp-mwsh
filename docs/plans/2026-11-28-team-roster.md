# Plan: Team roster

Date: 2026-11-28 · Branch: `docs/team-roster` · Tier: Fast · Job: docs

Modules: -

## Brief

- Goal: Enable team mode.
- Expected result: Mikael holds all five positions. Kujangga holds FE.
- Non-goals: Changes to the position guard.

## Design

Update the FE row in docs/team.md. Register GitHub login kujangga and the two Git author emails found in repository history.
The emails are kujanggumelar@gmail.com and 77563399+kujangga@users.noreply.github.com.
Use the existing comma-separated identity lists. Record both names in the holder cell.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | docs | ARC | Team policy | `docs/team.md` | `start-feature` | Parse the roster. Check both identity types for Mikael and Kujangga. Hand off the diff for independent review. | – |

## Execution Context

- Plan approved: user, 2026-11-28
- Execution mode: 1
- Transport: inline
- Main executor: Codex (current session)
- Code reviewer: Claude Code:Sonnet high
- Review cap: 5
- Finish: stop before push
- Team mode: solo
- Positions: SA=Mikael; ARC=Mikael; BE=Mikael; FE=Mikael; QA=Mikael

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review ARC | T1 | Codex | d222d0f3a → a79f53347 | Bun parser with positionsOf and positionsOfLogin assertions | 0 | Five identity checks passed. |
| Identity evidence | T1 | Codex | a79f53347 | git shortlog -sne --all | 0 | kujangga authored commits with kujanggumelar@gmail.com and 77563399+kujangga@users.noreply.github.com. |
| DESIGN r1 | T1 | Claude Code:Sonnet | a79f53347 → 77b3224a2 | Independent review | 0 | REVISE; dispositions recorded. |
| DESIGN r2 | T1 | Claude Code:Sonnet | 77b3224a2 | Independent review | 0 | APPROVED. |
| DESIGN r3 | T1 | Claude Code:Sonnet | 11eefd027 | Independent review | 0 | APPROVED. Five identity assertions passed locally. |

## Record

Roster verification passed with the repository parser. Mikael holds all five positions by email and login. Both Kujangga emails and the login resolve to FE.

This plan records Mikael as the executor under the original solo policy.
After merge to staging, CI uses the new roster for subsequent PRs targeting staging.
Local sessions use the roster after the release reaches main. Kujangga starts FE sessions after that release.

QA report: n/a — documentation only.

Lessons: none — this change updates the roster.
