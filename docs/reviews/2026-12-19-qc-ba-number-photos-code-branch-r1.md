# CODE branch review r1: QC BA number and defect photos

Date: 2026-12-19
Stage: CODE whole-branch review (Full), round 1, before QA T19–T22 (plan Handoff → Next item 4)
Reviewers: codex `gpt-6.3-astra`, effort high, read-only specs; two Orca workers (Orca 1.4.313) in detached review worktrees:
slice 1 (`apps/api`, `packages/shared`, module docs, PRD, Postman) `ctx_2b94ebf40e6f`; slice 2 (`apps/web`) `ctx_21fc8d8aad9f`
Builder: Claude Code (`claude-opus-5-5`)
Reviewed commit: `8c197f7d3` (range `7acedfa97..8c197f7d3`, the plan approval to the T17 records; 61 files)
Plan: docs/plans/2026-12-19-qc-ba-number-photos.md
Verdict: REVISE. Slice 1 APPROVED with 6 low findings; slice 2 REVISE with 2 medium and 3 low findings. The replies are in
Indonesian and are kept as received.
Worktree check: `git status --short` was empty in the run worktree and both review worktrees before and after the review.

## Reply, slice 1 (backend, contract, docs, Postman)

Verdict: APPROVED
Summary: [Certain] Saya tidak menemukan masalah produksi berkeparahan tinggi atau sedang pada bagian 1 di 8c197f7d3. Enam temuan rendah menyangkut tes, dokumentasi API, dan bukti pemindaian.

Findings:
- id: S1-01
  severity: low
  rule: T06, T07, BR48, AB25
  path: apps/api/src/test/qc/incoming/incoming.ba-number.test.ts:110-121
  evidence: [Certain] Kedua pemanggilan paralel memakai jam aktual. Jika waktu melewati tengah malam WIB di antara pembacaan tanggal, kedua Hold bisa mendapat akhiran 001 secara sah. Tes tetap mengharuskan selisih satu.
  fix: Tetapkan jam ke tengah hari WIB sebelum kedua penyimpanan. Pastikan kedua nomor memiliki awalan tanggal yang sama. afterEach sudah memulihkan jam.

- id: S1-02
  severity: low
  rule: BR48, AC63, T8
  path: apps/api/src/test/qc/incoming/incoming.ba-number.test.ts:60-64
  evidence: [Certain] Tes hanya menyimpan 999. Menghapus pengurutan char_length dari qc.shared.ts:174 tetap menghasilkan 1000 pada kasus ini. Ketika 999 dan 1000 tersimpan bersama, pengurutan teks saja akan memilih 999 lagi dan menghasilkan duplikat.
  fix: Pertahankan pemeriksaan 999 ke 1000. Simpan 999 dan 1000 pada dua lot dengan awalan yang sama, lalu pastikan nomor berikutnya 1001.

- id: S1-03
  severity: low
  rule: T09, BR52, T10 pada rencana
  path: apps/api/src/test/qc/incoming/incoming.decision-photos.routes.test.ts:75-103,117-126
  evidence: [Certain] seedOlderHold(30, 3) membuat sepuluh foto per baris. Kontrak sebelum perubahan sudah membatasi lima per baris di incoming-decision.schema.ts:25,44 pada 7acedfa97. Kedua tes melewatkan kasus lama yang sah dengan enam baris atau lebih. Pembatasan keliru pada lima baris dapat lolos.
  fix: Gunakan enam baris berisi lima foto untuk tes urutan dan jumlah pernyataan SQL. Pertahankan kasus data rusak 31 foto secara terpisah.

- id: S1-04
  severity: low
  rule: T01, T02, AB24
  path: apps/api/src/test/qc/incoming/incoming.decision-photos.routes.test.ts:150-160
  evidence: [Certain] Tes memeriksa status 403 dan 404 serta ketiadaan presign. Perubahan kode QC_DOCUMENT_NOT_FOUND menjadi NOT_FOUND tetap lolos. T01 meminta kelas galat atau pasangan status dan kode untuk galat bisnis layanan.
  fix: Periksa juga body.code untuk penolakan kategori PO (FORBIDDEN), Incoming yang hilang, dan keputusan yang hilang atau berbeda Incoming (QC_DOCUMENT_NOT_FOUND).

- id: S1-05
  severity: low
  rule: BR50, BR53, AB26, API9
  path: apps/api/docs/postman/erp-flamboyan.postman_collection.json:19903,19965,20076
  evidence: [Certain] Deskripsi POST masih hanya menyebut 0–30 bagian foto. Contoh Hold merujuk daftar galat itu. Enam foto pada dua baris keputusan baru menghasilkan 422 QC_DEFECT_PHOTO_LIMIT. Baris Hold tanpa foto menghasilkan 422 QC_HOLD_PHOTO_REQUIRED. Kedua kode belum tercantum.
  fix: Jelaskan batas struktural 30 untuk replay, batas lima foto per keputusan baru, kewajiban foto per baris Hold, dan kedua kode 422.

- id: S1-06
  severity: low
  rule: backend-code-review/references/gate-protocol.md:86-92
  path: docs/reviews/2026-12-19-qc-ba-number-photos-be-security.md:13,91-101
  evidence: [Certain] Re-review BE masih memuat PASS untuk 619 berkas pada 6d587a21b sebelum perbaikan r1. Bukti pembuat pada 8c197f7d3 dan catatan FE baris 17 memuat PASS untuk 639 berkas dan dua cakupan. Hasil terbaru belum masuk catatan BE sesuai langkah 7–11.
  fix: Tambahkan SHA dan keluaran pemindaian terbaru di Re-review BE. Setelah commit bukti, ulangi pemindaian sampai hasilnya sama.

Coverage: [Certain] Saya memeriksa diff tersimpan dan 22 berkas yang berubah pada 7acedfa97..8c197f7d3. Saya membaca AGENTS.md, CLAUDE.md, konteks produk, seluruh rencana, dan disposisi CODE BE r1–r5 serta FE r1–r4.
- Saya mencocokkan BR48–BR53, AC60–AC74, AB23–AB26, SOP decisions, API, data, Cek Kualitas, Prints, matriks izin, dan lot-inspection/api.md. T17 menandai perubahan implemented dan PRD qa / QA. Item GET Postman memakai metode, jalur, variabel, dan bearer yang sesuai.
- Saya memeriksa incoming.decision.controller.ts, incoming.decision.route.ts, incoming.decision.service.ts, incoming.schema.ts, incoming-count-posting.shared.ts, incoming-decision-photos.shared.ts, dan qc.shared.ts. Saya menelusuri transaksi, replay, penyimpanan, middleware, Prisma, migrasi, document-file.ts, file-link.ts, dan s3.ts.
- Tes yang diperiksa mencakup incoming.ba-number, incoming.count-outcome, incoming.decision-defects, incoming.decision-hold, incoming.decision-photos.routes, serta incoming-decision.schema dan tesnya di shared. Saya mencocokkan konsumen web dengan kontrak dan syarat cetak T17.
- Saya menerapkan katalog backend, testing-policy, checklist backend-code-review, backend-security-review, backend-auth, dan protokol bukti keamanan. Diff 1de6ac25f..8c197f7d3 pada apps/api dan packages hanya mengubah Postman.

### Coverage (owasp.md)
- Idempotency: not found — Tidak ada regresi baru. UUID, cakupan operasi dan aktor, hash berkas, kunci unik, hasil pertama, konflik, replay paralel, dan pembersihan objek diperiksa. AB26 mencakup Hold tanpa foto dan enam foto. F7 lama tetap tercatat di SOP.
- Race conditions: not found — Transaksi mengunci PO, Incoming, lalu lot. Advisory lock per awalan dan kolom unik melindungi nomor. Tanggal berasal dari occurred_on. S1-01 dan S1-02 menyangkut tes.
- N+1: not found — Satu pembacaan Incoming, satu kueri foto, dan count hanya saat kosong. Presign lokal. Bukti mencakup statementsOf, EXPLAIN ANALYZE 0,187 ms, dan daftar persis panggilan apiFetch. Lihat S1-03.
- A01 Access control / API1 / API5 / API7: not found — requirePerm mendahului validate. Layanan memeriksa kategori PO dan membatasi keputusan dengan incoming_id serta slug. Penolakan tidak membuat tautan. Tidak ada pengambilan URL pengguna. Tenant n/a sesuai S09.
- A02 Misconfiguration / API8: not found — CORS, secureHeaders, batas multipart, dan rute publik tetap. S1-06 menyangkut pencatatan hasil.
- A03 Supply chain: n/a — Tidak ada dependensi atau lockfile yang berubah.
- A04 Cryptography: n/a — Mekanisme kredensial dan penandatanganan tetap. TTL memakai S3_PRESIGNED_TTL_SEC.
- A05 Injection: not found — SQL bertemplat dengan nama tabel dan kolom konstan, parameter terikat, urutan tetap, validasi NUL, dan nama berkas terenkode.
- A06 Insecure design / API6: not found — Server menetapkan aktor dan nomor, memeriksa foto setelah replay kedua, serta memvalidasi asal foto lama. AB23–AB26 dan pembatasan laju global diperiksa.
- A07 Authentication / API2: not found — authenticate dan requireActive melindungi grup aplikasi. Tes memakai token staf dengan izin minimum serta kasus 401 dan 403.
- A08 Data integrity: not found — Nomor lama tetap, KUA dan KTS memakai urutan harian terpisah. Audit dan hasil pertama tersimpan dalam transaksi. Koreksi mempertahankan riwayat.
- A09 Logging and alerting: not found — Handler mutasi mencatat keberhasilan pertama. Body keputusan dikecualikan dari log. requestId dan pencatatan galat tersedia. Tidak ada perubahan mekanisme peringatan.
- A10 Exceptional conditions: not found — Galat memakai AppError. Presign gagal menghasilkan 502 tanpa hasil parsial. Penolakan membersihkan unggahan sementara. S1-04 menyangkut pemeriksaan kode galat.
- API3 Object properties: not found — Skema strict, re-export backend, dan konsumen shared sesuai. Respons hanya berisi slug, url, dan expires_at per foto.
- API4 Resource consumption: not found — take 31 menolak lebih dari 30 sebelum presign. Payload 256 KiB, berkas 10 MiB, total 100 MiB, body 101 MiB, dan timeout 60 detik.
- API9 Inventory: found — S1-05 pada deskripsi POST. GET baru tercantum di API modul dan Postman. Tidak ada rute integrasi baru.
- API10 Third-party APIs: n/a — GET menandatangani tautan secara lokal tanpa membaca respons pihak ketiga.

Limitations: [Certain] Review statis baca-saja. Saya tidak menjalankan tes, gate, browser, atau perintah yang menulis berkas. Bukti pembuat sebelumnya mencakup shared 2.651 lulus, API gate hijau, 1.377 tes QC dan PO lulus, lalu 603 tes Incoming lulus. Pada 8c197f7d3 pembuat melaporkan parity strict tanpa galat atau peringatan, Postman valid, security PASS, dan workflow tanpa galat. QA T19–T22 dan gate lengkap masih menunggu. Bagian 2 meninjau frontend secara menyeluruh. Risiko deploy tanpa drain sudah diterima pengguna. Temuan BE r1 F7 tentang release_reason tetap ditunda sesuai README:441.

## Reply, slice 2 (frontend)

Verdict: REVISE
Summary: **[Certain]** Dua masalah pada cetak BA masih terbuka. Tautan tambahan tidak menghentikan cetak, dan URL yang lolos validasi dapat menghasilkan cetakan tanpa foto. Tiga temuan lain menyangkut fokus keyboard, cakupan tes, dan pesan kesalahan.

Findings:
- id: S2-01
  severity: medium
  rule: BR52, AC69, AC73
  path: apps/web/src/features/qc/incoming/use.ba-hold-print.ts:25-29
  evidence: **[Certain]** Pemeriksaan links.size !== photos.length mendeteksi duplikat dalam respons. Pemeriksaan slugs.some hanya mendeteksi slug yang hilang. Untuk permintaan [photo-1] dan respons [photo-1, photo-2, photo-3], kedua pemeriksaan lolos. Cetak tetap berjalan. Fixture wireHold di apps/web/src/test/qc/incoming/decision.fixtures.ts:30-40 memiliki satu foto. Mock di lot-documents-menu.test.tsx:13, incoming-decision-hold.test.tsx:12, dan penyerahan-ready.test.tsx:13 mengembalikan tiga tautan untuk jalur sukses.
  fix: Cocokkan jumlah dan himpunan slug unik di kedua sisi tanpa bergantung pada urutan. Tambahkan tes penolakan slug tambahan yang unik. Sesuaikan ketiga mock sukses dengan foto BA.
- id: S2-02
  severity: medium
  rule: BR52, AC69, A08, A10
  path: apps/web/src/lib/utils/print-report.ts:350,369-375,520-527
  evidence: **[Certain]** URL https:/files.example.com/a.jpg dengan satu garis miring lolos z.url() dan isSafeFileUrl karena URL parser mengenali protokol HTTPS. incoming-decision.service.ts:63-69 meneruskan string asli. Renderer mensyaratkan awalan literal https:// atau http://, sehingga menghasilkan photo-paste tanpa img. Skrip memeriksa hanya elemen .photo img. Jika tidak ada img, some mengembalikan false dan cetak aktif tanpa foto. Pada daftar campuran, skrip hanya menunggu foto yang berhasil dirender.
  fix: Tolak URL yang tidak dapat dirender sebelum membuka cetak. Cocokkan jumlah img dengan jumlah foto yang diminta sebelum mengaktifkan cetak. Uji satu URL tersebut dan daftar campuran. Pertahankan kotak tempel untuk items kosong dan perilaku dokumen tanpa bagian foto.
- id: S2-03
  severity: low
  rule: FU05, DS-A02
  path: apps/web/src/features/qc/incoming/components/decision-defect-lines.tsx:126-131
  evidence: **[Likely]** Pada batas lima foto, Tambah Foto masih nonaktif saat onRemove memanggil addPhoto.current?.focus() sebelum React merender perubahan. Tombol Hapus Foto yang sedang fokus kemudian hilang. Pada data lama dengan enam foto, penghapusan satu foto tetap membuat Tambah Foto nonaktif. incoming-decision-defects.test.tsx:275-289 hanya memeriksa status aktif tombol.
  fix: Pindahkan fokus setelah render ke Tambah Foto jika aktif. Jika masih nonaktif, pilih kontrol yang tersedia pada baris yang sama. Uji fokus keyboard untuk perubahan lima ke empat dan enam ke lima.
- id: S2-04
  severity: low
  rule: FQ07, T13, AC69
  path: apps/web/src/test/qc/incoming/incoming-decision.service.test.ts:75-91
  evidence: **[Certain]** Tes sukses hanya memeriksa apiFetchMock.mock.calls secara persis untuk satu foto. use.ba-hold-print.test.tsx:9,42-57 mengganti seluruh layanan dengan mock untuk beberapa foto. Kasus beberapa foto di tes layanan memakai tautan tidak aman. Regresi yang menambah permintaan hanya saat beberapa tautan valid diterima dapat lolos.
  fix: Jalankan kasus sukses layanan untuk satu dan tiga foto valid. Periksa seluruh hasil dan tepat satu panggilan apiFetch dengan argumen yang diharapkan pada setiap kasus.
- id: S2-05
  severity: low
  rule: FU10, DS-W03
  path: apps/web/src/features/qc/incoming/incoming-decision.service.ts:68
  evidence: **[Certain]** Pesan “Tautan foto tidak aman.” tampil melalui use.lot-print.ts:30. Judul “Terjadi kesalahan” dan isi pesan tidak memberi langkah berikutnya kepada pengguna.
  fix: Gunakan “Tautan foto tidak aman. Hubungi admin untuk memeriksa tautan foto.” Periksa pesan yang tampil pada jalur gagal.

Coverage: **[Certain]** HEAD 8c197f7d3 sesuai. Saya membaca diff dari 7acedfa97 dan membuka seluruh 19 berkas. Sembilan berkas produksi mencakup decision-defect-lines, incoming-decision-dialog, incoming-decision-form.schema, incoming-decision.service, incoming.queries, ba-hold-print, use.ba-hold-print, use.incoming-decide, dan print-report. Sembilan berkas tes mencakup print-report-photo-load, incoming-decision-defects, incoming-decision-form.schema, incoming-decision-hold, incoming-decision.service, lot-documents-menu, use.ba-hold-print, use.incoming-decide, dan penyerahan-ready. Saya memeriksa bukti fe-security, disposisi CODE BE r1–r5 dan FE r1–r4, serta seluruh rencana T1–T22. Saya membandingkan README final-decision BR48–BR53, AC60–AC74, AB23–AB26 dan SOP decisions dengan api.md, data.md, ui.md serta lot-inspection/api.md. Saya memeriksa AGENTS.md, CLAUDE.md, product-context, katalog frontend, DESIGN, testing-policy, checklist frontend-code-review, frontend-security-review, frontend-auth, dan protokol bukti keamanan. Referensi silang mencakup kontrak shared, print-host.html, rute, controller, layanan dan tes API terkait. Form memakai qcDecisionPhotoRuleIssues sebelum kirim, menghitung ulang batas lima setelah salin paralel, serta menampilkan dan memfokuskan pesan wajib Hold. Bagian foto tidak memuat “opsional”. Cetak sisa Hold mengacu pada keputusan pertama. Query memakai retry false. Saya memeriksa photo-pending, photo-missing, tombol cetak, serta jalur tanpa bagian foto.

### Coverage (owasp.md)
- Idempotency: not found — S11, T08, FS10, FS12. Satu kunci per dialog dan isi kirim ulang dipertahankan. QC_HOLD_PHOTO_REQUIRED dan QC_DEFECT_PHOTO_LIMIT membuka kembali form setelah penolakan pasti. Saya memeriksa replay berdasarkan aktor, kunci, hash, dan transaksi.
- Race conditions: not found — D12–D14, T07. Saya memeriksa salin foto paralel, penghapusan saat salin, pemeriksaan versi, penguncian PO, incoming dan lot, serta tes paralel nomor BA dan replay.
- N+1: found — S2-04 merupakan celah tes FQ07. Implementasi melakukan satu permintaan per BA. Saya memeriksa FD06, D09, T09, batas kueri, perbandingan jumlah kueri untuk satu dan 30 foto, serta catatan EXPLAIN.
- A01 Access control / API1 / API5 / API7: not found — Saya mencocokkan guard rute, Can, requirePerm, akses PO, kategori dan relasi keputusan dengan incoming. Tes mencakup 401, 403 dan 404. Server tidak mengambil URL dari pengguna.
- A02 Misconfiguration / API8: not found — Saya memeriksa konfigurasi cetak, perilaku cache tautan, retry, dan bukti pemindaian keamanan. Tidak ada perubahan konfigurasi akses.
- A03 Supply chain: n/a — Diff tidak mengubah dependensi atau lockfile.
- A04 Cryptography: n/a — Diff frontend tidak mengubah kriptografi, kunci, atau penandatanganan URL.
- A05 Injection: not found — Saya memeriksa escapeHtml, atribut gambar dan skrip HTML yang ditulis melalui document.write. S2-02 menyangkut kelengkapan foto.
- A06 Insecure design / API6: not found — Saya memeriksa validasi bersama, batas foto per pemeriksaan, pemisahan izin, dan keputusan SOP tentang kirim ulang.
- A07 Authentication / API2: not found — Saya memeriksa apiFetch, sesi aktif, penolakan hasil sesi lama, middleware autentikasi dan tes 401.
- A08 Data integrity: found — S2-01 dan S2-02 memungkinkan cetak saat respons berbeda dari daftar yang diminta atau gambar tidak dirender.
- A09 Logging and alerting: not found — Saya memeriksa logActivity untuk mutasi awal, jalur replay dan GET tautan yang hanya membaca data. Tidak ada pencatatan URL baru di frontend.
- A10 Exceptional conditions: found — S2-01 dan S2-02 melewati penghentian cetak. S2-05 tidak memberi langkah pemulihan. Saya juga memeriksa tautan hilang, duplikat dan gambar gagal dimuat.
- API3 Object properties: not found — DTO berasal dari shared. Saya memeriksa pemetaan properti foto dan keputusan serta tidak menemukan salinan lokal skema wire.
- API4 Resource consumption: not found — Saya memeriksa batas lima foto baru, 30 foto lama, ukuran berkas, pembatasan permintaan, satu batch, dan retry false.
- API9 Inventory: not found — Saya mencocokkan endpoint tautan dengan rute, kontrak, dokumentasi API dan entri Postman.
- API10 Third-party APIs: n/a — Tidak ada integrasi API pihak ketiga baru. Validasi tautan gambar bertanda tangan tercakup dalam S2-02.

Limitations: **[Certain]** Tinjauan statis sesuai instruksi baca-saja. Saya tidak menjalankan tes, gate, build atau browser. Saya membaca konfigurasi tim dari origin/main karena team:whoami menjalankan git fetch. Bukti penulis mencakup web check dengan tiga peringatan di luar diff, 637 tes logika, serta 1196 tes logika dan 1331 tes UI sebelumnya. Diff apps/web sejak 1a92a04f3 kosong. Penulis melaporkan verify-greps bersih, parity ketat dan check:security lulus pada cakupan terkait. Gate lengkap dan vite build masih dijadwalkan pada QA T19–T22. S2-03 memerlukan konfirmasi fokus di browser. Pemeriksaan backend terbatas pada referensi silang untuk slice frontend.

## Dispositions (builder)

All 11 findings accepted and fixed in `bbf887ec8` (2026-12-19). Each finding was checked against the code first.

- S1-01 (low): accept. AB25 now runs at noon (WIB) of the day and asserts one date head for both numbers. L183 covers the rule.
- S1-02 (low): accept. A new AC63 case stores 999 and 1000 on two lots of one Incoming (L580) and expects 1001. Break-run without
  the order by `char_length` in `qc.shared.ts`: the case fails. Lesson L591.
- S1-03 (low): accept. The two older-photo cases use 30 photos over 6 lines (5 per line, the old limit). Lesson L592.
- S1-04 (low): accept. AC70/AB24 asserts status and code: 403 `FORBIDDEN` for the three key cases, 404 `QC_DOCUMENT_NOT_FOUND`
  for the three unknown or foreign cases. Break-run with a plain `NotFoundError` for the decision: the test fails. Rule T01 covers it.
- S1-05 (low): accept. The two descriptions of the quality check name the structural limit 30, the cap of 5, the Hold photo rule,
  and both 422 codes with their paths; the HOLD example names the BA number form and the photo rule. `postman:validate` passes.
  Lesson L593.
- S1-06 (low): accept. The BE evidence file records the branch scan, and both evidence files name the CODE branch r1 fixes.
  Lesson L594.
- S2-01 (medium): accept. Checked first: every line of one decision has one source (`incoming.decision.service.ts:254`), and
  `baHoldPhotoDecisionSlug` asks the decision whose lines are all `SAMPLE`, so the asked photos are the printed photos. Fix: the
  answer, the link map, and the printed set must have one size. New case "an extra link" (RED first). The three UI mocks that
  answered 3 links for the one photo of `wireHold` now answer that photo. Lesson L588.
- S2-02 (medium): accept. Checked: `new URL("https:/files.example.com/a.jpg")` passes `isSafeFileUrl`; `isPrintableImage` needs
  `https://`, so the box printed without an image and the load script found nothing to wait for. Fix: the service also refuses a link
  that `isPrintableImage` (now exported) refuses; the renderer writes `data-photos` on the photo grid, and the load script treats
  fewer images than photos as a missing photo. Paste boxes (`data-photos="0"`) and a document without a photo part print as before.
  Tests RED first: two renderer cases (one photo, one of two) and the service case. Lesson L589.
- S2-03 (low): accept. Fix: the remove handler records the place; an effect after the render focuses "Tambah Foto" when it is on,
  else the photo that took the place, else Keterangan. Two UI tests assert the focused element for 5 → 4 and 6 → 5 (RED first).
  Lesson L590.
- S2-04 (low): accept. A service case runs with 1 and 3 valid photos and asserts the whole result and the exact call list.
- S2-05 (low): accept. Both photo link reads of this service throw "Tautan foto tidak aman. Hubungi admin untuk memeriksa tautan
  foto." (DS-W03). `po.service.ts` keeps its own text; it is outside this change.

ui.md → Prints, row "BA (quality Hold)", names the extra link and the address that is not absolute `http(s)://` as stops (S2-01,
S2-02). Candidate lessons: L588–L594, written in the fix commit (L032).

## Prompt, slice 1

````text
You are an independent reviewer. Do not change, create, or delete any file. Do not run any command that writes to the repository
or to any other path. You may run read-only `git` commands (`git rev-parse`, `git log`, `git show`, `git diff` without `--output`)
and read several files per command.

Your first command is `git rev-parse --short HEAD`. It must print 8c197f7d3. On another SHA, answer `Verdict: BLOCKED`.

Review stage: CODE (whole-branch review, slice 1 of 2: backend, shared contract, module docs, PRD, Postman)
Reviewed commit: 8c197f7d3
Author or builder: Claude Code (claude-opus-5-5)

Target:
- Module docs: docs/modules/qc/final-decision/ (README.md: BR48–BR53, AC60–AC74, AB23–AB26, SOP decisions; api.md → "BA number and
  defect photos"; data.md; ui.md → the change table of Cek Kualitas, Prints, Permission matrix) and docs/modules/qc/lot-inspection/api.md
- Plan: docs/plans/2026-12-19-qc-ba-number-photos.md (read it in full)
- Bug report: -
- Diff: /private/tmp/claude-501/s/258942256096/scratchpad/review-branch-s1-8c197f7d3.diff (the saved `git diff 7acedfa97..8c197f7d3 -- apps/api packages/shared docs/modules/qc docs/prd/README.md docs/reviews/2026-12-19-qc-ba-number-photos-be-security.md`; `7acedfa97` is the plan approval, where execution started)
- Round: 1 of the branch review. The track reviews before it, with their findings and dispositions: docs/reviews/
  2026-12-19-qc-ba-number-photos-code-be-r1.md to -r5.md and -code-fe-r1.md to -r4.md. A finding that a track round rejected or
  deferred with a reason (for example be r1 F7, a follow-up row in the README SOP table) is not a new finding unless you show new
  evidence.
- Delta: -
- Other slice: a second reviewer reviews apps/web (slice 2) in parallel. Report a finding in that slice only at high severity, and mark it
  `other slice`.

Required:
1. Read `AGENTS.md`, `CLAUDE.md`, and `docs/product-context.md`.
2. Read the module docs and the full plan. Then open every changed or new file of the diff, including tests.
   Read these references as the claims need them: apps/api/src/lib/document-file.ts, apps/api/src/lib/s3.ts (the presigned link),
   apps/api/prisma/schema.prisma (the `ba_number` columns, `qc_decision_defect_photos`), the existing QC number generator in
   apps/api/src/modules/application/qc/internal/qc.shared.ts, and `.agents/skills/backend-code-review/references/gate-protocol.md`
   → "Security evidence file and scan loop".
3. Apply the rule catalogs for the layers that the change touches:
   - Backend (`apps/api`, `packages/shared`): `.agents/skills/backend-dev-flow/references/rules.md` and the files it points to.
   - Tests: `docs/conventions/testing-policy.md`.
   Use the checklists of `backend-code-review`, `backend-security-review`, and `backend-auth`. Check the `SOP decisions` table in the module README against the catalogs.
4. CODE: look for bugs, regressions, violations of the module docs, the plan, or the rules, security and authorization gaps (a
   route without `requirePerm`, a missing activity log on a mutation, IDOR), contract drift (a local frontend copy of an
   `@erp/shared` schema, a backend wire schema that is not re-exported from `@erp/shared`, broken enum parity), tests that only
   confirm the implementation, missing 401/403 tests, and changed files without tests. Check that the module docs, which T17 set
   to `implemented`, agree with the code.
   Always check the three integrity classes, with a scenario for each finding:
   - Idempotency (S11, T08, FS10): a stock, money, or document POST without `idempotency_key`, a replay that repeats the effect, a
     form without one key per dialog open.
   - Race conditions (D12–D14, T07): a check-then-act outside one transaction or one conditional write, a state change without a
     database constraint, no parallel test.
   - N+1 (D09, T09, FD06, FQ07): a query or an API call inside a loop or per row; a frontend service without the exact call
     assertion; a backend list without a recorded N+1 review.
   Then check every row of `.agents/skills/backend-dev-flow/references/rules/owasp.md` (OWASP Top 10:2025 and API Top 10:2023).
   In Coverage, copy its report block and fill every line: found (as findings), not found (what you checked), or n/a (why).
   Points for this slice:
   - BR48, BR49, AC60–AC62, AC74, AB25: `nextBaNumber` builds `BA-QC-KUA-YY-MM-DD-NNN` (decisions) and `BA-QC-KTS-...` (counts)
     from the business date that the check stores; the advisory lock of the head orders two Holds; the order by length lets NNN
     grow past 999; an older `BAH-`/`BAK-` number keeps its form and does not share the head.
   - BR50, BR53, AB23, AB26: `assertDecisionPhotoRules` runs under the lot lock after the replay read; the parse schema keeps the
     structural limit of 30 files, so a request saved before the change still parses and replays; the service reads the files
     before the replay lookup.
   - BR52, AB24: `GET /qc/incoming/:slug/decisions/:decisionSlug/defect-photos` checks the Incoming and the PO category once, reads
     the photos in one query (at most 31 rows), answers 404 for a decision of another Incoming, and signs each link locally.
   - T17: every item of this change in the module docs is `implemented`; ui.md → Prints, row "BA (quality Hold)" describes the
     print gate. The README SOP row "Deploy of the change" records an accepted residual risk (no drain step).
   - Postman: the item of the photo links endpoint.
5. Every finding needs concrete evidence: `path:line`, a quote, or a scenario (input → result). Do not invent findings. Zero
   findings is a valid result. Report ALL findings in this reply. Do not stop at the first finding, and do not keep a finding for a
   later round. Each extra round costs a review cycle.
6. Do not run tests or gates. The author runs the verification and supplies the evidence:
   - Reused, because `apps/api` and `packages` did not change after `1de6ac25f` (CODE be r5 APPROVED) except the Postman file:
     shared gate 2651 pass; `bun scripts/check-parity.ts`: 0 warn; api gate (conventions, arch, typecheck) exit 0;
     `bun run --cwd apps/api test src/test/qc` and `po.reject-followup`: 1377 pass, 0 fail (CODE be r1 fixes); after r2–r5:
     `test src/test/qc/incoming` 603 pass, 0 fail; turbo typecheck api + web successful.
   - On 8c197f7d3: `bun scripts/check-parity.ts --strict`: 0 error, 0 warn; `bun run --cwd apps/api postman:validate`: JSON valid;
     `bun run check:security -- --base 3a20e5205 --head HEAD`: `security-quality: PASS (639 changed files, 2 security scope(s))`;
     `check:workflow` 0 error. The full gate of both sides runs again in QA (plan T19–T22). Browser checks: not requested.

When you finish, report with `worker_done`. Put your complete reply, in exactly the format below and with every line, in the
`worker_done` body. Do not shorten it to a summary.

Verdict: APPROVED | REVISE | BLOCKED
Summary: [1–3 sentences]

Findings:
- id: S1-01
  severity: high | medium | low
  rule: [rule ID, or "-"]
  path: [path:line]
  evidence: [evidence]
  fix: [suggested fix]

Coverage: [files, requirements, and sections that you actually checked]
Limitations: [what you could not check, and why]

Answer APPROVED only when no high or medium finding is open.
Answer BLOCKED when evidence you need is not available.
````

## Prompt, slice 2

````text
You are an independent reviewer. Do not change, create, or delete any file. Do not run any command that writes to the repository
or to any other path. You may run read-only `git` commands (`git rev-parse`, `git log`, `git show`, `git diff` without `--output`)
and read several files per command.

Your first command is `git rev-parse --short HEAD`. It must print 8c197f7d3. On another SHA, answer `Verdict: BLOCKED`.

Review stage: CODE (whole-branch review, slice 2 of 2: frontend)
Reviewed commit: 8c197f7d3
Author or builder: Claude Code (claude-opus-5-5)

Target:
- Module docs: docs/modules/qc/final-decision/ (README.md: BR48–BR53, AC60–AC74, AB23–AB26, SOP decisions; api.md → "BA number and
  defect photos"; data.md; ui.md → the change table of Cek Kualitas, Prints, Permission matrix) and docs/modules/qc/lot-inspection/api.md
- Plan: docs/plans/2026-12-19-qc-ba-number-photos.md (read it in full)
- Bug report: -
- Diff: /private/tmp/claude-501/s/258942256096/scratchpad/review-branch-s2-8c197f7d3.diff (the saved `git diff 7acedfa97..8c197f7d3 -- apps/web docs/reviews/2026-12-19-qc-ba-number-photos-fe-security.md`; `7acedfa97` is the plan approval, where execution started)
- Round: 1 of the branch review. The track reviews before it, with their findings and dispositions: docs/reviews/
  2026-12-19-qc-ba-number-photos-code-be-r1.md to -r5.md and -code-fe-r1.md to -r4.md. A finding that a track round rejected or
  deferred with a reason (for example be r1 F7, a follow-up row in the README SOP table) is not a new finding unless you show new
  evidence.
- Delta: -
- Other slice: a second reviewer reviews apps/api, packages/shared, the module docs, the PRD, and Postman (slice 1) in parallel. Report a finding in that slice only at high severity, and mark it
  `other slice`.

Required:
1. Read `AGENTS.md`, `CLAUDE.md`, and `docs/product-context.md`.
2. Read the module docs and the full plan. Then open every changed or new file of the diff, including tests.
   Read these references as the claims need them: packages/shared/src/qc/incoming/incoming-decision.schema.ts (the contract that
   the web imports), apps/web/public/print-host.html (the print tab writes the whole page with `document.write`), the route and
   service of the photo links endpoint in apps/api/src/modules/application/qc/incoming/incoming.decision.*.ts, and
   `.agents/skills/backend-code-review/references/gate-protocol.md` → "Security evidence file and scan loop".
3. Apply the rule catalogs for the layers that the change touches:
   - Frontend (`apps/web`): `.agents/skills/frontend-dev-flow/references/rules.md` and the files it points to.
   - UI (`apps/web/src/**/*.tsx`, `styles.css`): `docs/DESIGN.md` (`DS-xxx`).
   - Tests: `docs/conventions/testing-policy.md`.
   Use the checklists of `frontend-code-review`, `frontend-security-review`, and `frontend-auth`. Check the `SOP decisions` table in the module README against the catalogs.
4. CODE: look for bugs, regressions, violations of the module docs, the plan, or the rules, security and authorization gaps (a
   route without `requirePerm`, a missing activity log on a mutation, IDOR), contract drift (a local frontend copy of an
   `@erp/shared` schema, a backend wire schema that is not re-exported from `@erp/shared`, broken enum parity), tests that only
   confirm the implementation, missing 401/403 tests, and changed files without tests. Check that the module docs, which T17 set
   to `implemented`, agree with the code.
   Always check the three integrity classes, with a scenario for each finding:
   - Idempotency (S11, T08, FS10): a stock, money, or document POST without `idempotency_key`, a replay that repeats the effect, a
     form without one key per dialog open.
   - Race conditions (D12–D14, T07): a check-then-act outside one transaction or one conditional write, a state change without a
     database constraint, no parallel test.
   - N+1 (D09, T09, FD06, FQ07): a query or an API call inside a loop or per row; a frontend service without the exact call
     assertion; a backend list without a recorded N+1 review.
   Then check every row of `.agents/skills/backend-dev-flow/references/rules/owasp.md` (OWASP Top 10:2025 and API Top 10:2023).
   In Coverage, copy its report block and fill every line: found (as findings), not found (what you checked), or n/a (why).
   Points for this slice:
   - BR50, BR51, BR53, AC65–AC68, AC71, AC72: the form runs the shared `qcDecisionPhotoRuleIssues` before the send; "Tambah Foto"
     stops at 5 photos in the whole check, also when two lines copy at once; "Foto wajib untuk Hold" shows below the photo buttons
     and takes the focus when the button is off; no "opsional" text.
   - AB26, FS10, FS12: `use.incoming-decide` treats a refusal with `QC_HOLD_PHOTO_REQUIRED` or `QC_DEFECT_PHOTO_LIMIT` as a sure
     refusal that unlocks the form, and keeps the key and the body for a resend.
   - BR52, AC69, AC73: `use.ba-hold-print` reads every link of the BA in one request with `retry: false`; for a held rest it asks the
     first decision; a missing, extra, or unsafe link stops the print.
   - The shared renderer `apps/web/src/lib/utils/print-report.ts`: a document with a photo part starts as `photo-pending` with the
     print button off; the load script prints only when every photo loaded, else sets `photo-missing`; a document without a photo
     part prints as before.
5. Every finding needs concrete evidence: `path:line`, a quote, or a scenario (input → result). Do not invent findings. Zero
   findings is a valid result. Report ALL findings in this reply. Do not stop at the first finding, and do not keep a finding for a
   later round. Each extra round costs a review cycle.
6. Do not run tests or gates. The author runs the verification and supplies the evidence:
   - Reused, because `apps/web` did not change after `1a92a04f3` (CODE fe r3 fixes; CODE fe r4 APPROVED on `737161535`): web `check`
     (conventions, arch, typecheck) exit 0, 0 error, 3 warn in files the change did not touch; `test:logic src/test/lib
     src/test/qc/incoming` 637 pass; on `d5db80300` (the last change outside `src/test/lib`): `test:logic src/test/qc src/test/lib
     src/test/warehouse` 1196 pass and `test:ui src/test/qc src/test/warehouse` 1331 pass; `verify-greps` no hit.
   - On 8c197f7d3: `bun scripts/check-parity.ts --strict`: 0 error, 0 warn; `bun run check:security -- --base 3a20e5205 --head HEAD`:
     `security-quality: PASS (639 changed files, 2 security scope(s))`. The full gate of both sides, with `vite build`, runs again
     in QA (plan T19–T22). Browser checks: not requested.

When you finish, report with `worker_done`. Put your complete reply, in exactly the format below and with every line, in the
`worker_done` body. Do not shorten it to a summary.

Verdict: APPROVED | REVISE | BLOCKED
Summary: [1–3 sentences]

Findings:
- id: S2-01
  severity: high | medium | low
  rule: [rule ID, or "-"]
  path: [path:line]
  evidence: [evidence]
  fix: [suggested fix]

Coverage: [files, requirements, and sections that you actually checked]
Limitations: [what you could not check, and why]

Answer APPROVED only when no high or medium finding is open.
Answer BLOCKED when evidence you need is not available.
````
