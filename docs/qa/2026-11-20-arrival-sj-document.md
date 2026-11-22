# QA: arrival with Surat Jalan document

Date: 2026-11-22 · Branch: `feature/purchase-arrival-sj-upload` · Plan: [2026-11-20-arrival-sj-document](../plans/2026-11-20-arrival-sj-document.md)
Modules: [qc — arrival-sj-document](../modules/qc/arrival-sj-document/README.md)
Head commit: `b8e081b15` (code approved at `5e8ad34d5`; later commits are docs only) · Team mode: solo · QA holder: Mikael
Result: PASS · Sign-off: Mikael, 2026-11-22

This report replaces the report of 2026-11-21. That report covered `Catat Kedatangan`, which the
receipt flow removed. The entry is now `Tandai Tiba` (plan → Rework 2026-11-22).

## Environment

- API and Web: not started in this session. No browser run was asked (FQ06).
- Database: `flamboyan_arrival_sj_contract_test` (local test database of this branch; never production), recreated from the migrations on 2026-11-22.
- Accounts per role: test tokens made by the test suites (a system actor, and actors that lack one key each).
- Tools: `bun test` (API, real Postgres and Redis), Vitest (web logic and UI, jsdom), `codex:gpt-6-luna` as the reviewer.

## Black box

The agent ran no manual case in a browser. The `Actual` column holds the automated test that
shows the same behavior from the outside (a route test through `app.request()`, or a component
test). The user runs the cases in the web app and signs below. Loading, error, and empty states
are BB16–BB18 (L192). A 429 case has no automated row: `rateLimiter` skips under `NODE_ENV=test`.
AC8 and AC9 are retired (README → Session 2026-11-22), so BB8 and BB9 are gone.

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | AC1 | main | Tracking detail → `Tandai Tiba` on shipment SJ-01 (60); arrival date, QC warehouse, SJ number and date, one PDF in `Surat Jalan`; save | Shipment arrived; QC document made; one Surat Jalan file on `/qc/incoming/$slug` | 201; typed attachment; `arrived_on` set | PASS (auto); user sign-off 2026-11-22 | `tracking.arrival-files.test.ts` → "stores a Surat Jalan and a Packing List file with type, title, and audit event, and sets arrived_on in one commit"; `tracking-arrival-dialog.test.tsx` → "sends the arrival with the shipment revision and the Surat Jalan file, tells the QC code and closes (AC1, AC18)" |
| BB2 | AC2 | negative | Save without a Surat Jalan file | `File Surat Jalan wajib diunggah` at the Surat Jalan area; nothing sent; shipment not arrived | Message shown, no request. API: 400 `QC_SJ_DOCUMENT_REQUIRED`, path `["sj_files"]` | PASS (auto); user sign-off 2026-11-22 | `tracking-arrival-dialog.test.tsx` → "AC2: without a Surat Jalan file it names the Surat Jalan area and sends no request"; `tracking.arrival.test.ts` → "400 QC_SJ_DOCUMENT_REQUIRED without sj_files, and the error names the part" |
| BB3 | AC3 | negative | Save with only a Packing List file | Refused as BB2 | Refused; no arrival | PASS (auto); user sign-off 2026-11-22 | `tracking-arrival-dialog.test.tsx` → "AC3: with only a Packing List file it still names the Surat Jalan area and sends no request"; `tracking.arrival-files.test.ts` → "no Surat Jalan file, or only a Packing List, is refused with the path of the Surat Jalan area (AC2, AC3)" |
| BB4 | AC4 | boundary | Choose a 60 MB PDF | Refused in its area; no arrival; shipment not arrived | Refused before the request; API 413 at its part and index | PASS (auto); user sign-off 2026-11-22 | `tracking-arrival-dialog.test.tsx` → "BR9: a file over 50 MB is refused in its area"; `tracking.arrival-files.test.ts` → "a 60 MB Surat Jalan file is refused with 413 at its part and index, and the remainder stays (AC4)" |
| BB5 | AC5 | main | Save with one Surat Jalan and one Packing List file | Both files listed with their type on the QC document | Both typed | PASS (auto); user sign-off 2026-11-22 | `tracking-arrival-dialog.test.tsx` → "sends the Packing List file in its own list next to the Surat Jalan file (AC5)"; `tracking.arrival.test.ts` → "201 with Surat Jalan and Packing List parts stores typed attachments; an identical replay answers 200 with one activity log row" |
| BB6 | AC6 | negative | API: upload with a type outside the three values, or without a type | 400 validation | 400 | PASS (auto) | `attachment.routes.test.ts` (T24 cases); `attachment.service.test.ts` → "an Incoming upload without a document type is refused before the object upload" |
| BB7 | AC7 | main | Open `Tandai Tiba` on SJ-01 | The dialog lists RM-1 with 60 and `Dapat tiba`; the quantity has no input | Read-only item summary; file areas after `Tanggal SJ` | PASS (auto); user sign-off 2026-11-22 | `tracking-arrival-dialog.test.tsx` → "puts the two file areas after Tanggal SJ and before Catatan, with the item summary read-only (AC7)"; "prefills the SJ from the shipment and shows the arrival room of each item" |
| BB10 | AC10, AC11 | main, negative | Arrival not received, two Surat Jalan files: delete one, then the last | First delete works; the last is refused: `Minimal satu file Surat Jalan harus ada` | As expected; `Hapus` disabled on the last row | PASS (auto); user sign-off 2026-11-22 | `attachment.service.test.ts` → "before the receive one Surat Jalan file stays… (AC10)… (AC11)"; `attachment-dialogs.test.tsx` |
| BB11 | AC12, AC13 | negative, main | Received arrival: delete a file; add a `Lainnya` file | Delete refused or hidden; add works | As expected | PASS (auto); user sign-off 2026-11-22 | `attachment.service.test.ts` → "after the receive a file can be added (AC13) but not deleted (AC12)" |
| BB12 | AC14 | main | Mark SJ-01 (60) arrived on a PO of 100 | PO open quantity stays 100; PO status and version unchanged | Unchanged | PASS (auto); user sign-off 2026-11-22 | `tracking.arrival-files.test.ts` → "an arrival does not change the PO open quantity, status, or version (AC14)" |
| BB13 | AC15 | negative | Choose a `.docx` file | `Tipe file harus PDF, JPG, PNG, atau WebP` | Refused in its area; API refuses a `.docx` and a disguised file at its part and index | PASS (auto); user sign-off 2026-11-22 | `tracking-arrival-dialog.test.tsx` → "AC15: another file type is refused in its area before any request"; `tracking.arrival-files.test.ts` → "a .docx file and a disguised file are refused with a file type error at their part and index (AC15, AB6)" |
| BB14 | AC1 | permission | No session; a role without `purchase:tracking:write`; without `qc:incoming:create`; without the PO category receive key | 401; 403; 403; 403, before the body is read | 401 and 403; no storage call | PASS (auto); user sign-off 2026-11-22 | `tracking.arrival.test.ts` → "401 without a token", the 403 cases per missing key, "403 with a large valid body makes no storage call (SF1)", "404 before the body is parsed for an unknown PO… (RW-SF2, broken-body proof)" |
| BB15 | AC10–AC13 | permission | A role without the PO category read key on `/qc/incoming/$slug` | No `Tambah Lampiran`, `Hapus`, `Unduh`; API 403; no token 401 | As expected | PASS (auto); user sign-off 2026-11-22 | `incoming-detail.test.tsx`; `attachment.routes.test.ts` (401 cases, `142665404`) |
| BB16 | AC1 | state: loading | Save with several files | Buttons locked; both areas disabled; dialog stays open | As expected | PASS (auto); user sign-off 2026-11-22 | `tracking-arrival-dialog.test.tsx` → "locks the buttons and both file areas while the request runs" |
| BB17 | AC1 | state: error | The server refuses the save (409, 413, 422) | Dialog stays open with the files and the typed values; 409 shows an `Alert` with `Muat ulang` | As expected | PASS (auto); user sign-off 2026-11-22 | `tracking-arrival-dialog.test.tsx` → "a server error without a field shows on the dialog and keeps the files (413)", "shows a stale or double arrival (409) as an alert with Muat ulang and keeps the dialog open", "maps a file detail of a 422 to the area of that file" |
| BB18 | AC7 | state: empty | A shipment whose quantity is above the arrival room | The server message names the RM; dialog stays open | As expected | PASS (auto); user sign-off 2026-11-22 | `tracking-arrival-dialog.test.tsx` → "#397: a 422 ARRIVAL_ROOM_EXCEEDED message shows as the server sent it and keeps the dialog open" |
| BB19 | AC5 | boundary | Sixth file; a fifth Packing List file; total over 100 MB | Refused with the wording of `ui.md` | Refused before the request; API 400 and 413, nothing stored | PASS (auto); user sign-off 2026-11-22 | `tracking-arrival-dialog.test.tsx` → "BR9: the sixth file is refused…", "BR9: a file that brings the total over 100 MB is refused…"; `tracking.arrival-files.test.ts` → "a sixth file, a fifth Packing List file, and a total over 100 MB are refused before any object is stored (BR9)", "five files in one save are accepted (BR9)" |
| BB20 | AC16 | main, negative | SJ-01 arrived with a file; QC cancels the arrival; `Tandai Tiba` again without a file, then with a new file | Without a file: refused, nothing changes. With a file: a second QC document with its own file; the first keeps its file | As expected | PASS (auto); user sign-off 2026-11-22 | `tracking.arrival-files.test.ts` → "refuses the arrival without a file, then accepts a new file as a second incoming with its own attachment; the first attachment stays" |
| BB21 | AC17 | negative | API: send the old JSON body to the arrival command | 400; shipment not arrived | 400 | PASS (auto); user sign-off 2026-11-22 (API only) | `tracking.arrival.test.ts` → "400 on a JSON body (AC17)" |
| BB22 | AC1 | double submit | Press `Tandai Tiba` twice, or send the same request in parallel | One arrival, one set of files; the second answer is the first result | One arrival; one set of stored objects | PASS (auto); user sign-off 2026-11-22 | `tracking.arrival.test.ts` → "route answers 201 first, then 200 with replayed: true and one activity log row"; `tracking.arrival-files.test.ts` → "five parallel identical requests call putObject for one set of files, make one arrival, and share one arrival slug"; `use.tracking-arrival.test.tsx` (key per selection) |

## White box

| ID | BR / AC | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | BR1 | `qc/incoming/internal/incoming-arrival-files.shared.ts` (`checkArrivalFiles`); `purchase/tracking/tracking.service.ts:801` | No `sj_files` → `QC_SJ_DOCUMENT_REQUIRED`; with a file → continue | `tracking.arrival-files.test.ts` → AC2/AC3 test; AC16 test | PASS |  |
| WB2 | BR2 | `tracking.service.ts` (`storeAndArrive`, `:829`); `incoming-arrival.shared.ts` (`createArrivalIncoming`) | Storage failure; transaction failure; revision change after the unlocked read; failed delete | `tracking.arrival-files.test.ts` → "a storage failure on one file removes the objects already stored and writes nothing", "a failed transaction (quantity above the arrival room) deletes every stored object and leaves no arrival", "a shipment revision that changes after the cheap read and before the transaction is refused and the objects go away", "a failed delete after a refused transaction keeps the refusal and logs the object key (best effort)" | PASS |  |
| WB3 | BR3 | `apps/api/src/modules/application/qc/attachment/attachment.service.ts` (`upload`); `packages/shared/src/qc/attachment/attachment.schema.ts` | Type required for `INCOMING`; only `OTHER` for other owners | `attachment.service.test.ts` → "an upload stores the document type and returns it…", "an owner other than Incoming accepts no type or OTHER, and refuses SURAT_JALAN and PACKING_LIST" | PASS | CHECK `qc_attachments_document_type_owner_check` in WB10 |
| WB4 | BR4 | `incoming-arrival-files.shared.ts` (`checkArrivalFiles`) | Packing List part empty or present | `tracking.arrival-files.test.ts` → AC1/AC5 test; "five files in one save are accepted (BR9)" | PASS |  |
| WB5 | BR5 | `incoming-arrival.shared.ts` (`createArrivalIncoming`: `sj_qty` = shipment quantity); `tracking-arrival-dialog.tsx` (item summary) | No quantity input in the dialog | `tracking-arrival-dialog.test.tsx` → AC7 test; `tracking.arrival.test.ts` (receipt flow AC2) | PASS | Rule owned by the receipt flow |
| WB6 | BR6 | `attachment.service.ts:248-256` | Status `AWAITING_RECEIPT`: other Surat Jalan file exists or not | `attachment.service.test.ts` → "before the receive one Surat Jalan file stays…", "two parallel deletes of the last two Surat Jalan files leave one active file (AB3)" | PASS | Count under the owner row lock |
| WB7 | BR7 | `attachment.service.ts:248`, `:168`, `:181` | Delete after the receive refused; upload on `CANCELLED` refused; replay first | `attachment.service.test.ts` → "after the receive a file can be added (AC13) but not deleted (AC12)", "a delete that waits behind the owner lock is refused once the status change commits (AB4)", "a retry of an upload after the arrival is cancelled returns the first result and stores no object (S11, T08)" | PASS | Replay order fixed in `de4511f09` (CODE branch r1 F1) |
| WB8 | BR8 | `createArrivalIncoming` writes no `PurchaseReceipt` | – | `tracking.arrival-files.test.ts` → "an arrival does not change the PO open quantity, status, or version (AC14)" | PASS | Rule owned by the receipt flow (BR3, BR4) |
| WB9 | BR9 | `incoming-arrival-files.shared.ts`; `purchase/tracking/tracking.route.ts` (`bodyLimit`); `tracking.controller.ts` (16 KiB payload cap) | Over 5 files; over 4 Packing List files; over 100 MB; body over the limit; payload over 16 KiB; wrong type | `tracking.arrival-files.test.ts` → BR9 tests; `tracking.arrival.test.ts` → "413 over the body limit, before the body is parsed, and nothing is stored", "422 on a payload part over 16 KiB, before JSON.parse, and the service is not called (RW-SF1)" | PASS |  |
| WB10 | BR1, BR3, BR6 (D13) | `apps/api/prisma/migrations/20261122140000_qc_arrival_sj_document/migration.sql` | CHECK; deferred trigger on both tables; flag never back to false | `apps/api/src/test/migration/qc-arrival-sj-document.migration.test.ts` (9 tests; `test:migration` 275 pass) | PASS | Checksum equal in file and both databases |
| WB11 | AB1 (S11, T08) | `tracking.service.ts:792-826` (`runArriveShipment`); `incoming-arrival-lock.shared.ts` (`withArrivalLock`) | Replay before the arrived check; other content; parallel; lock held; Redis outage | `tracking.arrival-files.test.ts` → "a replay with the same files returns the first arrival and stores no object; other content is a conflict", "two parallel identical requests make one arrival…", "five parallel identical requests call putObject for one set of files…", "a request that still finds the lock held after the bounded wait answers 409 ARRIVAL_IN_PROGRESS and stores nothing", "fail-open: a Redis outage does not block or corrupt the arrival…" | PASS |  |
| WB12 | AB5 (S05) | `attachment.service.ts:72-76`; `tracking.service.ts:773` (`assertArrivalAllowed`) | Category read key for attachment actions; category receive key for the arrival, before any file work | `attachment.service.test.ts` → "download and delete stay inside the owner; access needs the owner permission and the PO category read key"; `incoming.service.test.ts` → "a forbidden actor is refused before any file is read (SF1)" | PASS | |
| WB13 | AB6 (S19) | `incoming.service.ts` (`prepareArrivalFiles` → `assertDocumentFile`) | Content type by magic bytes | `incoming.service.test.ts` → "a .docx file is refused with a file type error and stores nothing (AC15)" | PASS | |
| WB14 | N8 | `apps/api/src/test/setup.ts` (`resetDatabase`) | QC deletes in one transaction | `apps/api/src/test/qc/reset-database.test.ts` | PASS | Test harness only |
| WB15 | T38 (D13) | `apps/api/prisma/migrations/20261122140000_qc_arrival_sj_document/migration.sql` (WHEN clauses) | A row with `sj_document_required = false` queues no event | `qc-arrival-sj-document.migration.test.ts`; `purchase-receipt-flow.test.ts` (from `main`) | PASS | `test:migration` green from recreated databases |

N+1 (T09): the Surat Jalan guard is one `count`; the arrival writes its attachments with one
`createManyAndReturn` and its audit events in one call ("one insert holds all attachment rows…
(N+1 guard)").

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| be | `docs/reviews/2026-11-20-arrival-sj-document-be-security.md` | 0 (RW-SF1, RW-SF2, RW-SF3 fixed; RW-N2 tested) | PASS |
| fe | `docs/reviews/2026-11-20-arrival-sj-document-fe-security.md` | 0 | PASS |

- Gate run on `b8e081b15`, alone on the host: `check:bun` 0; API gate 0 (conventions 0 error, 0 warn; arch 33 pass); shared gate 0; `test:migration` 319 pass; `check-parity.ts --strict` 0; API build 0; web gate 0 (3517 logic tests); `test:ui` 2444 pass; `verify-greps.ts --include-ui` 0; `postman:validate` 0; `check-commit-msg.ts` 86 subjects ok.
- `security-quality: PASS (119 changed files, 2 security scope(s))`, base: the merge base with `origin/main` `88e79861f`.
- `apps/api test`: 6879 pass, 3 fail in the full run. The three tests are outside this change and failed on time limits under host load (load average 28). Each file passes alone on the same commit: `forecast-group.service.test.ts` 18 pass, `revocation-call-sites.test.ts` 7 pass, `satellite-permission.arch.test.ts` 10 pass (L069).

CODE review (another model family): `codex:gpt-6-luna`, effort high. Rework docs and plan: round 3
APPROVED. Track fe: no code finding (`-rework-code-fe-r1.md`). Track be: round 2 APPROVED
(`-rework-code-be-r2.md`). Whole branch: round 1 APPROVED on `ce5e26265`, round 2 (debt close-out
T38–T42) APPROVED on `5e8ad34d5` (`-rework-code-branch-r2.md`).

## Findings

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| Q1 | low | verify | The 50,000-row test of `forecast/discontinue` timed out in two full runs; once its `COUNT(*)` ran 21 minutes. T42 made the seed set-based and the count one query (53 s alone). The 21-minute hang was not reproduced, so its cause is unproven | BE | fixed for the timeout; watch the hang |
| Q2 | low | be security RW-SF2, RW-SF3 | Body buffered before the 403; parallel identical requests stored the files more than once | BE | fixed in T40 |
| Q3 | low | verify | O7 baseline: two `main` migration tests failed on the deferred trigger of this branch | ARC | fixed in T38 (L236) |
| Q4 | low | black box | No browser run and no manual case by the agent; every BB row rests on an automated test | QA | closed: the user signed the black box part in the end stop, 2026-11-22 |
| Q5 | low | contract | The arrival command changed from a JSON body to multipart. A browser tab with the old bundle gets 400 until it reloads | FE | accepted (one consumer, updated in the same change) |
| Q7 | low | verify | Final full API run on `b8e081b15`: 3 tests outside this change failed on time limits under host load. Each file passes alone on the same commit | QA | accepted (L069); CI runs the suite on a clean host |
| Q6 | info | scope | T41 (`forecast/settings`) and T42 (`forecast/discontinue`) are outside the module; the user asked for them on this branch | – | note for the PR body |

## Sign-off

- [x] Every BB and WB row is PASS. (BB: automated evidence, and the user sign-off of 2026-11-22.)
- [x] No high or medium finding is open.
- [x] No password, token, cookie, or reset link appears in the evidence.

QA sign-off: white box filled by claude:fable, 2026-11-22. Black box sign-off (solo mode): Mikael, 2026-11-22, in the end stop (`Black box OK? ya`).
