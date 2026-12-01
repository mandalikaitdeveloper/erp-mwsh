# L356 — Fetch main over HTTPS first

Date: 2026-12-01 · Area: process · Source: execution · Status: active
Keywords: team:whoami, fetch, ssh, https, stale checkout, origin/main, salinan terakhir

## Symptom

On 2026-11-30 the rm-model-safety analysis started on a worktree 475 commits behind `origin/main`.
`bun run team:whoami` printed `origin/main tidak terjangkau; salinan terakhir` and exited 0.

## Cause

The script fetches over SSH, and agent sessions have no SSH key. It falls back to the last local
copy of `origin/main` without an error. The agent read that line as a normal result.

## Rule

When team:whoami prints "salinan terakhir", fetch origin/main over HTTPS before you read or analyze code.

## Guard

None yet. Follow-up: make `team:whoami` exit non-zero on the fallback, or add the HTTPS fetch to
the boot sequence in `AGENTS.md`. The command that worked:
`git -c credential.helper= -c credential.helper='!gh auth git-credential' fetch https://github.com/<owner>/<repo>.git main:refs/remotes/origin/main`.

## Evidence

Session of 2026-11-30: the fetch over HTTPS fast-forwarded the plan branch to `248b98294` before
the design. The same fallback line appeared again on 2026-12-01 at `branch-finish`.
