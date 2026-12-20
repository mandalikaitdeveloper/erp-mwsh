# CODE review be r2: QC supplier batch

- Stage: CODE track `be` (Full), round 2 (delta)
- Reviewed commit: `2e48bb01f` (delta `290b52900..2e48bb01f`, `apps/api` and `packages` only, saved as `/tmp/qc-supplier-batch/review-be-delta-2e48bb01f.diff`)
- Reviewer: codex `gpt-6.3-astra`, effort high, Orca worker `ctx_844d5aefe66f` in a detached review worktree (read only)
- Previous round: `docs/reviews/2026-12-19-qc-supplier-batch-code-be-r1.md`
- Verdict: REVISE. The reviewer confirmed BE1-01–03, 06, 08–15 as fixed; BE1-04 stays a follow-up and BE1-07 an accepted risk. The reply was written in Indonesian; the findings below are a faithful English record.

## Findings and dispositions

### BE2-01 (medium) The BE1-05 rewrite lost two service behaviors of T9

- Path: `apps/api/src/test/qc/incoming/incoming.supplier-batch.test.ts:360-417`; `apps/api/src/test/lib/prisma-errors.test.ts:112-138` checks only the boolean.
- Evidence: without the `isAuditKeyRace` argument (`incoming.supplier-batch.service.ts:88`) a history-slug P2002 becomes 409 `STOCK_POSTING_CONFLICT` through `internal/incoming-lock.shared.ts:131-142`; without the mapping at line 130 an I12 violation from the raw SQL no longer answers 400. No test catches either regression.
- Fix: keep the mapper and the real-connection tests. Add a fixture trigger on the test database, as `sampling-standard.reset.test.ts:27-43` does, and drop it in `finally`: force a history slug that already exists at INSERT, and force the batch UPDATE to the batch of a sibling lot to raise I12. Assert the P2002 propagation, the 400 `QC_SUPPLIER_BATCH_DUPLICATE` with its field path, and the rollback in both cases.
- Disposition: **accepted**. The fixture trigger is a test fixture with its own cleanup, the pattern of `sampling-standard.reset.test.ts`; it changes no constraint of the schema (L214).

### BE2-02 (low) Non-null assertions in new tests

- Path: `incoming.supplier-batch-read.test.ts:178-180,190`; `incoming.decision-hold.test.ts:366`; `incoming.final-decision.test.ts:482` (G07).
- Fix: check the id and the lot row first, as `reset-database.test.ts:49-50` does.
- Disposition: **accepted** (cheap).
