# PRD — Module Purchase (Pembelian Raw Material)

> **Tujuan dokumen.** Menangkap **perilaku dan aturan bisnis** module Purchase yang berjalan hari ini, agar bisa dianalisa/dipelajari agent AI sebagai basis **perancangan ulang**. Dokumen ini sengaja **tidak** memuat arsitektur folder, schema/DTO, kode service, route, maupun controller — implementasi saat ini dianggap akan diganti; yang harus lestari adalah kontrak bisnisnya.
>
> Pasangan dokumen: [`business-flow.md`](./business-flow.md) — flow level-service (state machine, urutan guard, efek data).
>
> Status sumber: dicocokkan dengan basecode pada **2026-09-22** (branch `main`). **[Pasti]** untuk perilaku yang masih tersedia di basecode ini, kecuali baris yang diberi label lain.
>
> **§12 adalah pengecualian:** ia memuat keputusan kontrak yang **belum ada di kode**, mengikat desain v2. Bagian bertanda *(v2)* di §3, §6, §8, dan §10 merujuk ke sana.


> Approval PO berbasis hierarki Posisi (#110, 2026-10-26): lihat [`docs/modules/purchase/`](../../modules/purchase/README.md).

---

## 1. Ringkasan Produk

Module Purchase mengelola **pengadaan Raw Material (RM) dari supplier**, dari niat beli sampai barang masuk gudang dan tagihan dilunasi. Satu dokumen inti: **Purchase Order (PO)**, dengan dokumen turunan **Receipt** (penerimaan barang) dan **Reversal** (koreksi penerimaan).

Nilai yang diberikan:

| Kebutuhan bisnis | Cara module menjawabnya |
|---|---|
| Tahu apa yang harus dibeli bulan ini | **Candidates** — daftar RM dari Work Order berstatus APPROVED yang belum masuk PO aktif berbasis Work Order, dikelompokkan per bucket supplier; PO MANUAL tidak menyembunyikan kebutuhan tersebut |
| Mendukung pembelian manual tambahan/urgent | PO `MANUAL` boleh memakai RM yang sudah berada pada PO aktif lain; duplikat tetap dilarang di dalam satu PO, sedangkan PO berbasis Work Order tetap memakai guard PO aktif dan batas qty approved |
| Segregation of duty per jenis pembelian | Permission per **kategori × aksi** (21 permission key) |
| Akurasi biaya multi-currency | Dual amount (mata uang asing + IDR), exchange rate **otoritatif di server** |
| Akurasi stok | Receipt memposting `rm_stocks` per periode + propagasi ke periode berikutnya, dengan jejak `stock_movements` |
| Koreksi yang tidak merusak periode tutup | **Reversal** selalu diposting di periode berjalan, bukan periode asal |
| Auditability | Timeline perubahan per PO dengan alasan wajib untuk aksi destruktif |

**Out of scope module ini:** master supplier & supplier-material (harga, lead time, preferred), master Raw Material, Work Order/forecast, master warehouse, dan pembayaran/kas di luar penandaan termin lunas.

---

## 2. Aktor & Model Otorisasi

### 2.1 Kategori PO — diturunkan, bukan diinput

Kategori PO **tidak pernah disimpan** dan **tidak pernah dipilih user**. Ia diturunkan dari supplier setiap kali dibutuhkan:

```
supplier.is_fragrance == true          → FRAGRANCE
supplier.is_fragrance == false, IMPORT → IMPORT
supplier.is_fragrance == false, LOCAL  → LOCAL
```

Konsekuensi desain: **`is_fragrance` menang atas `source`.** Supplier fragrance yang berstatus IMPORT tetap masuk bucket FRAGRANCE, bukan IMPORT.

### 2.2 Matriks permission

Tujuh aksi × tiga kategori = 21 permission key:

| Aksi | Arti bisnis |
|---|---|
| `read` | Melihat list/detail PO kategori tsb |
| `write` | Membuat/mengubah **draft** (termasuk biaya & termin draft) |
| `delete` | Menghapus draft |
| `order` | Publish draft → ORDERED, **serta** amend dan cancel |
| `receive` | Memposting Receipt |
| `reverse` | Memposting Reversal |
| `pay` | Menandai termin pembayaran lunas |

Aturan yang mengikat:

- **`order` merangkap tiga aksi.** Publish, amend, dan cancel sisa semuanya memakai permission `order`. Ini menggabungkan "menerbitkan komitmen" dengan "mengubah/membatalkan komitmen" — **kandidat untuk dipisah pada desain baru** (mis. `amend`/`cancel` sendiri).
- **`is_system` bypass total.** Aktor dengan `is_system = true` melewati seluruh cek permission. Fixture test yang menguji 403 wajib `is_system: false`.
- **Otorisasi dievaluasi setelah supplier di-lock**, bukan dari payload klien — user tidak bisa mengklaim kategori lain.
- **Listing = filter, bukan penolakan.** Untuk endpoint list lintas kategori, kategori yang tidak dipunyai user **disaring dari hasil**, bukan memicu 403. Endpoint yang mewajibkan satu kategori eksplisit (mis. supplier options) menolak dengan 403.
- **Detail PO di luar kategori user → 403**, sedangkan slug yang tidak ada → 404. Artinya user bisa membedakan "PO ini ada tapi bukan hak saya" dari "PO ini tidak ada". Perbedaan perilaku ini tidak konsisten dengan pendekatan menyaring-diam di listing — **kandidat keputusan ulang** di desain baru (seragamkan menjadi 404, atau terima kebocoran keberadaan ini secara sadar).

---

## 3. Entitas Bisnis (level konsep, bukan schema)

| Entitas | Peran bisnis | Catatan penting |
|---|---|---|
| **Purchase Order** | Komitmen beli ke satu supplier, satu mata uang, satu tanggal PO | Punya `version` (optimistic lock) dan `slug` publik; `po_number` baru terbit saat ORDERED |
| **PO Item** | Satu baris RM: qty dipesan, harga satuan, snapshot nama/UOM RM | Menyimpan `cancelled_qty` kumulatif |
| **Work Order Allocation** | Bagian dari qty item yang menjawab Work Order tertentu | Punya `cancelled_qty` sendiri; harus konsisten dengan pembatalan item |
| **Charge** | Biaya tambahan di atas subtotal (`PERCENT` dari subtotal atau `FIXED`) | Ikut membentuk `total_amount`, jadi ikut membentuk basis termin |
| **Payment Term** | Termin: persentase dari total + due date + status UNPAID/PAID | Nominal dikunci saat dibuat; termin terakhir menyerap sisa pembulatan |
| **Receipt** | Dokumen penerimaan barang (atau reversal) terhadap satu PO | Punya `receipt_number`, idempotency key, request hash |
| **Receipt Item** | Baris penerimaan per PO item per gudang: qty diterima + missing qty | Tipe `RECEIPT` atau `REVERSAL` |
| **PO Change (Timeline)** | Jejak audit perubahan PO | Tipe: ORDERED, AMENDED, PAYMENT_TERMS_AMENDED, PAYMENT_TERM_PAID, REMAINDER_CANCELLED, **PAYMENT_TERM_UNPAID** (v2, §12.1) |
| **Document Sequence** | Penomoran per (tipe dokumen, periode) | Format `PO-YYYYMM-NNNN` dan `RCV-YYYYMM-NNNN` |

---

## 4. Status & Nilai Turunan

### 4.1 Status PO

`DRAFT → PENDING_APPROVAL → ORDERED → PARTIALLY_RECEIVED → RECEIVED`, dengan `CANCELLED` sebagai hasil pembatalan penuh. Permintaan koreksi mengembalikan PO dari `PENDING_APPROVAL` ke `DRAFT` dan membawa usulan per baris yang tidak mengubah PO (lihat §15).

Setelah keluar dari DRAFT, **status tidak pernah di-set manual** — selalu dihitung ulang dari kondisi seluruh item, dengan urutan evaluasi:

```
effective(item)   = ordered_qty − cancelled_qty
netReceived(item) = Σ qty(RECEIPT) − Σ qty(REVERSAL) + Σ delta_qty(koreksi hitung QC)
netMissing(item)  = Σ missing_qty(RECEIPT) − Σ missing_qty(REVERSAL)
open(item)        = max(effective − netReceived − netMissing, 0)

1. Σ netReceived == 0  DAN  semua effective == 0   → CANCELLED
2. semua open == 0                                  → RECEIVED
3. Σ netReceived > 0                                → PARTIALLY_RECEIVED
4. selain itu                                       → ORDERED
```

Koreksi hitung QC (`PurchaseReceiptQuantityCorrection`, sejak 2026-10-19) ikut menghitung `netReceived`. Lihat §17.

Implikasi yang harus dipertahankan pada desain baru:

- **`missing_qty` menutup baris.** Barang yang dinyatakan hilang/kurang menutup sisa item sama seperti barang diterima — PO bisa mencapai RECEIVED tanpa qty fisik penuh. Ini disengaja: PO tidak boleh menggantung karena selisih pengiriman yang sudah diakui.
- **CANCELLED hanya jika belum ada penerimaan sama sekali.** PO yang pernah menerima barang lalu sisanya dibatalkan berakhir di RECEIVED, bukan CANCELLED.
- Reversal bisa **menurunkan** status (RECEIVED → PARTIALLY_RECEIVED), karena status selalu dihitung ulang.

### 4.2 Source PO

`MANUAL` / `FORECAST_WORK_ORDER` / `MIXED`, diturunkan saat draft dibuat/diganti dan dikunci ulang saat publish:

```
tidak ada item, atau Σ allocated == 0  → MANUAL
Σ allocated == Σ ordered               → FORECAST_WORK_ORDER
selain itu                             → MIXED
```

### 4.3 Payment status

`UNPAID` / `PARTIALLY_PAID` / `PAID`, dihitung dari jumlah termin berstatus PAID (0 → UNPAID, semua → PAID, sisanya → PARTIALLY_PAID). **PO tanpa termin sama sekali tetap UNPAID selamanya** — modelnya tidak mengenal "lunas tanpa termin". **[Kemungkinan Besar]** ini gap yang perlu diputuskan ulang di desain baru: apakah PO tanpa termin boleh ditandai lunas.

---

## 5. Aturan Uang

| Aturan | Detail |
|---|---|
| Presisi | Semua nominal Decimal, dibulatkan **2 desimal, ROUND_HALF_UP** di setiap langkah agregasi. Pengecualian (2026-10-15): **harga satuan** RM ↔ Supplier, harga satuan PO, dan harga satuan IDR menyimpan **maks 4 desimal** (`Decimal(20,4)` — 16 digit bilangan bulat lama tetap, `UnitPriceSchema`); total baris, subtotal, biaya, termin, dan total tetap 2 desimal |
| Dual amount | Setiap nominal disimpan ganda: mata uang supplier + IDR |
| Exchange rate | **Kurs kesepakatan** (2026-10-23, §18). Supplier IDR: rate dipaksa `1`, tanggal `null`, nilai dari klien diabaikan. Non-IDR: rate draft adalah kurs yang disepakati dengan supplier; default dari kurs master (BI) dan bisa diubah. Saat approve server **mengunci kurs draft itu** dan menghitung ulang semua nominal. Snapshot master terbaru hanya disimpan sebagai pembanding |
| Snapshot baris | Setiap item menyimpan `unit_price_idr = round2(unit_price × rate)`, `line_total = round2(qty × unit_price)`, `line_total_idr = round2(line_total × rate)`; diisi saat simpan draft dan dibekukan saat approve |
| Batas rate | `0 < rate ≤ 1.000.000`, maks 6 desimal |
| Subtotal | `Σ (ordered_qty × unit_price)` |
| Charge PERCENT | `subtotal × percent / 100` — **selalu terhadap subtotal**, tidak pernah berantai atas charge lain |
| Total | `subtotal + Σ charge` — **total kas keluar** |
| Tagihan supplier | `subtotal + Σ charge yang ditagih supplier` (jenis biaya `billed_by = SUPPLIER`); basis termin (2026-10-14, §16) |
| Batas total | `total_amount` maupun `total_amount_idr` ≤ **90.000.000.000.000,00**; melebihi → ditolak |
| Termin | Σ persen **wajib tepat 100%** (divalidasi di kontrak); nominal = `tagihan supplier × percent / 100`, di-clamp agar tidak melebihi sisa yang belum dialokasikan; **termin terakhir mendapat seluruh sisa**, bukan hasil perkalian persen |
| Qty | ≥ 0,01, ≤ 1.000.000.000, maks 2 desimal |
| Persentase | 0,01–100, maks 2 desimal |

Konsekuensi termin yang harus dipahami: validasi Σ persen = 100% dan aturan "termin terakhir menyerap sisa" adalah **dua mekanisme berbeda yang keduanya wajib ada**. Validasi menangkap input yang salah (`50% + 10%` ditolak, bukan diam-diam jadi `50% + 50%`); penyerapan sisa menangani selisih pembulatan yang tetap muncul walau persennya sudah benar (mis. `33,33% × 3` atas total ganjil). Desain v2 tidak boleh membuang salah satunya dengan alasan yang satu sudah cukup.

---

## 6. Aturan Bisnis Inti (invarian)

| # | Invarian | Ditegakkan saat |
|---|---|---|
| **BR-1** | Satu RM tidak boleh muncul lebih dari sekali **di dalam PO yang sama**. PO `MANUAL` boleh memakai RM yang sudah berada pada PO aktif lain untuk pembelian tambahan/urgent; `FORECAST_WORK_ORDER`/`MIXED` tetap dibatasi satu PO aktif per bulan kalender. PO `MANUAL` tidak memblokir PO berbasis Work Order untuk RM yang sama, dan Candidates tidak menampilkannya sebagai PO aktif (issue #359, keputusan user 2026-11-20) | Create/replace draft + constraint unik `(po_id, rm_id)` |
| **BR-2** | `po_date` tidak boleh mendahului bulan berjalan | Temporarily off since 2026-11-04 (draft and submit) |
| **BR-3** | `ordered_qty` item = `manual_qty` + Σ `allocated_qty` | Create/replace draft |
| **BR-4** | Satu Work Order tidak boleh muncul dua kali dalam satu item | Create/replace draft |
| **BR-5** | Work Order yang dialokasikan harus milik RM yang sama dengan item | Create/replace draft |
| **BR-6** | Total alokasi lintas PO terhadap satu Work Order tidak boleh melebihi qty WO yang disetujui | Create/replace draft, publish |
| **BR-7** | Work Order harus berstatus **APPROVED** saat publish | Publish |
| **BR-8** | Harga satuan yang berbeda dari harga master supplier wajib disertai `override_reason` — termasuk saat supplier-material belum terdaftar. Bila mata uang PO berbeda dari mata uang supplier, harga master tidak menjadi pembanding: setiap baris wajib `override_reason` dan `sync_master_price` ditolak (2026-10-13) | Create/replace draft |
| **BR-9** | `sync_master_price` hanya boleh untuk RM yang punya supplier-material terdaftar | Create/replace draft |
| **BR-10** | Supplier dan seluruh RM harus aktif (belum soft-deleted) | Create/replace draft, publish, receipt |
| **BR-11** | Pembatalan item = Σ pembatalan alokasi + pembatalan manual | Cancel |
| **BR-12** | Qty pembatalan ≤ outstanding item (`effective − netReceived − netMissing`) | Cancel |
| **BR-13** | Pembatalan alokasi kumulatif ≤ qty alokasi | Cancel |
| **BR-14** | Alasan wajib untuk **amend** dan **cancel** | Amend, cancel |
| **BR-15** | Termin yang sudah PAID tidak boleh berubah **nominal, nominal IDR, maupun due date**; persennya turunan `nominal / total`. Amend yang mengubah total menyusun ulang termin UNPAID dalam nominal; termin UNPAID terakhir menyerap sisa (direvisi 2026-10-13) | Amend termin |
| **BR-16** | Termin yang sudah PAID tidak bisa dibayar ulang | Pay |
| **BR-17** | Penerimaan hanya untuk PO berstatus ORDERED / PARTIALLY_RECEIVED | Receipt |
| **BR-18** | Gudang tujuan receipt harus aktif dan bertipe mencakup `RAW_MATERIAL` | Receipt |
| **BR-19** | Over-receipt maksimal **10%** dari sisa item dan **wajib disertai alasan** | Receipt |
| **BR-20** | `qty + missing_qty` harus > 0; bila `missing_qty` > 0, `qty + missing` tidak boleh melebihi sisa item | Receipt |
| **BR-21** | Tanggal receipt dalam **jendela koreksi 0–6 bulan ke belakang**, tidak boleh bulan depan | Receipt |
| **BR-22** | Satu receipt item hanya boleh direversal **satu kali**; reversal tidak bisa direversal | Reversal |
| **BR-23** | Reversal tidak boleh membuat stok periode berjalan maupun periode berikutnya menjadi negatif | Reversal |
| **BR-24** | Receipt item dengan qty fisik 0 (murni missing) tidak bisa direversal | Reversal |
| **BR-25** | Setiap mutasi wajib membawa `expected_version` yang cocok | Semua mutasi |
| **BR-26** | Nomor dokumen unik dan berurutan per (tipe, periode), maksimum 9999/bulan | Publish, receipt, reversal |
| **BR-27** *(v2, §12.1)* | Pembatalan pelunasan hanya untuk termin berstatus PAID, dan wajib disertai alasan | Unpay |

---

## 7. Concurrency & Idempotensi

Dua mekanisme berbeda, keduanya wajib dipertahankan:

**Optimistic lock (`expected_version`).** Setiap perubahan terhadap PO yang sudah ada dan setiap posting receipt/reversal mengirim versi yang dilihat klien. Pembuatan draft baru tidak membutuhkan versi. Versi tidak cocok → **409**. Kode error tidak seragam: jalur PO memakai `STALE_PURCHASE_ORDER_VERSION`, jalur receipt memakai `PURCHASE_PO_STALE_VERSION`. **Ini inkonsistensi yang harus dirapikan di desain baru** (satu kode saja).

**Pessimistic lock (row lock).** Mutasi mengunci baris PO + supplier, lalu item, RM, dan baris stok. Urutan kunci yang wajib: **supplier sebelum RM**, dan RM diurutkan konsisten — mencegah deadlock antar transaksi yang menyentuh RM yang sama.

**Idempotensi receipt.** Setiap posting receipt/reversal membawa `idempotency_key` unik per PO plus hash kanonik payload:

- key sama + payload identik → **replay**: mengembalikan receipt yang sudah ada, tidak memposting apa pun, tidak menulis log aktivitas kedua;
- key sama + payload berbeda → **409 `PURCHASE_RECEIPT_IDEMPOTENCY_CONFLICT`**.

**Serialisasi candidate → draft.** Penambahan kandidat ke draft di-serialisasi per supplier dengan advisory lock (timeout 30 detik) agar dua operator tidak membuat dua draft untuk supplier yang sama secara bersamaan.

---

## 8. Kemampuan Fungsional (feature map)

| Kemampuan | Permission | Ringkasan |
|---|---|---|
| Lihat daftar PO | `read` (difilter per kategori yang dimiliki) | Filter status, payment status, supplier, periode, pencarian nomor PO |
| Lihat detail PO | `read` kategori PO | Item, alokasi WO, charge, termin, receipt, timeline audit |
| Pilihan supplier | `write` kategori terpilih | Maks 50 supplier aktif per kategori, urut nama |
| Candidates per bucket | `read` kategori | RM dari WO DRAFT atau APPROVED periode tertentu (DRAFT di-approve di sini; Add to PO hanya untuk APPROVED) yang masih punya sisa qty (`remaining_qty` = qty WO − alokasi PO yang tidak CANCELLED) dan punya tepat satu preferred supplier di bucket itu. PO bulan lain dan PO `MANUAL` tidak menyembunyikan kandidat (audit 2026-10-22 #6, #17) |
| Perbandingan supplier per RM | `read` kategori | Harga, min buy, lead time, preferred, currency — urut harga naik, maks 500 |
| Tambah kandidat ke draft | `write` kategori | Menempel ke draft terbaru supplier tsb, atau membuat draft baru |
| CRUD draft | `write` / `delete` | Create, replace penuh, hapus |
| Ubah biaya & termin draft | `write` | Charge dan termin diganti atomik (keduanya saling terkait) |
| Submit PO | `order` | Pindahkan DRAFT ke PENDING_APPROVAL; tetap reservasi RM dan alokasi WO, tanpa nomor PO |
| Approve PO | `approve` | Validasi ulang supplier, RM, WO, kuota alokasi, dan batas nominal; terbitkan `po_number` hanya setelah seluruh guard lolos |
| Amend PO | `order` | Ubah tanggal kirim, harga per item, mata uang (hanya tanpa termin PAID), biaya, dan termin nominal dalam satu operasi; alasan wajib. Qty tetap lewat Batalkan sisa |
| Batalkan sisa PO | `order` | Batalkan qty outstanding per item + distribusinya ke alokasi WO |
| Tandai termin lunas | `pay` | Satu termin per aksi pada PO non-DRAFT, memperbarui payment status PO |
| **Batalkan pelunasan termin** *(v2, §12.1)* | `pay` | Satu termin per aksi, alasan wajib, membuka kembali termin dari penguncian amend |
| Unggah dokumen termin | `document` | Satu file per unggahan (PDF/JPEG/PNG/WebP, maks. 50 MB, dicek isi file), jenis + judul; banyak dokumen per termin, maks. 30 aktif; status PO ORDERED/PARTIALLY_RECEIVED/RECEIVED |
| Hapus dokumen termin | `document` | Soft delete dengan alasan wajib; file di S3 tetap; tercatat di timeline |
| Unduh dokumen termin | `read` | URL presign berumur pendek; dokumen terhapus tidak bisa diunduh |
| Posting penerimaan | `receive` | Multi-item dalam **satu gudang per receipt**, dengan missing qty & over-receipt; gudang berbeda memerlukan receipt terpisah |
| Reversal penerimaan | `reverse` | Membalik satu receipt item di periode berjalan |
| Pandangan PO per kategori/status | `read` (difilter) | Daftar PO generik dengan filter kategori dan status; dipakai untuk pandangan PO yang masih terbuka |
| **Laporan selisih pengiriman** *(v2, §12.2)* | `read` kategori | Baris PO dengan net missing > 0 dalam jendela receipt + total nilai IDR, read-only |

**Batas fase kompatibilitas backend-only:** backend Open sudah retired; shared Open contracts serta shim candidate/supplier lama dipertahankan sementara karena consumer frontend masih aktif. Itu bukan target akhir dan bukan API baru; semuanya dihapus ketika consumer frontend dimigrasikan secara atomik.

---

## 9. Efek ke Modul Lain

| Modul | Efek |
|---|---|
| **Inventory / RM Stock** | Receipt menaikkan `rm_stocks` pada periode receipt dan **mempropagasi delta ke semua periode setelahnya**. Reversal menurunkannya di **periode berjalan** |
| **Stock Movement** | Receipt menulis movement bertipe `IN`, reversal bertipe `CORRECTION` yang menunjuk movement asal |
| **Work Order** | Alokasi PO mengurangi sisa WO yang bisa dialokasikan; pembatalan alokasi mengembalikannya |
| **Supplier Material** | `sync_master_price` memperbarui harga master supplier dari harga PO |
| **Activity Log** | Setiap mutasi menulis log; replay idempotent **tidak** menulis log ganda |

---

## 10. Katalog Error (makna bisnis)

Kode error yang harus tetap bermakna di desain baru:

| Kode | Kapan muncul |
|---|---|
| `STALE_PURCHASE_ORDER_VERSION` / `PURCHASE_PO_STALE_VERSION` | Versi PO sudah berubah (dua kode untuk satu makna — **satukan**) |
| `WORK_ORDER_ALLOCATION_OVERFLOW` | Alokasi lintas PO melebihi qty Work Order yang disetujui |
| `PAID_PAYMENT_TERM_LOCKED` | Amend menghilangkan termin lunas atau mengubah due date-nya |
| `PAID_PAYMENT_TERM_AMOUNT_LOCKED` | Amend mengubah nominal termin yang sudah lunas |
| `AMEND_TOTAL_BELOW_PAID` | Tagihan supplier baru hasil amend lebih kecil dari nominal yang sudah dibayar |
| `AMEND_PAYMENT_TERMS_REQUIRED` | Amend mengubah tagihan supplier PO yang punya termin tanpa mengirim susunan termin |
| `PAYMENT_TERMS_EXCEED_TOTAL` | Termin UNPAID selain yang terakhir menghabiskan tagihan supplier sehingga sisa ≤ 0 |
| `PAYMENT_TERMS_TOTAL_MISMATCH` | Tidak ada termin UNPAID dan Σ termin lunas ≠ tagihan supplier |
| `CHARGE_CATEGORY_IN_USE` / `CHARGE_CATEGORY_SYSTEM` / `CHARGE_CATEGORY_LIMIT` (409) | Master jenis biaya: hapus jenis yang dipakai PO / ubah atau hapus jenis sistem / melebihi 200 jenis aktif |
| `charges.<i>.category_slug` (422) | Jenis biaya tidak ditemukan atau sudah nonaktif (dan belum dipakai PO itu) |
| `AMEND_CURRENCY_PAID_TERM_EXISTS` | Ganti mata uang saat masih ada termin lunas |
| `AMEND_CURRENCY_REQUIRES_ALL_PRICES` / `AMEND_CURRENCY_REQUIRES_CHARGES` | Ganti mata uang tanpa harga baru semua item / tanpa biaya |
| `PAYMENT_TERM_ALREADY_PAID` | Termin dibayar dua kali |
| `PAYMENT_TERM_NOT_PAID` *(v2, §12.1)* | Pembatalan pelunasan atas termin yang belum lunas |
| `PAYMENT_TERM_DOCUMENT_LIMIT` | Termin sudah memiliki 30 dokumen aktif |
| `PAYMENT_TERM_HAS_DOCUMENTS` | Amend menghilangkan termin yang masih memiliki dokumen aktif |
| `FILE_TOO_LARGE` (413) | Berkas melebihi 50 MB |
| `PURCHASE_PO_NOT_FOUND` / `PURCHASE_PO_ITEM_NOT_FOUND` | Target tidak ada atau di luar cakupan user |
| `PURCHASE_RECEIPT_IDEMPOTENCY_CONFLICT` | Idempotency key dipakai ulang dengan payload berbeda |
| `PURCHASE_RECEIPT_DATE_OUTSIDE_CORRECTION_WINDOW` | Tanggal receipt di luar jendela 0–6 bulan |
| `PURCHASE_RECEIPT_WAREHOUSE_NOT_FOUND` | Gudang tidak ada / tidak aktif |
| `PURCHASE_RECEIPT_ITEM_NOT_FOUND` | Receipt item target reversal tidak ada |
| `PURCHASE_RECEIPT_ALREADY_REVERSED` | Receipt item sudah pernah direversal |
| `PURCHASE_RECEIPT_REVERSAL_TARGET_CHANGED` | Target reversal berubah selama transaksi berjalan |
| `PURCHASE_RECEIPT_MOVEMENT_LINK_CONFLICT` | Tautan receipt item ↔ stock movement tidak konsisten |
| `PURCHASE_DOCUMENT_SEQUENCE_EXHAUSTED` | Kuota 9999 nomor dokumen per bulan habis |
| `PURCHASE_CORRECTION_ANCHOR_NOT_FOUND` (400) | Baris item/termin/biaya yang dikoreksi tidak ada di PO |
| `PURCHASE_CORRECTION_NO_CHANGE` (400) | Nilai usulan sama dengan nilai saat ini |
| `PURCHASE_CORRECTION_FIELD_MISMATCH` (400) | Field tidak sesuai tipe biaya (mis. persen pada biaya nominal) |
| `PURCHASE_EXCHANGE_RATE_CHANGED` (409) | Amend ganti mata uang **tanpa** kurs kesepakatan: kurs master berubah sejak pratinjau. Approve tidak lagi memakai kode ini (2026-10-23) |
| `PURCHASE_EXCHANGE_RATE_UNAVAILABLE` (400) | Amend ganti mata uang tanpa kurs kesepakatan dan tidak ada kurs master > 0. Approve tidak lagi memakai kode ini (2026-10-23) |
| `AMEND_RATE_PAID_TERM_EXISTS` (400) | Kurs tidak dapat diganti selama ada termin PAID |

Selebihnya adalah `ValidationError` (400) berpesan bahasa Indonesia dan `ForbiddenError` (403) berformat `Permission required: <key>`.

---

## 11. Hal yang Harus Diperbaiki di Perancangan Ulang

Diurutkan dari yang paling berdampak. Bagian ini **bukan** deskripsi perilaku sekarang, melainkan hal yang harus dijawab desain v2.

Dua item sudah berubah statusnya dan tidak lagi jadi rekomendasi:

- ~~Σ persen termin tidak divalidasi~~ — **sudah divalidasi** sejak `9d9eb9c` (2026-09-03) di `@erp/shared` dan dicerminkan form FE. Lihat §5; v2 wajib mempertahankan validasi **dan** penyerapan sisa.
- ~~Status derivation terduplikasi tiga tempat~~ — **sudah disatukan** di `d750461` menjadi satu formula TypeScript dengan satu pembaca raw-SQL. Yang lestari bukan implementasinya, melainkan aturannya: **v2 hanya boleh punya satu tempat yang menghitung status PO.**

Sisanya, masih terbuka:

1. **Jalan buntu pelunasan termin.** Termin yang salah ditandai PAID tidak bisa dibatalkan, sementara amend justru **mengunci** termin PAID (`PAID_PAYMENT_TERM_LOCKED`, `PAID_PAYMENT_TERM_AMOUNT_LOCKED`). Satu salah klik membekukan persen, due date, dan nominal termin itu selamanya — satu-satunya jalan keluar hari ini adalah tulis langsung ke DB. Keputusan yang sudah diambil untuk v2: lihat §12.1.
2. **`missing_qty` menutup baris PO tanpa jejak rekonsiliasi.** Selisih pengiriman ditelan status RECEIVED dan tidak ada satu pun jalur baca yang mengagregasinya sebagai utang supplier. Keputusan yang sudah diambil untuk v2: lihat §12.2.
3. **Dua kode error untuk satu kondisi** (`STALE_PURCHASE_ORDER_VERSION` vs `PURCHASE_PO_STALE_VERSION`). Klien harus menangani dua-duanya hari ini. v2: satu kode saja.
4. **Permission `order` merangkap publish + amend + cancel.** Tiga aksi dengan risiko bisnis berbeda berbagi satu gerbang.
5. **PO tanpa termin tidak bisa berstatus PAID.** Perlu keputusan produk eksplisit.
6. **Batas keras tanpa paginasi**: candidates dipotong di 500, supplier options di 50. Aman untuk skala sekarang; harus dijadikan paginasi jika volume naik.
7. ~~**Amend hanya menyentuh tanggal kirim dan termin.**~~ **Diputuskan 2026-10-13:** harga, mata uang, biaya, dan termin (nominal) boleh di-amend; qty tetap lewat Batalkan sisa. Lihat [spec](../../superpowers/specs/2026-10-13-po-amend-price-currency-design.md).

---

## 12. Keputusan Kontrak untuk v2

Dua kemampuan di bawah **sudah diputuskan** (2026-09-07) dan mengikat desain v2.
Yang ditulis di sini adalah kontrak bisnisnya — bukan schema, service, route,
atau layout file, karena implementasi v1 akan ditulis ulang.

### 12.1 Batalkan pelunasan termin (`unpay`)

Menjawab §11 no. 1.

| Aspek | Keputusan | Alasan |
|---|---|---|
| Permission | **Reuse `pay`**, tanpa key baru dan tanpa migrasi RBAC | Menandai lunas dan menarik penandaan itu adalah batas segregation-of-duty yang sama. Yang berwenang menyatakan "ini beres" adalah yang berwenang meralatnya |
| Alasan | **Wajib**, 1–500 karakter | Konsisten dengan BR-14 (amend & cancel). `pay` sendiri tetap tanpa alasan — ia aditif, bukan korektif |
| Prasyarat | Termin berstatus PAID; versi PO cocok | Termin yang belum PAID → error `PAYMENT_TERM_NOT_PAID` (cermin dari `PAYMENT_TERM_ALREADY_PAID`) |
| Status PO | **ORDERED, PARTIALLY_RECEIVED, atau RECEIVED** | `unpay` hanya berlaku pada komitmen PO aktif. PO DRAFT, PENDING_APPROVAL, dan CANCELLED ditolak agar ralat pembayaran tidak mengubah dokumen yang belum atau tidak lagi operasional |
| Efek | Termin → UNPAID, jejak waktu & pembayar dikosongkan; payment status PO dihitung ulang dengan aturan §4.3 yang sama; versi PO naik | Tidak ada aturan payment-status baru — satu formula, dua arah |
| Audit | Timeline bertambah tipe **`PAYMENT_TERM_UNPAID`** berisi alasan | Ralat pembayaran wajib bisa ditelusuri |
| Efek samping yang dituju | Setelah UNPAID, termin itu **tidak lagi terkunci dari amend** | Jalan buntunya hilang tanpa perlu melonggarkan aturan penguncian BR-15 sama sekali |

**Invarian baru:** BR-27 — pembatalan pelunasan hanya untuk termin PAID dan wajib disertai alasan.

### 12.2 Laporan selisih pengiriman supplier

Menjawab §11 no. 2. **Read-only.** Tidak ada tabel baru, tidak ada workflow klaim,
tidak ada status klaim, tidak ada write-back apa pun — laporan ini menjadi bahan
keputusan produk soal klaim, bukan mendahuluinya.

| Aspek | Keputusan | Alasan |
|---|---|---|
| Permission | **Reuse `read`** per kategori | Ini pandangan operasional read-only, sekelas daftar PO generik (§8) |
| Satuan baris | Satu **PO item** dengan net missing > 0 | Klaim dilayangkan per RM per PO, bukan per receipt |
| Perhitungan selisih | `Σ missing_qty(RECEIPT) − Σ missing_qty(REVERSAL)`, baris dengan hasil ≤ 0 tidak muncul | Formula yang sama persis dipakai derivasi status (§4.1). Reversal yang meralat salah input menghapus baris dari laporan, bukan meninggalkan klaim hantu |
| Jendela periode | Difilter pada **tanggal receipt**, bukan tanggal PO | Selisih diakui saat receipt diposting, dan itu tanggal dasar klaim |
| Identitas RM | Dari **snapshot di PO item**, bukan master RM | Klaim harus menyatakan apa yang dipesan. Konsekuensinya: RM yang sudah dihapus (soft-delete) **tetap muncul** — utang supplier tidak boleh lenyap karena master dirapikan |
| Nilai | `qty selisih × harga satuan PO`, dengan kurs otoritatif PO (§5) | Bukan kurs hari ini. Nilai klaim adalah nilai komitmen |
| Total agregat | **Hanya IDR** | Menjumlahkan USD + IDR + CNY lintas supplier dalam satu angka tidak bermakna |
| Filter status PO | **Tidak ada** | Selisih pada PO RECEIVED justru alasan laporan ini ada. Status PO tampil sebagai kolom informasi |
| Batas | Daftar dipotong seperti pandangan operasional lain, **tetapi total dihitung sebelum pemotongan** | Daftar terpotong tetap melaporkan total yang benar. Lihat §11 no. 6 soal paginasi |

**Yang tidak berubah:** `missing_qty` tetap menutup baris PO (§4.1). Laporan ini
membuat penutupan itu terlihat, bukan membatalkannya.

---

## 13. Referensi

- Flow level-service, state machine, dan urutan guard: [`business-flow.md`](./business-flow.md)
- Aturan RBAC lintas modul: skill `rbac-permissions`
- Konvensi backend: [`../conventions/sop-design-rules.md`](../conventions/sop-design-rules.md)

## 14. Catatan P2 Purchase (inspeksi 2026-09-28)

Bagian ini mencatat kemampuan yang sudah diverifikasi pada working tree untuk
perubahan P2. Bagian historis di atas tetap memakai tanggal sumbernya dan tidak
dianggap sebagai bukti UAT baru.

| Area | Kontrak yang berlaku sekarang | Bukti kode/tes |
|---|---|---|
| Matriks permission | PO tetap memakai key terdaftar per kategori dan aksi. Halaman PO (list, draft, detail, approval) hanya butuh `purchase:po:<kategori>:read` — sama dengan batas BE. Lookup Supplier di dalam halaman menjaga diri dengan `supplier:read` / `supplier:fragrance:read`. Bundle `draft` (read + write + Supplier + Warehouse + RM) hanya menggerbang tombol Buat/Edit Draft, karena editor memakai endpoint master (`GET /supplier`, `/warehouse`, `/inventory/rm`) yang di-gate key master tersebut — posisi pembuat draft wajib memegang `supplier:read` / `supplier:fragrance:read`, `warehouse:read`, `inventory:rm:read` (seed `staff-purchasing` sudah memuatnya); posisi approver cukup `read` + `approve`. `is_system` tetap bypass di backend. | `packages/shared/src/rbac/purchase-capabilities.ts`; tests shared/rbac, `po-capability-guard.test.ts`, `rbac.test.tsx`, PO route/service |
| Supplier | Supplier General LOCAL/IMPORT memakai permission master Supplier yang sama; `source` hanya menjadi filter. Supplier Fragrance ditentukan oleh `is_fragrance`, tanpa membatasi source. | API `supplier.service.ts`; FE `use.po-supplier-options.ts`; supplier schema/service tests |
| Endpoint lama | Consumer PO tidak lagi memakai `/supplier-options`; route dipertahankan sebagai 404 tombstone terautentikasi selama kompatibilitas. | `apps/api/.../purchase/po/po.route.ts`; route and service tests |
| Amend | ETA dan termin dibandingkan terhadap snapshot terkunci. Perubahan ETA menyimpan before/after aktual; perubahan termin mempertahankan slug; ETA/termin tanpa perubahan menghasilkan 422 sebelum mutasi, event, atau activity. | API PO service tests; shared PO schema tests; FE amend payload/timeline tests |
| Permissions UI | Catalog dinavigasikan per scope/module/family/action. Semua 98 key registry diklasifikasikan tepat satu kali; pencarian dan bulk scope mempertahankan pilihan dirty. | `apps/web/src/features/rbac/permission/permission-scopes.ts`; `PermissionsDialog`; RBAC tests |

Automated verification pada 2026-09-28 lulus untuk shared, web, root checks, dan
API gate. Full API integration suite belum dapat dijalankan karena PostgreSQL
dan Redis lokal menolak koneksi. Browser UAT tidak dijalankan; lihat
[`purchase-p2-permissions-ui-verification.md`](../../testing/purchase-p2-permissions-ui-verification.md).

## 15. Koreksi PO berjangkar dan lock kurs saat approve (2026-10-12)

Spec: `docs/superpowers/specs/2026-10-12-po-correction-rate-lock-design.md`.

**Koreksi = usulan terpisah.** Approver (`purchase:po:<cat>:approve`, bukan
pembuat/pengaju) mengirim alasan umum wajib plus usulan per baris opsional
(maks 100) lewat `POST /purchase/po/:slug/request-correction`:

| Jangkar | Field yang bisa diusulkan |
|---|---|
| Baris item (`rm_slug`) | `ordered_qty`, `unit_price` |
| Termin (`sort_order`, 0-based) | `percent_of_total`, `due_date` (`YYYY-MM-DD`) |
| Biaya (`sort_order`) | `fixed_amount` (FIXED) atau `percent_value` (PERCENT) |

Nilai lama (`previous_value`) selalu diambil server dari PO yang dikunci; klien
tidak bisa mengirimnya. Header PO tidak dikoreksi per field — cukup lewat alasan
umum. Approver tidak pernah mengubah PO; pembuat memutuskan di editor
(tombol *Terapkan* hanya mengisi form).

**Outcome dibekukan saat resubmit.** `POST /:slug/submit` menghitung per koreksi:
`APPLIED` (nilai = usulan), `CHANGED` (berbeda dari lama dan usulan, termasuk
tipe biaya berganti), `UNCHANGED` (masih nilai lama), `REMOVED` (jangkar hilang).
Resubmit tidak pernah diblok. Koreksi format lama tetap terbaca dengan
`outcome = null`. List draft menandai PO yang approval terakhirnya
`CORRECTION_REQUESTED` (`correction_requested`).

**Lock kurs dan harga saat approve.** *Diganti oleh §18 (2026-10-23): approve mengunci kurs draft, bukan snapshot master.* `GET /:slug/approval-preview`
(permission approve) mengembalikan snapshot kurs yang akan dikunci, flag
`stale` (> 26 jam, hanya peringatan), dan total final. `POST /:slug/approve`
wajib membawa `expected_exchange_rate_history_id` (null untuk IDR); jika snapshot
berubah → 409 `PURCHASE_EXCHANGE_RATE_CHANGED`. Approve menyimpan kurs,
tanggal, dan FK snapshot, membekukan `unit_price` dan `ordered_qty`, lalu
menghitung ulang snapshot baris, biaya, termin, serta subtotal/total (mata uang
PO + IDR). Setelah ORDERED, perubahan harga master supplier atau kurs baru tidak
memengaruhi PO tersebut.

**Rollout.** Migrasi `20261012170000_po_correction_rate_lock` aditif (kolom
snapshot baris nullable + backfill) sehingga aman dijalankan selagi API lama
hidup; API dan web baru dirilis bersamaan setelahnya.

## 16. Jenis biaya dan scope perhitungan (2026-10-14)

Sumber: [spec](../../superpowers/specs/2026-10-14-po-charge-category-design.md);
alur rinci di [business-flow §4.3a](./business-flow.md).

**Kemampuan baru.**

- Master **Jenis Biaya PO** (`/master/charge-category`) diatur Purchase Admin dan
  Accounting: nama, perlakuan akuntansi (landed cost, PPN masukan, pajak dibayar di
  muka, beban periode), penagih (supplier / pihak ketiga), default tipe dan persen,
  status aktif. Maksimal 200 jenis aktif; jenis yang sudah dipakai PO hanya bisa
  dinonaktifkan; jenis sistem "Biaya lain (legacy)" menampung charge lama.
- Setiap charge PO memilih jenis biaya; perlakuan dan penagihnya disalin ke charge
  (snapshot).
- PO menampilkan scope angka: nilai barang, **tagihan supplier** (basis termin),
  biaya pihak ketiga, **total kas keluar**, dan rincian akuntansi (landed cost, PPN
  masukan, pajak dibayar di muka, beban periode). Print memisahkan tagihan supplier
  dari biaya pihak ketiga.
- Termin dan `percent_of_total` dihitung terhadap tagihan supplier.

**Non-goals (fitur lanjutan).**

- Mata uang per charge (mis. bea masuk IDR pada PO CNY) beserta konversi ke IDR
  per charge — fitur berikutnya dengan spec terpisah.
- Alokasi landed cost per RM / per item.
- Pencatatan dan pembayaran tagihan pihak ketiga (forwarder, bea cukai).
- Penyelesaian finansial selisih termin setelah batalkan sisa (refund / nota kredit).

## 17. Penerimaan melalui QC Incoming (2026-10-19)

Status: perilaku ini sudah diimplementasikan di branch `feature/qc-incoming-po` dan belum di-deploy. Kontrak API: [QC Incoming](../../../apps/api/docs/application/qc/incoming/README.md).

### 17.1 Receipt baru

- Setiap receipt baru untuk PO semua kategori dibuat oleh **QC Incoming receive** (`POST /qc/incoming/:slug/receive`), bukan oleh route receipt Purchase.
- Route `POST /purchase/po/:slug/receipts` hanya mengembalikan receipt lama untuk retry identik (key dan payload sama). Request lain ditolak 400 `QC_RECEIPT_REQUIRED`.
- Receipt dari QC memakai gudang QC (`stock_role = QC_INCOMING`) sebagai `warehouse`. Gudang tujuan PO tetap gudang RM.
- Satu baris receive menjadi satu lot QC dan satu receipt item. Stok masuk ke kondisi HOLD di gudang QC, bukan ke stok RM operasional.
- Batas over-receipt tetap 10% dari sisa dengan alasan wajib (BR-19). Sisa dihitung sesudah dikurangi alokasi Incoming lain yang belum diterima.
- Pencatatan kedatangan (`POST /qc/incoming`) mengalokasikan sisa PO per item. Alokasi dilepas saat receive atau batal.
- Permission: `qc:incoming:*` dan key kategori PO. Key QC tidak pernah memberi akses kategori PO.

### 17.2 Koreksi hitung dan coverage supplier

- QC menghitung setiap lot. Selisih terhadap jumlah diterima ditulis sebagai `PurchaseReceiptQuantityCorrection` yang immutable. Qty receipt asal tidak berubah.
- Formula coverage per item: `supplier_received = net receipt + net koreksi hitung`, lalu `open = max(effective − supplier_received − legacy missing, 0)`.
- Koreksi hitung negatif adalah kekurangan supplier. Kekurangan ini tetap terbuka di PO dan muncul di laporan selisih (§12.2).
- Status PO (§4.1) dihitung dari coverage ini setelah receive, koreksi hitung, dan koreksi penerimaan.
- Koreksi hitung bisa dibalik satu kali melalui koreksi `COUNT` Incoming. Pembalikan yang menaikkan coverage memakai batas over-receipt yang sama.

### 17.3 Legacy missing

- `missing_qty` lama tetap berarti selisih yang sudah diakui (settled) dan tetap menutup baris PO.
- QC tidak pernah menulis `missing_qty`. Kekurangan baru selalu memakai koreksi hitung.
- Receipt item legacy tetap bisa direversal dengan route lama. Receipt item milik lot QC ditolak 400 `QC_RECEIPT_REQUIRED`; koreksinya memakai koreksi `RECEIVE` Incoming.

### 17.4 Batas reject supplier

- Keputusan kualitas memindahkan HOLD ke GOOD dan REJECT di gudang QC.
- REJECT tidak membuat klaim supplier, penggantian, retur, atau perubahan coverage. Fitur klaim atau retur ke supplier berada di luar scope.
- Goods Issue (sampling, customs, pinjaman) dan penyerahan GOOD ke gudang RM juga tidak mengubah coverage supplier.

### 17.5 Laporan dan field baru

- Laporan selisih menghitung `missing_qty = max(ordered − cancelled − supplier_received, 0)` untuk baris yang sudah punya receipt.
- Response PO memuat ringkasan `qc` (kedatangan aktif, diterima QC, koreksi hitung, dalam QC, supplier received, legacy missing, sisa supplier). Detail lihat [PO README](../../../apps/api/docs/application/purchase/po/README.md#qc-incoming-cutover-2026-10-19).

## 18. Kurs kesepakatan (2026-10-23)

Plan: `docs/plans/2026-10-23-po-negotiated-rate.md`. Menggantikan aturan kurs approve di §5 dan §15.

Kurs PO non-IDR disepakati dengan supplier, tidak semata kurs master BI.

| Aturan | Detail |
|---|---|
| Draft (create/edit) | Input "Kurs kesepakatan" default dari kurs master dan bisa diubah. Kurs draft yang sudah tersimpan tidak ditimpa master. Tombol "Pakai kurs master" mengembalikan default. Draft tetap bisa disimpan saat kurs master tidak tersedia, asal kurs diisi |
| Add To PO | Satu input kurs per mata uang asing untuk draft baru (default: kurs terkunci Work Order, lalu kurs master; tanggal kurs mengikuti sumbernya). Bila Add To PO **menggabungkan** ke draft supplier yang ada, kurs draft itu tetap dipakai (D4); setiap baris supplier menampilkan draft tujuan (`merge_draft`) dan kursnya. Request wajib `idempotency_key` (satu per buka dialog): replay payload sama mengembalikan draft pertama tanpa menambah qty; payload lain dengan key sama → 409 `IDEMPOTENCY_CONFLICT` |
| Approve | Mengunci kurs draft. Snapshot master terbaru disimpan di `exchange_rate_history_id` hanya sebagai pembanding (null bila tidak ada). Kurs master yang hilang tidak memblok approve. Dialog approve menampilkan kurs kesepakatan, kurs master, dan selisih IDR |
| Amend ORDERED | `exchange_rate` bisa diubah tanpa ganti mata uang. Semua snapshot IDR baris, biaya, dan termin dihitung ulang (termin tersimpan dibagi ulang pada kurs baru walau tidak dikirim); termin wajib dikirim bila tagihan supplier IDR berubah. Ditolak selama ada termin PAID (`AMEND_RATE_PAID_TERM_EXISTS`). Ganti mata uang boleh membawa kurs kesepakatan; tanpa itu tetap memakai kurs master (dengan snapshot id) |
| IDR | Kurs selalu `1` |
| Kontrol | Tidak ada field alasan untuk kurs (keputusan pengguna). Kontrol tetap: pembuat/pengaju tidak boleh approve PO sendiri, amend wajib alasan, dan audit timeline `AMENDED` mencatat kurs sebelum/sesudah |
