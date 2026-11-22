# Security review: warehouse transfer scope and supply, track be

Date: 2026-11-22 · Branch: `feature/warehouse-transfer` · Range: `git diff 9c195b666..0f7598341 -- apps/api packages/shared` (HEAD `0f7598341`), plus the migration edit of `9c195b666`
Plan: `docs/plans/2026-11-22-warehouse-transfer-scope-supply.md` (task T11) · Module docs: `docs/modules/warehouse/transfer/`, `docs/modules/warehouse/supply/`

Scope: apps/api (modules/application/warehouse incl. transfer/ and transfer/carry/, test/warehouse, test/fixtures/transfer.ts), migration edit of 20261122150100_stock_transfers and 20261122150500_warehouse_supplies_resolution_fk
Skill: backend-security-review
Findings: 1 medium (F4, found by the automated commit review) and 3 low (F1 S14 audit detail of a relation save, F2 S05 names of Warehouses outside the scope in options and messages, F3 D10 unbounded read of the relation rows of one Warehouse); each with its disposition in "Dispositions" below. All four are closed
Remediation: F1 fixed test-first (the activity line of a relation save names the slugs added and removed per side); F3 fixed test-first (`supplyLinksOf` reads at most 1001 rows and the save answers 409 above 1000; the supply docs name no cap for stored rows, only 50 per request side); F2 accepted as the decided design (transfer A22, supply A2): a destination name must be visible to choose it; F4 fixed test-first (`supplyActivityLines`: removals before additions, further rows `relasi pasokan (lanjutan n/m)` so no slug is cut)
Re-review: F1 and F3 retested: `warehouse.supply.routes.test.ts` and `warehouse.supply.service.test.ts` RED 2 fail, GREEN 30 pass; the rest of the checks are listed in the continuation commit message and the report (warehouse, rbac, middleware suites, `tsc --noEmit`, `check:conventions`). Earlier checks of the first launch: 862 pass, build exit 0, parity 0 error, `check:arch` AC28 timeout at 60 s and 10 pass alone
Status: PASS

Routes reviewed: 22 transfer registrations (`transfer.route.ts`) and 2 policy routes (unchanged), the 7 Warehouse routes
(`warehouse.route.ts`; `PUT /:slug` changed). Method: read the diff, the route lists, the migration edit, and the tests. No
`check:security` scan in this launch (the orchestrator runs it), no `bun audit` (no dependency changed).

## Business rules without a test (L007)

None. Transfer BR28–BR31: `transfer.scope.service.test.ts` (side matrix, list, detail, print, replay) and
`transfer.scope.routes.test.ts`. BR32: contract task T4 and FE task T14 (the service reads the token only). BR34, BR35:
`transfer.route-check.service.test.ts` and `transfer.routes.test.ts`. Supply BR1–BR6, BR8: `warehouse.supply.service.test.ts`
and `warehouse.supply.routes.test.ts`; BR7 and BR4 web part: T15. Abuse cases: AB11, AB12, AB13, AB16 in the scope tests;
AB14 and supply AB3 in the route-check test (held-lock race, proven by moving the route read before the lock: 1 fail);
supply AB1, AB2, AB4, AB5, AB6 in the supply tests (AB5 and AB6 proven by removing `FOR UPDATE`: 2 fail); AB15 is FE (T14);
AB17 is in the migration test (T4).

## 🔴 Must fix

None.

## 🟡 Should fix (low)

### F1. A relation save leaves no before and after record (S14, S02)

- Where: `warehouse.controller.ts` `updateHandler`: the activity line is `Warehouse #<slug>: <name>`.
- Risk: the relation decides which transfers an actor may make. A save that adds or removes a route cannot be reconstructed from
  the log, unless `requestLogger` keeps the body. `supply/data.md` says "the activity log of the Warehouse update keeps the request".
- Fix: add the two slug lists to the description (the logger truncates at 255 characters), or write a change row in the transaction.

### F2. Names of Warehouses outside the scope reach a scoped actor (S05, API3)

- Where: `transfer.service.ts` `warehouseOptions` with `purpose=destination` (slug, name, type of each receiving Warehouse of a source
  in the scope) and the BR3 messages of `assertWarehouseUsable` ("Gudang <name> tidak bertipe ...", which exist since the first transfer plan).
  `GET /warehouse/:slug` shows the related Warehouses as text (supply BR4).
- Risk: an actor with `warehouse:read:a` learns the name and type of a Warehouse that it cannot read. A holder of `warehouse:transfer:write`
  can also probe whether a slug exists by the message difference of create (`Gudang tidak ditemukan`, `Gudang tujuan tidak dipasok ...`, BR3 text).
- Disposition proposed: accept. Both are the decided design (transfer N4 and A22: the maker needs to see where it may send; supply A2).
  Names and types are not sensitive data in this product.

### F3. Unbounded read of the relation rows of one Warehouse (D10, S22)

- Where: `warehouse.service.ts` `supplyLinksOf` has no `take`. It must read every row, because a partial read would break the lock set.
- Risk: one save fixes at most 50 rows per side, but other Warehouses add rows that name this one. Growth is slow, and the master
  write needs `warehouse:update` with the all scope. Low.
- Fix: read `take: 1001` and answer 409 when more than 1000 rows come back, so the lock set stays complete or the save refuses.

## Coverage (owasp.md)

- Idempotency: found, no gap. The transfer writes keep `idempotency_key` with scope `<action>:<actor id>`; the scope check now runs before the replay check, so a lost scope never returns a stored response (AB16, tested with 403 and 404 and then the replay for the owner). The Warehouse `PUT` replaces whole sides, so a repeat has the same effect (the second save changes nothing). The carry job is idempotent (`ON CONFLICT DO NOTHING`).
- Race conditions: found, no gap. Relation save locks the edited Warehouse, the request, and the partners in one sorted `FOR UPDATE` (D14); a stale lock set rolls back and retries 3 times, then 409. Transfer create, edit, and submit read the relation after the sorted `FOR SHARE`. Held-lock tests: supply AB5, AB6 (AC15), transfer AB3 for create and submit. Lock order against the stock ledger: transfer row, Warehouse `FOR SHARE` (sorted), item parents, balances (unchanged); the master update takes only Warehouse locks and reads `stock_transfers` without a lock, so no cycle with a transfer write. The carry lock renewal compares the token in Lua (J03).
- N+1: not found. The list keeps its constant query count; the scope is one extra `where`. `applyWarehouseUpdate` runs fixed queries (no await over rows); `createMany` and `deleteMany` write each side in one statement.
- A01 Access control / API1 / API5 / API7: found none. `requirePerm` and `requireAnyPerm` guards are unchanged (401 and 403 tests exist in `transfer.routes.test.ts` and `warehouse.routes.test.ts`). The service applies the token scope per side: 404 when neither side is readable, 403 `STOCK_TRANSFER_SCOPE_FORBIDDEN` for the other side, create and item options answer 400 before any lock. The scope reads the token only (`warehouseScopeOf`). Reads add the scope as its own `AND` member, so no filter widens it (AB13). F2 notes the by-design name exposure.
- A02 Misconfiguration / API8: not found. No env, CORS, or header change.
- A03 Supply chain: n/a. No dependency changed.
- A04 Cryptography: n/a. No token, hash, or key code changed. The migration uses `md5` only to build a slug suffix, not a security value.
- A05 Injection: not found. Raw SQL is tagged templates only (`lockTransfer` join, the Warehouse lock set with `Prisma.join`, the carry renewal uses `eval` with `KEYS` and `ARGV`). The `Prisma.raw` identifiers of the carry service are constants. The migration `UPDATE` has no dynamic input.
- A06 Insecure design / API6: found F3 (low). The relation is a master record that gates a business flow; it is checked on the next state under locks, and the system and QC Warehouses are refused. A transfer after submit continues when the relation goes (decided, BR34).
- A07 Authentication / API2: n/a. No token or session code changed.
- A08 Data integrity: not found. `warehouse_supplies` has the composite primary key, `RESTRICT` foreign keys, and the not-self CHECK (T4); the role, trash, and type rules are in the service under locks. The composite foreign key of a resolution to its line is in the migration test (AB17).
- A09 Logging and alerting: found F1 (low). No secret reaches a log; the new error messages name Warehouses, not users.
- A10 Exceptional conditions: not found. Every new refusal is an `AppError` with a stable code (`WAREHOUSE_SUPPLY_INVALID` 400, `WAREHOUSE_HAS_SUPPLY` 409, `STOCK_TRANSFER_ROUTE_INVALID` 400, `STOCK_TRANSFER_SCOPE_FORBIDDEN` 403). A failed lock renewal throws and the lock is released only when the token matches.
- API3 Object properties: found F2 (low). Responses stay mapped DTOs; the two new fields hold slug, name, and type.
- API4 Resource consumption: found F3 (low). Request arrays are capped at 50 slugs with unique values (422); the lock set is at most about 150 rows; options take at most 500; the `supplied_from` and `supplies_to` lists in the detail take at most 500.
- API9 Inventory: not found. No new route; `GET /warehouse-options` gains a validated query (`purpose`, `source_warehouse`, 422 on a wrong pair).
- API10 Third-party APIs: n/a. No outbound call.

## ✅ Checked, no issue

- Authorization: 22 transfer routes and 7 Warehouse routes gated, with 401 and 403 tests; 0 self-service routes; 0 global lookup read lists changed. The master relation save keeps `warehouse:read` and `warehouse:update` (all scope), so a `warehouse:read:<slug>` Role gets 403 (AB1).
- Scope matrix (BR29, BR30): source side: edit, submit, cancel, prepare, request-send, approve, reject, send, confirm return. Destination side: save receipt, approve and reject receipt, record resolution, approve and reject loss, cancel resolution. `withTransfer` takes the side and calls `assertTransferSide` on the locked row; `decideResolutionStep` picks the side per step. `transfer.scope.service.test.ts` calls all 16 writes with the other side (403), an unreadable actor (404), and the own side (no scope error). A system position and a holder of `warehouse:read` see everything.
- IDOR: detail and every print kind answer 404 for a transfer with no side in scope, with the same body as a missing slug (the routes test compares them). A write by slug answers 404. An edit to a new source outside the scope answers 400 before the Warehouse locks (A17).
- Lock order: policy lock (shared) before the transfer row is unchanged and takes no scope input; the scope check sits after `lockTransfer` and before `findReplay`; submit now takes the Warehouses `FOR SHARE` in sorted id order after the status and version checks. The master update locks Warehouses `FOR UPDATE` in one sorted statement (a plan with `LockRows` above the sort, the same pattern as `clean`).
- Migration edit (`20261122150100_stock_transfers`, `9c195b666`): the `UPDATE roles` and `UPDATE warehouses` statements use constants and column values only, skip the system row (`stock_role <> 'IN_TRANSIT'`), and rename with `left(md5(id), 8)`; the role rewrite keeps order and removes duplicates; read in a rolled-back transaction by the migration test (T4). The second migration only adds a table, an index, a unique index, a foreign key swap, and a CHECK; no `DROP` besides the one foreign key it replaces.
- Fraud and integrity: no request field carries an actor, status, or document number; the actor comes from `c.get("user")`; the route check reads only the database. Warehouse delete and clean refuse a Warehouse that a relation names (409), with the foreign keys as the backstop.
- Jobs: the carry processor still parses the empty payload first; the renewal throws, the run stops before the next chunk, and `releaseTransferCarryLock` deletes the key only for its own token (test with another run holding the lock).
- N10: `carry.service.ts` imports no Redis; the callback type is `() => Promise<void>`.

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| PUT /warehouse/:slug (relation fields) | ok (slugs only, actor from token) | ok (replace is idempotent; parallel saves serialise, AB5) | ok (403 without `warehouse:update` or all scope, AB1) | ok (404 for a scoped reader, AB4) | ok (0–50 unique slugs, 422) | n/a | n/a |
| DELETE /warehouse/:slug, /clean | n/a | ok | ok | ok | n/a | ok (409 while a relation or transfer names it) | n/a |
| POST /transfer, PUT /transfer/:slug, POST /:slug/submit | ok (route read from the database, AB14) | ok (idempotency key, scope before replay) | ok | ok (400 or 404, AB11) | n/a (unchanged) | ok (409 state) | n/a |
| The 14 other transfer writes | ok | ok | ok | ok (403 other side, 404 neither, AB12) | n/a (unchanged) | ok (409 state) | n/a |
| GET list, detail, print, options | n/a | n/a | ok | ok (scope in `where`, AB11, AB13) | n/a | n/a | n/a |

## Dispositions

| Finding | Disposition | Status | Note |
|---|---|---|---|
| F1 audit detail of a relation save | fixed | CLOSED | `updateWithSupplyChange` returns the slugs added and removed per side; the controller writes `dipasok dari +a -b; memasok +c` after the Warehouse name |
| F2 names outside the scope | accepted | ACCEPTED | Decided design (transfer A22, supply A2): a destination name must be visible to choose it |
| F4 activity line cut at 255 characters (S14, S02, medium) | fixed | CLOSED | `activity-logger.ts` keeps 252 characters plus `...`, so the removed slugs at the end of a 50 + 50 slug save were never recorded (audit-log evasion). `supplyActivityLines` in `warehouse.shared.ts` writes every removed slug before every added slug, per side, and continues in further rows (`Warehouse #<slug>: relasi pasokan (lanjutan n/m)`), each row within 175 characters (255 minus a margin for the act-as prefix). The controller writes one activity row per line. Test: 50 long slugs added and 50 removed on both sides, all recorded, no row above 255; a small save writes one row. `activity-logger.ts` unchanged |
| F3 unbounded relation read | fixed | CLOSED | `take: 1001` in `supplyLinksOf`; 409 above 1000 rows (test with 1001 relations) |

## Code review BE r1 follow-up (SB1-F1 to SB1-F5)

The code review of `585228eef` (REVISE) raised five findings; all are fixed test-first in the commit that follows `9b7b5a71c`.
SB1-F1 (medium, E04): the BR6 409 message named a Warehouse id for a partner that the save had not locked; it now reads the
partner names. SB1-F2: `supplyActivityLines` checks a row before it changes it, so no row ends with a bare side label, no
"tanpa perubahan" text is erased, and every row stays within the budget (boundary tests). SB1-F3: a save without a relation
field, role change, or type change reads no relation row. SB1-F4: tests for the stale lock set retry and for BR7. SB1-F5: lock-scope
union instead of boolean flags, and smaller helpers. The security status stays PASS.
