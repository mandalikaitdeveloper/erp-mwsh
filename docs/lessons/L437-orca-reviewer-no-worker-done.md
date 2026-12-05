# L437 — An Orca reviewer can end its turn without worker_done

Date: 2026-12-05 · Area: process · Source: execution · Status: active
Keywords: orca, codex, reviewer, worker_done, transcript, slice, parallel

## Symptom

In CODE review be r1 and fe r1 of `feature/item-stock-reject-return`, slices B1 and O2 stayed in the state `ready` for about two hours. Both had finished: `activity: done`, but no `worker_done` message arrived. O2 wrote that the `orca` CLI was not available to it.

## Cause

The Codex worker printed its full review as text and ended the turn. It did not run the `worker_done` command. The orchestrator collector waited only for `worker_done` messages, so it never saw the verdict.

## Rule

When a reviewer slice stays `ready` after its activity is `done`, read its transcript for the verdict before a retry.

## Guard

None yet in a skill. The orchestrator reads `orca orchestration worker-read --dispatch <id> --source transcript` and takes the last `Verdict:` text. A line in `orchestrator/references/review-loop.md` step 3 is a follow-up for a `docs` branch.

## Evidence

Review records `docs/reviews/2026-12-05-item-stock-s7e-code-be-r1.md` (B1) and `docs/reviews/2026-12-05-item-stock-s7e-code-fe-r1.md` (O2); dispatches `ctx_cc4885bb32e5` and `ctx_9f22b3fa86ac`.
