# Kontrak Target: Kondisi Stok dan QC Incoming

Tanggal: 16 Oktober 2026
Status: KONTRAK DESAIN UNTUK REVIEW PLAN
Approval spec: pengguna menyatakan approve pada 16 Oktober 2026, 11:23 WIB.
Snapshot spec: dbf0dae1d56324fa22741b115d6a008833844747.

Dokumen ini mengunci nama, batas, dan perilaku target sebelum implementasi.
Schema Zod, Prisma, endpoint, dan response target belum tersedia dalam kode.
Dokumen ini tidak mengklaim integration-ready.
Dokumentasi API final harus menyalin schema aktual setelah shared-contract gate.

## 1. Sumber dan urutan otoritas

- [Spec stok](../specs/2026-10-16-inventory-stock-condition-design.md).
- [Spec QC](../specs/2026-10-16-qc-incoming-design.md).
- [Approval](../reviews/2026-10-16-qc-stock-design-approval.md).
- [Workflow repository](../../ai-development-flow.md).
- [Aturan produk](../../product-context.md).

Schema aktual tetap menjadi SSOT pada packages/shared.
Backend hanya re-export; frontend import langsung.
Nama target di dokumen ini menjadi input tugas shared-contract pada kedua plan.

## 2. Konvensi wire dan batas data

| Data | Kontrak |
| --- | --- |
| ID publik | slug string, trim, panjang 1–255; server resolve ke ID database |
| Version | integer positif; expected_version untuk aggregate yang sudah ada |
| Idempotency | UUID wajib untuk mutation yang memposting, mengalokasikan, atau mengubah keputusan |
| Tanggal bisnis | YYYY-MM-DD; validasi tanggal kalender dan periode yang diizinkan |
| Waktu audit | ISO UTC dari server; UI menampilkan waktu Asia/Jakarta |
| RM qty | number finite, 0.01–1.000.000.000, maksimal dua desimal; nol hanya pada hasil hitung, field keputusan, QTY import, sisa, atau response |
| FG qty | integer positif untuk reject; nol hanya pada QTY import, saldo, atau response |
| QTY import | saldo absolut kondisi pada baris; RM 0–1.000.000.000 dengan dua desimal, FG integer minimal 0; nol menetapkan saldo kondisi tersebut menjadi nol |
| Reason | string trim 1–500; wajib pada selisih, reject, pembatalan, koreksi, dan penyelesaian pinjaman |
| Notes | string trim maksimal 2.000; nullable pada response |
| Items | 1–100 per command; identitas item/lot tidak duplikat |
| List baru | page minimal 1, take 1–100, default 25; filter/sort whitelist |
| Pagination | PaginatedResponse<ResponseDTO, QueryDTO>; tanpa wrapper schema list baru |
| Actor dan state | Ditentukan server; request tidak boleh mengatur approved_by, posted_by, atau status akhir |

Reuse PurchaseQuantitySchema dan PurchaseNonnegativeDecimalSchema untuk RM melalui shared helper yang konsisten.
Pindahkan helper ke tempat shared yang netral jika dipakai lintas domain.
Jangan membuat aturan presisi kedua yang berbeda.

Request DTO memakai z.input.
Query/Param/Response DTO memakai z.infer.
Gunakan zDate dan boundary helper shared; z.coerce dilarang.

Setiap schema mutation merupakan base schema dengan DTO.
Route memilih field dan mewajibkannya pada consumer.
Tidak ada export RequestCreate/RequestUpdate turunan.

## 3. Kondisi, peran gudang, dan saldo

| Nama | Nilai |
| --- | --- |
| RMStockCondition | GOOD, HOLD, REJECT |
| FGStockCondition | GOOD, REJECT |
| WarehouseStockRole | STANDARD, QC_INCOMING |
| ConditionDocumentStatus | POSTED, REVERSED |
| ConditionDocumentOperation | RECLASSIFY, REVERSAL |
| QCIncomingStatus | AWAITING_RECEIPT, QUANTITY_CHECK, QUALITY_CHECK, INSPECTION_COMPLETED, CANCELLED |
| QCIssueType | CONSUMPTION, LOAN |
| QCIssueStatus | POSTED, PARTIALLY_RETURNED, RETURNED, SETTLED, REVERSED |
| QCHandoverStatus | DRAFT, PENDING_QC_APPROVAL, PENDING_RM_APPROVAL, APPROVED, RECEIVED, REJECTED, CANCELLED, REVERSED |

Semua enum wire berasal dari packages/shared/src/enums.ts.
Database menolak HOLD untuk FG.
Warehouse request/response/query menyertakan stock_role.
QC_INCOMING memerlukan tipe RAW_MATERIAL.
Role gudang tidak berubah setelah histori stok atau referensi PO tersedia.
Gudang dengan dokumen QC aktif tidak dapat diarsipkan.
Tujuan operasional PO harus STANDARD dan RAW_MATERIAL.

Saldo kondisi RM bernama good_qty, hold_qty, reject_qty.
Saldo FG bernama good_qty dan reject_qty.
Keduanya memiliki physical_qty dan available_qty yang dihitung server.
Lokasi gudang QC selalu memiliki available_qty nol untuk penggunaan operasional.

Field qty, total, dan total_qty lama mempertahankan arti total fisik pada response stok lama.
Tambahkan field kondisi dan available_qty tanpa mengubah arti field lama diam-diam.
Forecast menggunakan pembacaan saldo operasional eksplisit, bukan alias total fisik.

Kondisi tidak menjadi lokasi global.
Lokasi di-resolve melalui location_slug dan location_type WAREHOUSE atau OUTLET pada command baru.
Response menyertakan kedua identitas agar lokasi tidak ambigu.

Migration memerlukan verifikasi komposisi saldo lama.
Mapping awal GOOD hanya sah jika komposisi saldo telah diverifikasi.
Tidak ada otorisasi migration produksi dari persetujuan spec saja.

## 4. Model posting dan concurrency

StockConditionDocument memakai ID UUID, slug dan nomor unik, version, entity_type, entity_id, location_id, serta kondisi asal/tujuan.
Dokumen menyimpan qty, tanggal bisnis, reason, actor, idempotency scope/key/hash, dan reversal_of_id unik.
Event QC dapat mengacu dokumen posting yang sama melalui source_type dan source_id.

Tambahkan posting_group_id UUID pada movement dan referensi dokumen UUID yang bertipe.
Pertahankan ref_type/ref_id legacy sebagai histori.
Movement menyimpan kondisi terkait dan correction_of_id bila berlaku.

Unique saldo RM: rm_id/location_id/stock_condition/period_month.
Unique saldo FG: fg_id/location_id/stock_condition/period_month.
Carry-forward dan latest-as-of dihitung per kondisi.

Helper posting menerima Prisma.TransactionClient.
Helper tidak mengimpor config/prisma atau service domain.
Caller mengendalikan satu transaksi untuk dokumen, lot, PO, saldo, movement, dan audit.

Lock domain diambil dahulu: PO, Incoming, lot, lalu dokumen.
Lock stok memakai urutan entity_type/entity_id/location_id/condition/period_month yang stabil.
Lindungi pembuatan row pertama melalui lock entity induk dan unique constraint.
Semua jalur memakai urutan yang sama.

Pasangan perubahan kondisi atau transfer harus memiliki satu posting_group_id.
Salah satu sisi gagal berarti seluruh transaksi gagal.
Saldo periode berjalan dan snapshot berikutnya tidak boleh negatif.

Pilih replay idempotent sebelum memutuskan bahwa version request sudah usang.
Request hash mencakup payload kanonis, termasuk expected version.
Replay mengembalikan hasil awal tanpa movement atau audit bisnis kedua.

## 5. Registry permission target

| Area | Key baru |
| --- | --- |
| Dokumen kondisi | inventory:stock-condition:read |
| Reject FG | inventory:fg-stock:reject, inventory:fg-stock:reverse-reject |
| Incoming QC | qc:incoming:read, qc:incoming:create, qc:incoming:receive, qc:incoming:count, qc:incoming:decide, qc:incoming:correct, qc:incoming:cancel |
| Issue QC | qc:issue:read, qc:issue:write, qc:issue:return, qc:issue:settle, qc:issue:reverse |
| Penyerahan | qc:handover:read, qc:handover:write, qc:handover:submit, qc:handover:approve-qc, qc:handover:approve-rm, qc:handover:receive, qc:handover:cancel, qc:handover:reverse, qc:handover:print |

Key diregistrasikan melalui CATALOG dan PERMISSIONS yang sudah ada.
Non-system user diberi akses melalui permission Role (Jabatan) pada model struktur organisasi (PR #138); jangan meng-hard-code nama Divisi, Posisi, atau Jabatan.
is_system mengikuti bypass permission yang ada.
Bypass tersebut tidak melewati aturan pembuat, urutan approval, saldo, atau actor dua tahap yang berbeda.

Akses QC yang mengungkap referensi PO memerlukan category-read Purchase terkait.
Create Incoming, receive, dan count memerlukan category-receive terkait.
Koreksi penerimaan menggunakan category-reverse selain permission QC correct.
Tiga kategori Purchase yang ada tetap dipakai.

Read stock outlet tidak otomatis memberikan izin reject.
Lampiran mewarisi permission read/write dokumen pemilik.
Print memerlukan read dan print; GET print-data tidak diklaim sebagai bukti dokumen benar-benar dicetak.

## 6. Operation matrix stok

Base aplikasi: /api/app.

| Method dan path | Request utama | Response/status | Permission |
| --- | --- | --- | --- |
| GET /inventory/stock-condition | QueryStockCondition | PaginatedResponse<ResponseStockConditionDTO, QueryStockConditionDTO>, 200 | stock-condition read |
| GET /inventory/stock-condition/:slug | ParamStockCondition | ResponseStockConditionDTO, 200 | stock-condition read |
| GET /inventory/fg/stock/rejects | QueryRejectFG | PaginatedResponse<ResponseRejectFGDTO, QueryRejectFGDTO>, 200 | fg-stock read dan reject |
| GET /inventory/fg/stock/rejects/:slug | ParamRejectFG | ResponseRejectFGDTO, 200 | fg-stock read dan reject |
| POST /inventory/fg/stock/rejects | RequestRejectFG | ResponseRejectFGDTO, 201 | reject |
| POST /inventory/fg/stock/rejects/:slug/reverse | expected_version, idempotency_key, reason | ResponseRejectFGDTO dokumen pembalik, 201 | reverse-reject |
| POST /inventory/fg/stock/rejects/:slug/attachments | multipart file, title, expected_version, idempotency_key | ResponseDocumentAttachmentDTO, 201 | reject |
| GET /inventory/fg/stock/rejects/:slug/attachments/:attachment_slug/download | params | signed URL dan expires_at, 200 | fg-stock read dan reject |
| DELETE /inventory/fg/stock/rejects/:slug/attachments/:attachment_slug | expected_version, idempotency_key, reason | metadata attachment yang ditandai dihapus, 200 | reverse-reject |

RequestRejectFG: fg_slug, location_type, location_slug, occurred_on, qty, reason, notes opsional, idempotency_key.
Kondisi asal GOOD dan tujuan REJECT ditentukan server.
Tidak ada input stock_condition bebas pada endpoint reject FG.

ResponseRejectFG: slug, document_number, version, status, operation, fg, location, occurred_on, qty, reason, notes.
Sertakan before/after kondisi, posting_group_id, created_by/at, reversal reference, dan attachments.
ResponseStockCondition merupakan projection inventory-only; tidak mengungkap harga atau dokumen PO tanpa permission tambahan.

Reverse membalik satu dokumen penuh sekali.
Untuk membetulkan sebagian jumlah, balik dokumen awal lalu buat dokumen reject yang benar.
Saldo sumber yang tidak cukup menolak pembalikan.

Shared source target:
- packages/shared/src/inventory/stock-condition/stock-condition.schema.ts.
- packages/shared/src/inventory/fg/stock/reject/reject.schema.ts.
- packages/shared/src/inventory/document-attachment/document-attachment.schema.ts.
- Schema stok RM/FG dan outlet yang sudah ada diperluas secara kompatibel.

## 7. Operation matrix QC Incoming

| Method dan path | Request/aksi | Status sukses | Permission QC |
| --- | --- | --- | --- |
| GET /qc/incoming | QueryQCIncoming | 200 | incoming read |
| GET /qc/incoming/:slug | detail aggregate dan lot | 200 | incoming read |
| POST /qc/incoming | create dari PO/SJ dan alokasi sisa PO | 201 | incoming create |
| PATCH /qc/incoming/:slug | ubah sebelum receive | 200 | incoming create |
| POST /qc/incoming/:slug/cancel | expected_version, idempotency_key, reason | 200 | incoming cancel |
| POST /qc/incoming/:slug/receive | terima fisik ke HOLD dan receipt PO | 201 | incoming receive |
| POST /qc/incoming/:slug/counts | hitung kuantitas dan koreksi coverage | 201 | incoming count |
| POST /qc/incoming/:slug/decisions | kuantitas HOLD menjadi GOOD/REJECT | 201 | incoming decide |
| POST /qc/incoming/:slug/corrections | pembalik receive/count/decision sesuai dependensi | 201 | incoming correct |

RequestQCIncoming base mencakup:
- po_slug dan expected_po_version pada create/receive/count yang memengaruhi PO.
- expected_version pada mutation Incoming yang sudah ada.
- idempotency_key, sj_number, sj_date, qc_warehouse_slug, destination_warehouse_slug, notes.
- received_on pada receive: tanggal bisnis penerimaan fisik, YYYY-MM-DD, default UI hari ini (Asia/Jakarta).
- items: po_item_slug, sj_qty, received_qty pada receive, over_receipt_reason opsional, serta batch supplier opsional.
- count items: lot_slug, expected_lot_version, matches_sj, actual_qty bila tidak sesuai, reason bila selisih.
- decision items: lot_slug, expected_lot_version, good_qty, reject_qty, notes.
  good_qty dan reject_qty masing-masing boleh nol. Jumlah keduanya harus positif dan tidak melebihi HOLD bebas lot.
- correction_kind RECEIVE/COUNT/DECISION, source_event_slug, reason untuk correction.

Route memakai pick/required yang ketat per operasi.
Create tidak menerima status atau received_qty final.
Receive menolak duplicate item; setiap received_qty harus positif.
Item yang belum datang tetap menjadi sisa PO dan tidak diposting sebagai receipt kosong.

Tanggal posting receive:
- received_on menentukan receipt_date pada receipt PO terkait dan periode saldo stok.
- received_on harus berada dalam jendela koreksi repository dan tidak boleh lebih dari hari ini.
- received_on tidak boleh lebih awal dari sj_date.
- sj_date hanya menjadi data dokumen SJ dan tidak menentukan periode posting.
- Count dan correction memakai occurred_on dari server pada hari posting, dengan jendela koreksi yang sama.

Over-receipt:
- Sisa yang dapat diterima memperhitungkan alokasi Incoming aktif lain dan koreksi count.
- received_qty di atas sisa memerlukan over_receipt_reason per item.
- received_qty di atas 110% sisa ditolak, mengikuti guard Purchase yang sudah ada.
- over_receipt_reason disimpan pada receipt item terkait.
- Count memakai rumus guard yang sama dengan receipt, dengan pembanding delta positif, bukan actual_qty.
- delta = actual_qty − jumlah lot yang saat ini diakui sebagai supplier_received.
- sisa = ordered − cancelled − supplier_received seluruh PO item − legacy_settled_missing − alokasi Incoming aktif lain.
- Delta nol atau negatif tidak memakai guard over-receipt.
- Delta positif dengan sisa ≤ 0 ditolak, sama dengan receipt baseline.
- Delta ≤ sisa diterima tanpa reason. Delta > sisa memerlukan over_receipt_reason. Delta > 110% sisa ditolak.
- Contoh, PO 100 diterima 60 (sisa 40): count 61 → delta 1, diterima tanpa reason.
- Contoh, PO 100 diterima 90 (sisa 10): count 95 → delta 5, diterima; count 101 → delta 11, wajib reason; count 102 → delta 12, ditolak.
- Contoh, PO 100 diterima 100 (sisa 0): count 102 → ditolak; kelebihan fisik tidak diposting ke PO.
- over_receipt_reason pada count disimpan pada PurchaseReceiptQuantityCorrection terkait.
Count dapat menghasilkan actual_qty nol; decision tidak boleh memindahkan total nol.

QCIncoming response memuat header, supplier/PO summary tanpa field harga yang tidak diperlukan, SJ, warehouse snapshots, version, serta timestamps.
Items memuat SJ qty, received awal, actual terverifikasi, selisih, lot, kondisi, alokasi penyerahan, dan riwayat transaksi.
Sertakan po_version bila operasi mengubah PO dan lot_versions untuk lot yang berubah.
Ringkasan memisahkan good/hold/reject, permanent_issue_qty, outstanding_loan_qty, handed_over_qty, dan supplier_open_qty.

Query: search, status, po_slug, qc_warehouse_slug, destination_warehouse_slug, date_from/to, page, take, sortBy, sortOrder.
Pencarian nomor memakai prefix terindeks.
List mengembalikan projection ResponseQCIncoming yang sama; detail menambah item melalui field yang terdefinisi, bukan type escape.

Shared source target: packages/shared/src/qc/incoming/incoming.schema.ts.
Event count dan decision memiliki slug serta timestamp sendiri pada response aggregate.

## 8. Operation matrix QC Issue

| Method dan path | Aksi | Status | Permission |
| --- | --- | --- | --- |
| GET /qc/issue | list/filter | 200 | issue read |
| GET /qc/issue/:slug | detail dan pengembalian | 200 | issue read |
| POST /qc/issue | posting CONSUMPTION atau LOAN | 201 | issue write |
| POST /qc/issue/:slug/returns | pengembalian sebagian/penuh | 201 | issue return |
| POST /qc/issue/:slug/settlements | selesaikan sisa pinjaman sebagai pemakaian | 201 | issue settle |
| POST /qc/issue/:slug/reverse | balik pengeluaran dengan guard dependensi | 201 | issue reverse |
| POST /qc/issue/:slug/returns/:event_slug/reverse | koreksi pengembalian penuh | 201 | issue reverse |
| POST /qc/issue/:slug/settlements/:event_slug/reverse | koreksi penyelesaian penuh | 201 | issue reverse |

RequestQCIssue base:
- type, purpose SAMPLING/CUSTOMS/OTHER, purpose_detail jika OTHER.
- occurred_on, recipient_name, custodian_location, due_date opsional untuk LOAN, notes, idempotency_key.
- items: lot_slug, expected_lot_version, source_condition, qty. source_condition hanya GOOD atau HOLD; REJECT ditolak (keputusan pengguna 19 Oktober 2026, review whole-branch r1 F1).
- expected_version untuk dokumen yang sudah ada.
- return/settlement items: issue_item_slug, qty, expected_lot_version.
- reason wajib untuk settlement/reverse dan pengeluaran permanen.

ResponseQCIssue memuat identitas, type/purpose, status, version, recipient, due_date, item asal, dan reference Incoming/lot.
Per item: issued_qty, returned_qty, settled_qty, outstanding_qty, kondisi sumber, serta event yang terkait.
Return menambah HOLD, bukan GOOD.
Settlement mengurangi outstanding tanpa mengurangi saldo QC kedua kali.

Status LOAN:
- POSTED jika seluruh jumlah masih outstanding.
- PARTIALLY_RETURNED jika sebagian selesai dan masih ada outstanding.
- RETURNED jika seluruhnya kembali.
- SETTLED jika outstanding nol dan ada jumlah yang diselesaikan sebagai pemakaian.
- REVERSED jika dokumen dibalik sesuai dependensi.

Return dan settlement hanya berlaku pada LOAN.
Koreksi event mengacu source event immutable dan hanya membalik sekali.
Reverse return memerlukan saldo HOLD hasil pengembalian yang masih tersedia.
Reverse settlement membuka outstanding tanpa menambah atau mengurangi fisik QC.
Tidak ada tahap approval wajib atau engine approval baru pada scope awal.
Shared source target: packages/shared/src/qc/issue/issue.schema.ts.

## 9. Operation matrix penyerahan

| Method dan path | Aksi | Status | Permission |
| --- | --- | --- | --- |
| GET /qc/handover | list termasuk antrean approval | 200 | handover read |
| GET /qc/handover/:slug | detail revision/approval | 200 | handover read |
| POST /qc/handover | draft dan alokasi GOOD | 201 | handover write |
| PATCH /qc/handover/:slug | revisi draft/rejected/approved sebelum diterima | 200 | handover write |
| POST /qc/handover/:slug/submit | DRAFT ke PENDING_QC_APPROVAL | 200 | handover submit |
| POST /qc/handover/:slug/approve-qc | tahap pertama | 200 | approve-qc |
| POST /qc/handover/:slug/approve-rm | tahap kedua | 200 | approve-rm |
| POST /qc/handover/:slug/reject | tolak tahap aktif dengan reason | 200 | permission tahap aktif |
| POST /qc/handover/:slug/cancel | lepaskan alokasi sebelum receive | 200 | handover cancel |
| POST /qc/handover/:slug/receive | serah terima penuh dan transfer atomik | 201 | handover receive |
| POST /qc/handover/:slug/reverse | pembalik transfer penuh | 201 | handover reverse |
| GET /qc/handover/:slug/print-data | data print server untuk revision terkini | 200 | handover read dan print |

RequestQCHandover base:
- source_warehouse_slug, destination_warehouse_slug, occurred_on, notes, idempotency_key.
- items: lot_slug, expected_lot_version, qty.
- expected_version pada aggregate yang sudah ada.
- reason untuk reject/cancel/reverse.
- physical_return_confirmed wajib true pada reverse handover; petugas memastikan barang lot terkait benar-benar kembali.
- receive: received_by ditentukan actor server; surrendered_by_user_slug mengacu user aktif.

Server memverifikasi satu gudang QC asal dan satu gudang RM tujuan untuk setiap dokumen.
Lot yang berasal dari PO dengan tujuan berbeda tidak dapat dicampur ke tujuan baru.
Dokumen dapat berisi beberapa lot/Incoming dengan tujuan yang sama.
Penerimaan parsial satu dokumen tidak tersedia pada baseline; gunakan beberapa dokumen untuk penyerahan bertahap.

ResponseQCHandover: identitas, status, version, revision, lokasi, item, qty, serta snapshot referensi Incoming/PO/SJ.
Approval memuat stage QC/RM, actor ID/email/nama, decision, reason, revision, dan server timestamp.
Record approval lama tetap tersedia setelah revisi.
Receive memuat surrendered_by, received_by, received_at, posting_group_id, dan references kedua sisi.

Reverse handover:
- Hanya dokumen RECEIVED yang dapat dibalik, dan hanya satu kali.
- Reverse mengubah status menjadi REVERSED; REVERSED merupakan status terminal.
- Response memuat reversed_by, reversed_at, reverse_reason, dan reverse_posting_group_id.
- Saldo GOOD kembali ke lot QC asal; dokumen REVERSED tidak dapat direvisi, disetujui, atau diterima lagi.
- Penyerahan ulang memakai dokumen penyerahan baru dengan dua tahap approval.
- Print dokumen REVERSED memakai watermark REVERSED.

Revision pada dokumen approved kembali ke DRAFT dan menghilangkan efektivitas approval lama.
Alokasi GOOD diperiksa ulang secara atomik.
Alokasi terminal REJECTED/CANCELLED dilepas; RECEIVED mengonsumsi alokasi.

Print-data memuat lima posisi TTD, supplier, seluruh referensi, dan watermark status.
View print memakai A4 landscape, grayscale, repeating headers, serta layout TTD tiga posisi lalu dua posisi.
Adapter QC memakai renderDocumentPrintHtml pada util print kanonis; styling print tetap mengikuti lokasi pengecualian DS-P01.
Tidak ada gambar TTD otomatis atau e-signature.

Shared source target: packages/shared/src/qc/handover/handover.schema.ts.

## 10. Attachment opsional

Attachment adalah fitur pendukung dokumen, bukan syarat posting bisnis.
Gunakan pola S3 yang sudah tersedia; jangan membuat credential atau storage public baru.

Endpoint QC:
- POST /qc/attachment/:owner_type/:owner_slug, multipart; 201.
- GET /qc/attachment/:owner_type/:owner_slug/:attachment_slug/download; 200.
- DELETE /qc/attachment/:owner_type/:owner_slug/:attachment_slug; 200.

owner_type whitelist: INCOMING, ISSUE, HANDOVER.
Server memeriksa FK pemilik dan permission sebelum mengakses file.
File maksimal 50 MiB dan maksimal 30 attachment aktif per dokumen, mengikuti batas term-document yang sudah ada.
Format PDF/JPEG/PNG/WebP; validasi magic bytes serta MIME.
Nama asli maksimal 255 dan title 1–120.
Download memakai signed URL terbatas waktu; key internal tidak menjadi URL public.

Upload object dilakukan di luar lock panjang, lalu metadata ditulis di bawah lock.
Kegagalan metadata membersihkan object yatim.
Penghapusan metadata memiliki tombstone dan audit; penghapusan object mengikuti kebijakan retensi proyek.
Attachment tidak mengubah revision kuantitas atau approval, tetapi memperbarui version dan audit pemilik.

ResponseDocumentAttachment: slug, title, original_name, mime_type, size_bytes, uploaded_by, created_at, deleted_at nullable.
Download response: url dan expires_at.
Shared source target QC: packages/shared/src/qc/attachment/attachment.schema.ts.

## 11. Coverage PO dan histori

Supplier coverage tetap berbeda dari saldo QC.

    supplier_received = net_receipts + net_count_corrections
    open_qty = max(ordered_qty - cancelled_qty - supplier_received - legacy_settled_missing, 0)

Penerimaan awal QC memengaruhi supplier_received.
Count correction memengaruhi saldo QC dan supplier_received.
Sampling, pinjaman, return pinjaman, quality decision, serta penyerahan RM tidak mengubah supplier_received.

Count correction merupakan event immutable.
Agregasikan receipt, reversal, dan correction secara terpisah sebelum join agar baris tidak berlipat.
Sumber pembacaan PO dan forecast open-PO harus konsisten.

Legacy missing tetap memiliki arti settled coverage historis.
Kekurangan baru tidak boleh memakai missing_qty yang menutup PO.
Generic receipt/reversal lama tidak dapat melewati QC atau merusak lot dengan transaksi turunan.

Cutover berlaku untuk penerimaan baru pada semua kategori PO yang masih receivable.
Histori receipt lama tetap dapat dibaca.
Penerimaan baru melalui endpoint lama ditolak setelah cutover dan diarahkan ke Incoming.

Forecast tetap mengecualikan stok QC, HOLD, dan REJECT dari stok operasional.
Tidak ada perubahan otomatis pada algoritme replenishment untuk menganggap HOLD sebagai supply tersedia.
PO Open menampilkan jumlah dalam QC dan sisa supplier agar Purchase dapat menilai pengadaan yang masih diproses.

## 12. Error target

Kode berikut adalah target baru; bukan kutipan error implementasi saat ini.

| HTTP | Code | Pemicu |
| --- | --- | --- |
| 400 | STOCK_CONDITION_INVALID | Kondisi tidak diizinkan untuk jenis barang |
| 400 | STOCK_INSUFFICIENT | Saldo kondisi yang bebas tidak mencukupi |
| 400 | QC_STATE_INVALID | Aksi tidak berlaku pada state saat ini |
| 400 | QC_QUANTITY_MISMATCH | Kuantitas, satuan, atau jumlah item tidak konsisten |
| 400 | QC_DOWNSTREAM_EXISTS | Koreksi diblokir oleh transaksi turunan aktif |
| 400 | QC_APPROVAL_ACTOR_INVALID | Pembuat menyetujui sendiri atau actor tahap sama |
| 400 | QC_DESTINATION_MISMATCH | Tujuan penyerahan tidak sesuai PO |
| 400 | QC_RECEIPT_REQUIRED | Jalur receipt langsung sudah digantikan Incoming |
| 400 | DOCUMENT_FILE_INVALID | Isi file/MIME tidak sesuai |
| 400 | DOCUMENT_LIMIT_REACHED | Jumlah attachment aktif mencapai batas |
| 401/403 | Error auth proyek | Tidak terautentikasi atau permission tidak cukup |
| 404 | STOCK_DOCUMENT_NOT_FOUND / QC_DOCUMENT_NOT_FOUND | Dokumen/lot pemilik tidak ditemukan dalam scope |
| 409 | STALE_VERSION | Versi aggregate atau lot sudah berubah |
| 409 | IDEMPOTENCY_CONFLICT | Key sama mempunyai payload berbeda |
| 409 | STOCK_POSTING_CONFLICT | Conflict lock atau unique yang belum dapat diselesaikan sebagai replay |
| 413 | DOCUMENT_FILE_TOO_LARGE | File melebihi batas |

Envelope mengikuti ApiError dan sendSuccess yang ada.
Jangan mengubah kode legacy Purchase yang tidak termasuk perubahan ini.
FE memakai ApiClientError dan field error mapping di komponen.

## 13. FE data contract dan invalidasi

Query key factory baru:
- inventory.stock-condition.
- inventory.fg.stock.reject.
- qc.incoming.
- qc.issue.
- qc.handover.

Factory key dan queryFn hanya didefinisikan di file queries masing-masing.
Loader dan hook menggunakan factory yang sama.
Combined list/detail memakai skipToken pada query yang tidak aktif.

Mutation QC menginvalidasi aggregate/lot terkait.
Mutation stok juga menginvalidasi stock RM/FG, ringkasan outlet yang terlibat, dan forecast yang memakai saldo tersebut.
Receive/count menginvalidasi PO detail, PO Open, discrepancy, dan planning open-PO.
Approval tidak memicu perubahan saldo; invalidasi antrean serta detail penyerahan.
Jangan mengimpor service frontend lintas feature.

## 14. Bukti integration-ready yang masih harus dihasilkan saat eksekusi

- Schema Zod aktual dan DTO di shared beserta test batas.
- Prisma migration/generate dan rekonsiliasi data.
- README API serta frontend-integration yang mengambil schema/code aktual.
- Request nyata yang response-nya lulus ResponseSchema.safeParse.
- Postman upsert ke apps/api/docs/postman/erp-flamboyan.postman_collection.json.
- UIT pada docs/testing/inventory-stock-condition-fe-uit.md dan docs/testing/qc-incoming-fe-uit.md.
- Service/hook code aktual, error message aktual, dan bukti browser setelah implementasi.
- Runtime test dan review yang tercatat pada plan.

Daftar ini merupakan pekerjaan eksekusi, bukan placeholder klaim integrasi.
