# L469 — Worker spec states positions and forbids ask-list commands

Date: 2026-12-04 · Area: process · Source: execution · Status: active
Keywords: orca, worker, prompt, ask, team:whoami, git-config, spec

## Symptom

The first launch of T6 phase A stopped at a permission prompt for `git config user.email`. The worker ran it as its session start check. The dispatch stayed open with no file change.

## Cause

The spec named the position but did not say that the check was done. `AGENTS.md` tells every session to run `bun run team:whoami`, and `git config *` is on the ask list.

## Rule

In an Orca worker spec, state the positions and forbid ask-list commands; nobody answers a worker prompt.

## Guard

none yet. The second spec carried a `Session start facts` block and it passed the start. Follow-up: add that block to `orchestrator/references/worker-spec.md`.

## Evidence

Plan ledger of `docs/plans/2026-12-04-qc-sampling-standard.md`, rows `launch` T6 phase A (`ctx_edc218cf3ae8`, `ctx_456a558ec59b`).
