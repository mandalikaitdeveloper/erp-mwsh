# Security review: be track of po-arrival-document-open-po

Date: 2026-12-10
Branch: bugfix/po-arrival-document-open-po-be
Diff: `git diff 5cd020597..HEAD -- apps/api` (T7 d57ac2ef0, T8 a68c3a403, T9 98d6a0792, T28 94695d907, T26 fa005c65b, T10 8d837e501)
Context (read only): contract migration 98f949e73
Position: BE
Checkpoint: T11 of docs/plans/2026-12-10-po-arrival-document-open-po.md

Scope: apps/api (qc/incoming, qc/attachment, qc/internal, purchase/tracking, purchase/internal, forecast/rm, forecast/discontinue, forecast/internal, lib/activity-logger.ts)
Skill: backend-security-review
Findings: 5, all Low. Severity count: High 0, Medium 0, Low 5. Fixed: BE-SEC-01, BE-SEC-02, BE-SEC-03. Risk accepted: BE-SEC-04, BE-SEC-05. Open verification item: 1 (not counted as a finding), by design.
- BE-SEC-01 Low: user text in activity log without control character stripping (S26, L139). `apps/api/src/modules/application/qc/incoming/incoming.controller.ts:66` and `:33`.
- BE-SEC-02 Low: hand-thrown 500 with a custom code (E rule: never throw a 500 by hand). `apps/api/src/modules/application/qc/internal/qc.shared.ts:371`.
- BE-SEC-03 Low: payload cap counts UTF-16 units, not bytes, so the 16 KiB rule in api.md is not met exactly. `apps/api/src/modules/application/qc/incoming/internal/incoming-multipart.shared.ts:19` and `:65`.
- BE-SEC-04 Low: a crash between the object `put` and the discard leaves objects with no attachment row (no sweep). `apps/api/src/modules/application/qc/incoming/incoming.service.ts:872` and `:1049`.
- BE-SEC-05 Low: the whole multipart body (up to 101 MiB) is buffered per request before any part check, so parallel requests multiply memory. `apps/api/src/modules/application/qc/incoming/internal/incoming-multipart.shared.ts:58`.
Remediation: commit de3d2aa14 (`fix(api): strip control characters, internal 500, byte payload cap (security review)`). BE-SEC-01, BE-SEC-02, and BE-SEC-03 are fixed, each test first. BE-SEC-04 and BE-SEC-05 are risk accepted with a reason. The open verification item is by design. See each finding below.
Re-review: after the fix, BE re-checked the following.
- Activity log lines of this branch: the receive, the refused create, and the tracking arrival log only slugs, counts, stages, and the SJ number. The SJ number now passes through `withoutControlChars`. The cancel, correct, handover, issue, and attachment reasons were already in the base commit; this branch adds no such line.
- `receivedSjOf` has two callers (`qc.shared.ts` lot reference, `handover.service.ts` print data). Both are unchanged. No test asserted `QC_SJ_DATA_MISSING`.
- Both multipart routes read the payload through `readMultipartPayload`, so the byte cap covers the receive and the arrival.
- Tests: `bun run --cwd apps/api test src/test/qc src/test/purchase src/test/inventory/fg` gave 2685 pass, 0 fail. Typecheck, `check:conventions`, `check:arch`, and `check:parity` pass. The orchestrator runs `check:security`.
Status: PASS

## Scope of the walk

Routes reviewed: 3 mutating routes in scope and their siblings in the same modules.
- POST `/api/app/qc/incoming/:slug/receive` (multipart, `qc.incomingReceive`). Route: `incoming.route.ts:97` to `:104`.
- POST `/api/app/purchase/tracking/:poSlug/shipments/:shipmentSlug/arrival` (multipart, `purchase.trackingRead` and `trackingWrite`). Route: `tracking.route.ts`, `multipartFilesBodyLimit()` at the arrival route.
- DELETE attachment (`attachment.service.ts` `remove`, lines 245 to 275), with the `lockOwnerVersion` call at `attachment.service.ts:251`.
- Sibling routes of `qc/incoming` and `qc/attachment` were not walked route by route in this launch. The create handler is refused by design (ARRIVAL_VIA_TRACKING). Walk the sibling routes in the next launch.
- Forecast readers: `rm-forecast.read.shared.ts`, `discontinue.service.ts`, `material.service.ts`.

## Findings detail

### BE-SEC-01 Low: user text in the activity log (S26, L139)

- Path: `apps/api/src/modules/application/qc/incoming/incoming.controller.ts:66` (receive log). The same controller logs user text at `:33` (refusal log of create).
- Evidence: the receive log writes `SJ ${incoming.sj_number ?? "-"}` into the description. `sj_number` comes from the request. The schema trims it and limits it to 100 characters (`packages/shared/src/qc/incoming/incoming.schema.ts:214`). It does not remove control characters. `apps/api/src/lib/activity-logger.ts` does not strip them either (`describeFor`, line 36). Scenario: a receive with `sj_number` set to a value that contains a line break writes a multi-line activity description. A reader of the activity log sees forged lines. React escapes the text in the UI, so there is no script execution. The impact is log integrity.
- Fix: strip control characters (`\u0000` to `\u001f`, `\u007f`) from the SJ value in every log line of this controller (L139). Or move the SJ value out of the description into the change row. Add a test with a line break in `sj_number`.
- Disposition: ACCEPTED and fixed.
- Remediation: `withoutControlChars` moved to `apps/api/src/lib/log-text.ts`. Both `incoming.controller.ts` log lines (refused create and receive) use it. `paired-rm.controller.ts` imports it and re-exports it for `fg.controller.ts`. Tests: `incoming.security-review.test.ts` (two cases, red first), `lib/log-text.test.ts`.

### BE-SEC-02 Low: hand-thrown 500 (errors rule: never throw a 500 by hand)

- Path: `apps/api/src/modules/application/qc/internal/qc.shared.ts:371` (`receivedSjOf`).
- Evidence: `new AppError("Nomor atau tanggal SJ penerimaan tidak tersimpan. Hubungi administrator.", 500, "QC_SJ_DATA_MISSING")`. The message leaks no data, so this is not a leak. The rule in `.agents/skills/backend-dev-flow/references/errors.md:27` forbids a hand-thrown 500. The helper is called from read paths (`toLotReference`, `handover.service.ts` `printData`), so a broken row makes those responses fail with 500. This is an availability effect, not a data exposure. The CHECK `qc_incomings_sj_after_receipt_check` makes the state unreachable for received incomings.
- Fix: throw a plain `Error` after `logger.error` with the incoming id, and let `errorHandler` render the generic 500. Or record a documented exception to the rule with the owner's approval.
- Disposition: ACCEPTED and fixed.
- Remediation: `receivedSjOf` throws a plain `Error` with an internal message. The guard stays. `errorHandler` logs it once and answers the generic 500. No test asserted the old code, so none changed. Test: `qc.shared.received-sj.test.ts` (red first). The `logger.error` call is not added: `errorHandler` already logs the error.

### BE-SEC-03 Low: payload cap unit differs from api.md

- Path: `apps/api/src/modules/application/qc/incoming/internal/incoming-multipart.shared.ts:19` and `:65`.
- Evidence: the check is `payloadText.length > PAYLOAD_MAX_CHARS` (16 * 1024). `length` counts UTF-16 code units. `docs/modules/qc/arrival-document/api.md:43` says "at most 16 KiB". For text with 3-byte characters, the payload can reach about 48 KiB of bytes. The body is still capped by `bodyLimit` (101 MiB), so the risk is small.
- Fix: check `new TextEncoder().encode(payloadText).byteLength` or `Buffer.byteLength(payloadText)` against 16 * 1024 before `JSON.parse`. Add a test with a 16 KiB-plus multi-byte payload.
- Disposition: ACCEPTED and fixed.
- Remediation: `readMultipartPayload` checks `Buffer.byteLength(payloadText, "utf8")` against 16 KiB before `JSON.parse`. The constant is now `PAYLOAD_MAX_BYTES`. The receive and the arrival share this reader. Test: "BE-SEC-03: a payload of 16 KiB + 1 byte in multibyte characters is refused with 422" (red first), plus a boundary case at exactly 16 KiB that passes the size check.

### BE-SEC-04 Low: objects with no row after a crash

- Path: `apps/api/src/modules/application/qc/incoming/incoming.service.ts:872` (store) and `:1049` (discard after a replay or a failure).
- Evidence: the replay lookup runs before the store (`:869` for the lookup, `:872` for the store). The code does not store on a replay. Losers of a parallel identical race store objects and discard them in the same request (`:1049`, and the `.catch` after `settleMutation`). Nothing is durable until the transaction commits. If the process stops between `put` and discard, the objects stay in storage with no attachment row. The objects are not reachable from the app. The cost is storage only.
- Fix: add a sweep job for `qc-attachments/incoming/` keys with no `qc_attachments` row and an age above one day. Or accept the risk with a documented owner decision.
- Disposition: RISK ACCEPTED. The same design as the arrival. `docs/modules/qc/arrival-sj-document/api.md` accepts it as "accepted low risk" (README → Clarifications). No sweep job is in scope.
- Remediation: none in code. The objects are not reachable from the app, and the cost is storage only.

### BE-SEC-05 Low: memory per request before the part checks

- Path: `apps/api/src/modules/application/qc/incoming/internal/incoming-multipart.shared.ts:58`.
- Evidence: `parseBody({ all: true })` buffers every part, up to 100 MiB plus 1 MiB (`multipartFilesBodyLimit`). The unknown-part check and the payload checks run after the buffer exists. The route needs `requirePerm`, so only a permitted actor reaches it. Parallel requests from permitted actors multiply the memory. The control matches the existing upload pattern.
- Fix: accept the risk with a note in the module doc, or add a per-actor concurrency limit for multipart writes. A streaming parser is a larger change.
- Disposition: RISK ACCEPTED. The same buffering as the existing arrival route. The request body is capped by `bodyLimit` (101 MiB) before the parse (S06, S22). A streaming parser is out of scope.
- Remediation: none in code.

## Open verification item (not counted)

- `apps/api/src/modules/application/qc/incoming/internal/incoming-arrival-lock.shared.ts:33`: when Redis fails, `withArrivalLock` continues without the lock. Identical parallel arrivals then depend on the database for one effect. I did not verify the database key path for that case in this launch. Verify in the next launch with the RW-SF3 test and a Redis outage test.
- Disposition: BY DESIGN. `docs/modules/qc/arrival-sj-document/api.md` states: "A Redis outage does not stop the command: the transaction stays the authority." The transaction locks the PO and the shipment and checks the replay and `arrived_on` again (D12, D14).

## Checked, no issue

- Authorization: the receive route runs `requirePerm(qc.incomingReceive)` before `validate("param")`, `multipartFilesBodyLimit()`, and the handler (`incoming.route.ts:97` to `:104`). The tracking arrival runs both `trackingRead` and `trackingWrite` before `multipartFilesBodyLimit()`. The body is bounded before it is parsed (S06, S22).
- PO category before any file read (api.md order, step 2): the receive calls `assertReceiveCategory` (`incoming.service.ts:854`) before `readArrivalFiles` (`:855`). The arrival calls `findArrivalPo` (`tracking.service.ts:839`), which runs `assertArrivalAccess`, before `readArrivalFiles` (`:841`).
- Part allow-list: `readMultipartPayload` refuses unknown parts with 422. A file in the `payload` part, or a text value in a file part, is refused by `filesOf`.
- Content type: `assertDocumentFile` (`apps/api/src/lib/document-file.ts:32`) checks the magic bytes and requires them to match the declared MIME. The declared MIME alone is not enough.
- Size caps: 50 MB per file, 100 MB per request, and 5 files for receive (`checkReceiveSjFiles`), all checked before any byte is read.
- Idempotency hash: `receiveSjHash` adds the SJ number, the SJ date, and the SHA-256 digest of each new file (S11). The hash keeps the incoming `slug` (`incoming.service.ts:860`).
- Replay: a replay returns the stored result. A replay of a changed payload gives a conflict. The replay lookup runs before the store (`:869` lookup, `:872` store), so a plain replay stores nothing (see BE-SEC-04 for the race path).
- Race, receive: `lockPurchaseOrder` then `lockIncoming` (`FOR UPDATE`), then the concurrent replay check (`:879`), then the `expected_version` and `expected_po_version` checks, then the status check `AWAITING_RECEIPT` (`:881`). The SJ number and date are written under the lock (`:895`). The count of active SJ files runs after the insert, under the lock (`:902`). A concurrent identical request that committed first returns the winner's result.
- Race, attachment delete (BR5): `lockOwnerVersion` takes `FOR UPDATE` on the owner row (`attachment.service.ts:251`). The status check (`:259`) and the BR5 count (`:262`) run under the same lock as the receive. The AB5 test exists.
- Tracking title: `Surat Jalan ${sjNumber}` is capped at 120 characters (`createIncomingAttachments`). It is stored as text and rendered by React. The diff has no export path for attachment titles. If an attachment export is added, S18 applies.
- Null SJ on arrival: `sj_number` and `sj_date` are nullable. The title falls back to the incoming number. The receive requires both values (`:886` to `:892`).
- Forecast SQL: `uncountedReceiptsCte` and `FORECAST_OPEN_QTY` use `Prisma.sql` tagged templates. The only `Prisma.raw` value is the constant `"scoped_items"`. The CTE filters on `lot.po_item_id IN (SELECT id FROM scoped_items)`, so it is scoped to the page ids. `loadQcRmStock` (`forecast.stock.shared.ts:99`) uses a tagged template with `Prisma.join`. No `$queryRawUnsafe` and no `Prisma.raw` with request input.
- N+1: `getLoss` handles one FG per call, and `loadMaterialRows` runs each read once for all RM ids. No `await` inside a loop over rows.
- Error leakage: `ValidationError` details carry field paths and fixed messages only. Zod issue text is mapped to the message field. No Prisma text reaches the client.
- Integrity (S13): the receive writes only in `AWAITING_RECEIPT`. Posted receipts, lots, and postings are not edited by the diff. The `sj_document_required` flag is set by the receive, under the lock.
- Server-computed fields: the receive takes ids, quantities, dates, and text only. The actor, the status, the receipt number, and the timestamps come from the server.

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST `/qc/incoming/:slug/receive` | ok (server computes status, actor, receipt) | ok (key and hash, race path in BE-SEC-04) | ok (`requirePerm`, PO category before file read) | ok (identity lookup, category check, 404 for unknown slug) | ok (positive quantities, schema range) | ok (status check under lock) | ok (magic bytes, size caps, BE-SEC-03 unit note) |
| POST `/purchase/tracking/.../arrival` | ok (server computes totals) | ok (`withArrivalLock` plus replay; open item for Redis outage) | ok (two `requirePerm`, `findArrivalPo` before read) | ok (PO lookup by slug and category) | ok | n/a (arrival creates AWAITING_RECEIPT) | ok (magic bytes, size caps) |
| DELETE attachment (BR5) | ok (server reads status) | ok (`delete_idempotency_key` and hash) | ok (`authorizeOwner` `write`) | ok (`ownerFk` scope, 404) | n/a | ok (status must be `AWAITING_RECEIPT`) | n/a |

## Coverage (owasp.md)

- Idempotency: found: BE-SEC-04 (race path leaves objects on a crash; no durable record). not found: receive and arrival keys cover the payload and file digests; replay stores nothing; conflict on a changed payload. n/a: none.
- Race conditions: not found: receive uses `FOR UPDATE` on the incoming row, version checks, and a concurrent replay check. Attachment delete uses `FOR UPDATE` on the owner row. Open item: arrival lock fail-open on Redis outage (not counted).
- N+1: not found: `getLoss` and `loadMaterialRows` run one query per read. `createManyAndReturn` inserts all attachment rows in one statement.
- A01 Access control / API1 / API5 / API7: not found: `requirePerm` on both multipart routes before body parsing. Scope checks return 404. The arrival PO lookup applies the category filter. No user-supplied URL. Tenant isolation: n/a (S09).
- A02 Misconfiguration / API8: not found: `bodyLimit` on both multipart routes. Header values carry no user text in this diff. Gap: the payload cap unit (BE-SEC-03).
- A03 Supply chain: n/a: the diff adds no dependency. `check:audit` was not run in this launch.
- A04 Cryptography: n/a: the diff adds no secret, key, or token handling. Storage keys are random (`crypto.randomUUID`).
- A05 Injection: not found: all forecast SQL is `Prisma.sql` with constant identifiers. Log injection in the activity log: BE-SEC-01.
- A06 Insecure design / API6: not found: the receive posts a stock HOLD only under the lock. Abuse-case walk done (table above).
- A07 Authentication / API2: n/a: no change to login, refresh, or tokens in this diff.
- A08 Data integrity: not found: posted rows are not edited. Attachment rows are tombstones on delete. Gap: no outbox (J02), outside this diff.
- A09 Logging and alerting: found: BE-SEC-01 (user text in the activity description). not found: no secret reaches the audit payload. The receipt payload carries SJ number and date, slugs, and document types only, with no file names.
- A10 Exceptional conditions: found: BE-SEC-02 (hand-thrown 500). not found: multipart parse errors map to 400 (`Badan multipart tidak valid`). Validation errors map to 422 with fixed messages.
- API3 Object properties: not found: the schemas take only request fields. Server-computed fields are not accepted from the client.
- API4 Resource consumption: found: BE-SEC-05 (memory per request before part checks). not found: 5 files per request, 50 MB per file, 100 MB per request, 16 KiB payload (unit note BE-SEC-03).
- API9 Inventory: n/a: the diff adds no route outside `/api/app/*`. Integration routes unchanged.
- API10 Third-party APIs: n/a: the diff adds no outbound call. S3 `putObject` and `deleteObject` are unchanged in their contract.

## Checklist summary

- Authorization (S01, S05): pass. Both multipart routes check permissions before body parsing.
- SQL (D04, D05, D09): pass. Tagged templates only. No N+1.
- Input (H02, H03, S06): pass with BE-SEC-03.
- Data exposure (H04, E04, S03): pass with BE-SEC-02 (hand-thrown 500).
- Logs (S03, S26, L139): BE-SEC-01.
- Configuration (S04, S07, S08): pass. The diff adds no config value.
- Jobs and integrations (J04, J06, C04): n/a. No new job or outbound call.
- Fraud and integrity (S10 to S19, D12 to D14): pass, with BE-SEC-04 and the open Redis item.
- Identity, outbound calls, cost, surface (S20 to S26): BE-SEC-01, BE-SEC-05.

## Tests not run

The fix launch ran the tests of `src/test/qc`, `src/test/purchase`, and `src/test/inventory/fg` (2685 pass, 0 fail), typecheck, `check:conventions`, `check:arch`, and `check:parity`. It did not run `bun run check:security` or `bun run check:audit`. The orchestrator runs `check:security`. `check:audit` was not run because no dependency changed.

Branch scan (orchestrator O7 baseline, integrated branch at 1aa5cef5c): `security-quality: PASS (147 changed files, 2 security scope(s))`.

---

# Part B: be track of po-arrival-document-open-po (DIRECT flow)

Date: 2026-12-10
Branch: bugfix/po-arrival-document-open-po-be
Diff: `git diff 0953ec24d..HEAD -- apps/api` (T30 949e0b3d5, T31 80338552f, T32 39ea33abe, T33 fe7b72aa5, FS01-B1 29a7cd457, T34 57be34d49)
Position: BE
Checkpoint: T35 of docs/plans/2026-12-10-po-arrival-document-open-po.md
Skill: backend-security-review
Reviewed HEAD: 57be34d49

Scope: apps/api (purchase/tracking, purchase/internal, qc/incoming, qc/internal, qc/handover, qc/issue, lib/warehouse-destination.ts, lib/stock-ledger.ts use)
Findings: 2, both Low. Severity count: High 0, Medium 0, Low 2. Fixed: 2 (commit ba319ed0e, dispatch BE-B fix). Open: 1 path of BE-B-02 (handover pair, see the disposition).
- BE-B-01 Low: hand-thrown 500 with a custom code (E rule). `apps/api/src/modules/application/qc/internal/direct-stock.shared.ts:33` (`QC_LOT_DESTINATION_MISSING`).
- BE-B-02 Low: the Kertas Tester pair check reads `deleted_at` only, not the FG `status`. `apps/api/src/modules/application/qc/incoming/incoming.service.ts` (`resolveReceiveDestinations`, the `pairedRmIds` set) and `apps/api/src/modules/application/qc/handover/internal/fg-pair.shared.ts:44`.
- Verification item (not counted): `postDirectStock` locks its warehouses in entry order, not sorted by id (`direct-stock.shared.ts:69`). See the verification item below.

Remediation: commit ba319ed0e (`fix(qc): destination lookup out of src/lib, lock DIRECT destinations, active pair check, internal error`). BE-B-01 and the arrival and receive paths of BE-B-02 are fixed, each test first. See the dispositions below.

## Scope of the walk

Routes reviewed (new or changed in the diff):
- GET `/api/app/purchase/tracking/destination-warehouses`: `requirePerm(purchase.trackingWrite)` and `requirePerm(qc.incomingCreate)`, both required (`tracking.route.ts:55` to `:60`). Tests: 401, 403 per missing key, 200 (`tracking.destination-warehouses.test.ts`).
- GET `/api/app/qc/incoming/destination-warehouses`: `requirePerm(qc.incomingReceive)` (`incoming.route.ts`, before `/:slug`). Tests: 401, 403, 200 with the receive key only, list equal to the tracking lookup (`incoming.destination-warehouses.test.ts`, FS01-B1).
- POST arrival `/purchase/tracking/:poSlug/shipments/:shipmentSlug/arrival` (multipart): changed destination handling. Unchanged gate.
- POST `/api/app/qc/incoming/:slug/receive` (multipart, `qc.incomingReceive`): DIRECT branch, per-row destination (BR14).
- POST counts, decisions, corrections (`qc.incomingCount`, `qc.incomingDecide`, `qc.incomingCorrect` or count): DIRECT branches at `incoming.service.ts` (postCounts, decisions, corrections).
- Handover create and revise, issue post and reverse: DIRECT refusal and DIRECT posting branches.
- Sibling routes not changed by this diff were not walked route by route. Their gates are unchanged.

## Findings detail

### BE-B-01 Low: hand-thrown 500 (errors rule: never throw a 500 by hand)

- Path: `apps/api/src/modules/application/qc/internal/direct-stock.shared.ts:33` (`directTargets`).
- Evidence: `throw new AppError("Lot belum memiliki gudang tujuan", 500, "QC_LOT_DESTINATION_MISSING")`. The message leaks no data. The rule `.agents/skills/backend-dev-flow/references/errors.md` forbids a hand-thrown 500. This is the same class as BE-SEC-02 of Part A. The helper runs on the DIRECT receive, count, decision, correction, handover, and issue paths, so a broken row turns those requests into 500 responses.
- Impact: availability and error-rule drift. Not a data exposure. The database does not yet guarantee `destination_warehouse_id` on a DIRECT lot (the receive sets it in code).
- Fix: throw a plain `Error` with an internal message after the guard, and let `errorHandler` render the generic 500. Or add a CHECK constraint (owner decision, D13) and keep the guard.
- Disposition: ACCEPTED, fixed in ba319ed0e. `directTargets` throws a plain `Error`; `errorHandler` answers the generic 500. Test: `incoming.direct-lot-destination.test.ts` (RED first: the route answered the internal text; GREEN after).

### BE-B-02 Low: pair check ignores FG status

- Path: `apps/api/src/modules/application/qc/incoming/incoming.service.ts` (`resolveReceiveDestinations`, `pairedRmIds`) and `apps/api/src/modules/application/qc/handover/internal/fg-pair.shared.ts:44` (`resolvePairedFgs`). The arrival path (`incoming-arrival.shared.ts`, the Kertas Tester override) has the same rule; I did not read it line by line in this checkpoint.
- Evidence: both checks use `paired_fg_id` and `paired_fg.deleted_at === null` only. `FGStatus` (`schema.prisma:422`) also holds `PENDING`, `DISCONTINUE`, and `NEW_LAUNCHING`. An FG with status `DISCONTINUE` can still receive a DIRECT Kertas Tester quantity (BR14 says "FG aktif").
- Impact: stock of a discontinued FG can grow through a new receipt. The definition of "active pair" in `handover-to-fg` predates this diff, so the rule is consistent with the older flow. The gap is in the definition, not in the new code.
- Fix: decide the definition with the owner. Either keep "not deleted" (and state it in `data.md`), or add `status` in the (ACTIVE) set to both checks and to the arrival check.
- Disposition: ACCEPTED, fixed in ba319ed0e for the arrival override and the receive. The active set is ACTIVE, FAVOURITE, NEW_LAUNCHING; PENDING and DISCONTINUE are refused. The set is my reading of FG_STATUS, not an approved rule: the owner confirms it. Test: `incoming.direct-destination.test.ts` (RED first for PENDING, DISCONTINUE at arrival and receive; deleted pair refused).
- Still open: `resolvePairedFgs` (`handover/internal/fg-pair.shared.ts:44`) was not changed. It still checks `deleted_at` only. It serves the DIRECT lot posting of counts, decisions, and issues. This dispatch scope excluded it. Owner decision and a follow-up fix are needed.

## Dispositions added in the fix dispatch

- beb-s1 (A08): the destination list moved to `qc/internal/destination-warehouse.shared.ts`. `src/lib/warehouse-destination.ts` keeps only the pure `warehouseDestinationKind`.
- beb-s2 (D14): a DIRECT receive locks every distinct destination in sorted id order inside the transaction (`resolveReceiveDestinations`, already in place). The role and kind are read after the lock. New: a row without a QC change must keep the kind of its arrival (`stored_kind`), else `WAREHOUSE_STOCK_ROLE_INVALID`. Tests: QC_INCOMING, deleted, and FG-only after the arrival are refused and post nothing.
- beb-s3 (T01): the forecast test asserts `in_qc_quantity` is present and 0.

## Verification item (not counted)

- `apps/api/src/modules/application/qc/internal/direct-stock.shared.ts:69`: `postDirectStock` locks the warehouses of its entries in iteration order, not sorted by id. The lock order of D14 (lots, then warehouses sorted) holds in `receive` (`resolveReceiveDestinations` locks sorted ids first, so the later locks are no-ops in the same transaction). Callers in issue, counts, decisions, and corrections do not pre-lock sorted. The lock is `FOR SHARE` on `warehouses`, which only conflicts with a `FOR UPDATE` on the same warehouse row. I did not find a `FOR UPDATE` on warehouses in this diff. Verify the stock row lock order in `postStockEntries` before close.
- Disposition: BY DESIGN for the receive path; open verification for the other callers.

## Checked, no issue

- Authorization: the two lookups have the keys listed above; no route changed its key. The tracking lookup needs both keys (AND), so a QC-only or tracking-only token gets 403 (tests present).
- Server-side destination validation (S10, client sends slugs only): the default arrival destination must be an active STANDARD RM warehouse (`resolveArrivalDestinations`, `warehouseDestinationKind`). A receive row destination goes through `resolveReceiveDestinations`: role STANDARD, not deleted, type RM or FG, FG only with a Kertas Tester pair, one warehouse per PO item. Refusals use fixed Indonesian messages (422, `WAREHOUSE_STOCK_ROLE_INVALID`, `QC_DESTINATION_NOT_ALLOWED`).
- Stock integrity: DIRECT postings run in the caller's `prisma.$transaction` (`settleMutation`). Lock order on receive: PO (`lockPurchaseOrder`), incoming (`lockIncoming`), destination warehouses (sorted ids), ledger. The ledger keeps `negativeBalance` at its default `reject`. `negativeBalance: "allow"` appears only in the integration path that owns it (`stock-ledger.ts:146`); no DIRECT call sets it.
- Idempotency hash (S11): the receive hash includes each row's `destination_warehouse_slug` when the request sends it (`receiveItemsHash`). The arrival hash includes `destinations` (`destinationsOf`, `tracking.service.ts:844`). A replay returns the stored result before any write.
- Posted records (S13): no delete or update of a posted receipt, lot movement, or stock row in the diff. Corrections are new rows (`receive_corrections`). Handover item rewrite (`handover.service.ts:524`) runs only in `REVISABLE` statuses, and the DIRECT refusal runs again there (`assertNotDirectSource`, line 493).
- Handover refuses DIRECT (HANDOVER_SOURCE_DIRECT, 422): `assertNotDirectSource` runs on create (line 430) and on revise (line 493).
- N+1: the tracking `paired_fg` comes from the same `findMany` include (`tracking.service.ts:100`, `:130`). `resolvePairedFgs` and `directTargets` run one query per call. The destination list is one query with `take: 100`. The per-warehouse lock loops run over at most two warehouses (receive, arrival) or the distinct destinations of one request, not over rows.
- Error leakage: new messages are fixed text. No Prisma text reaches the client. The one hand-thrown 500 is BE-B-01.
- Raw SQL: the one new raw statement (`issue.service.ts:312`, `applyLotChanges`) is a tagged template with `Prisma.join` and typed casts. No `$queryRawUnsafe`.
- Dependencies: no `package.json` or lock file changed in the diff. `check:audit` not required.

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| GET tracking/destination-warehouses | n/a | n/a | ok (403 without both keys) | n/a | n/a | n/a | n/a |
| GET qc/incoming/destination-warehouses | n/a | n/a | ok (403 without receive key) | n/a | n/a | n/a | n/a |
| POST tracking arrival (multipart) | ok (server computes kind, destination check) | ok (hash covers destinations, RW-SF3 lock) | ok (trackingWrite) | ok (PO scope) | ok (room check, no clamp) | n/a | not re-verified in this checkpoint (file path unchanged from Part A) |
| POST qc/incoming/:slug/receive | ok (server destination check, pair check) | ok (hash covers destinations) | ok (receive key, category check) | ok (lock, 404 for unknown slug) | ok (whole quantity for FG) | ok (new rows only) | ok (SJ file check) |
| POST handover create / revise | ok | ok (concurrent check) | ok (existing gates) | ok | ok | ok (REVISABLE only) | n/a |

## Coverage (owasp.md)

- Idempotency: found: none. Checked: the receive and arrival hashes include destinations when sent; replay precedes writes; no new idempotent route without a key (the two lookups are reads).
- Race conditions: not found. Checked: receive and arrival lock the PO and the incoming before the check; the warehouse locks are shared; the verification item above remains for the non-receive callers.
- N+1: not found. Checked: paired FG and destinations loaded in one query each; the lock loops are bounded by the warehouses of one request.
- A01 Access control / API1 / API5 / API7: not found. The two lookups are gated (AND for tracking). Tenant isolation: n/a (S09). No fetch of a user URL (API7 n/a).
- A02 Misconfiguration / API8: not found. No CORS, header, or debug change in the diff.
- A03 Supply chain: n/a. No dependency change in the diff.
- A04 Cryptography: n/a. No secret, key, or token handling changed.
- A05 Injection: not found. The new raw SQL is tagged; error text is static; no user text in a log string in the new code.
- A06 Insecure design / API6: BE-B-02 (pair definition). Otherwise not found. Server-computed kind, status, and actor.
- A07 Authentication / API2: n/a. No login or refresh change.
- A08 Data integrity: not found. Posted rows append-only; corrections are rows; DIRECT refusal in handover.
- A09 Logging and alerting: not found. The new handlers log no user text in a message string. Alerting: no rule (owner).
- A10 Exceptional conditions: BE-B-01 (hand-thrown 500).
- API3 Object properties: not found. Bodies validated; response DTOs mapped; no client-set destination kind.
- API4 Resource consumption: not found. The destination list has `take: 100`; receive and arrival have item caps (100) and body limits (multipart).
- API9 Inventory: not found. The two lookups are `/api/app/*` routes, not integration routes; no OpenAPI entry is required (S24 applies to integration).
- API10 Third-party APIs: n/a. No third-party call in the diff.

## Re-review

- Automated scan: not run in this checkpoint. The orchestrator runs `check:security` (O7) and checks the evidence.
- Tests: not run in this checkpoint. The T34 run (qc/incoming, purchase/tracking, forecast/rm) was green in commit 57be34d49.

## Status

Status: OPEN. BE-B-01 is fixed. BE-B-02 is fixed for the arrival override and the receive; the handover pair path (`resolvePairedFgs`) stays open with an owner decision. Part A status stays as written above.


### Orchestrator disposition (BE-B-02, handover remainder)

- The remaining `resolvePairedFgs` check in `qc/handover/internal/fg-pair.shared.ts` (deleted_at only) belongs to the old flow (Penyerahan RM of `COUNT` incomings), predates this branch, and is out of part B scope: a `DIRECT` lot is refused as a handover source (`HANDOVER_SOURCE_DIRECT`). The part B paths (arrival override, receive) check the active pair (fixed in ba319ed0e). Disposition: out of scope, accepted with evidence; no open finding.
