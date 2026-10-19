# QC Incoming FE UIT

Status: all cases are `Not run`. Integration B runs them in the browser. The API live check of Integration A is separate: `docs/superpowers/reviews/2026-10-16-qc-incoming-verification.md` §Q17 documentation and Postman.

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
| UQC-01 | QC-01 | A1 | Open PO-A detail. Click `Catat Kedatangan`. Set `Nomor SJ` `UIT-QC-SJ1`, `Tanggal SJ` today, `Gudang QC` `UIT-QC-WH-QC`, `Qty SJ` 60. Submit. | Dialog closes. The PO card `QC Incoming dan Sisa Supplier` shows `Kedatangan aktif` 60 and `Sisa supplier` 100. RM stock does not change. | `POST /qc/incoming` 201, `status` `AWAITING_RECEIPT`, `summary.received_qty` 0; PO `qc.active_incoming_qty` 60 | Cancel the Incoming if a later case does not use it | Not run |
| UQC-02 | QC-02 | A1 | Open the UQC-01 Incoming. Click `Terima Fisik`. Set `Tanggal terima fisik` today, `Jumlah diterima` 60. Click `Terima ke HOLD`. | Status badge `Hitung Kuantitas` (`QUANTITY_CHECK`). One lot with HOLD 60 at `UIT-QC-WH-QC`. | `POST /qc/incoming/:slug/receive` 201; `receipt.receipt_number` `RCV-…`; lot `hold_qty` 60 | None | Not run |
| UQC-03 | QC-03 | A8 | Open PO-A after UQC-02. | PO status `PARTIALLY_RECEIVED`. `Diterima QC` 60, `Dalam QC` 60, `Sisa supplier` 40. | `GET /purchase/po/:slug` 200; `qc.received_qc_qty` 60, `qc.supplier_open_qty` 40 | None | Not run |
| UQC-04 | QC-04 | A1 | Record a second arrival on PO-A with `Qty SJ` 40. Receive 40. Open PO-A. | PO status `RECEIVED`. The lots stay HOLD in QC. | Receive 201; PO `status` `RECEIVED`, `qc.in_qc_qty` 100 | None | Not run |
| UQC-05 | QC-05 | A1 | On PO-B, record an arrival of RM1 100 and receive 100. Click `Hitung Kuantitas`. Clear `Jumlah fisik sesuai SJ`. Set `Jumlah aktual` 98 and `Alasan selisih`. Click `Simpan Hitung`. | Lot accepted 98, HOLD 98. `Terverifikasi` 98 with `koreksi hitung -2`. PO-B RM1 `Koreksi hitung` -2 and `Sisa supplier` 2. | `POST /qc/incoming/:slug/counts` 201; lot `counts[0].delta_qty` -2; PO item `qc.count_adjustment_qty` -2, `qc.supplier_open_qty` 2 | None | Not run |
| UQC-06 | QC-06 | A8 | Open PO-B after UQC-05. Then open PO-D (legacy). | PO-B `missing_qty` stays 0; the shortage is the count correction. PO-D keeps its legacy settled missing 10. | PO-B `missing_qty` 0, `qc.legacy_settled_missing_qty` 0; PO-D `qc.legacy_settled_missing_qty` 10 | None | Not run |
| UQC-07 | QC-07 | A1 | On PO-B, record a follow-up arrival of RM1 `Qty SJ` 2 with SJ `UIT-QC-SJ3`. Receive 2. Open PO-B. | PO-B lists two Incoming documents. The receipt list has one receipt per arrival, no duplicate. RM1 `Sisa supplier` 0. | Create 201 with the same `po.slug`; receive 201 with a new `receipt_number` | None | Not run |
| UQC-08 | QC-08 | A1 | On PO-B, record and receive RM2 as two batches (`Tambah batch`): 30 batch `B1` and 20 batch `B2`. Count both. Decide only `B1` (GOOD 30). | `B1` GOOD 30. `B2` stays HOLD 20. Status badge `Cek Kualitas` (`QUALITY_CHECK`). | Decisions 201 with one item; `B2` `hold_qty` 20 | None | Not run |
| UQC-09 | QC-09 | A1 | On lot `B2`, open `Keputusan Kualitas`. Set GOOD 15 and REJECT 10 (total 25 > HOLD 20). Submit. | The dialog shows the API message `Keputusan lot … melebihi saldo HOLD`. Balances do not change. | `POST …/decisions` 400 `STOCK_INSUFFICIENT` | None | Not run |
| UQC-10 | QC-10 | A1 | On the PO-A lot (PO-A is `RECEIVED`), decide GOOD 60. Click `Keluarkan Barang`. Set `Jenis` `CONSUMPTION`, purpose `SAMPLING`, qty 2, `Alasan pemakaian`. Submit. Open PO-A. | Issue `POSTED`. Lot GOOD 58, `Pemakaian permanen` 2. PO-A stays `RECEIVED` with `Sisa supplier` 0. | `POST /qc/issue` 201; PO `qc.supplier_open_qty` 0 | Reverse the issue in UQC-21 | Not run |
| UQC-11 | QC-11 | A1 | Create a `LOAN` of 5 GOOD from the PO-A lot with `Target tanggal kembali (opsional)` tomorrow. | Issue list shows `Outstanding` 5. Lot GOOD down by 5 and `Pinjaman outstanding` 5. | `POST /qc/issue` 201; `summary.outstanding_qty` 5 | None | Not run |
| UQC-12 | QC-12 | A1 | On the UQC-11 loan, click `Catat Pengembalian` with qty 2. Then try qty 4 (outstanding is 3). | First: status `Kembali Sebagian` (`PARTIALLY_RETURNED`), lot HOLD +2. Second: the API message `Jumlah melebihi sisa pinjaman yang belum kembali`. | Return 201; then 400 `QC_QUANTITY_MISMATCH` | None | Not run |
| UQC-13 | QC-13 | A1 | Click `Selesaikan Pinjaman` with qty 3 and a reason. | Status `Diselesaikan` (`SETTLED`). Lot `Pemakaian permanen` +3, `Pinjaman outstanding` 0. QC GOOD does not drop a second time. | `POST …/settlements` 201; RM stock of the QC warehouse unchanged | None | Not run |
| UQC-14 | QC-14 | A1 | Take a lot with free GOOD 10. Create a handover draft of 10 (`Draft Penyerahan`). Then create a Goods Issue of 1 GOOD from the same lot. | The issue fails with the API message `Saldo GOOD bebas lot … tidak mencukupi`. | Handover 201; issue 400 `STOCK_INSUFFICIENT` | Cancel the draft | Not run |
| UQC-15 | QC-15 | A1, A4, A3 | A1 submits a draft (`Ajukan Approval`). A4 opens it. Then A3 approves. | A4 sees no `Setujui` button while the stage is QC. After A3 approves, status `Menunggu Kepala Gudang RM` and A4 sees `Setujui (Kepala Gudang RM)`. | Submit 200; approve-qc 200; `pending_stage` `RM` | None | Not run |
| UQC-16 | QC-16 | A1 (with `qc:handover:approve-qc` added for this case), A3 | As the maker, open the submitted draft. In DevTools, send `POST /qc/handover/:slug/approve-qc`. Then A3 approves and tries approve-rm from DevTools with an added key. | The maker sees no approve button. | Maker: 400 `QC_APPROVAL_ACTOR_INVALID`. A3 at RM stage: 400 `QC_APPROVAL_ACTOR_INVALID` (`Actor tahap QC dan RM harus berbeda`) | Remove the added keys | Not run |
| UQC-17 | QC-17 | A1, A3 | After the QC approval, A1 opens `Revisi` and changes the qty. Save. Open the detail. | Status `DRAFT`, revision +1. The approval history shows the old QC approval as not effective. | `PATCH /qc/handover/:slug` 200; `approvals[0].effective` false | None | Not run |
| UQC-18 | QC-18 | A3, A4, A5, A11 | Approve the revision at both stages. A11 checks RM stock. A5 clicks `Terima di Gudang RM`, chooses the surrendering officer, ticks the physical check, and clicks `Konfirmasi Terima`. A11 checks RM stock again. | Approvals do not change RM stock. After receipt: status `Diterima RM` (`RECEIVED`); QC GOOD down and RM GOOD up by the same qty, one time. | approve 200 (no stock change); receive 201 with `receive_posting_group_id` | Reverse in UQC-21 if needed | Not run |
| UQC-19 | QC-19 | A1 | On the UQC-18 handover, click `Cetak`. | A print window shows the handover number, revision, PO, Incoming, and SJ references, suppliers, five signature boxes (`Dibuat oleh`, `Disetujui` Kepala QC, `Disetujui` Kepala Gudang RM, `Diserahkan oleh`, `Diterima oleh`), and no watermark. | `GET /qc/handover/:slug/print-data` 200; `watermark` `null`, 5 `signatures` | Close the print window | Not run |
| UQC-20 | QC-20 | A8 | Open the PO of the UQC-08 lot after a REJECT decision. | The PO shows no supplier claim and no open quantity change from the REJECT. REJECT stays in QC (`Dalam QC`). | PO `qc.supplier_open_qty` unchanged; no claim request | None | Not run |
| UQC-21 | QC-21 | A2, A5 | Reverse the UQC-10 issue (`Balik Pengeluaran`). Reverse the UQC-18 handover (`Balik Penyerahan`, confirm the physical return). Then use RM GOOD of `UIT-QC-RM1` elsewhere and try to reverse a received handover again. | Each reversal shows the new status. The last reversal fails with the API message `Saldo kondisi stok tidak mencukupi`. No balance goes negative. | Reverse issue 201; reverse handover 201; then 400 `STOCK_INSUFFICIENT` | None | Not run |
| UQC-22 | QC-22 | A1 | Submit a count. Set DevTools offline before the response, go online, and submit the same form again. Then resend the first request with a changed qty from the Network panel. | One count only in the lot history. | First 201; retry 200 with `replayed: true`; changed payload with the same key 409 `IDEMPOTENCY_CONFLICT` | None | Not run |
| UQC-23 | QC-23 | A1 | After the cases above, open an Incoming detail timeline and the activity log. | The timeline lists each event (`INCOMING_CREATED`, `INCOMING_RECEIVED`, `INCOMING_COUNTED`, `INCOMING_DECIDED`, attachment events). The activity log has one row per new mutation and no row for a replay. | Detail `timeline[]` matches the actions | None | Not run |
| UQC-24 | QC-24 | A9, A1 | A9 opens `/qc/incoming`. Then A9 opens the URL of a LOCAL Incoming. A1 uploads the valid PDF to an Incoming (`Tambah Lampiran`, `Unggah`) and A9 opens its download URL from DevTools. | A9 sees only PO-C Incoming documents. The LOCAL detail shows an error. | List 200 without LOCAL rows; LOCAL detail 403 `Permission required: purchase:po:local:read`; download 403 | Delete the attachment | Not run |
| UQC-25 | QC-25 | A11 | Open `/inventory/rm/stock`. Find `UIT-QC-RM1`. | QC HOLD, GOOD, and REJECT at `UIT-QC-WH-QC` count in `TOTAL`, not in `TERSEDIA`. TBD <!-- verify after FE implementation: exact column values --> | `GET /inventory/rm/stock` 200; `available_qty` excludes the QC warehouse | None | Not run |
| UQC-P1 | QC-24 | A10 | Open `/qc/incoming`, `/qc/issue`, and `/qc/handover` by URL. Check the sidebar. | The route guard denies each page. The sidebar has no QC group. PO-A detail has no `Catat Kedatangan`. | No QC GET with 200 | None | Not run |
| UQC-P2 | QC-24 | A1 | In DevTools, send `POST /qc/incoming/:slug/corrections` with the A1 token. | — | 403 `FORBIDDEN` (`Permission required: qc:incoming:correct`) | None | Not run |
| UQC-P3 | QC-24 | A7 | Open PO-A and click `Catat Kedatangan`. Open the `Gudang QC` select. | Only the QC warehouses of recent Incoming documents show. On an empty database: `Belum ada gudang QC yang dapat dipilih. Role Anda perlu akses baca gudang (warehouse:read); hubungi admin.` | No `GET /warehouse` request; `GET /qc/incoming?take=100` 200 | None | Not run |
| UQC-P4 | QC-24 | A6 | Open an `APPROVED` handover. Click `Terima di Gudang RM`. Open `Petugas penyerah`. | Only the approval actors of the document show. | No `GET /users` request | None | Not run |
| UQC-K1 | — | A1 | Use the keyboard only: open `Hitung Kuantitas`, move through each field with `Tab`, toggle the checkbox with `Space`, submit with `Enter`. Repeat for `Terima di Gudang RM` (A5). | Focus order follows the fields. Every control, including the checkbox and the select, is in the Tab order. `Esc` closes the dialog. | Same requests as the mouse flow | None | Not run |
| UQC-M1 | — | A1 | Set the viewport to 390 × 844. Open the Incoming list, an Incoming detail, the count dialog, the issue list, and a handover detail. | No horizontal page scroll. Tables scroll inside their container. Dialog buttons stay visible. Action buttons wrap. | — | None | Not run |
| UQC-X1 | QC-22 | A1 (F8) | Open the same Incoming in two sessions. Record a count in session 1. Submit a count in session 2 without a reload. | Session 2 shows the API message `Versi dokumen sudah berubah, muat ulang data`. The detail reloads. A second submit with the new version succeeds. | Session 2: 409 `STALE_VERSION`, then a `GET /qc/incoming/:slug` refetch, then 201 with a new key | None | Not run |
| UQC-PR1 | QC-19 | A1 | Click `Cetak` on a `DRAFT`, a `REJECTED`, a `CANCELLED`, and a `REVERSED` handover. | Watermarks `BELUM DISETUJUI`, `DITOLAK`, `DIBATALKAN`, `REVERSED`. Empty signature boxes for the steps that did not happen. | print-data 200 with `watermark` `NOT_APPROVED`, `REJECTED`, `CANCELLED`, `REVERSED` | None | Not run |
| UQC-PR2 | QC-19 | A1 | Block popups in the browser. Click `Cetak`. | The page shows `Popup diblokir browser. Izinkan popup untuk situs ini lalu coba lagi.` | print-data 200 | Allow popups again | Not run |
| UQC-A1 | QC-23 | A1 | On an Incoming, upload the 51 MiB PDF, then the renamed `.txt`. | 51 MiB: `Ukuran maksimal 50 MB`, no request. Renamed `.txt` with type `text/plain`: `Format harus PDF, JPEG, PNG, atau WebP`, no request. TBD <!-- verify after FE implementation: a renamed file that the browser reports as application/pdf --> | 51 MiB: none. Renamed file reported as PDF: 400 `DOCUMENT_FILE_INVALID` | None | Not run |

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
| Browser and visual | Not run. Integration B runs the cases above. |
| Business acceptance | Pending user assessment |
