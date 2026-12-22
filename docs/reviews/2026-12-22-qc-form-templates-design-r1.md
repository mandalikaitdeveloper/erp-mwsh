# DESIGN review r1 — QC form templates

- Reviewed commit: `4968fd8d9`
- Author: Claude Code `claude-opus-5-6`
- Reviewer: Codex CLI 0.179.0, `gpt-6.3-astra`, effort high (user 2026-12-22), `cli` transport, `-s read-only`, detached checkout
- Transport reason: the full reply matters, and Orca can cut it (L526)
- Result: 22 findings (5 high, 12 medium, 5 low), all accepted
- Candidate lessons for the close-out: check that a derived status also means "finished" before a document depends on it (F1); read the current guard before a document names an exception (F20)

## Reply and dispositions

Verdict: REVISE
Summary: **[Certain]** Desain masih memiliki konflik pada kelayakan cetak, tanda hasil pemeriksaan, riwayat revisi, izin, dan kontrak perubahan teks. Urutan kunci dasarnya sesuai dengan implementasi lampiran BA, tetapi beberapa skenario konkurensi dan pemulihan belum terdefinisi.

Findings:

- id: F1
  severity: high
  rule: BR5, BR12, BR17
  path: docs/modules/qc/form-templates/ui.md:109
  evidence: `quality_status === RELEASE` tidak menjamin keputusan seluruh lot sudah selesai. `decision-calculation.ts:163–167` menghasilkan RELEASE ketika GOOD positif tanpa Hold aktif. Lot lama dengan 600 GOOD dan 400 belum diputuskan dapat memenuhi kondisi tersebut. `final-decision/README.md:257,321` mengakui kasus ini. Menu dapat menawarkan formulir sebelum keputusan akhir atau sesudah koreksi sebagian.
  fix: Gunakan kondisi keputusan akhir yang sudah selesai bersama status kualitas. Gunakan `lotSteps` dan `hold_qty` sebagai acuan. Tambahkan AC untuk lot lama dan koreksi sebagian.
  disposition: accepted. Verified at `decision-calculation.ts` `lotQualityStatus` and `final-decision-calculation.ts` `lotSteps`. The form needs the final step DONE; AC22 added.

- id: F2
  severity: high
  rule: BR12, BR14, BR15
  path: docs/modules/qc/form-templates/flow.md:54–58
  evidence: `decision-calculation.ts:111–116,163–167` memungkinkan seluruh kuantitas menjadi ISSUE melalui Keputusan Akhir setelah cek Release. Contohnya, 100 unit diperiksa, 100 ISSUE, lalu Release dengan alasan. `incoming.final-decision.service.ts:101–120` menerima GOOD nol. Status menjadi REJECT, sehingga diagram mencetak `x` pada pengujian yang menurut BR15 harus mendapat `✓`. Kasus 80 GOOD dan 20 ISSUE menghasilkan RELEASE dan seluruh pengujian yang dilakukan mendapat `✓`.
  fix: Pisahkan hasil cek dari status akhir dalam tabel keputusan. Catat konflik BR15 dengan A2 untuk kasus seluruh kuantitas ISSUE melalui Release. Minta keputusan pengguna untuk konflik tersebut. Tambahkan AC untuk kedua komposisi kuantitas.
  disposition: accepted. The user decided: the marks follow the check, and Status follows the lot. `flow.md` chart, BR15, AC24, and AC28.

- id: F3
  severity: high
  rule: BR14, BR15, BR16
  path: docs/modules/qc/form-templates/ui.md:131–136
  evidence: Cek kualitas dapat dilakukan tanpa rencana sampling. `incoming.schema.ts:411–417` mengizinkan `sampling_plan` tidak tersedia. Lot KG yang diperiksa dan mendapat Release mempunyai hasil cek, tetapi tidak mempunyai Level, Qty sampling, Ac, atau Re. BR16 hanya mengatur pengujian yang tidak dilakukan. Keputusan lama juga dapat tidak mempunyai sampel dan tanggal pemeriksaan yang memenuhi definisi baris 136. A2 dapat menghasilkan `x` untuk pengujian visual yang tidak dilakukan.
  fix: Lengkapi tabel hasil untuk pemeriksaan tanpa rencana, keputusan lama tanpa sampel, dan penolakan tanpa nilai Re. Tentukan sumber atau tampilan kosong setiap kolom. Pertahankan keputusan pengguna tentang arti tanda.
  disposition: accepted. Case table in `flow.md` for no plan, an older lot, and no Re; AC23.

- id: F4
  severity: high
  rule: BR19, D09, S22
  path: docs/modules/qc/form-templates/data.md:68
  evidence: Satu revisi tambahan sebelum 20 revisi terbaru per lot tidak cukup untuk menghitung nilai lama setiap Hold. Contohnya, Hold kualitas A dan kuantitas B berubah bergantian. Urutan awal A1, B1, A2, B2 diikuti 18 revisi lain. Jendela menampilkan A2 dan B2, tetapi satu baris tambahan hanya memberikan B1. Nilai lama A2 hilang. Kedua Hold dapat bersamaan menurut `final-decision/README.md:241`.
  fix: Ambil pendahulu berdasarkan pemilik dan nomor revisi sebelum membatasi hasil per lot. Gunakan satu kueri terkelompok untuk seluruh lot. Uji dua Hold dengan lebih dari 20 perubahan.
  disposition: accepted. The query joins the revision before each one of the same Hold; AC27.

- id: F5
  severity: high
  rule: S11, S05, T08
  path: docs/modules/qc/form-templates/flow.md:34–44
  evidence: Desain menyebut key dan hash tanpa menentukan cakupan operasi, akun, kedua slug, atau versi dalam hash. AB6 hanya membedakan teks. Key dan isi identik yang dikirim ke Hold lain dapat menghasilkan replay dokumen pertama jika hash hanya mencakup body. `incoming.supplier-batch.service.ts:71–81` memasukkan akun dan slug. `incoming-lock.shared.ts:112–120` memeriksa kembali kategori PO sebelum mengembalikan replay.
  fix: Tetapkan UUID, cakupan operasi dan akun, serta hash yang mencakup Incoming, jenis Hold, slug pemilik, versi, dan teks ternormalisasi. Wajibkan pemeriksaan otorisasi sebelum mengembalikan replay. Tambahkan kasus lintas akun, lintas pemilik, dan pencabutan izin.
  disposition: accepted. Scope, hash, and replay order in `flow.md`; AB6 extended.

- id: F6
  severity: medium
  rule: BR18, S01, S05, FS01
  path: docs/modules/qc/form-templates/ui.md:51
  evidence: Baris koreksi COUNT mensyaratkan `qc:incoming:correct`. `incoming.route.ts:118–124` memakai gabungan izin. `incoming.service.ts:198–203` mewajibkan `qc:incoming:count` dan kategori `receive` untuk COUNT. `qc.shared.ts:78–82` juga mewajibkan kategori `read`. Pengguna dengan `count` tanpa `correct` berhak melakukan koreksi tersebut.
  fix: Selaraskan izin koreksi COUNT dengan service. Lengkapi juga izin kategori `read` pada baris kualitas dan baca riwayat di matriks `ui.md:142–144`.
  disposition: accepted. Verified at `incoming.service.ts` `correct`: a COUNT correction needs `qc:incoming:count`. PO category keys added to the matrix.

- id: F7
  severity: medium
  rule: BR9, D12, D14
  path: docs/modules/qc/form-templates/flow.md:11–13
  evidence: Diagram menjadikan Ended sebagai keadaan terminal. `attachment.service.ts:196–204` memilih pemeriksaan terbaru yang belum dikoreksi. Hold A yang dilanjutkan dengan Release B menjadi pemeriksaan terbaru lagi setelah B dikoreksi. `incoming-count-forms.ts:39` secara eksplisit mengakui pembukaan kembali Hold tersebut. BR9 dan diagram melarang perubahan, sedangkan penggunaan `isOpenHold` mengizinkannya.
  fix: Jelaskan apakah koreksi tindak lanjut membuka kembali hak mengubah teks Hold sebelumnya. Selaraskan BR9, diagram, pemeriksaan service, dan AC berdasarkan keputusan pengguna.
  disposition: accepted. The user decided: a reopened Hold opens its texts while no signed BA file is active. BR9, AC29, state diagram.

- id: F8
  severity: medium
  rule: BR8, D12, D14
  path: docs/modules/qc/form-templates/flow.md:42
  evidence: Kunci mencegah perubahan setelah lampiran aktif. Namun `use.ba-upload.ts:80–84` mengambil versi terbesar antara sesi unggah dan cache terbaru. Petugas A menyiapkan BA bertanda tangan versi 5. Petugas B mengubah teks menjadi versi 6. Setelah cache diperbarui, A dapat mengunggah dokumen lama dengan `expected_version` 6. Server menerima unggahan dan mengunci teks yang berbeda dari dokumen tersebut.
  fix: Tentukan bagaimana sesi unggah menangani perubahan revisi teks sejak BA disiapkan. Tambahkan skenario tersebut pada AB2. Hindari menaikkan versi dasar unggahan secara otomatis ketika isi BA berubah.
  disposition: accepted. Verified at `use.ba-upload.ts` (`Math.max` of the two versions). The upload keeps its text revision; AC26. The limit for a BA printed earlier is recorded.

- id: F9
  severity: medium
  rule: BR8, BR9, D14
  path: docs/modules/qc/form-templates/flow.md:22–23
  evidence: `isOpenHold` hanya membandingkan pemeriksaan terbaru. `attachment.service.ts:191–204,335` memeriksa koreksi penerimaan secara terpisah melalui `isClosedUnderLock`. Setelah koreksi RECEIVE, suatu Hold kuantitas dapat tetap menjadi pemeriksaan terbaru yang belum dikoreksi. Menggunakan `isOpenHold` saja tidak memenuhi penolakan yang dijanjikan `api.md:33`.
  fix: Nyatakan kedua pemeriksaan secara eksplisit di bawah kunci. Sertakan koreksi pemilik, koreksi RECEIVE, dan pemeriksaan terbaru. Tambahkan kasus perlombaan PATCH dengan koreksi.
  disposition: accepted. Both checks are named in `flow.md`; AB2 extended.

- id: F10
  severity: medium
  rule: H01, S10
  path: docs/modules/qc/form-templates/api.md:6
  evidence: Baris 6 mengizinkan key teks tidak dikirim. Baris 19 mewajibkan ketiga teks untuk PATCH. Permintaan PATCH yang hanya membawa `root_cause` dapat dibaca sebagai kesalahan validasi atau penghapusan dua nilai lainnya.
  fix: Bedakan aturan input POST dan PATCH. Nyatakan key wajib, nilai nullable, normalisasi spasi, dan hasil ketika suatu key tidak dikirim.
  disposition: accepted. Separate input rules in `api.md`.

- id: F11
  severity: medium
  rule: S11, H06
  path: docs/modules/qc/form-templates/api.md:46
  evidence: `incoming.count.service.ts:38–49` membangun `countItemHash` dengan daftar properti eksplisit. `incoming.service.ts:190–195` memakai fungsi yang sama untuk koreksi COUNT. Menambahkan field pada schema saja membuat dua permintaan dengan teks berbeda menghasilkan hash sama. Desain hanya menjamin hash lama ketika `hold_action` tidak ada.
  fix: Dokumentasikan penambahan `hold_action` pada hash hitung dan koreksi COUNT ketika tersedia. Tetapkan pengujian replay lama dan konflik teks baru untuk ketiga jalur POST.
  disposition: accepted. Verified at `incoming.count.service.ts` `countItemHash`. The hash rule covers the three POST paths; the tests go in the plan.

- id: F12
  severity: medium
  rule: D13
  path: docs/modules/qc/form-templates/data.md:61–63
  evidence: `CHECK revision >= 1` dan indeks unik tidak menjamin revisi pertama bernomor 1. Penyisipan pertama dengan `revision = 2` dan seluruh teks null memenuhi I4 serta melewati syarat khusus revisi 1 pada I6.
  fix: Tentukan mekanisme yang menjamin revisi pertama dan urutan revisi dalam transaksi terkunci. Sesuaikan klaim penegakan I4 dan I6 dengan jaminan database yang sebenarnya.
  disposition: accepted. The insert trigger refuses a gap (I4), so revision 1 is the first (I6).

- id: F13
  severity: medium
  rule: FS10, FS12, DS-M07
  path: docs/modules/qc/form-templates/ui.md:156–163
  evidence: U4 mengatur kondisi jawaban hilang, tetapi belum menetapkan pemulihan setelah panel ditutup, kegagalan refresh sesudah sukses, dan kode penolakan yang memastikan hasil pengiriman ulang. `docs/DESIGN.md:706–716` dan katalog frontend FS12 mewajibkan keadaan tersebut. Contohnya, PATCH berhasil tetapi GET detail gagal. Panel dapat menampilkan teks lama tanpa peringatan.
  fix: Dokumentasikan penyimpanan percobaan pada komponen yang tetap terpasang, pengiriman ulang dengan key dan payload identik, kode penolakan yang pasti, serta peringatan kegagalan refresh.
  disposition: accepted. `ui.md`, States.

- id: F14
  severity: medium
  rule: D12, DS-M01
  path: docs/modules/qc/form-templates/ui.md:156
  evidence: Desain mempertahankan isian ketika terjadi `STALE_VERSION`, tanpa menjelaskan rekonsiliasi ketiga teks. A mengubah akar masalah. B mengubah tindakan pencegahan dari versi lama. Jika B memuat ulang versi dan mengirim kembali ketiga isian lamanya, perubahan A tertimpa.
  fix: Tentukan bagaimana panel memperlihatkan revisi terbaru dan mempertahankan perubahan lokal sebelum pengiriman ulang. Jangan mengganti versi dasar secara diam-diam. Tambahkan AC untuk perubahan pada dua field berbeda.
  disposition: accepted. Merge per field without an automatic resend; AC25.

- id: F15
  severity: medium
  rule: DS-O04, DS-O05
  path: docs/modules/qc/form-templates/ui.md:161–162
  evidence: Desain menonaktifkan Simpan ketika teks belum berubah. `docs/DESIGN.md:626–636` membatasi penonaktifan pada pemuatan data atau mutasi berjalan. Desain juga tidak mencakup navigasi dalam aplikasi pada perlindungan isian. Pengguna dapat berpindah halaman ketika panel memiliki perubahan.
  fix: Selaraskan perilaku Simpan dengan DS-O04 atau catat penyimpangan yang disetujui. Tambahkan perlindungan navigasi dan konfirmasi standar DS-O05.
  disposition: accepted. DS-O04 and DS-O05 behavior in `ui.md`, States.

- id: F16
  severity: medium
  rule: BR11, BR12
  path: docs/modules/qc/form-templates/README.md:134
  evidence: AC10 mencakup setiap lot yang mendapat formulir pemeriksaan. Lot yang ditolak seluruhnya mendapat formulir menurut BR12, tetapi tidak mempunyai Laporan Kualitas. `lot-documents-menu.tsx:42–46,69` dan README baris 40–41 mengonfirmasi kondisi tersebut.
  fix: Pisahkan AC regresi untuk RELEASE dan REJECT. Periksa keberadaan setiap laporan sesuai aturan sebelumnya.
  disposition: accepted. AC10 names both kinds of lot.

- id: F17
  severity: medium
  rule: D11, S13, S17
  path: docs/modules/qc/form-templates/data.md:10
  evidence: Pendekatan A menyatakan perubahan dapat dibalik dengan menghapus tabel. Baris 52 dan 62 mewajibkan penyimpanan riwayat permanen. Setelah satu revisi tersimpan, penghapusan tabel menghilangkan bukti BR19. Migrasi `20261221091100_qc_lot_batch_changes/migration.sql:3` secara eksplisit melarang rollback seperti itu.
  fix: Nyatakan migrasi bersifat forward-only setelah revisi pertama tersimpan. Bedakan rollback aplikasi dari penghapusan data historis.
  disposition: accepted. Forward-only after the first revision.

- id: F18
  severity: low
  rule: BR19, D09, S22
  path: docs/modules/qc/form-templates/README.md:117
  evidence: BR19 menyatakan setiap perubahan muncul dalam riwayat lot. `api.md:26–27` hanya mengembalikan 20 perubahan terbaru. Perubahan pertama tidak terlihat setelah perubahan ke-21. `ui.md:110` tidak menjelaskan batas tampilan tersebut.
  fix: Bedakan penyimpanan seluruh revisi dari tampilan 20 revisi terbaru. Nyatakan batas tampilan pada UI dan AC19.
  disposition: accepted. BR19 and `ui.md` name the limit of 20.

- id: F19
  severity: low
  rule: DS-P01, FS03
  path: docs/modules/qc/form-templates/ui.md:125–131
  evidence: FRM-QC-02 membutuhkan A4 portrait dan header tabel dua tingkat. `docs/DESIGN.md:891–892` menetapkan landscape. `print-report.ts:284–288,416–423` hanya mendukung header satu baris. Renderer juga mewajibkan `status` dan mencetaknya pada header dokumen. Desain belum menentukan penyesuaian renderer atau sumber teks status tersebut.
  fix: Catat keputusan orientasi formulir dan penyesuaian renderer bersama. Tentukan tampilan status header sesuai BR30. Pertahankan escaping dan struktur laporan lama.
  disposition: accepted. Orientation, column group, and header status recorded.

- id: F20
  severity: low
  rule: -
  path: docs/modules/qc/form-templates/README.md:46–47
  evidence: Klaim bahwa alasan tertulis mengizinkan tiga box dibuka dari enam sudah tidak berlaku. `count-calculation.ts:237–239` menolak jumlah yang berbeda dari hasil rumus. `final-decision/README.md:391` juga menetapkan penolakan meskipun ada alasan.
  fix: Hapus alternatif alasan tertulis untuk hitungan baru. Bedakan data historis yang masih memiliki `opened_box_reason`.
  disposition: accepted. Verified at `count-calculation.ts:237`. The earlier claim was wrong.

- id: F21
  severity: low
  rule: A08
  path: docs/modules/qc/form-templates/README.md:165
  evidence: A08 mengatur larangan impor modul dari `src/lib`. Aturan tersebut tidak mengatur pemisahan endpoint berdasarkan izin. Tabel SOP juga belum menjelaskan pilihan cakupan pemilik PATCH dan pemulihan mutasi berdasarkan FS12.
  fix: Gunakan S01 dan S05 untuk keputusan endpoint. Tambahkan keputusan cakupan pemilik, replay, dan pemulihan mutasi pada tabel SOP.
  disposition: accepted. Rule references corrected; replay and lost answer rows added.

- id: F22
  severity: low
  rule: -
  path: docs/modules/qc/form-templates/README.md:26
  evidence: Ringkasan menyatakan teks berada pada `qc_decisions` dan `qc_counts`. `data.md:10,38` memilih tabel `qc_hold_actions` tanpa mengubah kedua tabel tersebut. Diagram `data.md:17–18` juga menggambarkan kedua pemilik sebagai relasi wajib, sedangkan I1 mewajibkan tepat satu pemilik.
  fix: Selaraskan ringkasan dan kardinalitas ERD dengan dua FK nullable serta batasan XOR pada I1.
  disposition: accepted. Affected data and ERD corrected.

Coverage: **[Certain]** Saya membaca `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, kelima dokumen `qc/form-templates`, serta baris indeks modul dan PRD. Saya memeriksa BR1–BR21, AC1–AC21, AB1–AB6, tabel SOP, matriks izin, konsumen endpoint, sumber field, dan aturan final-decision BR25, BR28, BR30, BR45. Saya mencocokkan kelima berkas shared, service lampiran dan supplier batch, route, pembacaan detail, stored result, helper QC, keempat model Prisma, migrasi, empat pembangun cetak, utilitas cetak, dan tujuh komponen UI yang diminta. Saya juga memeriksa jalur keputusan akhir, koreksi, posting, replay, dan hook unggahan terkait. Semua AC mempunyai layar atau `-`. Matriks izin tidak mempunyai sel kosong. Semua endpoint mempunyai konsumen yang dapat diidentifikasi. Tidak ditemukan instruksi eksplisit untuk kueri per baris. Urutan kunci Incoming lalu lot sesuai dengan jalur lampiran.
Limitations: **[Certain]** Tinjauan statis ini terikat pada checkout `4968fd8d9` yang diberikan. Saya tidak menjalankan Git, `team:whoami`, tes, gate, atau browser. Saya tidak mengubah berkas. Kontrak dan implementasi Uji Khusus dari PR #1027 dan #1037 belum tersedia. Saya tidak menilai ketidakhadiran tersebut sebagai temuan.
