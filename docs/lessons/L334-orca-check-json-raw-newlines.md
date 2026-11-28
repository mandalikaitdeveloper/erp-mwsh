# L334 — Orca check JSON holds raw newlines in bodies

Date: 2026-11-27 · Area: tooling · Source: execution · Status: active
Keywords: orca, check, json, worker_done, parse, body, newline, waiter

## Symptom

A parser with `json.loads` per output line of `orca orchestration check --wait --json` printed one of five review replies. `grep` found five `"type":"worker_done"` entries in the same file; `json.JSONDecodeError` hid the other four.

## Cause

Orca 1.4.277 writes the message `body` with raw newline characters inside the JSON string. So a body spans several lines, and no line is valid JSON. The parser assumed one JSON object per line and skipped every failed line without a warning.

## Rule

Count worker_done messages and extract each body by regex; orca check JSON breaks json.loads on raw newlines.

## Guard

`.agents/skills/orchestrator/references/transports.md` §3 → wait for results (L334). Cross-check: count `"type":"worker_done"` with `grep -o` and compare it with the parsed count before you accept a wait.

## Evidence

Wait output of run `run_02787c85bb47` (fe CODE review r1, 2026-11-27): 5 `worker_done` by grep, 1 by `json.loads`. The regex parse read all five (`docs/reviews/2026-11-27-item-issuance-code-fe-r1.md`).
