# L177 — Orca worker-start needs the Claude CLI model alias

Date: 2026-11-17 · Area: tooling · Source: execution · Status: active
Keywords: orca, worker-start, model, alias, sonnet, roster

## Symptom

The Q3 fix dispatch `ctx_ccdb92d017ed` ran `orca orchestration worker-start ... --agent claude --model sonnet-5.5`. The worker stopped after 8 seconds with "There's an issue with the selected model (sonnet-5.5)" and sent no `worker_done`.

## Cause

Orca passes `--model` unchanged to the `claude` CLI. The roster writes the executor as `claude:sonnet-5.5`, and the orchestrator copied that label into the flag. The CLI accepts the alias `sonnet`, as the earlier launches of this run used.

## Rule

Pass the Claude CLI alias, such as sonnet, to orca worker-start --model; never the roster label.

## Guard

None yet. Follow-up: add the alias line to `orchestrator/references/transports.md` §3, on its own `docs/` branch with a cross-model review.

## Evidence

`docs/plans/2026-11-17-forecast-method-scope.md` ledger rows "fe fix (Q3)"; Orca dispatch `ctx_ccdb92d017ed` (failed), relaunch `ctx_7b0575368e73` with `--model sonnet`.
