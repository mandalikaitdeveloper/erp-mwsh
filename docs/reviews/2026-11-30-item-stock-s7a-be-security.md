# Security review: item stock S7a, BE track (T16 checkpoint)

Scope: apps/api (warehouse/item-stock, warehouse write paths, item trash and retention, lib/item-stock-ledger.ts, lib/table-report.ts, middleware/report-rate-limit.ts, item issuance and recipe report helpers, item/shared/item-log.shared.ts)
Skill: backend-security-review
Findings: R1 red S05 BR24 (read scope missing on Daftar, Ringkasan, reports, locations); R2 red S05 (adjust write has no Warehouse scope check, design silent); Y1 yellow L139 S26 (adjust reason in log not stripped); Y2 yellow S22 D10 (unbounded locations list); Y3 yellow S06 (adjust has no bodyLimit)
Remediation: none in this checkpoint. The orchestrator dispositions R1, R2, Y1, Y2, Y3 before the continuation.
Re-review: checkpoint run. Code read: 17 new routes, the item-stock module, the Warehouse and item write paths, the ledger, the report helpers, and the shared limiter. Tests of the affected folders and the API typecheck run in the T16 launch; results are in the worker report.
Status: OPEN

Routes reviewed: 17 new (`GET /fg`, `/fg/summary`, `/fg/locations`, `/rm`, `/rm/summary`, `/rm/locations`, `POST /fg/adjust`, `/rm/adjust`, 8 report routes, `GET /:slug/item-stock`), plus the changed `DELETE /warehouse/clean` and the item trash and retention paths.

## Security Review — item stock S7a, BE track

Routes reviewed: 17 (list above).

### 🔴 Must fix

1. **R1 — read scope is not applied to the Warehouse lists (S05, BR24, AB4).**
   Files: `apps/api/src/modules/application/warehouse/item-stock/stock/stock.service.ts:106` (`list`), `:155` (`summary`), `:212` (`locations`), `:238` (`reportDaftar`), `:270` (`reportRingkasan`); `stock/stock-read.shared.ts:84` (`readItemStockPage`), `:111` (`readItemStockPageBalances`), `:167` (`readItemStockSummaryPage`), `:203` (`readItemStockMonths`); `stock/stock.route.ts:50–56` and `:61–69`.
   Risk: a user with scope `none` or `warehouse:read:<slug>` reads the names, slugs, and quantities of every STANDARD Warehouse on these routes. The tab applies the scope (`tab/tab.service.ts:77–81`); the other readers do not.
   Fix: call `resolveWarehouseScope` in each reader and limit the balance join and the `locations` `where`. Add a scoped-token test per endpoint (AB4).
   Design conflict: `api.md:25–27` names only `read` for Daftar, Ringkasan, and the lookup. `api.md:33` names "+ Warehouse scope" for the tab. README AB4 (line 403) says "404; not in the list". The orchestrator decides the rule before the fix.
   Context: the old FG and RM stock modules under `apps/api/src/modules/application/inventory/` do not use the Warehouse scope either. That gap is outside S7a. Record it as a follow-up candidate.
   Confidence: [Pasti] for the code path. [Kemungkinan Besar] that BR24 applies to these readers.

2. **R2 — adjust writes to any STANDARD Warehouse, outside the user's scope (abuse walk, item 4).**
   Files: `stock/stock.service.ts:334–341` (place lookup and STANDARD check, no scope), `stock/stock.route.ts:58–59`.
   Risk: a user with `warehouse:item-stock:*:write` posts stock to a Warehouse the role does not cover.
   Design: `api.md` adjust row names only `write`. BR24 covers reads. The design is silent on writes.
   Context: the old RM adjust (`inventory/rm/stock/stock.service.ts:474`) has the same gap.
   Fix: the orchestrator decides. Either add a write-scope check, or record the gap as accepted with the old-module parity as the reason.

### 🟡 Should fix

3. **Y1 — the adjust activity log keeps control characters from `reason` (L139, S26, A09).**
   Files: `stock/stock.controller.ts:26–27` (the log line carries `body.reason`); `packages/shared/src/warehouse/item-stock/stock/stock.schema.ts:100` (`reason` is trimmed and max 500, with no control-character rule).
   Precedent: `inventory/fg/paired-rm/paired-rm.controller.ts:22–25` strips control characters before the log.
   Risk: a reason with CR, LF, or other controls writes a multi-line activity row.
   Fix: strip control characters from the reason text in the log line of this controller.

4. **Y2 — `GET /fg/locations` and `GET /rm/locations` return every live STANDARD Warehouse with no `take` (S22, D10).**
   Files: `stock/stock.service.ts:212–219`; `stock/stock.route.ts:52` and `:56`; `packages/shared/src/warehouse/item-stock/stock/stock.schema.ts:168`.
   Risk: low. The Warehouse count is small. S22 requires a hard bound or an argued bound.
   Fix: cap the list, or record the argued bound in the module docs.

5. **Y3 — the adjust routes have no `bodyLimit` before `validate` (S06).**
   Files: `stock/stock.route.ts:58–59`. The report routes use `reportBodyLimit` at `:41–44`.
   Risk: low. The JSON parse runs before the zod schema, which bounds the fields.
   Fix: add a `bodyLimit` to both adjust routes.

### Coverage (owasp.md)
- Idempotency: not found. Checked the adjust path: `stock/stock.service.ts:321–399`, `stock/stock-write.shared.ts:24–61`, `lib/item-stock-ledger.ts:133–178`. No other effect in this module. Reports are reads and log once.
- Race conditions: not found. Lock order is Warehouse `FOR SHARE`, then items `FOR UPDATE` in sorted order (`lib/item-stock-ledger.ts:64–84`). Balances are locked `FOR UPDATE` (`:226–235`). Race tests exist: `stock.adjust.race.test.ts`, `item-stock-delete-guard.race.test.ts`, `warehouse.item-stock-guard.race.test.ts`.
- N+1: not found. Reads are batched: one page query, one balance query, one last-balance query (`stock.service.ts:112–120`). Report reads run in chunks of 1,000 (`stock-report.shared.ts:11–12`, `stock.service.ts:254–256`).
- A01 / API1 / API5 / API7: found R1 and R2 (scope). API5: every route has `requirePerm`. API7: n/a, no user-supplied URL.
- A02 / API8: found Y3 (no body limit on adjust).
- A03: n/a. No dependency change in the diff.
- A04: n/a. No secret, key, or crypto change.
- A05: not found for SQL. All raw SQL uses tagged templates. `likePattern` escapes `\ % _` (`stock/stock.utils.ts:18–20`). Sort keys map through fixed fragments. CSV cells use `escapeCell` (`lib/table-report.ts:31–38`).
- A06: found R2 (abuse walk item 4). Other abuse-walk answers are "no" only where the table says so.
- A07: n/a. No login or refresh change.
- A08: not found. Every write logs once (`stock.controller.ts:26`). Movements have no update or delete path, and the writer arch test guards the ledger (`item-stock-writer.arch.test.ts`).
- A09: found Y1 (control characters in the log line).
- A10: not found. Errors are `AppError` subclasses. A non-`AppError` passes to the global handler (`stock.service.ts:389–398`).
- API3: not found. Responses are mapped DTOs. Actor and owner come from the token (`stock.controller.ts:22`).
- API4: found Y2 and Y3. Take has a maximum of 100 (`stock.schema.ts:36–38`, `tab.schema.ts:16`). The report row cap of 50,000 runs before the read (`stock.service.ts:245–246`, `lib/table-report.ts:13–17`).
- API9: not found. No new integration or public route.
- API10: n/a. No third-party call.

### ✅ Checked, no issue
- Authorization: 17 routes, each with `requirePerm` (`stock.route.ts:50–69`, `tab.route.ts:23`). 401 and 403 route tests exist: `stock.routes.test.ts:29–41`, `stock.adjust.routes.test.ts:58–70`, `stock.report.test.ts:316–324`, `tab.routes.test.ts:52–56`. Each path was not checked line by line.
- Tab scope (S09, AB4): `tab/tab.service.ts:77–81` uses `scopedSlugWhere`, `deleted_at: null`, and `NOT_SYSTEM_WAREHOUSE`. `tab.routes.test.ts:62` tests the cross-scope 404.
- Input: strict bodies for adjust and reports (`stock.schema.ts:94–102`, `:193–200`, `:202–208`). Quantity range and decimals (`:88–92`). Reason max 500 (`:100`). Idempotency key is a UUID (`:101`). Report columns are a whitelist, unique (`:189–191`, `:219`).
- Idempotency: key scope per actor (`stock-write.shared.ts:24`). Replay before the month and balance checks (`stock.service.ts:326`), and again under the lock (`:349`). A unique conflict returns the replay (`:391–394`). A different payload is 409 (`stock-write.shared.ts:60–61`).
- Integrity: DB CHECKs in `migrations/20261130215634_item_stock_s7a` (qty ≥ 0, FG whole, arithmetic, after ≥ 0, idempotency shape). The server computes `qty_before`, `qty_after`, SKU, and actor (`stock.service.ts:346`, `:366`, `stock.controller.ts:23`).
- Clean Trash: protected Warehouse ids are read after the `FOR UPDATE` lock (`warehouse.service.ts`, function `clean`). `mapCleanTrashError` maps item stock foreign keys to 409 `WAREHOUSE_HAS_ITEM_STOCK`.
- Role lock (BR18): `assertStockRoleChangeable` reads item stock under the caller's Warehouse lock (`warehouse.service.ts`).
- Item delete guard: `readTrashReasons` and `refuseIfReferenced` check item stock after the row lock, with `ITEM_HAS_STOCK` (`item/shared/item-trash.shared.ts`). Retention `UNREFERENCED` includes both item stock tables (`item/retention/item-retention.service.ts`).
- Shared report limiter: namespaces unchanged (`middleware/report-rate-limit.ts:9–21`, `issuance-report.shared.ts:34`, `recipe-report.shared.ts:156`). The client IP comes from connection info, not forwarded headers (`lib/table-report.ts:49–58`).
- Report transactions: `RepeatableRead`, `READ ONLY`, timeouts 10 s and 45 s (`stock.service.ts:224–228`, `lib/table-report.ts:10–11`).
- Logs: report logs carry no SKU or quantity (`stock-report.shared.ts:122–127`). Reads are not logged.
- Caching: reads answer `Cache-Control: no-store`.
- Dependencies and config: no change to `package.json`, `env.ts`, or `.env*`.

### Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST `/{fg,rm}/adjust` | ok (strict body, server computes) | ok (per-actor key, lock, replay re-check) | ok (403 tests) | 🔴 R2 | ok (schema and DB CHECK) | ok (no update path) | 🟡 Y1 (reason in log) |
| GET `/{fg,rm}` | n/a (read) | n/a | ok (403 tests) | 🔴 R1 | ok (take ≤ 100) | n/a | n/a |
| GET `/{fg,rm}/summary` | n/a | n/a | ok | 🔴 R1 | ok (≤ 12 months) | n/a | n/a |
| GET `/{fg,rm}/locations` | n/a | n/a | ok | 🔴 R1 | n/a | n/a | 🟡 Y2 (no take) |
| POST `/{fg,rm}/report/*` | ok (strict body, column whitelist) | n/a | ok (403 tests) | 🔴 R1 | ok (50,000 cap before read) | n/a | ok (`escapeCell`) |
| GET `/:slug/item-stock` | ok | n/a | ok (403 test) | ok (404, AB4 test) | ok | n/a | n/a |

Row by row: a "no" answer is 🔴 only where the table names a finding.
