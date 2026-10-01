# Code Review Summary

Date: 2026-10-01. Scope: recipe backend feature against main; INLINE review using backend-code-review and full architecture/repository/Prisma/database references plus docs/conventions/sop-design-rules.md. Task16 explicitly approved and remediated; scoped security re-review PASS. Backend unit/integration evidence exists. No frontend review claimed.

Found 0 critical issues.

Found 2 suggestions for improvement:

## 🟡 Suggestions (Should Consider)

### 1. Retry overcounts internal BullMQ progress

FilePath: apps/api/src/modules/application/forecast/recipe/import/queue/recipe-import.worker.ts line41

#### Explanation

completedGroups starts at checkpoint count, but the loop visits every preview group and adds each chunk.length, including groups skipped by applyRecipeImportChunk because they were already checkpointed. On retries this reports99 prematurely. GET status derives progress independently from persisted checkpoints, so the public UI does not use this inflated counter. Final100 follows actual checkpoint completeness.

#### Suggested Fix

1. Compute newly completed groups per chunk or filter already completed groups before chunk iteration; keep final checkpoint completeness assertion.
2. Add retry progress regression with multiple chunks and one already committed chunk, asserting monotonic actual completed-group counts.

### 2. Required import/manual-edit barrier tests are missing

FilePath: apps/api/src/test/forecast/recipe/import/import.bulk.test.ts line159

#### Explanation

Existing test covers concurrent imports/retries. Bulk tests invalidate FG/RM before apply, and recipe service tests cover manual mutations vs soft deletion. They do not force import and manual upsert/delete to wait on the same FG lock in both ordering cases, as Task8 acceptance requires. Lock implementation is consistent (import/manual mutations all lock FG), but planned coverage is overstated. Deferred browser U15/U16 does not replace real-DB service concurrency evidence.

#### Suggested Fix

1. Add bounded lock-barrier integration scenarios for import vs manual upsert/delete; assert whichever operation acquires FG lock second sees the committed state and no checkpoint/item transaction is split.
2. Correct plan evidence to distinguish tested races and untested cases; do not claim those cases passed from general concurrency tests.

## ✅ What's Good

- R003: item/header/checkpoint changes are atomic; same-import advisory lock and unique checkpoint PK protect retries.
- Shared wire schemas remain canonical (R005/R009); typed Prisma raw rows and transactions, fixed sort identifiers, parameterized inputs.
- Every endpoint has explicit permission; audit logs for mutations (R002), route default exports(R006), thin controllers, CSV attachment exception to JSON response(R004).
- Batch lookups and bounded SQL insert/checkpoint batches avoid per-item ORM upserts. No master FK on checkpoints; item ID order preserves duplicates.
- Review remediation fixes owner isolation and outcome counters; new tests cover missing/foreign/locked/evicted sessions and new/empty/populated recipes.

## Verification and gate

- Fresh recipe/RM suite:84 pass/250 assertions. Initial2 worker failures were stale appended-counter expectations for newly created recipes; inspected fixtures had no recipe before import, changed only those assertions to created, rerun passed.
- Fresh HTTP regression after owner tests:4 pass/26 assertions.
- API gate:0 exit, conventions0 errors/0 warnings, arch21 pass, typecheck success.
- Migration:14 pass/2 fail/2 errors from existing Purchase URL guards requiring a different DB. Recipe checkpoint migration passed; no DB or .env.test changes. Full migration exit0 is not achieved.
- UIT browser explicitly deferred by user. No claimed visual/crash-harness/Excel evidence.

Initial checkpoint: Task17 awaited approval at the time of this review. Both suggestions are now CLOSED by the remediation and re-review below; full-suite migration limitation remains recorded.

## Approved remediation / re-review — 2026-10-01

User approved continuation. Retry-progress RED: [66,99,99,100] vs expected [66,99,100]. Worker now filters checkpointed FG before chunking; same-import atomic apply still guards against replay. New test proves1500 ingredient rows remain1500. Four bounded FG lock-barrier cases use pg_stat_activity to prove both operations are blocked, then release in queued order: import/manual upsert/delete in both orders. Assert final quantities, checkpoint outcome, and replay unchanged. Bulk/worker19 pass65 assertions including50k boundary. Quality findings closed after code/test inspection. API gate repeated after changes; full migration limitation unchanged. Status: PASS for scoped code quality; migration and deferred browser remain explicit limitations.

## DeepSeek remediation quality re-review

Public/shared group no longer contains FG/RM IDs; bulk functions explicitly consume backend-only snapshot group types. Compression lives in feature cache helper and validates both encoded envelope and decoded snapshot. Cache prefix centralized, duplicate execute cache read removed; no Prisma/mock/env/migration change. Audit action resolved inside existing FG lock transaction; compatibility upsert wrapper retains existing return DTO. Completed status reads checkpoints and rejects incomplete completion with409; no returnvalue parsing dependency. Export count uses join existence instead of redundant EXISTS while retaining deleted/search filters and repeatable-read cap. Scoped regressions include retained raw cache compatibility, compressed storage reduction, no HTTP PKs, corrupt completion, incomplete completion and CREATE/UPDATE audit. No unresolved critical finding in this inspected batch; S3 capacity risk remains documented, as do Purchase/visual limits.
