# L349 — A local team check reads another revision than CI

Date: 2026-11-29 · Area: process · Source: user · Status: active
Keywords: whoami, team, team.md, positions, policy, base-branch, staging, main, CI, solo

## Symptom

The user enabled team mode and added Kujangga to `FE` on `staging` (`2a183d528`, `ed438a376`).
`bun run team:whoami` still printed `Mode: solo di origin/main — semua posisi` for every email.
The agent first told the user to wait for the release PR. The user corrected it: the work starts
from `staging`.

## Cause

`scripts/team-config.ts` `policyFromMain` read `docs/team.md` at `origin/main`. The CI
`positions` job reads it at the PR base SHA, which is `staging` for every job branch except
`hotfix/*`. After the `staging` branch model (2026-11-27), the two readers used different
revisions. Review F1 of `docs/reviews/2026-11-28-team-roster-design-r2.md` saw the gap and
accepted it.

## Rule

Read a policy file locally at the same revision that the CI check of the same PR reads.

## Guard

`scripts/base-branch.ts` `policyRef` gives the job base ref; `policyFromBase` in
`scripts/team-config.ts` uses it. `scripts/__tests__/base-branch.test.ts` covers `feature/`,
`hotfix/`, `staging`, `main`, a detached HEAD, and a missing `origin/staging`.

## Evidence

Branch `chore/whoami-base-branch`, commits `3377bad39` and `1a796bfcb`, plan
`docs/plans/2026-11-29-whoami-base-branch.md`, review
`docs/reviews/2026-11-29-whoami-base-branch-design-r1.md`.
