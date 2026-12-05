# Security review: item stock S7f, BE track (T16)

Skill: backend-security-review
Scope: apps/api (warehouse/transfer with internal/transfer.shared.ts, internal/transfer-item.shared.ts, internal/transfer-next-steps.shared.ts, warehouse/item-stock/outlet, warehouse/item-stock/condition, warehouse/item-stock/outlet-return, warehouse/item-stock/stock, outlet/outlet.service.ts, lib/item-stock-ledger.ts, with their tests; packages/shared warehouse/transfer and warehouse/item-stock/outlet schemas; diff b7684a3ac..HEAD; the migrations 20261205170727 and 20261205172115 are older than the diff base and were read for their CHECKs only)
Findings: F1 medium (a Kiriman difference is recorded before the first outlet receipt, S13, D12, AB35); F2 low (a Warehouse receipt step on a Kiriman answers 409 before the scope check, so an out-of-scope actor learns the slug, S05); F3 low, ARC decision (the Retur outlet next steps stay, but flow.md says S7f adds no outlet next step, BR16); F4 low (no test is named after AB35 or AB36, T11); F5 low (the outlet line condition has no database CHECK, D13); I1 to I5 info. No high finding.
Remediation: the orchestrator accepted F1 to F4 and rejected F5 (see "Dispositions and fixes"). The fixes of F1 to F4 are in commit `7548a2376`, test first. Every finding below keeps its original text as the record of the review; the disposition section is the current state.
Re-review: done on the fix commit `7548a2376` by the BE position (self-review, not the CODE gate). RED before the fix: 5 of 80 tests failed in the four affected transfer files (F1 three, F2 one, F3 one). GREEN after: 80 of 80. Then `bun run --cwd apps/api gate` exit 0, `test:serial` on transfer, item-stock, outlet, and lib exit 0 (2201 pass, 0 fail), `bun run --cwd packages/shared test` exit 0 (2996 pass), `bun run check:parity` exit 0. The fix adds no route, no dependency, no migration, no queue, and no environment variable. The scan result is in "Scan on the evidence commit". Baseline before this file existed: `security-quality: FAIL (0 finding(s), 1 evidence error(s))`, error `Evidence is missing backend-security-review`; no BSEC finding fired.
Status: PASS

Reviewer: BE position (team mode), session of 2026-12-06, an own review of own code (self-review BE, not the CODE gate). Base b7684a3ac (contract SHA), HEAD after the commit `refactor(transfer): s7f no outlet next step`. The probes ran in a scratch file outside the repository (`/private/tmp/claude-501/.../scratchpad/s7f-probe/probe.test.ts`, not committed). The test slot is flamboyan_s7f_be_test, Redis 6380 index 9.

## Step 0: ARC change before the review

Section result: done. The outlet receipt next step (RECEIVE "Terima di outlet") is removed from `transfer-next-steps.shared.ts` with the field `atOutletEnd`, which nothing used afterwards. `transfer.outlet-next-step.test.ts` now asserts that a Kiriman in transit has no step and no task for an outlet-only actor, and that the source Warehouse keeps its S7c1 steps (`RECEIVE "Catat penerimaan"` after the first outlet receipt). RED: 4 of 6 failed before the code change. GREEN: 6 of 6, then 102 of 102 in the six affected transfer files. Commit `67647f0ef`.

## Dispositions and fixes

Section result: F1 to F4 fixed in commit `7548a2376` (one commit for the group, test first); F5 rejected with evidence. Source of the dispositions: the orchestrator, 2026-12-06.

| Finding | Disposition | Fix | RED → GREEN |
|---|---|---|---|
| F1 medium | ACCEPTED, fixed | `recordResolution` refuses a Kiriman difference (`destination_outlet_id` set) while the transfer has no receipt row: 409 `STOCK_TRANSFER_STATE_INVALID`, before any write. The outlet receipt accepts a receipt of 0 on every line, as the first receipt only (ARC decision for a Kiriman that never arrives): it posts nothing, writes one ACCEPTED receipt row with no lines, and opens the difference step. A later all-zero receipt answers 400 `STOCK_TRANSFER_QUANTITY_INVALID`. | RED: the probe resolved instead of 409, and the receipt of 0 answered 400 (3 tests). GREEN: the probe answers 409 for LOSS and RETURN with no resolution row and no posting; after one receipt of 1 the call passes; receipt 0 then a loss of 10 approved leaves transit 0, outlet 0, source 10 (unchanged after Send), status COMPLETED; a replay of the receipt of 0 writes one row. |
| F2 low | ACCEPTED, fixed | `assertTransferSide` calls `assertWarehouseVisible` before it throws the 409 of a Warehouse step on a Kiriman. | RED: an actor scoped to another Warehouse got 409 on `POST /:slug/receipts`. GREEN: 404 for receipt save and receipt approve; the source scope still gets 409. |
| F3 low | ACCEPTED, fixed | Removed `atOutlet` from the SEND and CONFIRM_RETURN steps, its `reasonOf` branch, and its `myTasksWhere` branch. SEND and CONFIRM_RETURN are no step for a Retur (`source_kind` OUTLET). | RED: a Retur draft showed `SEND` with `can_act: true` to an outlet-only actor. GREEN: the Retur next-step test asserts no step and no task for the outlet actor and the destination user, before and after a recorded return. |
| F4 low | ACCEPTED, fixed | New test `AB35: GOOD moved to RETURN, then a Retur that the Warehouse receives short ...` in `transfer.outlet-return.test.ts`. AB36: the Kiriman case carries the tag in `transfer.outlet-shipment.test.ts`; the "Terima Retur Outlet" case already sits in `outlet-return.create.test.ts` under `describe(... AB36)`, so it is named, not duplicated. | These tests prove existing behavior, so they passed on first run (no RED). |
| F5 low | REJECTED | None. | n/a |

F5 rejection evidence: `docs/modules/warehouse/item-stock/data.md` → "## S7f" → "New CHECKs" states that the line rule per direction (a Kiriman carries GOOD only, a Retur carries RETURN only) needs the header, so the service enforces it (BR77, BR78). A CHECK on `stock_transfer_items` cannot read the header column, and the only writer is the service, which refuses before it writes (`assertOutletLines`, `assertReturLines`).

Note for ARC (not a finding): the receipt of 0 stores a fresh posting group id on its ACCEPTED receipt row. The CHECK `stock_transfer_receipts_accepted_check` requires a posting group on every ACCEPTED receipt, and a migration is outside this track. No foreign key reads that id, and no movement carries it. If ARC prefers a null group, a later migration must relax that CHECK.

## Routes reviewed

Section result: 34 route registrations gated; no finding on a missing key.

- Transfer, 26 registrations (`transfer.route.ts`), of which 12 changed in S7f: `GET /` and `GET /:slug` (`requireAnyPerm` with the outlet read key), `POST /`, `PUT /:slug`, `/cancel`, `/reservation-reductions`, `/send`, `/resolutions/:id/confirm` (each `requireAnyPerm(Warehouse key, outlet key)`), `POST /:slug/outlet-receipt`, `GET /outlet-warehouse-options`, `GET /outlet-item-options` (`requirePerm(outlet:item-stock:transfer)`). Every other registration keeps `requirePerm` or `requireAnyPerm` first. Every POST/PUT has `forbidActAs` and `transferBodyLimit`.
- Outlet item stock, 8 registrations (`outlet.route.ts`): list, options, report (`limitTableReports`), card, adjust, condition create, condition detail, condition reverse. Each has its own key, `validate`, and the limiters of the item stock routes. Each write has a 16 KB `bodyLimit`.
- Retired: `outlet-return.service.ts` `create` answers 409 `STOCK_OUTLET_RETURN_RETIRED` before any lock (BR83). The route keeps its key and `validate` first, so an unauthorized caller gets 401 or 403.
- No public route, no integration route, no new dependency, no new environment variable, no job, and no queue in the diff (BR87). `bun run check:audit` is not needed.

## Business rules without a test (checklist 0)

Section result: no gap found, one naming gap (F4).

BR76 to BR87 each name at least one test (`s7f.races.test.ts`, `transfer.outlet-shipment.test.ts`, `transfer.outlet-return.test.ts`, `outlet.*.test.ts`, `outlet-return.create.test.ts`, `ledger` tests). The abuse cases AB37 and AB38 are named in `s7f.races.test.ts`. AB35 and AB36 have tests under the names AC153, AC154, AC148, AC152, and AC158, with no test named after them (F4).

## Findings

Section result: 5 findings (1 medium, 4 low) and 5 informational notes. F1 to F4 are fixed and F5 is rejected (see "Dispositions and fixes"). The text of each finding below is the original record.

### F1 medium: a Kiriman difference is recorded before the outlet received anything (S13, D12, AB35, BR77)

Location: `transfer.service.ts:992` (`recordResolution`), with the next-step condition in `transfer-next-steps.shared.ts` (`RECEIVE` is open for an outlet end only from the first outlet receipt).

The next-step table hides "Catat penerimaan" for a Kiriman until `receipts.length > 0`, but the service has no such check. Probe P1: the source Warehouse user (keys `warehouse:transfer:receive` and `warehouse:transfer:send`) records a LOSS of the whole 10 on a Kiriman in transit, with no outlet receipt. The call answers success. A later outlet receipt of 1 answers 400 `STOCK_TRANSFER_QUANTITY_INVALID`, because the free difference is 0.

Risk: the Warehouse that sent the goods writes off or returns the whole Kiriman with a second Warehouse user (the loss approval) and no outlet involvement. The outlet can then not record what it holds. This weakens the control of AB35 ("the Warehouse counts the receipt and records a loss for a difference"). S7c1 has the same shape on the destination side, but there the destination Warehouse is the receiver; here the recorder is the sender.

Proposed fix: in `recordResolution`, when `locked.destination_outlet_id !== null` and the transfer has no receipt row, throw 409 `STOCK_TRANSFER_STATE_INVALID` ("Selisih Kiriman ke outlet dicatat setelah outlet menerima"). Test first: a Kiriman in transit, record a LOSS, expect 409 and no resolution row; after one outlet receipt the same call passes. ARC decision needed for a Kiriman that never arrives: the outlet receipt refuses 0, so such a Kiriman has no path to close. Options: (a) allow `received_qty: 0` on a line when the receipt has another line above 0; (b) keep the new guard and let the Warehouse cancel by an `ARC`-approved rule after a set time. Confidence: the intent is [Kemungkinan Besar] (the code comment and flow.md say "from the first outlet receipt"); the path for a lost Kiriman is [Menebak].

### F2 low: a Warehouse receipt step on a Kiriman answers 409 before the scope check (S05, API1)

Location: `internal/transfer.shared.ts:140` (`assertTransferSide`, the `mode === "warehouse"` branch).

Probe P2: an actor with `warehouse:transfer:receive` and `warehouse:transfer:approve-receive`, scoped to a Warehouse that is neither end of the Kiriman, calls `POST /:slug/receipts` and `POST /:slug/receipts/:id/approve`. A missing slug answers 404. The Kiriman answers 409 `STOCK_TRANSFER_STATE_INVALID`. The detail of the same slug answers 404 for this actor.

Risk: an out-of-scope actor learns that a document number exists and that it goes to an outlet. Document numbers are sequential (`trf-YYYYMM-NNNNN`). The leak is small and gives no data. S05 asks for 404.

Proposed fix: in the `warehouse` branch, call `assertWarehouseVisible(locked, actor)` first for an actor without the outlet key, then throw the 409. Test first: the probe call must answer 404 for the out-of-scope actor and 409 for an actor with the scope of the source Warehouse.

### F3 low, ARC decision: the Retur outlet next steps stay (BR16)

Location: `internal/transfer-next-steps.shared.ts:124` and `:166` (`atOutlet` on SEND and CONFIRM_RETURN), `reasonOf` (`atOutlet`), and `myTasksWhere` (the `step.atOutlet` branch).

`flow.md` → S7f delta → "My tasks" says S7f adds no next step for the outlet side, because the shared roles have no outlet role and the task link opens the Gudang page. The task text of step 0 removes only the Kiriman receipt step. Probe P4: a Retur draft with Dipesan above 0 still shows `SEND "Kirim barang"`, peran "Staf Gudang", `can_act: true` to an outlet-only actor, and `my_tasks` lists it. The same link problem applies.

This is not a security hole. It is a mismatch between the rule and the code. Proposed fix, if ARC wants no outlet step at all: remove `atOutlet` from SEND and CONFIRM_RETURN, its branch in `myTasksWhere`, and its `reasonOf` case, and adjust the Retur next-step cases in `transfer.outlet-return.test.ts` and `transfer.my-tasks.*`. If ARC wants the Retur steps, change the sentence in `flow.md`. Confidence: [Menebak] about the ARC intent; the mismatch itself is [Pasti].

### F4 low: no test is named after AB35 or AB36 (T11)

The abuse-case table lists AB35 "service test + QA" and AB36 "service test". The tests that cover them are named AC153, AC154, AC160 (the move, the reason, the log row), AC148, AC152 (the route check), and AC158 (the retired receipt). T11 asks for one test per row. Proposed fix: add one thin test named `AB35 ...` (a GOOD to RETURN move needs a reason, writes a log row, and the RETURN balance is not Tersedia for a GOOD draft) and one named `AB36 ...` (a Kiriman to an unsupplied outlet and a new "Terima Retur Outlet" both refuse and change no balance), or rename the covering tests to carry the AB tag.

### F5 low: the outlet line condition has no database CHECK (D13)

`stock_transfers_outlet_item_check` fixes ITEM and FG for an outlet end. The rule "a Kiriman carries GOOD only, a Retur carries RETURN only" lives in the service (`assertOutletLines`, `assertReturLines`, before any lock). The line table has no column that names the direction, so a plain CHECK cannot hold it. Proposed fix: accept with the reason "a cross-table rule; the only writer is the service, which refuses before it writes", or add a constraint trigger on `stock_transfer_items`. ARC decides; the migrations are outside this diff.

### Informational notes (no action)

- I1: the outlet keys cover all outlets (BR85). An actor with `outlet:item-stock:read` reads every transfer with an outlet end, and an actor with `outlet:item-stock:transfer` acts on every Retur and every outlet receipt. This is the decided design, not a finding. The probe P3 shows the limit: an outlet reader gets 200 on a Kiriman, 404 on a Warehouse to Warehouse transfer, 403 on print, and the list shows no Warehouse to Warehouse row.
- I2: one actor with both `warehouse:transfer:send` and `outlet:item-stock:transfer` can create, send, and receive a Kiriman (the send approval still bars the preparer, BR6). The outlet receipt has no approval by design (design Q4). The loss approval bars every receipt checker (BR17), including an outlet actor.
- I3: the outlet receipt service has no duplicate `item_id` guard. The route schema refuses it (`RequestStockTransferOutletReceiptSchema`), and the CHECK `received + returned + lost + pending <= sent` stops a direct call that oversubscribes a line, with a 500 instead of a 400. Defense in depth only.
- I4: a Retur send runs under a frozen destination Warehouse by decision (ARC decision 3, AC113). A reader may expect the freeze to stop it.
- I5: `outletWarehouseOptions` and `outletItemOptions` answer to any holder of the outlet transfer key for any outlet. Both are bounded (`take` 500 and a schema maximum of 100) and carry names and quantities only.

## Authorization and scope (S01, S05)

Section result: pass, with F2 and F3.

- Every changed route keeps its key first (BSEC001). The two-key routes (`requireAnyPerm(Warehouse key, outlet key)`) rely on the service: `assertWarehouseKey` and `assertOutletKey` (create) and `assertTransferSide` (every step). The outlet key alone answers 403 on every Warehouse step (create, edit, cancel, reduce, send, confirm: `transfer.outlet-shipment.test.ts`, AC161). A Warehouse key without the outlet key answers 403 on a Retur step and on the outlet receipt, and 404 when no Warehouse end is in its scope.
- Scope reads the token, not the body (S10). A new source outside the scope answers 400 before any lock, as in S7c1.
- Reads: `transferVisibleWhere` joins the Warehouse scope with the outlet end only for an actor with the outlet read key. The detail, the list, and `my_tasks` all use it. Print keeps `transferScopeWhere`.
- IDOR on slugs: a Retur slug, a Kiriman slug, and an outlet slug all resolve through the locked row; an unknown slug is 404. The outlet document routes find a document by `outlet_id IS NOT NULL`, so a Warehouse document slug is 404 there, and the Warehouse routes exclude outlet documents (`warehouse_id: { not: null }`, `documentNotFound`).
- Side check by key (S05 side check): `assertTransferSide` ends: the step table `STEP` fixes side, key, and `ends` (`warehouse`, `outlet`, or dual) per step. The outlet receipt on a Warehouse to Warehouse transfer is 404. A Warehouse step on a Kiriman destination is 409 (F2 notes its order).
- An outlet-only actor on Warehouse transfers: the list and detail show no Warehouse to Warehouse row; `warehouse-options`, `item-options`, and print answer 403 (probe P3).

## SQL and N+1 (D04, D05, D09, D10)

Section result: pass.

Every raw query is a tagged template or `Prisma.sql` (`keySql`, `outletItemOptionRows`, `lockTransfer`, `lockItemStockOutlets`, `freeDifferenceTransferIds`). `Prisma.raw` appears only in `carry.service.ts` (an old file with code constants). The ledger predicate `warehouse_id IS NOT DISTINCT FROM ...` binds both ids. No `await` in a loop over rows in the new code: the list loads the ends with `END_INCLUDE` in one query, the held ids and the opnames in one query each, and the options use one query. `take` has a maximum in each query schema (`zListTake`, 500, 100, and a fixed 500 for the Warehouse options). The report counts first and caps with `assertReportSize`.

## Input (H02, H03, S06)

Section result: pass.

Every body goes through `validate("json", ...)`. The outlet adjust schema is a strict object with no `notes` and no condition. The ends of a draft pass `validateStockTransferEnds`, and the lines `validateStockTransferLines`. Strings carry maximums and quantities carry ranges (`ITEM_STOCK_QTY_MAX`). Every write route has a `bodyLimit` (16 KB on the outlet routes).

## Fraud and integrity (S10 to S19, D12 to D14)

Section result: pass, with F1.

- Server fields: the actor, the status, the version, the document numbers, the posting time, and the document dates come from the server. The Retur `sent_qty` equals the reserved quantity, not a client value.
- Idempotency (S11): the outlet adjust, the condition create and reverse, and every transfer step carry `idempotency_key` with a scope per actor. The outlet scopes differ from the Warehouse scopes (`OUTLET_ITEM_ADJUST:`, `OUTLET_ITEM_CONDITION:`, `OUTLET_ITEM_REVERSE:`, and the operation `OUTLET_RECEIPT`). A replay logs nothing a second time.
- State changes: `transition` is a conditional write with a version guard. A stale version answers 409 `STALE_VERSION`. The posted documents have no update or delete path (the condition document changes only `status` and `version` on reverse, under a guard).
- Locks follow the documented order: the transfer row, the Warehouses `FOR SHARE`, the outlets `FOR SHARE` (`lockOutlets`, `lockItemStockOutlets`), the items, then the balances. Every caller that posts at an outlet key locks the outlet first (create and edit through `lockAndCheckReturEnds`, send, cancel, reduce, outlet receipt, Retur difference). The outlet soft delete locks the row `FOR UPDATE` and refuses with a balance or an open transfer.
- Database constraints: `item_stock_balances_one_location_check`, `..._outlet_condition_check`, `..._outlet_reserved_check`, the movement and document equivalents, and the four `stock_transfers_*` CHECKs (see F5 for the one that is missing).
- Activity log (S02): every new mutating handler writes one row on the first success. User text (reason, SKU, outlet slug) passes `withoutControlChars` (S26, L139).

## AB35 to AB38

| Case | Control found | Evidence | Result |
|---|---|---|---|
| AB35 Theft hidden as outlet return | A move GOOD to RETURN needs the return key, a reason, and writes a log row; RETURN is not Tersedia for a GOOD draft; the Warehouse counts the receipt and records a loss for a difference. The accepted risk (no approval, round 3, Q1) stands. | `outlet.condition.test.ts` (AC153, AC154, AC160); F1 weakens the Warehouse count on a Kiriman; F4 for the test name | open: F1, F4 |
| AB36 Phantom outlet stock | The route check reads `outlet_warehouses` after the locks at create, edit, submit, and send (BR77, BR79); no outlet to outlet; a new "Terima Retur Outlet" answers 409 before any lock (BR83) | `transfer.outlet-shipment.test.ts` AC148; `transfer.outlet-return.test.ts` AC152; `outlet-return.create.test.ts` AC158 | pass; F4 for the test name |
| AB37 Double receipt at an outlet | One receipt per version and per idempotency key; the document row is locked first; six parallel receipts of the whole 5 post once; six identical retries post once | `s7f.races.test.ts` AB37 | pass |
| AB38 Reservation race at an outlet | The ledger locks the balance rows in key order and refuses a reserve above Tersedia; two drafts of 3 against RETURN 4 give one draft and one `STOCK_INSUFFICIENT`; Dipesan stays 3; a held balance row makes both wait | `s7f.races.test.ts` AB38 | pass |

## Coverage (owasp.md)

- Idempotency: not found: the outlet adjust, the condition create and reverse, and each transfer step carry a key with an actor scope and a stored `request_hash`; replay, conflict, and parallel tests exist (`outlet.adjust.test.ts`, `outlet.condition.test.ts`, `transfer.outlet-shipment.test.ts`, `s7f.races.test.ts`).
- Race conditions: not found: locked check-then-act in one transaction with the outlet lock in the documented order, plus CHECKs; parallel and held-lock tests exist (AB37, AB38, `s7f.races.test.ts`).
- N+1: not found: hand review of the list, detail, options, and report paths; one query per relation, no loop over rows. ERP has no statement-count helper (T09).
- A01 Access control / API1 / API5 / API7: found: F2 (409 before the scope check) and F3; the side check and the 404 for out-of-scope slugs hold otherwise. API7: no outbound request in the diff. Tenant isolation: n/a (S09).
- A02 Misconfiguration / API8: not found: `bodyLimit` on every write route, no CORS or header change, no debug route.
- A03 Supply chain: n/a: the diff adds no dependency.
- A04 Cryptography: n/a: no secret, token, or key code in the diff.
- A05 Injection: not found: tagged-template SQL only, sorts from enums, the activity log strips control characters from user text.
- A06 Insecure design / API6: found: F1 (a difference recorded by the sender before the receiver acts). The abuse-case walk is below.
- A07 Authentication / API2: n/a: the diff changes no login, token, or session code. The routes use the same `authenticate` middleware.
- A08 Data integrity: not found: the activity log on every mutation, no update or delete path on posted rows, the CHECKs of F5's note; F5 for the missing line-condition CHECK.
- A09 Logging and alerting: not found: one log row per first success, no secret in the text; the alerting gap has no rule.
- A10 Exceptional conditions: not found: `AppError` subclasses only; `integrityError` is a 500 with a fixed text for a broken row.
- API3 Object properties: not found: strict bodies, mapped response DTOs, no client-set owner or status.
- API4 Resource consumption: not found: `take` maximums, array maximums, the report cap, the 16 KB body limit. The gap of S22 (no `statement_timeout`) is unchanged.
- API9 Inventory: not found: no public or integration route is added (BR87).
- API10 Third-party APIs: n/a: the diff calls no third-party API.

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST /outlet/adjust | ok (strict body, server actor) | ok (key) | ok (403 read key) | n/a (key covers all outlets, BR85) | ok (422, `STOCK_INSUFFICIENT`) | n/a | n/a |
| POST /outlet/condition, /:slug/reverse | ok | ok | ok | n/a (BR85) | ok (whole qty above 0, Sisa check) | ok (second reverse 409) | n/a |
| POST /transfer, PUT, cancel, reduce, send (Kiriman and Retur) | ok | ok | ok (outlet key alone 403) | ok (404 and 400) | ok | ok (state 409) | n/a |
| POST /transfer/:slug/outlet-receipt | ok | ok (key and version) | ok (403 Warehouse key) | ok (404 for a Warehouse to Warehouse transfer) | ok (free difference) | ok (IN_TRANSIT only) | n/a |
| POST /transfer/:slug/resolutions (difference of a Kiriman) | ok | ok | ok | ok (source scope) | ok | 🔴 F1: allowed before any outlet receipt | n/a |
| POST /transfer/:slug/receipts, /approve (on a Kiriman) | ok | ok | ok | 🟡 F2: 409 before the scope check | ok | ok | n/a |
| GET /outlet/report | ok | n/a | ok | n/a | ok (cap) | n/a | ok (shared CSV serializer) |

## Commands and exit codes

- `bun run team:whoami`: exit 0 (mode team, positions SA, ARC, BE, FE, QA).
- `bun run --cwd apps/api test src/test/warehouse/transfer/transfer.outlet-next-step.test.ts`: exit 1 before the code change (4 fail, 2 pass), exit 1 twice for two test fixes, then exit 0 after.
- Six affected transfer files (`outlet-next-step`, `my-tasks.service`, `my-tasks.routes`, `outlet-list`, `outlet-shipment`, `outlet-return`): exit 0, 102 pass, 0 fail.
- `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck`: exit 0.
- The probe file (scratch, outside the repository): exit 0, 4 pass; its output is the basis of F1, F2, F3, and I1.
- `bun run check:security -- --base 544e00c24 --head HEAD`: baseline exit 1 (`Evidence is missing backend-security-review`, 0 findings). The run on the evidence commit is below.
- Continuation, RED: `bun run --cwd apps/api test:serial` on `transfer.outlet-shipment`, `transfer.outlet-return` (exit 1, 5 fail, 64 pass).
- Continuation, GREEN: the same two files plus `transfer.outlet-next-step` and `transfer.outlet-list` (exit 0, 80 pass, 0 fail), after one fix of the receipt of 0 (the CHECK `stock_transfer_receipts_accepted_check`, exit 1 once before).
- `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate`: exit 0 (conventions 0 error, arch 80 pass, typecheck clean).
- `bun run --cwd apps/api test:serial src/test/warehouse/transfer src/test/warehouse/item-stock src/test/outlet src/test/lib`: exit 0, 2201 pass, 0 fail.
- `bun run --cwd packages/shared test`: exit 0, 2996 pass, 0 fail.
- `bun run check:parity`: exit 0 (0 error, 1 existing warn on the web folder of `outlet/item-stock`).

## Scan on the evidence commit

First launch: after commit `ca8158ee7` (the first version of this file, with open findings), `bun run check:security -- --base 544e00c24 --head HEAD` printed `EVIDENCE Evidence must contain exact Status: PASS` and `security-quality: FAIL (0 finding(s), 1 evidence error(s))` (exit 1). The scan found no BSEC finding. That one error was correct while F1 to F5 were open.

Continuation launch (fixes and the final evidence): after commit `0af55831b` (the dispositions and `Status: PASS`), `bun run check:security -- --base 544e00c24 --head HEAD` printed `security-quality: PASS (159 changed files, 2 security scope(s))` (exit 0). The later commit that wrote this sentence changes this file only; its scan is in the worker report.
