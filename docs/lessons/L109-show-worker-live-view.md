# L109 — Give the user a live view

Date: 2026-11-11 · Area: process · Source: user · Status: active
Keywords: orchestrator, cli transport, background, visibility, tail, transcript, jsonl, watch, user

## Symptom

The user asked: "bisa tidak sih proses background itu anda tampilkan supaya saya juga bisa view". `claude -p` writes its report only at the end, so `$OUT` stayed empty.

## Cause

The `cli` transport has no terminal that the user sees. The orchestrator reported only at checkpoints.

## Rule

At each worker or reviewer launch, give the user one command that shows its live output.

## Guard

none yet (fold into `orchestrator/references/transports.md` §2: Claude workers → tail the session `.jsonl` under `~/.claude/projects/<worktree path>/` through `jq`; Codex → `tail -f $OUT.log`).

## Evidence

`docs/reviews/2026-11-10-po-discount-code-branch-r5.md` → "Evidence for L109": the user message, the empty worker
output files, and the live view that the orchestrator then gave.
