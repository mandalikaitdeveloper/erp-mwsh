# L399 — An Orca ask closes if the worker keeps working

Date: 2026-12-02 · Area: process · Source: execution · Status: active
Keywords: ask, orca, dispatch_inactive, worker, worker_done, spec, reply

## Symptom

The SA discovery worker of `feature/item-stock-opening-import` (dispatch `ctx_879800f31944`) asked the coordinator a question with `orca orchestration ask`. The ask closed as `dispatch_inactive` before the user answered. The worker had applied its own defaults (assumptions A19–A23) and stopped, so the answer reached no live worker.

## Cause

The worker kept working after the `ask` and ended its turn with `worker_done`. A `worker_done` settles the dispatch, so Orca fences it and the open ask closes as `dispatch_inactive`. A new dispatch had to apply the user answers (follow-up `ctx_f7e0db8fbb6c`). The wrong assumption: the worker treated `ask` as a note and not as the end of its turn. The Orca worker preamble says "Ask the coordinator, then end your turn", but the spec did not repeat it.

## Rule

After an Orca ask, end your turn and do nothing else until the answer arrives.

## Guard

The worker specs of this run carry the line "after ask, end your turn and do nothing else" (generator `/tmp/item-stock-s7d/tools/mkspec.py`, outside the repo). The later asks of T17 (two rounds), T19, and T21 were answered and the workers continued. Follow-up, none yet: the line is not in `.agents/skills/orchestrator/` (a grep for `dispatch_inactive` finds nothing there). Adding it is a skill edit and needs its own `docs` branch with a reviewer of another model family (flow §2.0).

## Evidence

Plan ledger of `docs/plans/2026-12-02-item-stock-opening-import.md`: the row `launch | SA discovery` (dispatch `ctx_879800f31944`, "The ask closed as `dispatch_inactive` before the reply; the worker applied defaults") and its follow-up `ctx_f7e0db8fbb6c`.
