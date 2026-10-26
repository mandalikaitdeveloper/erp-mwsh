# L050 — Bun test hooks do not run a returned Prisma query

Date: 2026-10-26 · Area: backend · Source: execution · Status: active
Keywords: bun test, beforeEach, afterEach, prisma, thenable, lazy, cleanup

## Symptom

T9 tests in `reject.service.test.ts` had `beforeEach(() => prisma.stockDocumentSequence.deleteMany())`. The sequence kept its value across tests: `Expected: "RJR-202610-00001"`, `Received: "RJR-202610-00009"`, and later calls threw `Nomor dokumen bulanan sudah habis`.

## Cause

A Prisma query is a lazy thenable: it runs only when something calls `then`. The assumption was that `bun test` awaits a promise returned by a hook. A probe (`beforeEach(() => thenable)`) showed that Bun 1.3.14 never called `then`, so the delete never ran.

## Rule

Write test hooks as async functions that await each Prisma call; never return the Prisma query from an arrow.

## Guard

`backend-testing` SKILL.md → Style (T06) line. The cleanup moved into the file's `async function cleanup()`, which awaits each call. No lint yet.

## Evidence

Task T9 commit of `docs/plans/2026-10-26-open-issues-batch-2.md`; `rejectService — document number sequence (#135)` tests; probe `/tmp/open-issues-batch-2/lazy-probe.test.ts` (0 pass, 1 fail).
