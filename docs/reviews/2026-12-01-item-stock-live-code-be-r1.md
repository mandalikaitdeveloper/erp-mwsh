# CODE review r1 — item stock live, track be

Reviewed SHA: c59eb43ae (feature/live-stock-be) · Diff: 778ecec2c..c59eb43ae -- apps packages (35 files: the contract lock T4, the contract fix 14d04c945, and T7–T11) · Reviewer: codex:gpt-6-luna, effort high (Orca workers, 7 slices of 5 files, detached review worktree) · Builder: claude:sonnet (contract and be) · Round: 1
Review worktree `git status --short` before and after: clean.

Verdict (round): REVISE — 1 high, 4 medium open before dispositions.

| Slice | Dispatch | Files | Verdict |
|---|---|---|---|
| 1 | ctx_96e1edc51bf2 | migration.sql, schema.prisma, both migration tests, tab.schema.ts | APPROVED |
| 2 | ctx_50221eaec4d2 | stock.schema.ts (+test), tab.schema.test.ts, item-stock-ledger.ts (+test) | REVISE |
| 3 | ctx_59f5458ed59c | stock-read.shared.ts, stock.service.ts, stock-report.shared.ts, stock.summary.test.ts, stock.read-tx.test.ts | REVISE |
| 4 | ctx_5f6435357139 | stock.route.ts, stock.controller.ts, stock-write.shared.ts, stock.card.test.ts, stock.month-bound.test.ts | APPROVED |
| 5 | ctx_c5422142b323 | tab.service.ts, tab.test.ts, tab.routes.test.ts, stock.list.test.ts, stock.report.test.ts | REVISE |
| 6 | ctx_d9b6f1f68baa | stock.adjust(.routes,.race).test.ts, isolation.test.ts, stock.fixture.ts | REVISE |
| 7 | ctx_64aaa985b2c9 | item and Warehouse guard tests, item-retention.test.ts | APPROVED |

## Findings

- id: S3-F1
  severity: high
  rule: D09, S22, L389
  path: apps/api/src/modules/application/warehouse/item-stock/stock/stock.service.ts:347-349, 385-387
  evidence: Each report launches multiple chunk reads with Promise.all using the same interactive Prisma transaction client. Prisma interactive transactions use one connection; concurrent queries are queued, but these batches still issue an unbounded number of statements and collect every balance/movement row before rendering. At the 50,000 report cap, Daftar can issue up to 50 balance queries and Ringkasan up to 50 × 3 reads, under a 40-second statement timeout per statement; transaction can exceed the 45-second client timeout and fail valid maximum-size reports. This violates bounded query-cost S22 and transaction time budget, and timeout is not an aggregate bound.
  fix: Bound report execution by the existing report transaction budget, or make chunk batching sequential with an explicit report-size/statement budget and ensure the transaction timeout can accommodate that bound.
  disposition: accepted. Both reports compute their rows in a fixed number of set-based statements over the filtered item set (the page query as a CTE or a join, no id chunks and no Promise.all on the transaction client), in the one read-only RepeatableRead transaction. A test proves the statement count does not grow with the row count, and the fix owner records the measured time of a Ringkasan report and a Daftar report of 50,000 items (or the largest the test slot holds, with the scaling) in the fix report.

- id: S2-F1
  severity: medium
  rule: S11, T08
  path: apps/api/src/lib/item-stock-ledger.ts:220-231
  evidence: Scenario: two same idempotency keys/hash requests for different item IDs both call findReplays before either inserts; they acquire different item locks, then one createManyAndReturn loses the unique (scope,key) race and the catch at lines 374-377 rethrows raw P2002. The test (search phrase: "replay race on the idempotency key reaches the caller as the unique error") explicitly expects P2002, while S11/T08 require replay/conflict semantics under concurrency.
  fix: On idempotency unique conflict, reread the winning movement and return replay when hashes match; return IDEMPOTENCY_CONFLICT when they differ, with transaction handling that permits the reread.
  disposition: accepted in part. The ledger passes the idempotency P2002 to its caller by contract (parent flow.md → Ledger step 6: "the service maps it as in reject.service.ts resolveConcurrent"); the ledger stays. The defect is in the caller: the adjust catch (`stock.service.ts:476-480`) re-reads with the losing request hash and, when the winner has another hash, answers 409 STOCK_POSTING_CONFLICT instead of 409 IDEMPOTENCY_CONFLICT. Fix: re-read by (scope, key) only; the same hash replays, another hash answers IDEMPOTENCY_CONFLICT. Add a held-lock route race test for both cases.

- id: S2-F2
  severity: medium
  rule: D12-D14, T07
  path: apps/api/src/lib/item-stock-ledger.ts:265-286
  evidence: Two entries with the same balance key in one posting are applied sequentially; the database unique posting key rejects duplicate entries; this appears intentional per flow.md, but the schema does not proactively reject duplicate balance keys before processing, leaving callers to receive a raw unique error unless the catch specifically maps posting_group_id.
  fix: Validate unique balance keys at entry and return STOCK_POSTING_CONFLICT before writes; add a behavior test for duplicate keys.
  disposition: rejected with evidence. The catch maps exactly that unique key: `item-stock-ledger.ts:376` `if (isPrismaUniqueErrorOn(err, "posting_group_id")) throw postingConflict();`, and the transaction rolls back the balance writes. `item-stock-ledger.test.ts:637-643` proves the 409 STOCK_POSTING_CONFLICT. flow.md → Ledger states "A key appears at most once per posting".

- id: S5-F1
  severity: medium
  rule: L389
  path: apps/api/src/modules/application/warehouse/item-stock/tab/tab.service.ts:82
  evidence: readTab fetches the Warehouse at lines 82–85, then runs page and totals SQL separately at lines 91–111 outside a transaction. A posting between these reads can make page quantities and totals reflect different committed states.
  fix: Run the warehouse lookup and both SQL reads in one read-only RepeatableRead transaction, or use one statement for page and totals.
  disposition: accepted. The tab runs its reads in READ_TX, as Daftar list() does since I3.

- id: S6-F1
  severity: medium
  rule: S11, T08
  path: apps/api/src/test/warehouse/item-stock/stock.adjust.routes.test.ts:130
  evidence: Five identical requests run through Promise.all and the test checks one movement; without a held lock or synchronization, the test does not ensure the requests overlap on the idempotency insert.
  fix: Add a deterministic route-level race: hold a transaction while the key is not committed, start the parallel requests, wait for the lock waiter, then release the lock and assert one movement and a replay response.
  disposition: accepted (L381: one held-lock race test per write path). Combined with the S2-F1 test.

Correction after the fix (2026-12-01): the S2-F1 caller part was already correct. `findAdjustReplay` (`stock-write.shared.ts:44-49`) reads by (scope, key) and throws IDEMPOTENCY_CONFLICT for another hash, so the catch at `stock.service.ts:476-480` never reaches STOCK_POSTING_CONFLICT for a key race. The orchestrator misread the helper. The fix added the held-lock route races (a) and (b) only; removing the guard once made them fail. Lesson L393 is retired.

Candidate lessons: S3-F1 — a report that chunks ids with Promise.all on one transaction client has no aggregate time bound; check L-index before writing. S2-F1 — a concurrent replay path must re-read by key, not by the losing request hash.
