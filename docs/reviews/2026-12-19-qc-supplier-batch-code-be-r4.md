# CODE review be r4: QC supplier batch

- Stage: CODE track `be` (Full), round 4 (delta)
- Reviewed commit: `2b41269c4` (delta `7f713ef4c..2b41269c4`, one test file, saved as `/tmp/qc-supplier-batch/review-be-delta-2b41269c4.diff`)
- Reviewer: codex `gpt-6.3-astra`, effort high, Orca worker `ctx_95111a835d6a` in a detached review worktree (read only)
- Previous round: `docs/reviews/2026-12-19-qc-supplier-batch-code-be-r3.md`
- Verdict: **APPROVED**. No findings. The reply was in Indonesian; this is a faithful English record.

## Reviewer notes

- BE3-01 is fixed: lines 465-489 seed "B-2411" and "B-2413", the request expects "B-2413" and sends "B-2412", the probe trigger turns "B-2412" into "B-2411" after the service checks, and the case asserts 400 `QC_SUPPLIER_BATCH_DUPLICATE` at `lots[0].supplier_batch`. Lines 76-80 compare the batches, versions, history, and audit count before and after the refusal; line 489 checks both batches.
- BE3-02 is fixed: lines 14, 421-432, 441-452, and 470-482 use `ReturnType<typeof sql>` and the `sql` tag for every CREATE and DROP. The connection requires a `_test` database; `finally` drops the trigger before the function.
- Limitation stated by the reviewer: the mutation cleared the batch before the transaction, so the stale-version check of the service (line 114) answered first. The red log proves that the case catches that mutation, but that run did not reach the end-state comparison; the reviewer checked the rollback assertion by code and the green log.

## Track status

The `be` track loop is closed at `2b41269c4` (r1 REVISE, r2 REVISE, r3 REVISE, r4 APPROVED). BE1-04 (the `SUPPLIER_CATEGORY` lock for all QC commands) stays a cross-module follow-up; BE1-07 stays an accepted risk (r1 record).
