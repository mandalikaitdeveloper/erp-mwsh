# Security review: be track of the QC back-merge (T11)

Date: 2026-12-21
Branch: feature/qc-back-merge-items-be
Plan: docs/plans/2026-12-21-back-merge-qc-final-decision.md (T11)
Position: BE (security launch of the worker; the BE holder's session writes the `self-review BE` row)
Diff: `git diff 013311696..HEAD -- apps/api` (head `b373767ca`) and the contract diff `git diff 2997cb497..013311696 -- apps/api/prisma packages/shared` (15 migrations, `permissions.ts`, `permission-levels.ts`, `permission-dependencies.ts`)

Scope: apps/api (qc/incoming, qc/issue, qc/penyerahan, qc/attachment, qc/internal item ledger adapter, release step, `scripts/qc-hold-backfill.ts`, `scripts/release-qc-lots.ts`, purchase/tracking N7 hunks, me/notification, item trash, prisma/migrations 20261221090000 to 20261221100200). The permission keys of the contract (`packages/shared/src/rbac`) were read as input only.
Skill: backend-security-review
Findings: 5 found, 3 fixed, 1 accepted risk, 1 left for T22. Open: High 0, Medium 0, Low 0. Fix commit `9775cce1f`: BE-SEC-01 fixed, BE-SEC-02 fixed, BE-SEC-03 fixed, BE-SEC-04 accepted risk (no change), BE-SEC-05 left for T22 (no change). Severity as found: High 0, Medium 2, Low 3. BE-SEC-01 (medium, S14, act-as BR7): `POST /incoming/:slug/final-decisions` has no `forbidActAs` and writes a printed Penyerahan signature. BE-SEC-02 (medium, S13, D12, BR14): `qc:hold-backfill` reads lots of every stock place and debits the Gudang QC even for a lot whose stock sits at the destination. BE-SEC-03 (low, E04, S22): one count notification row without its item answers 500 for the whole list. BE-SEC-04 (low, S02, S17): both QC scripts write ledger movements with no audit event or activity trace (the backfill). BE-SEC-05 (low, S01): the dormant key `qc:issue:release` stays assignable until T22.
Remediation: the orchestrator accepted BE-SEC-01, 02, 03 for a fix, BE-SEC-04 as accepted risk, and BE-SEC-05 for T22. The fix launch wrote each failing test first (RED recorded), then the fix, in commit `9775cce1f`.
Re-review: BE-SEC-03 code changed in the CODE review fix launch (notification scope filter, total in step with the rows). Re-read at HEAD `fe550b1ac` (before the evidence commit). Earlier: the fix launch re-read the three fixes at HEAD `9775cce1f`. `bun run --cwd apps/api gate` exit 0; `test:serial` of the three changed test files (245 pass) and of `src/test/qc/` (1406 pass, 82 files) exit 0. `bun run check:security` is the orchestrator's step (O7).
Section result: findings open, see the two lists below.

## Routes reviewed

All 32 route registrations of the five QC route files (`qc.route.ts` and its children) were listed and read for their first middleware.

- `qc/incoming/incoming.route.ts` (10 registrations: `GET /`, `POST /`, `GET /destination-warehouses`, `GET /:slug`, `PATCH /:slug`, `POST /:slug/cancel`, `POST /:slug/receive`, `PATCH /:slug/supplier-batches`, `POST /:slug/counts`, `POST /:slug/corrections`, plus the mount of the decision route).
- `qc/incoming/incoming.decision.route.ts` (5: `GET /:slug/sampling-plans`, `GET /:slug/defect-photos/:photoSlug`, `GET /:slug/decisions/:decisionSlug/defect-photos`, `POST /:slug/decisions`, `POST /:slug/final-decisions`).
- `qc/issue/issue.route.ts` (8: list, create, detail, `returns`, `settlements`, `reverse`, `returns/:event_slug/reverse`, `settlements/:event_slug/reverse`). The two S4-2c release routes are gone.
- `qc/penyerahan/penyerahan.route.ts` (6: list, create, `GET /lots`, detail, `receive`, `reverse`).
- `qc/attachment/attachment.route.ts` (3: upload, download, delete).
- `qc/sampling-standard` is unchanged by the diff and out of scope.

Each registration has `requirePerm` or `requireAnyPerm` as its first middleware (BSEC001). `GET /:slug/sampling-plans` stacks two `requirePerm` calls (both keys are required). The attachment routes take `requireAnyPerm` of the union, then `requireOwnerPerm` of the owner type after `validate("param")`; the service re-checks the owner key and the PO category. No `me/` self-service route and no global lookup read changed.

## 🔴 Must fix

None.

## 🟡 Should fix

1. **BE-SEC-01 — `apps/api/src/modules/application/qc/incoming/incoming.decision.route.ts:52` — the final decision creates a printed Penyerahan and has no `forbidActAs` (S14, act-as BR7, back-merge BR7 and BR8 of the act-as guard list)** [Certain]
   Evidence: `POST /:slug/final-decisions` calls `recordFinalDecision` → `decideLot` → `sendHandover` (`incoming.final-decision.service.ts:129`, `internal/handover.shared.ts:133`). `sendHandover` stores `surrendered_by_id: actor.id` and `surrendered_by_name: await actorName(tx, actor)` on the new `qc_handovers` row. That is the name in the "Penyerahan" print slot. Fix3 added `forbidActAs` to `POST /penyerahan`, `/:slug/receive`, and `/:slug/reverse`, and `test/middleware/forbid-act-as.routes.test.ts` lists only those three (`PENYERAHAN_ROUTES`). The final decision writes the same document by another door.
   Risk: a grantee in an act-as session as a QC head (key `qc:incoming:release` of the target) releases a lot and creates a SENT Penyerahan whose printed sender is the target's name. The act-as guard for the same document is bypassed. During act-as, `actor.id` and the email are the target's; only the activity log names the real person.
   Fix: put `forbidActAs` after `requirePerm(PERMISSIONS.qc.incomingRelease)` and before `validate` on `POST /:slug/final-decisions`. Add `POST /api/app/qc/incoming/:slug/final-decisions` to `PENYERAHAN_ROUTES` (or a new `QC_FINAL_DECISION_ROUTES` list) in `forbid-act-as.routes.test.ts`. The test fails first because the route answers 200 or 4xx other than `ACT_AS_BLOCKED`.
   Status: fixed in `9775cce1f`. `forbidActAs` sits after `requirePerm` and before `validate`; the route is in `PENYERAHAN_ROUTES`. RED: the guarded-list case and the 403 `ACT_AS_BLOCKED` case failed. GREEN: both pass.
   Disposition of the other QC write routes (reviewed one by one, no finding):
   - `POST /incoming/:slug/receive`, `PATCH /:slug/supplier-batches`, `POST /:slug/counts`, `POST /:slug/corrections`, `POST /:slug/decisions`, `PATCH /:slug`, `POST /:slug/cancel`: the document stores `actor.email`, `actor.id` in `created_by` and audit events. No print slot reads the actor name; the decision itself is not an approval chain (the key `qc:incoming:decide` is a work key). Same rule as stock opname count and post routes (ADR 0007, accepted risk R1; `forbid-act-as.routes.test.ts` comment on `OPNAME_ROUTES`). [Likely] A `POST /:slug/decisions` of `REJECT_LOT` or a `RELEASED` after HOLD needs `qc:incoming:release` and is the closest to an approval. ARC decides whether it joins BR7; this launch does not require it.
   - `POST /issue`, `/:slug/returns`, `/:slug/settlements`, `/:slug/reverse`, `/:slug/returns/:event_slug/reverse`, `/:slug/settlements/:event_slug/reverse`: the recipient is free text of the request; the creator is a stored email. No signature slot. No guard needed (R1).
   - `POST`/`DELETE /attachment/:owner_type/:owner_slug`, including the BA of a DECISION or COUNT hold: files and `uploaded_by` email only. No guard needed (R1).
   - `POST /penyerahan`, `/:slug/receive`, `/:slug/reverse`: guarded by fix3, order `requirePerm`, `forbidActAs`, `validate` (plan N4). Read in `penyerahan.route.ts:15-24`.

2. **BE-SEC-02 — `apps/api/scripts/qc-hold-backfill.ts:39-44`, `:90-95` — the HOLD backfill reads a lot of any stock place and always debits Gudang QC (S13, D12, back-merge BR7, BR14)** [Likely]
   Evidence: `UNDECIDED` selects `quality_status: null`, `accepted_qty > 0`, `good_qty > 0`, `item_id` not null. It has no `stock_place` condition. A DIRECT lot of staging that no decision touched keeps its GOOD at the destination Warehouse (`undecidedStockPlace` in `incoming/internal/incoming-undecided-stock.shared.ts:20-24` returns GOOD at the destination for `stock_place = DESTINATION`), and the #995 backfill sets `stock_place` DESTINATION for it. `moveLot` then posts GOOD − and HOLD + at `locked.qc_warehouse_id`. The release step (`internal/release-step.shared.ts:25`) selects the same lot by `stock_place: "DESTINATION"` and moves `hold_qty` from the destination to HOLD in Gudang QC.
   Risk: the script debits the GOOD of the same item in Gudang QC that belongs to other lots, or fails with STOCK_INSUFFICIENT and lists the lot. If it succeeds, the counters say HOLD and the ledger says the destination still holds the GOOD, and the release step later moves the quantity a second time. The ledger and the lot counters then differ, and the item stock of two Warehouses is wrong. This is not a request path, so no attacker is involved; the integrity of stock (S13) is the risk. [Likely] because the order of the two scripts and the counters of a DIRECT lot depend on production data this review does not read.
   Fix: add `stock_place: "QC_WAREHOUSE"` to `UNDECIDED` and check `locked.stock_place === "QC_WAREHOUSE"` again under the lot lock in `moveLot` (a DESTINATION lot goes through `release:qc-lots`). Add a RED case in `src/test/scripts/qc-hold-backfill.test.ts`: a DESTINATION lot with `good_qty` 10 and no decision is not moved, posts no movement, and is not in the report as MOVED. Document the run order of the two scripts in the PR rollout note (T14).
   Status: fixed in `9775cce1f`. `UNDECIDED` and the re-check under the lot lock both require `stock_place = QC_WAREHOUSE`. RED: the DESTINATION lot was moved. GREEN: `qc-hold-backfill.test.ts` BE-SEC-02 case. The run order note stays with T14.

3. **BE-SEC-03 — `apps/api/src/modules/application/me/notification/notification.service.ts:63` — one count notification of a lot without its item answers 500 for the whole list (E04, S22)** [Likely]
   Evidence: `toCountDifference` throws a plain `Error` when `incoming_item` or its `po_item.item` is null. The list maps every row of the page in one pass, so one broken row fails the page for that recipient.
   Risk: low. After the merge a count exists only for item lots (the receive serves item rows only), so the row cannot be created by a request. A count row on an old RM lot that came with the #995 data would block the notification bell of its recipients until the row is removed.
   Fix: return `null` for that notification, drop it from the list with a logged warning (winston metadata, not the message), and keep the total in step; or filter the select to `incoming_item: { po_item: { item_id: { not: null } } }`. Add a test with a count on an old lot: the list answers 200 without that row.
   Status: fixed in `9775cce1f`. `toNotification` returns null for a count row without its item; the list skips it with a `logger.warn` (slug as metadata) and subtracts it from the total; the read route answers 404 for it. RED: the list answered 500. GREEN: `notification.routes.test.ts` BE-SEC-03 case (the page read is replaced by a broken row, because the composite keys forbid storing one).

4. **BE-SEC-04 — `apps/api/scripts/qc-hold-backfill.ts:90-111` — the backfill leaves no audit event for a moved lot (S02, S17)** [Certain]
   Evidence: `release-step.shared.ts` writes a `LOT_PLACE_DECIDED` audit event per lot. `moveLot` changes `good_qty`, `hold_qty`, and `version` and posts two movements (actor `qc-hold-backfill`, reason text), but it writes no `qc_audit_events` row, and a script has no activity log.
   Risk: the lot timeline of a moved lot shows no trace of the move. The movement has the reason text, so the stock history is traceable; the QC timeline is not. Low because the run is one-off and the ledger keeps its own record.
   Fix: write one audit event per moved lot in the same transaction, with `owner: { incoming_id }`, `lot_id`, the posting group of the movement, and a payload `{ qty, from: "GOOD", to: "HOLD" }`. If ARC rejects a new event kind (the enum is final after `20261221100100`), record the decision in the plan and close the finding as accepted.
   Status: accepted risk (orchestrator decision, no change). The ledger movements carry the actor and the reason text, and the run is one-off.

5. **BE-SEC-05 — `packages/shared/src/rbac/permissions.ts:212` — the key `qc:issue:release` stays in the catalog with no route (S01)** [Certain]
   Evidence: the S4-2c release routes are removed from `issue.route.ts`, and the plan says T22 removes the key. Until then a role can hold a key that opens nothing, and the role editor shows it.
   Risk: none today. If a later route reuses the key by name, an old role grants it silently.
   Fix: keep the plan's T22 removal. Until T22, record that no route reads `PERMISSIONS.qc.issueRelease` (`rg -n issueRelease apps/api/src` finds only tests).
   Status: left for T22 (no change in this launch).

## Coverage (owasp.md)

- Idempotency: not found. Checked every stock-posting service: incoming receive (audit event of row 0 holds scope and key, `qcScope("QC_INCOMING_RECEIVE")`), count, decision, final decision, issue create, return, settlement, three reversals, Penyerahan create, receive, reverse. Each builds a `QCIdempotency` with a scope of operation and actor, a request hash, and `findQcReplay` inside the transaction, then `storeQcResult`. The ledger context carries no `idempotency` in these callers, which is the existing QC design (the audit event key is the unique constraint). The backfill script passes the ledger `idempotency` with a fixed scope, the lot id as key for GOOD and a derived UUID for HOLD. The legacy stored-result reader (`incoming-stored-result.shared.ts`) renames only five known keys and one document type value (BR15); a replay returns the first result.
- Race conditions: not found. Lock order checked in the code: PO, Incoming, lots (id order), issue row, then Warehouses (id order, `lockItemStockWarehouse`), then items (sorted, `lockItemStockItems`). `lockItemLotsWithIncomings` locks the Incoming rows (sorted) before the lots. Receive locks PO then Incoming, then the Gudang QC role under the share lock (`resolveItemReceiveDestinations`, or `lockItemStockWarehouse`). The release step and the backfill lock Incoming, lot, Warehouses, items. `postQcLotStock` and `postQcReceiptRows` lock Warehouses then items again, idempotent for the same ids. State changes use `updateMany` with a version guard (backfill) or a lock then check. Race tests exist: `penyerahan.create.test.ts` (parallel create, stale version, same key twice), `incoming.final-decision.test.ts` (parallel), `incoming.direct-receive.test.ts`, `incoming.sampling-decision.race.test.ts`, `issue.service.test.ts`. I did not find a parallel test for Penyerahan receive versus reverse (the file `penyerahan.service.test.ts` was deleted in the merge; its race cases are in `penyerahan.create.test.ts` for create only). [Guessing] that the lot lock serializes both, as for create; the QA white box should confirm it with a held-lock case.
- N+1: not found, with two documented exceptions. `postQcReceiptRows` and `postItemQcGroups` loop one posting group per row (the ledger key forces one group per row; bounded by the item rows of one Incoming, at most 100). `applyRelease` and `runHoldBackfill` run one transaction per lot in a script, which is the design (one lot per transaction keeps finished lots). `readLotItems`, `frozenWarehouses`, `freeGood`, and `readItemLines` read in one statement each.
- A01 Access control / API1 / API5 / API7: found BE-SEC-01 (final-decision route, act-as guard) and BE-SEC-05 (dormant key). Every route has its first-middleware key (see Routes reviewed). `qc:incoming:release` guards `final-decisions` and the `REJECT_LOT` and release-after-HOLD branches of `decisions` in the service (`incoming.decision.service.ts:182`, `:232`); `qc:penyerahan:receive` guards the receive route; the PO category key is checked in the service for every route that reads a PO (`assertPurchaseCategory`, `assertLotCategories`). Scope (S05): the lot, incoming, issue, handover, photo, and attachment reads return 404 for a foreign slug; issue and Penyerahan list queries add the supplier category filter; item-lot reads add `item_id: { not: null }` so an old lot answers 404. Actor comes from `c.get("user")` only. The new key prerequisites (`qc:incoming:release` needs read, count, and decide; `qc:penyerahan:receive` needs read) are in the registry. No outbound request from a user value (API7: n/a for this change). Tenant isolation: n/a (S09).
- A02 Misconfiguration / API8: not found. Body limits are set before parse on the multipart receive and decision routes (`multipartFilesBodyLimit`, `incomingBodyLimit`) and on the attachment routes (50 MiB, BA 10 MiB, each plus 1 MiB overhead). No CORS, header, debug, or documentation route changed.
- A03 Supply chain: not found. `apps/api/package.json` gained two script lines (`release:qc-lots`, `qc:hold-backfill`) and no dependency. `bun run check:audit` is not needed.
- A04 Cryptography: not found. No secret, key, or token code changed. The hold-key derivation in the backfill uses SHA-256 of a fixed string and the lot id; it makes an idempotency key, not a secret.
- A05 Injection: not found. All raw SQL in the diff is a tagged template with bound values: `frozenWarehouses` (`Prisma.join(ids)`), `postReceipt` (`Prisma.sql` rows), the receive `UPDATE ... FROM (VALUES ...)`, `lockIncoming`, `lockItemLots`, `waitingLots` (search through `escapeLike`), and the item trash read. No `$queryRawUnsafe`. The 15 migrations hold no `EXECUTE`, no dynamic SQL, no `SECURITY DEFINER`, no `GRANT`. Activity descriptions strip control characters with `withoutControlChars` (the refused create and the receive log).
- A06 Insecure design / API6: found BE-SEC-02 (script order and stock place). Abuse-case walk below. Server computes numbers, dates, status, actor, and the item-unit quantity (`itemQtyOfLine`, whole for FG, 2 decimals for RM, checked before the ledger).
- A07 Authentication / API2: not found. No auth, token, or credential code changed. The act-as guard is the only identity topic (BE-SEC-01).
- A08 Data integrity: found BE-SEC-04 (no audit event in the backfill). Posted records stay immutable: the Penyerahan data migration copies rows, then drops the staging tables; audit rows are remapped by posting group with a count check that aborts on a mismatch (`BR12` precheck); DRAFT documents (no number, no stock effect) are dropped with a notice. The enum rebuild runs after the remap and its cast fails on a leftover value. Gap: no outbox (J02), unchanged.
- A09 Logging and alerting: not found. Every QC write handler still calls `logActivity` (refused create included). No secret reaches a log. The scripts print lot codes, incoming numbers, item names, quantities; no personal data. Alerting: no rule exists.
- A10 Exceptional conditions: found BE-SEC-03 (one broken row, 500 for the list). Broken rows elsewhere throw a plain `Error` with a `QC_*_EXPECTED` text; `errorHandler` answers the generic 500 and logs the text (E04). Receive discards stored objects on failure (`discardArrivalObjects`).
- API3 Object properties: not found. Request schemas carry slugs, quantities, text, and the idempotency key; status, numbers, actor, and totals are server fields. Responses carry mapped DTOs; `released_qty: 0` and `releases: []` are fixed placeholders until T22 and leak nothing. The stored-result reader (BR15 exception) touches only the five known keys and the `document_type` value `SURAT_JALAN`; `Object.fromEntries` creates own properties, so a `__proto__` key in a stored row cannot change a prototype.
- API4 Resource consumption: not found. Arrays have maxima (`ArrivalItemsSchema` 100 items; packing lines, photos, and files have caps in the shared schemas); the list queries keep `GetPagination` and a fixed order; the receive stays inside the 30 s transaction timeout; uploads are bounded before parse. Gap: no database `statement_timeout` (S22), unchanged.
- API9 Inventory: not found. The two release routes of S4-2c are removed; no new public or integration route; the Postman collection update is T13.
- API10 Third-party APIs: n/a. The change adds no outbound call. S3 upload and download keep `putObject`, `generateKey`, presigned links, and `assertDocumentFile` (type by magic bytes, size) for the delivery note, packing list, BA, and decision photos.

## ✅ Checked, no issue

- Authorization: 32 route registrations gated by `requirePerm` or `requireAnyPerm` as the first middleware; the T02 route tests (401, 403, main error paths) exist per file (`incoming.routes.test.ts`, `incoming.decision.routes.test.ts`, `incoming.count.routes.test.ts`, `issue.routes.test.ts`, `penyerahan.routes.test.ts`, `attachment.routes.test.ts`). No `me/` route, no global lookup list in this diff.
- Act-as: the three Penyerahan write routes have `forbidActAs` after `requirePerm` and before `validate`, and `forbid-act-as.routes.test.ts` lists them (`PENYERAHAN_ROUTES`), with the S4-2c release routes removed from the list. BE-SEC-01 is the one gap.
- SQL and N+1: tagged templates only; dynamic sort stays on enums; item-lot reads filter `item_id IS NOT NULL` (BR3).
- Fraud and integrity: the item ledger adapter is the only QC door to `item_stock_*` (`item-stock-writer.arch.test.ts` covers the writer); a shortage maps to `STOCK_INSUFFICIENT` with the opname message; a frozen Warehouse is refused by the ledger (`assertWarehouseNotFrozen`) and by `releaseLot` before the move; the Gudang QC role is checked under the share lock; the unit conversion refuses a fraction on an FG item before any write.
- Uploads and attachments: delivery note, packing list, BA photos, and decision photos use `assertDocumentFile` or the photo MIME check on the detected type; keys come from `generateKey`; the last active delivery note or packing list file cannot be deleted (BR5); a BA of a closed HOLD cannot be deleted (`baDeleteLocked`).
- Secrets: `rg` over the diff finds no key, token, password, or URL with credentials. No `.env` file changed.
- Raw SQL in the data migrations: static statements, prechecks that raise with the rule ID, temporary tables dropped on commit.
- BR15 stored-result exception: reads the five known legacy keys and one type value; the new name wins when both exist; values are kept.

## Abuse-case walk

Columns: 1 tamper, 2 repeat, 3 low-priv, 4 other scope, 5 amount, 6 posted, 7 file/CSV. "ok" cites the evidence; n/a is a question that does not fit the endpoint.

| Endpoint | 1 | 2 | 3 | 4 | 5 | 6 | 7 |
|---|---|---|---|---|---|---|---|
| POST /incoming/:slug/receive | ok (server numbers, dates, status) | ok (key in audit event row 0) | ok (`incomingReceive` + category receive) | ok (404 foreign slug) | ok (item-unit check, 110% cap) | ok (state check, lot lock) | ok (magic bytes, size, count) |
| PATCH /incoming/:slug/supplier-batches | ok | ok | ok | ok | n/a | ok (`isLotBatchOpen`) | n/a |
| POST /incoming/:slug/counts | ok | ok | ok | ok | ok (shared calc, ranges) | ok (corrections only) | ok (BA via attachment route) |
| POST /incoming/:slug/corrections | ok | ok | ok (union gate, service checks the kind key) | ok | ok | ok (correction rows) | n/a |
| POST /incoming/:slug/decisions | ok | ok | ok (`decide`, `release` for REJECT_LOT) | ok | ok (FG whole, defects sum) | ok | ok (photo MIME, 100 MiB total) |
| POST /incoming/:slug/final-decisions | ok | ok | ok (`release`, `issue:write` for samples) | ok | ok | ok | n/a; act-as: ok (BE-SEC-01 fixed) |
| POST /issue | ok | ok | ok | ok | ok | n/a | n/a |
| POST /issue/:slug/returns, /settlements | ok | ok | ok | ok | ok (outstanding cap, FG whole) | ok | n/a |
| POST /issue/:slug/reverse and event reverses | ok | ok | ok (`issueReverse`) | ok | ok | ok (downstream check) | n/a |
| POST /penyerahan | ok | ok (parallel test) | ok | ok | ok | ok | n/a |
| POST /penyerahan/:slug/receive | ok | ok | ok (`penyerahanReceive`) | ok | ok (short needs a reason) | ok | n/a |
| POST /penyerahan/:slug/reverse | ok | ok | ok (`penyerahanReverse`) | ok | n/a | ok (REVERSED is final) | n/a |
| POST/DELETE /attachment/... | ok | ok | ok (owner key) | ok | n/a | ok (locked owner) | ok |
| `bun run qc:hold-backfill` (script) | n/a | ok (second run posts nothing) | n/a | n/a | ok | ok (BE-SEC-02 fixed) | n/a |
| `bun run release:qc-lots` (script) | n/a | ok (audit event guard) | n/a | n/a | ok | ok | n/a |

New abuse cases for the module table (T11 turns them into tests): (a) an act-as session calls `POST /incoming/:slug/final-decisions` and gets 403 `ACT_AS_BLOCKED`; (b) the backfill meets a DESTINATION lot with GOOD and moves nothing.

## Order of checks

1. Read AGENTS.md, the plan, this skill, `owasp.md`, and `gate-protocol.md`.
2. Listed the routes of the five QC route files, then read the diff of every service, shared helper, script, and migration named in Scope.
3. Compared the act-as guard list in `forbid-act-as.routes.test.ts` with every QC write route.
4. Compared the stock place filters of the backfill and the release step with `undecidedStockPlace`.

Status: PASS
