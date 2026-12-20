# CODE review be r1: QC supplier batch

- Stage: CODE track `be` (Full), round 1, with the contract commits `2650f7811` and `5b7df14eb` (phase A `a96cd723f`)
- Reviewed commit: `290b52900` (diff `3735c9499..290b52900`, saved as `/tmp/qc-supplier-batch/review-be-290b52900.diff`)
- Reviewer: codex `gpt-6.3-astra`, effort high, three Orca workers in detached review worktrees (read only; `git status` clean before and after)
  - slice 1 `ctx_b98b6ebd1a11`: schema, migration, shared contract, test reset (10 files)
  - slice 2 `ctx_d37fe1f39d4b`: batch command, lock helper, error mapper, route, controller, and their tests (8 files)
  - slice 3 `ctx_8beb06e2c774`: decision gates, detail read, and their tests and fixtures (12 files)
- Author: Claude Code (`claude-opus-5-5`; the contract commits by the ARC orchestrator session, the track by workers)
- Verdict: REVISE (all three slices). Slice 1 replied in Indonesian; the findings below are a faithful English record.

## Findings and dispositions

### BE1-01 (medium) [S1-F1] A NUL character in `lot_slug` can reach PostgreSQL and answer 500

- Path: `packages/shared/src/qc/incoming/incoming.schema.ts:305`; `StockSlugSchema` only trims and bounds the length (`stock-condition.schema.ts:63`).
- Disposition: **accepted**, contract fix by ARC: `lot_slug: refuseNulCharacter(StockSlugSchema)` with a shared RED case (the issue at `lots.0.lot_slug`). BE adds the PATCH case: 422 at `lots.0.lot_slug`, no lot, history, or audit change.

### BE1-02 (low) [S1-F2] `QCLotBatchChange` key and index have no `map`

- Path: `apps/api/prisma/schema.prisma:3474,3485` (`backend-database/references/schema-design.md:61`).
- Disposition: **accepted**, contract fix by ARC: `map: "qc_lot_batch_changes_slug_key"` and `map: "qc_lot_batch_changes_lot_id_changed_at_idx"`, the names the migration already created. `migrate diff` shows no new statement.

### BE1-03 (low) [S1-F3] A non-null assertion in the reset test

- Path: `apps/api/src/test/qc/reset-database.test.ts:52` (`seeded.lot_ids[0]!`, G07).
- Disposition: **accepted** (cheap): check the id and fail with a message that names the fixture.

### BE1-04 (high) [S2-F1] A supplier category change during the PATCH is not serialized

- Path: `incoming.supplier-batch.service.ts:79-88`. The supplier writer takes `SUPPLIER_CATEGORY` exclusively (`supplier.service.ts:149-165`); the PATCH checks the category under the Incoming lock only.
- Disposition: **rejected for this change, recorded as a follow-up**. No QC command takes `SUPPLIER_CATEGORY`: `grep -rn 'SUPPLIER_CATEGORY\|takeSharedDomainLock' apps/api/src/modules/application/qc` finds nothing, so the receive, count, decision, final decision, and Penyerahan commands have the same window. The fix is cross-module (a plan trigger, `AGENTS.md` → Fast path) and belongs in one change for every QC command. The window needs an administrator to change the category of the supplier during the request; the request then answers with the stored category it read.

### BE1-05 (medium) [S2-F2] The service tests replace Prisma and internal QC helpers

- Path: `apps/api/src/test/qc/incoming/incoming.supplier-batch.test.ts:83-107,385-448` (`interceptTransaction`, stubs of `createMany`, `$executeRaw`, `findQcReplay`, `lockLots`, and a lookup-count assertion). T04 keeps spies for external IO.
- Disposition: **accepted**: force the audit-key collision with a second real connection that holds an uncommitted matching audit row, then commit and check the replay; test the synthetic driver shapes on the pure mapper (`prisma-errors.test.ts`) only; remove the Prisma proxy, the internal spies, and the lookup-count assertion. Keep the real parallel tests.

### BE1-06 (medium) [S2-F3] The unique-violation matcher depends on English message text

- Path: `apps/api/src/lib/prisma-errors.ts:92-96` (`message.includes('unique constraint "<name>"')`).
- Disposition: **accepted**: keep the Prisma code and SQLSTATE checks; match the quoted index identifier `"<name>"` without the English words; add a non-English message case for each driver shape and keep the negative cases.

### BE1-07 (low) [S2-F4] The raw I12 fallback marks every changed line as duplicate

- Path: `incoming.supplier-batch.service.ts:110-112`.
- Disposition: **accepted risk**. The fallback runs only when a concurrent writer passes the service check (the lot locks make that a race of two requests on other items' locks); the whole request still rolls back with 400 at the lines. A precise index after rollback is not cheap.

### BE1-08 (low) [S2-F5] The activity log counts the request lines, not the changed lots

- Path: `incoming.controller.ts:104`.
- Disposition: **accepted** (cheap): log the changed count from the service; assert the text on a mixed request and no log on replay.

### BE1-09 (low) [S2-F6] The N+1 test keeps 200 stored siblings in both runs

- Path: `incoming.supplier-batch.test.ts:450-460`.
- Disposition: **accepted** (cheap): also compare 1 stored lot with 200 stored lots, one requested change each.

### BE1-10 (low) [S2-F7] JSDoc without the refusals; a long function; a fifth positional argument

- Path: `incoming.supplier-batch.service.ts:59-60,76-131`; `internal/incoming-lock.shared.ts:127-130` (G11, G14).
- Disposition: **accepted in part**: document the refusal conditions and the reason the transaction body stays together; document why `isReplayRace` is a defaulted fifth argument (every other caller stays unchanged, N6).

### BE1-11 (medium) [S3-F1] The detail read can return a batch with a history that never existed together

- Path: `internal/incoming-read.shared.ts:315`; `incoming.service.ts:193-197` reads the rows and projects them on the global client.
- Disposition: **accepted**: run the GET detail load, the category check, and the projection in one read-only `RepeatableRead` transaction; keep the bounded history SQL. Add a deterministic GET/PATCH case that accepts only a complete before or after state.

### BE1-12 (medium) [S3-F2] The decision races compare versions with the winner's reread

- Path: `incoming.final-decision.test.ts:316,335`; `incoming.decision-hold.test.ts:408,428`.
- Disposition: **accepted**: assert deltas from before the race (Incoming +1; lot +1 for the rejection, +2 for the final decision with the handover reservation) and the RM stock (HOLD 0, REJECT 1000, GOOD 0) for both rejection orders. Keep the history and audit assertions.

### BE1-13 (low) [S3-F3] The rejection races send a body the shared schema refuses

- Path: `incoming.decision-hold.test.ts:394,415` (`requestOf` adds `total_reject_qty = 0`).
- Disposition: **accepted** (cheap): reuse the AC59 body without totals or defects, also at line 387.

### BE1-14 (low) [S3-F4] The history time check only compares with the clock

- Path: `incoming.supplier-batch-read.test.ts:42-54`.
- Disposition: **accepted** (cheap): match each `changed_at` with the stored row by slug.

### BE1-15 (low) [S3-F5] `assertLotBatch` throws the base `AppError`

- Path: `internal/incoming-decision-rules.shared.ts:70` (E01).
- Disposition: **accepted** (cheap): `new ValidationError(message, undefined, 422, "QC_SUPPLIER_BATCH_REQUIRED")`; check the code and the message on both decision routes.

## Accepted risks

- BE1-07: the race-only fallback marks every changed line.

## Follow-ups outside this change

- BE1-04: every QC command should take `takeSharedDomainLock(tx, SUPPLIER_CATEGORY)` before its Incoming lock, so a supplier category change waits for it. One cross-module change with its own plan.

## Candidate lessons

- A validation helper that guards one field family (NUL in text) must also guard identifiers that reach SQL (BE1-01).
