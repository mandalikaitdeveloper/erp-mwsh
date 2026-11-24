# L277 — An Orca chat session uses the Orca transport

Date: 2026-11-24 · Area: tooling · Source: user · Status: active
Keywords: orca, transport, cli, background, roster, handle, orca-provider-exec, worker-start, opencode2

## Symptom

In the `chore/api-test-speed` run, the orchestrator ran in an Orca chat session. It launched the
Codex reviewer and the OpenCode worker with `codex exec` and `opencode run` in background shells.
The user corrected it: "Kita ini menggunakan ORCA jadi langsung open harnessnya jangan cli ataupun
background". Then the user said: "untuk orca itu masih selalu seperti ini decisionnya". The same
choice had already caused L274.

## Cause

`orchestrator/references/roster.md` §1 said "Handle unset → `cli` only". An Orca chat session runs
under `orca-provider-exec` and has no `ORCA_TERMINAL_HANDLE`. So the rule sent every Orca chat run
to `cli`. The inline short roster of `start-feature` step 4 also asked no transport question.
The `no_active_sender_terminal` note in `transports.md` dates from 2026-10-15 and is stale.

## Rule

When Orca runs this session, propose the orca transport; an unset terminal handle is no reason for cli.

## Guard

`orchestrator/references/roster.md` §1 → Transport proposal (L277) detects the Orca session by the
parent process and `orca status`. `transports.md` §3 marks the old `no_active_sender_terminal`
note as an Orca terminal case only, and records that `opencode2` takes no `--model`.
`start-feature` step 4 item 1 runs the same detection for an inline run with a named executor.

## Evidence

- Parent process of this session: `orca-provider-exec … -- /opt/homebrew/bin/claude`; `ORCA_TERMINAL_HANDLE` unset.
- `orca status --json` (Orca 1.4.271): `app.running: true`, runtime `ready`.
- `orca orchestration worker-start --environment local --spec-file … --worktree path:… --agent opencode --model 9inf/deepseek-v4.1-flash-1017 --keep-open` returned `ok: true`, `runCreated: true`, dispatch `ctx_71633d6d30cb`.
- `--agent opencode2 --model …` returned `invalid_argument`: "Agent opencode2 does not support launch-time model selection".
