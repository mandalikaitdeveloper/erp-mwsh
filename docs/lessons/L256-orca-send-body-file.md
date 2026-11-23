# L256 — Backticks in an orca send body ran as shell commands

Date: 2026-11-23 · Area: shell · Source: execution · Status: active
Keywords: orca, send, body, backtick, substitution, shell, quoting

## Symptom

The orchestrator sent a fix dispatch with `orca orchestration send --body "…"`. The body held commands in backticks, and the orchestrator shell ran them in the feature worktree (`git diff … > patch && git apply -R …`). The worker got a garbled body.

## Cause

In a double-quoted shell string, backticks are command substitution. The Orca guide says to pass multi-line text with `--body-file`; this send used `--body`.

## Rule

Pass every orca message body with --body-file; never put backticks inside a double-quoted --body.

## Guard

None yet in a skill. The apply failed atomically, so nothing changed; a corrected body went by `--body-file` (`msg_87e402bf98c1`). Follow-up: add this rule to `orchestrator/references/transports.md` §3.

## Evidence

Plan ledger row "send incident" in `docs/plans/2026-11-23-qc-count-decision-ux.md`; dispatch `ctx_8c6a9578c086`.
