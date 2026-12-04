# Security review: item stock S7a, BE track (T16)

Scope: apps/api (warehouse/item-stock, warehouse write paths, item trash and retention, lib/item-stock-ledger.ts, lib/table-report.ts, lib/log-text.ts, middleware/report-rate-limit.ts, item issuance and recipe report helpers, item/shared/item-log.shared.ts)
Skill: backend-security-review
Findings: R1 by design (Warehouse scope of the item-stock lists, api.md:17-18, README:226-230, README:231); R2 by design (adjust write scope, README:227,230); Y1 fixed in 69d7281e5 (control characters in the adjust log); Y2 fixed in aa97b2524 (bound 500 on the locations lookup); Y3 fixed in 0b5ad77e2 (body limit on the adjust routes)
Remediation: 69d7281e5 lib/log-text.ts and the adjust log strip control characters (L139, S26); aa97b2524 the locations lookup takes 500 + 1 rows and refuses above 500 (S22, D10); 0b5ad77e2 the adjust routes refuse a body over 16 KB with 413 (S06). R1 and R2 are not changed: the design decided the scope.
Re-review: the T16 gate after the fixes: item-stock folder 174 pass, 0 fail; src/test/lib 249 pass, 0 fail; paired-rm and fg.routes 82 pass, 0 fail; typecheck:heap exit 0; gate (conventions, arch, typecheck) exit 0; check:security on the commit that holds this file: see the worker report.
Status: PASS

## Disposition of the checkpoint findings

### R1 — read scope of the Warehouse lists: by design
The item-stock lists (Daftar, Ringkasan, reports, lookup) have scope "all Warehouses":
- `docs/modules/warehouse/item-stock/README.md:226-230` (Actors and permissions, status decided): every item-stock read key has scope "all Warehouses".
- `docs/modules/warehouse/item-stock/api.md:17-18`: "The scope of these routes is every Warehouse (README → Actors and permissions); the tab route uses the Warehouse access scope (ADR 0008)."
- BR24 and AB4 are the tab rule: `README.md:231` (`warehouse:stock:read` with `warehouse:read:<slug>`). The tab applies that scope: `tab/tab.service.ts` (`scopedSlugWhere`, `NOT_SYSTEM_WAREHOUSE`), tested by `tab.routes.test.ts` (AB4, 404 for an out-of-scope Warehouse).

### R2 — adjust write scope: by design
The item-stock write keys have scope "all Warehouses": `README.md:227` and `README.md:230`. The adjust route does not check a Warehouse scope. That matches the design.

### Y1 — control characters in the adjust log: fixed (69d7281e5)
- The helper `withoutControlChars` moved from `inventory/fg/paired-rm/paired-rm.controller.ts` to `lib/log-text.ts`. The FG controller keeps its import through a re-export.
- The adjust log line removes control characters from the reason. The stored movement keeps the trimmed reason.
- Tests: `test/lib/log-text.test.ts` (unit), `test/warehouse/item-stock/stock.adjust.routes.test.ts` (route, L139, S26). RED: 2 route tests failed, and the unit test failed on the missing module.

### Y2 — unbounded locations lookup: fixed (aa97b2524)
- `GET /fg/locations` and `GET /rm/locations` read at most 500 live STANDARD Warehouses plus one row (`ITEM_STOCK_LOCATIONS_MAX`). Above 500 the lookup answers 400 `STOCK_LOCATIONS_TOO_MANY`. The list is never cut (precedent: `integration-client/sso-catalog`, `prodev/options`).
- Tests: `stock.locations.test.ts` (bound). RED: the 501 case answered 200.

### Y3 — no body limit on the adjust routes: fixed (0b5ad77e2)
- `POST /fg/adjust` and `POST /rm/adjust` use `bodyLimit` (16 KB) before `validate`, as the outlet supply route does.
- Test: `stock.adjust.routes.test.ts` (413, no movement row). RED: 2 tests failed.

## Review record (first pass, T16 checkpoint)

Routes reviewed: 17 new (`GET /fg`, `/fg/summary`, `/fg/locations`, `/rm`, `/rm/summary`, `/rm/locations`, `POST /fg/adjust`, `/rm/adjust`, 8 report routes, `GET /:slug/item-stock`), plus the changed `DELETE /warehouse/clean` and the item trash and retention paths.

### Coverage (owasp.md)
- Idempotency: not found. Checked the adjust path: `stock/stock.service.ts`, `stock/stock-write.shared.ts`, `lib/item-stock-ledger.ts`. No other effect in this module.
- Race conditions: not found. Lock order is Warehouse `FOR SHARE`, then items `FOR UPDATE` (`lib/item-stock-ledger.ts`). Race tests exist for adjust, delete guard, and Warehouse guard.
- N+1: not found. Reads are batched. Report reads run in chunks of 1,000.
- A01 / API1 / API5 / API7: found R1 and R2, both by design. API5: every route has `requirePerm`. API7: n/a.
- A02 / API8: found Y3, fixed.
- A03: n/a. No dependency change.
- A04: n/a. No secret or crypto change.
- A05: not found for SQL. All raw SQL uses tagged templates. `likePattern` escapes `\ % _`. CSV cells use `escapeCell`.
- A06: not found beyond R2 (by design).
- A07: n/a. No login or refresh change.
- A08: not found. Every write logs once. Movements have no update or delete path, and the writer arch test guards the ledger.
- A09: found Y1, fixed.
- A10: not found. Errors are `AppError` subclasses.
- API3: not found. Responses are mapped DTOs. Actor comes from the token.
- API4: found Y2 and Y3, fixed. Take has a maximum of 100. The report row cap of 50,000 runs before the read.
- API9: not found. No new integration or public route.
- API10: n/a. No third-party call.

### Checked, no issue
- Authorization: 17 routes, each with `requirePerm`. 401 and 403 route tests exist (`stock.routes.test.ts`, `stock.adjust.routes.test.ts`, `stock.report.test.ts`, `tab.routes.test.ts`).
- Tab scope (S09, AB4): `scopedSlugWhere`, `deleted_at: null`, and `NOT_SYSTEM_WAREHOUSE`. Cross-scope 404 test exists.
- Input: strict bodies for adjust and reports. Quantity range and decimals. Reason max 500. Idempotency key is a UUID. Report columns are a whitelist, unique.
- Idempotency: key scope per actor. Replay before the month and balance checks, and again under the lock. A different payload is 409.
- Integrity: DB CHECKs in migration `20261130215634_item_stock_s7a` (qty ≥ 0, FG whole, arithmetic, after ≥ 0, idempotency shape). The server computes `qty_before`, `qty_after`, SKU, and actor.
- Clean Trash: protected Warehouse ids are read after the `FOR UPDATE` lock. Foreign keys map to 409 `WAREHOUSE_HAS_ITEM_STOCK`.
- Role lock (BR18): item stock is read under the caller's Warehouse lock.
- Item delete guard and retention: item stock checked after the row lock, `ITEM_HAS_STOCK`.
- Shared report limiter: namespaces unchanged. The client IP comes from connection info, not forwarded headers.
- Report transactions: `RepeatableRead`, `READ ONLY`, timeouts 10 s and 45 s.
- Logs: report logs carry no SKU or quantity.
- Caching: reads answer `Cache-Control: no-store`.
- Dependencies and config: no change to `package.json`, `env.ts`, or `.env*`.

### Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST `/{fg,rm}/adjust` | ok | ok | ok | by design (R2) | ok | ok | ok (Y1 fixed) |
| GET `/{fg,rm}` | n/a | n/a | ok | by design (R1) | ok | n/a | n/a |
| GET `/{fg,rm}/summary` | n/a | n/a | ok | by design (R1) | ok | n/a | n/a |
| GET `/{fg,rm}/locations` | n/a | n/a | ok | by design (R1) | n/a | n/a | ok (Y2 fixed) |
| POST `/{fg,rm}/report/*` | ok | n/a | ok | by design (R1) | ok | n/a | ok |
| GET `/:slug/item-stock` | ok | n/a | ok | ok (404, AB4 test) | ok | n/a | n/a |

Each "by design" answer points to the decision in the Disposition section above.
