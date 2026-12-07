# PLAN review r1 — QC sampling standard

- Reviewed commit: `9cfa1b2e2` (branch `feature/qc-aql-engine`)
- Stage: PLAN, round 1 (the whole plan; the module docs are the approved input)
- Reviewer: Codex CLI through Orca (dispatch `ctx_bd5ef4867980`, detached review worktree, no write)
- Model: `gpt-6.2-sol` · Effort: high
- Author: claude:fable (the session of Kujangga, position `ARC`)
- Verdict: REVISE (22 findings: 2 high, 18 medium, 2 low)
- `git status --short` in the review worktree after the review: clean, HEAD `9cfa1b2e2`
- Dispositions: 22 accepted, 0 rejected. No fix changes a BR, AC, or AB row. Two request bounds
  in `api.md` are an author finding of this round (README → Clarifications → PLAN review r1).
- Structure of the fix: the task table keeps its task numbers. New tasks: T34 (approval commit),
  T35 (track merge), T36 (integration baseline), T37 (first version step). Each Verification
  names its commands; the test cases have IDs under `## Verification cases`.

## Reviewer reply (verbatim) with dispositions

Verdict: REVISE
Summary: [Certain] Saya meninjau rencana pada commit 9cfa1b2e2 terhadap desain yang disetujui, aturan repositori, dan kode saat ini. Rencana masih memiliki celah pada pemulihan keputusan setelah jawaban hilang, uji balapan, pagar basis data, dan cakupan otorisasi. Lengkapi verifikasi dan perbaiki urutan tugas sebelum start bundle.

Findings:
- id: F1
  severity: high
  rule: FS12, DS-M07, FQ08, AC34
  path: docs/plans/2026-12-04-qc-sampling-standard.md:75
  evidence: T24 belum menamai pemilik slot yang tetap terpasang atau verifikasi di halaman. IncomingDetailPage mengembalikan QCError saat refetch gagal dan melepas IncomingDetailView beserta dialog (apps/web/src/features/qc/incoming/components/incoming-detail.tsx:274,311–318). Tombol pembuka juga hilang ketika refetch sukses tetapi keputusan yang jawabannya hilang sudah menghabiskan seluruh HOLD (:55,67–68,185–188). Uji dialog dengan properti open yang diubah bisa lulus meski pengguna kehilangan cara membuka atau mengirim ulang percobaan. T23 memiliki path halaman, tetapi tidak memiliki verifikasi integrasi ini.
  fix: Jadikan halaman dan tes integrasinya bagian eksplisit dari T24. Tempatkan slot pada pemilik yang bertahan selama data tersembunyi. Uji keputusan yang menghabiskan HOLD dengan jawaban hilang, tutup, muat ulang gagal atau sukses, buka lagi, lalu kirim ulang payload dan key pertama. Uji juga sukses dengan refresh gagal, serta 409 dengan refresh gagal: tampilkan Muat Ulang dan tetap blokir submit.
  disposition: Accepted. T24 now owns `incoming-detail.tsx` and the page test `incoming-detail-decision.test.tsx`. Note N10 names the slot owner (`IncomingDetailPage`) and the entry that stays while the slot holds an attempt. Cases T24.16–T24.19 cover the whole-HOLD decision with a good and a failed reload, the failed refresh after success, and the 409 with a failed reload. Lesson L472.

- id: F2
  severity: high
  rule: D12–D14, S10, T07, T08, BR12, AB13
  path: docs/plans/2026-12-04-qc-sampling-standard.md:66
  evidence: T15 menguji perubahan versi atau satuan yang sudah terjadi dan replay biasa. Tidak ada balapan keputusan dengan lock ditahan. Pemeriksaan berurutan bisa lulus walau pengecekan plan atau replay dijalankan sebelum PO, Incoming, dan lot terkunci. Urutan aktif ada di flow.md:95–107 dan incoming.service.ts:1482–1489.
  fix: Tambah skenario dua koneksi yang menahan lock keputusan, memastikan permintaan kedua menunggu, mengubah sumber plan sebelum lock dilepas, dan memeriksa 409 tanpa keputusan, posting stok, atau plan pada kasus key basi. Uji dua kiriman keputusan yang identik selama lock dipegang, dengan satu efek dan hasil pertama sebagai replay.
  disposition: Accepted. T15 has a second test file for races. T15.11 holds the Incoming row lock, changes the plan source, and expects 409 with nothing stored. T15.12 sends two equal decisions under the held lock. Note N3 fixes the method (wait on `pg_locks`, no fixed sleep). Lesson L475.

- id: F3
  severity: medium
  rule: D14, T07, L463, BR15
  path: docs/plans/2026-12-04-qc-sampling-standard.md:78
  evidence: T27 menyebut empat keadaan, tetapi tabel data.md:199–206 memuat enam. Draft yang sudah ada pada dua skenario T27 membuktikan hasil yang sama tanpa membuktikan lock. Tidak ada skenario seed mendahului create dan menahan create sampai dapat menyalin versi 1. Tidak ada no-op pada standar terbit berbeda dari seed, termasuk ketika ada draft. Perintah memberi nama SEED_TARGET_DB saja, sementara seed.ts:43–44 membandingkannya dengan DATABASE_URL. Dua seed penuh juga berjalan melalui penulisan akun dan penghapusan resep (seed.ts:145–170,350–376).
  fix: Jalankan uji seed pada database scratch yang dimigrasikan dengan DATABASE_URL dan SEED_TARGET_DB eksplisit. Pisahkan verifikasi wiring seed penuh dari uji transaksi sampling. Gunakan barrier pada lock untuk kedua urutan create–seed, dua seed, dan setiap keadaan awal. Bandingkan baris standar, matriks, dan identitas/version sebelum dan sesudah no-op.
  disposition: Accepted. The first version step moves to a `BE` file with a header argument (note N6), so the six start states get permanent tests: new task T37, cases T37.1–T37.7, with a held table lock for both orders of create and step and for two steps. T27 is wiring only, with `DATABASE_URL` and `SEED_TARGET_DB` on a scratch database (T27.1). L463 extended.

- id: F4
  severity: medium
  rule: S01, S05, T02, T11, AB4, AC20
  path: docs/plans/2026-12-04-qc-sampling-standard.md:64
  evidence: T13 menguji 401/403 untuk enam route baru. T14/T15 tidak menamai uji route autentikasi kedua endpoint Incoming yang berubah (api.md:20–21). incoming.routes.test.ts:72–83,327–353 membuktikan 403 karena key QC hilang, tanpa uji 401 pada kedua path tersebut. incoming.service.test.ts:187–195 memberi bukti AB4 di layanan, dengan fixture tanpa sampling. T15 juga tidak menjelaskan bagaimana tes service membuktikan 422 validator untuk n, Ac, Re, atau digest tidak sah.
  fix: Beri satu task BE kepemilikan uji route Incoming. Sebutkan path uji 401 dan 403 per endpoint, 403 lintas kategori untuk detail dengan plan dan keputusan dengan key, dan 422 AC20/AB13 melalui app.request. Asersi tidak ada efek untuk permintaan yang ditolak.
  disposition: Accepted. T14 and T15 list `incoming.routes.test.ts`. T14.12 and T15.16 name 401, 403 without the key, and 403 without the PO category grant. T15.15 sends the 422 cases of AC20, AB5, and AB13 through `app.request` and asserts no effect. AB4 now maps to T14.12 and T15.16. Lesson L471.

- id: F5
  severity: medium
  rule: D12, D13, D14, T01, T07, AB1, AB10
  path: docs/plans/2026-12-04-qc-sampling-standard.md:60
  evidence: T9 menyebut AB1 dan sebagian pagar, tetapi daftar uji eksplisit belum membedakan setiap aksi terlarang pada versi terbit, ranges, dan cells. Uji publish dengan gap tidak membuktikan overlap atau last range tertutup pada DB. Uji satu cell saat parent terkunci dan satu publish REPEATABLE READ belum membuktikan protokol sebaliknya, yaitu writer matrix memegang lock lalu publish menunggu dan memeriksa perubahan committed (data.md:136–169). Uji isolasi publish juga tidak membuktikan penolakan pada insert, mutasi published, dan matrix. Probe N1 hanya dicatat sebagai catatan, tanpa verifikasi bahwa probe dijalankan di T6.
  fix: Jadikan variasi UPDATE/DELETE published, INSERT/UPDATE/DELETE range dan cell, perpindahan tiap FK parent, overlap, last range tertutup, kedua arah perolehan lock, dan isolasi tiap jenis guard kasus terpisah. Jalankan probe N1 sebagai verifikasi T6 dan namai kegagalan guard yang dibuktikan.
  disposition: Accepted. T9 lists one case per forbidden action: T9.3–T9.5 (published row, six matrix actions, parent move), T9.6 (gap, overlap, closed last range, open middle range, six cells, 51 ranges), T9.18–T9.21 (both lock orders), T9.24 (isolation per guard kind). The N1 probe is the Verification case T6.14 with its eight statements. Lesson L471.

- id: F6
  severity: medium
  rule: D11, D13, G12, T01, AB12, AB14
  path: docs/plans/2026-12-04-qc-sampling-standard.md:60
  evidence: T9 menyebut beberapa CHECK dan FK keputusan tetapi tidak menamai uji untuk kombinasi metadata status, kode/revisi kosong, batas AQL/range, PK/unique cell dan rentang, nomor versi, slug, serta unik scope+key. Pagar snapshot pada data.md:74–78 juga mencakup FK standar, sample_size ≤ lot_qty, full_inspection_reason tepat saat sample_size = lot_qty, dan batas nilai cell/range snapshot. AB14 meminta replay setelah percobaan ubah/hapus event, sedangkan T9 berhenti pada penolakan mutasi. T6 menjalankan migration suite tanpa uji baru yang membuktikan migrasi meninggalkan tabel standar kosong dan keputusan lama tetap tanpa plan (data.md:80–84,181–182).
  fix: Tambahkan uji constraint dengan satu data invalid per kasus dan asersi error yang tepat. Untuk tiap FK gunakan bukti independen dari trigger yang bisa menolak lebih dulu. Tambahkan replay setelah mutasi event ditolak serta uji migrasi data lama dan keadaan tanpa seed.
  disposition: Accepted. T9.7–T9.10 give one invalid row per CHECK, T9.9 the five keys, T9.11 the foreign keys with a catalog read where a trigger refuses first, T9.13 the event rules. T11.19 replays after a refused event change (AB14). T9.17 is a new migration test on a database with an old decision. Lesson L471.

- id: F7
  severity: medium
  rule: S11, T08, FS10, FS12, FQ08, AB8, AB15
  path: docs/plans/2026-12-04-qc-sampling-standard.md:62
  evidence: T11/T12 mencakup replay dan kiriman paralel empat mutasi, tetapi N3 memakai Promise.all saja untuk AB8 yang meminta held-lock (README.md:224). T12 hanya menyebut kiriman paralel publish, tanpa konflik body/slug publish, dan T11 tidak menamai konflik expected_version pada query delete atau penggunaan key yang sama oleh aktor lain. T15 membandingkan hash versi lama, tanpa menyatakan replay hasil yang disimpan oleh permintaan pra-deploy. T21 menguji 422 INCOMPLETE pada resend publish, tetapi tidak menamai EFFECTIVE_DATE_PAST. T19 menyebut FQ08, yang tidak menguji 404 generik. T20/T22 tidak menamai 404 generik pada resend create/save.
  fix: Prove urutan lock dan replay sebelum state guard dengan sesi yang benar-benar sedang menunggu. Untuk setiap operasi, uji satu efek/hasil, konflik field yang di-hash, dan isolasi per aktor. Isi fixture replay lama dan periksa hasil pertama yang kompatibel. Tambah 404 generik pada semua write serta kedua 422 domain publish di sisi FE. Bedakan jawaban pertama dan resend.
  disposition: Accepted. T11.16 and T12.9 hold a lock so the second send waits on the key lock. T11.17 and T12.10 prove the replay before each state guard. T11.18 and T12.11 give the conflict fields per write and the actor scope. T15.14 replays a stored old-shape row. T19.4, T19.5, T20.9, T21.10, and T22.12 name the generic 404 and both publish codes on the page side. Lesson L475.

- id: F8
  severity: medium
  rule: D09, T09, FD06, FQ07
  path: docs/plans/2026-12-04-qc-sampling-standard.md:65
  evidence: T14 menyebut satu read standar untuk beberapa lot, tetapi belum membuktikan ranges/cells dan snapshot ikut dimuat secara batch. T15 menyebut beberapa lot dengan snapshot kosong, tanpa asersi jumlah bacaan unit atau standar. storeResult juga memanggil loadIncoming (incoming.service.ts:459–463,1551), sehingga pemasangan hitung di kedua jalur dapat membaca standar lagi pada satu keputusan. T11 belum merekam review N+1 untuk list/detail standar. T19 menguji enam panggilan transport dan T24 menguji body keputusan, tetapi T23 belum membuktikan buka langkah/merender banyak lot tidak menambah panggilan detail atau standar. T09 meminta catatan helper yang belum ada, review manual, dan EXPLAIN ANALYZE.
  fix: Sebutkan jalur serta bukti jumlah panggilan yang bisa gagal pada T11, T14, T15, dan T23. Periksa seluruh keputusan termasuk pembentukan response/replay. Catat gap T09 dan hasil review/periksa rencana query yang diperlukan pada verifikasi BE.
  disposition: Accepted. Note N11 cites the driver count that the repo already uses (`act-as-scope.test.ts:155-158`). T11.5, T14.11, and T15.17 compare the statement count of a small and a large input; T15.17 also counts one read of `qc_sampling_standards` with the answer build. T23.8 asserts one detail call for five lots. T16 records the D09 review by hand. Lesson L473.

- id: F9
  severity: medium
  rule: BR1, BR2, BR3, BR5, BR6, BR15, D12, S14
  path: docs/plans/2026-12-04-qc-sampling-standard.md:63
  evidence: T12 menamai AC7/8/26 dan nomor berikutnya, tetapi belum menjanjikan uji publish dengan expected_version basi, published guard service, atau before_state/after_state lengkap dari publish setelah memperoleh lock. Disposisi r3 :90 menempatkan uji snapshot di T11 dan T12. T11 menguji salinan aktif dan template, tetapi belum menamai fallback latest published saat tidak ada yang aktif, atau seluruh default template BR15 (README.md:245–249,315–325). AC10/11 memberi tanggal masukan, tetapi tes tidak menamai batas pergantian hari Asia/Jakarta dari jalur detail aktual.
  fix: Tambahkan skenario terpisah untuk lifecycle ini dan asersi bahwa kondisi salah membiarkan baris, versi, serta event tetap sama. Periksa semua default template, salinan lengkap, dan active date boundary melalui jalur yang memakai tanggal bisnis.
  disposition: Accepted. T12.1 and T12.4 assert that a refused publish leaves the row, the version, and the events equal. T12.8 checks both states of the publish event under the lock. T11.1 and T10.5 check every template default; T11.2 and T11.3 the two copy sources. T14.3 runs the day change of Asia/Jakarta through the detail path with the system clock. Lesson L471.

- id: F10
  severity: medium
  rule: BR12, BR13, AC19, AC37, AC38, AB6, H06
  path: docs/plans/2026-12-04-qc-sampling-standard.md:66
  evidence: T6 menguji bentuk JSON lot_qty pada 999.999.999.999. T15 menyimpan sample_size 1.000.000 (AC31), bukan lot_qty pada batas penyimpanan yang disebut disposisi DESIGN r2 :50. T10 membedakan hash unit kosong dan ROLL, sedangkan T15 hanya menamai PCS→ROLL dan ROLL→ML sehingga cabang AC38 kosong→ROLL belum terbukti lewat keputusan. T14 juga belum menamai pemilihan snapshot keputusan terbaru yang tidak dikoreksi dan ketiadaan plan pada keputusan lama (api.md:91–102; README.md:315–321).
  fix: Uji lot_qty pada batas dari DB ke JSON, lot di atas batas yang tetap bisa diputus tanpa snapshot, dan unit kosong→ROLL dengan 409 sebelum kirim ulang yang sukses. Uji lebih dari satu keputusan, keputusan terkoreksi, dan keputusan lama tanpa snapshot. Pada path keputusan berlaku, asersi snapshot dan response menampilkan data server yang tepat.
  disposition: Accepted. T14.5 and T15.4 run the bound 999.999.999.999 from the database to JSON and into the plan row, and a lot above it without a plan. T15.6 adds the empty unit to `ROLL` case. T14.8 covers two decisions, a corrected one, and an old decision without a plan. Lesson L471.

- id: F11
  severity: medium
  rule: L007, L217, L268, BR11
  path: docs/plans/2026-12-04-qc-sampling-standard.md:74
  evidence: AC10, AC11, AC14–AC16, AC25 serta tampilan Incoming AC31 hanya ditugaskan ke schema/kalkulasi/BE atau ke form edit. Semua mempunyai screen. AC36 Incoming di T23 menyebut catatan Ac saja, tanpa dua kuantitas, hasil, dan alasan LIMIT yang dirender. AC26 di T21 hanya menyebut Alert 422. AC29/T20 belum menyebut buka kembali setelah jawaban create hilang dan load versi gagal. AC30 hanya dibuktikan oleh helper range. AC37/38 di T24 hanya menamai teks unit; AC39 tidak menjanjikan asersi payload berikut dan kuantitas A. AC40 kasus kedua tidak menjanjikan asersi submit terblokir dan kuantitas A tetap ada.
  fix: Peta setiap klausa ke tes yang gagal bila nilai render atau request salah. Gunakan tabel kasus Incoming untuk versi, batas kuantitas, unit, alasan, dan hasil. Tambah sukses publish di layar, pemulihan load replay, interaksi hapus baris, serta payload/kuantitas setelah konfirmasi perubahan. Jadikan tabel cakupan AC menunjuk verifikasi tersebut.
  disposition: Accepted. The AC table now points to case IDs. T23.1–T23.3 are table tests of the rendered text for AC10–AC17, AC25, AC31, AC36. T21.7 shows the publish success, T21.11 the create replay with a failed load, T22.7 the row removal by interaction, T24.10 and T24.12 the payload and the kept quantities. Lesson L471.

- id: F12
  severity: medium
  rule: L230, FS01, FQ04, DS-M07
  path: docs/plans/2026-12-04-qc-sampling-standard.md:75
  evidence: T24 memberi pemeriksaan umum seluruh Elements/matriks, tanpa pemetaan bukti per row. T21 tidak menamai uji guard route versi atau periode dan aktor di Info Umum. T23 hanya menamai visual tab Pemeriksaan, padahal ui.md:135,138 meminta link Lihat Standar dan baris keputusan di Riwayat. T23/T24 tidak menamai asersi grant kategori untuk lihat plan dan decide (ui.md:148,153). T20 tidak menamai dialog pemulihan create atau kegagalan refresh setelah sukses. T21 belum menamai payload konfirmasi publish/delete dengan expected_version yang ditampilkan dan tampilan hasil publish (ui.md:114–115,211–212).
  fix: Peta row list dan penolakan menu ke T20, detail dan guard versi ke T21, edit ke T22, link/popover/Riwayat dan akses baca Incoming ke T23, serta dialog dan izin decide ke T24. Nama kontrol, data yang tampil, aksi, role allow/deny, dan bukti per row. Jalankan pemeriksaan akhir T24 terhadap pemetaan ini.
  disposition: Accepted. The plan has a `UI coverage` table: each `Elements` row and each permission matrix line names its cases. T21.1 is the version route guard, T21.3 the actors of Info Umum, T23.5 and T23.7 the link and the Riwayat line, T14.12, T15.16, T23.8, and T24.20 the category grant, T20.8 and T21.6 the dialogs and payloads. Lesson L471.

- id: F13
  severity: medium
  rule: feature-plan task rules 1–2, FT02, FS01
  path: docs/plans/2026-12-04-qc-sampling-standard.md:71
  evidence: T20 harus membuka route versi, tetapi route bertipe dan entri route tree baru lahir di T21. T21 bergantung pada T20. T23 juga menautkan Lihat Standar ke route versi, tetapi Depends hanya T19. T21 menguji mode edit yang dibentuk setelah create, tetapi komponen form masuk di T22. T20/T21 menggabungkan layer route dan UI di satu commit serta belum menjelaskan batas verifikasi fixture antar-layer.
  fix: Tulis route dengan komponen yang sudah dapat dipakai sebelum link atau navigasi yang menargetkannya. Pisahkan layer route dan layar sesuai aturan task, atau jelaskan satu perubahan layer yang memiliki setiap path. Atur Depends dan pindahkan verifikasi edit hingga form tersedia.
  disposition: Accepted. T21 (version route and screen) now comes before T20 (list), so the row link and the create navigation have a typed target. T23 depends on T21 for "Lihat Standar". The edit mode cases moved to T22 with "Ubah". Note N12 says why one commit holds a thin route and its screen, and which test proves which layer. L400 extended.

- id: F14
  severity: medium
  rule: D01, D13, L227
  path: docs/plans/2026-12-04-qc-sampling-standard.md:92
  evidence: N1 mengatakan Prisma tidak dapat mendeklarasikan partial unique index, lalu T6 memerintahkan SQL manual. schema.prisma:4 mengaktifkan partialIndexes dan :1668 sudah memakai unique parsial berdasarkan status. backend-database/SKILL.md:64 dan references/performance.md:36 menyatakan cara yang sama.
  fix: Cantumkan partial unique index pada schema Prisma dan review hasil migrasi yang dihasilkan. Batasi SQL manual pada fitur yang tidak dinyatakan oleh schema. Beri N1 referensi ke kode saat ini.
  disposition: Accepted. Note N1 now cites `schema.prisma:4` and `:1668`: the one-draft index is declared in `schema.prisma`. Hand-written SQL is only the CHECK rules and the six trigger functions. Lesson L476.

- id: F15
  severity: medium
  rule: D11, L290, feature-plan task rule 3
  path: docs/plans/2026-12-04-qc-sampling-standard.md:58
  evidence: T7 hanya mengubah setup.ts dan menjalankan dua file uji yang sudah ada. setup.reset.test.ts tidak membuat plan/event sampling dan qc/reset-database.test.ts:9–39 hanya memeriksa Surat Jalan. Jika TRUNCATE dihilangkan, tes tersebut masih dapat lulus. T9 juga tidak secara eksplisit membuktikan cleanupQcRows menghapus graf sampling berisi snapshot dan event. N2 hanya menyatakan prasyarat Tracking tanpa menamai test yang dapat membuktikan batasnya.
  fix: Tetapkan tes regresi yang mengisi kelima tabel dan mengaitkan sebuah plan ke keputusan, lalu buktikan kedua jalur reset/cleanup sesuai kepemilikan ARC dan BE. Verifikasi urutan hapus dan tidak ada transaksi setengah bersih. Uji data terisolasi atau dokumentasikan assertion yang membuktikan prasyarat Tracking.
  disposition: Accepted. T7.1 is a probe that fails before the edit. T9.15 is the permanent test: it fills the five tables with a plan row on a decision and runs `resetDatabase()` and `cleanupQcRows()`. T9.16 and T15.18 cover the Tracking precondition. Lesson L471.

- id: F16
  severity: medium
  rule: flow §5, §6.2, §6.3, feature-plan steps 9–10, docs/team.md Hand-offs
  path: docs/plans/2026-12-04-qc-sampling-standard.md:59
  evidence: T6 disebut contract/hand-off SHA, tetapi T8 mem-fork T7 dan menempatkan perubahan PRD contract-locked pada hand-off terpisah. Skill step 10 mengikat SHA hand-off dan status tersebut ke commit contract. T8 juga memberi daftar Files kosong untuk penulisan PRD. T17/T26 tidak menamai commit merge/ledger yang dimiliki ARC beserta status built; T27 dapat mulai sebelum FE selesai meski dikelompokkan sebagai ARC records. Tabel Per position :32 menunjuk setelah T28 untuk serah terima, sementara tugasnya T29. T5 mengklaim verifikasi plan pass pada SHA ef7663591 sebelum file plan ada; task approval commit wajib sebelum T6 tidak terlihat pada rantai dependensi.
  fix: Jadikan approval commit dan status planned prasyarat eksplisit. Selaraskan reset test dan contract hand-off dengan flow §6.2 tanpa memasukkan app source ke lock. Daftar penulis PRD/ledger, state built pada merge terakhir, satu fork yang benar, serta dependency kedua track sebelum records. Koreksi rujukan T29 dan evidence T5.
  disposition: Accepted. New task T34 is the approval commit with its files; T6 depends on it. T6 writes the PRD row `contract-locked` in the contract commit. T7 is a separate ARC commit after the lock (flow §6.2 step 2) and is the fork SHA. New task T35 merges the track PRs, writes the ledger rows, and sets `built`; T27 and T28 depend on it. `Per position` names T29. The first `self-review ARC` row has the plan commit. Lesson L477.

- id: F17
  severity: medium
  rule: docs/team.md Position guard, orchestrator O7/O7b, POLICY.md
  path: docs/plans/2026-12-04-qc-sampling-standard.md:79
  evidence: ARC dan QA ditugaskan ke orang berbeda, tetapi T6/T7/T27/T28 tidak mencatat verified signature atau jalur PR ARC. docs/team.md:315,332–333 menetapkan bukti tersebut pada integrasi. T30 dapat mulai setelah T29 saja. T31 meletakkan persetujuan CODE sebagai bagian laporan QA dan T33 baru menyebut full verify melalui branch-finish. O7/O7b dan docs/team.md:383 mengharuskan baseline integrasi dan CODE branch review sebelum penulisan laporan QA.
  fix: Nyatakan jalur atribusi commit ARC. Jadikan baseline integrasi dan persetujuan CODE gate setelah T29 sebelum T30/T31; letakkan pemeriksaan strict parity dari T24 di integrasi QA. Pakai ulang bukti baseline yang memenuhi branch-finish §2.
  disposition: Accepted. New section `Commit attribution`: no signing key exists here, so `ARC` commits reach `<branch>` through a PR of the `ARC` holder. New section `Gate order` and new task T36: the QA holder runs the baseline and the CODE branch review before T30 and T31. The strict parity check moved from T24 to T36. Lesson L470. The path is an `ASSUMPTION` for the start bundle.

- id: F18
  severity: medium
  rule: T13, ADR 0019
  path: docs/plans/2026-12-04-qc-sampling-standard.md:61
  evidence: T10 benar memiliki exact-list test. Perintah check:golden membaca revision HEAD (scripts/check-golden-fixtures.ts:100–125,133–140). Bila dijalankan sebelum commit task, fixture baru tidak diperiksa. Verifikasi juga belum menunjukkan kapan PR dengan perubahan fixture memperoleh label golden-fixture-approved, yang diperiksa di CI (:79–80). N8 menamai AC, tetapi belum membedakan expected values yang benar-benar disetujui dari kasus yang baru akan ditulis (testing-policy.md:76–82).
  fix: Tampilkan expected values dan metadata kasus untuk persetujuan start bundle. Jalankan verifikasi diff pada commit T10 yang memuat fixture. Jadwalkan label pada setiap PR yang membawa perubahan golden pada waktunya; GitHub tracking tetap opsional.
  disposition: Accepted. T10.6 holds the golden table: 18 cases with input, expected value, and source AC. Note N8 says which approval each value has, that `check:golden` runs after the T10 commit, and which PRs need the label (T17, T33). Lesson L474.

- id: F19
  severity: medium
  rule: FF02, L397, feature-plan task rule 2
  path: docs/plans/2026-12-04-qc-sampling-standard.md:57
  evidence: T22 memiliki form schema, converter, dan validasi lintas field. T6 tidak menamai ekspor schema dasar yang belum direfine untuk form ketika schema request direfine di lock. Task rule 2 mensyaratkannya agar FE dapat memperluas schema tanpa menyalin kontrak.
  fix: Nyatakan base schema yang dipakai T22 dan test ekspor pada T6. Jika request tidak membutuhkan refinement pada object yang diperluas, rekam itu di T6 agar dependensi tetap jelas.
  disposition: Accepted. T6.12 names the unrefined base export and its test; T22.3 builds the form schema from it. L397 extended.

- id: F20
  severity: medium
  rule: S06, S22, T02, AB9
  path: docs/plans/2026-12-04-qc-sampling-standard.md:64
  evidence: T13 hanya mengatakan 413 di atas 64 KiB, tanpa menamai masing-masing POST create, PUT, dan POST publish atau asersi tidak terjadi penulisan. T6 menamai beberapa batas tetapi tidak semua numerik/teks yang disetujui (api.md:54–65), dan schema test saja tidak bisa menunjukkan bodyLimit mendahului validator. T13 menamai log PUT, sementara kedua POST juga perlu dilindungi (api.md:67–73).
  fix: Buat tabel kasus 413/422 per route dan batas schema. Pastikan body terlalu besar diuji hingga guard yang tepat, tanpa efek. Gunakan body sintetis diterima dan ditolak untuk membuktikan ketiga jalur tidak mencatat body, termasuk cabang raw-read yang dapat dicapai.
  disposition: Accepted. T13.5 has one 413 case per body route, with a body that would also fail validation. T6.1–T6.9 list every bound of `api.md` → Request bounds, and T13.4 sends them through the route. T13.9 checks the request log of the three body routes, accepted and refused. Lesson L471.

- id: F21
  severity: low
  rule: L148, L174, L227, L229
  path: docs/plans/2026-12-04-qc-sampling-standard.md:112
  evidence: N4 memakai nama file pendek dan mengganti daftar path Files T14 dengan grep di masa implementasi. N5 tidak memberi path:line untuk klaim schema strict dan route yang melakukan pick. N7 mendelegasikan inventaris caller ke laporan task, padahal feature-plan task rule 4 meminta daftar di note; sinkronisasi rows lengkap sampai incoming-decision-dialog.tsx:92. Referensi N2 dan N6 cocok dengan source.
  fix: Daftar exact assertions yang terdampak beserta file uji, atau tulis hasil pencarian bila tidak ada. Kutip incoming.schema.ts:113 dan incoming.route.ts:57–60. Cantumkan jalur penuh dan hasil inventaris caller yang relevan sebelum hand-off.
  disposition: Accepted. N4 holds the search and its result: no exact assertion on a whole lot, decision, or detail DTO. N5 cites `incoming.schema.ts:113` and `incoming.route.ts:57-60`. N7 lists every caller with `path:line`. No lesson: one-step slips.

- id: F22
  severity: low
  rule: L319, feature-plan task rule 0, flow §6.2
  path: docs/plans/2026-12-04-qc-sampling-standard.md:64
  evidence: T13 memberi build API dan typecheck web, tanpa perintah typecheck API wajib pada task test. T6 memulai perintah dengan cwd API dan kemudian cd packages/shared, tetapi tidak memulihkan root sebelum command root. T28 meminta enam endpoint dan field keputusan di Postman, tanpa menamai contoh response dua endpoint Incoming yang berubah atau test keberadaan field baru pada contoh.
  fix: Namai typecheck API dan gunakan cwd yang jelas di setiap command. Perbarui dua request/response Incoming yang berubah dan verifikasi contoh baru dalam Postman.
  disposition: Accepted. T13 names `bun run --cwd apps/api typecheck`. Each T6 command starts from the repo root. T28.1 names the two changed Incoming requests in Postman. No lesson: one-step slips.

Coverage: Membaca plan penuh, README BR1–BR16, AC1–AC40, AB1–AB15, SOP, serta api.md, data.md, flow.md, dan ui.md. Menelusuri disposisi DESIGN r1–r5. Mencocokkan baris T1–T33 dengan path Git, skill, rule catalog, globs Bun/Vitest, dan kepemilikan Team di commit dasar 4199180f1. Enam route baru dipetakan ke T13; dua route Incoming ke T14/T15, dengan gap F4. Path eksplisit produksi dan tes cocok dengan folder pemilik yang diizinkan; gap inventaris path, SHA, dan fase ada di F16–F17 dan F21. Globs menerima semua nama tes eksplisit yang dituju. T6 memegang satu lock kontrak aditif tanpa route; isu urutan dan bukti ada di atas. Untuk integritas, T11 adalah dua create dan AB11 delete–save, T12 adalah dua publish dan held-lock save–publish, T9 adalah matrix/parent, dan T11/T12/T15/T27 mencakup sebagian replay/konflik/race sebagaimana dirinci F2–F8. Memeriksa checklist backend/frontend auth, security, dan code review pada level rencana.

### Coverage (owasp.md)
- Idempotency: found: F2, F7, F10. T11/T12 merencanakan replay standar dan T15 replay keputusan; masih ada kasus yang belum dibuktikan.
- Race conditions: found: F2, F3, F5. T11/T12 menamai dua create, dua publish, save–publish, dan delete–save.
- N+1: found: F8. T14 menamai satu read standar; T19 dan T24 menamai asersi service.
- A01 Access control / API1 / API5 / API7: found: F4, F12. Enam route baru memakai key yang direncanakan di T13. Tenant n/a (S09); permintaan URL keluar n/a.
- A02 Misconfiguration / API8: found: F20. Periksa tiga body limit di T13 dan middleware yang sudah berlaku; tidak ada route debug baru.
- A03 Supply chain: n/a: daftar Files tidak mengubah dependensi atau lockfile.
- A04 Cryptography: not found: perubahan hanya digest plan dan request hash; tidak menambah secret atau mengubah kredensial.
- A05 Injection: not found: urutan sort tetap, tidak ada export atau print, dan scope task memanggil aturan SQL Prisma serta render React. Implementasi menunggu CODE.
- A06 Insecure design / API6: found: F2–F7 dan F10. Struktur test tampering dan limit ada; aturan peran dan global limiter tetap berlaku.
- A07 Authentication / API2: found: F4 untuk bukti 401; login, refresh, dan jenis kredensial tidak berubah.
- A08 Data integrity: found: F2–F3, F5–F7, F10, F15. Append-only, Restrict, snapshot, dan log aktivitas direncanakan; callback/outbox n/a.
- A09 Logging and alerting: found: F20 untuk cakupan body omission. T13 menamai activity log setiap write dan pengujian PUT; penambahan alert 5xx/auth di luar perubahan.
- A10 Exceptional conditions: found: F1, F7, F9, F12. Domain 404 dan perilaku gagal/uncertain direncanakan, sebagian bukti belum ada.
- API3 Object properties: found: F4, F10. T6 merencanakan schema strict dan key opsional; T15 merencanakan snapshot dari kalkulasi server.
- API4 Resource consumption: found: F5, F8, F20. Window list, cap body/range, dan batching dinilai; beberapa variasi belum diuji.
- API9 Inventory: found: F22. Delapan endpoint ditelusuri di API/UI; Postman perlu mencakup dua delta Incoming.
- API10 Third-party APIs: n/a: tidak ada pemanggilan API pihak ketiga.

Limitations: Review baca-saja pada detached HEAD 9cfa1b2e2. Tidak menjalankan test, build, gate, atau browser. team:whoami tidak dapat membuka origin/staging pada worktree ini; tabel posisi dibaca dari objek Git commit dasar 4199180f1. Angka salinan database produksi, persetujuan start bundle dan field roster yang menunggu tahap tersebut, serta verifikasi implementasi berada di luar bukti yang tersedia. Worktree bersih.
