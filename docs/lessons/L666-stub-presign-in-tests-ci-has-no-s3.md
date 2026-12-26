# L666 — Stub presignUrl in an integration test that reaches it; CI has no S3 credentials

Date: 2026-12-26 · Area: backend · Source: verify · Status: active
Keywords: presign, presignUrl, s3, ci, credentials, signature, spyOn, 502, env.test

## Symptom

In PR #1108, job `backend-integration (1)` failed (CI run 51889826536). The test "AC1, AC6" in `recommendation.submit.routes.test.ts` read `GET /unit`. The server answered 502, and the test parse then failed with ZodError "expected object, received undefined". The same test passed locally.

## Cause

The unit read presigns the signature image (`recommendation.read.shared.ts` calls `presignUrl` in `lib/s3.ts`). CI sets no S3 credentials (`.github/workflows/sop-gate.yml`, job `backend-integration`), so `presignUrl` throws a StorageError with status 502. Local `.env.test` holds S3 values, so the presign worked and hid the gap. Other test files already stub it with `spyOn(s3Lib, "presignUrl")`.

## Rule

Stub presignUrl with spyOn in each integration test that reaches it; CI has no S3 credentials.

## Guard

The submit test now stubs `presignUrl`. Run an API test that reads a signature or file link with `S3_ACCESS_KEY_ID= S3_SECRET_ACCESS_KEY= S3_ENDPOINT=` empty before you push. There is none yet as an automatic check. A unit test of `lib/s3.ts` itself (`src/test/lib/s3.test.ts`) stubs `S3Client.prototype.file` instead, so it still tests `presignUrl`.

## Evidence

Log `/tmp/recommendation-revision/bi1.log` lines 1725-1760; PR #1108; CI run 51889826536. Fix commit `test(api): stub the signature presign in the Recommendation route tests`. With empty S3 credentials, the folders `forecast/recommendation`, `forecast/rm`, `forecast/discontinue`, `forecast/sign-off`, `purchase/po`, `prodev`, and `user` pass.
