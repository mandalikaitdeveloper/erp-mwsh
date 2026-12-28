# DESIGN review r1 — Recommendation approval

- Reviewed commit: 0286eaffbe
- Reviewer: Codex CLI 0.179.0, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 4 parallel slices
- Codex account: the Orca-managed account (plus plan), inherited through `CODEX_HOME` from the Orca chat, not the terminal account `~/.codex` (promax) that the user chose. Found 2026-12-24 when the quota ran out (L658). Later rounds set `CODEX_HOME=~/.codex`.
- Author: Claude Code (claude-sonnet-5-5), Orca worker ctx_5ff93053ac8a
- Verdict: REVISE (S1, S2, S3, S4)
- Review checkout: detached scratch checkout at 0286eaffbe; `git status --short` empty before and after

## Slice S1

Verdict: REVISE

Summary: **[Certain]** Model data belum menjamin konsistensi transisi status, riwayat persetujuan, alokasi PO, dan cutover data lama. Beberapa keputusan desain juga bertentangan dengan BR yang telah disetujui.

Findings:

- id: S1-F1
  severity: high
  rule: D12, D13, BR20, wo-signature BR30
  path: docs/modules/forecast/recommendation-approval/data.md:158
  evidence: Migrasi menentukan unit LEGACY hanya berdasarkan sign-off aktif. BR30 lama juga mengakui WO yang disetujui atau dialokasikan sebelum `released_at`, meskipun tanpa sign-off. Perilaku tersebut masih diterapkan oleh `recommendation-stage.shared.ts:184-193`. Prioritas kedua aturan cutover belum ditetapkan.
  fix: Tetapkan prioritas BR20 terhadap BR30. Definisikan perlakuan terhadap WO lama tanpa sign-off, termasuk alokasi dan persetujuan yang sudah tersimpan.

- id: S1-F2
  severity: high
  rule: D14, BR20
  path: docs/modules/forecast/recommendation-approval/data.md:157
  evidence: API lama masih dapat menulis sign-off setelah snapshot `recommendation_legacy_units` dibuat. Unit tersebut kemudian masuk alur baru dengan sign-off dari alur lama dan fingerprint yang berbeda.
  fix: Hentikan writer lama selama cutover. Buat snapshot, isi waktu release, dan aktifkan API baru dengan batas transaksi dan deployment yang jelas.

- id: S1-F3
  severity: medium
  rule: BR20
  path: docs/modules/forecast/recommendation-approval/flow.md:195
  evidence: Permission lama akan dihapus setelah unit LEGACY terakhir selesai. Namun, `data.md:102` menyimpan unit LEGACY selamanya dan tidak menyediakan status penyelesaian. Tidak tersedia kondisi yang menentukan kapan permission boleh dihapus.
  fix: Definisikan kriteria penyelesaian unit LEGACY beserta pemeriksaan sebelum penghapusan permission.

- id: S1-F4
  severity: high
  rule: G12, D12, BR14b
  path: docs/modules/forecast/recommendation-approval/flow.md:17
  evidence: Unit ditolak, seluruh WO dihapus, kemudian dikonfirmasi kosong. Ketika WO baru muncul, confirmation berakhir dengan `EMPTY_ENDED`. Stage computation menemukan MAKER terakhir berstatus `REJECTED`, sehingga menghasilkan REVISION_REQUIRED. BR14b mewajibkan DRAFT.
  fix: Gunakan urutan event lifecycle terbaru, termasuk akhir empty confirmation. Tambahkan kasus ini pada acceptance criteria.

- id: S1-F5
  severity: high
  rule: D12, D13, BR14b
  path: docs/modules/forecast/recommendation-approval/flow.md:20
  evidence: Read-time guard menghasilkan DRAFT ketika WO positif muncul tetapi empty confirmation masih aktif. Submit dapat membuat MAKER aktif. Approval berikutnya gagal karena unique index APPROVER masih ditempati empty confirmation.
  fix: Tetapkan pemulihan confirmation yang tertinggal secara transaksional. Pastikan DRAFT dapat melanjutkan seluruh transisi persetujuan.

- id: S1-F6
  severity: high
  rule: D12, D14, BR7, BR14b
  path: docs/modules/forecast/recommendation-approval/flow.md:23
  evidence: Keanggotaan General WO ditentukan oleh planning group item saat ini (`recommendation-stage.shared.ts:109-137`). Perubahan preferred supplier melalui `item.service.ts:692-757` dapat memindahkan WO tanpa menjalankan WO writer gate. Unit WAITING_APPROVAL menjadi stale, tetapi approve dan reject sama-sama mensyaratkan fingerprint yang cocok. Unit tidak memiliki jalan pemulihan yang valid. Perpindahan WO juga dapat membatalkan kondisi kosong unit tujuan.
  fix: Perlakukan perubahan keanggotaan unit sebagai perubahan lifecycle. Lindungi unit asal dan tujuan. Definisikan pemulihan stage dan confirmation di bawah lock.

- id: S1-F7
  severity: medium
  rule: D12, D14, BR14b
  path: docs/modules/forecast/recommendation-approval/flow.md:82
  evidence: Dua writer WO berbeda dapat memegang SHARED unit lock secara bersamaan dan membaca empty confirmation aktif yang sama. Desain belum menetapkan conditional update untuk memastikan `ended_at`, `ended_by`, dan `end_reason` hanya ditulis sekali.
  fix: Gunakan conditional update terhadap confirmation aktif atau EXCLUSIVE unit lock. Tambahkan pengujian dua writer paralel.

- id: S1-F8
  severity: high
  rule: BR11, D13
  path: docs/modules/forecast/recommendation-approval/README.md:273
  evidence: ASSUMPTION A5 mengubah BR11. Dua WO untuk item dan satuan yang sama menghasilkan satu baris dengan dua alokasi, padahal BR11 menetapkan satu alokasi per baris. Constraint `schema.prisma:2213` mencegah dua baris dengan kombinasi item dan satuan yang sama.
  fix: Minta keputusan bisnis atas penggabungan tersebut. Selaraskan BR11, AC15, model PO line, dan aturan unique index.

- id: S1-F9
  severity: high
  rule: S12, BR9, BR10
  path: docs/modules/forecast/recommendation-approval/flow.md:108
  evidence: Satu supplier dapat memiliki harga item dalam mata uang berbeda. `schema.prisma:5051-5053` menyimpan currency per relasi item-supplier, sedangkan `schema.prisma:2031-2032` menyimpan satu currency dan exchange rate per PO. Grouping berdasarkan supplier saja tidak dapat merepresentasikan kedua harga tersebut.
  fix: Tetapkan aturan grouping untuk kombinasi currency berbeda. Perbarui BR9, preview count, dan acceptance criteria sesuai keputusan pengguna.

- id: S1-F10
  severity: high
  rule: D11, S17, BR11
  path: docs/modules/forecast/recommendation-approval/data.md:62
  evidence: Priority PO line dihitung dari WO saat dibaca. Setelah PO selesai, PPIC dapat merevisi Priority WO. PO historis kemudian menampilkan Priority baru, meskipun BR11 menyatakan line mempertahankan Priority WO saat pembuatan.
  fix: Simpan Priority sebagai snapshot pada alokasi atau model historis yang sesuai. Gunakan snapshot tersebut pada pembacaan PO lama.

- id: S1-F11
  severity: high
  rule: S12, BR15, BR16
  path: docs/modules/forecast/recommendation-approval/flow.md:173
  evidence: ASSUMPTION A7 mengganti perhitungan per alokasi dengan coverage seluruh line dan pembagian pro rata. Misalnya, WO A dan B masing-masing 50 kg, alokasi B dibatalkan 50 kg, dan PO menerima 50 kg. Pembagian pro rata terhadap alokasi awal menghasilkan 25 kg per WO, padahal seluruh kuantitas tersisa berasal dari A. Batas minimum revisi A menjadi salah. Selain itu, `coverage.utils.ts:31-34` mengurangi `legacyMissing`, yang tidak tercantum dalam rumus BR15.
  fix: Putuskan metode atribusi receipt dan settled-missing secara eksplisit. Pastikan perhitungan menghormati cancelled quantity tiap alokasi dan menjaga total kuantitas.

- id: S1-F12
  severity: high
  rule: BR16, AC23, AC23b
  path: docs/modules/forecast/recommendation-approval/api.md:105
  evidence: `rm-forecast.service.ts:290-291` menolak perubahan WO ketika terdapat alokasi apa pun, termasuk alokasi yang seluruhnya selesai. `prodev/work-order/work-order.service.ts:264` juga menolak discard selama alokasi masih ada. Perubahan writer gate dan batas minimum received quantity belum menggantikan guard tersebut. AC23 tidak dapat berjalan melalui writer yang ada.
  fix: Definisikan perubahan guard alokasi untuk setiap WO writer. Pertahankan referensi historis dan tegakkan batas received quantity pada save maupun reset.

- id: S1-F13
  severity: medium
  rule: BR7, BR16
  path: docs/modules/forecast/recommendation-approval/flow.md:50
  evidence: Revise hanya mengakhiri sign-off. WO yang kuantitasnya tidak berubah tetap APPROVED. Primitive `approveWorkOrderWithClient` menolak WO APPROVED pada `rm-work-order.shared.ts:156`. Desain belum menetapkan persetujuan ulang dan snapshot untuk WO tersebut.
  fix: Tentukan transisi status WO saat revise dan cara persetujuan ulang WO yang kuantitasnya tetap.

- id: S1-F14
  severity: high
  rule: S11, D12, T08, BR12, FS10
  path: docs/modules/forecast/recommendation-approval/flow.md:164
  evidence: ASSUMPTION A11 bertentangan dengan S11. Fingerprint hanya memuat isi WO, koreksi, dan Priority. Siklus approve → hapus draft → revise → submit tanpa perubahan isi menghasilkan fingerprint yang sama. Request approve lama dapat menyetujui siklus baru dan membuat Draft PO baru. Unique index aktif tidak melindungi lintas siklus.
  fix: Simpan idempotency key, request hash, dan hasil dalam transaksi approval. Ikat keputusan ke MAKER sign-off tertentu, serta gunakan kembali key ketika hasil request belum pasti.

- id: S1-F15
  severity: high
  rule: D14
  path: docs/modules/forecast/recommendation-approval/flow.md:79
  evidence: Urutan lock approval tidak menyebut supplier row lock. `po.service.ts:1142-1163` mewajibkan supplier sebelum item. Approval yang mengunci item dahulu kemudian memanggil draft core dapat deadlock dengan draft writer yang memegang supplier dan menunggu item.
  fix: Dokumentasikan satu urutan lock global yang mencakup supplier. Ambil seluruh supplier dan item lock dalam urutan deterministik sebelum membuat draft.

- id: S1-F16
  severity: medium
  rule: D09
  path: docs/modules/forecast/recommendation-approval/flow.md:137
  evidence: Desain menyatakan tidak ada N+1, tetapi draft core melakukan pembacaan supplier, item, satuan, dan alokasi untuk setiap draft. Memanggil core tersebut pada setiap supplier menghasilkan query yang bertambah mengikuti jumlah grup.
  fix: Pisahkan pembacaan dan validasi batch lintas grup dari pembuatan draft. Tetapkan juga pembacaan latest ended sign-off secara batch.

- id: S1-F17
  severity: medium
  rule: BR22, D11
  path: docs/modules/forecast/recommendation-approval/data.md:136
  evidence: Carry-over hanya menjaga `recommendation_sign_off_id` untuk pasangan alokasi yang dipertahankan. Replace yang menghapus alokasi menghilangkan hubungan historis Recommendation dengan PO tanpa membuat deletion audit. BR22 kemudian kehilangan jejak PO tersebut.
  fix: Tetapkan apakah pelepasan alokasi diperbolehkan melalui replace. Jika diperbolehkan, simpan riwayat hubungan yang dilepas dan alasan perubahan.

- id: S1-F18
  severity: medium
  rule: BR14
  path: docs/modules/forecast/recommendation-approval/flow.md:48
  evidence: BR14 membatasi bulk empty confirmation pada satu bulan. API menerima array unit dengan periode masing-masing, termasuk melalui `include_empty`. Desain tidak menetapkan validasi periode yang sama.
  fix: Tambahkan validasi periode untuk bulk confirmation dan acceptance criteria bagi request lintas bulan.

- id: S1-F19
  severity: medium
  rule: S01, S05, BR20, BR21
  path: docs/modules/forecast/recommendation-approval/README.md:271
  evidence: ASSUMPTION A3 memberikan akses Kandidat WO melalui permission Purchase lama, sedangkan BR21 dan Q27 menghapus akses Purchase. AC27 tetap membutuhkan akses legacy tersebut.
  fix: Jadikan pengecualian akses LEGACY sebagai aturan bisnis eksplisit. Hubungkan masa berlaku permission dengan definisi penyelesaian cutover.

- id: S1-F20
  severity: medium
  rule: S01, BR3, BR20
  path: docs/modules/forecast/recommendation-approval/README.md:258
  evidence: ASSUMPTION A2 dan A4 mengubah cakupan permission. `prodev/work-order/work-order.route.ts:22,30` masih menggunakan `prodev:manage` untuk WO. `prodev/sign-off/sign-off.route.ts:15-16` juga memerlukannya untuk sign-off lama. Pernyataan bahwa `prodev:manage` hanya mengelola Projection belum konsisten dengan writer dan cutover.
  fix: Konfirmasi permission per sumber WO dan per alur. Perbarui BR3, Actors, API, serta permission matrix.

- id: S1-F21
  severity: medium
  rule: S14, BR18
  path: docs/modules/forecast/recommendation-approval/README.md:277
  evidence: ASSUMPTION A9 memengaruhi aturan persetujuan komersial PO. `approval.service.ts:286-290,317-321` melarang pembuat PO menyetujui atau meminta koreksi atas PO tersebut. Manager SC sebagai `created_by` dapat kehilangan kemampuan koreksi yang diperlukan BR18.
  fix: Konfirmasi identitas pembuat Draft PO dan dampaknya terhadap separation of duties. Tetapkan aktor yang dapat menjalankan BR18.

- id: S1-F22
  severity: medium
  rule: BR19
  path: docs/modules/forecast/recommendation-approval/README.md:278
  evidence: ASSUMPTION A10 menambahkan larangan act-as pada revise. BR19 menetapkan larangan untuk submit, approve, reject, dan confirm empty.
  fix: Konfirmasi perluasan BR19 kepada pengguna. Tambahkan acceptance criteria revise under act-as setelah keputusan disetujui.

- id: S1-F23
  severity: low
  rule: D13
  path: docs/modules/forecast/recommendation-approval/flow.md:230
  evidence: SOP decisions menyebut dua partial unique indexes. Model sebenarnya mempertahankan tiga active-row indexes, menambahkan tiga legacy-unit indexes, dan satu allocation index. README juga belum memiliki SOP decisions sebagaimana diminta.
  fix: Catat seluruh index dan keputusan invariant secara konsisten dalam SOP decisions README.

- id: S1-F24
  severity: low
  rule: "-"
  path: docs/modules/forecast/recommendation-approval/README.md:49
  evidence: Referensi preferred supplier menunjuk `candidates.service.ts:197-205`, sedangkan query yang dimaksud berada pada baris 187–193. Referensi self-approval pada BR21b menunjuk baris 240, sedangkan pemeriksaannya berada pada baris 229–230.
  fix: Perbarui referensi agar sesuai dengan source pada commit yang direview.

Coverage: README lengkap, BR1–BR26 termasuk BR14b dan BR21b, AC, Q1–Q31, A2–A12, `data.md`, `flow.md`, serta bagian terkait pada `api.md` dan `ui.md`. Seluruh model dan enum Prisma yang diwajibkan, dokumen wo-signature, source sign-off dan WO, migration lama, serta katalog SOP backend, frontend, dan aturan UI terkait telah diperiksa. A6 dan A8 konsisten dengan aturan tanggal PO dan delta BR16 yang berlaku. Pemeriksaan mencakup idempotency, race conditions, lock order, N+1, dan penyimpanan riwayat.

Limitations: Review terbatas pada S1. Identitas commit tidak diverifikasi melalui Git sesuai instruksi reviewer. Kesesuaian A12 dengan request asli §11.1 tidak dapat dipastikan karena teks tersebut tidak tersedia. Migrasi belum diimplementasikan, sehingga preservasi data produksi belum dapat diverifikasi secara empiris. Tidak ada file yang diubah, dan tidak ada test atau gate yang dijalankan.

## Slice S2

Verdict: REVISE
Summary: [Certain] Desain transaksi belum konsisten dengan aturan Purchase yang berlaku. Terdapat risiko deadlock, duplikasi pembelian, kesalahan mata uang, dan revisi yang tidak dapat diselesaikan.

Findings:

- id: S2-F1
  severity: high
  rule: S10, S12, BR9, BR10
  path: docs/modules/forecast/recommendation-approval/flow.md:108
  evidence: Grouping hanya berdasarkan supplier dan Priority. Namun, `candidates.service.ts:568` menetapkan satu mata uang per PO. Satu supplier dapat memiliki harga item A dalam USD dan item B dalam IDR. Penggabungan keduanya menghasilkan nilai PO yang salah.
  fix: Tetapkan aturan grouping berdasarkan mata uang dengan persetujuan pengguna. Sesuaikan perhitungan preview dan AC10–AC11.

- id: S2-F2
  severity: high
  rule: D14
  path: docs/modules/forecast/recommendation-approval/flow.md:70
  evidence: Desain mengunci item dan WO sebelum menjalankan core `createDraft`. `po.service.ts:1142-1163` mengunci supplier sebelum item. Approve dapat memegang item X sambil menunggu supplier S, sementara draft create memegang supplier S sambil menunggu item X.
  fix: Tetapkan urutan lock supplier sebelum item untuk seluruh transaksi. Ambil semua lock lintas group secara terurut sebelum penulisan.

- id: S2-F3
  severity: high
  rule: D12, D14, BR5
  path: docs/modules/forecast/recommendation-approval/flow.md:78
  evidence: Submit hanya mengunci WO dan mengambil shared domain lock. `item-supplier.service.ts:268-306` mengubah preferred supplier di bawah item row lock. Submit dapat membaca supplier yang berubah sebelum sign-off tersimpan.
  fix: Kunci item dan supplier terkait sebelum validasi preferred supplier. Baca ulang kondisi tersebut di dalam transaksi.

- id: S2-F4
  severity: high
  rule: S11, T08, BR12, FS12
  path: docs/modules/forecast/recommendation-approval/flow.md:153
  evidence: A11 mengandalkan active sign-off dan fingerprint. Fingerprint pada `data.md:142-145` hanya berisi konten WO. Setelah approve, hapus Draft PO, revise, lalu submit kembali tanpa perubahan qty atau Priority, fingerprint tetap sama. Request approve lama dapat menyetujui siklus baru dan membuat PO baru. Replay juga membaca allocation yang dapat berubah atau terhapus.
  fix: Gunakan `idempotency_key`, request hash, dan hasil awal yang tersimpan dalam transaksi. Ikat approve pada identitas MAKER sign-off yang spesifik.

- id: S2-F5
  severity: high
  rule: D03, BR7, BR11
  path: docs/modules/forecast/recommendation-approval/flow.md:116
  evidence: Langkah 6 menulis Draft PO dan allocation sebelum APPROVER dan WO approval. Allocation membutuhkan FK APPROVER. Selain itu, `po.service.ts:1199-1204` menolak WO yang belum APPROVED.
  fix: Urutkan penulisan menjadi APPROVER sign-off, WO approval, Draft PO, allocation, dan history. Tetapkan validasi internal khusus untuk transaksi tersebut.

- id: S2-F6
  severity: medium
  rule: BR11, BR9
  path: docs/modules/forecast/recommendation-approval/README.md:273
  evidence: A5 mengubah BR11. BR11 menetapkan satu allocation per line dan Priority sesuai WO. A5 mengizinkan beberapa allocation dan menetapkan PRIORITY ketika salah satunya PRIORITY. Product context:221 juga mencatat aturan satu pool PO tanpa split berdasarkan sumber.
  fix: Minta persetujuan eksplisit atas perubahan BR11. Dokumentasikan contoh item yang sama dari General dan Prodev, termasuk Priority berbeda.

- id: S2-F7
  severity: medium
  rule: BR11, BR22, D11
  path: docs/modules/forecast/recommendation-approval/data.md:62
  evidence: Priority PO line diturunkan dari Priority WO saat dibaca. Setelah WO direvisi dan Priority berubah, PO historis ikut menampilkan Priority baru. Hal ini bertentangan dengan ketentuan bahwa line mempertahankan Priority saat dibuat.
  fix: Simpan snapshot Priority pada allocation atau approval history. Gunakan snapshot tersebut untuk membaca PO historis.

- id: S2-F8
  severity: high
  rule: BR26, D14
  path: docs/modules/forecast/recommendation-approval/data.md:137
  evidence: Desain hanya mengecualikan line Recommendation dari pencarian PO lain. `po.service.ts:1878-1883` tetap mengirim seluruh item draft yang sedang disimpan. Draft Recommendation yang sah berdasarkan AC33 dapat gagal saat Purchase menyimpannya kembali karena PO biasa sudah memuat item tersebut. Caller amend memiliki masalah serupa pada `amend.service.ts:176`.
  fix: Terapkan pengecualian pada line yang sedang ditulis dan line pembanding. Pertahankan pemeriksaan S4-1 BR11 untuk line biasa.

- id: S2-F9
  severity: high
  rule: BR17, BR22, BR26, D11
  path: docs/modules/forecast/recommendation-approval/flow.md:203
  evidence: Replace mengatur carry-over untuk pasangan allocation yang dipertahankan. Tidak ada aturan eksplisit untuk allocation Recommendation yang dihilangkan dari request. `po.service.ts:1928-1937` menghapus seluruh allocation dan line sebelum membuat ulang. Penghapusan melalui replace dapat menghilangkan trace dan menghindari alasan wajib BR17.
  fix: Tetapkan apakah allocation Recommendation wajib dipertahankan atau boleh dilepas. Jika boleh dilepas, wajibkan alasan dan simpan audit sebelum menghapusnya.

- id: S2-F10
  severity: medium
  rule: BR20, BR26
  path: docs/modules/forecast/recommendation-approval/flow.md:219
  evidence: `candidates.service.ts:581-582` menggunakan `findMergeDrafts`. `suppliers.service.ts:39-45` dapat memilih Draft PO Recommendation sebagai target Add to PO legacy. `candidates.service.ts:618-630` kemudian menambah quantity atau allocation. Desain belum menetapkan aturan pencampuran kedua alur ini.
  fix: Putuskan kelayakan Draft PO Recommendation sebagai target merge legacy. Selaraskan pencarian kandidat, validasi replace, dan pengecualian BR26.

- id: S2-F11
  severity: high
  rule: BR15, BR16, S12
  path: docs/modules/forecast/recommendation-approval/flow.md:173
  evidence: A7 mengubah perhitungan per allocation menjadi per PO line. Contoh dua WO masing-masing 50 kg, allocation WO A dibatalkan seluruhnya, WO B menerima 50 kg. Pembagian pro rata berdasarkan allocation awal menghasilkan received 25 kg untuk setiap WO. Floor revisi kedua WO menjadi salah.
  fix: Tetapkan atribusi received berdasarkan allocation aktif setelah cancellation. Tentukan penanganan manual quantity, over-receipt, dan pembulatan dengan persetujuan pengguna.

- id: S2-F12
  severity: high
  rule: BR15, BR16, D07
  path: docs/modules/forecast/recommendation-approval/flow.md:174
  evidence: `coverage.ts:61-67` menghitung coverage dalam satuan PO dan juga mengurangi `legacy_missing_qty`. BR15 memakai allocated − cancelled − received dalam satuan WO. Sebuah line dapat memakai ROLL setelah perubahan unit, sedangkan allocation tetap memakai PCS.
  fix: Gunakan konversi unit yang tersimpan pada PO line. Tetapkan perlakuan missing quantity sesuai BR15 dan uji hasilnya.

- id: S2-F13
  severity: high
  rule: D12, D14, BR15
  path: docs/modules/forecast/recommendation-approval/flow.md:81
  evidence: Revise hanya mengunci unit dan WO. Koreksi hitung QC dapat mengurangi coverage melalui `incoming-count-posting.shared.ts:401-435`. PO yang dianggap selesai dapat kembali memiliki open quantity setelah pemeriksaan revise.
  fix: Sinkronkan pemeriksaan revise dengan perubahan coverage PO. Tetapkan perlakuan terhadap PO yang kembali terbuka selama siklus revisi.

- id: S2-F14
  severity: high
  rule: BR16, D12
  path: docs/modules/forecast/recommendation-approval/flow.md:50
  evidence: Revise hanya mengakhiri sign-off. `rm-forecast.service.ts:290-291` menolak perubahan WO dengan allocation apa pun. `prodev/work-order.service.ts:145` menolak WO APPROVED. Dengan implementasi yang ada, skenario AC23 tidak dapat dijalankan meskipun unit sudah REVISION_REQUIRED.
  fix: Definisikan transisi status WO saat revise. Perbarui seluruh writer terkait agar mengizinkan perubahan yang memenuhi floor received serta mempertahankan allocation historis.

- id: S2-F15
  severity: high
  rule: S14, BR18
  path: docs/modules/forecast/recommendation-approval/flow.md:126
  evidence: A9 menetapkan Manager SC sebagai `created_by`. `approval.service.ts:285-291` melarang pembuat menyetujui PO. Baris 316–322 juga melarang pembuat meminta koreksi. Bila Manager SC merupakan satu-satunya pemegang permission approve, PO yang PENDING_APPROVAL tidak dapat mengikuti BR18.
  fix: Putuskan siapa yang dapat menjalankan commercial approval dan correction request. Pertahankan identitas pembuat yang sebenarnya dan aturan separation of duties Purchase.

- id: S2-F16
  severity: medium
  rule: D14
  path: docs/modules/forecast/recommendation-approval/flow.md:83
  evidence: Replace saat ini hanya mengambil unit lock untuk WO yang terdapat dalam request (`po.service.ts:1806`). Delete mengambil PO lock langsung (`deleted-draft.service.ts:125`) tanpa unit lock. Klaim bahwa kedua operasi menggunakan unit lock belum sesuai kode.
  fix: Dokumentasikan cara memperoleh seluruh unit lock lama dan baru sebelum PO lock. Validasi kembali kumpulan allocation setelah lock diperoleh.

- id: S2-F17
  severity: medium
  rule: D09, S22
  path: docs/modules/forecast/recommendation-approval/flow.md:137
  evidence: Batas 200 unit tidak membatasi jumlah WO, supplier, line, atau allocation. Pemanggilan core `createDraft` per group tetap menghasilkan query per group. `po.schema.ts:131,193` juga membatasi allocation per line dan line per PO hingga 100. Satu hasil approve dapat melebihi batas penyuntingan PO.
  fix: Tetapkan batas efektif transaksi dan aturan group yang melampaui kapasitas PO. Lakukan pembacaan serta penulisan seluruh group secara set-based.

- id: S2-F18
  severity: medium
  rule: BR9, AC11
  path: docs/modules/forecast/recommendation-approval/ui.md:259
  evidence: BR9 mendukung penggabungan lintas bulan. Sheet hanya menampilkan satu bulan, dengan selection dari tabel bulan tersebut. Tidak ada mekanisme yang ditentukan untuk membawa selection lintas bulan ke approve.
  fix: Definisikan selection lintas bulan atau konfirmasi perubahan cakupan BR9 kepada pengguna.

- id: S2-F19
  severity: medium
  rule: BR8, BR9
  path: docs/modules/forecast/recommendation-approval/ui.md:182
  evidence: API approve memiliki `include_empty`, tetapi dialog approve tidak menyediakan pilihan tersebut. AC9 membutuhkan unit kosong yang ikut dikonfirmasi. Selain itu, preview dapat menghasilkan jumlah group berbeda dari hasil klasifikasi transaksi.
  fix: Definisikan pengiriman `include_empty` dan perilaku ketika jumlah group berubah setelah preview.

- id: S2-F20
  severity: medium
  rule: BR25, S02, D17
  path: docs/modules/forecast/recommendation-approval/flow.md:122
  evidence: Desain menulis `PO_ALLOCATED` saat menghasilkan Draft PO. `approval.service.ts:88-109` kembali menulis event tersebut saat commercial approval. Satu allocation menghasilkan dua event dengan makna yang sama.
  fix: Tetapkan satu waktu pencatatan `PO_ALLOCATED`. Sesuaikan writer dan pembaca history Purchase agar event tidak terduplikasi.

- id: S2-F21
  severity: medium
  rule: BR18, T01
  path: docs/modules/forecast/recommendation-approval/README.md:177
  evidence: AC21–AC24 menguji Draft PO, deletion, dan partial receipt. Tidak ada AC yang menguji PENDING_APPROVAL → correction request → DRAFT → delete dengan alasan → revise.
  fix: Tambahkan AC end-to-end untuk BR18, termasuk penolakan aktor yang melanggar separation of duties.

- id: S2-F22
  severity: medium
  rule: BR19
  path: docs/modules/forecast/recommendation-approval/README.md:278
  evidence: A10 menambah Revise ke daftar tindakan yang dilarang saat act-as. BR19 hanya menyebut submit, approve, reject, dan confirm empty.
  fix: Konfirmasikan perluasan BR19 kepada pengguna dan tambahkan AC Revise under act-as.

- id: S2-F23
  severity: low
  rule: -
  path: docs/modules/forecast/recommendation-approval/README.md:49
  evidence: Referensi `candidates.service.ts:197-205` berisi period dan WO locking. Validasi preferred supplier berada pada baris 187–193. Referensi BR21b pada baris 144 menunjuk baris 240, sedangkan pemeriksaan self-approval berada pada baris 229–230.
  fix: Koreksi referensi kode agar temuan Codebase findings dan BR dapat diverifikasi langsung.

Coverage: README BR1–BR26, BR14b, BR21b, AC, Q1–Q31, dan asumsi A2–A12. Bagian terkait S2 pada `flow.md`, `data.md`, `api.md`, dan `ui.md`. Seluruh source file wajib pada bagian yang relevan, serta caller amend, supplier comparison, WO writer, fingerprint, dan QC coverage. Katalog backend, frontend, serta aturan UI yang relevan telah diperiksa. A6 sesuai aturan tanggal PO yang berlaku. A8 sesuai perhitungan selisih yang disetujui pada Q20.

Limitations: Review terbatas pada desain S2 dan isi checkout yang tersedia. SHA `0286eaffbe` tidak diverifikasi secara independen karena larangan menjalankan git. Teks asli request §11.1 tidak tersedia untuk memverifikasi A12. Tidak ada file yang diubah. Tidak ada test atau gate yang dijalankan.

## Slice S3

Verdict: REVISE

Summary: **[Certain]** Desain belum mengunci kontrak API, otorisasi, dan idempotensi untuk pembuatan Draft PO. Beberapa keputusan RBAC juga bertentangan dengan route yang ada dan aturan bisnis README.

Findings:

- id: S3-F1
  severity: high
  rule: S11, T08, FS12, BR12
  path: docs/modules/forecast/recommendation-approval/flow.md:153–169
  evidence: A11 mengandalkan unique index pada sign-off aktif. Setelah revise, PPIC dapat mengajukan kembali WO dengan quantity dan Priority yang sama. Fingerprint tetap sama karena `data.md:140–145` hanya menambahkan Priority pada tuple konten. Request approve lama dapat menyetujui siklus baru dan membuat Draft PO.
  fix: Gunakan `idempotency_key`, request hash, dan hasil transaksi tersimpan. Kaitkan persetujuan dengan ID sign-off level 1 yang spesifik. Tambahkan pengujian replay setelah revisi.

- id: S3-F2
  severity: high
  rule: S01, S05, BR3, BR19
  path: docs/modules/forecast/recommendation-approval/api.md:29–35
  evidence: A2 dan A4 belum menyelesaikan otorisasi perubahan quantity Prodev. Endpoint upsert dan discard masih menggunakan `prodev:manage` pada `apps/api/src/modules/application/prodev/work-order/work-order.route.ts:22,30`. Koreksi Prodev juga menggunakan key tersebut. PPIC dengan dua key Forecast dapat gagal mengedit WO Prodev. Pemegang `prodev:manage` dapat mengedit WO tanpa key yang ditetapkan untuk PPIC.
  fix: Putuskan permission quantity, discard, dan koreksi Prodev secara eksplisit. Pertahankan akses legacy sesuai BR20. Selaraskan registry, API, dan permission matrix.

- id: S3-F3
  severity: high
  rule: S05, OWASP API1
  path: docs/modules/forecast/recommendation-approval/api.md:55–65
  evidence: Endpoint unit read memeriksa permission berdasarkan scope. `ui.md:284–285` juga menyembunyikan Projection jika pengguna tidak memiliki `prodev:read`. Namun, endpoint mutation dan preview hanya mensyaratkan key submit atau approve. Pengguna dapat mengirim ID Projection yang tersembunyi langsung ke endpoint.
  fix: Tetapkan apakah key submit dan approve mencakup seluruh scope. Terapkan keputusan tersebut secara konsisten pada list, detail, preview, dan mutation.

- id: S3-F4
  severity: high
  rule: S05, S10, OWASP API1
  path: docs/modules/forecast/recommendation-approval/api.md:59
  evidence: Request Priority menerima `unit` dan daftar `work_order_id` secara terpisah. Desain belum mewajibkan verifikasi bahwa setiap WO memang anggota unit tersebut. Request dapat menyebut unit DRAFT sambil membawa ID WO dari unit WAITING_APPROVAL.
  fix: Verifikasi keanggotaan setiap WO dan version setelah lock. Tolak ID lintas unit. Tambahkan abuse case untuk manipulasi hubungan tersebut.

- id: S3-F5
  severity: high
  rule: S10, S12, BR9, BR10
  path: docs/modules/forecast/recommendation-approval/flow.md:108–114,146–148
  evidence: Grouping menghasilkan satu PO per supplier. Harga dan currency berasal dari masing-masing `item_suppliers`. Model PO hanya memiliki satu currency, sebagaimana `packages/shared/src/purchase/po/po.schema.ts:600`. Supplier dengan dua item berharga dalam currency berbeda menghasilkan PO dengan interpretasi harga ambigu. Core `createDraft` juga menjalankan `syncMasterPrices` pada `po.service.ts:1508`.
  fix: Putuskan aturan currency campuran. Kunci sumber currency, konversi, dan grouping. Pastikan approve otomatis tidak mengubah master price sebagai efek samping.

- id: S3-F6
  severity: high
  rule: S01, S14, BR18
  path: docs/modules/forecast/recommendation-approval/flow.md:126–129
  evidence: A9 menetapkan Manager SC sebagai pembuat Draft PO. `apps/api/src/modules/application/purchase/po/approval/approval.service.ts:285–290,316–321` melarang pembuat atau pengaju PO menyetujui dan meminta koreksi PO tersebut. Manager SC yang juga memegang permission approval Purchase akan ditolak.
  fix: Konfirmasi perubahan tanggung jawab A9 sebelum desain disetujui. Dokumentasikan aktor approval Purchase yang tetap sah dan pertahankan kontrol separation of duties.

- id: S3-F7
  severity: high
  rule: D12–D14, BR15, BR16
  path: docs/modules/forecast/recommendation-approval/flow.md:76–83
  evidence: Lock revision hanya mencakup unit dan WO. BR15 bergantung pada status PO, allocation, cancellation, dan received quantity. Desain belum membuktikan seluruh writer yang mengubah data tersebut mengikuti lock yang sama. Lock order juga tidak menyebut supplier row, padahal core `createDraft` menguncinya sebelum item dan WO pada `po.service.ts:1429–1435`.
  fix: Dokumentasikan semua writer atas allocation dan received quantity. Tetapkan urutan lock bersama dan uji race antara revision dengan perubahan PO atau penerimaan.

- id: S3-F8
  severity: medium
  rule: H06
  path: docs/modules/forecast/recommendation-approval/api.md:100–111
  evidence: Desain menyatakan penambahan `source_units[]` dan `priority` pada setiap PO line bersifat additive. `PurchaseOrderItemResponseSchema` pada `packages/shared/src/purchase/po/po.schema.ts:390–424` menggunakan `.strict()`. Klien lama yang memvalidasi response tersebut akan menolak field baru.
  fix: Gunakan field detail pada level PO yang dipetakan berdasarkan item slug, mengikuti `item_quantities` dan `item_extras` yang tersedia.

- id: S3-F9
  severity: medium
  rule: S01, BR21, AC28b
  path: docs/modules/forecast/recommendation-approval/api.md:109
  evidence: A3 mengizinkan seluruh pemegang candidate key lama membaca Kandidat WO. BR21 dan Q27 menghapus akses Purchase. Pengecualian BR20 diperlukan untuk penyelesaian legacy, tetapi batas akses dan kondisi akhir pengecualian belum ditetapkan. Endpoint supplier candidates masih memakai purchase read key pada `candidates.route.ts:57,64,71`.
  fix: Tegaskan pengecualian A3 pada BR21. Definisikan permission setiap endpoint kandidat lama, termasuk supplier lookup, serta scope unit legacy.

- id: S3-F10
  severity: medium
  rule: S01, FS01, BR21
  path: docs/modules/forecast/recommendation-approval/ui.md:287–299
  evidence: Route `/purchase/po` mensyaratkan permission Purchase melalui `requirePurchaseOrderListCategory`. Komponen `apps/web/src/features/purchase/po/components/index.tsx:83–89,183–193` menentukan kategori dan menampilkan Kandidat WO berdasarkan purchase read key. PPIC dengan key Forecast saja tidak memiliki kategori untuk membuka tabel.
  fix: Definisikan guard khusus tab `wo` dan pilihan kategorinya. Pertahankan guard Purchase untuk tab dan detail PO lainnya.

- id: S3-F11
  severity: medium
  rule: S01, BR20
  path: docs/modules/forecast/recommendation-approval/flow.md:188–197
  evidence: Flow menyebut tiga key kandidat akan dihentikan. API menyebut enam key, sesuai registry `permissions.ts:161–162,173–174,188–189`. Kondisi “last legacy unit ends” juga tidak terdefinisi. Legacy unit tidak pernah berpindah flow dan masih dapat memiliki sign-off aktif.
  fix: Definisikan kriteria penyelesaian cutover yang terukur. Sebutkan keenam key, route, UI, dan grant RBAC yang akan dihentikan.

- id: S3-F12
  severity: medium
  rule: S01, S14
  path: docs/modules/forecast/recommendation-approval/api.md:41–42
  evidence: Desain menyatakan `db:seed:rbac` memberikan dua key kepada posisi PPIC dan Manager SC. `apps/api/prisma/seed-data/rbac.ts:3–4,33–40,79–87` menunjukkan seed generik yang tidak mengubah role yang sudah ada. Permission berada pada Role, bukan Position. Pemberian kedua key kepada kedua aktor juga bertentangan dengan permission matrix.
  fix: Dokumentasikan provisioning key melalui editor RBAC atau mekanisme deployment yang eksplisit. Berikan submit kepada PPIC dan approve kepada Manager SC sesuai keputusan pengguna.

- id: S3-F13
  severity: medium
  rule: H01, BR8
  path: docs/modules/forecast/recommendation-approval/api.md:53–96
  evidence: Request preview tidak memiliki bentuk body yang jelas. Kontrak response reject, confirm-empty, submit, revise, dan Priority belum ditentukan. Enum `result` dan `cause`, identitas unit pada hasil, serta arti count untuk `ALREADY_APPROVED` juga belum lengkap.
  fix: Tetapkan bentuk request dan response setiap endpoint. Gunakan enum hasil dan kode kegagalan stabil dari `@erp/shared`. Definisikan count untuk hasil baru, replay, dan skipped.

- id: S3-F14
  severity: medium
  rule: H01, FT02, BR8, BR14
  path: docs/modules/forecast/recommendation-approval/ui.md:177–182,212–215,272–280
  evidence: UI approve tidak mengirim `include_empty`, padahal API mensyaratkannya dan AC9 memerlukan konfirmasi unit kosong. UI reject tidak menyebut fingerprint. Response daftar unit juga tidak menjamin fingerprint atau `empty`, padahal kedua field diperlukan untuk menjalankan bulk action.
  fix: Lengkapi kontrak daftar unit dan payload dialog. Tetapkan cara pengguna memasukkan unit kosong ke bulk approve. Tambahkan pengujian AC9 melalui alur UI.

- id: S3-F15
  severity: medium
  rule: BR5, BR7, BR24
  path: docs/modules/forecast/recommendation-approval/api.md:129
  evidence: Submit dapat berhasil menggunakan supplier yang valid. Supplier dapat berubah sebelum approve. `flow.md:101–102` memeriksa ulang supplier, tetapi error `RECOMMENDATION_SUPPLIER_MISSING` hanya mendokumentasikan submit. UI hanya menetapkan tindakan supplier yang hilang sebagai blocker Ajukan.
  fix: Dokumentasikan error supplier pada approve dan preview. Tentukan cause, owner, action, dan status untuk request tunggal serta bulk.

- id: S3-F16
  severity: medium
  rule: S15, S22, OWASP API4
  path: docs/modules/forecast/recommendation-approval/flow.md:137–138
  evidence: Batas 200 unit tidak membatasi jumlah WO, supplier, PO line, atau biaya transaksi. Endpoint `GET /units` juga memuat semua Projection terbuka. Global rate limiter pada `apps/api/src/app.ts:99–110` mengizinkan 100 request per 15 detik di production. Tidak ada batas khusus untuk bulk approval yang mahal.
  fix: Tetapkan batas total WO dan line per request, body size, batas baca daftar unit, rate limit bulk, dan response 413/429. Definisikan perilaku approve-all ketika jumlah unit melebihi batas.

- id: S3-F17
  severity: medium
  rule: D09, S02, BR25
  path: docs/modules/forecast/recommendation-approval/flow.md:65–66,116–124
  evidence: Satu log per unit dan penggunaan core `createDraft` per supplier berpotensi menjalankan query berulang. Core tersebut melakukan beberapa query untuk setiap draft. Primitive batch log sudah tersedia pada `apps/api/src/lib/activity-logger.ts:86–105`. Selain itu, description log dipotong hingga 255 karakter pada baris 36–38, sedangkan BR13 mengizinkan reason 500 karakter.
  fix: Definisikan batch read/write lintas unit dan supplier. Gunakan `logActivities`. Simpan reason lengkap dan referensi dokumen pada domain history.

- id: S3-F18
  severity: medium
  rule: BR21, BR22
  path: docs/modules/forecast/recommendation-approval/ui.md:287–295
  evidence: Kandidat WO dirancang sebagai tampilan total pembelian dengan field kandidat yang ada. `candidates.service.ts:327–330,365–368` menghapus WO yang telah teralokasi penuh. Setelah approval otomatis, WO tersebut justru menghilang dari sumber data yang hendak menunjukkan total pembelian.
  fix: Definisikan arti total pembelian dan sumber datanya. Sediakan agregat WO dan allocation yang sesuai, termasuk WO yang telah teralokasi penuh jika total membutuhkannya.

- id: S3-F19
  severity: medium
  rule: T02, T07, T11, BR19
  path: docs/modules/forecast/recommendation-approval/README.md:182–206
  evidence: AC25, AC26, dan AB4 hanya menguji otorisasi approve. Belum ada cakupan eksplisit 401/403 bagi seluruh endpoint baru dan endpoint legacy dengan permission berubah. Penolakan act-as untuk submit, reject, confirm-empty, dan revise juga belum memiliki AC.
  fix: Tambahkan matriks pengujian per endpoint untuk autentikasi, permission, scope, dan act-as. Sertakan pengujian duplicate unit dalam bulk request dan race lintas tindakan.

- id: S3-F20
  severity: medium
  rule: BR19
  path: docs/modules/forecast/recommendation-approval/README.md:278
  evidence: A10 memperluas larangan act-as ke tindakan revise. BR19 hanya menyebut submit, approve, reject, dan confirm empty. API dan permission matrix sudah menerapkan perluasan tersebut.
  fix: Konfirmasi A10 sebagai keputusan bisnis. Perbarui BR19 dan AC terkait setelah keputusan dikunci.

- id: S3-F21
  severity: medium
  rule: BR11, BR16, BR24
  path: docs/modules/forecast/recommendation-approval/README.md:273–280
  evidence: A5 mengubah satu allocation per line menjadi beberapa allocation. A7 menetapkan atribusi received quantity secara pro rata. A12 menetapkan pemilik tindakan blocking tanpa sumber request §11.1. Ketiganya memengaruhi perilaku bisnis dan output API.
  fix: Konfirmasi A5, A7, dan A12 secara eksplisit. Perbarui BR dan AC untuk allocation gabungan, batas quantity revision, dan tanggung jawab setiap blocker.

- id: S3-F22
  severity: low
  rule: -
  path: docs/modules/forecast/recommendation-approval/README.md:49–50,144
  evidence: Referensi `candidates.service.ts:197–205` tidak menunjuk pemeriksaan preferred supplier. Pemeriksaan sebenarnya berada pada baris 186–193. Larangan self-approval Prodev berada pada baris 229–230, bukan baris 240.
  fix: Koreksi referensi pada README dan dokumen turunannya. Referensi `ConflictError` pada `api.md:133` juga perlu diperbaiki karena baris yang dikutip mengembalikan kode hasil bulk.

Coverage: README dibaca lengkap, termasuk BR1–BR26, BR14b, BR21b, seluruh AC, Q1–Q31, A2–A12, dan AB1–AB6. API, UI, data, flow, permission registry, ketiga route wajib, serta sumber pendukung diperiksa. Katalog backend, frontend, dan Screen Patterns `docs/DESIGN.md` diterapkan. A6 sesuai aturan tanggal PO yang tersedia. A8 konsisten dengan perhitungan delta BR16, sehingga perlu dikonfirmasi pada start bundle. Seluruh endpoint baru memiliki konsumen pada desain UI. Permission matrix tidak memiliki sel kosong.

Limitations: SHA `0286eaffbe` tidak diverifikasi secara independen karena Git dilarang. Review menggunakan isi workspace yang tersedia. Request bisnis asli §11.1 tidak tersedia di repository. Tidak ada file yang diubah, dan tidak ada test atau gate yang dijalankan.

## Slice S4

Verdict: REVISE

Summary: [Certain] Desain memenuhi Q30 dengan mempertahankan layar yang ada. Namun, alur persetujuan massal, pemulihan kegagalan, kontrol akses, dan beberapa indikator pemblokiran belum konsisten dengan business rules.

Findings:
- id: S4-F1
  severity: high
  rule: BR12, S11, FS10, DS-M07
  path: docs/modules/forecast/recommendation-approval/flow.md:153
  evidence: A11 mengandalkan status dan indeks unik untuk keamanan pengiriman ulang. Setelah revisi dan pengajuan ulang tanpa perubahan kuantitas atau Priority, fingerprint dapat tetap sama. Permintaan persetujuan lama dapat menyetujui pengajuan baru. Fingerprint hanya berasal dari isi unit menurut `data.md:142-145`.
  fix: Simpan idempotency key, request hash, hasil pertama, dan identitas pengajuan yang disetujui.

- id: S4-F2
  severity: high
  rule: BR21, FS01
  path: docs/modules/forecast/recommendation-approval/ui.md:298
  evidence: PPIC dengan `forecast:rm:submit` dapat membaca Kandidat WO menurut desain. Namun, `po-capability-guard.tsx:120-134` dan `purchase/po/components/index.tsx:83-89` masih mensyaratkan permission pembacaan PO.
  fix: Definisikan guard dan pemilihan kategori khusus tab WO. Pertahankan permission Purchase untuk tab dokumen PO.

- id: S4-F3
  severity: high
  rule: BR7, BR20, BR21
  path: docs/modules/forecast/recommendation-approval/ui.md:129
  evidence: Desain hanya menambah kolom, filter, dan menu Priority. `recommendation-work-order-panel.tsx:129-172` masih menyediakan persetujuan dan koreksi individual. `planning-toolbar.tsx:23` masih merender aksi bulk approval lama. Endpoint Forecast RM terkait tersedia pada `rm-forecast.route.ts:113-134`.
  fix: Batasi seluruh aksi persetujuan dan koreksi individual berdasarkan `flow`. Dokumentasikan penyesuaian endpoint Forecast RM terkait.

- id: S4-F4
  severity: medium
  rule: BR8, BR14, AC9
  path: docs/modules/forecast/recommendation-approval/ui.md:277
  evidence: Setujui hanya mengambil unit WAITING_APPROVAL atau tab Siap. Dialog Setujui tidak menyediakan `include_empty`, meskipun `api.md:65` menerima parameter tersebut. Skenario AC9 juga memerlukan hasil unit DRAFT yang dilewati.
  fix: Tentukan cakupan seleksi, pilihan menyertakan unit kosong, dan cara menampilkan unit yang dilewati.

- id: S4-F5
  severity: medium
  rule: BR9, Q29
  path: docs/modules/forecast/recommendation-approval/ui.md:259
  evidence: Sheet hanya memuat satu bulan. BR9 menetapkan pengelompokan lintas bulan dalam satu persetujuan. Pengguna belum memiliki cara memilih unit Januari dan Februari dalam tindakan yang sama.
  fix: Sediakan mekanisme seleksi lintas bulan dalam Sheet atau klarifikasi batas pengelompokan bersama pengguna.

- id: S4-F6
  severity: medium
  rule: BR7, BR13, FD01
  path: docs/modules/forecast/recommendation-approval/api.md:58
  evidence: Respons daftar unit untuk Sheet belum menetapkan fingerprint dan `empty`. Kedua field diperlukan untuk persetujuan, penolakan, serta seleksi konfirmasi kosong. Selain itu, `ui.md:215` hanya menyebut pengiriman unit dan alasan untuk Tolak.
  fix: Lengkapi kontrak respons Sheet dan payload setiap tindakan sesuai kebutuhan layar.

- id: S4-F7
  severity: medium
  rule: BR24, DS-O03, DS-G05
  path: docs/modules/forecast/recommendation-approval/ui.md:274
  evidence: Sheet hanya menampilkan penyebab pertama dari `blockers[]`. BR24 mewajibkan penyebab, pemilik, dan tindakan. Alasan tombol bulk yang dinonaktifkan juga belum ditentukan pada baris 282.
  fix: Tampilkan ketiga informasi untuk setiap unit terblokir dan alasan setiap tombol bulk yang dinonaktifkan.

- id: S4-F8
  severity: medium
  rule: BR4, BR7, BR13, BR24
  path: docs/modules/forecast/recommendation-approval/ui.md:332
  evidence: Indikator isi berubah mengarahkan PPIC untuk mengajukan ulang. Unit tetap WAITING_APPROVAL menurut `flow.md:23-24`, sedangkan Ajukan hanya tersedia pada DRAFT atau REVISION_REQUIRED.
  fix: Tetapkan transisi pemulihan unit dengan fingerprint kedaluwarsa dan tampilkan tindakan yang dapat dijalankan pemegang permission.

- id: S4-F9
  severity: medium
  rule: BR14b, AC20b
  path: docs/modules/forecast/recommendation-approval/flow.md:17
  evidence: Unit yang pernah ditolak dapat menjadi CONFIRMED_EMPTY. Setelah WO baru dibuat, riwayat MAKER yang berstatus REJECTED masih memenuhi kondisi REVISION_REQUIRED. AC20b membutuhkan DRAFT.
  fix: Sesuaikan prioritas komputasi status berdasarkan kejadian terakhir, termasuk `EMPTY_ENDED`.

- id: S4-F10
  severity: medium
  rule: BR19, BR21b, S01
  path: docs/modules/forecast/recommendation-approval/README.md:258
  evidence: A2 dan A4 mengubah pembagian izin pada BR3 dan Q28. Prodev masih menggunakan `prodev:manage` untuk menyimpan WO pada `prodev/work-order/work-order.route.ts:20-34`. Matriks UI menggabungkan pengaturan Priority dan edit kuantitas dengan permission Forecast.
  fix: Tentukan permission terpisah untuk edit WO, Priority, dan persetujuan pada masing-masing layar. Konfirmasikan perubahan hak akses kepada pengguna.

- id: S4-F11
  severity: medium
  rule: BR1, BR8, AC28c
  path: docs/modules/forecast/recommendation-approval/ui.md:284
  evidence: Manager SC memperoleh `forecast:rm:approve`, tetapi Sheet menyembunyikan Projection tanpa `prodev:read`. README menetapkan scope Manager SC mencakup semua unit. Seed pada `api.md:41-42` hanya menetapkan kedua key baru.
  fix: Tetapkan kebutuhan `prodev:read` secara eksplisit beserta aturan scope dan pemberian permission.

- id: S4-F12
  severity: medium
  rule: BR20, BR21, Q27
  path: docs/modules/forecast/recommendation-approval/README.md:271
  evidence: A3 mempertahankan akses Purchase ke Kandidat WO untuk unit lama. Hal tersebut diperlukan oleh AC27, tetapi merupakan pengecualian terhadap BR21 dan Q27.
  fix: Masukkan pengecualian cutover tersebut ke BR21 dan konfirmasikan kepada pengguna.

- id: S4-F13
  severity: medium
  rule: BR21, FD09
  path: docs/modules/forecast/recommendation-approval/ui.md:295
  evidence: Kandidat WO akan menggunakan field dan total lama. `candidates.service.ts:363-368` menghilangkan WO yang seluruh kuantitasnya telah dialokasikan. Setelah persetujuan otomatis, WO tersebut hilang dari tampilan total pembelian.
  fix: Definisikan total pembelian yang diperlukan PPIC dan Manager SC, termasuk WO yang telah dialokasikan. Tetapkan agregasi backend sesuai definisi tersebut.

- id: S4-F14
  severity: medium
  rule: BR22, AC29
  path: docs/modules/forecast/recommendation-approval/ui.md:122
  evidence: Kolom `po_number` diperlakukan sebagai tautan, tetapi Draft PO dapat belum memiliki nomor. Kontrak respons belum menetapkan `po_slug` untuk baris alokasi. AC29 mengharuskan setiap WO menampilkan nomor PO.
  fix: Tetapkan identitas Draft PO yang stabil, slug, label saat nomor belum tersedia, dan aturan permission untuk tautan.

- id: S4-F15
  severity: medium
  rule: BR22, BR25
  path: docs/modules/forecast/recommendation-approval/api.md:57
  evidence: Endpoint Riwayat hanya menyebut sign-off dan Draft PO yang dihapus. Riwayat perubahan kuantitas, Priority, persetujuan WO, dan alokasi belum tercakup, padahal BR22 meminta riwayat aktivitas unit.
  fix: Definisikan jenis kejadian, sumber data, referensi dokumen, dan pengurutan riwayat.

- id: S4-F16
  severity: medium
  rule: BR11, BR16, S12
  path: docs/modules/forecast/recommendation-approval/README.md:273
  evidence: A5 mengubah kewajiban satu alokasi per baris dan Priority masing-masing WO pada BR11. A7 kemudian mengubah dasar batas kuantitas revisi BR16 menggunakan penerimaan pro rata. Contoh: dua WO masing-masing 40 kg, satu PRIORITY, digabung dan diterima 40 kg. Sistem menganggap masing-masing WO menerima 20 kg tanpa bukti penerimaan per WO.
  fix: Konfirmasikan kedua perubahan business rule. Tetapkan representasi Priority dan penerimaan setiap alokasi pada trace unit.

- id: S4-F17
  severity: medium
  rule: BR11, BR22
  path: docs/modules/forecast/recommendation-approval/data.md:62
  evidence: Priority baris PO diturunkan dari WO yang masih dapat direvisi. Jika WO PRIORITY diubah menjadi NON_PRIORITY setelah PO selesai, Priority PO historis dapat ikut berubah.
  fix: Simpan Priority saat persetujuan atau gunakan snapshot alokasi yang tidak berubah.

- id: S4-F18
  severity: medium
  rule: BR18, S14
  path: docs/modules/forecast/recommendation-approval/README.md:277
  evidence: A9 menetapkan Manager SC sebagai pembuat Draft PO. `approval.service.ts:285-290` dan `:316-321` melarang pembuat PO menyetujui atau meminta koreksi PO tersebut. Desain menyerahkan dampaknya kepada plan.
  fix: Konfirmasikan pemisahan tugas pada DESIGN dan tentukan pemegang permission yang dapat menyelesaikan koreksi PO.

- id: S4-F19
  severity: medium
  rule: BR19
  path: docs/modules/forecast/recommendation-approval/README.md:278
  evidence: A10 memperluas larangan act-as ke Mulai Revisi. BR19 hanya menetapkan larangan untuk submit, approve, reject, dan confirm empty.
  fix: Konfirmasikan perluasan aturan dan perbarui BR19 serta acceptance criteria.

- id: S4-F20
  severity: medium
  rule: BR24, DS-W03
  path: docs/modules/forecast/recommendation-approval/ui.md:323
  evidence: A12 menetapkan pemilik penyelesaian masalah tanpa sumber request §11.1. Peran Forecast admin dan Admin kurs belum didefinisikan pada matriks. Supplier yang hilang setelah submit juga dapat memblokir persetujuan menurut `flow.md:101-102`, tetapi tabel indikator hanya mencantumkannya untuk Ajukan.
  fix: Konfirmasikan pemilik berdasarkan permission aktual. Lengkapi indikator untuk setiap tahap yang dapat terblokir.

- id: S4-F21
  severity: medium
  rule: DS-B01, DS-B03
  path: docs/modules/forecast/recommendation-approval/ui.md:29
  evidence: Desain menambahkan Ajukan sebagai primary action, tetapi layar Prodev masih memiliki Buat Draft WO (`prodev/components/recommendation/index.tsx:95-98`). Discontinue juga memiliki tombol success Simpan Work Order (`material-tab.tsx:111-114`).
  fix: Tetapkan hierarki seluruh aksi yang ada pada setiap layar dan tahap persetujuan.

- id: S4-F22
  severity: medium
  rule: BR14, BR23
  path: docs/modules/forecast/recommendation-approval/ui.md:312
  evidence: Print harus menampilkan konfirmasi kosong. Tombol Print PDF RM saat ini dinonaktifkan ketika `forecasts` kosong pada `forecast/rm/components/index.tsx:222`.
  fix: Pastikan dokumen CONFIRMED_EMPTY dapat dicetak walaupun tabel tidak memiliki baris.

- id: S4-F23
  severity: medium
  rule: BR3, AC31, DS-O03
  path: docs/modules/forecast/recommendation-approval/ui.md:140
  evidence: Desain belum menetapkan perubahan terhadap kontrol penguncian WO yang ada. Ketiga layar menggunakan helper `unit-stage.ts:13`, yang hanya mengenali DIAJUKAN dan DIRILIS. Petunjuk lama meminta pembatalan tanda tangan, tindakan yang tidak tersedia pada alur baru.
  fix: Gunakan status sesuai `flow` pada seluruh kontrol edit, reset, discard, serta petunjuk penguncian.

- id: S4-F24
  severity: medium
  rule: BR8, S22
  path: docs/modules/forecast/recommendation-approval/ui.md:283
  evidence: Sheet memuat seluruh Projection terbuka dan menawarkan Setujui Semua yang Siap. API membatasi satu permintaan hingga 200 unit pada `api.md:118`. Perilaku saat terdapat 201 unit siap belum ditentukan.
  fix: Tentukan penanganan batas tersebut tanpa mengubah hasil pengelompokan supplier per tindakan persetujuan.

- id: S4-F25
  severity: medium
  rule: DS-M07, FD05
  path: docs/modules/forecast/recommendation-approval/ui.md:32
  evidence: Desain menyatakan semua dialog mengikuti DS-M07. Namun, retry submit, reject, dan confirm empty dapat menghasilkan 409 generik menurut `flow.md:161-162`. Hasil tersebut tidak membuktikan apakah permintaan pertama berhasil. Penanganan refresh gagal setelah commit juga belum dijelaskan.
  fix: Tetapkan hasil replay yang dapat diverifikasi, penggunaan outcome layer, serta invalidasi query lintas Recommendation dan PO.

- id: S4-F26
  severity: low
  rule: Q31
  path: docs/modules/forecast/recommendation-approval/ui.md:371
  evidence: Dokumen menyatakan ketiga tabel memakai take 25. Discontinue menggunakan take 20 pada `material-tab.tsx:136` dan `discontinue.schema.ts:25`.
  fix: Koreksi dokumentasi atau catat perubahan default take yang disetujui.

- id: S4-F27
  severity: low
  rule: FU08, DS-T03
  path: docs/modules/forecast/recommendation-approval/ui.md:150
  evidence: Wireframe menggunakan teks "Your signature preview". Istilah "Forecast admin" dan "Admin kurs" juga belum mempunyai penamaan peran yang konsisten.
  fix: Gunakan teks Indonesia untuk preview tanda tangan dan nama pemilik tindakan yang telah didefinisikan.

- id: S4-F28
  severity: low
  rule: -
  path: docs/modules/forecast/recommendation-approval/flow.md:223
  evidence: Tabel SOP decisions belum tersedia pada README. Pemindahannya ditunda sampai tahap plan.
  fix: Lengkapi tabel SOP decisions pada dokumen DESIGN dengan keputusan yang telah direvisi.

Coverage: Seluruh lima dokumen modul, seluruh file wajib slice S4, AGENTS.md, CLAUDE.md, Domain Vocabulary dan Prodev pada product-context.md, DESIGN.md, serta katalog backend dan frontend. BR1–BR26 termasuk BR14b dan BR21b, seluruh AC, Q1–Q31, A2–A12, konsumen endpoint, matriks permission, D09, D12–D14, dan S11 diperiksa. A6 masih mengikuti batas tanggal PO yang berlaku. A8 konsisten dengan perhitungan BR16, meskipun konsekuensi pembelian ulang perlu dijelaskan kepada PPIC.

Limitations: Teks request §11.1 tidak tersedia sehingga penetapan pemilik pada A12 belum dapat diverifikasi terhadap sumber awal. Identitas commit 0286eaffbe mengikuti informasi yang diberikan pengguna. Tidak ada file yang diubah dan tidak ada perintah git, test, atau gate yang dijalankan.

## Dispositions (orchestrator, 2026-12-24)

Rule: every finding below is ACCEPTED for the doc author to fix, except the rows marked REJECTED or REPLACED.
The orchestrator spot-checked these claims against the code: approval.service.ts:285-321 (creator and submitter
checks, S1-F21/S2-F15/S3-F6/S4-F18), po.service.ts:1330-1365 (S4-1 BR11 keyed on the po_date month).
The doc author checks every other cited path:line before the fix. A claim that does not hold is reported back
with evidence and stays open (L207). Duplicates across slices share one fix.

### User decisions of this round (rule changes, L022)

- D1 (S1-F9, S2-F1, S3-F5): Draft PO grouping adds the currency. Merge = one Draft PO per supplier x currency.
  Separate = per supplier x currency x Priority. The preview counts with this rule. Changes BR9 and BR10.
- D2 (S1-F8, S2-F6, S3-F21, S4-F16): the same item from two WOs in one action goes to SEPARATE Draft POs.
  BR11 keeps one allocation per line. ASSUMPTION A5 is REPLACED.
- D3 (S1-F21, S2-F15, S3-F6, S4-F18): the user: "yang mengajukan draft kan Purchase; WO approve langsung bentuk
  draft; Purchase tetap manage, approval tetap diajukan Purchase dan di-approve oleh RBAC Purchase sendiri".
  The Draft PO created_by is a system actor (not the Manager SC). The Manager SC is recorded on the unit link and
  in the activity log. Purchase submits the PO; the Purchase approval hierarchy approves it. ASSUMPTION A9 is REPLACED.
- D4 (S1-F11, S2-F11, S2-F12, S4-F16): revision math without pro rata. A revision opens when every PO line that
  holds an allocation of the unit has open quantity 0. The new WO quantity is at least
  sum(allocated_qty - cancelled_qty) over the allocations of that WO. The next approve creates Draft PO lines only for
  the WO quantity above that sum. ASSUMPTION A7 is REPLACED. Rewrite BR15, BR16, AC23, AC23b with these numbers.
  ASSUMPTION A8 stays as a consequence: cancelled quantity comes back when the WO keeps its old quantity.
- D5 (S1-F20, S3-F2, S4-F10): quantity edit keys do not change: forecast:rm:workorder-write (General, Discontinue)
  and prodev:manage (Prodev WO). Priority, submit, and revise use forecast:rm:submit. A PPIC role holds both.
  A4 is CONFIRMED. A2 is refined: prodev:manage keeps the Projection management and the Prodev WO quantity edit.
- D6 (S2-F18, S4-F5): one approve action may span several months. The approve dialog has a multi-month filter.
  One Draft PO per supplier x currency (x Priority on Separate) across the months of the action. BR9 stays.
- D7 (S1-F3, S3-F9, S3-F11, S1-F19, S4-F12): the legacy access closes automatically. A legacy unit is finished when
  every WO of it is fully allocated (sum of allocated - cancelled = WO quantity). While a legacy unit is not finished,
  the old candidate keys open only legacy units on Kandidat WO (approve, Tambah ke PO). When none is left, the old
  paths refuse. Define the rule as a BR. A3 is REPLACED by this BR. Removing the keys from the registry is a later chore.
- D8 (S1-F22, S2-F22, S3-F20, S4-F19): Revise is ALLOWED under act-as. Only signed actions are refused (BR19 stays).
  ASSUMPTION A10 is REJECTED.

### Other dispositions

- A12 (S3-F21, S4-F20): the request text is now in /tmp/recommendation-revision/request-excerpt.md (sections 10, 11.1, 13).
  Derive each blocking owner from it; keep a design choice only where the request has no owner, and mark it.
- S1-F23, S1-F24, S2-F23, S3-F22, S4-F26, S4-F27, S4-F28 (low): fix in this batch (cheap).
- The remaining findings of S1, S2, S3, S4: ACCEPTED, fix by the doc author.
