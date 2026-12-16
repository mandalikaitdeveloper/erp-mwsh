# CODE review r3: back-merge-s3-presign-long-filename

Reviewer: codex:gpt-6-luna, effort medium (`codex exec -s read-only`), delta review
Reviewed commit: 3801042cd · Delta: 418f3b176..3801042cd (CI fix: restore the `S3Client.prototype.file` spy in `s3.test.ts`; lesson L571)
Verdict: APPROVED

Summary (reviewer): `afterAll` restores the shared prototype spy after `s3.test.ts`. No other test file patches that prototype, so later presign tests and `presign-probe.ts` users in the same process use the real Bun implementation.
Findings: none.
