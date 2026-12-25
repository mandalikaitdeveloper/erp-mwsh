# CODE review r1 — Recommendation approval, merge phase (combined review of T68–T73 without the staging merge)

- Reviewed commit: c735c9ffdf (feature/recommendation-approval-v3, every track merged)
- Scope: the ARC items and the merge fixes (user decision 2026-12-25 "Satu review gabungan T68–T73"); diffs `/tmp/recommendation-revision/code-merge/m1.diff` (BE) and `m2.diff` (FE)
- Reviewer: Codex CLI, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 2 slices
- Codex account: `CODEX_HOME=~/.codex` (promax), as the user chose (L655)
- Verdict: REVISE (M1: 3 medium, 3 low; M2: 4 medium, 2 low; several findings are the same in both slices)
- Round: 1
- Review checkout: detached scratch checkout at c735c9ffdf; `git status --short` empty before and after

## Slice M1

Verdict: REVISE  
Summary: [Certain] Tiga temuan medium masih terbuka. CSV Discontinue mengabaikan Priority untuk baris terpilih, penghambat revisi kehilangan identitas dan satuan baris PO, dan estimasi Kandidat WO menyajikan subtotal sebagai total semua kandidat.

Findings:
- id: m1-R1-F1
  severity: medium
  rule: DS-B02
  path: apps/api/src/modules/application/forecast/discontinue/material/material.service.ts:459
  evidence: Pemanggil mengirim `priority` untuk `SELECTED` melalui `use.discontinue-material.ts:85–99`. Service hanya memakai sort. Jika WO terpilih berubah dari `PRIORITY` ke `NON_PRIORITY` sebelum ekspor, CSV masih memuatnya saat filter `PRIORITY` aktif.
  fix: Terapkan Priority sebelum memvalidasi keanggotaan pilihan. Gunakan respons 409 yang sudah ada jika baris terpilih keluar dari cakupan.
- id: m1-R1-F2
  severity: medium
  rule: BR15, BR24
  path: packages/shared/src/forecast/recommendation/recommendation.schema.ts:181
  evidence: Kontrak hanya membawa `open_qty` per baris. `recommendation.revise.shared.ts:69–75` mengurutkan berdasarkan ID baris lalu membuang ID tersebut. `blocker-text.ts:97` membuat label dari indeks hasil. Satu PO dengan 10 kg dan 3 PCS tampil sebagai “Baris 1” dan “Baris 2”, tanpa informasi untuk mencocokkan kuantitas dengan baris yang harus ditangani.
  fix: Sertakan identitas dan satuan baris PO pada kedua respons penghambat. Tampilkan keduanya di dialog dan indikator sambil mempertahankan pengelompokan per `po_slug`.
- id: m1-R1-F3
  severity: medium
  rule: "-"
  path: apps/web/src/features/purchase/po/candidates/candidates-print.ts:152
  evidence: Izin Forecast dan izin kandidat lama dapat menghasilkan baris dengan harga terlihat dan tersembunyi dalam satu daftar (`candidates.service.ts:85–97`). Agregasi melewati harga tersembunyi, tetapi PDF menulis “Grand Total Estimasi” dengan jumlah semua kandidat. Layar juga menulis “Akumulasi” semua baris terlihat di `candidates-list.tsx:244`.
  fix: Labeli hasil sebagai subtotal harga yang terlihat. Tampilkan jumlah kandidat yang masuk dan yang dikecualikan pada layar dan PDF.
- id: m1-R1-F4
  severity: low
  rule: FU07
  path: apps/web/src/features/forecast/rm/planning-report.ts:149
  evidence: Renderer Print PDF aktif menampilkan nilai enum `NON_PRIORITY` langsung. Tabel dan renderer lama memakai label `Non-Priority`.
  fix: Gunakan `PRIORITY_LABELS` untuk kolom Priority pada renderer aktif.
- id: m1-R1-F5
  severity: low
  rule: "-"
  path: apps/api/src/modules/application/forecast/recommendation/recommendation.controller.ts:94
  evidence: Controller masih memakai `withoutControlChars` setelah `getValidated` menerima `reason` yang sudah dibersihkan oleh skema bersama. Pemanggil ini masih menjalankan aturan lama yang lebih sempit.
  fix: Gunakan `body.reason` langsung untuk deskripsi aktivitas.
- id: m1-R1-F6
  severity: low
  rule: T06
  path: apps/api/src/test/purchase/po/po.allocation-gate.test.ts:149
  evidence: Tes dalam blok ini memasang hook release di level file dan di level `describe`. Pola yang sama ada di `candidates.approvers.test.ts:43` dan `:182`. Kedua hook menulis nilai release yang sama untuk tes dalam blok tersebut.
  fix: Hapus pemanggilan di dalam `describe` yang sudah dicakup hook level file.

Coverage: Diff M1 dan pemanggil lintas track untuk filter, kolom, dan penanda parsial laporan, harga nullable, sanitasi alasan, pengelompokan PO, guard unit legacy, formatter label, serta form Hapus Draf. Saya juga memeriksa fixture release dan bukti urutan lock pada tes bulk approve BR3/A28.  
Limitations: Review statis pada checkout yang diberikan sebagai `c735c9ffdf`, tanpa Git, tes, atau gate. Merge staging di luar cakupan.

## Slice M2

Verdict: REVISE
Summary: [Certain] Ekspor Discontinue terpilih dapat memuat WO di luar filter Priority. Pengelompokan PO menyisakan informasi kuantitas yang tidak lengkap, dan batas input alasan diterapkan sebelum normalisasi.

Findings:
- id: m2-R1-F1
  severity: medium
  rule: DS-B02
  path: apps/api/src/modules/application/forecast/discontinue/material/material.service.ts:459
  evidence: Web mengirim `priority` untuk `ALL` dan `SELECTED`. Untuk `SELECTED`, API hanya meneruskan pengurutan ke `filterAndSortMaterials`. Jika WO terpilih berubah dari Priority ke Non-Priority sebelum ekspor, CSV masih memuatnya. Jalur RM memeriksa keanggotaan pilihan setelah menerapkan filter.
  fix: Terapkan `priority` sebelum memeriksa `selected_ids`. Kembalikan 409 jika pilihan sudah keluar dari hasil filter.

- id: m2-R1-F2
  severity: medium
  rule: H01, BR24
  path: packages/shared/src/forecast/recommendation/recommendation.schema.ts:181
  evidence: Kontrak mengirim `open_qty` dalam satuan tiap baris, tetapi tidak membawa satuan atau identitas baris. API mengurutkan berdasarkan `po_item_id` lalu membuang ID itu pada `recommendation.read.shared.ts:181`. PO dengan 10 kg dan 3 PCS tampil sebagai “Baris 1” dan “Baris 2” dengan angka tanpa satuan.
  fix: Sertakan referensi baris dan satuannya dalam kontrak penghambat. Tampilkan keduanya di bawah judul PO tanpa menjumlahkan kuantitas.

- id: m2-R1-F3
  severity: medium
  rule: BR24
  path: apps/web/src/features/forecast/recommendation/components/recommendation-sheet-table.tsx:30
  evidence: Untuk satu `PO_OPEN_QTY` dengan beberapa baris, `blockerLines` kini mengembalikan judul PO sebelum rincian kuantitas. Sheet hanya mengambil elemen `[0]` dan tidak menyediakan popover untuk satu penghambat. Semua kuantitas terbuka hilang dari Sheet, padahal `ui.md:407` memasukkannya dalam indikator.
  fix: Sediakan rincian ketika satu penghambat menghasilkan beberapa baris. Uji Sheet dengan satu `PO_OPEN_QTY` yang mencakup dua baris PO.

- id: m2-R1-F4
  severity: medium
  rule: BR13, FF02
  path: apps/web/src/features/forecast/recommendation/components/recommendation-signed-dialogs.tsx:207
  evidence: `maxLength={500}` membatasi teks mentah. Dialog hapus draf melakukan hal yang sama di `po-delete-draft-dialog.tsx:207`. Saat pengguna menempel 499 huruf, satu baris baru, lalu satu huruf, batas textarea dapat membuang huruf terakhir. Kedua skema menerima seluruh teks itu karena menghapus baris baru sebelum menghitung panjang.
  fix: Hitung dan validasi panjang dengan normalisasi dari skema bersama. Hindari pemotongan teks mentah pada batas hasil normalisasi.

- id: m2-R1-F5
  severity: low
  rule: FU07
  path: apps/web/src/features/forecast/rm/planning-report.ts:149
  evidence: Print PDF memakai `renderRmPlanningTableReport`, yang menampilkan `NON_PRIORITY` langsung dari API. Pemetaan ke “Non-Priority” pada baris 65 hanya dipakai oleh renderer lain.
  fix: Gunakan `PRIORITY_LABELS` untuk kolom `work_order_priority` pada renderer Print PDF. Pertahankan kode enum pada CSV.

- id: m2-R1-F6
  severity: low
  rule: "-"
  path: apps/api/src/test/purchase/po/candidates/candidates.approvers.test.ts:182
  evidence: `useApprovalRelease()` masih terdaftar di tingkat berkas dan di dalam `describe`. Pola yang sama ada di `po.allocation-gate.test.ts:23` dan `:149`. Tes di kedua blok menjalankan hook fixture yang sama dua kali.
  fix: Pertahankan fixture tingkat berkas dan hapus pendaftaran di blok yang sudah tercakup.

Coverage: Diff M2, kontrak dan pemanggil lintas track, laporan Priority, harga nullable Kandidat WO, pengelompokan PO, normalisasi alasan, helper legacy, formatter unit, serta perubahan tes BR3/A28 dan fixture rilis.

Limitations: Tinjauan statis atas checkout yang diberikan. SHA mengikuti informasi pengguna. Git, tes, dan gate tidak dijalankan.

## Dispositions (orchestrator, ARC)

- D1 = m1-R1-F1 = m2-R1-F1 (medium): accepted. The Discontinue material CSV of the selected rows applies `priority` before the selection check and
  answers the existing 409 when a selected row left the filter, like the RM path.
- D2 = m1-R1-F2 = m2-R1-F2 (medium, contract, ARC decision): accepted. Each `blocking_pos` entry (`RecommendationBlockingPoSchema`) gets two
  nullable fields, `item_sku` (the SKU of the PO line) and `unit_name` (the unit of the PO line), filled by both blocker reads (unit read and revise 409).
  A nullable additive field keeps the old parser working (L034). The web shows "<SKU>: <open_qty> <unit>" per line under the PO headline.
- D3 = m2-R1-F3 (medium): accepted. The Sheet cell shows the detail lines of a cause that renders several lines (a popover or the list), never only line 0. Test one `PO_OPEN_QTY` over two PO lines.
- D4 = m1-R1-F3 (medium): accepted. A total that skips hidden prices is labeled as the subtotal of the visible prices, with the count of candidates in it and left out, on the screen and in the PDF.
- m2-R1-F4 (medium → low): the textarea bound cuts only raw text above 500 characters that the schema would shorten; nothing wrong is stored. Fix it anyway: count and bound the normalized text (the shared schema), not the raw text, in both dialogs.
- m1-R1-F4 = m2-R1-F5, m1-R1-F5, m1-R1-F6 = m2-R1-F6 (low): accepted as their fix lines say.
