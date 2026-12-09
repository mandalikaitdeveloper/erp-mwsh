# L505 — Clear comment-only values in a copied .env.test

Date: 2026-12-09 · Area: tooling · Source: execution · Status: active
Keywords: env.test, comment, parseEnvironmentFile, test-parallel, S3_ENDPOINT, worktree-env, copy, inline comment

## Symptom

In T9 of the sampling standard simplify plan, the API tests of a new worktree broke in `src/lib/s3.ts`. The copied env files held `S3_ENDPOINT=   # ...` and `POSTMAN_COLLECTION_UID=   # ...`.

## Cause

`parseEnvironmentFile` in `apps/api/scripts/test-parallel.ts:266` skips only whole comment lines. It keeps an inline comment as the value, so `S3_ENDPOINT` became `# ...`. Bun and dotenv read the same line as empty, so the copy looked safe.

## Rule

Clear each comment-only value in a copied .env.test; the parallel test runner reads the comment as the value.

## Guard

None yet. Follow-up: add the rule to `.agents/skills/orchestrator/references/worktree-env.md` step 2. A better fix strips an inline comment in `parseEnvironmentFile`, with a test.

## Evidence

Plan `docs/plans/2026-12-09-qc-sampling-standard-simplify.md`, ledger row T9: "comment-only values in the copied .env files (S3_ENDPOINT, POSTMAN_COLLECTION_UID) cleared". Probe in T21: `parseEnvironmentFile("PROBE_A=   # optional endpoint")` returned `"# optional endpoint"`. Bun 1.4.5 and dotenv 17.4.2 returned `""` for the same line.
