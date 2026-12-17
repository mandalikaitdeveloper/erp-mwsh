# CODE review r1: s3-test-spy-restore

Reviewer: codex:gpt-6-luna, effort medium (`codex exec -s read-only`)
Reviewed commit: 1baa46219 · Base: main (210467dea)
Verdict: APPROVED

Summary (reviewer): restoring the spy in `afterAll` addresses the shared-prototype leak. The regression test still calls the real Bun presign and checks the rejected untrimmed header. Integrity classes and OWASP: n/a for a test-only change.
Findings: none.
Coverage (reviewer): `apps/api/src/test/lib/s3.test.ts`, `apps/api/src/test/lib/s3.presign-limit.test.ts`, `docs/lessons/L537-restore-bun-prototype-spy.md`, the README row, the plan; search for `S3Client.prototype` patches under `apps/api/src/test` (only `s3.test.ts`).
