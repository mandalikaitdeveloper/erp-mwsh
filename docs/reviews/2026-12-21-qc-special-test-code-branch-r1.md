# Review — qc special test, CODE branch r1

- Reviewed SHA: 4c82342e1 (branch `feature/qc-special-test`, both tracks merged; `git diff ed062d6ff..4c82342e1 -- apps packages`, 119 files)
- Reviewer: codex (Orca 1.4.314), model gpt-6.3-astra, effort high, detached review worktree `jawfish-review`
- Team mode: coordinated by the QA holder (Kujangga)
- Verdict: REVISE (1 medium, 10 low)
- Transport: `worker_done`, SHA match, `git status --short` empty before and after

## Reply (verbatim)

Verdict: REVISE
Summary: [Certain] Satu temuan medium masih terbuka. Perubahan saldo dan koreksi dapat membuat tombol Balik Pengeluaran menunjukkan kebalikan dari izin aktual server. Pada AC31, GOOD tetap 984 dan Purchasing menerima tiga cacat visual tanpa cacat uji merusak.

Findings:
- id: C1
  severity: medium
  rule: FD05, BR19, BR23, AC42
  path: apps/web/src/features/qc/issue/use.issue.ts:38-47,86-95, apps/web/src/features/qc/incoming/use.incoming.ts:139-145, apps/api/src/modules/application/qc/issue/issue.service.ts:216-235
  evidence: [Certain] Buka detail Goods Issue uji 13 dari lot COUNT 30 setelah Cek ulang. Keluarkan 17 sisanya secara manual. API kini mengembalikan LOT_DECIDED, sesuai apps/api/src/test/qc/incoming/incoming.special-test-followup.test.ts:383-399. FE hanya membatalkan cache daftar. Sebaliknya, koreksi REJECT_LOT mengembalikan HOLD dan menonaktifkan keputusan akhir, tetapi detail lama tetap terkunci. Lihat apps/api/src/modules/application/qc/incoming/internal/incoming-decision-correction.shared.ts:46-65. Saat segera kembali, apps/web/src/features/qc/issue/components/issue-detail.tsx:49-53,117-122 memakai cache yang masih segar menurut apps/web/src/lib/query.ts:15-16.
  fix: Batalkan cache detail Goods Issue terkait setelah koreksi keputusan dan mutasi Goods Issue yang mengubah sisa lot. Gunakan qcIssueKeys.all jika slug terkait tidak tersedia. Uji kedua arah dengan cache detail yang masih segar.

- id: C2
  severity: low
  rule: BR21, FF05
  path: apps/web/src/features/qc/incoming/incoming-decision-form.schema.ts:92-114, apps/api/src/modules/application/qc/incoming/incoming.decision.service.ts:278-282, apps/api/src/modules/application/qc/incoming/internal/incoming-decision-rules.shared.ts:249-251
  evidence: [Certain] Setelah Cek ulang pada lot COUNT 30, uji merusak 13 menyisakan 17. Goods Issue manual 5 menyisakan 12. Rencana visual tetap 13 berdasarkan accepted_qty menurut apps/api/src/modules/application/qc/incoming/internal/incoming-decision-view.shared.ts:68-76. Tanpa centang uji khusus, formulir melewati pemeriksaan jumlah sampel. API memeriksa sampel baru meski daftar uji kosong dan menjawab 422 QC_SPECIAL_SAMPLE_ABOVE_LOT.
  fix: Jalankan samplesAboveUndecided untuk setiap FIRST dengan rencana, termasuk saat daftar kosong. Uji sisa 12 dengan n 13. Kecualikan keputusan yang memakai ulang sampel.

- id: C3
  severity: low
  rule: BR10, AC23
  path: apps/web/src/features/qc/incoming/components/decision-defect-lines.tsx:102-128, apps/web/src/features/qc/incoming/components/special-test-card.tsx:89-108,203, apps/web/src/features/qc/incoming/use.incoming-decision-form.ts:149-155
  evidence: [Likely] Siapkan kartu A kosong, B dengan empat foto, dan C dengan lima foto. Pilih foto kelima B, lalu hapus A selama penyalinan. target.current mengikuti B ke indeks 0. Fungsi full() tetap membaca name pada indeks 1, yang kini milik C. Foto B dapat dibuang tanpa pesan. Tanpa C, dua salinan dapat melewati batas lokal. Validasi simpan tetap menolak enam foto.
  fix: Baca jalur daftar dan jalur foto dari referensi terkini yang sama sesudah await. Uji penghapusan kartu terdahulu sambil menunda copyDefectPhoto.

- id: C4
  severity: low
  rule: BR9, BR16, ui.md Elements
  path: apps/web/src/features/qc/incoming/components/incoming-decision-lot.tsx:144-150,188-190, apps/web/src/features/qc/incoming/incoming-decision-forms.ts:263-292,340-343, packages/shared/src/qc/incoming/decision-calculation.ts:151-155
  evidence: [Certain] Pada tahap LATER, rekomendasi mengikuti sampel pertama, tetapi nama uji hanya berasal dari kartu yang akan dikirim. Contohnya, lot COUNT menerima kembali pinjaman sebagai HOLD setelah keputusan akhir. Sampel awal memiliki visual 3 dengan Ac 7 dan Bocor 1 dengan Ac 0. Panel rekomendasi menampilkan HOLD dan “terima sampai 7” tanpa menyebut Bocor. Rincian tersimpan masih terlihat terpisah. Lihat apps/web/src/features/qc/incoming/components/decision-recommendation.tsx:34-42 dan docs/modules/qc/special-test/ui.md:83.
  fix: Untuk LATER, tampilkan penyebab HOLD dari first.special_tests dan sampling_plan tersimpan. Pertahankan payload tanpa uji baru. Uji rekomendasi yang hanya dipicu uji khusus.

- id: C5
  severity: low
  rule: BR4, API4
  path: apps/web/src/features/qc/incoming/incoming-decision.service.ts:40-51, apps/web/src/features/qc/incoming/use.incoming-decision-form.ts:467-482, apps/api/src/modules/application/qc/incoming/incoming.decision.controller.ts:44-50, apps/api/src/modules/application/qc/incoming/internal/incoming-multipart.shared.ts:68-70
  evidence: [Certain] Formulir mengizinkan 50 baris visual dan 50 pada masing-masing dari tiga uji khusus. Pada lot besar dengan empat rencana n 80, gunakan 50 cacat per uji dan Release beralasan. Dengan 500 karakter UTF-8 tiga byte per keterangan, teks saja mencapai 300.000 byte. API menolak payload di atas 262.144 byte dengan 422. Lihat packages/shared/src/qc/incoming/incoming-decision.schema.ts:20,24,100,111 dan packages/shared/src/inventory/stock-condition/stock-condition.schema.ts:58.
  fix: Periksa ukuran UTF-8 JSON akhir dengan QC_DECISION_MAX_PAYLOAD_BYTES sebelum mengirim. Tampilkan batas dan pertahankan isian. Uji teks multibita di kedua sisi batas.

- id: C6
  severity: low
  rule: D13, BR22
  path: apps/api/prisma/migrations/20261221152205_qc_special_test/migration.sql:147-151, apps/api/src/modules/application/qc/incoming/internal/incoming-decision-posting.shared.ts:49-54
  evidence: [Certain] Pada AC41, lot sah memiliki accepted_qty 1.000, special_sample_qty 13, reject_qty 987 dan hold_qty 0. Perubahan langsung hanya pada quality_status menjadi RELEASE lolos CHECK karena 1.000 > 987. Saldo khusus tetap cocok, sehingga pemeriksaan saldo tidak mencegahnya. Ini celah kendala basis data pada lot yang seluruh sisanya ditolak. Jalur layanan sudah memakai saldo bersih.
  fix: Terapkan accepted_qty - special_sample_qty > hold_qty + reject_qty pada cabang RELEASE. Tambahkan uji migrasi yang menolak perubahan status tersebut.

- id: C7
  severity: low
  rule: module-documentation 2, BR7, BR22
  path: docs/modules/qc/special-test/api.md:16-18, docs/modules/qc/special-test/ui.md:74-76,86,150-152
  evidence: [Certain] Baris REJECT_LOT hanya menyebut release dan izin kategori PO. apps/api/src/modules/application/qc/incoming/incoming.decision.route.ts:44-48 juga mewajibkan decide. incoming.decision.service.ts:218,270 menambahkan release untuk REJECT_LOT dan Release lanjutan HOLD. Untuk Ubah Standar, apps/web/src/features/qc/incoming/components/incoming-decision-dialog.tsx:66 memerlukan sampling-choose dan sampling-standard:read. Daftar versi memeriksa read di apps/api/src/modules/application/qc/sampling-standard/sampling-standard.route.ts:72. Pengguna dengan choose saja tidak mendapat pemilih.
  fix: Catat kombinasi izin untuk setiap tindakan. Pisahkan izin daftar versi dari izin memilih lewat API. Bedakan POST decisions dari final-decisions.

- id: C8
  severity: low
  rule: module-documentation 2, BR16, BR20
  path: docs/modules/qc/special-test/api.md:26-42,126-135, apps/api/src/modules/application/qc/incoming/internal/incoming-decision-view.shared.ts:221-237,268-277, apps/web/src/test/qc/incoming/incoming-decision-history.test.tsx:139-141
  evidence: [Certain] api.md menyalin kontrak dan menyebut full_inspection_reason. Respons memakai sampling_plan.full_inspection. Keputusan lanjutan hanya memetakan uji miliknya, sehingga special_tests kosong dan sample_decision_slug menunjuk pemilik sampel. Fixtur AC40 justru menggandakan uji, begitu pula apps/web/src/test/qc/incoming/quality-report-print.test.ts:90,115. Tampilan sudah menghindari duplikasi.
  fix: Rujuk skema shared dan jelaskan cara menemukan pemilik sampel. Uji riwayat dan cetak memakai respons lanjutan dengan special_tests kosong.

- id: C9
  severity: low
  rule: module-documentation 2, S11
  path: docs/modules/qc/special-test/flow.md:19-25, apps/api/src/modules/application/qc/incoming/incoming.decision.service.ts:251-256,304-315, apps/api/src/modules/application/qc/incoming/incoming.decision.controller.ts:52-55
  evidence: [Certain] Diagram menempatkan pemeriksaan foto HOLD setelah rencana, baris cacat sebelum Goods Issue, dan log aktivitas sebelum commit. Layanan memeriksa foto sebelum rencana, memposting Goods Issue sebelum createDefects, lalu menyimpan hasil. Controller baru memanggil logActivity setelah transaksi berhasil dan melewatinya saat replay.
  fix: Sesuaikan urutan diagram. Bedakan audit dalam transaksi dari log aktivitas setelah commit.

- id: C10
  severity: low
  rule: BR9, AC19
  path: docs/product-context.md:63,83-86, packages/shared/src/qc/incoming/decision-calculation.ts:73-75,151-155
  evidence: [Certain] Definisi Jumlah cacat masih menjumlahkan semua cacat sampel satu lot terhadap satu Ac. Visual 3 dengan Ac 7 dan uji khusus 1 dengan Ac 0 menghasilkan HOLD meski total 4 di bawah Ac visual.
  fix: Definisikan Jumlah cacat per uji. Jelaskan bahwa satu uji yang mencapai Re sudah menghasilkan rekomendasi HOLD.

- id: C11
  severity: low
  rule: BR10, DS-M01
  path: packages/shared/src/qc/incoming/incoming-decision.schema.ts:203, apps/api/src/modules/application/qc/incoming/internal/incoming-decision-photos.shared.ts:78-84, apps/web/src/features/qc/incoming/incoming-decision-form.schema.ts:139-144
  evidence: [Certain] G2 di docs/plans/2026-12-21-qc-special-test.md:273 masih terbuka. Enam foto visual pada dua baris memicu “Paling banyak 5 foto per keputusan”. Petunjuk di apps/web/src/features/qc/incoming/components/decision-defect-lines.tsx:18 menyebut “per uji”. AC22 memang mengizinkan sepuluh foto dalam satu keputusan.
  fix: Samakan pesan visual dengan “Paling banyak 5 foto per uji”. Perbarui ekspektasi apps/web/src/test/qc/incoming/incoming-decision-form.schema.test.ts:161,168.

Coverage: [Certain] HEAD 4c82342e1 sesuai. Hash diff 119 berkas sama dengan git diff ed062d6ff..4c82342e1 -- apps packages. Saya menelusuri dokumen modul, aturan pengganti, rencana, ledger, ulasan BE/FE dan bukti keamanan. Saya memeriksa 838857167, c701644e2, 9721a4749 dan c168dc0f9, termasuk B10–B12, Postman, prioritas kode arsip, DS-F04 dan status implementasi. Saya mencocokkan konsumen layar dengan route, skema shared, layanan dan pemetaan respons untuk standar, rencana, Incoming, keputusan multipart, foto, riwayat, Goods Issue dan Purchasing. Pada AC30, REJECT berasal dari 3 visual + 2 nonmerusak. Pada AC31, 1.000 − 13 − 3 menghasilkan GOOD 984 dan Issue Kuantitas 0. Cetak tidak mengurangi 13 lagi. AC41 menolak 987. Saya memeriksa BA, koreksi, pembalikan, pengujian terkait dan kebijakan pengujian.

### Coverage (owasp.md)
- Idempotency: not found. Saya memeriksa kunci per aktor, hash payload lama dan baru, replay sebelum unggah dan setelah penguncian, konflik, kirim ulang serta skenario sepuluh permintaan paralel.
- Race conditions: found C3. Saya memeriksa penghapusan kartu selama salin foto, penguncian PO, Incoming, lot dan standar, serta urutan keputusan dan pembalikan.
- N+1: not found. Saya menelusuri pembacaan versi, lot, baris dan foto secara kelompok, alokasi QCG, daftar Goods Issue dan deduplikasi permintaan per versi dan tujuan.
- A01 Access control / API1 / API5 / API7: found C7 pada dokumentasi. Saya memeriksa izin tindakan, kategori PO, kepemilikan foto dan pembatasan akses Purchasing. S09 n/a.
- A02 Misconfiguration / API8: not found. Saya memeriksa pemasangan route dan batas multipart.
- A03 Supply chain: n/a. Tidak ada perubahan dependensi dalam diff.
- A04 Cryptography: n/a. Tidak ada perubahan mekanisme kriptografi.
- A05 Injection: not found. Saya memeriksa parameter SQL, teks JSX, alasan, nama uji dan keluaran cetak.
- A06 Insecure design / API6: found C1, C2 dan C4 pada UI. Server tetap memeriksa saldo, versi, rencana dan hak pembalikan.
- A07 Authentication / API2: not found. Saya memeriksa autentikasi route, kasus 401 dan pergantian sesi.
- A08 Data integrity: found C6. Saya memeriksa transaksi, hubungan uji dengan Goods Issue, saldo, koreksi, REJECT dan foto.
- A09 Logging and alerting: found C9 pada dokumentasi. Saya memeriksa OMIT_BODY, audit, log aktivitas dan replay.
- A10 Exceptional conditions: found C2, C5 dan C11. Saya memeriksa 409, 422, rollback, respons hilang dan pemulihan formulir.
- API3 Object properties: not found. Saya memeriksa objek strict, kuantitas dari server, penyaringan baris dan akses foto.
- API4 Resource consumption: found C5. Saya memeriksa batas kartu, baris, foto, ukuran payload dan pembacaan kelompok.
- API9 Inventory: found C7 dan C8 pada dokumentasi. Saya mencocokkan endpoint, konsumen, Postman dan respons.
- API10 Third-party APIs: n/a. Tidak ada integrasi pihak ketiga baru.

Limitations: [Certain] Review statis dan hanya baca. Sesuai mandat, saya tidak menjalankan tes, gate, browser atau basis data. Saya membaca bukti pengujian yang tersedia. Urutan asinkron C3 masih perlu dikonfirmasi dengan pengujian terkontrol.

## Dispositions

| Finding | Disposition |
|---|---|
| C1 | accepted — FE fix dispatch: invalidate the Goods Issue details (`qcIssueKeys.all`) after a decision correction and after a Goods Issue write that changes a lot's undecided rest; test both directions with a fresh detail cache |
| C2 | accepted — FE: run the BR21 sample bound for every FIRST check with a plan, also without special tests (the API already refuses it); exclude a check that reuses the first sample |
| C3 | accepted — FE: read the list path and the photo path from the same current reference after the await |
| C4 | accepted — FE: on LATER, name the special tests of the first sample that caused the HOLD recommendation |
| C5 | accepted — FE: check the UTF-8 size of the final JSON against the API limit before the send; keep the form |
| C6 | accepted risk (low), follow-up for ARC — the service path uses the net balance (B2); tightening the CHECK needs a new migration after the merge of both tracks. Recorded for the finish report |
| C7 | accepted — ARC/SA docs: name the permission combination of each action in api.md and ui.md (decide + release + PO category for REJECT_LOT and the HOLD follow-up Release; choose + `qc:sampling-standard:read` for "Ubah Standar") |
| C8 | accepted — docs: api.md points to the shared schema and names `sampling_plan.full_inspection`, and says how a follow-up finds the sample owner; FE: AC40 and print fixtures use a follow-up response with empty `special_tests` |
| C9 | accepted — docs: flow.md order matches the service (photo check, plan, Goods Issue before defect lines, activity log after commit and skipped on replay) |
| C10 | accepted — docs: product-context "Jumlah cacat" per test; one test at Re gives HOLD |
| C11 | accepted — FE with an ARC grant for one line of `packages/shared/src/qc/incoming/incoming-decision.schema.ts`: the visual photo cap message says "per uji" (closes G2) |
