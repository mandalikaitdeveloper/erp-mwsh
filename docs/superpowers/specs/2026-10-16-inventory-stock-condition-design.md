# Desain Kondisi Stok RM dan Reject FG

Tanggal: 16 Oktober 2026
Status: DRAFT UNTUK REVIEW
Repository: mandalikaitdeveloper/erp-flamboyan
Branch desain: feature/qc-incoming-po
Baseline sumber: 787097ed838fb713f78dcfe7a343529554da6e11

Dokumen ini mendefinisikan target perubahan. Fitur target belum diimplementasikan.

## 1. Tujuan dan keputusan pengguna

Lokasi fisik dan kondisi barang harus dapat dibedakan.

| Entitas | Kondisi yang diizinkan |
| --- | --- |
| RM | GOOD, HOLD, REJECT |
| FG | GOOD, REJECT |

- location_id menunjukkan lokasi fisik yang sudah dikenal sistem.
- REJECT tersedia pada gudang dan outlet yang menyimpan barang terkait.
- FG tidak memiliki alur QC atau kondisi HOLD.
- Reject FG mencatat barang cacat dan barang yang menunggu retur.
- Perubahan kondisi tidak memindahkan barang secara fisik.
- Pengiriman retur merupakan transaksi fisik terpisah.
- QC Incoming tetap menjadi modul tersendiri untuk RM.

## 2. Kondisi kode yang sudah diperiksa

RMStock dan FGStock memiliki saldo per barang, location_id, dan period_month.
Keduanya belum memiliki dimensi kondisi.

StockMovement memiliki IN, OUT, dan CORRECTION.
Referensi receipt tersedia, tetapi referensi transaksi umum dan kondisi stok perlu diperluas.

Pembacaan stock outlet dan forecast FG memilih snapshot terakhir per barang dan lokasi.
Penambahan kondisi wajib memperbarui pemilihan snapshot tersebut.

Referensi:
- [Prisma](../../../apps/api/prisma/schema.prisma)
- [Stock RM](../../../apps/api/src/modules/application/inventory/rm/stock/stock.service.ts)
- [Stock outlet](../../../apps/api/src/modules/application/outlet/stock/stock.service.ts)
- [Stock forecast FG](../../../apps/api/src/modules/application/forecast/internal/forecast.stock.shared.ts)
- [Aturan produk](../../product-context.md)

## 3. Pilihan desain

| Pilihan | Dampak | Keputusan |
| --- | --- | --- |
| Kondisi per lokasi | Menjaga posisi fisik dan memisahkan saldo layak, tertahan, dan reject | Dipilih pengguna |
| Gudang reject terpisah | Memerlukan perpindahan fisik dan lokasi reject untuk setiap tempat | Hanya jika nanti ada kebutuhan area fisik tersendiri |
| Satu lokasi REJECT global | Menghilangkan identitas lokasi asal pada saldo fisik | Tidak digunakan |

## 4. Invarian saldo

Untuk RM:

    total_physical = GOOD + HOLD + REJECT

Untuk FG:

    total_physical = GOOD + REJECT

Kondisi barang dan izin penggunaan merupakan dua pemeriksaan yang berbeda.

| Lokasi dan kondisi | Dapat dipakai untuk produksi/penjualan |
| --- | --- |
| Gudang RM operasional, GOOD | Ya, sesuai permission dan rule operasi |
| Gudang QC, GOOD | Belum; menunggu penyerahan dan penerimaan gudang RM |
| Lokasi mana pun, HOLD atau REJECT | Tidak |

Semua angka tetap memakai satuan dasar master barang.
RM mempertahankan presisi dua desimal yang digunakan schema saat ini.
FG mempertahankan kuantitas bilangan bulat.

Saldo fisik dan saldo tersedia harus diberi nama berbeda pada API dan UI.
Jumlah pinjaman di luar lokasi tidak termasuk total fisik lokasi asal.

## 5. Pencatatan Reject FG

Petugas memilih FG dan lokasi fisik.
Petugas memasukkan jumlah, alasan, tanggal, dan lampiran opsional.

Posting mengurangi GOOD dan menambah REJECT pada barang serta lokasi yang sama.
Total fisik tetap sama.
Sistem menyimpan transaksi, movement kondisi, dan audit secara atomik.

Contoh: GOOD 50 berubah menjadi GOOD 47 dan REJECT 3.
Total fisik tetap 50.

Tidak ada tahap inspeksi atau approval QC pada FG.
Aksi tetap memerlukan permission reject.

Dokumen yang sudah diposting tidak dapat dihapus.
Kesalahan dikoreksi melalui transaksi pembalik dengan referensi dokumen awal.
Pembalikan ditolak jika saldo yang diperlukan sudah tidak tersedia.

Barang tetap REJECT selama menunggu retur.
Dokumen reject tidak otomatis membuat retur supplier, penggantian, pengiriman, atau perpindahan stok.
Workflow retur fisik berada di luar scope ini.

## 6. Fondasi data target

Nama berikut merupakan rancangan entitas, bukan model yang sudah tersedia.

| Entitas | Perubahan yang diperlukan |
| --- | --- |
| RMStock | Tambahkan stock_condition; unique barang/lokasi/kondisi/periode |
| FGStock | Tambahkan stock_condition; unique barang/lokasi/kondisi/periode |
| StockMovement | Catat kondisi, referensi dokumen, dan kelompok posting yang konsisten |
| StockConditionDocument | Nomor, barang/jenis entitas, lokasi, kondisi asal/tujuan, jumlah, alasan, actor, dan referensi koreksi |
| Warehouse | Tandai peran gudang QC agar GOOD di QC tidak menjadi stok operasional tersedia |

Database harus menolak HOLD untuk FG.
Gunakan constraint dan kontrak shared yang membatasi kondisi per entitas.

Unique saldo:
- RM: rm_id, location_id, stock_condition, period_month.
- FG: fg_id, location_id, stock_condition, period_month.

Index tambahan:
- Saldo: period_month, location_id, stock_condition, item_id.
- Dokumen: nomor unik; entity_type/entity_id; location_id/created_at; created_at.
- Dokumen: pasangan actor-scope/idempotency_key unik dengan request_hash.
- Movement: document_id atau referensi setara; posting_group_id; correction_of_id.
- Semua FK, filter status, dan urutan list memiliki index sesuai query final.

Resolve lokasi melalui server.
location_id harus menunjuk gudang atau outlet aktif yang sesuai dengan jenis barang.
Jangan memperlakukan string lokasi bebas sebagai lokasi yang sah.

StockMovement mencatat perpindahan kondisi tanpa menggandakan total fisik.
Jika memakai pasangan OUT/IN, kedua sisi memiliki satu posting_group_id dan commit yang sama.
Pembacaan total movement harus menghindari penghitungan pasangan tersebut sebagai penerimaan eksternal baru.

## 7. Dampak pembacaan dan writer stok

Rancangan ini tidak cukup diterapkan pada layar QC saja.

| Consumer | Perubahan wajib |
| --- | --- |
| Daftar/detail stok RM dan FG | Tampilkan kondisi, total fisik, dan stok tersedia secara terpisah |
| Ringkasan outlet | GOOD dan REJECT dipisahkan; total fisik tidak menyamarkan stok layak jual |
| Forecast dan planning | Gunakan GOOD pada lokasi operasional yang memenuhi scope consumer |
| Saldo pembukaan bulanan | Ambil snapshot terakhir per barang/lokasi/kondisi |
| Posting backdate | Propagasi hanya pada kondisi yang berubah; jangan menimpa kondisi lain |
| Adjust/import/sync lama | Pertahankan saldo HOLD/REJECT; target kondisi wajib eksplisit pada writer |
| Import stok RM/FG | Tambah kolom CONDITION: RM BARCODE/LOCATION/CONDITION/QTY, FG CODE/LOCATION/CONDITION/QTY; lihat bagian 7.1 |
| Receipt dan reversal | Posting kondisi dan lokasi yang sesuai sumber transaksi |
| QC | Perubahan lot dan saldo kondisi gudang QC harus selalu konsisten |

Jangan menambahkan saldo kondisi sambil tetap menjumlahkan kolom total lama sebagai saldo kedua.
Audit semua pembaca dan writer RMStock/FGStock sebelum migration diterapkan.
Semua consumer yang menghitung stok tersedia wajib aman saat fitur diaktifkan.

### 7.1 Import stok RM dan FG

Template import stok menambah kolom CONDITION dan mempertahankan kolom identitas baseline: RM memakai BARCODE, LOCATION, CONDITION, QTY; FG memakai CODE, LOCATION, CONDITION, QTY.

- CONDITION wajib. RM menerima GOOD, HOLD, atau REJECT. FG menerima GOOD atau REJECT.
- QTY menetapkan saldo absolut untuk kondisi pada baris tersebut saja.
- QTY nol diizinkan dan menetapkan saldo kondisi tersebut menjadi nol. RM memakai dua desimal; FG memakai integer.
- Import adalah hasil opname untuk bulan target saja. Snapshot bulan sesudahnya tidak berubah, sama dengan perilaku baseline. Propagasi delta ke bulan berikutnya hanya berlaku untuk posting ledger (adjust, reject, receipt, QC). Keputusan pengguna 16 Oktober 2026.
- Kondisi lain pada barang, lokasi, dan periode yang sama tidak berubah.
- Contoh: GOOD 90 dan REJECT 10, baris GOOD 100. Hasilnya GOOD 100 dan REJECT 10; total fisik 110.
- File tanpa kolom CONDITION ditolak pada preview dengan pesan yang menyebut format baru.
- Pasangan CODE/LOCATION/CONDITION yang duplikat dalam satu file ditolak.
- Baris dengan lokasi gudang QC_INCOMING ditolak; saldo QC hanya berubah melalui dokumen QC.
- Template unduhan, contoh file, dan pesan validasi memakai format baru.

Generic adjustment tidak boleh mengubah saldo lot QC tanpa koreksi dokumen QC terkait.
Perubahan ke histori periode mengikuti jendela koreksi repository.
Setiap kondisi harus memiliki carry-forward yang konsisten.

## 8. Migrasi dan kompatibilitas

ASSUMPTION UNTUK REVIEW: saldo lama dipetakan ke GOOD tanpa mengubah jumlah fisik.
Pengguna belum mengonfirmasi apakah saldo lama sudah mencakup HOLD atau REJECT.

Sebelum cutover, pemilik stok memverifikasi komposisi saldo lama.
Jika saldo bercampur, siapkan pemisahan GOOD/HOLD/REJECT dengan total yang tetap sama.
Tidak boleh mengubah seluruh saldo menjadi GOOD tanpa verifikasi komposisi tersebut.

Rencana migration harus:
1. Menginventarisasi writer, reader, unique key, FK, dan raw SQL stok.
2. Menyimpan bukti saldo per barang/lokasi/periode sebelum perubahan.
3. Menambahkan kondisi dan constraint sesuai entitas.
4. Mengisi kondisi awal berdasarkan hasil verifikasi saldo.
5. Memverifikasi total sebelum dan sesudah migration.
6. Memperbarui consumer serta writer pada cutover yang terkendali.
7. Memverifikasi carry-forward, koreksi, forecast, dan stock outlet.

Migration tidak boleh mengarang nomor lot untuk histori lama yang tidak memiliki data lot.
Histori tersebut tetap ditandai sebagai transaksi legacy.
Rollback setelah kondisi baru digunakan memerlukan rekonsiliasi; penghapusan kolom saja tidak memadai.

## 9. UI dan batas kontrak target

Tambahkan filter kondisi serta kolom GOOD, HOLD, REJECT, total fisik, dan tersedia sesuai jenis barang.
FG tidak menampilkan input atau filter HOLD.

Aksi Reject tersedia dari stok FG gudang dan outlet yang memenuhi permission.
Detail dokumen menampilkan alasan, actor, movement, dan koreksi terkait.

Target shared contract berada pada inventory/stock-condition di packages/shared.
Subscope reject FG mengikuti inventory/fg/stock/reject pada backend dan frontend.

Endpoint target:
- GET daftar/detail dokumen perubahan kondisi.
- POST dokumen reject FG.
- POST koreksi dokumen reject yang sudah diposting.
- GET saldo dan ringkasan kondisi pada endpoint stok terkait.

Method, path, field wire, dan permission key final dikunci pada contract documentation setelah review spec.
Tidak ada klaim bahwa endpoint target tersebut sudah tersedia.

Semua mutasi stok memerlukan expected_version atau guard saldo atomik, idempotency_key, serta alasan.
Retry identik tidak menghasilkan movement kedua.
Payload berbeda pada key sama ditolak sebagai conflict.

## 10. Permission dan audit

Permission reject terpisah dari read stock dan adjustment umum.
Register key hanya melalui registry @erp/shared.
Endpoint, route guard, kontrol aksi, dan sidebar memakai registry yang sama.

Server menentukan actor, kondisi yang diizinkan, dan lokasi otoritatif.
Client tidak dapat memalsukan actor atau membuka stok REJECT melalui edit field biasa.

Audit bisnis mencatat:
- Dokumen, barang, lokasi, kondisi asal dan tujuan.
- Jumlah, alasan, pelaksana, waktu server, serta saldo sebelum/sesudah.
- Referensi transaksi awal untuk pembalikan.
- Referensi lampiran yang sudah divalidasi.

Tidak ada asumsi multi-tenant atau brand bawaan.
Otorisasi mengikuti model deployment dan RBAC repository.

## 11. Acceptance criteria

| ID | Bukti yang diperlukan |
| --- | --- |
| ST-01 | RM menerima GOOD/HOLD/REJECT; FG menolak HOLD di API dan database |
| ST-02 | Reject FG mengubah GOOD 50 menjadi GOOD 47 dan REJECT 3; total tetap 50 |
| ST-03 | Dua outlet dan dua gudang memiliki saldo reject yang terpisah |
| ST-04 | Jumlah melebihi GOOD tersedia ditolak tanpa perubahan saldo atau movement |
| ST-05 | Retry identik memposting sekali; stale atau key dengan payload berbeda ditolak |
| ST-06 | Posting bersamaan tidak membuat saldo negatif atau kehilangan perubahan |
| ST-07 | Koreksi mempertahankan dokumen awal, alasan, movement, dan audit |
| ST-08 | Forecast tidak memakai HOLD, REJECT, atau GOOD pada gudang QC sebagai stok operasional |
| ST-09 | Snapshot dan carry-forward kondisi tetap benar pada bulan tanpa row baru |
| ST-10 | Writer lama tidak menimpa atau mencampur saldo kondisi lain |
| ST-11 | Migration mempertahankan total historis per barang/lokasi/periode |
| ST-12 | 401/403 diuji dengan user non-system; UI menyembunyikan aksi tanpa permission |
| ST-13 | Reject tidak memindahkan barang atau otomatis membuat retur |
| ST-14 | UI membedakan stok fisik dan tersedia, serta menangani loading/error/empty |
| ST-15 | Import dengan CONDITION hanya mengubah kondisi baris; QTY nol menetapkan saldo nol; file tanpa CONDITION dan lokasi QC ditolak |

## 12. Batas scope dan ketergantungan

Termasuk: kondisi stok, reject FG, saldo per lokasi, audit, koreksi, dan keamanan consumer stok.
RM HOLD dan REJECT menjadi prerequisite QC Incoming.

Di luar scope: QC FG, workflow retur fisik lengkap, supplier claim otomatis, accounting write-off, dan e-signature.

Lanjutkan dengan [desain QC Incoming](2026-10-16-qc-incoming-design.md).

## SOP Compliance

### Backend

| Rule | Berlaku | Pemenuhan desain |
| --- | --- | --- |
| Schema SSOT, R005/CS1 | Ya | Kontrak hanya di packages/shared; backend re-export; frontend import langsung. |
| Empat pasangan schema, R005 | Ya | Request/Response/Query/Param beserta DTO; turunan hanya pada consumer. |
| Activity log, R002 | Ya | Setiap mutation memiliki activity log dan audit bisnis yang dapat ditelusuri. |
| Transaction, R003 | Ya | Saldo, movement, dokumen, versi, dan audit bisnis ditulis atomik. |
| Single mutation, R007 | Ya | Error Prisma dipetakan melalui helper proyek; duplicate tidak menjadi error 500. |
| Response, R004 | Ya | Controller memakai named sendSuccess; tanpa business rule. |
| Route, R006 | Ya | Hono default export dengan validator dan permission eksplisit per endpoint. |
| Isolasi database, D1 | Ya | Hanya service mengakses Prisma; helper posting menerima transaction client. |
| Struktur, L1-L3/N1/N2/B1/C1/C2/S1 | Ya | Leaf-prefix; tanpa repository layer atau cross-feature service import; helper lib tetap business-agnostic. |
| Index database | Ya | Unique saldo, idempotency, FK, filter kondisi/status/lokasi, serta urutan tanggal memiliki index. |
| Raw SQL | Ya | Tagged parameter, typed row, whitelist sort, dan transaksi; tanpa unsafe interpolation. |
| HTTP status | Ya | 200 read/action, 201 create, 400 validasi baru, 401/403 auth, 404 missing, 409 stale/conflict. |
| Type safety, R001/R008 | Ya | Prisma types, DTO konkret, transaction client bertipe; tanpa any atau lazy unknown. |
| Boundary, R009/F007 | Ya | JSON ketat; zQueryNumber/zQueryBool dan zDate dari shared; tanpa z.coerce. |
| Testing | Ya | RED/GREEN pada kontrak/service/route; database dan Redis test nyata dengan target terisolasi. |
| Import pipeline | Ya | Pipeline import stok RM/FG yang ada diubah ke format CONDITION; preview, worker, dan bulk upsert mengikuti backend-import-pipeline. |
| Export CSV | N/A | Tidak menambah ekspor data CSV; print memakai dokumen penyerahan yang ditentukan scope. |

### Frontend

| Rule | Berlaku | Pemenuhan desain |
| --- | --- | --- |
| F001 | Ya | DTO konkret; tanpa any, forced cast, atau bare Function pada feature. |
| F006 | Ya | Semua service memiliki return DTO eksplisit. |
| F002 | Ya | Mutation berada pada useForm atau useAction. |
| F003, advisory | Ya | Pecah tabel, form, detail, dan hook; target komponen maksimal 400 baris. |
| F004 | Ya | useMutation memiliki ResponseDTO, ApiClientError, dan RequestDTO eksplisit. |
| F005, blocking | Ya | Seluruh wire schema berasal dari @erp/shared; tanpa mirror lokal. |
| F007, blocking | Ya | Form mengubah input menjadi number/boolean sebelum apiFetch; tanpa z.coerce. |
| FS1 | Ya | Tidak mengimpor service feature lain; reuse query/hook/type sesuai SOP. |
| FL1-FL3 | Ya | Service → queries → hooks → components; loader menggunakan queryOptions yang sama. |
| FN1 | Ya | Nama file memakai leaf-prefix sesuai folder backend. |
| Design dan security | Ya | Shadcn, token semantik, light-only, keyboard, state error/loading/empty; print grayscale dan escape teks. |

## Verifikasi sebelum implementasi dan delivery

Dokumen ini belum membuktikan implementasi atau test aplikasi.

- Selesaikan database prerequisite sebelum shared contract.
- Commit shared schema yang sudah diuji sebelum consumer backend/frontend dimulai.
- Jalankan test terarah dahulu; broad gate berjalan setelah kode stabil.
- Gunakan satu pemilik untuk setiap pasangan database/Redis test.
- Jalankan migration test terpisah jika migration berubah.
- Pertahankan gate security, code review, CI, dan evidence yang diwajibkan repository.
- Siapkan UIT lengkap sebelum browser verification; catat setiap verifikasi yang belum tersedia.
- Jangan menganggap build atau test logika sebagai bukti tampilan dan alur browser.
