# Plan: Team roster

Date: 2026-11-28 · Branch: `docs/team-roster` · Tier: Fast · Job: docs

## Brief

Enable team mode. Keep Mikael in all five positions and add Kujangga to FE.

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
- Code reviewer: PENDING (different model family)
- Review cap: 5
- Finish: stop before push
- Team mode: solo
- Positions: SA=Mikael; ARC=Mikael; BE=Mikael; FE=Mikael; QA=Mikael

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|

## Record

Roster verification passed with the repository parser. Mikael holds all five positions by email and login. Both Kujangga emails and the login resolve to FE.

Independent review is pending reviewer selection.
