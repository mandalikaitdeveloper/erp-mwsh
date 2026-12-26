# L658 — Restore fakes before a real-module test

Date: 2026-12-23 · Area: backend · Source: verify · Status: active
Keywords: mock.restore, spyOn, s3Lib, putObject, fakeS3Storage, fixture, afterAll, file order, serial, ci

## Symptom

CI `backend-integration` of PR #1088 failed four tests of `apps/api/src/test/lib/s3.test.ts`: "Expected number of calls: 1 / Received number of calls: 0". The branch changes no S3 code, and `main` was green.

## Cause

`fakeS3Storage` in `qc/incoming/incoming.fixture.ts` installs the fake again in each file that creates an arrival. Its `afterAll(() => mock.restore())` runs only for the first file that loads the module. When `qc/reset-database.test.ts` runs before `lib/s3.test.ts`, the fake stays. The file order differs per CI run.

## Rule

Call mock.restore() at the top of a test file that tests a shared module which other files fake.

## Guard

`mock.restore()` before the spy in `apps/api/src/test/lib/s3.test.ts`.

## Evidence

PR #1088, run 51408602535. Local repro with `bun test --serial` in the CI order (release-qc-lots, warehouse.service, qc.session-time-zone, reset-database, s3): 84 pass, 4 fail before; 88 pass after.
