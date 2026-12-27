# Security Review — purchase tracking delivery, track be-shipment (T16, T17)

Scope: apps/api/src/modules/application/purchase/tracking/tracking.service.ts (region Shipment save with documents, `assertDocumentFields`, `loadIncomingState`, `listShipments`, `getShipment`), apps/api/src/modules/application/purchase/tracking/tracking.shared.ts (`shipmentOf`, field `missing_packing_list`), apps/api/src/modules/application/qc/attachment/attachment.service.ts (delete count of `remove`), and their tests (diff d293fa81dc..HEAD: tracking.shipment-packing-list.test.ts, tracking.shipping.fixture.ts, the SJ-only callers, attachment.service.test.ts, attachment.routes.test.ts, qc-item.fixture.ts)
Skill: backend-security-review
Findings: 2 findings, both 🟢 nit, no 🔴 and no 🟡 (1: D09/T09 one extra read per Packing List delete; 2: S22 `loadIncomingState` loads Packing List ids instead of a count)
Remediation: proposed only, not applied in this launch (1: read `tracking_shipment_id` in the same select as the incoming status under the lock, or pass it from `authorizeOwner`; 2: bounded by the 30 active file cap, so accept; if wanted, use `_count` with a `where` in a second `select` key)
Re-review: bun run check:security -- --base "$(git merge-base "$(bun scripts/base-branch.ts)" HEAD)" --head HEAD (run by the orchestrator at O7; not run in the worker)
Status: PASS

## Section result: backend-security-review (apps/api)

The track adds no route, no permission key, no migration, no `@erp/shared` field, no queue, and no dependency.
It changes two rules on existing routes: the shipment save (`POST` and `PATCH /:poSlug/shipments`) and `DELETE /api/app/qc/attachment/INCOMING/...`.

### Entry points reviewed: 3

1. `POST /:poSlug/shipments` and `PATCH /:poSlug/shipments/:shipmentSlug` (T16). Gates stay: `requirePerm(purchase:tracking:write)`, `validate`, the multipart upload guard `assertShipmentUploadAccess` before the body is read, `qc:incoming:create`, and the PO category receive key.
2. `GET /:poSlug/shipments` and `GET /:poSlug/shipments/:shipmentSlug` (T16). One new boolean `missing_packing_list` in the response. The read gate and the category scope stay.
3. `DELETE /api/app/qc/attachment/INCOMING/:incomingSlug/:attachmentSlug` (T17). Gate stays: `qc:incoming:create`, owner authorization in the service, the owner lock, and the version check.

### Walk

- **Access control (S01, S05, S13):** no guard changed. A Packing List refusal never reveals data of another scope: the PO is resolved with the category scope first (404 for an unknown or out-of-scope PO), then the file rule runs. The lock after `Terima Fisik` (409 `SHIPMENT_ALREADY_RECEIVED`) runs before the Packing List rule, so a received shipment keeps its documents and ETA (AC14, AB5 tests).
- **Upload (S06, S22, S19):** the Packing List count runs after the file counts and sizes are checked and before any byte is stored. A Surat Jalan only save is refused at `documents` with nothing stored (`putObject` not called; AC16, AC32 tests). A wrong type or an oversize Packing List file is refused before storage (AB6 tests: 400 and 413, `putObject` not called). Storage keys still come from `storeArrivalFiles`.
- **Input (H02, H03):** no body field added. `delivery_note_number`, `delivery_note_date`, and `sj_files` stay accepted (design choice D4) and keep their validation. No `z.coerce`.
- **Integrity and races (D12, D13, T07, S11):** the Packing List count is checked twice: without locks before the store (precheck) and again inside the transaction under the PO, shipment, and incoming locks. The transaction is the authority. The delete adds the same rule inside the owner lock, and the T4 trigger branch is the floor: a direct SQL delete of the last active Packing List of a shipment incoming in `AWAITING_RECEIPT` is refused (service test "the database floor refuses a direct delete…"). The idempotency hash of a save is unchanged, so a retry from before the deploy still replays (L464).
- **Fraud (separation, posted records):** the rule makes a save stricter. It opens no path to skip a document. A legacy Surat Jalan only shipment cannot add an SJ file to satisfy the rule (test "a Surat Jalan file added to the legacy shipment does not count").
- **SQL (D04, D05, D09):** no raw SQL, no `$queryRawUnsafe`. New reads are Prisma `select` and `count` with fixed values. No `await` in a loop over rows.
- **Data exposure (H04, E04, S12):** the new response field is a boolean. The new refusals use fixed Indonesian messages with the existing code `QC_ARRIVAL_DOCUMENT_REQUIRED` or the path `documents`. No stack, id, or file key leaves the API. The file key is still never returned.
- **Resource consumption (S22, D10):** the file count (5 per save), the size limits (50 MB, 100 MB total), and the 30 active attachment cap stay. `loadIncomingState` reads at most 30 Packing List ids of one incoming (finding 2).
- **Logging (S03):** no new log line. The activity log of a save and of a delete is unchanged.

### Findings

1. 🟢 `attachment.service.ts` `remove` (D09, T09): the new branch reads `tracking_shipment_id` with one extra `findUniqueOrThrow` per Packing List delete. The cost is one indexed read per request, and only for a Packing List file. Proposed fix: read `tracking_shipment_id` together with the status in `lockedIncomingStatus`, or return it from `authorizeOwner`. No security impact.
2. 🟢 `tracking.service.ts` `loadIncomingState` (S22): it selects the ids of the active Packing List files instead of a `_count`. The list is bounded by the 30 active file cap, so the risk is none. Proposed fix: none needed; accept.

### Coverage (owasp.md)

- Idempotency: not found — the hash and the stored result are untouched; the replay and parallel tests pass.
- Race conditions: not found — the count runs under the locks of the lock order PO → shipment → incoming; the DB trigger is the floor.
- N+1: not found — one select per save, one extra read per delete (finding 1).
- A01 Access control / API1 / API5: not found — no guard changed; the 409 lock stays first.
- A03 Supply chain: n/a — no dependency change.
- A05 Injection: not found — no SQL or shell input added.
- API3 Object properties: not found — one response boolean, no request field.
- API4 Resource consumption: not found — limits unchanged.
- Other lines: n/a — no config, auth flow, or third-party call changed.

### Business rule to test map (checklist 0)

BR9 → AC14, AB5 tests. BR10 → AC15, AC16, AC32, D4 tests. BR11 → AC18 tests, T17 service and route tests, DB floor test. BR12 → AC33 test (list with `Lihat` and `Unduh` URL opens the stored file). BR13, BR18 → AC20, AC31 tests. AC17 → the receive of a Packing List only shipment is refused with `QC_SJ_REQUIRED` at `sj_files`. No rule of T16 or T17 lacks a test.

### Open point for the orchestrator

`tracking.shared.ts` holds the shipment mapper (`shipmentOf`) and the test fixture `qc-item.fixture.ts` called `documentFor`. Both sit outside the literal ownership list; the edits are one added field and one fixture line. The orchestrator decides if the ownership list needs the two paths.
