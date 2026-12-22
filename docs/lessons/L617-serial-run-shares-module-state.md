# L617 — A serial bun test run shares module state across files

Date: 2026-12-21 · Area: backend · Source: verify · Status: active
Keywords: bun test, serial, isolate, spyOn, fixture, leak, s3, CI, test:serial

## Symptom

After PR #1030 merged, CI `backend-integration` (`bun run test:serial`) failed in `src/test/lib/s3.test.ts` (mock calls 0) and `src/test/user/user.service.test.ts:308` (`deleteObject` called 2 times). The parallel local run (`bun run test`) was green.

## Cause

`test:serial` ran every file in one process without `--isolate`. `incoming.fixture.ts` spies on `s3Lib` when it loads and restores in `afterAll` of the first importer only. A later file that calls `fakeS3Storage()` kept its spies, and `lib/s3.test.ts` imported the mocked functions. The parallel run passes `--isolate`, so only CI saw it. #1030 changed the CI file order.

## Rule

Run serial API tests with --isolate; a fixture spy installed at load time leaks into later files otherwise.

## Guard

`apps/api/scripts/test-parallel.test.ts` asserts `--isolate` in `test:serial` and in the scoped serial command.

## Evidence

Commit 5b54e2309; plan `docs/plans/2026-12-21-bugfix-test-serial-isolate.md` (repro ledger rows).
