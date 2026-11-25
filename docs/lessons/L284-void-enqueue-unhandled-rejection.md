# L284 — Void enqueue rejection ended the API

Date: 2026-11-25 · Area: backend · Source: review · Status: active
Keywords: void, enqueue, unhandledRejection, G06, R012, best-effort, catch, floating promise

## Symptom

An independent source review found 16 `void enqueueRMSheetSync(...)` / `void enqueueFGSheetSync(...)` calls whose callee had no `try/catch` (issue #442). A rejecting `queue.add` there ends the Bun process with exit 1, also after the response was sent.

## Cause

G06 allowed `void` only for a callee that catches its own errors, but the gate was `review` only. The RM and FG enqueue functions were written without the catch that the supplier queues have, and no check saw it. The first R012 draft also trusted any `.catch(...)` by name and any returned promise variable (CODE review r1).

## Rule

Send a `void` call only to a callee that catches its own errors; R012 checks it.

## Guard

`apps/api/scripts/conventions/r012-void-best-effort.ts` (R012, in `check:conventions` and the API gate) with `apps/api/src/test/conventions/r012.test.ts`; G06 gate `machine (R012) + review`; `runBestEffort` in `apps/api/src/lib/best-effort.ts`.

## Evidence

Issue #442; `docs/plans/2026-11-25-best-effort-enqueue-catch.md`; `docs/reviews/2026-11-25-best-effort-enqueue-catch-code-branch-r1.md`; test `sheet-enqueue.best-effort.test.ts` (0 pass / 2 fail before the fix); R012 on `origin/main` reports 16 errors.
