# L537 — Restore a spy on a shared Bun prototype in afterAll

Date: 2026-12-17 · Area: backend · Source: verify · Status: active
Keywords: spyOn, prototype, S3Client, mockRestore, afterAll, leak, ci, presign

## Symptom

CI `backend-integration` of the staging back-merge PR #991 failed in `apps/api/src/test/lib/s3.presign-limit.test.ts:44`: "Received function did not throw / Received value: https://bucket.r2.dev/test/id/uuid.webp?sig=abc". The local parallel run had passed. Main has the same two files from #990.

## Cause

`apps/api/src/test/lib/s3.test.ts` spied on `S3Client.prototype.file` and never restored it. In one process without `--isolate`, a later file got the mock instead of the real Bun presign. The `not.toThrow()` checks then passed against the mock, so the leak also hid a broken guard.

## Rule

Restore every spy on a shared Bun prototype in afterAll; later files in the process need the real method.

## Guard

`afterAll(() => fileSpy.mockRestore())` in `s3.test.ts`; the "untrimmed Mandarin header is the case Bun rejects" test in `s3.presign-limit.test.ts` fails whenever the mock leaks (checked with both files in one `bun test` process). Staging holds this lesson as L571.

## Evidence

PR #991 CI on staging; local repro on main with `bun test` (no `--isolate`) on copies of both files: 29 pass, 1 fail before, 30 pass after. Plan `docs/plans/2026-12-17-s3-test-spy-restore.md`.
