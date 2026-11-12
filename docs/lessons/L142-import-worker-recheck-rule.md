# L142 — Recheck an enqueue-time rule in the worker

Date: 2026-11-12 · Area: backend · Source: review · Status: active
Keywords: worker, queue, import, enqueue, period, bullmq

## Symptom

Codex CODE review be r1 F1: `execute` refused a period that is not closed, but the FG and RM import workers passed `payload.year` and `payload.month` to the bulk writer without a check.

## Cause

The rule was added only where a job is enqueued. A job queued under the old rule, or any other enqueue path, reaches the writer without the new rule.

## Rule

When a rule tightens on an enqueue path, check it again in the worker before the first write.

## Guard

Tests `FG issuance import worker period rule` (`apps/api/src/test/inventory/issuance/fg/import/import.worker.test.ts`) and `RM issuance import worker period rule` (`rm/import/import.worker.test.ts`) fail a job for the current month before any write.

## Evidence

Commit `7dd08228`; `docs/reviews/2026-11-12-issuance-period-closed-month-code-be-r1.md`.
