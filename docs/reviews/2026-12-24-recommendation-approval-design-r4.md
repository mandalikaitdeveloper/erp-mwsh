# DESIGN review r4 — Recommendation approval

- Reviewed commit: 7ef5211e2e (delta 89f0f007c5..7ef5211e2e)
- Reviewer: Codex CLI 0.179.0, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 4 parallel slices
- Codex account: `CODEX_HOME=~/.codex` (the terminal account, promax plan), as the user chose (L658)
- Author: Claude Code (claude-sonnet-5-5), Orca worker ctx_b72239ea73f4
- Verdict: REVISE (S1, S2, S3, S4)
- Review checkout: detached scratch checkout at 7ef5211e2e; `git status --short` empty before and after

## Slice S1

Verdict: REVISE

Summary: **[Certain]** Sebagian besar temuan ronde 3 telah diperbaiki. Masih terdapat masalah pada integritas kuantitas cancellation, lifecycle ID, batas transaksi, dan strategi migrasi.

Round 3 findings of slice S1:

- S1-R3-F1: fixed — `data.md:258–264` mengunci release setting sebelum backfill dan menghentikan pengulangan setelah release.
- S1-R3-F2: fixed — `flow.md:168–175` memeriksa ulang planning group dan himpunan bulan setelah item lock.
- S1-R3-F3: fixed — `flow.md:176–178` menolak perpindahan WO dari unit legacy yang belum selesai.
- S1-R3-F4: fixed — `flow.md:113–115` menyimpan hasil sukses 200 dan 201.
- S1-R3-F5: fixed — `flow.md:105–108` memeriksa replay sebelum batas jumlah WO.
- S1-R3-F6: partly fixed — Tabel pemeriksaan ID sudah benar, tetapi `flow.md:97–98` masih mensyaratkan kesamaan dengan lifecycle ID.
- S1-R3-F7: fixed — `data.md:168–172` menggunakan `seq` monoton untuk menentukan urutan sign-off.
- S1-R3-F8: fixed — `api.md:180` membaca snapshot identitas unit dan mempertahankan aturan fallback untuk riwayat lama.
- S1-R3-F9: partly fixed — Batch UPDATE sudah menggunakan chunk, tetapi batas jumlah WO belum diperiksa ulang setelah unit lock.
- S1-R3-F10: fixed — `flow.md:296–305` membatasi approval pada WO dengan quantity positif dan mempertahankan metadata approval.
- S1-R3-F11: partly fixed — Konversi API, web, dan migrasi sudah tersedia. Pembulatan setiap cancellation masih dapat menghasilkan kuantitas yang salah.
- S1-R3-F12: fixed — `flow.md:212` membandingkan preferred supplier per item.
- S1-R3-F13: fixed — `api.md:197` mendefinisikan `has_allocation` berdasarkan keberadaan baris alokasi.
- S1-R3-F14: fixed — AC27c, AC27e, dan AC45 konsisten dengan hasil collection yang difilter.
- S1-R3-F15: fixed — `data.md:186–190` menetapkan kolom wajib dan null untuk kedua bentuk event.

Findings:

- id: S1-R4-F1
  severity: high
  rule: BR16, BR29, D9
  path: docs/modules/forecast/recommendation-approval/flow.md:445
  evidence: Pembulatan setiap cancellation dapat menghasilkan akumulasi yang salah. Alokasi 2 item unit pada 3 line unit dengan rasio 2/3 menghasilkan cancellation 0,67 per line unit. Cancellation ketiga ditolak karena total menjadi 2,01, padahal seluruh cancellation sah.
  fix: Tetapkan perhitungan kumulatif dan rekonsiliasi pembulatan yang menjaga kuantitas alokasi. Tambahkan AC untuk cancellation bertahap dengan rasio pecahan.

- id: S1-R4-F2
  severity: medium
  rule: BR8, S22, R18
  path: docs/modules/forecast/recommendation-approval/flow.md:254
  evidence: Pemeriksaan batas 2000 WO berlangsung sebelum unit lock. Jumlah WO dapat berubah dari 1900 menjadi 2100 sebelum lock diperoleh. Algoritma kemudian menggunakan data terbaru tanpa memeriksa batas kembali.
  fix: Periksa kembali batas terhadap data yang dibaca setelah unit lock dan pemeriksaan replay.

- id: S1-R4-F3
  severity: medium
  rule: BR12, R15
  path: docs/modules/forecast/recommendation-approval/flow.md:97
  evidence: Ketentuan umum masih berbunyi “It must equal the current lifecycle id of the unit”. Pada unit APPROVED, lifecycle ID adalah APPROVER, tetapi request approve menggunakan MAKER. Ketentuan ini bertentangan dengan pemeriksaan pada baris 123–128.
  fix: Gunakan expected row per jenis aksi sebagai satu-satunya aturan pemeriksaan ID.

- id: S1-R4-F4
  severity: medium
  rule: BR12, BR14b, R15
  path: docs/modules/forecast/recommendation-approval/flow.md:37
  evidence: Recovery pada baris 32–35 mengakui unit DRAFT dengan APPROVER empty confirmation yang masih aktif. Definisi lifecycle ID tidak menetapkan ID untuk kombinasi tersebut. Kondisi fallback mensyaratkan tidak adanya baris aktif.
  fix: Tetapkan lifecycle ID untuk stale empty confirmation sebagai ID baris tersebut, sebelum dan setelah `EMPTY_ENDED`.

- id: S1-R4-F5
  severity: medium
  rule: D11, BR29
  path: docs/modules/forecast/recommendation-approval/data.md:86
  evidence: Audit repair menggunakan FK `Restrict` terhadap allocation dan disimpan selamanya. Strategi penghapusan pada baris 144–145 mempertahankan hard delete allocation. Kedua strategi bertentangan apabila allocation yang sudah diperbaiki kemudian dihapus.
  fix: Simpan allocation ID sebagai snapshot dalam audit repair sehingga audit tetap tersedia setelah penghapusan allocation.

- id: S1-R4-F6
  severity: medium
  rule: BR29, D9
  path: docs/modules/forecast/recommendation-approval/data.md:243
  evidence: Migration C membaca kolom `item_unit_ratio_n` dan `_d`. Baris 252–253 menyatakan deployment tanpa kolom tersebut akan memperbaiki nol baris. Query yang merujuk kolom yang belum tersedia akan gagal.
  fix: Tetapkan migration prasyarat yang menyediakan kolom rasio, atau pemeriksaan keberadaan kolom sebelum query repair.

- id: S1-R4-F7
  severity: medium
  rule: BR21, BR27, D7
  path: docs/modules/forecast/recommendation-approval/api.md:218
  evidence: Retirement chore menghapus routes dalam tabel legacy. Baris 223 mencantumkan `GET /api/app/purchase/po/candidates/<category>`, yang tetap diperlukan PPIC dan Manager SC untuk membaca purchase totals.
  fix: Batasi retirement chore pada endpoint dan cabang perilaku khusus legacy. Pertahankan endpoint pembacaan totals.

- id: S1-R4-F8
  severity: low
  rule: BR20, R15
  path: docs/modules/forecast/recommendation-approval/data.md:172
  evidence: Pernyataan “old rows belong to legacy units only” bertentangan dengan BR20. Unit dengan MAKER yang sudah revoke, seluruh WO DRAFT, dan tanpa allocation dapat masuk alur baru dengan riwayat sign-off lama.
  fix: Dokumentasikan bahwa sign-off historis juga dapat berada pada unit alur baru. Pastikan sequence berlanjut di atas nilai maksimum hasil backfill.

- id: S1-R4-F9
  severity: low
  rule: D09, R18
  path: docs/modules/forecast/recommendation-approval/README.md:275
  evidence: AC54 mewajibkan setiap tabel Draft PO menggunakan tiga chunk untuk 2500 WO. Jika seluruh WO menghasilkan satu kelompok supplier dan currency, 2500 line dapat menghasilkan hanya 25 Draft PO berdasarkan BR9.
  fix: Hitung ekspektasi chunk berdasarkan jumlah baris aktual setiap tabel, sesuai `ceil(rows / 1000)`.

Coverage: Seluruh 15 temuan S1 ronde 3, D1–D9, dan R1–R27 yang berkaitan dengan slice S1. Pemeriksaan mencakup delta model data, constraints, lifecycle, concurrency, history, allocation, migrasi, dan cutover.

Limitations: Review DESIGN berdasarkan delta commit `7ef5211e2e` dan konteks sumber yang diizinkan. Tidak ada perubahan file, perintah Git, test, atau gate yang dijalankan.
## Slice S2

Verdict: REVISE
Summary: [Certain] Sebagian besar temuan ronde 3 telah diperbaiki. Masih ada risiko integritas quantity pembatalan, concurrency pada pemeriksaan batas transaksi, dan ketidakkonsistenan pembentukan batch.

Round 3 findings of slice S2:
- S2-R3-F1: partly fixed — Respons 200 dan 201 disimpan, tetapi pemeriksaan batas masih mendahului pemeriksaan ulang key di bawah lock.
- S2-R3-F2: fixed — APPROVER aktif yang merujuk MAKER terkait menghasilkan `ALREADY_APPROVED`.
- S2-R3-F3: fixed — Preferred supplier dibandingkan per item sebelum dan sesudah lock.
- S2-R3-F4: fixed — Migration C memperbaiki nilai historis sesuai D9.
- S2-R3-F5: partly fixed — Chunking tersedia, tetapi pemeriksaan batas dan AC54 masih bermasalah.
- S2-R3-F6: fixed — Batch approval hanya memperbarui WO positif, termasuk `updated_by`.
- S2-R3-F7: fixed — Planning group dan kumpulan bulan diperiksa ulang setelah item lock.
- S2-R3-F8: fixed — Filter READY mengecualikan fingerprint yang stale sebelum pagination.
- S2-R3-F9: partly fixed — Gabungan SIGNED dan EMPTY memiliki batas, tetapi jumlah EMPTY sendiri belum dibatasi secara konsisten.
- S2-R3-F10: fixed — WO change menyimpan identitas unit pada saat perubahan.
- S2-R3-F11: fixed — Semua line Recommendation Draft PO menolak tambahan allocation legacy.
- S2-R3-F12: fixed — `has_allocation` mengikuti keberadaan allocation row.
- S2-R3-F13: fixed — Category picker mensyaratkan candidate key dan read key pada kategori yang sama.

Findings:
- id: S2-R4-F1
  severity: high
  rule: BR16, BR29, D9
  path: docs/modules/forecast/recommendation-approval/flow.md:443–446
  evidence: Pembulatan setiap cancellation dapat mengakumulasi selisih. Allocation sebesar 2 item unit pada line 3 unit dengan rasio 2/3 menerima pembatalan berturut-turut sebesar 1 unit. Dua pembatalan menyimpan 1,34. Pembatalan ketiga menghasilkan 2,01 dan ditolak, meskipun seluruh quantity line sah untuk dibatalkan.
  fix: Simpan quantity pembatalan kumulatif dalam line unit dengan presisi yang memadai. Konversi dan bulatkan nilai kumulatif ke item unit. Tambahkan AC untuk rasio pecahan dan pembatalan bertahap.

- id: S2-R4-F2
  severity: medium
  rule: S11, S22, D14, R14, R18
  path: docs/modules/forecast/recommendation-approval/flow.md:108–109,250–259
  evidence: Pemeriksaan batas 2000 WO berlangsung sebelum unit lock. Jumlah WO dapat berubah setelah pemeriksaan tersebut. Replay paralel juga dapat menerima 422 sebelum pemeriksaan ulang key apabila transaksi pertama telah berhasil dan jumlah WO kemudian bertambah.
  fix: Pertahankan pemeriksaan awal key. Setelah memperoleh unit lock, periksa kembali key sebelum memvalidasi jumlah WO terkini.

- id: S2-R4-F3
  severity: medium
  rule: BR8, R18, R24
  path: docs/modules/forecast/recommendation-approval/ui.md:187–190
  evidence: Checkbox menambahkan satu entry untuk setiap unit kosong. Jika tersedia 201 unit kosong dalam satu bulan, pengurangan jumlah SIGNED tetap tidak menghasilkan request yang memenuhi batas 200 unit. Batas UI sebesar 2000 WO juga bertentangan dengan pengecualian untuk satu unit besar.
  fix: Batasi entry EMPTY dan SIGNED secara gabungan. Terapkan pengecualian satu unit besar dalam pembentukan batch UI.

- id: S2-R4-F4
  severity: medium
  rule: D09, R18, AC54
  path: docs/modules/forecast/recommendation-approval/README.md:275
  evidence: AC54 mensyaratkan tiga chunk pada setiap tabel Draft PO untuk 2500 WO. Jika semua item berbeda dengan supplier dan currency yang sama, BR9 menghasilkan 25 Draft PO. Insert header membutuhkan satu chunk, sedangkan insert 2500 line membutuhkan tiga chunk.
  fix: Tentukan jumlah chunk berdasarkan jumlah row aktual setiap statement, sesuai rumus `ceil(rows / 1000)`.

- id: S2-R4-F5
  severity: medium
  rule: BR8, R24
  path: docs/modules/forecast/recommendation-approval/ui.md:292–303
  evidence: Tombol Setujui menghitung dan mengaktifkan aksi berdasarkan tahap WAITING_APPROVAL. Unit dengan fingerprint stale atau `SUPPLIER_MISSING` tetap memenuhi kondisi tersebut, meskipun definisi READY pada BR8 mengecualikannya.
  fix: Gunakan field `ready` dari server untuk menentukan jumlah dan kelayakan pilihan. Tampilkan penyebab unit yang tidak memenuhi kondisi.

- id: S2-R4-F6
  severity: low
  rule: BR8, S22, AC58
  path: docs/modules/forecast/recommendation-approval/README.md:281
  evidence: AC58 menggunakan request yang sama dengan jumlah di atas 2000 WO untuk menguji hasil `SUPPLIER_MISSING`. Request tersebut selalu terkena pemeriksaan batas sebelum klasifikasi unit.
  fix: Gunakan request dalam batas yang diizinkan untuk skenario hasil `SUPPLIER_MISSING`.

- id: S2-R4-F7
  severity: low
  rule: BR16, BR22
  path: docs/modules/forecast/recommendation-approval/flow.md:372–374
  evidence: BR16 membatasi reset revisi pada WO APPROVED. Flow masih menulis change row RESET untuk setiap WO, termasuk WO quantity 0 yang tetap DRAFT sesuai AC7b.
  fix: Batasi reset dan change row RESET pada WO yang sebelumnya APPROVED.

Coverage: Delta commit `7ef5211e2e`, seluruh 13 temuan S2 ronde 3, serta penerapan D1–D9 dan R1–R27 yang terkait slice S2. Pemeriksaan mencakup approve, locking, grouping, allocation, duplicate prevention, replace, revision, cancellation, dan histori.

Limitations: Pemeriksaan terbatas pada delta dan konteks source yang diizinkan. Identitas commit mengikuti input review. Pemeriksaan posisi melalui `team:whoami` gagal karena `origin/staging` tidak terjangkau. Tidak ada perubahan file, pemanggilan Git langsung, test, atau gate.
## Slice S3

Verdict: REVISE

Summary: [Certain] Sebagian besar temuan ronde 3 telah diperbaiki. Masih terdapat ketidakkonsistenan pada batas bulk, penutupan akses legacy, dan pemetaan respons API.

Round 3 findings of slice S3:

- S3-R3-F1: fixed — Status 201 disimpan, dan replay diperiksa sebelum batas WO.
- S3-R3-F2: fixed — R15 menggunakan `seq` dan membedakan siklus aktif dari siklus sebelumnya.
- S3-R3-F3: partly fixed — API menerapkan R18, tetapi batas WO pada UI masih bertentangan dengan pengecualian satu unit.
- S3-R3-F4: fixed — Filter `READY` mengeluarkan fingerprint stale dan `EMPTY` mengeluarkan unit legacy serta CONFIRMED_EMPTY.
- S3-R3-F5: partly fixed — AC43b dan AC20e diperbaiki, tetapi jumlah unit kosong di atas 200 belum ditangani.
- S3-R3-F6: partly fixed — Kontrak `approvers` konsisten dengan R25, tetapi penutupan akses daftar kandidat dan cakupan retirement belum tepat.
- S3-R3-F7: fixed — UI menggunakan irisan candidate key dan read key per kategori, dengan AC56.
- S3-R3-F8: fixed — Backfill mengambil row lock dan berhenti sebelum perubahan jika release time sudah tersedia.
- S3-R3-F9: fixed — Planning group dan kumpulan bulan diperiksa ulang setelah lock, dengan AC40c.
- S3-R3-F10: fixed — Preferred supplier dibandingkan per item, termasuk ketika supplier baru sudah berada dalam locked set.
- S3-R3-F11: fixed — DTO `draft-pos` memuat identitas WO, item, quantity, Priority snapshot, allocated quantity, dan paged envelope.
- S3-R3-F12: fixed — `has_allocation` berdasarkan keberadaan allocation row, termasuk allocation yang seluruhnya dibatalkan.
- S3-R3-F13: partly fixed — Pemetaan 422 dan `SUPPLIER_CHANGED` diperbaiki, tetapi pemetaan HTTP error pada dialog masih bertentangan.
- S3-R3-F14: fixed — Kode `IDEMPOTENCY_CONFLICT` telah digunakan pada API, flow, data, dan UI.

Findings:

- id: S3-R4-F1
  severity: medium
  rule: S22, D14, R18
  path: docs/modules/forecast/recommendation-approval/flow.md:108
  evidence: Batas 2000 WO diperiksa sebelum unit lock. Request dengan 1999 WO dapat lolos pemeriksaan, kemudian writer menambah WO sebelum lock diperoleh. Langkah berikutnya membaca ulang WO tanpa memeriksa ulang batas tersebut.
  fix: Periksa batas WO pada data setelah unit lock dan pemeriksaan replay kedua. Tambahkan race test.

- id: S3-R4-F2
  severity: medium
  rule: BR8, R18, R24
  path: docs/modules/forecast/recommendation-approval/ui.md:187
  evidence: Dialog membatasi batch hingga 2000 WO sekaligus mewajibkan minimal satu unit. Satu ready unit dengan 2500 WO tidak dapat diproses melalui approve-all, padahal R18 dan AC54 mengizinkannya. Selain itu, 201 empty unit menghasilkan 201 entry ketika checkbox dipilih.
  fix: Terapkan pengecualian satu unit pada pembentukan batch. Batasi juga jumlah empty entry dan tampilkan unit yang menunggu aksi berikutnya.

- id: S3-R4-F3
  severity: medium
  rule: BR21, BR27, D7, R25
  path: docs/modules/forecast/recommendation-approval/api.md:218
  evidence: Retirement mencakup seluruh route pada tabel legacy. Tabel tersebut juga memuat `GET /candidates/<category>` pada baris 223, yang masih dibutuhkan PPIC dan Manager SC untuk purchase totals. Kondisi penolakan akses bagi pemegang candidate key ketika seluruh unit legacy selesai juga belum ditetapkan.
  fix: Pertahankan endpoint purchase totals dengan permission forecast. Tetapkan penolakan akses candidate key setelah seluruh unit legacy selesai, dengan pengecualian collection `approvers` sesuai R25.

- id: S3-R4-F4
  severity: medium
  rule: H01, R12, R26
  path: docs/modules/forecast/recommendation-approval/ui.md:461
  evidence: Tolak dan Konfirmasi Kosong masih memetakan HTTP 409 menjadi cause per unit. API menetapkan HTTP 409 untuk kegagalan satu unit dan result row untuk bulk 200. Konfirmasi Kosong juga dapat salah menampilkan `IDEMPOTENCY_CONFLICT` sebagai kegagalan unit.
  fix: Terapkan pemisahan request error, single-unit error, dan bulk result pada seluruh dialog.

- id: S3-R4-F5
  severity: low
  rule: BR12, R15
  path: docs/modules/forecast/recommendation-approval/README.md:185
  evidence: AC9 mengharapkan `WRONG_STAGE` ketika stale screen mengirim DRAFT unit sebagai entry SIGNED. `flow.md:270` menetapkan `SIGN_OFF_STALE` apabila MAKER aktif tidak tersedia.
  fix: Selaraskan ekspektasi AC9 dengan urutan pemeriksaan R15.

- id: S3-R4-F6
  severity: medium
  rule: BR8, S22, R26
  path: docs/modules/forecast/recommendation-approval/README.md:281
  evidence: AC58 mengharapkan 422 untuk request di atas 2000 WO, kemudian mengharapkan result dialog untuk request yang sama dengan cause `SUPPLIER_MISSING`. Batas WO tetap harus menolak request tersebut sebelum klasifikasi.
  fix: Gunakan request dalam batas WO untuk skenario pengujian `SUPPLIER_MISSING`.

- id: S3-R4-F7
  severity: low
  rule: D09, R18
  path: docs/modules/forecast/recommendation-approval/README.md:275
  evidence: AC54 mengharapkan setiap tabel Draft PO ditulis dalam tiga chunk untuk 2500 WO. Sebanyak 2500 WO dapat menghasilkan hanya 25 Draft PO dengan 100 line masing-masing, sehingga tabel PO header membutuhkan satu chunk.
  fix: Hitung ekspektasi chunk berdasarkan jumlah row aktual setiap statement.

- id: S3-R4-F8
  severity: low
  rule: BR29, D9
  path: docs/modules/forecast/recommendation-approval/flow.md:456
  evidence: Contoh menyatakan writer lama menyimpan 1 kemudian 101. Berdasarkan perilaku writer lama yang didokumentasikan, dua pembatalan masing-masing 1 ROLL menghasilkan nilai tersimpan 2 sebelum migration repair.
  fix: Perbaiki contoh flow dan AB16 agar konsisten dengan premis migration D9.

Coverage: Delta ronde 4, seluruh 14 temuan S3 ronde 3, penerapan D1–D9 dan R1–R27 yang berkaitan dengan S3, kontrak API, RBAC, act-as, legacy cutover, idempotensi, batas bulk, activity log, abuse cases, dan konsumen endpoint UI.

Limitations: Review terbatas pada delta dan pemeriksaan konteks yang diizinkan. SHA tidak diverifikasi secara independen. Tidak ada file yang diubah, Git yang dijalankan, maupun test atau gate yang dieksekusi.
## Slice S4

Verdict: REVISE

Summary: **[Certain]** Sebagian besar perbaikan ronde 3 telah diterapkan. Masih ada ketidaksesuaian pada batas batch, kontrol legacy, pesan persetujuan, dan desain dialog pembatalan PO.

Round 3 findings of slice S4:

- S4-R3-F1: fixed — `flow.md:113–116` menyimpan hasil sukses 200 dan 201.
- S4-R3-F2: fixed — `flow.md:250–256` memeriksa replay sebelum batas jumlah WO.
- S4-R3-F3: fixed — `flow.md:129–135` membedakan MAKER siklus aktif dari siklus sebelumnya.
- S4-R3-F4: partly fixed — API mengikuti R18, tetapi dialog masih membatasi satu unit besar.
- S4-R3-F5: partly fixed — Unit kosong dihitung dalam batas batch, tetapi beberapa kombinasi seleksi masih dapat melampaui batas.
- S4-R3-F6: fixed — Filter EMPTY, sumber seleksi, dan langkah mencentang checkbox pada AC9 telah diperbaiki.
- S4-R3-F7: partly fixed — Irisan permission kategori sudah benar, tetapi alasan penonaktifan tindakan belum tepat.
- S4-R3-F8: fixed — Identitas unit historis disimpan dan riwayat sebelum deployment diberi keterangan.
- S4-R3-F9: fixed — `has_allocation` mencakup alokasi yang dibatalkan seluruhnya. AC52 mencakup kondisi tersebut.
- S4-R3-F10: partly fixed — Tombol memiliki kondisi independen, tetapi alasan Konfirmasi Kosong belum mencakup unit legacy.
- S4-R3-F11: partly fixed — Mapping 422 sudah benar, tetapi AC58 dan penanganan 409 masih bertentangan dengan kontrak.
- S4-R3-F12: partly fixed — `legacy_finished` tersedia, tetapi penutupan kontrol bulk lama belum eksplisit.
- S4-R3-F13: fixed — AC49 dan AC51 menggunakan pemegang permission yang sesuai.
- S4-R3-F14: fixed — AC27c, AC27e, dan AC45 mengikuti kontrak penyaringan koleksi.

Findings:

- id: S4-R4-F1
  severity: medium
  rule: R18, BR8, AC54
  path: docs/modules/forecast/recommendation-approval/ui.md:187
  evidence: Dialog Setujui Semua yang Siap menetapkan maksimal 2.000 WO dan minimal satu unit. Jika unit pertama memiliki 2.500 WO, kedua kondisi tersebut tidak dapat dipenuhi. API pada `api.md:108–109` mengizinkan unit tersebut diproses sendiri.
  fix: Terapkan pengecualian satu unit pada pembentukan batch dan tambahkan kasus UI untuk AC54.

- id: S4-R4-F2
  severity: medium
  rule: R24, BR8, BR14
  path: docs/modules/forecast/recommendation-approval/ui.md:190
  evidence: Checkbox menambahkan satu entri untuk setiap unit kosong. Jika terdapat 201 unit kosong dalam satu bulan, pengurangan jumlah unit siap tidak dapat menghasilkan batch yang valid. Seleksi eksplisit 200 unit siap dan satu unit kosong juga belum memiliki penanganan batas.
  fix: Tetapkan penanganan batas untuk kedua cakupan dialog. Tampilkan unit yang akan diproses dan jumlah sisanya sebelum preview.

- id: S4-R4-F3
  severity: medium
  rule: R24, BR24, DS-G05
  path: docs/modules/forecast/recommendation-approval/ui.md:304
  evidence: Seleksi satu unit legacy kosong menonaktifkan Konfirmasi Kosong. Daftar alasan kemudian menghasilkan "Konfirmasi Kosong hanya untuk satu bulan", meskipun seleksi hanya mencakup satu bulan.
  fix: Evaluasi alasan berdasarkan unit yang memenuhi syarat. Tambahkan alasan khusus untuk unit legacy.

- id: S4-R4-F4
  severity: medium
  rule: R25, BR27, AC59
  path: docs/modules/forecast/recommendation-approval/ui.md:31
  evidence: Desain menyembunyikan bulk approval lama untuk `flow = RECOMMENDATION`. Cabang legacy selesai hanya menyebut tindakan per WO serta sign dan revoke. `planning-toolbar.tsx:23` masih memiliki kontrol `approvalAction`.
  fix: Terapkan `legacy_finished` pada seluruh kontrol approval lama, termasuk toolbar bulk. Tambahkan kontrol tersebut pada AC59.

- id: S4-R4-F5
  severity: medium
  rule: R11, R25, BR24
  path: docs/modules/forecast/recommendation-approval/ui.md:32
  evidence: Pengguna dengan candidate key dan read key, tanpa `purchase:po:<category>:write`, memperoleh alasan "Perlu akses baca PO". Permission baca sudah dimiliki pengguna tersebut.
  fix: Bedakan alasan ketika permission baca atau permission tulis belum tersedia.

- id: S4-R4-F6
  severity: medium
  rule: R26, DS-M01, AC58
  path: docs/modules/forecast/recommendation-approval/README.md:281
  evidence: AC58 mengharapkan 422 untuk request dengan lebih dari 2.000 WO, kemudian mengharapkan hasil per unit untuk request yang sama dengan `SUPPLIER_MISSING`. Batas request tetap berlaku. Selain itu, `ui.md:199` masih menempatkan 409 single-unit dalam hasil, sedangkan `ui.md:463` menetapkan Alert.
  fix: Gunakan request dalam batas untuk menguji hasil per unit. Selaraskan penanganan 409 single-unit pada kedua bagian UI.

- id: S4-R4-F7
  severity: medium
  rule: R15, BR12, BR24
  path: docs/modules/forecast/recommendation-approval/ui.md:197
  evidence: Respons single-unit `ALREADY_APPROVED` sekarang berstatus 200 menurut `api.md:138`. Dialog Hasil hanya dibuka ketika terdapat unit skipped atau failed. Pengguna dapat memperoleh toast "0 unit disetujui, 0 Draft PO dibuat" tanpa melihat status persetujuan sebelumnya dan tautan Draft PO.
  fix: Tentukan pesan dan akses Draft PO untuk respons yang memiliki `already_approved_count` positif.

- id: S4-R4-F8
  severity: medium
  rule: R15, AC9
  path: docs/modules/forecast/recommendation-approval/README.md:186
  evidence: AC9 mengharapkan `WRONG_STAGE` ketika request SIGNED dari layar lama mencapai unit DRAFT. Algoritma baru pada `flow.md:270` menghasilkan `SIGN_OFF_STALE` terlebih dahulu karena MAKER aktif tidak tersedia.
  fix: Selaraskan hasil AC9 dengan urutan pemeriksaan R15.

- id: S4-R4-F9
  severity: medium
  rule: DS-M07, FS12, L510
  path: docs/modules/forecast/recommendation-approval/ui.md:340
  evidence: Desain menyatakan dialog cancel tidak tercakup Known Deviations. `docs/DESIGN.md:949` mencakup setiap write dialog selain pengecualian yang disebutkan. Dialog cancel PO tidak termasuk pengecualian tersebut.
  fix: Terapkan penanganan uncertain outcome dan pengiriman ulang yang aman pada dialog cancel PO.

- id: S4-R4-F10
  severity: medium
  rule: D9, BR29, AC23i
  path: docs/modules/forecast/recommendation-approval/README.md:227
  evidence: AC23i tidak membedakan perilaku UI lama dan baru. Dengan `active_qty = 200 PCS` dan pembatalan 1 ROLL, algoritma lama juga mengisi bucket sebesar 1 karena jumlah pembatalannya hanya 1.
  fix: Gunakan contoh alokasi 100 PCS dan kuantitas manual 1 ROLL pada line 2 ROLL. Pembatalan 2 ROLL harus menghasilkan bucket alokasi 1 ROLL dan manual 1 ROLL.

Coverage: Seluruh 14 temuan S4 ronde 3, penerapan D1–D9 dan R1–R27 dalam lingkup S4, delta UI, kontrak API, acceptance criteria, riwayat unit, permission, serta aturan DESIGN.md. Q30 tetap terpenuhi.

Limitations: Review terbatas pada delta dan konteks perbaikan yang diizinkan. SHA mengikuti delta yang diberikan. Tidak ada file yang diubah, perintah Git, test, atau gate yang dijalankan.
## Dispositions (orchestrator, 2026-12-24)

Rule: every finding below is ACCEPTED for the doc author to fix. No finding changes an approved business rule (L022).
Duplicates across slices share one fix. The doc author checks every cited path:line before the fix (L207).
Round 5 is the last round of the cap. After each fix, check every AC that names the changed step, in all five files.

### Fix directions (inside the approved rules)

- R28 Cancel rounding (S1-R4-F1, S2-R4-F1, S3-R4-F8, S4-R4-F10, D9): rounding per cancel must not accumulate. Keep
  the cumulative allocation cancel in the line unit, and derive `cancelled_qty` (item unit) from that cumulative value
  with the exact ratio helpers of `@erp/shared/lib/unit-ratio`. When the cumulative line cancel equals the line
  equivalent of the allocation, store `cancelled_qty = allocated_qty`. Fix the old-writer example (1 ROLL twice stores 2)
  and make AC23i show a case where the old and the new dialog differ.
- R29 Migration order (S1-R4-F6): Migration C runs after the item migrations that add `item_unit_ratio_n/d`, by
  migration order. Remove the claim that a deployment without the columns repairs zero rows.
- R30 Repair audit (S1-R4-F5): the repair audit row must not block the allocation hard delete. Use a snapshot of the
  ids without a Restrict FK, or SetNull.
- R31 Bound under lock (S1-R4-F2, S2-R4-F2, S3-R4-F1, S2-R4-F6, S3-R4-F6, S4-R4-F6): check the idempotency key, then
  take the locks, then check the key again and the WO bound on the locked data. Fix AC58 so the bound and the per-unit
  result use two requests.
- R32 Dialog scope (S2-R4-F3, S3-R4-F2, S4-R4-F1, S4-R4-F2, S2-R4-F5): the dialog sends at most 200 entries, SIGNED
  and EMPTY together. A single ready unit above the WO cap goes alone in its own request (R18). Above 200 empty units,
  the dialog sends the first 200 and shows the rest. The Setujui button counts READY units (BR8), not the stage alone.
- R33 Chunks in AC54 (S1-R4-F9, S2-R4-F4, S3-R4-F7): state the chunk count per table from its row count, not one fixed
  count for every table.
- R34 Check order (S3-R4-F5, S4-R4-F8, S1-R4-F3): one order for the per-unit checks, written once in flow.md: stage
  first (WRONG_STAGE), then the lifecycle id. Fix `flow.md:97-98` to the table of lines 123-128.
- R35 Lifecycle id (S1-R4-F4, S1-R4-F8): define the lifecycle id of a DRAFT unit with an active empty confirmation.
  Fix the claim that old sign-off rows belong to legacy units only.
- R36 Legacy retirement (S1-R4-F7, S3-R4-F3, S4-R4-F4): the retirement chore keeps `GET /candidates/<category>` (the
  purchase totals). State the answer for a candidate-key holder when no legacy unit is left. Hide the old bulk approval
  control (`planning-toolbar.tsx:23`) for finished legacy units too.
- R37 Screen messages (S3-R4-F4, S4-R4-F3, S4-R4-F5, S4-R4-F7, S2-R4-F7, S4-R4-F9): map HTTP 409 per action (single
  unit = request error, bulk = result row; IDEMPOTENCY_CONFLICT is never a unit cause). Give a legacy empty unit its own
  reason. A user without the write key gets a write-key reason. ALREADY_APPROVED (200) opens the result with the Draft
  PO links. Write RESET change rows only for the WOs that the reset changes. Check `docs/DESIGN.md:949` and put the PO
  cancel dialog under Known Deviations when it applies.
