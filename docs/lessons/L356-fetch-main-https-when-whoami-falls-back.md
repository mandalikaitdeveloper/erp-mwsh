# L356 — Fetch main over HTTPS first

Date: 2026-12-01 · Area: process · Source: execution · Status: active
Keywords: team:whoami, fetch, ssh, https, stale checkout, origin/main, salinan terakhir

## Symptom

On 2026-11-30 the rm-model-safety analysis started on a stale checkout of `main`.
`bun run team:whoami` printed `origin/main tidak terjangkau; salinan terakhir` and exited 0.

## Cause

The script fetches over SSH. In this run, SSH rejected the agent session's key. The script then
falls back to the last local copy of `origin/main` without an error. The agent read that line as a
normal result.

## Rule

When team:whoami prints "salinan terakhir", fetch origin/main over HTTPS before you read or analyze code.

## Guard

None yet. Follow-up: make `team:whoami` exit non-zero on the fallback, or add the HTTPS fetch to
the boot sequence in `AGENTS.md`.

1. Update the tracking ref:
   `git -c credential.helper= -c credential.helper='!gh auth git-credential' fetch https://github.com/<owner>/<repo>.git main:refs/remotes/origin/main`.
2. The fetch moves only `refs/remotes/origin/main`. Move the working branch with `git merge --ff-only origin/main`.

## Evidence

Plan ledger, row `security O7 integrated scan`: SSH exit 128, HTTPS fetch exit 0. The same fallback
line appeared again on 2026-12-01 at `branch-finish` (row `verify security after merge`).
