# L092 — Codex workspace-write cannot commit in a linked worktree

Date: 2026-11-06 · Area: tooling · Source: execution · Status: active
Keywords: codex, sandbox, workspace-write, git, commit, index.lock, worktree, add-dir

## Symptom

The O3 worker probe of `prodev-fg-from-reference` ran the transports Codex worker row in a linked
worktree. `bun --version`, `pg_isready`, and `redis-cli ping` passed. `git commit` failed with exit
128: Git could not create `.git/worktrees/<worktree>/index.lock`.

## Cause

Codex `workspace-write` keeps `.git` read-only inside every writable root. The row passed
`--add-dir <git common dir>`, but that did not make the worktree metadata writable. The row was
marked "not probed", so nothing had shown this before.

## Rule

Probe a Codex worker commit in a linked worktree; workspace-write keeps .git read-only even with --add-dir.

## Guard

`.agents/skills/orchestrator/references/transports.md` §2 Codex worker row and §4 probe table now
record the failure and the passing form: `--dangerously-bypass-approvals-and-sandbox`, only with the
user's approval recorded in the plan (§5), in a track worktree without `apps/api/.env`.

## Evidence

Plan `docs/plans/2026-11-06-prodev-fg-from-reference.md`, ledger rows `probe`;
`/tmp/prodev-fg-from-reference/probe/worker.out` (fail) and `worker2.out` (pass, commits
`150a4098` and `ed77812d` on the throwaway branch `probe/pfgr-worker`).
