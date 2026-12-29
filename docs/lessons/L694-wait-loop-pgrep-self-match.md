# L694 — A pgrep wait loop matches its own command

Date: 2026-12-30 · Area: tooling · Source: execution · Status: active
Keywords: pgrep, wait, loop, background, self-match, bash

## Symptom

A background command `while pgrep -f "test:migration" …; do sleep 15; done; <rerun>` never reached the rerun. The migration tests had ended long before.

## Cause

`pgrep -f` matches the full command line of every process. The shell that ran the loop had the string `test:migration` in its own command line, so the loop always found a match.

## Rule

Wait on a process by its PID, never with pgrep -f on a string of the same command.

## Guard

None yet. Use `wait <pid>`, a PID file, or a harness notification of the first command instead of a pgrep loop.

## Evidence

Plan `docs/plans/2026-12-29-ppic-purchase-estimate.md`, ledger row `verify (O7 baseline)` (the qc rerun ran by hand after the loop was stopped).
