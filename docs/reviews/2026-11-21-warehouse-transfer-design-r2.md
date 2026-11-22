# DESIGN review r2 — warehouse-transfer

- Reviewed commit: `8f01ce3be` (delta `6f468f66e..8f01ce3be`, branch `feature/warehouse-transfer`)
- Author: `claude:claude-fable-5-2`
- Reviewer: `agy:gemini-4-neon-high` (AGY 1.5.12, `--mode plan --sandbox`), effort high (roster of this run).
- Round: 2 of 5. Verdict: REVISE. Findings: 1 high, 3 medium, 1 low. All accepted.
- Fix commit: the commit that adds this file.
- Not in this round: commit `2367fdb05` (user decision 2026-11-21: the `inventory` module does not
  change). It reverses r1 F3a, the defense-in-depth part of r1 F4, and r1 F10a. Round 3 covers it.
- Lessons: none new. F1 is covered by L061 (fit every writer of a table into one lock order);
  F2–F5 are consistency slips of the r1 fix batch.

## Reply with dispositions

Verdict: REVISE
Summary: [Certain] Round 1 findings F1, F2, F4, F5, F7, and F10 are resolved (counters and idempotency storage are sound across all 17 write endpoints), but the round 2 delta introduces one high-severity concurrency defect in the BR27 month-carry job and leaves three medium-severity defects across route/AB4 permissions, BR6 reject-resubmit actor separation, and the `status_group` vs `status` query parameter.

Findings:
- id: F1
  severity: high
  rule: D14, D09, J03
  path: /tmp/warehouse-transfer/design-r2/flow.md:132; /tmp/warehouse-transfer/design-r2/data.md:146-147
  evidence: `flow.md:132` specifies the BR27 month-carry job as `"insert the row of the current month with qty and qty_before equal to that balance, in one batched statement with ON CONFLICT DO NOTHING (D09, J03)"` guarded only by a Redis `SET NX` lock, without locking the `raw_materials` / `finish_goods` parent rows `FOR UPDATE`. In `apps/api/src/lib/stock-ledger.ts:53-65,160-163,217-228`, `postStockEntries` locks parent rows `FOR UPDATE` before reading balances and intentionally executes a plain `INSERT` without `ON CONFLICT` (`stock-ledger.ts:217`: `"a row created outside the parent lock fails the unique key and rolls back the posting"`; compare `rm/stock/import/bulk/bulk.upsert.ts:110` and `fg/stock/import/bulk/bulk.upsert.ts:118`). Scenario 1 (same-month race): on 1 December, Tx1 (`postStockEntries` for a receipt of 30) locks `raw_materials` row X `FOR UPDATE`, sees `2026-11 = 35` and no `2026-12` row, and prepares `INSERT (X, IN_TRANSIT, GOOD, 2026-12, qty=5)`. Concurrently, Tx2 (month carry, no parent lock) commits `(X, IN_TRANSIT, GOOD, 2026-12, qty=35)` via `ON CONFLICT DO NOTHING`. Tx1's `writeBalances` hits `23505` and aborts the valid receipt with `409 STOCK_POSTING_CONFLICT`. Scenario 2 (previous-month race): Tx1 (in-flight `2026-11` posting closing a transfer) locks `raw_materials` X `FOR UPDATE` and updates `2026-11` from `35` to `0` (seeing no `2026-12` row to propagate). Concurrently, Tx2's plain `SELECT` under `READ COMMITTED` reads committed `2026-11 = 35` (unblocked by `FOR UPDATE`) and commits `2026-12 = 35`. Tx1 commits `2026-11 = 0`, leaving permanent phantom `2026-12 = 35` stock in transit that carries forward every month. Additionally, `flow.md:132` says `"one batched statement"` (singular) while RM (`rm_stocks`, `Decimal`) and FG (`fg_stocks`, `Int`) are two separate tables (`schema.prisma:1249-1291`), and does not explicitly require `period_month < current_month` with `DISTINCT ON ... ORDER BY period_month DESC` applied before `qty > 0` so an item that returned to `0` cannot be resurrected from an older positive month.
  fix: Update `flow.md:132` and `data.md:146-147` to run the carry separately for `rm_stocks` and `fg_stocks` in bounded chunks (e.g. 500 items per transaction, D03/C05), locking candidate `raw_materials`/`finish_goods` parent rows `FOR UPDATE` in sorted `id` order inside the transaction (`stock-ledger.ts:53-65` level 3) before selecting the latest row with `period_month < current_month` (`DISTINCT ON (entity_id, stock_condition) ORDER BY period_month DESC`, then filtering `qty > 0` and no existing `current_month` row) and inserting via one batched `INSERT ... ON CONFLICT DO NOTHING` per chunk.

  disposition: accepted — fixed. Checked `apps/api/src/lib/stock-ledger.ts:53-65`, `:216-228` (plain insert under the parent lock). `flow.md` → Jobs: two passes, chunks of 500, the item parent rows locked `FOR UPDATE` before the read, the latest row before the current month, `qty` above 0, `ON CONFLICT DO NOTHING`. `data.md` → Data rules names the lock.

- id: F2
  severity: medium
  rule: S01, T11, module-documentation
  path: /tmp/warehouse-transfer/design-r2/api.md:12-13,22; /tmp/warehouse-transfer/design-r2/ui.md:23,28,30,42-45,131-132,146; /tmp/warehouse-transfer/design-r2/README.md:257
  evidence: To fix r1 F8, `api.md:12-13,22` opened `GET /:slug` to `"any transfer key"` (`requireAnyPerm` across all eight `warehouse:transfer:*` keys) so action-key screens can read what they show, and `ui.md:42` annotated `/new` and `/edit`. Two inconsistencies remain: (1) `ui.md:43` still restricts `/warehouse/transfer/$slug` to `warehouse:transfer:read` (and `ui.md:131-132,146` restrict Header, Barang table, and Riwayat to `warehouse:transfer:read`). Scenario: a user holding `warehouse:transfer:write` (without `:read`) opens `/warehouse/transfer/new` (`ui.md:42`, allowed), saves a draft -> navigates to `/warehouse/transfer/$slug` (`ui.md:23`; same for `prepare` at `:28` and `receive` at `:30`) -> receives 403 on the detail route, and action holders (`approve-send`, `send`, `approve-receive`, `approve-loss`) without `:read` cannot reach their action buttons on `/warehouse/transfer/$slug` (`ui.md:133-145`). (2) `README.md:257` (`AB4`, required as a test by T11) still asserts `"An actor without warehouse:transfer:read requests a transfer id | 403; the id is not in any list"`; under `api.md:22`, an actor without `warehouse:transfer:read` who holds another `warehouse:transfer:*` key receives 200 on `GET /:slug`, contradicting `AB4`.
  fix: Update `ui.md:43` and `ui.md:131-132,146` so `/warehouse/transfer/$slug` and its detail read elements accept `any transfer key` (matching `api.md:22`), while keeping list and print routes on `warehouse:transfer:read`. Update `README.md:257` (`AB4`) to specify that an actor with no `warehouse:transfer:*` key gets 403 on `GET /:slug`, and an actor without `warehouse:transfer:read` gets 403 on `GET /`.

  disposition: accepted — fixed. `ui.md`: the detail route and its read elements accept any transfer key. README AB4 rewritten: no key → 403 on the detail; no read key → 403 on the list.

- id: F3
  severity: medium
  rule: S14
  path: /tmp/warehouse-transfer/design-r2/README.md:176,386-389; /tmp/warehouse-transfer/design-r2/flow.md:26-27,33-34
  evidence: The user decision in `README.md:386-389` bars `"every maker, editor, and submitter of the draft"` from its decision, but `README.md:176` (`BR6`) and `flow.md:26-27,34` limit `"Cycle actors"` to `"the create, edit, and submit events since the last return to DRAFT"` and reset the cycle on `PENDING_SEND_APPROVAL -> DRAFT`. Scenario: U1 (holding `write` and `approve-send`) creates draft T1 with qty 1000 and submits (`CREATE` U1, `SUBMIT` U1). U2 rejects T1 (`REJECT` U2 -> `DRAFT`, starting a new cycle). U3 re-submits T1 without editing qty 1000 (`SUBMIT` U3). The events since the last return to `DRAFT` contain only `{U3}`, so U1 (the maker who authored qty 1000) is no longer a cycle actor and can approve their own draft. The same bypass allows a cycle-1 editor U2 (who raised qty to 1000) to approve their own line edit after a reject and a notes-only resubmit by U1. Note that keeping all `CREATE`/`EDIT` actors barred does not block an approver who only rejected in cycle 1 (their event is `REJECT`), so the two-user reject -> fix -> approve workflow stays intact.
  fix: Update `BR6` (`README.md:176`) and `flow.md:26-27,34` to bar every actor who created or edited the draft at any point on the transfer, plus the submitter of the current submission (do not drop `CREATE`/`EDIT` actors when a draft returns to `DRAFT`).

  disposition: accepted — fixed. The user decision of 2026-11-21 bars every maker, editor, and submitter; the cycle limit was the author's narrowing. BR6 and `flow.md` ("Draft actors") bar every create or edit actor at any time and the latest submitter. No new user decision.

- id: F4
  severity: medium
  rule: FD04, module-documentation
  path: /tmp/warehouse-transfer/design-r2/api.md:52,59; /tmp/warehouse-transfer/design-r2/ui.md:73-76,89,245
  evidence: `api.md:52,59` renamed the list query parameter from `status` to `status_group` (`draft`, `pending_approval`, `preparing`, `in_transit`, `completed`, `cancelled`), and `ui.md:75-76` defers wire values to `api.md` -> List query. However, `ui.md:89` still sends `GET /api/app/warehouse/transfer?status&search&entity_type&source_warehouse&destination_warehouse` and `ui.md:245` (`List state in the URL (FD04)`) still names the URL parameter `status`, conflicting with `api.md:52` and the shared `@erp/shared` query schema used by `validateSearch`.
  fix: Rename `status` to `status_group` in `ui.md:89` and `ui.md:245`.

  disposition: accepted — fixed. `ui.md` uses `status_group` in the list endpoint and in List state in the URL.

- id: F5
  severity: low
  rule: module-documentation
  path: /tmp/warehouse-transfer/design-r2/README.md:242-246; /tmp/warehouse-transfer/design-r2/api.md:33,36,69; /tmp/warehouse-transfer/design-r2/flow.md:65,68; /tmp/warehouse-transfer/design-r2/ui.md:142,179,196
  evidence: Three minor residual doc inconsistencies from the r2 edits: (1) `README.md:242` has a blank line between `AC36` and `AC37`, splitting `AC37–AC40` out of the Acceptance criteria Markdown table; (2) `flow.md:65` (approve receipt) and `flow.md:68` (confirm return) added Warehouse validity checks (`400 STOCK_TRANSFER_INVALID` in `api.md:69`), but `api.md:33` and `api.md:36` list `401, 403, 404, 409` without `400`; (3) `ui.md:142,179,196` still display `open difference` ("selisih terbuka") on the Receive page and Selisih dialog even though `BR12`/`AC36`/`api.md:35` now cap inputs at `free difference`, which can mislead users when waiting outcomes exist.
  fix: Remove the blank line at `README.md:242`; add `400` to `Errors` in `api.md:33,36`; show `free difference` (alongside or instead of `open difference`) on `ui.md:142,179,196`.

  disposition: accepted — fixed (low). The blank line is removed; `api.md` adds 400 to the receipt approval and the return confirmation; `ui.md` shows the free difference on the receive page and the Selisih dialog.

Coverage: Read `/tmp/warehouse-transfer/design-r2/review-r1.md` (lines 1–115), `/tmp/warehouse-transfer/design-r2/delta.diff` (lines 1–622), and full context files `/tmp/warehouse-transfer/design-r2/{flow,data,api,adr-0009,ui,README}.md`. Verified every r1 finding F1–F10 disposition, all counter transitions (`flow.md:58-72`, `data.md:122-128`), all 17 write endpoints for S11 idempotency (`api.md:21,24-39`, `data.md:65,67`, `flow.md:94-101`), BR1–BR27 to AC1–AC40 mapping and screen links, and the BR27 month-carry job against source files: `apps/api/src/lib/stock-ledger.ts`, `apps/api/src/modules/application/qc/internal/qc.shared.ts`, `apps/api/src/modules/application/purchase/internal/purchase-approval-policy.shared.ts`, `apps/api/src/modules/application/purchase/po/settings/settings.service.ts`, `apps/api/src/modules/application/inventory/{rm,fg}/stock/stock.service.ts`, `apps/api/src/modules/application/inventory/{rm,fg}/stock/import/bulk/bulk.upsert.ts`, `apps/api/src/modules/application/forecast/internal/forecast.stock.shared.ts`, `apps/api/src/modules/auth/cleanup/cleanup.{queue,worker}.ts`, `apps/api/src/{worker,config/queue}.ts`, `apps/api/prisma/{schema.prisma,migrations/20261019090000_qc_incoming/migration.sql}`, `apps/web/src/features/warehouse/components/detail.tsx`, `docs/modules/inventory/rm-stock/README.md`, and `.agents/skills/backend-dev-flow/references/{rules.md,rules/data.md,rules/jobs.md}`.
Limitations: Per the NO-SHELL RULE and round 2 delta-only scope, no commands or repo-wide greps were run and untouched sections outside the delta were not re-audited exhaustively.

