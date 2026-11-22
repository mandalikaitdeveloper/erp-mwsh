# L210 — One large task per launch

Date: 2026-11-22 · Area: process · Source: execution · Status: active
Keywords: worker, dispatch, context, launch, orchestrator, T4-T7

## Symptom

The be dispatch for migration phase B plus T4–T7 ended with "T4 service, T5-T7 and security row not done ... the remaining work exceeds what one session can finish with quality" (outcome failed) after only the migration commit.

## Cause

Mode 1 sends the whole track up to the security checkpoint in one launch. Four large backend tasks with races and idempotency tests did not fit one worker context.

## Rule

Dispatch one large backend task per worker launch; a multi-task launch ran out of context before any code.

## Guard

From T4 on, this run launched one fresh worker per backend task (T4, T5, T6, T7) and each finished. Owner skill line: none yet (next lessons fold into `orchestrator` O6 unit of launch).

## Evidence

Commits `44a84a7c8` (T4), `291cfe023` (T5), `7096a0bbb` (T6), `ccf3019a8` (T7); ledger in `docs/plans/2026-11-21-purchase-receipt-flow.md`.
