# Security review: be track of qc-arrival-single-form

Date: 2026-12-11
Branch: feature/qc-arrival-single-form-be
Diff: `git diff 392e64820..HEAD -- apps/api/src/` (HEAD c5166566f; T11 3e3018091)
Position: BE
Checkpoint: T12 of docs/plans/2026-12-11-qc-arrival-single-form.md (findings first; the fix launch follows below)

Scope: apps/api (purchase/tracking, qc/incoming, qc/incoming/internal)
Skill: backend-security-review
Findings: 5 found, 0 open. Severity count: High 0, Medium 2, Low 3. Fixed: BE-SEC-01, BE-SEC-02, BE-SEC-03. Risk accepted: BE-SEC-04, BE-SEC-05.
- BE-SEC-01 Medium: the shipment save has no early 403 before the multipart body is parsed (old RW-SF2). `apps/api/src/modules/application/purchase/tracking/tracking.route.ts:103` and `tracking.controller.ts:85`.
- BE-SEC-02 Medium: no pre-store check; files go to object storage before any stale, state, or field check (S22, D12). `apps/api/src/modules/application/purchase/tracking/tracking.service.ts:728`.
- BE-SEC-03 Low: a no-change shipment save writes an activity log row "Updated" (S14, audit accuracy). `apps/api/src/modules/application/purchase/tracking/tracking.controller.ts:117`.
- BE-SEC-04 Low: an orphan object after a crash between `put` and the transaction; the shipment save is now the main path (S19, same class as the accepted BE-SEC-04 of po-arrival-document-open-po). `apps/api/src/modules/application/qc/incoming/internal/incoming-arrival-files.shared.ts:104`.
- BE-SEC-05 Low (decision needed): QC attachment upload and delete still work on an incoming linked to a shipment, and do not change the shipment `revision` (BR8 intent, S13). `apps/api/src/modules/application/qc/attachment/attachment.service.ts:178` and `:251`.
Remediation: fix commit 2642c5518 (BE-SEC-01 to BE-SEC-03). BE-SEC-04 and BE-SEC-05 are accepted risks with no code change. Dispositions are under each finding.
Re-review: HEAD 8d59e49df (merged branch): `bun run check:security -- --base "$(git merge-base origin/main HEAD)" --head HEAD` → exit 0 (see the commit that records this line). Earlier at 2642c5518: `bun run --cwd apps/api test src/test/purchase/ src/test/qc/ src/test/forecast/rm/` 3295 pass, `apps/api gate`, `apps/api build`, `check:parity` all exit 0.
Status: PASS

Note for the gate: `scripts/check-security-quality.ts` needs the exact line `Status: PASS`. Every finding has a disposition (fixed, or risk accepted with evidence) and `Re-review:` names the reviewed HEAD.

## Scope of the walk

Routes reviewed: 11 routes of `purchase/tracking` (all registrations in `tracking.route.ts`) and the changed code paths of `qc/incoming` (receive, cancel, QC `PATCH`, list rows).
- GET `/`, GET `/destination-warehouses`, GET `/:poSlug`, GET `/:poSlug/shipments`, GET `/:poSlug/shipments/:shipmentSlug`, GET `/:poSlug/changes`: read routes.
- PUT `/:poSlug/items/:poItemSlug/production`, PATCH `/:poSlug/remark`: JSON writes.
- POST `/:poSlug/shipments`, PATCH `/:poSlug/shipments/:shipmentSlug`: multipart writes (the main change).
- `incoming.service.ts` `receive`, `cancel`, `update` (QC `PATCH`): lock order and the linked-incoming refusal.
- `incoming-arrival.shared.ts` `syncShipmentIncoming`, `createArrivalIncoming`, `recordShipmentArrival`.
Not walked: the other routes of `qc/incoming` and `qc/attachment` (unchanged in this diff), and the receive upload path before the transaction.

## Findings detail

### BE-SEC-01 Medium: no early 403 before the multipart parse (S01, S06, S22)

- Path: `tracking.route.ts:103` (POST) and `:111` (PATCH) hold only `requirePerm(trackingRead)`, `requirePerm(trackingWrite)`, and `multipartFilesBodyLimit()` (101 MiB). `tracking.controller.ts:85` calls `readMultipartPayload`, which runs `c.req.parseBody({ all: true })`. The grants `qc:incoming:create` and the PO category `receive` key are checked later, in `prepareShipmentFiles` (`tracking.service.ts:717`).
- Evidence: the tests "403 for a large valid body ... makes no storage call" (`tracking.shipment-documents.files.test.ts:285`) call the service directly. They prove that no file is stored and no file is hashed. They do not cover the HTTP path. Over HTTP, Hono buffers the whole body (up to 101 MiB) and builds every `File` before the 403. api.md says "checked before any file is read (BR4, X1)".
- Risk: a user with the tracking keys only (X1) sends many 100 MiB bodies. Each request costs memory and CPU, then answers 403. BE-SEC-05 of the earlier review accepted the buffering for a caller who is allowed to upload. Here the caller is not allowed to upload at all.
- Proposed fix: add a route guard before the body limit on both multipart routes.
  1. If the actor is not `is_system` and lacks `qc:incoming:create`, and the `Content-Length` is above the payload cap (64 KiB plus 16 KiB of multipart overhead), answer 403 `Permission required: qc:incoming:create` before `parseBody`. A save with no file and no SJ data needs a small body, so it still passes.
  2. Optional: read the PO category with one indexed query from `:poSlug` in the same guard and check the `receive` key too.
  3. Test through `app.request` with a 30 MB body and a token without `qc:incoming:create`: expect 403 and no call to `parseBody` (spy on `c.req.parseBody` or measure that the body stream is not read).
  4. Update api.md to state that the guard runs before the parse.

**Disposition: fixed in 2642c5518.** `shipmentUploadGuard` (`tracking.controller.ts`) runs after the param validator and before `multipartFilesBodyLimit()` on both multipart routes. A body with a Content-Length above 80 KiB (64 KiB payload cap plus 16 KiB framing) calls `assertShipmentUploadAccess` (`tracking.service.ts`): `is_system` passes; `qc:incoming:create` is checked, then one indexed query by `poSlug` gives the category and its `receive` key is checked. Answer 403 before the body is read. A body without a size (chunked) is read only up to the 80 KiB cap for a caller without the grants and answers the same 403 above it, so a missing Content-Length is no bypass. An unknown PO stays 404 in the service. The service check stays the authority. api.md already states the rule (orchestrator: no doc change from BE). Tests (`tracking.shipment-documents.files.test.ts`, "the multipart route"): a 30 MB PATCH body without `qc:incoming:create`, without the receive key, and a 30 MB POST body each answer 403 with `Request.arrayBuffer` (the Hono body read) and `putObject` not called; a streamed body is read below its full size; a small body passes the guard. `tracking.routes.limits.test.ts` checks the order param, guard, limit. RED → GREEN: 4 of the 9 RED tests.

### BE-SEC-02 Medium: no pre-store check; objects are stored, then deleted after a refusal (S22, D12)

- Path: `tracking.service.ts:728` `executeShipmentSave`. Order today: file checks, scope and grants, read and hash, replay lookup, `storeArrivalFiles` (line 748), transaction. Every check that depends on the PO or shipment state runs in the transaction: `STALE_REVISION` (`:961`), `SHIPMENT_ALREADY_RECEIVED` (`:988`), `assertEditable`, the BR3 fields (`assertDocumentFields`), the BR12 note, the "SJ data only with documents" rule, and the room check.
- Evidence: a stale edit with five 20 MB files runs five `putObject` calls, then the transaction answers 409, then `discardArrivalObjects` runs five `deleteObject` calls. The tests prove that the objects go away (`tracking.shipment-documents.files.test.ts:347`, `:361`). They do not prove that the store is avoided.
- Risk: an authorized user, or a bug in a client that retries with a new `idempotency_key`, makes up to 100 MB of write and delete traffic per request. The arrival lock key holds actor and `idempotency_key` (`incoming-arrival-lock.shared.ts:21`), so requests with different keys run in parallel. A failed `deleteObject` leaves an orphan (see BE-SEC-04).
- Proposed fix: add one `precheckShipmentSave` step between the replay lookup and `storeArrivalFiles`. It reads, without locks:
  1. Pure payload rules that need no state: BR3 fields when files exist, "SJ data only with documents", BR12 note when a ship date or ETA changes (needs the shipment row).
  2. PO status (`assertEditable`), shipment `revision` against `expected_revision`, and the BR6 received state (`arrived_on` or incoming status past `AWAITING_RECEIPT`) with the same error codes.
  The transaction keeps every check and stays the authority. The pre-check only avoids the store when the answer is already known. Add tests: stale revision, received shipment, and a missing destination each answer their code with `putSpy` not called. Optional: cap the parallel stores per actor (one Redis lock per actor and PO instead of per key).

**Disposition: fixed in 2642c5518.** `executeShipmentSave` takes a `precheck` callback and calls it after the replay lookup and before `storeArrivalFiles`. Update: PO status (`PO_NOT_EDITABLE`), shipment 404, correction reason, `expected_revision` (`STALE_VERSION`), received state (`SHIPMENT_ALREADY_RECEIVED`), BR12 note, BR3 fields; same order and codes as the transaction. Create: PO status and BR3 fields. The transaction keeps every check and stays the authority, and the race test (a revision that changes during the store) still deletes the stored objects. The optional per-actor store cap is not done: the pre-check removes the known-refusal traffic, and the parallel stores of valid saves stay bounded by the 100 MB body limit per request. Tests: stale, received, cancelled PO (edit and create), missing destination and ship date, and a missing BR12 note each answer their code with `putObject` and `deleteObject` not called. RED → GREEN: 5 of the 9 RED tests; the X4 test of `tracking.shipment-documents.test.ts` now expects 2 stores and no delete.

### BE-SEC-03 Low: a save that changes nothing writes an activity log row (S14, audit accuracy)

- Path: `tracking.controller.ts:117`. `updateShipment` returns `change: null` when nothing changed (`tracking.service.ts:1011`) with `replayed: false`. The handler then calls `logActivity("UPDATE", "Updated tracking shipment ...")`.
- Evidence: the activity log shows an update that wrote no journal row and no revision. The journal and the activity log disagree.
- Risk: an auditor reads a false change. Low impact; no data changes.
- Proposed fix: return `changed: boolean` from `ShipmentResult` (true when a journal row was written) and log only when `changed`. Add a test: a no-op save writes no activity row.

**Disposition: fixed in 2642c5518.** `executeCommand` returns `changed` (true only when the journal row is written); `ShipmentResult` carries it. `updateShipmentHandler` logs only when `!replayed && changed`. The create handler is unchanged (a create always writes a row). Test: a no-op PATCH answers 200 with 0 activity rows; a real change writes 1. RED → GREEN: 1 of the 9 RED tests.

### BE-SEC-04 Low: orphan objects after a crash (S19)

- Path: `incoming-arrival-files.shared.ts:104` `storeArrivalFiles` and the `catch` in `tracking.service.ts:753`.
- Evidence: a process crash between `putObject` and the commit leaves objects with no attachment row. The `discard` is best effort. The shipment save is now the only route that creates the first documents, so the path is used more than before.
- Risk: storage cost and private files with no owner. No exposure: keys are random and storage is private.
- Proposed fix: either record a risk acceptance as for BE-SEC-04 of po-arrival-document-open-po, or add a sweep job in `src/worker.ts` that deletes `qc-attachments/incoming/<id>/` objects older than one hour that have no `qc_attachments.file_key` row. BE-SEC-02 lowers the frequency.

**Disposition: Accepted risk (no code change).** Same class as the accepted orphan-object risk of the arrival: objects stored before a crash that happens before the commit stay in private storage. Keys are random, nothing is exposed, and the cost is bounded. The pre-check of BE-SEC-02 lowers the frequency. A sweep job is not built.

### BE-SEC-05 Low (decision needed): QC attachment routes on a linked incoming (S13, BR8 intent)

- Path: `attachment.service.ts:178` (upload) and `:251` (delete) lock only the incoming (`lockOwnerVersion`) and do not check `tracking_shipment_id`.
- Evidence: BR8 and BR10 refuse the QC `PATCH` and cancel of a linked incoming, so Purchasing owns it. The attachment routes still add or delete documents of an `AWAITING_RECEIPT` incoming. They do not change the shipment `revision`, so a tracking form that loaded the document list keeps a valid `expected_revision`. The save reads the real count under the lock (`documentsAfter`), so there is no wrong write. The deferred trigger `sj_document_required` refuses a commit without an active Surat Jalan file (D13).
- Risk: the single owner rule has a gap, and the document list of a shipment can change without a trace in the shipment journal. Impact is low because the keys `qc:attachment:*` are separate.
- Proposed fix: ARC decides. Option A: accept and document it in api.md (QC may add documents; delete keeps the trigger). Option B: for a linked incoming, make upload and delete take the PO and shipment locks first (flow.md → Lock order), increment the shipment `revision`, and write a journal row. Option B is the safer choice for BR6.

**Disposition: Accepted risk (no code change; orchestrator decision).** The attachments are owned by the incoming. The shipment reads them live through the link, so the shipment needs no revision change when a document is added or deleted. The deferred database trigger keeps one Surat Jalan or Packing List file before the receive (D13). The orchestrator documents the rule in data.md.

## Coverage (owasp.md)

- Idempotency: found, no gap. The shipment save hash covers the payload and the file hashes with kind, name, mime, size, and sha256 (`arrivalFilesHash`). Replay is checked before the store, again inside the transaction, and again under the Redis lock. The remark and production commands use `executeCommand` with the same unique key `po_id + actor_id + idempotency_key`. Another payload with the same key answers 409 `IDEMPOTENCY_CONFLICT`. The activity log is skipped on a replay (checked in all four mutating handlers).
- Race conditions: not found. Lock order PO → shipment → incoming → warehouses holds in the shipment save (`executeCommand` → `lockArrivalShipment` → `syncShipmentIncoming`), `receive` (`incoming.service.ts:973`), QC `PATCH` (`:820`), and cancel (`:887`). The link is read again from the locked incoming row (`incoming.tracking_shipment_id !== null` → 409 `INCOMING_FROM_SHIPMENT`). The receive writes the ATA in the same transaction as the receive, and a later refusal rolls both back.
- N+1: not found. `list` uses `loadFacts` (six grouped or `in` queries per page); `listShipments` and `getShipment` read the incoming, items, and active documents in one `select` (D09) and the coverage in one batch. The QC list reads the shipment in `tracking_shipment` of the same query (`incoming.service.ts:198`). `take` has a maximum in `TakeSchema`; every list has a fixed order.
- A01 Access control / API1 / API5 / API7: found, see BE-SEC-01 (grant order) and BE-SEC-05 (attachment routes). Every route has `requirePerm`: reads use `trackingRead`, writes use read and write, `/destination-warehouses` uses write and `qc:incoming:create`. The PO category scope returns 404 for a PO outside the actor's categories, and a shipment outside its PO is 404 (`findFirst` with `po_id`). Grants checked again under the lock (`authorize`).
- A02 Misconfiguration / API8: not found. No env, CORS, or header change.
- A03 Supply chain: n/a. No dependency change in this diff (`check:audit` not needed).
- A04 Cryptography: n/a. File hashes use SHA-256 for replay only.
- A05 Injection: not found. Raw SQL in the diff is tagged templates (`lockArrivalShipment`, `lockIncoming`, `syncShipmentIncoming`). The remark text is stored through Prisma and never put into a log line.
- A06 Insecure design / API6: found, see BE-SEC-02 (resource use before checks) and BE-SEC-05.
- A07 Authentication / API2: not found. Identity comes from `c.get("user")`; no body field decides the actor.
- A08 Data integrity: not found. Posted-record lock (S13): `received` is true when `arrived_on` is set or the incoming status is past `AWAITING_RECEIPT`; items, quantities, dates, destination, SJ data, and files then answer 409 `SHIPMENT_ALREADY_RECEIVED`, and the sync refuses a non-`AWAITING_RECEIPT` incoming with `QC_STATE_INVALID`. Cancel and QC `PATCH` refuse a linked incoming. Stale `expected_revision` and `expected_version` answer 409. The journal rows are append only.
- A09 Logging and alerting: found, see BE-SEC-03. Each mutating handler calls `logActivity`; descriptions carry slugs and the incoming code only, no user text. Remark text and notes live in the journal.
- A10 Exceptional conditions: not found. Errors are `AppError` subclasses with fixed messages; no Prisma text, path, or stack in a response. A failed store removes the objects already stored.
- API3 Object properties: not found. Responses are mapped DTOs. The shipment DTO has no file key (`select` has slug, name, type, size only). The server computes status, revision, SJ link, and ATA.
- API4 Resource consumption: found, see BE-SEC-01, BE-SEC-02, BE-SEC-04. Limits in place: 5 files, 50 MB each, 100 MB total, a 64 KiB payload cap in UTF-8 bytes, a 101 MiB body limit, 100 items, and a 15 s transaction timeout.
- API9 Inventory: not found. No new debug or test route. The route list matches api.md.
- API10 Third-party APIs: n/a for input. The object storage calls run outside the transaction (C04, D03).

## Checked, no issue

- Authorization: 11 routes gated; `tracking.routes.limits.test.ts` covers 401 and 403 with an oversized body for the JSON routes; `tracking.remark.test.ts` covers 403 for read-only and for no category grant; `tracking.destination-warehouses.test.ts` covers 401 and 403.
- SQL and N+1: see Coverage. No `await` in a loop over rows in the changed code, except the single-statement sets already batched.
- Fraud and integrity: no client price, status, or actor field; `idempotency_key` on every mutating tracking request; the file hash is part of the request hash.
- Lock order: the table of flow.md → Lock order matches the code of the four writes (`tracking.service.ts` `executeCommand` + `lockArrivalShipment`, `incoming.service.ts` `receive`, `update`, `cancel`). The QC count, decision, and correction paths lock PO → incoming → lots and never take the shipment lock, so there is no cycle with the edit.
- Error leakage: the 403 message names a permission key, as every other route of the repo does.

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file |
|---|---|---|---|---|---|---|---|
| POST `/:poSlug/shipments` | ok (S10) | ok (S11, file hash) | ok (BE-SEC-01 fixed, 403 before parse) | ok (404) | ok (room check, 422) | n/a | ok (BE-SEC-02 fixed, pre-check before store) |
| PATCH `/:poSlug/shipments/:shipmentSlug` | ok | ok | ok (BE-SEC-01 fixed) | ok (404 for a shipment of another PO) | ok | ok (409 BR6) | ok (BE-SEC-02 fixed) |
| PATCH `/:poSlug/remark` | ok | ok | ok (403) | ok (404) | n/a | ok (cancelled PO read only) | n/a |
| PUT `/:poSlug/items/:poItemSlug/production` | ok | ok | ok | ok | n/a | ok | n/a |
| POST `/qc/incoming/:slug/receive` | ok | ok | ok | ok | ok | ok (status guard) | not walked |
| POST `/qc/incoming/:slug/cancel` | ok | ok | ok | ok | n/a | ok (409 for a linked incoming) | n/a |
| PATCH `/qc/incoming/:slug` | ok | ok | ok | ok | n/a | ok (409 for a linked incoming) | n/a |
