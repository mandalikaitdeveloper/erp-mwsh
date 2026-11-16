# L170 — Read code before citing it

Date: 2026-11-16 · Area: process · Source: execution · Status: active
Keywords: question, default, neighbor, source, claim, attachWorkerLogging, discovery

## Symptom

A discovery question option said the deleted count reaches winston "lewat winston (attachWorkerLogging), sama seperti SSO cleanup". The user chose that option. Before the plan, a read of `apps/api/src/worker.ts:38-53` showed that `attachWorkerLogging` logs only errors and failed jobs.

## Cause

The agent assumed the behavior from the helper's name and from the neighbor pattern. It did not open the code path before it wrote the option. So the option cited a source that does not do what it said.

## Rule

Before a question option cites a neighbor's behavior, read that code path and cite its path:line.

## Guard

none yet. Follow-up: add the rule to `feature-discovery` step 6 item 2 on a `docs/` branch with a cross-model review (flow §2.0).

## Evidence

The correction note under Q7 in `docs/modules/auth/README.md` → Clarifications; plan note N4 in `docs/plans/2026-11-16-refresh-token-retention.md`; the processor writes `logger.info` itself (`apps/api/src/modules/auth/cleanup/cleanup.worker.ts`).
