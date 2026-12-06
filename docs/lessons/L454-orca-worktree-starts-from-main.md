# L454 — An Orca worktree starts from main, not from the job base

Date: 2026-12-04 · Area: process · Source: user · Status: active
Keywords: orca, worktree, base, staging, main, team.md, whoami, solo, stale, start-feature

## Symptom

An Orca worktree had the branch `kujangga/<name>` at `main` (`c668a9b10`). There `bun run team:whoami`
printed `Mode: solo … semua posisi`. The agent ran `feature-discovery` and asked a full roster.
The user then wrote: "ambil dari staging branchnya jangan yg main". On `origin/staging` the mode
was `team`, and the git email held `FE` only.

## Cause

Orca creates a worktree from the default branch, `main`. The session loads `AGENTS.md`, the skills,
and `docs/team.md` of that commit. `staging` was 1130 commits ahead. So the session followed the
old branch rule ("`main` only") and the old team policy. `start-feature` tells the agent to
rename an Orca branch. It does not tell the agent to move it to the job base.

## Rule

In an Orca worktree, move the branch to the job base before any read; Orca starts it from `main`.

## Guard

None yet. Follow-up for `ARC`: add the line to `.agents/skills/start-feature/SKILL.md`, in the
Orca paragraph of step 2B, with the commands
`git fetch origin <base>` and `git switch --no-track -C <prefix>/<name> origin/<base>`.
`.agents/` belongs to `ARC` (`docs/team.md` → Path ownership), so the `FE` holder did not edit it.
The line reaches a `main` worktree only after the next release PR from `staging`.

## Evidence

Session of 2026-12-04, branch `docs/prd-qc-sampling-standard`. `git rev-list --left-right --count
origin/main...origin/staging` printed `8 1130`. The discovery draft was not committed. The request
went to `SA` as a PRD `idea` row (`docs/plans/2026-12-04-prd-qc-sampling-standard.md`).
