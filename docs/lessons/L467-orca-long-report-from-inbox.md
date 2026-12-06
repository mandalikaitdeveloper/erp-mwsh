# L467 — Read a long Orca report from the inbox

Date: 2026-12-04 · Area: tooling · Source: execution · Status: active
Keywords: orca, check, inbox, worker_done, truncated, No messages, full, json, review reply

## Symptom

`orca orchestration check` printed the DESIGN round 2 reply only up to finding F15, about 12.000 of 15.888 characters. A second `check` answered "No messages."

## Cause

`check` delivers a message once. The printed text of that one call was cut, and the message was already consumed. The worker transcript held only a short summary.

## Rule

Read a long worker_done body with orca orchestration inbox --full --json before check consumes it.

## Guard

None yet. Follow-up for the next lessons fold: add the line to `.agents/skills/orchestrator/references/transports.md`, beside L334. A skill edit needs its own `docs/` branch and review (flow §2.0).

## Evidence

Session of 2026-12-04, run `run_f5230dff86df`, dispatch `ctx_8b436590e714`. `orca orchestration inbox --run run_f5230dff86df --full --json` returned the whole body; `docs/reviews/2026-12-04-qc-sampling-standard-design-r2.md` holds it.
