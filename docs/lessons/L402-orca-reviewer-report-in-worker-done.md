# L402 — Orca reviewer sends the full report in worker_done

Date: 2026-12-06 · Area: review · Source: execution · Status: active
Keywords: orca, reviewer, truncated, worker_done, worker-read

## Symptom

The Orca CODE reviewer (claude:sonnet) ended its turn without `worker_done`. `orca orchestration worker-read --dispatch <id> --full` cut the reply after finding 2 (`… (truncated)`).

## Cause

The spec asked for the report as the final reply. Orca escalation and `worker-read` show bounded output, so a long reply is not fully readable.

## Rule

Ask an Orca reviewer to put the whole report in worker_done; its terminal reply can be truncated.

## Guard

The r2 and r3 specs of this branch asked for the whole report in `worker_done`; both arrived complete. Fold candidate: `.agents/prompt-review.md` → Orca reviewer row.

## Evidence

Escalation for task `task_4590cf704576` (2026-12-06); resend through `worker_done` `msg_51e49b62da3e`; `docs/reviews/2026-12-06-forecast-others-allocation-ux-code-fe-r1.md` → Candidate lessons.
