# QC Incoming FE UIT

Status: all 35 cases ran on 19 October 2026: 35 Pass, 0 Fail, 0 Not run. The first run had 3 Fail results (UQC-10, UQC-11, UQC-14) from two product defects (D1, D2). The re-run after the fixes passed. See [Results (19 October 2026)](#results-19-october-2026) and [Re-run after the D1 and D2 fixes](#re-run-after-the-d1-and-d2-fixes).
The API live check of Integration A is separate: `docs/superpowers/reviews/2026-10-16-qc-incoming-verification.md` §Q17 documentation and Postman.

FE source of the controls in this document: branch `feature/qc-incoming-po`, commit `1bb76e39`.
If a control or a message changes after that commit, mark the case `TBD <!-- verify after FE implementation -->` and check it again.

## Scope and environment

- FE routes: `/qc/incoming`, `/qc/incoming/$slug`, `/qc/issue`, `/qc/issue/$slug`, `/qc/handover`, `/qc/handover/$slug`, `/purchase/po/$slug` (PO detail with `Catat Kedatangan` and `QC Incoming dan Sisa Supplier`), `/inventory/rm/stock`.
- FE: Vite dev server on port 3001 (`bun run dev` in `apps/web`). API: the configured origin.
- Database: a disposable test database with an exclusive slot. Do not use the development or production database for write cases.
- Storage: an S3-compatible target for attachments. If no storage target is available, the upload and download cases are blocked.
- Browser time zone: Asia/Jakarta. The API checks business dates in Asia/Jakarta.
- API contracts: [Incoming](../../apps/api/docs/application/qc/incoming/frontend-integration.md), [Goods Issue](../../apps/api/docs/application/qc/issue/frontend-integration.md), [handover](../../apps/api/docs/application/qc/handover/frontend-integration.md), [attachment](../../apps/api/docs/application/qc/attachment/frontend-integration.md).

## Actors and permissions

Use non-system accounts for every case. A system position passes every permission check, so it cannot prove a 403, a hidden control, or the maker-checker rule on the UI.
Give the keys through the Role (Jabatan) of each account. Do not hard-code a Divisi, Posisi, or Jabatan name.

| Actor | Permission keys | Use |
| --- | --- | --- |
| A1 QC officer | `qc:incoming:read`, `qc:incoming:create`, `qc:incoming:receive`, `qc:incoming:count`, `qc:incoming:decide`, `qc:incoming:cancel`, `qc:issue:read`, `qc:issue:write`, `qc:issue:return`, `qc:issue:settle`, `qc:handover:read`, `qc:handover:write`, `qc:handover:submit`, `qc:handover:cancel`, `qc:handover:print`, `purchase:po:local:read`, `purchase:po:local:receive`, `warehouse:read` | Arrival, receive, count, decision, Goods Issue, handover draft, print |
| A2 QC corrector | A1 + `qc:incoming:correct`, `qc:issue:reverse`, `purchase:po:local:reverse` | Corrections and reversals |
| A3 Kepala QC | `qc:handover:read`, `qc:handover:approve-qc`, `qc:handover:print`, `purchase:po:local:read` | QC approval stage |
| A4 Kepala Gudang RM | `qc:handover:read`, `qc:handover:approve-rm`, `purchase:po:local:read` | RM approval stage |
| A5 RM receiver | `qc:handover:read`, `qc:handover:receive`, `qc:handover:reverse`, `purchase:po:local:read`, `user:read` | RM receipt and reversal |
| A6 RM receiver without user list | A5 without `user:read` | Surrendering officer fallback |
| A7 Arrival creator without warehouse list | `qc:incoming:read`, `qc:incoming:create`, `purchase:po:local:read`, `purchase:po:local:receive` | QC warehouse fallback |
| A8 Purchase viewer | `purchase:po:local:read`, `qc:incoming:read` | PO coverage and the Incoming list of a PO |
| A9 Import-only QC | A1 QC keys + `purchase:po:import:read`, `purchase:po:import:receive` (no `local` keys) | Purchase category isolation |
| A10 No QC access | `purchase:po:local:read` only | Route guard and 403 |
| A11 RM stock reader | `inventory:rm-stock:read` | Operational RM stock |

Permission dependencies at `1bb76e39`:

- An arrival creator needs `warehouse:read` for the QC warehouse list (`GET /warehouse?stock_role=QC_INCOMING`). Without it, the list shows only the QC warehouses of the 100 latest Incoming documents (A7).
- The surrendering officer choice in `Terima di Gudang RM` needs `user:read` (`GET /users`). Without it, the choices are only the approval actors of the document (A6).
- QC keys never give Purchase category access. Each QC action also needs the PO category key.

## Fixtures

Create the fixtures through the API or a seed script on the test slot. Use the prefix `UIT-QC-` for codes, names, and SJ numbers.

| ID | Fixture |
| --- | --- |
| F1 | Supplier `UIT-QC-SUPL` (LOCAL) and supplier `UIT-QC-SUPI` (IMPORT). RM `UIT-QC-RM1` and `UIT-QC-RM2`. |
| F2 | RM warehouse `UIT-QC-WH-RM` (`RAW_MATERIAL`, `STANDARD`). QC warehouse `UIT-QC-WH-QC` (`RAW_MATERIAL`, `QC_INCOMING`). |
| F3 | PO-A: LOCAL, `ORDERED`, RM1 qty 100, destination `UIT-QC-WH-RM`. |
| F4 | PO-B: LOCAL, `ORDERED`, RM1 qty 100 and RM2 qty 50, destination `UIT-QC-WH-RM`. |
| F5 | PO-C: IMPORT, `ORDERED`, RM1 qty 20, destination `UIT-QC-WH-RM`. |
| F6 | PO-D: LOCAL, `PARTIALLY_RECEIVED` with a legacy receipt (before the QC cutover): qty 70 and `missing_qty` 10 of 100. |
| F7 | Attachments: valid PDF (< 1 MiB), valid PNG, a 51 MiB PDF, a `.txt` file renamed to `.pdf`. |
| F8 | A second browser session of the same actor for the conflict case. |
| F9 | Four distinct accounts for the handover: maker (A1), Kepala QC (A3), Kepala Gudang RM (A4), RM receiver (A5). |

Record the PO open quantity, the QC lot balances, and the RM stock of `UIT-QC-RM1` and `UIT-QC-RM2` before each write case.

## Case matrix

State values: `Not run`, `Pass`, `Fail`, `Blocked`. "PO-A open" is the `Sisa supplier` value on the PO detail.

| ID | Acceptance | Actor | Steps | Expected UI | Expected API (Network) | Cleanup | State |
| --- | --- | --- | --- | --- | --- | --- | --- |
| UQC-01 | QC-01 | A1 | Open PO-A detail. Click `Catat Kedatangan`. Set `Nomor SJ` `UIT-QC-SJ1`, `Tanggal SJ` today, `Gudang QC` `UIT-QC-WH-QC`, `Qty SJ` 60. Submit. | Dialog closes. The PO card `QC Incoming dan Sisa Supplier` shows `Kedatangan aktif` 60 and `Sisa supplier` 100. RM stock does not change. | `POST /qc/incoming` 201, `status` `AWAITING_RECEIPT`, `summary.received_qty` 0; PO `qc.active_incoming_qty` 60 | Cancel the Incoming if a later case does not use it | Pass |
| UQC-02 | QC-02 | A1 | Open the UQC-01 Incoming. Click `Terima Fisik`. Set `Tanggal terima fisik` today, `Jumlah diterima` 60. Click `Terima ke HOLD`. | Status badge `Hitung Kuantitas` (`QUANTITY_CHECK`). One lot with HOLD 60 at `UIT-QC-WH-QC`. | `POST /qc/incoming/:slug/receive` 201; `receipt.receipt_number` `RCV-…`; lot `hold_qty` 60 | None | Pass |
| UQC-03 | QC-03 | A8 | Open PO-A after UQC-02. | PO status `PARTIALLY_RECEIVED`. `Diterima QC` 60, `Dalam QC` 60, `Sisa supplier` 40. | `GET /purchase/po/:slug` 200; `qc.received_qc_qty` 60, `qc.supplier_open_qty` 40 | None | Pass |
| UQC-04 | QC-04 | A1 | Record a second arrival on PO-A with `Qty SJ` 40. Receive 40. Open PO-A. | PO status `RECEIVED`. The lots stay HOLD in QC. | Receive 201; PO `status` `RECEIVED`, `qc.in_qc_qty` 100 | None | Pass |
| UQC-05 | QC-05 | A1 | On PO-B, record an arrival of RM1 100 and receive 100. Click `Hitung Kuantitas`. Clear `Jumlah fisik sesuai SJ`. Set `Jumlah aktual` 98 and `Alasan selisih`. Click `Simpan Hitung`. | Lot accepted 98, HOLD 98. `Terverifikasi` 98 with `koreksi hitung -2`. PO-B RM1 `Koreksi hitung` -2 and `Sisa supplier` 2. | `POST /qc/incoming/:slug/counts` 201; lot `counts[0].delta_qty` -2; PO item `qc.count_adjustment_qty` -2, `qc.supplier_open_qty` 2 | None | Pass |
| UQC-06 | QC-06 | A8 | Open PO-B after UQC-05. Then open PO-D (legacy). | PO-B `missing_qty` stays 0; the shortage is the count correction. PO-D keeps its legacy settled missing 10. | PO-B `missing_qty` 0, `qc.legacy_settled_missing_qty` 0; PO-D `qc.legacy_settled_missing_qty` 10 | None | Pass |
| UQC-07 | QC-07 | A1 | On PO-B, record a follow-up arrival of RM1 `Qty SJ` 2 with SJ `UIT-QC-SJ3`. Receive 2. Open PO-B. | PO-B lists two Incoming documents. The receipt list has one receipt per arrival, no duplicate. RM1 `Sisa supplier` 0. | Create 201 with the same `po.slug`; receive 201 with a new `receipt_number` | None | Pass |
| UQC-08 | QC-08 | A1 | On PO-B, record and receive RM2 as two batches (`Tambah batch`): 30 batch `B1` and 20 batch `B2`. Count both. Decide only `B1` (GOOD 30). | `B1` GOOD 30. `B2` stays HOLD 20. Status badge `Cek Kualitas` (`QUALITY_CHECK`). | Decisions 201 with one item; `B2` `hold_qty` 20 | None | Pass |
| UQC-09 | QC-09 | A1 | On lot `B2`, open `Keputusan Kualitas`. Set GOOD 15 and REJECT 10 (total 25 > HOLD 20). Submit. | The dialog shows the API message `Keputusan lot … melebihi saldo HOLD`. Balances do not change. | `POST …/decisions` 400 `STOCK_INSUFFICIENT` | None | Pass |
| UQC-10 | Pass (re-run) | `int-c/10-count-matches-sj.png`, `int-c/10-counted-at-wib.png`, `int-c/uqc-10-detail-entry-lot-rows.png`, `int-c/10-issue-posted.png` | Re-run by Integration C. Count with `Jumlah fisik sesuai SJ` (single lot) → 201, decision GOOD 60 → 201. `Keluarkan Barang` on the Incoming detail shows 1 lot row, and `Posting Pengeluaran` is enabled. `POST /qc/issue` (CONSUMPTION, SAMPLING, GOOD 2) → 201 `POSTED`. Lot GOOD 58, `Pemakaian permanen` 2. PO-A stays `RECEIVED`, `Sisa supplier` 0. D1 check: `counted_at` `2026-10-19T08:21:43.083Z`, count `created_at` `2026-10-19T08:21:43.089Z` (6 ms). The lot row shows `Dihitung 19 Okt 2026, 15.21 WIB`; the wall clock was 15.21 WIB. First run: Fail (D1, D2), see the first-run evidence below. |
| UQC-11 | Pass (re-run) | `int-c/uqc-11-detail-entry-lot-rows.png`, `int-c/11-issue-list-outstanding.png` | Re-run by Integration C. `Keluarkan Barang` on the Incoming detail shows 1 lot row. `POST /qc/issue` (LOAN, GOOD 5, `due_date` 2026-10-20) → 201, `summary.outstanding_qty` 5. Lot GOOD 53, `Pinjaman outstanding` 5. First run: Fail (D2). |
| UQC-12 | QC-12 | A1 | On the UQC-11 loan, click `Catat Pengembalian` with qty 2. Then try qty 4 (outstanding is 3). | First: status `Kembali Sebagian` (`PARTIALLY_RETURNED`), lot HOLD +2. Second: the API message `Jumlah melebihi sisa pinjaman yang belum kembali`. | Return 201; then 400 `QC_QUANTITY_MISMATCH` | None | Pass |
| UQC-13 | QC-13 | A1 | Click `Selesaikan Pinjaman` with qty 3 and a reason. | Status `Diselesaikan` (`SETTLED`). Lot `Pemakaian permanen` +3, `Pinjaman outstanding` 0. QC GOOD does not drop a second time. | `POST …/settlements` 201; RM stock of the QC warehouse unchanged | None | Pass |
| UQC-14 | Pass (re-run) | `int-c/14-draft-full-free-good.png`, `int-c/uqc-14-detail-entry-lot-rows.png`, `int-c/14-issue-refused.png` | Re-run by Integration C. Draft of all free GOOD of `B1` (30): `POST /qc/handover` → 201. `Keluarkan Barang` on the Incoming detail shows 2 lot rows (`B1`, `B2`). Issue of 1 GOOD from `B1`: `POST /qc/issue` → 400 `STOCK_INSUFFICIENT`, `Saldo GOOD bebas lot LOT-202610-00005 tidak mencukupi`. Cleanup: `POST …/cancel` → 200 `CANCELLED`. First run: Fail (D2). |
| UQC-15 | QC-15 | A1, A4, A3 | A1 submits a draft (`Ajukan Approval`). A4 opens it. Then A3 approves. | A4 sees no `Setujui` button while the stage is QC. After A3 approves, status `Menunggu Kepala Gudang RM` and A4 sees `Setujui (Kepala Gudang RM)`. | Submit 200; approve-qc 200; `pending_stage` `RM` | None | Pass |
| UQC-16 | QC-16 | A1 (with `qc:handover:approve-qc` added for this case), A3 | As the maker, open the submitted draft. In DevTools, send `POST /qc/handover/:slug/approve-qc`. Then A3 approves and tries approve-rm from DevTools with an added key. | The maker sees no approve button. | Maker: 400 `QC_APPROVAL_ACTOR_INVALID`. A3 at RM stage: 400 `QC_APPROVAL_ACTOR_INVALID` (`Actor tahap QC dan RM harus berbeda`) | Remove the added keys | Pass |
| UQC-17 | QC-17 | A1, A3 | After the QC approval, A1 opens `Revisi` and changes the qty. Save. Open the detail. | Status `DRAFT`, revision +1. The approval history shows the old QC approval as not effective. | `PATCH /qc/handover/:slug` 200; `approvals[0].effective` false | None | Pass |
| UQC-18 | QC-18 | A3, A4, A5, A11 | Approve the revision at both stages. A11 checks RM stock. A5 clicks `Terima di Gudang RM`, chooses the surrendering officer, ticks the physical check, and clicks `Konfirmasi Terima`. A11 checks RM stock again. | Approvals do not change RM stock. After receipt: status `Diterima RM` (`RECEIVED`); QC GOOD down and RM GOOD up by the same qty, one time. | approve 200 (no stock change); receive 201 with `receive_posting_group_id` | Reverse in UQC-21 if needed | Pass |
| UQC-19 | QC-19 | A1 | On the UQC-18 handover, click `Cetak`. | A print window shows the handover number, revision, PO, Incoming, and SJ references, suppliers, five signature boxes (`Dibuat oleh`, `Disetujui` Kepala QC, `Disetujui` Kepala Gudang RM, `Diserahkan oleh`, `Diterima oleh`), and no watermark. | `GET /qc/handover/:slug/print-data` 200; `watermark` `null`, 5 `signatures` | Close the print window | Pass |
| UQC-20 | QC-20 | A8 | Open the PO of the UQC-08 lot after a REJECT decision. | The PO shows no supplier claim and no open quantity change from the REJECT. REJECT stays in QC (`Dalam QC`). | PO `qc.supplier_open_qty` unchanged; no claim request | None | Pass |
| UQC-21 | QC-21 | A2, A5 | Reverse the UQC-10 issue (`Balik Pengeluaran`). Reverse the UQC-18 handover (`Balik Penyerahan`, confirm the physical return). Then use RM GOOD of `UIT-QC-RM1` elsewhere and try to reverse a received handover again. | Each reversal shows the new status. The last reversal fails with the API message `Saldo kondisi stok tidak mencukupi`. No balance goes negative. | Reverse issue 201; reverse handover 201; then 400 `STOCK_INSUFFICIENT` | None | Pass |
| UQC-22 | QC-22 | A1 | Submit a count. Set DevTools offline before the response, go online, and submit the same form again. Then resend the first request with a changed qty from the Network panel. | One count only in the lot history. | First 201; retry 200 with `replayed: true`; changed payload with the same key 409 `IDEMPOTENCY_CONFLICT` | None | Pass |
| UQC-23 | QC-23 | A1 | After the cases above, open an Incoming detail timeline and the activity log. | The timeline lists each event (`INCOMING_CREATED`, `INCOMING_RECEIVED`, `INCOMING_COUNTED`, `INCOMING_DECIDED`, attachment events). The activity log has one row per new mutation and no row for a replay. | Detail `timeline[]` matches the actions | None | Pass |
| UQC-24 | QC-24 | A9, A1 | A9 opens `/qc/incoming`. Then A9 opens the URL of a LOCAL Incoming. A1 uploads the valid PDF to an Incoming (`Tambah Lampiran`, `Unggah`) and A9 opens its download URL from DevTools. | A9 sees only PO-C Incoming documents. The LOCAL detail shows an error. | List 200 without LOCAL rows; LOCAL detail 403 `Permission required: purchase:po:local:read`; download 403 | Delete the attachment | Pass |
| UQC-25 | QC-25 | A11 | Open `/inventory/rm/stock`. Find `UIT-QC-RM1`. | QC HOLD, GOOD, and REJECT at `UIT-QC-WH-QC` count in `TOTAL`, not in `TERSEDIA`. TBD <!-- verify after FE implementation: exact column values --> | `GET /inventory/rm/stock` 200; `available_qty` excludes the QC warehouse | None | Pass |
| UQC-P1 | QC-24 | A10 | Open `/qc/incoming`, `/qc/issue`, and `/qc/handover` by URL. Check the sidebar. | The route guard denies each page. The sidebar has no QC group. PO-A detail has no `Catat Kedatangan`. | No QC GET with 200 | None | Pass |
| UQC-P2 | QC-24 | A1 | In DevTools, send `POST /qc/incoming/:slug/corrections` with the A1 token. | — | 403 `FORBIDDEN` (`Permission required: qc:incoming:correct`) | None | Pass |
| UQC-P3 | QC-24 | A7 | Open PO-A and click `Catat Kedatangan`. Open the `Gudang QC` select. | Only the QC warehouses of recent Incoming documents show. On an empty database: `Belum ada gudang QC yang dapat dipilih. Role Anda perlu akses baca gudang (warehouse:read); hubungi admin.` | No `GET /warehouse` request; `GET /qc/incoming?take=100` 200 | None | Pass |
| UQC-P4 | QC-24 | A6 | Open an `APPROVED` handover. Click `Terima di Gudang RM`. Open `Petugas penyerah`. | Only the approval actors of the document show. | No `GET /users` request | None | Pass |
| UQC-K1 | — | A1 | Use the keyboard only: open `Hitung Kuantitas`, move through each field with `Tab`, toggle the checkbox with `Space`, submit with `Enter`. Repeat for `Terima di Gudang RM` (A5). | Focus order follows the fields. Every control, including the checkbox and the select, is in the Tab order. `Esc` closes the dialog. | Same requests as the mouse flow | None | Pass |
| UQC-M1 | — | A1 | Set the viewport to 390 × 844. Open the Incoming list, an Incoming detail, the count dialog, the issue list, and a handover detail. | No horizontal page scroll. Tables scroll inside their container. Dialog buttons stay visible. Action buttons wrap. | — | None | Pass |
| UQC-X1 | QC-22 | A1 (F8) | Open the same Incoming in two sessions. Record a count in session 1. Submit a count in session 2 without a reload. | Session 2 shows the API message `Versi dokumen sudah berubah, muat ulang data`. The detail reloads. A second submit with the new version succeeds. | Session 2: 409 `STALE_VERSION`, then a `GET /qc/incoming/:slug` refetch, then 201 with a new key | None | Pass |
| UQC-PR1 | QC-19 | A1 | Click `Cetak` on a `DRAFT`, a `REJECTED`, a `CANCELLED`, and a `REVERSED` handover. | Watermarks `BELUM DISETUJUI`, `DITOLAK`, `DIBATALKAN`, `REVERSED`. Empty signature boxes for the steps that did not happen. | print-data 200 with `watermark` `NOT_APPROVED`, `REJECTED`, `CANCELLED`, `REVERSED` | None | Pass |
| UQC-PR2 | QC-19 | A1 | Block popups in the browser. Click `Cetak`. | The page shows `Popup diblokir browser. Izinkan popup untuk situs ini lalu coba lagi.` | print-data 200 | Allow popups again | Pass |
| UQC-A1 | QC-23 | A1 | On an Incoming, upload the 51 MiB PDF, then the renamed `.txt`. | 51 MiB: `Ukuran maksimal 50 MB`, no request. Renamed `.txt` with type `text/plain`: `Format harus PDF, JPEG, PNG, atau WebP`, no request. TBD <!-- verify after FE implementation: a renamed file that the browser reports as application/pdf --> | 51 MiB: none. Renamed file reported as PDF: 400 `DOCUMENT_FILE_INVALID` | None | Pass |

## Network proof

For each case, record in DevTools Network: the method, the path, the status, and the `code` of an error body.
For write cases, also record the `idempotency_key` of the request and `replayed` of the response.

## Viewports

- Desktop: 1440 × 900.
- Mobile: 390 × 844 (UQC-M1).

## Cleanup

1. Cancel each open arrival (`Batalkan Kedatangan`) and each open handover (`Batalkan`).
2. Reverse each Goods Issue and each received handover that a case created, if the case did not reverse it.
3. Do not delete QC documents or attachments through SQL on a shared database. QC documents stay for audit.
4. On a disposable test database, delete the `UIT-QC-` fixtures in FK order: attachments, audit events, approvals, handover items, handovers, issue corrections, returns, settlements, issue items, issues, coverage corrections (reversals first), Incoming corrections, decisions, counts, lots, Incoming items, Incoming documents, receipt items, receipts, movements, balances, PO, RM, warehouses, suppliers.
5. Delete the storage objects under `qc-attachments/` that the run created.
6. Record the test slot release in the verification report.

## Mutation risk

- Every write case changes QC balances, the PO coverage, the PO status, RM stock, or storage. Run them only on the disposable test slot.
- Receive and count change the PO version. Reload the PO detail before a Purchase action.
- A handover receipt moves RM GOOD into the RM warehouse. A reversal fails after that stock is used.
- An attachment upload writes an object to storage before the database row. A failed upload deletes its object. A replay deletes the second object.
- QC documents and approvals are permanent audit records. The cleanup on a shared database is a cancel or a reversal, not a delete.

## Sign-off

| Area | Result |
| --- | --- |
| Automated API (Integration A live check) | See the verification report §Q17 documentation and Postman |
| Browser and visual | 19 October 2026: Integration B ran all 35 cases and 2 extra checks: 32 Pass, 3 Fail from two product defects (D1, D2). Integration C ran UQC-10, UQC-11, and UQC-14 again after the fixes: 3 Pass. Total 35 Pass, 0 Fail. |
| Business acceptance | Pending user assessment |

## Results (19 October 2026)

Run by the Integration B worker (task `task_9ad3b185f33e`, dispatch `ctx_4a005f24f3a2`) on branch `feature/qc-incoming-po` at `3a0908f9`. The FE source of the run is `3a0908f9`. The FE QC files did not change after `1bb76e39`.

Environment:

- API `bun src/server.ts` on `localhost:3000` and a local S3 stub on `127.0.0.1:9555`. The stub accepts `PUT`, `DELETE`, `HEAD`, and `GET` in memory only. The run used no import worker.
- Database `flamboyan_stock_test`, Redis db 4. `env.sh` validated the database name and refused a run when `apps/api/.env` exists. The project seed ran first (`SEED_TARGET_DB=flamboyan_stock_test`, exit 0).
- FE `bun run dev` on port 3001 with `VITE_API_URL=http://localhost:3000`. The browser called the API directly (CORS allows `localhost:3001`).
- Chromium headless (Playwright), time zone `Asia/Jakarta`, locale `id-ID`, viewport 1440 × 900. UQC-M1 used 390 × 844.
- Actors A1–A11: one division, one position per actor, and one Role per actor through `POST /rbac/divisions`, `POST /rbac/positions`, `POST /rbac/roles`, and `PUT /rbac/roles/:id/permissions`. Accounts through `POST /users`. No position is a system position.
- Fixtures F1–F6: warehouses through `POST /warehouse`. Suppliers, RMs, POs, and the PO-D legacy receipt through a seed script (Prisma) with the `UIT-QC-` prefix. F7 used a 125-byte PDF, a 51 MiB PDF, and in-memory files. F8 was a second browser context of A1.

Harness notes (setup, not product failures):

- The login rate limit allows 30 attempts for each IP in 15 minutes. The harness logs in more often than that. The harness deleted the `login_attempts:*` keys in Redis db 4 before each login.
- UQC-16 added `qc:handover:approve-qc` to the A1 Role and `qc:handover:approve-rm` to the A3 Role through `PUT /rbac/roles/:id/permissions`. The harness removed the keys at the end of the case, and both actors logged in again.
- UQC-21 used RM1 GOOD in `UIT-QC-WH-RM` "elsewhere" with a ledger entry of -5 (seed script, `postStockEntries`).
- UQC-18: the surrendering officer was `UIT QC A11`. The first harness selector matched `UIT QC A11` before `UIT QC A1`. The choice is valid for the case. Later runs use an exact match.
- Requests marked "outside the page" were sent with the token of the actor, as a DevTools request would send them.

Screenshots are in [`docs/superpowers/reviews/assets/qc-incoming-uit/`](../superpowers/reviews/assets/qc-incoming-uit/). Network values are the browser requests under `/api/app`. The table does not show the `GET` requests that returned 200.

| ID | State | Evidence (screenshot) | Network (method path → status) and notes |
| --- | --- | --- | --- |
| UQC-01 | Pass | `01-incoming-created.png`, `01-po-a-coverage.png` | `POST /qc/incoming` → 201, `status` `AWAITING_RECEIPT`, `replayed` false, `summary.received_qty` 0. PO-A card: `Kedatangan aktif` 60, `Sisa supplier` 100. `qc.active_incoming_qty` 60. RM stock of `UIT-QC-RM1` did not change. |
| UQC-02 | Pass | `02-received-hold.png` | `POST /qc/incoming/:slug/receive` → 201, `status` `QUANTITY_CHECK`. Receipt `RCV-202610-0001`. Lot `LOT-202610-00001` HOLD 60 at `UIT-QC-WH-QC`. |
| UQC-03 | Pass | `03-a8-po-a.png` | A8: PO-A `PARTIALLY_RECEIVED`. `Diterima QC` 60, `Dalam QC` 60, `Sisa supplier` 40. `qc.received_qc_qty` 60, `qc.supplier_open_qty` 40. |
| UQC-04 | Pass | `04-po-a-received.png` | Second arrival `UIT-QC-SJ2`: create 201, receive 201. PO-A `RECEIVED`, `qc.in_qc_qty` 100. Both lots stay HOLD. |
| UQC-05 | Pass | `05-count-dialog.png`, `05-counted.png`, `05-po-b-coverage.png` | `Jumlah fisik sesuai SJ` is clear by default. `POST …/counts` → 201. Lot accepted 98, HOLD 98, `counts[0].delta_qty` -2. PO-B RM1: `Koreksi hitung` -2, `Sisa supplier` 2 (`qc.count_adjustment_qty` -2, `qc.supplier_open_qty` 2). |
| UQC-06 | Pass | `06-po-b.png`, `06-po-d-legacy.png` | PO-B RM1 `missing_qty` 0, `qc.legacy_settled_missing_qty` 0. PO-D `qc.legacy_settled_missing_qty` 10, `qc.supplier_open_qty` 20. |
| UQC-07 | Pass | `07-po-b-two-incomings.png` | `UIT-QC-SJ3`: create 201, receive 201. PO-B lists two Incoming documents for RM1. Receipts `RCV-202610-0003` and `RCV-202610-0004` (one for each arrival). RM1 `Sisa supplier` 0. |
| UQC-08 | Pass | `08-b1-good-b2-hold.png` | RM2 50 received as `B1` 30 and `B2` 20 (`Tambah batch`): receive 201. Count of both lots (actual quantity per lot) → 201. Decision for `B1` only → 201. `B1` GOOD 30, `B2` HOLD 20. Badge `Cek Kualitas`. |
| UQC-09 | Pass | `09-over-hold.png` | `B2` GOOD 15 + REJECT 10: `POST …/decisions` → 400 `STOCK_INSUFFICIENT`. The dialog shows `Keputusan lot LOT-202610-00006 melebihi saldo HOLD`. `B2` HOLD stays 20. |
| UQC-20 | Pass | `20-po-b-after-reject.png` | `B2` GOOD 15 + REJECT 5: `POST …/decisions` → 201 (`INSPECTION_COMPLETED`). A8 PO-B RM2: `qc.supplier_open_qty` 0 and `qc.in_qc_qty` 50 before and after. No claim request. |
| UQC-10 | **Fail** (D1, D2) | `10-count-matches-sj.png`, `10-issue-dialog-no-lot-rows.png`, `uqc-10-detail-entry-no-lot-rows.png`, `10-counted-at-shift.png`, `10-issue-posted.png` | Count with `Jumlah fisik sesuai SJ` (single lot) → 201, decision GOOD 60 → 201. D2: `Keluarkan Barang` on the Incoming detail opens the dialog without lot rows. Workaround: `/qc/issue` → `Catat Pengeluaran` → `Pilih Incoming`. `POST /qc/issue` (CONSUMPTION, SAMPLING, GOOD 2) → 201 `POSTED`. Lot GOOD 58, `Pemakaian permanen` 2. PO-A stays `RECEIVED`, `Sisa supplier` 0. D1: the lot row shows the count time 7 hours late. |
| UQC-11 | **Fail** (D2) | `uqc-11-detail-entry-no-lot-rows.png`, `11-issue-list-outstanding.png` | D2 again; workaround as UQC-10. `POST /qc/issue` (LOAN, GOOD 5, `due_date` tomorrow) → 201, `summary.outstanding_qty` 5. Lot GOOD 53, `Pinjaman outstanding` 5. |
| UQC-12 | Pass | `12-partially-returned.png`, `12-over-outstanding.png` | Return 2: `POST …/returns` → 201, `Kembali Sebagian`, lot HOLD +2. Return 4: `POST …/returns` → 400 `QC_QUANTITY_MISMATCH`; the dialog shows `Jumlah melebihi sisa pinjaman yang belum kembali`. |
| UQC-13 | Pass | `13-settled.png` | `POST …/settlements` (qty 3) → 201 `SETTLED`. Lot `Pemakaian permanen` 5, `Pinjaman outstanding` 0, GOOD stays 53. RM stock did not change. |
| UQC-14 | **Fail** (D2) | `14-draft-full-free-good.png`, `uqc-14-detail-entry-no-lot-rows.png`, `14-issue-refused.png` | Draft of all free GOOD of `B1` (30): `POST /qc/handover` → 201. D2 again; workaround as UQC-10. Issue of 1 GOOD from `B1`: `POST /qc/issue` → 400 `STOCK_INSUFFICIENT`, `Saldo GOOD bebas lot LOT-202610-00005 tidak mencukupi`. Cleanup: `POST …/cancel` → 200 `CANCELLED`. |
| UQC-15 | Pass | `15-a4-no-approve-at-qc.png`, `15-a4-approve-at-rm.png` | `POST …/submit` → 200. A4 at stage QC: no `Setujui` button. A3: `POST …/approve-qc` → 200, `pending_stage` `RM`. A4 then sees `Setujui (Kepala Gudang RM)`. |
| UQC-16 | Pass | `16-maker-no-approve.png`, `16-qc-approver-no-rm-approve.png` | A1 with `qc:handover:approve-qc` added: no approve button; outside the page `POST …/approve-qc` → 400 `QC_APPROVAL_ACTOR_INVALID`. A3 with `qc:handover:approve-rm` added, at stage RM: no approve button; outside the page `POST …/approve-rm` → 400 `QC_APPROVAL_ACTOR_INVALID` (`Actor tahap QC dan RM harus berbeda`). Keys removed. |
| UQC-17 | Pass | `17-revised-old-approval.png` | `Revisi`, qty 10 → 8: `PATCH /qc/handover/:slug` → 200, `DRAFT`, revision 2, `approvals[0].effective` false. History shows `(revisi lama, tidak berlaku)`. |
| UQC-18 | Pass | `18-rm-stock-before-receipt.png`, `18-receive-dialog.png`, `18-received.png`, `18-rm-stock-after-receipt.png` | Submit 200, approve-qc 200 (A3), approve-rm 200 (A4). The approvals did not change RM stock. A5: `POST …/receive` → 201 `RECEIVED` with `receive_posting_group_id`. RM1 aggregate: GOOD 53 before and after (QC GOOD -8, RM GOOD +8), `TERSEDIA` 0 → 8. Lot `Diserahkan` 8. |
| UQC-19 | Pass | `19-print-received.png` | `GET …/print-data` → 200, `watermark` null, 5 `signatures`. The print window shows `QCH-202610-00002 · Revisi 2`, PO `UIT-QC-PO-A`, `QCI-202610-00001`, SJ `UIT-QC-SJ1`, supplier, and five boxes: `Dibuat oleh` (A1), `Disetujui` Kepala QC (A3), `Disetujui` Kepala Gudang RM (A4), `Diserahkan oleh` (A11), `Diterima oleh` (A5). No watermark. |
| UQC-21 | Pass | `21-issue-reversed.png`, `21-handover-reversed.png`, `21-reverse-refused.png` | A2: `POST /qc/issue/:slug/reverse` → 201 `REVERSED`. A5: `POST /qc/handover/:slug/reverse` (physical return ticked) → 201 `REVERSED`. RM1 GOOD 5 used elsewhere, then reverse of handover `QCH-202610-00004` → 400 `STOCK_INSUFFICIENT`, `Saldo kondisi stok tidak mencukupi`. RM1 `TERSEDIA` 5 → 0; no negative balance. |
| UQC-22 | Pass | `22-network-failure.png`, `22-after-retry.png` | First `POST …/counts` reached the API (201); the browser got `net::ERR_FAILED`. Second submit of the same form → 200 `replayed` true, same `idempotency_key`. Outside the page, the first key with a changed qty → 409 `IDEMPOTENCY_CONFLICT`. The lot has one count. |
| UQC-23 | Pass | `23-timeline.png` | Timeline of `QCI-202610-00001`: `INCOMING_CREATED`, `INCOMING_RECEIVED`, `INCOMING_COUNTED`, `INCOMING_DECIDED`, `ATTACHMENT_ADDED`. Activity log for `QCI-202610-00004` (A1): 3 rows (created, received, counted). The UQC-22 replay added no row. |
| UQC-24 | Pass | `24-a9-list-import-only.png`, `24-a9-local-detail-error.png`, `24-a1-attachment.png` | A9 created a PO-C arrival through the API (201). A9 list → 200, PO-C rows only. A9 LOCAL detail → 403 `Permission required: purchase:po:local:read`; the page shows `Gagal memuat Incoming.` with `Coba lagi`. A1 upload `POST /qc/attachment/INCOMING/:slug` → 201. A9 download (outside the page) → 403; A1 download → 200. |
| UQC-25 | Pass | `25-rm-stock-qc-excluded.png` | `GET /inventory/rm/stock` → 200. RM1 row: `TOTAL` 195, `TERSEDIA` 8 (RM warehouse only), GOOD 53, HOLD 142. QC lots of RM1 hold 187. `available_qty` excludes the QC warehouse. |
| UQC-P1 | Pass | `p1-a10-redirect.png`, `p1-a10-po-a-no-arrival.png` | A10: the three QC routes redirect to `/` (Dashboard). The sidebar has no QC entry. PO-A has no `Catat Kedatangan`. No QC `GET` with 200. |
| UQC-P2 | Pass | `p2-a1-no-correction.png` | Outside the page, A1 `POST …/corrections` → 403 `FORBIDDEN` (`Permission required: qc:incoming:correct`). A1 sees no `Koreksi` control. |
| UQC-P3 | Pass | `p3-a7-qc-warehouse-options.png` | A7 on PO-D: the `Gudang QC` select offers `UIT-QC-WH-QC` only. No `GET /warehouse`; `GET /qc/incoming?take=100` → 200. |
| UQC-P4 | Pass | `p4-a6-surrender-options.png` | A6 on approved handover `QCH-202610-00004`: `Petugas penyerah` offers `UIT QC A3` and `UIT QC A4` (the approval actors). No `GET /users`. |
| UQC-K1 | Pass | `k1-count-keyboard.png`, `k1b-receive-keyboard.png`, `k1b-received.png` | Count (A1, PO-D arrival): focus starts on `Catat hitung lot ini` → `Jumlah fisik sesuai SJ` → `Batal` → `Simpan Hitung`. `Space` ticks, `Enter` submits (201), `Esc` closes. Receive (A5): focus starts on the checkbox → `Batal` → `Konfirmasi Terima` → `Close` → `Petugas penyerah`. `Enter` opens the select, `ArrowDown` + `Enter` picks, `Space` ticks, `Enter` submits (201). |
| UQC-M1 | Pass | `m1-incoming-list.png`, `m1-incoming-detail.png`, `m1-count-dialog.png`, `m1-issue-list.png`, `m1-handover-detail.png` | 390 × 844: no horizontal page scroll on the four pages. The count dialog is 358 px wide and `Simpan Hitung` shows. |
| UQC-X1 | Pass | `x1-session2-stale.png`, `x1-session2-after-retry.png` | Session 1 count → 201. Session 2 → 409 `STALE_VERSION`, then `GET /qc/incoming/:slug` → 200. The dialog shows `Versi dokumen sudah berubah, muat ulang data`. Second submit → 201 with a new key. |
| UQC-PR1 | Pass | `pr1-h2-rejected.png`, `pr1-print-draft.png`, `pr1-print-rejected.png`, `pr1-print-cancelled.png`, `pr1-print-reversed.png` | A3 `Tolak`: `POST …/reject` → 200 `REJECTED`. print-data → 200 with `watermark` `NOT_APPROVED`, `REJECTED`, `CANCELLED`, `REVERSED`. Print text `BELUM DISETUJUI`, `DITOLAK`, `DIBATALKAN`, `REVERSED`. |
| UQC-PR2 | Pass | `pr2-popup-blocked.png` | `window.open` returns null. The page shows `Popup diblokir browser. Izinkan popup untuk situs ini lalu coba lagi.` |
| UQC-A1 | Pass | `a1-51mib.png`, `a1-renamed-txt.png`, `a1-fake-pdf-refused.png` | 51 MiB: `Ukuran maksimal 50 MB`, no request. Renamed `.txt` as `text/plain`: `Format harus PDF, JPEG, PNG, atau WebP`, no request. Text file reported as `application/pdf`: `POST /qc/attachment/INCOMING/:slug` → 400 `DOCUMENT_FILE_INVALID`; the dialog shows `File harus PDF, JPEG, PNG, atau WebP dan isinya sesuai format`. |

Extra checks (not in the case matrix):

| Check | State | Evidence (screenshot) | Notes |
| --- | --- | --- | --- |
| S1 loading, error, and empty states (A1, `/qc/incoming`) | Pass | `s1-empty.png`, `s1-loading.png`, `s1-loading-skeleton.png`, `s1-error.png` | Empty search: `Belum ada Incoming`. A slow request on a cached list keeps the previous rows. A blocked request shows skeleton rows, then `Gagal memuat daftar Incoming.` with `Coba lagi` after 6 attempts (query retry). |
| R1 read-only controls (A8) | Pass | `r1-a8-read-only.png` | Incoming detail: no `Terima Fisik`, `Hitung Kuantitas`, `Keputusan Kualitas`, `Keluarkan Barang`, `Tambah Lampiran`, or `Batalkan`. `/qc/handover` redirects to `/`. |

### Re-run after the D1 and D2 fixes

Run by the Integration C worker (task `task_349e3b38d361`, dispatch `ctx_8210d46d47a7`) on branch `feature/qc-incoming-po` at `dcdbb84c`. The run used the same environment, seed, fixtures F1–F6, actors A1–A11, and S3 stub as the first run.

- Fixes: `c1a40400` and `e5c04936` (D1: every QC raw write stores `NOW() AT TIME ZONE 'UTC'`). `cc0b90ea` and `dcdbb84c` (D2: the dialog keeps the lot rows of a cached Incoming, and `Posting Pengeluaran` is disabled while no row exists).
- The harness opened the Goods Issue dialog only through `Keluarkan Barang` on `/qc/incoming/$slug`. It had no workaround. A dialog without a lot row after 5 s failed the case.
- Setup cases UQC-P1, UQC-01 to UQC-09, and UQC-20 ran first to make the same state. All passed again. The table above keeps their first-run evidence.
- Target cases: UQC-10, UQC-11, and UQC-14 Pass. Screenshots are in `int-c/`.
- D1 check: the API `counted_at` agrees with the count `created_at` (6 ms). The UI shows the count time in WIB, the same as the wall clock.
- Process shutdown: the stub S3, API, and web server stopped. No process remained, and no listener remained on ports 3000, 3001, and 9555.

Product defects of the first run (the coordinator decided to continue the run and to dispatch the fixes). Both are fixed; see the re-run above:

- **D1** `qc_lots.counted_at` is written with `NOW()` in raw SQL (`incoming.service.ts`, count update) on a `timestamp without time zone` column. The test database time zone is `Asia/Jakarta`. The row stores the local time, Prisma reads it as UTC, and the UI shows the count time 7 hours late (`Dihitung 19 Okt 2026, 21.41 WIB` for a count at 14.41 WIB). API value: `counted_at` `2026-10-19T14:41:00.472Z`; the count `created_at` is `2026-10-19T07:41:00.481Z`. In a UTC database the value is correct. Evidence: `10-counted-at-shift.png`.
- **D2** `Keluarkan Barang` on `/qc/incoming/$slug` opens the Goods Issue dialog without lot rows. After 1.5 s, and after a page reload, `Lot dan jumlah` has no row, and `Posting Pengeluaran` stays enabled. The same dialog from `/qc/issue` with `Pilih Incoming` shows the rows. Likely cause: the detail is in the cache, so one render runs `form.reset(blank())` and `form.setValue("rows", …)`, and the field array keeps the empty rows. Evidence: `10-issue-dialog-no-lot-rows.png`. Affected: UQC-10, UQC-11, UQC-14.

Observations (not case failures):

- The PO detail requests `GET /master/charge-category` (403 for actors without that key) and `GET /master/exchange-rates` (503 on the test slot without an exchange-rate source). The PO detail still shows the QC coverage.
- A11 gets 403 on `GET /inventory/rm` and `GET /warehouse` from the option lookups of the RM stock page. The stock data shows. The stock condition UIT has the same observation.
- `Alokasi` of an Incoming item is 0 after the receipt. The allocation applies only before the physical receipt.

Final state before cleanup: PO-A `RECEIVED`; PO-B `RECEIVED`; PO-C one arrival; PO-D one arrival (5). Incoming documents: 7 from the UIT and 2 from the Q18 scenario. Handovers: `QCH-202610-00001` `CANCELLED`, `QCH-202610-00002` `REVERSED`, `QCH-202610-00003` `REJECTED`, `QCH-202610-00004` `RECEIVED`, `QCH-202610-00005` `DRAFT`.

Cleanup: the run did not delete fixtures one by one. After the last DB runner, the test slot was restored from the baseline dump taken before the seed. See the verification report §Q17 browser UIT and Q18. The S3 stub kept objects in memory only and stopped at the end of the run.
