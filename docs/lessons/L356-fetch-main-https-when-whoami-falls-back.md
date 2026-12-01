# L356 — Fetch main over HTTPS first

Date: 2026-12-01 · Area: process · Source: execution · Status: active
Keywords: team:whoami, fetch, ssh, https, stale checkout, origin/main, salinan terakhir

## Symptom

On 2026-11-30 the rm-model-safety analysis started on a stale checkout of `main`. At `branch-finish`
on 2026-12-01, `bun run team:whoami` printed `origin/main tidak terjangkau; salinan terakhir` and exited 0.

## Cause

The script runs `git fetch origin main` (`scripts/team-config.ts:149-157`). In this clone `origin`
uses an SSH URL, and SSH rejected the agent session's key. The script then reads the last local copy
of `origin/main` and reports the fallback without an error. The agent read that line as a normal result.

## Rule

When team:whoami prints "salinan terakhir", fetch origin/main over HTTPS before you read or analyze code.

## Guard

None yet. Follow-up: make `team:whoami` exit non-zero on the fallback, or add the HTTPS fetch to
the boot sequence in `AGENTS.md`.

1. Update only the tracking ref:
   `git -c credential.helper= -c credential.helper='!gh auth git-credential' fetch https://github.com/<owner>/<repo>.git main:refs/remotes/origin/main`.
   `team:whoami` reads that ref.
2. Do not move a worktree that is pinned to a reviewed SHA: a fast-forward moves its HEAD away from
   that SHA. When you may update a working branch, move it with `git merge --ff-only origin/main`.

## Evidence

Plan ledger, row `security O7 integrated scan`: SSH exit 128, HTTPS fetch exit 0. Row
`verify team:whoami at branch-finish`: the fallback line. Row `verify security after merge`: the verify
script's own SSH fetch failed on 2026-12-01.
