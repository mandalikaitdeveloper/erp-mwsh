# Security review: item stock live balance, BE track (T11)

Skill: backend-security-review
Scope: apps/api (warehouse/item-stock stock and tab, lib/item-stock-ledger.ts, migration 20261201110538_item_stock_live; diff `81744a049..bb32adb02`)
Findings: F1 low (month 0000-01 reaches SQL and answers 500, S06, H03); F2 low (hand-thrown 500 STOCK_SUMMARY_INCONSISTENT, E04); F3 low (the as-of and card statements scan the whole key history, no statement_timeout, S22, D09); I1 to I5 info, no action required. No high or medium finding.
Remediation: applied in the continuation launch, commit `6f1adf5bb` (F1 contract part in `14d04c945`). F1: contract lower bound `2000-01` plus route tests. F2: plain `Error`. F3: `SET LOCAL statement_timeout` in the four read transactions. I3: Daftar list in one snapshot. I1 rejected. See "Remediation".
Re-review: item-stock `test:serial` of the track (335 pass, 0 fail, 20 files), `apps/api gate` (0 error, arch 80 pass, `tsc --noEmit` clean), `packages/shared test` (2500 pass), `check:parity` (0 error), and `apps/api build` all exit 0 on `6f1adf5bb`. `bun run check:security` runs at O7 on the commit that holds this file. See "Commands and exit codes".

Reviewer: BE position (team mode), session of 2026-12-01. HEAD `bb32adb02`. Code was read only; no source file changed.

## Findings

Section result: 0 high, 0 medium, 3 low, 5 info. Confidence labels follow `AGENTS.md`.

| ID | Severity | Rule | Path:line | Scenario | Proposed fix |
|---|---|---|---|---|---|
| F1 | Low | S06, H03, E04 | `packages/shared/src/lib/period-month.ts:13-15`, `packages/shared/src/warehouse/item-stock/stock/stock.schema.ts:65-79`, `stock-read.shared.ts:165-166`, `stock.service.ts:152-161` | **[Certain]** `period_month=0000-01&period_month_to=0000-02` passes the schema: the regex takes year 0000, the range is 2 months, and no month is in the future. `monthStart` then casts `0000-01-01 00:00:00` to `timestamp`. Postgres answers `22008 date/time field value out of range`. Prisma raises P2010 and the `errorHandler` answers 500 `INTERNAL_SERVER_ERROR` with a generic text. I reproduced the P2010 on the test database with `readItemStockAsOf(prisma, [<id>], "0000-01")`. It hits the Ringkasan (page with at least one item), the Kartu Stok (item with a balance row), and the Ringkasan reports. No data leaks and no state changes (read-only transaction). The effect is a 500 and an "Unhandled Exception" log line that any holder of a read key can trigger at will. | **Contract (ARC, `packages/shared`):** add a lower bound to `checkMonthRange` and to the optional months of the Ringkasan report query, for example not before `2000-01`. **BE service guard (defense in depth):** in `summaryRangeOf` and in `card()`, throw `ValidationError` for a month before the same bound. **Tests:** summary, card, and Ringkasan report answer 422 for `0000-01` to `0000-02`, and no statement runs. BE does not write `packages/` (plan → Ownership), so ARC owns the contract part. |
| F2 | Low | E04, E05 | `stock.service.ts:186-192` | **[Certain]** A ledger defect on one item (opening + in − out ≠ closing) is thrown as `new AppError(..., 500, "STOCK_SUMMARY_INCONSISTENT")`. E04 says "Never throw a 500 by hand". The message is generic ("hubungi admin") and the quantities go to the log as metadata, so nothing leaks (S02, S26). Effect: one bad item turns every Ringkasan page and report that holds it into a 500. That is the intended fail-closed behavior. | Throw a plain `Error` after the `logger.error` call. E05 allows it for an invariant break that means a bug. The `errorHandler` then logs once and answers `INTERNAL_SERVER_ERROR`. Update `stock.summary.test.ts:290-301` to expect that answer. Keep the `logger.error` metadata (item id and four quantities). |
| F3 | Low | S22, D09, D10 | `stock-read.shared.ts:185-198` (as-of), `stock-read.shared.ts:280-288` (card summary), `stock.service.ts:142-146` (`READ_TX`), `stock.service.ts:354-379` (Ringkasan report) | **[Likely]** The as-of statement sums all movements of each page key before the month start. The card summary sums all movements of the key before the range end. The cost grows with the ledger history, not with the range. Caps that hold today: `take` at most 100, range at most 12 months, list window 10,000, report cap 50,000 rows, 60 reads per minute per account, 30 reports per minute per account and IP, transaction timeout 45 s. `EXPLAIN` in `stock.summary.test.ts:399` shows an index scan on `(item_id, warehouse_id, stock_condition, created_at, id)` for 3 keys with 2,000 movements each. The database has no `statement_timeout` (S22, "Gaps today"). Prisma cancels the transaction at 45 s, but the Postgres statement may keep running. The pool has the default size (`config/prisma.ts:6`). With a large ledger, a few parallel Ringkasan reports could hold the pool. I did not run the benchmark of flow.md → Reads (ADR 0014); it is still open. | Run `SET LOCAL statement_timeout = '30s'` after `SET TRANSACTION READ ONLY` in `summary`, `card`, and a longer value below `REPORT_TX_TIMEOUT_MS` in the two report transactions. Run the benchmark before the finish (flow.md:80). The later fix is the monthly closing table of ADR 0023 → Snapshot, used as a cache only. Raise the severity to medium if the benchmark shows a Ringkasan report over 10 s. |
| I1 | Info | S15, S22 | `stock.route.ts:60`, `stock.route.ts:64` | `GET /{fg,rm}/locations` has `requirePerm` but no `limitReads`. It is not in this diff. It reads at most 501 Warehouse rows and answers 400 above 500, so the cost is small. | Optional: add a separate rate limit for the lookup, not the shared read budget, so the screens do not exhaust the 60 reads per minute. |
| I2 | Info | H04, S03 | `stock-read.shared.ts:313`, `stock.service.ts:283` | The Kartu Stok rows return `actor`, the staff email, to every holder of the read key of the type. The design states it (`api.md:57`, same as the opname list `created_by`). | None. Keep it in the QA white-box row as a decided disclosure. |
| I3 | Info | L389, D09 | `stock.service.ts:113-138`, `flow.md:52-54` | `flow.md` says the Daftar list and count "already run in one transaction". `list()` runs the page and the count with `Promise.all` on the module client, then the balances in a third statement, with no transaction. This was already so before this diff. A posting between the statements can show a page that differs from the count. It is a display difference only. | ARC corrects the sentence in `flow.md`, or BE wraps `list()` in `READ_TX`. |
| I4 | Info | S12, D07, L108 | `stock.service.ts:101-106`, `stock.service.ts:272` | The response DTO converts Decimal sums with `toNumber()`. Doubles keep two decimals exact up to about 9e13. `QTY_LIMIT` is 9,999,999,999,999,999.99 and one adjust is at most 1e9, so a display above 9e13 needs about 90,000 adjusts at the maximum. The stored value stays exact. | Accept. Revisit if a flow can post larger quantities. |
| I5 | Info | S11 | `stock-write.shared.ts:26-34` | The request hash lost the month. A retry that crosses the deploy, with a key stored under the old hash, answers 409 `IDEMPOTENCY_CONFLICT`. It never posts twice, so it fails safe. | None. Mention it in the rollout note. |

## Remediation

Section result: F1, F2, F3, and I3 fixed in commit `6f1adf5bb`. I1 rejected. I2, I4, I5 kept with no action. Test-first: the RED run came before the code change (L107).

1. **F1 (fixed).** The contract refuses a month before `2000-01` at `validate()` (`ITEM_STOCK_MIN_PERIOD_MONTH`, message "Bulan tidak boleh sebelum 2000-01"), and a missing range side defaults to the current month. ARC landed it in `14d04c945`, merged into this branch before this launch. BE added no service guard: `validate()` answers first. BE added `stock.month-bound.test.ts` (5 tests): the Ringkasan for `0000-01` to `0000-02` and for `0000-01` alone, the Kartu Stok of an unknown item (422, not 404), and the Ringkasan CSV and print (422 and no activity row) answer 422, and `2000-01` itself passes. RED: these tests passed on their first run, because the contract fix was already in the branch. They guard the contract rule against a later change. **[Likely]** They fail when the bound is removed: without it Postgres answers 22008 and the Ringkasan answers 500, the Kartu Stok of an unknown item answers 404. BE did not remove the bound to prove it, because `packages/` is outside the BE write set.
2. **F2 (fixed).** `stock.service.ts` now throws `new Error(...)` after the `logger.error` call, with the same metadata (item id and four quantities). The message holds no quantity. `AppError` stays imported for the adjust path. The test in `stock.summary.test.ts` now expects a plain `Error` (not an `AppError`, no `statusCode`) and runs the `errorHandler` on it: 500 `INTERNAL_SERVER_ERROR`, no quantity in the body. RED: `not.toBeInstanceOf(AppError)` failed, the error was still the `AppError`.
3. **F3 (fixed).** `beginItemStockRead(tx, limit)` in `stock-read.shared.ts` runs `SET TRANSACTION READ ONLY`, then `SET LOCAL statement_timeout = '30s'` (Ringkasan and Kartu Stok) or `'40s'` (the Daftar report and the Ringkasan report, below `REPORT_TX_TIMEOUT_MS` = 45 s). Each value is a fixed literal in a tagged template. `reportDaftar` and `reportRingkasan` gained an optional `db` parameter (default `prisma`, A05) so a test can read the setting; the controller passes none. `stock.read-tx.test.ts` runs `SHOW statement_timeout` inside each transaction and expects `30s`, `30s`, `40s`, `40s`. RED: the setting was `0`. The Kartu Stok statement count in `stock.card.test.ts` moves from 5 to 6 (the new `SET LOCAL`); it still does not depend on the row count. The benchmark of flow.md → Reads is not run in this launch and stays open for the finish. The user decides whether the closing table (ADR 0023) comes before the release.
4. **I3 (fixed).** `list()` runs the page, the count, and the balances in `READ_TX` (RepeatableRead), with 3 statements as before and no `SET` statement. The `db` parameter is an `ItemStockSnapshotClient` now; `stock.list.test.ts` counts through a transaction client. `stock.read-tx.test.ts` posts an IN after the page and the count, and the balances of the same read do not show it. RED: `list()` called `$queryRaw` on the client, which has none (TypeError).
5. **I1 (rejected).** The locations lookup is outside this diff and bounded at 500 rows.
6. **I2, I4, I5.** Kept as written. No action.

## Review record

Routes reviewed: 19. Changed or new: `GET /{fg,rm}/:itemId/card` (new), `GET /{fg,rm}` (live balance), `GET /{fg,rm}/summary` (movement report), `POST /{fg,rm}/adjust` (no month), `POST /{fg,rm}/summary/report/{csv,print}` (movement columns), `GET /:slug/item-stock` (tab, live). Unchanged siblings read for gaps: `GET /{fg,rm}/locations`, `POST /{fg,rm}/report/{csv,print}`.

Business rules without a test (step 0): none. AB1 `stock.adjust.race.test.ts`; AB2 `stock.adjust.routes.test.ts:130`; AB3 `stock.adjust.routes.test.ts:88,99`; AB4 `stock.card.test.ts:241,251` and `tab.routes.test.ts:66`; AB5 `stock.card.test.ts:290,299` and `stock.summary.test.ts:196,210`. The `0000-01` case of F1 had no test at review time; `stock.month-bound.test.ts` covers it now.

### Coverage (owasp.md)
- Idempotency: not found. The adjust stores scope (`ITEM_STOCK_ADJUST:<actor id>`), key, and `request_hash` on the movement in the posting transaction. The unique key `(idempotency_scope, idempotency_key)` backs it (`schema.prisma:3983`). The hash has no month and holds the item type. Replay returns 200 with no second activity log. Another payload is 409. A concurrent identical request resolves to the winner (replay check under the locks, P2002 fallback). I5 is the only side effect.
- Race conditions: not found. Lock order: Warehouse `FOR SHARE`, item `FOR UPDATE`, balance rows `FOR UPDATE` in key order. The unique key on `(item_id, warehouse_id, stock_condition)` and the CHECK `qty >= 0` back the service. `created_at` is `clock_timestamp()` taken after the lock, so history order follows the lock. Race tests exist (`stock.adjust.race.test.ts`, `item-stock-ledger.test.ts`, held-lock test AC25).
- N+1: not found. Hand review of every statement: Daftar 3 statements; Ringkasan 1 mark + page + count + 3 readers; Kartu Stok 1 mark + item + locations + summary + page; reports run chunks of 1,000 ids. Statement-count tests exist (`stock.card.test.ts:373`, `stock.summary.test.ts:407`). No `await` in a loop over rows.
- A01 / API1 / API5 / API7: not found. All 19 routes have `requirePerm` first. The card uses the read key of the type, so an RM key on an FG route is 403. An FG item on the RM route, and the reverse, answers 404 `STOCK_ITEM_NOT_FOUND` (`readItemStockCardItem` filters on type and `deleted_at`). A Warehouse slug without a balance row of the item answers 404. BR18 holds: no Warehouse scope on `/{T}` routes (decided); the tab keeps `scopedSlugWhere` and `NOT_SYSTEM_WAREHOUSE`. S09 tenant isolation: n/a. SSRF: n/a, no outbound call.
- A02 / API8: not found. `adjustBodyLimit` 16 KB and `reportBodyLimit` stay before `validate`. Reads answer `Cache-Control: no-store` (list, summary, card, locations). CORS, `secureHeaders`, and the 60 s `timeout` are unchanged.
- A03 supply chain: n/a. No change to `package.json` or the lockfile.
- A04 cryptography: n/a. No secret, token, or crypto change.
- A05 injection: found F1 (a user value reaches `::timestamp` and raises an SQL error; it is bound, so it is not injection). Otherwise not found. Raw SQL uses tagged templates and `Prisma.sql` only. Sort keys come from two enum maps (`ITEM_STOCK_LIST_SORT`, `ITEM_STOCK_SUMMARY_SORT`). The Kartu Stok order is fixed `created_at, id`. `BUSINESS_TIME_ZONE` is a code constant, passed as a bound parameter. The month string is bound. `likePattern` escapes `\ % _`. The activity log strips control characters from the reason (L139).
- A06 insecure design / API6: not found. The server sets the posting time, actor, qty before and after, and the GOOD condition. The adjust body is a strict object: `period_month`, a date, or a condition is 422. The abuse-case walk is below.
- A07 authentication / API2: n/a. No login, refresh, or token change. `/api/app/*` identity is unchanged.
- A08 data integrity: not found. The adjust writes one activity log. Movements have no update or delete path, and the ledger is the only writer (`item-stock-writer.arch.test.ts`). The migration deletes older month rows once by decision D11, after the data check in the same script.
- A09 logging and alerting: not found for secrets. The 500 log line holds the item id and four quantities as metadata and no user text. Alerting on 5xx: no rule exists (stated gap).
- A10 exceptional conditions: found F1 (user input to a 500) and F2 (hand-thrown 500). Other errors are `AppError` subclasses.
- API3 object properties: not found. Responses are mapped DTOs. I2 notes the actor email, a decided disclosure. No credential field.
- API4 resource consumption: found F3 (low). `take` at most 100, 12-month range, list window, report cap, rate limits, and body limits hold. I1 notes the unlimited lookup.
- API9 inventory: not found. The new route is in `api.md`. No integration route. Postman is an ARC record task (T19).
- API10 third-party APIs: n/a. No outbound call in this change.

### Checked, no issue
- Authorization: 19 routes with `requirePerm`; 401 and 403 route tests exist for list, summary, card, adjust, and the tab (`stock.routes.test.ts:29-41`, `stock.card.test.ts:251,267`, `stock.summary.test.ts:224`, `stock.adjust.routes.test.ts:58-70`, `tab.routes.test.ts:56-60`). The actor comes from `c.get("user")`.
- Route order: `/{T}/:itemId/card` is after the static paths of its type, so `summary` and `locations` do not match `:itemId` (`stock.card.test.ts:315`). The param is a GUID.
- SQL and cost: see the coverage block and F3. The as-of statement uses the composite index (`EXPLAIN` in `stock.summary.test.ts:399`). The `RepeatableRead` read-only transaction takes `maxWait` 10 s and `timeout` 45 s, below the 60 s request timeout. `SET TRANSACTION READ ONLY` runs before the first query.
- Adjust extra `created_at` read (`stock.service.ts:440`): a primary-key read of the movement that the same transaction just inserted. The id comes from the ledger, not from the client. No IDOR, no leak. It costs one statement; adding `created_at` to the `createManyAndReturn` select would remove it.
- Error leakage: the 500 message is generic. The log line holds ids and quantities. Prisma text is not in any `AppError` message.
- Migration SQL (read only): the data check raises an exception that names the first differing key and rolls the script back (AC13). The `DELETE` keeps the latest month row per key. The unique key on `(item_id, warehouse_id, stock_condition)` is created after the delete. The CHECK constraints of the S7a migration stay (qty ≥ 0, FG whole, arithmetic, after ≥ 0). The new `created_at` default is `clock_timestamp() AT TIME ZONE 'UTC'`. `CREATE INDEX` is not concurrent and blocks writes while it builds; the staging table is small. The rehearsal on a staging clone is task T24.
- Activity log: the adjust logs once on 201 and not on replay. The report routes log once and hold no SKU or quantity. The reads write none (S02 covers mutations).
- Rate limits: reads 60 per minute and writes 30 per minute per account (`rate.limit.ts` identity is the account, else the IP). Reports 30 per minute. The card shares the read budget.
- Dependencies and config: no change to `package.json`, `env.ts`, or `.env*`.

### Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST `/{fg,rm}/adjust` | ok (strict body; time, actor, condition set by the server) | ok (S11, AB2) | ok (401, 403, other-type key 403) | ok (other-type item 404) | ok (422; `STOCK_INSUFFICIENT` 400; AB1) | ok (movements append only) | n/a |
| GET `/{fg,rm}` | n/a | n/a | ok | by design (all Warehouses) | n/a | n/a | n/a |
| GET `/{fg,rm}/summary` | n/a | n/a | ok | by design | F1 (month `0000-01` gives 500) | n/a | n/a |
| GET `/{fg,rm}/:itemId/card` | n/a | n/a | ok (401, 403) | ok (other-type item 404, other Warehouse 404, BR18) | F1 (same month case); 13 months and `take` 101 are 422 | n/a | n/a |
| GET `/{fg,rm}/locations` | n/a | n/a | ok | by design | n/a | n/a | n/a |
| GET `/:slug/item-stock` | n/a | n/a | ok | ok (scope 404) | n/a | n/a | n/a |
| POST `/{fg,rm}/summary/report/{csv,print}` | ok (columns are an enum list) | n/a | ok | by design | F1 (same month case) | n/a | ok (shared CSV serializer; cells are SKU, name, numbers) |
| POST `/{fg,rm}/report/{csv,print}` | ok | n/a | ok | by design | n/a | n/a | ok |

## Commands and exit codes

| Command | Exit | Result |
|---|---|---|
| `bun run --cwd apps/api test:serial src/test/warehouse/item-stock/ src/test/lib/item-stock-ledger.test.ts` | 0 | 287 pass, 0 fail, 930 expect calls, 13 files (test database `flamboyan_live_stock_be_test`, Redis 6380 index 14) |
| `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck` | 0 | `tsc --noEmit` prints no error |
| `git diff --stat 81744a049..HEAD -- apps/api/src/lib/stock-ledger.ts apps/api/src/modules/application/inventory apps/api/src/modules/application/warehouse/stock apps/api/src/test/inventory` | 0 | prints nothing: AC17 holds, the old stock is untouched |
| Probe of F1 (script in the session scratchpad, outside the repo): `readItemStockAsOf` with `0000-01`, and the shared schemas with `0000-01` to `0000-02` | 0 | schemas accept it; Postgres raises `22008`; Prisma P2010 |

Re-review after the fixes (commit `6f1adf5bb`, test database `flamboyan_live_stock_be_test`, Redis 6380 index 14):

| Command | Exit | Result |
|---|---|---|
| RED: `bun run --cwd apps/api test:serial src/test/warehouse/item-stock/stock.month-bound.test.ts src/test/warehouse/item-stock/stock.read-tx.test.ts src/test/warehouse/item-stock/stock.summary.test.ts` (new tests, before the code change) | 1 | 26 pass, 6 fail: F3 x3 (`0`, not `30s`), I3 x2 (`$queryRaw` is not a function), F2 x1 (still an `AppError`). F1 tests passed (contract already fixed) |
| `bun run --cwd apps/api test:serial src/test/warehouse/item-stock/ src/test/lib/item-stock-ledger.test.ts src/test/item/item-stock-delete-guard.test.ts src/test/item/item-stock-delete-guard.race.test.ts src/test/item/retention/item-retention.test.ts src/test/warehouse/warehouse.item-stock-guard.test.ts src/test/warehouse/warehouse.item-stock-guard.race.test.ts` | 0 | 335 pass, 0 fail, 1098 expect calls, 20 files |
| `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` | 0 | conventions 0 error, 0 warn; arch 80 pass, 0 fail; `tsc --noEmit` prints no error |
| `bun run --cwd packages/shared test` | 0 | 2500 pass, 0 fail, 140 files |
| `bun run check:parity` | 0 | enum-parity 0 error, enum-inline 0 error, module-parity 0 warn |
| `bun run --cwd apps/api build` | 0 | Prisma client generated; the working tree stays clean |

`bun run check:security` is not run in this launch. The orchestrator runs it at O7 on the commit that holds this file.

Status: PASS
