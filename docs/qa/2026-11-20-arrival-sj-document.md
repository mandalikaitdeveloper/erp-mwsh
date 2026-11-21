# QA: arrival with Surat Jalan document

Date: 2026-11-21 · Branch: `feature/purchase-arrival-sj-upload` · Plan: [2026-11-20-arrival-sj-document](../plans/2026-11-20-arrival-sj-document.md)
Modules: [qc — arrival-sj-document](../modules/qc/arrival-sj-document/README.md)
Head commit: `a6dee621c` (approved code commit) · Team mode: solo · QA holder: Mikael
Result: PENDING (user black box sign-off; solo only) · Sign-off: pending

## Environment

- API and Web: not started in this session. No browser run was asked (FQ06).
- Database: `flamboyan_arrival_sj_contract_test` (local test database of this branch; never production). The development database `flamboyan_arrival_sj_contract` has every migration and no seed.
- Accounts per role: test tokens made by the test suites (system actor, an actor without `qc:incoming:create`, an actor without the PO category key).
- Tools: `bun test` (API, real Postgres and Redis), Vitest (web logic and UI, jsdom), `codex:gpt-6-luna` as the reviewer.

## Black box

The agent ran no manual case in a browser. The `Actual` column holds the automated test that
shows the same behavior from the outside (a route test through `app.request()`, or a component
test). The user runs the cases in the web app and signs below. Loading, error, and empty states
are BB16–BB18 (L192). A 429 case has no automated row: `rateLimiter` skips under `NODE_ENV=test`
(plan note N7); the create has no route limit of its own.

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | AC1 | main | PO detail → `Catat Kedatangan`; SJ number, date, QC warehouse, 60, one PDF in `Surat Jalan`; save | Arrival saved; one Surat Jalan file on `/qc/incoming/$slug` | 201 with typed files | PASS (auto), user run pending | `incoming.routes.test.ts` → "201 multipart returns the arrival with typed files, writes one activity log, and a changed file is 409 (AC1, AC5, AB1)" |
| BB2 | AC2 | negative | Save without a Surat Jalan file | `File Surat Jalan wajib diunggah` in the Surat Jalan area; nothing sent | Message shown; no request. API: 400 `QC_SJ_DOCUMENT_REQUIRED` | PASS (auto), user run pending | `incoming-create-dialog.test.tsx` → "AC2: refuses to save without a Surat Jalan file…"; `incoming.routes.test.ts` → "400 without sj_files or with only a Packing List…" |
| BB3 | AC3 | negative | Save with only a Packing List file | Refused as BB2 | 400, no arrival | PASS (auto), user run pending | `incoming.service.test.ts` → "an arrival without a Surat Jalan file, or with only a Packing List, is refused and stores nothing (AC2, AC3)" |
| BB4 | AC4 | boundary | Choose a 60 MB PDF | Refused in its area; no arrival; `Dapat dicatat` unchanged | Refused before the request; API 413 | PASS (auto), user run pending | `incoming-create-dialog.test.tsx` → "refuses a file over 50 MB in its area"; `incoming.service.test.ts` → "a 60 MB Surat Jalan file is refused with 413…(AC4)" |
| BB5 | AC5 | main | Save with one Surat Jalan and one Packing List file | Both files listed with their type | Both typed | PASS (auto), user run pending | `incoming.service.test.ts` → "saves the arrival with a Surat Jalan and a Packing List file, each with its type… (AC1, AC5, AB2)" |
| BB6 | AC6 | negative | API: upload with a type outside the three values, or without a type | 400 validation | 400 | PASS (auto) | `attachment.routes.test.ts` (T24 cases); `attachment.service.test.ts` → "an Incoming upload without a document type is refused before the object upload" |
| BB7 | AC7 | main | PO with an active arrival of 60 of 100; open the dialog | `Qty SJ` shows 40 | 40 | PASS (auto), user run pending | `incoming-create-dialog.test.tsx` → "AC7: Qty SJ starts at the arrival room of each item"; `incoming-forms.test.ts` |
| BB8 | AC8 | main | Change `Qty SJ` to 25; save | Arrival holds 25 | 25 sent | PASS (auto), user run pending | `incoming-create-dialog.test.tsx` → "AC8: an edited Qty SJ goes to the request; AC9: a cleared Qty SJ leaves its item out" |
| BB9 | AC9 | boundary | Two items; clear one `Qty SJ`; save | Arrival holds the other item only | Item left out | PASS (auto), user run pending | same test as BB8 |
| BB10 | AC10, AC11 | main, negative | Arrival not received, two Surat Jalan files: delete one, then the last | First delete works; the last is refused: `Minimal satu file Surat Jalan harus ada` | As expected; `Hapus` disabled on the last row | PASS (auto), user run pending | `attachment.service.test.ts` → "before the receive one Surat Jalan file stays… (AC10)… (AC11)"; `attachment-dialogs.test.tsx` |
| BB11 | AC12, AC13 | negative, main | Received arrival: delete a file; add a `Lainnya` file | Delete refused or hidden; add works | As expected | PASS (auto), user run pending | `attachment.service.test.ts` → "after the receive a file can be added (AC13) but not deleted (AC12)" |
| BB12 | AC14 | main | Save an arrival of 60 on a PO of 100 | PO open quantity stays 100; PO status unchanged | Unchanged | PASS (auto), user run pending | `incoming.service.test.ts` → "an arrival does not change the PO open quantity or status (BR8, AC14)" |
| BB13 | AC15 | negative | Choose a `.docx` file | `Tipe file harus PDF, JPG, PNG, atau WebP` | Refused in its area; API 400 with the part and index | PASS (auto), user run pending | `incoming-create-dialog.test.tsx` → "refuses another file type in its area…"; `incoming.routes.test.ts` → "400 on a sixth file, a file of the wrong type names its part and index…" |
| BB14 | AC1 | permission | No session; a role without `qc:incoming:create`; a role without the PO category receive key | 401; 403; 403. Action hidden in the web app | 401 and 403 | PASS (auto), user run pending | `incoming.routes.test.ts` → "401 without a token and 403 without qc:incoming:create or the PO category key" |
| BB15 | AC10–AC13 | permission | A role without the PO category read key on `/qc/incoming/$slug` | No `Tambah Lampiran`, `Hapus`, `Unduh`; API 403; no token 401 | As expected | PASS (auto), user run pending | `incoming-detail.test.tsx`; `attachment.routes.test.ts` (401 cases, `142665404`) |
| BB16 | AC1 | state: loading | Save with several files | Button `Menyimpan...`; both areas disabled; dialog stays open | As expected | PASS (auto), user run pending | `incoming-create-dialog.test.tsx` → "disables both areas and shows Menyimpan... while the save runs" |
| BB17 | AC1 | state: error | The server refuses the save | Dialog stays open with the files and the typed values | As expected | PASS (auto), user run pending | `incoming-create-dialog.test.tsx` → "keeps the chosen files and the typed values when the save fails…" |
| BB18 | AC7 | state: empty | PO with no remainder | `Tidak ada sisa supplier yang dapat dialokasikan.`; save disabled | Unchanged behavior | user run pending | `po-detail.test.tsx` (52 pass) |
| BB19 | AC5 | boundary | Sixth file; total over 100 MB | Refused with the wording of `ui.md` | Refused before the request; API 400 and 413 | PASS (auto), user run pending | `incoming-create-dialog.test.tsx` → "refuses the sixth file…", "refuses a file that brings the total over 100 MB"; `incoming.routes.test.ts` → "413 over the body limit…" |

## White box

| ID | BR / AC | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | BR1 | `apps/api/src/modules/application/qc/incoming/incoming.service.ts:586-589` | No `sj_files` → `QC_SJ_DOCUMENT_REQUIRED`; with a file → continue | `incoming.service.test.ts` → "an arrival without a Surat Jalan file, or with only a Packing List, is refused and stores nothing (AC2, AC3)" and "saves the arrival with a Surat Jalan and a Packing List file… (AC1, AC5, AB2)" | PASS | `sj_document_required: true` at `:732`; database backstop in WB10 |
| WB2 | BR2 | `incoming.service.ts:630-635`, `:677-695` | Storage failure; transaction failure; replay | `incoming.service.test.ts` → "a failed transaction deletes every stored object and leaves no arrival (BR2)", "a storage failure on one file removes the objects already stored and writes nothing (BR2)" | PASS | |
| WB3 | BR3 | `apps/api/src/modules/application/qc/attachment/attachment.service.ts` (`upload`); `packages/shared/src/qc/attachment/attachment.schema.ts` | Type required for `INCOMING`; only `OTHER` for other owners | `attachment.service.test.ts` → "an upload stores the document type and returns it…", "an owner other than Incoming accepts no type or OTHER, and refuses SURAT_JALAN and PACKING_LIST" | PASS | CHECK `qc_attachments_document_type_owner_check` in WB10 |
| WB4 | BR4 | `incoming.service.ts:591-601` | Packing List part empty or present | `incoming.service.test.ts` → AC1/AC5 test; "five files in one save are accepted (BR9)" | PASS | |
| WB5 | BR5 | `apps/web/src/features/qc/incoming/incoming-forms.ts:63`, `:130` | Default `sj_qty` = `arrivalRoom`; cleared row left out | `incoming-forms.test.ts`; `incoming-create-dialog.test.tsx` → AC7, AC8, AC9 | PASS | |
| WB6 | BR6 | `attachment.service.ts:248-256` | Status `AWAITING_RECEIPT`: other Surat Jalan file exists or not | `attachment.service.test.ts` → "before the receive one Surat Jalan file stays…", "two parallel deletes of the last two Surat Jalan files leave one active file (AB3)" | PASS | Count under the owner row lock |
| WB7 | BR7 | `attachment.service.ts:248`, `:168`, `:181` | Delete after the receive refused; upload on `CANCELLED` refused; replay first | `attachment.service.test.ts` → "after the receive a file can be added (AC13) but not deleted (AC12)", "a delete that waits behind the owner lock is refused once the status change commits (AB4)", "a retry of an upload after the arrival is cancelled returns the first result and stores no object (S11, T08)" | PASS | Replay order fixed in `de4511f09` (CODE branch r1 F1) |
| WB8 | BR8 | `incoming.service.ts` (`create` writes no `PurchaseReceipt`) | – | `incoming.service.test.ts` → "an arrival does not change the PO open quantity or status (BR8, AC14)" | PASS | Unchanged behavior |
| WB9 | BR9 | `incoming.service.ts:591-601`; `apps/api/src/modules/application/qc/incoming/incoming.route.ts:36`, `:77` | Over 5 files; over 100 MB; body over the limit; wrong type | `incoming.service.test.ts` → "more than 5 files, and more than 100 MB in total, are refused before any object is stored (BR9)", "a .docx file is refused… (AC15)"; `incoming.routes.test.ts` → "413 over the body limit, before the body is parsed…" | PASS | |
| WB10 | BR1, BR3, BR6 (D13) | `apps/api/prisma/migrations/20261120140043_qc_arrival_sj_document/migration.sql` | CHECK; deferred trigger on both tables; flag never back to false | `apps/api/src/test/migration/qc-arrival-sj-document.migration.test.ts` (9 tests; `test:migration` 275 pass) | PASS | Checksum equal in file and both databases |
| WB11 | AB1 (S11, T08) | `incoming.service.ts:677-695` | Replay; other content; parallel | `incoming.service.test.ts` → "a replay with the same files returns the first arrival and stores no object; other file content is a conflict (AB1, T08)", "two parallel identical creates make one arrival… (AB1, T08)" | PASS | |
| WB12 | AB5 (S05) | `attachment.service.ts:72-76`; `incoming.service.ts:651` | Category read key for attachment actions; category receive key for the create, before any file work | `attachment.service.test.ts` → "download and delete stay inside the owner; access needs the owner permission and the PO category read key"; `incoming.service.test.ts` → "a forbidden actor is refused before any file is read (SF1)" | PASS | |
| WB13 | AB6 (S19) | `incoming.service.ts` (`prepareArrivalFiles` → `assertDocumentFile`) | Content type by magic bytes | `incoming.service.test.ts` → "a .docx file is refused with a file type error and stores nothing (AC15)" | PASS | |
| WB14 | N8 | `apps/api/src/test/setup.ts` (`resetDatabase`) | QC deletes in one transaction | `apps/api/src/test/qc/reset-database.test.ts` | PASS | Test harness only |

N+1 (T09): the Surat Jalan guard is one `count`; the create writes attachments with one
`createManyAndReturn`; the arrival detail keeps one `include` (`incoming.service.ts:180`).

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| be | `docs/reviews/2026-11-20-arrival-sj-document-be-security.md` | 0 (SF1, SF2, SF4 fixed; SF3 part a fixed, parts b and c: accepted low risk) | PASS |
| fe | `docs/reviews/2026-11-20-arrival-sj-document-fe-security.md` | 0 | PASS |

`bun run check:security -- --base ee56c6dbd --head HEAD` on `a6dee621c`:
`security-quality: PASS (82 changed files, 2 security scope(s))`.

CODE review (another model family): `codex:gpt-6-luna`, effort high. Track fe: round 3,
APPROVED (`2026-11-20-arrival-sj-document-code-fe-r3.md`). Track be: round 2, APPROVED
(`-code-be-r2.md`). Whole branch: round 2, APPROVED on `a6dee621c` (`-code-branch-r2.md`).

## Findings

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| Q1 | low | verify | Full API suite on `36a5c90c2`: 6467 pass, 1 fail. `forecast/discontinue/material-report.service.test.ts` (50,000-row case) timed out at 180 s inside the full suite. The same file alone: 5 pass. The branch does not touch that module | BE (other module) | open, outside this change; not accepted or fixed here |
| Q2 | low | be security SF3 | One create holds about twice its body in memory; no concurrency cap on the route | BE | accepted risk, recorded in the module README; the user decides in the end stop |
| Q3 | low | verify | After the code fix `de4511f09` the full API suite was not run again. Rerun: `src/test/qc/attachment/` 30 pass, `incoming.routes.test.ts` 16 pass, `typecheck:heap`, `check:conventions`, `check:security` | QA | open for the final verify (`branch-finish` §2 decides) |
| Q4 | low | black box | No browser run and no manual case by the agent; every BB row rests on an automated test | QA | open until the user black box sign-off |

## Sign-off

- [ ] Every BB and WB row is PASS. (WB: yes. BB: automated evidence only; the user run is pending.)
- [x] No high or medium finding is open.
- [x] No password, token, cookie, or reset link appears in the evidence.

QA sign-off: pending (white box filled by claude:fable, 2026-11-21). Black box sign-off (solo mode): pending — user.
