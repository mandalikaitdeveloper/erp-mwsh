# PLAN review r2 — QC sampling standard

- Reviewed commit: `86c933edb` (branch `feature/qc-aql-engine`)
- Stage: PLAN, round 2 (delta `9cfa1b2e2..86c933edb`; the reviewer also read the whole plan)
- Reviewer: Codex CLI through Orca (dispatch `ctx_97cd6b88b2e0`, detached review worktree, no write)
- Model: `gpt-6.2-sol` · Effort: high
- Author: claude:fable (the session of Kujangga, position `ARC`)
- Verdict: REVISE (25 findings: 3 high, 20 medium, 2 low)
- `git status --short` in the review worktree after the review: clean, HEAD `86c933edb`
- Dispositions: 25 accepted, 0 rejected. No fix changes a BR, AC, or AB row. `api.md` gets the
  JSON form of the open range, and `ui.md` → States gets three lines (README → Clarifications →
  PLAN review r2).
- Structure of the fix: task numbers stay. New task: T38 (both routes as loadable shells). New
  cases: T22.15, T24.21, T24.22, T38.1–T38.4. New notes: N13 (SHAs), N14 (ledger tables), N15
  (slot owners). The ledger has one table per track.

## Reviewer reply (verbatim) with dispositions

Verdict: REVISE
Summary: [Certain] Rencana pada 86c933edb masih mengizinkan detail Incoming yang telah ditolak untuk tetap tampil, dan beberapa uji pemulihan, lock, serta navigasi belum dapat membuktikan perilaku yang dijanjikan. Perbaiki skenario dan urutan tugas sebelum start bundle.

Findings:
- id: F1
  severity: high
  rule: FS01, FS12, S05, AB4
  path: docs/plans/2026-12-04-qc-sampling-standard.md:223
  evidence: N10 dan T24.18 mempertahankan detail lama untuk setiap reload gagal selama slot berisi attempt. Jika grant kategori PO dicabut, server dapat menjawab 403 sementara kunci FE masih berasal dari sesi yang sama. Detail, lot, dan rencana tetap tampil. T24.20 hanya menguji visibilitas tombol berdasarkan kunci yang dipegang FE. Query detail memakai slug sebagai kunci dan page saat ini menyembunyikan detail untuk isError (incoming.queries.ts:8–22, incoming-detail.tsx:311–318). T24.3 hanya membuktikan tidak ada pengiriman saat identitas berubah.
  fix: Batasi tampilan cache dan pemulihan formulir ke kegagalan sementara pada identitas dan Incoming yang sama. Uji 401, 403, 404, dan pergantian identitas pada page yang memegang attempt. Sembunyikan detail dan payload yang kehilangan otorisasi. Pertahankan aturan penyimpanan dan pemblokiran resend dari outcome layer.
  disposition: Accepted. Note N10 now has two kinds of failed reload. A 401, a 403, or a 404 hides the detail, the entry, the dialog, and the payload, whatever the cache or the slot holds. Only a temporary failure during a decision recovery keeps the last detail. An identity change ends the recovery. Cases T24.18 (temporary), T24.21 (401, 403, 404), and T24.22 (identity). `ui.md` → States has the two lines. The outcome layer keeps its storage and its resend block. Lesson L446.

- id: F2
  severity: high
  rule: FS12, DS-M07, FQ08, AC34
  path: docs/plans/2026-12-04-qc-sampling-standard.md:778
  evidence: F1 putaran 1 belum tuntas. T24.17 dan T24.18 mencakup reopen saat attempt masih uncertain. T24.16 menguji dialog saja setelah 409. Acknowledge melepas slot, dan keberhasilan juga melepas slot sebelum memulai refresh (use-command-outcome.ts:208–212, :262–266, :305–322). Cabang N10 yang mempertahankan detail berlaku selama slot masih terisi. Sesudah 409 yang diakui, refetch gagal dapat melepas dialog dan tombol Muat Ulang. T24.19 hanya menyebut toast dan Alert. Ia belum membuktikan dialog tertutup, notice ada di page yang bertahan, dan aksi Muat Ulang memulihkan page.
  fix: Simpan keadaan pemulihan 409 dan notice refresh setelah sukses pada pemilik yang tetap mounted. Jalankan T24.16 melalui IncomingDetailPage dengan slot telah diakui. Perkuat T24.19 dengan penutupan dialog, notice di page, tanpa toast galat refresh, retry sukses, dan nihil pengiriman keputusan kedua.
  disposition: Accepted. `IncomingDetailPage` owns three recovery parts: the slot, the plan-changed mark, and the saved-refresh mark (N10). T24.16 is now a page test with the slot already acknowledged. T24.19 asserts the closed dialog, the page `Alert`, no refresh error toast, the retry, and exactly one decision request. Lessons L446, L440 extended.

- id: F3
  severity: high
  rule: D12–D14, T07, T08, BR12, AB13
  path: docs/plans/2026-12-04-qc-sampling-standard.md:574
  evidence: F2 putaran 1 belum tuntas. T15.12 meminta kedua kiriman menunggu lock Incoming yang sama. recordDecisions mengunci PO dan supplier dahulu (incoming.service.ts:1482–1489, internal/incoming-arrival.shared.ts:34–42). Hanya kiriman pertama dapat mencapai Incoming sebelum holder melepas lock. T15.11 juga masih lulus bila perhitungan plan berjalan setelah lock Incoming tetapi sebelum lock lot, yang melanggar flow.md:99–107.
  fix: Tunggu kiriman pertama pada lock Incoming, lalu kiriman kedua pada rantai lock PO yang ditahan kiriman pertama. Buktikan status pertama dan replay serta satu posting group, satu keputusan, dan satu snapshot. Tambah uji dengan lock pada lot dan perubahan sumber plan tanpa kenaikan lot version. Buktikan 409 setelah lock lot dilepas dan tidak ada efek.
  disposition: Accepted. T15.12: send one waits for the Incoming row, send two waits for the PO row that send one holds (`pg_blocking_pids`); one posting group, one decision, one plan row, and the replay answer. T15.11 now holds the lot row lock and has two cases of a plan source change without a new `version`: the active version and the RM unit. Notes N3 and N5 name the real lock order. Lesson L443 extended.

- id: F4
  severity: medium
  rule: FA01, FQ04, feature-plan task rules 1–2
  path: docs/plans/2026-12-04-qc-sampling-standard.md:105
  evidence: F13 putaran 1 berpindah arah. T20 sudah menunggu route versi dari T21, tetapi T21.9 harus membuka route list yang baru dibuat T20. Wireframe versi juga memberi tautan kembali ke list (ui.md:91–93). Mock navigasi membuat uji komponen bisa lulus meski target route belum tersedia untuk typecheck T21.
  fix: Perkenalkan kedua route dengan screen yang dapat dimuat sebelum menambahkan navigasi silang. Pindahkan uji sukses Hapus Draft yang membuka list ke tugas setelah T20, atau susun ulang tugas agar kedua target tersedia ketika diuji. Cantumkan FA01 untuk aturan thin route di N12.
  disposition: Accepted. New task T38 adds both thin file routes and both screens as loadable shells in one commit, before T21 and T20. The route guard and load state cases moved to T38.1–T38.4. Note N12 cites FA01. Lesson L400 extended.

- id: F5
  severity: medium
  rule: feature-plan steps 9–10, flow §6.2, orchestrator O4–O5
  path: docs/plans/2026-12-04-qc-sampling-standard.md:91
  evidence: F16 putaran 1 masih terbuka pada fork. T34 memenuhi approval commit sebelum T6. T6 menulis contract-locked dan menyimpan hand-off SHA tanpa menulis apps/api/src. T7 benar sebagai perubahan ARC terpisah, tetapi T7/T8 dan baris 126–127 menetapkan T7 sebagai titik pembuatan kedua worktree. O5 menetapkan contract SHA sebagai fork bila O4 berjalan (orchestrator/SKILL.md:150–153).
  fix: Catat T6 sebagai fork dan contract SHA. Jadwalkan fast-forward worktree dari T6 ke T7 sebelum test reset atau tes track berjalan, dengan kedua SHA tercatat dalam hand-off. Selaraskan pernyataan di Per position, T8, dan Execution Context.
  disposition: Accepted. T6 is the contract SHA and the fork SHA. T7 is a later `ARC` commit; each track worktree fast-forwards to it before its first test (N13). Per position, T7, T8, the paragraph under the task table, and `Execution Context` agree. Lesson L445 extended.

- id: F6
  severity: medium
  rule: docs/team.md Hand-offs, docs/prd/README.md Status values, flow §6.3
  path: docs/plans/2026-12-04-qc-sampling-standard.md:112
  evidence: F16 putaran 1 masih terbuka pada Product status. T35 menentukan update PRD hanya pada ledger hand-off terakhir. docs/team.md:128 dan :387–392 juga meminta Next menyisakan posisi yang belum selesai setelah merge pertama. Analisis ownership menyebut tidak ada jalur ganda, tetapi Files T6 dan May write baris docs mencantumkan docs/prd/README.md pada dua track. docs/prd/README.md:13–17 menempatkan file itu di luar setiap May write track.
  fix: Jadikan update PRD langkah sesi pemegang ARC di luar izin tulis executor. Catat pembaruan satu baris Next pada hand-off pertama, lalu built / ARC pada commit hand-off terakhir. Pertahankan status T6 di commit kontrak yang sama, dengan pemilik tunggal yang jelas.
  disposition: Accepted. `docs/prd/README.md` is in no track row and in no worker spec. The `ARC` holder's session writes it by hand in T34, T6, T35, and T28 (N13, Ownership). T35 writes `Next` at the first track merge and `built` at the last. In T6 the executor stops without a commit, and the session adds the PRD row to the one contract commit. Lesson L445 extended.

- id: F7
  severity: medium
  rule: docs/team.md Position guard dan Hand-offs, orchestrator O7
  path: docs/plans/2026-12-04-qc-sampling-standard.md:63
  evidence: F17 putaran 1 masih terbuka pada bukti integrasi. T8 dan T29 meminta nomor ARC PR dan langsung menyerahkan kerja. Tidak ada syarat kedua PR sudah merged ke feature/qc-aql-engine dan commit yang disebut sudah ada di branch tujuan. PR terbuka tidak diterima oleh scripts/check-positions.ts:223–236. Pada T29, QA juga dapat menerima records head yang belum masuk ke branch yang akan diverifikasi. git log dengan keluaran N membuktikan commit tidak ditandatangani, sedangkan bagian tersebut menyimpulkan tidak ada signing key dari bukti itu (Commit attribution :62).
  fix: Jadikan merge PR1 dan PR2 ke branch tujuan beserta reachability kedua SHA sebagai syarat hand-off. Catat PR dan merge SHA. Konfirmasi cara merge yang tercatat oleh GitHub. Nyatakan commit saat ini unsigned dan pisahkan klaim tentang konfigurasi signing key.
  disposition: Accepted. Commit attribution: a hand-off waits for the merge of its ARC PR, with the PR number, the merge SHA, two parents of the merge commit, and `git merge-base --is-ancestor` for each SHA. T8, T29, and T35 carry the condition. The text now says that the commits are unsigned and makes no claim on a signing key. Lesson L438 extended.

- id: F8
  severity: medium
  rule: flow §7, feature-plan Ownership, orchestrator O7
  path: docs/plans/2026-12-04-qc-sampling-standard.md:112
  evidence: T35 mengasumsikan dua merge bersih. Per position menjanjikan ledger pada kedua track, dan flow §7 meminta track PR membawa barisnya. Kedua worktree berangkat dari ledger yang sama pada :933–942. Bila masing-masing menambah baris pada ujung yang sama, default merge dapat berkonflik. O7 berhenti pada konflik kepemilikan, dan T35 belum menentukan cara mempertahankan kedua kumpulan baris.
  fix: Tentukan sejak approval commit titik penambahan baris yang berbeda untuk setiap track di tabel Ledger. Perlakukan ledger sebagai pengecualian metadata yang dimiliki tiap pemegang posisi pada fase yang diizinkan. Pastikan T35 memeriksa kedua kumpulan baris dan dua merge commit.
  disposition: Accepted. The ledger has three tables under `## Ledger`: main, `be` track, and `fe` track (N14). Each track writes its own table. T35 checks both tables and the two merge commits. Lesson L447.

- id: F9
  severity: medium
  rule: orchestrator O7–O7b, docs/team.md Hand-offs
  path: docs/plans/2026-12-04-qc-sampling-standard.md:116
  evidence: Penempatan baseline dan CODE branch review sebelum T30/T31 memperbaiki bagian urutan F17. T36 belum mensyaratkan hasil scan dibandingkan dengan Re-review pada dua bukti security, atau mengirim pembaruan ke pemilik dan mengulang scan. O7:211–217 meminta keduanya. T32 juga meninjau report sebelum T33 menambahkan sign-off, sedangkan O7b:224–232 menempatkan sign-off dalam report commit yang ditinjau.
  fix: Tambahkan pembandingan bukti, dispatch perbaikan owner, dan scan ulang sebelum CODE branch review. Masukkan sign-off QA ke commit report yang menjadi target T32. Sisakan penyampaian sign-off dalam end stop T33.
  disposition: Accepted. T36 compares the last scan with the `Re-review:` line of both evidence files, sends an update to the owner, and scans again before the CODE branch review. T32 puts the sign-off into the report commit that the QA final review reads. T33 only gives it to the user. Lesson L445 extended.

- id: F10
  severity: medium
  rule: D13, T01, flow §6.4, L036
  path: docs/plans/2026-12-04-qc-sampling-standard.md:278
  evidence: Probe F5 putaran 1 kini tertulis sebagai T6.14, tetapi satu transaksi tanpa savepoint menjadi aborted setelah penolakan pertama. SQLSTATE 25P02 pada pernyataan kedua dan berikutnya memenuhi kriteria tertulis yang hanya gagal bila pernyataan lolos. Probe juga menargetkan database dev dan tidak menamai siapa yang menjalankan psql, yang tidak tercantum dalam allowlist worker (orchestrator/references/transports.md:116–133).
  fix: Jalankan di _test yang dimigrasikan dengan main session sebagai pemilik probe. Bangun fixture valid, gunakan savepoint per penolakan, cocokkan SQLSTATE dan nama constraint atau guard, dan fail pada 25P02. Rollback seluruh fixture setelah kontrol positif dan negatif diperiksa.
  disposition: Accepted. T6.14: the main session runs the probe on the migrated track test database. It builds a valid fixture, uses a savepoint per refusal, matches SQLSTATE and the rule name, fails on 25P02, and ends with a valid statement and a rollback. Lesson L448.

- id: F11
  severity: medium
  rule: D13, D14, T07, AB10
  path: docs/plans/2026-12-04-qc-sampling-standard.md:366
  evidence: F5 putaran 1 masih kurang pada T9.24. Update header draft menguji satu cabang trigger. Kasus itu lulus kalau guard isolasi hanya dipanggil pada update draft dan publish, sementara jalur UPDATE atau DELETE atas published melewatinya. T9.3 tidak menguji tingkat isolasi. T9.5 juga dapat terkena guard status lebih dahulu bila range dipindah ke versi terbit.
  fix: Beri kasus UPDATE dan DELETE published pada REPEATABLE READ dengan asersi penolakan isolasi yang tepat. Isolasi penolakan pindah parent dari penolakan status. Buktikan masing-masing guard pada fixture dengan semua syarat lain valid, atau periksa nama pesan guard yang spesifik.
  disposition: Accepted. T9.24 is a table test with one row per trigger event, the update and the delete of a published row included, and each row asserts the isolation rule by name. T9.5 isolates the parent move: the cell case has no other refusal, and the range case asserts the move rule, which the guard checks first (N1). Lesson L439 extended.

- id: F12
  severity: medium
  rule: D11, D13, G12, T01, AB12
  path: docs/plans/2026-12-04-qc-sampling-standard.md:313
  evidence: F6 putaran 1 belum tuntas. T9.7 belum menguji draft dengan published_at, atau metadata version_number/published_by/published_at yang kosong satu per satu saat publish. T9.9 belum menguji PK decision_id pada snapshot. T9.8 dan T9.10 melewatkan batas atas lot_min pada rentang terbuka. T9.10 juga melewatkan batas lot_min ≥ 1 dan lot_max ≤ 1.000.000.000, batas bawah dan atas cell_sample_size, serta ac dan cell_ac negatif. CHECK untuk variasi tersebut dapat hilang dan kasus yang disebut tetap lulus (data.md:74–78).
  fix: Lengkapi matriks dengan satu baris invalid per syarat yang hilang dan satu kontrol valid pada batas. Uji PK dengan dua snapshot valid untuk decision_id yang sama. Untuk metadata publish gunakan matriks yang lolos guard, sehingga kegagalan berasal dari CHECK.
  disposition: Accepted. T9.7 adds a draft with `published_at` and the three publish metadata fields one by one on a matrix that passes the guard. T9.9 adds the primary key of the plan. T9.8 and T9.10 add the missing bounds and one valid control at each bound. Lesson L439 extended.

- id: F13
  severity: medium
  rule: D01, D11, T01
  path: docs/plans/2026-12-04-qc-sampling-standard.md:346
  evidence: T9.17 menyebut keputusan yang sudah ada sebelum migrasi, tetapi satu-satunya perintah menjalankannya melalui test:migration pada database yang sudah mendapat migrate deploy dari T6 dan O5. Contoh unit-conversion test yang dirujuk memakai tabel yang sudah migrated. Menambah keputusan setelah deploy lalu melihat lima tabel kosong tidak membuktikan perilaku saat upgrade. Ini sisa F6 putaran 1.
  fix: Tetapkan fixture skema sebelum migrasi, insert keputusan lama, dan jalankan SQL migrasi yang sebenarnya. Gunakan scratch schema atau _test terpisah. Pola scratch schema ada di forecast-model-switch-margin.migration.test.ts:88–111. Pastikan uji gagal bila SQL migrasi mengubah keputusan lama atau memasukkan seed.
  disposition: Accepted. T9.17 builds a scratch schema with the shape before the migration, inserts an old decision, and runs the real migration SQL. It fails when the SQL changes the old row or inserts a standard. Lesson L451.

- id: F14
  severity: medium
  rule: G12, H06, BR12
  path: docs/plans/2026-12-04-qc-sampling-standard.md:269
  evidence: T6.11 meminta plan_key pada state applicable tanpa membedakan plan live dan snapshot. api.md:93–106 mengharuskan snapshot applicable pada lot tanpa HOLD dan pada keputusan tanpa plan_key. T14.8 mengandalkan bentuk tersebut, dan T14.10 harus memvalidasinya. T6.11 juga belum memeriksa format plan_key pada response.
  fix: Pisahkan varian live dari snapshot yang tetap applicable. Uji lot dengan plan live dan digest yang valid, lot tanpa HOLD dengan snapshot tanpa key, keputusan dengan snapshot tanpa key, serta omission untuk DTO lama. Gunakan pola digest yang sama untuk kedua arah wire.
  disposition: Accepted. T6.11 has three exported shapes: a live applicable plan, a live not applicable plan, and a stored plan without `plan_key`. The lot field takes live or stored; the decision field takes stored only. The response `plan_key` uses the digest pattern of T6.10. Lesson L439 extended.

- id: F15
  severity: medium
  rule: S06, S22, T02, AB9
  path: docs/plans/2026-12-04-qc-sampling-standard.md:509
  evidence: F20 putaran 1 belum tuntas untuk dua batas baru. T6.1 dan T6.3 menguji duplikasi lot_min dan lot_max lebih kecil, tetapi T13.4 tidak membawa keduanya melalui PUT. Salah memasang skema pada route masih bisa membuat payload mencapai DB. API :61 juga belum menjelaskan bentuk JSON untuk empty pada lot_max. README :374–376 menyatakan hasil hipotetis 500, padahal status itu bergantung pada Prisma/error mapping dari service yang belum ada. T13.9 tidak menyebut asersi keberadaan entri log atau Content-Length eksplisit sebagaimana request.logger.credentials.test.ts:15–20.
  fix: Definisikan bentuk wire untuk rentang terbuka. Uji satu PUT valid dengan bentuk itu dan dua PUT invalid yang mengembalikan 422 VALIDATION_ERROR pada path range yang tepat serta tidak mengubah draft atau event. Jelaskan 500 sebagai risiko error DB yang tidak dipetakan. Untuk T13.9 gunakan app asli, JSON kecil dengan panjang eksplisit, dan asersi bahwa entri muncul dengan status yang benar serta tanpa body.
  disposition: Accepted. `api.md` defines the open range as `lot_max: null` with a required key. T6.3 tests null, a missing key, and an empty text. T13.4 sends two invalid `PUT`s with the path and the no-effect check, and one valid `PUT` with the open range. The README states the 500 as a risk. T13.9 uses the real app, an explicit `Content-Length`, and asserts the entry, its status, and no body. Lesson L450.

- id: F16
  severity: medium
  rule: S01, S05, T02, T11, AB4
  path: docs/plans/2026-12-04-qc-sampling-standard.md:590
  evidence: F4 putaran 1 sudah punya kasus 401 dan 403 untuk kedua route serta 422 melalui app.request. T15.16 masih tidak menyatakan nihil efek pada 403 sebagaimana disposisi meminta. Uji dapat lulus bila respons 403 terjadi sesudah write. T14.12 juga perlu kontrol bahwa fixture yang sama benar-benar mengembalikan rencana untuk pembaca dengan grant kategori.
  fix: Uji akses positif dengan token non-system dan rencana yang sama. Bandingkan keputusan, posting, plan row, dan versi sebelum dan sesudah setiap penolakan write. Pertahankan pengujian scope terpisah dari penolakan kunci QC.
  disposition: Accepted. T15.16 compares decisions, plan rows, postings, follow-ups, and versions before and after each refusal. T14.12 and T15.16 keep the key refusal apart from the scope refusal and add a positive control with a token that is not a system account. Lesson L439 extended.

- id: F17
  severity: medium
  rule: D12, D14, T07, T08, S11, AB8
  path: docs/plans/2026-12-04-qc-sampling-standard.md:437
  evidence: T11.14 meminta sesi lain memublikasikan sementara holder menahan SHARE ROW EXCLUSIVE. Lock tersebut memblokir UPDATE publikasi (data.md:186–193). T11.17 meminta draft dihapus lagi setelah DELETE pertama telah menghapusnya. T11.17 juga tidak menamai perubahan draft yang tetap DRAFT sebagai penghalang stale. T21.10 hanya membandingkan body saat resend DELETE, padahal T19.1 dan api.md:19 menempatkan expected_version dan idempotency_key di query. Bagian replay F7 putaran 1 belum lengkap.
  fix: Buat holder memublikasikan di transaksi penahan lock lalu commit sebelum create melanjutkan. Bedakan replay create/save setelah perubahan lain dari replay delete atas slug yang sudah hilang. Tambahkan transisi yang akan memicu stale dan asersi path serta query asli untuk resend DELETE.
  disposition: Accepted. T11.14: the holder of the table lock publishes in its own transaction and commits. T11.17 is a table: a change that keeps `DRAFT` is in it, and the delete rows never delete twice. T21.10 and T19.6 assert the path and the query of a delete resend. Lesson L443 extended.

- id: F18
  severity: medium
  rule: D09, T09, FD06, FQ07
  path: docs/plans/2026-12-04-qc-sampling-standard.md:230
  evidence: F8 putaran 1 belum tuntas. N11 memasang spy dan T16 meminta review manual, tetapi tidak menamai gap helper T09 atau EXPLAIN ANALYZE (backend-dev-flow/references/rules/testing.md:143–149). T14.11 bisa tetap lulus dengan query per item bila lima lot berbagi satu item. Counter standar tunggal juga belum membuktikan bahwa ranges/cells berada dalam query yang sama atau snapshot dibaca batch bersama keputusan (flow.md:95–98). T15.17 hanya menghitung kiriman pertama sehingga jalur replay belum diperiksa.
  fix: Pakai beberapa item/RM dengan snapshot unit kosong, beberapa range dan level, serta beberapa keputusan tersimpan. Periksa jejak statement untuk unit, standar/matriks, dan snapshot, termasuk response build serta replay. Tambahkan pemeriksaan EXPLAIN ANALYZE untuk query baru dan catat gap helper serta hasilnya di T16.
  disposition: Accepted. N11 names the gap "T09 helper missing" and `EXPLAIN ANALYZE`; T16 records both. T14.11 uses five RMs, ten lots, 15 ranges, and three stored plans, and reads the trace per table with the answer build. T15.17 counts the replay too. Lesson L441 extended.

- id: F19
  severity: medium
  rule: BR6, D12, S14, AC10, AC11
  path: docs/plans/2026-12-04-qc-sampling-standard.md:434
  evidence: Kasus T11.13 dan T14.3 memilih versi tertinggi dari versi yang efektif. Semua contoh juga menempatkan versi tertinggi pada tanggal efektif terbaru. Implementasi yang mengurutkan version_number dahulu dapat lulus meski melanggar BR6. T12.4 hanya menyebut draft masih ada setelah stale publish. Perubahan versi atau event pada penolakan tetap dapat lolos, sehingga F9 putaran 1 masih terbuka.
  fix: Uji dua versi efektif dengan urutan nomor berlawanan dari urutan tanggal. Tetapkan waktu 2026-12-09 23:59:59 dan 2026-12-10 00:00:00 Asia/Jakarta untuk T14.3. Pada T12.4 gunakan draft yang valid untuk publish dan bandingkan status, version, matrix, serta event sebelum dan sesudah.
  disposition: Accepted. T11.13 and T14.3 have a fixture where version 1 starts later than version 2. T14.3 names both clock times. T12.4 uses a draft that passes every publish rule and compares status, versions, header, matrix, and events. Lesson L449.

- id: F20
  severity: medium
  rule: D11, L290, L430
  path: docs/plans/2026-12-04-qc-sampling-standard.md:339
  evidence: F15 putaran 1 sudah punya probe dan uji reset permanen, tetapi T9.15 hanya membuktikan hasil sukses. Truncate di luar transaksi masih dapat lolos, lalu meninggalkan data yang setengah terhapus ketika delete sesudahnya gagal. T9.16 tidak menamai file Tracking yang menjalankan asersi setelah preload. T15.18 hanya menjalankan suite dan menyimpulkan bahwa cleanup scoped tidak menemui plan row.
  fix: Pada reset dan cleanup QC paksa kegagalan setelah truncate dan buktikan bahwa graf fixture tetap utuh. Tetapkan file Tracking yang boleh ditulis dan assert bahwa skenario yang menjalankan cleanup memiliki keputusan namun tidak memiliki plan row. Jalankan perintah yang mencakup uji tersebut.
  disposition: Accepted. T9.15 forces a failure after the truncate, for the reset and for the QC cleanup, and checks that every row stays. T9.16 and T15.18 name their test files, assert a decision without a plan row before `cleanupTracking()`, and prove the refusal with a plan row. N2 cites the present cleanup order. Lesson L430 extended.

- id: F21
  severity: medium
  rule: L217, L268, AC14, AC15, AC26, AC27, AC38
  path: docs/plans/2026-12-04-qc-sampling-standard.md:807
  evidence: F11 putaran 1 masih terbuka. T23.1 hanya memeriksa teks hasil yang sama untuk 10.000 dan 600.000, dan T23.5 hanya memeriksa range pada 10.000. UI yang salah menampilkan range 600.000 atau range pertama untuk lot 1 masih lulus. T21.7 memeriksa status setelah publish tanpa membuktikan transisi AC26 dari penolakan kosong lewat penyimpanan field yang disebut. T20.4 mengeklik halaman 2 tanpa memeriksa Versi 1 sebagai satu-satunya row. T24.9 hanya mengganti teks unit dan tidak memeriksa key, payload, atau jumlah request berikutnya untuk kedua varian AC38.
  fix: Tambah asersi popover untuk range kedua AC14 dan range pertama AC15. Buktikan alur AC26 dari penolakan melalui pengisian dan save ke publish pada hari yang sama. Periksa baris halaman 2 dan kedua body baru AC38 setelah konfirmasi.
  disposition: Accepted. T23.5 asserts the range of the lot of 600.000 and of the lot of 1 in the steps. T22.15 runs AC26 as one flow. T20.4 asserts "Versi 1" as the only row of page 2. T24.9 asserts the request count, the new key, and the body for both variants of AC38. Lesson L439 extended.

- id: F22
  severity: medium
  rule: FQ04, L230, DS-M07
  path: docs/plans/2026-12-04-qc-sampling-standard.md:850
  evidence: F12 putaran 1 belum tuntas. T21.9 memeriksa DELETE dan navigasi, tetapi tidak mewajibkan dialog konfirmasi, batal tanpa request, maupun expected_version berasal dari versi yang sedang tampil. T22.2 adalah uji helper, sedangkan tabel UI mengklaim aksi Pecah Rentang. T23.8 hanya memeriksa reader tanpa manage key. Ia tidak membuktikan UI menyembunyikan data saat read ditolak. T20.1 tidak menyatakan bahwa guard sebelum user load tidak melempar, sebagaimana T21.1 dan FQ04. T20.5 memeriksa filter Draft saja. Pilihan Semua status dan Terbit pada ui.md:81 dapat hilang dan UI coverage masih hijau.
  fix: Tambahkan interaksi per kontrol, pembatalan tanpa efek, dan pemeriksaan hak baca positif serta negatif pada page. Sebutkan tiga cabang guard list dan tiap opsi filter. Tautkan kasus-kasus itu pada baris UI yang sesuai.
  disposition: Accepted. T21.9 and T21.6 assert the confirm dialog, a cancel without a request, and `expected_version` of the shown version. T22.7 covers "Pecah Rentang" by interaction. T23.8 has a read allowed and a read refused case. T38.1 names the three guard branches. T20.5 has one case per filter option. The UI coverage rows cite them. Lesson L439 extended.

- id: F23
  severity: medium
  rule: FS12, FQ08, DS-M07, AB8
  path: docs/plans/2026-12-04-qc-sampling-standard.md:638
  evidence: T20.8, T21.10, dan T22.11 menguji alert/retry pada dialog atau form yang masih ada. Tidak ada kasus pada owner page untuk create saat draft probe tiba-tiba menemukan draft, delete saat Periksa Data mendapatkan 404, atau save saat background load mengembalikan published. Ketiga perubahan itu bisa melepas kontrol pemilik attempt. Kasus yang menahan komponen uji tetap mounted masih lulus. ui.md:59, :198–212 dan FQ08 meminta Periksa Data serta hand-off ke page yang bertahan.
  fix: Tentukan pemilik slot untuk empat write standar. Uji Periksa Data saat data berubah, pemulihan setelah dialog ditutup, dan bahwa status uncertain serta payload bertahan sampai jawaban yang berwenang menyelesaikannya. Untuk notifikasi setelah sukses, cek dialog tertutup dan tindakan Muat Ulang berada pada page.
  disposition: Accepted. Note N15 names the slot owner of the four standard writes and the page `Alert` of a closed dialog. T20.8, T21.10, and T22.11 test "Periksa Data" with changed data, the state after a closed dialog, and the kept key and payload. T21.12 and T22.14 assert the closed dialog and "Muat Ulang" on the page. `ui.md` → States has the line. Lesson L440 extended.

- id: F24
  severity: low
  rule: T13, ADR 0019
  path: docs/plans/2026-12-04-qc-sampling-standard.md:209
  evidence: T10.6 sekarang punya nilai literal dan N8 menetapkan persetujuan start bundle, verifikasi setelah commit, dan label PR. Metadata belum sepenuhnya menutup F18 putaran 1. N8 menyebut approved_by, approved_on, dan rules_doc, tetapi tidak menyebut change_reason per kasus yang diwajibkan ADR 0019:36 dan golden-fixtures.arch.test.ts:35–38.
  fix: Cantumkan change_reason awal dan tags kasus pada fixture yang disetujui. Rekam persetujuan aktual dalam start bundle.
  disposition: Accepted. N8 names `rules`, `tags`, and `change_reason` per case; the table of T10.6 has a Tag column. T34 records the approval of the start bundle in `Execution Context`. No lesson: a one-step slip.

- id: F25
  severity: low
  rule: L167, L227, L319, module-documentation ERP records
  path: docs/plans/2026-12-04-qc-sampling-standard.md:801
  evidence: T28.1 belum meminta respons sukses POST decisions yang menunjukkan snapshot, sehingga bagian itu dari F22 putaran 1 belum terbukti. postman:validate hanya memeriksa JSON (sync-postman.ts:22–33). T13 sudah menamai API typecheck dan T6 memakai cwd eksplisit. Beberapa typecheck memakai script biasa tanpa heap yang dinyatakan aturan worker (orchestrator/references/transports.md:94–100). Untuk F21, N5 masih menyebut satu-satunya writer di apps/api/src, padahal test migration menulis qc_decisions dengan SQL (qc-incoming.migration.test.ts:307, :325).
  fix: Periksa contoh response POST 201 dan replay 200 terhadap shape snapshot, di samping contoh 409. Gunakan perintah typecheck dengan heap repo atau nyatakan env yang diwariskan. Persempit klaim N5 menjadi satu-satunya writer produksi.
  disposition: Accepted. T28.1 checks the 201, the replay 200, and the 409 example, and a probe parses the success examples with the shared schema. Every task typecheck uses `typecheck:heap`, and the Turbo typecheck of T6 sets the heap. N5 says "the only production writer". No lesson: three one-step slips.

Coverage: Saya membaca delta 9cfa1b2e2..86c933edb, plan penuh, lima dokumen modul, dan 22 disposisi. Saya mencocokkan AC1–AC40, BR1–BR16, AB1–AB15, UI Elements dan permission matrix, status PRD, kepemilikan path, dependensi, globs pengujian, dan checklist auth/security/code review kedua layer. F3 putaran 1 tertutup secara struktur oleh T37.1–T37.7 dan wiring tersendiri T27.1. Data.md menempatkan seed setelah migrasi dan di luar produksi. Helper BE tanpa data organisasi dibangun sebelum wiring ARC. F10 putaran 1 tertutup oleh T14.5, T14.8, T15.4 dan T15.6. F14 tertutup oleh deklarasi partial index di N1 dan T9.2. F19 tertutup oleh T6.12 dan T22.3. Sisa F1–F2, F4–F9, F11–F13, F15–F18, F20–F22 putaran 1 disebut per kasus atau task di atas. T34 dan commit kontrak aditifnya sudah terurut. Baseline QA dan CODE branch review mendahului tahap report. Path produksi dan test yang eksplisit cocok dengan posisi masing-masing, dengan masalah ownership metadata T6/T35 yang disebut di atas. Saya tidak mengangkat temuan di luar delta.

### Coverage (owasp.md)
- Idempotency: found: F2, F3, F17, F23. T11/T12 menamai key lock, event replay, dan konflik. T15.13/T15.14 membuktikan perbedaan key serta retry format lama pada level rencana.
- Race conditions: found: F3, F10, F11, F17, F19. Memeriksa urutan PO/Incoming/lot, key dan row lock, publish/matrix, serta kedua urutan seed/create T37.
- N+1: found: F18. Memeriksa statement count backend, response build, serta satu detail call FE di T23.8.
- A01 Access control / API1 / API5 / API7: found: F1, F16, F22. Memeriksa enam route, grant kategori pada dua route Incoming, dan pemisahan manage/read. Tenant n/a (S09). URL keluar n/a.
- A02 Misconfiguration / API8: found: F15. Memeriksa tiga bodyLimit dan jalur validator serta logger. Perubahan CORS, secure headers, dan debug route tidak tercantum.
- A03 Supply chain: n/a: tidak ada perubahan dependency atau lockfile.
- A04 Cryptography: not found: digest rencana dan hash request diperiksa. Tidak ada kredensial atau secret baru.
- A05 Injection: not found: fixed sort dan Prisma tagged SQL menjadi batas rencana. Tidak ada export, print, atau rendering HTML yang direncanakan.
- A06 Insecure design / API6: found: F3, F11–F17, F20. Memeriksa abuse cases, batas resource, aturan server-authoritative dan izin write. Flow memakai rate limiter yang sudah ada.
- A07 Authentication / API2: not found: T13.1, T14.12, dan T15.16 memuat 401. Login dan refresh tidak berubah.
- A08 Data integrity: found: F3, F10–F14, F17, F19, F20. Memeriksa FK Restrict, trigger immutable, audit, migration, dan snapshot. Callback dan outbox n/a.
- A09 Logging and alerting: found: F15. T13.8 mencakup activity log tiap write. T13.9 memerlukan bukti cabang raw-read. Perubahan alerting infrastruktur n/a.
- A10 Exceptional conditions: found: F2, F14, F15, F17, F23. Memeriksa 404 domain, 422, hasil uncertain, dan notice refresh.
- API3 Object properties: found: F14–F16. Memeriksa strict decision item, digest sebagai pembanding, dan kalkulasi dari server.
- API4 Resource consumption: found: F11, F12, F15, F18. Memeriksa list window, batas body/range, batching, dan query count.
- API9 Inventory: found: F25. Delapan endpoint dipetakan ke consumer. T28 perlu melengkapi response example yang berubah.
- API10 Third-party APIs: n/a: tidak ada konsumsi API pihak ketiga.

Limitations: Review baca-saja pada HEAD 86c933edb. Tidak ada file yang diubah. Saya tidak menjalankan tes, build, gate, migrasi, browser, atau panggilan GitHub. Bukti runtime, persetujuan asumsi, roster tahap eksekusi, serta hasil merge PR baru tersedia setelah tahapan masing-masing.
