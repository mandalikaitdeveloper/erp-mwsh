# Business Flow — Module Purchase (level service)

> Pendamping [`PRD.md`](./PRD.md). Dokumen ini menjelaskan **urutan langkah, guard, dan efek data** setiap operasi bisnis — bukan arsitektur folder, schema/DTO, kode service, route, atau controller.
>
> Cara membaca: setiap flow ditulis sebagai urutan guard (**ditolak jika …**) lalu efek (**yang berubah**). Urutan guard itu sendiri adalah kontrak: pesan error yang pertama kali dilihat user bergantung pada urutan ini.
>
> Sumber: dicocokkan dengan basecode pada **2026-09-22** (branch `main`). **[Pasti]** untuk perilaku yang masih tersedia di basecode ini, kecuali diberi label lain.


> Approval PO berbasis hierarki Posisi (#110, 2026-10-26): lihat [`docs/modules/purchase/`](../../modules/purchase/README.md).

---

## 1. Peta Perjalanan Bisnis

```mermaid
flowchart TD
    WO[Work Order APPROVED] --> CAND[Candidates per bucket]
    CAND -->|tambah ke draft| DRAFT
    MANUAL[Input manual] --> DRAFT[PO DRAFT]
    DRAFT -->|replace / ubah biaya-termin| DRAFT
    DRAFT -->|hapus| GONE([hilang])
    DRAFT -->|submit| PENDING[PO PENDING_APPROVAL tanpa nomor]
    PENDING -->|approve| ORDERED[PO ORDERED + nomor PO]
    PENDING -->|minta koreksi| DRAFT
    ORDERED -->|receipt sebagian| PARTIAL[PARTIALLY_RECEIVED]
    ORDERED -->|receipt penuh| RECEIVED
    PARTIAL -->|receipt lanjutan| RECEIVED
    PARTIAL -->|batalkan sisa| RECEIVED
    ORDERED -->|batalkan seluruh sisa| CANCELLED
    RECEIVED -->|reversal| PARTIAL
    ORDERED -->|amend| ORDERED
    PARTIAL -->|amend| PARTIAL
```

Jalur pembayaran berjalan **paralel** terhadap jalur barang: termin pada PO non-DRAFT bisa dilunasi tanpa menunggu barang datang, dan pembayaran tidak mengubah status barang PO.

---

## 2. State Machine PO

```mermaid
stateDiagram-v2
    [*] --> DRAFT: create draft
    DRAFT --> DRAFT: replace / ubah biaya & termin
    DRAFT --> [*]: hapus draft
    DRAFT --> PENDING_APPROVAL: submit untuk approval
    PENDING_APPROVAL --> DRAFT: minta koreksi
    PENDING_APPROVAL --> ORDERED: approve (terbit nomor PO)
    ORDERED --> PARTIALLY_RECEIVED: hitung ulang setelah receipt
    ORDERED --> RECEIVED: hitung ulang setelah receipt
    ORDERED --> CANCELLED: batalkan seluruh sisa (belum ada penerimaan)
    PARTIALLY_RECEIVED --> RECEIVED: hitung ulang
    PARTIALLY_RECEIVED --> PARTIALLY_RECEIVED: receipt / reversal
    RECEIVED --> PARTIALLY_RECEIVED: reversal
    ORDERED --> ORDERED: amend / bayar termin
    PARTIALLY_RECEIVED --> PARTIALLY_RECEIVED: amend / bayar termin
    CANCELLED --> [*]
```

**Yang membedakan DRAFT dari sisanya:** DRAFT belum punya nomor PO, belum jadi komitmen, boleh diganti seluruhnya, dan boleh dihapus. Setelah ORDERED, tidak ada penghapusan — hanya pembatalan sisa yang meninggalkan jejak.

**Status setelah DRAFT tidak pernah ditulis langsung.** Setiap operasi (receipt, reversal, cancel) menghitung ulang status dari seluruh item memakai formula di [PRD §4.1](./PRD.md#41-status-po), lalu menuliskan hasilnya. Ini alasan RECEIVED bisa kembali ke PARTIALLY_RECEIVED.

---

## 3. Flow: Candidates → Draft

Tiga bucket terpisah dengan aturan identik, hanya beda filter supplier: **FRAGRANCE**, **LOCAL**, **IMPORT**.

### 3.1 Melihat kandidat

**Ditolak jika:** user tidak punya permission `read` untuk kategori tsb.

**Sebuah RM muncul sebagai kandidat bila semua terpenuhi:**

1. ada Work Order berstatus **DRAFT atau APPROVED** untuk bulan & tahun yang diminta (DRAFT di-approve di Candidates; Add to PO hanya untuk APPROVED);
2. Work Order itu **masih punya sisa qty**: qty WO − Σ (alokasi − batal) dari semua PO kecuali CANCELLED (RECEIVED ikut dihitung) > 0. Cap server saat simpan PO memakai jumlah yang sama. PO bulan lain dan PO `MANUAL` tidak menyembunyikan kandidat. Dialog Add to PO membatasi qty ke sisa itu dan menjelaskan 409 `WORK_ORDER_ALLOCATION_OVERFLOW` (audit 2026-10-22 #5, #6);
3. RM punya **tepat satu** supplier preferred yang aktif dan masuk bucket tsb.

Batas hasil: **500 kandidat**. Syarat "tepat satu preferred supplier" berarti RM dengan dua preferred supplier di bucket yang sama **hilang diam-diam** dari daftar — **[Kemungkinan Besar]** ini perlu jadi peringatan eksplisit di desain baru, bukan penyaringan senyap.

### 3.2 Membandingkan supplier untuk satu RM

Menampilkan seluruh supplier yang menjual RM tsb: harga satuan, minimum buy, lead time, penanda preferred, mata uang. Urut harga naik, maksimal 500 baris.

### 3.3 Menambahkan kandidat ke draft

```mermaid
sequenceDiagram
    participant U as User
    participant S as Service
    participant L as Advisory lock (per supplier)
    participant DB as Database

    U->>S: tambah RM ke draft (bucket, rm, supplier, qty)
    S->>S: cek permission write bucket
    S->>L: kunci per-supplier (timeout 30s)
    S->>S: pastikan RM punya tepat 1 preferred supplier di bucket ini
    S->>DB: cari DRAFT terbaru untuk supplier tsb
    alt draft ada
        alt RM sudah ada di draft
            S->>DB: tambahkan qty ke item yang ada
        else
            S->>DB: tambahkan item baru
        end
    else draft tidak ada
        S->>DB: buat draft baru (lewat flow create draft penuh)
    end
    S->>L: lepas kunci (akhir transaksi)
    S-->>U: detail PO draft
```

**Ditolak jika:** RM tidak punya tepat satu preferred supplier aktif di kategori tsb → akses kandidat ditolak (403). Selebihnya mengikuti seluruh guard *create draft* di §4.1. Karena penambahan kandidat saat ini membentuk kuantitas manual, pengecualian BR-1 untuk source `MANUAL` berlaku; PO berbasis Work Order tetap menjalankan guard PO aktif dan batas alokasi. Daftar kandidat dan perbandingan supplier adalah GET dengan `read` kategori; hanya penambahan kandidat ke draft yang memakai `write` kategori.

**Kenapa dikunci per supplier:** tanpa itu, dua operator yang menambah kandidat berbeda untuk supplier yang sama secara bersamaan akan menghasilkan **dua draft terpisah** untuk supplier yang sama.

---

## 4. Flow: Siklus Draft

### 4.1 Membuat draft

```mermaid
flowchart TD
    A[Terima payload draft] --> B{po_date >= bulan berjalan?}
    B -->|tidak| X1[Tolak: tanggal PO sebelum bulan berjalan]
    B -->|ya| C[Kunci supplier, lalu RM, lalu supplier-material]
    C --> D{supplier aktif?}
    D -->|tidak| X2[404 supplier tidak ditemukan]
    D -->|ya| E{permission write kategori supplier?}
    E -->|tidak| X3[403]
    E -->|ya| F[Resolusi exchange rate server-authoritative]
    F --> G{total dalam batas?}
    G -->|tidak| X4[Tolak: total melebihi batas]
    G -->|ya| H[Validasi tiap item dan turunkan source]
    H --> J{Source MANUAL?}
    J -->|tidak| J2{RM sudah ada di PO aktif bulan ini?}
    J2 -->|ya| X5[Tolak: RM sudah masuk PO aktif ...]
    J2 -->|tidak| K{alokasi melebihi qty Work Order?}
    J -->|ya| K
    K -->|ya| X6[409 WORK_ORDER_ALLOCATION_OVERFLOW]
    K -->|tidak| L[Hitung subtotal, charge, total, termin, source]
    L --> I[Sinkron harga master bila diminta]
    I --> M[Simpan PO + item + alokasi + charge + termin]
```

**Validasi per item, berurutan:**

1. Work Order tidak boleh duplikat dalam satu item;
2. RM harus ada dan aktif;
3. `ordered_qty` harus sama persis dengan `manual_qty + Σ allocated_qty`;
4. `sync_master_price` hanya boleh bila supplier-material terdaftar;
5. harga satuan berbeda dari harga master **atau** supplier-material belum terdaftar → `override_reason` wajib;
6. setiap Work Order yang dialokasikan harus ada dan RM-nya harus cocok dengan item.

**Yang berubah:** PO baru berstatus DRAFT, versi 1, tanpa nomor PO; item + alokasi; charge + termin; opsional harga master supplier ikut diperbarui.

**Catatan urutan kunci:** supplier dikunci lebih dulu, baru RM (terurut). Urutan ini wajib dipertahankan di semua flow agar tidak deadlock.

**Mata uang draft (2026-10-13):** draft boleh memakai mata uang berbeda dari supplier (default = mata uang supplier, termasuk saat replace tanpa `currency`). Pilihan ini tidak pernah ditulis ke master. Bila berbeda, harga master tidak menjadi pembanding (setiap baris wajib `override_reason`) dan `sync_master_price` ditolak. Alur Candidates "tambah ke draft" hanya menggabungkan ke draft bermata uang supplier; draft bermata uang lain tidak disentuh.

### 4.2 Mengganti draft (replace penuh)

Semantiknya **replace**, bukan patch: seluruh item dan alokasi lama dihapus, lalu dibuat ulang dari payload.

**Ditolak jika:** status bukan DRAFT; versi tidak cocok (409); atau salah satu guard §4.1 gagal. Untuk source `FORECAST_WORK_ORDER`/`MIXED`, pemeriksaan BR-1 **mengecualikan PO ini sendiri**, sehingga RM yang memang sudah ada di draft ini tidak dianggap bentrok; source `MANUAL` tidak menjalankan guard lintas-PO tersebut.

**Yang berubah:** versi naik; item, alokasi, charge, termin, total, dan source dihitung ulang seluruhnya.

### 4.3 Mengubah biaya & termin draft

Operasi terpisah dari replace, khusus untuk sisi finansial. Charge dan termin **selalu diganti berpasangan** karena charge yang ditagih supplier mengubah tagihan supplier, yang menjadi basis nominal termin. Item dan alokasi tidak disentuh.

**Ditolak jika:** status bukan DRAFT; versi tidak cocok; permission `write` tidak dimiliki.

**Yang berubah:** charge dan termin diganti seluruhnya; subtotal, tagihan supplier, & total dihitung ulang; versi naik.

**Perilaku bila salah satu bagian tidak dikirim:** bagian yang tidak dikirim dihitung ulang dari nilai yang tersimpan (persen termin lama dipakai ulang terhadap tagihan supplier yang baru). Jadi mengubah charge yang ditagih supplier **tetap menggeser nominal semua termin**; charge pihak ketiga tidak.

### 4.3a Jenis biaya dan scope perhitungan (2026-10-14)

> [Spec](../../superpowers/specs/2026-10-14-po-charge-category-design.md). Berlaku untuk create/replace draft, ubah biaya-termin, dan amend.

- Setiap charge wajib memilih **jenis biaya** (`category_slug`) dari master "Jenis Biaya PO" yang diatur Purchase Admin dan Accounting. Server menyalin `treatment` (perlakuan akuntansi) dan `billed_by` (penagih) jenis itu ke baris charge sebagai snapshot. Jenis yang sudah dipakai PO tetap memakai snapshot PO itu walau biayanya dikirim ulang; klasifikasi baru di master hanya berlaku untuk PO yang baru memakai jenis itu.
- Jenis harus **aktif**, kecuali sudah dipakai oleh PO yang sama (amend tidak gagal karena Accounting menonaktifkan sebuah jenis). Jenis tidak dikenal atau nonaktif → 422 pada `charges.<i>.category_slug`.
- Charge lama sebelum fitur ini dipindah ke jenis sistem "Biaya lain (legacy)" (landed cost, ditagih supplier), sehingga angka PO lama tidak bergeser.

| Scope | Rumus (mata uang PO; IDR = jumlah bagian IDR) | Disimpan |
|-------|-----------------------------------------------|----------|
| Nilai barang | Σ qty × harga | ya (`subtotal_amount`) |
| Tagihan supplier | barang + Σ charge `billed_by = SUPPLIER` | ya (`supplier_payable_amount`) |
| Pihak ketiga | Σ charge `billed_by = THIRD_PARTY` | hitung saat baca |
| Total kas keluar | barang + Σ semua charge | ya (`total_amount`) |
| Landed cost | barang + Σ charge `treatment = LANDED_COST` | hitung saat baca |
| PPN masukan | Σ charge `INPUT_VAT` | hitung saat baca |
| Pajak dibayar di muka | Σ charge `PREPAID_TAX` | hitung saat baca |
| Beban periode | Σ charge `PERIOD_EXPENSE` | hitung saat baca |

Invarian: tagihan supplier + pihak ketiga = total kas keluar. Batas nominal dokumen tetap diuji pada total kas keluar.

**Termin dibayar ke supplier**, jadi basis nominal termin dan `percent_of_total` adalah **tagihan supplier**, bukan total kas keluar (draft, approval, amend). Status bayar tetap dihitung dari termin.

**Batalkan sisa** menghitung ulang subtotal, charge PERCENT, dan semua scope atas qty efektif, lalu menulis ulang baris charge (FIXED tetap). Termin dan status bayar tidak disentuh; selisih Σ termin vs tagihan supplier adalah keadaan tersimpan yang ditandai di detail PO. Sebelum perubahan ini, cancel menghitung total tanpa charge; sekarang charge ikut dihitung.

### 4.4 Menghapus draft

**Ditolak jika:** status bukan DRAFT; versi tidak cocok; permission `delete` tidak dimiliki.

**Yang berubah:** alokasi, item, dan PO dihapus permanen (bukan soft delete). Tidak ada jejak timeline — draft yang dihapus tidak meninggalkan riwayat. **[Kemungkinan Besar]** dapat diterima karena draft bukan komitmen; konfirmasi ulang di desain baru bila audit menuntut jejak.

---

## 5. Flow: Submit Dan Approval (DRAFT → PENDING_APPROVAL → ORDERED)

```mermaid
sequenceDiagram
    participant U as User
    participant S as Service
    participant DB as Database

    U->>S: submit (slug, expected_version)
    S->>DB: kunci PO + supplier
    S->>S: cek permission order
    S->>S: status harus DRAFT
    S->>S: versi harus cocok, jika tidak 409
    S->>S: po_date >= bulan berjalan
    S->>DB: kunci item PO
    S->>DB: pastikan supplier masih aktif
    S->>DB: kunci RM, pastikan semua aktif
    S->>DB: baca alokasi Work Order
    S->>S: hitung ulang source (MANUAL / FORECAST_WORK_ORDER / MIXED)
    S->>S: hitung ulang subtotal, charge, total; cek batas nominal
    S->>S: set status PENDING_APPROVAL, versi+1
    S->>DB: bekukan outcome koreksi OPEN (APPLIED/CHANGED/UNCHANGED/REMOVED)
    U->>S: approval-preview (slug)
    S->>DB: snapshot kurs master terbaru (pembanding; boleh tidak ada)
    S-->>U: kurs kesepakatan draft, snapshot master, total final mata uang PO + IDR
    U->>S: approve (slug, expected_version)
    S->>DB: kunci PO + supplier, lalu item, RM, dan Work Order terkait
    S->>S: ulangi validasi supplier/RM aktif dan setiap WO harus APPROVED
    S->>S: hitung alokasi PO ini + reservasi PO lain <= qty WO, jika tidak 409
    S->>DB: snapshot kurs master terbaru (pembanding)
    S->>S: hitung ulang snapshot baris, biaya, termin, subtotal, total dengan kurs draft (mata uang PO + IDR)
    S->>DB: ambil nomor urut periode setelah seluruh guard lolos
    S->>S: set status ORDERED, simpan FK snapshot master, total, source, approver, versi+1 (kurs draft tetap)
    S->>DB: tulis timeline ORDERED
```

**Komitmen dimulai saat submit.** PO `PENDING_APPROVAL` tetap menahan RM dan alokasi Work Order untuk kandidat maupun pemeriksaan PO lain. Daftar Draft memakai scope `draft` untuk menampilkan DRAFT dan PENDING_APPROVAL; daftar lifecycle default mengecualikan keduanya.

**Kenapa validasi diulang saat approval:** setelah submit, Work Order bisa berubah status, supplier/RM bisa dinonaktifkan, atau PO lain bisa memakan kuota alokasi WO. Approval adalah titik penerbitan nomor, jadi semua prasyarat diperiksa ulang secara atomik di bawah kunci. Jika guard gagal, PO tetap `PENDING_APPROVAL` dan nomor tidak dikonsumsi.

Validasi bulan tertutup hanya dijalankan saat submit, bukan approval, sehingga PO yang sudah menunggu approval tetap dapat disetujui setelah pergantian bulan. Perhitungan open-PO Forecast tidak berubah.

**Yang berubah saat submit:** status menjadi `PENDING_APPROVAL`; versi naik; nomor belum diterbitkan. **Yang berubah saat approval:** status ORDERED; `po_number` terbit; source dikunci; subtotal & total ditulis ulang; approver & waktu approval dicatat; versi naik; timeline `ORDERED` bertambah.

**Minta koreksi (PENDING_APPROVAL → DRAFT):** approver mengirim alasan umum dan usulan per baris yang menempel ke item (`rm_slug`), termin, atau biaya (`sort_order`). Server mengunci PO, meresolve jangkar terhadap baris saat itu, mengambil `previous_value` dari DB, menolak jangkar yang tidak ada / nilai yang sama / field yang tidak cocok tipe biaya (400), lalu mengembalikan PO ke DRAFT. Usulan tidak mengubah PO.

**Resubmit membekukan outcome koreksi** dengan aturan yang sama dengan status live di editor (`@erp/shared/purchase/approval/correction-outcome`). Resubmit tidak pernah diblok; approver melihat usulan yang tidak diikuti di pratinjau dan dialog.

**Lock kurs saat approval (2026-10-23):** kurs draft adalah kurs kesepakatan dengan supplier. Approval mengunci kurs draft itu, membekukan harga dan seluruh nominal, dan menyimpan snapshot master terbaru hanya sebagai pembanding. Setelah ORDERED, harga master supplier atau kurs baru tidak mengubah PO; kurs hanya berubah lewat amend.

**Penomoran:** nomor diambil dari penghitung per (tipe dokumen, periode `YYYYMM`) di bawah kunci baris, sehingga berurutan tanpa lubang dalam kondisi normal. Kuota habis di 9999 per bulan → `PURCHASE_DOCUMENT_SEQUENCE_EXHAUSTED`.

---

## 6. Flow: Amend

> Direvisi 2026-10-13 ([spec](../../superpowers/specs/2026-10-13-po-amend-price-currency-design.md)). Amend adalah **satu operasi atomik** yang dapat mengubah **tanggal kirim**, **harga satuan per item**, **mata uang**, **biaya**, dan **susunan termin (nominal)**. Qty, item, RM, supplier, dan gudang **tidak bisa diubah**; pengurangan qty tetap lewat Batalkan sisa (§7). Tidak ada approval ulang: kontrolnya alasan wajib, timeline, dan activity log.

**Urutan guard** (error pertama yang dilihat user mengikuti urutan ini):

1. Kunci PO + supplier → permission `order` → status ORDERED/PARTIALLY_RECEIVED → versi (409).
2. Kunci item PO. Bila mata uang berubah: tolak bila ada termin PAID (`AMEND_CURRENCY_PAID_TERM_EXISTS`), wajib harga baru untuk semua item (`AMEND_CURRENCY_REQUIRES_ALL_PRICES`) dan biaya dikirim (`AMEND_CURRENCY_REQUIRES_CHARGES`), lalu pakai kurs kesepakatan bila dikirim; tanpa itu ambil snapshot kurs master terbaru dan cocokkan dengan snapshot yang dipratinjau (409 `PURCHASE_EXCHANGE_RATE_CHANGED`). Bila hanya kurs yang berubah (mata uang sama): tolak bila ada termin PAID (`AMEND_RATE_PAID_TERM_EXISTS`).
3. Item yang dikirim harus milik PO. `sync_master_price` hanya bila mata uang PO = mata uang supplier dan supplier-material terdaftar (422 per baris).
4. Hitung ulang snapshot baris (`ordered_qty × harga`), subtotal dan total atas **qty efektif** (`ordered − cancelled`) **plus biaya**, dengan kurs terkunci (atau kurs baru bila kurs atau mata uang berubah). Total hanya dihitung ulang bila kurs, mata uang, harga, atau biaya berubah.
5. Termin (basis **tagihan supplier**, §4.3a): tagihan supplier berubah pada PO bertermin tanpa termin dikirim → `AMEND_PAYMENT_TERMS_REQUIRED` (perubahan charge pihak ketiga saja tidak mewajibkan termin). Termin PAID wajib hadir dengan nominal dan due date identik (`PAID_PAYMENT_TERM_LOCKED` / `PAID_PAYMENT_TERM_AMOUNT_LOCKED`). Tagihan supplier < Σ PAID → `AMEND_TOTAL_BELOW_PAID`. Termin UNPAID terakhir menyerap sisa (IDR juga); sisa ≤ 0 → `PAYMENT_TERMS_EXCEED_TOTAL`; tanpa termin UNPAID dan Σ PAID ≠ tagihan supplier (atau Σ nominal IDR PAID ≠ tagihan supplier IDR) → `PAYMENT_TERMS_TOTAL_MISMATCH`.
6. Tidak ada perubahan → 422 sebelum penulisan apa pun. `sync_master_price` pada harga yang tidak berubah tidak dihitung sebagai perubahan.

**Yang berubah:** harga dan snapshot item yang berubah; harga master bila `sync_master_price`; biaya; termin (slug lama dipertahankan, persen menjadi turunan nominal); mata uang, kurs, dan snapshot kurs bila berubah; subtotal/total; payment status; versi naik satu. Timeline `AMENDED` (ETA, mata uang/kurs, harga per item, biaya, total sebelum/sesudah) dan — bila termin berubah — `PAYMENT_TERMS_AMENDED`. Satu baris activity log berisi ringkasan bagian yang berubah.

**Yang tidak berubah:** qty, alokasi WO, status barang, receipt, stok RM. Laporan selisih membaca harga dan kurs saat ini, sehingga otomatis mencerminkan amend.

---

## 7. Flow: Batalkan Sisa (cancel)

Bukan "batalkan PO", melainkan **membatalkan qty outstanding per item**, dengan distribusi eksplisit ke alokasi Work Order.

```mermaid
flowchart TD
    A[Payload: alasan + daftar pembatalan per item] --> B{alasan terisi?}
    B -->|tidak| X1[Tolak]
    B -->|ya| C[Kunci PO + supplier, cek permission order]
    C --> D{status bukan DRAFT dan bukan CANCELLED?}
    D -->|gagal| X2[Tolak: tidak dapat dibatalkan pada status ini]
    D -->|ya| E{versi cocok?}
    E -->|tidak| X3[409]
    E -->|ya| F[Kunci item, baca cakupan penerimaan, baca alokasi]
    F --> G[Untuk tiap pembatalan: validasi]
    G --> G1{cancel_qty = alokasi + manual?}
    G1 -->|tidak| X4[Tolak: distribusi tidak sama]
    G1 -->|ya| G2{cancel_qty <= outstanding?}
    G2 -->|tidak| X5[Tolak: melebihi sisa outstanding]
    G2 -->|ya| G3{pembatalan alokasi <= qty alokasi?}
    G3 -->|tidak| X6[Tolak: melebihi nilai alokasi WO]
    G3 -->|ya| H[Terapkan seluruh pembatalan sekaligus]
    H --> I[Hitung ulang status dan total]
    I --> J[Simpan; jika CANCELLED catat pembatal dan waktunya]
    J --> K[Tulis timeline REMAINDER_CANCELLED]
```

Definisi outstanding: `max(ordered − cancelled − netReceived − netMissing, 0)`.

**Yang berubah:** `cancelled_qty` item dan alokasi bertambah; subtotal, charge PERCENT, tagihan supplier, dan total dihitung ulang **atas qty efektif** (`ordered − cancelled`) sehingga nilai PO turun (baris charge ditulis ulang; termin tidak disentuh, lihat §4.3a); status dihitung ulang; bila hasilnya CANCELLED, pembatal & waktunya dicatat; versi naik; timeline `REMAINDER_CANCELLED` (alasan wajib) bertambah.

**Efek lintas modul:** pembatalan alokasi mengembalikan kuota Work Order, sehingga RM tsb bisa dialokasikan lagi di PO lain.

---

## 8. Flow: Pembayaran Termin

Alur paling sederhana, sengaja satu termin per aksi.

**Ditolak jika:** permission `pay` tidak dimiliki; PO masih DRAFT; versi PO tidak cocok; termin tidak ditemukan; termin sudah PAID (`PAYMENT_TERM_ALREADY_PAID`).

**Yang berubah:** termin menjadi PAID dengan waktu dan pembayarnya; payment status PO dihitung ulang dari jumlah termin lunas; versi PO naik; timeline `PAYMENT_TERM_PAID` bertambah.

**Yang tidak berubah:** status PO. Barang dan uang adalah dua jalur terpisah — PO bisa PAID sementara barang belum datang, dan sebaliknya.

**Tidak ada pembatalan pembayaran (v1).** Termin yang salah ditandai lunas hanya bisa diperbaiki lewat amend, dan amend justru mengunci termin yang sudah lunas. **Ini jalan buntu operasional** — satu-satunya jalan keluar di v1 adalah tulis langsung ke DB.

### 8.0 Dokumen termin (invoice supplier & bukti bayar)

Dialog "Bayar" menandai termin lunas dan dapat melampirkan **satu** dokumen opsional; dokumen berikutnya ditambah lewat "Tambah dokumen". Bayar tidak memeriksa dokumen, dan unpay tidak mengubahnya.

**Unggah** (`POST …/payment-terms/:term_slug/documents`, multipart `file`, `document_type`, `title`)
1. Pra-cek tanpa lock: PO ada → permission `document` (per kategori) → status ORDERED/PARTIALLY_RECEIVED/RECEIVED → termin ada → dokumen aktif < 30.
2. Validasi file: tidak kosong, ≤ 50 MB, dan isi file (magic bytes) cocok dengan tipe yang dideklarasikan (PDF, JPEG, PNG, WebP).
3. S3 ditulis lebih dulu di luar lock PO; kunci objek berupa UUID dan ekstensi hasil deteksi.
4. Transaksi: kunci PO → ulangi cek permission, status, termin, dan batas → insert dokumen + timeline `PAYMENT_TERM_DOCUMENT_ADDED`. Versi PO **tidak** naik.
5. Jika transaksi gagal, objek S3 dihapus (best effort); kegagalan penghapusan dicatat sebagai objek yatim.

**Hapus** (`DELETE …/documents/:document_slug`, `reason` wajib): soft delete (`deleted_at`, `deleted_by`, `delete_reason`) di bawah lock PO; file S3 tetap; timeline `PAYMENT_TERM_DOCUMENT_REMOVED`. Dokumen yang sudah dihapus tidak bisa diunduh (404).

**Unduh** (`GET …/documents/:document_slug/download`, permission `read`): mengembalikan URL presign berumur `S3_PRESIGNED_TTL_SEC`. Respons detail PO hanya memuat metadata, tanpa URL.

**Interaksi dengan amend:** amend yang menghilangkan termin berdokumen ditolak (`PAYMENT_TERM_HAS_DOCUMENTS`); termin yang dipertahankan (slug sama) tetap memegang dokumennya.

### 8.1 Batalkan pelunasan termin — kontrak v2

Sudah diputuskan; kontrak lengkapnya di [`PRD.md` §12.1](./PRD.md). Bentuk flow-nya cermin dari pembayaran:

**Ditolak jika:** permission `pay` tidak dimiliki (gerbang yang sama dengan pembayaran, bukan key baru); status PO bukan ORDERED, PARTIALLY_RECEIVED, atau RECEIVED; versi PO tidak cocok; termin tidak ditemukan; termin **belum** PAID (`PAYMENT_TERM_NOT_PAID`); alasan kosong.

**Yang berubah:** termin kembali UNPAID dengan waktu dan pembayarnya dikosongkan; payment status PO dihitung ulang dengan formula §4.3 yang sama; versi PO naik; timeline `PAYMENT_TERM_UNPAID` bertambah beserta alasannya.

**Yang tidak berubah:** status PO — sama seperti pembayaran, jalur barang dan jalur uang tetap terpisah. Namun status adalah gerbang operasi: unpay hanya dapat dilakukan pada ORDERED, PARTIALLY_RECEIVED, atau RECEIVED; DRAFT, PENDING_APPROVAL, dan CANCELLED ditolak.

**Efek yang dituju:** begitu termin kembali UNPAID, penguncian amend (BR-15) tidak lagi berlaku untuknya. Jalan buntu di atas hilang tanpa melonggarkan BR-15 sedikit pun.

---

## 9. Flow: Penerimaan Barang (Receipt)

> Sejak 2026-10-19, receipt baru dibuat oleh QC Incoming receive. Route receipt Purchase menolak receipt baru dengan 400 `QC_RECEIPT_REQUIRED`. Flow di bawah adalah perilaku receipt legacy dan replay. Lihat [§17](#17-flow-penerimaan-melalui-qc-incoming-2026-10-19).

```mermaid
sequenceDiagram
    participant U as User
    participant S as Service
    participant DB as Database

    U->>S: posting receipt (idempotency_key, expected_version, tanggal, item[])
    S->>S: tanggal dalam jendela koreksi 0-6 bulan?
    S->>S: hitung hash kanonik payload
    S->>DB: kunci PO + supplier
    S->>S: cek permission receive
    S->>DB: cari receipt dengan idempotency_key sama
    alt ada, hash sama
        S-->>U: kembalikan receipt lama (tanpa efek, tanpa log baru)
    else ada, hash berbeda
        S-->>U: 409 IDEMPOTENCY_CONFLICT
    end
    S->>S: versi cocok? status ORDERED / PARTIALLY_RECEIVED?
    S->>DB: kunci gudang; harus aktif dan mendukung RAW_MATERIAL
    S->>DB: kunci item PO; validasi tiap baris penerimaan
    S->>DB: kunci RM (terurut), lalu baris stok periode >= periode receipt
    S->>DB: ambil nomor RCV-YYYYMM-NNNN
    S->>DB: simpan receipt + receipt item
    S->>DB: upsert stok periode receipt, propagasi delta ke periode berikutnya
    S->>DB: tulis stock movement tipe IN, tautkan ke receipt item
    S->>S: hitung ulang status PO dari seluruh item
    S->>DB: simpan status + versi+1
    S-->>U: detail receipt
```

**Validasi per baris penerimaan, berurutan:**

1. item PO harus ada, supplier & RM masih aktif;
2. sisa item (`ordered − cancelled − netReceived − netMissing`) harus > 0;
3. `qty + missing_qty` harus > 0;
4. bila `qty` melebihi sisa: **alasan over-receipt wajib**, dan kelebihannya maksimal **10%** dari sisa;
5. bila `missing_qty` > 0: `qty + missing` tidak boleh melebihi sisa.

**Efek stok:** qty diterima ditambahkan ke saldo RM pada periode receipt di gudang tujuan, lalu **delta yang sama dipropagasikan ke seluruh baris periode setelahnya** agar saldo periode berjalan tetap konsisten dengan penerimaan yang dicatat mundur. `missing_qty` **tidak** menambah stok — ia hanya menutup sisa item PO.

**Jendela koreksi:** penerimaan boleh dicatat untuk periode berjalan sampai 6 bulan ke belakang, tidak pernah ke bulan depan.

Satu request receipt memilih satu `warehouse_slug`. Karena itu satu receipt dapat memuat banyak item untuk gudang yang sama, tetapi penerimaan ke beberapa gudang harus diposting sebagai receipt terpisah.

---

## 10. Flow: Reversal Penerimaan

> Sejak 2026-10-19, receipt item milik lot QC ditolak 400 `QC_RECEIPT_REQUIRED`. Koreksinya memakai koreksi `RECEIVE` Incoming. Lihat [§17](#17-flow-penerimaan-melalui-qc-incoming-2026-10-19).

Membatalkan **satu receipt item**, bukan satu receipt utuh.

**Ditolak jika:**

1. permission `reverse` tidak dimiliki, atau versi PO tidak cocok;
2. receipt item tidak ditemukan;
3. receipt item bertipe REVERSAL (`Reversal tidak dapat dibalik kembali`);
4. qty fisiknya 0 — baris murni missing tidak bisa direversal;
5. sudah pernah direversal (`PURCHASE_RECEIPT_ALREADY_REVERSED`);
6. PO/gudang/RM target berubah selama transaksi (`PURCHASE_RECEIPT_REVERSAL_TARGET_CHANGED`);
7. reversal membuat saldo **periode berjalan** menjadi negatif;
8. reversal membuat saldo **salah satu periode berikutnya** menjadi negatif.

**Yang berubah:** dokumen receipt baru bertipe REVERSAL dengan nomornya sendiri, menyimpan tanggal dan periode receipt asal; saldo stok berkurang **di periode berjalan** (bukan periode asal) lalu dipropagasi ke periode setelahnya; stock movement bertipe `CORRECTION` yang menunjuk movement asal; status PO dihitung ulang (bisa turun dari RECEIVED ke PARTIALLY_RECEIVED); versi PO naik. Reversal memakai gudang dan RM dari receipt asal; validasi gudang aktif/bertipe `RAW_MATERIAL` dilakukan pada posting receipt, bukan diulang dari payload reversal.

**Kenapa reversal selalu di periode berjalan:** memposting balik di periode asal akan mengubah angka periode yang sudah dilaporkan/ditutup. Menempatkan koreksi di periode berjalan menjaga laporan historis tetap utuh dan membuat koreksi terlihat sebagai peristiwa bulan ini.

**Reversal juga idempotent** dengan mekanisme key + hash yang sama seperti receipt.

---

## 11. Flow: Pandangan Operasional (read)

### 11.1 Daftar PO

Filter: status, payment status, supplier, bulan/tahun `po_date`, pencarian nomor PO. **Hasil otomatis disaring ke kategori yang boleh dibaca user** — user tanpa permission apa pun mendapat daftar kosong, bukan 403.

Daftar PO generik ini adalah jalur baca untuk pandangan kategori/status, termasuk PO yang masih terbuka. Endpoint lama `/open-lines` dan `/open/by-rm/:rm_slug` sudah dipensiunkan dari backend dan dipertahankan sebagai **tombstone 404 selama satu release kompatibilitas**; keduanya bukan API operasional baru maupun target akhir.

### 11.2 Detail PO

Menyatukan: header PO, item beserta alokasi Work Order-nya, charge, termin dengan status bayar, seluruh receipt beserta itemnya, dan timeline audit. Slug yang tidak ada → **404**; PO yang ada tapi di luar kategori user → **403**. Jalur tulis (submit/approve/amend/cancel/bayar) melewatkan cek `read` ini karena sudah memvalidasi permission yang lebih kuat pada supplier yang sama.

Timeline menampilkan lima jenis peristiwa: `ORDERED`, `AMENDED`, `PAYMENT_TERMS_AMENDED`, `PAYMENT_TERM_PAID`, `REMAINDER_CANCELLED`. Tiga di antaranya (AMENDED, PAYMENT_TERMS_AMENDED, REMAINDER_CANCELLED) **wajib memiliki alasan** — baris timeline tanpa alasan dianggap data rusak dan ditolak saat dibaca. v2 menambah `PAYMENT_TERM_UNPAID`, yang juga wajib beralasan (§8.1).

### 11.3 Open lines per kategori

Konsep pandangan baris terbuka tetap dipenuhi melalui daftar PO generik dengan filter kategori/status. Endpoint backend khusus `/open-lines` sudah retired dan selalu mengembalikan 404 sebagai tombstone kompatibilitas; kontrak Open di `@erp/shared` dan consumer frontend lama masih dipertahankan sementara sampai frontend menghapus consumer tersebut secara atomik. Ini fase kompatibilitas backend-only, bukan target akhir atau API baru.

### 11.4 Open PO per RM

Endpoint backend khusus `/open/by-rm/:rm_slug` sudah retired dan selalu mengembalikan 404 sebagai tombstone kompatibilitas. Shared Open-by-RM contract dan consumer frontend lama masih dipertahankan sementara dalam fase kompatibilitas backend-only sampai consumer frontend dihapus secara atomik; shim candidate/supplier lama juga tetap sementara karena consumer frontend masih aktif. Ini bukan target akhir atau API baru. Pandangan operasional akhirnya memakai jalur PO generik yang tersedia, bukan endpoint Open-by-RM.

### 11.5 Laporan selisih pengiriman — kontrak v2

> Sejak 2026-10-19, `missing_qty` laporan = `max(ordered − cancelled − supplier_received, 0)` untuk baris yang punya receipt; koreksi hitung QC negatif ikut muncul. Lihat [§17](#17-flow-penerimaan-melalui-qc-incoming-2026-10-19).

Belum ada di v1. Kontrak lengkapnya di [`PRD.md` §12.2](./PRD.md); pandangan **read-only**, tanpa workflow klaim.

Satu baris = satu **PO item** yang net missing-nya > 0 (`Σ missing RECEIPT − Σ missing REVERSAL`) dalam jendela **tanggal receipt** yang dipilih. Baris yang hasilnya ≤ 0 tidak muncul — reversal yang meralat salah input menghapus baris itu, bukan meninggalkan klaim hantu. Butuh permission `read` kategori secara eksplisit, seperti open lines.

Identitas RM diambil dari **snapshot di PO item**, bukan master RM: klaim menyatakan apa yang dipesan, dan RM yang sudah di-soft-delete tetap muncul. Nilai selisih memakai harga satuan PO dan kurs otoritatif PO; total agregat hanya dalam **IDR**. Tidak ada filter status PO — selisih pada PO RECEIVED justru alasan laporan ini ada. Sama seperti §11.4, detail dipotong sementara agregat dihitung sebelum pemotongan.

---

## 12. Urutan Kunci & Kegagalan Bersamaan

Semua mutasi memakai urutan kunci yang sama. Menyimpang dari urutan ini menyebabkan deadlock:

```
1. PO + supplier (bersama, dalam satu pernyataan)
2. item PO
3. Raw Material — diurutkan konsisten
4. baris stok RM — periode >= periode target
5. Work Order (submit dan approval; approval mengulang validasi)
6. penghitung nomor dokumen (paling akhir, sesaat sebelum menulis)
```

Penghitung nomor dokumen dikunci **sedekat mungkin dengan penulisan** agar tidak menahan transaksi lain selama validasi berjalan.

| Skenario bersamaan | Hasil |
|---|---|
| Dua user mengubah PO yang sama | Yang kedua mendapat 409 versi basi |
| Dua user memasukkan RM sama ke PO berbasis Work Order yang berbeda di bulan yang sama | Yang kedua ditolak oleh BR-1; dua PO `MANUAL` boleh paralel untuk pembelian tambahan/urgent. PO `MANUAL` tidak memblokir PO berbasis Work Order untuk RM yang sama, dan Candidates tidak menampilkannya sebagai PO aktif (issue #359, keputusan user 2026-11-20) |
| Dua user mengalokasikan Work Order yang sama sampai melebihi kuota | Yang kedua mendapat 409 overflow |
| Retry receipt karena jaringan putus | Replay: mengembalikan receipt yang sama, tanpa efek ganda |
| Dua tab menambah kandidat ke supplier yang sama | Diserialisasi advisory lock → satu draft, bukan dua |
| Dua reversal atas receipt item yang sama | Yang kedua ditolak `ALREADY_REVERSED` |

---

## 13. Ringkasan Guard per Operasi

| Operasi | Permission | Status yang diizinkan | Versi | Alasan wajib | Idempotent |
|---|---|---|---|---|---|
| Buat draft | `write` | — | — | tidak | tidak |
| Ganti draft | `write` | DRAFT | ya | tidak | tidak |
| Ubah biaya & termin | `write` | DRAFT | ya | tidak | tidak |
| Hapus draft | `delete` | DRAFT | ya | tidak | tidak |
| Submit | `order` | DRAFT | ya | tidak | tidak |
| Approve | `approve` | PENDING_APPROVAL | ya + SoD | tidak | tidak |
| Amend (ETA, harga, mata uang, biaya, termin nominal) | `order` | ORDERED, PARTIALLY_RECEIVED | ya | **ya** | tidak |
| Batalkan sisa | `order` | selain DRAFT & CANCELLED | ya | **ya** | tidak |
| Bayar termin | `pay` | ORDERED, PARTIALLY_RECEIVED, RECEIVED, CANCELLED | ya | tidak | tidak |
| Batalkan pelunasan *(v2, §8.1)* | `pay` | ORDERED, PARTIALLY_RECEIVED, RECEIVED | ya | **ya** | tidak |
| Receipt | `receive` | ORDERED, PARTIALLY_RECEIVED | ya | hanya over-receipt | **ya** |
| Reversal | `reverse` | (mengikuti receipt asal) | ya | tidak | **ya** |
| Baca list/detail | `read` | semua | — | — | — |

---

## 14. Referensi

- Aturan bisnis, invarian, katalog error, dan daftar perbaikan: [`PRD.md`](./PRD.md)
- Keputusan kontrak untuk v2 (unpay termin, laporan selisih): [`PRD.md` §12](./PRD.md)
- Konvensi backend: [`../conventions/sop-design-rules.md`](../conventions/sop-design-rules.md)

## 15. Delta flow P2 yang diverifikasi (2026-09-28)

Urutan flow berikut adalah tambahan terhadap flow historis di atas:

1. Pada lookup Supplier, backend memfilter `source` hanya untuk Supplier
   General. Fragrance tetap dipilih dari `is_fragrance = true` walaupun nilai
   source-nya IMPORT atau LOCAL.
2. Pada amend PO, service mengunci PO berdasarkan `expected_version`, membaca
   ETA dan termin saat ini, lalu menghitung diff. Jika tidak ada perubahan ETA
   maupun termin, service mengembalikan 422 sebelum update, timeline, atau
   activity dibuat.
3. Jika ETA berubah, timeline menyimpan nilai before/after ISO atau `null`.
   Jika termin berubah, slug termin yang masih ada dipertahankan dan event
   menyimpan snapshot sebelum/sesudah.
4. Permissions UI menginisialisasi pilihan sekali per posisi dan tidak
   menimpa pilihan dirty saat katalog/detail melakukan refetch. Scope Purchase
   menampilkan dependency master yang belum lengkap sebagai peringatan tanpa
   melakukan auto-grant.

Klaim di atas diverifikasi lewat service/schema/unit tests dan typecheck. Flow
browser real-role serta fixture reset belum dijalankan pada inspeksi ini; status
terperinci ada di [`purchase-p2-permissions-ui-verification.md`](../../testing/purchase-p2-permissions-ui-verification.md).

## 16. Delta 2026-10-13 — Amend harga/mata uang dan temuan terbuka

1. Amend diperluas (§6) dan dipindah ke sub-fitur `po/amend/`; kontrak di `@erp/shared/purchase/po/amend/amend.schema`. Termin amend berbasis nominal (breaking terhadap kontrak persen sebelumnya).
2. Draft boleh memilih mata uang (§4.1).
3. **Temuan terbuka — Batalkan sisa tidak menyeimbangkan termin:** `cancelPurchaseOrder` menurunkan total tanpa menyesuaikan nominal termin, sehingga Σ termin > total setelah cancel.
4. **Temuan terbuka — Batalkan sisa membuang biaya dari total:** total dihitung ulang tanpa biaya dan `subtotal_amount` tidak diperbarui. Amend berikutnya menghitung total dengan biaya tersimpan sehingga "mengembalikan" biaya ke total.

Kedua temuan membutuhkan bugfix tersendiri.

## 17. Flow: Penerimaan melalui QC Incoming (2026-10-19)

Status: perilaku ini sudah diimplementasikan di branch `feature/qc-incoming-po` dan belum di-deploy. Aturan produk: [PRD §17](./PRD.md#17-penerimaan-melalui-qc-incoming-2026-10-19).

```mermaid
sequenceDiagram
    participant P as Purchase / QC
    participant QI as QC Incoming
    participant PO as PO coverage
    participant ST as Stok QC
    P->>QI: catat kedatangan (PO, SJ, gudang QC, qty SJ)
    QI->>PO: alokasi sisa PO per item
    P->>QI: terima fisik (tanggal terima, qty per batch)
    QI->>PO: receipt RECEIPT (gudang QC), status PO dihitung ulang
    QI->>ST: HOLD +qty per lot
    P->>QI: hitung lot
    alt selisih ≠ 0
        QI->>PO: PurchaseReceiptQuantityCorrection (±delta), status PO dihitung ulang
        QI->>ST: HOLD ±delta
    end
    P->>QI: keputusan kualitas
    QI->>ST: HOLD → GOOD / REJECT (coverage tidak berubah)
```

Langkah dan efek:

1. **Catat kedatangan.** Sistem mengunci PO, memeriksa status `ORDERED`/`PARTIALLY_RECEIVED`, gudang QC, dan gudang tujuan PO. Sisa per item dialokasikan: `min(qty SJ, sisa − alokasi Incoming lain)`.
2. **Terima fisik.** Sistem membuat satu receipt dan satu lot per baris, lalu memposting HOLD di gudang QC. Alokasi item menjadi 0. Status dan versi PO berubah.
3. **Hitung.** Selisih `aktual − accepted` membuat koreksi coverage dan memindahkan HOLD. Selisih 0 hanya mencatat hitung. Hitung `matches_sj` hanya berlaku untuk item dengan satu lot.
4. **Keputusan kualitas.** HOLD berpindah ke GOOD dan REJECT pada lot yang sudah dihitung. REJECT tetap di QC dan tidak membuat klaim supplier.
5. **Pengeluaran dan penyerahan.** Goods Issue (permanen atau pinjaman) dan penyerahan GOOD ke gudang RM memakai lot QC. Keduanya tidak mengubah coverage supplier.

Koreksi:

- **Koreksi `RECEIVE`** membalik penerimaan satu lot dengan receipt `REVERSAL` legacy-shaped. Koreksi ini hanya boleh bila lot belum punya keputusan, pengeluaran, alokasi, atau penyerahan, dan koreksi hitung sudah dibalik.
- **Koreksi `COUNT`** membalik hitung terakhir lot dan koreksi coverage-nya.
- **Koreksi `DECISION`** mengembalikan GOOD dan REJECT ke HOLD bila saldonya belum dipakai.

Perubahan pada flow lama:

- §9 Receipt: route Purchase menolak receipt baru dengan 400 `QC_RECEIPT_REQUIRED`. Retry identik atas receipt lama tetap replay.
- §10 Reversal: receipt item milik lot QC ditolak 400 `QC_RECEIPT_REQUIRED`. Receipt item legacy tetap memakai reversal lama.
- §11.5 Laporan selisih: `missing_qty = max(ordered − cancelled − supplier_received, 0)` untuk baris yang punya receipt. Koreksi hitung negatif muncul di laporan ini.
- `missing_qty` legacy tetap menutup baris PO. QC tidak menulis `missing_qty`.

Kegagalan bersamaan: setiap aksi QC membawa `idempotency_key` dan versi yang diharapkan. Retry identik mengembalikan hasil pertama. Payload berbeda dengan key sama ditolak 409 `IDEMPOTENCY_CONFLICT`. Versi lama ditolak 409 `STALE_VERSION`.
