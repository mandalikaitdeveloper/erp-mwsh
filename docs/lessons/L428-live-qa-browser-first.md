# L428 — Live QA runs the browser part first

Date: 2026-12-04 · Area: process · Source: user · Status: active
Keywords: live-qa, browser, orca, haiku, order, user

## Symptom

S7c1 live QA run 1: the user watched the Orca browser tab. Nothing moved in it. The user wrote "mana QA live browser tidak jalan sama sekali".

## Cause

The QA spec put the API scripts first. The executor spent the run on scripts and never reached the browser part. The watched tab stayed idle.

## Rule

In a live QA spec, run the browser part first in the watched tab, then the API scripts.

## Guard

None yet in a skill. The S7c1 specs of runs 2 to 4 put the browser part first. The orchestrator watched the tab URL with a monitor. Add the order to the live QA step of `frontend-testing` in the next fold (`docs/` branch).

## Evidence

Plan `docs/plans/2026-12-04-item-stock-s7c1.md`, ledger rows of T25; specs `/tmp/item-stock-s7c-v2/specs/qa-run4.md` (local).
