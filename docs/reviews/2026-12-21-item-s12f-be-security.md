# Security review: be track of S12f full history (T10, T11)

Date: 2026-12-22
Branch: feature/item-s12f-full-history-be
Plan: docs/plans/2026-12-21-item-s12f-full-history.md (tasks T7 to T10, review row T11)
Position: BE (self-review; the CODE review of another model family still runs)
Diff reviewed: 54860dd38..HEAD, production source of `apps/api` (24 files: the T7 route rename, the T8 item-migration history stages, the T9 role guard and key check, the T10 LEGACY removal)

Scope: apps/api/src/modules/application/warehouse, apps/api/src/modules/integration/stock-document, apps/api/scripts/item-migration, apps/api/src/test/warehouse, apps/api/src/test/arch
Skill: backend-security-review
Findings: none open. Three observations, each closed below with its evidence (O1, O2, O3).
Remediation: none needed.
Re-review: `bun run check:security -- --base 54860dd38 --head HEAD` printed `security-quality: PASS (99 changed files, 2 security scope(s))`, exit 0, on head `bf6647f2e` (the T10 commit `dfbeb7b85` and this evidence file). No source changed after the review.
Re-review: the fix `a53bcde4f` (CODE review be r2, Bta3) adds a transfer branch to `loadHistoryFractional` in the `item:migrate` script. It is a read-only tagged-template query over LEGACY rows, set-based (D09), with no route, permission, or input change. The dry run now refuses a fractional paired RM transfer line, which closes an integrity gap: an FG line with qty 2.5. Status stays PASS.
Status: PASS

## Routes reviewed

Routes reviewed: 1 changed route and every route of the two touched route groups.

| Route | Change | Gate |
|---|---|---|
| `GET /warehouse/stock-opname/pic-options` | Renamed from `pj-options` (T7, BR36). Same handler, same query schema | `requirePerm("warehouse:opname:write")` first, then `validate("query", ...)`. Unchanged key. No alias of the old path stays |
| `warehouse/stock-opname/*` (plan, count, decision) | T10 removes the LEGACY branches in the services. No route file changed | Every route keeps its `requirePerm` and `validate`. `rg "requirePerm" plan.route.ts count.route.ts decision.route.ts` lists one key per route; the satellite-key arch test (AC28) passes |
| `warehouse/transfer/*` | T10 removes the LEGACY branches in `transfer.service.ts` and the shared files. No route file changed | Same: gates untouched |
| `POST /integration/v1/stock-document` | T9 changes the key check in the service only (BR34) | Integration key auth unchanged |

## Observations (closed)

| ID | Observation | Rule | Disposition |
|---|---|---|---|
| O1 | `mapItem` in `transfer.shared.ts` now throws `STOCK_TRANSFER_INTEGRITY` (500) for a transfer line with no item, where the old code fell back to the frozen FG and RM names. A stray unconverted LEGACY line would give a 500 on the detail. | S03 (no hand-thrown 500) | Rejected with evidence. The line identity CHECK and stage 6e make an unconverted line impossible: the control total `legacy_documents_left` must be 0 or the script rolls back (BR32, `stage-history.ts`), and the runbook stops the API until the script commits (flow.md → Timing of the switch, ASSUMPTION A8). The error body is a fixed Indonesian text with no Prisma text. The same pattern exists for `endsOf` (`integrityError`). |
| O2 | The DECIDE step and `assertCanApprove` no longer branch on the domain: the PJ of any opname may approve it with the approve key. | S14 (an actor cannot decide their own document) | Accepted, not new. BR60 and AB26 are the user's recorded exception, accepted risk, for ITEM opnames since S7c2. After the script every opname is an ITEM opname, so the former LEGACY rule has no document left. The key is still read from the database inside the transaction (`currentAuthority`). "Kembalikan" keeps the not-PJ rule (BR19, `assertApprover`). The tests of both rules stay (`item-opname.decision.test.ts`, `decision.service.test.ts`). |
| O3 | `warehouse.service.ts` no longer blocks a type change for an open transfer. The check only matched LEGACY transfers. | D14 (lock order, integrity) | Rejected with evidence. The old branch read `stock_domain: "LEGACY"` only, so it never blocked an ITEM transfer (item-stock README BR12: an ITEM transfer may cross Warehouse types). The role change still takes `assertNoOpenTransfer` under the Warehouse lock. The test `warehouse.service.test.ts` "a type change passes while an open transfer names the Warehouse" pins the behavior. |

## Coverage (owasp.md)

- Idempotency: not found. Checked: no endpoint gained or lost an `idempotency_key`. The post, send, and correction flows keep the stored key, scope, and request hash. The replay-before-status order (L232) is untouched in `count.service.ts` (`addItem`, `correct`) and `decision.service.ts`.
- Race conditions: not found. Checked: `lockOpname` and `lockTransfer` stay the first statement of every write. The T10 edits remove guards that ran after those locks; none removes a lock or a conditional write. The race suites (`item-opname.races.test.ts`, `transfer.item-race.test.ts`) pass.
- N+1: not found. Checked: `listItems` now has one statement path (`listItemLinesPage`, window count); the LEGACY list with its two joins is gone. No `await` in a loop over rows was added in the T7 to T10 diff.
- A01 Access control / API1 / API5 / API7: not found. Checked: no route file changed except the rename of `pic-options`. Each route keeps its key; the Warehouse scope (`scopedOpnameWhere`, `transferVisibleWhere`) is untouched, so an out-of-scope slug still answers 404. Removing the LEGACY refusal opens no new action: every action now takes the ITEM path, which already held the same guards (PJ check, status, scope).
- A02 Misconfiguration / API8: not found. Checked: no env, CORS, header, or config change.
- A03 Supply chain: n/a. No dependency changed (`bun.lock` and `package.json` untouched in the diff).
- A04 Cryptography: n/a. No token, hash, or key code changed.
- A05 Injection: not found. Checked: every raw query of the T8 stages and of `plan.service.ts` is a tagged template or `Prisma.sql`. `Prisma.raw` only takes the code constant `"t"` (`stage-history.ts`). The T10 diff removes two raw statements and adds none. No `$queryRawUnsafe`.
- A06 Insecure design / API6: not found. Checked: the arch test `frozen-legacy-tables` now bans every product reader of a frozen table. A positive control (a probe reference to `finish_goods` in a module file) failed the test, and the probe is removed.
- A07 Authentication / API2: n/a. No auth, session, or password code changed.
- A08 Data integrity: not found. Checked: the T8 stages run set-based inside one transaction and end in control totals (BR35); T10 touches no write path of the ledger. The posting still goes through `postItemStockOpname` and `postItemMoves`.
- A09 Logging and alerting: not found. Checked: no controller changed except the T7 rename. `logActivity` stays on every mutating handler. No secret reached a log.
- A10 Exceptional conditions: found, closed as O1 (a fixed 500 for a data error, no leak).
- API3 Object properties: not found. Checked: the response DTOs are unchanged; `mapItem` returns the same `item` object that ITEM lines already returned (`id`, `sku`, `name`, `type`). The LEGACY shape (`slug`, `code`) is no longer produced, and the `@erp/shared` union keeps it for the drop job (BR38).
- API4 Resource consumption: not found. Checked: `take` keeps its maximum of 100 in `QueryStockOpnameItemSchema`; the single item-line statement has `LIMIT` and `OFFSET`.
- API9 Inventory: not found. Checked: the old path `pj-options` is gone with no alias; the web track calls `pic-options`. No route is added.
- API10 Third-party APIs: n/a. No outbound call.

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| `POST /stock-opname/:slug/start` | ok (server sets status and cutoff) | ok (status guard, active-opname index) | ok (PJ check, key) | ok (404) | n/a | ok (409) | n/a |
| `PUT /stock-opname/:slug/counts` | ok (`line_id` of the locked opname only) | ok (last value wins, correction key replay) | ok | ok | ok (schema range, FG whole number) | ok (409 outside COUNTING) | ok (CSV preview unchanged) |
| `POST /stock-opname/:slug/post`, `/approve` | ok (server computes the difference) | ok (post key, request hash) | ok (key from the database, O2) | ok | ok (zero difference posts nothing) | ok (409) | n/a |
| `POST /stock-opname/:slug/items`, `/corrections` | ok | ok (add key, correction key) | ok | ok | ok | ok (409) | n/a |
| `PUT /transfer/:slug`, `submit`, `cancel`, `reservation-reductions`, `prepare`, `send` | ok (server sets status, reserved and sent quantities) | ok (S11 key and `expected_version`) | ok | ok (404 by `transferVisibleWhere`) | ok | ok (status guards) | n/a |

## Verification

- `bun run --cwd apps/api test src/test/warehouse/stock-opname/ src/test/warehouse/transfer/ src/test/arch/`: 866 passed, 1 failed. The failed test is the arch test AC28 (satellite key), a 67.8 s timeout against the 60 s limit while the combined run loads the host. `bun run --cwd apps/api test src/test/arch/` alone: 128 passed, 0 failed.
- `bun run --cwd apps/api test src/test/warehouse/my-tasks src/test/warehouse/outlet-supply src/test/warehouse/stock src/test/warehouse/warehouse`: 3 tests failed before the T10 test fixes (the LEGACY ones); after the fixes `src/test/warehouse/warehouse` and `src/test/arch/`: 377 passed, 0 failed.
- `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck`: exit 0.
- `bun run --cwd apps/api check:conventions`: 0 error, 1 warn (R007 in `item-forecast.service.ts`, a file outside this diff).
