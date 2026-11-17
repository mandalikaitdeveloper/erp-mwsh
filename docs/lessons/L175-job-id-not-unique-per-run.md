# L175 — Read the enqueue code before you key on a job id

Date: 2026-11-17 · Area: frontend · Source: review finding · Status: active
Keywords: bullmq, jobId, dedupe, ref guard, run status, cache, polling, forecast

## Symptom

The Forecast FG Run dialog reported a completed run once per `jobId`. Every global run gets the
job id `forecast-run-global`, so the second global run in one page visit never moved the table. A
cached `completed` status of the earlier run also read as the new run's result. The Codex CODE
review found both (F1, F2, round 1).

## Cause

The frontend treated `jobId` as unique per run. The backend reuses one deterministic id for the
global run (`apps/api/src/modules/application/forecast/run/queue/run.queue.ts:7,39-41`). The run
status query stops polling on a terminal state and stays fresh for 15 minutes.

## Rule

Before frontend code keys, dedupes, or caches on a job id, read the backend enqueue code; a deterministic id needs a per-submission key.

## Guard

`run-dialog.tsx` keys the report on `jobId` plus the mutation `submittedAt`. `useActionRunForecast`
removes the cached status of the returned job id before it polls. Tests: `run-dialog.test.tsx` →
"a second global run under the same job id…", "a cached completed status of an earlier global
run…"; `use.forecast.test.tsx` → "a new run drops the cached status of its job id…".

## Evidence

`docs/reviews/2026-11-17-forecast-run-horizon-display-code-r1.md` → F1, F2.
